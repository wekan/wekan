'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {validateStep,runSyncOperation}=require('../server/lib/syncOperationJournal');
const step=()=>({kind:'create',cardId:'card',before:null,after:{_id:'card',boardId:'board',listId:'list',title:'Title',syncLastSource:{title:'Title',spentTime:0}}});
test('durable Sync plan snapshots exclude credentials, arbitrary records and malformed values',()=>{
 assert.doesNotThrow(()=>validateStep(step()));
 const nullable=step();nullable.after.syncLastSource=null;assert.doesNotThrow(()=>validateStep(nullable));
 for(const mutate of [s=>s.after.token='SECRET',s=>s.after.syncLastSource.token='SECRET',s=>s.after.syncLastSource.title={token:'SECRET'},
  s=>s.after.spentTime=Infinity,s=>s.after.archivedAt='not a date',s=>s.after._id='other',s=>s.after.title='x'.repeat(1024*1024),
  s=>s.kind='delete',s=>s.before={},s=>s.after.boardId=null]){
  const s=step();mutate(s);assert.throws(()=>validateStep(s));
 }
});
test('a journal cannot start without a lease guard or with secret-bearing scope metadata',async()=>{
 const scope={listId:'list',boardId:'board',sourceKey:'key',revision:null,incarnation:null};
 await assert.rejects(runSyncOperation({scope}),/lease-required/);
 await assert.rejects(runSyncOperation({scope:{...scope,token:'secret'}}),/invalid-sync-operation-scope/);
});

test('damaged operation identities cannot become Mongo selectors during recovery cleanup',async()=>{
 const scope={listId:'list',boardId:'board',sourceKey:'key',revision:null,incarnation:null};
 for(const operationId of [{$ne:null},null,'not-an-operation-id']){
  await assert.rejects(runSyncOperation({scope,intentId:'11111111-1111-4111-8111-111111111111',completions:{findOne:async()=>null,insertOne:async()=>assert.fail('unexpected completion')},assertCurrent:async()=>{},operations:{
   findOne:async()=>({_id:'list',scope,operationId,state:'cleaning',total:0,checkpoint:0}),
   updateOne:async()=>assert.fail('invalid identity reached mutation'),
  }}),/invalid-sync-operation-identity/);
 }
});

const mapping = JSON.stringify(['points', 'customfield_100', 'points']);
function estimateStep() {
 const before={_id:'card',boardId:'board',listId:'list',customFields:[
  {_id:'text',value:'Keep'}, {_id:'points',value:2}, {_id:'flag',value:false},
  {_id:'date',value:new Date('2026-01-02T00:00:00Z')}, {_id:'options',value:['one','two']}, {_id:'empty'}],
  syncLastSource:{estimate:2,estimateMapping:mapping}};
 return {kind:'update',cardId:'card',before,after:{...structuredClone(before),
  customFields:before.customFields.map(field=>field._id==='points'?{...field,value:0}:structuredClone(field)),
  syncLastSource:{estimate:0,estimateMapping:mapping}}};
}
test('mapped estimate plans preserve unrelated typed fields, order and explicit clears',()=>{
 const s=estimateStep();assert.doesNotThrow(()=>validateStep(s));
 s.after.customFields=s.after.customFields.filter(field=>field._id!=='points');
 s.after.syncLastSource.estimate=null;assert.doesNotThrow(()=>validateStep(s));
 // Accepting the source baseline while keeping a local value is legitimate.
 const local=estimateStep();local.after.customFields=structuredClone(local.before.customFields);
 assert.doesNotThrow(()=>validateStep(local));
 for(const customFields of [undefined,null,[]]){
  const creation={kind:'create',cardId:'card',before:null,after:{_id:'card',boardId:'board',listId:'list',
   customFields:[{_id:'points',value:0}],syncLastSource:{estimate:0,estimateMapping:mapping}}};
  if(customFields!==undefined)creation.before={_id:'card',boardId:'board',listId:'list',customFields};
  if(creation.before)creation.kind='update';
  assert.doesNotThrow(()=>validateStep(creation));
 }
});
test('estimate plans reject invalid mappings, field payloads and unrelated changes',()=>{
 for(const mutate of [
  s=>delete s.after.syncLastSource.estimateMapping,
  s=>s.after.syncLastSource.estimateMapping='not-json',
  s=>s.after.syncLastSource.estimateMapping=JSON.stringify(['points','customfield_100','']),
  s=>s.after.syncLastSource.estimateMapping=JSON.stringify(['points','token=secret','points']),
  s=>s.after.syncLastSource.estimateMapping=JSON.stringify(['points','customfield_100','points','extra']),
  s=>s.after.syncLastSource.estimate=-1,
  s=>s.before.syncLastSource.estimate='2',
  s=>s.after.syncLastSource.estimate=1e13,
  s=>s.after.customFields[1].value=Infinity,
  s=>s.after.customFields[1].value='0',
  s=>s.after.customFields[0].value='Changed',
  s=>s.after.customFields.reverse(),
  s=>s.after.customFields.push({_id:'new',value:'Injected'}),
  s=>s.after.customFields.push({_id:'points',value:0}),
  s=>s.after.customFields[0].token='secret',
  s=>s.after.customFields[0].value={token:'secret'},
  s=>s.after.customFields[0].value=[1],
  s=>s.after.customFields[0].value=new Array(1),
  s=>s.after.customFields[0].value=Object.assign(['one'],{extra:'not stored'}),
  s=>s.after.customFields.extra='not stored',
  s=>s.after.customFields[0].value=new Date(NaN),
  s=>s.after.customFields[0].value=undefined,
  s=>s.after.customFields={},
 ]){const s=estimateStep();mutate(s);assert.throws(()=>validateStep(s), undefined, mutate.toString());}
});

