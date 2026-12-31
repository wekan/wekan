import { githubImportContext } from '/server/lib/githubImportContext';
import { liveAttachments } from '/models/lib/attachmentSoftDelete';
import { placeImportedBoards } from '/server/lib/importWorkspace';
// The GitHub organization import: every repository of an organization (or a
// user), each as its own board, opened in Board View / Version Control
// (docs/Features/Board-Header/Board-Views/Version-Control-View.md, "GitHub organization").
// What is imported and how is decided in models/lib/githubOrgImport.js,
// githubActionsRules.js and githubWiki.js; this runs the job.
//
// It runs AS the person who started it, through the same `importBoard`
// method as any import - its checks, its sanitizing, its attachment download
// through the SSRF guard - and every later write checks that person's rights
// on the board it made. Every GitHub request goes through the SSRF guard
// (server/lib/listSyncFetch.js) with sync's pagination checks and rate-limit
// handling. Token persistence requires explicit consent.
import { Mongo } from 'meteor/mongo';
import { randomUUID } from 'node:crypto';
import { Meteor } from 'meteor/meteor';
import { DDP } from 'meteor/ddp';
import { check, Match } from 'meteor/check';
import { ReactiveCache } from '/imports/reactiveCache';
import Boards from '/models/boards';
import Cards from '/models/cards';
import Lists from '/models/lists';
import Rules from '/models/rules';
import Triggers from '/models/triggers';
import Actions from '/models/actions';
import Attachments from '/models/attachments';
import GithubImportJobs from '/models/githubImportJobs';
import { fetchGithubApi, fetchGithubApiPages, fetchGithubIssues } from '/server/lib/listSyncFetch';
import { fetchImportedAttachment } from '/models/lib/importAttachmentDownload';
import { readGithubWiki, writeWikiCards } from '/server/lib/githubWiki';
import { assertImportEnabled } from '/models/lib/importExportSecurity';

const { cleanOrgImport, selectRepos, releaseCards, RELEASES_LIST_TITLE } = require('/models/lib/githubOrgImport');
const { workflowToRules } = require('/models/lib/githubActionsRules');
const { defaultBoardViewModifier } = require('/models/lib/boardViewSettings');
const { labelColor } = require('/models/lib/listSyncIssueDetails');

const VCS_VIEW = 'board-view-version-control';
const MAX_RELEASE_FILES = 200;
const rows = new Mongo.Collection('github_import_recovery', { defineMutationMethods: false }).rawCollection();
const recovery = require('/server/lib/githubImportRecovery').recoveryStore(rows);
const running = new Set();

const asUser = (userId, fn) => DDP._CurrentMethodInvocation.withValue({ userId, isSimulation: false, connection: null }, fn);
const errorText = e => String((e && (e.reason || e.message)) || e).slice(0, 500);

async function listRepos(owner, token) {
  try {
    return await fetchGithubApiPages(`/orgs/${encodeURIComponent(owner)}/repos?type=all&per_page=100`, token);
  } catch (error) {
    // Not an organization: a user's repositories.
    if (error && error.status === 404) return fetchGithubApiPages(`/users/${encodeURIComponent(owner)}/repos?type=owner&per_page=100`, token);
    throw error;
  }
}

async function listFor(board, title) {
  const found = await Lists.findOneAsync({ boardId: board._id, title, archived: false });
  if (found) return found._id;
  const lists = await Lists.find({ boardId: board._id }, { fields: { sort: 1 } }).fetchAsync();
  return Lists.insertAsync({ title, boardId: board._id, archived: false, createdAt: new Date(),
    sort: lists.reduce((m, l) => Math.max(m, Number(l.sort) || 0), -1) + 1 });
}

