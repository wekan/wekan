'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
function harness(responses){
 const calls=[];const context={URL,Buffer,AbortController,setTimeout,clearTimeout,process:{env:{}},...require('../models/lib/listSyncIssueDetails.js'),
    ...require('../models/lib/jiraVotes.js'),
    ...require('../models/lib/jiraImportVisibility.js'),
 // SyncBleed: every request goes through the SSRF guard; stub it in its place.
 fetchSafe:async(url,options)=>{calls.push({url,options});const response=responses.shift();if(!response)throw new Error('Unexpected request');if(response.error)throw new Error(response.error);return {ok:(response.status || 200) < 400,status:response.status || 200,headers:new Headers(response.headers),json:async()=>response.body};}};
 vm.createContext(context);vm.runInContext(fs.readFileSync('server/lib/listSyncFetch.js','utf8').replace(/^import .*$/gm,'').replace(/export /g,''),context);
 return {context,calls};
}
const config={url:'https://tracker.example',projectKey:'team/project'};const credential={username:'test',token:'test-token'};
test('Jira fetches all offset pages using the actual returned count',async()=>{
 const {context,calls}=harness([{body:{startAt:0,total:3,issues:[{key:'A',fields:{security:null}}]}},{body:{startAt:1,total:3,issues:[{key:'B',fields:{security:null}},{key:'C',fields:{security:null}}]}}]);
 const result=await context.fetchJiraIssues(config,credential);
 assert.equal(result.issues.length,3);assert.equal(new URL(calls[1].url).searchParams.get('startAt'),'1');
});
test('Jira rejects incomplete, inconsistent or malformed later pages',async()=>{
 for(const second of [{startAt:1,total:2,issues:[]},{startAt:0,total:2,issues:[{key:'B',fields:{security:null}}]},{startAt:1,total:3,issues:[{key:'B',fields:{security:null}}]},{}]){
  const {context}=harness([{body:{startAt:0,total:2,issues:[{key:'A',fields:{security:null}}]}},{body:second}]);
  await assert.rejects(context.fetchJiraIssues(config,credential),/pagination/);
 }
 const {context}=harness([{body:{startAt:0,total:0,issues:[]}}]);
 assert.equal((await context.fetchJiraIssues(config,credential)).issues.length,0);
});
test('GitHub, Gitea and GitLab follow Link pagination even with short pages',async()=>{
 for(const name of ['fetchGithubIssues','fetchGiteaIssues','fetchGitlabIssues']){
  const origin=name==='fetchGithubIssues'?'https://api.github.com':'https://tracker.example';
  const {context,calls}=harness([{body:[{id:1}],headers:{link:`<${origin}/next?page=2>; rel="next"`}},{body:[{id:2}]}]);
  assert.equal((await context[name](config,credential)).length,2);assert.equal(calls.length,2);
  assert.deepEqual(calls[0].options.headers,calls[1].options.headers);
  assert.equal(calls[1].options.maxRedirects,0);
 }
});
test('public GitHub Sync sends the required User-Agent without an authorization header', async () => {
  const { context, calls } = harness([{ body: [{ id: 1 }] }]);
  assert.equal((await context.fetchGithubIssues(config, {})).length, 1);
  assert.equal(calls[0].options.headers['User-Agent'], 'WeKan');
  assert.equal(Object.hasOwn(calls[0].options.headers, 'Authorization'), false);
});
test('GitLab supports X-Next-Page and later fetch failures return no partial result',async()=>{
 const {context,calls}=harness([{body:[{id:1}],headers:{'x-next-page':'2'}},{body:[{id:2}]}]);
 assert.equal((await context.fetchGitlabIssues(config,credential)).length,2);assert.match(calls[1].url,/page=2/);
 const failed=harness([{body:[{id:1}],headers:{'x-next-page':'2'}},{error:'offline'}]);
 await assert.rejects(failed.context.fetchGitlabIssues(config,credential),/offline/);
});
test('pagination rejects foreign origins, cycles, malformed pages and item overflow',async()=>{
 const foreign=harness([{body:[{id:1}],headers:{link:'<https://other.example/page>; rel="next"'}}]);
 await assert.rejects(foreign.context.fetchGiteaIssues(config,credential),/origin/);assert.equal(foreign.calls.length,1);
 const cycle=harness([{body:[],headers:{'x-next-page':'2'}},{body:[],headers:{'x-next-page':'2'}}]);
 await assert.rejects(cycle.context.fetchGitlabIssues(config,credential),/did not finish/);
 const malformed=harness([{body:{error:'failure'}}]);await assert.rejects(malformed.context.fetchGithubIssues(config,credential),/Invalid sync/);
 const overflow=harness([{body:{startAt:0,total:100001,issues:[]}}]);await assert.rejects(overflow.context.fetchJiraIssues(config,credential),/limit/);
});

