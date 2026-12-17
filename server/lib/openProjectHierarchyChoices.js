import { createHash } from 'node:crypto';
import CustomFields from '/models/customFields';
import Cards from '/models/cards';
import { planImportedCustomFields } from '/models/lib/importedTaskPlan';
import { dropdownPickerItems } from '/models/lib/customFieldsWD';
import { openProjectExportScalarFields, scalarWorkValue } from '/models/lib/openProjectApiExport';
import { sanitizeInput } from '/server/lib/inputSanitizer';
import { fieldReadContext } from '/server/lib/adminFieldReadContext';
const { openProjectCustomFieldMerge } = require('/models/lib/listSyncTextMerge');
const { exactFieldSelector } = require('/models/lib/exactFieldSelector');

export function openProjectChoiceResource(field) {
  const options = field?.settings?.dropdownItems;
  if (!Array.isArray(options)) return undefined;
  if (!options.length) {
    const resource = field.settings.openProjectEmptyChoiceResource;
    return ['dropdown', 'dropdownMultiSelect'].includes(field.type) && ['principals', 'versions', 'custom_field_items', 'custom_options'].includes(resource)
      ? resource : undefined;
  }
  const resourceOf = option => {
    const resource = /^\/api\/v3\/(custom_field_items|custom_options|versions|users|groups|placeholder_users)\/[1-9]\d{0,15}$/
      .exec(option?.openProjectHref)?.[1];
    return ['users', 'groups', 'placeholder_users'].includes(resource) ? 'principals' : resource;
  };
  // Each selection needs one unambiguous mapping in both directions.
  const resource = resourceOf(options[0]);
  if (!resource || (field.settings.openProjectEmptyChoiceResource &&
      field.settings.openProjectEmptyChoiceResource !== resource)) return undefined;
  const ids = new Set();
  const links = new Set();
  for (const option of options) {
    if (typeof option?._id !== 'string' || !option._id || ids.has(option._id) ||
        typeof option.openProjectHref !== 'string' || resourceOf(option) !== resource ||
        links.has(option.openProjectHref)) return undefined;
    ids.add(option._id);
    links.add(option.openProjectHref);
  }
  return resource;
}

function importedChoiceId(fieldId, href) {
  return createHash('sha256').update(JSON.stringify([fieldId, href])).digest('hex');
}

