'use strict';

// The attachment files of a Jira, Nextcloud Deck, OpenProject, Asana or GitLab
// import (models/lib/importAttachmentAuth.js): each service's documented
// download, with the sign-in the import page asks for - sent only to the
// address the member typed, never stored, never logged.
// Run: node tests/importAttachmentAuth.test.cjs

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  ATTACHMENT_AUTH_SOURCES, attachmentAuthFields, isAttachmentAuthShape, attachmentSignIn, attachmentRequest,
} = require('../models/lib/importAttachmentAuth.js');

const ROOT = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
let passed = 0;
const test = (name, fn) => { fn(); passed += 1; console.log(`ok - ${name}`); };
const basic = (u, p) => `Basic ${Buffer.from(`${u}:${p}`).toString('base64')}`;

const JIRA = { url: 'https://acme.atlassian.net', username: 'me@acme.test', token: 'jira-token' };

test('the supported services and what each asks for; Zenkit publishes no download', () => {
  assert.deepEqual(ATTACHMENT_AUTH_SOURCES, ['jira', 'deck', 'openproject', 'asana', 'gitlab', 'linearapi', 'vikunjaapi', 'redmineapi', 'taiga', 'fizzyapi', 'basecamp', 'slack']);
  assert.deepEqual(attachmentAuthFields('slack'), { url: false, username: false }, 'Slack: a token, on its fixed file host');
  assert.deepEqual(attachmentAuthFields('jira'), { url: true, username: true });
  assert.deepEqual(attachmentAuthFields('deck'), { url: true, username: true });
  assert.deepEqual(attachmentAuthFields('openproject'), { url: true, username: false });
  assert.deepEqual(attachmentAuthFields('asana'), { url: false, username: false });
  assert.deepEqual(attachmentAuthFields('gitlab'), { url: true, username: false });
  assert.equal(attachmentAuthFields('zenkit'), null);
  assert.equal(attachmentAuthFields('trello'), null);
});

test('each service signs in the way its API documents', () => {
  assert.deepEqual(attachmentSignIn('jira', JIRA).headers, { Authorization: basic('me@acme.test', 'jira-token') });
  assert.deepEqual(attachmentSignIn('deck', { url: 'https://cloud.example.test/nc/', username: 'ann', token: 'app-pw' }),
    { origin: 'https://cloud.example.test', base: 'https://cloud.example.test/nc',
      headers: { Authorization: basic('ann', 'app-pw'), 'OCS-APIRequest': 'true' } });
  assert.deepEqual(attachmentSignIn('openproject', { url: 'https://op.example.test', token: 'k' }).headers,
    { Authorization: basic('apikey', 'k') });
  assert.deepEqual(attachmentSignIn('asana', { token: 'pat' }),
    { origin: 'https://app.asana.com', base: 'https://app.asana.com', headers: { Authorization: 'Bearer pat' } });
  assert.deepEqual(attachmentSignIn('gitlab', { url: 'https://gitlab.example.test', token: 'glpat' }).headers,
    { Authorization: 'Bearer glpat' });
});

test('Vikunja builds the file URL from numeric IDs only', () => {
  const auth = { url: 'https://example.test/tasks', token: 'test-token' };
  const att = { taskId: '4', vikunjaId: '8', url: 'https://elsewhere.test' };
  assert.deepEqual(attachmentRequest('vikunjaapi', att, auth), {
    url: 'https://example.test/tasks/api/v1/tasks/4/attachments/8',
    headers: { Authorization: 'Bearer test-token' }, maxRedirects: 0,
  });
  assert.ok(attachmentRequest('vikunjaapi', { ...att, taskId: '../1' }, auth).lost);
});