test('advertised array totals cannot silently truncate when next links are missing',async()=>{
 const partial=harness([{body:[{id:1}],headers:{'x-total-count':'2'}}]);
 await assert.rejects(partial.context.fetchGiteaIssues(config,credential),/Incomplete/);
 const complete=harness([{body:[{id:1}],headers:{'x-total':'1'}}]);
 assert.equal((await complete.context.fetchGitlabIssues(config,credential)).length,1);
});

test('Jira Cloud uses enhanced search, explicit fields and opaque page tokens',async()=>{
 const {context,calls}=harness([{body:{issues:[{key:'A',fields:{security:null}}],isLast:false,nextPageToken:'a+/= &b'}},{body:{issues:[{key:'B',fields:{security:null}}],isLast:true}}]);
 const result=await context.fetchJiraIssues({...config,url:'https://team.atlassian.net'},credential);
 assert.equal(result.issues.length,2);
 const first=new URL(calls[0].url),second=new URL(calls[1].url);
 assert.equal(first.pathname,'/rest/api/3/search/jql');
 assert.equal(first.searchParams.get('jql'),'project=team/project');
 assert.ok(first.searchParams.get('fields').includes('description'));
 assert.equal(second.searchParams.get('nextPageToken'),'a+/= &b');
 assert.equal(second.searchParams.has('startAt'),false);
});
test('Jira Cloud refuses missing termination metadata and repeating tokens',async()=>{
 for(const body of [{issues:[]},{issues:[],isLast:false},{issues:[],isLast:false,nextPageToken:42}]){
  const {context}=harness([{body}]);
  await assert.rejects(context.fetchJiraIssues({...config,url:'https://team.atlassian.net'},credential),/pagination/);
 }
 const loop=harness([{body:{issues:[],isLast:false,nextPageToken:'same'}},{body:{issues:[],isLast:false,nextPageToken:'same'}}]);
 await assert.rejects(loop.context.fetchJiraIssues({...config,url:'https://team.atlassian.net'},credential),/repeating/);
 const empty=harness([{body:{issues:[],isLast:true}}]);
 assert.equal((await empty.context.fetchJiraIssues({...config,url:'https://team.atlassian.net'},credential)).issues.length,0);
});
test('Jira Cloud and Data Center Sync reject duplicate and missing issue keys across pages', async () => {
  for (const cloud of [false, true]) {
    const source = cloud ? { ...config, url: 'https://team.atlassian.net' } : config;
    const first = { issues: [{ key: 'A', fields: { security: null } }], startAt: 0, total: 2, isLast: false, nextPageToken: 'next' };
    for (const issue of [{ key: 'A' }, {}, { key: ' ' }]) {
      const second = { issues: [issue && { ...issue, fields: { security: null } }], startAt: 1, total: 2, isLast: true };
      const { context, calls } = harness([{ body: first }, { body: second }]);
      await assert.rejects(context.fetchJiraIssues(source, credential), /Invalid or repeated Jira issue key/);
      assert.equal(calls.length, 2);
    }
  }
});

