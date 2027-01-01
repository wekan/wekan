'use strict';

// Each additional row can narrow the global permission, never grant access
// to a board, an admin report or a disabled feature.
const categories = {
  import: ['import'],
  export: ['export'],
  calendarImport: ['calendar', 'import'],
  calendarExport: ['calendar', 'export'],
  feed: ['export-ical-feed'],
  allBoards: ['export-all-boards'],
  reports: ['reports', 'export'],
};
const modes = { all: 'problems-filter-all', admins: 'admin', users: 'feature-profile-users', none: 'checklist-item-assignee-none' };

function allows(rule, user) {
  if (!rule || rule.mode === 'all') return true;
  if (!user || user.loginDisabled) return false;
  if (rule.mode === 'admins') return user.isAdmin === true;
  return rule.mode === 'users' && Array.isArray(rule.ids) && rule.ids.includes(user._id);
}

function permitted(settings, operation, user) {
  const rules = settings.transferRules || {};
  const importing = operation === 'import' || operation === 'calendarImport';
  if (!Object.hasOwn(categories, operation)) return false;
  if (importing ? settings.disableAllImport : settings.disableAllExport) return false;
  if (!allows(rules[importing ? 'import' : 'export'], user)) return false;
  if (operation === 'feed' && !allows(rules.calendarExport, user)) return false;
  return allows(rules[operation], user);
}

function exportKind(path) {
  if (/\/calendar\.ics\/?$/i.test(path)) return 'feed';
  if (/\/export-all-boards\//i.test(path)) return 'allBoards';
  if (/\/admin(?:-download)?\//i.test(path)) return 'reports';
  return 'export';
}
function importKind(source) {
  return ['ical', 'sandstormradicalecalendar', 'googletakeout'].includes(source) ? 'calendarImport' : 'import';
}

module.exports = { importKind, categories, modes, permits: permitted, exportKind };
