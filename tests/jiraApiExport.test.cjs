'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Jira project category export maps destination names and confirms the update', async () => {
  const { assignJiraProjectCategory } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test/jira', token: 'fixture' };
  const path = '/jira/rest/api/2/project/PROJ';
  for (const [mode, expected] of [['update', 'updated'], ['existing', 'unchanged'], ['duplicate', 'skipped'],
    ['other-project', 'skipped'], ['denied', 'skipped'], ['unconfirmed', 'unknown']]) {
    const puts = [];
    let id = mode === 'existing' ? '51' : '52';
    const result = await assignJiraProjectCategory(credentials, 'PROJ', 'Research', async (url, options) => {
      const endpoint = new URL(url).pathname;
      if (endpoint.endsWith('/projectCategory')) return [{ name: 'Research', id: '51' },
        ...(mode === 'duplicate' ? [{ name: 'Research', id: '53' }] : [])];
      assert.equal(endpoint, path);
      if (options.method === 'PUT') {
        puts.push(options.body);
        if (mode === 'denied') throw Object.assign(new Error('Forbidden'), { status: 403 });
        id = '51';
        return;
      }
      if (mode === 'unconfirmed' && puts.length) throw Object.assign(new Error('Forbidden'), { status: 403 });
      return { key: mode === 'other-project' ? 'OTHER' : 'PROJ', projectCategory: { id } };
    });
    assert.equal(result, expected, mode);
    assert.deepEqual(puts, ['update', 'denied', 'unconfirmed'].includes(mode) ? [{ categoryId: 51 }] : [], mode);
  }
});

test('Jira category preflight failures preserve issue receipts', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'fixture' };
  const cards = [{ cardId: 'one', title: 'Card' }];
  const sent = [];
  const result = await createJiraIssues(credentials, 'PROJ', '10000', cards, async (url, options) => {
    sent.push([new URL(url).pathname, options.method]);
    return { key: 'PROJ-9', id: '10003' };
  }, undefined, {
    async getProjectCategory() {
      throw new Error('Board is unavailable');
    },
  });
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0, projectCategoryOutcome: 'skipped' });
  assert.deepEqual(sent, [['/rest/api/3/issue', 'POST']]);
  let lookedUpCategory = false;
  const rejected = await createJiraIssues(credentials, 'PROJ', '10000', cards, async () => {
    throw Object.assign(new Error('Forbidden'), { status: 403 });
  }, undefined, {
    async getProjectCategory() {
      lookedUpCategory = true;
      return 'Research';
    },
  });
  assert.equal(lookedUpCategory, false);
  assert.deepEqual(rejected, { created: [], remaining: 0, outcome: 'rejected', status: 403,
    stoppedAt: 'one', projectCategoryOutcome: 'skipped' });
});

test('Jira Cloud category confirmation uses the v3 project resource', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'fixture' };
  const sent = [];
  let applied = false;
  const result = await createJiraIssues(credentials, 'PROJ', '10000', [{ cardId: 'one', title: 'Card' }],
    async (url, options) => {
      const path = new URL(url).pathname;
      sent.push([path, options.method]);
      if (path === '/rest/api/3/issue') return { key: 'PROJ-9', id: '10003' };
      if (path === '/rest/api/3/projectCategory') return [{ name: 'Research', id: '51' }];
      assert.equal(path, '/rest/api/3/project/PROJ');
      if (options.method === 'PUT') {
        assert.deepEqual(options.body, { categoryId: 51 });
        applied = true;
        return;
      }
      return { key: 'PROJ', projectCategory: { id: applied ? '51' : '20' } };
    }, undefined, { getProjectCategory: async () => 'Research' });
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0, projectCategoryOutcome: 'updated' });
  assert.deepEqual(sent, [['/rest/api/3/issue', 'POST'], ['/rest/api/3/projectCategory', 'GET'],
    ['/rest/api/3/project/PROJ', 'GET'], ['/rest/api/3/project/PROJ', 'PUT'], ['/rest/api/3/project/PROJ', 'GET']]);
});

test('exports to Cloud and Data Center with their respective authentication and description formats', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const cards = [{ cardId: 'one', title: ' First ', description: 'Details' }];
  for (const [credentials, version, auth, description] of [
    [{ url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' }, '3',
      `Basic ${Buffer.from('name@example.com:test-token').toString('base64')}`,
      { version: 1, type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Details' }] }] }],
    [{ url: 'https://jira.example.test/jira', token: 'test-token' }, '2', 'Bearer test-token', 'Details'],
  ]) {
    for (const saved of [description, null]) {
      const result = await createJiraIssues(credentials, 'PROJ', '10000', cards, async (url, options) => {
        if (url.endsWith('/issue/PROJ-9?fields=project,description')) {
          return { key: 'PROJ-9', id: '10003', fields: { project: { key: 'PROJ' }, description: saved } };
        }
        if (options.method === 'GET') return { startAt: 0, total: 1,
          [version === '3' ? 'fields' : 'values']: [{ fieldId: 'description', operations: ['set'] }] };
        assert.equal(url, `${credentials.url}/rest/api/${version}/issue`);
        assert.equal(options.method, 'POST');
        assert.equal(options.headers.Authorization, auth);
        assert.deepEqual(options.body.fields, { project: { key: 'PROJ' }, issuetype: { id: '10000' }, summary: 'First', description });
        return { key: 'PROJ-9', id: '10003' };
      });
      assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
        ...(saved === null ? { skippedWorkFields: 1 } : {}) });
    }
  }
});

test('exports formatted Jira comments only after creating issues in verified projects', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const cards = [{ cardId: 'one', title: 'Card', comments: [{ text: '**Ready**' }, { text: 'Unconfirmed' }, { text: 'Repeated' }] }];
  for (const [url, version, projectTypeKey] of [
    ['https://example.atlassian.net', '3', 'software'],
    ['https://jira.example.test/jira', '2', 'business'],
    ['https://jira.example.test/jira', '2', 'service_desk'],
  ]) {
    const calls = [];
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000', cards,
      async (target, options) => {
        const path = target.slice(url.length);
        calls.push(path);
        if (path.endsWith('/project/PROJ')) return { key: 'PROJ', projectTypeKey };
        if (path.endsWith('/issue')) return { key: 'PROJ-9', id: '10003' };
        assert.equal(path, `/rest/api/${version}/issue/PROJ-9/comment`);
        assert.equal(options.method, 'POST');
        if (calls.length === 4) return {};
        if (calls.length === 5) return { id: '4' };
        assert.deepEqual(options.body.body, version === '2' ? '*Ready*' : {
          version: 1, type: 'doc', content: [{ type: 'paragraph',
            content: [{ type: 'text', text: 'Ready', marks: [{ type: 'strong' }] }] }],
        });
        return { id: '4' };
      });
    const base = `/rest/api/${version}`;
    const skipped = projectTypeKey === 'service_desk';
    assert.deepEqual(calls, [base + '/project/PROJ', base + '/issue',
      ...(skipped ? [] : Array(3).fill(base + '/issue/PROJ-9/comment'))]);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
      ...(skipped ? { skippedComments: 3 } : { unknownComments: 2 }) });
  }
});

function exportedJiraLinks(formatted) {
  if (typeof formatted === 'string') {
    return [...formatted.matchAll(/(?:[|!])(https?:\/\/[^\s|!\]]+)/g)].map(([, href]) => href);
  }
  return formatted.content.flatMap(paragraph => paragraph.content.flatMap(node =>
    (node.marks || []).filter(mark => mark.type === 'link').map(mark => mark.attrs.href)));
}

test('Jira issue creation keeps WeKan description and comment attachment links when files are omitted', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const source = 'https://wekan.example.test/boards/';
  const text = '[Original](/boards/cdn/storage/attachments/id) [Other](https://other.example.test/cdn/storage/attachments/id)';
  const cards = [{ cardId: 'one', title: 'Card', description: text, comments: [{ text }] }];
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test/jira', '2']]) {
    const saved = [];
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000', cards,
      async (target, { method, body }) => {
        if (target.endsWith('/project/PROJ')) return { key: 'PROJ', projectTypeKey: 'software' };
        if (target.endsWith('/issue/PROJ-9?fields=project,description')) {
          return { key: 'PROJ-9', id: '10003', fields: { project: { key: 'PROJ' }, description: saved[0] } };
        }
        if (method === 'GET') return { startAt: 0, total: 1,
          [version === '3' ? 'fields' : 'values']: [{ fieldId: 'description', operations: ['set'] }] };
        if (target.endsWith('/issue')) {
          saved.push(body.fields.description);
          return { key: 'PROJ-9', id: '10003' };
        }
        assert.equal(target, `${url}/rest/api/${version}/issue/PROJ-9/comment`);
        saved.push(body.body);
        return { id: '98' };
      }, undefined, { attachmentSourceUrl: source });
    assert.equal(saved.length, 2);
    for (const formatted of saved) {
      assert.deepEqual(exportedJiraLinks(formatted), [
        source + 'cdn/storage/attachments/id', 'https://other.example.test/cdn/storage/attachments/id',
      ]);
    }
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0 });
  }
});

test('Jira Cloud and Data Center export attachments to the created issue', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const bytes = Buffer.from([0x00, 0x80, 0xff]);
  const names = ['Résumé.txt', 'Denied.bin', 'Unconfirmed.bin', 'Repeated.bin', 'Missing.bin'];
  const cards = [{ cardId: 'one', title: 'Card', description: '[Download](/cdn/storage/attachments/0)', comments: [{ text: '![Saved](/cdn/storage/attachments/0/thumbnail) [Download](/cdn/storage/attachments/0) [Denied](/cdn/storage/attachments/1) [Repeated](/cdn/storage/attachments/3)' }],
    attachments: names.map((name, id) => ({ id: String(id), name, type: 'text/plain' })) }];
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test/jira', '2']]) {
    const sent = [];
    let comment;
    let description;
    let created = false;
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000', cards,
      async (target, { method, headers, body, multipartBoundary }) => {
        if (target.includes('/createmeta/')) return { startAt: 0, total: 1,
          [version === '3' ? 'fields' : 'values']: [{ fieldId: 'description', operations: ['set'] }] };
        if (target.endsWith('/issue/PROJ-9?fields=project,description')) {
          return { key: 'PROJ-9', id: '10003', fields: { project: { key: 'PROJ' }, description } };
        }
        if (target.endsWith('/project/PROJ')) return { key: 'PROJ', projectTypeKey: 'software' };
        if (target.endsWith('/issue/PROJ-9/comment')) {
          comment = body.body;
          assert.equal(sent.length, 4);
          return { id: '98' };
        }
        if (target === `${url}/rest/api/${version}/issue`) {
          created = true;
          description = body.fields.description;
          return { key: 'PROJ-9', id: '10003' };
        }
        assert.equal(target, `${url}/rest/api/${version}/issue/PROJ-9/attachments`);
        assert.equal(method, 'POST');
        assert.equal(headers['X-Atlassian-Token'], 'no-check');
        assert.match(headers.Authorization, /^Basic /);
        const separator = Buffer.from('\r\n\r\n');
        const offset = body.indexOf(separator) + separator.length;
        const name = /; filename="([^"]+)"/.exec(body.toString('utf8', 0, offset))[1];
        assert.equal(body.toString('utf8', 0, offset),
          `--${multipartBoundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: text/plain\r\n\r\n`);
        assert.deepEqual(body.subarray(offset, offset + bytes.length), bytes);
        sent.push(name);
        if (name === 'Denied.bin') throw Object.assign(new Error(), { status: 403 });
        return name === 'Unconfirmed.bin' ? [] : [{ id: '81', filename: name, size: bytes.length }];
      }, undefined, { attachmentSourceUrl: 'https://wekan.example.test', readAttachment: async (cardId, id) => {
        assert.equal(created, true);
        assert.equal(cardId, 'one');
        return id === '4' ? null : bytes;
      } });
    const link = version === '3' ? url + '/rest/api/3/attachment/content/81'
      : url + '/secure/attachment/81/R%C3%A9sum%C3%A9.txt';
    assert.deepEqual(exportedJiraLinks(description), ['https://wekan.example.test/cdn/storage/attachments/0']);
    assert.deepEqual(exportedJiraLinks(comment), [link, link, 'https://wekan.example.test/cdn/storage/attachments/1',
      'https://wekan.example.test/cdn/storage/attachments/3']);
    if (version === '3') {
      assert.deepEqual(comment.content[0].content[0], {
        type: 'text', text: 'Saved', marks: [{ type: 'link', attrs: { href: link } }],
      });
    }
    assert.deepEqual(sent, names.slice(0, -1));
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
      skippedAttachments: 2, unknownAttachments: 2, skippedWorkFields: 1 });
  }
});

test('Jira export matches board-visible scalar fields by name and verifies the saved values', async () => {
  const { createJiraIssues, jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const definitions = new Map([
    ['cost', { name: 'Cost', type: 'number' }],
    ['reference', { name: 'Reference', type: 'text' }],
    ['review', { name: 'Review day', type: 'date' }],
    ['timestamp', { name: 'Review day', type: 'date', settings: { jiraDateTime: true } }],
    ['duplicate', { name: 'Ambiguous', type: 'number' }],
    ['secret', { name: 'Secret', type: 'number', adminOnly: true }],
    ['url', { name: 'Reference', type: 'text', settings: { jiraUrl: true } }],
    ['link', { name: 'Review', type: 'text', settings: { openProjectLink: true } }],
    ['longLink', { name: 'Long URL', type: 'text', settings: { openProjectLink: true } }],
    ['unsafe', { name: 'Rejected URL', type: 'text', settings: { jiraUrl: true } }],
    ['wrong', { name: 'Long text', type: 'text' }],
  ]);
  const values = [['cost', 0], ['reference', 'PO-1'], ['review', new Date('2026-03-01T22:00:00Z')],
    ['timestamp', new Date('2026-03-01T22:15:00Z')], ['duplicate', 9], ['secret', 2], ['wrong', 'Text'],
    ['link', 'https://example.test/review?a=1&b=2#notes'], ['longLink', 'https://example.test/' + 'a'.repeat(255)],
    ['url', 'https://docs.example.test/reference?a=1'], ['unsafe', 'file:///local']];
  const customFieldValues = jiraExportCustomFields({ customFields: values.map(([_id, value]) => ({ _id, value })) }, definitions);
  assert.equal(customFieldValues.some(field => field.name === 'Secret'), false);
  const field = (id, name, type, plugin) => ({ fieldId: 'customfield_' + id, name, operations: ['set'],
    schema: { type, custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + plugin } });
  const metadata = [
    field(10, 'Cost', 'number', 'float'),
    field(11, 'Reference', 'string', 'textfield'),
    field(12, 'Review day', 'date', 'datepicker'),
    field(13, 'Ambiguous', 'number', 'float'),
    field(14, 'Ambiguous', 'number', 'float'),
    field(15, 'Long text', 'string', 'url'),
    field(16, 'Cost', 'string', 'textfield'),
    field(17, 'Review day', 'datetime', 'datetime'),
    field(18, 'Reference', 'string', 'url'),
    field(19, 'Rejected URL', 'string', 'url'),
    field(20, 'Review', 'string', 'url'),
    field(21, 'Review', 'string', 'textfield'),
    field(22, 'Long URL', 'string', 'url'),
  ];
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test/jira', '2']]) {
    const submitted = { customfield_10: 0, customfield_11: 'PO-1', customfield_12: '2026-03-01', customfield_17: '2026-03-01T22:15:00.000+0000',
      customfield_18: 'https://docs.example.test/reference?a=1', customfield_20: 'https://example.test/review?a=1&b=2#notes' };
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
      [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
        if (target.includes('/createmeta/')) {
          return { startAt: 0, total: metadata.length, [version === '3' ? 'fields' : 'values']: metadata };
        }
        if (options.method === 'POST') {
          const sent = Object.fromEntries(Object.entries(options.body.fields).filter(([id]) => id.startsWith('customfield_')));
          assert.deepEqual(sent, submitted);
          return { id: '101', key: 'PROJ-9' };
        }
        assert.equal(target, url + `/rest/api/${version}/issue/PROJ-9?fields=project,customfield_10,customfield_11,customfield_12,customfield_17,customfield_20,customfield_18`);
        return { id: '101', key: 'PROJ-9', fields: { ...submitted, customfield_11: null, customfield_17: '2026-03-02T00:15:00.000+0200', project: { key: 'PROJ' } } };
      });
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0, skippedWorkFields: 5 });
  }
});