test('Jira Cloud and Data Center Sync reject a repeated issue ID under a different key', async () => {
  for (const url of ['https://team.atlassian.net', config.url]) {
    const { context, calls } = harness([
      { body: { issues: [{ id: '42', key: 'A', fields: { security: null } }], startAt: 0, total: 2, isLast: false, nextPageToken: 'next' } },
      { body: { issues: [{ id: 42, key: 'B', fields: { security: null } }], startAt: 1, total: 2, isLast: true } },
    ]);
    await assert.rejects(context.fetchJiraIssues({ ...config, url }, credential), /Repeated Jira issue ID/);
    assert.equal(calls.length, 2);
  }
});

test('Jira search requests the selected aggregate time fields in Cloud and Data Center', async () => {
  for (const [url, body] of [
    ['https://team.atlassian.net', { issues: [], isLast: true }],
    ['https://tracker.example', { issues: [], startAt: 0, total: 0 }],
  ]) {
    const { context, calls } = harness([{ body }]);
    await context.fetchJiraIssues({ ...config, url, fields: ['jiraAggregateTimeSpent', 'jiraAggregateProgressElapsed', 'jiraAggregateProgressTotal'] }, credential);
    const requested = new URL(calls[0].url).searchParams.get('fields').split(',');
    assert.ok(requested.includes('aggregatetimespent'));
    assert.ok(!requested.includes('aggregatetimeoriginalestimate'));
    assert.equal(requested.filter(field => field === 'aggregateprogress').length, 1);
    assert.ok(!requested.includes('progress'));
  }
});

test('Jira Cloud requests status category change time only when selected', async () => {
  for (const fields of [[], ['jiraStatusCategoryChangedTimestamp']]) {
    const { context, calls } = harness([{ body: { issues: [], isLast: true } }]);
    await context.fetchJiraIssues({ ...config, url: 'https://team.atlassian.net', fields }, credential);
    const requested = new URL(calls[0].url).searchParams.get('fields').split(',');
    assert.equal(requested.includes('statuscategorychangedate'), fields.length > 0);
  }
});

test('Jira Cloud requests the mapped estimate field and refuses invalid field IDs before fetching',async()=>{
 const {context,calls}=harness([{body:{issues:[],isLast:true}}]);
 await context.fetchJiraIssues({...config,url:'https://team.atlassian.net',estimateFieldId:'customfield_100'},credential);
 for (const field of ['customfield_100', 'timetracking', 'timeoriginalestimate', 'timeestimate']) {
  assert.ok(new URL(calls[0].url).searchParams.get('fields').split(',').includes(field));
 }
 const invalid=harness([]);
 await assert.rejects(invalid.context.fetchJiraIssues({...config,url:'https://team.atlassian.net',estimateFieldId:'summary,password'},credential),/Invalid Jira estimate field/);
 assert.equal(invalid.calls.length,0);
});

test('repository member Sync uses the configured origin and verifies the returned account', async () => {
  for (const [type, method, path, issueId, email] of [
    ['github', 'fetchGithubIssues', '/user/12', { number: 1 }, { email: 'member@example.test' }],
    ['gitea', 'fetchGiteaIssues', '/api/v1/users/member', { number: 1 }, { email: 'member@example.test' }],
    ['forgejo', 'fetchGiteaIssues', '/api/v1/users/member', { number: 1 }, { email: 'member@example.test' }],
    ['gitlab', 'fetchGitlabIssues', '/api/v4/users/12', { iid: 1, confidential: false }, { public_email: 'member@example.test' }],
  ]) {
    const assignees = [{ id: 12, login: 'member', url: 'https://other.example/untrusted' }];
    const issues = [{ ...issueId, assignees }, { ...issueId, [type === 'gitlab' ? 'iid' : 'number']: 2, assignees }];
    const source = { ...config, type, fields: ['repositoryPeople'] };
    const accepted = harness([{ body: issues }, { body: { id: 12, ...email } }]);
    const result = await accepted.context[method](source, credential);
    assert.deepEqual([...result.memberSnapshots], [
      ['1', { emails: ['member@example.test'], complete: true }],
      ['2', { emails: ['member@example.test'], complete: true }],
    ]);
    assert.deepEqual(accepted.calls[1].options.headers, accepted.calls[0].options.headers);
    assert.equal(new URL(accepted.calls[1].url).pathname, path);
    assert.equal(new URL(accepted.calls[1].url).origin, new URL(accepted.calls[0].url).origin);
    assert.equal(accepted.calls.length, 2);

    for (const profile of [{ status: 404 }, { body: { id: 99, ...email } }]) {
      const withheld = harness([{ body: issues }, profile]);
      assert.deepEqual((await withheld.context[method](source, credential)).memberSnapshots.get('1'),
        { emails: [], complete: false });
    }
  }
});