async function importReleases({ board, releases, userId, withFiles }) {
  if (!releases.length) return { releases: 0, files: 0 };
  const listId = await listFor(board, RELEASES_LIST_TITLE);
  const swimlane = await board.getDefaultSwimlineAsync();
  const existing = await Cards.find({ boardId: board._id, $or: [
    { listId }, { githubImportKey: /^release:/ },
  ] }).fetchAsync();
  const byKey = new Map(existing.filter(c => c.githubImportKey).map(c => [c.githubImportKey, c._id]));
  const legacy = new Map(existing.filter(c => !c.githubImportKey && c.description?.includes('Source: https://github.com/'))
    .map(c => [c.description.split('\n').pop(), c._id]));
  let files = 0;
  for (let i = 0; i < releases.length; i += 1) {
    const r = releases[i];
    let cardId = byKey.get(r.key) || legacy.get(r.description.split('\n').pop());
    if (cardId && !byKey.has(r.key)) await Cards.direct.updateAsync(cardId, { $set: { githubImportKey: r.key } });
    if (!cardId) cardId = await Cards.insertAsync({ githubImportKey: r.key, title: r.title, description: r.description, boardId: board._id, listId,
      swimlaneId: swimlane._id, userId, sort: i, cardNumber: await board.getNextCardNumber(),
      ...(r.receivedAt ? { receivedAt: new Date(r.receivedAt) } : {}) });
    byKey.set(r.key, cardId);
    if (!withFiles || !r.assets.length) continue;
    const attached = await ReactiveCache.getAttachments(liveAttachments({ 'meta.boardId': board._id, 'meta.cardId': cardId }));
    for (const asset of r.assets) {
      if (files >= MAX_RELEASE_FILES) break;
      if (attached.some(file => file.meta?.syncUrl === asset.url ||
          (!file.meta?.syncUrl && file.meta?.source === 'import' && file.name === asset.name && file.size === asset.size))) continue;
      try {
        // eslint-disable-next-line no-await-in-loop
        const downloaded = await fetchImportedAttachment(asset.url);
        if (downloaded.blocked) continue;
        // eslint-disable-next-line no-await-in-loop
        await Attachments.writeAsync(downloaded.buffer, { fileName: asset.name, type: downloaded.type || 'application/octet-stream',
          userId, meta: { boardId: board._id, cardId, source: 'import', syncUrl: asset.url } }, true);
        files += 1;
      } catch (e) { /* one file never stops the import */ }
    }
  }
  return { releases: releases.length, files };
}

// Label names of imported rules as this board's label ids, made when missing.
async function labelIdFor(board, name) {
  let fresh = await Boards.findOneAsync(board._id);
  let label = (fresh.labels || []).find(l => l.name === name);
  if (!label) {
    await fresh.addLabel(name, labelColor(name));
    fresh = await Boards.findOneAsync(board._id);
    label = (fresh.labels || []).find(l => l.name === name);
  }
  return label && label._id;
}

async function fetchWorkflows(owner, repo, token) {
  let files;
  try {
    files = await fetchGithubApi(`/repos/${owner}/${repo}/contents/.github/workflows`, token);
  } catch (error) {
    if (error && error.status === 404) return [];
    throw error;
  }
  const workflows = [];
  for (const file of (Array.isArray(files) ? files : []).filter(f => f && f.type === 'file' && /\.ya?ml$/i.test(f.name)).slice(0, 100)) {
    // eslint-disable-next-line no-await-in-loop
    const content = await fetchGithubApi(`/repos/${owner}/${repo}/contents/.github/workflows/${encodeURIComponent(file.name)}`, token);
    const yaml = content && content.encoding === 'base64' ? Buffer.from(content.content || '', 'base64').toString('utf8') : '';
    workflows.push({ file: file.name, ...workflowToRules(file.name, yaml) });
  }
  return workflows;
}

