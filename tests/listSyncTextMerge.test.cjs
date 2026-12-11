'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const {planSyncTextMerge,syncTextSelector}=require('../models/lib/listSyncTextMerge');
const card={_id:'c',syncExternalId:'1',title:'Original',description:'Body',syncLastSource:{title:'Original',description:'Body'}};
const task={externalId:'1',title:'Original',description:'Body'};
test('source-only edits merge while local-only text remains untouched',()=>{
 const upstream=planSyncTextMerge([{...task,title:'New'}],[card]);
 assert.equal(upstream.conflicts.length,0);assert.equal(upstream.baselines.get('c').title,'New');
 const local=planSyncTextMerge([task],[{...card,title:'Local'}]);
 assert.equal(local.conflicts.length,0);assert.equal(local.tasks[0].title,'Local');assert.equal(local.baselines.size,0);
});
test('simultaneous distinct edits and unknown legacy baselines require resolution',()=>{
 assert.equal(planSyncTextMerge([{...task,title:'Remote'}],[{...card,title:'Local'}]).conflicts.length,1);
 assert.equal(planSyncTextMerge([task],[{...card,title:'Legacy local',syncLastSource:undefined}]).conflicts.length,1);
 const aligned=planSyncTextMerge([task],[{...card,syncLastSource:undefined}]);
 assert.equal(aligned.conflicts.length,0);assert.deepEqual(aligned.baselines.get('c'),card.syncLastSource);
});
test('same edits on both sides converge and missing source fields do not erase text',()=>{
 const same=planSyncTextMerge([{...task,title:'New'}],[{...card,title:'New'}]);
 assert.equal(same.conflicts.length,0);assert.equal(same.baselines.get('c').title,'New');
 const absent=planSyncTextMerge([{externalId:'1'}],[card]);assert.equal(absent.conflicts.length,0);assert.equal(absent.baselines.size,0);
 assert.equal(absent.tasks[0].description,undefined);
});
test('Notion description conflicts and resolution survive baseline migration', () => {
  const { setSyncDescriptionBaseline } = require('../models/lib/listSyncTextMerge');
  const { describeSyncConflict, planSyncConflictResolution } = require('../server/lib/listSyncConflict');
  const original = { ...card, syncSourceType: 'notionapi', description: 'Local' };
  const migrated = { ...original, syncLastSource: setSyncDescriptionBaseline(
    { ...original.syncLastSource }, 'notionapi', original.syncLastSource.description) };
  const sourceEdit = { ...task, description: 'Remote' };
  const list = { _id: 'list', boardId: 'board', syncRevision: 'revision' };
  const conflict = planSyncTextMerge([sourceEdit], [original]).conflicts[0];
  const preview = describeSyncConflict(conflict, original, sourceEdit, list, 'key');

  assert.deepEqual(planSyncTextMerge([sourceEdit], [migrated]).conflicts, [conflict]);
  assert.equal(planSyncTextMerge([task], [migrated]).tasks[0].description, 'Local');
  const changes = planSyncConflictResolution([conflict], [migrated], [sourceEdit], list, 'key',
    { cardId: 'c', field: 'description', choice: 'source', fingerprint: preview.fingerprint }).changes;
  assert.equal(changes.description, 'Remote');
  assert.equal(changes.syncLastSource.description, undefined);
  assert.match(changes.syncLastSource.descriptionHash, /^[a-f0-9]{64}$/);
  assert.notEqual(changes.syncLastSource.descriptionHash, migrated.syncLastSource.descriptionHash);
});

test('write preconditions retain board, list, text and baseline identity',()=>{
 const selector=syncTextSelector(card,'board','list');assert.equal(selector.boardId,'board');assert.equal(selector.listId,'list');
 assert.equal(selector.title,'Original');assert.deepEqual(selector.syncSourceType,{$exists:false});
 assert.deepEqual(selector.syncLastSource,{$eq:card.syncLastSource});
});

test('duplicate local identities stop matching even when the source is empty',()=>{
 for(const tasks of [[],[task]]){
  const result=planSyncTextMerge(tasks,[card,{...card,_id:'duplicate'}]);
  assert.equal(result.conflicts.length,1);assert.equal(result.conflicts[0].field,'syncExternalId');
  assert.equal(result.baselines.size,0);
 }
});
test('copied subtasks lose Sync identity without mutating the source',async()=>{
 const {buildCopiedSubtaskFields}=await import('../models/lib/subtaskCopy.js');
 const original={...card,syncSourceType:'jira',syncSourceKey:'original-project'};
 const copied=buildCopiedSubtaskFields(original,{newParentId:'parent',boardId:'board',listId:'list',swimlaneId:'lane'});
 for(const key of ['syncExternalId','syncSourceType','syncSourceKey','syncLastSource'])assert.equal(copied[key],undefined);
 assert.equal(original.syncExternalId,'1');assert.equal(copied.title,original.title);
});