test('repository member Sync skips pull requests and clears confidential GitLab memberships without profile lookups', async () => {
  const hidden = harness([{ body: [
    { iid: 1, confidential: true, assignees: [{ id: 12 }] },
    { iid: 2, assignees: [{ id: 13 }] },
    { iid: 3, confidential: false, assignees: [] },
  ] }]);
  const gitlab = await hidden.context.fetchGitlabIssues({ ...config, type: 'gitlab', fields: ['repositoryPeople'] }, credential);
  assert.deepEqual([...gitlab.memberSnapshots], [
    ['1', { emails: [], complete: true }], ['3', { emails: [], complete: true }],
  ]);
  assert.equal(hidden.calls.length, 1);
  const github = harness([{ body: [
    { number: 1, pull_request: {}, assignees: [{ id: 14 }] },
    { number: 2, assignees: [] },
  ] }]);
  assert.deepEqual([...(await github.context.fetchGithubIssues({
    ...config, type: 'github', fields: ['repositoryPeople'],
  }, credential)).memberSnapshots], [['2', { emails: [], complete: true }]]);
  assert.equal(github.calls.length, 1);
});

test('GitHub milestone Sync keeps the repository identity and checks the fetched scope', async () => {
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity');
  const repo = { type: 'github', projectKey: 'team/project' };
  const milestone = normalizeSyncSource({ ...repo, projectKey: 'team/project/7' });
  assert.equal(milestone.projectKey, repo.projectKey);
  assert.equal(milestone.filterId, '7');
  assert.equal(syncSourceKey(milestone), syncSourceKey(repo));
  assert.deepEqual(normalizeSyncSource(milestone), milestone);
  const match = harness([{ body: { number: 7 } }, { body: [{ number: 19, milestone: { number: 7 } }] }]);
  assert.equal((await match.context.fetchGithubIssues(milestone, {})).length, 1);
  assert.equal(new URL(match.calls[0].url).pathname, '/repos/team/project/milestones/7');
  const endpoint = new URL(match.calls[1].url);
  assert.equal(endpoint.pathname, '/repos/team/project/issues');
  assert.equal(endpoint.searchParams.get('milestone'), '7');
  assert.equal(endpoint.searchParams.get('state'), 'all');
  const missing = harness([{ status: 404, body: {} }]);
  await assert.rejects(missing.context.fetchGithubIssues(milestone, {}), /404/);
  assert.equal(missing.calls.length, 1);
  const mismatch = harness([{ body: { number: 7 } }, { body: [{ number: 20, milestone: { number: 8 } }] }]);
  await assert.rejects(mismatch.context.fetchGithubIssues(milestone, {}), /outside the configured milestone/);
});

test('GitHub Sync requires explicit null milestones for the none mapping', async () => {
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity');
  const repo = { type: 'github', projectKey: 'team/project' };
  const source = normalizeSyncSource({ ...repo, projectKey: 'team/project/none' });
  assert.equal(source.filterId, 'none');
  assert.equal(source.projectKey, repo.projectKey);
  assert.deepEqual(normalizeSyncSource(source), source);
  assert.equal(syncSourceKey(source), syncSourceKey(repo));
  assert.throws(() => normalizeSyncSource({ ...source, type: 'jira' }));
  assert.throws(() => normalizeSyncSource({ ...source, projectKey: 'team/project/7' }));
  const match = harness([{ body: [{ number: 9, milestone: null }] }]);
  assert.equal((await match.context.fetchGithubIssues(source, {})).length, 1);
  assert.equal(match.calls.length, 1);
  assert.equal(new URL(match.calls[0].url).searchParams.get('milestone'), 'none');
  for (const issue of [{ number: 8 }, { number: 8, milestone: { number: 7 } }]) {
    const bad = harness([{ body: [issue] }]);
    await assert.rejects(bad.context.fetchGithubIssues(source, {}), /outside the configured milestone/);
  }
});

