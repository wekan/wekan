'use strict';

// Build the portable card settings catalog without loading Meteor or evaluating
// the board model. Only literal boolean schema defaults are accepted.
const fs = require('node:fs');
const { parse } = require('@babel/parser');
const { CARD_SETTINGS_ROWS } = require('../../models/lib/cardSettingsRows');
const { boardFieldOfSide } = require('../../models/lib/cardFieldVisibility');
const { SECTIONS, DEFAULT_SECTION_ORDER, sectionFieldsOn, labelInSection, sectionOf } = require('../../models/lib/cardSettingsSections');
const { applyCardOrder, CARD_LAYOUT, MINICARD_LAYOUT } = require('../../models/lib/cardFieldOrder');
const { DRAG_SETTINGS } = require('../../models/lib/boardDragging');
const data = require('../../models/lib/core/card-data.json');

function boardDefaults() {
  const source = fs.readFileSync(require.resolve('../../models/boards.js'), 'utf8');
  const { program } = parse(source, { sourceType: 'module' });
  const call = program.body.find(({ expression }) =>
    expression?.callee?.object?.name === 'Boards' && expression.callee.property.name === 'attachSchema');
  const schema = call.expression.arguments[0].arguments[0];
  const defaults = new Map();
  for (const property of schema.properties) {
    const value = property.value?.properties?.find(p => p.key?.name === 'defaultValue')?.value;
    if (value?.type === 'BooleanLiteral') defaults.set(property.key.name, value.value);
  }
  return defaults;
}

function cardSettings() {
  const defaults = boardDefaults();
  function side(spec) {
    if (!spec) return undefined;
    const { after, needsCard, scrum } = spec;
    if (scrum) return { after, needsCard, kind: 'scrum', scrum };
    if (spec.personal) return { after, needsCard, kind: 'personal', field: spec.field };
    const field = boardFieldOfSide(spec);
    const enabled = spec.default ?? defaults.get(field);
    if (typeof enabled !== 'boolean') throw Error('Missing board default for ' + field);
    return { after, needsCard, kind: 'board', field, default: enabled };
  }
  const rows = CARD_SETTINGS_ROWS.map(({ key, icons, label, labelSeparator = ' ', card, minicard }) =>
    ({ key, icons, label: labelInSection({ label }, sectionOf(key)), labelSeparator,
      card: side(card), minicard: side(minicard) }));
  const sections = SECTIONS.map(({ id, icon, labelKey, general = false, keys }) =>
    ({ id, icon, labelKey, general, keys }));
  const i18nKeys = [...new Set([...rows.flatMap(row => row.label), ...sections.map(s => s.labelKey)])].sort();
  const order = applyCardOrder([]);
  const fields = [];
  for (const section of sections) {
    for (const key of sectionFieldsOn('card', order, section.id)) {
      if (!Object.hasOwn(data, key)) continue;
      const { card, label } = rows.find(row => row.key === key);
      let anchor = key;
      const seen = new Set();
      while (!order.includes(anchor)) {
        if (seen.has(anchor)) throw Error('Cyclic card anchor for ' + key);
        seen.add(anchor);
        const after = rows.find(row => row.key === anchor)?.card?.after;
        if (!after) break;
        anchor = after;
      }
      fields.push({
        section: section.id, sectionLabel: section.labelKey, key, anchor,
        flag: card.scrum ? 'scrum.visibility.' + card.scrum : card.field,
        label: data[key].label ?? label.at(-1), path: data[key].path, enabled: card.default ?? false,
      });
    }
  }
  return {
    rows, sections, order: DEFAULT_SECTION_ORDER, i18nKeys, fields, dragging: DRAG_SETTINGS,
    layouts: { card: CARD_LAYOUT, minicard: MINICARD_LAYOUT },
  };
}

module.exports = { cardSettings };
if (require.main === module) console.log(JSON.stringify(cardSettings(), null, 2));