export async function matchingOpenProjectHierarchyFields(boardId, tasks, sourceKey) {
  const choiceFields = new Map();
  const selectedRefs = new Map();
  for (const task of tasks) {
    for (const [name, refs] of Object.entries(task.openProjectHierarchySelections || {})) {
      const selected = selectedRefs.get(name) || new Set();
      for (const ref of refs) selected.add(ref);
      selectedRefs.set(name, selected);
    }
    for (const [name, { key, type, resource }] of Object.entries(task.openProjectChoiceFieldTypes || {})) {
      const field = choiceFields.get(name) || { key, type, resource, refs: new Set() };
      if (field.key !== key || field.type !== type || field.resource !== resource) field.ambiguous = true;
      for (const ref of task.openProjectHierarchySelections[name]) field.refs.add(ref);
      choiceFields.set(name, field);
    }
  }
  const incoming = new Map(planImportedCustomFields(tasks).fields.flatMap(field => {
    const resource = openProjectChoiceResource(field);
    if (!resource) return [];
    if (resource !== 'principals') return [[field.name, field]];
    const selected = choiceFields.get(field.name)?.refs;
    const dropdownItems = field.settings.dropdownItems.filter(option => selected?.has(option.openProjectHref));
    return dropdownItems.length ? [[field.name, { ...field, settings: { ...field.settings, dropdownItems } }]] : [];
  }));
  const names = [...new Set([...incoming.keys(), ...choiceFields.keys()])];
  if (!names.length) return [];
  const definitions = await CustomFields.find({ boardIds: [boardId], adminOnly: { $ne: true },
    name: { $in: names } }).fetchAsync();
  return names.flatMap(name => {
    const source = incoming.get(name);
    const choice = choiceFields.get(name);
    if (choice?.ambiguous) return [];
    const resource = choice?.resource || openProjectChoiceResource(source);
    if (source && openProjectChoiceResource(source) !== resource) return [];
    const refs = source
      ? new Set(source.settings.dropdownItems.map(option => option.openProjectHref)) : choice.refs;
    const binding = sourceKey && choice?.key
      ? createHash('sha256').update(JSON.stringify([sourceKey, choice.key])).digest('hex') : undefined;
    const sharesOption = candidate => candidate.settings.dropdownItems.some(option => refs.has(option.openProjectHref));
    const canBindEmpty = candidate => binding && refs.size && !candidate.settings.dropdownItems.length &&
      !candidate.settings.openProjectChoiceBinding;
    const matches = definitions.filter(candidate => {
      if (candidate.name !== name || candidate.type !== (choice?.type || source.type) ||
          openProjectChoiceResource(candidate) !== resource) return false;
      const existing = candidate.settings.openProjectChoiceBinding;
      return sharesOption(candidate) || (binding && existing === binding) || canBindEmpty(candidate) ||
        (!existing && (resource === 'principals' || !refs.size));
    });
    if (matches.length !== 1) return [];
    const destination = matches[0];
    const overlaps = sharesOption(destination);
    const requireBinding = !overlaps && binding && destination.settings.openProjectChoiceBinding === binding ? binding : undefined;
    const bindEmpty = canBindEmpty(destination) ? binding : undefined;
    let matchedSource = source || destination;
    if ((requireBinding || bindEmpty) && source && resource === 'custom_field_items') {
      // The parser can display an unresolved hierarchy reference as #ID.
      // Such a placeholder is insufficient evidence for adding a new option.
      const dropdownItems = source.settings.dropdownItems.filter(option =>
        option.openProjectLabel || option.name !== '#' + option.openProjectHref.split('/').pop());
      matchedSource = dropdownItems.length ? { ...source, settings: { ...source.settings, dropdownItems } } : destination;
    }
    return [{
      source: matchedSource, destination, selected: selectedRefs.get(name) || new Set(), requireBinding, bindEmpty,
      ...(binding && overlaps && !destination.settings.openProjectChoiceBinding
        ? { bind: { value: binding, refs: [...refs] } } : {}),
    }];
  });
}

function hierarchyMetadataChanges(option, remote) {
  const keys = ['openProjectWeight', 'openProjectParentHref', 'openProjectLabel', 'openProjectShort'];
  const set = Object.fromEntries(keys
    .filter(key => remote[key] !== undefined && remote[key] !== option[key])
    .map(key => [key, remote[key]]));
  const unset = {};
  if (remote.openProjectUnweighted && option.openProjectWeight !== undefined) unset.openProjectWeight = '';
  if (remote.openProjectUnweighted && !option.openProjectUnweighted) set.openProjectUnweighted = true;
  if (remote.openProjectWeight !== undefined && option.openProjectUnweighted) unset.openProjectUnweighted = '';
  return { set, unset };
}

function incomingChoices(source, selected) {
  return new Map(source.settings.dropdownItems.filter(option => !selected || selected.has(option.openProjectHref))
    .map(option => [option.openProjectHref, option]));
}