test('field selection preserves identity and never lets excluded text reach the merge',()=>{
 const {selectSyncTextFields}=require('../models/lib/listSyncTextMerge');
 const source={...task,title:'Upstream',description:'Upstream body'};
 assert.deepEqual(selectSyncTextFields([source],['title']),[{externalId:'1',title:'Upstream'}]);
 assert.deepEqual(selectSyncTextFields([source],[]),[{externalId:'1'}]);
 assert.deepEqual(selectSyncTextFields([source]),[source]);
 const merged=planSyncTextMerge(selectSyncTextFields([source],['title']),[{...card,description:'Local body'}]);
 assert.equal(merged.conflicts.length,0);
 assert.equal(merged.tasks[0].description,undefined);
 assert.equal(merged.baselines.get('c').description,'Body');
 assert.equal(source.description,'Upstream body');
});

test('spent time is opt-in, preserves zero, merges source-only updates and detects timer edits',()=>{
 const {selectSyncTextFields}=require('../models/lib/listSyncTextMerge');
 const source={...task,spentTime:0};const current={...card,spentTime:2,syncLastSource:{...card.syncLastSource,spentTime:2}};
 assert.equal(selectSyncTextFields([source])[0].spentTime,undefined);
 const selected=selectSyncTextFields([source],['spentTime']);
 assert.equal(selected[0].spentTime,0);
 const merged=planSyncTextMerge(selected,[current]);
 assert.equal(merged.conflicts.length,0);assert.equal(merged.baselines.get('c').spentTime,0);
 assert.equal(planSyncTextMerge(selected,[{...current,spentTime:3}]).conflicts[0].field,'spentTime');
 assert.equal(syncTextSelector(current,'board','list').spentTime,2);
});

test('OpenProject start dates preserve local edits and compare the stored date before writing', () => {
  const baseline = '2028-02-29';
  const localDate = '2028-03-02';
  const local = { ...card, startDate: localDate, startAt: new Date(localDate),
    syncLastSource: { ...card.syncLastSource, startDate: baseline } };
  const unchanged = planSyncTextMerge([{ ...task, startDate: baseline }], [local]);
  assert.equal(unchanged.tasks[0].startDate, localDate);
  assert.deepEqual(unchanged.conflicts, []);
  const changed = planSyncTextMerge([{ ...task, startDate: '2028-03-03' }], [local]);
  assert.equal(changed.conflicts[0].field, 'startDate');
  assert.deepEqual(syncTextSelector(local, 'board', 'list').startAt, { $eq: local.startAt });
});

test('Jira start date baselines cannot be reused for a different date field', () => {
  const local = {
    ...card, startDate: '2028-03-04',
    syncLastSource: { ...card.syncLastSource, startDate: '2028-02-29', startDateMapping: 'customfield_105' },
  };
  const incoming = { ...task, startDate: '2028-02-29', startDateMapping: 'customfield_106' };
  const changedField = planSyncTextMerge([incoming], [local]);
  assert.deepEqual(changedField.conflicts, [{ cardId: 'c', externalId: '1', field: 'startDate' }]);
  const aligned = planSyncTextMerge([{ ...incoming, startDate: local.startDate }], [local]);
  assert.equal(aligned.conflicts.length, 0);
  assert.equal(aligned.baselines.get('c').startDateMapping, 'customfield_106');
});

test('OpenProject custom fields keep local edits and accept source-only changes', () => {
  const { openProjectCustomFieldMerge: merge } = require('../models/lib/listSyncTextMerge');
  const baseline = (value, type) => merge(undefined, value, undefined, type).snapshot;
  assert.match(baseline(false, 'checkbox'), /^[0-9a-f]{64}$/);
  assert.equal(merge(true, false, baseline(false, 'checkbox'), 'checkbox'), undefined);
  assert.equal(merge(2, 3, baseline(1, 'number'), 'number'), undefined);
  assert.deepEqual(merge(1, null, baseline(1, 'number'), 'number'),
    { snapshot: baseline(null, 'number'), changed: true });
  assert.deepEqual(merge(3, 3, baseline(1, 'number'), 'number'),
    { snapshot: baseline(3, 'number'), changed: false });
  const choices = baseline(['a', 'b'], 'dropdownMultiSelect');
  assert.deepEqual(merge(['b', 'a'], ['a', 'b'], choices, 'dropdownMultiSelect'),
    { snapshot: choices, changed: false });
  const empty = baseline([], 'dropdownMultiSelect');
  assert.deepEqual(merge(undefined, [], empty, 'dropdownMultiSelect'), { snapshot: empty, changed: true });
});

