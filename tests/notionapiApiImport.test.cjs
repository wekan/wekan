const { test } = require('node:test');
const assert = require('node:assert/strict');

const id = '00aa1234-1234-1234-1234-123456789abc';
const card = { object: 'page', id: '00aa1234-1234-1234-1234-123456789abd', parent: { data_source_id: id },
  properties: { Name: { title: [{ plain_text: 'Inspect pump' }] }, Status: { status: { name: 'Doing' } },
    Description: { rich_text: [{ plain_text: 'Read gauge' }] }, Due: { date: { start: '2026-11-29', end: '2026-12-03' } },
    Tags: { multi_select: [{ name: 'Maintenance' }] } } };
const source = { object: 'data_source', id, title: [{ plain_text: 'Pumps' }], properties: {
  Name: { type: 'title' }, Status: { type: 'status', status: { options: [{ name: 'Doing' }, { name: 'Done' }] } },
  Description: { type: 'rich_text' }, Due: { type: 'date' }, Tags: { type: 'multi_select' },
} };
const credentials = { token: 'test-secret' };

test('Notion searches data sources and queries all pages with the integration token in the header', async () => {
  const { list, fetch } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi } = await import('../models/lib/notionApiFormat.js');
  const bodies = [];
  const request = async (url, { method, headers, body }) => {
    const address = new URL(url);
    assert.equal(address.origin, 'https://api.notion.com');
    assert.ok(!address.href.includes('test-secret'));
    assert.equal(headers.Authorization, 'Bearer test-secret');
    assert.equal(headers['Notion-Version'], '2026-12-01');
    if (address.pathname === '/v1/search') {
      assert.equal(method, 'POST');
      assert.deepEqual(body.filter, { property: 'object', value: 'data_source' });
      return { results: [source], has_more: false };
    }
    if (address.pathname === `/v1/pages/${card.id}/markdown`) {
      assert.equal(method, 'GET');
      assert.equal(address.searchParams.get('markdown_version'), 'v2');
      return { object: 'page_markdown', id: card.id, markdown: '## Checklist\n- Read pressure', truncated: true, unknown_block_ids: [] };
    }
    if (method === 'GET') return source;
    assert.equal(address.pathname, `/v1/data_sources/${id}/query`);
    assert.deepEqual(address.searchParams.getAll('filter_properties'), ['Name', 'Status', 'Description', 'Due', 'Tags']);
    bodies.push(body);
    return body.start_cursor ? { results: [card], has_more: false }
      : { results: [], has_more: true, next_cursor: 'cursor-2' };
  };
  assert.deepEqual(await list(credentials, request), [{ id, name: 'Pumps' }]);
  const result = parseNotionApi(await fetch(credentials, id, request));
  assert.deepEqual(bodies, [{ result_type: 'page', page_size: 100 }, { result_type: 'page', page_size: 100, start_cursor: 'cursor-2' }]);
  assert.deepEqual(result.board, { name: 'Pumps' });
  assert.deepEqual(result.unsupported, [{ path: '/pages/0/body', reason: 'Notion returned an incomplete page body.' }]);
  assert.deepEqual(result.columns, [{ title: 'Doing' }, { title: 'Done' }]);
  assert.deepEqual(result.tasks, [{
    title: 'Inspect pump', description: 'Read gauge\n\n## Checklist\n- Read pressure', ref: card.id, externalId: card.id, column_name: 'Doing',
    notionBodyOmitted: true, startDate: '2026-11-29T00:00:00.000Z', dueDate: '2026-12-03T00:00:00.000Z',
    tags: ['Maintenance'], date_started: '2026-11-29T00:00:00.000Z', date_due: '2026-12-03T00:00:00.000Z',
  }]);
});

test('Notion linked imports distinguish cleared dates from unread fields', async () => {
  const { parseNotionApi } = await import('../models/lib/notionApiFormat.js');
  const task = fields => parseNotionApi({
    source: { id, title: 'Pumps', name: 'Pumps' },
    pages: [{ id: card.id, title: 'Inspect pump', ...fields }],
  }).tasks[0];
  const cleared = task({ start: null, due: null });
  assert.equal(cleared.startDate, '');
  assert.equal(cleared.dueDate, '');
  assert.equal(cleared.notionBodyOmitted, undefined);
  const unread = task({ descriptionUnavailable: true });
  assert.equal(unread.startDate, undefined);
  assert.equal(unread.dueDate, undefined);
  assert.equal(unread.notionBodyOmitted, true);
});

test('Notion refuses incomplete results, wrong parents and duplicate pages rather than syncing a partial list', async () => {
  const { fetch } = await import('../models/lib/apiImport/notionapi.js');
  await assert.rejects(fetch(credentials, '../search', async () => assert.fail()), /Choose a Notion data source/);
  for (const [response, expected] of [
    [{ results: [card], has_more: false, request_status: { type: 'incomplete' } }, /incomplete/],
    [{ results: [{ ...card, parent: { data_source_id: card.id } }], has_more: false }, /Unexpected Notion page/],
    [{ results: [card, card], has_more: false }, /Unexpected Notion page/],
    [{ results: [], has_more: true, next_cursor: 'repeat' }, /pagination/],
  ]) {
    await assert.rejects(fetch(credentials, id, async (url, options) => options.method === 'GET' ? source : response), expected);
  }
});

test('Notion date sync preserves instants, clears explicit empty properties, and leaves omitted fields alone', async () => {
  const { notionDateInstant, fetch } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi, addNotionSyncFields } = await import('../models/lib/notionApiFormat.js');
  assert.equal(notionDateInstant('2026-07-01T10:00:00+02:00'), '2026-07-01T08:00:00.000Z');
  assert.equal(notionDateInstant('2026-07-01T10:00:00', 'Europe/Helsinki'), '2026-07-01T07:00:00.000Z');
  assert.throws(() => notionDateInstant('2026-02-30'), /invalid date/);
  const result = await fetch(credentials, id, async (url, { method }) => method === 'GET' ? source : {
    results: [{ ...card, properties: { ...card.properties, Due: { date: null } } }],
    has_more: false,
  }, ['dates']);
  const { tasks } = parseNotionApi(result);
  assert.deepEqual(addNotionSyncFields(result, tasks, ['startDate', 'dueDate']),
    [{ ...tasks[0], startDate: '', dueDate: '' }]);
  assert.deepEqual(addNotionSyncFields(result, tasks, ['dueDate']),
    [{ ...tasks[0], dueDate: '' }]);
  delete result.pages[0].due;
  delete result.pages[0].start;
  assert.deepEqual(addNotionSyncFields(result, tasks, ['startDate', 'dueDate']), tasks);
});