export async function mergeOpenProjectHierarchyChoices(boardId, source, destination, assertCurrent, { selected, bind, requireBinding, bindEmpty } = {}) {
  const current = destination.settings?.dropdownItems;
  const resource = openProjectChoiceResource(destination);
  if (destination.boardIds?.length !== 1 || !resource ||
      resource !== openProjectChoiceResource(source)) return { definition: destination, changed: false };

  const field = { _id: destination._id, boardIds: [boardId], type: destination.type, name: destination.name,
    ...(requireBinding ? { 'settings.openProjectChoiceBinding': requireBinding } : {}),
  };
  const incoming = incomingChoices(source, selected);
  if (bindEmpty && incoming.size) {
    const options = [...incoming].map(([href, option]) => ({ ...option, _id: importedChoiceId(destination._id, href) }));
    const editableField = { ...field, adminOnly: { $ne: true } };
    await assertCurrent();
    const changed = await CustomFields.direct.updateAsync({
      ...editableField, 'settings.openProjectChoiceBinding': { $exists: false },
      'settings.openProjectEmptyChoiceResource': resource, 'settings.dropdownItems': { $size: 0 },
    }, { $set: { 'settings.openProjectChoiceBinding': bindEmpty, 'settings.dropdownItems': options } });
    return { definition: await CustomFields.findOneAsync({ ...editableField, 'settings.openProjectChoiceBinding': bindEmpty }), changed: Boolean(changed) };
  }
  if (bind) {
    await assertCurrent();
    await CustomFields.direct.updateAsync({
      ...field,
      'settings.openProjectChoiceBinding': { $exists: false },
      'settings.dropdownItems.openProjectHref': { $in: bind.refs },
    }, { $set: { 'settings.openProjectChoiceBinding': bind.value } });
  }
  let changed = false;
  for (const [index, option] of selected ? [] : current.entries()) {
    const remote = incoming.get(option.openProjectHref);
    if (!remote) continue;
    const path = `settings.dropdownItems.${index}`;
    const { set, unset } = hierarchyMetadataChanges(option, remote);
    const atPath = values => Object.fromEntries(Object.entries(values).map(([key, value]) => [`${path}.${key}`, value]));
    if (Object.keys(set).length || Object.keys(unset).length) {
      await assertCurrent();
      const updated = await CustomFields.direct.updateAsync({
        ...field, [`${path}._id`]: option._id, [`${path}.openProjectHref`]: option.openProjectHref,
      }, { ...(Object.keys(set).length ? { $set: atPath(set) } : {}), ...(Object.keys(unset).length ? { $unset: atPath(unset) } : {}) });
      if (updated) changed = true;
    }
  }
  const known = new Set(current.map(option => option.openProjectHref));
  for (const [href, option] of incoming) {
    if (known.has(href)) continue;
    // A conditional append retains concurrent edits and makes re-imports idempotent.
    const id = importedChoiceId(destination._id, href);
    await assertCurrent();
    const updated = await CustomFields.direct.updateAsync({ ...field,
      'settings.dropdownItems._id': { $ne: id }, 'settings.dropdownItems.openProjectHref': { $ne: href } },
      { $push: { 'settings.dropdownItems': { ...option, _id: id } } });
    if (updated) changed = true;
  }
  return { definition: await CustomFields.findOneAsync(field), changed };
}

async function matchingScalarFields(boardId, tasks) {
  const names = new Set(tasks.flatMap(task => Object.keys(task.openProjectScalarSelections || {})));
  if (!names.size) return new Map();
  const candidates = await CustomFields.find({ boardIds: [boardId], adminOnly: { $ne: true },
    name: { $in: [...names] } }).fetchAsync();
  const byName = new Map();
  for (const field of candidates) {
    const matches = byName.get(field.name) || [];
    matches.push(field);
    byName.set(field.name, matches);
  }
  return byName;
}

function scalarFieldValue(field, selection) {
  const { type, localType, value } = selection;
  if (field.type !== localType) return undefined;
  const comment = field.settings?.openProjectCommentKey;
  if ((selection.key.startsWith('customComment') || comment?.startsWith('customComment')) &&
      comment !== selection.key) return undefined;
  const sourceType = field.settings?.openProjectScalarType;
  if (localType === 'number' && sourceType && sourceType !== type) return undefined;
  if (localType === 'text' && ((type === 'Link') !== Boolean(field.settings?.openProjectLink) ||
      (type === 'Formattable') !== Boolean(field.settings?.openProjectFormattable))) return undefined;
  if (localType === 'date' && (type === 'Date') !== Boolean(field.settings?.openProjectDateOnly)) return undefined;
  if (value === null || type === 'Link') return value;
  if (localType === 'text') return sanitizeInput(value);
  if (localType === 'date') return new Date(value);
  return value;
}

