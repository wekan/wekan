import sourceIdentity from './listSyncSourceIdentity.js';

export const MAX_NOTION_IMPORT_MARKDOWN_BYTES = 10 * 1024 * 1024;

const NOTION_ID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function isNotionId(value) {
  return typeof value === 'string' && NOTION_ID.test(value);
}

export function parseNotionApi(document) {
  if (typeof document?.source?.name !== 'string' || !Array.isArray(document.pages)) {
    throw new Error('Invalid Notion data source');
  }
  const columns = new Set(document.source.statuses || []);
  // The catalog includes empty lists. A page name alone cannot identify an
  // option, especially when an unset status falls back to a real To do list.
  const mappings = new Map();
  const ids = new Set();
  if (isNotionId(document.source.id) && Array.isArray(document.source.statusOptions)) {
    for (const option of document.source.statusOptions) {
      if (!columns.has(option?.title) || typeof option?.id !== 'string' ||
          !sourceIdentity.validNotionSyncTarget(document.source.id + '/' + option.id)) continue;
      if (ids.has(option.id) || mappings.has(option.title)) {
        mappings.clear();
        break;
      }
      ids.add(option.id);
      mappings.set(option.title, option.id);
    }
  }
  const unsupported = [];
  const omittedBodies = {
    limit: 'Notion page body exceeded the import limit.',
    permission: 'The Notion connection could not read this page body.',
    'rate-limit': 'Notion rate-limited the page body request.',
    incomplete: 'Notion returned an incomplete page body.',
  };
  const tasks = document.pages.map((page, index) => {
    if (!isNotionId(page?.id) || typeof page.title !== 'string') throw new Error('Invalid Notion page');
    const column = page.status || 'To do';
    columns.add(column);
    if (mappings.get(column) !== page.statusId) mappings.delete(column);
    if (Object.hasOwn(omittedBodies, page.bodyOmitted)) {
      unsupported.push({ path: `/pages/${index}/body`, reason: omittedBodies[page.bodyOmitted] });
    }
    return {
      ref: page.id,
      externalId: page.id,
      title: page.title || 'Untitled',
      description: [page.description, page.body].filter(value => typeof value === 'string' && value.trim()).join('\n\n'),
      column_name: column,
      ...(Array.isArray(page.relations) ? { dependencies: [
        ...page.relations.filter(isNotionId).map(ref => ({ ref, type: 'related-to' })),
        ...(Array.isArray(page.crossRelations) ? page.crossRelations.filter(link =>
          isNotionId(link?.sourceId) && isNotionId(link?.pageId)).map(link => ({
          ref: JSON.stringify([link.sourceId, link.pageId]), type: 'related-to',
          notionSourceId: link.sourceId, notionPageId: link.pageId,
        })) : []),
      ] } : {}),
      ...(Array.isArray(page.checkedRelationSourceIds) ? {
        checkedRelationSourceIds: page.checkedRelationSourceIds.filter(isNotionId),
      } : {}),
      ...(Array.isArray(page.tags) ? { tags: page.tags } : {}),
      ...(typeof page.complete === 'boolean' ? { due_complete: page.complete } : {}),
      ...(page.created ? { date_creation: page.created } : {}),
      // A linked import needs the same explicit clears as the first Sync.
      ...(isNotionId(document.source.id) ? {
        ...(page.start !== undefined ? { startDate: page.start ?? '' } : {}),
        ...(page.due !== undefined ? { dueDate: page.due ?? '' } : {}),
        ...(page.bodyOmitted || page.descriptionUnavailable ? { notionBodyOmitted: true } : {}),
      } : {}),
      ...(page.start ? { date_started: page.start } : {}),
      ...(page.due ? { date_due: page.due } : {}),
    };
  });
  return { board: { name: document.source.name }, importStatusIds: Object.fromEntries(mappings),
    columns: [...columns].map(title => ({ title })), tasks, unsupported };
}

export function addNotionSyncFields(document, tasks, fields = []) {
  const pages = new Map(document.pages.map(page => [page.id, page]));
  return tasks.map(task => {
    const page = pages.get(task.externalId);
    const result = { ...task };
    if (page?.bodyOmitted || page?.descriptionUnavailable) delete result.description;
    return {
      ...result,
      ...(fields.includes('spentTime') && Number.isFinite(page?.spentTime) && page.spentTime >= 0 ? { spentTime: page.spentTime } : {}),
      ...(fields.includes('dueComplete') && typeof page?.complete === 'boolean' ? { dueComplete: page.complete } : {}),
      ...(fields.includes('startDate') && page?.start !== undefined ? { startDate: page.start ?? '' } : {}),
      ...(fields.includes('dueDate') && page?.due !== undefined ? { dueDate: page.due ?? '' } : {}),
    };
  });
}