test('Redmine sends its API key only to its configured origin and never follows redirects', () => {
  const auth = { url: 'https://redmine.example/tracker', token: 'redmine-key' };
  const url = auth.url + '/attachments/download/3/report.txt';
  assert.deepEqual(attachmentRequest('redmineapi', { url }, auth),
    { url, headers: { 'X-Redmine-API-Key': auth.token }, maxRedirects: 0 });
  assert.match(attachmentRequest('redmineapi', { url: 'https://other.example/report.txt' }, auth).lost, /configured Redmine origin/);
  assert.match(attachmentRequest('redmineapi', { url }, null).lost, /API key/);
});

require('node:test').test('Redmine downloads authenticated attachment bytes through the guarded request', async () => {
  const source = read('models/lib/importAttachmentDownload.js')
    .replace(/^import .*$/gm, '')
    .replace(/^export /gm, '');
  const origin = 'https://redmine.example';
  const url = origin + '/tracker/attachments/download/3/report.txt';
  const bytes = Buffer.from([0, 10, 255, 32]);
  const validated = [];
  const requests = [];
  const validateAttachmentUrl = async address => {
    validated.push(address);
    return { valid: true };
  };
  const fetchSafe = async (address, options) => {
    requests.push({ address, options });
    return new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream; charset=binary' } });
  };
  const requireImportDependency = id => {
    if (id === '/server/lib/ssrfGuard') return { fetchSafe };
    assert.equal(id, './importAttachmentAuth');
    return { attachmentRequest };
  };
  const download = new Function('require', 'validateAttachmentUrl',
    `${source}\nreturn downloadImportAttachment;`)(requireImportDependency, validateAttachmentUrl);
  const result = await download('redmineapi', { name: 'report.txt', url }, { url: origin, token: 'test-key' });

  assert.deepEqual(validated, [url]);
  assert.deepEqual(requests, [{
    address: url, options: { maxRedirects: 0, headers: { 'X-Redmine-API-Key': 'test-key' } },
  }]);
  assert.deepEqual(result, { buffer: bytes, type: 'application/octet-stream' });
});

require('node:test').test('Taiga embedded files respect the attachment upload limit', async () => {
  const source = read('models/lib/importAttachmentDownload.js')
    .replace(/^import .*$/gm, '')
    .replace(/^export /gm, '');
  let limit = 5;
  const requireImportDependency = id => {
    assert.equal(id, '/server/lib/importAttachmentStream');
    return { importAttachmentLimit: async () => limit };
  };
  const download = new Function('require', `${source}\nreturn downloadImportAttachment;`)(requireImportDependency);
  const attachment = { file: 'SGVsbG8=' };
  assert.deepEqual(await download('taiga', attachment), { buffer: Buffer.from('Hello'), type: null });
  limit = 4;
  assert.match((await download('taiga', attachment)).lost, /upload limit/);
});

test('Linear authorizes only downloads from its exact upload origin', () => {
  const url = 'https://uploads.linear.app/team/file/report.txt';
  const auth = { token: 'linear-key' };
  assert.deepEqual(attachmentRequest('linearapi', { url }, auth),
    { url, headers: { Authorization: 'linear-key' } });
  assert.match(attachmentRequest('linearapi', { url }, {}).lost, /Linear API key/);
  assert.match(attachmentRequest('linearapi', { url: 'https://other.example/report.txt' }, auth).lost, /not a Linear upload/);
});

test('Jira: the content address, with the sign-in', () => {
  const r = attachmentRequest('jira', { name: 'a.png', url: 'https://acme.atlassian.net/rest/api/3/attachment/content/10003' }, JIRA);
  assert.deepEqual(r, { url: 'https://acme.atlassian.net/rest/api/3/attachment/content/10003',
    headers: { Authorization: basic('me@acme.test', 'jira-token') } });
});