async function importActions({ board, repo, workflows }) {
  let rules = 0;
  let disabled = 0;
  const unmapped = [];
  if (!workflows.length) return { rules, disabled, unmapped };
  const existing = await Rules.find({ boardId: board._id }).fetchAsync();
  for (const mapped of workflows) {
    unmapped.push(...mapped.unmapped);
    for (const rule of mapped.rules) {
      const githubImportKey = JSON.stringify([mapped.file, rule.jobId]);
      const title = `${repo}: ${rule.title}`.slice(0, 200);
      const prior = existing.find(row => row.githubImportKey === githubImportKey ||
        (!row.githubImportKey && row.title === title && row.description?.startsWith(`GitHub Actions workflow ${mapped.file}\n`)));
      if (prior) {
        if (!prior.githubImportKey) {
          await Rules.updateAsync(prior._id, { $set: { githubImportKey } });
          prior.githubImportKey = githubImportKey;
        }
        continue;
      }
      const save = async (part, Collection, desc) => {
        const doc = { ...part, boardId: board._id, desc };
        if (doc.labelName !== undefined) {
          // eslint-disable-next-line no-await-in-loop
          doc.labelId = await labelIdFor(board, doc.labelName);
          delete doc.labelName;
        }
        return Collection.insertAsync(doc);
      };
      const triggerParts = [rule.trigger, ...rule.extraTriggers];
      const actionParts = rule.actions;
      const describe = p => `GitHub Actions: ${p.activityType || p.actionType}${p.cron ? ` ${p.cron}` : ''}${p.listName && p.listName !== '*' ? ` ${p.listName}` : ''}${p.labelName ? ` ${p.labelName}` : ''}${p.commentText ? ` "${String(p.commentText).slice(0, 60)}"` : ''}`;
      const triggerIds = [];
      for (const t of triggerParts.slice(0, 11)) triggerIds.push(await save(t, Triggers, describe(t))); // eslint-disable-line no-await-in-loop
      const actionIds = [];
      for (const a of actionParts.slice(0, 11)) actionIds.push(await save(a, Actions, describe(a))); // eslint-disable-line no-await-in-loop
      // eslint-disable-next-line no-await-in-loop
      await Rules.insertAsync({
        title, githubImportKey, boardId: board._id,
        triggerId: triggerIds[0], actionId: actionIds[0],
        ...(triggerIds.length > 1 ? { extraTriggerIds: triggerIds.slice(1) } : {}),
        ...(actionIds.length > 1 ? { extraActionIds: actionIds.slice(1) } : {}),
        ...(triggerParts[0].activityType === 'button' ? { buttonType: 'board', buttonLabel: rule.title.slice(0, 60) } : {}),
        enabled: rule.enabled, description: rule.description,
      });
      rules += 1;
      if (!rule.enabled) disabled += 1;
    }
  }
  return { rules, disabled, unmapped: unmapped.slice(0, 200) };
}

function repoLabel(repo) {
  return repo.owner ? `${repo.owner}/${repo.name}` : repo.name;
}

