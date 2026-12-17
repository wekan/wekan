'use strict';

// WP-10 (docs/Compliance/README.md): CSV exports for access reviews and
// incidents - People, Boards, Boards and roles, Security, Audit log - for a
// site administrator only, and one's own login history in Member Settings /
// Privacy and my data.
// Run: node --test tests/adminCsvExport.test.cjs

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const C = require('../models/lib/adminCsvExport');

test('RFC 4180: commas, quotes and line breaks are quoted; a date is ISO', () => {
  assert.equal(C.csvCell('plain'), 'plain');
  assert.equal(C.csvCell('a,b'), '"a,b"');
  assert.equal(C.csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(C.csvCell('two\nlines'), '"two\nlines"');
  assert.equal(C.csvCell(null), '');
  assert.equal(C.csvCell(new Date(Date.UTC(2026, 10, 24))), '2026-11-24T00:00:00.000Z');
  assert.equal(C.csvLine(['a', 1, 'b,c']), 'a,1,"b,c"\r\n');
});

test('negative: a cell a spreadsheet would run as a formula is shown as text', () => {
  for (const bad of ['=HYPERLINK("http://x")', '+1+1', '-2+3', '@SUM(A1)', '\tx', '\rx']) {
    assert.ok(C.csvCell(bad).replace(/^"/, '').startsWith("'"), JSON.stringify(bad));
  }
  assert.equal(C.csvCell('=a,b'), `"'=a,b"`);
});

test('the columns of each dataset, in order', () => {
  const header = name => C.headerLine(C.dataset(name)).trim().split(',');
  assert.deepEqual(header('people'), ['id', 'username', 'full name', 'email', 'site admin', 'login disabled', 'authentication', 'created', 'last connection']);
  assert.deepEqual(header('board-roles'), ['board id', 'board', 'board archived', 'user id', 'username', 'role']);
  assert.deepEqual(header('audit'), ['when', 'administrator id', 'administrator', 'action', 'details', 'succeeded', 'error', 'IP']);
  assert.ok(header('security').includes('vulnerability') && header('security').includes('count'));
  assert.equal(C.rowLine(C.dataset('people'), {
    _id: 'u1', username: 'ann', profile: { fullname: 'Ann A' }, emails: [{ address: 'ann@example.com' }], isAdmin: true,
  }), 'u1,ann,Ann A,ann@example.com,yes,no,password,,\r\n');
  assert.equal(C.dataset('nope'), null);
  assert.equal(C.dataset('__proto__'), null, 'no dataset from the prototype');
});

test('Problems CSVs contain aggregate results and keep zeroes', () => {
  assert.equal(C.rowLine(C.dataset('email-recovery'), {
    userId: 'recipient', username: 'name', paused: true, queued: 2, retrying: 1,
    failed: 0, attempts: 2, failures: [], nextAttemptAt: new Date('2026-11-30T00:00:00Z'),
    subject: 'private', html: 'private',
  }), 'recipient,name,yes,2,1,0,2,,,,,\r\n');
  assert.equal(C.rowLine(C.dataset('activity-notification-recovery'), {
    intentId: 'intent', activityId: 'activity', boardId: 'board', cardId: 'card',
    createdAt: new Date('2026-11-29T00:08:00Z'), status: 'pending', paused: false,
    privateContent: 'private payload', recipients: ['private address'],
  }), 'intent,activity,board,card,2026-11-29T00:08:00.000Z,pending,no\r\n');
  assert.equal(C.rowLine(C.dataset('history-integrity'), {
    at: new Date('2026-11-29T00:08:00Z'), checked: 31922, checksumMismatches: 0,
    concurrentForks: 35, failures: 35, reported: 0, detail: 'sensitive detail',
  }), '2026-11-29T00:08:00.000Z,31922,0,35,35,0\r\n');
  assert.equal(C.rowLine(C.dataset('problems-summary'), {
    section: 'problems', id: 'broken-cards', count: 57, severity: 'warning', detail: 'sensitive detail',
  }), 'problems,broken-cards,57,warning\r\n');
  assert.equal(C.rowLine(C.dataset('problems-speed'), {
    _id: 'warning', groups: 2, events: 10, ip: 'example',
  }), 'warning,2,10\r\n');
  assert.equal(C.rowLine(C.dataset('sync-run-reports'), {
    _id: 'run', boardId: 'board', listId: 'list', startedAt: new Date('2026-11-29T00:08:00Z'),
    status: 'completed', created: 1, updated: 0, archived: 0, timeEntriesUpdated: 2,
    coverage: { secret: 'sensitive detail' },
  }), 'run,board,list,2026-11-29T00:08:00.000Z,,completed,1,0,0,2\r\n');
  assert.equal(C.rowLine(C.dataset('recovery-events'), {
    _id: 'event', type: 'import-warnings', db: 'wekan', severity: 'warning', source: 'import:openproject',
    done: false, deletedData: false, boardIds: ['board-one', 'board-two'],
    detail: 'sensitive detail', username: 'person', ipv4: '192.0.2.1',
  }), 'event,,import-warnings,wekan,warning,import:openproject,no,no,board-one board-two\r\n');
  const broken = C.dataset('broken-cards');
  assert.deepEqual(broken.query, require('../models/lib/brokenCardsRepair').brokenCardsSelector());
  assert.equal(C.rowLine(broken, { _id: 'card', title: 'Missing board', type: 'cardType-card',
    listId: 'list', description: 'private card body' }), 'card,Missing board,,list,,cardType-card,\r\n');
  assert.equal(C.rowLine(C.dataset('cards'), { _id: 'card', title: 'Card', members: ['one', 'two'] }),
    'card,Card,,,,one two,\r\n');
  assert.equal(C.rowLine(C.dataset('files'), { _id: 'file', name: 'hello%20world.txt', size: 0, meta: { cardId: 'card' } }),
    'file,hello world.txt,0,,,card\r\n');
  assert.equal(C.rowLine(C.dataset('rules'), { _id: 'rule', title: 'Rule', boardId: 'board', actionId: 'act', extraActionIds: ['act2'] }),
    'rule,Rule,board,,act act2\r\n');
  assert.equal(C.rowLine(C.dataset('impersonation'), { _id: 'event', adminId: 'admin', userId: 'user',
    reason: 'emergency', note: 'private note' }), 'event,,admin,user,,,emergency\r\n');
  assert.equal(C.rowLine(C.dataset('webhooks'), { _id: 'hook', boardId: '_global', activities: ['createCard'],
    url: 'private URL', token: 'private token' }), 'hook,,_global,,outgoing-webhooks,yes,createCard,\r\n');
  assert.equal(C.rowLine(C.dataset('offices'), {
    address: '2001:db8::1', ipv6: '2001:db8::1', locationLabel: 'Test City', location: { country: 'FI' },
    count: 3, users: { entries: { recorded: { value: 'private username' } }, overflow: 2 },
  }), '2001:db8::1,,2001:db8::1,Test City,FI,1,2,3,,\r\n');
  assert.equal(C.rowLine(C.dataset('password-length'), { _id: 'short', accounts: 2, logins: 3,
    username: 'private username', ipv4: '192.0.2.1' }), 'short,2,3,,\r\n');
  assert.equal(C.rowLine(C.dataset('data-health'), { at: new Date(0), durationMs: 12,
    id: 'check-id', count: 0, examples: ['private example'] }), '1970-01-01T00:00:00.000Z,12,check-id,0\r\n');
  assert.equal(C.rowLine(C.dataset('login-refusals'), { reason: 'bad-password', count: 2,
    firstAt: new Date(0), at: new Date(1000), username: 'private username', ip: '192.0.2.1' }),
  'bad-password,2,1970-01-01T00:00:00.000Z,1970-01-01T00:00:01.000Z\r\n');
  assert.equal(C.rowLine(C.dataset('backup-runs'), { _id: 'run', startedAt: new Date(1), status: 'running',
    storage: 'filesystem', error: 'private error', file: 'private file' }),
  'run,1970-01-01T00:00:00.001Z,,,,filesystem,failed,,\r\n');
  assert.equal(C.rowLine(C.dataset('api-usage-details'), {
    username: '=formula', api: 'GET /api/t', count: 2, ip: '203.0.113.2', locationLabel: 'Example',
  }), "'=formula,GET /api/t,2,,,203.0.113.2,Example,,\r\n");
  assert.equal(C.rowLine(C.dataset('api-usage'), { _id: 'GET /api/boards/:boardId/lists',
    calls: 2, firstAt: new Date(0), at: new Date(1000), ip: '192.0.2.1' }),
  'GET /api/boards/:boardId/lists,2,1970-01-01T00:00:00.000Z,1970-01-01T00:00:01.000Z\r\n');
  assert.equal(C.rowLine(C.dataset('speed-events'), {
    _id: { kind: 'SlowRequest', category: 'slow-http', severity: 'low' }, groups: 1, events: 5,
    detail: 'private detail',
  }), 'SlowRequest,slow-http,low,1,5,,\r\n');
  for (const stream of ['tests', 'cpu', 'ram', 'disk', 'database', 'integrity', 'mail']) {
    const spec = C.dataset(`${stream}-events`);
    assert.equal(spec.stream, stream);
    assert.equal(spec.groupByKind, true);
    assert.equal(C.headerLine(spec), 'kind,category,severity,groups,events,first at,last at\r\n');
  }
  assert.equal(C.dataset('problems-users'), null);
});

test('File status audit CSV contains coverage and finding counts without paths', () => {
  const report = { id: 'scan', state: 'partial', mode: 'all', filesystemScanned: false,
    counts: { records: 0 }, totals: { 'missing-versions': 1 },
    findings: [{ path: 'private path' }], roots: [{ path: 'private root' }] };
  const rows = C.fileStatusCsvRows(report).map(row => C.rowLine(C.dataset('file-status-audit'), row));
  assert.deepEqual(rows, [
    'scan,,,all,partial,,no,scan,,\r\n',
    'scan,,,all,partial,,no,coverage,records,0\r\n',
    'scan,,,all,partial,,no,finding,missing-versions,1\r\n',
  ]);
  assert.deepEqual(C.fileStatusCsvRows(null), []);
});

test('Instrumentation CSV includes connection and operation counters', () => {
  const spec = C.dataset('instrumentation');
  const [connections, operation] = C.instrumentationCsvRows({
    startedAt: 0, asOf: 1000, connections: { opened: 1, closed: 0, active: 1 },
    operations: [{ kind: 'Method', name: 'example', calls: 1, completed: 0, errors: 0, lastAt: 0 }],
  });
  const times = '1970-01-01T00:00:00.000Z,1970-01-01T00:00:01.000Z,';
  assert.equal(C.rowLine(spec, connections), times + 'DDP,,,,,,,,1,0,1\r\n');
  assert.equal(C.rowLine(spec, operation), times + 'Method,example,1,0,0,,,1970-01-01T00:00:00.000Z,,,\r\n');
});

test('board-roles: one row per ACTIVE member, with the role and the username', () => {
  const board = { _id: 'b1', title: 'Plan', members: [
    { userId: 'u1', isActive: true, isAdmin: true }, { userId: 'u2', isActive: true, isCommentOnly: true },
    { userId: 'u3', isActive: false, isAdmin: true },
  ] };
  const roleOf = m => (m.isAdmin ? 'board-admin' : m.isCommentOnly ? 'comment-only' : 'normal');
  const rows = C.memberRows(board, new Map([['u1', 'ann'], ['u2', 'bob']]), roleOf);
  assert.deepEqual(rows.map(r => [r.username, r.role]), [['ann', 'board-admin'], ['bob', 'comment-only']]);
});

// No secret can reach a file: each dataset reads only the fields it names, and
// none of them is a secret.
test('negative: no dataset reads or writes a password, token, two-factor secret or key', () => {
  for (const [name, spec] of Object.entries(C.DATASETS)) {
    for (const field of Object.keys(spec.fields || {})) {
      assert.doesNotMatch(field, /services|password|token|secret|hash|key|passkey|sqrl|2fa|twoFactor/i, `${name}: ${field}`);
    }
    for (const [header] of spec.columns) {
      assert.doesNotMatch(header, /password|token|secret|hash|api key/i, `${name}: ${header}`);
    }
  }
});

test('the route: a site administrator only, every download audited, the rows streamed', () => {
  const route = read('server/routes/adminCsvExport.js');
  assert.match(route, /WebApp\.handlers\.get\('\/api\/admin\/export\/:file'/);
  assert.match(route, /if \(!user \|\| !isSiteAdmin\(user\)\) \{/);
  assert.match(route, /recordAdminRouteAction\(user, 'exportAdminCsv', \[match\[1\]\], ip, new Error\('not-authorized'\)\)/, 'a refused one too');
  assert.match(route, /await recordAdminRouteAction\(user, 'exportAdminCsv', \[match\[1\]\], ip\);/);
  assert.match(route, /\{ projection: spec\.fields, sort: spec\.sort \}/, 'only the named fields leave the database');
  assert.match(route, /\.limit\(MAX_ROWS\)/);
  assert.match(route, /for await \(const doc of cursor\)/);
  assert.ok(route.indexOf('isSiteAdmin(user)') < route.indexOf("res.setHeader('Content-Type', 'text/csv"), 'checked before anything is sent');
  assert.match(read('server/imports.js'), /import '\/server\/routes\/adminCsvExport';/);
});

test('the pages offer the downloads, and the person sees their own login history', () => {
  assert.match(read('client/components/settings/tablePage.jade'), /each csvLinks\s+a\.js-table-page-csv/);
  assert.match(read('client/components/settings/peopleBody.js'), /name: 'people', labelKey: 'export-csv'/);
  const problems = read('client/components/settings/adminProblems.js');
  assert.match(problems, /name: 'boards', labelKey: 'export-csv'/);
  assert.match(problems, /t\.stream === 'security' \? adminCsvLinks\(\[\s*\{ name: 'security'[\s\S]*?name: 'security-events'/);
  assert.match(read('client/components/settings/adminAuditLog.js'), /const name = Template\.instance\(\)\.tab\.get\(\) === 'access' \? 'data-access' : 'audit';/);
  const offices = read('server/methods/loginOffices.js');
  const mine = offices.slice(offices.indexOf('async getMyLoginHistory()'));
  assert.match(mine, /Meteor\.users\.findOneAsync\(this\.userId,/, 'only one\'s own account');
  assert.match(offices, /async getMyLoginHistory\(\) \{/, 'it takes no user id: nobody asks for somebody else\'s');
  assert.match(read('client/components/users/userHeader.jade'), /each myLoginHistory/);
});

test('admin CSV links contain no credentials and downloads use only the bearer header', async () => {
  const client = read('client/lib/adminCsvLinks.js').replace(/^import .*$/gm, '').replace('export function', 'function');
  let click, request, alert;
  const links = new Function('document', 'Accounts', 'fetch', 'window', 'TAPi18n', client + '\nreturn adminCsvLinks;')(
    { addEventListener(name, fn) { click = fn; } },
    { _storedLoginToken: () => 'session' },
    async (url, options) => { request = { url, options }; return { ok: false }; },
    { alert(message) { alert = message; } }, { __: key => key },
  );
  const [{ url }] = links([{ name: 'people' }]);
  assert.equal(url, '/api/admin/export/people.csv');
  const link = { getAttribute: () => url, hasAttribute: () => false, setAttribute() {}, removeAttribute() {} };
  await click({ target: { closest: () => link }, preventDefault() {} });
  assert.equal(alert, 'monitoring-export-failed');
  assert.equal(request.url, url);
  assert.equal(request.options.headers.Authorization, 'Bearer session');
  assert.equal(request.options.redirect, 'error');
  const route = read('server/routes/adminCsvExport.js');
  const token = new Function('req', route.match(/const token = .*;/)[0] + ' return token;');
  assert.equal(token({ query: { authToken: 'session' }, headers: {} }), undefined);
  assert.equal(token({ headers: { authorization: 'Bearer session' } }), 'session');
});