test('Deck: v1.0 for files kept in Deck, v1.1 for Nextcloud Files', () => {
  const auth = { url: 'https://cloud.example.test/nc', username: 'ann', token: 'pw' };
  const att = type => ({ name: 'a', deck: { boardId: 1, stackId: 2, cardId: 3, id: 4, type } });
  assert.equal(attachmentRequest('deck', att('deck_file'), auth).url,
    'https://cloud.example.test/nc/index.php/apps/deck/api/v1.0/boards/1/stacks/2/cards/3/attachments/4');
  assert.equal(attachmentRequest('deck', att('file'), auth).url,
    'https://cloud.example.test/nc/index.php/apps/deck/api/v1.1/boards/1/stacks/2/cards/3/attachments/file/4');
  assert.equal(attachmentRequest('deck', att('file'), auth).headers['OCS-APIRequest'], 'true');
  // negative: an id that is not a number never becomes part of a path
  assert.match(attachmentRequest('deck', { name: 'a', deck: { boardId: 1, stackId: '../2', cardId: 3, id: 4 } }, auth).lost, /incomplete Deck ids/);
});

test('OpenProject: the download link is relative to the instance', () => {
  const r = attachmentRequest('openproject', { name: 'a', path: '/api/v3/attachments/1/content' }, { url: 'https://op.example.test', token: 'k' });
  assert.deepEqual(r, { url: 'https://op.example.test/api/v3/attachments/1/content', headers: { Authorization: basic('apikey', 'k') } });
  const auth = { url: 'https://op.example.test/tracker/', token: 'k' };
  const path = '/api/v3/attachments/1/content';
  const expected = { url: 'https://op.example.test/tracker' + path, headers: { Authorization: basic('apikey', 'k') } };
  assert.deepEqual(attachmentRequest('openproject', { path }, auth), expected);
  assert.deepEqual(attachmentRequest('openproject', { path: '/tracker' + path }, auth), expected);
  assert.deepEqual(attachmentRequest('openproject', { url: expected.url }, auth), expected);
  // negative: a protocol-relative "path" would name another host
  assert.match(attachmentRequest('openproject', { name: 'a', path: '//evil.example/x' }, { url: 'https://op.example.test', token: 'k' }).lost, /not a path/);
});

require('node:test').test('OpenProject attachment downloads use the configured install path', async () => {
  const source = read('models/lib/importAttachmentDownload.js')
    .replace(/^import .*$/gm, '').replace(/^export /gm, '');
  const auth = { url: 'https://op.example.test/tracker', token: 'k' };
  const path = '/api/v3/attachments/1/content';
  const address = auth.url + path;
  const bytes = Buffer.from([0, 10, 255]);
  const requireDependency = id => {
    if (id === './importAttachmentAuth') return { attachmentRequest };
    assert.equal(id, '/server/lib/apiImportRequest');
    return {
      operatorAllowedImportHost: url => url === address,
      apiImportRequest: async (url, options) => {
        assert.equal(url, address);
        assert.equal(options.binary, true);
        assert.equal(options.inspectBinaryRedirect, true);
        assert.deepEqual(options.headers, { Authorization: basic('apikey', 'k') });
        return { buffer: bytes, type: 'application/octet-stream' };
      },
    };
  };
  const download = new Function('require', source + '\nreturn downloadImportAttachment;')(requireDependency);
  assert.deepEqual(await download('openproject', { path }, auth), { buffer: bytes, type: 'application/octet-stream' });
});

test('Asana: the record first, then its short-lived download_url without the token', () => {
  const r = attachmentRequest('asana', { name: 'a', asanaGid: '5' }, { token: 'pat' });
  assert.deepEqual(r, { url: 'https://app.asana.com/api/1.0/attachments/5?opt_fields=download_url,name',
    headers: { Authorization: 'Bearer pat' }, then: 'asana' });
  const download = read('models/lib/importAttachmentDownload.js');
  assert.match(download, /const file = await fetchImportedAttachment\(downloadUrl\);/, 'the signed address gets no token');
  // Without a token, a download_url the export still holds is tried as it is.
  assert.deepEqual(attachmentRequest('asana', { name: 'a', asanaGid: '5', url: 'https://s3.example.test/x' }), { url: 'https://s3.example.test/x', headers: {} });
  assert.match(attachmentRequest('asana', { name: 'a', asanaGid: '5' }).lost, /Asana access token/);
});