async function importRepo(job, repo, token, save) {
  const { parts } = job.options;
  const owner = repo.owner || job.options.owner;
  const userId = job.userId;
  const result = job.progress || { repo: repoLabel(repo) };
  const checkpoint = async () => {
    job.progress = result;
    await save({ $set: { progress: result, updatedAt: new Date() } });
  };
  const metadata = result.boardId ? null : repo.owner
    ? await fetchGithubApi(`/repos/${owner}/${repo.name}`, token) : repo;
  if (metadata) result.hasWiki = repo.owner ? metadata.has_wiki !== false : repo.hasWiki;
  let raw;
  if (!result.boardId) {
    const issues = await fetchGithubIssues({ projectKey: `${owner}/${repo.name}`, issueDetails: true },
      { token }, recovery.pages(job));
    raw = [...new Map(issues.map(issue => [issue.number, issue])).values()];
  }
  // Finish rate-limited reads before creating a board.
  const releases = parts.includes('releases') && result.releases === undefined
    ? releaseCards(await fetchGithubApiPages(`/repos/${owner}/${repo.name}/releases?per_page=100`, token)) : null;
  const workflows = parts.includes('actions') && result.rules === undefined ? await fetchWorkflows(owner, repo.name, token) : null;
  const pages = parts.includes('wiki') && result.hasWiki && result.wikiPages === undefined
    ? await readGithubWiki({ owner, repo: repo.name, token }) : null;
  const projectKey = `${owner}/${repo.name}`.toLowerCase();
  const context = { jobId: job._id, legacy: job.legacy, workspaceName: job.options.workspaceName || owner,
    source: { type: 'github', url: 'https://api.github.com', projectKey } };
  await save({ $set: { leaseUntil: leaseUntil() } });
  const boardId = result.boardId || await githubImportContext.run(context, () =>
    Meteor.callAsync('importBoard', raw, { membersMode: job.options.membersMode }, 'github', null));
  const board = await ReactiveCache.getBoard(boardId);
  if (!board || !board.hasAdmin(userId)) throw new Meteor.Error('not-authorized');
  if (!result.boardId) {
    result.boardId = boardId;
    result.reused = !!context.reused;
    result.issues = raw.filter(i => i && !i.pull_request).length;
    if (!context.reused) {
      await Boards.updateAsync(boardId, { $set: {
        title: `${owner}/${repo.name}`,
        ...(metadata.description ? { description: metadata.description } : {}),
        ...defaultBoardViewModifier(board, VCS_VIEW, 'private'),
        ...defaultBoardViewModifier(board, VCS_VIEW, 'public'),
      } });
    } else if (!board.description && metadata.description) {
      await Boards.updateAsync({ _id: boardId, description: { $in: [null, ''] } },
        { $set: { description: metadata.description } });
    }
    await placeImportedBoards(userId, [boardId], job.options.workspaceName || owner);
    await checkpoint();
  }
  const fresh = await ReactiveCache.getBoard(boardId);
  if (releases) {
    Object.assign(result, await importReleases({ board: fresh, releases, userId, withFiles: parts.includes('releaseFiles') }));
    await checkpoint();
  }
  if (workflows) {
    Object.assign(result, await importActions({ board: fresh, repo: repo.name, workflows }));
    await checkpoint();
  }
  if (pages) {
    const swimlane = await fresh.getDefaultSwimlineAsync();
    result.wikiPages = await writeWikiCards({ board: fresh, swimlaneId: swimlane._id, pages, userId,
      repoWikiUrl: `https://github.com/${owner}/${repo.name}/wiki` });
  }
  return result;
}

const LEASE_MS = 90000;
const leaseUntil = () => new Date(Date.now() + LEASE_MS);

async function runJob(jobId, suppliedToken) {
  if (running.has(jobId)) return;
  running.add(jobId);
  const worker = randomUUID();
  const owned = { _id: jobId, status: 'running', worker };
  let timer, job;
  const save = async update => {
    if (!await GithubImportJobs.updateAsync(owned, update)) throw new Error('Import lease lost');
  };
  const finish = async (fields, extra = {}) => {
    await save({ $set: fields, $unset: { worker: '', leaseUntil: '' }, ...extra });
    try {
      await recovery.clear(job.recoveryId);
    } catch (error) {
      console.warn('GitHub import cleanup deferred until recovery data expires');
    }
  };
  try {
    const claim = suppliedToken === undefined
      ? { $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lte: new Date() } }] }
      : { worker: { $exists: false } };
    if (!await GithubImportJobs.updateAsync({ _id: jobId, status: 'running', ...claim },
    { $set: { worker, leaseUntil: leaseUntil() } })) return;
    job = await GithubImportJobs.findOneAsync(owned);
    if (!job) return;
    if (job.cancelRequested) return await finish({ status: 'cancelled', finishedAt: new Date() });
    await assertImportEnabled();
    const owner = await Meteor.users.findOneAsync(job.userId, { fields: { loginDisabled: 1 } });
    if (!owner || owner.loginDisabled) throw new Meteor.Error('not-authorized');
    const token = suppliedToken ?? await recovery.restore(job).catch(() => null);
    if (token === null) return await finish({ status: 'paused' });
    const beat = async () => {
      await save({ $set: { leaseUntil: leaseUntil() } });
      if (job.authMode === 'encrypted') await recovery.renew(job.recoveryId);
    };
    timer = Meteor.setInterval(() => beat().catch(() => {}), LEASE_MS / 3);
    await asUser(job.userId, async () => {
      if (!job.repos) {
        const repos = job.options.selected || selectRepos(await listRepos(job.options.owner, token), job.options);
        await save({ $set: { repos, total: repos.length, currentIndex: 0 } });
        job.repos = repos;
      }
      for (let i = job.currentIndex || 0; i < job.repos.length; i += 1) {
        const current = await GithubImportJobs.findOneAsync(owned, { fields: { cancelRequested: 1 } });
        if (!current) return;
        if (current.cancelRequested) return finish({ status: 'cancelled', finishedAt: new Date() });
        const repo = job.repos[i];
        let result;
        try {
          result = { ...(await importRepo(job, repo, token, save)), success: true };
        } catch (error) {
          if (error?.rateLimited || error?.status === 401 || error?.error === 'import-in-progress' ||
              error?.error === 'import-aborted' || job.progress || job.legacy) throw error;
          result = { repo: repoLabel(repo), success: false, error: errorText(error) };
        }
        await save({ $set: { currentIndex: i + 1, updatedAt: new Date() }, $unset: { progress: '', legacy: '' },
          $push: { results: result, ...(result.success ? {} : { errorLog: `${result.repo}: ${result.error}` }),
            ...(result.boardId && !result.reused ? { createdBoardIds: result.boardId } : {}) } });
        job.currentIndex = i + 1;
        delete job.progress;
        delete job.legacy;
        await recovery.clearPages(job.recoveryId, i);
      }
      await finish({ status: 'done', finishedAt: new Date() });
    });
  } catch (error) {
    if (job) await finish({ status: error?.rateLimited ? 'paused' : 'error', lastError: errorText(error) },
      { $push: { errorLog: errorText(error) } });
  } finally {
    if (timer) Meteor.clearInterval(timer);
    running.delete(jobId);
  }
}

