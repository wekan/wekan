import { createHash } from 'node:crypto';
import CustomFields from '/models/customFields';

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