test('Notion description formulas combine with page Markdown and preserve incomplete Sync descriptions', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi, addNotionSyncFields } = await import('../models/lib/notionApiFormat.js');
  const schema = { ...source, properties: { ...source.properties, Description: { type: 'formula' } } };
  const load = async formula => {
    const raw = await fetchForSync(credentials, id, async (url, { method }) => {
      if (url.includes('/markdown?')) return { object: 'page_markdown', id: card.id, markdown: 'Page body',
        truncated: false, unknown_block_ids: [] };
      if (method === 'GET') return schema;
      return { results: [{ ...card, properties: { ...card.properties, Description: { formula } } }], has_more: false };
    }, ['description']);
    return addNotionSyncFields(raw, parseNotionApi(raw).tasks, ['description'])[0].description;
  };
  assert.equal(await load({ type: 'string', string: 'Computed summary' }), 'Computed summary\n\nPage body');
  assert.equal(await load({ type: 'string', string: null }), 'Page body');
  for (const formula of [undefined, { type: 'unsupported' }, { type: 'number', number: 123 }]) {
    assert.equal(await load(formula), undefined);
  }
});

test('Notion Sync reads date formula ranges and skips unavailable or non-date results', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi, addNotionSyncFields } = await import('../models/lib/notionApiFormat.js');
  const schema = { ...source, properties: { ...source.properties, Due: { type: 'formula' } } };
  const sync = async (value, type = 'formula') => {
    const raw = await fetchForSync(credentials, id, async (url, { method }) => method === 'GET' ? { ...schema, properties: { ...schema.properties, Due: { type } } }
      : { results: [{ ...card, properties: { ...card.properties, Due: { [type]: value } } }], has_more: false },
    ['startDate', 'dueDate']);
    const [task] = addNotionSyncFields(raw, parseNotionApi(raw).tasks, ['startDate', 'dueDate']);
    return { start: task.startDate, due: task.dueDate };
  };
  assert.deepEqual(await sync({ type: 'date', date: { start: '2028-02-29', end: '2028-03-02' } }),
    { start: '2028-02-29T00:00:00.000Z', due: '2028-03-02T00:00:00.000Z' });
  assert.deepEqual(await sync({ type: 'date', date: null }), { start: '', due: '' });
  assert.deepEqual(await sync({ type: 'date', date: { start: '2028-03-02' } }, 'rollup'),
    { start: '', due: '2028-03-02T00:00:00.000Z' });
  assert.deepEqual(await sync({ type: 'date', date: null }, 'rollup'), { start: undefined, due: undefined });
  for (const formula of [undefined, { type: 'unsupported' }, { type: 'number', number: null }]) {
    assert.deepEqual(await sync(formula), { start: undefined, due: undefined });
  }
});

test('Notion Sync maps single-select options to labels while preserving incomplete responses', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi } = await import('../models/lib/notionApiFormat.js');
  const { selectedIssueLabelNames } = require('../models/lib/listSyncIssueDetails.js');
  const schema = { ...source, properties: { ...source.properties,
    Status: { type: 'select' }, Priority: { type: 'select' } } };
  const names = async priority => {
    const properties = { ...card.properties, Status: { select: { name: 'Doing' } }, Tags: { multi_select: [] } };
    if (priority !== undefined) properties.Priority = { select: priority };
    const raw = await fetchForSync(credentials, id, async (url, { method }) => {
      if (method === 'GET') return schema;
      assert.ok(new URL(url).searchParams.getAll('filter_properties').includes('Priority'));
      return { results: [{ ...card, properties }], has_more: false };
    }, ['labels']);
    const { tasks } = parseNotionApi(raw);
    assert.equal(tasks[0].column_name, 'Doing');
    return selectedIssueLabelNames(tasks[0], 'notionapi');
  };
  assert.deepEqual(await names({ name: 'Urgent' }), ['Urgent']);
  assert.deepEqual(await names(null), []);
  assert.equal(await names(undefined), undefined);
  assert.equal(await names({ name: '' }), undefined);
});

test('Notion Sync keeps local labels, removes cleared remote labels, and ignores partial responses', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi } = await import('../models/lib/notionApiFormat.js');
  const { selectedIssueLabelNames, planIssueLabels } = require('../models/lib/listSyncIssueDetails.js');
  const names = async tags => {
    const properties = { ...card.properties };
    if (tags === undefined) delete properties.Tags;
    else properties.Tags = { multi_select: tags };
    const raw = await fetchForSync(credentials, id, async (url, { method }) => method === 'GET' ? source
      : { results: [{ ...card, properties }], has_more: false }, ['labels']);
    return selectedIssueLabelNames(parseNotionApi(raw).tasks[0], 'notionapi');
  };
  assert.deepEqual(await names([{ name: 'Maintenance' }, { name: 'Maintenance' }]), ['Maintenance']);
  assert.equal(await names(undefined), undefined);
  assert.equal(await names([{ name: 'Maintenance' }, {}]), undefined);
  const local = { labelIds: ['local', 'remote'], syncLabelIds: ['remote'] };
  assert.deepEqual(planIssueLabels(local, await names([]), new Map(), true), {
    labelIds: ['local'], syncLabelIds: [],
  });
});

test('Notion import keeps card metadata when page-body access is denied or rate-limited', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi } = await import('../models/lib/notionApiFormat.js');
  const rows = [card, ...['e', 'f'].map(last => ({ ...card, id: card.id.slice(0, -1) + last }))];
  const bodyCalls = [];
  const request = async (url, { method }) => {
    if (method === 'POST') return { results: rows, has_more: false };
    if (!url.includes('/markdown?')) return source;
    bodyCalls.push(url);
    throw Object.assign(new Error('Private error content'), { status: bodyCalls.length === 1 ? 403 : 429 });
  };
  const doc = await fetch(credentials, id, request, ['description']);
  assert.deepEqual(doc.pages.map(page => page.bodyOmitted), ['permission', 'rate-limit', 'rate-limit']);
  assert.equal(parseNotionApi(doc).tasks[0].description, 'Read gauge');
  assert.doesNotMatch(JSON.stringify(doc), /Private error content/);
  await fetch(credentials, id, request, ['dates']);
  await fetchForSync(credentials, id, request, ['title']);
  assert.equal(bodyCalls.length, 2);
});