function launch(jobId, token) {
  runJob(jobId, token).catch(() => console.warn('GitHub import worker stopped. Recovery will retry.'));
}

async function recoverJobs() {
  const jobs = await GithubImportJobs.find({ status: 'running', $or: [
    { leaseUntil: { $lte: new Date() } }, { leaseUntil: { $exists: false } },
  ] }, { fields: { _id: 1 } }).fetchAsync();
  for (const job of jobs) launch(job._id);
}

Meteor.startup(async () => {
  try {
    await GithubImportJobs.rawCollection().createIndex({ status: 1, leaseUntil: 1 });
    await rows.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await rows.createIndex({ recoveryId: 1, currentIndex: 1 });
  } catch (error) {
    console.warn('GitHub import recovery indexes unavailable');
  }
  // Older imports assigned a workspace only after all attachments. Recover
  // an exact unfinished board once, without overriding a later manual move.
  Meteor.defer(() => recoverWorkspaceAssignments().catch(error =>
    console.warn('GitHub workspace recovery failed', error?.error || error?.name)));
  const scan = () => recoverJobs().catch(() => console.warn('GitHub import recovery scan failed'));
  scan();
  Meteor.setInterval(scan, LEASE_MS / 3);
});

Meteor.methods({
  async githubOrgStartImport(input) {
    check(input, { rememberToken: Match.Optional(Boolean), owner: String, workspaceName: Match.Optional(String), membersMode: Match.Optional(Match.OneOf('username', 'numbered', 'me')), token: Match.Optional(String), parts: Match.Optional([String]),
      repos: Match.Optional([String]), includeForks: Match.Optional(Boolean), includeArchived: Match.Optional(Boolean) });
    if (!this.userId) throw new Meteor.Error('not-authorized');
    // Admin Panel / Features / Security: the switch that turns every import off.
    await assertImportEnabled();
    let options;
    try { options = cleanOrgImport(input); } catch (e) { throw new Meteor.Error(e.message); }
    if (input.workspaceName?.trim()) options.workspaceName = input.workspaceName.trim();
    if (input.membersMode) options.membersMode = input.membersMode;
    if (await GithubImportJobs.findOneAsync({ userId: this.userId, status: 'running' })) throw new Meteor.Error('github-org-import-running');
    if (options.workspaceName) await placeImportedBoards(this.userId, [], options.workspaceName);
    const auth = await recovery.prepare(this.userId, input.token, input.rememberToken);
    let jobId;
    try {
      jobId = await GithubImportJobs.insertAsync({ ...auth, leaseUntil: leaseUntil(), userId: this.userId,
        options, status: 'running', total: 0, currentIndex: 0, repos: null, results: [], errorLog: [],
        createdBoardIds: [], createdAt: new Date() });
    } catch (error) {
      await recovery.clear(auth.recoveryId);
      throw error;
    }
    launch(jobId, input.token || '');
    return jobId;
  },
  // Resume explicitly after a rate limit or when credentials were unavailable.
  async githubOrgResumeImport(jobId, token, rememberToken) {
    check(rememberToken, Match.Optional(Boolean));
    check(jobId, String);
    check(token, Match.Optional(String));
    if (!this.userId) throw new Meteor.Error('not-authorized');
    await assertImportEnabled();
    if (await GithubImportJobs.findOneAsync({ userId: this.userId, status: 'running' })) throw new Meteor.Error('github-org-import-running');
    const selector = { _id: jobId, userId: this.userId, status: { $in: ['paused', 'error'] } };
    const previous = await GithubImportJobs.findOneAsync(selector);
    if (!previous) throw new Meteor.Error('not-found');
    if (!token && ['encrypted', 'memory'].includes(previous.authMode)) throw new Meteor.Error('github-org-import-token');
    const auth = await recovery.prepare(this.userId, token, rememberToken);
    // A pre-upgrade worker did not record its job ID on the board run.
    // Only an explicit resume of that job can adopt its current repository.
    const legacy = !previous.authMode && previous.status === 'paused' && previous.repos?.[previous.currentIndex]
      ? { legacy: { since: previous.updatedAt || previous.createdAt, until: new Date() } } : {};
    const changed = await GithubImportJobs.updateAsync(selector,
      { $set: { ...auth, ...legacy, leaseUntil: leaseUntil(), status: 'running', lastError: '' } });
    if (!changed) {
      await recovery.clear(auth.recoveryId);
      throw new Meteor.Error('not-found');
    }
    launch(jobId, token || '');
  },
  async githubOrgCancelImport(jobId) {
    check(jobId, String);
    await GithubImportJobs.updateAsync({ _id: jobId, userId: this.userId }, { $set: { cancelRequested: true } });
  },
  async githubOrgClearImport(jobId) {
    check(jobId, String);
    await GithubImportJobs.removeAsync({ _id: jobId, userId: this.userId, status: { $ne: 'running' } });
  },
});

