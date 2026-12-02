'use strict';

const DATES = {
  receivedAt: 'r-df-received-at',
  startAt: 'r-df-start-at',
  dueAt: 'due-date',
  endAt: 'r-df-end-at',
};
const customKey = id => 'custom:' + id;
const editable = field => !field.adminOnly && !field.readOnly;

function listEntryOptions(fields) {
  return [
    ...Object.entries(DATES).map(([id, labelKey]) => ({ id, labelKey })),
    ...fields.filter(editable).map(field => ({ id: customKey(field._id), name: field.name })),
  ];
}

function hasValue(value) {
  if (typeof value === 'string') return value.trim() !== '';
  if (Array.isArray(value)) return value.some(hasValue);
  if (value instanceof Date) return Number.isFinite(value.getTime());
  if (value && typeof value === 'object') return Object.values(value).some(hasValue);
  return value === true || value === false || Number.isFinite(value);
}

function missingListEntryFields(list, card, definitions) {
  const values = Array.isArray(card.customFields) ? card.customFields : [];
  return listEntryOptions(definitions).filter(({ id }) => {
    if (!list.entryRequirements?.includes(id)) return false;
    if (Object.hasOwn(DATES, id)) {
      const date = card[id];
      return !date || !Number.isFinite(new Date(date).getTime());
    }
    return !hasValue(values.find(field => customKey(field._id) === id)?.value);
  });
}

module.exports = { listEntryOptions, missingListEntryFields };
