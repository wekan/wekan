import assert from 'node:assert/strict';
import { fetch as fetchProject, fetchForSync, list, listSyncYouTrackStates, parseYouTrackApi } from '../../models/lib/apiImport/youtrackapi.js';
import { planListSyncReconcile } from '../../models/lib/listSyncReconcile.js';
import issueDetails from '../../models/lib/listSyncIssueDetails.js';
import apiSyncSources from '../../models/lib/apiSyncSources.js';

async function request(url, { method, headers }) {
  const response = await fetch(url, { method, headers, redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error('YouTrack answered HTTP ' + response.status);
  return response.json();
}

export default async function run({ log = console.log, readRequest = request, env = process.env } = {}) {
  const { WEKAN_LIVE_YOUTRACK_URL: url, WEKAN_LIVE_YOUTRACK_TOKEN: token,
    WEKAN_LIVE_YOUTRACK_LIMITED_TOKEN: limitedToken, WEKAN_LIVE_YOUTRACK_PROJECT: projectId } = env;
  if (!url || !token || !limitedToken || !projectId) {
    log('SKIP youtrackapi-import: set WEKAN_LIVE_YOUTRACK_URL, WEKAN_LIVE_YOUTRACK_TOKEN, WEKAN_LIVE_YOUTRACK_LIMITED_TOKEN and WEKAN_LIVE_YOUTRACK_PROJECT');
    return 'skipped';
  }
  assert.ok(token !== limitedToken, 'Use separate tokens with different issue visibility');
  const credentials = { url, token };
  const projects = await list(credentials, readRequest);
  assert.ok(projects.some(project => project.id === projectId), 'Project discovery must include the selected project');

  let subsequentIssuePage = false;
  const readImport = async (target, options) => {
    const rows = await readRequest(target, options);
    const address = new URL(target);
    if (address.pathname.endsWith('/admin/projects/' + projectId + '/issues') &&
        Number(address.searchParams.get('$skip')) > 0 && rows.length) subsequentIssuePage = true;
    return rows;
  };
  const snapshot = await fetchProject(credentials, projectId, readImport);
  const imported = parseYouTrackApi(snapshot).tasks;
  assert.ok(subsequentIssuePage, 'Use a project whose issues span at least two nonempty API pages');

  const fields = ['title', 'labels', 'dueComplete', 'comments'];
  const synced = parseYouTrackApi(await fetchForSync(credentials, projectId, readRequest, fields)).tasks;
  const ids = tasks => tasks.map(task => task.externalId).sort();
  assert.ok(JSON.stringify(ids(imported)) === JSON.stringify(ids(synced)),
    'Import and Sync must identify the same issues');
  const resolved = synced.find(task => task.dueComplete === true);
  const reopened = synced.find(task => task.dueComplete === false);
  const tagged = synced.find(task => task.youtrackLabels?.length);
  const discussed = synced.find(task => task.comments?.length);
  assert.ok(resolved && reopened && tagged && discussed,
    'Use a project with a resolved issue, an unresolved issue, a tagged issue, and an unrestricted comment');

  const cards = synced.map(task => ({ _id: task.externalId, syncExternalId: task.externalId,
    title: task.title + ' (previous)', dueComplete: !task.dueComplete }));
  const plan = planListSyncReconcile({ existingCards: cards, externalTasks: synced });
  const updates = new Map(plan.toUpdate.map(({ cardId, changes }) => [cardId, changes]));
  assert.ok(!plan.toCreate.length && updates.get(resolved.externalId)?.dueComplete === true &&
    updates.get(reopened.externalId)?.dueComplete === false &&
    updates.get(tagged.externalId)?.title === tagged.title, 'Sync must update mapped cards without recreating them');
  const label = tagged.youtrackLabels[0];
  const labelPlan = issueDetails.planIssueLabels({}, tagged.youtrackLabels, new Map([[label, 'new-label']]));
  assert.ok(labelPlan.labelIds?.includes('new-label'), 'Sync must add the selected label to the mapped card');

  const [comment] = discussed.comments;
  const { insertComments, updateComments, removeComments } = issueDetails.planIssueComments(discussed, [
    { _id: 'existing', syncCommentId: comment.externalId, text: 'Previous fixture text' },
    { _id: 'local', text: 'Local note' },
  ], 'youtrackapi');
  assert.ok(updateComments.some(row => row._id === 'existing' && row.text !== 'Previous fixture text') &&
    !insertComments.some(row => row.syncCommentId === comment.externalId) && !removeComments.length,
  'Sync must update the mapped comment and preserve local discussion');

  const restricted = parseYouTrackApi(await fetchForSync({ url, token: limitedToken }, projectId, readRequest, fields)).tasks;
  const visible = new Set(ids(restricted));
  assert.ok(visible.size && synced.some(task => !visible.has(task.externalId)),
    'The limited token must see some issues and lack access to at least one issue in the project');
  const limitedPlan = planListSyncReconcile({ existingCards: cards, externalTasks: restricted });
  assert.ok(limitedPlan.toArchive.length, 'At least one previously visible card must exercise the archive guard');
  assert.equal(apiSyncSources.listSyncProvider('youtrackapi').archiveMissing, false,
    'The YouTrack provider must discard archive candidates from a limited response');

  const choices = await listSyncYouTrackStates(credentials, projectId, readRequest);
  const knownTargets = new Set(choices.map(choice => choice.id));
  const names = new Map();
  const issueIdsByTarget = new Map();
  for (const issue of snapshot.issues) {
    for (const field of issue.customFields || []) {
      if (field?.$type !== 'StateIssueCustomField' || !field.projectCustomField?.id) continue;
      const value = field.value;
      const stateId = value === null ? '~' : value?.id;
      if (!stateId) continue;
      const target = projectId + '/' + field.projectCustomField.id + '/' + stateId;
      if (!issueIdsByTarget.has(target)) issueIdsByTarget.set(target, new Set());
      issueIdsByTarget.get(target).add(issue.id);
      if (value?.name) {
        if (!names.has(value.name)) names.set(value.name, new Set());
        names.get(value.name).add(target);
      }
    }
  }
  const empty = [...issueIdsByTarget.keys()].find(target => target.endsWith('/~'));
  const namesakes = [...names.values()].find(targets => targets.size > 1);
  assert.ok(empty && namesakes, 'Use a project with an explicitly empty state and the same state name under distinct targets');
  for (const target of [empty, ...namesakes]) {
    assert.ok(knownTargets.has(target), 'The workflow lookup must offer each selected state by ID');
    const scoped = parseYouTrackApi(await fetchForSync(credentials, target, readRequest, ['title'])).tasks;
    const expected = [...issueIdsByTarget.get(target)].sort();
    assert.ok(JSON.stringify(ids(scoped)) === JSON.stringify(expected),
      'A workflow mapping must select exactly the issues with that field and state ID');
  }

  log('PASS youtrackapi-import: checked discovery, pagination, field and comment updates, workflow mappings, and limited visibility for ' + synced.length + ' issues');
  return 'passed';
}