test('GitLab milestone Sync uses the project milestone endpoint and validates each issue', async () => {
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity');
  const repo = { type: 'gitlab', url: 'https://tracker.example/git', projectKey: 'group/sub/project' };
  const milestone = normalizeSyncSource({ ...repo, projectKey: 'group/sub/project@42' });
  assert.equal(milestone.projectKey, repo.projectKey);
  assert.equal(milestone.filterId, '42');
  assert.equal(syncSourceKey(milestone), syncSourceKey(repo));
  assert.equal(normalizeSyncSource({ ...repo, projectKey: '123@42' }).projectKey, '123');
  assert.throws(() => normalizeSyncSource({ ...repo, projectKey: 'group/sub/project@02' }), /milestone ID/);

  const match = harness([
    { body: [{ iid: 10, milestone: { id: 42, iid: 7 } }], headers: { 'x-next-page': '2' } },
    { body: [{ iid: 11, milestone: { id: 42, iid: 7 } }] },
  ]);
  assert.equal((await match.context.fetchGitlabIssues(milestone, credential)).length, 2);
  assert.ok(match.calls.every(call =>
    new URL(call.url).pathname === '/git/api/v4/projects/group%2Fsub%2Fproject/milestones/42/issues'));
  assert.equal(match.calls[1].options.headers['PRIVATE-TOKEN'], credential.token);
  const mismatch = harness([{ body: [{ iid: 10, milestone: { id: 43, iid: 42 } }] }]);
  await assert.rejects(mismatch.context.fetchGitlabIssues(milestone, credential), /outside the configured milestone/);
});

test('GitLab, Gitea and Forgejo map issues without milestones and reject incomplete data', async () => {
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity');
  for (const type of ['gitlab', 'gitea', 'forgejo']) {
    const repo = { type, url: 'https://example.test/git', projectKey: 'team/project' };
    const source = normalizeSyncSource({ ...repo, projectKey: 'team/project@none' });
    assert.equal(source.filterId, 'none');
    assert.equal(source.projectKey, repo.projectKey);
    assert.deepEqual(normalizeSyncSource(source), source);
    assert.equal(syncSourceKey(source), syncSourceKey(repo));
    assert.throws(() => normalizeSyncSource({ ...source, projectKey: 'team/project@8' }));
    const gitlab = type === 'gitlab';
    const method = gitlab ? 'fetchGitlabIssues' : 'fetchGiteaIssues';
    const assigned = { number: 2, milestone: { id: 8 } };
    const match = harness([
      { body: [gitlab ? { iid: 1, milestone: null } : assigned], headers: { 'x-next-page': '2' } },
      { body: [{ iid: 3, number: 3, milestone: null }] },
    ]);
    const result = await match.context[method](source, credential);
    assert.deepEqual(Array.from(result, issue => issue.iid), gitlab ? [1, 3] : [3]);
    assert.equal(match.calls.length, 2);
    for (const call of match.calls) {
      const url = new URL(call.url);
      assert.ok(url.pathname.endsWith('/issues'));
      assert.equal(url.searchParams.get('milestone_id'), gitlab ? 'None' : null);
    }
    for (const issue of [{ number: 4 }, { number: 5, milestone: {} }, ...(gitlab ? [assigned] : [])]) {
      const bad = harness([{ body: [issue] }]);
      await assert.rejects(bad.context[method](source, credential), /milestone/);
    }
  }
});

