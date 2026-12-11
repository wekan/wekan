'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { syncCoverage, prepareSyncWrites, describeSyncPreview } = require('../server/lib/listSyncPreview');

test('coverage reports meaningful unmapped and excluded fields without returning their values', () => {
  const report = syncCoverage({ tasks: [{ externalId: '1', title: 'Title', description: '', spentTime: 0,
    date_due: '2026-01-01', tags: [], requested_by: 'private-name', column_name: 'Done' }],
    unsupported: [{ reason: 'private-reason' }], warnings: ['private-warning'] }, {});
  assert.deepEqual(report.rows.map(row => [row.field,row.reason,row.count]), [
    ['column_name','unmapped',1], ['date_due','unmapped',1], ['requested_by','unmapped',1], ['spentTime','excluded',1],
  ]);
  assert.equal(report.parserUnsupported,1);assert.equal(report.parserWarnings,1);
  assert.doesNotMatch(JSON.stringify(report),/private-|2026-01-01/);
  assert.equal(syncCoverage({tasks:[{externalId:'1',spentTime:0}]},{fields:['spentTime']}).rows.length,0);
});

test('the displayed and applied plan removes status-only writes and includes changed baselines', () => {
  const plan={toCreate:[],toUpdate:[{cardId:'one',changes:{column_name:'Closed'}},
    {cardId:'two',changes:{column_name:'Done',title:'New'}}],toArchive:[]};
  prepareSyncWrites(plan,new Map([['one',{title:'Same'}]]));
  assert.deepEqual(plan.toUpdate,[{cardId:'two',changes:{title:'New'}},{cardId:'one',changes:{syncLastSource:{title:'Same'}}}]);
});

test('preview rows and coverage are bounded, with exact totals and no fake plan during conflicts', () => {
  const plan={toCreate:Array.from({length:120},(_,i)=>({externalId:i,title:'x'.repeat(800)})),toUpdate:[],toArchive:[]};
  const coverage=syncCoverage({tasks:[Object.fromEntries(Array.from({length:130},(_,i)=>[`field${i}`,'private-value']))]},{});
  assert.equal(coverage.rows.length,100);assert.equal(coverage.fields,130);assert.equal(coverage.truncated,true);
  const preview=describeSyncPreview({plan,cards:[],coverage,blocked:false});
  assert.equal(preview.created,120);assert.equal(preview.total,120);assert.equal(preview.items.length,100);
  assert.equal(preview.items[0].title.length,500);assert.equal(preview.truncated,true);
  const blocked=describeSyncPreview({plan,cards:[],coverage,blocked:true});
  assert.equal(blocked.created,undefined);assert.deepEqual(blocked.items,[]);
});

test('comment preview skips incomplete Jira requests and local WeKan comments', () => {
  const { previewMirroredComments } = require('../server/lib/listSyncPreview');
  const cards = [{ _id: 'a', syncExternalId: 'J-1' }, { _id: 'b', syncExternalId: 'J-2' }];
  const saved = [
    { _id: 'remote', cardId: 'a', text: 'Previous', syncCommentId: 'jira:1' },
    { _id: 'local', cardId: 'b', text: 'Local' },
  ];
  const preview = tasks => previewMirroredComments(tasks, cards, saved, 'jira');
  const result = preview([{ externalId: 'J-1' }, { externalId: 'J-2', comments: [] }]);
  assert.equal(result.edited.size, 0);
  assert.equal(result.added.size, 0);
  assert.deepEqual([...preview([{ externalId: 'J-1', comments: [] }]).edited], ['a']);
});