test('Notion Sync applies complete Markdown and preserves the previous description on partial replies', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi, addNotionSyncFields } = await import('../models/lib/notionApiFormat.js');
  const { planListSyncReconcile } = await import('../models/lib/listSyncReconcile.js');
  const existing = [{ _id: 'local', syncExternalId: card.id, title: 'Inspect pump', description: 'Old body', column_name: 'Doing' }];
  const run = async truncated => {
    const raw = await fetchForSync(credentials, id, async (url, { method }) => {
      if (method === 'POST') return { results: [card], has_more: false };
      if (!url.includes('/markdown?')) return source;
      return { object: 'page_markdown', id: card.id, markdown: 'New body', truncated, unknown_block_ids: [] };
    }, ['description']);
    const parsed = parseNotionApi(raw);
    const externalTasks = addNotionSyncFields(raw, parsed.tasks, ['description']);
    return planListSyncReconcile({ externalTasks, existingCards: existing }).toUpdate;
  };
  assert.deepEqual(await run(false), [{ cardId: 'local', changes: { description: 'Read gauge\n\nNew body' } }]);
  assert.deepEqual(await run(true), []);
});

test('Notion recovers nested truncated Markdown in place using only documented block IDs', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const first = '00aa1234-1234-1234-1234-123456789ab1';
  const second = '00aa1234-1234-1234-1234-123456789ab2';
  const marker = block => `<unknown url="https://www.notion.so/${card.id}#${block.replace(/-/g, '')}" alt="Unknown"/>`;
  const content = new Map([
    [card.id, { markdown: `Before\n  ${marker(first)}\nAfter`, truncated: true, unknown_block_ids: [first] }],
    [first, { markdown: `Nested\n${marker(second)}`, truncated: true, unknown_block_ids: [second] }],
    [second, { markdown: 'Recovered', truncated: false, unknown_block_ids: [] }],
  ]);
  const requests = [];
  const request = async (url, { method }) => {
    if (method === 'POST') return { results: [card], has_more: false };
    if (!url.includes('/markdown?')) return source;
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://api.notion.com');
    const block = parsed.pathname.split('/')[3];
    requests.push(block);
    assert.ok(content.has(block));
    return { object: 'page_markdown', id: block, ...content.get(block) };
  };
  const doc = await fetchForSync(credentials, id, request, ['description']);
  assert.deepEqual(requests, [card.id, first, second]);
  assert.equal(doc.pages[0].body, 'Before\n  Nested\n  Recovered\nAfter');
  assert.equal(doc.pages[0].bodyOmitted, undefined);
});

test('Notion does not follow unlisted block links or mark inaccessible Markdown complete', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const denied = '00aa1234-1234-1234-1234-123456789ab1';
  const undeclared = '00aa1234-1234-1234-1234-123456789ab2';
  const markdown = `Visible content\n<unknown url="https://www.notion.so/${denied}" />\n<unknown url="https://www.notion.so/${undeclared}" />`;
  const requests = [];
  const doc = await fetchForSync(credentials, id, async (url, { method }) => {
    if (method === 'POST') return { results: [card], has_more: false };
    if (!url.includes('/markdown?')) return source;
    const block = new URL(url).pathname.split('/')[3];
    requests.push(block);
    if (block === denied) throw Object.assign(new Error('Unavailable'), { status: 404 });
    assert.equal(block, card.id);
    return { object: 'page_markdown', id: block, markdown, truncated: true, unknown_block_ids: [denied] };
  });
  assert.deepEqual(requests, [card.id, denied]);
  assert.equal(doc.pages[0].body, markdown);
  assert.equal(doc.pages[0].bodyOmitted, 'incomplete');
});

test('Notion Sync resumes the next Markdown batch without dropping pages from the snapshot', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const second = { ...card, id: card.id.slice(0, -1) + 'e' };
  const requests = [];
  const request = async (url, { method }) => {
    if (method === 'POST') return { results: [second, card], has_more: false };
    if (!url.includes('/markdown?')) return source;
    const block = new URL(url).pathname.split('/')[3];
    requests.push(block);
    const size = block === card.id ? 3 : 2;
    return { object: 'page_markdown', id: block, markdown: 'x'.repeat(size * 1024 * 1024),
      truncated: false, unknown_block_ids: [] };
  };
  const first = await fetchForSync(credentials, id, request, ['description']);
  assert.deepEqual(requests, [card.id, second.id]);
  assert.deepEqual(first.pages.map(page => page.id), [second.id, card.id]);
  assert.equal(first.nextBodyAfter, card.id);
  assert.equal(first.pages[0].bodyOmitted, 'limit');
  requests.length = 0;
  const last = await fetchForSync(credentials, id, request, ['description'], first.nextBodyAfter);
  assert.deepEqual(requests, [second.id]);
  assert.equal(last.pages[0].body.length, 2 * 1024 * 1024);
  assert.equal(last.pages[1].bodyOmitted, 'limit');
  assert.equal(last.nextBodyAfter, '');
});

test('Notion Sync retries a page whose nested Markdown exhausted the previous batch', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const second = { ...card, id: card.id.slice(0, -1) + 'e' };
  const block = '00aa1234-1234-1234-1234-123456789ab1';
  const request = async (url, { method }) => {
    if (method === 'POST') return { results: [second, card], has_more: false };
    if (!url.includes('/markdown?')) return source;
    const target = new URL(url).pathname.split('/')[3];
    if (target === second.id) return { object: 'page_markdown', id: target,
      markdown: `Before\n<unknown url="https://www.notion.so/${block}"/>\nAfter`,
      truncated: true, unknown_block_ids: [block] };
    return { object: 'page_markdown', id: target, markdown: 'x'.repeat((target === card.id ? 3 : 2) * 1024 * 1024),
      truncated: false, unknown_block_ids: [] };
  };
  const first = await fetchForSync(credentials, id, request, ['description']);
  assert.equal(first.nextBodyAfter, card.id);
  assert.equal(first.pages[0].bodyOmitted, 'limit');
  const last = await fetchForSync(credentials, id, request, ['description'], first.nextBodyAfter);
  assert.equal(last.pages[0].bodyOmitted, undefined);
  assert.equal(last.pages[0].body.length, 2 * 1024 * 1024 + 'Before\n\nAfter'.length);
  assert.equal(last.nextBodyAfter, '');
});

test('Notion Sync mirrors named completion checkboxes and preserves a missing value', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi, addNotionSyncFields } = await import('../models/lib/notionApiFormat.js');
  const taskSource = { ...source, properties: {
    ...source.properties, Urgent: { type: 'checkbox' }, Completed: { type: 'checkbox' },
  } };
  const load = async value => {
    const raw = await fetchForSync(credentials, id, async (url, { method }) => {
      if (method === 'GET') return taskSource;
      const fields = new URL(url).searchParams.getAll('filter_properties');
      assert.ok(fields.includes('Completed'));
      assert.ok(!fields.includes('Urgent'));
      const properties = { ...card.properties, ...(value === undefined ? {} : { Completed: { checkbox: value } }) };
      return { results: [{ ...card, properties }], has_more: false };
    }, ['dueComplete']);
    return addNotionSyncFields(raw, parseNotionApi(raw).tasks, ['dueComplete'])[0];
  };
  assert.equal((await load(true)).dueComplete, true);
  assert.equal((await load(false)).dueComplete, false);
  assert.equal((await load(undefined)).dueComplete, undefined);
});

