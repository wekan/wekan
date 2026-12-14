'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const { validateImportSourceShape } = await import('../models/lib/importSourceShape.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { importedAttachmentsByCard } = await import('../models/lib/importedAttachmentsByCard.js');
  const { importedTableRows } = await import('../models/lib/importedTableRows.js');
  assert.deepEqual(importedTableRows([['Title'], ['card'], [''], ['  ', null], [], [0], ['', 'description']]),
    [['Title'], ['card'], [0], ['', 'description']]);
  const fixtures = path.join(__dirname, 'fixtures/import-formats');
  for (const source of ['trello', 'jira', 'kanboard', 'deck', 'openproject', 'github', 'gitlab', 'gitea', 'forgejo', 'asana', 'zenkit']) {
    const data = JSON.parse(fs.readFileSync(path.join(fixtures, `${source === 'zenkit' ? 'zenkit-adapter' : source}.json`)));
    assert.doesNotThrow(() => validateImportSourceShape(source, data));
    for (const invalid of [null, {}, { unrelated: [] }, 'not JSON']) {
      assert.throws(() => validateImportSourceShape(source, invalid), /import document shape/);
    }
  }
  const jira = JSON.parse(fs.readFileSync(path.join(fixtures, 'jira.json')));
  const expected = JSON.parse(fs.readFileSync(path.join(fixtures, 'expectations.json')));
  assert.equal(adfPlainText(jira.issues[0].fields.description), expected.description);
  assert.equal(adfPlainText(null), '');
  assert.equal(adfPlainText({ content: 'invalid' }), '');
  assert.equal(adfPlainText('legacy string'), 'legacy string');
  const file = { _id: 'file', meta: { cardId: 'card' }, file: 'AA==' };
  assert.deepEqual(importedAttachmentsByCard({ attachments: [file] }).card, [file]);
  const streamed = { _id: 'zip', cardId: 'card', name: 'notes.txt' };
  const board = { attachments: [streamed, streamed, { cardId: 'card' }] };
  assert.equal(importedAttachmentsByCard(board).card, undefined);
  assert.deepEqual(importedAttachmentsByCard(board, true).card, [streamed]);
  const legacy = { _id: 'legacy', file: 'AA==' };
  const activity = { activityType: 'addAttachment', attachmentId: 'legacy', cardId: 'old' };
  assert.deepEqual(importedAttachmentsByCard({ attachments: [legacy, legacy], activities: [activity, activity] }).old, [legacy]);
  assert.equal(Object.keys(importedAttachmentsByCard({ attachments: [{ _id: 'gone', meta: { cardId: 'card' } }, { file: 'AA==' }] })).length, 0);
  assert.equal(Object.keys(importedAttachmentsByCard({ activities: [activity] })).length, 0);
  console.log('Import shape, Jira ADF and activity-independent attachment regressions passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });

test('WeKan ZIP resolves complete attachment names beside its document', async () => {
  const { indexWekanZipAttachments } = await import('../models/lib/wekanZipAttachments.js');
  const file = path => ({ type: 'File', path });
  const a = file('backup/attachments/card-one-notes.txt');
  const b = file('backup/attachments/card-two-notes.txt');
  const rows = [
    { _id: 'card-one', name: 'notes.txt' },
    { _id: 'card-two', name: 'notes.txt' },
  ];
  const entries = [
    file('attachments/card-one-notes.txt'),
    a,
    b,
    file('backup/attachments/card-two-another-name.txt'),
  ];
  assert.deepEqual(indexWekanZipAttachments(entries, 'backup/wekan.json', rows),
    new Map([['card-one', a], ['card-two', b]]));
  assert.deepEqual(indexWekanZipAttachments([...entries, { ...a }], 'backup/wekan.json', rows),
    new Map([['card-two', b]]));
});

test('WeKan ZIP recovers legacy names only when the attachment is identifiable', async () => {
  const { indexWekanZipAttachments } = await import('../models/lib/wekanZipAttachments.js');
  const files = ['release-notes.txt', 'notes.txt', 'notes-1.txt', 'notes-2.txt', 'bare-id']
    .map(name => ({ type: 'File', path: `attachments/${name}` }));
  const rows = [
    { _id: 'unique', name: 'release-notes.txt' },
    { _id: 'one', name: 'notes.txt' },
    { _id: 'two', name: 'notes.txt' },
    { _id: 'three', name: 'notes-1.txt' },
    { _id: 'bare-id', name: 'old.txt' },
  ];
  assert.deepEqual(indexWekanZipAttachments(files, 'wekan.json', rows),
    new Map([['unique', files[0]], ['bare-id', files[4]]]));
});