test('Jira exports multiline custom fields in the destination rich-text format', async () => {
  const { createJiraIssues, jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const value = '**Ready**\n\nSecond test';
  const typed = jiraExportCustomFields({ customFields: [{ _id: 'notes', value }] }, new Map([
    ['notes', { name: 'Acceptance notes', type: 'text', settings: { jiraRichText: true } }],
  ]));
  assert.deepEqual(typed, [{ name: 'Acceptance notes', type: 'jiraRichText', value }]);
  const fromProject = jiraExportCustomFields({ customFields: [{ _id: 'notes', value }] }, new Map([
    ['notes', { name: 'Acceptance notes', type: 'text', settings: { openProjectFormattable: true } }],
  ]));
  assert.deepEqual(fromProject, typed);
  const marks = [{ type: 'strong' }];
  const doc = { type: 'doc', version: 1, content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Ready', marks }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Second test' }] },
  ] };
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test/jira', '2']]) {
    const expected = version === '3' ? doc : '*Ready*\n\nSecond test';
    for (const [customFieldValues, sameName] of [[typed, true], [fromProject, true], [[{ ...typed[0], type: 'text' }], false]]) {
      const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
        [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
          if (target.includes('/createmeta/')) {
            const field = { fieldId: 'customfield_10', name: 'Acceptance notes', operations: ['set'],
              schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textarea' } };
            const fields = [field];
            if (sameName) fields.push({ ...field, fieldId: 'customfield_11', schema: { ...field.schema,
              custom: 'com.atlassian.jira.plugin.system.customfieldtypes:textfield' } });
            return { startAt: 0, total: fields.length, [version === '3' ? 'fields' : 'values']: fields };
          }
          if (options.method === 'POST') {
            assert.deepEqual(options.body.fields.customfield_10, expected);
            assert.equal(options.body.fields.customfield_11, undefined);
            return { id: '101', key: 'PROJ-9' };
          }
          const saved = structuredClone(expected);
          if (version === '3') saved.content[0].content = [
            { type: 'text', text: 'Rea', marks }, { type: 'text', text: 'dy', marks },
          ];
          return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, customfield_10: saved } };
        });
      assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0 });
    }
  }
});

test('Jira export uses destination IDs for dropdowns, radio buttons, and checkboxes', async () => {
  const { createJiraIssues, jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const definitions = new Map([
    ['one', { name: 'Release channel', type: 'dropdown', settings: { dropdownItems: [{ _id: 'local', name: 'Beta' }] } }],
    ['many', { name: 'Targets', type: 'dropdownMultiSelect', settings: {
      dropdownItems: [{ _id: 'one', name: 'Desktop' }, { _id: 'two', name: 'Mobile' }],
    } }],
    ['missing', { name: 'Regions', type: 'dropdownMultiSelect', settings: {
      dropdownItems: [{ _id: 'one', name: 'West' }, { _id: 'two', name: 'East' }],
    } }],
    ['disabled', { name: 'Previous channel', type: 'dropdown', settings: { dropdownItems: [{ _id: 'local', name: 'Beta' }] } }],
    ['clear', { name: 'Optional channel', type: 'dropdown' }],
  ]);
  const customFieldValues = jiraExportCustomFields({ customFields: [
    { _id: 'one', value: 'local' }, { _id: 'many', value: ['one', 'two'] }, { _id: 'missing', value: ['one', 'two'] },
    { _id: 'disabled', value: 'local' }, { _id: 'clear', value: '' },
  ] }, definitions);
  const option = (id, value, disabled = false) => ({ id, value, disabled });
  const field = (id, name, multi, allowedValues) => ({ fieldId: 'customfield_' + id, name, operations: ['set'],
    required: false, allowedValues, schema: { type: multi ? 'array' : 'option', ...(multi ? { items: 'option' } : {}),
      custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + (multi ? 'multiselect' : 'select') } });
  const metadata = [
    field(10, 'Release channel', false, [option('20', 'Beta')]),
    field(11, 'Targets', true, [option('21', 'Desktop'), option('22', 'Mobile')]),
    field(12, 'Regions', true, [option('23', 'West')]),
    field(13, 'Previous channel', false, [option('24', 'Beta', true)]),
    field(14, 'Optional channel', false, [option('25', 'Stable')]),
  ];
  const expected = { customfield_10: { id: '20' }, customfield_11: [{ id: '21' }, { id: '22' }], customfield_14: null };
  for (const [url, version, aliases] of [
    ['https://example.atlassian.net', '3', false], ['https://example.atlassian.net', '3', true],
    ['https://jira.example.test/jira', '2', false], ['https://jira.example.test/jira', '2', true],
  ]) {
    const targetMetadata = metadata.map(field => aliases ? { ...field, schema: {
      ...field.schema, custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' +
        (field.schema.type === 'array' ? 'multicheckboxes' : 'radiobuttons'),
    } } : field);
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
      [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
        if (target.includes('/createmeta/')) {
          return { startAt: 0, total: targetMetadata.length, [version === '3' ? 'fields' : 'values']: targetMetadata };
        }
        if (options.method === 'POST') {
          const sent = Object.fromEntries(Object.entries(options.body.fields).filter(([id]) => id.startsWith('customfield_')));
          assert.deepEqual(sent, expected);
          return { id: '101', key: 'PROJ-9' };
        }
        assert.equal(target, url + `/rest/api/${version}/issue/PROJ-9?fields=project,customfield_10,customfield_11,customfield_14`);
        return { id: '101', key: 'PROJ-9', fields: { ...expected, customfield_11: [{ id: '22' }, { id: '21' }],
          project: { key: 'PROJ' } } };
      });
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0, skippedWorkFields: 2 });
  }
});

test('Jira export creates and verifies web links only through the destination issue API', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const links = [
    { title: 'Build', url: 'https://ci.invalid/build/9', summary: 'Receipt', relationship: 'builds' },
    { title: 'Rejected', url: 'https://ci.invalid/rejected' },
    { title: 'Unknown', url: 'https://ci.invalid/unknown' },
    { title: 'Repeated', url: 'https://ci.invalid/repeated' },
    { title: 'Invalid', url: 'https://name:password@ci.invalid/private' },
  ];
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test/jira', '2']]) {
    const calls = [];
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
      [{ cardId: 'one', title: 'Card', jiraRemoteLinks: links }], async (target, options) => {
        if (target.endsWith('/issue')) return { id: '101', key: 'PROJ-9' };
        calls.push(target);
        const path = url + `/rest/api/${version}/issue/PROJ-9/remotelink`;
        const { relationship, ...object } = links[0];
        if (options.method === 'GET') {
          assert.equal(target, path + '/36');
          return { id: 36, object, relationship };
        }
        assert.equal(target, path);
        if (options.body.object.title === 'Rejected') throw Object.assign(new Error(), { status: 403 });
        if (options.body.object.title === 'Unknown') throw Object.assign(new Error(), { status: 503 });
        if (options.body.object.title === 'Repeated') return { id: 36 };
        assert.deepEqual(options.body, { object, relationship });
        return { id: 36, self: 'https://example.invalid/do-not-follow' };
      });
    assert.equal(calls.length, 5);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
      skippedWebLinks: 2, unknownWebLinks: 2 });
  }
});

test('exports dated Jira worklogs without adjusting estimates or retrying uncertain posts', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const timeEntries = [
    { date: '2026-03-01', hours: 1.25, jiraStartedAt: '2026-03-01T14:30:00.000+0530', note: 'Private note', author: 'Somebody' },
    { date: '2026-03-02', hours: 1 },
    { date: '2026-03-03', hours: 0.5 },
    { date: '2026-03-04', hours: 0.25, jiraStartedAt: '2026-03-03T14:30:00.000+0530' },
    { date: '2026-02-30', hours: 0.5 },
  ];
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test/jira', '2']]) {
    const calls = [];
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
      [{ cardId: 'one', title: 'Card', spentTime: 3, timeEntries }], async (target, options) => {
        if (target.endsWith('/issue')) return { key: 'PROJ-9', id: '10003' };
        calls.push(options.body);
        assert.equal(target, url + `/rest/api/${version}/issue/PROJ-9/worklog?adjustEstimate=leave` +
          (version === '3' ? '&notifyUsers=false' : ''));
        assert.equal(options.method, 'POST');
        if (calls.length === 2) throw Object.assign(new Error('Unavailable'), { status: 503 });
        if (calls.length === 3) throw Object.assign(new Error('No permission'), { status: 403 });
        return { ...options.body, id: '21', issueId: '10003' };
      });
    assert.deepEqual(calls, [
      { started: '2026-03-01T14:30:00.000+0530', timeSpentSeconds: 4500 },
      { started: '2026-03-02T00:00:00.000+0000', timeSpentSeconds: 3600 },
      { started: '2026-03-03T00:00:00.000+0000', timeSpentSeconds: 1800 },
      { started: '2026-03-04T00:00:00.000+0000', timeSpentSeconds: 900 },
    ]);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
      skippedWorklogs: 2, unknownWorklogs: 2 });
  }
});

test('Jira worklog receipts verify the full start timestamp and accept equivalent offsets', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const started = [
    '2026-03-01T02:00:00+0200',
    '2026-03-02T00:00:00.000000001Z',
    '2026-03-03',
  ];
  for (const url of ['https://example.atlassian.net', 'https://jira.example.test/jira']) {
    let count = 0;
    const timeEntries = started.map((_, index) => ({ date: '2026-03-0' + (index + 1), hours: 1 }));
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
      [{ cardId: 'one', title: 'Card', spentTime: 3, timeEntries }], async (target, options) => {
        if (target.endsWith('/issue')) return { key: 'PROJ-9', id: '10003' };
        const timestamp = started[count++];
        return { ...options.body, started: timestamp, id: String(count), issueId: '10003' };
      });
    assert.equal(count, started.length);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0, unknownWorklogs: 2 });
  }
});

test('skips Jira worklogs when they would inflate a corrected total', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const result = await createJiraIssues({ url: 'https://jira.example.test', token: 'fixture' }, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Card', spentTime: 0.5, timeEntries: [{ date: '2026-03-01', hours: 1 }] }],
    async (url, options) => {
      assert.equal(url, 'https://jira.example.test/rest/api/2/issue');
      assert.equal(options.method, 'POST');
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0, skippedWorklogs: 1 });
});

test('round-trips Jira Environment and reports when the destination does not allow it', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const { jiraIssueExtras, JIRA_ENVIRONMENT_FIELD } = await import('../models/lib/jiraIssueExtras.js');
  const adf = { version: 1, type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Staging', marks: [{ type: 'strong' }] }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Linux' }] },
  ] };
  for (const [credentials, version, original] of [
    [{ url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' }, '3', adf],
    [{ url: 'https://jira.example.test/jira', token: 'test-token' }, '2', '*Staging*\n\nLinux'],
  ]) {
    const environment = jiraIssueExtras({ fields: { environment: original } }).custom_fields[JIRA_ENVIRONMENT_FIELD];
    assert.match(environment, /\*\*Staging\*\*\s+Linux/);
    const { formatters } = await import('../models/lib/externalExportFormatters.js');
    const { pruneImportDocument } = await import('../models/lib/importParts.js');
    const file = formatters.jira({ board: { title: 'Test' }, items: [
      { cardId: 'one', title: 'Issue', customFields: { [JIRA_ENVIRONMENT_FIELD]: environment } },
    ] });
    assert.equal(file.issues[0].fields.environment, environment);
    assert.equal(jiraIssueExtras(file.issues[0], { markdown: true }).custom_fields[JIRA_ENVIRONMENT_FIELD], environment);
    assert.equal(pruneImportDocument(file, ['dates'], 'jira').issues[0].fields.environment, undefined);
    const cards = [{ cardId: 'one', title: 'Issue', environment }];
    for (const [writable, saved] of [[true, original], [true, null], [false, undefined]]) {
      const row = { fieldId: 'environment', operations: writable ? ['set'] : [] };
      const result = await createJiraIssues(credentials, 'PROJ', '10000', cards, async (url, options) => {
        if (url.endsWith('/issue/PROJ-9?fields=project,environment')) {
          return { key: 'PROJ-9', id: '10003', fields: { project: { key: 'PROJ' }, environment: saved } };
        }
        if (options.method === 'GET') {
          assert.match(url, /createmeta\/PROJ\/issuetypes\/10000/);
          return { startAt: 0, total: 1, [version === '3' ? 'fields' : 'values']: [row] };
        }
        assert.equal(url, credentials.url + '/rest/api/' + version + '/issue');
        assert.deepEqual(options.body.fields.environment, writable ? original : undefined);
        return { key: 'PROJ-9', id: '10003' };
      });
      assert.equal(result.skippedWorkFields, saved === original ? undefined : 1);
    }
  }
});

test('Jira export clears Environment only when the create field is optional and writable', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const card = { cardId: 'one', title: 'Card', environment: null };
  for (const [url, metadataKey] of [['https://example.atlassian.net', 'fields'], ['https://jira.example.test/jira', 'values']]) {
    for (const [required, operations, saved, skipped] of [
      [false, ['set'], null, false],
      [false, ['set'], undefined, true],
      [true, ['set'], undefined, true],
      [undefined, ['set'], undefined, true],
      [false, [], undefined, true],
    ]) {
      const writable = required === false && operations.includes('set');
      const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000', [card],
        async (target, { method, body }) => {
          if (target.includes('/createmeta/')) {
            return { startAt: 0, total: 1, [metadataKey]: [{ fieldId: 'environment', required, operations }] };
          }
          if (method === 'POST') {
            assert.equal(Object.hasOwn(body.fields, 'environment'), writable);
            if (writable) assert.equal(body.fields.environment, null);
            return { key: 'PROJ-9', id: '90' };
          }
          assert.ok(writable);
          return { key: 'PROJ-9', id: '90', fields: { project: { key: 'PROJ' },
            ...(saved === undefined ? {} : { environment: saved }) } };
        });
      assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
        ...(skipped ? { skippedWorkFields: 1 } : {}) });
    }
  }
});

test('exports Jira Cloud highlights and inline dates as ADF', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const cards = [{ cardId: 'one', title: 'Issue', description: '<span style="background-color:#fedec8">Marked</span> <time datetime="2023-07-26T04:14:39.000Z" data-jira-date-id="export-date">2023-07-26</time>' }];
  await createJiraIssues(credentials, 'PROJ', '10000', cards, async (url, options) => {
    if (options.method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
    assert.equal(url, credentials.url + '/rest/api/3/issue');
    assert.deepEqual(options.body.fields.description.content[0].content,
      [
        { type: 'text', text: 'Marked', marks: [{ type: 'backgroundColor', attrs: { color: '#fedec8' } }] },
        { type: 'text', text: ' ' },
        { type: 'date', attrs: { timestamp: '1690344879000', localId: 'export-date' } },
      ]);
    return { key: 'PROJ-9', id: '10003' };
  });
});

