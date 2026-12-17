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
    WEKAN_LIVE_JIRA_RESTRICTED_ATTACHMENT: restrictedId,
    WEKAN_LIVE_JIRA_PRIVATE_ISSUE: privateKey, WEKAN_LIVE_JIRA_PRIVATE_ATTACHMENT: privateId } = env;
  if (!url || !username || !token || !issueKey || !publicId || !restrictedId) {
    log('SKIP jira-cloud-attachment-visibility: set the Jira site, account, issue key and both attachment IDs.');
    return 'skipped';
  }

  const site = new URL(url);
  check(site.protocol === 'https:' && site.hostname.endsWith('.atlassian.net') && !site.port &&
    !site.username && !site.password && !site.search && !site.hash && site.pathname === '/',
  'Enter the HTTPS origin of a Jira Cloud site.');
  const includePrivate = Boolean(privateKey || privateId);
  const issuePattern = /^[A-Z][A-Z0-9_]{0,127}-[1-9]\d{0,15}$/;
  check(issuePattern.test(issueKey), 'Enter a Jira issue key.');
  if (includePrivate) {
    check(privateKey && privateId && issuePattern.test(privateKey) && privateKey.split('-')[0] !== issueKey.split('-')[0],
      'Enter a private issue in another project and its attachment ID.');
  }
  const ids = includePrivate ? [publicId, restrictedId, privateId] : [publicId, restrictedId];
  check(new Set(ids).size === ids.length && ids.every(id => /^[1-9]\d{0,15}$/.test(id)),
    'Enter distinct numeric Jira attachment IDs.');

  const auth = { Authorization: 'Basic ' + Buffer.from(username + ':' + token).toString('base64') };
  const path = '/rest/api/3/';
  const json = { Accept: 'application/json' };
  const denied = response => [401, 403, 404].includes(response.status);
  const controls = [];
  async function addIssue(key, fileIds, isPublic) {
    const issueUrl = new URL(path + 'issue/' + key + '?fields=attachment', site).href;
    const issue = await readRequest(issueUrl, { ...auth, ...json }, true);
    const attachments = issue.data?.fields?.attachment;
    check(issue.status === 200 && issue.data?.key === key && Array.isArray(attachments),
      'The test account must be able to read the configured issue.');
    const anonymous = await readRequest(issueUrl, json, true);
    check(isPublic ? anonymous.status === 200 && anonymous.data?.key === key : denied(anonymous),
      'Anonymous issue visibility does not match the configured control.');
    for (const id of fileIds) {
      const file = attachments.find(row => row?.id === id);
      check(Number.isSafeInteger(file?.size) && file.size > 0,
        'Each configured attachment must be nonempty and belong to its issue.');
      controls.push({ id, size: file.size });
    }
  }
  await addIssue(issueKey, [publicId, restrictedId], true);
  if (includePrivate) {
    const project = privateKey.split('-')[0];
    const projectUrl = new URL(path + 'project/' + project, site).href;
    const privileged = await readRequest(projectUrl, { ...auth, ...json }, true);
    check(privileged.status === 200 && privileged.data?.key === project && denied(await readRequest(projectUrl, json, true)),
      'The private project must be readable by the test account and hidden from anonymous visitors.');
    await addIssue(privateKey, [privateId], false);
  }

  for (const { id, size } of controls) {
    const publicAttachment = id === publicId;
    const address = new URL(path + 'attachment/content/' + id + '?redirect=false', site).href;
    const headers = { Range: 'bytes=0-0', Accept: '*/*' };
    const expectedRange = 'bytes 0-0/' + size;
    const privileged = await readRequest(address, { ...headers, ...auth });
    check(privileged.status === 206 && privileged.range === expectedRange,
      'The test account must be able to read a one-byte range from each attachment.');
    const anonymous = await readRequest(address, headers);
    check(publicAttachment ? anonymous.status === 206 && anonymous.range === expectedRange
      : denied(anonymous),
    publicAttachment ? 'The public control must be retrievable without credentials.'
      : 'Jira must deny an anonymous read of the restricted attachment without redirecting.');
  }
  log(includePrivate
    ? 'PASS jira-cloud-attachment-visibility: public, restricted comment and private project controls verified.'
    : 'PASS jira-cloud-attachment-visibility: public and restricted comment controls verified. Private project omitted.');
  return 'passed';
}