const openProjectChoiceTypes = {
  custom_options: 'CustomOption',
  versions: 'Version',
  principals: 'User',
  custom_field_items: 'CustomField::Hierarchy::Item',
};

function openProjectChoiceValue(field, refs) {
  const multi = field.type === 'dropdownMultiSelect';
  const options = field.settings.dropdownItems;
  const ids = refs.map(href => options.find(option => option.openProjectHref === href)?._id);
  if (ids.some(id => !id) || (!multi && ids.length > 1)) return undefined;
  return multi ? [...new Set(ids)] : ids[0] || '';
}

export async function planOpenProjectCustomEdits(boardId, tasks, cards, packages, sourceKey) {
  const [definitions, choiceMatches] = await Promise.all([
    matchingScalarFields(boardId, tasks), matchingOpenProjectHierarchyFields(boardId, tasks, sourceKey),
  ]);
  const choiceFields = new Map(choiceMatches.map(({ source, destination }) => [source.name, destination]));
  const byId = new Map(tasks.map(task => [String(task.externalId), task]));
  const edits = new Map();
  for (const card of cards) {
    if (card.archived) continue;
    const task = byId.get(card.syncExternalId);
    const changes = [];
    const agreed = new Set();
    for (const [name, selection] of Object.entries(task?.openProjectScalarSelections || {})) {
      const fieldMatches = (definitions.get(name) || []).filter(field => scalarFieldValue(field, selection) !== undefined);
      if (fieldMatches.length !== 1) continue;
      const [field] = fieldMatches;
      const local = card.customFields?.find(value => value._id === field._id);
      const baseline = card.syncLastSource?.openProjectCustomFields?.find(value => value._id === field._id);
      if (!local || baseline?.mapping !== JSON.stringify([selection.key, selection.type])) continue;
      const raw = packages.get(card.syncExternalId)?.[selection.key];
      if ((selection.type === 'String' && raw !== selection.value) ||
          (selection.type === 'Formattable' && raw !== null && raw?.raw !== selection.value)) continue;
      const remote = scalarFieldValue(field, selection);
      const change = openProjectCustomFieldMerge(remote, local.value, baseline.value, field.type);
      if (change && !change.changed) agreed.add(selection.key);
      if (!change?.changed || field.readOnly) continue;
      if (selection.key.startsWith('customComment')) {
        // Only the original imported comment can be edited in place.
        if (['String', 'Formattable'].includes(selection.type) && field.settings?.openProjectCommentKey === selection.key &&
            (local.value === null || typeof local.value === 'string')) {
          const value = selection.type === 'Formattable' && local.value !== null ? { raw: local.value } : local.value;
          changes.push({ key: selection.key, type: selection.type, value, field });
        }
        continue;
      }
      const [exported] = openProjectExportScalarFields({ customFields: [local] }, [field]);
      if (!exported) continue;
      const value = exported.value === null ? null : scalarWorkValue(exported.type, exported.value, selection.type);
      if (value !== undefined) changes.push({ key: selection.key, type: selection.type, value, field });
    }
    for (const [name, refs] of Object.entries(task?.openProjectHierarchySelections || {})) {
      const field = choiceFields.get(name);
      const source = task.openProjectChoiceFieldTypes?.[name];
      if (!field || !source) continue;
      const { key, resource } = source;
      const binding = createHash('sha256').update(JSON.stringify([sourceKey, key])).digest('hex');
      if (field.settings.openProjectChoiceBinding !== binding) continue;
      const local = card.customFields?.find(value => value._id === field._id);
      const baseline = card.syncLastSource?.openProjectCustomFields?.find(value => value._id === field._id);
      if (!local || baseline?.mapping !== JSON.stringify([key, resource])) continue;
      const remote = openProjectChoiceValue(field, refs);
      if (remote === undefined) continue;
      const change = openProjectCustomFieldMerge(remote, local.value, baseline.value, field.type);
      if (change && !change.changed) agreed.add(key);
      if (!change?.changed || field.readOnly) continue;
      const multi = field.type === 'dropdownMultiSelect';
      const ids = multi ? local.value : local.value === '' ? [] : [local.value];
      if (!Array.isArray(ids) || new Set(ids).size !== ids.length) continue;
      const options = field.settings.dropdownItems;
      const links = ids.map(id => ({ href: options.find(option => option._id === id)?.openProjectHref }));
      if (links.some(link => !link.href) || new Set(links.map(link => link.href)).size !== links.length) continue;
      const type = (multi ? '[]' : '') + openProjectChoiceTypes[resource];
      changes.push({ key, type, value: multi ? links : links[0] || { href: null }, linked: true, field });
    }
    // A conflicting parent may already have been dropped above. Do not
    // send its comment as an independent edit against a different value.
    const planned = new Set(changes.map(change => change.key));
    const safe = changes.filter(({ key }) => {
      if (!key.startsWith('customComment')) return true;
      const parent = key.replace('customComment', 'customField');
      if (planned.has(parent) || agreed.has(parent)) return true;
      return !card.syncLastSource.openProjectCustomFields.some(row =>
        row.mapping?.startsWith('["' + parent + '",'));
    });
    if (safe.length) edits.set(card._id, safe);
  }
  return edits;
}