test('exports Jira Cloud mentions and emoji with their local IDs', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const doc = { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [
    { type: 'mention', attrs: { id: 'jira:1', localId: 'ref', accessLevel: '', text: '@Alex' } },
    { type: 'text', text: ' ' },
    { type: 'emoji', attrs: { id: '1f44d', shortName: ':thumbsup:', localId: 'approval', text: '👍' } },
  ] }] };
  const description = jiraTextToMarkdown(doc, adfPlainText);
  const result = await createJiraIssues(credentials, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Issue', description }], async (endpoint, { method, body }) => {
      if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
      assert.equal(endpoint, credentials.url + '/rest/api/3/issue');
      assert.deepEqual(body.fields.description, doc);
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
});

test('exports imported Jira Smart Links and ordinary links as distinct ADF nodes', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const url = 'https://example.test/guide?build=4&mode=preview';
  const original = { version: 1, type: 'doc', content: [
    { type: 'paragraph', content: [
      { type: 'inlineCard', attrs: { url, localId: 'ref-guide' } },
      { type: 'text', text: ' or ' },
      { type: 'text', text: 'read the guide', marks: [{ type: 'link', attrs: { href: url } }] },
    ] },
    { type: 'blockCard', attrs: { url } },
  ] };
  const description = jiraTextToMarkdown(original, adfPlainText);
  const result = await createJiraIssues(credentials, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Issue', description }], async (endpoint, { method, body }) => {
      if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
      assert.equal(endpoint, credentials.url + '/rest/api/3/issue');
      assert.deepEqual(body.fields.description, original);
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
});

test('exports Jira Cloud code spans with their original spaces and link', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const code = { type: 'code' };
  const link = { type: 'link', attrs: { href: 'https://example.test/guide' } };
  const original = { version: 1, type: 'doc', content: [
    { type: 'paragraph', content: [
      { type: 'text', text: ' padded ', marks: [code] },
      { type: 'text', text: ' and ' },
      { type: 'text', text: ' `linked` ', marks: [link, code] },
      { type: 'text', text: ' then ' },
      { type: 'text', text: '   ', marks: [code] },
    ] },
  ] };
  const description = jiraTextToMarkdown(original, adfPlainText);
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack.js');
  const edited = structuredClone(original);
  edited.content.push({ type: 'paragraph', content: [{ type: 'text', text: 'Follow-up' }] });
  assert.deepEqual(jiraCloudDescription(description + '\n\nFollow-up', original), edited);
  const result = await createJiraIssues(credentials, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Issue', description }], async (_endpoint, { method, body }) => {
      if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
      assert.deepEqual(body.fields.description, original);
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
});

test('preserves Jira Cloud link metadata through description edits and export', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const shared = { href: 'https://example.test/guide', title: 'Guide' };
  const original = { version: 1, type: 'doc', content: [
    { type: 'paragraph', content: [
      { type: 'text', text: 'First', marks: [{ type: 'link', attrs: {
        ...shared, collection: 'docs--archive', id: 'one', occurrenceKey: 'révision > 1',
      } }] },
      { type: 'text', text: 'Second', marks: [{ type: 'link', attrs: { ...shared, id: 'two' } }] },
      { type: 'text', text: 'Third', marks: [{ type: 'link', attrs: shared }] },
    ] },
  ] };
  const description = jiraTextToMarkdown(original, adfPlainText);
  const localEdit = description.replace('Second', 'Updated');
  const expected = structuredClone(original);
  expected.content[0].content[1].text = 'Updated';
  assert.deepEqual(jiraCloudDescription(localEdit, original), expected);
  assert.throws(() => jiraCloudDescription(
    localEdit.replace(/jira-link-metadata:[^ ]+/, 'jira-link-metadata:%7B%22href%22%3A%22invalid%22%7D'), original),
  /does not support this formatting/);
  const result = await createJiraIssues(credentials, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Issue', description: localEdit }], async (_endpoint, { method, body }) => {
      if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
      assert.deepEqual(body.fields.description, expected);
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
});

test('exports the optional Jira Cloud hard break text attribute', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const description = 'First<br data-jira-hard-break-text="true" />Second';
  const result = await createJiraIssues(credentials, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Issue', description }], async (endpoint, { method, body }) => {
      if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
      assert.equal(endpoint, credentials.url + '/rest/api/3/issue');
      assert.deepEqual(body.fields.description.content[0].content, [
        { type: 'text', text: 'First' },
        { type: 'hardBreak', attrs: { text: '\n' } },
        { type: 'text', text: 'Second' },
      ]);
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
});

test('exports Jira Cloud numbered lists with list and item IDs', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const ids = encodeURIComponent(JSON.stringify({ listId: 'stages', itemId: 'verify' }));
  const description = `4. <span data-jira-list-ids="${ids}"></span>Verify`;
  const result = await createJiraIssues(credentials, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Issue', description }], async (endpoint, { method, body }) => {
      if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
      assert.equal(endpoint, credentials.url + '/rest/api/3/issue');
      assert.deepEqual(body.fields.description.content, [{
        type: 'orderedList', attrs: { order: 4, localId: 'stages' }, content: [{
          type: 'listItem', attrs: { localId: 'verify' }, content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Verify' }] },
          ],
        }],
      }]);
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
});

test('exports Jira Cloud paragraphs and headings with their local IDs', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const description = '## <span data-jira-text-block-id="heading"></span>Plan\n\n' +
    '<span data-jira-text-block-id="paragraph"></span>Checklist';
  const result = await createJiraIssues(credentials, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Issue', description }], async (endpoint, { method, body }) => {
      if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
      assert.equal(endpoint, credentials.url + '/rest/api/3/issue');
      assert.deepEqual(body.fields.description.content, [
        { type: 'heading', attrs: { level: 2, localId: 'heading' }, content: [{ type: 'text', text: 'Plan' }] },
        { type: 'paragraph', attrs: { localId: 'paragraph' }, content: [{ type: 'text', text: 'Checklist' }] },
      ]);
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
});

test('exports a Jira Cloud horizontal rule with its local ID', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const description = 'Checklist\n\n<hr data-jira-rule-id="section%20one" />';
  const result = await createJiraIssues(credentials, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Issue', description }], async (endpoint, { method, body }) => {
      if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
      assert.equal(endpoint, credentials.url + '/rest/api/3/issue');
      assert.deepEqual(body.fields.description.content, [
        { type: 'paragraph', content: [{ type: 'text', text: 'Checklist' }] },
        { type: 'rule', attrs: { localId: 'section one' } },
      ]);
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
});

test('exports a Jira Cloud code block with and without local IDs and preserves literal endings', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const description = '```js jira-code-unique-id:revision:local:build%20step:no-eol\nconst ready = true;\n```' +
    '\n\n```js jira-code-no-eol\nconst next = true;\n```';
  const result = await createJiraIssues(credentials, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Issue', description }], async (endpoint, { method, body }) => {
      if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
      assert.equal(endpoint, credentials.url + '/rest/api/3/issue');
      assert.deepEqual(body.fields.description.content, [{
        type: 'codeBlock', attrs: { language: 'js', localId: 'build step', uniqueId: 'revision' },
        content: [{ type: 'text', text: 'const ready = true;' }],
      }, {
        type: 'codeBlock', attrs: { language: 'js' },
        content: [{ type: 'text', text: 'const next = true;' }],
      }]);
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
});

test('exports Jira Cloud table display settings with the edited cell text', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const { jiraAdfTableMarker } = await import('../models/lib/jiraWikiMarkup.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const attrs = { layout: 'wide', width: 900, displayMode: 'fixed', isNumberColumnEnabled: true };
  const description = jiraAdfTableMarker(attrs) + '\n\n| Result |\n| --- |\n| Approved |';
  await createJiraIssues(credentials, 'PROJ', '10000', [{ cardId: 'one', title: 'Issue', description }], async (url, options) => {
    if (options.method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
    assert.equal(url, credentials.url + '/rest/api/3/issue');
    const [table] = options.body.fields.description.content;
    assert.equal(table.type, 'table');
    assert.deepEqual(table.attrs, attrs);
    assert.equal(table.content[1].content[0].content[0].content[0].text, 'Approved');
    return { key: 'PROJ-9', id: '10003' };
  });
});

test('exporting to a new Jira Cloud issue keeps media placeholders as text', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const cards = [{ cardId: 'one', title: 'Issue', description: 'Review\n\n`[Jira media 1]`\n\n<blockquote>\n\n`[Jira quote media 1]`\n\n</blockquote>' }];
  await createJiraIssues(credentials, 'PROJ', '10000', cards, async (_url, { method, body }) => {
    if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
    assert.deepEqual(body.fields.description.content, [
      { type: 'paragraph', content: [{ type: 'text', text: 'Review' }] },
      { type: 'paragraph', content: [{ type: 'text', text: '[Jira media 1]', marks: [{ type: 'code' }] }] },
      { type: 'blockquote', content: [
        { type: 'paragraph', content: [{ type: 'text', text: '[Jira quote media 1]', marks: [{ type: 'code' }] }] },
      ] },
    ]);
    return { key: 'PROJ-9', id: '10003' };
  });
});

test('rejects invalid selection before writing and reports an unconfirmed response', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const cards = [{ cardId: 'one', title: 'First' }, { cardId: 'two', title: 'Second' }, { cardId: 'three', title: 'Third' }];
  const noRequest = () => assert.fail('must not send a request');
  await assert.rejects(createJiraIssues(credentials, 'PROJ', 'invalid', cards, noRequest), /Choose a Jira issue type/);
  await assert.rejects(createJiraIssues(credentials, 'PROJ', '12', [...cards, { title: '' }], noRequest), /needs a title/);
  for (const second of [{ key: 'OTHER-10' }, { key: 'proj-9' }, { key: 'PROJ-10', id: 10003 }]) {
    let count = 0;
    const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async () =>
      ++count === 1 ? { key: 'PROJ-9', id: '10003' } : second);
    assert.equal(count, 2);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }],
      stoppedAt: 'two', outcome: 'unknown', status: 0, remaining: 1 });
  }
});

test('paginates Cloud create metadata and excludes types that require a parent', async () => {
  const { listCreateIssueTypes } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const routes = [];
  const types = await listCreateIssueTypes(credentials, 'PROJ', async (url, { method }) => {
    assert.equal(method, 'GET');
    routes.push(new URL(url).pathname + new URL(url).search);
    const startAt = routes.length - 1;
    return { startAt, total: 2, issueTypes: [startAt === 0
      ? { id: '1', name: 'Subtask', subtask: true }
      : { id: '2', name: 'Task', subtask: false }] };
  });
  assert.deepEqual(routes, [0, 1].map(offset => `/rest/api/3/issue/createmeta/PROJ/issuetypes?startAt=${offset}&maxResults=100`));
  assert.deepEqual(types, [{ id: '2', name: 'Task' }]);
});

test('Jira export rejects changing create metadata totals and premature final pages', async () => {
  const { listCreateIssueTypes } = await import('../models/lib/apiImport/jira.js');
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  for (const cloud of [true, false]) {
    const credentials = { url: cloud ? 'https://example.atlassian.net' : 'https://jira.example.test',
      username: 'name@example.com', token: 'test-token' };
    for (const finalPage of [{ total: 3 }, { last: true }]) {
      const request = rows => async (url, { method }) => {
        assert.equal(method, 'GET', 'incomplete metadata must prevent issue creation');
        const offset = Number(new URL(url).searchParams.get('startAt'));
        return { startAt: offset, total: 4, [rows]: [rows === 'fields' || url.includes('/issuetypes/12?')
          ? { fieldId: offset ? 'description' : 'summary' } : { id: String(offset + 1), name: 'Task', subtask: false }],
        ...(offset ? finalPage : {}) };
      };
      await assert.rejects(listCreateIssueTypes(credentials, 'PROJ', request(cloud ? 'issueTypes' : 'values')),
        /Invalid Jira issue type metadata/);
      await assert.rejects(createJiraIssues(credentials, 'PROJ', '12',
        [{ cardId: 'one', title: 'First', dueAt: new Date('2026-12-09') }], request(cloud ? 'fields' : 'values')),
      /Invalid Jira create field metadata/);
    }
  }
});

test('Jira export rejects duplicate create fields even if it already found the requested field', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const cards = [{ cardId: 'one', title: 'First', dueAt: new Date('2026-12-09') }];
  for (const [url, rows] of [['https://example.atlassian.net', 'fields'], ['https://jira.example.test', 'values']]) {
    const offsets = [];
    await assert.rejects(createJiraIssues({ url, username: 'test', token: 'test-token' }, 'PROJ', '12',
      cards, async (url, { method }) => {
        assert.equal(method, 'GET');
        const offset = Number(new URL(url).searchParams.get('startAt'));
        offsets.push(offset);
        return { startAt: offset, total: 2, [rows]: [{ fieldId: 'duedate', operations: offset ? [] : ['set'] }] };
      }), /Invalid or repeated Jira create field metadata/);
    assert.deepEqual(offsets, [0, 1]);
  }
});

test('uses project-scoped legacy metadata when the Data Center endpoint is unavailable', async () => {
  const { listCreateIssueTypes } = await import('../models/lib/apiImport/jira.js');
  const credentials = { url: 'https://jira.example.test/jira', token: 'test-token' };
  const types = await listCreateIssueTypes(credentials, 'PROJ', async url => {
    if (url.includes('/issuetypes?')) throw Object.assign(new Error('Missing endpoint'), { status: 404 });
    assert.equal(url, 'https://jira.example.test/jira/rest/api/2/issue/createmeta?projectKeys=PROJ');
    return { projects: [
      { key: 'OTHER', issuetypes: [{ id: '1', name: 'Other', subtask: false }] },
      { key: 'PROJ', issuetypes: [{ id: '2', name: 'Task', subtask: false }] },
    ] };
  });
  assert.deepEqual(types, [{ id: '2', name: 'Task' }]);
  await assert.rejects(listCreateIssueTypes(credentials, '../PROJ', () => assert.fail('Unexpected request')), /Invalid Jira project key/);
});

test('exports valid due dates as calendar dates and omits unavailable dates', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const payloads = [];
  const cards = [
    { cardId: 'one', title: 'First', dueAt: '2026-12-10T01:00:00+02:00' },
    { cardId: 'two', title: 'Second', dueAt: 'invalid' },
    { cardId: 'three', title: 'Third' },
  ];
  await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method, body }) => {
    if (method === 'GET') {
      const start = Number(new URL(url).searchParams.get('startAt'));
      return { start, last: start === 1, values: [{ fieldId: start ? 'duedate' : 'summary' }] };
    }
    payloads.push(body.fields);
    return { key: `PROJ-${payloads.length}` };
  });
  assert.equal(payloads[0].duedate, '2026-12-09');
  assert.equal(Object.hasOwn(payloads[1], 'duedate'), false);
  assert.equal(Object.hasOwn(payloads[2], 'duedate'), false);
});

test('exports a start date only when there is one writable date field on the create screen', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const cards = [{ cardId: 'one', title: 'First', startAt: '2026-12-08T01:00:00+02:00' }];
  const first = { fieldId: 'customfield_10400', name: 'Start date', schema: { type: 'date' }, operations: ['set'] };
  for (const [second, ambiguous] of [[{ ...first, fieldId: 'customfield_10401' }, true],
    [{ ...first, fieldId: 'customfield_10401', operations: [] }, false]]) {
    const offsets = [];
    const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method, body }) => {
      if (method === 'GET' && url.endsWith('/issue/PROJ-9?fields=project,customfield_10400')) {
        return { key: 'PROJ-9', id: '90', fields: { project: { key: 'PROJ' }, customfield_10400: '2026-12-07' } };
      }
      if (method === 'GET') {
        const startAt = Number(new URL(url).searchParams.get('startAt'));
        offsets.push(startAt);
        return { fields: [startAt ? second : first], startAt, total: 2 };
      }
      assert.equal(body.fields.customfield_10400, ambiguous ? undefined : '2026-12-07');
      assert.equal(Object.hasOwn(body.fields, 'customfield_10401'), false);
      return { key: 'PROJ-9', id: '90' };
    });
    assert.deepEqual(offsets, [0, 1]);
    assert.equal(result.skippedStartDates, ambiguous ? 1 : undefined);
  }
});

