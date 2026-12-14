async function read(address, headers, json = false) {
  const response = await fetch(address, { headers, redirect: 'manual', signal: AbortSignal.timeout(30000) });
  const result = { status: response.status, range: response.headers.get('content-range') };
  if (json && response.status === 200) {
    try {
      result.data = await response.json();
    } catch {
      throw new Error('Jira Cloud did not return valid JSON.');
    }
  } else {
    await response.body?.cancel();
  }
  return result;
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

export default async function run({ log = console.log, readRequest = read, env = process.env } = {}) {
  const { WEKAN_LIVE_JIRA_URL: url, WEKAN_LIVE_JIRA_USERNAME: username, WEKAN_LIVE_JIRA_TOKEN: token,
    WEKAN_LIVE_JIRA_ATTACHMENT_ISSUE: issueKey, WEKAN_LIVE_JIRA_PUBLIC_ATTACHMENT: publicId,
    WEKAN_LIVE_JIRA_RESTRICTED_ATTACHMENT: restrictedId } = env;
  if (!url || !username || !token || !issueKey || !publicId || !restrictedId) {
    log('SKIP jira-cloud-attachment-visibility: set the Jira site, account, issue key and both attachment IDs.');
    return 'skipped';
  }

  const site = new URL(url);
  check(site.protocol === 'https:' && site.hostname.endsWith('.atlassian.net') && !site.port &&
    !site.username && !site.password && !site.search && !site.hash && site.pathname === '/',
  'Enter the HTTPS origin of a Jira Cloud site.');
  check(/^[A-Z][A-Z0-9_]{0,127}-[1-9]\d{0,15}$/.test(issueKey), 'Enter a Jira issue key.');
  check(publicId !== restrictedId && [publicId, restrictedId].every(id => /^[1-9]\d{0,15}$/.test(id)),
    'Enter two different Jira attachment IDs.');

  const auth = { Authorization: 'Basic ' + Buffer.from(username + ':' + token).toString('base64') };
  const path = '/rest/api/3/';
  const issueUrl = new URL(path + 'issue/' + issueKey + '?fields=attachment', site).href;
  const issue = await readRequest(issueUrl, { ...auth, Accept: 'application/json' }, true);
  const attachments = issue.data?.fields?.attachment;
  check(issue.status === 200 && issue.data?.key === issueKey && Array.isArray(attachments) &&
    [publicId, restrictedId].every(id => attachments.some(file => file?.id === id && Number.isSafeInteger(file.size) && file.size > 0)),
  'The configured issue must contain both nonempty attachments and be readable by the test account.');

  for (const [id, publicAttachment] of [[publicId, true], [restrictedId, false]]) {
    const address = new URL(path + 'attachment/content/' + id + '?redirect=false', site).href;
    const headers = { Range: 'bytes=0-0', Accept: '*/*' };
    const size = attachments.find(file => file.id === id).size;
    const expectedRange = 'bytes 0-0/' + size;
    const privileged = await readRequest(address, { ...headers, ...auth });
    check(privileged.status === 206 && privileged.range === expectedRange,
      'The test account must be able to read a one-byte range from each attachment.');
    const anonymous = await readRequest(address, headers);
    check(publicAttachment ? anonymous.status === 206 && anonymous.range === expectedRange
      : [401, 403, 404].includes(anonymous.status),
    publicAttachment ? 'The public control must be retrievable without credentials.'
      : 'Jira must deny an anonymous read of the restricted attachment without redirecting.');
  }
  log('PASS jira-cloud-attachment-visibility: anonymous content reads distinguish the two controls.');
  return 'passed';
}