test('Notion Sync reads only boolean completion formulas and prefers a checkbox', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi, addNotionSyncFields } = await import('../models/lib/notionApiFormat.js');
  const load = async (formula, checkbox) => {
    const properties = { ...card.properties, Done: { formula } };
    const schema = { ...source, properties: { ...source.properties, Done: { type: 'formula' } } };
    if (checkbox !== undefined) {
      properties.Completed = { checkbox };
      schema.properties.Completed = { type: 'checkbox' };
    }
    const raw = await fetchForSync(credentials, id, async (url, { method }) => method === 'GET' ? schema
      : { results: [{ ...card, properties }], has_more: false }, ['dueComplete']);
    return addNotionSyncFields(raw, parseNotionApi(raw).tasks, ['dueComplete'])[0].dueComplete;
  };
  assert.equal(await load({ type: 'boolean', boolean: true }), true);
  assert.equal(await load({ type: 'boolean', boolean: false }), false);
  assert.equal(await load({ type: 'boolean', boolean: true }, false), false);
  for (const formula of [undefined, { type: 'boolean', boolean: null }, { type: 'string', string: 'true' }]) {
    assert.equal(await load(formula), undefined);
  }
});

test('Notion recovers paginated self-relations and preserves incomplete relation values in Sync', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi } = await import('../models/lib/notionApiFormat.js');
  const related = '00aa1234-1234-1234-1234-123456789ab8';
  const schema = { ...source, properties: {
    ...source.properties, Links: { type: 'relation', relation: { data_source_id: id } },
    External: { type: 'relation', relation: { data_source_id: card.id } },
  } };
  const cursors = [];
  const request = async (url, { method }) => {
    const target = new URL(url);
    if (method === 'POST') {
      assert.ok(target.searchParams.getAll('filter_properties').includes('Links'));
      assert.ok(target.searchParams.getAll('filter_properties').includes('External'));
      return { results: [
        { ...card, properties: { ...card.properties, Links: { id: 'a%3Ab', relation: [], has_more: true },
          External: { relation: [{ id: related }] } } },
        { ...card, id: related },
      ], has_more: false };
    }
    if (target.pathname.endsWith(`/data_sources/${card.id}`)) {
      return { object: 'data_source', id: card.id };
    }
    if (!target.pathname.includes('/properties/')) return schema;
    assert.ok(target.pathname.endsWith('/properties/a%3Ab'));
    const cursor = target.searchParams.get('start_cursor');
    cursors.push(cursor);
    return cursor ? { results: [{ relation: { id: related } }], has_more: false }
      : { results: [{ relation: { id: card.id } }], has_more: true, next_cursor: 'more' };
  };
  const doc = await fetchForSync(credentials, id, request, ['dependencies']);
  const { tasks } = parseNotionApi(doc);
  assert.deepEqual(cursors, [null, 'more']);
  assert.deepEqual(tasks[0].checkedRelationSourceIds, [card.id]);
  assert.deepEqual(tasks[0].dependencies, [{ ref: related, type: 'related-to' }, {
    ref: JSON.stringify([card.id, related]), type: 'related-to', notionSourceId: card.id, notionPageId: related,
  }]);
  assert.equal(tasks[1].dependencies, undefined);
});

test('Notion relations remain incomplete if the related data source is inaccessible', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const schema = { ...source, properties: {
    ...source.properties, External: { type: 'relation', relation: { data_source_id: card.id } },
  } };
  const doc = await fetchForSync(credentials, id, async (url, { method }) => {
    if (method === 'POST') return { results: [
      { ...card, properties: { ...card.properties, External: { relation: [] } } },
    ], has_more: false };
    if (new URL(url).pathname.endsWith(card.id)) throw Object.assign(new Error('Private'), { status: 404 });
    return schema;
  }, ['dependencies']);
  assert.equal(doc.pages[0].relations, undefined);
});

test('Notion Sync reads people only when selected and accepts verified email identities', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const personId = '00aa1234-1234-1234-1234-123456789ab3';
  const schema = { ...source, properties: {
    ...source.properties, Assignee: { type: 'people', people: {} },
  } };
  let reads = 0;
  let externalVerified = true;
  const request = async (url, { method }) => {
    if (method === 'POST') return { results: [{ ...card, properties: {
      ...card.properties, Assignee: { people: [{ object: 'user', id: personId }] },
    } }], has_more: false };
    if (new URL(url).pathname.endsWith('/users/' + personId)) {
      reads += 1;
      return { object: 'user', id: personId, type: 'person',
        person: { email: 'Member@Example.org', email_verified: externalVerified } };
    }
    return schema;
  };
  const skipped = await fetchForSync(credentials, id, request, ['title']);
  assert.equal(skipped.pages[0].people, undefined);
  assert.equal(reads, 0);
  const selected = await fetchForSync(credentials, id, request, ['notionPeople']);
  assert.deepEqual(selected.pages[0].people, { emails: ['member@example.org'], complete: true });
  assert.equal(reads, 1);
  externalVerified = false;
  const incomplete = await fetchForSync(credentials, id, request, ['notionPeople']);
  assert.deepEqual(incomplete.pages[0].people, { emails: [], complete: false });
});

test('Notion rate-limited people reads keep inline identities and leave the snapshot incomplete', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const personId = '00aa1234-1234-1234-1234-123456789ab3';
  const schema = { ...source, properties: {
    ...source.properties, Assignee: { type: 'people', people: {} },
  } };
  const existing = { object: 'user', id: personId, type: 'person',
    person: { email: 'member@example.org', email_verified: true } };
  let detailReads = 0;
  const request = async (url, { method }) => {
    if (method === 'POST') {
      const row = { ...card, properties: { ...card.properties, Assignee: {
        id: 'owners', has_more: true, people: [existing],
      } } };
      return { results: [row, { ...row, id: card.id.slice(0, -1) + 'e' }], has_more: false };
    }
    if (!url.includes('/properties/')) return schema;
    detailReads += 1;
    throw Object.assign(new Error('Rate limited'), { status: 429 });
  };
  const result = await fetchForSync(credentials, id, request, ['notionPeople']);
  assert.equal(detailReads, 1);
  assert.deepEqual(result.pages.map(page => page.people), [
    { emails: ['member@example.org'], complete: false },
    { emails: ['member@example.org'], complete: false },
  ]);
});