test('Jira export reports start and due dates that the destination did not save', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const start = { fieldId: 'customfield_10400', name: 'Start date', schema: { type: 'date' }, operations: ['set'] };
  const due = { fieldId: 'duedate', operations: ['set'] };
  const card = { cardId: 'one', title: 'Card', startAt: '2026-12-07', dueAt: '2026-12-09' };
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  for (const [saved, omissions] of [
    [{ duedate: '2026-12-09', customfield_10400: '2026-12-07' }, {}],
    [{ duedate: '2026-12-10', customfield_10400: null }, { skippedDueDates: 1, skippedStartDates: 1 }],
  ]) {
    const result = await createJiraIssues(credentials, 'PROJ', '12', [card], async (url, { method, body }) => {
      if (url.includes('/createmeta/')) return { fields: [start, due], startAt: 0, total: 2 };
      if (method === 'POST') {
        assert.equal(body.fields.customfield_10400, card.startAt);
        assert.equal(body.fields.duedate, card.dueAt);
        return { key: 'PROJ-9', id: '90' };
      }
      assert.equal(new URL(url).searchParams.get('fields'), 'project,duedate,customfield_10400');
      return { key: 'PROJ-9', id: '90', fields: { project: { key: 'PROJ' }, ...saved } };
    });
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0, ...omissions });
  }
});

test('exports mapped time estimates in whole minutes and reports unavailable or fractional values', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const cards = [{ cardId: 'one', title: 'First', timetracking: { originalEstimateSeconds: 0,
    remainingEstimateSeconds: 3600, timeSpentSeconds: 300 } },
  { cardId: 'two', title: 'Second', timetracking: { originalEstimateSeconds: 61 } }];
  for (const [available, saved, skipped] of [
    [true, { originalEstimateSeconds: 0, remainingEstimateSeconds: 3600 }, 1],
    [true, { originalEstimateSeconds: 0, remainingEstimateSeconds: 1800 }, 2],
    [true, { originalEstimateSeconds: '0' }, 3],
    [false, undefined, 3],
  ]) {
    const payloads = [];
    const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method, body }) => {
      if (method === 'GET' && url.endsWith('/issue/PROJ-1?fields=project,timetracking')) {
        return { id: '10001', key: 'PROJ-1', fields: { project: { key: 'PROJ' }, timetracking: saved } };
      }
      if (method === 'GET') return { start: 0, last: true,
        values: [{ fieldId: 'timetracking', operations: available ? ['set'] : [] }] };
      payloads.push(body.fields);
      return { key: `PROJ-${payloads.length}`, id: String(10000 + payloads.length) };
    });
    assert.deepEqual(payloads[0].timetracking, available ? { originalEstimate: '0m', remainingEstimate: '60m' } : undefined);
    assert.equal(payloads[1].timetracking, undefined);
    assert.equal(result.skippedTimeEstimates, skipped);
  }
});

test('reports due dates skipped when the selected Jira issue type hides the field', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const cards = [{ cardId: 'one', title: 'First', dueAt: new Date('2026-12-09') }];
  const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method, body }) => {
    if (method === 'GET') {
      assert.equal(new URL(url).pathname, '/rest/api/3/issue/createmeta/PROJ/issuetypes/12');
      return { fields: [{ fieldId: 'summary' }], startAt: 0, total: 1 };
    }
    assert.equal(Object.hasOwn(body.fields, 'duedate'), false);
    return { key: 'PROJ-9' };
  });
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0, skippedDueDates: 1 });
});

test('reads the selected issue type field metadata from older Jira Data Center', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const cards = [{ cardId: 'one', title: 'First', dueAt: new Date('2026-12-09') }];
  const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method, body }) => {
    if (method === 'GET' && url.endsWith('/issue/PROJ-9?fields=project,duedate')) {
      return { key: 'PROJ-9', id: '90', fields: { project: { key: 'PROJ' }, duedate: '2026-12-09' } };
    }
    if (method === 'GET') {
      if (url.includes('/issuetypes/12?')) throw Object.assign(new Error('Missing endpoint'), { status: 404 });
      assert.equal(new URL(url).searchParams.get('expand'), 'projects.issuetypes.fields');
      return { projects: [{ key: 'PROJ', issuetypes: [
        { id: '12', fields: { duedate: { required: false } } },
        { id: '13', fields: {} },
      ] }] };
    }
    assert.equal(body.fields.duedate, '2026-12-09');
    return { key: 'PROJ-9', id: '90' };
  });
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0 });
});

test('exports Jira-compatible labels and counts incompatible names without rewriting them', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const cards = [{ cardId: 'one', title: 'First', labelNames: ['priority', 'priority', 'has space', 'a'.repeat(256)] }];
  for (const [saved, skippedLabels] of [[['automation', 'priority'], 2], [['Priority'], 3], [null, 3]]) {
    const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method, body }) => {
      if (url.endsWith('/issue/PROJ-9?fields=project,labels')) {
        return { key: 'PROJ-9', id: '90', fields: { project: { key: 'PROJ' }, labels: saved } };
      }
      if (method === 'GET') return { start: 0, last: true, values: [{ fieldId: 'labels' }] };
      assert.deepEqual(body.fields.labels, ['priority']);
      return { key: 'PROJ-9', id: '90' };
    });
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0, skippedLabels });
  }
});

test('creates each scoped issue link once, preserves direction, and stops on an uncertain link write', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const cards = [
    { cardId: 'one', title: 'First', cardDependencies: [{ type: 'blocks', cardId: 'two' }, { type: 'related-to', cardId: 'other' }] },
    { cardId: 'two', title: 'Second', cardDependencies: [{ type: 'is-blocked-by', cardId: 'one' },
      { type: 'duplicates', cardId: 'three' }, { type: 'related-to', cardId: 'three' }] },
    { cardId: 'three', title: 'Third' },
  ];
  let created = 0;
  const links = [];
  const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method, body, emptyStatus }) => {
    const path = new URL(url).pathname;
    if (path === '/rest/api/3/issue') return { key: `PROJ-${++created}` };
    assert.equal(created, 3);
    if (method === 'GET') return { issueLinkTypes: [
      { id: '30', outward: 'blocks', inward: 'is blocked by' },
      { id: '50', outward: 'duplicates', inward: 'is duplicated by' },
      { id: '60', outward: 'relates to', inward: 'relates to' },
    ] };
    assert.equal(path, '/rest/api/3/issueLink');
    assert.equal(emptyStatus, 201);
    links.push(body);
    if (links.length === 2) throw new Error('Connection interrupted');
    return null;
  });
  assert.deepEqual(links, [
    { type: { id: '30' }, inwardIssue: { key: 'PROJ-1' }, outwardIssue: { key: 'PROJ-2' } },
    { type: { id: '50' }, inwardIssue: { key: 'PROJ-2' }, outwardIssue: { key: 'PROJ-3' } },
  ]);
  assert.equal(result.created.length, 3);
  assert.equal(result.createdDependencies, 1);
  assert.equal(result.skippedDependencies, 1);
  assert.deepEqual(result.dependencyFailure, { outcome: 'unknown', status: 0, remaining: 1 });
});

test('reports ambiguous or unconfigured Jira link types without trying to write them', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const cards = [
    { cardId: 'one', title: 'First', cardDependencies: [
      { type: 'blocks', cardId: 'two' }, { type: 'related-to', cardId: 'two' },
    ] },
    { cardId: 'two', title: 'Second' },
  ];
  let created = 0;
  const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method }) => {
    const path = new URL(url).pathname;
    if (path === '/rest/api/2/issue' && method === 'POST') return { key: `PROJ-${++created}` };
    assert.equal(method, 'GET', 'there is no unambiguous supported type to post');
    assert.equal(path, '/rest/api/2/issueLinkType');
    return { issueLinkTypes: ['30', '31'].map(id => ({ id, outward: 'blocks', inward: 'is blocked by' })) };
  });
  assert.equal(result.created.length, 2);
  assert.equal(result.createdDependencies, 0);
  assert.equal(result.skippedDependencies, 2);
});

test('creates parents before their subtasks and reports unrepresentable parent links', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const cards = [
    { cardId: 'grandchild', title: 'Grandchild', parentId: 'child', parentIds: ['child', 'parent'] },
    { cardId: 'child', title: 'Child', parentId: 'other', parentIds: ['other', 'parent'], dueAt: new Date('2026-12-09') },
    { cardId: 'parent', title: 'Parent' },
    { cardId: 'outside', title: 'External parent', parentId: 'unselected' },
    { cardId: 'cycle', title: 'Cyclic parent', parentId: 'cycle' },
  ];
  const payloads = [];
  const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method, body }) => {
    const path = new URL(url).pathname;
    if (method === 'GET') {
      const key = path.match(/\/issue\/(PROJ-\d+)$/)?.[1];
      if (key) {
        const index = Number(key.split('-')[1]);
        return { key, id: String(index), fields: { project: { key: 'PROJ' },
          parent: payloads[index - 1].parent, duedate: payloads[index - 1].duedate } };
      }
      if (path.endsWith('/issuetypes')) return { start: 0, last: true, values: [
        { id: '12', name: 'Task', subtask: false }, { id: '13', name: 'Subtask', subtask: true },
      ] };
      assert.ok(path.endsWith('/issuetypes/13'));
      return { start: 0, last: true, values: [{ fieldId: 'duedate' }] };
    }
    payloads.push(body.fields);
    return { key: `PROJ-${payloads.length}`, id: String(payloads.length) };
  }, '13');
  assert.deepEqual(payloads.map(fields => [fields.summary, fields.issuetype.id, fields.parent?.key]), [
    ['Parent', '12', undefined], ['Grandchild', '13', 'PROJ-1'], ['Child', '13', 'PROJ-1'],
    ['External parent', '12', undefined], ['Cyclic parent', '12', undefined],
  ]);
  assert.equal(payloads[2].duedate, '2026-12-09');
  assert.equal(result.skippedParents, 4);
  assert.equal(result.remaining, 0);
});

test('rejects a selected regular Jira issue type as the subtask type before writing', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const cards = [{ cardId: 'parent', title: 'Parent' }, { cardId: 'child', title: 'Child', parentId: 'parent' }];
  await assert.rejects(createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method }) => {
    assert.equal(method, 'GET');
    return { start: 0, last: true, values: [{ id: '13', name: 'Bug', subtask: false }] };
  }, '13'), /Choose a Jira subtask type/);
});

test('exports a priority label only as a uniquely allowed Jira priority ID', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const labels = ['priority:High'];
  const cards = [{ cardId: 'one', title: 'First', labelNames: labels }];
  for (const [options, expected, operations, changed] of [
    [[{ id: '2', name: 'High' }], { id: '2' }],
    [[{ id: '2', name: 'High' }], { id: '2' }, undefined, true],
    [[{ id: '2', name: 'High' }, { id: '3', name: 'HIGH' }], undefined],
    [[{ id: '2', name: 'Low' }], undefined],
    [[{ id: '2', name: 'High' }], undefined, ['add']],
  ]) {
    let fields;
    const result = await createJiraIssues(credentials, 'PROJ', '10000', cards, async (url, request) => {
      if (url.endsWith('/PROJ-9?fields=project,priority')) {
        return { key: 'PROJ-9', id: '10003', fields: { project: { key: 'PROJ' },
          priority: changed ? { id: '3' } : expected } };
      }
      if (request.method === 'GET') return { start: 0, last: true, values: [
        { fieldId: 'priority', allowedValues: options, operations }, { fieldId: 'labels' },
      ] };
      fields = request.body.fields;
      return { key: 'PROJ-9', id: '10003' };
    });
    assert.equal(result.created.length, 1);
    assert.equal(result.skippedWorkFields, changed ? 1 : undefined);
    assert.deepEqual(fields.priority, expected);
    assert.deepEqual(fields.labels, expected ? undefined : labels);
  }
  let fields;
  const result = await createJiraIssues(credentials, 'PROJ', '10000', [{
    ...cards[0], labelNames: ['priority:High', 'priority:Low', 'Support'],
  }], async (url, request) => {
    if (url.endsWith('/PROJ-9?fields=project,priority,labels')) {
      return { key: 'PROJ-9', id: '10003', fields: { project: { key: 'PROJ' }, priority: { id: '2' }, labels: ['priority:Low', 'Support'] } };
    }
    if (request.method === 'GET') return { start: 0, last: true, values: [
      { fieldId: 'priority', allowedValues: [{ id: '2', name: 'High' }, { id: '3', name: 'Low' }] },
      { fieldId: 'labels' },
    ] };
    fields = request.body.fields;
    return { key: 'PROJ-9', id: '10003' };
  });
  assert.equal(result.created.length, 1);
  assert.deepEqual(fields.priority, { id: '2' });
  assert.deepEqual(fields.labels, ['priority:Low', 'Support']);
  assert.equal(result.skippedWorkFields, undefined);
});

test('exports fix and affected versions to the selected Jira issue type without guessing', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const labels = ['version:Milestone 2', 'version:Old', 'affects:1.0', 'affects:Ambiguous'];
  const cards = [{ cardId: 'one', title: 'First', labelNames: labels }];
  await createJiraIssues(credentials, 'PROJ', '10000', cards, async (url, request) => {
    if (request.method === 'GET') return { start: 0, last: true, values: [
      { fieldId: 'fixVersions', allowedValues: [{ id: '2', name: 'Milestone 2' }, { id: '4', name: 'Old', archived: true }] },
      { fieldId: 'versions', allowedValues: [{ id: '1', name: '1.0' }, { id: '5', name: 'Ambiguous' }, { id: '6', name: 'Ambiguous' }] },
      { fieldId: 'labels' },
    ] };
    assert.deepEqual(request.body.fields.fixVersions, [{ id: '2' }]);
    assert.deepEqual(request.body.fields.versions, [{ id: '1' }]);
    assert.deepEqual(request.body.fields.labels, ['version:Old', 'affects:Ambiguous']);
    return { key: 'PROJ-9', id: '10003' };
  });
});

test('Jira export skips descriptions, due dates and labels that cannot be set', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const cards = [{ cardId: 'one', title: 'First', description: 'Details', dueAt: '2026-12-09', labelNames: ['Support'] }];
  const result = await createJiraIssues(credentials, 'PROJ', '10000', cards, async (url, request) => {
    if (request.method === 'GET') return { start: 0, last: true, values: [
      { fieldId: 'duedate', operations: [] },
      { fieldId: 'labels', operations: ['add'] },
      { fieldId: 'description', operations: [] },
    ] };
    assert.equal(Object.hasOwn(request.body.fields, 'duedate'), false);
    assert.equal(Object.hasOwn(request.body.fields, 'labels'), false);
    assert.equal(Object.hasOwn(request.body.fields, 'description'), false);
    return { key: 'PROJ-9', id: '10003' };
  });
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
    skippedDueDates: 1, skippedLabels: 1, skippedWorkFields: 1 });
});

test('exports explicitly tagged Jira components without treating ordinary labels as components', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const labels = ['component:Backend', 'component:UI', 'component:Ambiguous', 'Security'];
  const cards = [{ cardId: 'one', title: 'First', labelNames: labels }];
  await createJiraIssues(credentials, 'PROJ', '10000', cards, async (url, request) => {
    if (request.method === 'GET') return { start: 0, last: true, values: [
      { fieldId: 'components', allowedValues: [
        { id: '2', name: 'Backend' }, { id: '3', name: 'UI' }, { id: '6', name: 'Security' },
        { id: '7', name: 'Ambiguous' }, { id: '8', name: 'Ambiguous' },
      ] },
      { fieldId: 'labels' },
    ] };
    assert.deepEqual(request.body.fields.components, [{ id: '2' }, { id: '3' }]);
    assert.deepEqual(request.body.fields.labels, ['component:Ambiguous', 'Security']);
    return { key: 'PROJ-9', id: '10003' };
  });
});