test('mapped-field plans retain entry and payload bounds',()=>{
 const s=estimateStep();
 s.before.customFields=Array.from({length:9999},(_,index)=>({_id:`f${index}`,value:''}));
 s.before.customFields.push({_id:'points',value:2});
 s.after.customFields=structuredClone(s.before.customFields);s.after.customFields[9999].value=0;
 assert.doesNotThrow(()=>validateStep(s));
 s.before.customFields.push({_id:'overflow',value:''});s.after.customFields.push({_id:'overflow',value:''});
 assert.throws(()=>validateStep(s),/invalid-sync-operation-custom-fields/);
 const large=estimateStep();large.before.customFields[0].value='x'.repeat(1024*1024);
 large.after.customFields[0].value=large.before.customFields[0].value;
 assert.throws(()=>validateStep(large),/step-too-large/);
});

test('durable Notion steps allow large Markdown while preserving other payload bounds', () => {
  const update = step();
  update.kind = 'update';
  update.after.syncSourceType = 'notionapi';
  const previous = 'a'.repeat(7 * 1024 * 1024);
  const next = 'b'.repeat(7 * 1024 * 1024);
  update.before = { ...update.after, description: previous, syncLastSource: { description: previous } };
  update.after.description = next;
  update.after.syncLastSource.description = next;

  assert.doesNotThrow(() => validateStep(update));
  const oversizedTitle = { ...update, after: { ...update.after, title: 'x'.repeat(1024 * 1024) } };
  assert.throws(() => validateStep(oversizedTitle), /step-too-large/);
  const wrongProvider = { ...update, before: { ...update.before, syncSourceType: 'jira' } };
  assert.throws(() => validateStep(wrongProvider), /step-too-large/);
});

