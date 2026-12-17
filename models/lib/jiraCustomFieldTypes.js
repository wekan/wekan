export const JIRA_PORTABLE_FIELD_TYPES = new Map([
  ['jiraProject', 'dropdown'],
  ['jiraVersion', 'dropdown'],
  ['jiraVersions', 'dropdownMultiSelect'],
  ['jiraSelect', 'dropdown'],
  ['jiraMultiSelect', 'dropdownMultiSelect'],
  ['jiraRadio', 'dropdown'],
  ['jiraCheckboxes', 'dropdownMultiSelect'],
  ['jiraCascade', 'dropdown'],
  ['jiraLabels', 'dropdownMultiSelect'],
  ['jiraUrl', 'text'],
  ['jiraRichText', 'text'],
  ['jiraSingleLine', 'text'],
  ['jiraDateOnly', 'date'],
  ['jiraDateTime', 'date'],
]);

export function validJiraSourceFieldName(value) {
  return typeof value === 'string' && value.length <= 100 && Boolean(value) && value === value.trim() &&
    !/[\x00-\x1f\x7f]/.test(value) && !/^customfield_\d+$/.test(value);
}

export function jiraPortableFieldType(field) {
  for (const [kind, type] of JIRA_PORTABLE_FIELD_TYPES) {
    if (field.type === type && field.settings?.[kind] === true) return kind;
  }
}

// OpenProject represents these Jira controls as version pickers, hierarchies or list options.
export function jiraChoiceSchema(kind, type) {
  if (JIRA_PORTABLE_FIELD_TYPES.get(kind) !== type) return;
  if (['jiraVersion', 'jiraVersions'].includes(kind)) return 'Version';
  if (kind === 'jiraCascade') return 'CustomField::Hierarchy::Item';
  if (['jiraSelect', 'jiraMultiSelect', 'jiraRadio', 'jiraCheckboxes', 'jiraLabels'].includes(kind)) return 'CustomOption';
}

// A cleared URL editor yields an empty string. Preserve missing fields as missing.
export function jiraTextValue(kind, value) {
  return kind === 'jiraUrl' && value === '' ? null : value;
}