test('GitLab: an upload of a private project through the API, with the token', () => {
  const auth = { url: 'https://gitlab.example.test', token: 'glpat' };
  const secret = '0123456789abcdef0123456789abcdef';
  assert.deepEqual(attachmentRequest('gitlab', { name: 'l.txt', url: `https://gitlab.example.test/grp/sub/proj/uploads/${secret}/l.txt` }, auth),
    { url: `https://gitlab.example.test/api/v4/projects/grp%2Fsub%2Fproj/uploads/${secret}/l.txt`, headers: { Authorization: 'Bearer glpat' } });
  assert.equal(attachmentRequest('gitlab', { name: 'l', url: `https://gitlab.example.test/-/project/42/uploads/${secret}/l.txt` }, auth).url,
    `https://gitlab.example.test/api/v4/projects/42/uploads/${secret}/l.txt`);
  // Without a token a public project's upload downloads as before.
  assert.deepEqual(attachmentRequest('gitlab', { name: 'l', url: `https://gitlab.com/a/b/uploads/${secret}/l.txt` }),
    { url: `https://gitlab.com/a/b/uploads/${secret}/l.txt`, headers: {} });
});

test('negative: the sign-in goes ONLY to the address the member typed', () => {
  // An export file names whatever URL it likes.
  assert.deepEqual(attachmentRequest('jira', { name: 'x', url: 'https://attacker.example/steal' }, JIRA),
    { url: 'https://attacker.example/steal', headers: {} });
  assert.deepEqual(attachmentRequest('jira', { name: 'x', url: 'https://acme.atlassian.net.attacker.example/x' }, JIRA).headers, {});
  assert.deepEqual(attachmentRequest('jira', { name: 'x', url: 'http://acme.atlassian.net/x' }, JIRA).headers, {}, 'not over another scheme');
  const gitlab = { url: 'https://gitlab.example.test', token: 'glpat' };
  const secret = '0123456789abcdef0123456789abcdef';
  assert.deepEqual(attachmentRequest('gitlab', { name: 'l', url: `https://gitlab.com/a/b/uploads/${secret}/l.txt` }, gitlab).headers, {});
  // An Asana gid that is not a number never reaches the address.
  assert.match(attachmentRequest('asana', { name: 'a', asanaGid: '5/../../x' }, { token: 'pat' }).lost, /Asana access token/);
  // and a redirect elsewhere drops Authorization (Jira's media store is one).
  const guard = read('server/lib/ssrfGuard.js');
  assert.match(guard, /if \(nextOrigin !== origin \|\| options\.stripRedirectCredentials === true\) \{[\s\S]{0,600}\/\^\(authorization\|cookie\|proxy-authorization\)\$\/i/);
  // Every header the services use is Authorization - or OCS-APIRequest, which is not a secret.
  const src = read('models/lib/importAttachmentAuth.js');
  assert.doesNotMatch(src, /PRIVATE-TOKEN|Zenkit-API-Key|X-Api-Key/i);
});

test('negative: incomplete or malformed sign-ins are no sign-in', () => {
  assert.equal(attachmentSignIn('jira', { url: 'https://acme.atlassian.net', token: 't' }), null, 'Jira needs the email');
  assert.equal(attachmentSignIn('jira', { url: 'https://u:p@acme.atlassian.net', username: 'a', token: 't' }), null);
  assert.equal(attachmentSignIn('openproject', { url: 'ftp://op.example.test', token: 't' }), null);
  assert.equal(attachmentSignIn('openproject', { url: 'https://op.example.test', token: '  ' }), null);
  assert.equal(attachmentSignIn('zenkit', { token: 't' }), null);
  assert.match(attachmentRequest('jira', { name: 'x', url: 'https://acme.atlassian.net/rest/api/3/attachment/content/1' }).lost, /Jira address and a token on the import page: an email and API token on Cloud/);
  assert.match(attachmentRequest('openproject', { name: 'a', path: '/api/v3/attachments/1/content' }).lost, /sign-in on the import page/);
  assert.equal(isAttachmentAuthShape(undefined), true);
  assert.equal(isAttachmentAuthShape({ url: 'a', username: 'b', token: 'c' }), true);
  assert.equal(isAttachmentAuthShape({ token: 'c', extra: 'x' }), false);
  assert.equal(isAttachmentAuthShape({ token: 5 }), false);
  assert.equal(isAttachmentAuthShape({ token: 'x'.repeat(2049) }), false);
  assert.equal(isAttachmentAuthShape(['x']), false);
});

test('never stored, never logged: held beside the creators, checked by the method', () => {
  for (const file of ['models/kanboardCreator.js', 'models/jiraCreator.js']) {
    const src = read(file);
    assert.match(src, /const attachmentAuth = new WeakMap\(\);/, file);
    assert.match(src, /if \(data && data\.attachmentAuth\) attachmentAuth\.set\(this, data\.attachmentAuth\);/, file);
    // negative: never a field of the creator, which the import run reads
    assert.doesNotMatch(src, /this\.attachmentAuth\s*=/, file);
  }
  const method = read('models/import.js');
  assert.match(method, /check\(data\.attachmentAuth, Match\.Maybe\(Match\.Where\(isAttachmentAuthShape\)\)\);/);
  // the check is before the first await (audit-argument-checks)
  assert.ok(method.indexOf('check(data.attachmentAuth') < method.indexOf('await assertImportEnabled()'));
  // The REST import takes it too, checked the same way.
  assert.match(read('server/models/boards.js'), /if \(!isAttachmentAuthShape\(body\.attachmentAuth\)\) \{[\s\S]{0,200}additionalData\.attachmentAuth = body\.attachmentAuth;/);
  // No log line anywhere on the path names the sign-in or the request headers.
  for (const file of ['models/lib/importAttachmentAuth.js', 'models/lib/importAttachmentDownload.js',
    'models/kanboardCreator.js', 'models/jiraCreator.js', 'models/import.js']) {
    for (const line of read(file).split('\n').filter(l => /console\.|securityLog|record\(/.test(l))) {
      assert.doesNotMatch(line, /attachmentAuth|headers|token|signIn/i, `${file}: ${line.trim()}`);
    }
  }
  // The page empties the token field and forgets the sign-in after one call.
  const page = read('client/components/import/import.js');
  assert.match(page, /field\('\.js-import-attachment-token'\)\.value = '';/);
  const takeAuth = page.match(/function attachmentAuthData\(importTpl\) \{[\s\S]*?\n\}/)[0];
  assert.match(takeAuth, /importTpl\.attachmentAuth = null;\n  importTpl\.apiImportProject = null;\n  importTpl\.rememberSyncCredential = false;\n  return auth \? \{ attachmentAuth: auth,/);
  assert.doesNotMatch(page, /Session\.set\([^)]*attachment[A-Za-z]*Auth/i, 'not in the Session, which survives a hot code push');
  const jade = read('client/components/import/import.jade');
  assert.match(jade, /input\.js-import-attachment-token\(id='import-attachment-token' type='password' autocomplete='new-password'/);
});

test('the selection: attachments left out are not downloaded', () => {
  assert.match(read('models/kanboardCreator.js'), /if \(!Meteor\.isServer \|\| !this\.wantsAttachments \|\|/);
  const { pruneImportDocument } = require('../models/lib/importParts.js');
  const doc = { issues: [{ fields: { attachment: [{ content: 'https://x/1' }], summary: 's' } }] };
  pruneImportDocument(doc, ['comments']);
  assert.equal(doc.issues[0].fields.attachment, undefined);
  const kept = { issues: [{ fields: { attachment: [{ content: 'https://x/1' }] } }] };
  pruneImportDocument(kept, ['attachments']);
  assert.equal(kept.issues[0].fields.attachment.length, 1);
});

test('Slack: a message file is fetched from files.slack.com with the token, and not without one', () => {
  const url = 'https://files.slack.com/files-pri/T1-F1/download/plan.pdf';
  assert.deepEqual(attachmentRequest('slack', { name: 'plan.pdf', url }, { token: 'xoxp-1' }),
    { url, headers: { Authorization: 'Bearer xoxp-1' } });
  // Negative: no token - Slack would answer with its sign-in page, which is no file.
  assert.match(attachmentRequest('slack', { name: 'plan.pdf', url }, {}).lost, /give a Slack token with the files:read scope/);
  // Negative: a link elsewhere gets no token, and is not fetched as a Slack file.
  assert.match(attachmentRequest('slack', { name: 'x', url: 'https://evil.example/files.slack.com/x' }, { token: 'xoxp-1' }).lost, /not a Slack file address/);
  assert.match(attachmentRequest('slack', { name: 'x', url: 'http://files.slack.com/x' }, { token: 'xoxp-1' }).lost, /not a Slack file address/);
});

test('the Slack import puts a message\'s files on the channel card, and counts the ones with no address', async () => {
  const chat = await import('../models/lib/chatExportFormats.js');
  const board = chat.parseSlackExport({ users: [{ id: 'U1', name: 'ann' }], channels: [{ id: 'C1', name: 'general' }], messages: { general: [
    { type: 'message', user: 'U1', ts: '1.1', text: 'See', files: [
      { name: 'plan.pdf', url_private: 'https://files.slack.com/files-pri/T1-F1/plan.pdf', url_private_download: 'https://files.slack.com/files-pri/T1-F1/download/plan.pdf' },
      { name: 'gone.png', mode: 'tombstone' },
      { name: 'old.png', mode: 'hidden_by_limit', url_private: 'https://files.slack.com/files-pri/T1-F2/old.png' }] }] } });
  assert.deepEqual(board.tasks[0].attachments, [{ name: 'plan.pdf', url: 'https://files.slack.com/files-pri/T1-F1/download/plan.pdf' }]);
  assert.ok(board.unsupported.some(u => /2 file\(s\)/.test(u.reason)));
});

console.log(`# ${passed} passed`);

test('Basecamp attachment authorization is restricted to the configured account and official download hosts', () => {
  const url = 'https://storage.3.basecamp.com/77/blobs/opaque-blob/download/file%20name.txt';
  const auth = { account: '77', token: 'test-token' };
  const expected = { url, headers: { Authorization: 'Bearer test-token', 'User-Agent': 'WeKan (https://wekan.fi)' }, then: 'basecamp' };
  assert.deepEqual(attachmentRequest('basecamp', { url }, auth), expected);
  assert.deepEqual(attachmentRequest('basecamp', { url }, { url: 'https://3.basecampapi.com/77', token: 'test-token' }), expected);
  for (const invalid of [
    url.replace('/77/', '/78/'), url.replace('storage.3.basecamp.com', 'other.example'),
    url.replace('/blobs/opaque-blob/download/file%20name.txt', '/projects.json'),
    url.replace('https://', 'http://'), url.replace('https://', 'https://user:pass@'),
    url.replace('file%20name.txt', 'hidden%2Ffile.txt'), url + '#unexpected',
  ]) assert.match(attachmentRequest('basecamp', { url: invalid }, auth).lost, /invalid Basecamp/);
  assert.match(attachmentRequest('basecamp', { url }, { ...auth, url: 'https://3.basecampapi.com/78' }).lost, /account address/);
});

test('Basecamp verifies the downloaded size and requests credential stripping on every redirect', async () => {
  const source = read('models/lib/importAttachmentDownload.js').replace(/^import .*$/gm, '').replace(/^export /gm, '');
  const url = 'https://3.basecampapi.com/77/blobs/opaque-blob/download/file.txt';
  const bytes = Buffer.from('Basecamp attachment');
  const requests = [];
  const deps = id => id === './importAttachmentAuth' ? { attachmentRequest } : {
    fetchSafe: async (target, options) => {
      requests.push({ target, options });
      return new Response(bytes);
    },
  };
  const download = new Function('require', 'validateAttachmentUrl', `${source}\nreturn downloadImportAttachment;`)(
    deps, async () => ({ valid: true }),
  );
  const auth = { account: '77', token: 'test-token' };
  assert.deepEqual((await download('basecamp', { url, size: bytes.length }, auth)).buffer, bytes);
  assert.match((await download('basecamp', { url, size: bytes.length + 1 }, auth)).lost, /failed validation/);
  assert.equal(requests[0].target, url);
  assert.equal(requests[0].options.stripRedirectCredentials, true);
  assert.equal(requests[0].options.headers.Authorization, 'Bearer test-token');
});

test('Fizzy authenticates the blob request and strips credentials on public redirects', async () => {
  const source = read('models/lib/importAttachmentDownload.js').replace(/^import .*$/gm, '').replace(/^export /gm, '');
  const api = 'https://fizzy.example.test';
  const path = '/42/rails/active_storage/blobs/redirect/SignedBlob/notes.txt';
  const bytes = Buffer.from('Fizzy attachment');
  const requests = [];
  const deps = id => {
    if (id === './importAttachmentAuth') return { attachmentRequest };
    if (id === '/server/lib/apiImportRequest') return { operatorAllowedImportHost: () => false };
    return {
      fetchSafe: async (target, options) => {
        requests.push({ target, options });
        return new Response(bytes);
      },
    };
  };
  const download = new Function('require', 'validateAttachmentUrl', `${source}\nreturn downloadImportAttachment;`)(
    deps, async () => ({ valid: true }),
  );
  const auth = { url: api + '/42', token: 'test-token' };
  assert.deepEqual((await download('fizzyapi', { path }, auth)).buffer, bytes);
  assert.equal(requests[0].target, api + path);
  assert.equal(requests[0].options.headers.Authorization, 'Bearer test-token');
  assert.equal(requests[0].options.stripRedirectCredentials, true);
  assert.match((await download('fizzyapi', { path: 'https://other.example' + path }, auth)).lost,
    /invalid Fizzy attachment reference/);
  assert.equal(requests.length, 1);
});

test('the guarded downloader strips credential headers even on same-origin redirects when requested', async () => {
  const source = read('server/lib/ssrfGuard.js');
  const start = source.indexOf('async function fetchWithinDeadline(');
  const end = source.indexOf('\n}', start) + 2;
  const requests = [];
  const context = {
    URL,
    validateAndResolve: async address => ({ parsed: new URL(address), resolvedIp: '192.0.2.1' }),
    requestOnce: async (url, ip, options) => {
      requests.push({ url: url.href, ip, headers: options.headers });
      return requests.length === 1
        ? { statusCode: 302, headers: { location: '/signed-download' }, destroy() {} }
        : { statusCode: 200 };
    },
    readResponse: response => response.statusCode,
  };
  const fetchWithinDeadline = require('node:vm').runInNewContext(source.slice(start, end) + '\nfetchWithinDeadline', context);
  assert.equal(await fetchWithinDeadline('https://storage.3.basecamp.com/first', {
    maxRedirects: 1, stripRedirectCredentials: true,
    headers: { Authorization: 'test-token', Cookie: 'cookie', 'User-Agent': 'WeKan' },
  }, null), 200);
  assert.equal(requests[1].url, 'https://storage.3.basecamp.com/signed-download');
  assert.equal(requests[1].headers.Authorization, undefined);
  assert.equal(requests[1].headers.Cookie, undefined);
  assert.equal(requests[1].headers['User-Agent'], 'WeKan');
});