test('Notion resumes nested Markdown from a checkpoint and discards it after a page edit', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const first = '00aa1234-1234-1234-1234-123456789ab3';
  const second = '00aa1234-1234-1234-1234-123456789ab4';
  const marker = value => `<unknown url="https://www.notion.so/${value}"/>`;
  let edited = '2026-12-01T10:00:00Z';
  let limited = true;
  const reads = [];
  const request = async (target, { method }) => {
    if (method === 'POST') return { results: [{ ...card, last_edited_time: edited }], has_more: false };
    if (!target.includes('/markdown?')) return source;
    const block = new URL(target).pathname.split('/')[3];
    reads.push(block);
    if (block === second && limited) throw Object.assign(new Error('Rate limited'), { status: 429 });
    const markdown = block === card.id ? [marker(first), marker(second)].join('\n') : block === first ? 'First' : 'Second';
    const unknown = block === card.id ? [first, second] : [];
    return { object: 'page_markdown', id: block, markdown, truncated: unknown.length > 0, unknown_block_ids: unknown };
  };
  const partial = await fetchForSync(credentials, id, request, ['description']);
  assert.equal(partial.pages[0].bodyOmitted, 'rate-limit');
  assert.equal(partial.bodyCheckpoint.pageId, card.id);
  assert.deepEqual(reads, [card.id, first, second]);

  limited = false;
  reads.length = 0;
  const complete = await fetchForSync(credentials, id, request, ['description'], partial.nextBodyAfter, partial.bodyCheckpoint);
  assert.deepEqual(reads, [second]);
  assert.equal(complete.pages[0].body, 'First\nSecond');
  assert.equal(complete.bodyCheckpoint, undefined);

  edited = '2026-12-01T11:00:00Z';
  reads.length = 0;
  await fetchForSync(credentials, id, request, ['description'], partial.nextBodyAfter, partial.bodyCheckpoint);
  assert.deepEqual(reads, [card.id, first, second]);
});

test('Notion keeps a valid checkpoint when an earlier page consumes the next run budget', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const secondId = card.id.slice(0, -1) + 'e';
  const lastEdited = '2026-12-01T10:00:00Z';
  const checkpoint = { pageId: secondId, lastEdited, blocks: [
    [secondId, { markdown: 'Saved', truncated: false, unknown_block_ids: [] }],
  ] };
  const request = async (target, { method }) => {
    if (method === 'POST') return { results: [card, { ...card, id: secondId, last_edited_time: lastEdited }],
      has_more: false };
    if (!target.includes('/markdown?')) return source;
    assert.ok(target.includes(card.id));
    return { object: 'page_markdown', id: card.id, markdown: 'a'.repeat(4 * 1024 * 1024),
      truncated: false, unknown_block_ids: [] };
  };
  const result = await fetchForSync(credentials, id, request, ['description'], '', checkpoint);
  assert.equal(result.nextBodyAfter, card.id);
  assert.deepEqual(result.bodyCheckpoint, checkpoint);
  assert.equal(result.pages[1].bodyOmitted, 'limit');
});

test('Notion can assemble a page beyond the per-run download budget over two syncs', async () => {
  const { fetch, fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const first = '00aa1234-1234-1234-1234-123456789ab3';
  const second = '00aa1234-1234-1234-1234-123456789ab4';
  const marker = value => `<unknown url="https://www.notion.so/${value}"/>`;
  let secondSize = 2560 * 1024;
  const request = async (target, { method }) => {
    if (method === 'POST') return { results: [{ ...card, last_edited_time: '2026-12-01T10:00:00Z' }], has_more: false };
    if (!target.includes('/markdown?')) return source;
    const block = new URL(target).pathname.split('/')[3];
    const markdown = block === card.id ? [marker(first), marker(second)].join('\n')
      : 'x'.repeat(block === first ? 3 * 1024 * 1024 : secondSize);
    const unknown = block === card.id ? [first, second] : [];
    return { object: 'page_markdown', id: block, markdown, truncated: unknown.length > 0, unknown_block_ids: unknown };
  };
  const partial = await fetchForSync(credentials, id, request, ['description']);
  assert.ok(partial.bodyCheckpoint);
  assert.equal(partial.pages[0].bodyOmitted, 'limit');
  const complete = await fetchForSync(credentials, id, request, ['description'], partial.nextBodyAfter, partial.bodyCheckpoint);
  assert.equal(complete.pages[0].body.length, 5632 * 1024 + 1);
  assert.equal(complete.pages[0].bodyOmitted, undefined);
  assert.equal(complete.bodyCheckpoint, undefined);

  secondSize = 4608 * 1024;
  const imported = await fetch(credentials, id, request, ['description'], { importBodyAfter: '' });
  assert.equal(imported.pages[0].body.length, 7680 * 1024 + 1);
  assert.equal(imported.pages[0].bodyOmitted, undefined);
  assert.equal(imported.nextImportBodyAfter, null);
});

test('Notion Sync resumes a page beyond six MiB with an individually large child', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const first = '00aa1234-1234-1234-1234-123456789ab3';
  const second = '00aa1234-1234-1234-1234-123456789ab4';
  const marker = value => '<unknown url="https://www.notion.so/' + value + '"/>';
  const firstBody = 'a\n'.repeat(2176 * 1024).slice(0, -1) + 'a';
  const secondBody = 'b'.repeat(2560 * 1024);
  const downloads = [];
  const request = async (target, { method }) => {
    if (method === 'POST') return { results: [{ ...card, last_edited_time: '2026-12-01T10:00:00Z' }], has_more: false };
    if (!target.includes('/markdown?')) return source;
    const block = new URL(target).pathname.split('/')[3];
    downloads.push(block);
    const unknown = block === card.id ? [first, second] : [];
    const markdown = block === card.id ? [marker(first), marker(second)].join('\n')
      : block === first ? firstBody : secondBody;
    return { object: 'page_markdown', id: block, markdown, truncated: unknown.length > 0, unknown_block_ids: unknown };
  };

  const start = await fetchForSync(credentials, id, request, ['description']);
  assert.ok(start.bodyCheckpoint);
  const middle = await fetchForSync(credentials, id, request, ['description'], start.nextBodyAfter, start.bodyCheckpoint);
  assert.ok(middle.bodyCheckpoint);
  assert.equal(middle.pages[0].bodyOmitted, 'limit');
  const complete = await fetchForSync(credentials, id, request, ['description'], middle.nextBodyAfter, middle.bodyCheckpoint);
  assert.deepEqual(downloads, [card.id, first, first, second]);
  assert.equal(complete.bodyCheckpoint, undefined);
  assert.equal(complete.pages[0].bodyOmitted, undefined);
  assert.ok(complete.pages[0].body === firstBody + '\n' + secondBody);
});