test('durable completion requires a stable intent and a private completion collection',async()=>{
 const scope={listId:'list',boardId:'board',sourceKey:'key',revision:null,incarnation:null};
 await assert.rejects(runSyncOperation({scope,assertCurrent:async()=>{}}),/intent-required/);
 await assert.rejects(runSyncOperation({scope,intentId:{$ne:null},assertCurrent:async()=>{}}),/intent-required/);
 await assert.rejects(runSyncOperation({scope,intentId:'11111111-1111-4111-8111-111111111111',assertCurrent:async()=>{}}),/completions-required/);
});
test('malformed or foreign completion proofs cannot suppress execution or become selectors',async()=>{
 const scope={listId:'list',boardId:'board',sourceKey:'key',revision:null,incarnation:null};
 const intentId='11111111-1111-4111-8111-111111111111';
 const base={_id:intentId,version:1,operationId:'22222222-2222-4222-8222-222222222222',scope,total:0,planChecksum:'a'.repeat(64),appliedAt:new Date(0)};
 for(const mutate of [row=>row.token='secret',row=>row.total=-1,row=>row.operationId={$ne:null},row=>row.appliedAt='not-date',row=>row.scope={...scope,boardId:'foreign'},row=>row.version=2]){
  const row=structuredClone(base);mutate(row);
  await assert.rejects(runSyncOperation({scope,intentId,assertCurrent:async()=>{},
   completions:{findOne:async()=>row,insertOne:async()=>assert.fail('bad completion inserted')},
   operations:{findOne:async()=>assert.fail('bad completion reached operation lookup')},
  }));
 }
});
test('effect planning requires both a builder and validator before storage access', async () => {
  const scope = { boardId: 'board', listId: 'list', incarnation: null, revision: null, sourceKey: 'source' };
  for (const options of [{ prepareEffects: () => ({}) }, { validateEffects: () => true },
    { prepareEffects: null, validateEffects: () => true }]) {
    await assert.rejects(runSyncOperation({ scope, ...options }), /effects-adapter-required/);
  }
});

test('durable OpenProject plans validate points, work estimates, progress and backlog position', () => {
  const s = step();
  s.after.syncSourceType = 'openproject';
  s.after.customFields = [{ _id: 'points', value: 3 }, { _id: 'hours', value: 1.5 }, { _id: 'progress', value: 50 }, { _id: 'rank', value: 137 }];
  s.after.syncLastSource = {
    estimate: 3, estimateMapping: JSON.stringify(['points', 'openproject:storyPoints', 'points']),
    originalEstimate: 1.5, originalEstimateMapping: JSON.stringify(['hours', 'estimatedTime', 'hours']),
    remainingEstimate: null, remainingEstimateMapping: JSON.stringify(['remaining', 'remainingTime', 'hours']),
    progress: 50, progressMapping: JSON.stringify(['progress', 'percentageDone', 'percent']),
    position: 137, positionMapping: JSON.stringify(['rank', 'position', 'rank']),
    lockVersion: 0, lockVersionMapping: JSON.stringify(['revision', 'lockVersion', 'integer']),
  };
  assert.doesNotThrow(() => validateStep(s));
  for (const mutate of [
    after => { after.syncSourceType = 'jira'; },
    after => { after.syncLastSource.progress = 101; },
    after => { after.syncLastSource.position = 2.5; },
    after => { after.syncLastSource.lockVersion = 2.5; },
    after => { after.syncLastSource.estimate = 0.5; },
    after => { after.syncLastSource.progressMapping = JSON.stringify(['progress', 'percentageDone', 'hours']); },
    after => { after.syncLastSource.remainingEstimateMapping = JSON.stringify(['hours', 'remainingTime', 'hours']); },
  ]) {
    const bad = structuredClone(s);
    mutate(bad.after);
    assert.throws(() => validateStep(bad), /invalid-sync-operation-estimate/);
  }
});