export async function sameOpenProjectCustomDefinitions(boardId, fields) {
  const checks = await Promise.all(fields.map(field => CustomFields.findOneAsync({
    _id: field._id, boardIds: [boardId], ...exactFieldSelector(field, ['name', 'type', 'settings', 'adminOnly', 'readOnly']),
  }, { fields: { _id: 1 } })));
  return checks.every(Boolean);
}

function customCardFields(current, previous, task, definitions, scalarDefinitions, onConflict) {
  const next = new Map(current.map(field => [field._id, field]));
  const baseline = new Map(previous.map(field => [field._id, field]));
  const merge = (field, value, key, remoteType) => {
    const id = field._id;
    const previous = baseline.get(id);
    const mapping = key ? JSON.stringify([key, remoteType]) : undefined;
    const mappingChanged = previous?.mapping !== undefined && previous.mapping !== mapping;
    const result = openProjectCustomFieldMerge(next.get(id)?.value, value,
      mappingChanged ? undefined : previous?.value, field.type, mappingChanged);
    if (!result) {
      const incoming = openProjectCustomFieldMerge(value, value, undefined, field.type).snapshot;
      if (mappingChanged || previous?.value !== incoming) onConflict?.({ field, value, mapping, incoming });
      return;
    }
    if (result.changed) next.set(id, { _id: id, value });
    baseline.set(id, { _id: id, value: result.snapshot, ...(mapping ? { mapping } : {}) });
  };
  for (const [name, refs] of Object.entries(task?.openProjectHierarchySelections || {})) {
    const field = definitions.get(name);
    if (!field) continue;
    const sourceField = task.openProjectChoiceFieldTypes?.[name];
    const value = openProjectChoiceValue(field, refs);
    if (value !== undefined) merge(field, value, sourceField?.key, sourceField?.resource);
  }
  for (const [name, selection] of Object.entries(task?.openProjectScalarSelections || {})) {
    const matches = (scalarDefinitions.get(name) || []).map(field => ({
      field, value: scalarFieldValue(field, selection),
    })).filter(({ value }) => value !== undefined);
    if (matches.length !== 1) continue;
    const [{ field, value }] = matches;
    merge(field, value, selection.key, selection.type);
  }
  return { customFields: [...next.values()], baseline: [...baseline.values()] };
}

