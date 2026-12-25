import { fieldDecimal, decimalValue } from './customFieldDecimal.js';

// Keep the combined header badge and each individual field total in sync.
function sumCustomFieldValues(cards, fieldIds) {
  return numberFieldStats(cards, fieldIds).sum;
}

function numberFieldStats(cards, fieldIds) {
  const ids = Array.isArray(fieldIds) ? fieldIds.filter(Boolean) : [];
  const total = Array.isArray(cards) ? cards.length : 0;
  const stats = { count: 0, sum: 0, min: null, max: null, total };
  if (!Array.isArray(cards) || !cards.length || !ids.length) {
    return stats;
  }

  let sum = fieldDecimal(0);
  let min = null;
  let max = null;
  cards.forEach(card => {
    const fields = card?.customFields || [];
    let cardHasValue = false;
    ids.forEach(fieldId => {
      const field = fields.find(f => f && f._id === fieldId);
      const value = fieldDecimal(field?.value);
      if (!value) return;
      sum = sum.plus(value);
      if (!min || value.lt(min)) min = value;
      if (!max || value.gt(max)) max = value;
      cardHasValue = true;
    });
    if (cardHasValue) stats.count += 1;
  });
  stats.sum = decimalValue(sum);
  stats.min = min && decimalValue(min);
  stats.max = max && decimalValue(max);
  return stats;
}

// A date-custom-field value can arrive as a Date, an ISO string, or (rarely)
// a millisecond timestamp - mirrors how the rest of WeKan reads a custom
// field date value. An unparseable value is ignored, same policy as an
// unparseable number above: it must not silently count as "unset" AND must
// not corrupt the range with an invalid date.
function parseDateValue(v) {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : new Date(v);
  const t = d.getTime();
  return isNaN(t) ? null : t;
}

function dateFieldRange(cards, fieldIds) {
  const ids = Array.isArray(fieldIds) ? fieldIds.filter(Boolean) : [];
  const total = Array.isArray(cards) ? cards.length : 0;
  const result = { count: 0, earliest: null, latest: null, total };
  if (!Array.isArray(cards) || !cards.length || !ids.length) {
    return result;
  }

  cards.forEach(card => {
    const cfs = (card && card.customFields) || [];
    let cardHasValue = false;
    ids.forEach(fieldId => {
      const cf = cfs.find(f => f && f._id === fieldId);
      if (!cf) return;
      const t = parseDateValue(cf.value);
      if (t === null) return;
      result.earliest = result.earliest === null ? t : Math.min(result.earliest, t);
      result.latest = result.latest === null ? t : Math.max(result.latest, t);
      cardHasValue = true;
    });
    if (cardHasValue) result.count += 1;
  });
  return result;
}

export { sumCustomFieldValues, numberFieldStats, dateFieldRange };
