'use strict';
const { createHash } = require('node:crypto');
const http = require('node:http');
const { test, expect } = require('../fixtures');
const { listenReachable } = require('../helpers/reachable-server.cjs');
const db = require('../helpers/db');
const { loginWithToken, openBoard, navigateInApp } = require('../helpers/auth');
const { syncSourceKey } = require('../../../models/lib/listSyncSourceIdentity');
const { cleanupSyncCredentials, sweepSyncCredentials } = require('../../../server/lib/listSyncConfiguration');

let progressWritable, progressRequired;
const planeProjectId = '00000000-0000-4000-8000-000000000001';
const planeStateId = '00000000-0000-4000-8000-000000000002';
const planeCardId = '00000000-0000-4000-8000-000000000003';
let planeTask, planeApiVersion, planeStates, planeParent;
let planeHidden = false;

let teamworkTasks, teamworkWrites;
let jiraProjectReleaseArchived = true;
let jiraFutureSprintMetadata;
let jiraCatalogSprintWrites;
const jiraFutureSprint = () => ({ id: 32, originBoardId: 2, name: 'Unassigned future sprint', state: 'future',
  goal: 'Project goal', startDate: '2028-03-01T10:00:00Z', endDate: '2028-03-15T10:00:00Z', ...jiraFutureSprintMetadata });
let openProjectAttachmentFixture;
let server, base, requests, emptyProjects, heldResponses, dueDates, openProjectRelations, jiraRelations, openProjectParent, jiraParent, openProjectActivities, writablePackage, openProjectWrites, raceOpenProject;
let changeJiraEstimateBeforeWrite;
let secondaryJiraIssue, rejectFirstJiraPut, ignoreFirstJiraTransition;
let writableJiraIssue, jiraWrites, changeJiraBeforeWrite, jiraComments, jiraServiceComments, secondJiraServiceRequestMissing, jiraLabels;
let jiraComponentCatalogForbidden = false;
let jiraVoteCount;
let jiraWatchCount;
let jiraSourceUpdated;
let jiraSourceStatus;
let jiraIssueSecurity;
let jiraEnvironment, ignoreJiraEnvironmentEdit;
let cardScopeTitles, includeSecondCommentIssue, cardScopeAuthorizations;
let jiraVoters;
let jiraHistoryFixture;
let repositoryIssueDetails;
let jiraCommentPosts, jiraCommentEdits, failJiraCommentPost;
let jiraLabelWriteFixture;
let jiraServicePosts, jiraServiceEdits;
let openProjectVersionMetadata;
let openProjectObservedVersions, openProjectLabels, openProjectCategories, openProjectLegacyCategory, openProjectPriority, openProjectPhase, openProjectBudget, openProjectPhaseDefinition, openProjectWorkspace;
let openProjectCatalogWorkPackage;
let openProjectSharedSprintMetadata;
let openProjectCatalogRequests = 0;
let openProjectAssignee, openProjectWatchers, secondaryOpenProjectPackage, rejectFirstOpenProjectPatch, ignoreOpenProjectPatchAt;
let openProjectScheduleFlags, openProjectWorkPackageType, openProjectWorkPackageStatus;
let openProjectHierarchyLinks, openProjectRevisionRows, openProjectFileLinkRows;
let openProjectRepositoryRows;
let hierarchyWeight, hierarchySelection, hierarchyCatalogUnavailable, openProjectListChoice, openProjectScalarValues, openProjectVersionChoices, openProjectPrincipalChoices;
let openProjectCustomWriteVersion, openProjectCustomWrites, concurrentOpenProjectScalarValue;
let openProjectChoiceSchemasWithoutCatalogs;
let hierarchyExtraOptions, hierarchyFieldKey;
let openProjectCommentPosts, failOpenProjectCommentPost, moveOpenProjectCommentTarget;
let openProjectTimeMode;
let openProjectTimePatch, openProjectTimePatchCount, openProjectTimePosts, loseOpenProjectTimeResponse, removedOpenProjectTimeEntries, changedOpenProjectTimeNote;
let plankaCard, plankaWrites, movePlankaBeforeWrite;
let plankaLabelFixture, plankaMemberFixture;
let plankaChecklistFixture;
let plankaComments;
let plankaCommentWrites;
let failPlankaComment;
let deckCard, deckProfile, deckProfileReads;
let vikunjaTasks, vikunjaComments, vikunjaWrites;
let redmineIssue, redmineProfile, redmineProfileReads;
let kanboardTask;
let kanboardTaskWrites, kanboardMemberProfile;
let taigaMemberRows, taigaStoryAssignment;
let taigaStoryTitle, taigaTaskParent, taigaHistory, taigaFile, taigaFileError;
let gitlabScopedIssue;
test.beforeAll(async () => {
  requests = [];
  dueDates = new Map();
  openProjectRelations = [];
  jiraRelations = new Map();
  emptyProjects = new Set(['EMPTY']);
  heldResponses = [];
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const prefixedOpenProject = url.pathname.startsWith('/tracker/api/v3/');
    if (prefixedOpenProject) url.pathname = url.pathname.slice('/tracker'.length);
    const openProjectPrefix = prefixedOpenProject ? '/tracker' : '';
    const gitlabPath = '/api/v4/projects/team%2Fapp/issues';
    if (gitlabScopedIssue && [gitlabPath, gitlabPath + '/7'].includes(url.pathname)) {
      if (!['fixture', 'lane-fixture'].includes(req.headers['private-token'])) {
        res.writeHead(401).end();
        return;
      }
      const { issue, calls } = gitlabScopedIssue;
      calls.push([req.method, url.pathname, req.headers['private-token']]);
      const respond = body => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
      if (req.method === 'GET') return respond(url.pathname === gitlabPath ? [issue] : issue);
      if (req.method !== 'PUT' || url.pathname === gitlabPath) {
        res.writeHead(405).end();
        return;
      }
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const { state_event: event } = JSON.parse(raw);
        if (!['close', 'reopen'].includes(event)) {
          res.writeHead(400).end();
          return;
        }
        issue.state = event === 'close' ? 'closed' : 'opened';
        respond(issue);
      });
      return;
    }
    const attachmentMount = openProjectAttachmentFixture?.mount;
    const servedUnderMount = attachmentMount && url.pathname.startsWith(attachmentMount + '/');
    if (servedUnderMount) url.pathname = url.pathname.slice(attachmentMount.length);
    if (url.pathname.startsWith('/focalboard/api/v2/')) {
      const fixtureBoard = { id: 'release-board', teamId: 'team', title: 'Focalboard fixture', cardProperties: [
        { id: 'status', name: 'Status', type: 'select', options: [
          { id: 'review', value: 'Same name' }, { id: 'done', value: 'Same name' },
        ] },
      ] };
      const card = (id, title, properties) => ({
        id, title, type: 'card', boardId: fixtureBoard.id, parentId: fixtureBoard.id, fields: { properties },
      });
      const responses = {
        '/focalboard/api/v2/teams': [{ id: 'team' }],
        '/focalboard/api/v2/teams/team/boards': [fixtureBoard],
        '/focalboard/api/v2/boards/release-board': fixtureBoard,
        '/focalboard/api/v2/boards/release-board/blocks': [
          card('review-card', 'Review card', { status: 'review' }),
          card('done-card', 'Done card', { status: 'done' }),
          card('empty-card', 'Unassigned card', {}),
        ],
      };
      if (req.headers.authorization !== 'Bearer focalboard-fixture' ||
          req.headers['x-requested-with'] !== 'XMLHttpRequest' || !Object.hasOwn(responses, url.pathname)) {
        res.writeHead(404);
        res.end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(responses[url.pathname]));
      return;
    }
    const repositoryPath = '/api/v1/repos/scoped/reports/issues';
    if (repositoryIssueDetails && [repositoryPath, repositoryPath + '/comments'].includes(url.pathname)) {
      const fixture = repositoryIssueDetails;
      const issues = [1, 2].map(number => ({ number, id: number, title: `Repository issue ${number}`,
        state: fixture.state, labels: [{ name: fixture.label }] }));
      const comments = issues.map(({ number }) => ({
        id: number, body: fixture.comment, user: { login: 'author' },
        issue_url: `${base}${repositoryPath}/${number}`,
      }));
      return res.writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify(url.pathname === repositoryPath ? issues : comments));
    }
    if (url.pathname.startsWith('/redmine/')) {
      if (req.headers['x-redmine-api-key'] !== 'redmine-fixture') return res.writeHead(401).end();
      const project = { id: 7, name: 'Redmine fixture' };
      const payload = {
        '/redmine/projects/7.json': { project },
        '/redmine/issues.json': {
          issues: redmineIssue ? [{ ...redmineIssue, project }] : [],
          offset: 0, total_count: redmineIssue ? 1 : 0,
        },
        '/redmine/users/20.json': redmineProfile ? { user: redmineProfile } : undefined,
        '/redmine/issue_statuses.json': { issue_statuses: [{ id: 1, is_closed: false }, { id: 2, is_closed: true }] },
      }[url.pathname];
      if (url.pathname.startsWith('/redmine/users/')) redmineProfileReads += 1;
      if (!payload) return res.writeHead(404).end();
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload));
    }
    if (url.pathname === '/kanboard/jsonrpc.php' && req.method === 'POST') {
      if (req.headers.authorization !== 'Basic ' + Buffer.from('jsonrpc:kanboard-fixture').toString('base64')) {
        return res.writeHead(401).end();
      }
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const { method, id, params } = JSON.parse(raw);
        const project = { id: '7', name: 'Kanboard fixture' };
        if (method === 'updateTask') {
          kanboardTaskWrites.push(params);
          if (Object.hasOwn(params, 'title')) kanboardTask.title = params.title;
          if (Object.hasOwn(params, 'description')) kanboardTask.description = params.description;
        }
        const results = {
          getAllProjects: [project], getProjectById: project,
          getColumns: [{ id: '1', title: 'Doing' }], getAllCategories: [], getTaskTags: {}, getTaskMetadata: {}, getAllTaskFiles: [],
          getAllSubtasks: [], getAllComments: [], getAllTaskLinks: [], getAllExternalTaskLinks: [],
          getAllSwimlanes: [],
          getTask: kanboardTask, updateTask: true,
          getUser: params?.user_id === 20 ? kanboardMemberProfile ?? null : null,
          getAllTasks: Number(kanboardTask.is_active) === params?.status_id ? [kanboardTask] : [],
        };
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
          jsonrpc: '2.0', id, result: results[method],
        }));
      });
      return;
    }
    if (teamworkTasks && (url.pathname.startsWith('/projects/api/v3/') ||
        /^\/tasks\/72\/(?:complete|uncomplete|estimatedtime)\.json$/.test(url.pathname))) {
      if (req.headers.authorization !== 'Basic ' + Buffer.from('teamwork-key:').toString('base64')) {
        return res.writeHead(401).end();
      }
      const [task] = teamworkTasks;
      if (url.pathname === '/projects/api/v3/tasks/72.json') {
        if (req.method === 'GET') return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ task }));
        if (req.method === 'PATCH') {
          let raw = '';
          req.on('data', chunk => { raw += chunk; });
          req.on('end', () => {
            const body = JSON.parse(raw);
            teamworkWrites.push({ method: req.method, path: url.pathname, body });
            task.name = body.task.name;
            res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ task }));
          });
          return;
        }
      }
      if (req.method === 'PUT' && url.pathname === '/tasks/72/estimatedtime.json') {
        let raw = '';
        req.on('data', chunk => { raw += chunk; });
        req.on('end', () => {
          const body = JSON.parse(raw);
          teamworkWrites.push({ method: req.method, path: url.pathname, body });
          task.estimateMinutes = body.taskEstimatedMinutes;
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ STATUS: 'OK' }));
        });
        return;
      }
      if (req.method === 'PUT' && url.pathname.startsWith('/tasks/72/')) {
        teamworkWrites.push({ method: req.method, path: url.pathname });
        task.status = url.pathname.endsWith('/complete.json') ? 'completed' : 'active';
        return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ STATUS: 'OK' }));
      }
      const project = { id: 70, name: 'Teamwork fixture' };
      const meta = { page: { pageOffset: 0, hasMore: false } };
      const payload = {
        '/projects/api/v3/projects.json': { projects: [project], meta },
        '/projects/api/v3/projects/70.json': { project },
        '/projects/api/v3/tasklists.json': { tasklists: [
          { id: 71, projectId: 70, name: 'Milestones' }, { id: 73, projectId: 70, name: 'Empty list' },
        ], meta },
        '/projects/api/v3/projects/70/tasks.json': { tasks: teamworkTasks, meta, included: {
          ...(url.searchParams.get('include')?.split(',').includes('tags') ? { tags: { 6: { id: 6, name: 'Urgent' } } } : {}),
          ...(url.searchParams.get('include')?.split(',').includes('users') ? { users: { 21: { id: 21, firstName: 'Jo', lastName: 'Lee', email: 'jo.teamwork@example.test' } } } : {}),
        } },
      }[url.pathname];
      if (!payload) return res.writeHead(404).end();
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload));
    }
    const vikunjaPatch = /^\/vikunja\/api\/v2\/tasks\/(21|22)$/.exec(url.pathname);
    if (vikunjaPatch && req.method === 'PATCH') {
      if (req.headers.authorization !== 'Bearer vikunja-fixture' ||
          req.headers['content-type'] !== 'application/json-patch+json') return res.writeHead(400).end();
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const operations = JSON.parse(raw);
        const task = vikunjaTasks.find(item => item.id === Number(vikunjaPatch[1]));
        if (operations.some(op => op.op === 'test' && task[op.path.slice(1)] !== op.value)) {
          res.writeHead(409).end();
          return;
        }
        vikunjaWrites.push(operations);
        for (const { op, path, value } of operations) {
          if (op === 'replace') task[path.slice(1)] = value;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(task));
      });
      return;
    }
    if (url.pathname.startsWith('/vikunja/api/v1/')) {
      if (req.headers.authorization !== 'Bearer vikunja-fixture') return res.writeHead(401).end();
      const project = { id: 7, title: 'Vikunja fixture', views: [
        { id: 12, project_id: 7, view_kind: 'list', filter: { filter: 'done = false' } },
        { id: 13, project_id: 7, view_kind: 'table', filter: null },
      ] };
      const path = url.pathname.slice('/vikunja/api/v1'.length);
      let value;
      if (path === '/projects') value = [project];
      if (path === '/projects/7') value = project;
      if (path === '/projects/7/views/13/tasks') value = vikunjaTasks;
      if (path === '/tasks/21/comments') {
        if (vikunjaComments === undefined) return res.writeHead(403).end();
        value = vikunjaComments;
      }
      if (path === '/tasks/22/comments') value = [];
      if (!value) return res.writeHead(404).end();
      if (Array.isArray(value)) {
        res.setHeader('X-Pagination-Total-Pages', value.length ? '1' : '0');
        res.setHeader('X-Pagination-Result-Count', String(value.length));
      }
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));
    }
    if (url.pathname === '/nextcloud/ocs/v1.php/cloud/users/deck-user') {
      if (req.headers.authorization !== 'Basic ' + Buffer.from('deck-user:deck-app-password').toString('base64') ||
          req.headers['ocs-apirequest'] !== 'true' || url.searchParams.get('format') !== 'json') return res.writeHead(401).end();
      deckProfileReads += 1;
      if (!deckProfile) return res.writeHead(404).end();
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        ocs: { meta: { statuscode: 100 }, data: deckProfile },
      }));
    }
    const planeRoot = `/plane/api/v${planeApiVersion}/workspaces/our-team/projects/`;
    if (url.pathname.startsWith(planeRoot) && planeTask) {
      if (req.headers['x-api-key'] !== 'plane-fixture') return res.writeHead(401).end();
      const project = { id: planeProjectId, name: 'Plane fixture' };
      const path = url.pathname.slice(planeRoot.length);
      const envelope = data => planeApiVersion === 1 ? { results: data, next_page_results: false, next_cursor: null }
        : { data, has_more: false, next_cursor: null };
      const states = planeStates || [{ id: planeStateId, name: 'Review', group: 'started' }];
      const tasks = [planeParent, planeHidden ? null : planeTask].filter(Boolean).map(task =>
        planeApiVersion === 1 ? { ...task, project: task.project_id,
          state: states.find(state => state.id === task.state_id), parent: task.parent_id } : task);
      const body = path === '' ? envelope([project]) : path === planeProjectId + '/' ? project
        : path === planeProjectId + '/states/' ? envelope(states)
          : path === planeProjectId + '/work-items/' ? envelope(tasks) : undefined;
      if (!body) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
      return;
    }
    if (url.pathname.startsWith('/plane/api/')) return res.writeHead(404).end();
    const deckRoot = '/nextcloud/index.php/apps/deck/api/v1.0/boards';
    if (url.pathname === deckRoot || url.pathname.startsWith(deckRoot + '/')) {
      if (req.headers.authorization !== 'Basic ' + Buffer.from('deck-user:deck-app-password').toString('base64') ||
          req.headers['ocs-apirequest'] !== 'true') return res.writeHead(401).end();
      const board = { id: 7, title: 'Deck fixture' };
      const path = url.pathname.slice(deckRoot.length);
      const body = path === '' ? [board] : path === '/7' ? board : path === '/7/stacks'
        ? [{ id: 12, boardId: 7, title: 'Doing', cards: [deckCard] }] : undefined;
      if (!body) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
      return;
    }
    if (['/rest/api/2/project', '/api/v3/projects'].includes(url.pathname) && req.headers.authorization?.includes('import-only-fixture')) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify([{ key: 'DEMO', name: 'Imported demo' }]));
      return;
    }
    if (url.pathname === '/api/v3/projects' && req.headers.authorization === `Basic ${Buffer.from('apikey:import-only-fixture').toString('base64')}`) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ total: 1, _embedded: { elements: [{ id: 10, name: 'Imported demo' }] } }));
      return;
    }
    if (url.pathname === '/taiga/media/seal.txt' && url.searchParams.has('token') && !req.headers.authorization) {
      res.writeHead(taigaFileError ? 503 : 200, { 'Content-Type': 'text/plain' }).end('Test attachment contents');
      return;
    }
    if (url.pathname.startsWith('/taiga/api/v1/')) {
      if (req.headers.authorization !== 'Bearer taiga-fixture') {
        res.writeHead(401).end();
        return;
      }
      const resource = url.pathname.slice('/taiga/api/v1/'.length);
      const project = { id: 7, name: 'Taiga fixture', us_statuses: [] };
      const replies = {
        'users/me': { id: 2 },
        projects: [project],
        'projects/7': project,
        ...(taigaMemberRows ? { memberships: taigaMemberRows } : {}),
        'history/userstory/11': taigaHistory,
        'history/task/12': [],
        'userstories/attachments': taigaFile ? [taigaFile] : [],
        'tasks/attachments': [],
        'userstories/attachments/8': { id: 8, url: '/taiga/media/seal.txt?token=sync-fixture' },
        userstories: [{ id: 11, ref: 1, project: 7, subject: taigaStoryTitle, description: 'Story details', ...taigaStoryAssignment }],
        tasks: [{ id: 12, ref: 2, project: 7, subject: 'Taiga child', description: '', user_story: taigaTaskParent }],
        issues: [],
        epics: [],
      };
      if (!Object.hasOwn(replies, resource)) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(replies[resource]));
      return;
    }
    if (url.pathname === '/planka/api/access-tokens') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ item: 'session-token' }));
      return;
    }
    if (url.pathname === '/planka/api/access-tokens/me') {
      res.writeHead(204).end();
      return;
    }
    if (url.pathname === '/planka/api/boards/77') {
      const lists = [{ id: '81', name: 'Planka list', type: 'active' }, { id: '82', type: 'archive' }];
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        item: { id: '77', name: 'Planka fixture' }, included: { cards: [plankaCard], lists, ...plankaLabelFixture?.included, ...plankaChecklistFixture, ...plankaMemberFixture },
      }));
      return;
    }
    if (url.pathname === '/planka/api/comments/201' && req.method === 'DELETE' && plankaComments) {
      const index = plankaComments.items.findIndex(comment => comment.id === '201');
      const [item] = plankaComments.items.splice(index, 1);
      plankaCard.commentsTotal = plankaComments.items.length;
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ item }));
      return;
    }
    if (url.pathname === '/planka/api/comments/201' && req.method === 'PATCH' && plankaComments) {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const { text } = JSON.parse(raw);
        const item = plankaComments.items.find(comment => comment.id === '201');
        item.text = text;
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ item }));
      });
      return;
    }
    const plankaChecklistPost = /^\/planka\/api\/(cards|task-lists)\/([^/]+)\/(task-lists|tasks)$/.exec(url.pathname);
    if (req.method === 'POST' && plankaChecklistPost && plankaChecklistFixture) {
      const [, parentRoute, parentId, childRoute] = plankaChecklistPost;
      const isItem = parentRoute === 'task-lists';
      const rows = isItem ? plankaChecklistFixture.tasks : plankaChecklistFixture.taskLists;
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const payload = JSON.parse(raw);
        const item = { ...payload, id: `created-${childRoute}-${rows.length}`,
          [isItem ? 'taskListId' : 'cardId']: parentId };
        rows.push(item);
        if (payload.name === 'Unconfirmed list') { res.writeHead(500).end(); return; }
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ item }));
      });
      return;
    }
    const plankaChecklistPatch = /^\/planka\/api\/(task-lists|tasks)\/([^/]+)$/.exec(url.pathname);
    if (req.method === 'DELETE' && plankaChecklistPatch && plankaChecklistFixture) {
      const isList = plankaChecklistPatch[1] === 'task-lists';
      const rows = isList ? plankaChecklistFixture.taskLists : plankaChecklistFixture.tasks;
      const index = rows.findIndex(row => row.id === plankaChecklistPatch[2]);
      if (index < 0) { res.writeHead(404).end(); return; }
      const [item] = rows.splice(index, 1);
      if (isList) plankaChecklistFixture.tasks = plankaChecklistFixture.tasks.filter(row => row.taskListId !== item.id);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ item }));
      return;
    }
    if (req.method === 'PATCH' && plankaChecklistPatch && plankaChecklistFixture) {
      const rows = plankaChecklistPatch[1] === 'task-lists' ? plankaChecklistFixture.taskLists : plankaChecklistFixture.tasks;
      const item = rows.find(row => row.id === plankaChecklistPatch[2]);
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        if (!item) { res.writeHead(404).end(); return; }
        Object.assign(item, JSON.parse(raw));
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ item }));
      });
      return;
    }
    if (url.pathname === '/planka/api/cards/90/comments' && req.method === 'POST' && plankaCommentWrites) {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const { text } = JSON.parse(raw);
        plankaCommentWrites.push(text);
        const item = { id: String(200 + plankaCommentWrites.length), text, createdAt: new Date().toISOString() };
        plankaComments.items.push(item);
        plankaCard.commentsTotal = plankaComments.items.length;
        if (failPlankaComment) res.writeHead(500).end();
        else res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ item }));
      });
      return;
    }
    if (url.pathname === '/planka/api/cards/90/comments' && plankaComments) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(plankaComments));
      return;
    }
    if (url.pathname === '/planka/api/cards/90' && req.method === 'GET') {
      if (movePlankaBeforeWrite) plankaCard.listId = '82';
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        item: plankaCard, included: { cardLabels: plankaLabelFixture?.included.cardLabels },
      }));
      return;
    }
    if (url.pathname.startsWith('/planka/api/cards/90/card-labels') && plankaLabelFixture) {
      plankaLabelFixture.writes.push(req.method);
      if (plankaLabelFixture.writeLink && req.method === 'POST') {
        const link = plankaLabelFixture.writeLink;
        let raw = '';
        req.on('data', chunk => { raw += chunk; });
        req.on('end', () => {
          if (JSON.parse(raw).labelId !== link.labelId) return res.writeHead(422).end();
          plankaLabelFixture.included.cardLabels.push(link);
          res.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify({ item: link }));
        });
      } else res.writeHead(500).end();
      return;
    }
    if (url.pathname === '/planka/api/cards/90' && req.method === 'PATCH') {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const body = JSON.parse(raw);
        plankaWrites.push({ body, authorization: req.headers.authorization });
        Object.assign(plankaCard, body);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ item: plankaCard }));
      });
      return;
    }
    if (url.pathname === '/api/v3/projects/927') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 927, name: 'OpenProject relation import' }));
      return;
    }
    if (['/api/v3/projects/relations/work_packages', '/api/v3/projects/927/work_packages'].includes(url.pathname)) {
      const filters = JSON.parse(url.searchParams.get('filters') || '[]');
      const ids = filters.some(filter => filter.status_id?.values.includes('7')) ? [1] : [1, 2];
      const elements = ids.map(id => ({ id, subject: `Work package ${id}`,
        _links: { relations: { href: `/api/v3/work_packages/${id}/relations` },
          ...(openProjectTimePosts ? { project: { href: '/api/v3/projects/927' } } : {}),
          ...(id === 2 && openProjectParent !== undefined ? { parent: { href: openProjectParent } } : {}) } }));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ total: elements.length, _embedded: { elements } }));
      return;
    }
    if (url.pathname === '/api/v3/time_entries/401' && openProjectTimePosts) {
      if (req.method === 'DELETE') {
        removedOpenProjectTimeEntries.push('401');
        res.writeHead(204).end();
        return;
      }
      const body = openProjectTimePosts[0];
      const respond = () => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        _type: 'TimeEntry', id: 401, ...body, ...openProjectTimePatch,
        ...(changedOpenProjectTimeNote ? { comment: { raw: 'Edited remotely' } } : {}),
        _links: { ...body._links, project: { href: '/api/v3/projects/927' },
          updateImmediately: { href: url.pathname, method: 'patch' },
          delete: { href: url.pathname, method: 'delete' } },
      }));
      if (req.method === 'PATCH') {
        let raw = '';
        req.on('data', chunk => { raw += chunk; });
        req.on('end', () => {
          openProjectTimePatchCount += 1;
          openProjectTimePatch = JSON.parse(raw);
          respond();
        });
      } else {
        respond();
      }
      return;
    }
    if (url.pathname === '/api/v3/time_entries' && req.method === 'POST' && openProjectTimePosts) {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const body = JSON.parse(raw);
        openProjectTimePosts.push(body);
        if (loseOpenProjectTimeResponse) {
          res.destroy();
          return;
        }
        res.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify({
          _type: 'TimeEntry', id: 401, ...body,
        }));
      });
      return;
    }
    if (url.pathname === '/api/v3/time_entries') {
      if (openProjectTimeMode === 'forbidden') {
        res.writeHead(403).end();
        return;
      }
      const filters = JSON.parse(url.searchParams.get('filters') || '[]');
      const entityIds = filters.find(filter => filter.entity_id)?.entity_id?.values;
      if (url.searchParams.get('sortBy') !== '[["id","asc"]]' ||
          (openProjectTimeMode !== undefined && JSON.stringify(entityIds) !== '["1"]')) {
        res.writeHead(400).end();
        return;
      }
      const entity = { href: '/api/v3/work_packages/1' };
      const elements = openProjectTimeMode === 'empty' ? [] : [
        { id: 1, hours: 'PT1H30M', spentOn: '2028-02-29', comment: { raw: 'Imported hours' }, _links: { entity } },
        { id: 2, hours: 'PT1H', ongoing: true, _links: { entity } },
      ];
      if (openProjectTimeMode === 'overflow') {
        elements.push(...Array.from({ length: 501 }, (_, index) => ({
          id: index + 3, hours: 'PT1H', spentOn: '2028-02-28', _links: { entity },
          ...(index === 0 ? { comment: { raw: '=1+1' } } : {}),
        })));
      }
      const start = (Number(url.searchParams.get('offset')) - 1) * 100;
      const page = elements.slice(start, start + 100);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ total: elements.length, _embedded: { elements: page } }));
      return;
    }
    if (url.pathname === '/api/v3/relations') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ total: openProjectRelations.length, _embedded: { elements: openProjectRelations } }));
      return;
    }
    if (url.pathname === '/api/v3/work_packages/1') {
      const project = openProjectTimePosts ? 927 : moveOpenProjectCommentTarget ? 11 : 10;
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ id: 1,
        _links: { project: { href: `/api/v3/projects/${project}` } } }));
      return;
    }
    if (url.pathname === '/api/v3/work_packages/1/activities' && req.method === 'POST') {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const data = JSON.parse(raw);
        openProjectCommentPosts.push(data);
        if (failOpenProjectCommentPost) return res.writeHead(503).end();
        const activity = { id: 174, comment: data.comment, _links: { workPackage: { href: '/api/v3/work_packages/1' } } };
        openProjectActivities.push(activity);
        res.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify(activity));
      });
      return;
    }
    if (url.pathname === '/api/v3/work_packages/1/revisions' && openProjectRevisionRows !== undefined) {
      if (openProjectRevisionRows === null) {
        res.writeHead(403).end();
        return;
      }
      res.end(JSON.stringify({ total: openProjectRevisionRows.length, count: openProjectRevisionRows.length,
        _embedded: { elements: openProjectRevisionRows } }));
      return;
    }
    if (openProjectRepositoryRows && Object.hasOwn(openProjectRepositoryRows, url.pathname)) {
      const rows = openProjectRepositoryRows[url.pathname];
      if (rows === null) {
        res.statusCode = 403;
        return res.end(JSON.stringify({ message: 'Repository access denied' }));
      }
      return res.end(JSON.stringify({ total: rows.length, count: rows.length, _embedded: { elements: rows } }));
    }
    if (prefixedOpenProject && url.pathname === '/api/v3/work_packages/1/file_links' && openProjectFileLinkRows !== undefined) {
      if (openProjectFileLinkRows === null) {
        res.writeHead(403).end();
        return;
      }
      res.end(JSON.stringify({ total: openProjectFileLinkRows.length, count: openProjectFileLinkRows.length,
        _embedded: { elements: openProjectFileLinkRows } }));
      return;
    }
    if (url.pathname === '/api/v3/work_packages/1/activities') {
      if (openProjectActivities === null) {
        res.writeHead(403).end();
        return;
      }
      const elements = openProjectActivities || [];
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ total: elements.length, _embedded: { elements } }));
      return;
    }
    if (url.pathname === '/api/v3/projects/811/work_packages') {
      const elements = openProjectCatalogWorkPackage ? [openProjectCatalogWorkPackage] : [];
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ total: elements.length, _embedded: { elements } }));
      return;
    }
    if (openProjectVersionMetadata && ['/api/v3/versions/81', '/api/v3/versions/81/form'].includes(url.pathname)) {
      const row = () => ({ id: 81, name: 'Unassigned OpenProject version', ...openProjectVersionMetadata,
        _links: { definingProject: { href: '/api/v3/projects/811' } } });
      if (req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(row()));
        return;
      }
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const fields = JSON.parse(raw);
        if (req.method === 'PATCH') Object.assign(openProjectVersionMetadata, fields);
        const response = req.method === 'POST'
          ? { _type: 'Form', _embedded: { payload: { ...row(), ...fields } } } : row();
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(response));
      });
      return;
    }
    if (url.pathname === '/api/v3/projects/811/versions' || url.pathname === '/api/v3/projects/811/sprints') {
      openProjectCatalogRequests++;
      const versions = url.pathname.endsWith('/versions');
      const elements = versions ? [
        { id: 81, name: 'Unassigned OpenProject version', ...openProjectVersionMetadata,
          _links: { definingProject: { href: '/api/v3/projects/811' } } },
        ...(openProjectCatalogWorkPackage ? [{ id: 84, name: openProjectCatalogWorkPackage._embedded?.version?.name || 'Unrelated version' }] : []),
      ] : [
        { id: 82, name: 'Unassigned OpenProject sprint', _links: { definingWorkspace: { href: '/api/v3/projects/811' } } },
        { id: 83, name: 'Shared OpenProject sprint', startDate: '2028-02-01', finishDate: '2028-03-01',
          ...openProjectSharedSprintMetadata, _links: { definingWorkspace: { href: '/api/v3/projects/999' } } },
      ];
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ total: elements.length, _embedded: { elements } }));
      return;
    }
    if ((url.pathname === '/api/v3/work_packages/41/watchers' ||
         (secondaryOpenProjectPackage && url.pathname === '/api/v3/work_packages/42/watchers')) && openProjectWatchers !== undefined) {
      if (openProjectWatchers === null) return res.writeHead(403).end();
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        total: openProjectWatchers.length, _embedded: { elements: openProjectWatchers },
      }));
      return;
    }
    if (url.pathname === '/api/v3/users/23' && openProjectAssignee) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(openProjectAssignee));
      return;
    }
    if (url.pathname === '/api/v3/projects/writeback/work_packages') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const elements = secondaryOpenProjectPackage ? [writablePackage, secondaryOpenProjectPackage] : [writablePackage];
      res.end(JSON.stringify({ total: elements.length, _embedded: { elements } }));
      return;
    }
    if (url.pathname === '/api/v3/work_packages/schemas/10-20') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        percentageDone: { writable: progressWritable, required: progressRequired },
        ...(writablePackage?.schedulingSchema || {}),
      }));
      return;
    }
    if (url.pathname === '/api/v3/projects/10/budgets' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        _type: 'Collection', total: 1, count: 1, _embedded: { elements: [
          { _type: 'Budget', id: 12, subject: 'Operations', _links: { self: { href: '/api/v3/budgets/12' } } },
        ] },
      }));
      return;
    }
    if (url.pathname === '/api/v3/projects/10/categories' && req.method === 'GET') {
      const categories = writablePackage?.categoryLabelChoices || [[14, 'Release'], [15, 'Ambiguous'], [16, 'Ambiguous']];
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        _type: 'Collection', total: categories.length, count: categories.length,
        _embedded: { elements: categories.map(([id, name]) => ({ _type: 'Category', id, name,
          _links: { self: { href: openProjectPrefix + '/api/v3/categories/' + id },
            project: { href: openProjectPrefix + '/api/v3/projects/10' } } })) },
      }));
      return;
    }
    if (url.pathname === '/api/v3/work_packages/41/form' && req.method === 'POST') {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const payload = JSON.parse(raw);
        if (prefixedOpenProject) {
          for (const field of ['observedInVersions', 'categories']) {
            if (payload._links?.[field]) payload._links[field] = payload._links[field].map(link => ({ href: openProjectPrefix + link.href }));
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
          _type: 'Form',
          _embedded: { payload, validationErrors: payload._links?.responsible?.href === '/api/v3/users/99'
            ? { responsible: { message: 'User is unavailable' } } : {}, schema: {
            assignee: { writable: true, required: false },
            responsible: { writable: true, required: false },
            dueDate: { type: 'Date' },
            observedInVersions: { writable: true, required: false, _links: { allowedValues: writablePackage?.observedVersionChoices } },
            budget: { writable: true, required: writablePackage?.requireBudget === true, _links: { allowedValues: { href: '/api/v3/projects/10/budgets' } } },
            category: { writable: true, required: false, _links: { allowedValues: { href: openProjectPrefix + '/api/v3/projects/10/categories' } } },
            ...(writablePackage?.categoryLabelChoices ? {
              categories: { writable: true, required: false, _links: { allowedValues: { href: openProjectPrefix + '/api/v3/projects/10/categories' } } },
            } : {}),
            projectPhase: { writable: true, required: false, _links: { allowedValues: [{ href: '/api/v3/project_phases/9', title: 'Delivery' }] } },
            type: { writable: true, _links: { allowedValues: [{ href: '/api/v3/types/9', title: 'Bug' }] } },
            status: { writable: true, _links: { allowedValues: [
              { href: '/api/v3/statuses/4', title: 'In progress' }, { href: '/api/v3/statuses/6', title: 'Done' },
            ] } },
            priority: { writable: true, _embedded: { allowedValues: [
              { name: 'High', _links: { self: { href: '/api/v3/priorities/7' } } },
            ] } },
          } },
        }));
      });
      return;
    }
    if (secondaryOpenProjectPackage && url.pathname === '/api/v3/work_packages/42' && req.method === 'PATCH') {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const body = JSON.parse(raw);
        openProjectWrites.push({ body, authorization: req.headers.authorization });
        if (rejectFirstOpenProjectPatch && openProjectWrites.length === 1) return res.writeHead(422).end();
        if (openProjectWrites.length === ignoreOpenProjectPatchAt) {
          return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(secondaryOpenProjectPackage));
        }
        if (body.lockVersion !== secondaryOpenProjectPackage.lockVersion) return res.writeHead(409).end();
        secondaryOpenProjectPackage.subject = body.subject;
        secondaryOpenProjectPackage.lockVersion += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(secondaryOpenProjectPackage));
      });
      return;
    }
    if (writablePackage && url.pathname === '/api/v3/work_packages/41' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(writablePackage));
      return;
    }
    if (url.pathname === '/api/v3/work_packages/41' && req.method === 'PATCH') {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const body = JSON.parse(raw);
        openProjectWrites.push({ body, authorization: req.headers.authorization });
        if (rejectFirstOpenProjectPatch && openProjectWrites.length === 1) return res.writeHead(422).end();
        if (openProjectWrites.length === ignoreOpenProjectPatchAt) {
          return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(writablePackage));
        }
        if (raceOpenProject) {
          writablePackage.subject = 'Concurrent remote title';
          writablePackage.lockVersion++;
        }
        if (body.lockVersion !== writablePackage.lockVersion) return res.writeHead(409).end();
        if (body.subject !== undefined) writablePackage.subject = body.subject;
        if (body._links?.budget) writablePackage._links.budget = body._links.budget.href === null
          ? { href: null } : { ...body._links.budget, title: 'Operations' };
        if (body._links?.category) writablePackage._links.category = body._links.category.href === null
          ? null : { ...body._links.category, title: 'Release' };
        if (body._links?.projectPhase) writablePackage._links.projectPhase = body._links.projectPhase.href === null
          ? { href: null } : { ...body._links.projectPhase, title: 'Delivery' };
        for (const field of ['assignee', 'responsible']) {
          if (body._links?.[field]) writablePackage._links[field] = body._links[field];
        }
        if (body._links?.type) writablePackage._links.type = { ...body._links.type, title: 'Bug' };
        if (body._links?.status) writablePackage._links.status = {
          ...body._links.status, title: body._links.status.href === '/api/v3/statuses/6' ? 'Done' : 'In progress',
        };
        if (body._links?.priority) writablePackage._links.priority = { ...body._links.priority, title: 'High' };
        if (body._links?.labels) {
          const priorLabels = writablePackage._links.labels;
          writablePackage._links.labels = body._links.labels.map(link => link.href === null
            ? { href: '/api/v3/labels/2', title: link.title.toLowerCase() }
            : priorLabels.find(prior => prior.href === link.href));
        }
        if (body._links?.categories) {
          const titles = new Map(writablePackage.categoryLabelChoices.map(([id, title]) => ['/api/v3/categories/' + id, title]));
          writablePackage._links.categories = body._links.categories.map(link =>
            ({ href: openProjectPrefix + link.href, title: titles.get(link.href) }));
        }
        if (body._links?.observedInVersions) {
          writablePackage._links.observedInVersions = body._links.observedInVersions.map(link =>
            writablePackage.observedVersionChoices.find(choice => choice.href === (prefixedOpenProject ? '/tracker' : '') + link.href));
        }
        if (body.description !== undefined) writablePackage.description = body.description;
        for (const field of ['startDate', 'dueDate', 'estimatedTime', 'remainingTime', 'storyPoints', 'scheduleManually', 'ignoreNonWorkingDays', 'duration', 'percentageDone']) {
          if (Object.hasOwn(body, field)) writablePackage[field] = body[field];
        }
        if (body.duration === 'P2D') writablePackage.duration = 'PT48H';
        writablePackage.lockVersion++;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(writablePackage));
      });
      return;
    }
    if (url.pathname === '/api/v3/workspaces/13/versions') {
      const offset = Number(url.searchParams.get('offset')) || 1;
      const id = 70 + offset;
      res.end(JSON.stringify({ _type: 'Collection', offset, count: 1, total: 2, _embedded: { elements: [
        { id, name: offset === 1 ? 'First release' : 'Second release', _links: { self: { href: '/api/v3/versions/' + id } } },
      ] } }));
      return;
    }
    if (['/api/v3/custom_options/31', '/api/v3/custom_options/32'].includes(url.pathname)) {
      const id = Number(url.pathname.split('/').pop());
      res.end(JSON.stringify({ _type: 'CustomOption', id, value: id === 31 ? 'Copper' : 'Silver',
        _links: { self: { href: url.pathname } },
      }));
      return;
    }
    if (url.pathname === '/api/v3/custom_options/999') {
      res.writeHead(404).end();
      return;
    }
    if (openProjectCustomWrites && url.pathname === '/api/v3/work_packages/18' && req.method === 'GET') {
      if (concurrentOpenProjectScalarValue !== undefined) {
        openProjectScalarValues.customField9 = concurrentOpenProjectScalarValue;
        concurrentOpenProjectScalarValue = undefined;
      }
      return res.end(JSON.stringify({
        id: 18, lockVersion: openProjectCustomWriteVersion, ...openProjectScalarValues,
        _links: {
          ...(openProjectListChoice === undefined ? {} : { customField8: { href: openProjectListChoice } }),
          ...(openProjectVersionChoices === undefined ? {} : { customField13: openProjectVersionChoices }),
          ...(openProjectPrincipalChoices === undefined ? {} : { customField14: openProjectPrincipalChoices }),
        },
      }));
    }
    if (openProjectCustomWrites && ['/api/v3/work_packages/18/form', '/api/v3/work_packages/18'].includes(url.pathname)) {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const body = JSON.parse(raw);
        if (body.lockVersion !== openProjectCustomWriteVersion) return res.writeHead(409).end();
        if (req.method === 'POST') {
          return res.end(JSON.stringify({ _type: 'Form', _embedded: {
            schema: {
              customField8: { name: 'Material', type: 'CustomOption', location: '_links', writable: true, required: false },
              customField9: { name: 'External count', type: 'Integer', writable: true, required: false },
              customField14: { name: 'Reviewers', type: '[]User', location: '_links', writable: true, required: false },
            },
            payload: body,
          } }));
        }
        expect(req.method).toBe('PATCH');
        openProjectCustomWrites.push(body);
        if (Object.hasOwn(body, 'customField9')) openProjectScalarValues.customField9 = body.customField9;
        if (body._links?.customField8) openProjectListChoice = body._links.customField8.href;
        if (body._links?.customField14) openProjectPrincipalChoices = body._links.customField14;
        openProjectCustomWriteVersion++;
        return res.end(JSON.stringify({
          id: 18, lockVersion: openProjectCustomWriteVersion, ...openProjectScalarValues, _links: body._links,
        }));
      });
      return;
    }
    if (url.pathname === '/api/v3/projects/13/work_packages') {
      res.end(JSON.stringify({ total: 1, _embedded: { elements: [{ id: 18, subject: 'List choice', lockVersion: openProjectCustomWriteVersion, ...openProjectScalarValues,
        _links: {
          ...(openProjectListChoice === undefined ? {} : { customField8: { href: openProjectListChoice } }),
          ...(openProjectVersionChoices === undefined ? {} : { customField13: openProjectVersionChoices }),
          ...(openProjectPrincipalChoices === undefined ? {} : { customField14: openProjectPrincipalChoices }),
        },
        _embedded: { schema: {
          customField8: { name: 'Material', type: 'CustomOption',
            ...(!openProjectChoiceSchemasWithoutCatalogs ? { _links: { allowedValues: [
              { href: '/api/v3/custom_options/30', title: 'Steel' },
            ] } } : {}),
          },
          [Object.hasOwn(openProjectScalarValues || {}, 'customField90') ? 'customField90' : 'customField9']:
            { name: 'External count', type: 'Integer' },
          customField10: { name: 'Externally approved', type: 'Boolean' },
          customField15: { name: 'External summary', type: 'String' },
          customField16: { name: 'Review timestamp', type: 'DateTime' },
          customField17: { name: 'Review notes', type: 'Formattable' },
          customField11: { name: 'Review day', type: 'Date' },
          customField12: { name: 'Review URL', type: 'Link' },
          customField14: { name: 'Reviewers', type: '[]User' },
          customField13: { name: 'Release targets', type: '[]Version',
            ...(!openProjectChoiceSchemasWithoutCatalogs ? { _links: { allowedValues: { href: '/api/v3/workspaces/13/versions' } } } : {}),
          },
        } },
      }] } }));
      return;
    }
    if (url.pathname === '/api/v3/projects/12/work_packages') {
      const field = hierarchyFieldKey || 'customField7';
      res.end(JSON.stringify({ total: 1, _embedded: { elements: [{ id: 1, subject: 'Hierarchy',
        ...(hierarchySelection === undefined ? {} : { _links: { [field]: { href: hierarchySelection } } }),
        _embedded: { schema: {
        [field]: { name: 'Impact', type: 'CustomField::Hierarchy::Item' },
      } } }] } }));
      return;
    }
    if (url.pathname.startsWith('/api/v3/custom_field_items/')) {
      const option = hierarchyExtraOptions?.find(item => item._links.self.href === url.pathname);
      if (option) res.end(JSON.stringify(option));
      else res.writeHead(403).end();
      return;
    }
    if (url.pathname === '/api/v3/custom_fields/7/items') {
      if (hierarchyCatalogUnavailable) { res.statusCode = 403; res.end('{}'); return; }
      if (url.searchParams.get('project') !== '12') { res.statusCode = 400; res.end('{}'); return; }
      const elements = [
        { label: 'High', weight: hierarchyWeight, _links: { self: { href: '/api/v3/custom_field_items/30' } } },
        { label: 'Low', weight: '1', _links: { self: { href: '/api/v3/custom_field_items/31' } } },
        ...(hierarchyExtraOptions || []),
      ];
      res.end(JSON.stringify({ total: elements.length, _embedded: { elements } }));
      return;
    }

    if (url.pathname === '/api/v3/statuses') {
      const elements = [4, 6].map(id => ({
        _type: 'Status', id, isClosed: id === 6, _links: { self: { href: '/api/v3/statuses/' + id } },
      }));
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        _type: 'Collection', total: elements.length, count: elements.length, _embedded: { elements },
      }));
      return;
    }
    if (servedUnderMount && url.pathname === '/api/v3/work_packages/1/attachments') {
      const fixture = openProjectAttachmentFixture;
      if (fixture.unavailable) return res.writeHead(403).end();
      const elements = fixture.files.map(({ id, name, contents }) => ({
        _type: 'Attachment', id, fileName: name, fileSize: Buffer.byteLength(contents), status: 'uploaded',
        digest: { algorithm: 'md5', hash: createHash('md5').update(contents).digest('hex') },
        _links: { container: { href: attachmentMount + '/api/v3/work_packages/1' } },
      }));
      return res.writeHead(200, { 'Content-Type': 'application/json' }).end(
        JSON.stringify({ total: elements.length, _embedded: { elements } }));
    }
    if (servedUnderMount && url.pathname.startsWith('/api/v3/attachments/')) {
      const fixture = openProjectAttachmentFixture;
      const file = fixture.files.find(({ id }) => url.pathname === `/api/v3/attachments/${id}/content`);
      if (req.headers.authorization !== 'Basic ' + Buffer.from('apikey:fixture').toString('base64')) {
        return res.writeHead(401).end();
      }
      fixture.downloads++;
      if (!file || fixture.failDownload) return res.writeHead(403).end();
      const bytes = fixture.staleDownload ? 'x'.repeat(Buffer.byteLength(file.contents)) : file.contents;
      return res.writeHead(200, { 'Content-Type': 'text/plain' }).end(bytes);
    }
    if (url.pathname === '/api/v3/projects/dates/work_packages') {
      const date = {
        ...(dueDates.has('openproject') ? { dueDate: dueDates.get('openproject') } : {}),
        ...(dueDates.has('startDate') ? { startDate: dueDates.get('startDate') } : {}),
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      const links = { _links: { project: { href: '/api/v3/projects/10' },
        ...(openProjectObservedVersions === undefined ? {} : { observedInVersions: openProjectObservedVersions }),
        ...(openProjectLabels === undefined ? {} : { labels: openProjectLabels }),
        ...(openProjectCategories === undefined ? {} : { categories: openProjectCategories }),
        ...(openProjectLegacyCategory === undefined ? {} : { category: openProjectLegacyCategory }),
        ...(openProjectPriority === undefined ? {} : { priority: openProjectPriority }),
        ...(openProjectBudget === undefined ? {} : { budget: openProjectBudget }),
        ...(openProjectPhaseDefinition === undefined ? {} : { projectPhaseDefinition: openProjectPhaseDefinition }),
        ...(openProjectWorkspace === undefined ? {} : { project: openProjectWorkspace }),
        ...(openProjectWorkPackageType === undefined ? {} : { type: openProjectWorkPackageType }),
        ...(openProjectWorkPackageStatus === undefined ? {} : { status: openProjectWorkPackageStatus }),
        ...(openProjectPhase === undefined ? {} : { projectPhase: openProjectPhase }),
        ...openProjectHierarchyLinks } };
      res.end(JSON.stringify({ total: 1, _embedded: { elements: [{ id: 1, subject: 'Dates', ...date, ...links, ...openProjectScheduleFlags }] } }));
      return;
    }
    if (url.pathname === '/rest/api/2/issue/904/editmeta') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        fields: { environment: { required: false, operations: ['set'] } },
      }));
      return;
    }
    if (url.pathname === '/rest/api/2/issue/904') {
      if (req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
          id: '904', key: 'ENVIRONMENT-1', fields: { environment: jiraEnvironment, project: { key: 'ENVIRONMENT' } },
        }));
        return;
      }
      if (req.method === 'PUT') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          if (!ignoreJiraEnvironmentEdit) jiraEnvironment = JSON.parse(body).fields.environment;
          res.writeHead(204).end();
        });
        return;
      }
    }
    if (/^\/rest\/api\/2\/issue\/VOTERS-[12]\/votes$/.test(url.pathname)) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(jiraVoters));
      return;
    }
    if (url.pathname === '/rest/api/2/issue/902/editmeta' && jiraLabelWriteFixture) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        fields: {
          priority: { required: jiraLabelWriteFixture.priorityRequired !== false, operations: ['set'], allowedValues: [{ id: '2', name: 'Low' }] },
          components: { required: false, operations: jiraLabelWriteFixture.denyComponentEdit ? [] : ['set'], allowedValues: [{ id: '4', name: 'Frontend' }] },
          fixVersions: { required: false, operations: ['set'], allowedValues: [{ id: '6', name: 'Later' }] },
          versions: { required: false, operations: ['set'], allowedValues: [{ id: '8', name: '2.0' }] },
        },
      }));
      return;
    }
    if (url.pathname === '/rest/api/2/issue/902' && jiraLabelWriteFixture) {
      const fixture = jiraLabelWriteFixture;
      if (req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
          id: '902', key: 'LABELWRITE-1', fields: { project: { key: 'LABELWRITE' }, summary: fixture.summary || 'Labels',
            labels: fixture.remote, priority: fixture.priority, ...fixture.options },
        }));
        return;
      }
      if (req.method === 'PUT') {
        let raw = '';
        req.on('data', chunk => { raw += chunk; });
        req.on('end', () => {
          const body = JSON.parse(raw);
          fixture.writes.push(body);
          if (body.fields?.summary) {
            fixture.summary = body.fields.summary;
            return res.writeHead(204).end();
          }
          if (fixture.reject) return res.writeHead(409).end();
          if (body.fields?.priority?.id === '2') fixture.priority = { id: '2', name: 'Low' };
          if (body.fields?.priority === null) fixture.priority = null;
          for (const [field, name] of Object.entries({ components: 'Frontend', fixVersions: 'Later', versions: '2.0' })) {
            if (body.fields?.[field]) {
              fixture.options[field] = body.fields[field].map(({ id }) =>
                fixture.options[field].find(option => option.id === id) || { id, name });
            }
          }
          const labels = new Set(fixture.remote);
          for (const op of body.update?.labels || []) {
            if (op.add) labels.add(op.add);
            else labels.delete(op.remove);
          }
          fixture.remote = [...labels];
          res.writeHead(204).end();
        });
        return;
      }
    }
    const transitionIssue = url.pathname === '/rest/api/2/issue/901/transitions' ? writableJiraIssue
      : url.pathname === '/rest/api/2/issue/903/transitions' ? secondaryJiraIssue : undefined;
    if (transitionIssue?.transitions) {
      if (req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ transitions: transitionIssue.transitions }));
        return;
      }
      if (req.method === 'POST') {
        let body = '';
        req.on('data', chunk => { body += chunk; });
        req.on('end', () => {
          const { transition, fields } = JSON.parse(body);
          const destination = transitionIssue.transitions.find(row => row.id === transition.id);
          if (!destination) return res.writeHead(400).end();
          jiraWrites.push({ transition, ...(fields ? { fields } : {}) });
          if (ignoreFirstJiraTransition && jiraWrites.length === 1) return res.writeHead(204).end();
          transitionIssue.fields.status = destination.to;
          if (fields?.resolution) transitionIssue.fields.resolution = destination.fields.resolution.allowedValues
            .find(option => option.id === fields.resolution.id);
          if (destination.clearsResolution) transitionIssue.fields.resolution = null;
          res.writeHead(204).end();
        });
        return;
      }
    }
    if (url.pathname === '/rest/api/2/issue/JIRAWB-1/remotelink' && writableJiraIssue) {
      res.writeHead(writableJiraIssue.webLinkStatus || 200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify(writableJiraIssue.webLinks || []));
      return;
    }
    if (url.pathname === '/rest/api/2/project/JIRAWB/versions' && writableJiraIssue?.fixVersionOptions) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(writableJiraIssue.fixVersionOptions));
      return;
    }
    if (url.pathname === '/rest/api/2/issue/901/editmeta') {
      if (writableJiraIssue?.denyStartDateEditMetadata) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        fields: { customfield_105: { schema: { type: 'date' }, operations: ['set'], required: false },
          customfield_100: { schema: { type: 'number' }, operations: ['set'], required: false },
          duedate: { schema: { type: 'date' }, operations: ['set'], required: false },
          timetracking: { operations: ['edit'] },
          ...(writableJiraIssue?.peopleEditMetadata || {}),
          ...(writableJiraIssue?.fixVersionOptions ? { fixVersions: {
            operations: ['set'], required: false, allowedValues: writableJiraIssue.fixVersionOptions,
          } } : {}),
          ...(writableJiraIssue?.resolutionOptions ? { resolution: {
            operations: ['set'], allowedValues: writableJiraIssue.resolutionOptions,
          } } : {}),
          ...(writableJiraIssue?.issueTypeOptions ? { issuetype: {
            operations: ['set'], required: true, allowedValues: writableJiraIssue.issueTypeOptions,
          } } : {}) },
      }));
      return;
    }
    const jiraIssue = url.pathname === '/rest/api/2/issue/901' ? writableJiraIssue
      : url.pathname === '/rest/api/2/issue/903' ? secondaryJiraIssue : undefined;
    if (jiraIssue) {
      if (req.method === 'GET') {
        if (changeJiraBeforeWrite) jiraIssue.fields.summary = 'New Jira title';
        if (changeJiraEstimateBeforeWrite) {
          const [field, seconds] = changeJiraEstimateBeforeWrite;
          jiraIssue.fields.timetracking[field] = seconds;
          changeJiraEstimateBeforeWrite = undefined;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(jiraIssue));
        return;
      }
      if (req.method === 'PUT') {
        let raw = '';
        req.on('data', chunk => { raw += chunk; });
        req.on('end', () => {
          jiraWrites.push({ body: JSON.parse(raw), authorization: req.headers.authorization });
          if (rejectFirstJiraPut && jiraWrites.length === 1) return res.writeHead(400).end();
          const fields = { ...jiraWrites.at(-1).body.fields };
          if (jiraIssue.ignoreReporterEdit) delete fields.reporter;
          if (jiraIssue.ignoreSummaryEdit) delete fields.summary;
          if (jiraIssue.ignoreFixVersionEdit) delete fields.fixVersions;
          Object.assign(jiraIssue.fields, fields);
          const fixVersions = fields.fixVersions;
          if (fixVersions) jiraIssue.fields.fixVersions =
            fixVersions.map(({ id }) => jiraIssue.fixVersionOptions.find(option => option.id === id));
          const resolution = jiraWrites.at(-1).body.fields?.resolution;
          if (resolution) jiraIssue.fields.resolution =
            jiraIssue.resolutionOptions.find(option => option.id === resolution.id);
          const issueType = jiraWrites.at(-1).body.fields?.issuetype;
          if (issueType) jiraIssue.fields.issuetype =
            jiraIssue.issueTypeOptions.find(option => option.id === issueType.id);
          if (issueType && jiraIssue.typeChangeStatus) jiraIssue.fields.status = jiraIssue.typeChangeStatus;
          const edit = jiraWrites.at(-1).body.update?.timetracking?.[0]?.edit;
          for (const [field, duration] of Object.entries(edit || {})) {
            if (jiraIssue.ignoreEstimateEdit === field) continue;
            jiraIssue.fields.timetracking[field + 'Seconds'] = Number.parseInt(duration, 10) * 60;
          }
          res.writeHead(204).end();
        });
        return;
      }
    }
    if (url.pathname === '/rest/api/2/project/COMMENTS') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ key: 'COMMENTS', projectTypeKey: 'software' }));
      return;
    }
    if (url.pathname === '/rest/api/2/issue/880') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ id: '880', key: 'COMMENTS-1',
        fields: { project: { key: 'COMMENTS' }, security: null } }));
      return;
    }
    if (url.pathname === '/rest/api/2/issue/880/comment' && req.method === 'POST') {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const { body } = JSON.parse(raw);
        jiraCommentPosts.push(body);
        if (failJiraCommentPost) return res.writeHead(503).end();
        jiraComments.push({ id: '190', body, author: { displayName: 'Sync account' } });
        res.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify({ id: '190' }));
      });
      return;
    }
    if (/^\/rest\/api\/2\/issue\/880\/comment\/19[01]$/.test(url.pathname) && jiraCommentEdits) {
      const row = jiraComments.find(comment => comment.id === url.pathname.split('/').pop());
      if (req.method === 'PUT') {
        let raw = '';
        req.on('data', chunk => { raw += chunk; });
        req.on('end', () => {
          const { body } = JSON.parse(raw);
          jiraCommentEdits.push(body);
          row.body = body;
          res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(row));
        });
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(row));
      }
      return;
    }
    if (url.pathname === '/rest/api/2/issue/COMMENTS-1/comment' ||
        (includeSecondCommentIssue && url.pathname === '/rest/api/2/issue/COMMENTS-2/comment')) {
      if (jiraComments === null) {
        res.writeHead(403).end();
        return;
      }
      const startAt = Number(url.searchParams.get('startAt'));
      const comments = jiraComments.slice(startAt, startAt + 1);
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ startAt, total: jiraComments.length, comments }));
      return;
    }
    if (jiraServicePosts && url.pathname === '/rest/api/2/issue/903') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        id: '903', key: 'DESK-1', fields: { project: { key: 'DESK' }, security: null },
      }));
      return;
    }
    if (jiraServicePosts && url.pathname === '/rest/api/2/issue/905') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        id: '905', key: 'DESK-2', fields: { project: { key: 'DESK' }, security: { id: '1' } },
      }));
      return;
    }
    if (jiraServicePosts && url.pathname === '/rest/servicedeskapi/request/903') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ issueId: '903', issueKey: 'DESK-1' }));
      return;
    }
    if (jiraServicePosts && url.pathname === '/rest/servicedeskapi/request/903/comment/240') {
      const row = jiraServiceComments.find(comment => comment.id === '240');
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(row));
      return;
    }
    if (jiraServicePosts && url.pathname === '/rest/api/2/issue/903/comment/240') {
      const row = jiraServiceComments.find(comment => comment.id === '240');
      const respond = () => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(row));
      if (req.method === 'PUT') {
        let raw = '';
        req.on('data', chunk => { raw += chunk; });
        req.on('end', () => {
          const payload = JSON.parse(raw);
          jiraServiceEdits.push(payload);
          row.body = payload.body;
          respond();
        });
      } else {
        respond();
      }
      return;
    }
    if (jiraServicePosts && req.method === 'POST' && url.pathname === '/rest/servicedeskapi/request/903/comment') {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const payload = JSON.parse(raw);
        jiraServicePosts.push(payload);
        const row = { ...payload, id: '240' };
        jiraServiceComments.push(row);
        res.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify(row));
      });
      return;
    }
    if (url.pathname === '/rest/api/2/field') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify([
        { id: 'customfield_105', name: 'Start date', schema: { type: 'date' } },
        { id: 'customfield_44', schema: { custom: 'com.pyxis.greenhopper.jira:gh-sprint' } },
      ]));
      return;
    }
    if (writableJiraIssue?.sprintOptions && url.pathname === '/rest/agile/1.0/board' && url.searchParams.get('projectKeyOrId') === 'JIRAWB') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ startAt: 0, isLast: true, values: [{ id: 8 }] }));
      return;
    }
    if (writableJiraIssue?.sprintOptions && url.pathname === '/rest/agile/1.0/board/8/sprint') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        startAt: 0, isLast: true, values: writableJiraIssue.sprintOptions,
      }));
      return;
    }
    if (writableJiraIssue?.sprintOptions && req.method === 'POST' &&
        ['/rest/agile/1.0/sprint/31/issue', '/rest/agile/1.0/backlog/issue'].includes(url.pathname)) {
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const body = JSON.parse(raw);
        jiraWrites.push({ path: url.pathname, body });
        if (jiraWrites.length === writableJiraIssue.ignoreSprintMoveAt) return res.writeHead(204).end();
        const issue = [writableJiraIssue, secondaryJiraIssue].find(item => item?.id === body.issues[0]);
        const [future, closed] = writableJiraIssue.sprintOptions;
        issue.fields.customfield_44 = url.pathname.includes('/backlog/') ? [closed] : [closed, future];
        res.writeHead(204).end();
      });
      return;
    }
    if (url.pathname === '/rest/agile/1.0/board' && url.searchParams.get('projectKeyOrId') === 'EMPTY') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ startAt: 0, isLast: true, values: [{ id: 2 }] }));
      return;
    }
    if (url.pathname === '/rest/agile/1.0/sprint/32' && jiraCatalogSprintWrites) {
      if (req.method === 'GET') return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(jiraFutureSprint()));
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const payload = JSON.parse(raw);
        jiraCatalogSprintWrites.push(payload);
        jiraFutureSprintMetadata = { ...jiraFutureSprintMetadata, ...payload };
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(jiraFutureSprint()));
      });
      return;
    }
    if (url.pathname === '/rest/agile/1.0/board/2/sprint') {
      const startAt = Number(url.searchParams.get('startAt'));
      const page = startAt === 0 ? { startAt, total: 2, isLast: false, values: [
        { id: 33, originBoardId: 2, name: 'Closed catalog sprint', state: 'closed',
          startDate: '2028-02-01T10:00:00Z', activatedDate: '2028-02-02T10:00:00Z',
          endDate: '2028-02-14T10:00:00Z', completeDate: '2028-02-15T10:00:00Z' },
        { id: 34, originBoardId: 3, name: 'Foreign sprint', state: 'future' },
      ] } : { startAt, total: 3, isLast: true, values: [
        jiraFutureSprint(),
      ] };
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(page));
      return;
    }
    if (writableJiraIssue?.fixVersionOptions && /^\/rest\/api\/2\/version\/[79]$/.test(url.pathname)) {
      const row = writableJiraIssue.fixVersionOptions.find(version => version.id === url.pathname.split('/').at(-1));
      if (req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(row));
        return;
      }
      let raw = '';
      req.on('data', chunk => { raw += chunk; });
      req.on('end', () => {
        const body = JSON.parse(raw);
        jiraWrites.push({ path: url.pathname, body });
        if (jiraWrites.length === writableJiraIssue.ignoreVersionWriteAt) {
          return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(row));
        }
        Object.assign(row, body);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(row));
      });
      return;
    }
    if (url.pathname === '/rest/api/2/project/EMPTY/versions') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify([
        { id: '701', name: 'Unassigned Jira release', description: 'Project notes', archived: jiraProjectReleaseArchived, startDate: Date.UTC(2028, 1, 29), releaseDate: Date.UTC(2028, 2, 1) },
      ]));
      return;
    }
    if (url.pathname === '/rest/api/2/project/DESK') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ key: 'DESK', projectTypeKey: 'service_desk' }));
      return;
    }
    if (/^\/rest\/servicedeskapi\/request\/DESK-[12]\/comment$/.test(url.pathname)) {
      const second = url.pathname.includes('DESK-2');
      if (second && secondJiraServiceRequestMissing) {
        res.writeHead(404).end();
        return;
      }
      const rows = second ? [{ id: '204', body: 'Second request reply', public: true }] : jiraServiceComments;
      if (url.searchParams.get('public') !== 'true' || url.searchParams.get('internal') !== 'false') {
        res.writeHead(400).end();
        return;
      }
      const start = Number(url.searchParams.get('start'));
      const values = rows.slice(start, start + 1);
      const isLastPage = start + values.length === rows.length;
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ start, values, isLastPage }));
      return;
    }
    if (url.pathname === '/rest/api/2/project/LABELWRITE/components' && jiraLabelWriteFixture) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(jiraLabelWriteFixture.options.components));
      return;
    }
    if (url.pathname === '/rest/api/2/project/LABELS/components') {
      if (jiraComponentCatalogForbidden) {
        res.writeHead(403).end();
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify([
        { id: '23', name: 'Unassigned component', description: 'Project catalog only' },
      ]));
      return;
    }
    const project = url.searchParams.get('jql')?.replace('project=', '');
    if (project === 'CARDSCOPE') cardScopeAuthorizations?.push(req.headers.authorization);
    if (project === 'HISTORY' && jiraHistoryFixture) {
      const expand = url.searchParams.get('expand');
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        startAt: 0, total: 2, issues: [1, 2].map(id => ({
          key: `HISTORY-${id}`, fields: { summary: `History issue ${id}`, security: null },
          ...(expand === 'changelog' ? { changelog: jiraHistoryFixture } : {}),
        })),
      }));
      return;
    }
    if (project === 'ENVIRONMENT') {
      const requested = url.searchParams.get('fields')?.split(',').includes('environment');
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        startAt: 0, total: 1, issues: [{ id: '904', key: 'ENVIRONMENT-1',
          fields: { summary: 'Environment', security: null, ...(requested ? { environment: jiraEnvironment } : {}) } }],
      }));
      return;
    }
    if (project === 'LABELWRITE' && jiraLabelWriteFixture) {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
        startAt: 0, total: 1, issues: [{ id: '902', key: 'LABELWRITE-1',
          fields: { summary: jiraLabelWriteFixture.summary || 'Labels', security: null, labels: jiraLabelWriteFixture.search, priority: jiraLabelWriteFixture.priority,
            ...jiraLabelWriteFixture.options } }],
      }));
      return;
    }
    requests.push({ project, auth: req.headers.authorization });
    // Deliberately overlapping external IDs exercise project-scoped matching.
    const issues = (emptyProjects.has(project) || project?.startsWith('"EMPTY" AND ')) ? [] : [{ key: ['COMMENTS', 'DESK', 'VOTERS'].includes(project) ? `${project}-1` : 'SAME-1', fields: {
      summary: project === 'PREVIEW' ? '<script>source title</script>' : (project === 'CARDSCOPE' && cardScopeTitles?.[0]) || `${project} issue`,
      description: '', status: { name: project === 'VOTES' && jiraSourceStatus ? jiraSourceStatus : 'Open' },
      ...(project === 'LABELS' && jiraLabels !== undefined ? { labels: jiraLabels } : {}),
      ...(project === 'EMPTY' ? { closedSprints: [{ id: 33, name: 'Closed catalog sprint', state: 'closed' }] } : {}),
      ...(project === 'VOTES' && jiraSourceUpdated !== undefined && url.searchParams.get('fields')?.split(',').includes('updated')
        ? { updated: jiraSourceUpdated } : {}),
      ...(project === 'VOTES' && jiraWatchCount !== undefined && url.searchParams.get('fields')?.split(',').includes('watches')
        ? { watches: { watchCount: jiraWatchCount } } : {}),
      ...(project === 'VOTES' && jiraVoteCount !== undefined && url.searchParams.get('fields')?.split(',').includes('votes')
        ? { votes: { votes: jiraVoteCount } } : {}),
      ...(project === 'VOTES' && jiraEnvironment !== undefined && url.searchParams.get('fields')?.split(',').includes('environment')
        ? { environment: jiraEnvironment } : {}),
      ...(project === 'DATES' && dueDates.has('jira') ? { duedate: dueDates.get('jira') } : {}),
      ...(project === 'PREVIEW' ? { labels: ['private-label'], timespent: 0,
        attachment: [{ filename: 'private-attachment-name' }],
        customfield_12345: { value: 'private-custom-value' },
        '<script>extension</script>': 'private-unknown-value' } : {}),
    } }];
    if (project === 'EMPTY' && issues.length && url.searchParams.get('expand') === 'changelog') {
      issues[0].fields.security = null;
      issues[0].changelog = { startAt: 0, total: 0, histories: [] };
      issues.push({ key: 'SAME-2', fields: { summary: 'Sprint history only', security: null }, changelog: {
        startAt: 0, total: 1, histories: [{ id: '90', created: '2028-02-05T10:00:00Z',
          items: [{ field: 'Sprint', fieldId: 'customfield_44', fromString: 'Closed catalog sprint', to: '32' }] }],
      } });
    }
    if (project === 'DESK' && jiraServicePosts) {
      issues[0].id = '903';
      issues[0].fields.security = null;
    }
    if (project === 'CARDSCOPE' && issues.length) issues.push({ key: 'SAME-2', fields: { summary: cardScopeTitles?.[1] || 'Other issue' } });
    if (project === 'DESK') issues.push({ id: '905', key: 'DESK-2', fields: { summary: 'Second service issue' } });
    if (project === 'COMMENTS') {
      issues[0].id = '880';
      issues[0].fields.security = null;
      if (includeSecondCommentIssue) issues.push({ id: '881', key: 'COMMENTS-2',
        fields: { summary: 'Other comment issue', security: null } });
    }
    if (project === 'VOTERS') issues.push({ key: 'VOTERS-2',
      fields: { summary: 'Other voter issue', security: null } });
    if (project === 'JIRAWB') {
      issues.splice(0, issues.length, writableJiraIssue);
      if (secondaryJiraIssue) issues.push(secondaryJiraIssue);
    }
    if (project === 'LINKS') {
      issues[0].fields.issuelinks = jiraRelations.get('SAME-1');
      issues[0].fields.description = { type: 'doc', version: 1, content: [{ type: 'heading', attrs: { level: 2 }, content: [
        { type: 'text', text: 'A formatted description', marks: [{ type: 'strong' }] },
      ] }, { type: 'codeBlock', attrs: { language: 'js' }, content: [
        { type: 'text', text: 'const answer = 42;' },
      ] }, { type: 'bulletList', content: [{ type: 'listItem', content: [
        { type: 'paragraph' },
        { type: 'codeBlock', attrs: { language: 'js' }, content: [{ type: 'text', text: 'const ready = true;' }] },
      ] }, { type: 'listItem', content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Parent step' }] },
        { type: 'orderedList', attrs: { order: 0 }, content: [{ type: 'listItem', content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Nested step' }] },
        ] }] },
        { type: 'paragraph' },
        { type: 'orderedList', attrs: { order: 4 }, content: [{ type: 'listItem', content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Separate nested step' }] },
        ] }] },
      ] }] }] };
      issues[0].id = '301';
      issues.push({ id: '302', key: 'SAME-2', fields: { summary: 'Target', issuelinks: jiraRelations.get('SAME-2'), parent: jiraParent } });
    }
    if (project === 'SCOPED') issues.push({ key: 'SAME-2', fields: {
      summary: 'Hidden source title', description: 'Hidden source description', status: { name: 'Open' },
    } });
    for (const issue of issues) {
      if (!Object.hasOwn(issue.fields, 'security')) issue.fields.security = null;
    }
    if (project === 'SECURITY') issues[0].fields.security = jiraIssueSecurity ?? null;
    const respond = () => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ startAt: 0, total: issues.length, issues }));
    };
    if (project === 'CONCURRENT') {
      heldResponses.push(respond);
    } else respond();
  });
  // Where WeKan can reach it, in Docker on macOS too (helpers/reachable-server.cjs).
  base = await listenReachable(server);
});
test.afterAll(async () => { await new Promise(resolve => server.close(resolve)); });

test('List Sync matches Redmine assignees to verified board members', async ({ boardPage: page, user, board }) => {
  const listId = board.listIds[0];
  const email = 'redmine-owner@example.test';
  const read = () => db.findOne('cards', { listId, syncExternalId: '42' });
  redmineIssue = { id: 42, subject: 'Redmine issue', is_private: false, assigned_to: { id: 20 } };
  redmineProfile = { id: 20, mail: email };
  redmineProfileReads = 0;
  try {
    db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address: email, verified: true }] } });
    await call(page, 'setListSyncSource', listId, {
      type: 'redmineapi', url: base + '/redmine', projectKey: '7',
      token: 'redmine-fixture', fields: ['title', 'redminePeople'],
    });
    await openSync(page, listId);
    await expect(page.locator('.js-toggle-sync-field[data-field="redminePeople"]')).toContainText('Members');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ redminePeopleUpdated: 1 });
    const card = read();
    expect(card).toMatchObject({ members: [user.id], redmineSyncedMemberIds: [user.id] });

    redmineProfile = undefined;
    expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ updated: 0 });
    expect(read().members).toEqual([user.id]);

    redmineIssue.is_private = true;
    const profileReads = redmineProfileReads;
    const { preview } = await call(page, 'previewCardListSync', card._id);
    expect(preview.items).toMatchObject([{ fields: ['members'] }]);
    expect(read().members).toEqual([user.id]);
    expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ redminePeopleUpdated: 1 });
    expect(read()).toMatchObject({ members: [], redmineSyncedMemberIds: [] });
    expect(redmineProfileReads).toBe(profileReads);
  } finally {
    redmineIssue = redmineProfile = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Redmine List Sync mirrors tracker labels and status completion', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const local = { _id: db.uid('redmine-local-label'), name: 'Local label', color: 'blue' };
  const read = () => db.findOne('cards', { listId, syncExternalId: '42' });
  const labelId = name => db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === name)?._id;
  redmineIssue = { id: 42, subject: 'Redmine issue', is_private: false,
    tracker: { id: 1, name: 'Feature' }, status: { id: 2, name: 'Resolved' } };
  try {
    db.updateOne('boards', { _id: board.boardId }, { $push: { labels: local } });
    await call(page, 'setListSyncSource', listId, {
      type: 'redmineapi', url: base + '/redmine', projectKey: '7',
      token: 'redmine-fixture', fields: ['title', 'labels', 'dueComplete'],
    });
    await openSync(page, listId);
    await expect(page.locator('.js-toggle-sync-field[data-field="labels"]')).toBeVisible();
    expect(await syncWhenIdle(page, listId)).toMatchObject({ created: 1, details: { labels: 1 } });
    const feature = labelId('Feature');
    expect(feature).toBeTruthy();
    expect(read()).toMatchObject({ labelIds: [feature], syncLabelIds: [feature], dueComplete: true });
    db.updateOne('cards', { _id: read()._id }, { $push: { labelIds: local._id } });

    delete redmineIssue.tracker;
    delete redmineIssue.status;
    expect(await syncWhenIdle(page, listId)).toMatchObject({ details: { labels: 0 } });
    expect(read().labelIds).toEqual(expect.arrayContaining([feature, local._id]));
    expect(read().dueComplete).toBe(true);
    redmineIssue.tracker = { id: 2, name: 'Bug' };
    redmineIssue.status = { id: 1, name: 'Active' };
    const { preview } = await call(page, 'previewListSync', listId);
    expect(preview.items).toContainEqual(expect.objectContaining({ action: 'update', fields: expect.arrayContaining(['labels']) }));
    expect(await syncWhenIdle(page, listId)).toMatchObject({ details: { labels: 1 } });
    const bug = labelId('Bug');
    expect(bug).toBeTruthy();
    expect(read()).toMatchObject({ labelIds: [local._id, bug], syncLabelIds: [bug], dueComplete: false });
  } finally {
    redmineIssue = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

for (const provider of ['taiga', 'kanboard']) {
  test(`List Sync matches ${provider} assignees to verified board members`, async ({ boardPage: page, user, board }) => {
    const taiga = provider === 'taiga';
    const listId = board.listIds[0];
    const externalId = taiga ? 'us-1' : '42';
    const field = taiga ? 'taigaPeople' : 'kanboardPeople';
    const ownership = taiga ? 'taigaSyncedMemberIds' : 'kanboardSyncedMemberIds';
    const count = taiga ? 'taigaPeopleUpdated' : 'kanboardPeopleUpdated';
    const email = 'provider-owner@example.test';
    const read = () => db.findOne('cards', { listId, syncExternalId: externalId });
    taigaStoryTitle = 'Taiga story';
    taigaStoryAssignment = { assigned_to: 30, assigned_users: [20] };
    taigaMemberRows = [{ project: 7, user: 20, user_email: email, is_user_active: true }];
    kanboardTask = { id: '42', project_id: '7', column_id: '1', title: 'Board task', is_active: '1', owner_id: '20' };
    kanboardMemberProfile = { id: '20', email, is_active: '1' };
    try {
      db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address: email, verified: true }] } });
      await call(page, 'setListSyncSource', listId, {
        type: provider, url: `${base}/${provider}`, projectKey: '7',
        token: taiga ? 'taiga-fixture' : 'kanboard-fixture', ...(!taiga ? { username: 'jsonrpc' } : {}),
        fields: ['title', field],
      });
      await openSync(page, listId);
      await expect(page.locator(`.js-toggle-sync-field[data-field="${field}"]`)).toContainText('Members');
      expect(await call(page, 'syncListNow', listId)).toMatchObject({ [count]: 1 });
      const card = read();
      expect(card).toMatchObject({ members: [user.id], [ownership]: [user.id] });

      taigaMemberRows = [{ project: 7, user: 20, email }];
      kanboardMemberProfile = null;
      expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ updated: 0 });
      expect(read().members).toEqual([user.id]);

      taigaStoryAssignment = { assigned_to: null, assigned_users: [] };
      kanboardTask.owner_id = '0';
      expect((await call(page, 'previewCardListSync', card._id)).preview.items).toMatchObject([{ fields: ['members'] }]);
      expect(read().members).toEqual([user.id]);
      expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ [count]: 1 });
      expect(read()).toMatchObject({ members: [], [ownership]: [] });
    } finally {
      taigaMemberRows = taigaStoryAssignment = undefined;
      taigaStoryTitle = kanboardMemberProfile = kanboardTask = undefined;
      db.deleteMany('listSyncCredentials', { listId });
    }
  });
}

test('Kanboard API import and List Sync write task text and preserve IDs when a task closes', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const sign = { url: base + '/kanboard/jsonrpc.php', username: 'jsonrpc', token: 'kanboard-fixture' };
  const date = '2026-12-01T10:00:00.000Z';
  kanboardTask = { id: '42', project_id: '7', column_id: '1', title: 'Kanboard task', description: 'Original',
    date_due: String(Date.parse(date) / 1000), is_active: '1', url: base + '/kanboard/task/42' };
  kanboardTaskWrites = [];
  const card = () => db.findOne('cards', { listId, syncExternalId: '42' });
  let importedBoardId;
  try {
    const document = await call(page, 'apiImportFetch', 'kanboard', sign, '7', []);
    importedBoardId = await call(page, 'importBoard', document, { membersMode: 'me' }, 'kanboard');
    expect(db.findOne('cards', { boardId: importedBoardId, title: 'Kanboard task' })).toMatchObject({ description: 'Original\n\nSource: ' + kanboardTask.url });
    await openSync(page, listId);
    await page.locator('.js-list-sync-type').selectOption({ label: 'Kanboard' });
    await page.locator('.js-list-sync-url').fill(sign.url);
    await page.locator('.js-list-sync-username').fill(sign.username);
    await page.locator('.js-list-sync-token').fill(sign.token);
    await page.locator('.js-list-sync-find').click();
    await expect(page.locator('.js-list-sync-found option')).toHaveText('Kanboard fixture');
    await call(page, 'setListSyncSource', listId, {
      type: 'kanboard', projectKey: '7', ...sign, fields: ['title', 'description', 'startDate', 'dueDate', 'dueComplete'], writeBack: true,
    });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const first = card();
    expect(first).toMatchObject({ title: 'Kanboard task', dueAt: date, dueComplete: false });
    db.updateOne('cards', { _id: first._id }, { $set: { title: 'Locally edited', description: 'New description' } });
    const scoped = await call(page, 'syncSwimlaneNow', first.swimlaneId);
    expect(scoped).toHaveLength(1);
    expect(scoped[0].error).toBeUndefined();
    expect(kanboardTaskWrites).toEqual([{ id: 42, title: 'Locally edited', description: 'New description' }]);
    expect(card().description).toBe('New description\n\nSource: ' + kanboardTask.url);
    await call(page, 'syncListNow', listId);
    expect(kanboardTaskWrites).toHaveLength(1);
    Object.assign(kanboardTask, { title: 'Closed task', date_due: '0', is_active: '0' });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
    expect(card()).toMatchObject({ _id: first._id, title: 'Closed task', dueComplete: true });
    expect(card().dueAt ?? null).toBeNull();
  } finally {
    kanboardTask = undefined;
    kanboardTaskWrites = undefined;
    if (importedBoardId) db.cleanup({ boardIds: [importedBoardId] });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Vikunja API imports a project and syncs dates and completion with stable IDs', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const sign = { url: base + '/vikunja', token: 'vikunja-fixture' };
  const date = '2027-01-03T03:04:05.000Z';
  vikunjaTasks = [
    { id: 21, project_id: 7, title: 'Plan', description: '<p>Draft</p>', due_date: date,
      start_date: '0001-01-01T00:00:00Z', done: true, labels: [{ id: 1, title: 'Vikunja label' }],
      related_tasks: { blocking: [{ id: 22 }], subtask: [{ id: 22 }] } },
    { id: 22, project_id: 7, title: 'Review', done: false, labels: null,
      related_tasks: { blocked: [{ id: 21 }], parenttask: [{ id: 21 }] } },
  ];
  vikunjaComments = [{ id: 31, comment: '<p>Original note</p>', author: { username: 'alex' } }];
  const card = () => db.findOne('cards', { listId, syncExternalId: '21' });
  let importedBoardId;
  try {
    expect(await call(page, 'apiImportList', 'vikunjaapi', sign)).toEqual([{ id: '7', name: 'Vikunja fixture' }]);
    const document = await call(page, 'apiImportFetch', 'vikunjaapi', sign, '7', []);
    importedBoardId = await call(page, 'importBoard', document, { membersMode: 'me' }, 'vikunjaapi');
    expect(db.findOne('cards', { boardId: importedBoardId, title: 'Plan' }))
      .toMatchObject({ description: 'Draft', dueAt: date, dueComplete: true });
    expect(db.findOne('card_comments', { boardId: importedBoardId }).text).toBe('Original note');
    await openSync(page, listId);
    await page.locator('.js-list-sync-type').selectOption({ label: 'Vikunja' });
    await call(page, 'setListSyncSource', listId, { type: 'vikunjaapi', projectKey: '7', ...sign,
      fields: ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'labels', 'subtasks', 'dependencies', 'comments'] });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({
      created: 2, subtasksUpdated: 1, dependenciesUpdated: 1,
    });
    const first = card();
    const syncedComment = () => db.findOne('card_comments', { cardId: first._id, syncCommentId: 'vikunja:31' });
    const firstComment = syncedComment();
    expect(firstComment.text).toBe('alex: Original note');
    expect(first).toMatchObject({ title: 'Plan', description: 'Draft', dueAt: date, dueComplete: true });
    const child = () => db.findOne('cards', { listId, syncExternalId: '22' });
    expect(child().parentId).toBe(first._id);
    expect(first.cardDependencies).toMatchObject([{ cardId: child()._id, type: 'blocks' }]);
    const label = db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === 'Vikunja label');
    expect(first.labelIds).toContain(label._id);
    const manual = { _id: db.uid('vikunja-manual-label'), name: 'Local label', color: 'red' };
    db.updateOne('boards', { _id: board.boardId }, { $push: { labels: manual } });
    db.updateOne('cards', { _id: first._id }, { $push: { labelIds: manual._id } });
    Object.assign(vikunjaTasks[0], { title: 'Plan again', done: false, due_date: '0001-01-01T00:00:00Z',
      start_date: '2027-01-02T03:04:05+02:00' });
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ updated: 1 });
    expect(card()).toMatchObject({ _id: first._id, title: 'Plan again', dueComplete: false, startAt: '2027-01-02T01:04:05.000Z' });
    expect(card().dueAt ?? null).toBeNull();
    expect(child().title).toBe('Review');

    delete vikunjaTasks[0].related_tasks;
    const incomplete = await call(page, 'syncListNow', listId);
    expect(incomplete.error).toContain('incomplete task relations');
    expect(card().cardDependencies).toMatchObject([{ cardId: child()._id, type: 'blocks' }]);
    expect(child().parentId).toBe(first._id);
    vikunjaTasks[0].related_tasks = {};
    vikunjaTasks[1].related_tasks = {};
    vikunjaTasks[0].labels = [];
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ updated: 1, dependenciesUpdated: 1 });
    expect(card().cardDependencies).toEqual([]);
    expect(card().labelIds).toEqual([manual._id]);
    expect(child().parentId).toBe(first._id);
    expect(await call(page, 'syncCardNow', child()._id)).toMatchObject({ updated: 1, subtasksUpdated: 1 });
    expect(child().parentId).toBe('');

    vikunjaComments[0].comment = '<p>Edited note</p>';
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ updated: 1, details: { comments: 1 } });
    expect(syncedComment()).toMatchObject({ _id: firstComment._id, text: 'alex: Edited note' });
    vikunjaComments = undefined;
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ updated: 0 });
    expect(syncedComment().text).toBe('alex: Edited note');
    const localCommentId = db.uid('vikunja-local-note');
    db.insertOne('card_comments', { _id: localCommentId, cardId: first._id, boardId: board.boardId, text: 'Local note' });
    vikunjaComments = [];
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ updated: 1, details: { comments: 1 } });
    expect(syncedComment()).toBeFalsy();
    expect(db.findOne('card_comments', { _id: localCommentId }).text).toBe('Local note');
  } finally {
    vikunjaTasks = vikunjaComments = undefined;
    if (importedBoardId) db.cleanup({ boardIds: [importedBoardId] });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Vikunja write-back patches a linked card title, description, dates and completion through API v2', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const initialDate = '2027-01-03T03:04:05.000Z';
  const newDate = '2027-02-01T04:05:06.000Z';
  const sign = { url: base + '/vikunja', token: 'vikunja-fixture' };
  const zeroDate = '0001-01-01T00:00:00Z';
  const checklist = '<ul data-type="taskList"><li data-checked="true" data-type="taskItem"><p>Review</p></li></ul>';
  const draft = '<p>Draft</p>' + checklist;
  vikunjaTasks = [
    { id: 21, project_id: 7, title: 'Plan', description: draft, due_date: initialDate, start_date: zeroDate,
      done: true, repeat_after: 0, repeat_mode: 0 },
    { id: 22, project_id: 7, title: 'Review', done: false, repeat_after: 0, repeat_mode: 1 },
  ];
  vikunjaWrites = [];
  const card = () => db.findOne('cards', { listId, syncExternalId: '21' });
  try {
    await call(page, 'setListSyncSource', listId, { type: 'vikunjaapi', projectKey: '7', ...sign,
      fields: ['title', 'description', 'startDate', 'dueDate', 'dueComplete'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const first = card();
    db.updateOne('cards', { _id: first._id }, { $set: { title: 'Revised plan', startAt: new Date(newDate), dueComplete: false }, $unset: { dueAt: '' } });
    const synced = await call(page, 'syncCardNow', first._id);
    expect(synced.error).toBeUndefined();
    expect(vikunjaWrites).toEqual([[
      { op: 'test', path: '/id', value: 21 },
      { op: 'test', path: '/project_id', value: 7 },
      { op: 'test', path: '/title', value: 'Plan' },
      { op: 'test', path: '/due_date', value: initialDate },
      { op: 'test', path: '/start_date', value: zeroDate },
      { op: 'test', path: '/done', value: true },
      { op: 'test', path: '/repeat_after', value: 0 },
      { op: 'test', path: '/repeat_mode', value: 0 },
      { op: 'replace', path: '/title', value: 'Revised plan' },
      { op: 'replace', path: '/due_date', value: zeroDate },
      { op: 'replace', path: '/start_date', value: newDate },
      { op: 'replace', path: '/done', value: false },
    ]]);
    expect(vikunjaTasks[0]).toMatchObject({ title: 'Revised plan', description: draft, done: false,
      due_date: zeroDate, start_date: newDate });
    expect(card().syncLastSource).toMatchObject({ title: 'Revised plan', dueDate: '', startDate: newDate, dueComplete: false });
    await call(page, 'syncCardNow', first._id);
    expect(vikunjaWrites).toHaveLength(1);
    db.updateOne('cards', { _id: first._id }, { $set: { dueComplete: true } });
    expect((await call(page, 'syncCardNow', first._id)).error).toBeUndefined();
    expect(vikunjaTasks[0].done).toBe(true);
    expect(card().syncLastSource.dueComplete).toBe(true);

    const recurring = db.findOne('cards', { listId, syncExternalId: '22' });
    db.updateOne('cards', { _id: recurring._id }, { $set: { title: 'Review monthly', dueComplete: true } });
    expect((await call(page, 'syncCardNow', recurring._id)).error).toContain('skipped completion');
    expect(vikunjaWrites).toHaveLength(3);
    expect(vikunjaWrites[2]).toContainEqual({ op: 'replace', path: '/title', value: 'Review monthly' });
    expect(vikunjaWrites[2].every(op => op.path !== '/done')).toBe(true);
    expect(vikunjaTasks[1]).toMatchObject({ title: 'Review monthly', done: false, repeat_mode: 1 });

    const description = 'Updated & reviewed';
    const rendered = '<p>Updated &amp; reviewed</p>' + checklist;
    for (const [local, previous, replacement] of [[description, draft, rendered], ['', rendered, checklist]]) {
      db.updateOne('cards', { _id: first._id }, { $set: { description: local } });
      expect((await call(page, 'syncCardNow', first._id)).error).toBeUndefined();
      expect(vikunjaWrites.at(-1)).toEqual([
        { op: 'test', path: '/id', value: 21 },
        { op: 'test', path: '/project_id', value: 7 },
        { op: 'test', path: '/description', value: previous },
        { op: 'replace', path: '/description', value: replacement },
      ]);
      expect(vikunjaTasks[0].description).toBe(replacement);
      expect(card().syncLastSource.description).toBe(local);
    }
    await call(page, 'syncCardNow', first._id);
    expect(vikunjaWrites).toHaveLength(5);
  } finally {
    vikunjaTasks = vikunjaWrites = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

for (const version of [1, 2]) test(`Plane mapped import keeps the child through a rename, move and hidden read on v${version}`, async ({ boardPage: page }) => {
  const sign = { url: base + '/plane/our-team', token: 'plane-fixture' };
  const done = '00000000-0000-4000-8000-000000000006';
  const parentId = '00000000-0000-4000-8000-000000000007';
  planeApiVersion = version;
  planeStates = [{ id: planeStateId, name: 'Review', group: 'started' }, { id: done, name: 'Done', group: 'completed' }];
  planeParent = { id: parentId, project_id: planeProjectId, state_id: planeStateId, name: 'Parent', parent_id: null };
  planeTask = { ...planeParent, id: planeCardId, name: 'Child', parent_id: parentId };
  let boardId;
  const listIds = [];
  try {
    const data = await call(page, 'apiImportFetch', 'planeapi', sign, planeProjectId, []);
    boardId = await call(page, 'importBoard', data, {
      membersMode: 'me', apiImportProject: planeProjectId, apiImportUrl: sign.url,
    }, 'planeapi');
    const mappings = [];
    for (const state of planeStates) {
      const listId = db.findOne('lists', { boardId, title: state.name })._id;
      listIds.push(listId);
      const source = await call(page, 'listSyncImportSource', listId);
      expect(source.projectKey).toBe(planeProjectId + '/' + state.id);
      mappings.push({ listId, projectKey: source.projectKey });
    }
    const [origin, destination] = listIds;
    const parent = db.findOne('cards', { boardId, syncExternalId: parentId });
    const child = db.findOne('cards', { boardId, syncExternalId: planeCardId });
    expect(child.parentId).toBe(parent._id);
    db.updateOne('cards', { _id: child._id }, { $set: { color: 'blue' } });
    const checkChild = listId => {
      const cards = db.find('cards', { boardId, syncExternalId: planeCardId });
      expect(cards).toHaveLength(1);
      expect(cards[0]).toMatchObject({ _id: child._id, parentId: parent._id, listId, color: 'blue', archived: false });
    };
    await call(page, 'configureBoardSync', boardId, { type: 'planeapi', ...sign, projectKey: '', username: '' }, mappings);
    planeStates[0].name = 'Renamed';
    expect(await syncWhenIdle(page, origin)).not.toHaveProperty('error');
    checkChild(origin);
    planeTask.state_id = done;
    expect(await syncWhenIdle(page, origin)).not.toHaveProperty('error');
    checkChild(origin);
    expect(await syncWhenIdle(page, destination)).not.toHaveProperty('error');
    checkChild(destination);
    planeHidden = true;
    expect(await syncWhenIdle(page, destination)).not.toHaveProperty('error');
    checkChild(destination);
  } finally {
    planeStates = planeParent = planeTask = planeApiVersion = undefined;
    planeHidden = false;
    for (const listId of listIds) db.deleteMany('listSyncCredentials', { listId });
    if (typeof boardId === 'string') db.cleanup({ boardIds: [boardId] });
  }
});

for (const version of [1, 2]) test(`Plane API imports and syncs work items by UUID through v${version}`, async ({ boardPage: page, board, user }) => {
  const listId = board.listIds[0];
  const sign = { url: base + '/plane/our-team', token: 'plane-fixture' };
  const assigneeId = '00000000-0000-4000-8000-000000000005';
  const email = 'plane-member@example.test';
  const labelId = '00000000-0000-4000-8000-000000000004';
  planeApiVersion = version;
  planeTask = { id: planeCardId, project_id: planeProjectId, state_id: planeStateId, name: 'Plan',
    description_html: '<p>Draft <strong>steps</strong></p>', start_date: '2028-01-03', target_date: '2028-01-04',
    completed_at: null, parent_id: null, assignee_ids: [assigneeId], assignees: [{ id: assigneeId, email }], label_ids: [labelId], labels: [{ id: labelId, name: 'Frontend' }] };
  let imported;
  try {
    db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address: email, verified: true }] } });
    expect(await call(page, 'apiImportList', 'planeapi', sign)).toEqual([{ id: planeProjectId, name: 'Plane fixture' }]);
    const document = await call(page, 'apiImportFetch', 'planeapi', sign, planeProjectId, []);
    imported = await call(page, 'importBoard', document, { membersMode: 'me' }, 'planeapi');
    expect(db.findOne('cards', { boardId: imported, title: 'Plan' })).toMatchObject({ description: 'Draft **steps**' });
    expect(db.findOne('lists', { boardId: imported, title: 'Review' })).toBeTruthy();

    await call(page, 'setListSyncSource', listId, { type: 'planeapi', projectKey: planeProjectId, ...sign,
      fields: ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'labels', 'subtasks', 'planePeople'] });
    expect(await syncWhenIdle(page, listId)).toMatchObject({ created: 1, planePeopleUpdated: 1 });
    const card = () => db.findOne('cards', { listId, syncExternalId: planeCardId });
    const first = card();
    expect(first).toMatchObject({ title: 'Plan', description: 'Draft **steps**',
      startAt: '2028-01-03T00:00:00.000Z', dueAt: '2028-01-04T00:00:00.000Z', dueComplete: false });
    expect(first.labelIds).toHaveLength(1);
    expect(first).toMatchObject({ members: [user.id], planeSyncedMemberIds: [user.id] });
    Object.assign(planeTask, { name: 'Revised plan', completed_at: '2028-01-04T07:08:09Z', target_date: null, label_ids: [], labels: [], assignees: [{ id: assigneeId }] });
    expect(await call(page, 'syncCardNow', first._id)).not.toHaveProperty('error');
    expect(card()).toMatchObject({ _id: first._id, title: 'Revised plan', dueComplete: true, labelIds: [] });
    expect(card().dueAt ?? null).toBeNull();
    expect(card().members).toEqual([user.id]);
    Object.assign(planeTask, { assignee_ids: [], assignees: [] });
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ planePeopleUpdated: 1 });
    expect(card()).toMatchObject({ members: [], planeSyncedMemberIds: [] });
  } finally {
    planeTask = undefined;
    planeApiVersion = undefined;
    if (imported) db.cleanup({ boardIds: [imported] });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Nextcloud Deck API import and List Sync use the selected board and stable card IDs', async ({ boardPage: page, board, user }) => {
  const listId = board.listIds[0];
  const url = base + '/nextcloud';
  const email = 'deck-fixture@example.test';
  const sign = { url, username: 'deck-user', token: 'deck-app-password' };
  deckCard = { id: 42, stackId: 12, title: 'Deck task', description: 'Original',
    duedate: '2026-12-01T10:00:00+02:00', done: true,
    assignedUsers: [{ type: 0, cardId: 42, participant: { uid: 'deck-user' } }],
  };
  deckProfile = { id: 'deck-user', email, enabled: true };
  deckProfileReads = 0;
  const card = () => db.findOne('cards', { listId, syncExternalId: '42' });
  let importedBoardId;
  try {
    db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address: email, verified: true }] } });
    const document = await call(page, 'apiImportFetch', 'deck', sign, '7', []);
    expect(document).toMatchObject({
      id: 7, stacks: [{ cards: [expect.objectContaining({ id: 42 })] }],
    });
    expect(deckProfileReads).toBe(0);
    importedBoardId = await call(page, 'importBoard', document, { membersMode: 'me' }, 'deck');
    expect(db.findOne('cards', { boardId: importedBoardId, title: 'Deck task' })).toMatchObject({ description: 'Original' });
    await openSync(page, listId);
    await page.locator('.js-list-sync-type').selectOption({ label: 'Nextcloud Deck' });
    await page.locator('.js-list-sync-url').fill(url);
    await page.locator('.js-list-sync-username').fill(sign.username);
    await page.locator('.js-list-sync-token').fill(sign.token);
    await page.locator('.js-list-sync-find').click();
    await expect(page.locator('.js-list-sync-found option')).toHaveText('Deck fixture');
    await call(page, 'setListSyncSource', listId, {
      type: 'deck', projectKey: '7', ...sign, fields: ['title', 'description', 'dueDate', 'dueComplete', 'deckPeople'],
    });
    await expect(page.locator('.js-toggle-sync-field[data-field="deckPeople"]')).toContainText('Members');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, deckPeopleUpdated: 1 });
    expect(deckProfileReads).toBe(1);
    const first = card();
    expect(first).toMatchObject({ title: 'Deck task', description: 'Original', dueAt: '2026-12-01T08:00:00.000Z', dueComplete: true });
    expect(first).toMatchObject({ members: [user.id], deckSyncedMemberIds: [user.id] });
    deckProfile = undefined;
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ updated: 0 });
    expect(card().members).toEqual([user.id]);
    deckCard.assignedUsers = [];
    const { preview } = await call(page, 'previewCardListSync', first._id);
    expect(preview.items).toMatchObject([{ fields: ['members'] }]);
    expect(card().members).toEqual([user.id]);
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ deckPeopleUpdated: 1 });
    expect(card()).toMatchObject({ members: [], deckSyncedMemberIds: [] });
    Object.assign(deckCard, { title: 'Changed task', duedate: null, done: false });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
    expect(card()).toMatchObject({ _id: first._id, title: 'Changed task', dueComplete: false });
    expect(card().dueAt ?? null).toBeNull();
  } finally {
    deckCard = deckProfile = undefined;
    if (importedBoardId) db.cleanup({ boardIds: [importedBoardId] });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Teamwork API imports a project and List Sync updates its stable task ID', async ({ boardPage: page, board, user }) => {
  const listId = board.listIds[0];
  const sign = { url: base, token: 'teamwork-key' };
  teamworkTasks = [{ id: 72, projectId: 70, tasklistId: 71, name: 'Teamwork task',
    description: 'Original', startDate: '2026-12-01', dueDate: '2026-12-04', status: 'active', priority: 'high', estimateMinutes: 31, tagIds: [6], assigneeUserIds: [21] }];
  const card = () => db.findOne('cards', { listId, syncExternalId: '72' });
  const syncEstimateId = db.uid('teamworkEstimate');
  db.insertOne('customFields', { _id: syncEstimateId, boardIds: [board.boardId], name: 'Estimated time (hours)', type: 'number' });
  let importedBoardId;
  try {
    expect(await call(page, 'apiImportList', 'teamworkapi', sign)).toEqual([{ id: '70', name: 'Teamwork fixture' }]);
    const [result] = await call(page, 'apiImportProjects', 'teamworkapi', sign, ['70'], [], 'me');
    expect(result).toMatchObject({ ok: true, boardId: expect.any(String) });
    importedBoardId = result.boardId;
    const imported = db.findOne('cards', { boardId: importedBoardId, title: 'Teamwork task' });
    expect(imported.description).toBe('Original');
    expect(imported.members).toContain(user.id);
    const importedLabel = db.findOne('boards', { _id: importedBoardId }).labels.find(label => label.name === 'Urgent');
    expect(imported.labelIds).toContain(importedLabel._id);
    const priority = db.findOne('customFields', { boardIds: importedBoardId, name: 'Priority' });
    const estimate = db.findOne('customFields', { boardIds: importedBoardId, name: 'Estimated time (hours)' });
    expect(imported.customFields).toEqual(expect.arrayContaining([
      { _id: priority._id, value: 'High' },
      { _id: estimate._id, value: 31 / 60 },
    ]));
    const empty = db.findOne('lists', { boardId: importedBoardId, title: 'Empty list' });
    for (const [id, projectKey] of [[imported.listId, '70/71'], [empty._id, '70/73']]) {
      expect(await call(page, 'listSyncImportSource', id)).toEqual({
        type: 'teamworkapi', url: sign.url, projectKey, hasCredential: false,
      });
    }
    expect(imported.syncExternalId).toBe('72');
    await call(page, 'setListSyncSource', imported.listId, {
      type: 'teamworkapi', projectKey: '70/71', ...sign, fields: ['title'],
    });
    try {
      expect(await call(page, 'syncListNow', imported.listId)).toMatchObject({ created: 0 });
      teamworkTasks[0].name = 'Renamed in Teamwork';
      expect(await call(page, 'syncListNow', imported.listId)).toMatchObject({ created: 0, updated: 1 });
      expect(db.findOne('cards', { _id: imported._id }).title).toBe('Renamed in Teamwork');
    } finally {
      teamworkTasks[0].name = 'Teamwork task';
      db.deleteMany('listSyncCredentials', { listId: imported.listId });
    }
    await openSync(page, listId);
    await page.locator('.js-list-sync-type').selectOption({ label: 'Teamwork' });
    await page.locator('.js-list-sync-url').fill(sign.url);
    await page.locator('.js-list-sync-token').fill(sign.token);
    await page.locator('.js-list-sync-find').click();
    await expect(page.locator('.js-list-sync-found option')).toHaveText('Teamwork fixture');
    await expect(page.locator('.js-toggle-sync-field[data-field="teamworkPeople"]')).toBeVisible();
    db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address: 'jo.teamwork@example.test', verified: true }] } });
    await call(page, 'setListSyncSource', listId, { type: 'teamworkapi', projectKey: '70', ...sign,
      fields: ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'estimate', 'labels', 'teamworkPeople'], estimateCustomFieldId: syncEstimateId });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const first = card();
    const syncedLabel = db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === 'Urgent');
    expect(first.labelIds).toContain(syncedLabel._id);
    expect(first).toMatchObject({ members: [user.id], teamworkSyncedMemberIds: [user.id] });
    expect(first.customFields).toContainEqual({ _id: syncEstimateId, value: 31 / 60 });
    expect(first).toMatchObject({ title: 'Teamwork task', description: 'Original', dueComplete: false,
      startAt: '2026-12-01T00:00:00.000Z', dueAt: '2026-12-04T00:00:00.000Z' });
    Object.assign(teamworkTasks[0], { name: 'Updated task', dueDate: null, status: 'completed', estimateMinutes: 0 });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
    expect(card()).toMatchObject({ _id: first._id, title: 'Updated task', dueComplete: true });
    expect(card().dueAt ?? null).toBeNull();
    expect(card().customFields).toContainEqual({ _id: syncEstimateId, value: 0 });
    teamworkTasks[0].tagIds = [999];
    teamworkTasks[0].assigneeUserIds = [999];
    await call(page, 'syncListNow', listId);
    expect(card().labelIds).toContain(syncedLabel._id);
    expect(card().members).toEqual([user.id]);
    teamworkTasks[0].tagIds = [];
    teamworkTasks[0].assigneeUserIds = [];
    teamworkTasks[0].estimateMinutes = null;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
    expect(card().labelIds).not.toContain(syncedLabel._id);
    expect(card()).toMatchObject({ members: [], teamworkSyncedMemberIds: [] });
    expect(card().customFields).not.toContainEqual(expect.objectContaining({ _id: syncEstimateId }));
  } finally {
    teamworkTasks = undefined;
    if (importedBoardId) db.cleanup({ boardIds: [importedBoardId] });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Teamwork List Sync writes back a task title and estimate and completes or reopens the same task', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const sign = { url: base, token: 'teamwork-key' };
  teamworkTasks = [{ id: 72, projectId: 70, tasklistId: 71, name: 'Teamwork task',
    description: 'Original', status: 'active', estimateMinutes: 30 },
    { id: 73, projectId: 70, tasklistId: 71, name: 'Other Teamwork task', status: 'active' }];
  teamworkWrites = [];
  const estimateFieldId = db.uid('teamworkEstimate');
  db.insertOne('customFields', { _id: estimateFieldId, boardIds: [board.boardId], name: 'Estimated time (hours)', type: 'number' });
  const card = () => db.findOne('cards', { listId, syncExternalId: '72' });
  try {
    await call(page, 'setListSyncSource', listId, { type: 'teamworkapi', projectKey: '70', ...sign,
      fields: ['title', 'dueComplete', 'estimate'], estimateCustomFieldId: estimateFieldId, writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const first = card();
    db.updateOne('cards', { _id: first._id }, { $set: { title: 'Edited title', dueComplete: true, customFields: [{ _id: estimateFieldId, value: 31 / 60 }] } });
    const other = db.findOne('cards', { listId, syncExternalId: '73' });
    db.updateOne('cards', { _id: other._id }, { $set: { title: 'Unselected local edit' } });
    const scoped = await call(page, 'syncCardNow', first._id);
    expect(scoped.error).toBeUndefined();
    expect(teamworkTasks[1].name).toBe('Other Teamwork task');
    expect(db.findOne('cards', { _id: other._id }).title).toBe('Unselected local edit');
    db.updateOne('cards', { _id: other._id }, { $set: { title: 'Other Teamwork task' } });
    expect(teamworkWrites, db.findOne('lists', { _id: listId })?.syncWriteBackError).toEqual([
      { method: 'PATCH', path: '/projects/api/v3/tasks/72.json', body: { task: { name: 'Edited title' } } },
      { method: 'PUT', path: '/tasks/72/complete.json' },
      { method: 'PUT', path: '/tasks/72/estimatedtime.json', body: { taskId: 72, taskEstimatedMinutes: 31 } },
    ]);
    expect(card().syncLastSource).toMatchObject({ title: 'Edited title', dueComplete: true, estimate: 31 / 60 });
    db.updateOne('cards', { _id: first._id }, { $set: { dueComplete: false } });
    await call(page, 'syncListNow', listId);
    expect(teamworkWrites.at(-1)).toEqual({ method: 'PUT', path: '/tasks/72/uncomplete.json' });
    expect(card().syncLastSource.dueComplete).toBe(false);
    await call(page, 'syncListNow', listId);
    expect(teamworkWrites).toHaveLength(4);
    db.updateOne('cards', { _id: first._id }, { $set: { title: 'Title with a partial-minute estimate',
      customFields: [{ _id: estimateFieldId, value: 0.01 }] } });
    await call(page, 'syncListNow', listId);
    expect(teamworkWrites.at(-1)).toEqual({ method: 'PATCH', path: '/projects/api/v3/tasks/72.json',
      body: { task: { name: 'Title with a partial-minute estimate' } } });
    expect(teamworkWrites).toHaveLength(5);
    expect(teamworkTasks[0].estimateMinutes).toBe(31);
    expect(card().customFields).toContainEqual({ _id: estimateFieldId, value: 0.01 });
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('not whole minutes');
  } finally {
    teamworkTasks = undefined;
    teamworkWrites = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Teamwork List Sync moves and detaches subtasks by stable parent task ID', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const sign = { url: base, token: 'teamwork-key' };
  const task = { id: 72, projectId: 70, tasklistId: 71, name: 'Child task', parentTaskId: 73 };
  teamworkTasks = [task,
    { id: 73, projectId: 70, tasklistId: 71, name: 'First parent' },
    { id: 74, projectId: 70, tasklistId: 71, name: 'Second parent' }];
  const card = id => db.findOne('cards', { listId, syncExternalId: String(id) });
  try {
    await call(page, 'setListSyncSource', listId, { type: 'teamworkapi', projectKey: '70', ...sign,
      fields: ['title', 'subtasks'] });
    await openSync(page, listId);
    await expect(page.locator('[data-field="subtasks"] .materialCheckBox')).toHaveClass(/is-checked/);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 3, subtasksUpdated: 1 });
    const childId = card(72)._id;
    const firstParent = card(73)._id;
    const secondParent = card(74)._id;
    expect(card(72).parentIds).toEqual([firstParent]);

    delete task.parentTaskId;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ subtasksUpdated: 0 });
    expect(card(72).parentIds).toEqual([firstParent]);

    task.parentTaskId = 74;
    expect(await call(page, 'previewCardListSync', childId)).toMatchObject({
      canApply: true, preview: { updated: 1, items: [{ externalId: '72', fields: ['subtasks'] }] },
    });
    expect(card(72).parentIds).toEqual([firstParent]);
    expect(await call(page, 'syncCardNow', childId)).toMatchObject({ created: 0, updated: 1, subtasksUpdated: 1 });
    expect(card(72)).toMatchObject({ _id: childId, parentIds: [secondParent] });

    task.parentTaskId = 0;
    expect(await call(page, 'syncSwimlaneNow', card(72).swimlaneId)).toMatchObject([{ updated: 1, subtasksUpdated: 1 }]);
    expect(card(72)).toMatchObject({ _id: childId, parentIds: [] });
  } finally {
    teamworkTasks = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Basecamp List Sync offers project lookup and validates the account address', async ({ boardPage: page, board }) => {
  await openSync(page, board.listIds[0]);
  await page.locator('.js-list-sync-type').selectOption({ label: 'Basecamp' });
  const url = page.locator('.js-list-sync-url');
  await expect(url).toHaveAttribute('placeholder', 'https://3.basecampapi.com/123456');
  for (const field of ['title', 'description', 'startDate', 'dueDate', 'dueComplete', 'comments', 'checklists', 'attachments']) {
    await expect(page.locator('[data-field="' + field + '"]')).toBeVisible();
  }
  await expect(page.locator('[data-operation="writeBack"]')).toBeVisible();
  await url.fill('https://3.basecampapi.com.invalid/123456');
  await page.locator('.js-list-sync-find').click();
  await expect(page.locator('.js-list-sync-find-message')).toContainText('Basecamp account ID');
});

test('concurrent Sync runs create one card, and a moved card blocks replacement in the popup', async ({ page, browser, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'jira', url: base, projectKey: 'CONCURRENT', token: 'concurrency-test-token' };
  const secondContext = await browser.newContext();
  const second = await secondContext.newPage();
  try {
    await loginWithToken(page, user.id, user.token);
    // Its own resume token: two contexts sharing one would both be logged out
    // if either ended its session (tests/e2eSessionTokens.test.cjs).
    await loginWithToken(second, user.id, db.addResumeToken(user.id));
    await openBoard(page, board.boardId, board.slug);
    await openBoard(second, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, config);
    const running = call(page, 'syncListNow', listId);
    await expect.poll(() => heldResponses.length).toBe(1);
    const busy = await call(second, 'syncListNow', listId);
    expect(busy.error).toContain('Sync is already running');
    const rejectedSave = await second.evaluate(async ({ id, config }) => {
      try { await Meteor.callAsync('setListSyncSource', id, { ...config, projectKey: 'TWO' }); return 'accepted'; }
      catch (error) { return error.error; }
    }, { id: listId, config });
    expect(rejectedSave).toBe('sync-busy');
    await openSync(second, listId);
    await second.locator('.js-list-sync-project-key').fill('TWO');
    await second.locator('.js-list-sync-save').click();
    await expect(second.locator('.pop-over .list-sync-now-error')).toContainText('Sync is already running');
    expect(db.findOne('lists', { _id: listId }).syncSource.projectKey).toBe('CONCURRENT');
    expect(db.findOne('listSyncCredentials', { listId }).sourceKey).toBe(syncSourceKey(config));
    expect(heldResponses).toHaveLength(1);
    heldResponses.splice(0).forEach(send => send());
    expect(await running).toMatchObject({ created: 1, archived: 0 });
    expect(db.findOne('listSyncLeases', { _id: listId })).toBeNull();
    const cards = db.find('cards', { listId, syncExternalId: 'SAME-1' });
    expect(cards).toHaveLength(1);
    expect(cards[0]._id).toMatch(/^sync-[a-f0-9]{64}$/);
    // Keep the identity but move the card out of the watched list. A retried
    // creation must not replace this local work or silently count it as synced.
    const otherList = db.find('lists', { boardId: board.boardId }).find(list => list._id !== listId);
    expect(otherList).toBeTruthy();
    db.updateOne('cards', { _id: cards[0]._id }, { $set: { listId: otherList._id, title: 'Moved local work' } });
    await openSync(page, listId);
    await page.locator('.js-list-sync-now').click();
    await expect.poll(() => heldResponses.length).toBe(1);
    heldResponses.splice(0).forEach(send => send());
    await expect(page.locator('.pop-over .list-sync-now-error')).toContainText('Sync creation conflict');
    expect(db.find('cards', { boardId: board.boardId, syncExternalId: 'SAME-1' })).toHaveLength(1);
    expect(db.findOne('cards', { _id: cards[0]._id })).toMatchObject({ listId: otherList._id, title: 'Moved local work' });
    db.updateOne('cards', { _id: cards[0]._id }, { $set: { listId, title: cards[0].title } });
    const retry = call(page, 'syncListNow', listId);
    await expect.poll(() => heldResponses.length).toBe(1);
    heldResponses.splice(0).forEach(send => send());
    expect(await retry).toMatchObject({ created: 0, archived: 0 });
  } finally {
    heldResponses.splice(0).forEach(send => send());
    await secondContext.close();
    db.deleteMany('listSyncCredentials', { listId });
  }
});

const call = (page, name, ...args) => page.evaluate(({ name, args }) => Meteor.callAsync(name, ...args), { name, args });
const openSync = (page, listId) => page.evaluate(list => {
  Popup.close();
  Popup.open('listSync', { dataContext: list })({ currentTarget: document.body,
    target: document.body, preventDefault() {}, stopPropagation() {} });
}, db.findOne('lists', { _id: listId }));

for (const [type, field, storedField, label, fixtureKey] of [
  ['jira', 'dueDate', 'dueAt', 'due', 'jira'],
  ['openproject', 'dueDate', 'dueAt', 'due', 'openproject'],
  ['openproject', 'startDate', 'startAt', 'start', 'startDate'],
]) {
  test(`${type} List Sync mirrors selected calendar ${label} dates`, async ({ page, user, board }) => {
    const listId = db.find('lists', { boardId: board.boardId })[0]._id;
    const config = { type, url: base, projectKey: type === 'jira' ? 'DATES' : 'dates', token: 'fixture',
      fields: ['title', field] };
    const card = () => db.findOne('cards', { listId, syncExternalId: type === 'jira' ? 'SAME-1' : '1' });
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, config);
    await openSync(page, listId);
    await expect(page.locator(`[data-field="${field}"] .materialCheckBox`)).toHaveClass(/is-checked/);
    try {
      dueDates.set(fixtureKey, '2028-02-29');
      expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
      expect(new Date(card()[storedField]).toISOString()).toBe('2028-02-29T00:00:00.000Z');
      dueDates.set(fixtureKey, '2028-03-01');
      expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
      expect(new Date(card()[storedField]).toISOString()).toBe('2028-03-01T00:00:00.000Z');
      dueDates.delete(fixtureKey);
      expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 0 });
      expect(new Date(card()[storedField]).toISOString()).toBe('2028-03-01T00:00:00.000Z');
      dueDates.set(fixtureKey, '2028-02-30');
      expect(await call(page, 'syncListNow', listId)).toMatchObject({ error: expect.stringContaining(`invalid ${label} date`) });
      expect(new Date(card()[storedField]).toISOString()).toBe('2028-03-01T00:00:00.000Z');
      dueDates.set(fixtureKey, null);
      expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
      expect(card()[storedField] ?? null).toBeNull();
    } finally {
      dueDates.delete(fixtureKey);
      db.deleteMany('listSyncCredentials', { listId });
    }
  });
}

test('Jira List Sync mirrors dependencies and subtasks', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const findCard = id => db.findOne('cards', { listId, syncExternalId: id });
  const config = { type: 'jira', url: base, projectKey: 'LINKS', token: 'fixture', fields: ['title', 'description', 'dependencies', 'subtasks'] };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await call(page, 'setListSyncSource', listId, config);
  await openSync(page, listId);
  await expect(page.locator('[data-field="dependencies"] .materialCheckBox')).toHaveClass(/is-checked/);
  await expect(page.locator('[data-field="subtasks"] .materialCheckBox')).toHaveClass(/is-checked/);
  const relation = { id: '200', type: { name: 'Blocks' } };
  try {
    jiraRelations.set('SAME-1', [{ ...relation, outwardIssue: { id: '302', key: 'BEFORE-2' } }]);
    jiraRelations.set('SAME-2', [{ ...relation, inwardIssue: { id: '301', key: 'BEFORE-1' } }]);
    jiraParent = { id: '301', key: 'BEFORE-1' };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2, dependenciesUpdated: 1, subtasksUpdated: 1 });
    expect(findCard('SAME-2').parentIds).toEqual([findCard('SAME-1')._id]);
    expect(findCard('SAME-1').description).toContain('## **A formatted description**\n\n\n```js jira-code-no-eol\nconst answer = 42;\n```');
    expect(findCard('SAME-1').description).toContain('- ```js jira-code-no-eol\n  const ready = true;\n  ```');
    expect(findCard('SAME-1').description).toContain('\n- Parent step\n\n  0. Nested step\n\n\n  4) Separate nested step');
    const original = findCard('SAME-1').cardDependencies;
    expect(original).toMatchObject([{ cardId: findCard('SAME-2')._id, type: 'blocks' }]);
    expect(findCard('SAME-2').cardDependencies || []).toEqual([]);
    jiraRelations.delete('SAME-1');
    jiraRelations.set('SAME-2', []);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ error: expect.stringContaining('did not return issue links') });
    expect(findCard('SAME-1').cardDependencies).toEqual(original);
    jiraRelations.set('SAME-1', []);
    jiraParent = null;
    const sourceId = findCard('SAME-1')._id;
    const targetId = findCard('SAME-2')._id;
    expect(await call(page, 'previewCardListSync', sourceId)).toMatchObject({ canApply: true, preview: {
      updated: 1, items: [{ externalId: 'SAME-1', fields: ['dependencies'] }],
    } });
    expect(findCard('SAME-1').cardDependencies).toEqual(original);
    expect(await call(page, 'syncCardNow', sourceId)).toMatchObject({ updated: 1, dependenciesUpdated: 1, subtasksUpdated: 0 });
    expect(findCard('SAME-2').parentIds).toEqual([sourceId]);
    expect(await call(page, 'syncCardNow', targetId)).toMatchObject({ updated: 1, dependenciesUpdated: 0, subtasksUpdated: 1 });
    expect(findCard('SAME-2').parentIds).toEqual([]);
    expect(findCard('SAME-1').cardDependencies).toEqual([]);
  } finally {
    jiraRelations.clear();
    jiraParent = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Wrike List Sync uses stable task IDs and updates dates and completion', async ({ page, user, board }) => {
  const ready = 'AAAAAAAAAAAAAAAA';
  const review = 'BBBBBBBBBBBBBBBB';
  let records = [
    { id: 'Task1', customStatusId: ready, title: 'Prepare release', status: 'Active', dates: { type: 'Planned', start: '2026-12-02', due: '2026-12-03' } },
    { id: 'Task2', customStatusId: review, title: 'Publish', status: 'Active', superTaskIds: ['Task1'] },
  ];
  const fixture = http.createServer((request, response) => {
    const url = new URL(request.url, 'http://localhost');
    const folder = { id: 'Folder1', title: 'Release project' };
    const catalog = url.pathname === '/api/v4/folders' || url.pathname === '/api/v4/folders/Folder1';
    if (request.headers.authorization !== 'Bearer wrike-test' ||
        (!catalog && url.pathname !== '/api/v4/folders/Folder1/tasks')) {
      response.writeHead(404).end();
      return;
    }
    let tasks = url.searchParams.get('subTasks') === 'true'
      ? records : records.filter(row => !row.superTaskIds?.length);
    const filter = url.searchParams.get('customStatuses');
    if (filter) tasks = tasks.filter(task => JSON.parse(filter).includes(task.customStatusId));
    response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(
      catalog ? { kind: 'folders', data: [folder] } : { kind: 'tasks', data: tasks }));
  });
  const url = await listenReachable(fixture);
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  let importedBoardId;
  try {
    expect(await call(page, 'apiImportList', 'wrikeapi', { url, token: 'wrike-test' }))
      .toEqual([{ id: 'Folder1', name: 'Release project' }]);
    const [imported] = await call(page, 'apiImportProjects', 'wrikeapi', { url, token: 'wrike-test' }, ['Folder1'], [], 'me');
    importedBoardId = imported.boardId;
    expect(imported).toMatchObject({ id: 'Folder1', ok: true });
    expect(db.findOne('boards', { _id: importedBoardId }).title).toBe('Release project');
    expect(db.find('cards', { boardId: importedBoardId }).map(card => card.title).sort()).toEqual(['Prepare release', 'Publish']);
    const parent = db.findOne('cards', { boardId: importedBoardId, syncExternalId: 'Task1' });
    const descendant = db.findOne('cards', { boardId: importedBoardId, syncExternalId: 'Task2' });
    expect(descendant.parentId).toBe(parent._id);
    expect(descendant.listId).not.toBe(parent.listId);
    try {
      for (const [id, status] of [[parent.listId, ready], [descendant.listId, review]]) {
        const projectKey = 'Folder1/' + status;
        expect(await call(page, 'listSyncImportSource', id)).toEqual({ type: 'wrikeapi', url, projectKey, hasCredential: false });
        await call(page, 'setListSyncSource', id, { type: 'wrikeapi', url, projectKey,
          token: 'wrike-test', fields: ['title', 'subtasks'] });
        expect(await call(page, 'syncListNow', id)).toMatchObject({ created: 0 });
      }
      db.updateOne('cards', { _id: descendant._id }, { $set: { description: 'Local note' } });
      records[1].customStatusId = ready;
      expect(await call(page, 'syncListNow', descendant.listId)).toMatchObject({ archived: 0 });
      expect(await call(page, 'syncListNow', parent.listId)).toMatchObject({ moved: 1, created: 0 });
      expect(db.findOne('cards', { _id: descendant._id })).toMatchObject({
        listId: parent.listId, parentId: parent._id, description: 'Local note',
      });
    } finally {
      records[1].customStatusId = review;
      for (const id of [parent.listId, descendant.listId]) db.deleteMany('listSyncCredentials', { listId: id });
    }
    await call(page, 'setListSyncSource', listId, { type: 'wrikeapi', url, projectKey: 'Folder1',
      token: 'wrike-test', fields: ['title', 'startDate', 'dueDate', 'dueComplete', 'subtasks'] });
    await openSync(page, listId);
    await expect(page.locator('[data-field="dueComplete"] .materialCheckBox')).toHaveClass(/is-checked/);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const card = db.findOne('cards', { listId, syncExternalId: 'Task1' });
    const child = db.findOne('cards', { listId, syncExternalId: 'Task2' });
    expect(child.parentId).toBe(card._id);
    records[1].superTaskIds = [];
    expect(await call(page, 'syncCardNow', child._id)).toMatchObject({ updated: 1, subtasksUpdated: 1 });
    expect(db.findOne('cards', { _id: child._id }).parentIds).toEqual([]);
    records[1].superTaskIds = ['Task1'];
    expect(await call(page, 'syncCardNow', child._id)).toMatchObject({ updated: 1, subtasksUpdated: 1 });
    expect(db.findOne('cards', { _id: child._id }).parentId).toBe(card._id);
    await call(page, 'setListSyncSource', listId, { type: 'wrikeapi', url, projectKey: 'Folder1',
      token: 'wrike-test', fields: ['title', 'startDate', 'dueDate', 'dueComplete'] });
    records = [{ ...records[0], title: 'Release ready', status: 'Completed', dates: { type: 'Backlog' } }, { ...records[1], title: 'Updated child' }];
    await call(page, 'syncListNow', listId);
    const updated = db.findOne('cards', { _id: card._id });
    expect(updated).toMatchObject({ title: 'Release ready', dueComplete: true });
    expect(updated.dueAt ?? null).toBeNull();
    expect(updated.startAt ?? null).toBeNull();
    expect(db.findOne('cards', { _id: child._id })).toMatchObject({ archived: false, parentId: card._id, title: 'Publish' });
    await expect(page.getByText('Release ready', { exact: true })).toBeVisible();
  } finally {
    db.deleteMany('listSyncCredentials', { listId });
    if (importedBoardId) db.cleanup({ boardIds: [importedBoardId] });
    await new Promise(resolve => fixture.close(resolve));
  }
});

test('Planka Sync mirrors visible memberships and distinguishes missing and empty links', async ({ boardPage: page, user, board }) => {
  const listId = board.listIds[0];
  const email = 'planka-member@example.test';
  plankaCard = { id: '90', boardId: '77', listId: '81', name: 'Planka card', commentsTotal: 0 };
  const membership = { cardId: '90', userId: '20' };
  const read = () => db.findOne('cards', { listId, syncExternalId: '90' });
  try {
    db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address: email, verified: true }] } });
    plankaMemberFixture = { users: [{ id: '20', email }], cardMemberships: [membership] };
    await call(page, 'setListSyncSource', listId, { type: 'planka', url: `${base}/planka`, projectKey: '77',
      username: 'test', token: 'fixture', fields: ['title', 'plankaPeople'] });
    await openSync(page, listId);
    await expect(page.locator('.js-toggle-sync-field[data-field="plankaPeople"]')).toContainText('Members');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, plankaPeopleUpdated: 1 });
    const card = read();
    expect(card).toMatchObject({ members: [user.id], plankaSyncedMemberIds: [user.id] });

    plankaMemberFixture.users = [{ id: '20', name: 'Private email' }];
    expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ updated: 0 });
    delete plankaMemberFixture.cardMemberships;
    expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ updated: 0 });
    expect(read().members).toEqual([user.id]);

    plankaMemberFixture.cardMemberships = [];
    const preview = await call(page, 'previewCardListSync', card._id);
    expect(preview.preview.items).toMatchObject([{ fields: ['members'] }]);
    expect(read().members).toEqual([user.id]);
    expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ plankaPeopleUpdated: 1 });
    expect(read()).toMatchObject({ members: [], plankaSyncedMemberIds: [] });
  } finally {
    plankaMemberFixture = undefined;
    plankaCard = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Planka independent swimlane Sync writes labels after its first baseline', async ({ boardPage: page, board }) => {
  const [listId, otherListId] = board.listIds;
  const localLabel = 'planka-scoped-ready';
  const link = { cardId: '90', labelId: '91' };
  const labels = [{ id: '91', name: 'Ready', color: 'berry-red' }];
  const included = { labels, cardLabels: [] };
  plankaCard = { id: '90', boardId: '77', listId: '81', name: 'Planka card', commentsTotal: 0 };
  plankaLabelFixture = { included, writes: [], writeLink: link };
  try {
    db.updateOne('boards', { _id: board.boardId }, { $push: { labels: { _id: localLabel, name: 'Ready', color: 'red' } } });
    await call(page, 'setListSyncSource', otherListId, { type: 'planka', url: `${base}/planka`, projectKey: '77',
      username: 'test', token: 'fixture', fields: ['title', 'labels'] });
    expect(await call(page, 'syncListNow', otherListId)).toMatchObject({ created: 1 });
    const card = db.findOne('cards', { listId: otherListId, syncExternalId: '90' });
    db.updateOne('cards', { _id: card._id }, { $set: { listId } });
    const [scope] = await call(page, 'getScopedSyncSettings', 'swimlane', card.swimlaneId);
    await call(page, 'setScopedSyncSettings', 'swimlane', card.swimlaneId, listId, {
      key: scope.key, version: scope.version, fields: ['title', 'labels'], archiveCards: false, writeBack: true,
      sourceKey: card.syncSourceKey, username: 'test', token: 'fixture',
    });
    const sync = () => call(page, 'syncSwimlaneNow', card.swimlaneId);
    await sync();
    expect(db.findOne('cards', { _id: card._id }).plankaLabelBaseline).toMatchObject({ localIds: [] });
    expect(plankaLabelFixture.writes).toEqual([]);

    db.updateOne('cards', { _id: card._id }, { $set: { labelIds: [localLabel] } });
    await sync();
    expect(included.cardLabels).toEqual([link]);
    expect(db.findOne('cards', { _id: card._id }).syncLabelIds).toEqual([localLabel]);
    await sync();
    expect(plankaLabelFixture.writes).toEqual(['POST']);
  } finally {
    plankaLabelFixture = undefined;
    plankaCard = undefined;
  }
});

test('Planka List Sync confirms an already applied label and mirrors its later removal', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  plankaCard = { id: '90', boardId: '77', listId: '81', name: 'Planka card', commentsTotal: 0 };
  const labels = [{ id: '91', name: 'Ready', color: 'berry-red' }];
  const link = { cardId: '90', labelId: '91' };
  const localLabel = 'planka-local-ready';
  const included = { labels, cardLabels: [] };
  plankaLabelFixture = { included, writes: [] };
  try {
    db.updateOne('boards', { _id: board.boardId }, {
      $set: { syncEffectsEnabled: true },
      $push: { labels: { _id: localLabel, name: 'Ready', color: 'red' } },
    });
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'planka', url: `${base}/planka`, projectKey: '77',
      username: 'test', token: 'fixture', fields: ['title', 'labels'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = db.findOne('cards', { listId, syncExternalId: '90' });
    expect(card.plankaLabelBaseline).toMatchObject({ localIds: [] });

    await page.locator('.minicard', { hasText: 'Planka card' }).locator('.minicard-title').click();
    await page.locator('.card-details a.add-label.js-add-labels').first().click();
    await page.locator('.js-select-label', { hasText: 'Ready' }).click();
    await expect.poll(() => db.findOne('cards', { _id: card._id }).labelIds).toEqual([localLabel]);
    included.cardLabels = [link];
    await call(page, 'syncListNow', listId);
    expect(db.findOne('cards', { _id: card._id }).syncLabelIds).toEqual([localLabel]);

    included.cardLabels = [];
    await call(page, 'syncListNow', listId);
    expect(db.findOne('cards', { _id: card._id }).labelIds || []).toEqual([]);
    expect(plankaLabelFixture.writes).toEqual([]);
  } finally {
    plankaLabelFixture = undefined;
  }
});

test('Planka List Sync mirrors complete comment sets and preserves comments after an incomplete fetch', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  plankaCard = { id: '90', boardId: '77', listId: '81', name: 'Planka card', commentsTotal: 1 };
  const remote = { id: '182', text: 'Original comment', userId: '8', createdAt: '2028-02-29T10:00:00Z' };
  const included = { users: [{ id: '8', username: 'reviewer', name: 'Reviewer' }] };
  plankaComments = { items: [remote], included };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'planka', url: `${base}/planka`, projectKey: '77',
      username: 'user', token: 'fixture-password', fields: ['title', 'comments'] });
    await openSync(page, listId);
    await expect(page.locator('[data-field="comments"] .materialCheckBox')).toHaveClass(/is-checked/);
    await call(page, 'syncListNow', listId);
    const card = db.findOne('cards', { listId, syncExternalId: '90' });
    const comments = () => db.find('card_comments', { cardId: card._id, syncCommentId: 'planka:182' });
    expect(comments().map(comment => comment.text)).toEqual(['Reviewer: Original comment']);
    plankaComments = { items: [{ ...remote, text: 'Edited comment' }], included };
    await call(page, 'syncListNow', listId);
    expect(comments().map(comment => comment.text)).toEqual(['Reviewer: Edited comment']);
    plankaComments = { unexpected: true };
    await call(page, 'syncListNow', listId);
    expect(comments()).toHaveLength(1);
    plankaCard.commentsTotal = 0;
    await call(page, 'syncListNow', listId);
    expect(comments()).toHaveLength(0);
  } finally {
    plankaComments = null;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Planka List Sync sends a new comment once and stops retrying after uncertain delivery', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  plankaCard = { id: '90', boardId: '77', listId: '81', name: 'Planka card', commentsTotal: 0 };
  plankaComments = { items: [] };
  plankaCommentWrites = [];
  failPlankaComment = false;
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'planka', url: `${base}/planka`, projectKey: '77',
      username: 'user', token: 'fixture-password', fields: ['title', 'comments'], writeBack: true });
    await openSync(page, listId);
    await expect(page.locator('[data-operation="writeBack"]')).toContainText('Comments');
    await call(page, 'syncListNow', listId);
    const card = db.findOne('cards', { listId, syncExternalId: '90' });
    const add = text => {
      const _id = db.uid('comment');
      db.insertOne('card_comments', { _id, boardId: board.boardId, cardId: card._id,
        userId: user.id, text, createdAt: new Date() });
      return _id;
    };
    const first = add('Checked the pump');
    expect((await call(page, 'syncCardNow', card._id)).error).toBeUndefined();
    await call(page, 'syncListNow', listId);
    expect(plankaCommentWrites).toEqual(['Checked the pump']);
    expect(db.find('card_comments', { cardId: card._id })).toMatchObject([
      { _id: first, text: 'Checked the pump', plankaSentCommentId: 'planka:201' },
    ]);
    const edit = text => db.updateOne('card_comments', { _id: first }, { $set: { text } });
    edit('Updated in WeKan');
    await call(page, 'syncListNow', listId);
    expect(plankaComments.items[0].text).toBe('Updated in WeKan');
    expect(db.findOne('card_comments', { _id: first }).plankaCommentSentBaseline.text).toBe('Updated in WeKan');
    plankaComments.items[0].text = 'Changed in Planka';
    edit('Concurrent WeKan edit');
    await call(page, 'syncListNow', listId);
    expect(plankaComments.items[0].text).toBe('Changed in Planka');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('Planka comment changed');
    edit('Updated in WeKan');
    const second = add('Delivery unconfirmed');
    failPlankaComment = true;
    await call(page, 'syncListNow', listId);
    failPlankaComment = false;
    await call(page, 'syncListNow', listId);
    expect(plankaCommentWrites).toEqual(['Checked the pump', 'Delivery unconfirmed']);
    expect(db.findOne('card_comments', { _id: second }).plankaCommentSendStartedAt).toBeTruthy();
    expect(db.find('card_comments', { cardId: card._id })).toHaveLength(2);
  } finally {
    failPlankaComment = false;
    plankaComments = plankaCommentWrites = null;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

async function syncWhenIdle(page, id, method = 'syncListNow') {
  let result;
  // The background replay scan can briefly hold the lease.
  await expect.poll(async () => {
    result = await call(page, method, id);
    return result.error !== 'Sync is already running or its settings are being saved. Retry shortly.';
  }).toBe(true);
  return result;
}

test('Planka List Sync deletes a previously sent comment only while the remote text matches', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  plankaCard = { id: '90', boardId: '77', listId: '81', name: 'Planka card', commentsTotal: 0 };
  plankaComments = { items: [] };
  plankaCommentWrites = [];
  failPlankaComment = false;
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'planka', url: `${base}/planka`, projectKey: '77',
      username: 'user', token: 'fixture-password', fields: ['title', 'comments'], writeBack: true });
    expect(await syncWhenIdle(page, listId)).not.toHaveProperty('error');
    const card = db.findOne('cards', { listId, syncExternalId: '90' });
    expect(card).toBeTruthy();
    const commentId = db.uid('comment');
    const text = 'Checked the pump';
    db.insertOne('card_comments', { _id: commentId, boardId: board.boardId, cardId: card._id,
      userId: user.id, text, createdAt: new Date() });
    expect(await syncWhenIdle(page, listId)).not.toHaveProperty('error');
    expect(plankaCommentWrites).toEqual([text]);
    const deletion = await page.request.delete(`/api/boards/${board.boardId}/cards/${card._id}/comments/${commentId}`, {
      headers: { Authorization: `Bearer ${user.token}` },
    });
    expect(deletion.status()).toBe(200);
    expect(db.findOne('plankaCommentDeletes', { _id: commentId })).toMatchObject({ remoteId: 'planka:201' });
    plankaComments.items[0].text = 'Changed in Planka';
    await syncWhenIdle(page, listId);
    expect(plankaComments.items[0].text).toBe('Changed in Planka');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('unavailable for deletion');
    plankaComments.items[0].text = text;
    await syncWhenIdle(page, listId);
    await syncWhenIdle(page, listId);
    expect(plankaComments.items).toEqual([]);
    expect(db.findOne('plankaCommentDeletes', { _id: commentId })).toBeNull();
    expect(db.find('card_comments', { cardId: card._id })).toHaveLength(0);
  } finally {
    plankaComments = plankaCommentWrites = null;
    db.deleteMany('plankaCommentDeletes', { boardId: board.boardId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Planka List Sync mirrors checklist items by source identity and keeps local edits', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  plankaCard = { id: '90', boardId: '77', listId: '81', name: 'Planka card', commentsTotal: 0 };
  plankaChecklistFixture = {
    taskLists: [
      { id: 'list-11', cardId: '90', name: 'Review', position: 1 },
      { id: 'list-12', cardId: '90', name: 'Removed in Planka', position: 2 },
      { id: 'list-13', cardId: '90', name: 'Empty in Planka', position: 3 },
    ],
    tasks: [
      { id: 'task-22', taskListId: 'list-11', name: 'Check the pump', isCompleted: false, position: 1 },
      { id: 'task-24', taskListId: 'list-12', name: 'Remove with list', isCompleted: false, position: 1 },
      { id: 'task-23', taskListId: 'list-11', name: 'Remove from source', isCompleted: false, position: 2 },
    ],
  };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'planka', url: `${base}/planka`, projectKey: '77',
      username: 'user', token: 'fixture-password', fields: ['title', 'checklists'] });
    await openSync(page, listId);
    await expect(page.locator('[data-field="checklists"] .materialCheckBox')).toHaveClass(/is-checked/);
    await call(page, 'syncListNow', listId);
    const card = db.findOne('cards', { listId, syncExternalId: '90' });
    const checklist = db.findOne('checklists', { cardId: card._id, title: 'Review' });
    const removedList = db.findOne('checklists', { cardId: card._id, title: 'Removed in Planka' });
    const emptyList = db.findOne('checklists', { cardId: card._id, title: 'Empty in Planka' });
    const removedChild = db.findOne('checklistItems', { checklistId: removedList._id });
    const item = db.findOne('checklistItems', { checklistId: checklist._id, title: 'Check the pump' });
    const removed = db.findOne('checklistItems', { checklistId: checklist._id, title: 'Remove from source' });
    expect(checklist.title).toBe('Review');
    expect(item).toMatchObject({ title: 'Check the pump', isFinished: false });
    db.updateOne('checklistItems', { _id: item._id }, { $set: { title: 'Local note' } });
    plankaChecklistFixture.taskLists[0].name = 'Review renamed';
    plankaChecklistFixture.tasks[0] = { ...plankaChecklistFixture.tasks[0], name: 'Remote note', isCompleted: true };
    const preview = await call(page, 'previewCardListSync', card._id);
    expect(preview).toMatchObject({ canApply: true, preview: { updated: 1,
      items: [{ externalId: '90', fields: ['checklists'] }] } });
    expect(db.findOne('checklists', { _id: checklist._id }).title).toBe('Review');
    expect(await call(page, 'syncSwimlaneNow', card.swimlaneId)).toMatchObject([{ updated: 1 }]);
    expect(db.findOne('checklists', { _id: checklist._id }).title).toBe('Review renamed');
    expect(db.findOne('checklistItems', { _id: item._id })).toMatchObject({ title: 'Local note', isFinished: true });
    plankaChecklistFixture.taskLists = [];
    plankaChecklistFixture.tasks = [null];
    await call(page, 'syncListNow', listId);
    expect(db.findOne('checklistItems', { _id: removed._id })).toBeTruthy();
    expect(db.findOne('checklists', { _id: removedList._id })).toBeTruthy();
    plankaChecklistFixture.taskLists = [{ id: 'list-11', cardId: '90', name: 'Review renamed', position: 1 }];
    plankaChecklistFixture.tasks = [];
    await call(page, 'syncListNow', listId);
    expect(db.find('checklistItems', { checklistId: checklist._id })).toMatchObject([
      { _id: item._id, title: 'Local note', isFinished: true },
    ]);
    expect(db.findOne('checklists', { _id: removedList._id })).toBeFalsy();
    expect(db.findOne('checklists', { _id: emptyList._id })).toBeFalsy();
    expect(db.findOne('checklistItems', { _id: removedChild._id })).toBeFalsy();
    plankaChecklistFixture.taskLists = [];
    await call(page, 'syncListNow', listId);
    expect(db.findOne('checklists', { _id: checklist._id })).toBeTruthy();
    await page.goto(`/b/${board.boardId}/${board.slug}/${card._id}`);
    await expect(page.locator('.js-checklist-item').filter({ hasText: 'Local note' })).toBeVisible();
    await expect(page.getByText('Removed in Planka', { exact: true })).toHaveCount(0);
  } finally {
    plankaChecklistFixture = null;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Planka List Sync writes checklist edits and preserves remote conflicts', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  plankaCard = { id: '90', boardId: '77', listId: '81', name: 'Planka card', commentsTotal: 0 };
  plankaChecklistFixture = {
    cards: [plankaCard, { ...plankaCard, id: '91', name: 'Other card' }],
    taskLists: [{ id: 'list-11', cardId: '90', name: 'Review', position: 1 },
      { id: 'list-12', cardId: '91', name: 'Other checklist', position: 1 }],
    tasks: [{ id: 'task-22', taskListId: 'list-11', name: 'Inspect', isCompleted: false, position: 1 }],
  };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'planka', url: `${base}/planka`, projectKey: '77',
      username: 'user', token: 'fixture-password', fields: ['title', 'checklists'], writeBack: true });
    await openSync(page, listId);
    await expect(page.locator('[data-operation="writeBack"]')).toContainText('Checklists');
    await call(page, 'syncListNow', listId);
    const card = db.findOne('cards', { listId, syncExternalId: '90' });
    const [checklist] = db.find('checklists', { cardId: card._id });
    const [item] = db.find('checklistItems', { checklistId: checklist._id });
    db.updateOne('checklists', { _id: checklist._id }, { $set: { title: 'Reviewed' } });
    db.updateOne('checklistItems', { _id: item._id }, { $set: { title: 'Inspected', isFinished: true } });
    const other = db.findOne('cards', { listId, syncExternalId: '91' });
    const [otherChecklist] = db.find('checklists', { cardId: other._id });
    db.updateOne('checklists', { _id: otherChecklist._id }, { $set: { title: 'Unselected edit' } });
    const scoped = await call(page, 'syncCardNow', card._id);
    expect(scoped.error).toBeUndefined();
    expect(plankaChecklistFixture.taskLists[1].name).toBe('Other checklist');
    expect(db.findOne('checklists', { _id: otherChecklist._id }).title).toBe('Unselected edit');
    db.updateOne('checklists', { _id: otherChecklist._id }, { $set: { title: 'Other checklist' } });
    expect(plankaChecklistFixture.taskLists[0].name).toBe('Reviewed');
    expect(plankaChecklistFixture.tasks[0]).toMatchObject({ name: 'Inspected', isCompleted: true });
    expect(db.findOne('checklistItems', { _id: item._id })).toMatchObject({ plankaSyncTitle: 'Inspected', plankaSyncFinished: true });
    plankaChecklistFixture.tasks[0].name = 'Remote edit';
    db.updateOne('checklistItems', { _id: item._id }, { $set: { title: 'Local edit' } });
    await call(page, 'syncListNow', listId);
    expect(plankaChecklistFixture.tasks[0].name).toBe('Remote edit');
    expect(db.findOne('checklistItems', { _id: item._id }).title).toBe('Local edit');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('Planka checklist or task changed');
  } finally {
    plankaChecklistFixture = null;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Planka List Sync writes new checklists and tasks once and keeps their WeKan IDs', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  plankaCard = { id: '90', boardId: '77', listId: '81', name: 'Planka card', commentsTotal: 0 };
  plankaChecklistFixture = { taskLists: [], tasks: [] };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'planka', url: `${base}/planka`, projectKey: '77',
      username: 'user', token: 'fixture-password', fields: ['title', 'checklists'], writeBack: true });
    await call(page, 'syncListNow', listId);
    const card = db.findOne('cards', { listId, syncExternalId: '90' });
    const shared = { boardId: board.boardId, cardId: card._id, createdAt: new Date(), sort: 0 };
    const checklistId = db.uid('checklist');
    const itemId = db.uid('item');
    db.insertOne('checklists', { ...shared, _id: checklistId, title: 'New checklist' });
    db.insertOne('checklistItems', { ...shared, _id: itemId, checklistId, title: 'New task', isFinished: true });
    await call(page, 'syncListNow', listId);
    await call(page, 'syncListNow', listId);
    expect(plankaChecklistFixture.taskLists).toMatchObject([{ cardId: '90', name: 'New checklist' }]);
    const [remoteList] = plankaChecklistFixture.taskLists;
    expect(plankaChecklistFixture.tasks).toMatchObject([
      { taskListId: remoteList.id, name: 'New task', isCompleted: true },
    ]);
    expect(db.find('checklists', { cardId: card._id })).toMatchObject([{ _id: checklistId, plankaRemoteId: remoteList.id }]);
    expect(db.find('checklistItems', { checklistId })).toMatchObject([{ _id: itemId }]);
    const pending = db.uid('checklist');
    db.insertOne('checklists', { ...shared, _id: pending, title: 'Unconfirmed list' });
    await call(page, 'syncListNow', listId);
    await call(page, 'syncListNow', listId);
    expect(plankaChecklistFixture.taskLists.filter(list => list.name === 'Unconfirmed list')).toHaveLength(1);
    expect(db.find('checklists', { cardId: card._id }).map(list => list._id).sort()).toEqual([checklistId, pending].sort());
    await page.goto(`/b/${board.boardId}/${board.slug}/${card._id}`);
    await expect(page.locator('.js-checklist-item').filter({ hasText: 'New task' })).toHaveCount(1);
  } finally {
    plankaChecklistFixture = null;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Planka List Sync writes checklist deletions and preserves remote additions', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  plankaCard = { id: '90', boardId: '77', listId: '81', name: 'Planka card', commentsTotal: 0 };
  plankaChecklistFixture = {
    taskLists: [{ id: 'list-11', cardId: '90', name: 'Review', position: 1 }],
    tasks: [{ id: 'task-22', taskListId: 'list-11', name: 'Inspect', isCompleted: false, position: 1 }],
  };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'planka', url: `${base}/planka`, projectKey: '77',
      username: 'user', token: 'fixture-password', fields: ['title', 'checklists'], writeBack: true });
    await call(page, 'syncListNow', listId);
    const card = db.findOne('cards', { listId, syncExternalId: '90' });
    const [checklist] = db.find('checklists', { cardId: card._id });
    const [item] = db.find('checklistItems', { checklistId: checklist._id });
    const path = `/api/boards/${board.boardId}/cards/${card._id}/checklists/${checklist._id}`;
    const auth = { headers: { Authorization: `Bearer ${user.token}` } };
    expect((await page.request.delete(`${path}/items/${item._id}`, auth)).status()).toBe(200);
    expect(db.findOne('plankaChecklistDeletes', { localId: item._id })).toMatchObject({ remoteTaskId: 'task-22' });
    await call(page, 'syncListNow', listId);
    expect(plankaChecklistFixture.tasks).toEqual([]);

    expect((await page.request.delete(path, auth)).status()).toBe(200);
    plankaChecklistFixture.tasks.push({ id: 'task-23', taskListId: 'list-11', name: 'Remote addition',
      isCompleted: true, position: 1 });
    await call(page, 'syncListNow', listId);
    expect(plankaChecklistFixture.taskLists).toHaveLength(1);
    expect(plankaChecklistFixture.tasks).toHaveLength(1);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('unavailable for deletion');
    expect(db.find('checklists', { cardId: card._id })).toEqual([]);
    plankaChecklistFixture.tasks = [];
    await call(page, 'syncListNow', listId);
    expect(plankaChecklistFixture.taskLists).toEqual([]);
    expect(db.find('plankaChecklistDeletes', { cardId: card._id })).toEqual([]);
    await page.goto(`/b/${board.boardId}/${board.slug}/${card._id}`);
    await expect(page.getByText('Review', { exact: true })).toHaveCount(0);
  } finally {
    plankaChecklistFixture = null;
    db.deleteMany('plankaChecklistDeletes', { boardId: board.boardId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Planka List Sync writes selected card text and due dates and skips a moved card', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  plankaCard = { id: '90', boardId: '77', listId: '81', name: 'Original title', description: null, dueDate: '2028-02-29T06:45:00-03:00', isDueCompleted: true, stopwatch: { startedAt: null, total: 1800 }, commentsTotal: 0 };
  plankaWrites = [];
  movePlankaBeforeWrite = false;
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await call(page, 'setListSyncSource', listId, { type: 'planka', url: `${base}/planka`, projectKey: '77',
    username: 'user', token: 'fixture-password', fields: ['title', 'description', 'dueDate', 'dueComplete', 'spentTime'], writeBack: true });
  await openSync(page, listId);
  const writeBack = page.locator('[data-operation="writeBack"]');
  await expect(writeBack).toContainText('WeKan → Planka');
  await expect(writeBack).toContainText(/spent time/i);
  await expect(writeBack).toContainText('Labels');
  await expect(page.locator('[data-field="dueComplete"] .materialCheckBox')).toHaveClass(/is-checked/);
  try {
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, durable: true });
    const card = db.findOne('cards', { listId, syncExternalId: '90' });
    expect(card).toMatchObject({ dueComplete: true, spentTime: 0.5, syncLastSource: { dueComplete: true, spentTime: 0.5 } });
    expect(new Date(card.dueAt).toISOString()).toBe('2028-02-29T09:45:00.000Z');
    db.updateOne('cards', { _id: card._id }, { $set: {
      title: 'Edited title', description: '**Markdown**', dueAt: new Date('2028-03-02T12:34:56Z'), dueComplete: false, spentTime: 1.25,
    } });
    const scoped = await call(page, 'syncSwimlaneNow', card.swimlaneId);
    expect(scoped).toHaveLength(1);
    expect(scoped[0].error).toBeUndefined();
    expect(plankaWrites).toEqual([{
      body: { name: 'Edited title', description: '**Markdown**', dueDate: '2028-03-02T12:34:56.000Z', isDueCompleted: false, stopwatch: { startedAt: null, total: 4500 } }, authorization: 'Bearer session-token',
    }]);
    plankaCard.isDueCompleted = true;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(db.findOne('cards', { _id: card._id }).dueComplete).toBe(true);
    db.updateOne('cards', { _id: card._id }, { $set: { description: '' }, $unset: { dueAt: '' } });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: expect.any(Number) });
    expect(plankaWrites[1].body).toEqual({ description: null, dueDate: null });
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Another local edit' } });
    movePlankaBeforeWrite = true;
    await call(page, 'syncListNow', listId);
    expect(plankaWrites).toHaveLength(2);
    expect(plankaCard.name).toBe('Edited title');
    expect(plankaCard.listId).toBe('82');
  } finally {
    movePlankaBeforeWrite = false;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira Sync moves a card to a linked sprint and back to the backlog', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const options = [{ id: 31, state: 'future', name: 'Sprint Thirty-One', originBoardId: 8 },
    { id: 30, state: 'closed', name: 'Finished sprint', originBoardId: 8 }];
  writableJiraIssue = { id: '901', key: 'JIRAWB-1', sprintOptions: options,
    fields: { project: { key: 'JIRAWB' }, summary: 'Jira sprint issue', customfield_44: [] } };
  secondaryJiraIssue = { id: '903', key: 'JIRAWB-2',
    fields: { project: { key: 'JIRAWB' }, summary: 'Second Jira sprint issue', customfield_44: [] } };
  jiraWrites = [];
  db.updateOne('boards', { _id: board.boardId }, { $set: { 'scrum.enabled': true } });
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'sprint'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const card = db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
    expect(card.syncLastSource.sprint).toBe('');
    const sprint = db.findOne('scrumSprints', { boardId: board.boardId, 'provenance.recordId': '31' });
    db.updateOne('cards', { _id: card._id }, { $set: { 'scrum.sprintId': sprint._id } });
    expect((await call(page, 'syncCardNow', card._id)).error).toBeUndefined();
    expect(db.findOne('cards', { _id: card._id }).syncLastSource.sprint).toBe(sprint._id);
    db.updateOne('cards', { _id: card._id }, { $set: { 'scrum.sprintId': null } });
    expect((await call(page, 'syncCardNow', card._id)).error).toBeUndefined();
    expect((await call(page, 'syncCardNow', card._id)).error).toBeUndefined();
    expect(jiraWrites).toEqual([
      { path: '/rest/agile/1.0/sprint/31/issue', body: { issues: ['901'] } },
      { path: '/rest/agile/1.0/backlog/issue', body: { issues: ['901'] } },
    ]);
    expect(writableJiraIssue.fields.customfield_44).toEqual([options[1]]);
    expect(db.findOne('cards', { _id: card._id }).syncLastSource.sprint).toBe('');
    const issues = [writableJiraIssue, secondaryJiraIssue];
    const linkedCard = key => db.findOne('cards', { listId, syncExternalId: key });
    for (const issue of issues) {
      db.updateOne('cards', { _id: linkedCard(issue.key)._id }, { $set: { 'scrum.sprintId': sprint._id } });
    }
    writableJiraIssue.ignoreSprintMoveAt = 3;
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toHaveLength(4);
    const pending = issues.find(issue => issue.id === jiraWrites[2].body.issues[0]);
    const moved = issues.find(issue => issue !== pending);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain(`did not confirm the sprint edit for issue ${pending.id}`);
    expect(linkedCard(pending.key).scrum.sprintId).toBe(sprint._id);
    expect(linkedCard(pending.key).syncLastSource.sprint).toBe('');
    expect(linkedCard(moved.key).syncLastSource.sprint).toBe(sprint._id);
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toHaveLength(5);
    expect(linkedCard(pending.key).syncLastSource.sprint).toBe(sprint._id);
  } finally {
    writableJiraIssue = undefined;
    secondaryJiraIssue = undefined;
    jiraWrites = undefined;
    db.deleteMany('scrumSprints', { boardId: board.boardId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira Sync writes a card fix version and acknowledges it on the next read', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const versions = [{ id: '7', name: 'Release Seven' }, { id: '9', name: 'Release Nine', description: 'Original notes', released: false, archived: false, startDate: '2028-02-01', releaseDate: '2028-03-01' }];
  writableJiraIssue = { id: '901', key: 'JIRAWB-1', fixVersionOptions: versions,
    fields: { project: { key: 'JIRAWB' }, summary: 'Jira release issue', fixVersions: [versions[0]] } };
  jiraWrites = [];
  db.updateOne('boards', { _id: board.boardId }, { $set: { 'scrum.enabled': true } });
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'releases'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
    const release = db.findOne('scrumReleases', { boardId: board.boardId, 'provenance.recordId': '9' });
    expect(release).toBeTruthy();
    db.updateOne('cards', { _id: card._id }, {
      $set: { 'scrum.releaseId': release._id, 'scrum.releaseIds': [release._id] },
    });
    expect((await call(page, 'syncCardNow', card._id)).error).toBeUndefined();
    expect(jiraWrites.map(write => write.body)).toEqual([{ fields: { fixVersions: [{ id: '9' }] } }]);
    expect(db.findOne('cards', { _id: card._id }).syncLastSource.releases).toEqual([release._id]);
    expect((await call(page, 'syncCardNow', card._id)).error).toBeUndefined();
    expect(jiraWrites).toHaveLength(1);
    db.updateOne('scrumReleases', { _id: release._id }, { $set: { name: 'Local Jira rename', notes: '', state: 'released', plannedEnd: new Date('2028-03-02') } });
    expect((await call(page, 'syncCardNow', card._id)).error).toBeUndefined();
    expect(jiraWrites).toHaveLength(1);
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(jiraWrites[1]).toEqual({ path: '/rest/api/2/version/9', body: { name: 'Local Jira rename', description: '', released: true, releaseDate: '2028-03-02' } });
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(jiraWrites).toHaveLength(2);
    const saved = db.findOne('scrumReleases', { _id: release._id });
    await call(page, 'scrum.saveRelease', board.boardId, release._id, { catalogEdits: { jiraArchived: true } }, saved.revision);
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(jiraWrites[2]).toEqual({ path: '/rest/api/2/version/9', body: { archived: true } });
    expect(db.findOne('scrumReleases', { _id: release._id }).provenance).toMatchObject({
      jiraArchived: true, syncCatalogEdits: {},
    });
    const archived = db.findOne('scrumReleases', { _id: release._id });
    await call(page, 'scrum.saveRelease', board.boardId, release._id,
      { plannedStart: null, plannedEnd: null }, archived.revision);
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(jiraWrites[3]).toEqual({ path: '/rest/api/2/version/9', body: { startDate: null, releaseDate: null } });
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(jiraWrites).toHaveLength(4);
    db.updateOne('cards', { _id: card._id }, {
      $unset: { 'scrum.releaseId': '' }, $set: { 'scrum.releaseIds': [] },
    });
    writableJiraIssue.ignoreFixVersionEdit = true;
    expect((await call(page, 'syncCardNow', card._id)).error).toContain('Jira did not confirm 1 fix version edit');
    expect(jiraWrites[4].body).toEqual({ fields: { fixVersions: [] } });
    expect(db.findOne('cards', { _id: card._id }).syncLastSource.releases).toEqual([release._id]);
    writableJiraIssue.ignoreFixVersionEdit = false;
    expect((await call(page, 'syncCardNow', card._id)).error).toBeUndefined();
    expect(db.findOne('cards', { _id: card._id }).syncLastSource.releases).toEqual([]);
    for (const version of versions) {
      db.updateOne('scrumReleases', { boardId: board.boardId, 'provenance.recordId': version.id },
        { $set: { name: `Renamed ${version.id}` } });
    }
    const before = jiraWrites.length;
    writableJiraIssue.ignoreVersionWriteAt = before + 1;
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toHaveLength(before + 2);
    const ignored = jiraWrites[before].path.split('/').at(-1);
    const applied = jiraWrites[before + 1].path.split('/').at(-1);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain(`did not confirm the update for release ${ignored}`);
    expect(versions.find(version => version.id === applied).name).toBe(`Renamed ${applied}`);
    expect(versions.find(version => version.id === ignored).name).not.toBe(`Renamed ${ignored}`);
    expect(db.findOne('scrumReleases', { boardId: board.boardId, 'provenance.recordId': ignored }).name).toBe(`Renamed ${ignored}`);
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toHaveLength(before + 3);
    expect(versions.find(version => version.id === ignored).name).toBe(`Renamed ${ignored}`);
  } finally {
    writableJiraIssue = undefined;
    jiraWrites = undefined;
    db.deleteMany('scrumReleases', { boardId: board.boardId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync continues after one issue rejects its update', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const issue = (id, number) => ({ id, key: `JIRAWB-${number}`, fields: {
    summary: `Issue ${number}`, project: { key: 'JIRAWB' },
  } });
  writableJiraIssue = issue('901', 1);
  secondaryJiraIssue = issue('903', 2);
  jiraWrites = [];
  rejectFirstJiraPut = true;
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const issues = [writableJiraIssue, secondaryJiraIssue];
    const card = key => db.findOne('cards', { listId, syncExternalId: key });
    for (const item of issues) {
      db.updateOne('cards', { _id: card(item.key)._id }, { $set: { title: `Edit ${item.id}` } });
    }
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toHaveLength(2);
    const rejected = issues.find(item => `Edit ${item.id}` === jiraWrites[0].body.fields.summary);
    const saved = issues.find(item => item !== rejected);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain(`issue ${rejected.id} with HTTP 400`);
    expect(card(rejected.key).title).toBe(`Edit ${rejected.id}`);
    expect(saved.fields.summary).toBe(`Edit ${saved.id}`);
    expect(card(saved.key).syncLastSource.title).toBe(`[${saved.key}] Edit ${saved.id}`);
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toHaveLength(3);
    expect(rejected.fields.summary).toBe(`Edit ${rejected.id}`);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeFalsy();
    saved.ignoreSummaryEdit = true;
    const pending = '  Title with local spacing  ';
    db.updateOne('cards', { _id: card(saved.key)._id }, { $set: { title: pending } });
    await call(page, 'syncListNow', listId);
    expect(jiraWrites[3].body.fields.summary).toBe('Title with local spacing');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('Jira did not confirm 1 title edit');
    expect(card(saved.key).title).toBe(pending);
    saved.ignoreSummaryEdit = false;
    await call(page, 'syncListNow', listId);
    expect(card(saved.key).title).toBe(`[${saved.key}] Title with local spacing`);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeFalsy();
  } finally {
    rejectFirstJiraPut = undefined;
    secondaryJiraIssue = undefined;
    writableJiraIssue = undefined;
    jiraWrites = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync continues after an unconfirmed workflow transition', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('jira-unconfirmed-status');
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text', name: 'Jira source status' });
  const issue = (id, number) => ({ id, key: `JIRAWB-${number}`, fields: {
    summary: `Issue ${number}`, project: { key: 'JIRAWB' }, status: { id: '1', name: 'Open' },
  }, transitions: [{ id, to: { id: '2', name: 'Review' }, fields: {} }] });
  writableJiraIssue = issue('901', 1);
  secondaryJiraIssue = issue('903', 2);
  jiraWrites = [];
  ignoreFirstJiraTransition = true;
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'jiraStatus'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const issues = [writableJiraIssue, secondaryJiraIssue];
    const card = key => db.findOne('cards', { listId, syncExternalId: key });
    for (const item of issues) {
      db.updateOne('cards', { _id: card(item.key)._id }, { $set: { customFields: [{ _id: fieldId, value: 'Review' }] } });
    }
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toHaveLength(2);
    const unconfirmed = issues.find(item => item.id === jiraWrites[0].transition.id);
    const saved = issues.find(item => item !== unconfirmed);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('1 status transition');
    expect(card(unconfirmed.key).syncLastSource.jiraStatus).toBe('Open');
    expect(card(unconfirmed.key).customFields).toContainEqual({ _id: fieldId, value: 'Review' });
    expect(card(saved.key).syncLastSource.jiraStatus).toBe('Review');
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toHaveLength(3);
    expect(card(unconfirmed.key).syncLastSource.jiraStatus).toBe('Review');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeFalsy();
  } finally {
    ignoreFirstJiraTransition = undefined;
    secondaryJiraIssue = undefined;
    writableJiraIssue = undefined;
    jiraWrites = undefined;
    db.deleteOne('customFields', { _id: fieldId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync writes titles, descriptions, due dates and estimates after checking the current issue', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const fieldId = `${listId}-jira-estimate`;
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'number', name: 'Jira points',
    settings: { jiraEstimateFieldId: 'customfield_100', jiraEstimateUnit: 'points' } });
  writableJiraIssue = { id: '901', key: 'JIRAWB-1', self: base + '/rest/api/2/issue/901', fields: { customfield_100: 3, summary: 'Original title', description: 'Original *description*', duedate: '2028-02-29', project: { key: 'JIRAWB' } } };
  jiraWrites = [];
  changeJiraBeforeWrite = false;
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
    token: 'fixture', fields: ['title', 'description', 'dueDate', 'estimate'], estimateCustomFieldId: fieldId, writeBack: true });
  await openSync(page, listId);
  await expect(page.locator('[data-operation="writeBack"]')).toContainText('WeKan → Jira');
  try {
    expect(await syncWhenIdle(page, listId)).toMatchObject({ created: 1 });
    const card = db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Edited title', customFields: [{ _id: fieldId, value: 0 }], description: '## Notes\n\nUse \\[~reviewer\\].\n\nH<sub>2</sub>O and x<sup>2</sup>.\n\nGrade **A**, ~~B~~, <u>C</u>. Path C:\\\\Build\\\\Logs. Use **`--help`**.\n\n1. Edited **description**\n   - Nested item\n2. Verify\n\n---\n\n> ## Review\n>\n> Bring **notes**.\n>\n> ---\n>\n> | Result |\n> | --- |\n> | Pass |\n>\n> - Check the build\n>\n> ```js\n> const ready = true;\n> ```\n\n| Item | State |\n| --- | --- |\n| Build | [**Guide**](<https://example.org/guide)>) |\n\n![Build diagram](https://example.org/build.png)' }, $unset: { dueAt: '' } });
    expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ updated: expect.any(Number) });
    expect(jiraWrites).toEqual([{ body: { fields: { summary: 'Edited title', description: 'h2. Notes\n\nUse \\[~reviewer\\].\n\nH~2~O and x^2^.\n\nGrade *A*, -B-, +C+. Path C:&#92;Build&#92;Logs. Use *{{--help}}*.\n\n# Edited *description*\n#* Nested item\n# Verify\n\n----\n\n{quote}\nh2. Review\n\nBring *notes*.\n\n----\n\n||Result||\n|Pass|\n\n* Check the build\n\n{code:js}\nconst ready = true;\n{code}\n{quote}\n\n||Item||State||\n|Build|[*Guide*|https://example.org/guide)]|\n\n!https://example.org/build.png|alt=Build diagram!', duedate: null, customfield_100: 0 } }, authorization: 'Bearer fixture' }]);
    expect(db.findOne('cards', { _id: card._id })).toMatchObject({
      title: '[JIRAWB-1] Edited title', syncLastSource: { title: '[JIRAWB-1] Edited title', dueDate: '', estimate: 0 },
    });
    db.updateOne('cards', { _id: card._id }, { $set: { description: '', customFields: [] } });
    expect(await syncWhenIdle(page, listId)).toMatchObject({ updated: expect.any(Number) });
    expect(jiraWrites[1].body).toEqual({ fields: { description: null, customfield_100: null } });
    const panel = '{panel:title=Review|borderStyle=solid}\nOriginal note\n\n{code:js|title=Example}\nconst ready = true;\n{code}\n{panel}';
    writableJiraIssue.fields.description = panel;
    expect(await syncWhenIdle(page, listId)).toMatchObject({ updated: 1 });
    const panelCard = db.findOne('cards', { _id: card._id });
    expect(panelCard.description).toContain('<!-- jira-panel:');
    db.updateOne('cards', { _id: card._id }, { $set: { description: panelCard.description.replace('Original note', '**Edited** note') } });
    await syncWhenIdle(page, listId);
    expect(jiraWrites[2].body).toEqual({ fields: { description: panel.replace('Original note', '*Edited* note') } });
    const compactMacros = '{quote}\n{panel:title=Compact|borderStyle=dashed} Original compact note {panel}\n\n' +
      'bq. Original nested note\n\n' +
      '{color:teal}\nOriginal checklist\n\n{color:red}\n* First item\n* Second item\n{color}\n\nOriginal ending\n{color}\n\n' +
      '{color:teal}Original outer {color:#b0d}*inner*{color} and outer{color}.\n\n' +
      '{code:js|title=Sample}const ready = true;{code}\n\n{noformat}  [keep]  {noformat}\n{quote}\n\n' +
      '{color:teal}\n{panel:title=Context}\n{quote}\nOriginal color-wrapped quote\n{quote}\n{panel}\n{color}\n\n' +
      '{panel:title=Follow-up}\n{quote}Original first line\nOriginal second line\n{quote}\n{panel}\n\n' +
      '{quote} Original quote {quote}\n\n' +
      '{panel:title=Adjacent}Original panel{panel}\n{quote}\nOriginal multiline quote\n\nOriginal second paragraph\n{quote}\n' +
      '{code:js}const ready = true;{code}\n\n' +
      '{panel:title=Same line}Original lead{panel}{quote} Original quote {quote}{code:js}const ready = true;{code}\n\n' +
      '{panel:title=With spaces}Original lead{panel} \t{quote} Original spaced quote {quote}  {code:js}const ready = true;{code}\n\n' +
      'Before\n{quote}\nOriginal first quote\n{quote}\n{quote} Original second quote {quote}\nAfter\n\n' +
      '{quote}\nBefore panel\n{panel:title=Plan}\nOriginal panel text\n{panel}\nAfter panel\n{quote}\n\n' +
      '{quote}\nBefore color\n{color:teal}\nOriginal color text\n{color}\nAfter color\n{quote}\n\n' +
      '{quote}\nBefore literal\n{noformat}Original literal text{noformat}\nAfter literal\n{quote}\n\n' +
      '{quote}\n{panel:title=Paired}\nOriginal panel\n{panel}\n{noformat}Original adjacent literal{noformat}\n{quote}\n\n' +
      'Original *evidence [^results.pdf] for review* with !diagram.png|thumbnail, width=320, alt=Build diagram!.\n\n' +
      '||Diagram||Notes||\n|!table-diagram.png|thumbnail, alt=Table diagram!|Original table note|\n\n' +
      '{quote}\nBefore table\n|Original headerless cell|{{echo ready | cat}}|\n||Original section||\n|Second row|Pass|Detail|\nAfter table\n{quote}\n\n' +
      '* Standard item\n- Original dash item\n# Numbered item\n\n' +
      'See [#build] and [Open the *Guide* for _details_|JIRAWB-2#résumé].\n\nUse [https://example.org/runbook_(production)] or [mailto:reviewer@example.org?subject=Review].\n\n{anchor:build}Checkpoint.';
    writableJiraIssue.fields.description = compactMacros;
    expect(await syncWhenIdle(page, listId)).toMatchObject({ updated: 1 });
    const compactCard = db.findOne('cards', { _id: card._id });
    expect(compactCard.description).toContain('<!-- jira-color-block:teal -->\n\n<!-- jira-panel:title%3DContext -->');
    expect(compactCard.description).toContain('<!-- jira-panel-inline:');
    expect(compactCard.description).toContain('> > Original nested note');
    expect(compactCard.description).toContain('> <!-- jira-quote:inline:%20:%20 -->');
    expect(compactCard.description).toContain('> <!-- jira-quote:multiline:adjacent:newline -->');
    expect(compactCard.description).toContain('jira-compact:code:js%7Ctitle%3DSample');
    expect(compactCard.description).toContain('jira-compact:noformat:');
    expect(compactCard.description).toContain('<!-- jira-color-block:teal -->');
    expect(compactCard.description).toContain('<!-- jira-color-block:red -->');
    expect(compactCard.description).toContain('<span style="color:teal">Original outer <span style="color:#b0d">**inner**</span> and outer</span>');
    expect(compactCard.description).toContain('**evidence [^results.pdf] for review**');
    expect(compactCard.description).toContain('![Build diagram](diagram.png "jira-image-options:');
    expect(compactCard.description).toMatch(
      /\| !\[Table diagram\]\(table-diagram\.png "jira-image-options:[^"]+"\) \| Original table note \|/,
    );
    expect(compactCard.description).toContain('> <!-- jira-wiki-table:1:1:body:headers=010:widths=2,1,3 -->');
    expect(compactCard.description).toContain('+ Original dash item');
    expect(compactCard.description).toContain('[#build](#jira-anchor-build)');
    expect(compactCard.description).toContain('[Open the **Guide** for _details_](<' + base +
      '/browse/JIRAWB-2#r%C3%A9sum%C3%A9> "jira-issue-anchor")');
    db.updateOne('cards', { _id: card._id }, { $set: { description: compactCard.description.replaceAll('Original', 'Edited') } });
    await syncWhenIdle(page, listId);
    expect(jiraWrites[3]?.body, db.findOne('lists', { _id: listId })?.syncWriteBackError || 'compact description was written')
      .toEqual({ fields: { description: compactMacros.replaceAll('Original', 'Edited') } });
    writableJiraIssue.fields.description = '{include:original}';
    expect(await syncWhenIdle(page, listId)).toMatchObject({ updated: 1 });
    db.updateOne('cards', { _id: card._id }, { $set: { description: 'Replacement' } });
    await syncWhenIdle(page, listId);
    expect(jiraWrites).toHaveLength(4);
    expect(writableJiraIssue.fields.description).toBe('{include:original}');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('does not support this formatting');
    db.updateOne('cards', { _id: card._id }, { $set: { description: '{include:original}' } });
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Second local edit' } });
    changeJiraBeforeWrite = true;
    expect(await syncWhenIdle(page, listId)).toMatchObject({ conflicts: [expect.objectContaining({ field: 'title' })] });
    expect(jiraWrites).toHaveLength(4);
    expect(writableJiraIssue.fields.summary).toBe('New Jira title');
    changeJiraBeforeWrite = false;
    writableJiraIssue.fields.customfield_100 = 8;
    db.updateOne('cards', { _id: card._id }, { $set: { title: '[JIRAWB-1] New Jira title',
      customFields: [{ _id: fieldId, value: 2 }] } });
    const conflict = await syncWhenIdle(page, listId);
    expect(conflict.conflicts).toContainEqual(expect.objectContaining({ field: 'estimate', local: 2, incoming: 8 }));
    expect(jiraWrites).toHaveLength(4);

    db.updateOne('customFields', { _id: fieldId }, { $set: { readOnly: true } });
    const baseline = db.findOne('cards', { _id: card._id }).syncLastSource;
    writableJiraIssue.fields.summary = baseline.title.replace(/^\[JIRAWB-1\] /, '');
    writableJiraIssue.fields.customfield_100 = baseline.estimate;
    db.updateOne('cards', { _id: card._id }, { $set: { title: '[JIRAWB-1] Edit with read-only estimate' } });
    await syncWhenIdle(page, listId);
    expect(jiraWrites[4]?.body).toEqual({ fields: { summary: 'Edit with read-only estimate' } });
    expect(writableJiraIssue.fields.customfield_100).toBe(baseline.estimate);
    const originalEstimate = baseline.estimate === null ? [] : [{ _id: fieldId, value: baseline.estimate }];
    db.updateOne('cards', { _id: card._id }, { $set: { customFields: originalEstimate } });
    writableJiraIssue.fields.customfield_100 = 13;
    await syncWhenIdle(page, listId);
    expect(db.findOne('cards', { _id: card._id }).customFields).toContainEqual({ _id: fieldId, value: 13 });
    expect(jiraWrites).toHaveLength(5);
  } finally {
    db.deleteOne('customFields', { _id: fieldId });
    changeJiraBeforeWrite = false;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync syncs the selected Start date and distinguishes missing from cleared', async ({ page, user, board }) => {
  const listId = board.listIds[0];
  writableJiraIssue = { id: '901', key: 'JIRAWB-1', fields: { summary: 'Scheduled issue', project: { key: 'JIRAWB' },
    customfield_105: '2028-02-29', duedate: '2028-03-01' } };
  jiraWrites = [];
  changeJiraBeforeWrite = false;
  const card = () => db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, {
      type: 'jira', url: base, projectKey: 'JIRAWB', token: 'fixture', fields: ['title', 'startDate', 'dueDate'], writeBack: true,
    });
    await openSync(page, listId);
    await expect(page.locator('[data-field="startDate"] .materialCheckBox')).toHaveClass(/is-checked/);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(card().startAt).toBe('2028-02-29T00:00:00.000Z');
    expect(card().syncLastSource.startDateMapping).toBe('customfield_105');
    db.updateOne('cards', { _id: card()._id }, { $set: { startAt: new Date('2028-03-04T12:00:00Z'), dueAt: new Date('2028-03-06T00:00:00Z') } });
    await call(page, 'syncListNow', listId);
    expect(jiraWrites[0].body).toEqual({ fields: { customfield_105: '2028-03-04', duedate: '2028-03-06' } });
    expect(card().syncLastSource.startDate).toBe('2028-03-04');
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toHaveLength(1);
    delete writableJiraIssue.fields.customfield_105;
    await call(page, 'syncListNow', listId);
    expect(card().startAt.slice(0, 10)).toBe('2028-03-04');
    expect(jiraWrites).toHaveLength(1);
    writableJiraIssue.fields.customfield_105 = '2028-03-04';
    db.updateOne('cards', { _id: card()._id }, { $unset: { startAt: '', dueAt: '' } });
    await call(page, 'syncListNow', listId);
    expect(jiraWrites[1].body).toEqual({ fields: { customfield_105: null, duedate: null } });
    expect(card().startAt ?? null).toBeNull();
    expect(card().dueAt ?? null).toBeNull();
    writableJiraIssue.denyStartDateEditMetadata = true;
    db.updateOne('cards', { _id: card()._id }, { $set: { title: 'Updated schedule', startAt: new Date('2028-03-05T00:00:00Z') } });
    await call(page, 'syncListNow', listId);
    expect(jiraWrites[2].body).toEqual({ fields: { summary: 'Updated schedule' } });
    expect(writableJiraIssue.fields.customfield_105).toBeNull();
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('Jira did not allow 1 Start date edit');
    delete writableJiraIssue.denyStartDateEditMetadata;
    await call(page, 'syncListNow', listId);
    expect(jiraWrites[3].body).toEqual({ fields: { customfield_105: '2028-03-05' } });
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeFalsy();
  } finally {
    writableJiraIssue = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync writes only the selected mapped time estimate', async ({ page, user, board }) => {
  const listId = db.findOne('lists', { boardId: board.boardId })._id;
  const fieldId = `${listId}-original-time`;
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'number', name: 'Jira original estimate',
    settings: { jiraTimeField: 'original' } });
  writableJiraIssue = { id: '901', key: 'JIRAWB-1', fields: { project: { key: 'JIRAWB' }, summary: 'Estimated issue',
    timetracking: { originalEstimateSeconds: 3600, remainingEstimateSeconds: 1800 } } };
  jiraWrites = [];
  changeJiraBeforeWrite = false;
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'originalEstimate'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
    expect(card.syncLastSource.originalEstimate).toBe(1);
    db.updateOne('cards', { _id: card._id }, { $set: { customFields: [{ _id: fieldId, value: 1.25 }] } });
    changeJiraEstimateBeforeWrite = ['remainingEstimateSeconds', 2400];
    await call(page, 'syncListNow', listId);
    expect(jiraWrites.map(write => write.body)).toEqual([
      { update: { timetracking: [{ edit: { originalEstimate: '75m' } }] } },
    ]);
    expect(writableJiraIssue.fields.timetracking.remainingEstimateSeconds).toBe(2400);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeFalsy();
    expect(db.findOne('cards', { _id: card._id }).syncLastSource.originalEstimate).toBe(1.25);
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toHaveLength(1);
    db.updateOne('cards', { _id: card._id }, { $set: {
      title: 'Edited despite invalid duration', customFields: [{ _id: fieldId, value: 1.251 }],
    } });
    await call(page, 'syncListNow', listId);
    expect(jiraWrites[1].body).toEqual({ fields: { summary: 'Edited despite invalid duration' } });
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('Enter a duration in whole minutes');
    expect(db.findOne('cards', { _id: card._id }).customFields).toContainEqual({ _id: fieldId, value: 1.251 });
    db.updateOne('cards', { _id: card._id }, { $set: { customFields: [{ _id: fieldId, value: 2 }] } });
    writableJiraIssue.ignoreEstimateEdit = 'originalEstimate';
    await call(page, 'syncListNow', listId);
    expect(jiraWrites.at(-1).body).toEqual({ update: { timetracking: [{ edit: { originalEstimate: '120m' } }] } });
    expect(jiraWrites).toHaveLength(3);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('Jira did not confirm 1 estimate edit');
    expect(db.findOne('cards', { _id: card._id }).customFields).toContainEqual({ _id: fieldId, value: 2 });
    changeJiraEstimateBeforeWrite = ['originalEstimateSeconds', 10800];
    const conflict = await call(page, 'syncListNow', listId);
    expect(conflict.conflicts).toContainEqual(expect.objectContaining({ field: 'originalEstimate', local: 2, incoming: 3 }));
    expect(jiraWrites).toHaveLength(3);
  } finally {
    changeJiraEstimateBeforeWrite = undefined;
    db.deleteOne('customFields', { _id: fieldId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync mirrors allocated time, backlog position and source revision', async ({ page, user, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('openproject-allocated-time');
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'number', name: 'Allocated time (hours)' });
  const positionFieldId = db.uid('openproject-backlog-position');
  db.insertOne('customFields', { _id: positionFieldId, boardIds: [board.boardId], type: 'number', name: 'OpenProject backlog position' });
  const revisionFieldId = db.uid('openproject-revision');
  db.insertOne('customFields', { _id: revisionFieldId, boardIds: [board.boardId], type: 'number', name: 'OpenProject source revision' });
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  writablePackage = { id: 41, subject: 'Allocated work', allocatedTime: 'PT15M', position: 137, lockVersion: 0 };
  const card = () => db.findOne('cards', { listId, syncExternalId: '41' });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base, projectKey: 'writeback', token: 'fixture', fields: ['title', 'allocatedTime', 'position', 'lockVersion'],
    });
    await openSync(page, listId);
    await expect(page.locator('[data-field="allocatedTime"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-field="position"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-field="lockVersion"] .materialCheckBox')).toHaveClass(/is-checked/);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, durable: true });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 0.25 });
    expect(card().customFields).toContainEqual({ _id: positionFieldId, value: 137 });
    expect(card().customFields).toContainEqual({ _id: revisionFieldId, value: 0 });
    writablePackage.lockVersion = 2;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(card().customFields).toContainEqual({ _id: revisionFieldId, value: 2 });
    const sort = card().sort;
    delete writablePackage.lockVersion;
    delete writablePackage.position;
    delete writablePackage.allocatedTime;
    await call(page, 'syncListNow', listId);
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 0.25 });
    expect(card().customFields).toContainEqual({ _id: positionFieldId, value: 137 });
    expect(card().customFields).toContainEqual({ _id: revisionFieldId, value: 2 });
    writablePackage.lockVersion = null;
    writablePackage.position = null;
    writablePackage.allocatedTime = null;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(card().customFields.some(field => [fieldId, positionFieldId, revisionFieldId].includes(field._id))).toBe(false);
    expect(card().sort).toBe(sort);
  } finally {
    writablePackage = undefined;
    db.deleteMany('customFields', { _id: { $in: [fieldId, positionFieldId, revisionFieldId] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync preserves local watchers and reconciles verified source watchers', async ({ boardPage: page, user, board }) => {
  const listId = board.listIds[0];
  const address = 'openproject-watcher@example.test';
  const watcherPathField = db.uid('openproject-watchers-path');
  db.insertOne('customFields', { _id: watcherPathField, boardIds: [board.boardId], type: 'text',
    name: 'OpenProject source watchers path' });
  const remote = { _type: 'User', id: 23, email: address, _links: { self: { href: '/tracker/api/v3/users/23' } } };
  writablePackage = { id: 41, subject: 'Watched work', _links: { watchers: { href: '/tracker/api/v3/work_packages/41/watchers' } } };
  secondaryOpenProjectPackage = { id: 42, subject: 'Other work', _links: { watchers: { href: '/tracker/api/v3/work_packages/42/watchers' } } };
  openProjectWatchers = [];
  const card = () => db.findOne('cards', { listId, syncExternalId: '41' });
  try {
    db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address, verified: true }] } });
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base + '/tracker', projectKey: 'writeback', token: 'fixture', fields: ['title', 'openProjectWatchers', 'watchersReference'],
    });
    await openSync(page, listId);
    await expect(page.locator('[data-field="openProjectWatchers"] .materialCheckBox')).toHaveClass(/is-checked/);
    openProjectWatchers = [remote];
    const creation = (await call(page, 'previewListSync', listId)).preview;
    expect(creation.items).toContainEqual(expect.objectContaining({
      action: 'create', externalId: '41', fields: expect.arrayContaining(['openProjectWatchers']),
    }));
    expect(card()).toBeFalsy();
    openProjectWatchers = [];
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    expect(card().customFields).toContainEqual({ _id: watcherPathField, value: '/api/v3/work_packages/41/watchers' });
    db.updateOne('cards', { _id: card()._id }, { $set: { watchers: ['local-watcher'] } });
    openProjectWatchers = [remote];
    const preview = (await call(page, 'previewListSync', listId)).preview;
    expect(preview.items).toContainEqual(expect.objectContaining({
      action: 'update', externalId: '41', fields: ['openProjectWatchers'],
    }));
    expect(JSON.stringify(preview)).not.toContain(address);
    expect(card().watchers).toEqual(['local-watcher']);
    const cardPreview = (await call(page, 'previewCardListSync', card()._id)).preview;
    expect(cardPreview.items).toEqual(preview.items.filter(item => item.externalId === '41'));
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ updated: 1, openProjectWatchersUpdated: 1 });
    expect(db.findOne('cards', { listId, syncExternalId: '42' }).watchers || []).toEqual([]);
    expect(await call(page, 'scopedSyncRunReports', 'card', card()._id)).toMatchObject([{ updated: 1 }]);
    expect(card()).toMatchObject({ watchers: ['local-watcher', user.id], openProjectSyncedWatcherIds: [user.id] });
    openProjectWatchers = null;
    expect((await call(page, 'previewListSync', listId)).preview.items).toEqual([]);
    await call(page, 'syncListNow', listId);
    expect(card().watchers).toEqual(['local-watcher', user.id]);
    openProjectWatchers = [];
    expect((await call(page, 'previewListSync', listId)).preview.items).toEqual(cardPreview.items);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ openProjectWatchersUpdated: 1 });
    expect(card()).toMatchObject({ watchers: ['local-watcher'], openProjectSyncedWatcherIds: [] });
  } finally {
    db.deleteOne('customFields', { _id: watcherPathField });
    openProjectWatchers = undefined;
    secondaryOpenProjectPackage = undefined;
    writablePackage = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync maps assignees to verified board members', async ({ boardPage: page, user, board }) => {
  const listId = board.listIds[0];
  const address = 'openproject-assignee@example.test';
  const href = '/tracker/api/v3/users/23';
  const assignee = { _type: 'User', id: 23, email: address, _links: { self: { href } } };
  writablePackage = { id: 41, subject: 'Assigned work', _links: { assignee: { href, title: 'Source User' } } };
  openProjectAssignee = { ...assignee, id: 24 };
  const card = () => db.findOne('cards', { listId, syncExternalId: '41' });
  try {
    db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address, verified: true }] } });
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base + '/tracker', projectKey: 'writeback', token: 'fixture', fields: ['title', 'openProjectPeople'],
    });
    await openSync(page, listId);
    await expect(page.locator('[data-field="openProjectPeople"] .materialCheckBox')).toHaveClass(/is-checked/);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(card().members || []).toEqual([]);
    openProjectAssignee = assignee;
    const lanePreview = await call(page, 'previewSwimlaneListSync', card().swimlaneId);
    expect(lanePreview[0].preview.items).toContainEqual(expect.objectContaining({ fields: ['members'] }));
    expect(await call(page, 'syncSwimlaneNow', card().swimlaneId)).toMatchObject([{ updated: 1, openProjectPeopleUpdated: 1 }]);
    expect(card()).toMatchObject({ members: [user.id], openProjectSyncedMemberIds: [user.id] });
    openProjectAssignee = { ...assignee, email: undefined };
    await call(page, 'syncListNow', listId);
    expect(card().members).toEqual([user.id]);
    writablePackage._links.assignee = { href: null };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ openProjectPeopleUpdated: 1 });
    expect(card()).toMatchObject({ members: [], openProjectSyncedMemberIds: [] });
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base + '/tracker', projectKey: 'writeback', token: 'fixture',
      fields: ['title', 'openProjectPeople', 'openProjectResponsiblePeople'],
    });
    openProjectAssignee = assignee;
    writablePackage._links.responsible = { href };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ openProjectPeopleUpdated: 1 });
    expect(card().members).toEqual([user.id]);
    delete writablePackage._links.assignee;
    writablePackage._links.responsible = { href: null };
    await call(page, 'syncListNow', listId);
    expect(card().members).toEqual([user.id]);
    writablePackage._links.assignee = { href: null };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ openProjectPeopleUpdated: 1 });
    expect(card().members).toEqual([]);
  } finally {
    openProjectAssignee = undefined;
    writablePackage = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync mirrors source author and reporter names', async ({ page, request, user, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('openproject-author');
  const reporterId = db.uid('openproject-reporter');
  db.insertOne('customFields', { _id: reporterId, boardIds: [board.boardId], type: 'text', name: 'OpenProject reporter name' });
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text', name: 'OpenProject author name' });
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  const href = '/api/v3/users/23';
  writablePackage = { id: 41, subject: 'Authored work', _links: { author: { href, title: 'Source Author' }, reporter: { href, title: 'Source Reporter' } } };
  const authorField = () => db.findOne('cards', { listId, syncExternalId: '41' })?.customFields?.find(field => field._id === fieldId);
  const reporterField = () => db.findOne('cards', { listId, syncExternalId: '41' })?.customFields?.find(field => field._id === reporterId);
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base, projectKey: 'writeback', token: 'fixture', fields: ['title', 'author', 'reporter'],
    });
    await openSync(page, listId);
    await expect(page.locator('[data-field="author"] .materialCheckBox')).toHaveClass(/is-checked/);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, durable: true });
    expect(authorField()?.value).toBe('Source Author');
    expect(reporterField()?.value).toBe('Source Reporter');
    writablePackage._links.author = { href };
    writablePackage._links.reporter = { href };
    await call(page, 'syncListNow', listId);
    expect(authorField()?.value).toBe('Source Author');
    writablePackage._links.author = { href, title: 'Renamed Author' };
    writablePackage._links.reporter = { href, title: 'Renamed Reporter' };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(authorField()?.value).toBe('Renamed Author');
    expect(reporterField()?.value).toBe('Renamed Reporter');
    const exportPath = `/api/boards/${board.boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`;
    const withPeople = await request.get(exportPath + '&fields=people');
    expect(withPeople.status()).toBe(200);
    expect((await withPeople.json())._embedded.elements.find(item => item.subject === 'Authored work')._links.reporter)
      .toEqual({ title: 'Renamed Reporter' });
    const withoutPeople = await request.get(exportPath + '&fields=custom-fields');
    expect(withoutPeople.status()).toBe(200);
    expect((await withoutPeople.json())._embedded.elements.find(item => item.subject === 'Authored work')._links.reporter)
      .toBeUndefined();
    writablePackage._links.author = { href: null };
    writablePackage._links.reporter = { href: null };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1, durable: true });
    expect(authorField()).toBeUndefined();
    expect(reporterField()).toBeUndefined();
  } finally {
    writablePackage = undefined;
    db.deleteMany('customFields', { _id: { $in: [fieldId, reporterId] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync writes progress only when the work package schema permits it', async ({ page, user, board }) => {
  const listId = db.findOne('lists', { boardId: board.boardId })._id;
  const fieldId = db.uid('op-progress');
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'number', name: 'Progress (%)' });
  writablePackage = { id: 41, lockVersion: 7, subject: 'Progress issue', percentageDone: 10,
    _links: { schema: { href: '/api/v3/work_packages/schemas/10-20' } } };
  openProjectWrites = [];
  raceOpenProject = false;
  progressWritable = false;
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: 'writeback',
      token: 'fixture', fields: ['title', 'progress'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = db.findOne('cards', { listId, syncExternalId: '41' });
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Edited title', customFields: [{ _id: fieldId, value: 0 }] } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites.map(write => write.body)).toEqual([{ lockVersion: 7, subject: 'Edited title' }]);
    expect(writablePackage.percentageDone).toBe(10);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('does not report this progress field as writable');
    progressWritable = true;
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites.map(write => write.body)).toEqual([{ lockVersion: 7, subject: 'Edited title' }, { lockVersion: 8, percentageDone: 0 }]);
    expect(db.findOne('cards', { _id: card._id }).syncLastSource.progress).toBe(0);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeFalsy();

    db.updateOne('customFields', { _id: fieldId }, { $set: { readOnly: true } });
    db.updateOne('cards', { _id: card._id }, { $set: {
      title: 'Title after locking progress', customFields: [{ _id: fieldId, value: 25 }],
    } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites.map(write => write.body).slice(2)).toEqual([
      { lockVersion: 9, subject: 'Title after locking progress' },
    ]);
    expect(writablePackage.percentageDone).toBe(0);
    db.updateOne('cards', { _id: card._id }, { $set: { customFields: [{ _id: fieldId, value: 0 }] } });
    writablePackage.percentageDone = 80;
    await call(page, 'syncListNow', listId);
    expect(db.findOne('cards', { _id: card._id }).customFields).toContainEqual({ _id: fieldId, value: 80 });
    expect(openProjectWrites).toHaveLength(3);

    db.updateOne('customFields', { _id: fieldId }, { $set: { readOnly: false } });
    await call(page, 'syncListNow', listId);
    progressRequired = true;
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Title after clearing progress', customFields: [] } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[3].body).toEqual({ lockVersion: 10, subject: 'Title after clearing progress' });
    expect(writablePackage.percentageDone).toBe(80);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('progress field as optional');
    progressRequired = false;
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[4].body).toEqual({ lockVersion: 11, percentageDone: null });
    expect(db.findOne('cards', { _id: card._id }).syncLastSource.progress).toBeNull();
  } finally {
    progressWritable = undefined;
    progressRequired = undefined;
    db.deleteOne('customFields', { _id: fieldId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync writes selected text, dates, estimates and scheduling back using the work package version with durable Sync', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const fields = ['Estimated time (hours)', 'Remaining time (hours)', 'Story points'].map((name, index) => ({
    _id: `${listId}-estimate-${index}`, boardIds: [board.boardId], type: 'number', name,
  }));
  fields.push({ _id: `${listId}-manual`, boardIds: [board.boardId], type: 'checkbox', name: 'OpenProject manual scheduling' });
  fields.push({ _id: `${listId}-days`, boardIds: [board.boardId], type: 'checkbox', name: 'OpenProject allow non-working days' });
  fields.push({ _id: `${listId}-duration`, boardIds: [board.boardId], type: 'text', name: 'OpenProject scheduled duration' });
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  fields.forEach(field => db.insertOne('customFields', field));
  writablePackage = { duration: 'P1D', scheduleManually: true, ignoreNonWorkingDays: true, storyPoints: 5, estimatedTime: 'PT2H', remainingTime: 'PT1H', id: 41, subject: 'First title', description: { raw: 'Original body' }, lockVersion: 7, startDate: '2028-02-29', dueDate: '2028-03-01' };
  openProjectWrites = [];
  raceOpenProject = false;
  const config = { type: 'openproject', url: base, projectKey: 'writeback', token: 'fixture',
    fields: ['title', 'description', 'startDate', 'dueDate', 'originalEstimate', 'remainingEstimate', 'estimate', 'scheduleManually', 'ignoreNonWorkingDays', 'duration'], estimateCustomFieldId: fields[2]._id, writeBack: true };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await call(page, 'setListSyncSource', listId, config);
  await openSync(page, listId);
  await expect(page.locator('[data-operation="writeBack"]')).toContainText('WeKan → OpenProject');
  try {
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, durable: true });
    const card = db.findOne('cards', { listId, syncExternalId: '41' });
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Edited title', description: '', dueAt: new Date('2028-03-04T19:00:00Z'), customFields: [{ _id: fields[0]._id, value: 1.5 }, { _id: fields[3]._id, value: false }, { _id: fields[4]._id, value: false }, { _id: fields[5]._id, value: 'PT48H' }] }, $unset: { startAt: '' } });
    const result = await call(page, 'syncListNow', listId);
    const writeError = db.findOne('lists', { _id: listId }).syncWriteBackError;
    expect(writeError).toBeFalsy();
    expect(result.error).toBeFalsy();
    expect(result.conflicts || []).toEqual([]);
    expect(openProjectWrites).toEqual([{
      body: { lockVersion: 7, subject: 'Edited title', description: { raw: '' }, startDate: null, dueDate: '2028-03-04', estimatedTime: 'PT5400S', remainingTime: null, storyPoints: null, scheduleManually: false, ignoreNonWorkingDays: false, duration: 'P2D' },
      authorization: `Basic ${Buffer.from('apikey:fixture').toString('base64')}`,
    }]);
    expect(db.findOne('cards', { _id: card._id }).syncLastSource).toMatchObject({ originalEstimate: 1.5, remainingEstimate: null, estimate: null, scheduleManually: false, ignoreNonWorkingDays: false, duration: 'PT48H' });
    expect(db.findOne('cards', { _id: card._id }).customFields).toContainEqual({ _id: fields[5]._id, value: 'PT48H' });
    expect(writablePackage).toMatchObject({ subject: 'Edited title', description: { raw: '' }, startDate: null, dueDate: '2028-03-04' });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites).toHaveLength(1);
    const currentFields = db.findOne('cards', { _id: card._id }).customFields;
    writablePackage._links = { schema: { href: '/api/v3/work_packages/schemas/10-20' } };
    writablePackage.schedulingSchema = { remainingTime: { writable: false } };
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Update without duration',
      customFields: [...currentFields.filter(field => ![fields[0]._id, fields[5]._id].includes(field._id)),
        { _id: fields[0]._id, value: 1.0001 }, { _id: fields[1]._id, value: 2 }, { _id: fields[2]._id, value: 0.5 }] } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[1]?.body).toEqual({ lockVersion: 8, subject: 'Update without duration' });
    expect(writablePackage.duration).toBe('PT48H');
    const skipped = db.findOne('lists', { _id: listId }).syncWriteBackError;
    expect(skipped).toContain('duration as writable and optional');
    expect(skipped).toContain('whole-second precision');
    expect(skipped).toContain('nonnegative whole numbers');
    expect(skipped).toContain('remainingTime as read-only');
    expect(writablePackage.remainingTime).toBeNull();
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Local title', customFields: currentFields } });
    raceOpenProject = true;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ conflicts: [{ field: 'title' }] });
    expect(openProjectWrites[2].body.lockVersion).toBe(9);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('HTTP 409');
    expect(writablePackage.subject).toBe('Concurrent remote title');
    expect(db.findOne('cards', { _id: card._id }).title).toBe('Local title');
    writablePackage.estimatedTime = 'PT3H';
    writablePackage.storyPoints = 8;
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Concurrent remote title',
      customFields: [{ _id: fields[0]._id, value: 0 }, { _id: fields[2]._id, value: 0 }, { _id: fields[3]._id, value: false }, { _id: fields[4]._id, value: false }, { _id: fields[5]._id, value: 'P2D' }] } });
    const conflicting = await call(page, 'syncListNow', listId);
    expect(conflicting.conflicts).toHaveLength(2);
    expect(conflicting.conflicts).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'originalEstimate', local: 0, incoming: 3 }),
      expect.objectContaining({ field: 'estimate', local: 0, incoming: 8 }),
    ]));
    expect(openProjectWrites).toHaveLength(3);
    expect(writablePackage.estimatedTime).toBe('PT3H');
    expect(writablePackage.storyPoints).toBe(8);
  } finally {
    db.deleteMany('customFields', { _id: { $in: fields.map(field => field._id) } });
    writablePackage = undefined;
    raceOpenProject = false;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync continues after one work package rejects its update', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  writablePackage = { id: 41, subject: 'First package', lockVersion: 7 };
  secondaryOpenProjectPackage = { id: 42, subject: 'Second package', lockVersion: 11 };
  openProjectWrites = [];
  rejectFirstOpenProjectPatch = true;
  try {
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: 'writeback',
      token: 'fixture', fields: ['title'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const packages = [writablePackage, secondaryOpenProjectPackage];
    const card = id => db.findOne('cards', { listId, syncExternalId: String(id) });
    for (const item of packages) {
      db.updateOne('cards', { _id: card(item.id)._id }, { $set: { title: `Edit ${item.id}` } });
    }
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites).toHaveLength(2);
    const rejected = packages.find(item => `Edit ${item.id}` === openProjectWrites[0].body.subject);
    const saved = packages.find(item => item !== rejected);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain(`work package ${rejected.id} with HTTP 422`);
    expect(card(rejected.id).title).toBe(`Edit ${rejected.id}`);
    expect(card(rejected.id).syncLastSource.title).toBe(rejected.subject);
    expect(saved.subject).toBe(`Edit ${saved.id}`);
    expect(card(saved.id).syncLastSource.title).toBe(saved.subject);
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites).toHaveLength(3);
    expect(rejected.subject).toBe(`Edit ${rejected.id}`);
    expect(card(rejected.id).syncLastSource.title).toBe(rejected.subject);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeFalsy();
    ignoreOpenProjectPatchAt = 4;
    for (const item of packages) {
      db.updateOne('cards', { _id: card(item.id)._id }, { $set: { title: `Next edit ${item.id}` } });
    }
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites).toHaveLength(5);
    const unconfirmed = packages.find(item => `Next edit ${item.id}` === openProjectWrites[3].body.subject);
    const confirmed = packages.find(item => item !== unconfirmed);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain(`did not confirm the update for work package ${unconfirmed.id}`);
    expect(card(unconfirmed.id).title).toBe(`Next edit ${unconfirmed.id}`);
    expect(card(unconfirmed.id).syncLastSource.title).toBe(`Edit ${unconfirmed.id}`);
    expect(card(confirmed.id).syncLastSource.title).toBe(`Next edit ${confirmed.id}`);
  } finally {
    rejectFirstOpenProjectPatch = undefined;
    ignoreOpenProjectPatchAt = undefined;
    writablePackage = undefined;
    secondaryOpenProjectPackage = undefined;
    openProjectWrites = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync preserves read-only scheduling and sends other edits', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const manual = db.uid('op-writable-scheduling');
  const duration = db.uid('op-writable-duration');
  db.insertOne('customFields', { _id: manual, boardIds: [board.boardId], type: 'checkbox', name: 'OpenProject manual scheduling' });
  db.insertOne('customFields', { _id: duration, boardIds: [board.boardId], type: 'text', name: 'OpenProject scheduled duration' });
  writablePackage = { id: 41, lockVersion: 7, subject: 'Scheduling issue', dueDate: '2028-03-04',
    scheduleManually: true, duration: 'P1D', _links: { schema: { href: '/api/v3/work_packages/schemas/10-20' } },
    schedulingSchema: { dueDate: { writable: false }, scheduleManually: { writable: false }, duration: { writable: true } } };
  openProjectWrites = [];
  try {
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: 'writeback',
      token: 'fixture', fields: ['title', 'dueDate', 'scheduleManually', 'duration'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = db.findOne('cards', { listId, syncExternalId: '41' });
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Edited title', dueAt: new Date('2028-03-05'),
      customFields: [{ _id: manual, value: false }, { _id: duration, value: 'P2D' }] } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites.map(write => write.body)).toEqual([{ lockVersion: 7, subject: 'Edited title', duration: 'P2D' }]);
    expect(writablePackage.scheduleManually).toBe(true);
    expect(writablePackage.dueDate).toBe('2028-03-04');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('dueDate as read-only');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('scheduleManually as read-only');
  } finally {
    db.deleteMany('customFields', { _id: { $in: [manual, duration] } });
    db.deleteMany('listSyncCredentials', { listId });
    writablePackage = undefined;
    openProjectWrites = undefined;
  }
});

for (const scopeType of ['card', 'swimlane']) {
  test(`OpenProject independent ${scopeType} Sync writes new time entries`, async ({ page, user, board }) => {
    const [listId, otherListId] = board.listIds;
    openProjectTimePosts = [];
    const entry = { date: '2026-11-30', hours: 1.25, note: 'Scoped work in WeKan' };
    const source = { type: 'openproject', url: base, projectKey: '927', statusId: '7', token: 'fixture',
      fields: ['title', 'timeEntries'], writeBack: true, openProjectTimeActivityId: '3' };
    try {
      await loginWithToken(page, user.id, user.token);
      await openBoard(page, board.boardId, board.slug);
      await call(page, 'setListSyncSource', otherListId, source);
      expect(await call(page, 'syncListNow', otherListId)).toMatchObject({ created: 1 });
      const card = db.findOne('cards', { listId: otherListId, syncExternalId: '1' });
      db.updateOne('cards', { _id: card._id }, { $set: { listId } });
      const old = await call(page, 'timeEntryAdd', card._id, entry);
      db.updateOne('timeEntries', { _id: old }, { $set: { createdAt: new Date(0) } });

      const scopeId = scopeType === 'card' ? card._id : card.swimlaneId;
      if (scopeType === 'card') {
        await navigateInApp(page, `/b/${board.boardId}/${board.slug}/${card._id}`);
        await page.locator('.js-open-card-details-menu:visible').first().click();
        await page.locator('.js-card-sync-settings').click();
        const form = page.locator('.js-scoped-sync-settings');
        await form.locator('[name="sourceKey"]').selectOption(card.syncSourceKey);
        await form.locator('[name="fields"][value="timeEntries"]').check();
        await form.locator('[name="writeBack"]').check();
        await form.locator('[name="openProjectTimeActivityId"]').fill('4');
        await form.locator('[name="token"]').fill('scope-token');
        await form.getByRole('button', { name: 'Save' }).click();
        await expect(page.locator('.js-pop-over')).toContainText('Saved.');
      } else {
        const [settings] = await call(page, 'getScopedSyncSettings', scopeType, scopeId);
        await call(page, 'setScopedSyncSettings', scopeType, scopeId, listId, {
          key: settings.key, version: settings.version, sourceKey: card.syncSourceKey, token: 'scope-token',
          fields: ['title', 'timeEntries'], archiveCards: false, writeBack: true, openProjectTimeActivityId: '4',
        });
      }
      const [saved] = await call(page, 'getScopedSyncSettings', scopeType, scopeId);
      expect(saved).toMatchObject({ openProjectTimeActivityId: 4 });
      const sent = await call(page, 'timeEntryAdd', card._id, entry);
      const sync = () => call(page, scopeType === 'card' ? 'syncCardNow' : 'syncSwimlaneNow', scopeId);
      await sync();
      await sync();
      expect(db.findOne('timeEntries', { _id: old }).openProjectSentTimeEntryId).toBeUndefined();
      expect(db.findOne('timeEntries', { _id: sent })).toMatchObject({
        openProjectTimeSourceKey: card.syncSourceKey, openProjectTimeSentActivityId: 4, openProjectSentTimeEntryId: '401',
      });
      expect(openProjectTimePosts).toHaveLength(1);
      expect(openProjectTimePosts[0]._links.activity.href).toBe('/api/v3/time_entries/activities/4');
    } finally {
      openProjectTimePosts = undefined;
    }
  });
}

test('OpenProject List Sync sends new time entries once', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  openProjectTimeMode = 'scoped';
  openProjectTimePosts = [];
  openProjectTimePatchCount = 0;
  removedOpenProjectTimeEntries = [];
  const config = { type: 'openproject', url: base, projectKey: '927', statusId: '7', token: 'fixture',
    fields: ['title', 'timeEntries'], writeBack: true };
  const entry = { date: '2026-11-30', hours: 1.25, note: 'Work in WeKan' };
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, config);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = db.findOne('cards', { listId, syncExternalId: '1' });
    const old = await call(page, 'timeEntryAdd', card._id, entry);
    db.updateOne('timeEntries', { _id: old }, { $set: { createdAt: new Date(0) } });

    await call(page, 'setListSyncSource', listId, { ...config, openProjectTimeActivityId: '3' });
    await openSync(page, listId);
    await expect(page.locator('.js-openproject-time-activity-id')).toHaveValue('3');
    const sent = await call(page, 'timeEntryAdd', card._id, entry);
    await call(page, 'syncListNow', listId);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeFalsy();
    expect(db.findOne('timeEntries', { _id: sent })).toMatchObject({
      openProjectSentTimeEntryId: '401',
      openProjectTimeSourceKey: card.syncSourceKey,
      openProjectTimeWorkPackageId: '1',
      openProjectTimeSentActivityId: 3,
    });
    expect(openProjectTimePosts).toEqual([{ spentOn: entry.date, hours: 'PT1.25H', comment: { raw: entry.note },
      _links: { entity: { href: '/api/v3/work_packages/1' }, activity: { href: '/api/v3/time_entries/activities/3' } } }]);
    await call(page, 'syncListNow', listId);
    expect(openProjectTimePosts).toHaveLength(1);

    await page.evaluate(() => Popup.close());
    db.updateOne('boards', { _id: board.boardId }, { $set: { allowsSpentTime: true } });
    await navigateInApp(page, `/b/${board.boardId}/${board.slug}/${card._id}`);
    const timeSection = page.locator('[data-card-section="time"]');
    const spentTimeMenu = page.locator('.js-section-spent-time');
    await expect(timeSection).toBeVisible();
    if (!await spentTimeMenu.isVisible() && await timeSection.locator('.js-toggle-card-section').getAttribute('aria-expanded') === 'false') {
      await timeSection.locator('.js-toggle-card-section').click();
    }
    await spentTimeMenu.click();
    await page.locator(`.js-time-entry-edit[data-id="${sent}"]`).click();
    const form = page.locator('.js-time-entry-add');
    await expect(form.locator('[name="hours"]')).toHaveValue('1.25');
    await form.locator('[name="hours"]').fill('2');
    await form.locator('[name="note"]').fill('Updated hours');
    await form.locator('button[type="submit"]').click();
    await expect.poll(() => db.findOne('timeEntries', { _id: sent }).hours).toBe(2);

    changedOpenProjectTimeNote = true;
    await call(page, 'syncListNow', listId);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('changed since it was sent');
    expect(openProjectTimePatch).toBeUndefined();
    changedOpenProjectTimeNote = false;
    await call(page, 'syncListNow', listId);
    expect(openProjectTimePatch).toEqual({ spentOn: entry.date, hours: 'PT2H', comment: { raw: 'Updated hours' } });
    expect(db.findOne('timeEntries', { _id: sent }).openProjectTimeEditPending).toBeUndefined();
    await call(page, 'syncListNow', listId);
    expect(openProjectTimePatchCount).toBe(1);

    loseOpenProjectTimeResponse = true;
    const uncertain = await call(page, 'timeEntryAdd', card._id, { ...entry, note: 'Interrupted response' });
    await call(page, 'syncListNow', listId);
    expect(db.findOne('timeEntries', { _id: uncertain }).openProjectSendStartedAt).toBeTruthy();
    await call(page, 'syncListNow', listId);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('unconfirmed');
    expect(openProjectTimePosts).toHaveLength(2);
    expect(await call(page, 'timeEntryRemove', sent)).toBe(true);
    expect(db.findOne('timeEntries', { _id: sent }).openProjectTimeRemovedAt).toBeTruthy();
    expect((await call(page, 'timeEntriesOfCard', card._id)).entries.some(row => row._id === sent)).toBe(false);
    expect(await call(page, 'timeEntryRemove', sent)).toBe(false);
    changedOpenProjectTimeNote = true;
    await call(page, 'syncListNow', listId);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('changed since it was sent');
    expect(removedOpenProjectTimeEntries).toEqual([]);
    changedOpenProjectTimeNote = false;
    await call(page, 'syncListNow', listId);
    expect(removedOpenProjectTimeEntries).toEqual(['401']);
    expect(db.findOne('timeEntries', { _id: sent })).toBeFalsy();
    await call(page, 'syncListNow', listId);
    expect(removedOpenProjectTimeEntries).toEqual(['401']);
  } finally {
    openProjectTimePatch = undefined;
    openProjectTimePosts = undefined;
    removedOpenProjectTimeEntries = undefined;
    changedOpenProjectTimeNote = false;
    loseOpenProjectTimeResponse = false;
    openProjectTimeMode = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync mirrors visible time entries on the card', { tag: '@site-wide' }, async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  openProjectTimeMode = 'scoped';
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  const config = { type: 'openproject', url: base, projectKey: '927', statusId: '7',
    token: 'fixture', fields: ['title', 'timeEntries'] };
  await call(page, 'setListSyncSource', listId, config);
  try {
    await openSync(page, listId);
    await expect(page.locator('[data-field="timeEntries"] .materialCheckBox')).toHaveClass(/is-checked/);
    const before = await call(page, 'previewListSync', listId);
    expect(before.preview.items).toContainEqual(expect.objectContaining({
      action: 'create', externalId: '1', fields: expect.arrayContaining(['timeEntries']),
    }));
    expect(JSON.stringify(before)).not.toContain('Imported hours');
    expect(db.findOne('cards', { listId, syncExternalId: '1' })).toBeFalsy();
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, timeEntriesUpdated: 1 });
    expect((await call(page, 'listSyncRunReports', listId))[0]).toMatchObject({ timeEntriesUpdated: 1 });
    await page.locator('.js-list-sync-reports').click();
    await page.locator('.list-sync-run-reports details summary').first().click();
    await expect(page.locator('.sync-time-entries-updated')).toContainText('Time by day (1)');
    const card = db.findOne('cards', { listId, syncExternalId: '1' });
    expect(card.openProjectTimeEntries).toEqual([{ id: '1', hours: 1.5, date: '2028-02-29', note: 'Imported hours' }]);
    expect(db.find('timeEntries', { cardId: card._id })).toEqual([]);
    await openBoard(page, board.boardId, board.slug);
    await page.locator('.minicard-title').filter({ hasText: 'Work package 1' }).click();
    const entry = page.locator('.openproject-time-entries');
    const timeSection = page.locator('[data-card-section="time"]');
    await expect(timeSection).toBeVisible();
    if (!await entry.isVisible()) await timeSection.locator('.js-toggle-card-section').click();
    await expect(entry).toContainText('Imported hours');
    await call(page, 'setListSyncSource', listId, { ...config, fields: ['title'] });
    await expect(entry).toHaveCount(0);
    await call(page, 'setListSyncSource', listId, { ...config, enabled: false });
    await expect(entry).toHaveCount(0);
    await call(page, 'setListSyncSource', listId, config);
    await expect(entry).toContainText('Imported hours');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ timeEntriesUpdated: 0 });
    openProjectTimeMode = 'overflow';
    expect((await call(page, 'previewListSync', listId)).preview.items).toContainEqual(
      expect.objectContaining({ action: 'update', externalId: '1', fields: ['timeEntries'] }),
    );
    expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ updated: 1, timeEntriesUpdated: 1 });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ timeEntriesUpdated: 0 });
    const [overflowReport] = await call(page, 'listSyncRunReports', listId);
    expect(overflowReport.coverage.source.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: '/timeEntries', reason: 'converted', count: 500 }),
      expect.objectContaining({ path: '/timeEntries', reason: 'excluded-item', count: 3 }),
    ]));
    expect(JSON.stringify(overflowReport)).not.toContain('Imported hours');
    const crowdedCard = db.findOne('cards', { _id: card._id });
    expect(crowdedCard.openProjectTimeEntriesOmitted).toBe(2);
    await expect(entry.locator('.openproject-time-entry-count')).toHaveText('Showing 500 of 502');
    await expect(entry.locator('li').first()).toContainText('Imported hours');
    const exportButton = entry.locator('.js-export-openproject-time-entries');
    const pendingDownload = page.waitForEvent('download');
    await exportButton.click();
    const download = await pendingDownload;
    expect(download.suggestedFilename()).toBe('openproject-time-entries.csv');
    const csv = await require('node:fs/promises').readFile(await download.path(), 'utf8');
    expect(csv.trimEnd().split('\r\n')).toHaveLength(503);
    expect(csv).toContain("3,2028-02-28,1,,'=1+1");
    expect(csv).toContain('Imported hours');
    const settings = db.findOne('settings', {});
    db.updateOne('settings', { _id: settings._id }, { $set: { disableAllExport: true } });
    try {
      await expect(exportButton).toHaveCount(0);
      const blocked = await page.evaluate(async cardId => {
        try { await Meteor.callAsync('exportOpenProjectCardTimeEntries', cardId); }
        catch (error) { return error.error; }
      }, card._id);
      expect(blocked).toBe('export-disabled');
      await expect(entry.locator('.js-browse-openproject-time-entries')).toBeVisible();
    } finally {
      db.updateOne('settings', { _id: settings._id }, settings.disableAllExport === undefined
        ? { $unset: { disableAllExport: '' } } : { $set: { disableAllExport: settings.disableAllExport } });
    }
    await entry.locator('.js-browse-openproject-time-entries').click();
    await expect(entry.locator('.openproject-time-entry-count')).toHaveText('Showing 501–502 of 502');
    await expect(entry.locator('li')).toHaveCount(2);
    await expect(entry.locator('li').last()).toContainText('=1+1');
    await expect(entry.locator('[data-direction="1"]')).toBeDisabled();
    await entry.locator('[data-direction="-1"]').click();
    await expect(entry.locator('.openproject-time-entry-count')).toHaveText('Showing 451–500 of 502');
    await expect(entry.locator('li')).toHaveCount(50);
    await entry.locator('[data-direction="1"]').click();
    await expect(entry.locator('li')).toHaveCount(2);
    await entry.locator('.js-openproject-time-entries-close').click();
    await expect(entry.locator('.openproject-time-entry-count')).toHaveText('Showing 500 of 502');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ timeEntriesUpdated: 0 });
    openProjectTimeMode = 'forbidden';
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0, updated: 0, archived: 0 });
    const [forbiddenReport] = await call(page, 'listSyncRunReports', listId);
    expect(forbiddenReport.coverage.parserWarnings).toBeGreaterThan(0);
    expect(db.findOne('cards', { _id: card._id }).openProjectTimeEntries).toEqual(crowdedCard.openProjectTimeEntries);
    openProjectTimeMode = 'empty';
    const pending = await call(page, 'previewListSync', listId);
    expect(pending.preview).toMatchObject({ updated: 1, items: [
      expect.objectContaining({ action: 'update', externalId: '1', fields: ['timeEntries'] }),
    ] });
    expect(db.findOne('cards', { _id: card._id }).openProjectTimeEntries).toEqual(crowdedCard.openProjectTimeEntries);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ timeEntriesUpdated: 1 });
    expect(db.findOne('cards', { _id: card._id }).openProjectTimeEntries || []).toEqual([]);
    await expect(entry).toHaveCount(0);
    openProjectTimeMode = 'scoped';
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ timeEntriesUpdated: 1 });
    await expect(entry).toContainText('Imported hours');
    await call(page, 'setListSyncSource', listId, { ...config, projectKey: 'unrelated' });
    await expect(entry).toHaveCount(0);
    const denied = await page.evaluate(async cardId => {
      try { await Meteor.callAsync('exportOpenProjectCardTimeEntries', cardId); }
      catch (error) { return error.error; }
    }, card._id);
    expect(denied).toBe('not-authorized');
  } finally {
    openProjectTimeMode = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync refreshes existing hierarchy dropdown metadata', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('op-hierarchy');
  const existing = { _id: 'local-choice', name: 'Custom display label',
    openProjectHref: '/api/v3/custom_field_items/30', openProjectWeight: '10' };
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'dropdown', name: 'Impact',
    settings: { dropdownItems: [existing] } });
  try {
    hierarchyWeight = '17.75';
    hierarchySelection = '/api/v3/custom_field_items/31';
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: '12',
      token: 'fixture', fields: ['title', 'openProjectHierarchy'] });
    const field = () => db.findOne('customFields', { _id: fieldId }).settings.dropdownItems;
    expect((await call(page, 'previewListSync', listId)).preview.items).toContainEqual(expect.objectContaining({
      action: 'create', fields: expect.arrayContaining(['openProjectHierarchy']),
    }));
    expect(field()).toEqual([existing]);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, hierarchyFieldsRefreshed: 1, hierarchyCardsUpdated: 1 });
    expect(field()[0]).toMatchObject({ ...existing, openProjectWeight: '17.75' });
    expect(field().map(option => option.name)).toEqual(['Custom display label', 'Low (1)']);
    const card = () => db.findOne('cards', { listId, syncExternalId: '1' });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: field()[1]._id });
    hierarchySelection = undefined;
    hierarchyWeight = null;
    await openSync(page, listId);
    await page.locator('.js-list-sync-preview').click();
    await expect(page.locator('.sync-hierarchy-catalogs-updated')).toContainText('Custom Fields (1)');
    const catalogPreview = (await call(page, 'previewListSync', listId)).preview;
    expect(catalogPreview).toMatchObject({ hierarchyCatalogsUpdated: 1, updated: 0, items: [] });
    expect(field()[0].openProjectWeight).toBe('17.75');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ hierarchyFieldsRefreshed: 1, hierarchyCardsUpdated: 0 });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: field()[1]._id });
    expect(field()[0].openProjectWeight).toBeUndefined();
    expect(field()).toHaveLength(2);
    expect((await call(page, 'previewListSync', listId)).preview.hierarchyCatalogsUpdated).toBeUndefined();
    hierarchySelection = null;
    hierarchyWeight = '99';
    const scopedPreview = await call(page, 'previewCardListSync', card()._id);
    expect(scopedPreview).toMatchObject({ canApply: true, preview: {
      updated: 1, items: [{ action: 'update', fields: ['openProjectHierarchy'] }],
    } });
    expect(scopedPreview.preview.hierarchyCatalogsUpdated).toBeUndefined();
    expect(card().customFields).toContainEqual({ _id: fieldId, value: field()[1]._id });
    expect(await call(page, 'syncSwimlaneNow', card().swimlaneId)).toMatchObject([
      { updated: 1, hierarchyCardsUpdated: 1, hierarchyFieldsRefreshed: 0 },
    ]);
    expect(card().customFields).toContainEqual({ _id: fieldId, value: '' });
    expect(field()[0].openProjectWeight).toBeUndefined();
    hierarchyCatalogUnavailable = true;
    hierarchySelection = '/api/v3/custom_field_items/30';
    const choicesBeforeFallback = field();
    expect((await call(page, 'previewListSync', listId)).preview.items).toContainEqual(expect.objectContaining({
      action: 'update', fields: expect.arrayContaining(['openProjectHierarchy']),
    }));
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ hierarchyCardsUpdated: 1 });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: existing._id });
    hierarchySelection = '/api/v3/custom_field_items/999';
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ hierarchyCardsUpdated: 0 });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: existing._id });
    expect(field()).toEqual(choicesBeforeFallback);

    expect(db.findOne('customFields', { _id: fieldId }).settings.openProjectChoiceBinding).toMatch(/^[a-f0-9]{64}$/);
    hierarchyExtraOptions = [32, 33, 34].map(id => ({
      label: `Option ${id}`, weight: '1', _links: { self: { href: `/api/v3/custom_field_items/${id}` } },
    }));
    hierarchySelection = '/api/v3/custom_field_items/34';
    hierarchyFieldKey = 'customField8';
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ updated: 0, hierarchyFieldsRefreshed: 0 });
    expect(field()).toEqual(choicesBeforeFallback);
    hierarchyFieldKey = undefined;
    hierarchySelection = '/api/v3/custom_field_items/32';
    const appendPreview = await call(page, 'previewCardListSync', card()._id);
    expect(appendPreview.preview).toMatchObject({ hierarchyCatalogsUpdated: 1, updated: 1 });
    expect(field()).toEqual(choicesBeforeFallback);
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({
      updated: 1, hierarchyCardsUpdated: 1, hierarchyFieldsRefreshed: 1,
    });
    expect(field().map(option => option.openProjectHref)).toEqual([
      ...choicesBeforeFallback.map(option => option.openProjectHref), hierarchySelection,
    ]);
    expect(card().customFields).toContainEqual({ _id: fieldId, value: field()[2]._id });
    expect(field()[0].openProjectWeight).toBeUndefined();

    hierarchySelection = '/api/v3/custom_field_items/33';
    expect(await call(page, 'syncSwimlaneNow', card().swimlaneId)).toMatchObject([
      { updated: 1, hierarchyCardsUpdated: 1, hierarchyFieldsRefreshed: 1 },
    ]);
    expect(card().customFields).toContainEqual({ _id: fieldId, value: field()[3]._id });
    expect(field()).toHaveLength(4);
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({
      updated: 0, hierarchyCardsUpdated: 0, hierarchyFieldsRefreshed: 0,
    });
  } finally {
    hierarchyExtraOptions = hierarchyFieldKey = undefined;
    hierarchyCatalogUnavailable = false;
    hierarchyWeight = undefined;
    hierarchySelection = undefined;
    db.deleteMany('customFields', { _id: fieldId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync writes scalar custom fields only while the upstream value agrees', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('op-writable-count');
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'number', name: 'External count' });
  openProjectScalarValues = { customField9: 5 };
  openProjectCustomWriteVersion = 7;
  openProjectCustomWrites = [];
  try {
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: '13',
      token: 'fixture', fields: ['title', 'openProjectHierarchy'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, hierarchyCardsUpdated: 1 });
    const card = () => db.findOne('cards', { listId, syncExternalId: '18' });
    const setLocal = value => db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [{ _id: fieldId, value }] } });
    setLocal(0);
    await call(page, 'syncCardNow', card()._id);
    expect(openProjectCustomWrites).toEqual([{ lockVersion: 7, customField9: 0 }]);
    setLocal(null);
    await call(page, 'syncCardNow', card()._id);
    expect(openProjectCustomWrites.at(-1)).toEqual({ lockVersion: 8, customField9: null });
    setLocal(8);
    concurrentOpenProjectScalarValue = 9;
    await call(page, 'syncCardNow', card()._id);
    expect(openProjectCustomWrites).toHaveLength(2);
    expect(openProjectScalarValues.customField9).toBe(9);
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 8 });
    await openSync(page, listId);
    await page.locator('.js-list-sync-preview').click();
    const conflict = page.locator('.list-sync-conflict');
    await expect(conflict).toContainText('External count');
    await expect(conflict.locator('pre').first()).toHaveText('8');
    await expect(conflict.locator('pre').last()).toHaveText('9');
    await conflict.locator('.js-resolve-sync-conflict[data-choice="source"]').click();
    await expect(page.locator('.pop-over .list-sync-now-success')).toBeVisible();
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 9 });
  } finally {
    openProjectScalarValues = undefined;
    openProjectCustomWriteVersion = undefined;
    openProjectCustomWrites = undefined;
    concurrentOpenProjectScalarValue = undefined;
  }
});

test('OpenProject card and swimlane previews resolve only their own custom field conflicts', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('op-scoped-conflict');
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'number', name: 'External count' });
  openProjectScalarValues = { customField9: 5 };
  try {
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: '13',
      token: 'fixture', fields: ['title', 'openProjectHierarchy'] });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = () => db.findOne('cards', { listId, syncExternalId: '18' });
    const edit = (local, remote) => {
      db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [{ _id: fieldId, value: local }] } });
      openProjectScalarValues.customField9 = remote;
    };
    edit(6, 7);
    const [review] = (await call(page, 'previewCardListSync', card()._id)).conflicts;
    expect(review).toMatchObject({ fieldName: 'External count', local: '6', incoming: '7' });
    const resolution = { cardId: review.cardId, field: review.field, fingerprint: review.fingerprint, choice: 'source' };
    expect(await call(page, 'resolveScopedSyncConflict', 'swimlane', card().swimlaneId, listId, resolution)).toHaveProperty('error');
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 6 });
    await page.getByText('List choice', { exact: true }).click();
    await page.locator('.js-open-card-details-menu:visible').first().click();
    await page.locator('.js-preview-card-sync').click();
    const cardPopup = page.locator('.js-pop-over');
    await expect(cardPopup).toContainText('External count');
    await cardPopup.getByRole('button', { name: 'Use source value' }).click();
    await expect(cardPopup).toContainText('No results');
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 7 });

    edit(8, 9);
    await openBoard(page, board.boardId, board.slug);
    await page.locator('.js-open-swimlane-menu:visible').first().click();
    await page.locator('.js-preview-swimlane-sync').click();
    const swimlanePopup = page.locator('.js-pop-over');
    await expect(swimlanePopup).toContainText('External count');
    await swimlanePopup.getByRole('button', { name: 'Keep WeKan value' }).click();
    await expect(swimlanePopup).toContainText('No results');
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 8 });
    expect((await call(page, 'previewCardListSync', card()._id)).conflicts).toEqual([]);
  } finally {
    openProjectScalarValues = undefined;
  }
});

test('OpenProject List Sync writes and clears mapped dropdown fields by source reference', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const material = db.uid('op-writable-material');
  const reviewers = db.uid('op-writable-reviewers');
  const steel = '/api/v3/custom_options/30';
  const copper = '/api/v3/custom_options/31';
  const user = '/api/v3/users/23';
  const group = '/api/v3/groups/23';
  db.insertOne('customFields', { _id: material, boardIds: [board.boardId], type: 'dropdown', name: 'Material',
    settings: { dropdownItems: [
      { _id: 'steel', name: 'Steel', openProjectHref: steel }, { _id: 'copper', name: 'Copper', openProjectHref: copper },
    ] } });
  db.insertOne('customFields', { _id: reviewers, boardIds: [board.boardId], type: 'dropdownMultiSelect', name: 'Reviewers',
    settings: { dropdownItems: [
      { _id: 'user', name: 'Reviewer', openProjectHref: user }, { _id: 'team', name: 'Reviewer', openProjectHref: group },
    ] } });
  openProjectListChoice = copper;
  openProjectPrincipalChoices = [{ href: group, title: 'Team' }];
  openProjectCustomWriteVersion = 7;
  openProjectCustomWrites = [];
  try {
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: '13',
      token: 'fixture', fields: ['title', 'openProjectHierarchy'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, hierarchyCardsUpdated: 1 });
    const card = () => db.findOne('cards', { listId, syncExternalId: '18' });
    const setLocal = (option, people) => db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [
      { _id: material, value: option }, { _id: reviewers, value: people },
    ] } });
    setLocal('steel', ['team', 'user']);
    await call(page, 'syncCardNow', card()._id);
    expect(openProjectCustomWrites).toEqual([{ lockVersion: 7, _links: {
      customField8: { href: steel }, customField14: [{ href: group }, { href: user }],
    } }]);
    setLocal('', []);
    await call(page, 'syncCardNow', card()._id);
    expect(openProjectCustomWrites.at(-1)).toEqual({ lockVersion: 8, _links: {
      customField8: { href: null }, customField14: [],
    } });
    setLocal('steel', []);
    openProjectListChoice = copper;
    await call(page, 'syncCardNow', card()._id);
    expect(openProjectCustomWrites).toHaveLength(2);
    expect(card().customFields).toContainEqual({ _id: material, value: 'steel' });
    const [conflict] = (await call(page, 'previewListSync', listId)).conflicts;
    expect(conflict).toMatchObject({ fieldName: 'Material', local: 'Steel', incoming: 'Copper' });
    const resolution = { cardId: card()._id, field: conflict.field, fingerprint: conflict.fingerprint, choice: 'local' };
    openProjectListChoice = null;
    expect(await call(page, 'resolveListSyncConflict', listId, resolution)).toHaveProperty('error');
    openProjectListChoice = copper;
    expect(await call(page, 'resolveListSyncConflict', listId, resolution)).toMatchObject({ resolved: true });
    await call(page, 'syncCardNow', card()._id);
    expect(openProjectCustomWrites.at(-1)).toEqual({ lockVersion: 9, _links: { customField8: { href: steel } } });
    setLocal('', []);
    openProjectListChoice = '/api/v3/custom_options/32';
    const [newOption] = (await call(page, 'previewListSync', listId)).conflicts;
    expect(newOption).toMatchObject({ fieldName: 'Material', local: '', incoming: 'Silver' });
    expect(db.findOne('customFields', { _id: material }).settings.dropdownItems).toHaveLength(2);
    expect(await call(page, 'resolveListSyncConflict', listId, {
      cardId: card()._id, field: newOption.field, fingerprint: newOption.fingerprint, choice: 'source',
    })).toMatchObject({ resolved: true });
    const silver = db.findOne('customFields', { _id: material }).settings.dropdownItems.find(option => option.name === 'Silver');
    expect(card().customFields).toContainEqual({ _id: material, value: silver._id });
    setLocal(silver._id, ['team']);
    openProjectPrincipalChoices = [{ href: user, title: 'Reviewer' }];
    const [reviewerConflict] = (await call(page, 'previewListSync', listId)).conflicts;
    expect(reviewerConflict).toMatchObject({ fieldName: 'Reviewers', local: 'Reviewer (#2)', incoming: 'Reviewer (#1)' });
    expect(await call(page, 'resolveListSyncConflict', listId, {
      cardId: card()._id, field: reviewerConflict.field, fingerprint: reviewerConflict.fingerprint, choice: 'source',
    })).toMatchObject({ resolved: true });
    expect(card().customFields).toContainEqual({ _id: reviewers, value: ['user'] });
  } finally {
    openProjectListChoice = undefined;
    openProjectPrincipalChoices = undefined;
    openProjectCustomWriteVersion = undefined;
    openProjectCustomWrites = undefined;
  }
});

test('OpenProject List Sync mirrors custom dropdown and scalar changes and explicit clears', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('op-custom-option');
  const principalsId = db.uid('op-custom-reviewers');
  db.insertOne('customFields', { _id: principalsId, boardIds: [board.boardId], type: 'dropdownMultiSelect', name: 'Reviewers',
    settings: { dropdownItems: [{ _id: 'existing', name: 'Local reviewer', openProjectHref: '/api/v3/users/23' }] } });
  const versionsId = db.uid('op-custom-versions');
  db.insertOne('customFields', { _id: versionsId, boardIds: [board.boardId], type: 'dropdownMultiSelect', name: 'Release targets',
    settings: { dropdownItems: [{ _id: 'first', name: 'Local release', openProjectHref: '/api/v3/versions/71' }] } });
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'dropdown', name: 'Material',
    settings: { dropdownItems: [{ _id: 'steel', name: 'Local steel', openProjectHref: '/api/v3/custom_options/30' }] } });
  const countId = db.uid('op-custom-count');
  const approvalId = db.uid('op-custom-approved');
  const summaryId = db.uid('op-custom-summary');
  const linkId = db.uid('op-custom-link');
  const reviewUrl = 'https://example.test/review?a=1&b=2#notes';
  const dateId = db.uid('op-custom-date');
  const timestampId = db.uid('op-custom-timestamp');
  const notesId = db.uid('op-custom-notes');
  const timestamp = '2028-02-29T11:24:00.000Z';
  db.insertOne('customFields', { _id: countId, boardIds: [board.boardId], type: 'number', name: 'External count' });
  const unrelatedCountId = db.uid('op-custom-count-text');
  db.insertOne('customFields', { _id: unrelatedCountId, boardIds: [board.boardId], type: 'text', name: 'External count' });
  db.insertOne('customFields', { _id: approvalId, boardIds: [board.boardId], type: 'checkbox', name: 'Externally approved' });
  db.insertOne('customFields', { _id: summaryId, boardIds: [board.boardId], type: 'text', name: 'External summary' });
  db.insertOne('customFields', { _id: dateId, boardIds: [board.boardId], type: 'date', name: 'Review day',
    settings: { openProjectDateOnly: true } });
  db.insertOne('customFields', { _id: linkId, boardIds: [board.boardId], type: 'text', name: 'Review URL',
    settings: { openProjectLink: true } });
  db.insertOne('customFields', { _id: timestampId, boardIds: [board.boardId], type: 'date', name: 'Review timestamp' });
  db.insertOne('customFields', { _id: notesId, boardIds: [board.boardId], type: 'text', name: 'Review notes',
    settings: { openProjectFormattable: true } });
  try {
    openProjectScalarValues = { customField9: 0, customField10: false, customField11: '2028-02-29', customField12: reviewUrl,
      customField15: '', customField16: timestamp, customField17: { raw: '**Reviewed**' } };
    openProjectListChoice = '/api/v3/custom_options/31';
    openProjectVersionChoices = [{ href: '/api/v3/versions/72' }];
    openProjectPrincipalChoices = [{ href: '/api/v3/groups/23', title: 'Review team' }];
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: '13',
      token: 'fixture', fields: ['title', 'openProjectHierarchy'] });
    expect((await call(page, 'previewListSync', listId)).preview.items).toContainEqual(expect.objectContaining({
      action: 'create', fields: expect.arrayContaining(['openProjectHierarchy']),
    }));
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, hierarchyCardsUpdated: 1 });
    const options = db.findOne('customFields', { _id: fieldId }).settings.dropdownItems;
    expect(options.map(option => option.name)).toEqual(['Local steel', 'Copper']);
    const versionOptions = db.findOne('customFields', { _id: versionsId }).settings.dropdownItems;
    expect(versionOptions.map(option => option.name)).toEqual(['Local release', 'Second release']);
    const reviewerOptions = db.findOne('customFields', { _id: principalsId }).settings.dropdownItems;
    expect(reviewerOptions.map(option => option.name)).toEqual(['Local reviewer', 'Review team']);
    const card = () => db.findOne('cards', { listId, syncExternalId: '18' });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: options[1]._id });
    expect(card().customFields).toContainEqual({ _id: versionsId, value: [versionOptions[1]._id] });
    expect(card().customFields).toContainEqual({ _id: principalsId, value: [reviewerOptions[1]._id] });
    expect(card().customFields).toEqual(expect.arrayContaining([
      { _id: countId, value: 0 }, { _id: approvalId, value: false }, { _id: dateId, value: '2028-02-29T00:00:00.000Z' },
      { _id: linkId, value: reviewUrl },
    ]));
    const setLocalChoices = (count, material) => db.updateOne('cards', { _id: card()._id }, { $set: {
      customFields: card().customFields.map(field => field._id === countId ? { ...field, value: count }
        : field._id === fieldId ? { ...field, value: material } : field),
    } });
    setLocalChoices(7, 'steel');
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ hierarchyCardsUpdated: 0 });
    openProjectScalarValues.customField9 = 8;
    openProjectListChoice = null;
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ error: expect.stringContaining('Sync field conflict') });
    expect(card().customFields).toEqual(expect.arrayContaining([
      { _id: countId, value: 7 }, { _id: fieldId, value: 'steel' },
    ]));
    setLocalChoices(0, options[1]._id);
    openProjectListChoice = '/api/v3/custom_options/31';
    delete openProjectScalarValues.customField9;
    openProjectScalarValues.customField90 = 8;
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ error: expect.stringContaining('Sync field conflict') });
    expect(card().customFields).toContainEqual({ _id: countId, value: 0 });
    delete openProjectScalarValues.customField90;
    openProjectScalarValues.customField9 = 0;
    db.updateOne('customFields', { _id: countId }, { $set: { 'settings.openProjectScalarType': 'Float' } });
    openProjectScalarValues = { customField9: null };
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ hierarchyCardsUpdated: 0 });
    expect(card().customFields).toContainEqual({ _id: countId, value: 0 });
    expect(card().customFields).not.toContainEqual(expect.objectContaining({ _id: unrelatedCountId }));
    db.updateOne('customFields', { _id: countId }, { $set: { 'settings.openProjectScalarType': 'Integer' } });

    openProjectScalarValues = { customField9: 1.5, customField11: '2028-02-30', customField12: 'file:///local/review' };
    openProjectPrincipalChoices = undefined;
    for (const value of [undefined, '/api/v3/custom_options/999']) {
      openProjectListChoice = value;
      expect(await call(page, 'syncListNow', listId)).toMatchObject({ hierarchyCardsUpdated: 0 });
      expect(card().customFields).toContainEqual({ _id: fieldId, value: options[1]._id });
      expect(card().customFields).toContainEqual({ _id: principalsId, value: [reviewerOptions[1]._id] });
    }
    expect(card().customFields).toEqual(expect.arrayContaining([
      { _id: countId, value: 0 }, { _id: approvalId, value: false }, { _id: dateId, value: '2028-02-29T00:00:00.000Z' },
      { _id: linkId, value: reviewUrl },
    ]));
    openProjectChoiceSchemasWithoutCatalogs = true;
    openProjectListChoice = null;
    openProjectVersionChoices = [];
    openProjectPrincipalChoices = [];
    expect(card().customFields).toEqual(expect.arrayContaining([
      { _id: summaryId, value: '' }, { _id: timestampId, value: timestamp }, { _id: notesId, value: '**Reviewed**' },
    ]));
    openProjectScalarValues = { customField9: null, customField10: null, customField11: null, customField12: null,
      customField15: null, customField16: null, customField17: null };
    const clearedFields = [countId, approvalId, dateId, linkId, summaryId, timestampId, notesId]
      .map(_id => ({ _id, value: null }));
    expect((await call(page, 'previewCardListSync', card()._id)).preview.items).toContainEqual(expect.objectContaining({
      fields: expect.arrayContaining(['openProjectHierarchy']),
    }));
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ hierarchyCardsUpdated: 1 });
    expect(card().customFields).toHaveLength(3 + clearedFields.length);
    expect(card().customFields).toEqual(expect.arrayContaining([
      { _id: fieldId, value: '' }, { _id: versionsId, value: [] }, { _id: principalsId, value: [] },
      ...clearedFields,
    ]));
    expect(db.findOne('customFields', { _id: fieldId }).settings.dropdownItems).toEqual(options);
    expect(db.findOne('customFields', { _id: versionsId }).settings.dropdownItems).toEqual(versionOptions);
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ hierarchyCardsUpdated: 0 });

    openProjectScalarValues = {};
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ hierarchyCardsUpdated: 0 });
    expect(card().customFields).toEqual(expect.arrayContaining(clearedFields));

    db.updateOne('customFields', { _id: versionsId }, { $set: {
      'settings.dropdownItems': [], 'settings.openProjectEmptyChoiceResource': 'versions',
    }, $unset: { 'settings.openProjectChoiceBinding': '' } });
    db.updateOne('cards', { _id: card()._id }, { $pull: { customFields: { _id: versionsId } } });
    openProjectVersionChoices = undefined;
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ hierarchyCardsUpdated: 0 });
    expect(card().customFields).not.toContainEqual(expect.objectContaining({ _id: versionsId }));
    openProjectVersionChoices = [];
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ hierarchyCardsUpdated: 1 });
    expect(card().customFields).toContainEqual({ _id: versionsId, value: [] });
    openProjectVersionChoices = [{ href: '/api/v3/versions/72', title: 'Second release' }];
    expect((await call(page, 'previewCardListSync', card()._id)).preview).toMatchObject({ hierarchyCatalogsUpdated: 1, updated: 1 });
    expect(db.findOne('customFields', { _id: versionsId }).settings.dropdownItems).toEqual([]);
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ hierarchyFieldsRefreshed: 1, hierarchyCardsUpdated: 1 });
    const settings = db.findOne('customFields', { _id: versionsId }).settings;
    expect(settings.openProjectChoiceBinding).toMatch(/^[a-f0-9]{64}$/);
    expect(settings.dropdownItems).toMatchObject([{ name: 'Second release', openProjectHref: '/api/v3/versions/72' }]);
    expect(card().customFields).toContainEqual({ _id: versionsId, value: [settings.dropdownItems[0]._id] });
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ hierarchyFieldsRefreshed: 0, hierarchyCardsUpdated: 0 });
  } finally {
    openProjectChoiceSchemasWithoutCatalogs = undefined;
    openProjectListChoice = undefined;
    openProjectVersionChoices = undefined;
    openProjectPrincipalChoices = undefined;
    openProjectScalarValues = undefined;
    db.deleteMany('customFields', { _id: { $in: [fieldId, countId, approvalId, summaryId, dateId, linkId, timestampId, notesId, versionsId, principalsId] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject Sync preserves work package origin metadata', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const fields = {
    originSource: 'OpenProject origin source',
    originId: 'OpenProject origin identifier',
    originHost: 'OpenProject origin host',
    originUrl: 'OpenProject origin URL',
  };
  const ids = Object.fromEntries(Object.keys(fields).map(field => [field, db.uid(field)]));
  for (const [field, name] of Object.entries(fields)) {
    db.insertOne('customFields', { _id: ids[field], boardIds: [board.boardId], type: 'text', name });
  }
  const origin = {
    originSource: 'Jira', originId: 'DEMO-17', originHost: 'issues.example.test',
    originUrl: 'https://issues.example.test/browse/DEMO-17',
  };
  const card = () => db.findOne('cards', { listId, syncExternalId: '1' });
  try {
    openProjectScheduleFlags = origin;
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: 'dates', token: 'fixture',
      fields: ['title', ...Object.keys(fields)] });
    await openSync(page, listId);
    await expect(page.locator('[data-field="originUrl"]')).toContainText(fields.originUrl);
    const report = await call(page, 'previewListSync', listId);
    expect(report.preview.coverage.source.rows).not.toContainEqual(expect.objectContaining({
      path: '/_embedded/elements/*/originUrl', reason: 'unmapped',
    }));
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(card().customFields).toEqual(expect.arrayContaining(Object.entries(origin)
      .map(([field, value]) => ({ _id: ids[field], value }))));
    expect(card().syncLastSource).toMatchObject(origin);

    openProjectScheduleFlags = { originId: 'MOVED-17', originUrl: null };
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ updated: 1 });
    expect(card().customFields).toContainEqual({ _id: ids.originId, value: 'MOVED-17' });
    expect(card().customFields).toContainEqual({ _id: ids.originHost, value: origin.originHost });
    expect(card().customFields.some(field => field._id === ids.originUrl)).toBe(false);
  } finally {
    openProjectScheduleFlags = undefined;
    db.deleteMany('customFields', { _id: { $in: Object.values(ids) } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject Sync mirrors hierarchy and allocation references with explicit empty arrays', async ({ boardPage: page, board, request, user }) => {
  const listId = board.listIds[0];
  const ancestorField = db.uid('op-ancestor');
  const childField = db.uid('op-child');
  const allocationField = db.uid('op-allocation');
  const schemaField = db.uid('op-schema');
  const selfField = db.uid('op-self');
  const revisionsField = db.uid('op-revisions');
  const revisionRecordsField = db.uid('op-revision-records');
  const repositoryCollections = [
    { field: 'repositoryIssueRecords', key: 'repositoryIssues', resource: 'repository_issues',
      name: 'issues', row: { _type: 'RepositoryIssue', id: 33, displayId: '4', title: 'Linked issue', state: 'opened' } },
    { field: 'repositoryMergeRequestRecords', key: 'repositoryMergeRequests', resource: 'repository_merge_requests',
      name: 'merge requests', row: { _type: 'RepositoryMergeRequest', id: 34, displayId: '7', title: 'Repair issue',
        _links: { pipelines: { href: '/api/v3/repository_merge_requests/34/repository_pipelines' },
          latestPipeline: { href: '/api/v3/repository_pipelines/12', title: 'success' } } } },
    { field: 'repositoryBranchRecords', key: 'repositoryBranches', resource: 'repository_branches',
      name: 'branches', row: { _type: 'RepositoryBranch', id: 35, name: 'bug/repair',
        _links: { workPackage: { href: '/api/v3/work_packages/1' } } } },
    { field: 'repositoryCommitRecords', key: 'repositoryCommits', resource: 'repository_commits',
      name: 'commits', row: { _type: 'RepositoryCommit', id: 36, sha: '1234567890abcdef1234567890abcdef12345678',
        message: { format: 'plain', raw: 'Repair issue' } } },
    { field: 'repositoryPipelineRecords', key: 'repositoryPipelines', resource: 'repository_pipelines',
      name: 'pipelines', path: '/api/v3/repository_merge_requests/34/repository_pipelines',
      row: { _type: 'RepositoryPipeline', id: 12, status: 'success',
        _links: { mergeRequest: { href: '/api/v3/repository_merge_requests/34' } } } },
  ].map(item => ({ ...item, id: db.uid('op-' + item.resource), path: item.path || '/api/v3/work_packages/1/' + item.resource }));
  const repositoryLinks = Object.fromEntries(repositoryCollections.filter(({ field }) => field !== 'repositoryPipelineRecords')
    .map(({ key, path }) => [key, { href: path }]));
  const repositoryRows = rows => Object.fromEntries(repositoryCollections.map(({ key, path, row }) => [path, rows(row, key)]));
  const fileLinkRecordsField = db.uid('op-file-link-records');
  const fileLinksField = db.uid('op-file-links');
  const markdownField = db.uid('op-markdown');
  const actionsField = db.uid('op-actions');
  const parentDisplayField = db.uid('op-parent-display');
  db.insertMany('customFields', [
    { _id: ancestorField, boardIds: [board.boardId], type: 'text', name: 'OpenProject source ancestors' },
    { _id: childField, boardIds: [board.boardId], type: 'text', name: 'OpenProject source children' },
    { _id: allocationField, boardIds: [board.boardId], type: 'text', name: 'OpenProject allocated people' },
    { _id: schemaField, boardIds: [board.boardId], type: 'text', name: 'OpenProject source schema' },
    { _id: selfField, boardIds: [board.boardId], type: 'text', name: 'OpenProject source work package' },
    { _id: revisionsField, boardIds: [board.boardId], type: 'text', name: 'OpenProject source revisions path' },
    { _id: revisionRecordsField, boardIds: [board.boardId], type: 'text', name: 'OpenProject source revisions' },
    ...repositoryCollections.map(({ id, name }) => ({
      _id: id, boardIds: [board.boardId], type: 'text', name: 'OpenProject source repository ' + name,
    })),
    { _id: fileLinkRecordsField, boardIds: [board.boardId], type: 'text', name: 'OpenProject source file link records' },
    { _id: fileLinksField, boardIds: [board.boardId], type: 'text', name: 'OpenProject source file links path' },
    { _id: markdownField, boardIds: [board.boardId], type: 'text', name: 'OpenProject source Markdown path' },
    { _id: actionsField, boardIds: [board.boardId], type: 'text', name: 'OpenProject custom action references' },
    { _id: parentDisplayField, boardIds: [board.boardId], type: 'text', name: 'OpenProject source parent identifier' },
  ]);
  const ancestors = [{ href: '/api/v3/work_packages/9', title: 'Source parent', displayId: 'SOURCE-9' }];
  const allocatedPrincipals = [{ href: '/api/v3/users/9', title: 'Visible allocation' }];
  const children = [{ href: '/api/v3/work_packages/12', title: 'Source child', displayId: 'SOURCE-12' }];
  const card = () => db.findOne('cards', { listId, syncExternalId: '1' });
  try {
    const self = { href: '/api/v3/work_packages/1' };
    const schema = { href: '/api/v3/work_packages/schemas/11-2' };
    const revisionsPath = '/api/v3/work_packages/1/revisions';
    const revisions = { href: '/tracker' + revisionsPath };
    const revision = { _type: 'Revision', id: 8, identifier: 'abc123',
      createdAt: '2026-12-09T12:01:00Z', message: { format: 'plain', raw: 'Preserve the revision' },
      _links: {
        author: { href: '/api/v3/users/1', title: 'Source author' },
        project: { href: '/api/v3/projects/5', title: 'Source project' },
        showRevision: { href: '/tracker/projects/source/repository/revision/abc123' },
        self: { href: '/api/v3/revisions/8' },
      },
    };
    openProjectRevisionRows = [{ ...revision, _links: Object.fromEntries(Object.entries(revision._links)
      .map(([key, link]) => [key, key === 'showRevision' ? link : { ...link, href: '/tracker' + link.href }])) }];
    const fileLinksPath = '/api/v3/work_packages/1/file_links';
    const fileLinks = { href: '/tracker' + fileLinksPath };
    const fileLink = { _type: 'FileLink', id: 21, originData: { id: '5503', name: 'Release notes.pdf', size: 12 } };
    const fileLinkWithPaths = { ...fileLink, _links: {
      container: { href: '/api/v3/work_packages/1' },
      staticOriginDownload: { href: '/api/v3/file_links/21/download' },
    } };
    openProjectFileLinkRows = [{ ...fileLinkWithPaths, _links: {
      container: { href: '/tracker' + fileLinkWithPaths._links.container.href },
      staticOriginDownload: { href: '/tracker' + fileLinkWithPaths._links.staticOriginDownload.href },
    } }];
    openProjectRepositoryRows = repositoryRows(row => [row]);
    const markdown = { href: '/work_packages/1.md' };
    const customActions = [{ href: '/api/v3/custom_actions/4', title: 'Send for review' }];
    const parent = { href: '/api/v3/work_packages/9', displayId: 'SOURCE-9' };
    openProjectHierarchyLinks = {
      ancestors: ancestors.map(link => ({ ...link, href: '/tracker' + link.href })),
      children, allocatedPrincipals,
      self: { href: '/tracker' + self.href }, schema: { href: '/tracker' + schema.href },
      revisions, fileLinks, ...repositoryLinks, markdown, customActions, parent };
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base + '/tracker', projectKey: 'dates', token: 'fixture',
      fields: ['title', 'ancestors', 'children', 'allocatedPrincipals', 'self', 'schema', 'revisions', 'revisionRecords', 'fileLinks', 'fileLinkRecords', ...repositoryCollections.map(({ field }) => field), 'markdown', 'customActions', 'parentDisplayId'] });
    expect(await syncWhenIdle(page, listId)).toMatchObject({ created: 1 });
    expect(card().syncLastSource.revisions).toBe(revisionsPath);
    expect(card().customFields).toContainEqual({ _id: fileLinkRecordsField, value: JSON.stringify([fileLinkWithPaths]) });
    for (const { id, field, row } of repositoryCollections) {
      expect(card().customFields).toContainEqual({ _id: id, value: JSON.stringify([row]) });
      expect(card().syncLastSource[field]).toBe(JSON.stringify([row]));
    }
    expect(card().syncLastSource.fileLinks).toBe(fileLinksPath);
    expect(card().syncLastSource.fileLinkRecords).toBe(JSON.stringify([fileLinkWithPaths]));
    expect(card().syncLastSource).toMatchObject({ ancestors: JSON.stringify(ancestors), children: JSON.stringify(children),
      allocatedPrincipals: JSON.stringify(allocatedPrincipals), self: self.href, schema: schema.href, markdown: markdown.href, customActions: JSON.stringify(customActions), parentDisplayId: parent.displayId });

    openProjectHierarchyLinks = { children: [], allocatedPrincipals: [], customActions: [], schema: { href: null }, revisions, fileLinks, ...repositoryLinks };
    openProjectRevisionRows = null;
    openProjectFileLinkRows = null;
    openProjectRepositoryRows = repositoryRows((row, key) => key === 'repositoryMergeRequests' ? [row] : null);
    expect(await syncWhenIdle(page, card()._id, 'syncCardNow')).toMatchObject({ updated: 1 });
    expect(card().customFields).toEqual(expect.arrayContaining([
      { _id: ancestorField, value: JSON.stringify(ancestors) },
      { _id: childField, value: '[]' },
      { _id: allocationField, value: '[]' },
      { _id: schemaField, value: schema.href },
      { _id: selfField, value: self.href },
      { _id: revisionsField, value: revisionsPath },
      { _id: revisionRecordsField, value: JSON.stringify([revision]) },
      ...repositoryCollections.map(({ id, row }) => ({ _id: id, value: JSON.stringify([row]) })),
      { _id: fileLinkRecordsField, value: JSON.stringify([fileLinkWithPaths]) },
      { _id: markdownField, value: markdown.href },
      { _id: actionsField, value: '[]' },
      { _id: parentDisplayField, value: parent.displayId },
    ]));
    expect(card().syncLastSource).toMatchObject({ ancestors: JSON.stringify(ancestors), children: '[]',
      allocatedPrincipals: '[]', self: self.href, schema: schema.href, markdown: markdown.href, customActions: '[]' });

    openProjectHierarchyLinks = { parent: { href: null } };
    expect(await syncWhenIdle(page, card()._id, 'syncCardNow')).toMatchObject({ updated: 1 });
    expect(card().syncLastSource.parentDisplayId).toBeNull();
    expect(card().customFields.some(field => field._id === parentDisplayField)).toBe(false);
    const exportUrl = `/api/boards/${board.boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`;
    const exported = await request.get(exportUrl);
    expect(exported.ok()).toBe(true);
    const item = (await exported.json())._embedded.elements.find(row => row.subject === 'Dates');
    expect(item.wekanSourceRevisions).toBe(revisionsPath);
    expect(item._embedded.revisions).toEqual([revision]);
    for (const { key, row } of repositoryCollections) expect(item._embedded[key]).toEqual([row]);
    expect(item._embedded.fileLinks).toEqual([fileLinkWithPaths]);
    expect(item.parentDisplayId).toBeNull();
    expect(item._links.parent).toBeUndefined();

    openProjectHierarchyLinks = { revisions, fileLinks, ...repositoryLinks };
    openProjectRevisionRows = [];
    openProjectFileLinkRows = [];
    openProjectRepositoryRows = repositoryRows(() => []);
    expect(await syncWhenIdle(page, card()._id, 'syncCardNow')).toMatchObject({ updated: 1 });
    expect(card().customFields).toContainEqual({ _id: revisionRecordsField, value: '[]' });
    expect(card().customFields).toContainEqual({ _id: fileLinkRecordsField, value: '[]' });
    for (const { id } of repositoryCollections) expect(card().customFields).toContainEqual({ _id: id, value: '[]' });
  } finally {
    openProjectHierarchyLinks = undefined;
    openProjectRevisionRows = undefined;
    openProjectFileLinkRows = undefined;
    openProjectRepositoryRows = undefined;
    db.deleteMany('customFields', { _id: { $in: [ancestorField, childField, allocationField, selfField, schemaField, revisionsField, revisionRecordsField, fileLinkRecordsField, ...repositoryCollections.map(({ id }) => id), fileLinksField, markdownField, actionsField, parentDisplayField] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync mirrors milestone type, scheduling and read-only status checkboxes', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const budget = db.uid('op-budget');
  const phaseDefinition = db.uid('op-phase-definition');
  const workspace = db.uid('op-workspace');
  const workspacePath = db.uid('op-workspace-path');
  const workPackageType = db.uid('op-work-package-type');
  const workPackageStatus = db.uid('op-work-package-status');
  db.insertOne('customFields', { _id: workPackageStatus, boardIds: [board.boardId], type: 'text', name: 'OpenProject work package status' });
  db.insertOne('customFields', { _id: workPackageType, boardIds: [board.boardId], type: 'text', name: 'OpenProject work package type' });
  db.insertOne('customFields', { _id: workspace, boardIds: [board.boardId], type: 'text', name: 'OpenProject workspace name' });
  db.insertOne('customFields', { _id: workspacePath, boardIds: [board.boardId], type: 'text', name: 'OpenProject source workspace path' });
  db.insertOne('customFields', { _id: phaseDefinition, boardIds: [board.boardId], type: 'text', name: 'OpenProject phase definition name' });
  db.insertOne('customFields', { _id: budget, boardIds: [board.boardId], type: 'text', name: 'OpenProject budget name' });
  const created = db.uid('op-created-at');
  const sourceCreatedAt = '2028-02-29T13:14:15.123456+02:00';
  db.insertOne('customFields', { _id: created, boardIds: [board.boardId], type: 'text', name: 'OpenProject source creation time' });
  const attributes = db.uid('op-project-attributes');
  db.insertOne('customFields', { _id: attributes, boardIds: [board.boardId], type: 'checkbox', name: 'OpenProject project attributes available' });
  const identifier = db.uid('op-display-id');
  db.insertOne('customFields', { _id: identifier, boardIds: [board.boardId], type: 'text', name: 'OpenProject work package identifier' });
  const manual = db.uid('op-manual');
  const days = db.uid('op-days');
  const readonly = db.uid('op-readonly');
  db.insertOne('customFields', { _id: readonly, boardIds: [board.boardId], type: 'checkbox', name: 'OpenProject read-only status' });
  const milestone = db.uid('op-milestone');
  db.insertOne('customFields', { _id: manual, boardIds: [board.boardId], type: 'checkbox', name: 'OpenProject manual scheduling' });
  db.insertOne('customFields', { _id: days, boardIds: [board.boardId], type: 'checkbox', name: 'OpenProject allow non-working days' });
  db.insertOne('customFields', { _id: milestone, boardIds: [board.boardId], type: 'checkbox', name: 'OpenProject milestone' });
  const card = () => db.findOne('cards', { listId, syncExternalId: '1' });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: 'dates', token: 'fixture',
      fields: ['title', 'startDate', 'dueDate', 'dueComplete', 'scheduleManually', 'ignoreNonWorkingDays', 'openProjectMilestone', 'readonly', 'displayId', 'createdAt', 'hasProjectAttributes', 'budget', 'projectPhaseDefinition', 'project', 'projectReference', 'type', 'status'] });
    await openSync(page, listId);
    await expect(page.locator('[data-field="scheduleManually"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-field="displayId"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-field="budget"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-field="projectPhaseDefinition"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-field="project"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-field="type"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-field="status"] .materialCheckBox')).toHaveClass(/is-checked/);
    openProjectScheduleFlags = { hasProjectAttributes: true, createdAt: sourceCreatedAt, displayId: 'DEMO-17', scheduleManually: true, ignoreNonWorkingDays: false, date: null, readonly: true };
    openProjectBudget = { href: '/api/v3/budgets/1', title: 'Operating budget' };
    openProjectPhaseDefinition = { href: '/api/v3/project_phase_definitions/3', title: 'Discovery' };
    openProjectWorkspace = { href: '/api/v3/projects/12', title: 'Delivery' };
    openProjectScheduleFlags.type = 'Feature';
    openProjectScheduleFlags.status = 'In progress';
    openProjectWorkPackageType = { href: '/api/v3/types/5' };
    openProjectWorkPackageStatus = { href: '/api/v3/statuses/4' };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(card().customFields).toContainEqual({ _id: budget, value: 'Operating budget' });
    expect(card().syncLastSource.budget).toBe('Operating budget');
    expect(card().customFields).toContainEqual({ _id: phaseDefinition, value: 'Discovery' });
    expect(card().syncLastSource.projectPhaseDefinition).toBe('Discovery');
    expect(card().customFields).toContainEqual({ _id: workspace, value: 'Delivery' });
    expect(card().syncLastSource.project).toBe('Delivery');
    expect(card().customFields).toContainEqual({ _id: workspacePath, value: '/api/v3/projects/12' });
    expect(card().customFields).toContainEqual({ _id: workPackageType, value: 'Feature' });
    expect(card().syncLastSource.type).toBe('Feature');
    expect(card().customFields).toContainEqual({ _id: workPackageStatus, value: 'In progress' });
    expect(card().syncLastSource.status).toBe('In progress');
    expect(card().dueComplete).toBe(false);
    openProjectWorkPackageStatus = { href: '/api/v3/statuses/6', title: 'Done' };
    openProjectWorkPackageType = { href: '/api/v3/types/7', title: 'Bug' };
    openProjectWorkspace = { href: '/api/v3/projects/12' };
    const unavailable = (await call(page, 'previewListSync', listId)).preview.coverage.source.rows;
    expect(unavailable).toContainEqual(expect.objectContaining({
      path: '/_embedded/elements/*/_links/project/href', reason: 'converted', target: 'projectReference',
    }));
    openProjectPhaseDefinition = undefined;
    openProjectBudget = undefined;
    expect(card().customFields).toEqual(expect.arrayContaining([{ _id: manual, value: true }, { _id: days, value: false }, { _id: milestone, value: true }, { _id: readonly, value: true }, { _id: identifier, value: 'DEMO-17' }]));
    expect(card().customFields).toContainEqual({ _id: created, value: sourceCreatedAt });
    expect(card().customFields).toContainEqual({ _id: attributes, value: true });
    expect(card().syncLastSource.createdAt).toBe(sourceCreatedAt);
    const localCreatedAt = card().createdAt;
    openProjectScheduleFlags = { hasProjectAttributes: false, displayId: 'MOVED-17', scheduleManually: false, startDate: '2028-03-02', dueDate: null, readonly: false };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
    expect(card().customFields).toEqual(expect.arrayContaining([{ _id: manual, value: false }, { _id: days, value: false }, { _id: milestone, value: false }, { _id: readonly, value: false }, { _id: identifier, value: 'MOVED-17' }]));
    expect(card().syncLastSource).toMatchObject({ scheduleManually: false, ignoreNonWorkingDays: false, openProjectMilestone: false, readonly: false, displayId: 'MOVED-17' });
    expect(card().customFields).toContainEqual({ _id: attributes, value: false });
    expect(card().syncLastSource.hasProjectAttributes).toBe(false);
    expect(card().syncExternalId).toBe('1');
    expect(card().createdAt).toEqual(localCreatedAt);
    expect(card().customFields).toContainEqual({ _id: created, value: sourceCreatedAt });
    expect(card().customFields).toContainEqual({ _id: budget, value: 'Operating budget' });
    expect(card().customFields).toContainEqual({ _id: phaseDefinition, value: 'Discovery' });
    expect(card().customFields).toContainEqual({ _id: workspace, value: 'Delivery' });
    expect(card().customFields).toContainEqual({ _id: workPackageType, value: 'Bug' });
    expect(card().customFields).toContainEqual({ _id: workPackageStatus, value: 'Done' });
    expect(card().listId).toBe(listId);
    expect(card().dueComplete).toBe(true);
    expect(card().startAt).toBe('2028-03-02T00:00:00.000Z');
    delete openProjectScheduleFlags.startDate;
    delete openProjectScheduleFlags.dueDate;
    openProjectScheduleFlags.date = '2028-03-04';
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
    expect(card().startAt ?? null).toBeNull();
    expect(card().dueAt).toBe('2028-03-04T00:00:00.000Z');
    expect(card().syncLastSource).toMatchObject({ startDate: '', dueDate: '2028-03-04', openProjectMilestone: true });

    openProjectWorkspace = null;
    const clearing = (await call(page, 'previewListSync', listId)).preview.coverage.source.rows;
    expect(clearing).toContainEqual(expect.objectContaining({
      path: '/_embedded/elements/*/_links/project', reason: 'converted', target: 'project',
    }));
    expect(card().customFields).toContainEqual({ _id: workspace, value: 'Delivery' });
    openProjectPhaseDefinition = { href: null };
    openProjectBudget = { href: null };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
    expect(card().customFields.some(field => field._id === budget)).toBe(false);
    expect(card().customFields.some(field => field._id === phaseDefinition)).toBe(false);
    expect(card().customFields.some(field => field._id === workspace)).toBe(false);
    expect(card().customFields).toContainEqual({ _id: workspacePath, value: '/api/v3/projects/12' });
    openProjectWorkPackageStatus = { href: '/api/v3/statuses/99', title: 'Unknown' };
    await call(page, 'syncListNow', listId);
    expect(card().dueComplete).toBe(true);
    openProjectWorkPackageStatus = { href: '/api/v3/statuses/4', title: 'Reopened' };
    await call(page, 'syncListNow', listId);
    expect(card().dueComplete).toBe(false);
  } finally {
    openProjectWorkPackageStatus = undefined;
    openProjectWorkPackageType = undefined;
    openProjectWorkspace = undefined;
    openProjectPhaseDefinition = undefined;
    openProjectBudget = undefined;
    openProjectScheduleFlags = undefined;
    db.deleteMany('customFields', { _id: { $in: [manual, days, milestone, readonly, identifier, created, attributes, budget, phaseDefinition, workspace, workspacePath, workPackageType, workPackageStatus] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync mirrors observed versions and OpenProject labels', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const local = { _id: db.uid('op-local-label'), name: 'Local label', color: 'blue' };
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: local } });
  const card = () => db.findOne('cards', { listId, syncExternalId: '1' });
  const sync = () => syncWhenIdle(page, listId);
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base + '/tracker', projectKey: 'dates',
      token: 'fixture', fields: ['title', 'labels'] });
    openProjectObservedVersions = [{ title: 'Preview' }];
    openProjectCategories = [{ title: 'Docs' }, { title: 'Platform' }];
    openProjectLabels = [{ title: 'Urgent', href: '/tracker/api/v3/labels/1' }];
    const preview = await call(page, 'previewListSync', listId);
    expect(preview.preview.items).toContainEqual(expect.objectContaining({ action: 'create', fields: expect.arrayContaining(['labels']) }));
    expect(card()).toBeFalsy();
    expect(await sync()).toMatchObject({ created: 1, details: { labels: 1 } });
    const remote = db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === 'observed-in:Preview');
    const upstream = db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === 'OpenProject label: Urgent');
    const categoryIds = db.findOne('boards', { _id: board.boardId }).labels
      .filter(label => label.name.startsWith('OpenProject category: ')).map(label => label._id);
    expect(categoryIds).toHaveLength(2);
    expect(card().labelIds).toEqual(expect.arrayContaining([remote._id, upstream._id, ...categoryIds]));
    db.updateOne('cards', { _id: card()._id }, { $push: { labelIds: local._id } });
    for (const unavailable of [undefined, [{ href: '/tracker/api/v3/versions/3' }]]) {
      openProjectObservedVersions = unavailable;
      expect(await sync()).toMatchObject({ details: { labels: 0 } });
      expect(card().labelIds).toEqual(expect.arrayContaining([remote._id, upstream._id, local._id]));
    }
    const labelUpdates = async () => {
      const { preview } = await call(page, 'previewListSync', listId);
      return preview.items.filter(item => item.action === 'update' && item.fields.includes('labels'));
    };
    openProjectObservedVersions = [{ title: 'New release' }, { href: '/tracker/api/v3/versions/3' }];
    expect(await labelUpdates()).toHaveLength(1);
    expect(await sync()).toMatchObject({ details: { labels: 1 } });
    const newlyResolved = db.findOne('boards', { _id: board.boardId }).labels
      .find(label => label.name === 'observed-in:New release');
    expect(card().labelIds).toEqual(expect.arrayContaining([remote._id, newlyResolved._id, upstream._id, local._id]));
    expect(await labelUpdates()).toHaveLength(0);
    expect(await sync()).toMatchObject({ details: { labels: 0 } });
    openProjectObservedVersions = [{ title: 'New release' }];
    expect(await labelUpdates()).toHaveLength(1);
    expect(await sync()).toMatchObject({ details: { labels: 1 } });
    expect(card().labelIds).toContain(newlyResolved._id);
    expect(card().labelIds).not.toContain(remote._id);

    openProjectLabels = [{ title: 'Release' }, { href: '/api/v3/labels/901' }];
    openProjectCategories = [{ title: 'Support' }, { href: '/api/v3/categories/902' }];
    expect(await labelUpdates()).toHaveLength(1);
    expect(await sync()).toMatchObject({ details: { labels: 1 } });
    const newIds = db.findOne('boards', { _id: board.boardId }).labels
      .filter(label => ['OpenProject label: Release', 'OpenProject category: Support'].includes(label.name))
      .map(label => label._id);
    expect(newIds).toHaveLength(2);
    expect(new Set(card().labelIds)).toEqual(new Set([upstream._id, local._id, newlyResolved._id, ...categoryIds, ...newIds]));
    expect(await labelUpdates()).toHaveLength(0);

    openProjectLabels = [{ title: 'Urgent', href: '/tracker/api/v3/labels/1' }];
    openProjectCategories = [{ title: 'Docs' }, { title: 'Platform' }];
    expect(await sync()).toMatchObject({ details: { labels: 1 } });
    expect(new Set(card().labelIds)).toEqual(new Set([upstream._id, local._id, newlyResolved._id, ...categoryIds]));

    openProjectCategories = undefined;
    openProjectObservedVersions = [];
    openProjectLabels = undefined;
    expect(await sync()).toMatchObject({ details: { labels: 1 } });
    expect(card().labelIds).toEqual(expect.arrayContaining([upstream._id, local._id]));
    expect(card().labelIds).not.toContain(newlyResolved._id);
    openProjectObservedVersions = undefined;
    openProjectLabels = [];
    expect(await sync()).toMatchObject({ details: { labels: 1 } });
    expect(card().labelIds).toEqual(expect.arrayContaining([local._id, ...categoryIds]));
    openProjectCategories = [];
    expect(await sync()).toMatchObject({ details: { labels: 1 } });
    expect(card().labelIds).toEqual([local._id]);
    openProjectCategories = undefined;
    openProjectLegacyCategory = { title: 'Legacy' };
    expect(await sync()).toMatchObject({ details: { labels: 1 } });
    const legacy = db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === 'OpenProject category: Legacy');
    expect(card().labelIds).toContain(legacy._id);
    openProjectLegacyCategory = undefined;
    await sync();
    expect(card().labelIds).toContain(legacy._id);
    openProjectLegacyCategory = { href: null };
    expect(await sync()).toMatchObject({ details: { labels: 1 } });
    expect(card().labelIds).toEqual([local._id]);
    openProjectPhase = { title: 'Planning', href: '/api/v3/project_phases/9' };
    expect(await sync()).toMatchObject({ details: { labels: 1 } });
    const phase = db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === 'OpenProject phase: Planning');
    expect(card().labelIds).toContain(phase._id);
    openProjectPhase = undefined;
    for (const title of ['High', 'Low']) {
      openProjectPriority = { title };
      expect(await sync()).toMatchObject({ details: { labels: 1 } });
      const priority = db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === `priority:${title}`);
      expect(new Set(card().labelIds)).toEqual(new Set([local._id, priority._id, phase._id]));
    }
    openProjectPhase = { href: null };
    expect(await sync()).toMatchObject({ details: { labels: 1 } });
    expect(card().labelIds).not.toContain(phase._id);
  } finally {
    openProjectPhase = undefined;
    openProjectPriority = undefined;
    openProjectLegacyCategory = undefined;
    openProjectCategories = undefined;
    openProjectLabels = undefined;
    openProjectObservedVersions = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

for (const scopeType of ['card', 'swimlane']) {
  test(`Jira independent ${scopeType} Sync writes label deltas after its first baseline`, async ({ page, user, board }) => {
    const [listId, otherListId] = board.listIds;
    const local = { _id: db.uid('scoped-jira-label'), name: 'scoped-label', color: 'blue' };
    const fixture = { remote: ['remove-me'], search: ['remove-me'], writes: [], options: { components: [] } };
    jiraLabelWriteFixture = fixture;
    try {
      await loginWithToken(page, user.id, user.token);
      await openBoard(page, board.boardId, board.slug);
      await call(page, 'setListSyncSource', otherListId, {
        type: 'jira', url: base, projectKey: 'LABELWRITE', token: 'fixture', fields: ['title', 'labels'],
      });
      expect(await call(page, 'syncListNow', otherListId)).toMatchObject({ created: 1 });
      const card = db.findOne('cards', { listId: otherListId, syncExternalId: 'LABELWRITE-1' });
      db.updateOne('cards', { _id: card._id }, { $set: { listId } });
      db.updateOne('boards', { _id: board.boardId }, { $push: { labels: local } });

      const scopeId = scopeType === 'card' ? card._id : card.swimlaneId;
      const save = async fields => {
        const [settings] = await call(page, 'getScopedSyncSettings', scopeType, scopeId);
        await call(page, 'setScopedSyncSettings', scopeType, scopeId, listId, {
          key: settings.key, version: settings.version, sourceKey: card.syncSourceKey, token: 'scope-token',
          fields, archiveCards: false, writeBack: true,
        });
      };
      const sync = () => call(page, scopeType === 'card' ? 'syncCardNow' : 'syncSwimlaneNow', scopeId);
      const readCard = () => db.findOne('cards', { _id: card._id });
      await save(['title', 'labels']);
      await sync();
      expect(fixture.writes).toEqual([]);
      const baseline = readCard().jiraLabelBaseline;
      expect(baseline.remote.map(({ name }) => name)).toEqual(['remove-me']);
      db.updateOne('cards', { _id: card._id }, { $set: { labelIds: [local._id] } });
      await sync();
      const expected = { update: { labels: [{ add: 'scoped-label' }, { remove: 'remove-me' }] } };
      expect(fixture.writes).toEqual([expected]);
      expect(fixture.remote).toEqual(['scoped-label']);
      fixture.search = fixture.remote;
      await sync();
      expect(readCard().jiraLabelBaseline.remote.map(({ name }) => name)).toEqual(['scoped-label']);
      await save(['title']);
      db.updateOne('cards', { _id: card._id }, { $set: { labelIds: [] } });
      await save(['title', 'labels']);
      await sync();
      expect(fixture.writes).toEqual([expected]);
      expect(readCard().jiraLabelBaseline.since).not.toEqual(baseline.since);
    } finally {
      jiraLabelWriteFixture = undefined;
    }
  });
}

test('Jira List Sync writes label deltas and preserves edits through retries', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const local = { _id: db.uid('jira-write-label'), name: 'local-addition', color: 'blue' };
  const marker = { _id: db.uid('jira-field-marker'), name: 'component:UI', color: 'red' };
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: { $each: [local, marker] } } });
  const card = () => db.findOne('cards', { listId, syncExternalId: 'LABELWRITE-1' });
  const fixture = { remote: ['remove-me'], search: ['remove-me'], writes: [], reject: false, priority: { id: '1', name: 'High' }, options: {
    components: [{ id: '3', name: 'Backend' }], fixVersions: [{ id: '5', name: 'Next', archived: true }], versions: [{ id: '7', name: '1.0' }],
  } };
  jiraLabelWriteFixture = fixture;
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    const config = { type: 'jira', url: base, projectKey: 'LABELWRITE',
      token: 'fixture', fields: ['title', 'labels'], writeBack: true };
    await call(page, 'setListSyncSource', listId, config);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const baseline = card().jiraLabelBaseline;
    const boardLabels = db.findOne('boards', { _id: board.boardId }).labels;
    expect(boardLabels.filter(label => card().labelIds.includes(label._id)).map(label => label.name)).toEqual(
      expect.arrayContaining(['remove-me', 'priority:High', 'component:Backend', 'version:Next', 'affects:1.0']));
    expect(baseline.remote).toEqual([{ id: boardLabels.find(label => label.name === 'remove-me')._id, name: 'remove-me' }]);
    const ordinaryId = baseline.remote[0].id;
    const localIds = [...card().labelIds.filter(id => id !== ordinaryId), local._id, marker._id];
    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: localIds } });
    fixture.remote.push('independent-remote');

    fixture.reject = true;
    db.updateOne('cards', { _id: card()._id }, { $set: { title: 'Title independent of labels' } });
    await call(page, 'syncListNow', listId);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('label update for issue 902 with HTTP 409');
    expect(fixture.writes).toContainEqual({ fields: { summary: 'Title independent of labels' } });
    expect(card().syncLastSource.title).toBe('[LABELWRITE-1] Title independent of labels');
    expect(card().labelIds).toEqual(localIds);
    expect(card().jiraLabelBaseline).toEqual(baseline);

    fixture.reject = false;
    await call(page, 'syncListNow', listId);
    const expected = { update: { labels: [{ add: 'local-addition' }, { remove: 'remove-me' }] } };
    expect(fixture.writes).toEqual([expected, { fields: { summary: 'Title independent of labels' } }, expected]);
    expect(fixture.remote).toEqual(['independent-remote', 'local-addition']);
    expect(card().jiraLabelBaseline).toEqual(baseline);
    fixture.search = fixture.remote;
    await call(page, 'syncListNow', listId);
    expect(fixture.writes).toHaveLength(3);
    expect(card().jiraLabelBaseline.remote.map(label => label.name)).toEqual(fixture.remote);
    const firstWindow = card().jiraLabelBaseline.since;
    await call(page, 'setListSyncSource', listId, { ...config, fields: ['title'] });
    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [] } });
    await call(page, 'setListSyncSource', listId, config);
    await call(page, 'syncListNow', listId);
    expect(fixture.writes).toHaveLength(3);
    expect(card().jiraLabelBaseline.since).not.toEqual(firstWindow);
    expect(card().jiraLabelBaseline.remote.map(label => label.name)).toEqual(fixture.remote);
    const low = { _id: db.uid('jira-low-priority'), name: 'priority:Low', color: 'blue' };
    db.updateOne('boards', { _id: board.boardId }, { $push: { labels: low } });
    const highId = db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === 'priority:High')._id;
    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [...card().labelIds.filter(id => id !== highId), low._id] } });
    await call(page, 'syncListNow', listId);
    expect(fixture.writes.at(-1)).toEqual({ fields: { priority: { id: '2' } } });
    expect(card().jiraLabelBaseline.priorityId).toBe('2');
    db.updateOne('cards', { _id: card()._id }, { $pull: { labelIds: low._id } });
    const priorityWriteCount = fixture.writes.length;
    await call(page, 'syncListNow', listId);
    expect(fixture.writes).toHaveLength(priorityWriteCount);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('did not allow the priority edit');
    expect(card().labelIds).not.toContain(low._id);
    expect(card().jiraLabelBaseline.priorityId).toBe('2');
    fixture.priorityRequired = false;
    await call(page, 'syncListNow', listId);
    expect(fixture.writes.at(-1)).toEqual({ fields: { priority: null } });
    expect(card().jiraLabelBaseline.priorityId).toBe('none');
    db.updateOne('cards', { _id: card()._id }, { $addToSet: { labelIds: marker._id } });
    await call(page, 'setListSyncSource', listId, { ...config, fields: ['title'] });
    await call(page, 'setListSyncSource', listId, config);
    await call(page, 'syncListNow', listId);
    expect(card().jiraLabelBaseline.localIds).toContain(marker._id);
    const replacements = ['component:Frontend', 'version:Later', 'affects:2.0'].map(name =>
      ({ _id: db.uid('jira-option-marker'), name, color: 'blue' }));
    db.updateOne('boards', { _id: board.boardId }, { $push: { labels: { $each: replacements } } });
    const replaced = new Set(db.findOne('boards', { _id: board.boardId }).labels
      .filter(label => ['component:Backend', 'affects:1.0'].includes(label.name)).map(label => label._id));
    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [
      ...card().labelIds.filter(id => !replaced.has(id)), ...replacements.map(label => label._id),
    ] } });
    fixture.denyComponentEdit = true;
    await call(page, 'syncListNow', listId);
    expect(fixture.writes.at(-1)).toEqual({ fields: {
      fixVersions: [{ id: '5' }, { id: '6' }], versions: [{ id: '8' }],
    } });
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('did not allow 1 label field edit');
    expect(card().labelIds).toContain(replacements[0]._id);
    expect(card().jiraLabelBaseline.optionIds.components).toEqual(['3']);
    fixture.denyComponentEdit = false;
    await call(page, 'syncListNow', listId);
    expect(fixture.writes.at(-1)).toEqual({ fields: { components: [{ id: '4' }] } });
    expect(card().jiraLabelBaseline.optionIds).toEqual({ components: ['4'], fixVersions: ['5', '6'], versions: ['8'] });
    expect(card().labelIds).toContain(marker._id);
  } finally {
    jiraLabelWriteFixture = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync mirrors labels and preserves locally applied labels', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'jira', url: base, projectKey: 'LABELS', token: 'fixture', fields: ['title', 'labels'] };
  const local = { _id: db.uid('jira-local-label'), name: 'local-shared', color: 'blue' };
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: local } });
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await call(page, 'setListSyncSource', listId, config);
  await openSync(page, listId);
  await expect(page.locator('[data-field="labels"] .materialCheckBox')).toHaveClass(/is-checked/);
  const card = () => db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
  const components = () => db.findOne('boards', { _id: board.boardId }).labels.filter(label => label.name === 'Unassigned component');
  try {
    jiraLabels = ['only-in-preview'];
    const creation = await call(page, 'previewListSync', listId);
    expect(creation.preview.items).toContainEqual(expect.objectContaining({
      action: 'create', externalId: 'SAME-1', fields: expect.arrayContaining(['labels']),
    }));
    expect(JSON.stringify(creation)).not.toContain('only-in-preview');
    expect(creation.preview.coverage.source.rows.map(row => row.path)).not.toContain('/issues/*/fields/labels');
    expect(creation.preview.coverage.source.rows).toContainEqual({
      path: '/jiraProjectComponents', reason: 'converted', target: 'labels', count: 1,
    });
    expect(JSON.stringify(creation)).not.toContain('Unassigned component');
    expect(card()).toBeFalsy();
    expect(components()).toEqual([]);
    expect(db.findOne('boards', { _id: board.boardId }).labels.some(label => label.name === 'only-in-preview')).toBe(false);
    emptyProjects.add('LABELS');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0 });
    expect(card()).toBeFalsy();
    expect(components()).toEqual([expect.objectContaining({ jiraComponent: { id: '23', description: 'Project catalog only' } })]);
    const [component] = components();
    emptyProjects.delete('LABELS');
    jiraLabels = [];
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, details: { labels: 0 } });
    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [local._id] } });
    jiraLabels = ['local-shared', 'type:remote'];
    expect((await call(page, 'previewListSync', listId)).preview.items).toContainEqual(expect.objectContaining({
      action: 'update', externalId: 'SAME-1', fields: ['labels'],
    }));
    expect(card().labelIds).toEqual([local._id]);
    db.updateOne('boards', { _id: board.boardId }, { $pull: { labels: { _id: component._id } } });
    expect(await call(page, 'syncSwimlaneNow', card().swimlaneId)).toMatchObject([{ updated: 1, details: { labels: 1 } }]);
    expect(components()).toEqual([]);
    db.updateOne('boards', { _id: board.boardId }, { $push: { labels: component } });
    const remote = db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === 'type:remote');
    expect(card()).toMatchObject({ labelIds: [local._id, remote._id], syncLabelIds: [remote._id] });
    expect((await call(page, 'previewListSync', listId)).preview.items).toEqual([]);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ details: { labels: 0 } });
    jiraLabels = undefined;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ error: expect.stringContaining('complete issue labels') });
    expect(card().labelIds).toEqual([local._id, remote._id]);
    jiraLabels = [];
    expect((await call(page, 'previewListSync', listId)).preview.items).toContainEqual(expect.objectContaining({
      action: 'update', externalId: 'SAME-1', fields: ['labels'],
    }));
    expect(card().labelIds).toEqual([local._id, remote._id]);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ details: { labels: 1 } });
    expect(card().labelIds).toEqual([local._id]);
    expect(components()).toEqual([component]);
    jiraComponentCatalogForbidden = true;
    const restricted = await call(page, 'previewListSync', listId);
    expect(restricted.preview.coverage.source.rows).toContainEqual({
      path: '/jiraProjectComponents', reason: 'unmapped', target: 'labels', count: 1,
    });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ details: { labels: 0 } });
    expect(components()).toEqual([component]);
  } finally {
    jiraComponentCatalogForbidden = false;
    emptyProjects.delete('LABELS');
    jiraLabels = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('previews a linked card without including changes to another card', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await call(page, 'setListSyncSource', listId, {
    type: 'jira', url: base, projectKey: 'CARDSCOPE', token: 'fixture', fields: ['title'],
  });
  try {
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const first = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    const second = db.findOne('cards', { listId, syncExternalId: 'SAME-2' });
    emptyProjects.add('CARDSCOPE');
    expect((await call(page, 'previewListSync', listId)).preview.archived).toBe(2);
    const result = await call(page, 'previewCardListSync', first._id);
    expect(result.preview).toMatchObject({ created: 0, updated: 0, archived: 1, items: [
      expect.objectContaining({ action: 'archive', externalId: 'SAME-1' }),
    ] });
    expect(result.preview.coverage).toBeUndefined();
    await page.getByText(first.title, { exact: true }).click();
    await page.locator('.js-open-card-details-menu:visible').first().click();
    await page.locator('.js-preview-card-sync').click();
    await expect(page.locator('.js-pop-over')).toContainText('Archive cards');
    for (const card of [first, second]) {
      expect(db.findOne('cards', { _id: card._id }).archived).toBe(false);
    }
    await page.locator('.js-apply-card-sync').click();
    await expect.poll(() => db.findOne('cards', { _id: first._id }).archived).toBe(true);
    expect(db.findOne('cards', { _id: second._id }).archived).toBe(false);
  } finally {
    emptyProjects.delete('CARDSCOPE');
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('resolves a field conflict from the card menu without syncing the other card', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  await call(page, 'setListSyncSource', listId, {
    type: 'jira', url: base, projectKey: 'CARDSCOPE', token: 'fixture', fields: ['title'],
  });
  try {
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const first = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    const second = db.findOne('cards', { listId, syncExternalId: 'SAME-2' });
    db.updateOne('cards', { _id: first._id }, { $set: { title: 'Local first title' } });
    db.updateOne('cards', { _id: second._id }, { $set: { title: 'Local second title' } });
    cardScopeTitles = ['Remote first title', 'Remote second title'];
    await page.getByText('Local first title', { exact: true }).click();
    await page.locator('.js-open-card-details-menu:visible').first().click();
    await page.locator('.js-preview-card-sync').click();
    const popup = page.locator('.js-pop-over');
    await expect(popup).toContainText('Remote first title');
    await expect(popup).toContainText('Local first title');
    await expect(popup).not.toContainText('Remote second title');
    await popup.getByRole('button', { name: 'Use source value' }).click();
    await expect(popup).toContainText('No results');
    expect(db.findOne('cards', { _id: first._id }).title).toContain('Remote first title');
    expect(db.findOne('cards', { _id: second._id }).title).toBe('Local second title');
  } finally {
    cardScopeTitles = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Swimlane Sync resolves a Jira title conflict without applying another card’s edit', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const otherLaneId = db.uid('conflict-other-lane');
  try {
    await call(page, 'setListSyncSource', listId, {
      type: 'jira', url: base, projectKey: 'CARDSCOPE', token: 'fixture', fields: ['title'],
    });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const first = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    const second = db.findOne('cards', { listId, syncExternalId: 'SAME-2' });
    db.insertOne('swimlanes', { _id: otherLaneId, boardId: board.boardId, title: 'Other lane', archived: false, sort: 100 });
    db.updateOne('cards', { _id: first._id }, { $set: { title: 'Local first title' } });
    db.updateOne('cards', { _id: second._id }, { $set: { title: 'Local second title', swimlaneId: otherLaneId } });
    cardScopeTitles = ['Remote first title', 'Remote second title'];
    await page.locator('.js-open-swimlane-menu:visible').first().click();
    await page.locator('.js-preview-swimlane-sync').click();
    const popup = page.locator('.js-pop-over');
    await expect(popup).toContainText('Local first title');
    await expect(popup).toContainText('Remote first title');
    await expect(popup).not.toContainText('Remote second title');
    await popup.getByRole('button', { name: 'Use source value' }).click();
    await expect(popup).toContainText('No results');
    expect(db.findOne('cards', { _id: first._id }).title).toBe('[SAME-1] Remote first title');
    expect(db.findOne('cards', { _id: second._id }).title).toBe('Local second title');
    expect((await call(page, 'previewSwimlaneListSync', otherLaneId))[0].conflicts).toContainEqual(
      expect.objectContaining({ cardId: second._id, field: 'title', incoming: '[SAME-2] Remote second title' }),
    );
  } finally {
    cardScopeTitles = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('previews linked cards in a swimlane across lists without including other swimlanes', async ({ boardPage: page, board }) => {
  const [firstList, secondList] = board.listIds;
  const config = { type: 'jira', url: base, projectKey: 'CARDSCOPE', token: 'fixture', fields: ['title'] };
  const otherLaneId = db.uid('preview-other-lane');
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  try {
    for (const listId of [firstList, secondList]) {
      await call(page, 'setListSyncSource', listId, config);
      expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    }
    const selected = db.findOne('cards', { listId: firstList, syncExternalId: 'SAME-1' });
    db.insertOne('swimlanes', { _id: otherLaneId, boardId: board.boardId, title: 'Other lane', archived: false, sort: 100 });
    db.updateOne('cards', { listId: firstList, syncExternalId: 'SAME-2' }, { $set: { swimlaneId: otherLaneId } });
    emptyProjects.add('CARDSCOPE');
    const before = requests.length;
    const results = await call(page, 'previewSwimlaneListSync', selected.swimlaneId);
    expect(requests.slice(before).filter(row => row.project === 'CARDSCOPE')).toHaveLength(2);
    expect(results.map(row => row.preview.archived).sort()).toEqual([1, 2]);
    for (const row of results) expect(row.preview.coverage).toBeUndefined();
    await page.locator('.js-open-swimlane-menu:visible').first().click();
    await page.locator('.js-preview-swimlane-sync').click();
    await expect(page.locator('.js-pop-over')).toContainText('Archive cards');
    for (const listId of [firstList, secondList]) {
      expect(db.find('cards', { listId }).filter(card => card.archived)).toEqual([]);
    }
    const preview = page.locator('.js-pop-over');
    await preview.locator('.js-apply-swimlane-sync').click();
    await expect(preview).toContainText('Sync completed successfully.');
    expect(db.find('cards', { swimlaneId: selected.swimlaneId }).filter(card => card.archived)).toHaveLength(3);
    expect(db.findOne('cards', { swimlaneId: otherLaneId }).archived).toBe(false);
    const runs = await call(page, 'scopedSyncRunReports', 'swimlane', selected.swimlaneId);
    expect(runs.map(run => run.archived).sort()).toEqual([1, 2]);
    expect(runs.every(run => run.status === 'completed')).toBe(true);
    expect(await call(page, 'scopedSyncRunReports', 'swimlane', otherLaneId)).toEqual([]);
    await page.keyboard.press('Escape');
    await page.locator('.js-swimlane-sync-history').click();
    await expect(page.locator('.scoped-sync-run-reports summary')).toHaveCount(2);


  } finally {
    emptyProjects.delete('CARDSCOPE');
    db.deleteMany('listSyncCredentials', { listId: { $in: [firstList, secondList] } });
  }
});

test('runs durable Sync for one linked card and leaves list-wide status alone', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const config = { type: 'jira', url: base, projectKey: 'CARDSCOPE', token: 'fixture', fields: ['title'] };
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  try {
    await call(page, 'setListSyncSource', listId, config);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2, durable: true });
    const first = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    const second = db.findOne('cards', { listId, syncExternalId: 'SAME-2' });
    const savedStatus = db.findOne('lists', { _id: listId }).syncSource.lastSyncedAt;
    cardScopeTitles = ['Remote first title', 'Remote second title'];
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ updated: 1, durable: true });
    expect(db.findOne('cards', { _id: first._id }).title).toContain('Remote first title');
    expect(db.findOne('cards', { _id: second._id }).title).toBe(second.title);
    expect(db.findOne('lists', { _id: listId }).syncSource.lastSyncedAt).toBe(savedStatus);
    const runs = await call(page, 'scopedSyncRunReports', 'card', first._id);
    expect(runs).toMatchObject([{ status: 'completed', updated: 1, archived: 0 }]);
    expect(await call(page, 'scopedSyncRunReports', 'card', second._id)).toEqual([]);
    expect(await call(page, 'listSyncRunReports', listId)).toHaveLength(1);
    await page.getByText('Remote first title', { exact: false }).click();
    await page.locator('.js-open-card-details-menu:visible').first().click();
    await page.locator('.js-card-sync-history').click();
    await expect(page.locator('.scoped-sync-run-reports summary')).toContainText('Completed');

    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ updated: 0 });
    await call(page, 'setListSyncSource', listId, { ...config, fields: ['title', 'subtasks'] });
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ updated: 0 });
  } finally {
    cardScopeTitles = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('saves independent card and swimlane Sync settings without editing the saved list source', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const config = { type: 'jira', url: base, projectKey: 'CARDSCOPE', token: 'fixture', fields: ['title', 'description'] };
  try {
    await call(page, 'setListSyncSource', listId, config);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const first = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    await page.getByText(first.title, { exact: true }).click();
    await page.locator('.js-open-card-details-menu:visible').first().click();
    await page.locator('.js-card-sync-settings').click();
    const cardSettings = page.locator('.js-scoped-sync-settings');
    await cardSettings.locator('input[value="title"]').uncheck();
    await cardSettings.locator('input[name="archiveCards"]').uncheck();
    await cardSettings.locator('input[name="token"]').fill('card-fixture-token');
    await cardSettings.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.js-pop-over')).toContainText('Saved.');
    const saved = await call(page, 'getScopedSyncSettings', 'card', first._id);
    expect(saved).toMatchObject([{ fields: ['description'], archiveCards: false, hasScopedCredential: true }]);
    expect(JSON.stringify(saved)).not.toContain('card-fixture-token');
    await expect(cardSettings.locator('input[name="token"]')).toHaveValue('');
    cardScopeAuthorizations = [];
    cardScopeTitles = ['Remote first title', 'Remote second title'];
    expect((await call(page, 'previewCardListSync', first._id)).preview.items).toEqual([]);
    expect(cardScopeAuthorizations.at(-1)).toBe('Bearer card-fixture-token');
    cardScopeAuthorizations.length = 0;
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ updated: 0 });
    expect(cardScopeAuthorizations.at(-1)).toBe('Bearer card-fixture-token');

    await openBoard(page, board.boardId, board.slug);
    await page.locator('.js-open-swimlane-menu:visible').first().click();
    await page.locator('.js-swimlane-sync-settings').click();
    const laneSettings = page.locator('.js-scoped-sync-settings');
    await expect(laneSettings.locator('input[value="title"]')).toBeChecked();
    await laneSettings.locator('input[name="archiveCards"]').uncheck();
    await laneSettings.locator('input[name="token"]').fill('lane-fixture-token');
    await laneSettings.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.js-pop-over')).toContainText('Saved.');
    emptyProjects.add('CARDSCOPE');
    expect((await call(page, 'previewSwimlaneListSync', first.swimlaneId))[0].preview.archived).toBe(0);
    expect(cardScopeAuthorizations.at(-1)).toBe('Bearer lane-fixture-token');
    expect((await call(page, 'previewListSync', listId)).preview.archived).toBe(2);
    expect(cardScopeAuthorizations.at(-1)).toBe('Bearer fixture');
    const cardConfig = (await call(page, 'getScopedSyncSettings', 'card', first._id))[0];
    await call(page, 'setScopedSyncSettings', 'card', first._id, listId, {
      key: cardConfig.key, version: cardConfig.version, fields: cardConfig.fields, archiveCards: false, token: null,
    });
    await call(page, 'previewCardListSync', first._id);
    expect(cardScopeAuthorizations.at(-1)).toBe('Bearer fixture');
    expect(db.findOne('lists', { _id: listId }).syncSource.fields).toEqual(['title', 'description']);
  } finally {
    cardScopeTitles = cardScopeAuthorizations = undefined;
    emptyProjects.delete('CARDSCOPE');
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('card and swimlane Sync can select an independent linked Jira server and project', async ({ boardPage: page, board }) => {
  const [listId, otherListId] = board.listIds;
  let summary = 'Alternate issue';
  let environment = 'Original environment';
  let estimate = 2;
  const listEstimate = db.uid('list-estimate');
  const independentEstimate = db.uid('independent-estimate');
  const environmentField = db.uid('independent-environment');
  const calls = [];
  const alternate = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    calls.push({ project: url.searchParams.get('jql'), auth: req.headers.authorization });
    if (url.pathname !== '/rest/api/2/search' || url.searchParams.get('jql') !== 'project=ALTERNATE' ||
        !['Bearer setup-alternate', 'Bearer card-alternate', 'Bearer lane-alternate'].includes(req.headers.authorization)) {
      res.writeHead(401).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      startAt: 0, total: 1, issues: [{ key: 'SAME-1', fields: { summary, description: '', environment, customfield_10100: estimate, security: null } }],
    }));
  });
  const alternateUrl = await listenReachable(alternate);
  const remote = { type: 'jira', url: alternateUrl, projectKey: 'ALTERNATE' };
  const remoteKey = syncSourceKey(remote);
  try {
    db.insertOne('customFields', { _id: environmentField, boardIds: [board.boardId], type: 'text', name: 'Jira environment' });
    db.insertMany('customFields', [
      { _id: listEstimate, boardIds: [board.boardId], type: 'number', name: 'List points',
        settings: { jiraEstimateFieldId: 'customfield_10000', jiraEstimateUnit: 'points' } },
      { _id: independentEstimate, boardIds: [board.boardId], type: 'number', name: 'Independent points',
        settings: { jiraEstimateFieldId: 'customfield_10100', jiraEstimateUnit: 'points' } },
    ]);
    await call(page, 'setListSyncSource', listId, {
      type: 'jira', url: base, projectKey: 'CARDSCOPE', token: 'fixture', fields: ['title', 'jiraEnvironment', 'estimate'],
      estimateCustomFieldId: listEstimate,
    });
    await call(page, 'setListSyncSource', otherListId, { ...remote, token: 'setup-alternate', fields: ['title', 'jiraEnvironment', 'estimate'],
      estimateCustomFieldId: independentEstimate });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    expect(await call(page, 'syncListNow', otherListId)).toMatchObject({ created: 1 });
    const main = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    const linked = db.findOne('cards', { listId: otherListId, syncExternalId: 'SAME-1' });
    db.updateOne('cards', { _id: linked._id }, { $set: { listId, swimlaneId: main.swimlaneId } });
    const [scope] = await call(page, 'getScopedSyncSettings', 'card', linked._id);
    expect(scope.sourceChoices).toEqual(expect.arrayContaining([expect.objectContaining({ key: remoteKey })]));
    const refused = await page.evaluate(async ({ cardId, listId, settings }) => {
      try {
        await Meteor.callAsync('setScopedSyncSettings', 'card', cardId, listId, settings);
      } catch (error) {
        return { code: error.error, reason: error.reason };
      }
    }, { cardId: linked._id, listId, settings: {
      key: scope.key, version: scope.version, fields: ['title'], archiveCards: false, sourceKey: remoteKey,
    } });
    expect(refused).toMatchObject({ code: 'invalid-sync-source', reason: expect.stringMatching(/credential/) });

    await page.getByText(linked.title, { exact: true }).click();
    await page.locator('.js-open-card-details-menu:visible').first().click();
    await page.locator('.js-card-sync-settings').click();
    const cardForm = page.locator('.js-scoped-sync-settings');
    await cardForm.locator('[name="sourceKey"]').selectOption(remoteKey);
    await cardForm.locator('[name="fields"][value="jiraEnvironment"]').check();
    await cardForm.locator('[name="fields"][value="estimate"]').check();
    await cardForm.locator('[name="estimateCustomFieldId"]').selectOption(independentEstimate);
    await cardForm.locator('[name="token"]').fill('card-alternate');
    await cardForm.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.js-pop-over')).toContainText('Saved.');
    summary = 'Updated by independent Card Sync';
    environment = 'Card environment';
    estimate = 3;
    expect(await call(page, 'syncCardNow', linked._id)).toMatchObject({ updated: 1 });
    expect(calls.at(-1)).toEqual({ project: 'project=ALTERNATE', auth: 'Bearer card-alternate' });
    const readLinked = () => db.findOne('cards', { _id: linked._id });
    expect(readLinked().customFields).toContainEqual({ _id: environmentField, value: environment });
    expect(readLinked().customFields).toContainEqual({ _id: independentEstimate, value: estimate });
    expect(readLinked().customFields.some(field => field._id === listEstimate)).toBe(false);
    const substitute = db.uid('replacement-environment');
    db.updateOne('customFields', { _id: environmentField }, { $set: { name: 'Previous environment' } });
    db.insertOne('customFields', { _id: substitute, boardIds: [board.boardId], type: 'text', name: 'Jira environment' });
    const beforeMappingCheck = calls.length;
    expect((await call(page, 'previewCardListSync', linked._id)).error).toMatch(/mapping changed/i);
    expect(calls).toHaveLength(beforeMappingCheck);
    db.deleteMany('customFields', { _id: substitute });
    db.updateOne('customFields', { _id: environmentField }, { $set: { name: 'Jira environment' } });

    const [lane] = await call(page, 'getScopedSyncSettings', 'swimlane', main.swimlaneId);
    await call(page, 'setScopedSyncSettings', 'swimlane', main.swimlaneId, listId, {
      key: lane.key, version: lane.version, fields: ['title', 'jiraEnvironment', 'estimate'], archiveCards: false,
      estimateCustomFieldId: independentEstimate,
      sourceKey: remoteKey, token: 'lane-alternate',
    });
    summary = 'Updated by independent Swimlane Sync';
    environment = 'Swimlane environment';
    estimate = 4;
    expect(await call(page, 'syncSwimlaneNow', main.swimlaneId)).toMatchObject([{ updated: 1 }]);
    expect(calls.at(-1)).toEqual({ project: 'project=ALTERNATE', auth: 'Bearer lane-alternate' });
    expect(readLinked().title).toContain(summary);
    expect(readLinked().customFields).toContainEqual({ _id: environmentField, value: environment });
    expect(readLinked().customFields).toContainEqual({ _id: independentEstimate, value: estimate });
    expect(readLinked().customFields.some(field => field._id === listEstimate)).toBe(false);
    expect(db.findOne('cards', { _id: main._id }).title).toBe(main.title);
    expect(db.findOne('lists', { _id: listId }).syncSource.projectKey).toBe('CARDSCOPE');

    const [savedCard] = await call(page, 'getScopedSyncSettings', 'card', linked._id);
    await call(page, 'setScopedSyncSettings', 'card', linked._id, listId, {
      key: savedCard.key, version: savedCard.version, fields: ['title'], archiveCards: false, token: null,
    });
    const before = calls.length;
    expect((await call(page, 'previewCardListSync', linked._id)).error).toMatch(/credential/i);
    expect(calls).toHaveLength(before);
  } finally {
    await new Promise(resolve => alternate.close(resolve));
    db.deleteMany('listSyncCredentials', { listId: { $in: [listId, otherListId] } });
  }
});

test('scoped Sync uses linked providers on a different-provider list and a list without a source', async ({ boardPage: page, board }) => {
  const [jiraList, openProjectList, unconfiguredList] = board.listIds;
  const jira = { type: 'jira', url: base, projectKey: 'CARDSCOPE' };
  const jiraKey = syncSourceKey(jira);
  try {
    await call(page, 'setListSyncSource', jiraList, { ...jira, token: 'fixture', fields: ['title'] });
    await call(page, 'setListSyncSource', openProjectList, {
      type: 'openproject', url: base, projectKey: '811', token: 'openproject-token', fields: ['title'],
    });
    expect(await call(page, 'syncListNow', jiraList)).toMatchObject({ created: 2 });
    const first = db.findOne('cards', { listId: jiraList, syncExternalId: 'SAME-1' });
    const second = db.findOne('cards', { listId: jiraList, syncExternalId: 'SAME-2' });
    db.updateOne('cards', { _id: first._id }, { $set: { listId: openProjectList } });
    db.updateOne('cards', { _id: second._id }, { $set: { listId: unconfiguredList } });

    await page.getByText(second.title, { exact: true }).click();
    await page.locator('.js-open-card-details-menu:visible').first().click();
    await page.locator('.js-card-sync-settings').click();
    const cardForm = page.locator('.js-scoped-sync-settings');
    await expect(cardForm.locator('[name="sourceKey"]')).toHaveValue('');
    await cardForm.locator('[name="sourceKey"]').selectOption(jiraKey);
    await expect(cardForm.locator('[name="fields"][value="title"]')).toBeChecked();
    await expect(cardForm.locator('[name="archiveCards"]')).not.toBeChecked();
    await expect(cardForm.locator('[name="writeBack"]')).not.toBeChecked();
    await cardForm.locator('[name="token"]').fill('standalone-card-token');
    await cardForm.getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('.js-pop-over')).toContainText('Saved.');
    cardScopeTitles = ['Cross-provider first title', 'Standalone second title'];
    cardScopeAuthorizations = [];
    expect(await call(page, 'syncCardNow', second._id)).toMatchObject({ updated: 1 });
    expect(cardScopeAuthorizations).toEqual(['Bearer standalone-card-token']);

    const lane = first.swimlaneId;
    const rows = await call(page, 'getScopedSyncSettings', 'swimlane', lane);
    for (const [listId, token] of [[openProjectList, 'cross-provider-token'], [unconfiguredList, 'standalone-lane-token']]) {
      const row = rows.find(row => row.listId === listId);
      expect(row.sourceChoices).toEqual(expect.arrayContaining([expect.objectContaining({ key: jiraKey })]));
      await call(page, 'setScopedSyncSettings', 'swimlane', lane, listId, {
        key: row.key, version: row.version, fields: ['title'], archiveCards: false, sourceKey: jiraKey, token,
      });
    }
    cardScopeTitles = ['Lane first title', 'Lane second title'];
    cardScopeAuthorizations.length = 0;
    expect(await call(page, 'syncSwimlaneNow', lane)).toMatchObject([{ updated: 1 }, { updated: 1 }]);
    expect(cardScopeAuthorizations).toEqual(['Bearer cross-provider-token', 'Bearer standalone-lane-token']);
    expect(db.findOne('cards', { _id: first._id }).title).toContain('Lane first title');
    expect(db.findOne('cards', { _id: second._id }).title).toContain('Lane second title');
    expect(db.findOne('lists', { _id: openProjectList }).syncSource.type).toBe('openproject');
    expect(db.findOne('lists', { _id: unconfiguredList }).syncSource).toBeFalsy();
    const runs = await call(page, 'scopedSyncRunReports', 'swimlane', lane);
    expect(runs.map(run => ({ title: run.listTitle, status: run.status, updated: run.updated })))
      .toEqual(expect.arrayContaining([openProjectList, unconfiguredList].map(listId => ({
        title: db.findOne('lists', { _id: listId }).title, status: 'completed', updated: 1,
      }))));
  } finally {
    cardScopeTitles = cardScopeAuthorizations = undefined;
    db.deleteMany('listSyncCredentials', { listId: { $in: [jiraList, openProjectList] } });
  }
});

test('List Sync prefills Jira and OpenProject API import sources', async ({ page, user }) => {
  await loginWithToken(page, user.id, user.token);
  const cases = [
    ['jira', 'DEMO', { issues: [{ key: 'DEMO-1', fields: { summary: 'First issue', status: { id: '17', name: 'Ready' } } }] }],
    ['openproject', '10', { _embedded: {
      elements: [{ id: 1, subject: 'First work package', _links: { status: { href: '/api/v3/statuses/17', title: 'Ready' } } }],
      versions: [{ id: 71, name: 'Locked version', status: 'locked', sharing: 'tree' }],
    } }],
  ];
  const boardIds = [];
  try {
    for (const [type, projectKey, document] of cases) {
      const boardId = await call(page, 'importBoard', document, { apiImportProject: projectKey, membersMode: 'me', rememberSyncCredential: true,
        attachmentAuth: { url: base, token: 'import-only-fixture' } }, type);
      expect(boardId).toBeTruthy();
      boardIds.push(boardId);
      const board = db.findOne('boards', { _id: boardId });
      const list = db.findOne('lists', { boardId });
      expect(board.importSyncSource).toEqual({ type, url: base, projectKey });
      if (type === 'openproject') {
        expect(db.findOne('scrumReleases', { boardId, name: 'Locked version' })).toMatchObject({
          provenance: { system: 'openproject', projectId: base, recordId: '71',
            openProjectVersionLocked: true, openProjectVersionSharing: 'tree' },
        });
      }
      expect(list.syncSource).toBeUndefined();
      expect(db.findOne('cards', { boardId, listId: list._id }).syncExternalId).toBe(type === 'jira' ? 'DEMO-1' : '1');
      expect(await call(page, 'hasListSyncCredential', list._id)).toBe(false);
      await openBoard(page, boardId, board.slug);
      await openSync(page, list._id);
      await expect(page.locator('.js-list-sync-type')).toHaveValue(type);
      await expect(page.locator('.js-list-sync-url')).toHaveValue(base);
      await expect(page.locator('.js-list-sync-project-key')).toHaveValue(projectKey);
      await expect(page.locator('.js-list-sync-token')).toHaveValue('');
      await expect(page.locator('.js-list-sync-status-id')).toHaveValue('17');
      await page.locator('.js-list-sync-find').click();
      await expect(page.locator('.js-list-sync-found option').filter({ hasText: 'Imported demo' })).toHaveCount(1);
      await page.locator('.js-list-sync-save').click();
      await expect.poll(() => db.findOne('lists', { _id: list._id })?.syncSource?.projectKey).toBe(projectKey);
      expect(await call(page, 'hasListSyncCredential', list._id)).toBe(true);
      expect(JSON.stringify(db.findOne('lists', { _id: list._id }))).not.toContain('import-only-fixture');
      db.deleteMany('listSyncCredentials', { listId: list._id });
    }
  } finally {
    if (boardIds.length) {
      db.deleteMany('importSyncCredentials', { _id: { $in: boardIds } });
      db.cleanup({ boardIds });
    }
  }
});

test('Repository issue details follow card and swimlane Sync scope', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const card = id => db.findOne('cards', { listId, syncExternalId: id });
  const comments = id => db.find('card_comments', { cardId: card(id)._id }).map(row => row.text);
  try {
    repositoryIssueDetails = { state: 'open', label: 'Original label', comment: 'Original note' };
    await call(page, 'setListSyncSource', listId, { type: 'gitea', url: base, projectKey: 'scoped/reports',
      token: 'fixture', issueDetails: true, fields: ['title'] });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2, details: { comments: 2 } });

    repositoryIssueDetails = { state: 'closed', label: 'Changed label', comment: 'Updated note' };
    expect(await call(page, 'previewCardListSync', card('1')._id)).toMatchObject({
      canApply: true, preview: { items: [{ externalId: '1', fields: ['issueDetails'] }] },
    });
    expect(db.findOne('boards', { _id: board.boardId }).labels.some(label => label.name === 'Changed label')).toBe(false);
    expect(await call(page, 'syncCardNow', card('1')._id)).toMatchObject({
      updated: 1, details: { states: 1, labels: 1, comments: 1 },
    });
    expect(comments('1')).toEqual(['author: Updated note']);
    expect(comments('2')).toEqual(['author: Original note']);
    expect(card('2').syncIssueState).toBe('open');

    expect(await call(page, 'syncSwimlaneNow', card('2').swimlaneId)).toMatchObject([
      { updated: 1, details: { states: 1, labels: 1, comments: 1 } },
    ]);
    expect(card('2').syncIssueState).toBe('closed');
    expect(comments('2')).toEqual(['author: Updated note']);
  } finally {
    repositoryIssueDetails = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira Sync displays complete history at list, card and swimlane scope', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const event = { id: '32', created: '2026-12-01T10:00:00+0200', author: { displayName: 'Alex' },
    items: [{ field: 'status', fromString: 'To Do', toString: 'Done' }] };
  jiraHistoryFixture = { startAt: 0, total: 1, histories: [event] };
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'HISTORY',
      token: 'fixture', fields: ['title', 'jiraHistory'] });
    await openSync(page, listId);
    await expect(page.locator('[data-field="jiraHistory"] .materialCheckBox')).toHaveClass(/is-checked/);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2, jiraHistoryUpdated: 2 });
    const card = () => db.findOne('cards', { listId, syncExternalId: 'HISTORY-1' });
    expect(card().jiraIssueHistory).toEqual([{ id: '32', created: '2026-12-01T08:00:00.000Z',
      author: 'Alex', changes: [{ field: 'status', fromString: 'To Do', toString: 'Done' }] }]);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ jiraHistoryUpdated: 0 });
    jiraHistoryFixture = { startAt: 0, total: 2, histories: [] };
    await call(page, 'syncListNow', listId);
    expect(card().jiraIssueHistory).toHaveLength(1);
    const lastComplete = card().jiraIssueHistory;
    jiraHistoryFixture = { startAt: 0, total: 2, histories: [
      { ...event, author: { displayName: 'Wrong author' } },
      { ...event, id: Number(event.id) },
    ] };
    const { preview } = await call(page, 'previewListSync', listId);
    expect(preview.coverage.source.rows).toContainEqual({
      path: '/issues/*/changelog', target: 'jiraHistory', reason: 'unmapped', count: 2,
    });
    await call(page, 'syncListNow', listId);
    expect(card().jiraIssueHistory).toEqual(lastComplete);
    await page.evaluate(() => Popup.close());
    await navigateInApp(page, `/b/${board.boardId}/${board.slug}/${card()._id}`);
    const history = page.locator('.jira-source-history');
    await history.locator('summary').click();
    await expect(history).toContainText('Alex');
    await expect(history).toContainText('To Do → Done');
    jiraHistoryFixture = { startAt: 0, total: 0, histories: [] };
    const neighbor = () => db.findOne('cards', { listId, syncExternalId: 'HISTORY-2' });
    expect(await call(page, 'previewCardListSync', card()._id)).toMatchObject({
      canApply: true, preview: { items: [{ externalId: 'HISTORY-1', fields: ['jiraHistory'] }] },
    });
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ updated: 1, jiraHistoryUpdated: 1 });
    await expect(history).toHaveCount(0);
    expect(neighbor().jiraIssueHistory).toEqual(lastComplete);
    expect(await call(page, 'syncSwimlaneNow', neighbor().swimlaneId)).toMatchObject([
      { updated: 1, jiraHistoryUpdated: 1 },
    ]);
    expect(neighbor().jiraIssueHistory).toBeUndefined();
  } finally {
    jiraHistoryFixture = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync mirrors Environment, watcher and vote counts, and source metadata and leaves the card vote intact', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const fieldId = db.uid('jira-votes');
  const watchCountId = db.uid('jira-watch-count');
  db.insertOne('customFields', { _id: watchCountId, boardIds: [board.boardId], type: 'number', name: 'Jira watcher count' });
  const updatedId = db.uid('jira-source-updated');
  db.insertOne('customFields', { _id: updatedId, boardIds: [board.boardId], type: 'text', name: 'Jira source update time' });
  const statusId = db.uid('jira-source-status');
  db.insertOne('customFields', { _id: statusId, boardIds: [board.boardId], type: 'text', name: 'Jira source status' });
  const environmentId = db.uid('jira-environment');
  db.insertOne('customFields', { _id: environmentId, boardIds: [board.boardId], type: 'text', name: 'Jira environment' });
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'number', name: 'Jira votes' });
  const card = () => db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'VOTES', token: 'fixture',
      fields: ['title', 'jiraVotes', 'jiraWatchCount', 'jiraUpdatedTimestamp', 'jiraStatus', 'jiraEnvironment'] });
    await openSync(page, listId);
    await expect(page.locator('[data-field="jiraVotes"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-field="jiraEnvironment"] .materialCheckBox')).toHaveClass(/is-checked/);
    jiraEnvironment = '*Staging*';
    jiraVoteCount = 3;
    jiraWatchCount = 5;
    jiraSourceUpdated = '2028-01-02T03:04:05.001+0200';
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 3 });
    expect(card().customFields).toContainEqual({ _id: watchCountId, value: 5 });
    expect(card().customFields).toContainEqual({ _id: statusId, value: 'Open' });
    expect(card().customFields).toContainEqual({ _id: updatedId, value: jiraSourceUpdated });
    expect(card().customFields).toContainEqual({ _id: environmentId, value: '**Staging**' });
    const vote = { question: 'Local vote', positive: [user.id], public: false };
    db.updateOne('cards', { _id: card()._id }, { $set: { vote } });
    jiraEnvironment = null;
    jiraVoteCount = 0;
    jiraWatchCount = 0;
    jiraSourceStatus = 'Review';
    jiraSourceUpdated = '2028-01-03T03:04:05.000Z';
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 0 });
    expect(card().customFields).toContainEqual({ _id: watchCountId, value: 0 });
    expect(card().customFields.some(field => field._id === environmentId)).toBe(false);
    expect(card().vote).toEqual(vote);
    expect(card().listId).toBe(listId);
    expect(card().customFields).toContainEqual({ _id: statusId, value: 'Review' });
    expect(card().customFields).toContainEqual({ _id: updatedId, value: jiraSourceUpdated });
    jiraVoteCount = undefined;
    jiraWatchCount = undefined;
    jiraSourceUpdated = undefined;
    await call(page, 'syncListNow', listId);
    expect(card().customFields).toContainEqual({ _id: updatedId, value: '2028-01-03T03:04:05.000Z' });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 0 });
    expect(card().customFields).toContainEqual({ _id: watchCountId, value: 0 });
  } finally {
    jiraVoteCount = undefined;
    jiraWatchCount = undefined;
    jiraEnvironment = undefined;
    jiraSourceStatus = undefined;
    jiraSourceUpdated = undefined;
    db.deleteMany('customFields', { _id: { $in: [fieldId, environmentId, watchCountId, updatedId, statusId] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync writes and clears Environment from the mapped text field', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const fieldId = db.uid('jira-write-environment');
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text', name: 'Jira environment' });
  const card = () => db.findOne('cards', { listId, syncExternalId: 'ENVIRONMENT-1' });
  jiraEnvironment = '*Staging*';
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'ENVIRONMENT',
      token: 'fixture', fields: ['title', 'jiraEnvironment'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: '**Staging**' });
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [{ _id: fieldId, value: '**Production**' }] } });
    await call(page, 'syncListNow', listId);
    expect(jiraEnvironment).toBe('*Production*');
    expect(card().syncLastSource.jiraEnvironment).toBe('**Production**');
    ignoreJiraEnvironmentEdit = true;
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [{ _id: fieldId, value: '**QA**' }] } });
    await call(page, 'syncListNow', listId);
    expect(jiraEnvironment).toBe('*Production*');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('1 Environment edit');
    ignoreJiraEnvironmentEdit = false;
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [] } });
    await call(page, 'syncListNow', listId);
    expect(jiraEnvironment).toBeNull();
    expect(card().customFields).toEqual([]);
  } finally {
    ignoreJiraEnvironmentEdit = undefined;
    jiraEnvironment = undefined;
    db.deleteMany('customFields', { _id: fieldId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync writes allowed resolution corrections and mirrors timestamps and clears when Jira reopens the issue', async ({ page, user, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('jira-resolution');
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text', name: 'Jira resolution' });
  const timestampFieldId = db.uid('jira-resolution-timestamp');
  db.insertOne('customFields', { _id: timestampFieldId, boardIds: [board.boardId], type: 'text', name: 'Jira resolution timestamp' });
  const timestamp = '2028-02-29T13:14:15.123+0530';
  const card = () => db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
  const resolution = () => card().customFields?.find(field => field._id === fieldId)?.value;
  const resolvedAt = () => card().customFields?.find(field => field._id === timestampFieldId)?.value;
  writableJiraIssue = { id: '901', key: 'JIRAWB-1', fields: { summary: 'Resolved issue', project: { key: 'JIRAWB' }, resolution: { name: 'Fixed' }, resolutiondate: timestamp },
    resolutionOptions: [{ id: '18', name: 'Fixed' }, { id: '19', name: 'Duplicate' }] };
  jiraWrites = [];
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'jiraResolution', 'jiraResolutionTimestamp'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(resolution()).toBe('Fixed');
    expect(resolvedAt()).toBe(timestamp);
    delete writableJiraIssue.fields.resolution;
    delete writableJiraIssue.fields.resolutiondate;
    await call(page, 'syncListNow', listId);
    expect(resolution()).toBe('Fixed');
    expect(resolvedAt()).toBe(timestamp);
    writableJiraIssue.fields.resolution = { name: 'Duplicate' };
    const later = '2028-03-01T04:05:06.789Z';
    writableJiraIssue.fields.resolutiondate = later;
    await call(page, 'syncListNow', listId);
    expect(resolution()).toBe('Duplicate');
    expect(resolvedAt()).toBe(later);
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [{ _id: fieldId, value: 'Local edit' }, { _id: timestampFieldId, value: timestamp }] } });
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toEqual([]);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('resolution edit');
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [
      { _id: fieldId, value: 'Fixed' }, { _id: timestampFieldId, value: later },
    ] } });
    await call(page, 'syncListNow', listId);
    expect(jiraWrites.map(write => write.body)).toEqual([{ fields: { resolution: { id: '18' } } }]);
    expect(card().syncLastSource.jiraResolution).toBe('Fixed');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError || '').not.toContain('resolution edit');
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [{ _id: fieldId, value: 'Fixed' }, { _id: timestampFieldId, value: later }] } });
    writableJiraIssue.fields.resolution = null;
    writableJiraIssue.fields.resolutiondate = null;
    await call(page, 'syncListNow', listId);
    expect(resolution()).toBeUndefined();
    expect(resolvedAt()).toBeUndefined();
  } finally {
    writableJiraIssue = undefined;
    db.deleteMany('customFields', { _id: { $in: [fieldId, timestampFieldId] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync mirrors the source status category without moving the card', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('jira-status-category');
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text', name: 'Jira source status category' });
  const card = () => db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
  const category = () => card().customFields.find(field => field._id === fieldId)?.value;
  writableJiraIssue = { id: '901', key: 'JIRAWB-1',
    fields: { summary: 'Issue', project: { key: 'JIRAWB' }, status: { name: 'Open', statusCategory: { key: 'new' } } } };
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'jiraStatusCategory'] });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(category()).toBe('new');
    writableJiraIssue.fields.status = { name: 'Under review', statusCategory: { key: 'indeterminate' } };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
    expect(category()).toBe('indeterminate');
    delete writableJiraIssue.fields.status.statusCategory;
    await call(page, 'syncListNow', listId);
    expect(category()).toBe('indeterminate');
    writableJiraIssue.fields.status.statusCategory = null;
    await call(page, 'syncListNow', listId);
    expect(category()).toBeUndefined();
  } finally {
    writableJiraIssue = undefined;
    db.deleteMany('customFields', { _id: fieldId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync writes a workflow status and resolution through the allowed transition', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('jira-status');
  const resolutionId = db.uid('jira-transition-resolution');
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text', name: 'Jira source status' });
  db.insertOne('customFields', { _id: resolutionId, boardIds: [board.boardId], type: 'text', name: 'Jira resolution' });
  const card = () => db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
  writableJiraIssue = { id: '901', key: 'JIRAWB-1',
    fields: { summary: 'Issue', project: { key: 'JIRAWB' }, status: { id: '1', name: 'Open' }, resolution: null },
    transitions: [{ id: '22', to: { id: '2', name: 'Review' }, fields: {
      resolution: { required: true, operations: ['set'], allowedValues: [{ id: '18', name: 'Fixed' }] },
    } }] };
  jiraWrites = [];
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'jiraStatus', 'jiraResolution'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(card().syncLastSource.jiraStatus).toBe('Open');
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [{ _id: fieldId, value: 'Review' }, { _id: resolutionId, value: 'Fixed' }] } });
    expect((await call(page, 'syncCardNow', card()._id)).error).toBeUndefined();
    expect(jiraWrites).toEqual([{ transition: { id: '22' }, fields: { resolution: { id: '18' } } }]);
    expect(card().syncLastSource).toMatchObject({ jiraStatus: 'Review', jiraResolution: 'Fixed' });
    await call(page, 'syncCardNow', card()._id);
    expect(jiraWrites).toHaveLength(1);
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [{ _id: fieldId, value: 'Done' }, { _id: resolutionId, value: 'Fixed' }] } });
    await call(page, 'syncListNow', listId);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('status transition');
    expect(jiraWrites).toHaveLength(1);
    writableJiraIssue.transitions.push({ id: '23', to: { id: '1', name: 'Open' }, fields: {}, clearsResolution: true });
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [{ _id: fieldId, value: 'Open' }] } });
    expect((await call(page, 'syncCardNow', card()._id)).error).toBeUndefined();
    expect(jiraWrites).toHaveLength(2);
    expect(jiraWrites[1]).toEqual({ transition: { id: '23' } });
    expect(card().syncLastSource).toMatchObject({ jiraStatus: 'Open', jiraResolution: null });
    expect(card().customFields).not.toContainEqual(expect.objectContaining({ _id: resolutionId }));
  } finally {
    writableJiraIssue = undefined;
    jiraWrites = undefined;
    db.deleteMany('customFields', { _id: { $in: [fieldId, resolutionId] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync displays web links and clears them only after a complete response', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const object = { title: 'Build result', url: 'https://ci.invalid/build/9', summary: 'Receipt' };
  const expected = { ...object, relationship: 'builds' };
  const card = () => db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
  writableJiraIssue = { id: '901', key: 'JIRAWB-1', fields: { summary: 'Linked issue', description: 'Editable text' },
    webLinks: [{ object, relationship: 'builds' }] };
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'description', 'jiraWebLinks'] });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, jiraWebLinksUpdated: 1 });
    expect(card().jiraRemoteLinks).toEqual([expected]);
    expect(card().description).toBe('Editable text');
    await navigateInApp(page, `/b/${board.boardId}/${board.slug}/${card()._id}`);
    const links = page.locator('.jira-source-web-links a');
    await expect(links).toHaveText('Build result');
    await expect(links).toHaveAttribute('href', object.url);

    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'jiraWebLinks'] });
    const legacyDescription = 'Editable text\n\n**Links**\n\n- [Build result](https://ci.invalid/build/9)';
    db.updateOne('cards', { _id: card()._id }, { $set: { description: legacyDescription } });
    await expect(links).toHaveCount(0);

    writableJiraIssue.webLinkStatus = 403;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ jiraWebLinksUpdated: 0 });
    expect(card().jiraRemoteLinks).toEqual([expected]);
    expect(card().description).toBe(legacyDescription);

    writableJiraIssue.webLinkStatus = 200;
    writableJiraIssue.webLinks = [];
    expect(await call(page, 'previewCardListSync', card()._id)).toMatchObject({
      canApply: true, preview: { items: [{ externalId: 'JIRAWB-1', fields: ['jiraWebLinks'] }] },
    });
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ jiraWebLinksUpdated: 1 });
    expect(card().jiraRemoteLinks).toBeUndefined();
    expect(card().description).toBe('Editable text');
    await expect(links).toHaveCount(0);
  } finally {
    writableJiraIssue = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync writes only permitted edits to the mapped issue type', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const fieldId = db.uid('jira-write-issue-type');
  const statusId = db.uid('jira-type-status');
  const creatorId = db.uid('jira-creator');
  db.insertOne('customFields', { _id: creatorId, boardIds: [board.boardId], type: 'text', name: 'Jira creator' });
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text', name: 'Jira issue type' });
  db.insertOne('customFields', { _id: statusId, boardIds: [board.boardId], type: 'text', name: 'Jira source status' });
  const card = () => db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
  const task = { id: '10', name: 'Task', subtask: false };
  const bug = { id: '11', name: 'Bug', subtask: false };
  const subtask = { id: '12', name: 'Subtask', subtask: true };
  writableJiraIssue = { id: '901', key: 'JIRAWB-1', fields: {
    summary: 'Typed issue', creator: { displayName: 'Original Creator' }, issuetype: task, project: { key: 'JIRAWB' }, status: { id: '1', name: 'Open' },
  }, issueTypeOptions: [task, bug, subtask], transitions: [{ id: '22', to: { id: '2', name: 'Review' }, fields: {} }] };
  jiraWrites = [];
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'jiraIssueType', 'jiraStatus', 'jiraCreator'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 'Task' });
    expect(card().syncLastSource.jiraIssueType).toBe('Task');
    expect(card().customFields).toContainEqual({ _id: creatorId, value: 'Original Creator' });
    const setType = (value, status = 'Review') => db.updateOne('cards', { _id: card()._id },
      { $set: { customFields: [...(value ? [{ _id: fieldId, value }] : []), { _id: statusId, value: status },
        ...card().customFields.filter(field => field._id === creatorId)] } });
    setType('Bug');
    await call(page, 'syncListNow', listId);
    expect(jiraWrites.map(write => write.body || { transition: write.transition }), db.findOne('lists', { _id: listId })?.syncWriteBackError)
      .toEqual([{ fields: { issuetype: { id: '11' } } }, { transition: { id: '22' } }]);
    expect(card().syncLastSource).toMatchObject({ jiraIssueType: 'Bug', jiraStatus: 'Review' });
    for (const invalid of ['Subtask', 'Unknown', '']) {
      setType(invalid);
      await call(page, 'syncListNow', listId);
      expect(jiraWrites).toHaveLength(2);
      expect(writableJiraIssue.fields.issuetype).toEqual(bug);
      expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('did not allow 1 issue type edit');
    }
    writableJiraIssue.fields.creator.displayName = 'Updated Creator';
    writableJiraIssue.typeChangeStatus = { id: '1', name: 'Open' };
    setType('Task', 'Open');
    await call(page, 'syncListNow', listId);
    expect(jiraWrites).toHaveLength(3);
    expect(jiraWrites[2].body).toEqual({ fields: { issuetype: { id: '10' } } });
    expect(card().syncLastSource).toMatchObject({ jiraIssueType: 'Task', jiraStatus: 'Open', jiraCreator: 'Updated Creator' });
    expect(card().customFields).toContainEqual({ _id: creatorId, value: 'Updated Creator' });
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError || '').not.toContain('status transition');
  } finally {
    writableJiraIssue = undefined;
    jiraWrites = undefined;
    db.deleteMany('customFields', { _id: { $in: [fieldId, statusId, creatorId] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync writes mapped assignees and reporters and honors clear permissions', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const assigneeId = db.uid('jira-write-assignee');
  const reporterId = db.uid('jira-write-reporter');
  for (const [_id, role] of [[assigneeId, 'assignee'], [reporterId, 'reporter']]) {
    db.insertOne('customFields', { _id, boardIds: [board.boardId], type: 'text', name: 'Jira ' + role });
  }
  writableJiraIssue = { id: '901', key: 'JIRAWB-1', peopleEditMetadata: {
    assignee: { operations: ['set'], required: false },
    reporter: { operations: ['set'], required: true },
  }, fields: { summary: 'Assigned issue', project: { key: 'JIRAWB' }, assignee: { name: 'old-dev', displayName: 'Old Developer' },
    reporter: { name: 'old-reporter', displayName: 'Old Reporter' } } };
  jiraWrites = [];
  const card = () => db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'jiraAssignee', 'jiraReporter'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(card().syncLastSource).toMatchObject({ jiraAssignee: 'old-dev', jiraReporter: 'old-reporter' });
    expect(card().customFields).toEqual(expect.arrayContaining([
      { _id: assigneeId, value: 'old-dev' }, { _id: reporterId, value: 'old-reporter' },
    ]));
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [
      { _id: assigneeId, value: 'dev' }, { _id: reporterId, value: 'reporter' },
    ] } });
    await call(page, 'syncListNow', listId);
    expect(jiraWrites.map(write => write.body), db.findOne('lists', { _id: listId })?.syncWriteBackError)
      .toEqual([{ fields: { assignee: { name: 'dev' }, reporter: { name: 'reporter' } } }]);
    expect(card().syncLastSource).toMatchObject({ jiraAssignee: 'dev', jiraReporter: 'reporter' });
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeFalsy();
    writableJiraIssue.ignoreReporterEdit = true;
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [
      { _id: assigneeId, value: 'dev' }, { _id: reporterId, value: 'ignored-reporter' },
    ] } });
    await call(page, 'syncListNow', listId);
    expect(jiraWrites[1].body).toEqual({ fields: { reporter: { name: 'ignored-reporter' } } });
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('did not allow 1 assignee or reporter edit');
    delete writableJiraIssue.ignoreReporterEdit;
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [] } });
    await call(page, 'syncListNow', listId);
    expect(jiraWrites.map(write => write.body)).toHaveLength(3);
    expect(jiraWrites[2].body).toEqual({ fields: { assignee: null } });
    expect(writableJiraIssue.fields.reporter).toEqual({ name: 'reporter' });
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('did not allow 1 assignee or reporter edit');
  } finally {
    writableJiraIssue = undefined;
    jiraWrites = undefined;
    db.deleteMany('customFields', { _id: { $in: [assigneeId, reporterId] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync maps visible assignee emails to verified board members', async ({ boardPage: page, user, board }) => {
  const listId = board.listIds[0];
  const address = 'jira-assignee@example.test';
  const assignee = { name: 'dev', emailAddress: address };
  writableJiraIssue = { id: '901', key: 'JIRAWB-1', fields: { summary: 'Assigned issue', assignee, security: null } };
  const card = () => db.findOne('cards', { listId, syncExternalId: 'JIRAWB-1' });
  try {
    db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address, verified: false }] } });
    await openSync(page, listId);
    await page.locator('.js-list-sync-type').selectOption({ label: 'Jira' });
    await expect(page.locator('.js-toggle-sync-field[data-field="jiraPeople"]')).toBeVisible();
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'JIRAWB',
      token: 'fixture', fields: ['title', 'jiraPeople'] });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, jiraPeopleUpdated: 0 });
    expect(card().members || []).toEqual([]);
    db.updateOne('users', { _id: user.id }, { $set: { emails: [{ address, verified: true }] } });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ jiraPeopleUpdated: 1 });
    expect(card()).toMatchObject({ members: [user.id], jiraSyncedMemberIds: [user.id] });
    for (const hidden of [{ name: 'dev' }, { name: 'dev', emailAddress: 'redacted' }]) {
      writableJiraIssue.fields.assignee = hidden;
      await call(page, 'syncListNow', listId);
      expect(card()).toMatchObject({ members: [user.id], jiraSyncedMemberIds: [user.id] });
    }
    writableJiraIssue.fields.assignee = null;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ jiraPeopleUpdated: 1 });
    expect(card()).toMatchObject({ members: [], jiraSyncedMemberIds: [] });
    writableJiraIssue.fields.assignee = assignee;
    await call(page, 'syncListNow', listId);
    writableJiraIssue.fields.security = { id: '42' };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({
      error: expect.stringContaining('cannot preserve their visibility'),
    });
    expect(card()).toMatchObject({ members: [user.id], jiraSyncedMemberIds: [user.id] });
  } finally {
    writableJiraIssue = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync shows mapped voter identities and preserves local votes', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const username = db.findOne('users', { _id: user.id }).username;
  const card = () => db.findOne('cards', { listId, syncExternalId: 'VOTERS-1' });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'VOTERS', token: 'fixture',
      fields: ['title', 'jiraVoterIdentities'] });
    jiraVoters = { votes: 2, voters: [{ name: username }, { name: 'unknown-voter' }] };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2, jiraVotersUpdated: 2 });
    expect(card().jiraSyncedVoterIds).toEqual([user.id]);
    const vote = { question: 'Local vote', positive: [user.id], public: false };
    db.updateOne('cards', { _id: card()._id }, { $set: { vote } });
    jiraVoters = { votes: 2 };
    await call(page, 'syncListNow', listId);
    expect(card().jiraSyncedVoterIds).toEqual([user.id]);
    await page.locator('.minicard-title').filter({ hasText: 'VOTERS-1' }).click();
    const voterNames = page.locator('.jira-synced-voters');
    await expect(voterNames).toContainText(username);
    jiraVoters = { votes: 0, voters: [] };
    const preview = await call(page, 'previewCardListSync', card()._id);
    expect(preview).toMatchObject({ canApply: true, preview: {
      updated: 1, items: [{ externalId: 'VOTERS-1', fields: ['jiraVoterIdentities'] }],
    } });
    expect(JSON.stringify(preview)).not.toContain(username);
    expect(card().jiraSyncedVoterIds).toEqual([user.id]);
    expect(await call(page, 'syncCardNow', card()._id)).toMatchObject({ updated: 1, jiraVotersUpdated: 1 });
    expect(db.findOne('cards', { listId, syncExternalId: 'VOTERS-2' }).jiraSyncedVoterIds).toEqual([user.id]);
    expect(card().jiraSyncedVoterIds).toBeUndefined();
    expect(card().vote).toEqual(vote);
    await expect(voterNames).toHaveCount(0);
  } finally {
    jiraVoters = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync stops before changing cards when issue security is restricted', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'jira', url: base, projectKey: 'SECURITY', token: 'fixture', fields: ['title'] };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await call(page, 'setListSyncSource', listId, config);
  try {
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    jiraIssueSecurity = { id: '1' };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({
      error: expect.stringContaining('cannot preserve their visibility'),
    });
    expect(db.findOne('cards', { _id: card._id }).title).toBe(card.title);
  } finally {
    jiraIssueSecurity = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync mirrors unrestricted comments and preserves local comments', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const localCommentId = db.uid('jira-local-note');
  const config = { type: 'jira', url: base, projectKey: 'COMMENTS', token: 'fixture', fields: ['title', 'comments'] };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await call(page, 'setListSyncSource', listId, config);
  await openSync(page, listId);
  await expect(page.locator('[data-field="comments"] .materialCheckBox')).toHaveClass(/is-checked/);
  try {
    includeSecondCommentIssue = true;
    jiraComments = [
      { id: '101', body: 'Public note', author: { displayName: 'Alice' } },
      { id: '102', body: 'Restricted note', visibility: { type: 'role', value: 'Developers' } },
    ];
    const pending = await call(page, 'previewListSync', listId);
    expect(pending.preview.items).toContainEqual(expect.objectContaining({
      action: 'create', externalId: 'COMMENTS-1', fields: expect.arrayContaining(['comments']),
    }));
    expect(JSON.stringify(pending)).not.toMatch(/Public note|Alice/);
    expect(db.findOne('cards', { listId, syncExternalId: 'COMMENTS-1' })).toBeFalsy();
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2, details: { comments: 2 } });
    const [report] = await call(page, 'listSyncRunReports', listId);
    expect(report.coverage.source.rows).toContainEqual(expect.objectContaining({
      path: '/issues/*/syncComments', reason: 'converted', target: 'comments',
    }));
    expect(JSON.stringify(report)).not.toContain('Public note');
    const cardId = db.findOne('cards', { listId, syncExternalId: 'COMMENTS-1' })._id;
    const otherCard = db.findOne('cards', { listId, syncExternalId: 'COMMENTS-2' });
    const comments = () => db.find('card_comments', { cardId });
    expect(comments()).toHaveLength(1);
    const original = comments()[0];
    expect(original).toMatchObject({ syncCommentId: 'jira:101', text: 'Alice: Public note' });
    const previewChange = async () => {
      const result = await call(page, 'previewListSync', listId);
      expect(result.preview.items).toContainEqual(expect.objectContaining({
        action: 'update', externalId: 'COMMENTS-1', fields: ['comments'],
      }));
    };
    jiraComments[0].body = 'Edited note';
    await previewChange();
    expect(comments()[0].text).toBe('Alice: Public note');
    expect(await call(page, 'syncCardNow', cardId)).toMatchObject({ updated: 1, details: { comments: 1 } });
    expect(comments()[0]).toMatchObject({ _id: original._id, text: 'Alice: Edited note' });
    expect(db.findOne('card_comments', { cardId: otherCard._id }).text).toBe('Alice: Public note');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ details: { comments: 1 } });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ details: { comments: 0 } });
    jiraComments = null;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ error: expect.stringContaining('HTTP 403') });
    expect(comments()[0]).toMatchObject({ _id: original._id, text: 'Alice: Edited note' });
    db.insertOne('card_comments', { _id: localCommentId, cardId, boardId: board.boardId, text: 'Local note' });
    jiraComments = [];
    await previewChange();
    expect(comments()).toHaveLength(2);
    expect(await call(page, 'syncCardNow', cardId)).toMatchObject({ updated: 1, details: { comments: 1 } });
    expect(comments().map(comment => comment.text)).toEqual(['Local note']);
    expect(db.findOne('card_comments', { cardId: otherCard._id }).text).toBe('Alice: Edited note');
  } finally {
    db.deleteOne('card_comments', { _id: localCommentId });
    jiraComments = undefined;
    includeSecondCommentIssue = false;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync sends new unrestricted comments once', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const sentId = db.uid('jira-send');
  const unconfirmedId = db.uid('jira-pending');
  jiraComments = [];
  jiraCommentPosts = [];
  jiraCommentEdits = [];
  failJiraCommentPost = false;
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'COMMENTS',
      token: 'fixture', fields: ['title', 'comments'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const cardId = db.findOne('cards', { listId, syncExternalId: 'COMMENTS-1' })._id;
    const add = (_id, text) => db.insertOne('card_comments', { _id, cardId, boardId: board.boardId, text, createdAt: new Date() });
    add(sentId, 'Local **note**');
    await call(page, 'syncListNow', listId);
    expect(jiraCommentPosts).toEqual(['Local *note*']);
    expect(db.find('card_comments', { cardId })).toEqual([expect.objectContaining({ _id: sentId,
      text: 'Local **note**', jiraSentCommentId: 'jira:190' })]);
    const localEdit = 'Edited **note**';
    db.updateOne('card_comments', { _id: sentId }, { $set: { text: localEdit } });
    jiraComments[0].body = 'Edited independently in Jira';
    await call(page, 'syncListNow', listId);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('changed since it was sent');
    expect(jiraCommentEdits).toEqual([]);
    expect(db.findOne('card_comments', { _id: sentId }).text).toBe(localEdit);
    jiraComments[0].body = 'Local *note*';
    await call(page, 'syncListNow', listId);
    expect(jiraCommentEdits).toEqual(['Edited *note*']);
    expect(db.findOne('card_comments', { _id: sentId }).jiraCommentSentBaseline.text).toBe(localEdit);
    await call(page, 'syncListNow', listId);
    expect(jiraCommentEdits).toHaveLength(1);
    failJiraCommentPost = true;
    add(unconfirmedId, 'Second note');
    await call(page, 'syncListNow', listId);
    await call(page, 'syncListNow', listId);
    expect(jiraCommentPosts).toEqual(['Local *note*', 'Second note']);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('unconfirmed');
    // Simulate Jira returning a Cloud delivery property after the lost POST response.
    const id = '12345678-1234-4123-8123-123456789012';
    db.updateOne('card_comments', { _id: unconfirmedId }, { $set: { jiraCommentDeliveryId: id } });
    jiraComments.push({ id: '191', body: 'Second note', properties: [{ key: 'wekan.comment.delivery', value: { id } }] });
    await call(page, 'syncListNow', listId);
    expect(db.findOne('card_comments', { _id: unconfirmedId })).toMatchObject({ jiraSentCommentId: 'jira:191', text: 'Second note' });
    expect(db.findOne('card_comments', { _id: unconfirmedId }).jiraCommentSentBaseline.remoteId).toBe('jira:191');
    db.updateOne('card_comments', { _id: unconfirmedId }, { $set: { text: 'Recovered comment edited' } });
    await call(page, 'syncListNow', listId);
    expect(jiraCommentEdits).toEqual(['Edited *note*', 'Recovered comment edited']);
    expect(db.find('card_comments', { cardId })).toHaveLength(2);
    await call(page, 'syncListNow', listId);
    expect(jiraCommentPosts).toHaveLength(2);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeUndefined();
  } finally {
    jiraComments = undefined;
    jiraCommentEdits = undefined;
    failJiraCommentPost = false;
    db.deleteMany('card_comments', { _id: { $in: [sentId, unconfirmedId] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira List Sync mirrors public Service Management comments', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'jira', url: base, projectKey: 'DESK', token: 'fixture', fields: ['title', 'comments'] };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await call(page, 'setListSyncSource', listId, config);
  try {
    jiraServiceComments = [
      { id: '202', body: 'Internal agent note', public: false },
      { id: '203', body: 'Customer reply', public: true, author: { displayName: 'Alice' },
        created: { iso8601: '2026-11-30T00:00:00Z' } },
    ];
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2, details: { comments: 2 } });
    const cardId = db.findOne('cards', { listId, syncExternalId: 'DESK-1' })._id;
    const comments = () => db.find('card_comments', { cardId });
    expect(comments()).toHaveLength(1);
    expect(comments()[0]).toMatchObject({ syncCommentId: 'jira:203', text: 'Alice: Customer reply' });
    await page.locator('.minicard-title').filter({ hasText: 'DESK-1' }).click();
    await expect(page.getByText('Alice: Customer reply', { exact: true })).toBeVisible();
    const secondCardId = db.findOne('cards', { listId, syncExternalId: 'DESK-2' })._id;
    expect(db.find('card_comments', { cardId: secondCardId })).toHaveLength(1);
    jiraServiceComments[1].public = false;
    secondJiraServiceRequestMissing = true;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ details: { comments: 1 } });
    expect(comments()).toEqual([]);
    expect(db.find('card_comments', { cardId: secondCardId })).toHaveLength(1);
    await expect(page.getByText('Alice: Customer reply', { exact: true })).toHaveCount(0);
  } finally {
    jiraServiceComments = undefined;
    secondJiraServiceRequestMissing = false;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira Service Management sends new comments only after public opt-in', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'jira', url: base, projectKey: 'DESK', token: 'fixture',
    fields: ['title', 'comments'], writeBack: true };
  jiraServicePosts = [];
  jiraServiceEdits = [];
  jiraServiceComments = [{ id: '239', body: 'Existing reply', public: true }];
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, config);
    await call(page, 'syncListNow', listId);
    const cardId = db.findOne('cards', { listId, syncExternalId: 'DESK-1' })._id;
    const insert = (text, createdAt = new Date()) => {
      const _id = db.uid('service-note');
      db.insertOne('card_comments', { _id, boardId: board.boardId, cardId, userId: user.id, text, createdAt });
      return _id;
    };
    const older = insert('Older WeKan comment', new Date(0));
    await openSync(page, listId);
    const optIn = page.locator('[data-operation="jiraServicePublicComments"]');
    await expect(optIn.locator('.materialCheckBox')).not.toHaveClass(/is-checked/);
    await optIn.click();
    await page.locator('.js-list-sync-save').click();
    await expect.poll(() => db.findOne('lists', { _id: listId }).syncSource.jiraServicePublicCommentsSince).toBeTruthy();
    const newer = insert('New public reply');
    await call(page, 'syncListNow', listId);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeFalsy();
    expect(jiraServicePosts).toEqual([{ body: 'New public reply', public: true }]);
    expect(db.findOne('card_comments', { _id: older }).jiraSentCommentId).toBeUndefined();
    expect(db.findOne('card_comments', { _id: newer }).jiraSentCommentId).toBe('jira:240');
    expect(db.findOne('card_comments', { cardId, syncCommentId: 'jira:240' })).toBeFalsy();
    await call(page, 'syncListNow', listId);
    expect(jiraServicePosts).toHaveLength(1);
    const reply = jiraServiceComments.find(comment => comment.id === '240');
    db.updateOne('card_comments', { _id: newer }, { $set: { text: 'Edited public reply' } });
    reply.public = false;
    await call(page, 'syncListNow', listId);
    expect(jiraServiceEdits).toEqual([]);
    expect(reply.body).toBe('New public reply');
    reply.public = true;
    await call(page, 'syncListNow', listId);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toBeFalsy();
    expect(jiraServiceEdits).toEqual([{ body: 'Edited public reply' }]);
    expect(reply.public).toBe(true);
    await call(page, 'syncListNow', listId);
    expect(jiraServiceEdits).toHaveLength(1);
  } finally {
    jiraServicePosts = undefined;
    jiraServiceEdits = undefined;
    jiraServiceComments = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

for (const scopeType of ['card', 'swimlane']) {
  test(`independent Jira ${scopeType} Sync sends public replies only after its own opt-in`, async ({ boardPage: page, user, board }) => {
    const [listId] = board.listIds;
    const source = { type: 'jira', url: base, projectKey: 'DESK' };
    const sourceKey = syncSourceKey(source);
    let settingsKey;
    jiraServicePosts = [];
    jiraServiceEdits = [];
    jiraServiceComments = [{ id: '239', body: 'Existing reply', public: true }];
    try {
      await call(page, 'setListSyncSource', listId, { ...source, token: 'fixture', fields: ['title', 'comments'] });
      expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
      const { _id: cardId, swimlaneId } = db.findOne('cards', { listId, syncExternalId: 'DESK-1' });
      db.updateOne('lists', { _id: listId }, { $unset: { syncSource: '' } });
      const scopeId = scopeType === 'card' ? cardId : swimlaneId;
      const [initial] = await call(page, 'getScopedSyncSettings', scopeType, scopeId);
      settingsKey = initial.key;
      const save = (version, overrides = {}) => call(page, 'setScopedSyncSettings', scopeType, scopeId, listId, {
        key: settingsKey, version, fields: ['title', 'comments'], archiveCards: false, writeBack: true, ...overrides,
      });
      const run = async () => {
        const cardScope = scopeType === 'card';
        const result = await call(page, cardScope ? 'syncCardNow' : 'syncSwimlaneNow', scopeId);
        if (!cardScope) expect(result).toHaveLength(1);
        expect(cardScope ? result.error : result[0].error).toBeUndefined();
      };
      const insert = text => {
        const _id = db.uid('scoped-service-note');
        db.insertOne('card_comments', { _id, boardId: board.boardId, cardId, userId: user.id, text, createdAt: new Date() });
        return _id;
      };
      await save(initial.version, { sourceKey, token: 'scope-fixture' });
      const older = insert('Written before public opt-in');
      await run();
      expect(jiraServicePosts).toEqual([]);

      if (scopeType === 'card') {
        await navigateInApp(page, `/b/${board.boardId}/${board.slug}/${cardId}`);
        await page.locator('.js-open-card-details-menu:visible').first().click();
        await page.locator('.js-card-sync-settings').click();
      } else {
        await page.locator('.js-open-swimlane-menu:visible').first().click();
        await page.locator('.js-swimlane-sync-settings').click();
      }
      const form = page.locator('.js-scoped-sync-settings');
      const optIn = form.locator('[name="jiraServicePublicComments"]');
      await expect(optIn).not.toBeChecked();
      await optIn.check();
      await form.getByRole('button', { name: 'Save' }).click();
      await expect(page.locator('.js-pop-over')).toContainText('Saved.');
      const [saved] = await call(page, 'getScopedSyncSettings', scopeType, scopeId);
      expect(saved.jiraServicePublicComments).toBe(true);
      const newer = insert('New public reply from scoped Sync');
      const other = db.findOne('cards', { listId, syncExternalId: 'DESK-2' });
      const unverified = db.uid('scoped-service-note');
      db.insertOne('card_comments', { _id: unverified, boardId: board.boardId, cardId: other._id,
        userId: user.id, text: 'Request with unverified visibility', createdAt: new Date() });
      await run();
      await run();
      expect(jiraServicePosts).toEqual([{ body: 'New public reply from scoped Sync', public: true }]);
      expect(db.findOne('card_comments', { _id: older }).jiraSentCommentId).toBeUndefined();
      expect(db.findOne('card_comments', { _id: newer }).jiraSentCommentId).toBe('jira:240');
      expect(db.findOne('card_comments', { _id: unverified }).jiraSentCommentId).toBeUndefined();

      await save(saved.version, { fields: ['title'] });
      const whileDisabled = insert('Written while Comments was off');
      const [disabled] = await call(page, 'getScopedSyncSettings', scopeType, scopeId);
      expect(disabled.jiraServicePublicComments).toBeUndefined();
      await save(disabled.version, { jiraServicePublicComments: true });
      await run();
      expect(jiraServicePosts).toHaveLength(1);
      expect(db.findOne('card_comments', { _id: whileDisabled }).jiraSentCommentId).toBeUndefined();
    } finally {
      if (settingsKey) db.deleteMany('scopedSyncSettings', { _id: settingsKey });
      jiraServicePosts = undefined;
      jiraServiceEdits = undefined;
      jiraServiceComments = undefined;
      db.deleteMany('listSyncCredentials', { listId });
    }
  });
}

test('OpenProject List Sync mirrors verified attachments and preserves files on denied reads', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const fixture = { mount: '/openproject', files: [{ id: 17, name: 'Report.txt', contents: 'first version' }], downloads: 0 };
  openProjectAttachmentFixture = fixture;
  try {
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base + fixture.mount, projectKey: 'dates', token: 'fixture', fields: ['title', 'attachments'],
    });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, details: { files: 1 } });
    const card = db.findOne('cards', { listId, syncExternalId: '1' });
    const live = () => db.find('attachments', { 'meta.cardId': card._id, deletedAt: null });
    const [original] = live();
    expect(original.name).toBe('Report.txt');
    const localId = db.uid('local-attachment');
    db.insertOne('attachments', { _id: localId, name: 'Local.txt', meta: { cardId: card._id, boardId: board.boardId } });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ details: { files: 0 } });
    expect(fixture.downloads).toBe(1);

    fixture.files = [{ id: 17, name: 'Revised.txt', contents: 'a revised version' }];
    fixture.failDownload = true;
    const preview = (await call(page, 'previewCardListSync', card._id)).preview;
    expect(preview.items).toContainEqual(expect.objectContaining({ action: 'update', fields: ['attachments'] }));
    expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ details: { files: 0, failedFiles: 1 } });
    expect(live().map(file => file._id).sort()).toEqual([localId, original._id].sort());

    fixture.failDownload = false;
    fixture.staleDownload = true;
    expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ details: { files: 0, failedFiles: 1 } });
    expect(live().map(file => file._id).sort()).toEqual([localId, original._id].sort());

    expect((await call(page, 'scopedSyncRunReports', 'card', card._id))[0])
      .toMatchObject({ status: 'completed-with-warnings', attachmentFailures: 1 });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ details: { files: 0, failedFiles: 1 } });
    expect((await call(page, 'listSyncRunReports', listId))[0])
      .toMatchObject({ status: 'completed-with-warnings', attachmentFailures: 1 });
    await openSync(page, listId);
    await page.locator('.js-list-sync-reports').click();
    await page.locator('.list-sync-run-reports summary').first().click();
    await expect(page.locator('.sync-attachments-skipped').first()).toHaveText('Skipped — Attachments (1)');
    await page.evaluate(() => Popup.close());

    fixture.staleDownload = false;
    expect(await call(page, 'syncCardNow', card._id)).toMatchObject({ details: { files: 1 } });
    expect(live().map(file => file.name).sort()).toEqual(['Local.txt', 'Revised.txt']);
    fixture.unavailable = true;
    await call(page, 'syncListNow', listId);
    expect(live().map(file => file.name).sort()).toEqual(['Local.txt', 'Revised.txt']);
    const [report] = await call(page, 'listSyncRunReports', listId);
    expect(report.coverage.source.rows).toContainEqual({
      path: '/_embedded/elements/*/_embedded/attachments', target: 'attachments', reason: 'unmapped', count: 1,
    });

    fixture.unavailable = false;
    fixture.files = [];
    await call(page, 'syncListNow', listId);
    expect(live().map(file => file._id)).toEqual([localId]);

    fixture.files = Array.from({ length: 101 }, (_, index) => ({
      id: index + 1, name: `Batch ${index + 1}.txt`, contents: 'batch file',
    }));
    fixture.failDownload = true;
    const beforeBatch = fixture.downloads;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({
      details: { files: 0, failedFiles: 100, deferredFiles: 1 },
    });
    expect(fixture.downloads - beforeBatch).toBe(100);
    expect((await call(page, 'listSyncRunReports', listId))[0]).toMatchObject({
      status: 'completed-with-warnings', attachmentFailures: 100, attachmentDeferred: 1,
    });
    await openSync(page, listId);
    await page.locator('.js-list-sync-reports').click();
    await page.locator('.list-sync-run-reports summary').first().click();
    await expect(page.locator('.sync-attachments-pending').first()).toHaveText('Pending — Attachments (1)');
  } finally {
    openProjectAttachmentFixture = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync sends new comments once and checks the work package project', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const sentId = db.uid('op-send');
  const pendingId = db.uid('op-pending');
  openProjectActivities = [];
  openProjectCommentPosts = [];
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: 'dates',
      token: 'fixture', fields: ['title', 'comments'], writeBack: true });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const cardId = db.findOne('cards', { listId, syncExternalId: '1' })._id;
    const add = (_id, text) => db.insertOne('card_comments', { _id, cardId, boardId: board.boardId, text, createdAt: new Date() });
    add(sentId, 'Local **note**');
    moveOpenProjectCommentTarget = true;
    await call(page, 'syncListNow', listId);
    expect(openProjectCommentPosts).toEqual([]);
    moveOpenProjectCommentTarget = false;
    await call(page, 'syncListNow', listId);
    expect(openProjectCommentPosts).toEqual([{ comment: { raw: 'Local **note**' } }]);
    expect(db.find('card_comments', { cardId })).toEqual([expect.objectContaining({ _id: sentId,
      text: 'Local **note**', openProjectSentCommentId: '174' })]);
    failOpenProjectCommentPost = true;
    add(pendingId, 'Second note');
    await call(page, 'syncListNow', listId);
    await call(page, 'syncListNow', listId);
    expect(openProjectCommentPosts).toHaveLength(2);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('unconfirmed');
  } finally {
    openProjectActivities = undefined;
    moveOpenProjectCommentTarget = false;
    failOpenProjectCommentPost = false;
    db.deleteMany('card_comments', { _id: { $in: [sentId, pendingId] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync mirrors public comments and journal changes by activity ID', async ({ page, request, user, board }) => {
  const localCommentId = db.uid('local-note');
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'openproject', url: base, projectKey: 'dates', token: 'fixture', fields: ['title', 'comments'] };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await call(page, 'setListSyncSource', listId, config);
  await openSync(page, listId);
  await expect(page.locator('[data-field="comments"] .materialCheckBox')).toHaveClass(/is-checked/);
  try {
    openProjectActivities = [
      { id: 91, internal: false, comment: { raw: 'Public note' }, createdAt: '2026-11-01T12:00:00Z' },
      { id: 92, internal: true, comment: { raw: 'Internal note' } },
      { id: 93, details: [{ raw: 'Status changed' }] },
    ];
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, details: { comments: 2 } });
    const [report] = await call(page, 'listSyncRunReports', listId);
    const path = '/_embedded/elements/*/_embedded/activities';
    expect(report.coverage.source.rows).toEqual(expect.arrayContaining([
      expect.objectContaining({ path, reason: 'converted', count: 2 }),
      expect.objectContaining({ path, reason: 'excluded-item', count: 1 }),
    ]));
    expect(JSON.stringify(report)).not.toContain('Public note');
    const cardId = db.findOne('cards', { listId, syncExternalId: '1' })._id;
    const comments = () => db.find('card_comments', { cardId });
    expect(comments()).toHaveLength(2);
    const original = comments().find(comment => comment.syncCommentId === '91');
    expect(original).toMatchObject({ syncCommentId: '91', text: 'Public note' });
    expect(comments().find(comment => comment.syncCommentId === '93')).toMatchObject({
      text: '**OpenProject activity**\n\nStatus changed', openProjectActivityDetailLengths: [14],
      openProjectJournal: { id: '93', details: ['Status changed'] },
    });
    await page.evaluate(() => Popup.close());
    await navigateInApp(page, `/b/${board.boardId}/${board.slug}/${cardId}`);
    await expect(page.locator('.openproject-journal li')).toContainText('Status changed');
    const exported = await request.get(`/api/boards/${board.boardId}/export/openproject?authToken=${encodeURIComponent(user.token)}`);
    expect(exported.status()).toBe(200);
    const { _embedded: { elements } } = await exported.json();
    expect(elements.flatMap(item => item._embedded?.activities || [])).toContainEqual(expect.objectContaining({
      _type: 'Activity', details: [{ format: 'custom', raw: 'Status changed' }],
    }));
    openProjectActivities[0].comment.raw = 'Edited note';
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ details: { comments: 1 } });
    expect(comments()).toHaveLength(2);
    expect(comments().find(comment => comment.syncCommentId === '91')).toMatchObject({ _id: original._id, text: 'Edited note' });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ details: { comments: 0 } });
    const activities = openProjectActivities;
    openProjectActivities = null;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ error: expect.stringContaining('HTTP 403') });
    expect(comments().find(comment => comment.syncCommentId === '91')).toMatchObject({ _id: original._id, text: 'Edited note' });
    db.insertOne('card_comments', { _id: localCommentId, cardId, boardId: board.boardId, text: 'Local note' });
    openProjectActivities = activities;
    openProjectActivities[0].internal = true;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ details: { comments: 1 } });
    expect(comments().map(comment => comment.text)).toEqual(expect.arrayContaining(['Local note', '**OpenProject activity**\n\nStatus changed']));
    expect(comments()).toHaveLength(2);
  } finally {
    db.deleteOne('card_comments', { _id: localCommentId });
    openProjectActivities = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync mirrors dependencies and subtasks and preserves local links', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const findCard = id => db.findOne('cards', { listId, syncExternalId: id });
  const config = { type: 'openproject', url: base, projectKey: 'relations', token: 'fixture',
    fields: ['title', 'dependencies', 'subtasks'] };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  await call(page, 'setListSyncSource', listId, config);
  await openSync(page, listId);
  await expect(page.locator('[data-field="dependencies"] .materialCheckBox')).toHaveClass(/is-checked/);
  await expect(page.locator('[data-field="subtasks"] .materialCheckBox')).toHaveClass(/is-checked/);
  let importedBoardId;
  try {
    openProjectRelations = [{ id: 5, type: 'blocks',
      _links: { from: { href: '/api/v3/work_packages/1' }, to: { href: '/api/v3/work_packages/2' } } }];
    const result = await call(page, 'apiImportProjects', 'openproject', { url: base, token: 'fixture' },
      ['927'], ['dependencies', 'dates'], 'me');
    importedBoardId = result[0]?.boardId;
    expect(result).toEqual([{ id: '927', ok: true, boardId: expect.any(String) }]);
    const importedSource = db.findOne('cards', { boardId: importedBoardId, title: 'Work package 1' });
    const importedTarget = db.findOne('cards', { boardId: importedBoardId, title: 'Work package 2' });
    expect(importedSource.cardDependencies).toMatchObject([{ cardId: importedTarget._id, type: 'blocks' }]);
    expect(db.find('timeEntries', { cardId: importedSource._id })).toMatchObject([
      { hours: 1.5, date: '2028-02-29', note: 'Imported hours' },
    ]);
    expect(db.findOne('recoveryEvents', { boardIds: importedBoardId }).detail).toContain('ongoing OpenProject time entry was skipped');
    openProjectParent = '/api/v3/work_packages/1';
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2, dependenciesUpdated: 1, subtasksUpdated: 1 });
    const source = findCard('1');
    const target = findCard('2');
    expect(source.cardDependencies).toMatchObject([{ cardId: target._id, type: 'blocks' }]);
    expect(target.cardDependencies || []).toEqual([]);
    expect(target.parentIds).toEqual([source._id]);
    const localEdge = { cardId: target._id, type: 'related-to', color: '#eb144c', icon: 'link' };
    db.updateOne('cards', { _id: source._id }, { $push: { cardDependencies: localEdge } });
    openProjectRelations = [];
    openProjectParent = undefined;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ dependenciesUpdated: 1, subtasksUpdated: 0 });
    expect(findCard('2').parentIds).toEqual([source._id]);
    openProjectParent = null;
    expect(await call(page, 'previewSwimlaneListSync', target.swimlaneId)).toMatchObject([
      { canApply: true, preview: { updated: 1, items: [{ externalId: '2', fields: ['subtasks'] }] } },
    ]);
    expect(await call(page, 'syncSwimlaneNow', target.swimlaneId)).toMatchObject([
      { updated: 1, dependenciesUpdated: 0, subtasksUpdated: 1 },
    ]);
    expect(findCard('2').parentIds).toEqual([]);
    expect(findCard('1').cardDependencies).toEqual([localEdge]);
  } finally {
    if (importedBoardId) {
      db.deleteMany('timeEntries', { boardId: importedBoardId });
      db.deleteMany('recoveryEvents', { boardIds: importedBoardId });
      db.cleanup({ boardIds: [importedBoardId] });
    }
    openProjectRelations = [];
    openProjectParent = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

for (const disposition of ['moved', 'detached']) test(`Sync popup creates a durable replacement while keeping ${disposition} local work intact`, async ({ page, user, board }) => {
  const lists = db.find('lists', { boardId: board.boardId });
  const listId = lists[0]._id;
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'ONE', token: 'replacement-test-token' });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    db.updateOne('cards', { _id: card._id }, disposition === 'moved'
      ? { $set: { listId: lists[1]._id, title: 'Private moved work' } }
      : { $set: { title: 'Private moved work' }, $unset: { syncExternalId: '', syncSourceType: '', syncSourceKey: '', syncLastSource: '' } });
    const original = db.findOne('cards', { _id: card._id });
    await openSync(page, listId);
    await page.locator('.js-list-sync-now').click();
    const conflict = page.locator('.list-sync-conflict').first();
    await expect(conflict).toContainText('[SAME-1] ONE issue');
    await expect(conflict).not.toContainText('Private moved work');
    const preview = await call(page, 'syncListNow', listId);
    const row = preview.conflicts[0];
    const stale = { cardId: row.cardId, field: 'creation', choice: 'replace', fingerprint: row.fingerprint };
    emptyProjects.add('ONE');
    expect(await call(page, 'resolveListSyncConflict', listId, stale)).toHaveProperty('error');
    expect(db.find('listSyncTargets', { listId })).toHaveLength(0);
    emptyProjects.delete('ONE');
    await conflict.locator('[data-choice="replace"]').click();
    await expect.poll(() => db.find('cards', { listId, syncExternalId: 'SAME-1' }).length).toBe(1);
    const replacement = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    expect(replacement._id).toMatch(/^sync-replacement-[a-f0-9]{64}$/);
    expect(replacement._id).not.toBe(card._id);
    expect(db.findOne('cards', { _id: card._id })).toEqual(original);
    const decision = db.findOne('listSyncTargets', { listId });
    expect(decision.targetId).toBe(replacement._id);
    for (const [method, args] of [
      ['/listSyncTargets/insert', [{ ...decision, _id: `forged-${listId}` }]],
      ['/listSyncTargets/update', [{ _id: decision._id }, { $set: { targetId: 'forged' } }]],
      ['/listSyncTargets/remove', [{ _id: decision._id }]],
    ]) {
      const refused = await page.evaluate(async ({ method, args }) => {
        try { await Meteor.callAsync(method, ...args); return false; } catch (error) { return true; }
      }, { method, args });
      expect(refused).toBe(true);
    }
    expect(db.findOne('listSyncTargets', { listId })).toEqual(decision);
    await expect(page.locator('.js-list-sync-now')).toBeEnabled();
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0 });
    expect(await call(page, 'resolveListSyncConflict', listId, stale)).toHaveProperty('error');
    expect(db.find('cards', { listId, syncExternalId: 'SAME-1' })).toHaveLength(1);
    expect(db.findOne('cards', { _id: card._id })).toEqual(original);
  } finally {
    emptyProjects.delete('ONE');
    db.deleteMany('listSyncTargets', { listId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Sync preview reports saved changes and omitted fields without changing cards or status', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'jira', url: base, projectKey: 'PREVIEW', token: 'preview-private-token' };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, config);
    const originalCards = db.find('cards', { boardId: board.boardId });
    const originalList = db.findOne('lists', { _id: listId });
    expect(db.find('listSyncRunReports', { listId })).toHaveLength(0);
    await openSync(page, listId);
    await page.locator('.js-list-sync-preview').click();
    const preview = page.locator('.list-sync-preview');
    await expect(preview).toContainText('Create cards: 1');
    await expect(preview).toContainText('<script>source title</script>');
    await expect(preview.locator('script')).toHaveCount(0);
    await expect(preview).toContainText('Spent time (hours): 1');
    await expect(preview).toContainText('Labels: 1');
    await expect(preview).not.toContainText('private-label');
    await expect(preview).not.toContainText('preview-private-token');
    const sourceCoverage = preview.locator('.list-sync-source-coverage');
    await expect(sourceCoverage).toContainText('/issues/*/fields/attachment: 1');
    await expect(sourceCoverage).toContainText('/issues/*/fields/customfield_12345: 1');
    await expect(sourceCoverage).toContainText('<script>extension<~1script>');
    await expect(sourceCoverage.locator('script')).toHaveCount(0);
    await expect(sourceCoverage).not.toContainText('private-attachment-name');
    await expect(sourceCoverage).not.toContainText('private-custom-value');
    await expect(sourceCoverage).not.toContainText('private-unknown-value');
    expect(db.find('cards', { boardId: board.boardId })).toEqual(originalCards);
    expect(db.findOne('lists', { _id: listId })).toEqual(originalList);
    await page.locator('.js-list-sync-project-key').fill('UNSAVED');
    await expect(preview).toHaveCount(0);
    await page.locator('.js-list-sync-preview').click();
    await expect(preview).toContainText('Based on saved settings');
    await expect(preview).toContainText('Create cards: 1');
    expect(requests.at(-1).project).toBe('PREVIEW');
    expect(db.find('listSyncRunReports', { listId })).toHaveLength(0);
    await page.locator('.js-list-sync-now').click();
    await expect.poll(() => db.find('cards', { listId, syncExternalId: 'SAME-1' }).length).toBe(1);
    await expect(page.locator('.js-list-sync-preview')).toBeEnabled();
    const reports = await call(page, 'listSyncRunReports', listId);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ status: 'completed-with-warnings', created: 1 });
    expect(JSON.stringify(reports)).not.toMatch(/private-attachment-name|preview-private-token|private-custom-value/);
    await page.locator('.js-list-sync-reports').click();
    const history = page.locator('.list-sync-run-reports');
    await expect(history).toContainText('Completed with omitted or converted fields');
    await history.locator('summary').click();
    await expect(history).toContainText('/issues/*/fields/attachment');
    await expect(history.locator('script')).toHaveCount(0);
    await expect(history).not.toContainText('private-attachment-name');
    const settled = db.findOne('lists', { _id: listId });
    const cards = db.find('cards', { listId });
    expect(cards.find(card => card.syncExternalId === 'SAME-1').syncLastSource.description).toBe('');
    await page.locator('.js-list-sync-preview').click();
    await expect(preview).toContainText('Update cards: 0');
    expect(db.find('cards', { listId })).toEqual(cards);
    expect(db.findOne('lists', { _id: listId })).toEqual(settled);
    emptyProjects.add('PREVIEW');
    await page.locator('.js-list-sync-preview').click();
    await expect(preview).toContainText('Archive cards: 1');
    expect(db.findOne('cards', { listId, syncExternalId: 'SAME-1' }).archived).not.toBe(true);
    emptyProjects.delete('PREVIEW');
    db.updateOne('cards', { listId, syncExternalId: 'SAME-1' }, { $set: { title: 'Local', 'syncLastSource.title': 'Original' } });
    const conflictCard = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    await page.locator('.js-list-sync-preview').click();
    await expect(preview).toContainText('Resolve the conflicts below');
    await expect(page.locator('.list-sync-conflict')).toContainText('Local');
    expect(db.findOne('cards', { _id: conflictCard._id })).toEqual(conflictCard);
    expect(db.findOne('lists', { _id: listId })).toEqual(settled);
    await page.locator('.js-resolve-sync-conflict[data-choice="source"]').click();
    await expect(page.locator('.pop-over .list-sync-now-success')).toBeVisible();
    await page.locator('.js-list-sync-preview').click();
    await expect(preview).toContainText('Update cards: 0');
    expect(db.findOne('cards', { _id: conflictCard._id }).syncLastSource.description).toBe('');
  } finally { emptyProjects.delete('PREVIEW'); db.deleteMany('listSyncCredentials', { listId }); }
});

test('Sync popup resolves text conflicts, rejects stale previews and preserves local choices on retry', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'ONE', token: 'conflict-test-token' });
    await call(page, 'syncListNow', listId);
    const card = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    const edit = title => db.updateOne('cards', { _id: card._id }, { $set: { title, 'syncLastSource.title': 'Original' } });
    edit('Local title <script>not executable</script>');
    await openSync(page, listId);
    await page.locator('.js-list-sync-now').click();
    const conflict = page.locator('.list-sync-conflict').first();
    await expect(conflict).toContainText('Local title <script>not executable</script>');
    await expect(conflict).toContainText('ONE issue');
    await expect(conflict.locator('script')).toHaveCount(0);
    await conflict.locator('[data-choice="local"]').click();
    await expect(page.locator('.pop-over .list-sync-now-success')).toBeVisible();
    expect(db.findOne('cards', { _id: card._id }).title).toBe('Local title <script>not executable</script>');
    expect(db.findOne('cards', { _id: card._id }).syncLastSource.title).toBe(card.title);
    expect((await call(page, 'syncListNow', listId)).conflicts).toBeUndefined();

    edit('Second local title');
    await page.locator('.js-list-sync-now').click();
    await expect(conflict).toContainText('Second local title');
    // New local work invalidates a previously displayed choice.
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Newer local title' } });
    await conflict.locator('[data-choice="source"]').click();
    await expect(page.locator('.pop-over .list-sync-now-error')).toContainText('conflict changed');
    expect(db.findOne('cards', { _id: card._id }).title).toBe('Newer local title');
    await page.locator('.js-list-sync-now').click();
    await expect(conflict).toContainText('Newer local title');
    await conflict.locator('[data-choice="source"]').click();
    await expect(page.locator('.pop-over .list-sync-now-success')).toBeVisible();
    expect(db.findOne('cards', { _id: card._id }).title).toBe(card.title);

    edit('Private local title');
    const preview = (await call(page, 'syncListNow', listId)).conflicts[0];
    const resolution = { cardId: preview.cardId, field: preview.field, fingerprint: preview.fingerprint, choice: 'source' };
    const members = db.findOne('boards', { _id: board.boardId }).members;
    try {
      db.updateOne('boards', { _id: board.boardId }, { $set: { members: members.map(member => member.userId === user.id
        ? { ...member, isAdmin: false, isNormalAssignedOnly: true } : member) } });
      const restricted = await call(page, 'syncListNow', listId);
      expect(restricted).toMatchObject({ reviewOnly: true, conflicts: [] });
      const denied = await page.evaluate(async ({ id, resolution }) => {
        try { return (await Meteor.callAsync('resolveListSyncConflict', id, resolution)).error; }
        catch (error) { return error.error; }
      }, { id: listId, resolution });
      expect(denied).toContain('conflict changed');
      expect(db.findOne('cards', { _id: card._id }).title).toBe('Private local title');
    } finally { db.updateOne('boards', { _id: board.boardId }, { $set: { members } }); }
  } finally { db.deleteMany('listSyncCredentials', { listId }); }
});

test('duplicate mappings become local cards without content loss and stale groups cannot be repaired blindly', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'ONE', token: 'duplicate-test-token' });
    await call(page, 'syncListNow', listId);
    const primary = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    const duplicateId = `zz-${primary._id}`;
    db.insertOne('cards', { ...primary, _id: duplicateId, title: 'Duplicate local title',
      description: 'Keep this local description', assignees: [user.id] });
    const before = db.findOne('cards', { _id: duplicateId });
    const preview = (await call(page, 'syncListNow', listId)).conflicts[0];
    expect(preview).toMatchObject({ duplicate: true, cardId: duplicateId });
    await openSync(page, listId);
    await page.locator('.js-list-sync-now').click();
    const row = page.locator('.list-sync-conflict').first();
    await expect(row).toContainText('Duplicate local title');
    await expect(row).toContainText(primary.title);
    db.updateOne('cards', { _id: primary._id }, { $set: { title: 'Changed retained title' } });
    await row.locator('[data-choice="detach"]').click();
    await expect(page.locator('.pop-over .list-sync-now-error')).toContainText('conflict changed');
    expect(db.findOne('cards', { _id: duplicateId }).syncExternalId).toBe('SAME-1');
    await page.locator('.js-list-sync-now').click();
    await expect(row).toContainText('Changed retained title');
    await row.locator('[data-choice="detach"]').click();
    await expect(page.locator('.pop-over .list-sync-now-success')).toBeVisible();
    const after = db.findOne('cards', { _id: duplicateId });
    for (const key of ['syncExternalId', 'syncSourceType', 'syncSourceKey', 'syncLastSource']) expect(after[key]).toBeUndefined();
    for (const key of ['title', 'description', 'assignees', 'boardId', 'listId', 'swimlaneId', 'archived']) expect(after[key]).toEqual(before[key]);
    expect(db.find('cards', { listId, syncExternalId: 'SAME-1' }).map(card => card._id)).toEqual([primary._id]);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0, archived: 0 });
    expect(db.findOne('cards', { _id: duplicateId }).description).toBe(before.description);
  } finally { db.deleteMany('listSyncCredentials', { listId }); }
});

for (const restricted of [false, true]) test(`archive conflict keeps the parent local and leaves subtasks intact (${restricted ? 'assigned-only' : 'unrestricted'})`, async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const members = db.findOne('boards', { _id: board.boardId }).members;
  const projectKey = restricted ? 'ARCHIVE_SCOPED' : 'ARCHIVE_ALL';
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey, token: 'archive-test-token' });
    await call(page, 'syncListNow', listId);
    const parent = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    db.updateOne('cards', { _id: parent._id }, { $set: { assignees: [user.id] } });
    const child = { ...parent, _id: `child-${parent._id}`, parentId: parent._id,
      title: 'Private subcard title', description: 'Private subcard text', assignees: [] };
    for (const key of ['syncExternalId', 'syncSourceType', 'syncSourceKey', 'syncLastSource']) delete child[key];
    db.insertOne('cards', child);
    const childBefore = db.findOne('cards', { _id: child._id });
    if (restricted) db.updateOne('boards', { _id: board.boardId }, { $set: { members: members.map(member => member.userId === user.id
      ? { ...member, isAdmin: false, isNormalAssignedOnly: true } : member) } });
    emptyProjects.add(projectKey);
    const preview = await call(page, 'syncListNow', listId);
    expect(preview.conflicts[0]).toMatchObject({ archive: true, cardId: parent._id });
    expect(JSON.stringify(preview)).not.toContain(child._id);
    expect(JSON.stringify(preview)).not.toContain('Private subcard');
    await openSync(page, listId);
    await page.locator('.js-list-sync-now').click();
    await expect(page.locator('.list-sync-conflict')).toContainText('Archive blocked by active subcards');
    // The upstream item returned after the displayed preview: detaching must
    // not silently use an outdated source-absence decision.
    emptyProjects.delete(projectKey);
    await page.locator('.js-resolve-sync-conflict[data-choice="detach"]').click();
    await expect(page.locator('.pop-over .list-sync-now-error')).toContainText('conflict changed');
    expect(db.findOne('cards', { _id: parent._id }).syncExternalId).toBe('SAME-1');
    emptyProjects.add(projectKey);
    await page.locator('.js-list-sync-now').click();
    await expect(page.locator('.list-sync-conflict')).toContainText('Archive blocked by active subcards');
    await page.locator('.js-resolve-sync-conflict[data-choice="detach"]').click();
    await expect(page.locator('.pop-over .list-sync-now-success')).toBeVisible();
    const after = db.findOne('cards', { _id: parent._id });
    expect(after.title).toBe(parent.title); expect(after.archived).toBe(false);
    expect(after.assignees).toEqual([user.id]);
    expect(after.syncExternalId).toBeUndefined(); expect(after.syncLastSource).toBeUndefined();
    expect(db.findOne('cards', { _id: child._id })).toEqual(childBefore);
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(db.findOne('cards', { _id: parent._id }).archived).toBe(false);
    expect(db.findOne('cards', { _id: child._id })).toEqual(childBefore);
  } finally {
    emptyProjects.delete(projectKey);
    db.updateOne('boards', { _id: board.boardId }, { $set: { members } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('assigned-only writers resolve their own conflicts without reading or changing other Sync cards', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const members = db.findOne('boards', { _id: board.boardId }).members;
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, { type: 'jira', url: base, projectKey: 'SCOPED', token: 'scoped-test-token' });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const own = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    const hidden = db.findOne('cards', { listId, syncExternalId: 'SAME-2' });
    db.updateOne('cards', { _id: own._id }, { $set: { assignees: [user.id], title: 'My local choice', 'syncLastSource.title': 'Original' } });
    db.updateOne('cards', { _id: hidden._id }, { $set: { assignees: [], title: 'Hidden local title', 'syncLastSource.title': 'Original' } });
    const hiddenBefore = db.findOne('cards', { _id: hidden._id });
    const sourceBefore = db.findOne('lists', { _id: listId }).syncSource;
    db.updateOne('boards', { _id: board.boardId }, { $set: { members: members.map(member => member.userId === user.id
      ? { ...member, isAdmin: false, isNormalAssignedOnly: true } : member) } });
    const fetchCount = requests.length;
    const forbiddenPreview = await call(page, 'previewListSync', listId);
    expect(forbiddenPreview.error).toContain('Full-list write access');
    expect(JSON.stringify(forbiddenPreview)).not.toMatch(/Hidden|SAME-2/);
    expect(requests).toHaveLength(fetchCount);
    const reportDenied = await page.evaluate(async listId => {
      try { await Meteor.callAsync('listSyncRunReports', listId); return 'allowed'; }
      catch (error) { return error.error; }
    }, listId);
    expect(reportDenied).toBe('not-authorized');
    const review = await call(page, 'syncListNow', listId);
    expect(review.reviewOnly).toBe(true); expect(review.conflicts).toHaveLength(1);
    expect(review.conflicts[0].cardId).toBe(own._id);
    expect(JSON.stringify(review)).not.toMatch(/Hidden|SAME-2/);
    await openSync(page, listId);
    await page.locator('.js-list-sync-now').click();
    await expect(page.locator('.list-sync-conflict')).toHaveCount(1);
    await page.locator('.js-resolve-sync-conflict[data-choice="local"]').click();
    await expect(page.locator('.pop-over .list-sync-now-success')).toContainText('Full-list Sync was not run');
    expect(db.findOne('cards', { _id: own._id }).title).toBe('My local choice');
    expect(db.findOne('cards', { _id: hidden._id })).toEqual(hiddenBefore);
    expect(db.findOne('lists', { _id: listId }).syncSource).toEqual(sourceBefore);

    db.updateOne('cards', { _id: own._id }, { $set: { 'syncLastSource.title': 'Original' } });
    const preview = (await call(page, 'syncListNow', listId)).conflicts[0];
    db.updateOne('cards', { _id: own._id }, { $set: { assignees: [] } });
    const stale = await call(page, 'resolveListSyncConflict', listId, {
      cardId: own._id, field: preview.field, fingerprint: preview.fingerprint, choice: 'source',
    });
    expect(stale.error).toContain('conflict changed');
    expect(db.findOne('cards', { _id: own._id }).title).toBe('My local choice');
    expect((await call(page, 'syncListNow', listId)).conflicts).toEqual([]);
    expect(db.findOne('cards', { _id: hidden._id })).toEqual(hiddenBefore);
  } finally {
    db.updateOne('boards', { _id: board.boardId }, { $set: { members } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('expired Sync worker stops before reconciling after a settings save reclaims its lease', async ({ page, browser, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'jira', url: base, projectKey: 'CONCURRENT', token: 'old-test-token' };
  const secondContext = await browser.newContext();
  const second = await secondContext.newPage();
  try {
    await loginWithToken(page, user.id, user.token);
    // Its own resume token: two contexts sharing one would both be logged out
    // if either ended its session (tests/e2eSessionTokens.test.cjs).
    await loginWithToken(second, user.id, db.addResumeToken(user.id));
    await call(page, 'setListSyncSource', listId, config);
    const running = call(page, 'syncListNow', listId);
    await expect.poll(() => heldResponses.length).toBe(1);
    db.updateOne('listSyncLeases', { _id: listId }, { $set: { expiresAt: new Date(0) } });
    const replacement = { ...config, projectKey: 'TWO', token: 'replacement-test-token' };
    expect(await call(second, 'setListSyncSource', listId, replacement)).toEqual({ ok: true });
    heldResponses.splice(0).forEach(send => send());
    expect((await running).error).toContain('reservation expired');
    expect(db.find('cards', { listId, syncExternalId: 'SAME-1' })).toHaveLength(0);
    expect(db.findOne('lists', { _id: listId }).syncSource).toMatchObject({ projectKey: 'TWO' });
    expect(db.findOne('lists', { _id: listId }).syncSource.lastSyncError).toBeUndefined();
    expect(db.findOne('listSyncCredentials', { listId }).sourceKey).toBe(syncSourceKey(replacement));
    expect(await call(second, 'syncListNow', listId)).toMatchObject({ created: 1 });
  } finally {
    heldResponses.splice(0).forEach(send => send());
    await secondContext.close();
    db.deleteMany('listSyncCredentials', { listId });
    db.deleteMany('listSyncLeases', { _id: listId });
  }
});

test('switching projects isolates overlapping IDs, archives and credentials through the popup', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'jira', url: base, projectKey: 'ONE', enabled: true, token: 'one-test-token' };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, config);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, archived: 0 });
    const first = db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    expect(first.syncSourceKey).toBe(syncSourceKey(config));
    await openSync(page, listId);
    await page.locator('.js-list-sync-project-key').fill('TWO');
    await page.locator('.js-list-sync-save').click();
    await expect.poll(() => db.findOne('lists', { _id: listId }).syncSource.projectKey).toBe('TWO');
    expect(await call(page, 'hasListSyncCredential', listId)).toBe(false);
    const count = requests.length;
    await page.locator('.js-list-sync-now').click();
    await expect(page.locator('.pop-over .list-sync-now-error')).toContainText('credential for this server and project');
    expect(requests).toHaveLength(count);
    await page.locator('.js-list-sync-token').fill('two-test-token');
    await page.locator('.js-list-sync-save').click();
    await expect.poll(() => call(page, 'hasListSyncCredential', listId)).toBe(true);
    await page.locator('.js-list-sync-now').click();
    await expect.poll(() => db.find('cards', { listId, syncExternalId: 'SAME-1' }).length).toBe(2);
    expect(db.findOne('cards', { _id: first._id }).title).toBe(first.title);
    expect(db.findOne('cards', { _id: first._id }).archived).toBe(false);
    expect(requests.at(-1).auth).toBe('Bearer two-test-token');
    emptyProjects.add('TWO');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0, archived: 1 });
    expect(db.findOne('cards', { _id: first._id }).archived).toBe(false);
    emptyProjects.delete('TWO');
    await call(page, 'setListSyncSource', listId, { ...config, projectKey: 'EMPTY', token: 'empty-test-token' });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0, archived: 0 });
    expect(db.find('cards', { listId, syncExternalId: 'SAME-1', archived: false })).toHaveLength(1);
    await call(page, 'setListSyncSource', listId, null);
    await call(page, 'setListSyncSource', listId, config);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0, archived: 0 });
    expect(db.find('cards', { listId, syncExternalId: 'SAME-1' })).toHaveLength(2);
  } finally { db.deleteMany('listSyncCredentials', { listId }); }
});

test('saving a legacy source binds its cards and credential before a source switch or clear', async ({ page, user, board }) => {
  const card = db.find('cards', { boardId: board.boardId })[0];
  const config = { type: 'jira', url: base, projectKey: 'ONE', enabled: false };
  db.updateOne('lists', { _id: card.listId }, { $set: { syncSource: config } });
  db.updateOne('cards', { _id: card._id }, { $set: { syncSourceType: 'jira', syncExternalId: 'SAME-1' } });
  db.insertOne('listSyncCredentials', { _id: `sync-${card.listId}`, listId: card.listId, token: 'legacy-test-token' });
  await loginWithToken(page, user.id, user.token);
  try {
    await call(page, 'setListSyncSource', card.listId, { ...config, fields: ['title'] });
    expect(db.findOne('cards', { _id: card._id }).syncSourceKey).toBe(syncSourceKey(config));
    expect(await call(page, 'hasListSyncCredential', card.listId)).toBe(true);
    await call(page, 'setListSyncSource', card.listId, null);
    expect(db.findOne('cards', { _id: card._id }).syncSourceKey).toBe(syncSourceKey(config));
    await call(page, 'setListSyncSource', card.listId, { ...config, projectKey: 'TWO' });
    expect(await call(page, 'hasListSyncCredential', card.listId)).toBe(false);
    expect(db.findOne('cards', { _id: card._id }).title).toBe(card.title);
  } finally { db.deleteMany('listSyncCredentials', { listId: card.listId }); }
});

test('only the committed credential version is used and clearing cannot adopt an unfinished save', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'jira', url: base, projectKey: 'ONE', token: 'committed-test-token' };
  await loginWithToken(page, user.id, user.token);
  try {
    await call(page, 'setListSyncSource', listId, config);
    const saved = db.findOne('lists', { _id: listId });
    expect(saved.syncRevision).toBeTruthy();
    expect(JSON.stringify(saved)).not.toContain(config.token);
    db.insertOne('listSyncCredentials', { _id: `staged-${listId}`, configurationId: `staged-${listId}`,
      listId, sourceKey: syncSourceKey(config), token: 'unfinished-test-token' });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(requests.at(-1).auth).toBe('Bearer committed-test-token');
    await call(page, 'setListSyncSource', listId, null);
    expect(await call(page, 'hasListSyncCredential', listId)).toBe(false);
    expect(db.findOne('listSyncCredentials', { _id: saved.syncRevision })).toBeNull();
    await call(page, 'setListSyncSource', listId, { ...config, token: null });
    expect(await call(page, 'hasListSyncCredential', listId)).toBe(false);
    const count = requests.length;
    expect((await call(page, 'syncListNow', listId)).error).toContain('credential for this server and project');
    expect(requests).toHaveLength(count);
  } finally { db.deleteMany('listSyncCredentials', { listId }); }
});

test('recreated lists get fresh credential lifetimes and orphan cleanup preserves the new token', async ({ page, user, board }) => {
  const { MongoClient } = require('mongodb');
  const client = new MongoClient(process.env.WEKAN_MONGO_URL || 'mongodb://127.0.0.1:3001/meteor');
  await client.connect();
  const database = client.db();
  const listId = `lifetime-${board.boardId}`;
  const config = { type: 'jira', url: base, projectKey: 'ONE', token: 'lifetime-test-token' };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  const insert = extra => call(page, '/lists/insert', { _id: listId, boardId: board.boardId,
    title: 'Lifetime test', sort: 10, syncCredentialIncarnation: 'copied-lifetime', ...extra });
  try {
    await insert({});
    const initial = db.findOne('lists', { _id: listId });
    expect(initial.syncCredentialIncarnation).toBeTruthy();
    expect(initial.syncCredentialIncarnation).not.toBe('copied-lifetime');
    await call(page, 'setListSyncSource', listId, config);
    const saved = db.findOne('lists', { _id: listId });
    expect(db.findOne('listSyncCredentials', { _id: saved.syncRevision }).incarnation).toBe(initial.syncCredentialIncarnation);
    expect(await call(page, 'hasListSyncCredential', listId)).toBe(true);
    await database.collection('lists').deleteOne({ _id: listId });
    await insert({ syncRevision: saved.syncRevision, syncSource: saved.syncSource });
    const recreated = db.findOne('lists', { _id: listId });
    expect(recreated.syncCredentialIncarnation).not.toBe(initial.syncCredentialIncarnation);
    expect(await call(page, 'hasListSyncCredential', listId)).toBe(false);
    await openSync(page, listId);
    await page.locator('.js-list-sync-now').click();
    await expect(page.locator('.pop-over .list-sync-now-error')).toContainText('credential for this server and project');
    const denied = await page.evaluate(async id => {
      try { await Meteor.callAsync('/lists/update', { _id: id }, { $unset: { syncCredentialIncarnation: '' } }); return false; }
      catch (_) { return true; }
    }, listId);
    expect(denied).toBe(true);
    await call(page, 'setListSyncSource', listId, config);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const adapter = collection => ({
      findOneAsync: selector => collection.findOne(selector),
      find: (selector, options) => ({ fetchAsync: () => collection.find(selector,
        { projection: options.fields }).sort(options.sort).limit(options.limit).toArray() }),
      updateAsync: async (selector, change) => (await collection.updateOne(selector, change)).matchedCount,
      removeAsync: async selector => (await collection.deleteMany(selector)).deletedCount,
    });
    const sweep = () => sweepSyncCredentials({ lists: adapter(database.collection('lists')),
      credentials: adapter(database.collection('listSyncCredentials')),
      cursor: database.collection('listSyncCredentials').find({ listId },
        { projection: { _id: 1, listId: 1, incarnation: 1, configurationId: 1 } }).sort({ listId: 1 }) });
    await sweep();
    expect(db.find('listSyncCredentials', { listId })).toHaveLength(1);
    expect(await call(page, 'hasListSyncCredential', listId)).toBe(true);
    await database.collection('lists').deleteOne({ _id: listId });
    expect((await sweep()).orphaned).toBe(1);
    expect(db.find('listSyncCredentials', { listId })).toHaveLength(0);
  } finally {
    await client.close();
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('saving Sync settings repairs damaged counters and retains the selected credential', async ({ page, user, board }) => {
  const { MongoClient } = require('mongodb');
  const client = new MongoClient(process.env.WEKAN_MONGO_URL || 'mongodb://127.0.0.1:3001/meteor');
  await client.connect();
  const database = client.db();
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'jira', url: base, projectKey: 'ONE', token: 'repair-generation-token' };
  await loginWithToken(page, user.id, user.token);
  await openBoard(page, board.boardId, board.slug);
  try {
    await call(page, 'setListSyncSource', listId, config);
    for (const generation of [null, 'damaged', Number.MAX_SAFE_INTEGER]) {
      const previous = db.findOne('lists', { _id: listId });
      await database.collection('lists').updateOne({ _id: listId }, { $set: { syncCredentialGeneration: generation } });
      await openSync(page, listId);
      await page.locator('.js-list-sync-save').click();
      await expect.poll(() => db.findOne('lists', { _id: listId }).syncCredentialGeneration).toBe(0);
      const saved = db.findOne('lists', { _id: listId });
      expect(saved.syncRevision).not.toBe(previous.syncRevision);
      expect(saved.syncCredentialFence).toBeTruthy();
      expect(saved.syncCredentialFence).not.toBe(previous.syncCredentialFence);
      expect(await call(page, 'hasListSyncCredential', listId)).toBe(true);
      expect(db.findOne('listSyncCredentials', { _id: saved.syncRevision }).token).toBe(config.token);
    }
    const before = db.findOne('lists', { _id: listId });
    const refused = await page.evaluate(async id => {
      try { await Meteor.callAsync('/lists/update', { _id: id }, { $set: { syncCredentialFence: 'forged' } }); return false; }
      catch (_) { return true; }
    }, listId);
    expect(refused).toBe(true);
    expect(db.findOne('lists', { _id: listId }).syncCredentialFence).toBe(before.syncCredentialFence);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
  } finally { await client.close(); db.deleteMany('listSyncCredentials', { listId }); }
});

test('credential cleanup keeps the selected token usable and later settings saves use the new generation', async ({ page, user, board }) => {
  const { MongoClient } = require('mongodb');
  const client = new MongoClient(process.env.WEKAN_MONGO_URL || 'mongodb://127.0.0.1:3001/meteor');
  await client.connect();
  const database = client.db();
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  const config = { type: 'jira', url: base, projectKey: 'ONE', token: 'cleanup-selected-token' };
  await loginWithToken(page, user.id, user.token);
  try {
    await call(page, 'setListSyncSource', listId, config);
    const selected = db.findOne('lists', { _id: listId });
    db.insertOne('listSyncCredentials', { _id: `orphan-${listId}`, configurationId: `orphan-${listId}`,
      listId, token: 'orphan-test-token', generation: 0 });
    await cleanupSyncCredentials({ list: selected,
      lists: { updateAsync: async (selector, update) => (await database.collection('lists').updateOne(selector, update)).matchedCount },
      credentials: { find: (selector, options) => ({ fetchAsync: () => database.collection('listSyncCredentials').find(selector,
        { projection: options.fields }).sort(options.sort).limit(options.limit).toArray() }),
        removeAsync: async selector => (await database.collection('listSyncCredentials').deleteMany(selector)).deletedCount } });
    expect(db.find('listSyncCredentials', { listId })).toHaveLength(1);
    expect(db.findOne('lists', { _id: listId }).syncRevision).toBe(selected.syncRevision);
    expect(await call(page, 'hasListSyncCredential', listId)).toBe(true);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(requests.at(-1).auth).toBe('Bearer cleanup-selected-token');
    await call(page, 'setListSyncSource', listId, { ...config, token: null });
    const saved = db.findOne('lists', { _id: listId });
    expect(db.findOne('listSyncCredentials', { _id: saved.syncRevision }).generation).toBe(1);
    expect(await call(page, 'hasListSyncCredential', listId)).toBe(true);
    // The fence is server-owned, even for an otherwise authorized board user.
    const result = await page.evaluate(async id => {
      try { await Meteor.callAsync('/lists/update', { _id: id }, { $set: { syncCredentialGeneration: 0 } }); return 'allowed'; }
      catch (_) { return 'denied'; }
    }, listId);
    expect(result).toBe('denied');
    expect(db.findOne('lists', { _id: listId }).syncCredentialGeneration).toBe(1);
  } finally { await client.close(); db.deleteMany('listSyncCredentials', { listId }); }
});

test('unknown legacy mappings and malformed server URLs reject configuration without changing cards', async ({ page, user, board }) => {
  const card = db.find('cards', { boardId: board.boardId })[0];
  db.updateOne('cards', { _id: card._id }, { $set: { syncSourceType: 'jira', syncExternalId: 'SAME-1' } });
  await loginWithToken(page, user.id, user.token);
  const result = await page.evaluate(async ({ id, url }) => {
    const failures = [];
    for (const serverUrl of [url, `${url}?token=secret`]) {
      try { await Meteor.callAsync('setListSyncSource', id, { type: 'jira', url: serverUrl, projectKey: 'NEW' }); failures.push('accepted'); }
      catch (error) { failures.push(error.error); }
    }
    return failures;
  }, { id: card.listId, url: base });
  expect(result).toEqual(['sync-source-unknown', 'invalid-sync-source']);
  expect(db.findOne('lists', { _id: card.listId }).syncSource).toBeUndefined();
  expect(db.findOne('cards', { _id: card._id }).syncSourceKey).toBeUndefined();
  expect(db.findOne('cards', { _id: card._id }).title).toBe(card.title);
  db.updateOne('lists', { _id: card.listId }, { $set: { syncSource: { type: 'github', projectKey: 'team/repo' } } });
  const foreign = await page.evaluate(async ({ id, url }) => {
    try { await Meteor.callAsync('setListSyncSource', id, { type: 'jira', url, projectKey: 'NEW' }); return 'accepted'; }
    catch (error) { return error.error; }
  }, { id: card.listId, url: base });
  expect(foreign).toBe('sync-source-unknown');
  expect(db.findOne('cards', { _id: card._id }).syncSourceKey).toBeUndefined();
  // A malformed legacy configuration can still be disconnected, but it cannot
  // be used to guess which project the old card belongs to.
  db.updateOne('lists', { _id: card.listId }, { $set: { syncSource: { type: 'jira', url: 'broken', projectKey: 'OLD' } } });
  expect(await call(page, 'setListSyncSource', card.listId, null)).toEqual({ cleared: true });
  expect(db.findOne('cards', { _id: card._id }).syncSourceKey).toBeUndefined();
});

test('switching a legacy source binds old cards to the old project and discards its credential', async ({ page, user, board }) => {
  const card = db.find('cards', { boardId: board.boardId })[0];
  const oldSource = { type: 'jira', url: base, projectKey: 'ONE', enabled: false };
  db.updateOne('lists', { _id: card.listId }, { $set: { syncSource: oldSource } });
  db.updateOne('cards', { _id: card._id }, { $set: { syncSourceType: 'jira', syncExternalId: 'SAME-1' } });
  db.insertOne('listSyncCredentials', { _id: `sync-${card.listId}`, listId: card.listId, token: 'legacy-test-token' });
  await loginWithToken(page, user.id, user.token);
  try {
    await call(page, 'setListSyncSource', card.listId, { ...oldSource, projectKey: 'TWO' });
    expect(db.findOne('cards', { _id: card._id }).syncSourceKey).toBe(syncSourceKey(oldSource));
    expect(await call(page, 'hasListSyncCredential', card.listId)).toBe(false);
    expect(db.findOne('listSyncCredentials', { listId: card.listId })).toBeNull();
    expect(db.findOne('cards', { _id: card._id }).archived).toBe(false);
  } finally { db.deleteMany('listSyncCredentials', { listId: card.listId }); }
});

// SyncBleed (GHSA-5q84-p3vr-f3xv): a board member could point List Sync at
// the server's own network and read back the start of what answered. The test
// server allows only 127.0.0.1 (LIST_SYNC_ALLOWED_PRIVATE_HOSTS, set by the
// administrator); the same mock tracker under any other internal name is
// refused before a request is sent, and the attempt shows in Problems.
test('a Sync server on an internal address is refused when saved and when synced', async ({ page, user, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[1]._id;
  const port = new URL(base).port;
  const internal = `http://localhost:${port}`;
  const seen = () => requests.length;
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    // Saving through the popup, as a member would.
    db.updateOne('lists', { _id: listId }, { $set: { syncSource: { type: 'jira', url: 'https://example.invalid',
      projectKey: 'INTERNAL', enabled: false } } });
    await openSync(page, listId);
    const before = seen();
    await page.locator('.js-list-sync-url').fill(internal);
    await page.locator('.js-list-sync-token').fill('attacker-token');
    await page.locator('.js-list-sync-save').click();
    await expect(page.locator('.pop-over .list-sync-now-error')).toContainText('Sync server address is not allowed');
    expect(db.findOne('lists', { _id: listId }).syncSource.url).toBe('https://example.invalid');
    // Every internal form the report used, through the method.
    for (const url of [internal, 'http://169.254.169.254', 'http://10.0.0.5:8080', `http://[::1]:${port}`]) {
      const result = await page.evaluate(async ({ id, url }) => {
        try { await Meteor.callAsync('setListSyncSource', id, { type: 'gitea', url, projectKey: 'x/y', token: 't' }); return 'accepted'; }
        catch (error) { return error.error; }
      }, { id: listId, url });
      expect(result, url).toBe('sync-url-blocked');
    }
    expect(seen()).toBe(before);
    await expect.poll(() => db.findOne('eventlog', { bleed: 'SyncBleed', action: 'blocked',
      source: 'setListSyncSource' })?.count).toBeGreaterThan(0);

    // A source saved before the fix: the fetch refuses it too, and the preview
    // says only that the address is not allowed - nothing the service answered.
    const allowed = { type: 'jira', url: base, projectKey: 'INTERNAL', token: 'stored-token' };
    await call(page, 'setListSyncSource', listId, allowed);
    const stored = { ...allowed, url: internal };
    db.updateOne('lists', { _id: listId }, { $set: { 'syncSource.url': internal } });
    db.updateOne('listSyncCredentials', { listId }, { $set: { sourceKey: syncSourceKey(stored) } });
    const preview = await call(page, 'previewListSync', listId);
    expect(preview.error).toBe('The Sync server address is not allowed: private, loopback and link-local addresses are refused.');
    expect(seen()).toBe(before);
    await expect.poll(() => db.findOne('eventlog', { bleed: 'SyncBleed', source: 'previewListSync' })?.count).toBeGreaterThan(0);
    // One attempt, one record: the guard does not add a DnsBleed row for it,
    // whose high severity used to disable the member who pressed preview.
    expect(db.findOne('users', { _id: user.id }).loginDisabled).toBeFalsy();
    expect(await page.evaluate(() => Meteor.userId())).toBe(user.id);

    // The administrator's allowed host still syncs (the mock tracker answers).
    db.updateOne('lists', { _id: listId }, { $set: { 'syncSource.url': base } });
    db.updateOne('listSyncCredentials', { listId }, { $set: { sourceKey: syncSourceKey(allowed) } });
    const ok = await call(page, 'previewListSync', listId);
    expect(ok.error).toBeUndefined();
    expect(seen()).toBeGreaterThan(before);
  } finally {
    db.deleteMany('listSyncCredentials', { listId });
    db.updateOne('lists', { _id: listId }, { $unset: { syncSource: 1 } });
  }
});


test('Jira project sprints and releases sync without issue assignments on an unfiltered list', async ({ page, user, board }) => {
  const listId = board.listIds[0];
  const config = { type: 'jira', url: base, projectKey: 'EMPTY', token: 'fixture', fields: ['title', 'sprint', 'releases', 'jiraHistory'] };
  db.updateOne('boards', { _id: board.boardId }, { $set: { scrum: { enabled: true } } });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { ...config, statusId: '7' });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0 });
    expect(db.find('scrumReleases', { boardId: board.boardId })).toEqual([]);
    expect(db.find('scrumSprints', { boardId: board.boardId })).toEqual([]);
    await call(page, 'setListSyncSource', listId, config);
    expect(await call(page, 'previewListSync', listId)).toHaveProperty('preview');
    expect(db.find('scrumReleases', { boardId: board.boardId })).toEqual([]);
    expect(db.find('scrumSprints', { boardId: board.boardId })).toEqual([]);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0 });
    const releases = db.find('scrumReleases', { boardId: board.boardId });
    const sprints = db.find('scrumSprints', { boardId: board.boardId });
    expect(sprints).toHaveLength(2);
    expect(sprints).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'Unassigned future sprint', goal: 'Project goal',
        state: 'planned', provenance: expect.objectContaining({ system: 'jira', recordId: '32' }) }),
      expect.objectContaining({ name: 'Closed catalog sprint', state: 'closed',
        plannedStart: '2028-02-01T10:00:00.000Z', startedAt: '2028-02-02T10:00:00.000Z', completedAt: '2028-02-15T10:00:00.000Z',
        provenance: expect.objectContaining({ system: 'jira', recordId: '33' }) }),
    ]));
    expect(sprints.find(row => row.provenance.recordId === '33')).not.toHaveProperty('closeSnapshot');
    expect(releases).toMatchObject([{ name: 'Unassigned Jira release', notes: 'Project notes',
      plannedStart: '2028-02-29T00:00:00.000Z', plannedEnd: '2028-03-01T00:00:00.000Z',
      provenance: { system: 'jira', recordId: '701', jiraArchived: true } }]);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0 });
    expect(db.find('scrumReleases', { boardId: board.boardId }).map(row => row._id)).toEqual([releases[0]._id]);
    expect(db.find('scrumSprints', { boardId: board.boardId }).map(row => row._id).sort())
      .toEqual(sprints.map(row => row._id).sort());
    const sprintId = sprints.find(row => row.provenance.recordId === '32')._id;
    const futureSprint = () => db.findOne('scrumSprints', { _id: sprintId });
    jiraFutureSprintMetadata = { name: 'Sprint from Jira', goal: 'New goal',
      startDate: '2028-03-02T11:30:00+02:00', endDate: '2028-03-16T11:30:00+02:00' };
    await openSync(page, listId);
    await page.locator('.js-list-sync-preview').click();
    await expect(page.locator('.sync-preview-sprint-metadata')).toContainText('Sprint from Jira');
    await page.evaluate(() => Popup.close());
    await call(page, 'syncListNow', listId);
    expect(futureSprint()).toMatchObject({ name: 'Sprint from Jira', goal: 'New goal', plannedStart: '2028-03-02T09:30:00.000Z' });
    db.updateOne('scrumSprints', { _id: sprintId }, { $set: { goal: 'Local goal' } });
    jiraFutureSprintMetadata.goal = 'Conflicting Jira goal';
    await call(page, 'syncListNow', listId);
    expect(futureSprint().goal).toBe('Local goal');
    emptyProjects.delete('EMPTY');
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const linkedCard = () => db.findOne('cards', { listId, syncExternalId: 'SAME-1' });
    const closedId = sprints.find(row => row.provenance.recordId === '33')._id;
    expect(linkedCard()).toMatchObject({ scrum: { pastSprintIds: [closedId] } });
    expect(linkedCard().scrum.sprintId).toBeFalsy();
    const historyCard = db.findOne('cards', { listId, syncExternalId: 'SAME-2' });
    expect(historyCard).toMatchObject({ scrum: { pastSprintIds: [closedId] } });
    expect(historyCard.scrum.sprintId).toBeFalsy();
    const revision = linkedCard().scrumRevision;
    await call(page, 'syncListNow', listId);
    expect(linkedCard().scrumRevision).toBe(revision);
    jiraProjectReleaseArchived = false;
    await openSync(page, listId);
    await page.locator('.js-list-sync-preview').click();
    await expect(page.locator('.sync-preview-release-archive')).toContainText('Unassigned Jira release');
    await expect(page.locator('.sync-preview-release-archive')).toContainText(/Archived:\s*No/);
    expect(db.findOne('scrumReleases', { _id: releases[0]._id }).provenance.jiraArchived).toBe(true);
    await call(page, 'syncListNow', listId);
    const unarchived = db.findOne('scrumReleases', { _id: releases[0]._id });
    expect(unarchived).toMatchObject({ name: releases[0].name, state: releases[0].state,
      revision: releases[0].revision + 1, provenance: { jiraArchived: false } });
    jiraProjectReleaseArchived = undefined;
    await call(page, 'syncListNow', listId);
    expect(db.findOne('scrumReleases', { _id: releases[0]._id }).revision).toBe(unarchived.revision);
    jiraProjectReleaseArchived = true;
    await call(page, 'syncListNow', listId);
    await page.reload();
    await page.locator('.js-toggle-board-view').first().click();
    await page.locator('.pop-over .js-open-sprints-view').click();
    await expect(page.locator('.scrum-view h4', { hasText: 'Unassigned Jira release' })).toContainText('Archived');
  } finally {
    jiraFutureSprintMetadata = undefined;
    emptyProjects.add('EMPTY');
    jiraProjectReleaseArchived = true;
    db.deleteMany('scrumReleases', { boardId: board.boardId });
    db.deleteMany('scrumSprints', { boardId: board.boardId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Jira project Sprint write-back sends local metadata edits once and preserves remote conflicts', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const config = { type: 'jira', url: base, projectKey: 'EMPTY', token: 'fixture', fields: ['title', 'sprint'], writeBack: true };
  db.updateOne('boards', { _id: board.boardId }, { $set: { scrum: { enabled: true } } });
  jiraCatalogSprintWrites = [];
  try {
    await call(page, 'setListSyncSource', listId, config);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0 });
    const sprint = db.findOne('scrumSprints', { boardId: board.boardId, 'provenance.recordId': '32' });
    expect(sprint.name).toBe('Unassigned future sprint');
    db.updateOne('scrumSprints', { _id: sprint._id }, { $set: {
      name: 'Renamed in WeKan', goal: '', plannedStart: new Date('2028-03-02T10:00:00Z'),
    } });
    const preview = (await call(page, 'previewListSync', listId)).preview;
    expect(preview.items).toContainEqual(expect.objectContaining({ jiraSprintWriteBack: true, sprintName: 'Renamed in WeKan',
      fields: ['name', 'goal', 'plannedStart'] }));
    await openSync(page, listId);
    await page.locator('.js-list-sync-preview').click();
    const row = page.locator('.sync-preview-sprint-metadata');
    await expect(row).toContainText('Renamed in WeKan');
    await expect(row).toContainText('WeKan → Jira');
    expect(jiraCatalogSprintWrites).toEqual([]);
    await page.evaluate(() => Popup.close());
    await call(page, 'syncListNow', listId);
    expect(jiraCatalogSprintWrites).toEqual([{ name: 'Renamed in WeKan', goal: '', startDate: '2028-03-02T10:00:00.000Z' }]);
    await call(page, 'syncListNow', listId);
    expect(jiraCatalogSprintWrites).toHaveLength(1);
    db.updateOne('scrumSprints', { _id: sprint._id }, { $set: { goal: 'Local goal' } });
    jiraFutureSprintMetadata.goal = 'Jira goal';
    expect((await call(page, 'previewListSync', listId)).preview.items.some(row => row.jiraSprintWriteBack)).toBe(false);
    await call(page, 'syncListNow', listId);
    expect(jiraCatalogSprintWrites).toHaveLength(1);
    expect(db.findOne('scrumSprints', { _id: sprint._id }).goal).toBe('Local goal');
    expect(jiraFutureSprintMetadata.goal).toBe('Jira goal');
  } finally {
    jiraFutureSprintMetadata = undefined;
    jiraCatalogSprintWrites = undefined;
    db.deleteMany('scrumSprints', { boardId: board.boardId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject catalog Sync creates sprints and releases without work packages on an unfiltered list', async ({ page, user, board }) => {
  const listId = board.listIds[0];
  const config = { type: 'openproject', url: base, projectKey: '811', token: 'fixture', fields: ['title', 'sprint', 'releases'] };
  db.updateOne('boards', { _id: board.boardId }, { $set: { scrum: { enabled: true } } });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, { ...config, statusId: '7' });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0 });
    expect(db.find('scrumReleases', { boardId: board.boardId })).toEqual([]);
    expect(db.find('scrumSprints', { boardId: board.boardId })).toEqual([]);
    openProjectVersionMetadata = { status: 'locked', sharing: 'tree', description: { raw: 'Original notes' },
      startDate: '2028-02-01', endDate: '2028-03-01' };
    await call(page, 'setListSyncSource', listId, config);
    expect(await call(page, 'previewListSync', listId)).toHaveProperty('preview');
    expect(db.find('scrumReleases', { boardId: board.boardId })).toEqual([]);
    expect(db.find('scrumSprints', { boardId: board.boardId })).toEqual([]);
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0 });
    const releases = db.find('scrumReleases', { boardId: board.boardId });
    const sprints = db.find('scrumSprints', { boardId: board.boardId });
    expect(sprints.sort((left, right) => left.name.localeCompare(right.name))).toMatchObject([
      { name: 'Shared OpenProject sprint', state: 'planned', provenance: { system: 'openproject', recordId: '83' } },
      { name: 'Unassigned OpenProject sprint', state: 'planned', provenance: { system: 'openproject', recordId: '82' } },
    ]);
    expect(releases).toMatchObject([{ name: 'Unassigned OpenProject version',
      provenance: { system: 'openproject', recordId: '81', openProjectVersionLocked: true, openProjectVersionSharing: 'tree' } }]);
    const sharedSprintId = sprints.find(sprint => sprint.provenance.recordId === '83')._id;
    const sharedSprint = () => db.findOne('scrumSprints', { _id: sharedSprintId });
    openProjectSharedSprintMetadata = { name: 'Renamed shared sprint', startDate: '2028-02-02', finishDate: '2028-03-02' };
    await openSync(page, listId);
    await page.locator('.js-list-sync-preview').click();
    await expect(page.locator('.sync-preview-sprint-metadata')).toContainText('Renamed shared sprint');
    await page.evaluate(() => Popup.close());
    await call(page, 'syncListNow', listId);
    expect(sharedSprint().name).toBe('Renamed shared sprint');
    expect(new Date(sharedSprint().plannedEnd).toISOString()).toBe('2028-03-02T00:00:00.000Z');
    db.updateOne('scrumSprints', { _id: sharedSprintId }, { $set: { name: 'Local sprint name' } });
    openProjectSharedSprintMetadata.name = 'Edited at source';
    await call(page, 'syncListNow', listId);
    expect(sharedSprint().name).toBe('Local sprint name');
    const readRelease = () => db.findOne('scrumReleases', { _id: releases[0]._id });
    openProjectVersionMetadata = { status: 'open', sharing: 'none' };
    await openSync(page, listId);
    await page.locator('.js-list-sync-preview').click();
    const update = page.locator('.sync-preview-release-metadata');
    await expect(update).toContainText('Unassigned OpenProject version');
    await expect(update).toContainText(/locked:\s*No/);
    await expect(update).toContainText('Visibility: none');
    expect(readRelease().provenance.openProjectVersionLocked).toBe(true);
    await call(page, 'syncListNow', listId);
    expect(readRelease()).toMatchObject({ revision: releases[0].revision + 1,
      provenance: { openProjectVersionLocked: false, openProjectVersionSharing: 'none' } });
    openProjectVersionMetadata = undefined;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0 });
    expect(db.find('scrumReleases', { boardId: board.boardId }).map(row => row._id)).toEqual([releases[0]._id]);
    expect(db.find('scrumSprints', { boardId: board.boardId }).map(row => row._id).sort())
      .toEqual(sprints.map(row => row._id).sort());
    openProjectCatalogWorkPackage = { id: 1, subject: 'Title-only planning', _links: {
      version: { title: releases[0].name }, sprint: { title: openProjectSharedSprintMetadata.name },
    } };
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const assignments = () => db.findOne('cards', { listId, syncExternalId: '1' }).scrum;
    const expected = { releaseId: releases[0]._id, sprintId: sharedSprintId };
    expect(assignments()).toMatchObject(expected);
    openProjectVersionMetadata = { name: 'Renamed in OpenProject', description: { raw: 'Remote description' } };
    openProjectCatalogWorkPackage._links.version.title = openProjectVersionMetadata.name;
    const catalogRename = (await call(page, 'previewListSync', listId)).preview;
    expect(catalogRename.items).toContainEqual(expect.objectContaining({
      releaseMetadata: true, title: releases[0].name, releaseName: 'Renamed in OpenProject', releaseNotesChanged: true,
    }));
    expect(readRelease().name).toBe(releases[0].name);
    await call(page, 'syncListNow', listId);
    expect(readRelease()).toMatchObject({ name: 'Renamed in OpenProject', notes: 'Remote description' });
    expect(assignments()).toMatchObject(expected);

    db.updateOne('scrumReleases', { _id: releases[0]._id }, { $set: { name: 'Local release name' } });
    openProjectVersionMetadata = { name: 'Conflicting remote rename' };
    await call(page, 'syncListNow', listId);
    expect(readRelease().name).toBe('Local release name');
    await call(page, 'setListSyncSource', listId, { ...config, writeBack: true });
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(openProjectVersionMetadata.name).toBe('Conflicting remote rename');
    openProjectVersionMetadata = { name: 'Renamed in OpenProject' };
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(openProjectVersionMetadata.name).toBe('Local release name');
    openProjectCatalogWorkPackage._links.version.title = 'Local release name';

    db.updateOne('scrumReleases', { _id: releases[0]._id }, { $set: { name: 'Another local rename', notes: 'Local description' } });
    openProjectVersionMetadata.description = { raw: 'Competing remote description' };
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(openProjectVersionMetadata).toEqual({ name: 'Another local rename', description: { raw: 'Competing remote description' } });
    expect(readRelease().notes).toBe('Local description');

    openProjectVersionMetadata.description = { raw: 'Remote description' };
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(openProjectVersionMetadata.description).toEqual({ raw: 'Local description' });
    openProjectCatalogWorkPackage._links.version.title = 'Another local rename';

    openProjectVersionMetadata.startDate = '2028-02-02';
    openProjectVersionMetadata.endDate = '2028-03-01';
    const datePreview = (await call(page, 'previewListSync', listId)).preview;
    expect(datePreview.items).toContainEqual(expect.objectContaining({
      releaseMetadata: true, releaseStartChanged: true, releaseEndChanged: false,
    }));
    expect(readRelease().plannedStart).toBe('2028-02-01T00:00:00.000Z');
    await call(page, 'syncListNow', listId);
    expect(readRelease().plannedStart).toBe('2028-02-02T00:00:00.000Z');
    db.updateOne('scrumReleases', { _id: releases[0]._id }, { $set: { plannedEnd: null } });
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(openProjectVersionMetadata.endDate).toBeNull();

    openProjectVersionMetadata.status = 'closed';
    openProjectVersionMetadata.sharing = 'none';
    expect((await call(page, 'previewListSync', listId)).preview.items).toContainEqual(expect.objectContaining({
      releaseMetadata: true, releaseStateLabel: 'scrum-state-released',
    }));
    expect(readRelease().state).toBe('planned');
    await call(page, 'syncListNow', listId);
    expect(readRelease().state).toBe('released');
    db.updateOne('scrumReleases', { _id: releases[0]._id }, { $set: { state: 'planned' } });
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(openProjectVersionMetadata.status).toBe('open');

    await page.locator('.js-toggle-board-view').first().click();
    await page.locator('.pop-over .js-open-sprints-view').click();
    await page.locator('.js-scrum-release-select').selectOption(releases[0]._id);
    const releaseForm = page.locator('.js-scrum-release');
    await releaseForm.locator('[name="openProjectVersionLocked"]').selectOption('true');
    await releaseForm.locator('[name="openProjectVersionSharing"]').selectOption('descendants');
    await releaseForm.locator('button[type="submit"]').click();
    await expect.poll(() => readRelease().provenance.syncCatalogEdits?.openProjectVersionSharing?.value).toBe('descendants');
    expect((await call(page, 'syncListNow', listId)).error).toBeUndefined();
    expect(openProjectVersionMetadata).toMatchObject({ status: 'locked', sharing: 'descendants' });
    expect(readRelease().provenance).toMatchObject({
      openProjectVersionLocked: true, openProjectVersionSharing: 'descendants', syncCatalogEdits: {},
    });

    openProjectCatalogWorkPackage._links.sprint = { href: '/api/v3/work_packages/999', title: 'Unrelated work package' };
    const rows = (await call(page, 'previewListSync', listId)).preview.coverage.source.rows;
    expect(rows).toContainEqual(expect.objectContaining({
      path: '/_embedded/elements/*/_links/sprint', reason: 'unmapped',
    }));
    expect(rows).toContainEqual(expect.objectContaining({
      path: '/_embedded/elements/*/_links/version', reason: 'converted', target: 'releases',
    }));
    await call(page, 'syncListNow', listId);
    expect(assignments()).toMatchObject(expected);
    expect(db.find('scrumSprints', { boardId: board.boardId }).map(row => row._id).sort())
      .toEqual(sprints.map(row => row._id).sort());
  } finally {
    openProjectSharedSprintMetadata = undefined;
    openProjectVersionMetadata = undefined;
    openProjectCatalogWorkPackage = undefined;
    db.deleteMany('scrumReleases', { boardId: board.boardId });
    db.deleteMany('scrumSprints', { boardId: board.boardId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});


test('OpenProject catalog Sync resolves named assignments on a filtered list', async ({ page, user, board }) => {
  const listId = board.listIds[0];
  db.updateOne('boards', { _id: board.boardId }, { $set: { scrum: { enabled: true } } });
  openProjectCatalogWorkPackage = { id: 1, subject: 'Filtered planning', _links: {
    version: { title: 'Unassigned OpenProject version' },
    sprint: { title: 'Shared OpenProject sprint' },
  } };
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base, projectKey: '811', statusId: '7',
      token: 'fixture', fields: ['title', 'sprint', 'releases'],
    });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const releases = db.find('scrumReleases', { boardId: board.boardId });
    const sprints = db.find('scrumSprints', { boardId: board.boardId });
    expect(releases.map(row => row.provenance.recordId)).toEqual(['81']);
    expect(sprints.map(row => row.provenance.recordId)).toEqual(['83']);
    expect(db.findOne('cards', { listId, syncExternalId: '1' }).scrum).toMatchObject({
      releaseId: releases[0]._id, sprintId: sprints[0]._id,
    });
    openProjectCatalogWorkPackage._embedded = {
      version: { id: 84, name: releases[0].name },
      sprint: { id: 83, name: sprints[0].name },
    };
    const catalogRequests = openProjectCatalogRequests;
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ updated: 1 });
    expect(openProjectCatalogRequests).toBe(catalogRequests);
    const direct = db.findOne('scrumReleases', { boardId: board.boardId, 'provenance.recordId': '84' });
    expect(db.findOne('cards', { listId, syncExternalId: '1' }).scrum.releaseId).toBe(direct._id);
  } finally {
    openProjectCatalogWorkPackage = undefined;
    db.deleteMany('scrumReleases', { boardId: board.boardId });
    db.deleteMany('scrumSprints', { boardId: board.boardId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject catalog Sync keeps same-named source releases separate', async ({ page, user, board }) => {
  const listId = board.listIds[0];
  const manual = db.uid('manual-release');
  const name = 'Unassigned OpenProject version';
  db.updateOne('boards', { _id: board.boardId }, { $set: { scrum: { enabled: true } } });
  db.insertOne('scrumReleases', { _id: manual, boardId: board.boardId, name, state: 'planned' });
  openProjectCatalogWorkPackage = {
    id: 1, subject: 'Two versions',
    _links: { targetVersions: [{ href: '/api/v3/versions/81' }, { href: '/api/v3/versions/84' }] },
    _embedded: { targetVersions: [{ id: 81, name }, { id: 84, name }], version: { id: 84, name } },
  };
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base, projectKey: '811', token: 'fixture', fields: ['title', 'releases'],
    });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const releases = db.find('scrumReleases', { boardId: board.boardId });
    expect(releases).toHaveLength(3);
    const byId = Object.fromEntries(releases.filter(row => row.provenance).map(row => [row.provenance.recordId, row._id]));
    const card = () => db.findOne('cards', { listId, syncExternalId: '1' });
    expect(card().scrum.releaseIds).toEqual([byId['81'], byId['84']]);
    await call(page, 'syncListNow', listId);
    expect(card().scrum.releaseIds).toEqual([byId['81'], byId['84']]);
    expect(db.find('scrumReleases', { boardId: board.boardId })).toHaveLength(3);
  } finally {
    openProjectCatalogWorkPackage = undefined;
    db.deleteMany('scrumReleases', { boardId: board.boardId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});


test('OpenProject scoped label write-back respects concurrent upstream assignments', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const local = { _id: db.uid('op-label-local'), name: 'Local label', color: 'blue' };
  const added = { _id: db.uid('op-label-release'), name: 'OpenProject label: Release', color: 'blue' };
  const original = { href: '/api/v3/labels/1', title: 'Urgent' };
  const card = () => db.findOne('cards', { listId, syncExternalId: '41' });
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: { $each: [local, added] } } });
  writablePackage = { id: 41, lockVersion: 7, subject: 'Tracked package', _links: { labels: [original] } };
  openProjectWrites = [];
  try {
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: 'writeback',
      token: 'fixture', fields: ['title', 'labels'], writeBack: true });
    expect(await syncWhenIdle(page, listId)).toMatchObject({ created: 1 });
    const [originalId] = card().labelIds;
    db.updateOne('cards', { _id: card()._id }, { $push: { labelIds: { $each: [local._id, added._id] } } });
    const preview = await call(page, 'previewCardListSync', card()._id);
    expect(preview.preview.items).toContainEqual(expect.objectContaining({
      externalId: '41', fields: ['labels'], openProjectLabelWriteBack: true,
    }));
    await navigateInApp(page, `/b/${board.boardId}/${board.slug}/${card()._id}`);
    await page.locator('.js-open-card-details-menu:visible').first().click();
    await page.locator('.js-preview-card-sync').click();
    await expect(page.locator('.js-pop-over')).toContainText('Labels WeKan → OpenProject');
    expect(openProjectWrites).toHaveLength(0);
    await call(page, 'syncCardNow', card()._id);
    expect(openProjectWrites.map(row => row.body)).toEqual([
      { lockVersion: 7, _links: { labels: [{ href: original.href }, { href: null, title: 'Release' }] } },
    ]);
    expect(card().syncLabelIds).toEqual(expect.arrayContaining([originalId, added._id]));
    expect(db.findOne('boards', { _id: board.boardId }).labels.filter(label =>
      label.name.toLowerCase() === 'openproject label: release')).toEqual([added]);

    writablePackage._links.labels.push({ href: '/api/v3/labels/3', title: 'Concurrent' });
    writablePackage.lockVersion++;
    db.updateOne('cards', { _id: card()._id }, { $pull: { labelIds: originalId } });
    await syncWhenIdle(page, listId);
    expect(openProjectWrites).toHaveLength(1);
    expect(card().labelIds).toContain(originalId);
    expect(card().syncLabelIds).toHaveLength(3);

    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [local._id] } });
    openProjectWrites = [];
    rejectFirstOpenProjectPatch = true;
    await syncWhenIdle(page, listId);
    expect(openProjectWrites[0].body).toEqual({ lockVersion: 9, _links: { labels: [] } });
    expect(card().labelIds).toEqual([local._id]);
    expect(card().syncLabelIds).toHaveLength(3);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('422');

    rejectFirstOpenProjectPatch = false;
    await syncWhenIdle(page, listId);
    expect(openProjectWrites[1].body).toEqual(openProjectWrites[0].body);
    expect(card().labelIds).toEqual([local._id]);
    expect(card().syncLabelIds).toEqual([]);
  } finally {
    writablePackage = undefined;
    openProjectWrites = undefined;
    rejectFirstOpenProjectPatch = false;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject scoped observed version edits write back and preserve concurrent upstream changes', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const card = () => db.findOne('cards', { listId, syncExternalId: '41' });
  const original = { href: '/api/v3/versions/1', title: 'Original' };
  const added = { href: '/api/v3/versions/2', title: 'Next release' };
  const concurrent = { href: '/api/v3/versions/3', title: 'Upstream' };
  const addedLabel = { _id: db.uid('op-observed-next'), name: 'observed-in:Next release', color: 'blue' };
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: addedLabel } });
  writablePackage = { id: 41, lockVersion: 7, subject: 'Tracked package',
    _links: { observedInVersions: [{ ...original, href: '/tracker' + original.href }] },
    observedVersionChoices: [original, added, concurrent].map(link => ({ ...link, href: '/tracker' + link.href })) };
  openProjectWrites = [];
  try {
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base + '/tracker', projectKey: 'writeback',
      token: 'fixture', fields: ['title', 'labels'], writeBack: true });
    expect(await syncWhenIdle(page, listId)).toMatchObject({ created: 1 });
    const [originalId] = card().syncLabelIds;
    expect(originalId).toBeTruthy();
    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [addedLabel._id] } });
    const preview = await call(page, 'previewCardListSync', card()._id);
    expect(preview.preview.items).toContainEqual(expect.objectContaining({ externalId: '41', openProjectLabelWriteBack: true }));
    const written = await syncWhenIdle(page, card()._id, 'syncCardNow');
    expect(written).not.toHaveProperty('error');
    expect(openProjectWrites.map(row => row.body)).toEqual([
      { lockVersion: 7, _links: { observedInVersions: [{ href: added.href }] } },
    ]);
    expect(card().syncLabelIds).toEqual([addedLabel._id]);

    writablePackage._links.observedInVersions.push({ ...concurrent, href: '/tracker' + concurrent.href });
    writablePackage.lockVersion++;
    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [] } });
    await syncWhenIdle(page, listId);
    expect(openProjectWrites).toHaveLength(1);
    expect(card().syncLabelIds).toHaveLength(2);

    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [] } });
    await syncWhenIdle(page, listId);
    expect(openProjectWrites[1].body).toEqual({ lockVersion: 9, _links: { observedInVersions: [] } });
    expect(card().syncLabelIds).toEqual([]);
  } finally {
    writablePackage = undefined;
    openProjectWrites = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject scoped category label edits use the workspace catalog and protect concurrent categories', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const card = () => db.findOne('cards', { listId, syncExternalId: '41' });
  const first = { _id: db.uid('op-category-docs'), name: 'OpenProject category: Docs', color: 'blue' };
  const second = { _id: db.uid('op-category-support'), name: 'OpenProject category: Support', color: 'blue' };
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: { $each: [first, second] } } });
  writablePackage = { id: 41, lockVersion: 7, subject: 'Tracked package',
    _links: { project: { href: '/tracker/api/v3/projects/10' }, categories: [{ href: '/tracker/api/v3/categories/10', title: 'Original' }] },
    categoryLabelChoices: [[10, 'Original'], [11, 'Docs'], [12, 'Support'], [13, 'Concurrent']] };
  openProjectWrites = [];
  try {
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base + '/tracker', projectKey: 'writeback',
      token: 'fixture', fields: ['title', 'labels'], writeBack: true });
    expect(await syncWhenIdle(page, listId)).toMatchObject({ created: 1 });
    expect(card().syncLabelIds).toHaveLength(1);
    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [first._id, second._id] } });
    const preview = await call(page, 'previewCardListSync', card()._id);
    expect(preview.preview.items).toContainEqual(expect.objectContaining({ externalId: '41', openProjectLabelWriteBack: true }));
    const written = await syncWhenIdle(page, card()._id, 'syncCardNow');
    expect(written).not.toHaveProperty('error');
    expect(openProjectWrites.map(row => row.body)).toEqual([
      { lockVersion: 7, _links: { categories: [{ href: '/api/v3/categories/11' }, { href: '/api/v3/categories/12' }] } },
    ]);
    expect(card().syncLabelIds).toEqual(expect.arrayContaining([first._id, second._id]));

    writablePackage._links.categories.push({ href: '/tracker/api/v3/categories/13', title: 'Concurrent' });
    writablePackage.lockVersion++;
    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [] } });
    await syncWhenIdle(page, listId);
    expect(openProjectWrites).toHaveLength(1);
    expect(card().syncLabelIds).toHaveLength(3);

    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [] } });
    await syncWhenIdle(page, listId);
    expect(openProjectWrites[1].body).toEqual({ lockVersion: 9, _links: { categories: [] } });
    expect(card().syncLabelIds).toEqual([]);
  } finally {
    writablePackage = undefined;
    openProjectWrites = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject scoped label edits write back priority and project phase', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const card = () => db.findOne('cards', { listId, syncExternalId: '41' });
  const high = { _id: db.uid('op-label-high'), name: 'priority:High', color: 'red' };
  db.updateOne('boards', { _id: board.boardId }, { $push: { labels: high } });
  writablePackage = { id: 41, lockVersion: 7, subject: 'Tracked package', _links: {
    priority: { href: '/api/v3/priorities/6', title: 'Normal' },
    projectPhase: { href: '/api/v3/project_phases/9', title: 'Delivery' },
  } };
  openProjectWrites = [];
  try {
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: 'writeback',
      token: 'fixture', fields: ['title', 'labels'], writeBack: true });
    expect(await syncWhenIdle(page, listId)).toMatchObject({ created: 1 });
    expect(card().syncLabelIds).toHaveLength(2);
    const delivery = db.findOne('boards', { _id: board.boardId }).labels.find(label => label.name === 'OpenProject phase: Delivery');
    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [high._id] } });
    const preview = await call(page, 'previewCardListSync', card()._id);
    expect(preview.preview.items).toContainEqual(expect.objectContaining({ externalId: '41', openProjectLabelWriteBack: true }));
    await call(page, 'syncCardNow', card()._id);
    expect(openProjectWrites.map(row => row.body)).toEqual([
      { lockVersion: 7, _links: { priority: { href: '/api/v3/priorities/7' }, projectPhase: { href: null } } },
    ]);
    expect(card().syncLabelIds).toEqual([high._id]);

    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [delivery._id] } });
    await syncWhenIdle(page, listId);
    expect(openProjectWrites[1].body).toEqual({ lockVersion: 8, _links: { projectPhase: { href: '/api/v3/project_phases/9' } } });
    expect(card().syncLabelIds).toEqual(expect.arrayContaining([high._id, delivery._id]));
  } finally {
    writablePackage = undefined;
    openProjectWrites = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject scoped write-back sends only selected card and swimlane edits', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const otherLaneId = db.uid('write-back-other-lane');
  writablePackage = { id: 41, subject: 'First package', lockVersion: 7 };
  secondaryOpenProjectPackage = { id: 42, subject: 'Second package', lockVersion: 11 };
  openProjectWrites = [];
  raceOpenProject = false;
  try {
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base, projectKey: 'writeback', token: 'fixture', fields: ['title'], writeBack: true,
    });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
    const first = db.findOne('cards', { listId, syncExternalId: '41' });
    const second = db.findOne('cards', { listId, syncExternalId: '42' });
    const lastSyncedAt = db.findOne('lists', { _id: listId }).syncSource.lastSyncedAt;
    db.updateOne('cards', { _id: first._id }, { $set: { title: 'Card edit' } });
    db.updateOne('cards', { _id: second._id }, { $set: { title: 'Edit in another lane' } });
    await page.getByText('Card edit', { exact: true }).click();
    await page.locator('.js-open-card-details-menu:visible').first().click();
    await page.locator('.js-preview-card-sync').click();
    const popup = page.locator('.js-pop-over');
    await expect(popup).toContainText('No results');
    await expect(popup).toContainText('WeKan → OpenProject');
    await popup.locator('.js-apply-card-sync').click();
    await expect(popup).toContainText('Sync completed successfully.');
    expect(openProjectWrites.map(row => row.body)).toEqual([{ lockVersion: 7, subject: 'Card edit' }]);
    expect(secondaryOpenProjectPackage.subject).toBe('Second package');

    db.insertOne('swimlanes', { _id: otherLaneId, boardId: board.boardId, title: 'Other lane', archived: false, sort: 100 });
    db.updateOne('cards', { _id: second._id }, { $set: { swimlaneId: otherLaneId } });
    db.updateOne('cards', { _id: first._id }, { $set: { title: 'Another card edit' } });
    expect(await call(page, 'syncSwimlaneNow', otherLaneId)).toMatchObject([{ updated: 1 }]);
    expect(openProjectWrites.map(row => row.body)).toEqual([
      { lockVersion: 7, subject: 'Card edit' }, { lockVersion: 11, subject: 'Edit in another lane' },
    ]);
    const [scope] = await call(page, 'getScopedSyncSettings', 'card', first._id);
    await call(page, 'setScopedSyncSettings', 'card', first._id, listId, {
      key: scope.key, version: scope.version, fields: scope.fields, archiveCards: scope.archiveCards, writeBack: false,
    });
    expect((await call(page, 'previewCardListSync', first._id)).writeBack).toBe(false);
    expect(await call(page, 'syncCardNow', first._id)).toMatchObject({ updated: 0 });
    expect(openProjectWrites).toHaveLength(2);
    expect(db.findOne('lists', { _id: listId }).syncSource.lastSyncedAt).toBe(lastSyncedAt);
  } finally {
    writablePackage = undefined;
    secondaryOpenProjectPackage = undefined;
    openProjectWrites = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject write-back skips generated titles and still sends editable text', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  writablePackage = { id: 41, subject: 'Generated title', description: { raw: 'Original' }, lockVersion: 7,
    _links: { schema: { href: '/api/v3/work_packages/schemas/10-20' } },
    schedulingSchema: { subject: { writable: false }, description: { writable: true } } };
  openProjectWrites = [];
  raceOpenProject = false;
  try {
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base, projectKey: 'writeback', token: 'fixture', fields: ['title', 'description'], writeBack: true,
    });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = db.findOne('cards', { listId, syncExternalId: '41' });
    db.updateOne('cards', { _id: card._id }, { $set: { title: 'Local title', description: 'Edited description' } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites.map(write => write.body)).toEqual([{ lockVersion: 7, description: { raw: 'Edited description' } }]);
    expect(writablePackage.subject).toBe('Generated title');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('subject as read-only');

    writablePackage.schedulingSchema.subject.writable = true;
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[1].body).toEqual({ lockVersion: 8, subject: 'Local title' });
  } finally {
    writablePackage = undefined;
    openProjectWrites = undefined;
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync writes and clears the mapped project phase', async ({ page, request, user, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('openproject-project-phase');
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text', name: 'OpenProject project phase' });
  writablePackage = { id: 41, subject: 'Phase', lockVersion: 7,
    _links: { projectPhase: { href: '/api/v3/project_phases/8', title: 'Planning' } } };
  openProjectWrites = [];
  raceOpenProject = false;
  const card = () => db.findOne('cards', { listId, syncExternalId: '41' });
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base, projectKey: 'writeback', token: 'fixture', fields: ['title', 'projectPhase'], writeBack: true,
    });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    expect(card().customFields).toContainEqual({ _id: fieldId, value: 'Planning' });
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [{ _id: fieldId, value: 'Delivery' }] } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[0]?.body).toEqual({ lockVersion: 7, _links: { projectPhase: { href: '/api/v3/project_phases/9' } } });
    expect(card().syncLastSource.projectPhase).toBe('Delivery');
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [] } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[1]?.body).toEqual({ lockVersion: 8, _links: { projectPhase: { href: null } } });
    expect(card().syncLastSource.projectPhase).toBeNull();

    const label = { _id: db.uid('stale-phase-label'), name: 'OpenProject phase: Planning', color: 'blue' };
    db.updateOne('boards', { _id: board.boardId }, { $push: { labels: label } });
    db.updateOne('cards', { _id: card()._id }, { $set: { labelIds: [label._id] } });
    const output = await request.get('/api/boards/' + board.boardId + '/export/openproject?authToken=' + encodeURIComponent(user.token));
    expect(output.ok()).toBe(true);
    const item = (await output.json())._embedded.elements.find(row => row.subject === 'Phase');
    expect(item._links.projectPhase).toEqual({ href: null });
  } finally {
    writablePackage = undefined;
    db.deleteOne('customFields', { _id: fieldId });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync writes mapped assignee and responsible references confirmed by the form', async ({ page, user, board }) => {
  const listId = board.listIds[0];
  const assignee = db.uid('op-assignee');
  const responsible = db.uid('op-responsible');
  for (const [_id, role] of [[assignee, 'assignee'], [responsible, 'responsible']]) {
    db.insertOne('customFields', { _id, boardIds: [board.boardId], type: 'text', name: 'OpenProject ' + role + ' reference' });
  }
  writablePackage = { id: 41, lockVersion: 7, subject: 'Assigned work',
    _links: { assignee: { href: '/api/v3/users/1' }, responsible: { href: '/api/v3/users/2' } } };
  openProjectWrites = [];
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base, projectKey: 'writeback', token: 'fixture',
      fields: ['title', 'assignee', 'responsible'], writeBack: true,
    });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = () => db.findOne('cards', { listId, syncExternalId: '41' });
    expect(card().syncLastSource).toMatchObject({ assignee: '/api/v3/users/1', responsible: '/api/v3/users/2' });
    expect(card().customFields).toEqual(expect.arrayContaining([
      { _id: assignee, value: '/api/v3/users/1' }, { _id: responsible, value: '/api/v3/users/2' },
    ]));
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [
      { _id: assignee, value: '/api/v3/groups/3' }, { _id: responsible, value: '/api/v3/users/99' },
    ] } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites.map(write => write.body), db.findOne('lists', { _id: listId })?.syncWriteBackError)
      .toEqual([{ lockVersion: 7, _links: { assignee: { href: '/api/v3/groups/3' } } }]);
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('did not allow this responsible assignment');
    db.updateOne('cards', { _id: card()._id }, { $set: { customFields: [{ _id: responsible, value: '/api/v3/users/4' }] } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[1]?.body).toEqual({ lockVersion: 8,
      _links: { assignee: { href: null }, responsible: { href: '/api/v3/users/4' } } });
    expect(card().syncLastSource).toMatchObject({ assignee: null, responsible: '/api/v3/users/4' });
  } finally {
    writablePackage = undefined;
    openProjectWrites = undefined;
    db.deleteMany('customFields', { _id: { $in: [assignee, responsible] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OpenProject List Sync writes only allowed work package status, priority, type, budget and category values', async ({ page, user, board }) => {
  const listId = board.listIds[0];
  const categoryId = db.uid('op-writable-category');
  const budgetId = db.uid('op-writable-budget');
  const typeId = db.uid('op-writable-type');
  const fieldId = db.uid('op-writable-status');
  const priorityId = db.uid('op-writable-priority');
  db.insertOne('customFields', { _id: categoryId, boardIds: [board.boardId], type: 'text', name: 'OpenProject work package category' });
  db.insertOne('customFields', { _id: budgetId, boardIds: [board.boardId], type: 'text', name: 'OpenProject budget name' });
  db.insertOne('customFields', { _id: typeId, boardIds: [board.boardId], type: 'text', name: 'OpenProject work package type' });
  db.insertOne('customFields', { _id: priorityId, boardIds: [board.boardId], type: 'text', name: 'OpenProject work package priority' });
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'text', name: 'OpenProject work package status' });
  writablePackage = { id: 41, subject: 'Status change', lockVersion: 7,
    _links: { project: { href: '/api/v3/projects/10' }, budget: { href: null }, category: { href: null }, type: { href: '/api/v3/types/3', title: 'Feature' }, status: { href: '/api/v3/statuses/4', title: 'In progress' }, priority: { href: '/api/v3/priorities/5', title: 'Normal' } } };
  openProjectWrites = [];
  raceOpenProject = false;
  try {
    await loginWithToken(page, user.id, user.token);
    await openBoard(page, board.boardId, board.slug);
    await call(page, 'setListSyncSource', listId, {
      type: 'openproject', url: base, projectKey: 'writeback', token: 'fixture',
      fields: ['title', 'status', 'priority', 'type', 'budget', 'category', 'dueComplete'], writeBack: true,
    });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1 });
    const card = () => db.findOne('cards', { listId, syncExternalId: '41' });
    const edit = (value, priority = 'Normal', type = 'Feature', budget = null, category = null) => db.updateOne('cards', { _id: card()._id }, {
      $set: { customFields: [{ _id: fieldId, value }, { _id: priorityId, value: priority }, { _id: typeId, value: type }, ...(budget ? [{ _id: budgetId, value: budget }] : []), ...(category ? [{ _id: categoryId, value: category }] : [])] },
    });
    edit('Unavailable', 'Normal', 'Feature', null, 'Ambiguous');
    db.updateOne('cards', { _id: card()._id }, { $set: { title: 'Edited title' } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites).toHaveLength(1);
    expect(openProjectWrites[0].body).toEqual({ lockVersion: 7, subject: 'Edited title' });
    expect(writablePackage._links.status.title).toBe('In progress');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('unique allowed transition');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('category as a unique allowed value');
    edit('Done', 'High', 'Bug', 'Operations', 'Release');
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites).toHaveLength(2);
    expect(openProjectWrites[1].body).toEqual({ lockVersion: 8, _links: { budget: { href: '/api/v3/budgets/12' }, category: { href: '/api/v3/categories/14' }, type: { href: '/api/v3/types/9' }, status: { href: '/api/v3/statuses/6' }, priority: { href: '/api/v3/priorities/7' } } });
    expect(card().syncLastSource).toMatchObject({ status: 'Done', priority: 'High', type: 'Bug', budget: 'Operations', category: 'Release' });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites).toHaveLength(2);
    edit('Done', 'High', 'Bug');
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[2].body).toEqual({ lockVersion: 9, _links: { budget: { href: null }, category: { href: null } } });
    expect(card().syncLastSource.budget).toBeNull();
    expect(card().syncLastSource.category).toBeNull();
    expect(card().dueComplete).toBe(true);
    db.updateOne('cards', { _id: card()._id }, { $set: { dueComplete: false } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[3].body).toEqual({ lockVersion: 10, _links: { status: { href: '/api/v3/statuses/4' } } });
    expect(card().syncLastSource).toMatchObject({ status: 'In progress', dueComplete: false });
    db.updateOne('cards', { _id: card()._id }, { $set: { dueComplete: true } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[4].body).toEqual({ lockVersion: 11, _links: { status: { href: '/api/v3/statuses/6' } } });
    expect(card().syncLastSource).toMatchObject({ status: 'Done', dueComplete: true });
    edit('Done', 'High', 'Bug', 'Operations', 'Release');
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites).toHaveLength(6);
    writablePackage.requireBudget = true;
    edit('Done', 'High', 'Bug');
    db.updateOne('cards', { _id: card()._id }, { $set: { title: 'Update with a required budget' } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[6].body).toEqual({ lockVersion: 13, subject: 'Update with a required budget',
      _links: { category: { href: null } } });
    expect(card().syncLastSource).toMatchObject({ budget: 'Operations', category: null });
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('budget as writable and optional');
    writablePackage.readonly = true;
    db.updateOne('cards', { _id: card()._id }, { $set: { title: 'Local read-only edit', dueComplete: false } });
    await call(page, 'syncListNow', listId);
    expect(openProjectWrites[7].body).toEqual({ lockVersion: 14, _links: { status: { href: '/api/v3/statuses/4' } } });
    expect(card().syncLastSource).toMatchObject({ status: 'In progress', dueComplete: false });
    expect(card().title).toBe('Local read-only edit');
    expect(writablePackage.subject).toBe('Update with a required budget');
    expect(db.findOne('lists', { _id: listId }).syncWriteBackError).toContain('only allows status changes');
  } finally {
    db.deleteMany('customFields', { _id: { $in: [fieldId, priorityId, typeId, budgetId, categoryId] } });
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('OneNote notebooks can be configured as a read-only List Sync source', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  await call(page, 'setListSyncSource', listId, { type: 'onenote', projectKey: 'fixture-notebook',
    token: 'fixture', fields: ['title', 'description', 'subtasks'], writeBack: false, enabled: false });
  try {
    await openSync(page, listId);
    await expect(page.locator('.js-list-sync-type')).toHaveValue('onenote');
    await expect(page.locator('.js-list-sync-find')).toBeVisible();
    await expect(page.locator('[data-field="subtasks"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-operation="writeBack"]')).toHaveCount(0);
    expect(db.findOne('lists', { _id: listId }).syncSource).toMatchObject({
      type: 'onenote', url: 'https://graph.microsoft.com', projectKey: 'fixture-notebook',
    });
  } finally {
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Teams channels can be configured as a read-only List Sync source', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  await call(page, 'setListSyncSource', listId, { type: 'teams', projectKey: 'channel:fixture-team:fixture-channel',
    token: 'fixture', fields: ['title', 'description', 'comments'], writeBack: false, enabled: false });
  try {
    await openSync(page, listId);
    await expect(page.locator('.js-list-sync-type')).toHaveValue('teams');
    await expect(page.locator('.js-list-sync-find')).toBeVisible();
    await expect(page.locator('[data-field="comments"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-operation="writeBack"]')).toHaveCount(0);
    expect(db.findOne('lists', { _id: listId }).syncSource).toMatchObject({
      type: 'teams', url: 'https://graph.microsoft.com', projectKey: 'channel:fixture-team:fixture-channel',
    });
  } finally {
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('Google Keep can be configured as a read-only List Sync source', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  await call(page, 'setListSyncSource', listId, { type: 'googlekeep', projectKey: 'all',
    token: 'fixture', fields: ['title', 'description'], writeBack: true, archiveCards: true, enabled: false });
  try {
    await openSync(page, listId);
    await expect(page.locator('.js-list-sync-type')).toHaveValue('googlekeep');
    await expect(page.locator('.js-list-sync-find')).toBeVisible();
    await expect(page.locator('[data-field="description"] .materialCheckBox')).toHaveClass(/is-checked/);
    await expect(page.locator('[data-operation="writeBack"], [data-operation="archiveCards"]')).toHaveCount(0);
    expect(db.findOne('lists', { _id: listId }).syncSource).toMatchObject({
      type: 'googlekeep', url: 'https://keep.googleapis.com', projectKey: 'all', archiveCards: false,
    });
  } finally {
    db.deleteMany('listSyncCredentials', { listId });
  }
});

test('List Sync provider capabilities control project lookup and write-back choices', async ({ boardPage: page, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  await openSync(page, listId);
  const provider = page.locator('.js-list-sync-type');
  const lookup = page.locator('.js-list-sync-find');
  const writeBack = page.locator('[data-operation="writeBack"]');
  const url = page.locator('.js-list-sync-url');

  await provider.selectOption('notionapi');
  const notionDependencies = page.locator('.js-toggle-sync-field[data-field="dependencies"]');
  await notionDependencies.click();
  await expect(notionDependencies.locator('.materialCheckBox')).toHaveClass(/is-checked/);
  const notionLabels = page.locator('.js-toggle-sync-field[data-field="labels"]');
  await notionLabels.click();
  await expect(notionLabels.locator('.materialCheckBox')).toHaveClass(/is-checked/);
  await page.locator('.js-toggle-sync-field[data-field="estimate"]').click();
  await expect(page.locator('.js-list-sync-estimate-field')).toBeVisible();
  const notionSpent = page.locator('.js-toggle-sync-field[data-field="spentTime"]');
  await expect(notionSpent).toBeVisible();
  await notionSpent.click();
  await expect(notionSpent.locator('.materialCheckBox')).toHaveClass(/is-checked/);
  await expect(page.locator('[data-field="notionPeople"]')).toContainText('Members');
  const notionCompletion = page.locator('.js-toggle-sync-field[data-field="dueComplete"]');
  await expect(notionCompletion).toBeVisible();
  await notionCompletion.click();
  await expect(notionCompletion.locator('.materialCheckBox')).toHaveClass(/is-checked/);
  await expect(page.locator('.js-toggle-sync-field[data-field="startDate"]')).toBeVisible();
  const notionDue = page.locator('.js-toggle-sync-field[data-field="dueDate"]');
  await notionDue.click();
  await expect(notionDue.locator('.materialCheckBox')).toHaveClass(/is-checked/);

  await provider.selectOption({ label: 'GitHub' });
  await expect(lookup).toHaveCount(0);
  await expect(writeBack).toHaveCount(0);
  await expect(url).toBeVisible();

  await provider.selectOption({ label: 'Google Tasks' });
  await expect(lookup).toBeVisible();
  await expect(writeBack).toContainText('WeKan → Google Tasks');
  await expect(url).toHaveCount(0);

  await provider.selectOption({ label: 'Jira' });
  await expect(lookup).toBeVisible();
  await expect(writeBack).toContainText('WeKan → Jira');
  await expect(url).toBeVisible();

  await provider.selectOption({ label: 'KanbanFlow' });
  await expect(lookup).toBeVisible();
  await expect(writeBack).toHaveCount(0);

  await provider.selectOption({ label: 'Notion (API)' });
  await expect(lookup).toBeVisible();
  const description = page.locator('.js-toggle-sync-field[data-field="description"]');
  await expect(description).toBeVisible();
  const checkbox = description.locator('.materialCheckBox');
  const wasChecked = (await checkbox.getAttribute('class')).includes('is-checked');
  await description.click();
  if (wasChecked) await expect(checkbox).not.toHaveClass(/is-checked/);
  else await expect(checkbox).toHaveClass(/is-checked/);
  await expect(url).toHaveCount(0);
  const labels = page.locator('.js-toggle-sync-field[data-field="labels"]');
  await expect(labels).toBeVisible();
  await labels.click();
  await expect(labels.locator('.materialCheckBox')).toHaveClass(/is-checked/);
  await expect(page.locator('.js-toggle-sync-field[data-field="startDate"]')).toBeVisible();
  await expect(page.locator('.js-toggle-sync-field[data-field="dueDate"]')).toBeVisible();
  const dependencies = page.locator('.js-toggle-sync-field[data-field="dependencies"]');
  await expect(dependencies).toBeVisible();
  await dependencies.click();
  await expect(dependencies.locator('.materialCheckBox')).toHaveClass(/is-checked/);
  const completion = page.locator('.js-toggle-sync-field[data-field="dueComplete"]');
  await expect(completion).toBeVisible();
  await completion.click();
  await expect(completion.locator('.materialCheckBox')).toHaveClass(/is-checked/);
  await expect(writeBack).toHaveCount(0);
});

test('Focalboard List Sync discovers and syncs a selected column', async ({ boardPage: page, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  await openSync(page, listId);
  await page.locator('.js-list-sync-type').selectOption({ label: 'Focalboard' });
  await page.locator('.js-list-sync-url').fill(base + '/focalboard');
  await page.locator('.js-list-sync-token').fill('focalboard-fixture');
  await page.locator('.js-list-sync-find').click();
  await expect(page.locator('.js-list-sync-project-key')).toHaveValue('release-board');

  await page.locator('.js-list-sync-find-columns').click();
  const options = page.locator('.js-list-sync-found option');
  await expect(options.filter({ hasText: 'Same name' })).toHaveText([
    'Same name (status/review)', 'Same name (status/done)',
  ]);
  await expect(options.filter({ hasText: 'No Status' })).toHaveCount(1);
  await page.locator('.js-list-sync-found').selectOption('release-board/status/done');
  await expect(page.locator('.js-list-sync-project-key')).toHaveValue('release-board/status/done');
  await page.locator('.js-list-sync-save').click();
  await expect.poll(() => db.findOne('lists', { _id: listId })?.syncSource?.projectKey).toBe('release-board/status/done');

  await call(page, 'syncListNow', listId);
  await expect(page.locator('.minicard-title', { hasText: 'Done card' })).toBeVisible();
  expect(db.find('cards', { listId, syncSourceType: 'focalboardapi' }).map(card => card.syncExternalId)).toEqual(['done-card']);
});

test('Taiga List Sync looks up a project and updates cards and their parent links', async ({ boardPage: page, board }) => {
  const listId = db.find('lists', { boardId: board.boardId })[0]._id;
  taigaStoryTitle = 'Taiga story';
  taigaTaskParent = 11;
  taigaFile = { id: 8, project: 7, object_id: 11, name: 'seal.txt', modified_date: '2026-11-30T12:00:00Z' };
  taigaFileError = false;
  taigaHistory = [{ id: '00aa1234-1234-1234-1234-123456789abc', comment: 'Synced Taiga note',
    user: { username: 'ann', name: 'Ann' }, created_at: '2026-11-30T12:00:00Z' }];
  db.updateOne('boards', { _id: board.boardId }, { $set: { syncEffectsEnabled: true } });
  await openSync(page, listId);
  await page.locator('.js-list-sync-type').selectOption({ label: 'Taiga' });
  await page.locator('.js-list-sync-url').fill(`${base}/taiga`);
  await page.locator('.js-list-sync-token').fill('taiga-fixture');
  await page.locator('.js-list-sync-find').click();
  await expect(page.locator('.js-list-sync-found option', { hasText: 'Taiga fixture' })).toHaveCount(1);
  await page.locator('.js-list-sync-found').selectOption('7');
  const subtasks = page.locator('.js-toggle-sync-field[data-field="subtasks"]');
  if (await subtasks.locator('.is-checked').count() === 0) await subtasks.click();
  await page.locator('.js-toggle-sync-field[data-field="comments"]').click();
  await page.locator('.js-toggle-sync-field[data-field="attachments"]').click();
  await page.locator('.js-list-sync-save').click();
  await expect.poll(() => db.findOne('lists', { _id: listId })?.syncSource?.projectKey).toBe('7');
  expect(JSON.stringify(db.findOne('lists', { _id: listId }))).not.toContain('taiga-fixture');

  expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 2 });
  await expect(page.locator('.minicard-title', { hasText: 'Taiga story' })).toBeVisible();
  const story = db.findOne('cards', { listId, syncExternalId: 'us-1' });
  const task = db.findOne('cards', { listId, syncExternalId: 'task-2' });
  expect(task.parentId).toBe(story._id);
  const comments = () => db.find('card_comments', { cardId: story._id });
  expect(comments().map(comment => comment.text)).toEqual(['Ann: Synced Taiga note']);
  const commentId = comments()[0]._id;
  const attachments = () => db.find('attachments', { 'meta.cardId': story._id, deletedAt: { $exists: false } });
  expect(attachments()).toMatchObject([{ name: 'seal.txt', meta: { syncUrl: 'userstories/attachments/8' } }]);
  taigaHistory[0].comment = 'Edited Taiga note';

  taigaStoryTitle = 'Revised Taiga story';
  taigaTaskParent = null;
  expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 0, updated: 1 });
  await expect(page.locator('.minicard-title', { hasText: 'Revised Taiga story' })).toBeVisible();
  expect(db.findOne('cards', { _id: task._id }).parentId).toBeFalsy();
  expect(comments()).toMatchObject([{ _id: commentId, text: 'Ann: Edited Taiga note' }]);
  taigaHistory[0].delete_comment_date = '2026-11-30T14:00:00Z';
  await call(page, 'syncListNow', listId);
  expect(comments()).toEqual([]);
  expect(attachments()).toHaveLength(1);
  const old = attachments()[0];
  const localId = 'taiga-local-attachment';
  db.insertOne('attachments', { _id: localId, name: 'local.txt', meta: { cardId: story._id, boardId: board.boardId } });
  taigaFile.name = 'revised-seal.txt';
  taigaFile.modified_date = '2026-11-30T13:00:00Z';
  taigaFileError = true;
  expect(await call(page, 'previewCardListSync', story._id)).toMatchObject({
    canApply: true, preview: { items: [{ externalId: 'us-1', fields: ['attachments'] }] },
  });
  const neighbor = db.findOne('cards', { _id: task._id });
  expect(await call(page, 'syncCardNow', story._id)).toMatchObject({ updated: 0, details: { failedFiles: 1 } });
  expect(attachments().map(file => file.name).sort()).toEqual(['local.txt', 'seal.txt']);
  taigaFileError = false;
  expect(await call(page, 'syncCardNow', story._id)).toMatchObject({ updated: 1, details: { files: 1 } });
  expect(db.findOne('cards', { _id: task._id })).toEqual(neighbor);
  expect(attachments().map(file => file.name).sort()).toEqual(['local.txt', 'revised-seal.txt']);
  expect(db.findOne('attachments', { _id: old._id }).deletedAt).toBeTruthy();
  taigaFile = null;
  expect(await call(page, 'syncSwimlaneNow', story.swimlaneId)).toMatchObject([{ updated: 1 }]);
  expect(attachments().map(file => file._id)).toEqual([localId]);
});

test('OpenProject List Sync conflict preview distinguishes repeated hierarchy choices by branch', async ({ boardPage: page, board }) => {
  const listId = board.listIds[0];
  const fieldId = db.uid('op-hierarchy-conflict');
  const href = id => '/api/v3/custom_field_items/' + id;
  const item = (id, label, parent) => ({ label, weight: null, _links: {
    self: { href: href(id) }, ...(parent ? { parent: { href: href(parent) } } : {}),
  } });
  db.insertOne('customFields', { _id: fieldId, boardIds: [board.boardId], type: 'dropdown', name: 'Impact',
    settings: { dropdownItems: [{ _id: 'initial', name: 'High', openProjectHref: href(30) }] } });
  hierarchySelection = href(30);
  hierarchyExtraOptions = [item(32, 'Engineering'), item(33, 'Product'), item(34, 'Review', 32), item(35, 'Review', 33)];
  try {
    await call(page, 'setListSyncSource', listId, { type: 'openproject', url: base, projectKey: '12',
      token: 'fixture', fields: ['title', 'openProjectHierarchy'] });
    expect(await call(page, 'syncListNow', listId)).toMatchObject({ created: 1, hierarchyCardsUpdated: 1 });
    const options = db.findOne('customFields', { _id: fieldId }).settings.dropdownItems;
    const engineering = options.find(option => option.openProjectHref === href(34));
    const product = options.find(option => option.openProjectHref === href(35));
    const card = db.findOne('cards', { listId, syncExternalId: '1' });
    db.updateOne('cards', { _id: card._id }, { $set: { customFields: [{ _id: fieldId, value: engineering._id }] } });
    hierarchySelection = href(35);
    const [conflict] = (await call(page, 'previewListSync', listId)).conflicts;
    expect(conflict).toMatchObject({ fieldName: 'Impact', local: 'Engineering › Review', incoming: 'Product › Review' });
    expect(await call(page, 'resolveListSyncConflict', listId, {
      cardId: card._id, field: conflict.field, fingerprint: conflict.fingerprint, choice: 'source',
    })).toMatchObject({ resolved: true });
    expect(db.getCard(card._id).customFields).toContainEqual({ _id: fieldId, value: product._id });
  } finally {
    hierarchySelection = undefined;
    hierarchyExtraOptions = undefined;
  }
});

for (const [provider, type, option, projectKey = 'P1'] of [
  ['Todoist', 'todoistapi', 'todoistCompletionWriteBack'],
  ['Google Tasks', 'googletasks', 'googleTasksCompletionWriteBack'],
  ['Microsoft To Do', 'mstodo', 'msTodoCompletionWriteBack'],
  ['Trello', 'trellolist', 'trelloArchiveWriteBack', '111111111111111111111111'],
  ['GitLab', 'gitlab', 'gitlabArchiveWriteBack', 'team/app'],
]) {
  test(`independent ${provider} completion stays available after archiving a linked card`, async ({ boardPage: page, board }) => {
    const [listId] = board.listIds;
    const { _id: swimlaneId } = db.findOne('swimlanes', { boardId: board.boardId });
    const cardId = db.uid('scoped-completion');
    const sourceKey = syncSourceKey({ type, projectKey, ...(type === 'gitlab' ? { url: base } : {}) });
    const externalId = { trellolist: '222222222222222222222222', gitlab: '7' }[type] || 'T1';
    const gitlabBaseline = { title: 'Linked task', description: 'Source: #7' };
    db.insertOne('cards', { _id: cardId, boardId: board.boardId, listId, swimlaneId, title: 'Linked task',
      archived: false, sort: 0, syncSourceType: type, syncSourceKey: sourceKey, syncExternalId: externalId,
      ...(type === 'gitlab' ? { description: gitlabBaseline.description, syncLastSource: gitlabBaseline } : {}) });
    const settingsKeys = [];
    if (type === 'gitlab') gitlabScopedIssue = { issue: { iid: 7, id: 70, title: 'Linked task', description: '', state: 'opened' }, calls: [] };
    try {
      settingsKeys.push((await call(page, 'getScopedSyncSettings', 'card', cardId))[0].key);
      await navigateInApp(page, `/b/${board.boardId}/${board.slug}/${cardId}`);
      await page.locator('.js-open-card-details-menu:visible').first().click();
      await page.locator('.js-card-sync-settings').click();
      const form = page.locator('.js-scoped-sync-settings');
      await form.locator('[name="sourceKey"]').selectOption(sourceKey);
      await form.locator('[name="writeBack"]').check();
      if (type === 'todoistapi') {
        await expect(form.locator('[name="todoistOccurrenceWriteBack"]')).not.toBeChecked();
      }
      await form.locator(`[name="${option}"]`).check();
      if (type === 'trellolist') {
        await expect(form.locator('[name="username"]')).toHaveAttribute('placeholder', /Trello API key/);
        await form.locator('[name="username"]').fill('scope-key');
      }
      await form.locator('[name="token"]').fill('fixture');
      await form.getByRole('button', { name: 'Save' }).click();
      await expect(page.locator('.js-pop-over')).toContainText('Saved.');
      const [cardSettings] = await call(page, 'getScopedSyncSettings', 'card', cardId);
      expect(cardSettings[option]).toBe(true);
      expect(cardSettings.todoistOccurrenceWriteBack).toBeUndefined();

      const [laneSettings] = await call(page, 'getScopedSyncSettings', 'swimlane', swimlaneId);
      settingsKeys.push(laneSettings.key);
      await call(page, 'setScopedSyncSettings', 'swimlane', swimlaneId, listId, {
        key: laneSettings.key, version: laneSettings.version, sourceKey, fields: ['title'],
        archiveCards: false, writeBack: true, [option]: true, token: type === 'gitlab' ? 'lane-fixture' : 'fixture',
        ...(type === 'trellolist' ? { username: 'scope-key' } : {}),
      });
      db.updateOne('cards', { _id: cardId }, { $set: { archived: true, archivedAt: new Date() } });
      await openBoard(page, board.boardId, board.slug);
      await page.locator('.js-open-swimlane-menu:visible').first().click();
      await expect(page.locator('.js-preview-swimlane-sync')).toBeVisible();

      await openBoard(page, board.boardId, board.slug);
      await navigateInApp(page, `/b/${board.boardId}/${board.slug}/${cardId}`);
      await page.locator('.js-open-card-details-menu:visible').first().click();
      await expect(page.locator('.js-preview-card-sync')).toBeVisible();
      if (type === 'gitlab') {
        expect((await call(page, 'syncCardNow', cardId)).error).toBeUndefined();
        expect(gitlabScopedIssue.issue.state).toBe('closed');
        db.updateOne('cards', { _id: cardId }, { $set: { archived: false } });
        const [laneRun] = await call(page, 'syncSwimlaneNow', swimlaneId);
        expect(laneRun.error).toBeUndefined();
        expect(gitlabScopedIssue.issue.state).toBe('opened');
        expect(gitlabScopedIssue.calls.filter(([, path]) => path.endsWith('/7'))).toEqual([
          ['GET', '/api/v4/projects/team%2Fapp/issues/7', 'fixture'],
          ['PUT', '/api/v4/projects/team%2Fapp/issues/7', 'fixture'],
          ['GET', '/api/v4/projects/team%2Fapp/issues/7', 'lane-fixture'],
          ['PUT', '/api/v4/projects/team%2Fapp/issues/7', 'lane-fixture'],
        ]);
      }
    } finally {
      if (type === 'gitlab') gitlabScopedIssue = undefined;
      db.deleteMany('scopedSyncSettings', { _id: { $in: settingsKeys } });
      db.deleteMany('cards', { _id: cardId });
    }
  });
}
