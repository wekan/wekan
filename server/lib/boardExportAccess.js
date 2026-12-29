'use strict';

// Board-wide exporters need both the field check and the board scope check.
// Keep the viewer on this exporter for the independent check at build time.
async function checkExport(exporter, user, chart) {
  const { assertFieldExport } = require('/server/lib/adminOnlyCustomFields');
  const { ReactiveCache } = require('/imports/reactiveCache');
  const { canExportBoardData } = require('/models/lib/exportAccess');
  exporter._customFieldViewerId = user?._id;
  await assertFieldExport(exporter._boardId, exporter._customFieldViewerId);
  if (chart) exporter.userId = user?._id || null;
  const board = await ReactiveCache.getBoard(exporter._boardId);
  return canExportBoardData(board, user, chart ? exporter._chartKey : null);
}

// Only chart loaders scope Scrum data to the viewer. A chart key on a
// board-wide exporter must never enable that exception.
const authorizeBoardExport = (exporter, user) => checkExport(exporter, user, false);
const authorizeChartExport = (exporter, user) => checkExport(exporter, user, true);

module.exports = { authorizeBoardExport, authorizeChartExport };
