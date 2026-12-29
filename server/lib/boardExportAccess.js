'use strict';

// Board-wide exporters need both the field check and the board scope check.
// Keep the viewer on this exporter for the independent check at build time.
async function authorizeBoardExport(exporter, user) {
  const { assertFieldExport } = require('/server/lib/adminOnlyCustomFields');
  const { ReactiveCache } = require('/imports/reactiveCache');
  const { canExportBoardData } = require('/models/lib/exportAccess');
  exporter._customFieldViewerId = user?._id;
  await assertFieldExport(exporter._boardId, exporter._customFieldViewerId);
  const board = await ReactiveCache.getBoard(exporter._boardId);
  return canExportBoardData(board, user);
}

module.exports = { authorizeBoardExport };
