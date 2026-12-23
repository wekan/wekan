'use strict';

// The files of a Jira, Nextcloud Deck, OpenProject, Asana or GitLab import.
// Each export names its attachments but does not carry them; each service
// documents where a file is downloaded, behind the same sign-in as its API:
//
//   Jira         fields.attachment[].content - /rest/api/3/attachment/content/<id>,
//                which answers with a redirect to the file; Basic EMAIL:API-TOKEN
//                on Cloud, Basic USERNAME:PASSWORD on Server and Data Center, or,
//                with no username, Bearer PERSONAL-ACCESS-TOKEN (Data Center 8.14+)
//                - /secure/attachment/<id>/<name> there
//   Deck         GET /index.php/apps/deck/api/v1.0|v1.1/boards/<board>/stacks/<stack>
//                /cards/<card>/attachments/<id> (v1.1 uses /attachments/file/<id> for the
//                Nextcloud Files ones of Deck 1.3+); Basic USER:APP-PASSWORD,
//                with OCS-APIRequest: true
//   OpenProject  _links.downloadLocation.href - /api/v3/attachments/<id>/content,
//                relative to the instance; Basic apikey:API-KEY
//   Asana        GET https://app.asana.com/api/1.0/attachments/<gid>?opt_fields=download_url
//                gives a download_url valid for two minutes, signed, so it is
//                fetched without the token; Bearer PERSONAL-ACCESS-TOKEN
//   GitLab       GET /api/v4/projects/<id>/uploads/<secret>/<file> (GitLab 17.4+)
//                for an /uploads/ link of a private project; Bearer TOKEN
//   Vikunja      GET /api/v1/tasks/<task>/attachments/<id>; Bearer TOKEN
//   Redmine      issue attachments[].content_url; X-Redmine-API-Key
//   Slack        a message file's url_private(_download), on files.slack.com;
//                Bearer TOKEN with the files:read scope. Without one Slack
//                answers with its sign-in page, so no token, no download.
//
// The import page asks for the address and the sign-in once per import. They
// go with that import only - never stored, never logged - and are sent ONLY to
// the address the member typed: an export file names any URL it likes, and a
// file that pointed an attachment at another host must not receive the
// sign-in. The download itself is fetchImportedAttachment, the SSRF guard
// that validates every hop and drops Authorization on a cross-origin redirect
// (Jira's redirect to its media store is one).
//
// Zenkit is not here: it publishes no way to download a file.
//
// Pure, no Meteor: tests/importAttachmentAuth.test.cjs.

const SOURCES = {
  // The username is optional on Server and Data Center: without one the
  // token is a personal access token, which Jira takes only as Bearer.
  // Cloud (*.atlassian.net) still needs the email.
  jira: { url: true, username: true, usernameOptional: true },
  deck: { url: true, username: true },
  openproject: { url: true, username: false },
  asana: { url: false, username: false, origin: 'https://app.asana.com' },
  gitlab: { url: true, username: false },
  linearapi: { url: false, username: false, origin: 'https://uploads.linear.app' },
  vikunjaapi: { url: true, username: false },
  redmineapi: { url: true, username: false },
  taiga: { url: true, username: false },
  fizzyapi: { url: true, username: false },
  basecamp: { url: true, username: false },
  slack: { url: false, username: false, origin: 'https://files.slack.com' },
};

const MAX_FIELD = 2048;
const FIELDS = ['url', 'username', 'token', 'account'];

