'use strict';

function jiraProjectIdentity(project) {
  const key = project?.key;
  if (typeof key !== 'string' || !/^[A-Z][A-Z0-9_]{0,99}$/i.test(key)) return undefined;
  const identity = { key };
  const id = typeof project.id === 'number' && Number.isSafeInteger(project.id) ? String(project.id) : project.id;
  if (typeof id === 'string' && /^[1-9]\d{0,15}$/.test(id)) identity.id = id;
  if (typeof project.projectTypeKey === 'string' && /^[a-z][a-z0-9_-]{0,63}$/.test(project.projectTypeKey)) {
    identity.projectTypeKey = project.projectTypeKey;
  }
  const name = typeof project.name === 'string' ? project.name.trim() : '';
  if (name && name.length <= 256 && !/[\x00-\x1f\x7f]/.test(name)) identity.name = name;
  if (typeof project.style === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(project.style)) identity.style = project.style;
  if (typeof project.simplified === 'boolean') identity.simplified = project.simplified;
  if (['PROJECT_LEAD', 'UNASSIGNED'].includes(project.assigneeType)) identity.assigneeType = project.assigneeType;
  const url = project.url;
  if (typeof url === 'string' && url.length <= 2048 && /^https?:\/\//i.test(url) && !/[\s\x00-\x1f\x7f\\]/.test(url)) {
    try {
      const parsed = new URL(url);
      if (!parsed.username && !parsed.password) identity.url = url;
    } catch {
      // Ignore malformed homepages from source files.
    }
  }
  return identity;
}

module.exports = { jiraProjectIdentity };
