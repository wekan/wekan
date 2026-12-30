'use strict';

// WeKan Security Core. Only server code may derive these facts. Never pass a
// request body or a stored role document directly to this function.
function allows(action, facts) {
  if (!facts || typeof facts !== 'object' || Array.isArray(facts)) return false;
  const yes = key => Object.hasOwn(facts, key) && facts[key] === true;
  if (!yes('liveBoard') || !Object.hasOwn(facts, 'role')) return false;
  const role = facts.role;
  const writer = role === 'editor' || role === 'manager';
  const reader = writer || role === 'reader';
  const restricted = role === 'assignedReader' || role === 'assignedEditor';
  if (!reader && !restricted && role !== 'none') return false;
  if (action === 'readBoard' && role === 'none') return yes('visibleBoard');
  if (!yes('activeGrant')) return false;

  switch (action) {
    case 'readBoard': return reader;
    case 'writeBoard': return writer;
    case 'readCard':
      return yes('cardPermission') && (reader || (restricted && yes('assigned')));
    case 'editCard':
    case 'deleteCard':
    case 'moveCard':
      return (writer || (role === 'assignedEditor' && yes('assigned'))) &&
        yes('cardPermission') && yes('sourceListPermission') &&
        (action !== 'moveCard' || yes('destinationListPermission'));
    case 'deleteList':
      return writer && yes('sourceListPermission') && yes('allCardsAllowed');
    case 'exportBoard': return reader && yes('allCardsAllowed');
    case 'manageMembers': return role === 'manager';
    case 'grantDomain': return yes('verifiedEmail') && yes('domainMatches');
    default: return false;
  }
}

// Bound one unfinished OpenDocument paragraph or expanded spreadsheet row.
// JavaScript string lengths count UTF-16 code units. Check before appending.
const MAX_ODF_TEXT = 1024 * 1024;
function allowsOdfText(used, added, copies = 1) {
  return Number.isSafeInteger(used) && used >= 0 && used <= MAX_ODF_TEXT &&
    Number.isSafeInteger(added) && added >= 0 &&
    Number.isSafeInteger(copies) && copies > 0 &&
    added * copies <= MAX_ODF_TEXT - used;
}

module.exports = { allows, allowsOdfText, MAX_ODF_TEXT };