test('Notion one-time import can advance the body cursor and retain unchanged earlier pages', async () => {
  const { fetch } = await import('../models/lib/apiImport/notionapi.js');
  const { fetchNotionImportBatches, mergeNotionImportBatch, nextNotionImportCursor } = await import('../models/lib/notionImportBatches.js');
  const secondId = card.id.slice(0, -1) + 'e';
  const last_edited_time = '2026-12-01T10:00:00Z';
  const request = async (target, { method }) => {
    if (method === 'POST') return { results: [{ ...card, last_edited_time },
      { ...card, id: secondId, last_edited_time }], has_more: false };
    if (!target.includes('/markdown?')) return source;
    const block = new URL(target).pathname.split('/')[3];
    return { object: 'page_markdown', id: block, markdown: 'x'.repeat((block === card.id ? 3 : 2) * 1024 * 1024),
      truncated: false, unknown_block_ids: [] };
  };
  const first = await fetch(credentials, id, request, ['description'], { importBodyAfter: '' });
  assert.equal(first.nextImportBodyAfter, card.id);
  const next = await fetch(credentials, id, request, ['description'], { importBodyAfter: first.nextImportBodyAfter });
  assert.equal(next.nextImportBodyAfter, null);
  const merged = mergeNotionImportBatch(first, next);
  assert.deepEqual(merged.pages.map(page => page.body.length), [3 * 1024 * 1024, 2 * 1024 * 1024]);
  const cursors = [];
  const bulkDocument = await fetchNotionImportBatches(cursor => {
    cursors.push(cursor);
    return fetch(credentials, id, request, ['description'], { importBodyAfter: cursor });
  });
  assert.deepEqual(cursors, ['', card.id]);
  assert.deepEqual(bulkDocument, merged);
  assert.equal(nextNotionImportCursor(first, next, card.id), null);
  next.pages[0].lastEdited = '2026-12-01T11:00:00Z';
  assert.equal(nextNotionImportCursor(first, next, card.id), '');
  assert.equal(mergeNotionImportBatch(first, next).pages[0].body, undefined);
});

test('Notion Sync reads only selected nonnegative spent hours from numbers and formulas', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi, addNotionSyncFields } = await import('../models/lib/notionApiFormat.js');
  const name = 'Time spent (hours)';
  const load = async (type, property, fields = ['spentTime']) => {
    const schema = { ...source, properties: { ...source.properties, [name]: { type } } };
    const raw = await fetchForSync(credentials, id, async (uri, { method }) => {
      if (method === 'GET') return schema;
      assert.equal(new URL(uri).searchParams.getAll('filter_properties').includes(name), fields.includes('spentTime'));
      return { results: [{ ...card, properties: { ...card.properties, [name]: property } }], has_more: false };
    }, fields);
    return addNotionSyncFields(raw, parseNotionApi(raw).tasks, fields)[0].spentTime;
  };
  assert.equal(await load('number', { number: 1.25 }), 1.25);
  assert.equal(await load('formula', { formula: { type: 'number', number: 0 } }), 0);
  assert.equal(await load('formula', { formula: { type: 'string', string: '2' } }), undefined);
  for (const number of [null, -1, Infinity]) assert.equal(await load('number', { number }), undefined);
  assert.equal(await load('number', { number: 2 }, ['title']), undefined);
});

test('Notion Sync maps numeric story points to a board-visible field and clears explicit empty estimates', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi } = await import('../models/lib/notionApiFormat.js');
  const { syncEstimateMapping, addSyncEstimates, estimateChanges } = require('../models/lib/listSyncEstimate.js');
  const settings = { type: 'notionapi', fields: ['estimate'], estimateCustomFieldId: 'points' };
  const definition = { type: 'number', _id: 'points' };
  const mapping = syncEstimateMapping(settings, definition);
  assert.throws(() => syncEstimateMapping(settings, { ...definition, adminOnly: true }), /board-visible/);
  const local = { customFields: [{ _id: 'points', value: 8 }, { _id: 'other', value: 7 }] };
  for (const [type, property, expected] of [
    ['number', { number: 2.5 }, 2.5],
    ['formula', { formula: { type: 'number', number: 0 } }, 0],
    ['formula', { formula: { type: 'number', number: null } }, null],
    ['formula', { formula: { type: 'unsupported' } }, undefined],
    ['number', { number: -1 }, undefined],
    ['rollup', { rollup: { type: 'number', number: 3 } }, 3],
    ['rollup', { rollup: { type: 'number', number: null } }, undefined],
    ['rollup', { has_more: true, rollup: { type: 'number', number: 2 } }, undefined],
    ['rollup', { rollup: { type: 'incomplete', incomplete: {} } }, undefined],
  ]) {
    const name = 'Story points';
    const schema = { ...source, properties: { ...source.properties, [name]: { type } } };
    const raw = await fetchForSync(credentials, id, async (url, { method }) => {
      if (method === 'GET') return schema;
      assert.ok(new URL(url).searchParams.getAll('filter_properties').includes(name));
      return { results: [{ ...card, properties: { ...card.properties, [name]: property } }], has_more: false };
    }, settings.fields);
    const [task] = addSyncEstimates(parseNotionApi(raw).tasks, raw, mapping);
    assert.equal(task.estimate, expected);
    if (expected !== undefined) assert.deepEqual(estimateChanges({ estimate: task.estimate }, local, mapping).customFields,
      [...(expected === null ? [] : [{ _id: 'points', value: expected }]), { _id: 'other', value: 7 }]);
  }
});

test('Notion Sync merges select options from label rollups and preserves labels on incomplete results', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const { parseNotionApi } = await import('../models/lib/notionApiFormat.js');
  const { selectedIssueLabelNames } = require('../models/lib/listSyncIssueDetails.js');
  const schema = { ...source, properties: { ...source.properties, Labels: { type: 'rollup' } } };
  const names = async (array, hasMore = false) => {
    const raw = await fetchForSync(credentials, id, async (url, { method }) => {
      if (method === 'GET') return schema;
      assert.ok(new URL(url).searchParams.getAll('filter_properties').includes('Labels'));
      const Labels = { has_more: hasMore, rollup: { type: 'array', array } };
      return { results: [{ ...card, properties: { ...card.properties, Labels } }], has_more: false };
    }, ['labels']);
    return selectedIssueLabelNames(parseNotionApi(raw).tasks[0], 'notionapi');
  };
  const options = [{ type: 'select', select: { name: 'Urgent' } },
    { type: 'multi_select', multi_select: [{ name: 'Maintenance' }, { name: 'Waiting' }] }];
  assert.deepEqual(await names(options), ['Maintenance', 'Urgent', 'Waiting']);
  assert.deepEqual(await names([{ type: 'select', select: null }]), ['Maintenance']);
  assert.equal(await names([]), undefined);
  assert.equal(await names(options, true), undefined);
  assert.equal(await names([...options, { type: 'number', number: 2 }]), undefined);
});

