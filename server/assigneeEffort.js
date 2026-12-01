import { Meteor } from 'meteor/meteor';
import { check, Match } from 'meteor/check';
import { WebApp } from 'meteor/webapp';
import { sendJsonResult } from '/server/apiMiddleware';
import { saveAssigneeEffortSettings, setAssigneeEffort } from '/server/lib/assigneeEffort';

Meteor.methods({
  async 'assigneeEffort.settings'(boardId, settings) {
    check(boardId, String);
    check(settings, { enabled: Boolean, unit: String, writers: String });
    await saveAssigneeEffortSettings(this.userId, boardId, settings);
  },
  async 'assigneeEffort.set'(boardId, cardId, assigneeId, values) {
    check(boardId, String);
    check(cardId, String);
    check(assigneeId, String);
    check(values, Match.OneOf(null, { estimated: Number, remaining: Number }));
    await setAssigneeEffort(this.userId, boardId, cardId, assigneeId, values);
  },
});

WebApp.handlers.put('/api/boards/:boardId/cards/:cardId/assignee-effort/:assigneeId', async (req, res) => {
  try {
    const { boardId, cardId, assigneeId } = req.params;
    const values = req.body?.clear === true ? null : (req.body || {});
    await setAssigneeEffort(req.userId, boardId, cardId, assigneeId, values);
    return sendJsonResult(res, { code: 200, data: { _id: cardId, userId: assigneeId } });
  } catch (error) {
    const code = [400, 403, 404, 409].includes(error.error) ? error.error : 500;
    return sendJsonResult(res, { code, data: { error: code === 500 ? 'Unable to save effort' : error.reason } });
  }
});