test('preserves a three-level hierarchy with verified Jira Cloud issue types', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const types = [
    { id: '11', name: 'Epic', subtask: false, hierarchyLevel: 1 },
    { id: '12', name: 'Task', subtask: false, hierarchyLevel: 0 },
    { id: '13', name: 'Subtask', subtask: true, hierarchyLevel: -1 },
  ];
  const cards = [
    { cardId: 'leaf', title: 'Leaf', parentId: 'middle' },
    { cardId: 'middle', title: 'Middle', parentId: 'root' },
    { cardId: 'root', title: 'Root' },
  ];
  for (const writable of [true, false]) {
    const issued = [];
    const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method, body }) => {
      const path = new URL(url).pathname;
      if (path === '/rest/api/3/project/PROJ') return { key: 'PROJ', issueTypes: types };
      if (path.endsWith('/issuetypes')) return { startAt: 0, total: types.length, issueTypes: types };
      if (path.endsWith('/issuetypes/12')) return { startAt: 0, total: 1,
        fields: [{ fieldId: 'parent', operations: writable ? ['set'] : [] }] };
      const key = path.match(/\/issue\/(PROJ-\d+)$/)?.[1];
      if (key) {
        const index = Number(key.split('-')[1]);
        return { key, id: String(index), fields: { project: { key: 'PROJ' },
          parent: { key: issued[index - 1][2] } } };
      }
      assert.equal(method, 'POST');
      issued.push([body.fields.summary, body.fields.issuetype.id, body.fields.parent?.key]);
      return { key: `PROJ-${issued.length}`, id: String(issued.length) };
    }, '13');
    if (writable) {
      assert.deepEqual(issued, [['Root', '11', undefined], ['Middle', '12', 'PROJ-1'], ['Leaf', '13', 'PROJ-2']]);
      assert.equal(result.skippedParents, undefined);
    } else {
      assert.equal(result.skippedParents, 1);
      assert.ok(issued.every(([, type]) => type !== '11'));
    }
  }
});

test('exports a four-level Jira hierarchy only with a unique, writable path', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'test-token' };
  const supported = [
    { id: '10', name: 'Initiative', subtask: false, hierarchyLevel: 2 },
    { id: '11', name: 'Epic', subtask: false, hierarchyLevel: 1 },
    { id: '12', name: 'Task', subtask: false, hierarchyLevel: 0 },
    { id: '13', name: 'Subtask', subtask: true, hierarchyLevel: -1 },
  ];
  const cards = ['Leaf', 'Task', 'Epic', 'Initiative'].map((title, index, names) => ({
    cardId: title, title, parentId: names[index + 1],
  }));
  for (const mode of ['supported', 'changed-parent', 'ambiguous', 'read-only']) {
    const types = mode === 'ambiguous' ? [...supported, { ...supported[1], id: '14' }] : supported;
    const issued = [];
    const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, { method, body }) => {
      const path = new URL(url).pathname;
      if (path === '/rest/api/3/project/PROJ') return { key: 'PROJ', issueTypes: types };
      if (path.endsWith('/issuetypes')) return { startAt: 0, total: types.length, issueTypes: types };
      if (/\/issuetypes\/(11|12)$/.test(path)) {
        const operations = mode === 'read-only' && path.endsWith('/11') ? [] : ['set'];
        return { startAt: 0, total: 1, fields: [{ fieldId: 'parent', operations }] };
      }
      const key = path.match(/\/issue\/(PROJ-\d+)$/)?.[1];
      if (key) {
        const index = Number(key.split('-')[1]);
        return { key, id: String(index), fields: { project: { key: 'PROJ' },
          parent: { key: mode === 'changed-parent' && index === 2 ? 'PROJ-99' : issued[index - 1][2] } } };
      }
      assert.equal(method, 'POST');
      issued.push([body.fields.summary, body.fields.issuetype.id, body.fields.parent?.key]);
      return { key: `PROJ-${issued.length}`, id: String(issued.length) };
    }, '13');
    if (mode === 'supported' || mode === 'changed-parent') {
      assert.deepEqual(issued, [
        ['Initiative', '10', undefined], ['Epic', '11', 'PROJ-1'],
        ['Task', '12', 'PROJ-2'], ['Leaf', '13', 'PROJ-3'],
      ]);
      assert.equal(result.skippedParents, mode === 'changed-parent' ? 1 : undefined);
    } else {
      assert.equal(result.skippedParents, 2);
      assert.ok(issued.every(([, type]) => type === '12' || type === '13'));
    }
  }
});

test('Jira export clears Resolution only when the create field is optional and writable', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'fixture' };
  const card = { cardId: 'one', title: 'Card', resolution: null };
  for (const [required, operations, saved, skipped] of [
    [false, ['set'], null, false],
    [false, ['set'], { id: '18' }, true],
    [false, ['set'], undefined, true],
    [true, ['set'], undefined, true],
    [false, [], undefined, true],
  ]) {
    const writable = !required && operations.includes('set');
    const result = await createJiraIssues(credentials, 'PROJ', '10000', [card], async (url, { method, body }) => {
      if (url.includes('/createmeta/')) {
        return { startAt: 0, total: 1, fields: [{ fieldId: 'resolution', required, operations }] };
      }
      if (method === 'POST') {
        assert.equal(Object.hasOwn(body.fields, 'resolution'), writable);
        if (writable) assert.equal(body.fields.resolution, null);
        return { key: 'PROJ-9', id: '90' };
      }
      assert.ok(writable);
      return { key: 'PROJ-9', id: '90', fields: { project: { key: 'PROJ' },
        ...(saved === undefined ? {} : { resolution: saved }) } };
    });
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
      ...(skipped ? { skippedWorkFields: 1 } : {}) });
  }
});

test('exports a resolution only if Jira create metadata offers one matching option', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const resolution = { id: '18', name: 'Fixed' };
  const supported = { fieldId: 'resolution', operations: ['set'], allowedValues: [resolution] };
  for (const [url, version, rows] of [
    ['https://example.atlassian.net', '3', 'fields'],
    ['https://jira.example.test/jira', '2', 'values'],
  ]) {
    for (const [metadata, expected, saved] of [
      [[supported], { id: '18' }, resolution],
      [[supported], { id: '18' }, { ...resolution, id: '19' }],
      [[supported], { id: '18' }, null],
      [[], undefined],
      [[{ ...supported, operations: ['remove'] }], undefined],
      [[{ ...supported, allowedValues: [resolution, { id: '19', name: 'FIXED' }] }], undefined],
    ]) {
      let sent;
      const result = await createJiraIssues({ url, username: 'name@example.com', token: 'test-token' },
        'PROJ', '10000', [{ cardId: 'one', title: 'Resolved issue', resolution: 'Fixed' }], async (endpoint, options) => {
          const issueUrl = `${url}/rest/api/${version}/issue`;
          if (endpoint.endsWith('/PROJ-9?fields=project,resolution')) {
            return { key: 'PROJ-9', id: '9', fields: { project: { key: 'PROJ' }, resolution: saved } };
          }
          if (options.method === 'GET') {
            assert.equal(endpoint, `${issueUrl}/createmeta/PROJ/issuetypes/10000?startAt=0&maxResults=100`);
            return { startAt: 0, total: metadata.length, [rows]: metadata };
          }
          assert.equal(endpoint, issueUrl);
          sent = options.body.fields.resolution;
          return { key: 'PROJ-9', id: '9' };
        });
      assert.equal(result.created.length, 1);
      assert.deepEqual(sent, expected);
      assert.equal(result.skippedWorkFields, saved?.id === '18' ? undefined : 1);
    }
  }
});

test('Jira export preserves an unassigned card only when the create field allows it', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const card = { cardId: 'one', title: 'Card', assignee: null };
  for (const [url, rows] of [['https://example.atlassian.net', 'fields'], ['https://jira.example.test/jira', 'values']]) {
    for (const [required, saved, skipped] of [[false, null, false], [false, { name: 'Owner' }, true], [true, undefined, true]]) {
      const result = await createJiraIssues({ url, username: 'name@example.com', token: 'fixture' },
        'PROJ', '10000', [card], async (endpoint, { method, body }) => {
          if (endpoint.includes('/createmeta/')) {
            return { startAt: 0, total: 1, [rows]: [{ fieldId: 'assignee', operations: ['set'], required }] };
          }
          if (method === 'POST') {
            assert.equal(Object.hasOwn(body.fields, 'assignee'), !required);
            if (!required) assert.equal(body.fields.assignee, null);
            return { key: 'PROJ-9', id: '90' };
          }
          assert.ok(endpoint.endsWith('/issue/PROJ-9?fields=project,assignee'));
          return { key: 'PROJ-9', id: '90', fields: { project: { key: 'PROJ' }, assignee: saved } };
        });
      assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
        ...(skipped ? { skippedPeople: 1 } : {}) });
    }
  }
});

test('exports Jira people only when permitted by the create form and confirmed on the destination', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  for (const [url, version, rows, key, param] of [
    ['https://example.atlassian.net', '3', 'fields', 'accountId', 'accountId'],
    ['https://jira.example.test/jira', '2', 'values', 'name', 'username'],
  ]) {
    const calls = [];
    const receipts = [];
    const result = await createJiraIssues({ url, username: 'name@example.com', token: 'test-token' },
      'PROJ', '10000', [
        { cardId: 'one', title: 'First', assignee: 'Owner', reporter: 'Reporter' },
        { cardId: 'two', title: 'Second', assignee: 'Owner', reporter: 'Inactive' },
      ], async (endpoint, options) => {
        const path = new URL(endpoint);
        if (path.pathname.includes('/createmeta/')) return { startAt: 0, total: 2, [rows]: [
          { fieldId: 'assignee', operations: ['set'] },
          { fieldId: 'reporter', operations: ['set'], allowedValues: [{ [key]: 'Reporter', active: true }, { [key]: 'Inactive', active: false }] },
        ] };
        if (path.pathname.endsWith('/issue/PROJ-9') || path.pathname.endsWith('/issue/PROJ-10')) {
          const keyValue = path.pathname.split('/').pop();
          receipts.push(path.searchParams.get('fields'));
          return { key: keyValue, id: keyValue.slice(5), fields: { project: { key: 'PROJ' },
            assignee: { [key]: keyValue === 'PROJ-9' ? 'Owner' : 'Other' } } };
        }
        calls.push({ endpoint, ...options });
        if (options.method === 'GET') {
          assert.ok(path.pathname.endsWith('/rest/api/' + version + '/user/assignable/search'));
          assert.equal(path.searchParams.get(param), 'Owner');
          assert.equal(path.searchParams.get('project'), 'PROJ');
          return [{ [key]: 'Owner', active: true }];
        }
        const id = options.body.fields.summary === 'First' ? '9' : '10';
        return { key: 'PROJ-' + id, id };
      });
    assert.equal(calls.filter(call => call.method === 'GET').length, 1);
    const [first, second] = calls.filter(call => call.method === 'POST').map(call => call.body.fields);
    assert.deepEqual(first.assignee, { [key]: 'Owner' });
    assert.deepEqual(first.reporter, { [key]: 'Reporter' });
    assert.deepEqual(second.assignee, { [key]: 'Owner' });
    assert.equal(second.reporter, undefined);
    assert.deepEqual(receipts, ['project,assignee,reporter', 'project,assignee']);
    assert.equal(result.skippedPeople, 3);
  }
});

test('Jira export uses Scrum fix versions and preserves other allowed issue fields', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  let sent;
  const result = await createJiraIssues(credentials, 'PROJ', '10000', [{
    cardId: 'one', title: 'First', fixVersions: [{ id: '4' }, 'Another', { id: '7' }, 'Missing'],
    labelNames: ['version:Stale', 'affects:Old', 'component:UI', 'Support'],
  }], async (url, request) => {
    if (url.endsWith('/PROJ-9?fields=project,labels,fixVersions,versions,components')) {
      return { key: 'PROJ-9', id: '10003', fields: { project: { key: 'PROJ' },
        fixVersions: [{ id: '6' }, { id: '4' }], versions: [{ id: '8' }], components: [], labels: ['Support'] } };
    }
    if (request.method === 'GET') return { start: 0, last: true, values: [
      { fieldId: 'fixVersions', allowedValues: [{ id: '4', name: 'Duplicate' }, { id: '5', name: 'Duplicate' },
        { id: '6', name: 'Another' }, { id: '7', name: 'Archived', archived: true }] },
      { fieldId: 'versions', allowedValues: [{ id: '3', name: 'Old' }] },
      { fieldId: 'labels' },
      { fieldId: 'components', allowedValues: [{ id: '9', name: 'UI' }] },
    ] };
    sent = request.body.fields;
    return { key: 'PROJ-9', id: '10003' };
  });
  assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
  assert.deepEqual(sent.fixVersions, [{ id: '4' }, { id: '6' }]);
  assert.deepEqual(sent.versions, [{ id: '3' }]);
  assert.deepEqual(sent.components, [{ id: '9' }]);
  assert.deepEqual(sent.labels, ['Support']);
  assert.equal(result.skippedWorkFields, 4);
});

test('Jira export can create missing destination versions before reading issue type metadata', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const releaseCandidates = [
    { name: 'Existing', released: false },
    { name: 'Launch', released: true, plannedStart: '2028-02-29', releaseDate: '2028-03-03', notes: 'Release notes' },
    { name: 'Archived', archived: true },
    { name: 'Archived', archived: true, released: true },
  ];
  for (const cloud of [false, true]) {
    const credentials = { url: cloud ? 'https://example.atlassian.net' : 'https://jira.example.test',
      username: 'test@example.test', token: 'test-token' };
    const base = `/rest/api/${cloud ? '3' : '2'}`;
    const versions = [{ name: 'Existing', id: '2' }];
    const written = [];
    const result = await createJiraIssues(credentials, 'PROJ', '10000', [
      { cardId: 'one', title: 'First', fixVersions: ['Launch'] },
    ], async (url, { method, body }) => {
      const urlPath = new URL(url).pathname;
      if (urlPath === `${base}/project/PROJ/versions`) return versions;
      if (urlPath === `${base}/project/PROJ`) return { key: 'PROJ', id: '7' };
      if (urlPath === `${base}/version`) {
        assert.equal(method, 'POST');
        written.push(body);
        const row = { ...body, id: '3' };
        versions.push(row);
        return row;
      }
      if (method === 'GET') {
        const metadata = [{ fieldId: 'fixVersions', allowedValues: versions }];
        return cloud ? { startAt: 0, total: 1, fields: metadata } : { start: 0, last: true, values: metadata };
      }
      assert.deepEqual(body.fields.fixVersions, [{ id: '3' }]);
      return { key: 'PROJ-9', id: '10003' };
    }, undefined, { releaseCandidates });
    assert.deepEqual(written, [{ name: 'Launch', projectId: 7, archived: false, released: true,
      startDate: '2028-02-29', releaseDate: '2028-03-03', description: 'Release notes' }]);
    assert.equal(result.createdVersions, 1);
    assert.equal(result.skippedVersions, 1);
  }
});

