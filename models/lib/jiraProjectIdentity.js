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
  return identity;
}

module.exports = { jiraProjectIdentity };