test('Notion Sync reads verified members from a named people rollup and tracks incomplete values', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const schema = { ...source, properties: { ...source.properties, Members: { type: 'rollup' } } };
  const person = { object: 'user', id: card.id, type: 'person',
    person: { email: 'Member@example.org', email_verified: true } };
  const item = { type: 'people', people: [person] };
  const load = async (array, hasMore = false) => {
    const raw = await fetchForSync(credentials, id, async (url, { method }) => {
      if (method === 'GET') return schema;
      assert.ok(new URL(url).searchParams.getAll('filter_properties').includes('Members'));
      const Members = { has_more: hasMore, rollup: { type: 'array', array } };
      return { results: [{ ...card, properties: { ...card.properties, Members } }], has_more: false };
    }, ['notionPeople']);
    return raw.pages[0].people;
  };
  assert.deepEqual(await load([item, item]), { emails: ['member@example.org'], complete: true });
  assert.deepEqual(await load([item, { type: 'number', number: 2 }]), { emails: ['member@example.org'], complete: false });
  assert.equal(await load([]), undefined);
  assert.equal(await load([item], true), undefined);
});

test('Notion Sync reads relation rollups only when their targets belong to the same data source', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const target = '00aa1234-1234-1234-1234-123456789ab3';
  const schema = { ...source, properties: { ...source.properties, Dependencies: { type: 'rollup' } } };
  const load = async array => {
    const raw = await fetchForSync(credentials, id, async (url, { method }) => {
      if (method === 'GET') return schema;
      assert.ok(new URL(url).searchParams.getAll('filter_properties').includes('Dependencies'));
      const Dependencies = { rollup: { type: 'array', array } };
      return { results: [{ ...card, properties: { ...card.properties, Dependencies } }, { ...card, id: target }], has_more: false };
    }, ['dependencies']);
    return raw.pages[0].relations;
  };
  assert.deepEqual(await load([{ type: 'relation', relation: [{ id: card.id }, { id: target }, { id: target }] }]), [target]);
  assert.equal(await load([{ type: 'relation', relation: [{ id }] }]), undefined);
  assert.equal(await load([{ type: 'number', number: 2 }]), undefined);
  assert.equal(await load([]), undefined);
});

test('Notion Sync verifies the actual parent of cross-source rollup targets', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const target = '00aa1234-1234-1234-1234-123456789ab3';
  const remoteSource = '00aa1234-1234-1234-1234-123456789ab4';
  const schema = { ...source, properties: { ...source.properties, Dependencies: { type: 'rollup' } } };
  const entry = { type: 'relation', relation: [{ id: target }, { id: target }] };
  const load = async deny => {
    let lookups = 0;
    const raw = await fetchForSync(credentials, id, async (url, { method }) => {
      if (method === 'POST') return { results: [{ ...card, properties: { ...card.properties,
        Dependencies: { rollup: { type: 'array', array: [entry] } } } }], has_more: false };
      if (url.endsWith(`/pages/${target}`)) {
        lookups += 1;
        if (deny) throw Object.assign(new Error('Unavailable'), { status: 403 });
        return { object: 'page', id: target, parent: { data_source_id: remoteSource } };
      }
      return schema;
    }, ['dependencies']);
    assert.equal(lookups, 1);
    return raw.pages[0];
  };
  const verified = await load(false);
  assert.deepEqual(verified.crossRelations, [{ sourceId: remoteSource, pageId: target }]);
  assert.deepEqual(verified.checkedRelationSourceIds, [remoteSource]);
  const denied = await load(true);
  assert.equal(denied.relations, undefined);
  assert.equal(denied.checkedRelationSourceIds, undefined);
});

test('Notion Sync reuses already verified direct relations without consuming rollup lookups', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const remoteSource = '00aa1234-1234-1234-1234-123456789ab4';
  const remotePages = Array.from({ length: 26 }, (_, index) => ({
    id: '00aa1234-1234-1234-1234-' + String(index).padStart(12, '0'),
  }));
  const schema = { ...source, properties: { ...source.properties,
    Links: { type: 'relation', relation: { data_source_id: remoteSource } },
    Dependencies: { type: 'rollup' },
  } };
  const raw = await fetchForSync(credentials, id, async (url, { method }) => {
    if (method === 'POST') return { results: [{ ...card, properties: { ...card.properties,
      Links: { relation: [] },
      Dependencies: { rollup: { type: 'array', array: [{ type: 'relation', relation: remotePages }] } },
    } }, { ...card, id: '00aa1234-1234-1234-1234-123456789ab9', properties: {
      ...card.properties, Links: { relation: remotePages },
    } }], has_more: false };
    if (url.endsWith(`/data_sources/${remoteSource}`)) return { object: 'data_source', id: remoteSource };
    assert.ok(url.endsWith(`/data_sources/${id}`), 'No per-page lookup is needed');
    return schema;
  }, ['dependencies']);
  assert.deepEqual(raw.pages[0].crossRelations, remotePages.map(page => ({ sourceId: remoteSource, pageId: page.id })));
  assert.deepEqual(raw.pages[0].checkedRelationSourceIds, [remoteSource]);
});

test('Notion one-time import can fetch an intact page above the batch budget', async () => {
  const { fetch } = await import('../models/lib/apiImport/notionapi.js');
  const markdown = 'å'.repeat(4 * 1024 * 1024);
  const request = async (target, { method }) => {
    if (method === 'POST') return { results: [card], has_more: false };
    if (!target.includes('/markdown?')) return source;
    return { object: 'page_markdown', id: card.id, markdown,
      truncated: false, unknown_block_ids: [] };
  };
  const page = (await fetch(credentials, id, request, ['description'], { importBodyAfter: '' })).pages[0];
  assert.equal(page.body, markdown);
  assert.equal(Buffer.byteLength(page.body), 8 * 1024 * 1024);
  assert.equal(page.bodyOmitted, undefined);
});

test('Notion import recovery requires the matching context and token', async () => {
  const { restoreNotionImportProgress, saveNotionImportProgress } = await import('../client/lib/notionImportRecovery.js');
  const storage = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: key => storage.get(key) ?? null,
    setItem(key, value) {
      if (value.length > 1024 * 1024) throw new Error('Storage quota');
      storage.set(key, value);
    },
    removeItem: key => storage.delete(key),
  } });
  try {
    const progress = { cursor: card.id, document: { pages: [{ body: 'Private Markdown ää '.repeat(400000) }] } };
    await saveNotionImportProgress('user/source', 'source-token', progress);
    const [stored] = storage.values();
    assert.ok(stored && stored.length < 1024 * 1024);
    assert.doesNotMatch(stored, /Private Markdown|source-token/);
    assert.equal(await restoreNotionImportProgress('user/source', 'wrong-token'), null);
    assert.equal(await restoreNotionImportProgress('other/source', 'source-token'), null);
    assert.deepEqual(await restoreNotionImportProgress('user/source', 'source-token'), progress);
    await saveNotionImportProgress('user/source', 'source-token', null);
    assert.equal(storage.size, 0);
  } finally {
    if (previous) Object.defineProperty(globalThis, 'sessionStorage', previous);
    else delete globalThis.sessionStorage;
  }
});