export async function inspectOpenProjectCustomConflicts(boardId, sourceKey, tasks, cards) {
  const [matches, scalarDefinitions] = await Promise.all([
    matchingOpenProjectHierarchyFields(boardId, tasks, sourceKey), matchingScalarFields(boardId, tasks),
  ]);
  const choiceById = new Map(matches.map(match => [match.destination._id, match]));
  const definitions = new Map(matches.map(({ source, destination, selected }) => {
    const options = destination.settings.dropdownItems;
    const known = new Set(options.map(option => option.openProjectHref));
    const additions = [...incomingChoices(source, selected)]
      .filter(([href]) => !known.has(href))
      .map(([href, option]) => ({ ...option, _id: importedChoiceId(destination._id, href) }));
    return [source.name, { ...destination, settings: { ...destination.settings, dropdownItems: [...options, ...additions] } }];
  }));
  const byId = new Map(tasks.map(task => [String(task.externalId), task]));
  const conflicts = [];
  for (const card of cards) {
    if (card.archived || card.deletedAt) continue;
    const task = byId.get(String(card.syncExternalId));
    const current = card.customFields || [];
    customCardFields(current, card.syncLastSource?.openProjectCustomFields || [], task, definitions, scalarDefinitions, change => {
      const { field } = change;
      const local = current.find(value => value._id === field._id)?.value;
      const options = ['dropdown', 'dropdownMultiSelect'].includes(field.type)
        ? new Map(dropdownPickerItems(field.settings.dropdownItems, { indent: false }).map(option => [option._id, option.name]))
        : null;
      const display = value => {
        if (value == null || value === '') return '';
        if (options) {
          return (Array.isArray(value) ? value : [value]).map(id => options.get(id) || id).join(', ');
        }
        return value instanceof Date ? value.toISOString() : String(value);
      };
      conflicts.push({ cardId: card._id, externalId: String(card.syncExternalId), field: 'openProjectCustom:' + field._id,
        customField: { ...change, local, localText: display(local), incomingText: display(change.value),
          definition: choiceById.get(field._id)?.destination || field, choice: choiceById.get(field._id) } });
    });
  }
  return conflicts;
}

export async function resolveOpenProjectCustomField(card, customField, boardId, choice, assertCurrent) {
  const { field, value, mapping, incoming, definition, choice: catalog } = customField;
  await assertCurrent();
  if (!await sameOpenProjectCustomDefinitions(boardId, [definition])) return undefined;
  if (choice === 'source' && catalog) {
    const ids = Array.isArray(value) ? value : value === '' ? [] : [value];
    const existing = new Set(definition.settings.dropdownItems.map(option => option._id));
    if (ids.some(id => !existing.has(id))) {
      const selected = new Set(field.settings.dropdownItems.filter(option => ids.includes(option._id))
        .map(option => option.openProjectHref));
      const { definition: refreshed } = await mergeOpenProjectHierarchyChoices(boardId, catalog.source, definition,
        assertCurrent, { selected, bind: catalog.bind, requireBinding: catalog.requireBinding, bindEmpty: catalog.bindEmpty });
      if (!refreshed || !ids.every(id => refreshed.settings.dropdownItems.some(option => option._id === id)) ||
          !await sameOpenProjectCustomDefinitions(boardId, [refreshed])) return undefined;
    }
  }
  const baseline = (card.syncLastSource?.openProjectCustomFields || []).filter(row => row._id !== field._id);
  baseline.push({ _id: field._id, value: incoming, ...(mapping ? { mapping } : {}) });
  const changes = { 'syncLastSource.openProjectCustomFields': baseline };
  if (choice === 'source') {
    changes.customFields = [...(card.customFields || []).filter(row => row._id !== field._id), { _id: field._id, value }];
  }
  return changes;
}

