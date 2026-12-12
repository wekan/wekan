export const JIRA_PORTABLE_FIELD_TYPES = new Map([
  ['jiraCascade', 'dropdown'],
  ['jiraLabels', 'dropdownMultiSelect'],
  ['jiraUrl', 'text'],
  ['jiraRichText', 'text'],
  ['jiraDateOnly', 'date'],
  ['jiraDateTime', 'date'],
]);

export function jiraPortableFieldType(field) {
  for (const [kind, type] of JIRA_PORTABLE_FIELD_TYPES) {
    if (field.type === type && field.settings?.[kind] === true) return kind;
  }
}