test('Notion batch fetch can resume a saved cursor and report completion', async () => {
  const { fetchNotionImportBatches } = await import('../models/lib/notionImportBatches.js');
  const first = { id: card.id, lastEdited: '2026-12-01T10:00:00Z' };
  const progress = { cursor: card.id, document: { source: {}, pages: [{ ...first, body: 'Saved' }] } };
  const checkpoints = [];
  const doc = await fetchNotionImportBatches(async cursor => {
    assert.equal(cursor, card.id);
    return { source: {}, pages: [{ ...first, bodyOmitted: 'limit' }], nextImportBodyAfter: null };
  }, 8, { progress, onProgress: checkpoint => checkpoints.push(checkpoint) });
  assert.equal(doc.pages[0].body, 'Saved');
  assert.deepEqual(checkpoints, [{ cursor: null, document: doc }]);
});

test('Notion Sync resumes a rollup with more than 25 unverified external pages', async () => {
  const { fetchForSync } = await import('../models/lib/apiImport/notionapi.js');
  const remoteSource = '00aa1234-1234-1234-1234-123456789ab4';
  const remotePages = Array.from({ length: 26 }, (_, index) => ({
    id: '00aa1234-1234-1234-1234-' + String(index).padStart(12, '0'),
  }));
  const schema = { ...source, properties: { ...source.properties, Dependencies: { type: 'rollup' } } };
  const seen = [];
  const request = async (url, { method }) => {
    if (method === 'POST') return { results: [{ ...card, properties: { ...card.properties,
      Dependencies: { rollup: { type: 'array', array: [{ type: 'relation', relation: remotePages }] } },
    } }], has_more: false };
    if (url.endsWith(`/data_sources/${id}`)) return schema;
    const target = new URL(url).pathname.split('/').at(-1);
    seen.push(target);
    return { object: 'page', id: target, parent: { data_source_id: remoteSource } };
  };
  const first = await fetchForSync(credentials, id, request, ['dependencies']);
  assert.equal(first.pages[0].crossRelations, undefined);
  assert.equal(first.rollupCheckpoint.targets.length, 25);
  const resumed = await fetchForSync(credentials, id, request, ['dependencies'], '', undefined, first.rollupCheckpoint);
  assert.deepEqual(seen, remotePages.map(page => page.id));
  assert.deepEqual(resumed.pages[0].crossRelations, remotePages.map(page => ({ sourceId: remoteSource, pageId: page.id })));
  assert.equal(resumed.rollupCheckpoint, undefined);
});

test('Notion status mapping uses option IDs and retains paginated matching pages', async () => {
  const { fetch, fetchForSync, listSyncNotionStatuses } = await import('../models/lib/apiImport/notionapi.js');
  const first = { id: 'to/do', name: 'Review' };
  const second = { id: 'other', name: 'Review' };
  const remoteSource = { ...source, properties: { ...source.properties,
    Status: { type: 'status', status: { options: [first, second] } } } };
  const page = (option, suffix) => ({ ...card, id: card.id.slice(0, -1) + suffix,
    properties: { ...card.properties, Status: { status: option } } });
  const request = async (target, { body }) => {
    const url = new URL(target);
    if (url.pathname === '/v1/data_sources/' + id) return remoteSource;
    assert.equal(url.pathname, '/v1/data_sources/' + id + '/query');
    return body.start_cursor
      ? { results: [page({ ...first, name: 'Old name' }, 'f')], has_more: false }
      : { results: [page(second, 'e')], has_more: true, next_cursor: 'next' };
  };
  assert.deepEqual(await listSyncNotionStatuses(credentials, id, request), [
    { id: id + '/to%2Fdo', name: 'Review (to/do)' }, { id: id + '/other', name: 'Review (other)' },
  ]);
  assert.deepEqual((await fetchForSync(credentials, id + '/to%2Fdo', request, ['title'])).pages.map(row => row.id), [page(first, 'f').id]);
  const whole = await fetchForSync(credentials, id, request, ['title']);
  assert.deepEqual(whole.source.statuses, ['Review (to/do)', 'Review (other)']);
  assert.deepEqual(whole.pages.map(page => page.status), ['Review (other)', 'Review (to/do)']);
  const { parseNotionApi } = await import('../models/lib/notionApiFormat.js');
  const imported = await fetch(credentials, id, request, ['title']);
  assert.equal(imported.source.id, id);
  assert.deepEqual(imported.pages.map(page => page.statusId), ['other', 'to%2Fdo']);
  assert.deepEqual(parseNotionApi(imported).importStatusIds, { 'Review (to/do)': 'to%2Fdo', 'Review (other)': 'other' });
  await assert.rejects(() => fetchForSync(credentials, id + '/missing', request, ['title']), /did not confirm the selected status/);
});

test('Notion import skips ambiguous statuses, missing option IDs and malformed targets', async () => {
  const { parseNotionApi } = await import('../models/lib/notionApiFormat.js');
  const { plannedApiImportSource } = require('../models/lib/listSyncSourceIdentity');
  const plan = key => plannedApiImportSource('notionapi', undefined, key);
  assert.deepEqual(plan(id), { type: 'notionapi', url: 'https://api.notion.com', projectKey: id });
  assert.equal(plan(id + '/open'), undefined);
  const options = [{ id: 'open', title: 'To do' }, { id: 'done', title: 'Done' }];
  const parse = (pages, statusOptions = options) => parseNotionApi({
    source: { id, name: 'Board', statuses: ['To do', 'Done'], statusOptions }, pages,
  }).importStatusIds;
  assert.deepEqual(parse([]), { 'To do': 'open', Done: 'done' });
  assert.deepEqual(parse([{ id: card.id, title: 'Missing status' }]), { Done: 'done' });
  assert.deepEqual(parse([{ id: card.id, title: 'Stale', status: 'Done', statusId: 'old' }]), { 'To do': 'open' });
  assert.deepEqual(parse([], [...options, { id: 'other', title: 'Done' }]), {});
  for (const key of ['..', 'a/b', '%2f', '%ZZ', 'x'.repeat(385)]) {
    assert.deepEqual(parse([], [{ id: key, title: 'Done' }]), {});
  }
});
