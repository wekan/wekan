import { WebApp } from 'meteor/webapp';
import { Authentication } from '/server/authentication';
import { sendJsonResult } from '/server/apiMiddleware';
import { publicErrorData } from '/server/lib/apiResponseHelpers';
import { filterReadableHistoryRows } from '/server/lib/historyReadScope';
import ChangeHistory from '/models/changeHistory';
import Cards from '/models/cards';
const { FIELDS, historyFieldChange } = require('/models/lib/restCardFieldHistory');

/**
 * @operation get_card_field_history
 * @tag Cards
 * @summary Get a card's date or list changes
 * @param {string} boardId the board ID
 * @param {string} cardId the card ID
 * @return_type [{date: string, userId: string, oldValue: string, newValue: string}]
 */
WebApp.handlers.get('/api/boards/:boardId/cards/:cardId/history', async function(req, res) {
  try {
    Authentication.checkLoggedIn(req.userId);
    const { boardId, cardId } = req.params;
    if (!(await filterReadableHistoryRows([{ boardId, cardId }], req.userId)).length) {
      sendJsonResult(res, { code: 403, data: { error: 'Card history is outside your access' } });
      return;
    }
    const card = await Cards.findOneAsync({ _id: cardId, boardId, deletedAt: null }, { fields: { _id: 1 } });
    if (!card) {
      sendJsonResult(res, { code: 404, data: { error: 'Card not found' } });
      return;
    }
    const { field = 'dueAt', limit = '100', offset = '0' } = req.query;
    if (!FIELDS.includes(field) || typeof limit !== 'string' || typeof offset !== 'string' ||
        !/^[1-9]\d{0,2}$/.test(limit) || Number(limit) > 500 || !/^\d{1,9}$/.test(offset)) {
      sendJsonResult(res, { code: 400, data: { error: 'Invalid history field, limit or offset' } });
      return;
    }
    const selector = { boardId, entityType: 'card', entityId: cardId,
      group: field === 'listId' ? 'position' : 'dates' };
    if (field !== 'listId') selector.$or = [{ 'previousContent.field': field }, { 'newContent.field': field }];
    const cursor = ChangeHistory.rawCollection().find(selector, {
      sort: { createdAt: -1, _id: -1 },
      projection: { createdAt: 1, userId: 1, previousContent: 1, newContent: 1 },
    });
    const data = [];
    let seen = 0;
    try {
      for await (const row of cursor) {
        // Position rows from a cross-board move can contain a list on a
        // different board. Do not expose that list without checking its board.
        if (field === 'listId' && [row.previousContent, row.newContent]
          .some(content => content?.boardId && content.boardId !== boardId)) continue;
        const change = historyFieldChange(row, field);
        if (!change || seen++ < Number(offset)) continue;
        data.push(change);
        if (data.length === Number(limit)) break;
      }
    } finally { await cursor.close(); }
    sendJsonResult(res, { code: 200, data });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});
