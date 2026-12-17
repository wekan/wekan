// The source adapters decide what each document means; this writer owns the
// repeated persistence and old-id -> new-id bookkeeping.
export async function writeImportedEntity(collection, document, options = {}) {
  // Every WeKan schema's createdAt autoValue replaces the value on insert, so
  // a creation date carried by the source (#1992) was silently reset to the
  // import time. An importer can also preserve an explicit modification
  // date. Capture both before collection2 cleans the document in place.
  const dates = {};
  const timestampFields = options.preserveModifiedAt ? ['createdAt', 'modifiedAt'] : ['createdAt'];
  for (const field of timestampFields) {
    const value = document?.[field];
    if (value instanceof Date && Number.isFinite(value.getTime())) dates[field] = value;
  }
  // An empty description in a Sync baseline is a known value. Removing it
  // would turn a later source-only edit into a first-read conflict.
  const id = options.preserveEmptyStrings
    ? await collection.direct.insertAsync(document, { removeEmptyStrings: false })
    : await collection.direct.insertAsync(document);
  if (Object.keys(dates).length && typeof collection.rawCollection === 'function') {
    await collection.rawCollection().updateOne({ _id: id }, { $set: dates });
  }
  if (options.touch) {
    await collection.direct.updateAsync(id, { $set: options.touch });
  }
  if (options.ids && options.sourceId != null) {
    options.ids[options.sourceId] = id;
  }
  return id;
}

// The new board's id and the import run that creates it, both chosen before
// the first write (server/lib/importRuns.js). Every creator spreads this into
// the board it inserts, so an import that stops halfway leaves a board its run
// names and that names its run - the one an administrator may later discard.
// Without a run (the client simulation) the board gets an id as before.
export function plannedBoardFields(creator) {
  const run = creator && creator.importRun;
  if (!run || typeof run.boardId !== 'string' || typeof run.runId !== 'string') return {};
  return { _id: run.boardId, importRunId: run.runId,
    ...(creator.importSyncSource ? { importSyncSource: creator.importSyncSource } : {}) };
}

// Run normalized source stages in order and carry the created board id into
// every later writer. Missing collection arrays normalize to empty arrays.
export async function runImportPipeline(creator, board, stages) {
  if (!board || typeof board !== 'object' || Array.isArray(board)) {
    throw new TypeError('Imported board must be an object');
  }
  let boardId;
  for (const stage of stages) {
    const input = stage.source ? board[stage.source] || [] : board;
    const result = await creator[stage.method](input, boardId);
    if (stage.createsBoard) boardId = result;
  }
  if (!boardId) throw new Error('Import pipeline did not create a board');
  return boardId;
}
