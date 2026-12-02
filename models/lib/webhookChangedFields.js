'use strict';

const { NOTIFICATION_ACTIVITY_GROUPS: groups } = require('./notificationActivityGroups');

const CHANGED_FIELDS = {
  dates: 'notification-activity-dates',
  members: 'notification-activity-members',
  customFields: 'custom-fields',
  listId: 'list',
};

function matchesChangedFields(fields, description, params) {
  if (!fields?.length) return true;
  if (!description.startsWith('act-')) return false;
  const type = description.slice(4);
  return fields.some(field => {
    switch (field) {
      case 'dates': return groups.dates.includes(type);
      case 'members': return ['joinMember', 'unjoinMember', ...groups.assignees].includes(type);
      case 'customFields': return type === 'unsetCustomField' || groups.customFields.includes(type);
      case 'listId':
        return type === 'moveCardBoard' || type === 'moveCardToOtherBoard' ||
          (type === 'moveCard' && !!params.oldListId && !!params.listId && params.oldListId !== params.listId);
      default: return false;
    }
  });
}

module.exports = { CHANGED_FIELDS, matchesChangedFields };
