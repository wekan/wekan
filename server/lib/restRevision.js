import { createHash } from 'node:crypto';
import { EJSON } from 'meteor/ejson';
import { sendJsonResult } from '/server/apiMiddleware';

function revisionOf(document) {
  const serialized = EJSON.stringify(document, { canonical: true });
  const digest = createHash('sha256').update(serialized).digest('hex');
  return BigInt('0x' + digest).toString();
}

export function sendRevision(res, document, data = document) {
  const revision = revisionOf(document);
  res.setHeader('ETag', '"' + revision + '"');
  sendJsonResult(res, { code: 200, data: { ...data, revision } });
}

export function checkRevision(req, res, document) {
  const value = req.headers['if-match'];
  if (value === undefined) {
    sendJsonResult(res, { code: 428, data: { error: 'Revision required', code: 'revision-required' } });
    return false;
  }
  const match = typeof value === 'string' && /^"([1-9]\d{0,77})"$/.exec(value);
  if (!match) {
    sendJsonResult(res, { code: 400, data: { error: 'If-Match must contain a quoted revision', code: 'invalid-revision' } });
    return false;
  }
  if (match[1] !== revisionOf(document)) {
    sendRevisionConflict(res);
    return false;
  }
  return true;
}

export function sendRevisionConflict(res) {
  sendJsonResult(res, { code: 412, data: { error: 'Revision no longer matches', code: 'revision-conflict' } });
}

// Include known but previously absent fields. An editor adding a field between
// the read and the write changes the revision just as replacing a value does.
export function revisionSelector(collection, scope, document) {
  const keys = new Set([
    ...Object.keys(document),
    ...Object.keys(collection.simpleSchema()?.schema() || {}).map(key => key.split('.')[0]),
  ]);
  const conditions = [scope];
  for (const key of keys) {
    if (key === '_id' || key.startsWith('$') || key.includes('.')) continue;
    if (Object.hasOwn(document, key)) {
      conditions.push({ [key]: { $eq: document[key], ...(document[key] === null ? { $exists: true } : {}) } });
    } else {
      conditions.push({ [key]: { $exists: false } });
    }
  }
  return { $and: conditions };
}

export async function writeRevision(res, collection, scope, document, modifier, options) {
  const matched = await collection.direct.updateAsync(revisionSelector(collection, scope, document), modifier, options);
  if (!matched) sendRevisionConflict(res);
  return Boolean(matched);
}