test('Jira stops creating versions on a reused destination ID and still exports issues', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'fixture' };
  const existing = [{ name: 'Existing', id: 2 }];
  const releaseCandidates = ['First', 'Repeated', 'Remaining'].map(name => ({ name }));
  for (const repeatedId of ['2', '3']) {
    const attempts = [];
    const result = await createJiraIssues(credentials, 'PROJ', '10000', [{ cardId: 'one', title: 'Card' }],
      async (address, { body }) => {
        const path = new URL(address).pathname;
        if (path.endsWith('/project/PROJ/versions')) return existing;
        if (path.endsWith('/project/PROJ')) return { id: '7', key: 'PROJ' };
        if (path.endsWith('/version')) {
          attempts.push(body.name);
          return { ...body, id: attempts.length === 1 ? '3' : repeatedId };
        }
        assert.ok(path.endsWith('/issue'));
        return { key: 'PROJ-9', id: '10003' };
      }, undefined, { releaseCandidates });
    assert.deepEqual(attempts, ['First', 'Repeated']);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
      createdVersions: 1, skippedVersions: 2, versionOutcomeUnknown: true });
  }
});

test('Jira export archives new versions only after confirming every issue assignment', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const releaseCandidates = [{ name: 'Release', archived: true, released: true }];
  for (const mode of ['confirmed', 'missing', 'wrong-id', 'wrong-project']) {
    const confirm = mode === 'confirmed';
    const actions = [];
    let version;
    const result = await createJiraIssues(credentials, 'PROJ', '10000', [
      { cardId: 'one', title: 'First', fixVersions: ['Release'] },
      { cardId: 'two', title: 'Second', fixVersions: ['Release'] },
    ], async (url, { method, body }) => {
      const parsed = new URL(url);
      const path = parsed.pathname;
      if (path.endsWith('/project/PROJ/versions')) return [];
      if (path.endsWith('/project/PROJ')) return { key: 'PROJ', id: '7' };
      if (path.endsWith('/version')) {
        actions.push('create version');
        assert.equal(body.archived, false);
        version = { ...body, id: '3' };
        return version;
      }
      if (path.includes('/createmeta/')) return { start: 0, last: true, values: [
        { fieldId: 'fixVersions', allowedValues: [version] },
      ] };
      if (path.endsWith('/issue')) {
        actions.push(body.fields.summary);
        assert.deepEqual(body.fields.fixVersions, [{ id: '3' }]);
        return body.fields.summary === 'First' ? { key: 'PROJ-9', id: '91' } : { key: 'PROJ-10', id: '92' };
      }
      if (path.includes('/issue/')) {
        const key = path.split('/').pop();
        assert.equal(parsed.searchParams.get('fields'), 'project,fixVersions');
        return { key, id: key === 'PROJ-9' ? '91' : mode === 'wrong-id' ? '99' : '92', fields: {
          project: { key: mode === 'wrong-project' ? 'OTHER' : 'PROJ' },
          fixVersions: mode === 'missing' && key === 'PROJ-10' ? [] : [{ id: '3' }],
        } };
      }
      assert.equal(path, '/rest/api/2/version/3');
      if (method === 'GET') return version;
      assert.equal(method, 'PUT');
      actions.push('archive version');
      version = { ...version, ...body };
      return version;
    }, undefined, { releaseCandidates });
    assert.deepEqual(actions, ['create version', 'First', 'Second', ...(confirm ? ['archive version'] : [])]);
    assert.equal(result.skippedVersionStatuses, confirm ? undefined : 1);
    assert.equal(version.archived, confirm);
  }
});

test('Jira export sends story points only to one writable destination story point field', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const schema = { type: 'number', custom: 'com.pyxis.greenhopper.jira:jsw-story-points' };
  const points = { fieldId: 'customfield_100', schema, operations: ['set'] };
  const legacyPoints = { ...points, name: 'Story Points',
    schema: { type: 'number', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:float' } };
  for (const [metadata, expected, saved] of [
    [[points], 0, 0],
    [[points], 0, 1],
    [[points], 0, null],
    [[legacyPoints], 0, 0],
    [[legacyPoints, { ...points, fieldId: 'customfield_101' }], undefined],
    [[{ ...legacyPoints, name: 'Business Value' }], undefined],
    [[points, { ...points, fieldId: 'customfield_101' }], undefined],
    [[{ ...points, operations: ['add'] }], undefined],
    [[{ ...points, name: 'Story points', schema: { type: 'number' } }], undefined],
  ]) {
    const result = await createJiraIssues(credentials, 'PROJ', '10000', [
      { cardId: 'one', title: 'First', storyPoints: 0 },
    ], async (url, request) => {
      if (url.endsWith('/issue/PROJ-9?fields=project,customfield_100')) {
        return { key: 'PROJ-9', id: '10003', fields: { project: { key: 'PROJ' }, customfield_100: saved } };
      }
      if (request.method === 'GET') return { start: 0, last: true, values: metadata };
      assert.equal(request.body.fields.customfield_100, expected);
      assert.equal(request.body.fields.customfield_101, undefined);
      return { key: 'PROJ-9', id: '10003' };
    });
    assert.equal(result.skippedWorkFields, saved === 0 ? undefined : 1);
  }
});

test('Jira API export confirms a created issue status without retrying issue creation', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test', token: 'test-token' };
  const cards = [{ cardId: 'one', title: 'First', workflowStatus: 'Review' }];
  const target = { id: '2', name: 'Review' };
  for (const outcome of ['confirmed', 'already set', 'unavailable', 'unconfirmed']) {
    let status = outcome === 'already set' ? target : { id: '1', name: 'Open' };
    const writes = [];
    const result = await createJiraIssues(credentials, 'PROJ', '12', cards, async (url, options) => {
      const { pathname, searchParams } = new URL(url);
      if (options.method === 'POST') writes.push(pathname);
      if (pathname === '/rest/api/2/issue') {
        assert.equal(Object.hasOwn(options.body.fields, 'status'), false);
        return { id: '30', key: 'PROJ-9' };
      }
      if (pathname === '/rest/api/2/issue/30') {
        assert.equal(searchParams.get('fields'), 'status,project');
        return { id: '30', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, status } };
      }
      assert.equal(pathname, '/rest/api/2/issue/30/transitions');
      if (options.method === 'GET') return {
        transitions: outcome === 'unavailable' ? [] : [{ id: '6', to: target, fields: {} }],
      };
      assert.deepEqual(options.body, { transition: { id: '6' } });
      assert.equal(options.emptyStatus, 204);
      if (outcome === 'confirmed') status = target;
      return null;
    });
    const applied = ['confirmed', 'already set'].includes(outcome);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
      ...(applied ? {} : { skippedWorkFields: 1 }) });
    assert.deepEqual(writes, ['/rest/api/2/issue', ...(['confirmed', 'unconfirmed'].includes(outcome)
      ? ['/rest/api/2/issue/30/transitions'] : [])]);
  }
});

test('Jira export sets resolution on a supported transition even if creation accepted it', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const card = { cardId: 'one', title: 'First', workflowStatus: 'Review', resolution: 'Fixed' };
  const target = { id: '2', name: 'Review' };
  const resolution = { id: '18', name: 'Fixed' };
  for (const [cloud, confirmed, allowed, setAtCreation] of [
    [false, true, true, false], [false, false, true, false], [false, false, false, false],
    [true, true, true, false], [false, true, true, true], [true, true, true, true],
  ]) {
    const credentials = { url: cloud ? 'https://jira-fixture.atlassian.net' : 'https://jira.example.test', token: 'test-token',
      ...(cloud ? { username: 'test@example.test' } : {}) };
    const issuePath = `/rest/api/${cloud ? 3 : 2}/issue`;
    let status = { id: '1', name: 'Open' };
    const writes = [];
    const result = await createJiraIssues(credentials, 'PROJ', '12', [card], async (url, options) => {
      const { pathname, searchParams } = new URL(url);
      if (options.method === 'POST') writes.push(pathname);
      if (pathname.endsWith('/createmeta/PROJ/issuetypes/12')) {
        const fields = setAtCreation ? [{ fieldId: 'resolution', operations: ['set'], allowedValues: [resolution] }] : [];
        return cloud ? { startAt: 0, total: fields.length, fields } : { start: 0, last: true, values: fields };
      }
      if (pathname === issuePath) {
        assert.deepEqual(options.body.fields.resolution, setAtCreation ? { id: '18' } : undefined);
        return { id: '30', key: 'PROJ-9' };
      }
      if (pathname === `${issuePath}/30`) return { id: '30', key: 'PROJ-9', fields: {
        project: { key: 'PROJ' }, status,
        ...(confirmed && status === target && searchParams.get('fields').includes('resolution') ? { resolution } : {}),
      } };
      if (pathname === `${issuePath}/PROJ-9`) {
        return { id: '30', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, resolution: status === target ? resolution : null } };
      }
      assert.equal(pathname, `${issuePath}/30/transitions`);
      if (options.method === 'GET') return { transitions: [{ id: '6', to: target, fields: {
        resolution: { required: true, operations: ['set'], allowedValues: allowed ? [resolution] : [] },
      } }] };
      assert.deepEqual(options.body, { transition: { id: '6' }, fields: { resolution: { id: '18' } } });
      status = target;
      return null;
    });
    assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
    assert.equal(result.skippedWorkFields, confirmed ? undefined : allowed ? 1 : 2);
    assert.deepEqual(writes, [issuePath, ...(allowed ? [`${issuePath}/30/transitions`] : [])]);
  }
});

test('Jira Cloud and Data Center export verified Scrum sprint IDs through writable create fields', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const sprintField = 'customfield_10104';
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test/jira', '2']]) {
    const base = `/rest/api/${version}`;
    for (const mode of ['named', 'renamed', 'ambiguous', 'missing-field', 'unconfirmed', 'partial-id', 'partial-name', 'scalar-id', 'scalar-unknown']) {
      const current = { id: 31, name: mode === 'renamed' ? 'Renamed' : 'Sprint A', state: 'active', originBoardId: 7 };
      const catalog = [
        current,
        { id: 32, name: 'Sprint A', state: 'active', originBoardId: 8 },
        { id: 33, name: 'Sprint A', state: 'closed', originBoardId: 7 },
        ...(mode === 'ambiguous' ? [{ id: 34, name: 'Sprint A', state: 'future', originBoardId: 7 }] : []),
      ];
      const visible = mode === 'missing-field' ? [] : [{
        fieldId: sprintField, operations: ['set'], schema: { custom: 'com.pyxis.greenhopper.jira:gh-sprint' },
      }];
      const reference = ['renamed', 'partial-id'].includes(mode) ? { id: '31' } : { name: 'Sprint A' };
      let issueFields;
      let boardReads = 0;
      const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
        [{ cardId: 'one', title: 'Card', sprint: reference }], async (target, { method, body }) => {
          const endpoint = target.slice(url.length);
          if (endpoint.startsWith(base + '/issue/createmeta/')) return {
            startAt: 0, total: visible.length, [version === '3' ? 'fields' : 'values']: visible,
          };
          if (endpoint.startsWith('/rest/agile/1.0/board?')) {
            boardReads++;
            assert.equal(new URL(target).searchParams.get('projectKeyOrId'), 'PROJ');
            return { startAt: 0, isLast: true, values: [{ id: 7 }, ...(mode.startsWith('partial') ? [{ id: 8 }] : [])] };
          }
          if (endpoint.startsWith('/rest/agile/1.0/board/7/sprint?')) return { startAt: 0, isLast: true, values: catalog };
          if (endpoint.startsWith('/rest/agile/1.0/board/8/sprint?') && mode.startsWith('partial')) {
            throw Object.assign(new Error('Forbidden'), { status: 403 });
          }
          if (method === 'POST' && endpoint === base + '/issue') {
            issueFields = body.fields;
            return { key: 'PROJ-9', id: '10003' };
          }
          assert.equal(endpoint, `${base}/issue/PROJ-9?fields=project,${sprintField}`);
          const savedSprint = version === '2'
            ? 'Sprint[id=31,name=Sprint A,state=ACTIVE]' : current;
          const returnedSprint = { unconfirmed: [], 'scalar-id': 31, 'scalar-unknown': 99 }[mode] ?? [savedSprint];
          return { id: '10003', key: 'PROJ-9', fields: {
            project: { key: 'PROJ' }, [sprintField]: returnedSprint,
          } };
        });
      assert.equal(boardReads, mode === 'missing-field' ? 0 : 1);
      assert.equal(issueFields[sprintField], ['ambiguous', 'missing-field', 'partial-name'].includes(mode) ? undefined : 31);
      assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
        ...(['named', 'renamed', 'partial-id', 'scalar-id'].includes(mode) ? {} : { skippedSprints: 1 }),
      });
    }
  }
});

test('Jira export preserves explicit nulls for optional scalar custom fields', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const specifications = [
    ['text', 'string', 'textfield'], ['number', 'number', 'float'],
    ['date', 'date', 'datepicker'], ['jiraDateTime', 'datetime', 'datetime'],
    ['jiraUrl', 'string', 'url'], ['jiraRichText', 'string', 'textarea'],
  ];
  const fields = specifications.map(([, type, plugin], index) => ({
    fieldId: 'customfield_' + (10 + index), name: 'Field ' + index, operations: ['set'],
    required: index === 1,
    schema: { type, custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + plugin },
  }));
  const customFieldValues = specifications.map(([type], index) => ({
    name: 'Field ' + index, type, value: null,
  }));
  const expected = Object.fromEntries(fields.filter(field => !field.required).map(field => [field.fieldId, null]));
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test/jira', '2']]) {
    let sent;
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
      [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
        if (target.includes('/createmeta/')) {
          return { startAt: 0, total: fields.length, [version === '3' ? 'fields' : 'values']: fields };
        }
        if (options.method === 'POST') {
          sent = Object.fromEntries(Object.entries(options.body.fields).filter(([id]) => id.startsWith('customfield_')));
          return { id: '101', key: 'PROJ-9' };
        }
        const { customfield_13, ...saved } = expected;
        return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, ...saved } };
      });
    assert.deepEqual(sent, expected);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0, skippedWorkFields: 2 });
  }
});

test('Jira export verifies the full precision of saved DateTime fields', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const field = {
    fieldId: 'customfield_10', name: 'Scheduled', operations: ['set'],
    schema: { type: 'datetime', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:datetime' },
  };
  for (const [url, metadataKey] of [['https://example.atlassian.net', 'fields'], ['https://jira.example.test/jira', 'values']]) {
    for (const [value, outbound, saved, skippedWorkFields] of [
      ['2026-12-15T10:00:00.123Z', '2026-12-15T10:00:00.123+0000', '2026-12-15T12:00:00.123000000+0200', 0],
      ['2026-12-15T10:00:00.123Z', '2026-12-15T10:00:00.123+0000', '2026-12-15T10:00:00.123000001Z', 1],
      ['2026-12-15T00:30:00.123456789+0200', '2026-12-14T22:30:00.123456789+0000', '2026-12-14T22:30:00.123456789Z', 0],
      ['2026-12-15T00:30:00.123456789+0200', '2026-12-14T22:30:00.123456789+0000', '2026-12-14T22:30:00.123Z', 1],
    ]) {
      const customFieldValues = [{ name: 'Scheduled', type: 'jiraDateTime', value }];
      const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
        [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
          if (target.includes('/createmeta/')) return { startAt: 0, total: 1, [metadataKey]: [field] };
          if (options.method === 'POST') {
            assert.equal(options.body.fields.customfield_10, outbound);
            return { id: '101', key: 'PROJ-9' };
          }
          return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, customfield_10: saved } };
        });
      assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
        ...(skippedWorkFields ? { skippedWorkFields } : {}) });
    }
  }
});

