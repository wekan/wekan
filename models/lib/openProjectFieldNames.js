import { importedCustomFieldName, MAX_CUSTOM_FIELD_NAME } from './importedTaskPlan.js';
import openProjectDurations from './openProjectDurations.js';
import { STORY_POINTS_FIELD } from './externalScrumPlanning.js';

const { OPENPROJECT_WORK_FIELDS, OPENPROJECT_DERIVED_DATES, OPENPROJECT_BOOLEAN_FIELDS,
  OPENPROJECT_TEXT_FIELDS, OPENPROJECT_MILESTONE_FIELD, OPENPROJECT_BACKLOG_POSITION_FIELD } = openProjectDurations;
const reservedNames = new Set([
  ...OPENPROJECT_WORK_FIELDS.map(field => field.name), ...Object.values(OPENPROJECT_DERIVED_DATES),
  ...Object.values(OPENPROJECT_BOOLEAN_FIELDS), ...Object.values(OPENPROJECT_TEXT_FIELDS).map(field => field.name),
  OPENPROJECT_MILESTONE_FIELD, OPENPROJECT_BACKLOG_POSITION_FIELD, STORY_POINTS_FIELD,
]);

export function openProjectSchemaFieldName(schema, key) {
  const name = schema?.[key]?.name;
  return (typeof name === 'string' && importedCustomFieldName(name)) || key;
}

export function openProjectDistinctFieldNames(definitions) {
  const usedNames = new Set([...definitions.keys(), ...reservedNames]);
  const distinct = new Map();
  for (const name of [...definitions.keys()].sort()) {
    const sources = definitions.get(name);
    if (sources.size < 2 && !reservedNames.has(name)) continue;
    const names = new Map();
    for (const [identity, key] of [...sources].sort(([a], [b]) => a.localeCompare(b))) {
      const withSuffix = suffix => `${name.slice(0, MAX_CUSTOM_FIELD_NAME - suffix.length)}${suffix}`;
      const suffix = ` (${key})`;
      let unique = withSuffix(suffix);
      for (let index = 2; usedNames.has(unique); index += 1) unique = withSuffix(`${suffix} ${index}`);
      usedNames.add(unique);
      names.set(identity, unique);
    }
    distinct.set(name, names);
  }
  return distinct;
}

export function openProjectDestinationFieldAliases(schema) {
  const definitions = new Map();
  for (const key of Object.keys(schema || {}).filter(key => /^custom(?:Field|Comment)\d+$/.test(key))) {
    const name = openProjectSchemaFieldName(schema, key);
    if (!definitions.has(name)) definitions.set(name, new Map());
    definitions.get(name).set(key, key);
  }
  return new Map([...openProjectDistinctFieldNames(definitions)].flatMap(([name, aliases]) => {
    const keys = [...definitions.get(name).keys()];
    // Fields and comments have separate destinations. Within each kind,
    // a generated name cannot disambiguate two properties of the same type.
    return [...aliases].filter(([key]) => keys.filter(other =>
      other.startsWith('customComment') === key.startsWith('customComment') &&
      schema[other]?.type === schema[key]?.type).length === 1);
  }));
}

// A disambiguating suffix belongs to the source schema. Only use the
// recorded shared name while the board still has the generated label.
export function pairedExportName(field) {
  const name = field.settings?.openProjectPairName;
  if (!name) return field.name;
  const suffix = ' (' + field.settings.openProjectCommentKey + ')';
  return field.name === name.slice(0, MAX_CUSTOM_FIELD_NAME - suffix.length) + suffix ? name : field.name;
}
