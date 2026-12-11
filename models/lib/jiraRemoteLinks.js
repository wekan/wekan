export function jiraRemoteLinkRecord(object, relationship) {
  const url = object?.url;
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || url.length > 4096 || /[\s\x00-\x1f\x7f<>\\]/u.test(url)) return undefined;
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) return undefined;
  } catch {
    return undefined;
  }
  const clean = (value, limit) => typeof value === 'string'
    ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, limit) : '';
  const summary = clean(object.summary, 1000);
  const relation = clean(relationship, 255);
  return { url, title: clean(object.title, 255) || url,
    ...(summary ? { summary } : {}), ...(relation ? { relationship: relation } : {}) };
}

export function jiraRemoteLinkRecords(records) {
  return Array.isArray(records) ? records.flatMap(record => {
    const link = jiraRemoteLinkRecord(record, record?.relationship);
    return link ? [link] : [];
  }) : [];
}

function jiraLinksFooter(remoteLinks) {
  const links = remoteLinks.map(({ title, url }) => {
    const label = title.replace(/[\[\]\\]/g, ' ').trim() || 'Link';
    const target = /[()]/.test(url) ? '<' + url + '>' : url;
    return `- [${label}](${target})`;
  }).join('\n');
  return `**Links**\n\n${links}`;
}

export function jiraDescriptionWithoutLinks(description, remoteLinks) {
  if (typeof description !== 'string' || !remoteLinks.length) return description;
  const footer = jiraLinksFooter(remoteLinks);
  if (description === footer) return '';
  const suffix = '\n\n' + footer;
  return description.endsWith(suffix) ? description.slice(0, -suffix.length) : description;
}

export function jiraDescriptionWithLinks(description, remoteLinks) {
  if (!remoteLinks.length) return description;
  return [jiraDescriptionWithoutLinks(description, remoteLinks), jiraLinksFooter(remoteLinks)].filter(Boolean).join('\n\n');
}
