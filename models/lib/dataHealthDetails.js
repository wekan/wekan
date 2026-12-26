'use strict';

// Individual checks available from Problems / Summary. Grouped CSV reports
// have separate names and cannot be requested through the details method.
const orphanLabels = Object.freeze({
  'checklist-card-gone': 'checklist',
  'comment-card-gone': 'comment',
  'attachment-card-gone': 'attachment',
});
const detailChecks = Object.freeze([
  'board-no-admin', 'card-duplicate-number', 'card-link-gone', ...Object.keys(orphanLabels),
]);

module.exports = { orphanLabels, detailChecks };
