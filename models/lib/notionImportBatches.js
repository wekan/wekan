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