async function recoverWorkspaceAssignments() {
  const { ImportRuns } = require('/server/importRuns');
  const jobs = GithubImportJobs.rawCollection().find({
    status: { $in: ['paused', 'running', 'error'] }, workspaceChecked: { $ne: true },
    'options.workspaceName': { $exists: true },
  });
  for await (const job of jobs) {
    const repo = job.repos?.[job.currentIndex];
    if (!repo || !job.options.workspaceName?.trim()) continue;
    const owner = repo.owner || job.options.owner;
    const candidates = await Boards.find({
      'members.userId': job.userId, archived: false,
      'importSyncSource.type': 'github', 'importSyncSource.url': 'https://api.github.com',
      'importSyncSource.projectKey': (owner + '/' + repo.name).toLowerCase(),
    }).fetchAsync();
    if (candidates.length !== 1 || !candidates[0].hasAdmin(job.userId)) continue;
    const board = candidates[0];
    if (!board.importRunId || !await ImportRuns.findOneAsync({
      _id: board.importRunId, boardId: board._id, userId: job.userId, source: 'github',
      state: { $in: ['running', 'interrupted'] }, startedAt: { $gte: job.updatedAt || job.createdAt },
      $or: [{ githubJobId: job._id }, { githubJobId: { $exists: false } }],
    })) continue;
    await placeImportedBoards(job.userId, [board._id], job.options.workspaceName, null, true);
    await GithubImportJobs.updateAsync(job._id, { $set: { workspaceChecked: true } });
  }
}