export async function previewOpenProjectHierarchySelections(boardId, tasks, cards, plan, { scoped = false, sourceKey } = {}) {
  const matches = await matchingOpenProjectHierarchyFields(boardId, tasks, sourceKey);
  let catalogsUpdated = 0;
  const definitions = new Map(matches.map(({ source, destination, selected }) => {
    if (destination.boardIds?.length !== 1) return [source.name, destination];
    const dropdownItems = destination.settings.dropdownItems.slice();
    const known = new Set(dropdownItems.map(option => option.openProjectHref));
    const incoming = incomingChoices(source, scoped ? selected : undefined);
    let changed = !scoped && dropdownItems.some(option => {
      const remote = incoming.get(option.openProjectHref);
      if (!remote) return false;
      const { set, unset } = hierarchyMetadataChanges(option, remote);
      return Object.keys(set).length > 0 || Object.keys(unset).length > 0;
    });
    for (const [href, option] of incoming) {
      if (known.has(href)) continue;
      changed = true;
      dropdownItems.push({ ...option, _id: importedChoiceId(destination._id, href) });
    }
    if (changed) catalogsUpdated++;
    return [source.name, { ...destination, settings: { ...destination.settings, dropdownItems } }];
  }));
  const scalarDefinitions = await matchingScalarFields(boardId, tasks);
  const byId = new Map(tasks.map(task => [String(task.externalId), task]));
  const archives = new Set(plan.toArchive);
  const updates = cards.filter(card => {
    if (card.archived || card.deletedAt != null || archives.has(card._id)) return false;
    const current = card.customFields || [];
    return JSON.stringify(customCardFields(current, card.syncLastSource?.openProjectCustomFields || [],
      byId.get(String(card.syncExternalId)), definitions, scalarDefinitions).customFields) !== JSON.stringify(current);
  }).map(card => card._id);
  const creations = new Set(plan.toCreate.filter(task =>
    customCardFields([], [], task, definitions, scalarDefinitions).customFields.length).map(task => String(task.externalId)));
  return { updates, creations, catalogsUpdated };
}

export async function syncOpenProjectHierarchySelections({ list, sourceKey, tasks, definitions, assertCurrent, cardScope, markChanged }) {
  const scalarDefinitions = await matchingScalarFields(list.boardId, tasks);
  if (!definitions.size && !scalarDefinitions.size) return 0;
  const byId = new Map(tasks.filter(task => task.openProjectHierarchySelections || task.openProjectScalarSelections)
    .map(task => [String(task.externalId), task]));
  if (!byId.size) return 0;
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey,
    syncSourceType: 'openproject', archived: { $ne: true }, deletedAt: null, ...cardScope };
  const cards = await fieldReadContext.exit(() => Cards.find({ ...scope, syncExternalId: { $in: [...byId.keys()] } },
    { transform: null, fields: { syncExternalId: 1, customFields: 1, syncLastSource: 1 } }).fetchAsync());
  let updated = 0;
  for (const card of cards) {
    const current = card.customFields || [];
    const previous = card.syncLastSource?.openProjectCustomFields || [];
    const { customFields, baseline } = customCardFields(current, previous, byId.get(card.syncExternalId), definitions, scalarDefinitions);
    const changed = JSON.stringify(customFields) !== JSON.stringify(current);
    if (!changed && JSON.stringify(baseline) === JSON.stringify(previous)) continue;
    await assertCurrent();
    const modified = await fieldReadContext.exit(() => Cards.updateAsync({
      ...scope, _id: card._id, syncExternalId: card.syncExternalId,
      ...exactFieldSelector(card, ['customFields', 'syncLastSource']),
    }, { $set: {
      ...(changed ? { customFields } : {}),
      'syncLastSource.openProjectCustomFields': baseline,
    } }));
    if (!modified) throw new Error('The synced card changed.');
    if (changed) {
      updated += 1;
      markChanged?.(card._id);
    }
  }
  return updated;
}
