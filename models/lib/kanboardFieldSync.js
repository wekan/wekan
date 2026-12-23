'use strict';

const { createHash } = require('node:crypto');

// Bind each baseline to both the local field and its imported name. A renamed,
// replaced or locally edited value must not be overwritten on the next pull.
function fingerprint(id, name, value) {
  return createHash('sha256').update(JSON.stringify([id, name, value])).digest('hex');
}

function kanboardFieldBaselines(values, ids) {
  return values.map(({ name, value }) => fingerprint(ids[name], name, value));
}

function kanboardFieldChanges(card, task, definitions) {
  if (!task?.custom_fields || !card.syncLastSource?.kanboardFields?.length) return;
  const hashes = [...card.syncLastSource.kanboardFields];
  let changed = false;
  const customFields = (card.customFields || []).map(field => {
    const definition = definitions.get(field._id);
    if (!definition || definition.adminOnly || definition.readOnly) return field;
    const { name, type } = definition;
    const value = task.custom_fields[name];
    if (value === field.value || !Object.hasOwn(task.custom_fields, name) ||
        !(type === 'text' && typeof value === 'string' || type === 'number' && Number.isFinite(value))) return field;
    const index = hashes.indexOf(fingerprint(field._id, name, field.value));
    if (index < 0) return field;
    hashes[index] = fingerprint(field._id, name, value);
    changed = true;
    return { ...field, value };
  });
  if (changed) return { customFields, 'syncLastSource.kanboardFields': hashes };
}

module.exports = { kanboardFieldBaselines, kanboardFieldChanges };