test('repository milestone lookup returns persistent mapping IDs and only display names', async () => {
  const github = harness([
    { body: [{ id: 101, number: 7, title: 'Release one' }],
      headers: { link: '<https://api.github.com/repos/team/project/milestones?state=all&page=2>; rel="next"' } },
    { body: [{ id: 102, number: 8, title: 'Release two' }] },
  ]);
  const repo = { type: 'github', projectKey: 'team/project' };
  const names = await github.context.fetchSyncMilestoneChoices(repo, '');
  assert.deepEqual(JSON.parse(JSON.stringify(names)), [
    { id: 'team/project/none', name: 'milestone=none' },
    { id: 'team/project/7', name: 'Release one' }, { id: 'team/project/8', name: 'Release two' },
  ]);
  assert.equal(new URL(github.calls[0].url).searchParams.get('state'), 'all');
  assert.equal(Object.hasOwn(github.calls[0].options.headers, 'Authorization'), false);

  const gitlab = harness([{ body: [{ id: 42, iid: 3, title: 'Release one' }] }]);
  const project = { type: 'gitlab', url: 'https://tracker.example/git', projectKey: 'team/sub/project' };
  const choices = await gitlab.context.fetchSyncMilestoneChoices(project, 'fixture');
  assert.deepEqual(JSON.parse(JSON.stringify(choices)), [{ id: 'team/sub/project@none', name: 'milestone=none' }, { id: 'team/sub/project@42', name: 'Release one' }]);
  assert.equal(new URL(gitlab.calls[0].url).pathname, '/git/api/v4/projects/team%2Fsub%2Fproject/milestones');

  const duplicate = harness([{ body: [{ number: 7, title: 'One' }, { number: 7, title: 'Two' }] }]);
  await assert.rejects(duplicate.context.fetchSyncMilestoneChoices(repo, ''), /repeated milestone/);
});

test('Gitea and Forgejo milestone lookup and Sync use the stable ID after a rename', async () => {
  const { normalizeSyncSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity');
  for (const type of ['gitea', 'forgejo']) {
    const repo = { type, url: 'https://tracker.example/git', projectKey: 'team/project' };
    const milestone = normalizeSyncSource({ ...repo, projectKey: 'team/project@7' });
    assert.equal(syncSourceKey(milestone), syncSourceKey(repo));
    assert.equal(milestone.filterId, '7');
    assert.throws(() => normalizeSyncSource({ ...repo, projectKey: 'team/..@7' }), /milestone ID/);
    const lookup = harness([{ body: [{ id: 7, title: 'Release, first' }] }]);
    const choices = await lookup.context.fetchSyncMilestoneChoices(repo, credential.token);
    assert.deepEqual(JSON.parse(JSON.stringify(choices)), [{ id: 'team/project@none', name: 'milestone=none' }, { id: 'team/project@7', name: 'Release, first' }]);

    const sync = harness([
      { body: { id: 7, title: 'Release, renamed' } },
      { body: [{ number: 31, milestone: { id: 8 } }], headers: { 'x-next-page': '2' } },
      { body: [{ number: 32, milestone: { id: 7 } }, { number: 33, milestone: null }] },
    ]);
    const result = await sync.context.fetchGiteaIssues(milestone, credential);
    assert.deepEqual(Array.from(result, issue => issue.number), [32]);
    assert.equal(new URL(sync.calls[0].url).pathname, '/git/api/v1/repos/team/project/milestones/7');
    assert.equal(sync.calls[0].options.headers.Authorization, 'token test-token');
    const missing = harness([{ status: 404, body: {} }]);
    await assert.rejects(missing.context.fetchGiteaIssues(milestone, credential), /404/);
    assert.equal(missing.calls.length, 1);
  }
});

test('GitHub skips comment requests only for empty repositories or confirmed zero comments', async () => {
  for (const body of [[], [{ number: 1, comments: 0 }], [{ number: 1 }], [{ number: 1, comments: 1 }]]) {
    const { context, calls } = harness([{ body }, { body: [] }]);
    await context.fetchGithubIssues({ ...config, issueDetails: true }, {});
    assert.equal(calls.length, !body.length || body[0].comments === 0 ? 1 : 2);
  }
});
