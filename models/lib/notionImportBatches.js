export function mergeNotionImportBatch(previous, batch) {
  const priorPages = new Map((previous?.pages || []).map(page => [page.id, page]));
  return {
    source: batch.source,
    pages: batch.pages.map(page => {
      const prior = priorPages.get(page.id);
      if (page.bodyOmitted !== 'limit' || !page.lastEdited || prior?.lastEdited !== page.lastEdited ||
          typeof prior.body !== 'string' || prior.bodyOmitted) return page;
      const { bodyOmitted, ...rest } = page;
      return { ...rest, body: prior.body };
    }),
  };
}

export function nextNotionImportCursor(previous, batch, cursor) {
  if (!cursor || !previous) return batch.nextImportBodyAfter;
  const previousEdits = new Map(previous.pages.map(page => [page.id, page.lastEdited]));
  const needsEarlierPage = batch.pages.some(page => page.bodyOmitted === 'limit' && page.lastEdited &&
    page.id.localeCompare(cursor, 'en') <= 0 && previousEdits.get(page.id) !== page.lastEdited);
  return needsEarlierPage ? '' : batch.nextImportBodyAfter;
}

export async function fetchNotionImportBatches(fetchBatch, maxBatches = 8, {
  progress, onProgress,
} = {}) {
  let cursor = progress?.cursor || '';
  let document = progress?.document || null;
  for (let count = 0; count < maxBatches; count += 1) {
    const batch = await fetchBatch(cursor);
    const next = nextNotionImportCursor(document, batch, cursor);
    document = mergeNotionImportBatch(document, batch);
    await onProgress?.({ cursor: next, document });
    if (next === null || next === cursor) break;
    cursor = next;
  }
  return document;
}