test('durable OpenProject Sync accepts mapped text and retains its duration identity', () => {
  const { OPENPROJECT_TEXT_FIELDS } = require('../models/lib/openProjectDurations');
  const { syncTimeMappings, syncTimeBaseline, syncValueChanges } = require('../models/lib/listSyncTimeEstimates');
  const values = {
    createdAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-02T10:00:00Z',
    originUrl: 'https://issues.example.test/browse/DEMO-41',
    displayId: 'DEMO-41', duration: 'PT48H', assignee: '/api/v3/users/1', responsible: '/api/v3/users/2',
    ancestors: '[{"href":"/api/v3/work_packages/9","title":"Parent"}]', children: '[]',
    allocatedPrincipals: '[{"href":"/api/v3/users/9"}]',
    authorReference: '/api/v3/users/7', reporterReference: '/api/v3/users/8',
    customActions: '[{"href":"/api/v3/custom_actions/2"}]',
    self: '/api/v3/work_packages/41',
    markdown: '/work_packages/41.md',
    relationsReference: '/api/v3/work_packages/41/relations',
    activitiesReference: '/api/v3/work_packages/41/activities',
    targetVersionReferences: '[{"href":"/api/v3/versions/4"}]',
    observedVersionReferences: '[]',
    labelReferences: '[{"href":"/api/v3/labels/9"}]',
    watchersReference: '/api/v3/work_packages/41/watchers',
    timeEntriesReference: '/work_packages/41/time_entries',
    attachmentsReference: '/api/v3/work_packages/41/attachments',
    availableWatchersReference: '/api/v3/work_packages/41/available_watchers',
    availableRelationCandidatesReference: '/api/v3/work_packages/41/available_relation_candidates',
    costsByTypeReference: '/api/v3/work_packages/41/summarized_costs_by_type',
    costSummaryRecords: '[]',
    meetingAgendaRecords: '[]',
    overallCosts: '10,00 €', laborCosts: '8,00 €', materialCosts: '2,00 €',
    revisions: '/api/v3/work_packages/41/revisions',
    revisionRecords: '[]',
    fileLinks: '/api/v3/work_packages/41/file_links',
    fileLinkRecords: '[]',
    customFieldObjects: '{"customField1":{"amount":12}}',
    activityReactionRecords: '[]',
    customActionRecords: '[]',
    repositoryIssueRecords: '[]',
    repositoryMergeRequestRecords: '[]',
    repositoryBranchRecords: '[]',
    repositoryCommitRecords: '[]',
    repositoryPipelineRecords: '[]',
    relationRecords: '[]',
    parentDisplayId: 'DEMO-9',
    projectReference: '/api/v3/workspaces/11',
    budgetReference: '/api/v3/budgets/12',
    typeReference: '/api/v3/types/2',
    statusReference: '/api/v3/statuses/3',
    statusMetadata: '{"category":"in_progress","color":"#4a90e2","isDefault":false,"defaultDoneRatio":40}',
    priorityReference: '/api/v3/priorities/4',
    categoryReferences: '[{"href":"/api/v3/categories/5","title":"Operations"}]',
    projectPhaseReference: '/api/v3/project_phases/13',
    projectPhaseDefinitionReference: '/api/v3/project_phase_definitions/14',
    parentReference: '/api/v3/work_packages/9',
    schema: '/api/v3/work_packages/schemas/11-2',
  };
  for (const [field, { name }] of Object.entries(OPENPROJECT_TEXT_FIELDS)) {
    const fieldId = 'local-text';
    const value = values[field] ?? 'Work package option';
    const mappings = syncTimeMappings({ type: 'openproject', fields: [field] }, [{ _id: fieldId, name, type: 'text' }]);
    if (field === 'duration') assert.equal(mappings[field].identity, JSON.stringify([fieldId, 'duration', 'duration']));
    const create = step();
    Object.assign(create.after, {
      syncSourceType: 'openproject',
      syncLastSource: syncTimeBaseline({ [field]: value }, mappings),
      ...syncValueChanges({ [field]: value }, null, null, mappings),
    });
    assert.doesNotThrow(() => validateStep(create), field);
    assert.throws(() => validateStep({ ...create, after: { ...create.after,
      customFields: [{ _id: fieldId, value: 42 }],
    } }), /invalid-sync-operation-estimate/);
    const before = { ...create.after, customFields: [{ _id: fieldId, value: '' }] };
    assert.doesNotThrow(() => validateStep({ kind: 'update', cardId: create.cardId, before, after: create.after }));
    const clear = { ...create.after, customFields: [], syncLastSource: syncTimeBaseline({ [field]: null }, mappings) };
    assert.doesNotThrow(() => validateStep({ kind: 'update', cardId: create.cardId, before: create.after, after: clear }));
    assert.throws(() => validateStep({ ...create, after: { ...create.after,
      syncLastSource: { ...create.after.syncLastSource, [field]: '\u0000' },
    } }), /invalid-sync-operation-estimate/);
  }
});
