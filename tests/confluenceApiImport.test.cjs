'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanApiImportCredentials } = require('../models/lib/apiImportServices');
const { normalizeSyncSource, plannedApiImportSource, syncSourceKey } = require('../models/lib/listSyncSourceIdentity');
const sync = require('../models/lib/apiSyncSources');
const load = () => import('../models/lib/apiImport/confluence.js');
const origin = 'https://example.atlassian.net';
const credentials = { url: origin + '/wiki/spaces/TEAM/pages/1?view=all', username: 'test@example.org', token: 'fixture' };
const page = id => ({ id, spaceId: '23', status: 'current', title: 'Page ' + id,
  body: { storage: { value: '<p>One &amp; two</p><p>More<br/>text</p>' } } });

test('Confluence resolves space links and keeps API credentials out of page data and pagination URLs', async () => {
  const api = await load();
  const calls = [];
  const request = async (url, options) => {
    calls.push(url);
    assert.equal(new URL(url).origin, origin);
    assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('test@example.org:fixture').toString('base64'));
    assert.equal(options.method, 'GET');
    if (url.endsWith('spaces/23')) return { id: '23', name: 'Team' };
    if (url.includes('/spaces?')) return { data: { results: [{ id: '23', name: 'Team' }] } };
    assert.match(url, /\/wiki\/api\/v2\/spaces\/23\/pages\?/);
    assert.match(url, /body-format=storage/);
    if (url.includes('cursor=abc%2B1')) return { data: { results: [{ ...page('2'), parentId: '1', parentType: 'page' }] } };
    return { data: { results: [page('1')] }, link: '<https://other.invalid/?cursor=abc%2B1>; rel="next"' };
  };
  assert.deepEqual(await api.list(credentials, request), [{ id: '23', name: 'Team' }]);
  const raw = await api.fetch(credentials, '23', request);
  assert.equal(calls.length, 4);
  assert.ok(!JSON.stringify(raw).includes('fixture'));
  const { parseConfluenceApi } = await import('../models/lib/confluenceApiFormat.js');
  const parsed = parseConfluenceApi(raw);
  assert.equal(parsed.board.name, 'Team');
  assert.equal(parsed.tasks[0].description, 'One & two\nMore\ntext');
  assert.equal(parsed.tasks[1].parent_ref, '1');
  assert.equal(parsed.tasks[1].externalId, '2');
  assert.throws(() => parseConfluenceApi({ results: [page('1'), page('1')] }), /unique/);
  assert.throws(() => parseConfluenceApi({ results: [{ ...page('1'), body: {} }] }), /storage/);
  assert.throws(() => parseConfluenceApi({ results: [page('1'), { ...page('2'), spaceId: '9' }] }), /space/);
});

test('Confluence Sync identifies the space consistently and keeps missing pages', async () => {
  const clean = cleanApiImportCredentials('confluence', credentials);
  assert.equal(clean.url, origin);
  const source = plannedApiImportSource('confluence', credentials.url, '23');
  assert.deepEqual(source, { type: 'confluence', url: origin, projectKey: '23' });
  assert.equal(syncSourceKey(source), syncSourceKey({ ...source, url: origin + '/wiki' }));
  assert.deepEqual(sync.apiSyncCredentials('confluence', source, credentials), clean);
  assert.equal(sync.listSyncProvider('confluence').archiveMissing, false);
  assert.deepEqual(sync.listSyncFields('confluence'), ['title', 'description']);
  assert.throws(() => normalizeSyncSource({ ...source, projectKey: '../23' }));
  const api = await load();
  for (const url of ['http://example.atlassian.net', 'https://example.atlassian.net.other.invalid', 'https://a:b@example.atlassian.net']) {
    assert.throws(() => cleanApiImportCredentials('confluence', { ...credentials, url }));
  }
  await assert.rejects(api.list(credentials, async () => ({ data: { results: [], _links: { next: '?cursor=a' } } })), /pagination/);
  await assert.rejects(api.fetch(credentials, '23', async url => url.endsWith('/23') ? { id: '23', name: 'Team' }
    : { data: { results: [{ ...page('1'), spaceId: '28' }] } }), /space/);
});

