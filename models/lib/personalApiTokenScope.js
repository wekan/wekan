'use strict';

const segment = '[A-Za-z0-9_-]{1,128}';
const board = '/api/boards/(' + segment + ')';
const list = '/lists/' + segment;
const card = list + '/cards/' + segment;
const resources = [
  ['GET', '', 'Board'],
  ['GET', '/members', 'Board members'],
  ['GET', '/swimlanes', 'Swimlanes'],
  ['GET', '/lists', 'Lists'],
  ['GET', '/cards', 'Board cards'],
  ['GET', list + '/cards', 'List cards'],
  ['GET', card, 'Card'],
  ['PUT', card, 'Edit card'],
  ['POST', list + '/cards', 'Create card'],
  ['POST', card + '/archive', 'Archive card'],
  ['POST', card + '/unarchive', 'Restore card'],
].map(([method, path, action]) => ({ method, path: new RegExp('^' + board + path + '$'), action }));
const writableFields = new Set(['title', 'description', 'receivedAt', 'startAt', 'dueAt', 'endAt']);
const createFields = new Set([...writableFields, 'swimlaneId']);

const assignmentFields = new Set(['members', 'assignees']);

function personalApiRequest(token, method, url, body, allowCardAssignments = false) {
  if (method !== 'GET' && token.scope !== 'write') return null;
  for (const resource of resources) {
    if (method !== resource.method) continue;
    const match = resource.path.exec(url);
    if (!match || (token.boards.length && !token.boards.includes(match[1]))) continue;
    if (method !== 'GET') {
      const fields = Object.keys(body || {});
      const allowed = method === 'PUT' ? writableFields : resource.action === 'Create card' ? createFields : null;
      if (Array.isArray(body)) return null;
      if (allowed) {
        if (!fields.length || fields.some(key => !allowed.has(key) &&
            !(allowCardAssignments === true && assignmentFields.has(key)))) return null;
      } else if (fields.length) return null;
    }
    return { boardId: match[1], action: resource.action };
  }
  return null;
}

module.exports = { personalApiRequest };
