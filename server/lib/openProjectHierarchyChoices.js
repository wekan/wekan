import { createHash } from 'node:crypto';
import CustomFields from '/models/customFields';
import Cards from '/models/cards';
import { fieldReadContext } from '/server/lib/adminFieldReadContext';
const { exactFieldSelector } = require('/models/lib/exactFieldSelector');


export async function mergeOpenProjectHierarchyChoices(boardId, source, destination, assertCurrent = async () => {}) {
  const current = destination.settings?.dropdownItems;
  if (destination.boardIds?.length !== 1 || !current?.length ||
      !current.every(option => option?.openProjectHref?.startsWith('/api/v3/custom_field_items/'))) return destination;

  const field = { _id: destination._id, boardIds: [boardId], type: destination.type, name: destination.name };
  const incoming = new Map(source.settings.dropdownItems.map(option => [option.openProjectHref, option]));
  const metadataKeys = ['openProjectWeight', 'openProjectParentHref', 'openProjectLabel', 'openProjectShort'];
  for (const [index, option] of current.entries()) {
    const remote = incoming.get(option.openProjectHref);
    if (!remote) continue;
    const path = `settings.dropdownItems.${index}`;
    const set = Object.fromEntries(metadataKeys
      .filter(key => remote[key] !== undefined && remote[key] !== option[key])
      .map(key => [`${path}.${key}`, remote[key]]));
    const unset = {};
    if (remote.openProjectUnweighted && option.openProjectWeight !== undefined) unset[`${path}.openProjectWeight`] = '';
    if (remote.openProjectUnweighted && !option.openProjectUnweighted) set[`${path}.openProjectUnweighted`] = true;
    if (remote.openProjectWeight !== undefined && option.openProjectUnweighted) unset[`${path}.openProjectUnweighted`] = '';
    if (Object.keys(set).length || Object.keys(unset).length) {
      await assertCurrent();
      await CustomFields.direct.updateAsync({
        ...field, [`${path}._id`]: option._id, [`${path}.openProjectHref`]: option.openProjectHref,
      }, { ...(Object.keys(set).length ? { $set: set } : {}), ...(Object.keys(unset).length ? { $unset: unset } : {}) });
    }
  }
  const known = new Set(current.map(option => option.openProjectHref));
  for (const [href, option] of incoming) {
    if (known.has(href)) continue;
    // A conditional append retains concurrent edits and makes re-imports idempotent.
    const id = createHash('sha256').update(JSON.stringify([destination._id, href])).digest('hex');
    await assertCurrent();
    await CustomFields.direct.updateAsync({ ...field, 'settings.dropdownItems.openProjectHref': { $ne: href } },
      { $push: { 'settings.dropdownItems': { ...option, _id: id } } });
  }
  return CustomFields.findOneAsync(field);
}

export async function syncOpenProjectHierarchySelections({ list, sourceKey, tasks, definitions, assertCurrent }) {
  if (!definitions.size) return 0;
  const byId = new Map(tasks.filter(task => task.openProjectHierarchySelections)
    .map(task => [String(task.externalId), task.openProjectHierarchySelections]));
  if (!byId.size) return 0;
  const scope = { boardId: list.boardId, listId: list._id, syncSourceKey: sourceKey,
    syncSourceType: 'openproject', archived: { $ne: true }, deletedAt: null };
  const cards = await fieldReadContext.exit(() => Cards.find({ ...scope, syncExternalId: { $in: [...byId.keys()] } },
    { transform: null, fields: { syncExternalId: 1, customFields: 1 } }).fetchAsync());
  let updated = 0;
  for (const card of cards) {
    const current = card.customFields || [];
    const next = new Map(current.map(field => [field._id, field]));
    for (const [name, refs] of Object.entries(byId.get(card.syncExternalId))) {
      const field = definitions.get(name);
      if (!field) continue;
      if (!refs.length) {
        next.delete(field._id);
        continue;
      }
      const options = field.settings.dropdownItems;
      const ids = refs.map(href => options.find(option => option.openProjectHref === href)?._id);
      if (ids.some(id => !id) || (field.type === 'dropdown' && ids.length !== 1)) continue;
      const value = field.type === 'dropdown' ? ids[0] : [...new Set(ids)];
      if (JSON.stringify(next.get(field._id)?.value) !== JSON.stringify(value)) next.set(field._id, { _id: field._id, value });
    }
    const customFields = [...next.values()];
    if (JSON.stringify(customFields) === JSON.stringify(current)) continue;
    await assertCurrent();
    const modified = await fieldReadContext.exit(() => Cards.updateAsync({
      ...scope, _id: card._id, syncExternalId: card.syncExternalId,
      ...exactFieldSelector(card, ['customFields']),
    }, { $set: { customFields } }));
    if (!modified) throw new Error('The synced card changed.');
    updated += 1;
  }
  return updated;
}