test('Jira export sends custom labels as strings and checks the saved values', async () => {
  const { createJiraIssues, jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const schema = { type: 'array', items: 'string',
    custom: 'com.atlassian.jira.plugin.system.customfieldtypes:labels' };
  const metadata = { fieldId: 'customfield_10', name: 'Targets', operations: ['set'], required: false, schema };
  const labels = ['desktop', 'mobile'];
  const competingField = { ...metadata, fieldId: 'customfield_11', schema: { ...schema, items: 'option',
    custom: 'com.atlassian.jira.plugin.system.customfieldtypes:multiselect' } };
  const typed = jiraExportCustomFields({ customFields: [{ _id: 'targets', value: ['d', 'm'] }] }, new Map([
    ['targets', { name: 'Targets', type: 'dropdownMultiSelect', settings: { jiraLabels: true,
      dropdownItems: [{ _id: 'd', name: 'desktop' }, { _id: 'm', name: 'mobile' }] } }],
  ]));
  assert.deepEqual(typed, [{ name: 'Targets', type: 'jiraLabels', value: labels }]);
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test/jira', '2']]) {
    for (const [saved, skippedWorkFields, legacy] of [
      [['mobile', 'desktop'], 0, true], [['mobile', 'desktop'], 0, false],
      [['desktop', 'other'], 1, false], [['desktop', 'desktop'], 1, false],
    ]) {
      const fields = legacy ? [metadata] : [metadata, competingField];
      const customFieldValues = legacy ? [{ ...typed[0], type: 'dropdownMultiSelect' }] : typed;
      const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
        [{ cardId: 'one', title: 'Card', customFieldValues }],
        async (target, options) => {
          if (target.includes('/createmeta/')) {
            return { startAt: 0, total: fields.length, [version === '3' ? 'fields' : 'values']: fields };
          }
          if (options.method === 'POST') {
            assert.deepEqual(options.body.fields.customfield_10, labels);
            assert.equal(options.body.fields.customfield_11, undefined);
            return { id: '101', key: 'PROJ-9' };
          }
          return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, customfield_10: saved } };
        });
      assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
        ...(skippedWorkFields ? { skippedWorkFields } : {}) });
    }
  }
});

test('Jira export prefers a typed labels field over a legacy same-title dropdown', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const credentials = { url: 'https://jira.example.test/jira', token: 'fixture' };
  const labels = { name: 'Targets', type: 'jiraLabels', value: ['desktop'] };
  const legacy = { name: 'Targets', type: 'dropdownMultiSelect', value: ['mobile'] };
  const fields = [{
    fieldId: 'customfield_10', name: 'Targets', operations: ['set'],
    schema: { type: 'array', items: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:labels' },
  }];
  for (const [customFieldValues, expected] of [
    [[legacy, labels], ['desktop']],
    [[labels, legacy], ['desktop']],
    [[legacy, { ...labels, value: ['invalid label'] }], undefined],
    [[labels, { ...labels, value: ['mobile'] }], undefined],
  ]) {
    let sent;
    const result = await createJiraIssues(credentials, 'PROJ', '10000',
      [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
        if (target.includes('/createmeta/')) return { startAt: 0, total: fields.length, values: fields };
        if (options.method === 'POST') {
          sent = options.body.fields.customfield_10;
          return { id: '101', key: 'PROJ-9' };
        }
        return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, customfield_10: sent } };
      });
    assert.deepEqual(sent, expected);
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
      skippedWorkFields: expected ? 1 : 2 });
  }
});

test('Jira export resolves a cascading child only within the selected destination parent', async () => {
  const { createJiraIssues, jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const field = { fieldId: 'customfield_10', name: 'Platform', operations: ['set'], required: false,
    schema: { type: 'option-with-child', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:cascadingselect' },
    allowedValues: [
      { id: '20', value: 'Web', children: [{ id: '21', value: 'Shared' }, { id: '22', value: 'Disabled', disabled: true }] },
      { id: '30', value: 'Desktop', children: [{ id: '31', value: 'Shared' }, { id: '32', value: 'Linux' }] },
    ],
  };
  const definitions = new Map([['platform', { type: 'dropdown', name: 'Platform', settings: {
    jiraCascade: true, dropdownItems: ['Web › Shared', 'Web › Linux', 'Web › Disabled', 'Web'].map((name, index) => ({ name, _id: String(index) })),
  } }]]);
  const path = id => '/api/v3/custom_field_items/' + id;
  const hierarchy = new Map([['platform', { type: 'dropdown', name: 'Platform', settings: {
    dropdownItems: [
      { _id: '3', name: 'Web (W)', openProjectLabel: 'Web', openProjectHref: path(80) },
      ...['Shared', 'Linux', 'Disabled'].map((name, i) => ({ _id: String(i), name,
        openProjectHref: path(81 + i), openProjectParentHref: path(80) })),
    ],
  } }]]);
  const cases = [
    ['0', { id: '20', child: { id: '21' } }, { id: '20', child: { id: '21' } }, false],
    ['0', { id: '20', child: { id: '21' } }, { id: '20', child: { id: '31' } }, true],
    ['1', undefined, undefined, true], ['2', undefined, undefined, true],
    ['3', { id: '20' }, { id: '20', child: null }, false], ['', null, null, false],
  ];
  for (const [url, version] of [['https://example.atlassian.net', '3'], ['https://jira.example.test/jira', '2']]) {
    for (const [value, expected, saved, skipped] of cases) {
      const card = { customFields: [{ _id: 'platform', value }] };
      const customFieldValues = jiraExportCustomFields(card, hierarchy);
      assert.deepEqual(customFieldValues, jiraExportCustomFields(card, definitions));
      const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
        [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
          if (target.includes('/createmeta/')) {
            return { startAt: 0, total: 1, [version === '3' ? 'fields' : 'values']: [field] };
          }
          if (options.method === 'POST') {
            assert.deepEqual(options.body.fields.customfield_10, expected);
            return { id: '101', key: 'PROJ-9' };
          }
          return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, customfield_10: saved } };
        });
      assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
        ...(skipped ? { skippedWorkFields: 1 } : {}) });
    }
  }
});

test('Jira export matches distinct source fields that share a title by their destination types', async () => {
  const { jiraIssueExtras, planJiraCustomFields } = await import('../models/lib/jiraIssueExtras.js');
  const { importedCustomFieldValues } = await import('../models/lib/importedTaskPlan.js');
  const { createJiraIssues, jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const base = 'com.atlassian.jira.plugin.system.customfieldtypes:';
  const singleLine = { type: 'string', custom: base + 'textfield' };
  const multiline = { type: 'string', custom: base + 'textarea' };
  const metadata = { names: { customfield_10: 'Details', customfield_11: 'Details' },
    schema: { customfield_10: singleLine, customfield_11: multiline } };
  const task = jiraIssueExtras({ key: 'PROJ-9', fields: { customfield_10: 'Short', customfield_11: '*Ready*' } }, metadata);
  const { fields } = planJiraCustomFields([task], metadata);
  assert.deepEqual(fields.map(field => [field.name, field.settings.jiraSourceFieldName]), [
    ['customfield_10', 'Details'], ['customfield_11', 'Details'],
  ]);
  const customFieldValues = jiraExportCustomFields({ customFields: importedCustomFieldValues(task, fields)
    .map(({ name, value }) => ({ _id: name, value })) }, new Map(fields.map(field => [field.name, field])));
  assert.deepEqual(customFieldValues, [
    { name: 'Details', type: 'jiraSingleLine', value: 'Short' },
    { name: 'Details', type: 'jiraRichText', value: '**Ready**' },
  ]);
  for (const ambiguous of [false, true]) {
    const destination = [
      { fieldId: 'customfield_30', name: 'Details', operations: ['set'], schema: singleLine },
      { fieldId: 'customfield_31', name: 'Details', operations: ['set'], schema: multiline },
    ];
    if (ambiguous) destination.push({ ...destination[0], fieldId: 'customfield_32' });
    const body = { ...(!ambiguous ? { customfield_30: 'Short' } : {}), customfield_31: '*Ready*' };
    const result = await createJiraIssues({ url: 'https://jira.example.test/jira', token: 'fixture' }, 'PROJ', '10000',
      [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
        if (target.includes('/createmeta/')) return { startAt: 0, total: destination.length, values: destination };
        if (options.method === 'POST') {
          assert.deepEqual(Object.fromEntries(Object.entries(options.body.fields).filter(([id]) => id.startsWith('customfield_'))), body);
          return { id: '101', key: 'PROJ-9' };
        }
        return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, ...body } };
      });
    assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
      ...(ambiguous ? { skippedWorkFields: 1 } : {}) });
  }
});

test('exports a preserved Jira embedded card as a plain hyperlink on a new issue', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'fixture' };
  const url = 'https://example.test/guide?build=4&mode=preview';
  const embed = { type: 'embedCard', attrs: { url, layout: 'center', localId: 'original-embed' } };
  const description = jiraTextToMarkdown({ type: 'doc', version: 1, content: [embed] }, adfPlainText);
  const expected = { type: 'doc', version: 1, content: [
    { type: 'paragraph', content: [{ type: 'text', text: url, marks: [{ type: 'link', attrs: { href: url } }] }] },
  ] };
  const result = await createJiraIssues(credentials, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Card', description }], async (endpoint, { method, body }) => {
      if (endpoint.endsWith('/issue/PROJ-9?fields=project,description')) {
        return { key: 'PROJ-9', id: '10003', fields: { project: { key: 'PROJ' }, description: expected } };
      }
      if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
      assert.equal(endpoint, credentials.url + '/rest/api/3/issue');
      assert.deepEqual(body.fields.description, expected);
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0 });
});

test('Jira export clears only explicitly optional single and multiple choices', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const plugins = ['select', 'multiselect', 'radiobuttons', 'multicheckboxes'];
  const metadata = [false, true, undefined].flatMap((required, group) => plugins.map((plugin, index) => {
    const multi = index % 2 === 1;
    const name = 'Choice ' + (10 + group * 4 + index);
    return { fieldId: 'customfield_' + name.slice(7), name, operations: ['set'], required,
      schema: { custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + plugin,
        ...(multi ? { type: 'array', items: 'option' } : { type: 'option' }) } };
  }));
  const customFieldValues = metadata.map(({ name, schema }) => schema.type === 'array'
    ? { name, type: 'dropdownMultiSelect', value: [] } : { name, type: 'dropdown', value: null });
  const expected = { customfield_10: null, customfield_11: [], customfield_12: null, customfield_13: [] };
  for (const [url, key] of [['https://example.atlassian.net', 'fields'], ['https://jira.example.test/jira', 'values']]) {
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
      [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
        if (target.includes('/createmeta/')) return { startAt: 0, total: metadata.length, [key]: metadata };
        if (options.method === 'POST') {
          assert.deepEqual(Object.fromEntries(Object.entries(options.body.fields)
            .filter(([id]) => id.startsWith('customfield_'))), expected);
          return { id: '101', key: 'PROJ-9' };
        }
        return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, ...expected } };
      });
    assert.equal(result.skippedWorkFields, 8);
  }
});

test('Jira export matches same-name choice controls by plugin on each create screen', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const plugins = ['select', 'radiobuttons', 'multiselect', 'multicheckboxes'];
  const metadata = plugins.map((plugin, index) => ({
    fieldId: 'customfield_' + (index + 10), name: 'Channel', operations: ['set'],
    schema: { custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + plugin,
      ...(index < 2 ? { type: 'option' } : { type: 'array', items: 'option' }) },
    allowedValues: [{ id: String(21 + index), value: 'Beta' }],
  }));
  const customFieldValues = ['jiraSelect', 'jiraRadio', 'jiraMultiSelect', 'jiraCheckboxes'].map((type, index) => ({
    name: 'Channel', type, value: index < 2 ? 'Beta' : ['Beta'],
  }));
  for (const [url, key] of [['https://example.atlassian.net', 'fields'], ['https://jira.example.test/jira', 'values']]) {
    for (const ambiguous of [false, true]) {
      const targets = ambiguous ? [...metadata, { ...metadata[1], fieldId: 'customfield_91' }] : metadata;
      const expected = { customfield_10: { id: '21' }, customfield_12: [{ id: '23' }], customfield_13: [{ id: '24' }] };
      if (!ambiguous) expected.customfield_11 = { id: '22' };
      const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
        [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
          if (target.includes('/createmeta/')) return { startAt: 0, total: targets.length, [key]: targets };
          if (options.method === 'POST') {
            assert.deepEqual(Object.fromEntries(Object.entries(options.body.fields)
              .filter(([id]) => id.startsWith('customfield_'))), expected);
            return { id: '101', key: 'PROJ-9' };
          }
          return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, ...expected } };
        });
      assert.equal(result.skippedWorkFields || 0, ambiguous ? 1 : 0);
    }
  }
});

test('Jira selects never write or clear a different control when absent from the create screen', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const controls = [
    ['radiobuttons', 'jiraSelect', 'option', undefined],
    ['multicheckboxes', 'jiraMultiSelect', 'array', 'option'],
    ['labels', 'jiraMultiSelect', 'array', 'string'],
  ];
  for (const [url, key] of [['https://example.atlassian.net', 'fields'], ['https://jira.example.test/jira', 'values']]) {
    for (const clear of [false, true]) {
      const metadata = controls.map(([plugin, , type, items], index) => ({
        fieldId: 'customfield_' + (index + 10), name: 'Channel ' + index, operations: ['set'], required: false,
        schema: { custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + plugin, type, items },
        allowedValues: [{ id: '21', value: 'Beta' }],
      }));
      const customFieldValues = controls.map(([, type], index) => ({
        name: 'Channel ' + index, type, value: index === 0 ? (clear ? null : 'Beta') : (clear ? [] : ['Beta']),
      }));
      let created = false;
      const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
        [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
          if (target.includes('/createmeta/')) return { startAt: 0, total: metadata.length, [key]: metadata };
          assert.equal(options.method, 'POST');
          assert.deepEqual(Object.keys(options.body.fields).filter(id => id.startsWith('customfield_')), []);
          created = true;
          return { id: '101', key: 'PROJ-9' };
        });
      assert.equal(created, true);
      assert.equal(result.skippedWorkFields, 3);
    }
  }
});

test('Jira custom version pickers resolve destination IDs and reject incomplete selections', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const versions = [{ id: '301', name: 'Spring' }, { id: '302', name: 'Summer' },
    { id: '303', name: 'Winter', archived: true }, { id: '304', name: 'Fall' }, { id: '305', name: 'Fall' }];
  const cases = [
    ['Release', false, 'Spring', { id: '301' }],
    ['Release', true, ['Spring', 'Summer'], [{ id: '301' }, { id: '302' }]],
    ['Retired', true, ['Spring', 'Winter']], ['Ambiguous', false, 'Fall'],
    ['Absent', true, ['Spring', 'Missing']], ['Repeated', true, ['Spring', 'Spring']],
    ['Empty', false, null, null], ['Empty', true, [], []], ['Required', true, []],
  ];
  const metadata = cases.map(([name, multi], index) => ({
    fieldId: 'customfield_' + (index + 10), name, operations: ['set'], required: name === 'Required',
    schema: { custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + (multi ? 'multiversion' : 'version'),
      ...(multi ? { type: 'array', items: 'version' } : { type: 'version' }) },
    allowedValues: versions,
  }));
  const customFieldValues = cases.map(([name, multi, value]) => ({ name, type: multi ? 'jiraVersions' : 'jiraVersion', value }));
  const expected = Object.fromEntries(cases.flatMap((row, i) => row.length === 4 ? [[metadata[i].fieldId, row[3]]] : []));
  for (const [url, key] of [['https://example.atlassian.net', 'fields'], ['https://jira.example.test/jira', 'values']]) {
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
      [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
        if (target.includes('/createmeta/')) return { startAt: 0, total: metadata.length, [key]: metadata };
        if (options.method === 'POST') {
          assert.deepEqual(Object.fromEntries(Object.entries(options.body.fields)
            .filter(([id]) => id.startsWith('customfield_'))), expected);
          return { id: '101', key: 'PROJ-9' };
        }
        return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, ...expected,
          customfield_11: [...expected.customfield_11].reverse() } };
      });
    assert.equal(result.skippedWorkFields, 5);
  }
});