test('Confluence creates escaped pages once and stops on lost permission or uncertain response', async () => {
  const { createPages } = await load();
  const cards = [{ cardId: 'a', title: 'A', description: '<a> &\nB' }, { cardId: 'b', title: 'B' }];
  const sent = [];
  const request = async (url, options) => {
    assert.equal(url, origin + '/wiki/api/v2/pages');
    assert.equal(options.method, 'POST');
    sent.push(options.body);
    return { id: '100' };
  };
  const partial = await createPages(credentials, '23', cards, request, async id => id === 'a');
  assert.equal(partial.status, 403);
  assert.deepEqual(partial.created, [{ cardId: 'a', id: '100' }]);
  assert.deepEqual(sent, [{ spaceId: '23', status: 'current', title: 'A',
    body: { representation: 'storage', value: '<p>&lt;a&gt; &amp;<br />B</p>' } }]);
  const uncertain = await createPages(credentials, '23', cards, async () => ({}), async () => true);
  assert.equal(uncertain.outcome, 'unknown');
  assert.equal(uncertain.remaining, 1);
  await assert.rejects(createPages(credentials, '23', [cards[0], cards[0]], request, async () => true), /Repeated/);
  const sameTitle = [cards[0], { ...cards[1], title: 'a' }];
  await assert.rejects(createPages(credentials, '23', sameTitle, request, async () => true), /unique/);
  assert.equal(sent.length, 1);
});

test('Confluence export creates parents first and never follows links outside the selection', async () => {
  const { createPages } = await load();
  const calls = [];
  const cards = [{ cardId: 'b', title: 'Child', parentId: 'a' }, { cardId: 'a', title: 'Parent', parentId: 'other' }];
  const send = async (url, { body }) => { calls.push(body); return { id: String(calls.length) }; };
  const result = await createPages(credentials, '23', cards, send, async () => true);
  assert.deepEqual(result.created, [{ cardId: 'a', id: '1' }, { cardId: 'b', id: '2' }]);
  assert.equal(calls[0].parentId, undefined);
  assert.equal(calls[1].parentId, '1');
  cards[1].parentId = 'b';
  await assert.rejects(createPages(credentials, '23', cards, send, async () => true), /Circular/);
  assert.equal(calls.length, 2);
});

test('A Confluence database link imports entries in order with field and option names', async () => {
  const api = await load();
  const clean = cleanApiImportCredentials('confluence', { ...credentials,
    url: origin + '/wiki/spaces/~abc/database/65914?atl_f=PAGETREE' });
  const request = async url => {
    assert.ok(url.startsWith(origin + '/wiki/api/v2/databases/65914'));
    if (url.endsWith('65914')) return { id: '65914', title: 'Contacts' };
    if (url.includes('/fields?')) return { data: { results: [
      { id: 'n', type: 'text', name: 'Name' }, { id: 'r', name: 'Rooli', type: 'text' },
      { id: 'i', name: 'Toimiala', type: 'select', settings: { options: [{ id: 'o', label: 'Teknologia' }] } },
    ] } };
    const next = url.includes('cursor=next');
    return { data: { results: [{ id: next ? 'row-b' : 'row-a', databaseId: '65914',
      values: { n: { plain: next ? 'B' : 'A' }, r: { plain: 'CEO' }, i: { value: [{ id: 'o' }] } } }],
    meta: { hasMore: !next, cursor: 'next' } } };
  };
  const [choice] = await api.list(clean, request);
  assert.deepEqual(choice, { id: 'database-65914', name: 'Contacts' });
  assert.equal(plannedApiImportSource('confluence', clean.url, choice.id).projectKey, choice.id);
  const raw = await api.fetch(clean, choice.id, request);
  const { parseConfluenceApi } = await import('../models/lib/confluenceApiFormat.js');
  const { tasks } = parseConfluenceApi(raw);
  assert.deepEqual(tasks.map(t => t.title), ['A', 'B']);
  assert.deepEqual(tasks[0].tags, ['Teknologia']);
  assert.match(tasks[0].description, /Rooli.*CEO/);
  await assert.rejects(api.fetch(clean, '23', request), /linked/);
  raw.results[0].databaseId = '23';
  assert.throws(() => parseConfluenceApi(raw), /one Confluence database/);
});

test('Database CSV and HTML preserve multiline cells, omit signed media and handle unavailable names', async () => {
  const { readDatabaseFile } = require('../server/lib/confluenceDatabaseFile');
  const { Readable } = require('node:stream');
  const { parseConfluenceApi } = await import('../models/lib/confluenceApiFormat.js');
  const csv = '\uFEFFProfiilikuva,Nimi,Sähköposti,Kuvaus\r\ncover,,a@example.org,"One, two\nthree"';
  const html = '<table class="confluenceTable"><tr><th>Profiilikuva</th><th>Nimi</th><th>S&#228;hk&#246;posti</th><th>Kuvaus</th></tr>' +
    '<tr><td><img src="image?token=private"></td><td>Unlicensed user</td><td>a@example.org</td><td>One, two<br>three</td></tr></table>';
  for (const data of [csv, html]) {
    const doc = await readDatabaseFile(Readable.from([data.slice(0, 20), data.slice(20)]), data === html);
    const [task] = parseConfluenceApi(doc).tasks;
    assert.equal(task.title, 'a@example.org');
    assert.match(task.description, /One, two\nthree/);
    assert.ok(!JSON.stringify(doc).includes('private'));
  }
});
