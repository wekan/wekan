// Both editors use the same localizable trigger, action and field catalog.
const { triggers, actions, fields } = require('./core/rules.json');
exports.TRIGGER_PALETTE = triggers;
exports.ACTION_PALETTE = actions;
exports.RULE_FIELDS = fields;