// The shape the import method accepts: optional credential strings only.
function isAttachmentAuthShape(value) {
  if (value === undefined || value === null) return true;
  if (typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.keys(value).every(key => FIELDS.includes(key)
    && typeof value[key] === 'string' && value[key].length <= MAX_FIELD);
}

function originOf(url) {
  try {
    const parsed = new URL(String(url).trim());
    if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch (e) {
    return null;
  }
}

// The sign-in of one import, or null when it is missing or incomplete.
// { origin, base, headers }: base is the instance's address (a Nextcloud or a
// GitLab may live under a path).
const BASECAMP_API = 'https://3.basecampapi.com';
const BASECAMP_STORAGE = 'https://storage.3.basecamp.com';

function basecampAttachmentUrl(value, account) {
  if (typeof value !== 'string' || value.length > MAX_FIELD) return undefined;
  try {
    const url = new URL(value);
    const path = /^\/([1-9]\d{0,19})\/blobs\/[A-Za-z0-9_-]+\/download\/[^/]+$/.exec(url.pathname);
    if (!path || (account && path[1] !== account) || ![BASECAMP_API, BASECAMP_STORAGE].includes(url.origin) ||
        url.username || url.password || url.hash) return undefined;
    const filename = decodeURIComponent(url.pathname.split('/').pop());
    if (!filename || /[/\\\x00-\x1f\x7f]/.test(filename)) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

function attachmentSignIn(source, auth) {
  const spec = SOURCES[source];
  if (!spec || !auth || !isAttachmentAuthShape(auth)) return null;
  const token = String(auth.token || '').trim();
  const username = String(auth.username || '').trim();
  if (source === 'basecamp') {
    const match = /^https:\/\/3\.basecampapi\.com\/([1-9]\d{0,19})\/?$/.exec(String(auth.url || '').trim());
    const account = String(auth.account || match?.[1] || '').trim();
    if (!token || !/^[1-9]\d{0,19}$/.test(account) || (auth.url && match?.[1] !== account)) return null;
    return { origin: BASECAMP_API, base: BASECAMP_API + '/' + account, account,
      headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'WeKan (https://wekan.fi)' } };
  }
  if (!token || (spec.username && !spec.usernameOptional && !username)) return null;
  let origin = spec.origin;
  let base = spec.origin;
  if (spec.url) {
    origin = originOf(auth.url);
    if (!origin) return null;
    // Jira Cloud takes an API token only with its email (Basic); a token
    // without one is a Data Center personal access token, never Cloud's.
    if (spec.usernameOptional && !username && /\.atlassian\.net$/i.test(new URL(origin).hostname)) return null;
    base = String(auth.url).trim().replace(/\/+$/, '');
  }
  const basic = (user, password) => `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
  const headers = {
    jira: () => ({ Authorization: username ? basic(username, token) : `Bearer ${token}` }),
    deck: () => ({ Authorization: basic(username, token), 'OCS-APIRequest': 'true' }),
    openproject: () => ({ Authorization: basic('apikey', token) }),
    asana: () => ({ Authorization: `Bearer ${token}` }),
    gitlab: () => ({ Authorization: `Bearer ${token}` }),
    linearapi: () => ({ Authorization: token }),
    vikunjaapi: () => ({ Authorization: 'Bearer ' + token }),
    redmineapi: () => ({ 'X-Redmine-API-Key': token }),
    taiga: () => ({ Authorization: `Bearer ${token}` }),
    fizzyapi: () => ({ Authorization: `Bearer ${token}` }),
    slack: () => ({ Authorization: `Bearer ${token}` }),
  }[source]();
  return { origin, base, headers };
}

// GitLab's web link to an upload, as models/lib/issueAttachments.js finds it:
// <instance>/<group>/<project>/uploads/<secret>/<file>, or the
// /-/project/<id>/uploads/ form newer GitLab writes.
// Matched below the instance's own address, so only an upload of the GitLab
// the member typed is rewritten.
const GITLAB_UPLOAD = /^(?:-\/project\/(\d+)|([^/?#]+(?:\/[^/?#]+)*?))\/uploads\/([0-9a-f]{32})\/([^/?#]+)$/i;

function gitlabApiUpload(url, signIn) {
  if (!signIn || originOf(url) !== signIn.origin) return null;
  const prefix = `${signIn.base}/`;
  if (!String(url).startsWith(prefix)) return null;
  const match = String(url).slice(prefix.length).match(GITLAB_UPLOAD);
  if (!match) return null;
  const [, projectId, projectPath, secret, file] = match;
  const project = projectId || encodeURIComponent(projectPath);
  return `${signIn.base}/api/v4/projects/${project}/uploads/${secret}/${file}`;
}

// How to fetch one attachment a parser found:
//   { url, headers }               download it
//   { url, headers, then: 'asana' } read download_url from this answer, and
//                                   download that without headers
//   { lost: reason }               it cannot be fetched; the import says why
// `attachment` is { name, url } (absolute), { name, path } (relative to the
// instance), or { name, asanaGid, url? }.
function isLinearUpload(url) {
  return originOf(url) === SOURCES.linearapi.origin;
}

function taigaAttachmentPath(path) {
  return typeof path === 'string' && /^(epics|userstories|tasks|issues)\/attachments\/[1-9]\d{0,15}$/.test(path);
}

function attachmentRequest(source, attachment, auth) {
  const signIn = attachmentSignIn(source, auth);
  const att = attachment || {};
  const withHeaders = url => (signIn && originOf(url) === signIn.origin ? { ...signIn.headers } : {});
  if (source === 'basecamp') {
    if (!signIn) return { lost: 'not downloaded: give the Basecamp account address and access token' };
    const url = basecampAttachmentUrl(att.url, signIn.account);
    if (!url) return { lost: 'not downloaded: invalid Basecamp attachment reference' };
    return { url, headers: signIn.headers, then: 'basecamp' };
  }
  if (source === 'fizzyapi') {
    const { fizzyAttachmentPath } = require('./fizzyAttachmentPath');
    const blob = signIn && fizzyAttachmentPath(att.path, signIn.base);
    if (!blob) return { lost: 'not downloaded: invalid Fizzy attachment reference or missing account URL' };
    return { url: signIn.origin + blob.path, headers: signIn.headers, then: 'fizzy' };
  }
  if (source === 'taiga') {
    if (!signIn) return { lost: 'not downloaded: give the Taiga address and access token' };
    if (!taigaAttachmentPath(att.path)) return { lost: 'not downloaded: invalid Taiga attachment reference' };
    const url = `${signIn.base.replace(/\/api\/v1$/, '')}/api/v1/${att.path}`;
    return { url, headers: withHeaders(url), maxRedirects: 0, then: 'taiga' };
  }
  if (source === 'linearapi') {
    if (!isLinearUpload(att.url)) return { lost: 'not downloaded: not a Linear upload' };
    if (!signIn) return { lost: 'not downloaded: give a Linear API key' };
    return { url: att.url, headers: withHeaders(att.url) };
  }
  if (source === 'vikunjaapi') {
    if (!signIn || ![att.taskId, att.vikunjaId].every(id => typeof id === 'string' && /^[1-9]\d{0,14}$/.test(id))) {
      return { lost: 'not downloaded: missing Vikunja sign-in or invalid task attachment' };
    }
    const url = signIn.base + '/api/v1/tasks/' + att.taskId + '/attachments/' + att.vikunjaId;
    return { url, headers: withHeaders(url), maxRedirects: 0 };
  }
  if (source === 'redmineapi') {
    if (!signIn) return { lost: 'not downloaded: give the Redmine address and API key' };
    if (originOf(att.url) !== signIn.origin) return { lost: 'not downloaded: not on the configured Redmine origin' };
    // Redmine streams the file directly. Its custom API-key header must
    // never follow a redirect, even when a proxy adds one.
    return { url: att.url, headers: withHeaders(att.url), maxRedirects: 0 };
  }
  if (source === 'asana' && att.asanaGid) {
    if (signIn && /^\d+$/.test(String(att.asanaGid))) {
      return { url: `${signIn.base}/api/1.0/attachments/${att.asanaGid}?opt_fields=download_url,name`,
        headers: { ...signIn.headers }, then: 'asana' };
    }
    // An export made moments ago may still hold a live download_url.
    if (att.url) return { url: att.url, headers: {} };
    return { lost: 'not downloaded: give an Asana access token on the import page' };
  }
  if (att.path) {
    if (!signIn) return { lost: 'not downloaded: give the service address and sign-in on the import page' };
    if (!/^\/(?!\/)/.test(String(att.path))) return { lost: 'not downloaded: not a path on the service' };
    // Canonical OpenProject content paths are relative to its API install
    // path. Links that already include the prefix are origin-relative.
    const openProjectContentPath = source === 'openproject' &&
      /^\/api\/v3\/attachments\/[1-9]\d{0,15}\/content$/.test(att.path);
    const url = `${openProjectContentPath ? signIn.base : signIn.origin}${att.path}`;
    return { url, headers: withHeaders(url) };
  }
  if (att.deck) {
    if (!signIn) return { lost: 'not downloaded: give the Nextcloud address and app password on the import page' };
    const { boardId, stackId, cardId, id, type } = att.deck;
    if (![boardId, stackId, cardId, id].every(v => /^\d+$/.test(String(v)))) return { lost: 'not downloaded: incomplete Deck ids' };
    const version = type === 'file' ? 'v1.1' : 'v1.0';
    const url = `${signIn.base}/index.php/apps/deck/api/${version}/boards/${boardId}/stacks/${stackId}/cards/${cardId}/attachments/${type === 'file' ? 'file/' : ''}${id}`;
    return { url, headers: withHeaders(url) };
  }
  if (!att.url) return { lost: 'not downloaded: no address' };
  // Jira serves no attachment without a sign-in.
  if (source === 'jira' && !signIn) return { lost: 'not downloaded: give the Jira address and a token on the import page: an email and API token on Cloud, a username and password or a personal access token on Server and Data Center' };
  // Slack answers a file without a sign-in with its sign-in page, which is no
  // file - and a link that is not on Slack's file host gets no token.
  if (source === 'slack') {
    if (originOf(att.url) !== 'https://files.slack.com') return { lost: 'not downloaded: not a Slack file address' };
    if (!signIn) return { lost: 'not downloaded: give a Slack token with the files:read scope on the import page' };
  }
  if (source === 'gitlab') {
    const api = gitlabApiUpload(att.url, signIn);
    if (api) return { url: api, headers: withHeaders(api) };
  }
  return { url: att.url, headers: withHeaders(att.url) };
}

module.exports = {
  ATTACHMENT_AUTH_SOURCES: Object.keys(SOURCES),
  attachmentAuthFields: source => (SOURCES[source] ? { url: !!SOURCES[source].url, username: !!SOURCES[source].username } : null),
  isAttachmentAuthShape,
  attachmentSignIn,
  isLinearUpload,
  attachmentRequest,
  taigaAttachmentPath,
  basecampAttachmentUrl,
};