test('Jira Cloud exports imported tasks as tasks without an existing destination issue', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const { adfPlainText } = await import('../models/lib/externalParsers.js');
  const { jiraTextToMarkdown } = await import('../models/lib/jiraWikiMarkup.js');
  const { jiraCloudDescription } = require('../models/lib/jiraDescriptionWriteBack.js');
  const { sanitizeInput } = await import('../server/lib/inputSanitizer.js');
  const credentials = { url: 'https://example.atlassian.net', username: 'name@example.com', token: 'fixture' };
  const text = value => ({ type: 'text', text: value });
  const list = (localId, ...content) => ({ type: 'taskList', attrs: { localId }, content });
  const task = (localId, state) => ({ type: 'taskItem', attrs: { localId, state }, content: [text('Draft')] });
  const original = { version: 1, type: 'doc', content: [
    list('tasks', task('first', 'TODO'), list('nested', task('child', 'DONE')),
      { type: 'blockTaskItem', attrs: { localId: 'block', state: 'TODO' },
        content: [{ type: 'paragraph', content: [text('One')] }, { type: 'paragraph', content: [text('Two')] }] }),
    { type: 'table', content: [{ type: 'tableRow', content: [
      { type: 'tableHeader', content: [list('cell', task('inside', 'DONE'))] },
    ] }] },
    { type: 'bulletList', attrs: { localId: 'plain' }, content: [{ type: 'listItem', attrs: { localId: 'ordinary' },
      content: [{ type: 'paragraph', content: [text('☐ Ordinary')] }] }] },
  ] };
  const description = sanitizeInput(jiraTextToMarkdown(original, adfPlainText).replace('Draft', 'Publish'),
    { allowJiraCloudNodes: true, allowJiraTextColor: true });
  const expected = structuredClone(original);
  expected.content[0].content[0].content[0].text = 'Publish';
  assert.deepEqual(jiraCloudDescription(description, null), expected);
  assert.throws(() => jiraCloudDescription(description.replace('☐ Publish', '☑ Publish'), null), /formatting/);
  assert.throws(() => jiraCloudDescription(description.replace('first', 'child'), null), /formatting/);
  for (const damaged of [
    description.replace('TODO-2', 'TODO-3'),
    description.replace('data-jira-task="DONE-0"', 'data-jira-task="unknown"'),
    description.replace('TODO-0', 'DONE-0'),
  ]) {
    assert.notEqual(damaged, description);
    assert.throws(() => jiraCloudDescription(damaged, null), /formatting/);
  }
  // Older cards have stable list IDs but no task marker. Sync can still
  // recover their tasks from the original Jira document.
  const legacy = description.replace(/%2C%22task%22%3A%22(?:TODO|DONE)-\d+%22/g, '')
    .replace(' data-jira-task="DONE-0"', '');
  assert.deepEqual(jiraCloudDescription(legacy, original), expected);
  assert.equal(jiraCloudDescription(legacy, null).content[0].type, 'bulletList');
  const result = await createJiraIssues(credentials, 'PROJ', '10000',
    [{ cardId: 'one', title: 'Issue', description }], async (_endpoint, { method, body }) => {
      if (method === 'GET') return { startAt: 0, total: 1, fields: [{ fieldId: 'description' }] };
      assert.deepEqual(body.fields.description, expected);
      return { key: 'PROJ-9', id: '10003' };
    });
  assert.deepEqual(result.created, [{ cardId: 'one', id: 'PROJ-9' }]);
});

test('OpenProject version choices export as Jira version pickers and reject mixed catalogs', async () => {
  const { jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const version = { _id: 'v', name: 'Spring', openProjectHref: '/api/v3/versions/900' };
  const option = { ...version, _id: 'o', openProjectHref: '/api/v3/custom_options/901' };
  const fields = new Map([
    ['one', { name: 'Release', type: 'dropdown', settings: { dropdownItems: [version] } }],
    ['many', { name: 'Release', type: 'dropdownMultiSelect', settings: { dropdownItems: [version] } }],
    ['clear', { name: 'Empty', type: 'dropdown', settings: { openProjectEmptyChoiceResource: 'versions' } }],
    ['mixed', { name: 'Mixed', type: 'dropdown', settings: { dropdownItems: [option, version] } }],
  ]);
  assert.deepEqual(jiraExportCustomFields({ customFields: [
    { _id: 'one', value: 'v' }, { _id: 'many', value: ['v'] }, { _id: 'clear', value: '' }, { _id: 'mixed', value: 'o' },
  ] }, fields), [
    { name: 'Release', type: 'jiraVersion', value: 'Spring' },
    { name: 'Release', type: 'jiraVersions', value: ['Spring'] },
    { name: 'Empty', type: 'jiraVersion', value: null },
  ]);
});

test('OpenProject version catalogs retain picker type and clears through Jira JSON', async () => {
  const { jiraExportFieldType } = await import('../models/lib/exportFields.js');
  const { formatters } = await import('../models/lib/externalExportFormatters.js');
  const { jiraIssueExtras } = await import('../models/lib/jiraIssueExtras.js');
  const version = { name: 'Spring', openProjectHref: '/api/v3/versions/91' };
  const ordinary = { name: 'Other', openProjectHref: '/api/v3/custom_options/90' };
  for (const [type, kind, value, clear] of [
    ['dropdown', 'jiraVersion', 'Spring', ''],
    ['dropdownMultiSelect', 'jiraVersions', ['Spring'], []],
  ]) {
    const classify = settings => jiraExportFieldType({ type, settings });
    const selected = classify({ dropdownItems: [version] });
    const empty = classify({ openProjectEmptyChoiceResource: 'versions' });
    assert.equal(selected, kind);
    assert.equal(empty, kind);
    assert.equal(classify({ dropdownItems: [version, ordinary] }), undefined);
    assert.equal(classify({ dropdownItems: [] }), undefined);
    const doc = formatters.jira({ board: { title: 'Release' }, items: [value, clear].map((choice, index) => ({
      cardId: String(index + 1), title: 'Card', customFields: { Release: choice },
      customFieldTypes: { Release: index ? empty : selected },
    })) });
    const restored = doc.issues.map(issue => jiraIssueExtras(issue, doc));
    assert.deepEqual(restored.map(task => task.custom_fields.Release), [value, clear]);
    assert.deepEqual(restored.map(task => task.custom_field_types.Release), [kind, kind]);
  }
});

test('Jira skips unsafe hierarchy assignments and escapes names in distinct branches', async () => {
  const { jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const { jiraExportFieldType } = await import('../models/lib/exportFields.js');
  const path = id => '/api/v3/custom_field_items/' + id;
  const item = (id, name, parent) => ({ _id: String(id), name, openProjectHref: path(id),
    ...(parent ? { openProjectParentHref: path(parent) } : {}) });
  const items = [item(1, 'Web › UI'), item(2, 'Review', 1), item(3, 'Desktop'), item(4, 'Review', 3)];
  const convert = (field, value) => jiraExportCustomFields({ customFields: [{ _id: 'area', value }] },
    new Map([['area', { name: 'Area', ...field }]]));
  const field = { type: 'dropdown', settings: { dropdownItems: items } };
  assert.equal(jiraExportFieldType(field), 'jiraCascade');
  for (const [id, value] of [['2', 'Web › UI'], ['4', 'Desktop']]) {
    assert.deepEqual(convert(field, id), [{ name: 'Area', type: 'jiraCascade', value: { value, child: { value: 'Review' } } }]);
  }
  for (const dropdownItems of [
    items.slice(1), [...items, item(5, 'Deep', 2)], [...items, item(5, 'Review', 1)],
    [...items, item(4, 'Duplicate ID')], [...items, { _id: '5', name: 'Local' }],
    [item(1, 'Cycle', 2), item(2, 'Review', 1)], [item(2, 'x'.repeat(256))],
  ]) {
    const invalid = { type: 'dropdown', settings: { dropdownItems } };
    assert.equal(jiraExportFieldType(invalid), undefined);
    assert.deepEqual(convert(invalid, '2'), []);
    assert.deepEqual(convert(invalid, ''), []);
  }
  assert.deepEqual(convert({ ...field, type: 'dropdownMultiSelect' }, ['2']), []);
  assert.deepEqual(convert({ type: 'dropdown', settings: { openProjectEmptyChoiceResource: 'custom_field_items' } }, ''),
    [{ name: 'Area', type: 'jiraCascade', value: null }]);
});

test('Jira exports the typed OpenProject field under its shared name and excludes its comment', async () => {
  const { jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const { jiraExportDefinition, jiraExportFieldType, jiraJsonFieldNames } = await import('../models/lib/exportFields.js');
  for (const [settings, type, value] of [
    [{ openProjectFormattable: true }, 'jiraRichText', '**Accepted**'],
    [{ openProjectScalarType: 'String' }, 'jiraSingleLine', 'Accepted'],
    [{ openProjectLink: true }, 'jiraUrl', 'https://example.test/'],
  ]) {
    const pair = ['customField17', 'customComment17'].map(key => ({
      _id: key, name: 'Decision (' + key + ')', type: 'text',
      settings: { ...settings, openProjectCommentKey: key, openProjectPairName: 'Decision' },
    }));
    const exportCard = () => jiraExportCustomFields({ customFields: [
      { _id: pair[0]._id, value }, { _id: pair[1]._id, value: 'Private review' },
    ] }, new Map(pair.map(field => [field._id, field])));
    assert.deepEqual(exportCard(), [{ name: 'Decision', type, value }]);
    const jsonFields = pair.map(jiraExportDefinition).filter(Boolean);
    assert.deepEqual([...jiraJsonFieldNames(jsonFields)], [['customField17', 'Decision']]);
    assert.equal(jiraExportFieldType(jsonFields[0]), type);
    assert.equal(pair[0].name, 'Decision (customField17)');
    pair[0].name = 'Local title';
    pair[1].name = 'Local title';
    assert.deepEqual(exportCard(), [{ name: 'Local title', type, value }]);
    pair[0].adminOnly = true;
    assert.deepEqual(exportCard(), []);
  }
});

test('Jira export clears empty text and URL values only on explicitly optional fields', async () => {
  const { createJiraIssues } = await import('../models/lib/jiraApiExport.js');
  const fields = [];
  const customFieldValues = [];
  const expected = {};
  for (const [type, plugin] of [['jiraSingleLine', 'textfield'], ['jiraUrl', 'url']]) {
    for (const required of [false, true, undefined]) {
      const fieldId = 'customfield_' + (10 + fields.length);
      const name = 'Value ' + fields.length;
      fields.push({ fieldId, name, operations: ['set'], required,
        schema: { type: 'string', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:' + plugin } });
      customFieldValues.push({ name, type, value: '' });
      if (required === false) expected[fieldId] = null;
    }
  }
  for (const [url, rows] of [['https://example.atlassian.net', 'fields'], ['https://jira.example.test/jira', 'values']]) {
    let sent;
    const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
      [{ cardId: 'one', title: 'Card', customFieldValues }], async (target, options) => {
        if (target.includes('/createmeta/')) return { startAt: 0, total: fields.length, [rows]: fields };
        if (options.method === 'POST') {
          sent = Object.fromEntries(Object.entries(options.body.fields).filter(([id]) => id.startsWith('customfield_')));
          return { id: '101', key: 'PROJ-9' };
        }
        return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, ...expected,
          customfield_13: 'https://example.org/default' } };
      });
    assert.deepEqual(sent, expected);
    assert.equal(result.skippedWorkFields, 5);
  }
});

test('Jira JSON and API exports exclude ambiguous local option IDs before mapping values', async () => {
  const { jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const { jiraExportDefinition, jiraJsonFieldNames } = await import('../models/lib/exportFields.js');
  const first = { _id: 'one', name: 'Spring' };
  const second = { _id: 'two', name: 'Summer' };
  for (const [type, kind, value, expected] of [
    ['dropdown', 'jiraProject', 'one', 'Spring'],
    ['dropdown', 'jiraVersion', 'one', 'Spring'],
    ['dropdownMultiSelect', 'jiraLabels', ['one'], ['Spring']],
  ]) {
    const valid = { _id: 'good', type, name: 'Season', settings: { [kind]: true, dropdownItems: [first, second] } };
    for (const dropdownItems of [[first, { ...second, _id: 'one' }], [first, null],
      [first, { name: 'Summer' }], [first, { ...second, _id: '' }], {}]) {
      const bad = { ...valid, _id: 'bad', settings: { [kind]: true, dropdownItems } };
      const fields = [bad, valid];
      assert.deepEqual([...jiraJsonFieldNames(fields.map(jiraExportDefinition).filter(Boolean))], [['good', 'Season']]);
      assert.deepEqual(jiraExportCustomFields({ customFields: fields.map(({ _id }) => ({ _id, value })) },
        new Map(fields.map(field => [field._id, field]))), [{ name: 'Season', type: kind, value: expected }]);
    }
  }
});

test('Jira export matches plain and imported dropdowns to unique project pickers and verifies the saved ID', async () => {
  const { createJiraIssues, jiraExportCustomFields } = await import('../models/lib/jiraApiExport.js');
  const customFieldValues = jiraExportCustomFields({ customFields: [{ _id: 'p', value: 'local' }] }, new Map([
    ['p', { name: 'Partner', type: 'dropdown', settings: { dropdownItems: [{ _id: 'local', name: 'Tools' }] } }],
  ]));
  const project = { id: '42', name: 'Tools' };
  const picker = { fieldId: 'customfield_10', name: 'Partner', operations: ['set'],
    schema: { type: 'project', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:project' } };
  for (const cloud of [true, false]) {
    const url = cloud ? 'https://example.atlassian.net' : 'https://jira.example.test/jira';
    for (const [allowedValues, send, saved, duplicate, typed] of [
      [[project], true, '42', false, true],
      [[project], true, '42'], [[project], true, '41'],
      [[project, { ...project, id: '43' }], false], [undefined, false],
      [[{ ...project, archived: true }], false], [[{ ...project, deleted: true }], false],
      [[{ ...project, disabled: true }], false], [[{ ...project, id: 'local' }], false],
      [[project], false, undefined, true],
    ]) {
      const fields = [{ ...picker, allowedValues }];
      if (typed) fields.push({ ...picker, fieldId: 'customfield_11',
        schema: { type: 'option', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:select' },
        allowedValues: [{ id: '84', value: 'Tools' }] });
      if (duplicate) fields.push({ ...picker, fieldId: 'customfield_11', allowedValues });
      const result = await createJiraIssues({ url, token: 'fixture', username: 'name@example.com' }, 'PROJ', '10000',
        [{ cardId: 'one', title: 'Card',
          customFieldValues: typed ? [{ ...customFieldValues[0], type: 'jiraProject' }] : customFieldValues }], async (target, options) => {
          if (target.includes('/createmeta/')) {
            return { startAt: 0, total: fields.length, [cloud ? 'fields' : 'values']: fields };
          }
          if (options.method === 'POST') {
            assert.deepEqual(options.body.fields.customfield_10, send ? { id: '42' } : undefined);
            assert.equal(options.body.fields.customfield_11, undefined);
            return { id: '101', key: 'PROJ-9' };
          }
          return { id: '101', key: 'PROJ-9', fields: { project: { key: 'PROJ' }, customfield_10: { id: saved } } };
        });
      assert.deepEqual(result, { created: [{ cardId: 'one', id: 'PROJ-9' }], remaining: 0,
        ...(saved === '42' ? {} : { skippedWorkFields: 1 }) });
    }
  }
});