test('preview includes pending release archive changes within the shared row limit', () => {
  const plan = { toCreate: [], toUpdate: [], toArchive: [] };
  const releaseMetadataUpdates = Array.from({ length: 101 }, (_, index) => ({
    name: 'Release ' + index, metadata: { jiraArchived: index !== 0 }, provenance: { recordId: 'private' },
  }));
  const preview = describeSyncPreview({ plan, cards: [], releaseMetadataUpdates, blocked: false });
  assert.equal(preview.updated, 0);
  assert.equal(preview.total, 101);
  assert.equal(preview.items.length, 100);
  assert.equal(preview.truncated, true);
  assert.deepEqual(preview.items[0], {
    action: 'update', releaseArchive: true, jiraArchived: false, title: 'Release 0', fields: [],
  });
  assert.doesNotMatch(JSON.stringify(preview), /private/);
  assert.deepEqual(describeSyncPreview({ plan, cards: [], releaseMetadataUpdates, blocked: true }).items, []);
});

test('OpenProject release previews show only supplied version metadata changes', () => {
  const plan = { toCreate: [], toUpdate: [], toArchive: [] };
  const releaseMetadataUpdates = [{
    name: 'Release', metadata: { openProjectVersionLocked: false },
    provenance: { recordId: 'private', openProjectVersionSharing: 'tree' },
  }];
  const { items } = describeSyncPreview({ plan, cards: [], releaseMetadataUpdates });
  assert.deepEqual(items, [{
    action: 'update', releaseMetadata: true, title: 'Release', fields: [], versionLockChanged: true, versionLocked: false,
  }]);
});

test('OpenProject label preview keeps previously synced labels on partial responses', () => {
  const { previewIssueLabels } = require('../server/lib/listSyncPreview');
  for (const [field, prefix] of [
    ['observedVersionLabels', 'observed-in:'],
    ['openProjectLabels', 'OpenProject label: '],
    ['openProjectCategoryLabels', 'OpenProject category: '],
  ]) {
    const boardLabels = [
      { _id: 'old', name: prefix + 'Existing' },
      { _id: 'new', name: prefix + 'Resolved' },
    ];
    const cards = [{ _id: 'card', syncExternalId: '1', labelIds: ['old', 'new'], syncLabelIds: ['old', 'new'] }];
    const plan = { toCreate: [], toUpdate: [], toArchive: [] };
    const previews = [
      [{ partialOpenProjectLabels: { [field]: [prefix + 'Resolved'] } }, 0],
      [{ partialOpenProjectLabels: { [field]: [prefix + 'Another'] } }, 1],
      [{ [field]: [prefix + 'Resolved'] }, 1],
      [{ [field]: [] }, 1],
    ];
    for (const [fields, updated] of previews) {
      const tasks = [{ externalId: '1', ...fields }];
      const issueLabels = previewIssueLabels(tasks, 'openproject', boardLabels, cards);
      const preview = describeSyncPreview({ plan, cards, issueLabels });
      assert.equal(preview.updated, updated);
      assert.deepEqual(syncCoverage({ tasks }, { type: 'openproject', fields: ['labels'] }).rows, []);
    }
  }
});

test('OpenProject preview uses existing native label IDs across capitalization changes', () => {
  const { previewIssueLabels } = require('../server/lib/listSyncPreview');
  const boardLabels = [{ _id: 'stored', name: 'OpenProject label: Release' }];
  const cards = [{ _id: 'card', syncExternalId: '1', labelIds: ['stored'], syncLabelIds: ['stored'] }];
  const tasks = [
    { externalId: '1', openProjectLabels: ['OpenProject label: release'] },
    { externalId: '2', openProjectLabels: ['OpenProject label: Urgent', 'OpenProject label: urgent'] },
  ];
  const issueLabels = previewIssueLabels(tasks, 'openproject', boardLabels, cards);
  assert.equal(issueLabels.byName.get('OpenProject label: release'), 'stored');
  assert.equal(issueLabels.byName.get('OpenProject label: Urgent'), issueLabels.byName.get('OpenProject label: urgent'));
  const preview = describeSyncPreview({ plan: { toCreate: [], toUpdate: [], toArchive: [] }, cards, issueLabels });
  assert.equal(preview.updated, 0);
});