test('OpenProject remapped fields establish a new baseline only when they agree or the field is empty', () => {
  const { openProjectCustomFieldMerge: merge } = require('../models/lib/listSyncTextMerge');
  assert.equal(merge(2, 3, undefined, 'number', true), undefined);
  assert.equal(merge(3, 3, undefined, 'number', true).changed, false);
  assert.equal(merge(undefined, 3, undefined, 'number', true).changed, true);
});

test('OpenProject custom conflict review fingerprints values and hides server-only mapping metadata', () => {
  const { describeSyncConflict } = require('../server/lib/listSyncConflict');
  const field = { _id: 'review', name: 'External review', type: 'text' };
  const existing = { ...card, customFields: [{ _id: 'review', value: 'local' }] };
  const conflict = { cardId: card._id, externalId: '1', field: 'openProjectCustom:review', customField: {
    field, definition: { ...field, settings: { internal: 'mapping detail' } }, mapping: 'source identity',
    incoming: 'source fingerprint', localText: 'local', incomingText: 'source',
  } };
  const list = { _id: 'list', boardId: 'board', syncRevision: 1 };
  const preview = describeSyncConflict(conflict, existing, null, list, 'openproject');
  assert.deepEqual(Object.keys(preview), ['cardId', 'externalId', 'field', 'fieldName', 'local', 'incoming', 'fingerprint']);
  assert.equal(preview.fieldName, field.name);
  assert.match(preview.fingerprint, /^[a-f0-9]{64}$/);
  const updated = { ...existing, customFields: [{ _id: 'review', value: 'other' }] };
  assert.notEqual(describeSyncConflict(conflict, updated, null, list, 'openproject').fingerprint, preview.fingerprint);
});

test('OpenProject custom conflict fingerprints are bound to the reviewed scope and settings version', () => {
  const { describeSyncConflict } = require('../server/lib/listSyncConflict');
  const field = { _id: 'review', name: 'External review', type: 'text' };
  const conflict = { cardId: card._id, externalId: '1', field: 'openProjectCustom:review',
    customField: { field, definition: field, localText: 'local', incomingText: 'source' } };
  const list = { _id: 'list', boardId: 'board', syncRevision: 1 };
  const describe = scope => describeSyncConflict({ ...conflict, resolutionScope: scope }, card, null, list, 'openproject');
  const cardReview = describe(['card', card._id, 'version']);
  assert.equal(cardReview.listId, list._id);
  assert.equal(cardReview.resolutionScope, undefined);
  assert.notEqual(cardReview.fingerprint, describe(['card', card._id, 'new-version']).fingerprint);
  assert.notEqual(cardReview.fingerprint, describe(['swimlane', 'lane', 'version']).fingerprint);
  assert.notEqual(cardReview.fingerprint, describe(undefined).fingerprint);
});

test('a standard card field conflict can only be resolved within the reviewed scope', () => {
  const { describeSyncConflict, planSyncConflictResolution } = require('../server/lib/listSyncConflict');
  const existing = { ...card, title: 'Local' };
  const incoming = { ...task, title: 'Source' };
  const conflict = { cardId: card._id, externalId: '1', field: 'title', resolutionScope: ['swimlane', 'lane', 'version'] };
  const list = { _id: 'list', boardId: 'board', syncRevision: 1 };
  const preview = describeSyncConflict(conflict, existing, incoming, list, 'jira');
  assert.equal(preview.listId, list._id);
  assert.equal(preview.resolutionScope, undefined);
  const resolution = { cardId: card._id, field: 'title', fingerprint: preview.fingerprint, choice: 'source' };
  assert.equal(planSyncConflictResolution([conflict], [existing], [incoming], list, 'jira', resolution).changes.title, 'Source');
  assert.equal(planSyncConflictResolution([{ ...conflict, resolutionScope: ['swimlane', 'other', 'version'] }],
    [existing], [incoming], list, 'jira', resolution), null);
});
