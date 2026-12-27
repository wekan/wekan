import { Meteor } from 'meteor/meteor';
import { WebApp } from 'meteor/webapp';
import { Random } from 'meteor/random';
import { Authentication } from '/server/authentication';
import { sendJsonResult } from '/server/apiMiddleware';
import { ReactiveCache } from '/imports/reactiveCache';
import Activities from '/models/activities';
import Cards from '/models/cards';
import CustomFields from '/models/customFields';
import { ensureIndex } from '/server/lib/mongoStartup';
const { collectionWriteSucceeded } = require('/server/lib/collectionWriteOutcome');

async function customFieldCreation(userId, doc) {
  await Activities.insertAsync({
    userId,
    activityType: 'createCustomField',
    boardId: doc.boardIds[0],
    customFieldId: doc._id,
  });
}

async function customFieldDeletion(userId, doc) {
  await Activities.insertAsync({
    userId,
    activityType: 'deleteCustomField',
    boardId: doc.boardIds[0],
    customFieldId: doc._id,
  });
}

async function customFieldEdit(userId, doc, boardId) {
  // #5390: deleting a custom field from a board ($pull boardIds) calls this; an
  // activity may not exist (e.g. the field never had a value set), so guard the
  // lookup instead of dereferencing `.value` on undefined, which threw and
  // aborted the whole delete.
  const activity = await ReactiveCache.getActivity({ customFieldId: doc._id, boardId });
  const customFieldValue = activity ? activity.value : undefined;
  await Activities.insertAsync({
    userId,
    activityType: 'setCustomField',
    boardId,
    customFieldId: doc._id,
    customFieldValue,
    listId: doc.listId,
    swimlaneId: doc.swimlaneId,
  });
}

Meteor.startup(async () => {
  await ensureIndex(CustomFields, { modifiedAt: -1 });
  await ensureIndex(CustomFields, { boardIds: 1 });
});

CustomFields.after.insert(async (userId, doc) => {
  await customFieldCreation(userId, doc);

  if (doc.alwaysOnCard) {
    CustomFields.addToAllCards(doc);
  }
});

CustomFields.before.update(async (userId, doc, fieldNames, modifier) => {
  if (fieldNames.includes('boardIds') && typeof modifier.$pull?.boardIds === 'string') {
    await Cards.updateAsync(
      { boardId: modifier.$pull.boardIds, 'customFields._id': doc._id },
      { $pull: { customFields: { _id: doc._id } } },
      { multi: true },
    );
    await customFieldEdit(userId, doc, modifier.$pull.boardIds);
    await Activities.removeAsync({
      customFieldId: doc._id,
      boardId: modifier.$pull.boardIds,
      listId: doc.listId,
      swimlaneId: doc.swimlaneId,
    });
  } else if (fieldNames.includes('boardIds') && modifier.$push) {
    await Activities.insertAsync({
      userId,
      activityType: 'createCustomField',
      boardId: modifier.$push.boardIds,
      customFieldId: doc._id,
    });
  }
});

CustomFields.after.update(async function(userId, doc, fields, modifier) {
  if (modifier?.$pull?.boardIds) return;
  if (doc.alwaysOnCard && collectionWriteSucceeded(this)) {
    await CustomFields.addToAllCards(doc);
  }
});

CustomFields.before.remove(async (userId, doc) => {
  if (doc.boardIds.length !== 1) throw new Meteor.Error(403, 'Shared field requires board-scoped removal');
  await customFieldDeletion(userId, doc);
  await Activities.removeAsync({
    boardId: doc.boardIds[0],
    customFieldId: doc._id,
  });

  await Cards.updateAsync(
    { boardId: { $in: doc.boardIds }, 'customFields._id': doc._id },
    { $pull: { customFields: { _id: doc._id } } },
    { multi: true },
  );
});

WebApp.handlers.get('/api/boards/:boardId/custom-fields', async function(req, res) {
  const paramBoardId = req.params.boardId;
  await Authentication.checkBoardAccess(req.userId, paramBoardId);
  sendJsonResult(res, {
    code: 200,
    data: (await ReactiveCache.getCustomFields({ boardIds: { $in: [paramBoardId] } })).map(cf => ({
      _id: cf._id,
      name: cf.name,
      type: cf.type,
    })),
  });
});

WebApp.handlers.get('/api/boards/:boardId/custom-fields/:customFieldId', async function(req, res) {
  const paramBoardId = req.params.boardId;
  const paramCustomFieldId = req.params.customFieldId;
  await Authentication.checkBoardAccess(req.userId, paramBoardId);
  const customField = await ReactiveCache.getCustomField({
    _id: paramCustomFieldId,
    boardIds: { $in: [paramBoardId] },
  });
  // 404, not a 200 with an empty body (#6862).
  if (!customField) {
    sendJsonResult(res, { code: 404, data: { error: 'Custom field not found' } });
    return;
  }
  sendJsonResult(res, { code: 200, data: customField });
});

WebApp.handlers.post('/api/boards/:boardId/custom-fields', async function(req, res) {
  const paramBoardId = req.params.boardId;
  await Authentication.checkBoardWriteAccess(req.userId, paramBoardId);
  const board = await ReactiveCache.getBoard(paramBoardId);
  const id = await CustomFields.direct.insertAsync({
    name: req.body.name,
    type: req.body.type,
    settings: req.body.settings,
    showOnCard: req.body.showOnCard,
    automaticallyOnCard: req.body.automaticallyOnCard,
    showLabelOnMiniCard: req.body.showLabelOnMiniCard,
    showSumAtTopOfList: req.body.showSumAtTopOfList,
    boardIds: [board._id],
  });

  const customField = await ReactiveCache.getCustomField({
    _id: id,
    boardIds: { $in: [paramBoardId] },
  });
  // GHSA-6jr3-42jf-vhm5: the createCustomField activity records the session
  // identity, not an `authorId` the caller chose for itself. A body that still
  // names somebody else is the attempt, and is recorded for Admin Panel /
  // Problems the same way the card paths record it.
  try {
    const claimed = req.body && req.body.authorId;
    if (claimed && String(claimed) !== String(req.userId)) {
      require('/server/lib/securityLog').record({
        key: 'spoofing.author', action: 'ignored', source: 'POST custom-fields',
        userId: req.userId,
        detail: `ignored authorId "${claimed}" from the body; recorded the session instead`,
      });
    }
  } catch (e) { /* logging must never break the guard */ }
  await customFieldCreation(req.userId, customField);

  sendJsonResult(res, {
    code: 200,
    data: {
      _id: id,
    },
  });
});

// A definition (including dropdown options) belongs to every linked board.
// Pin the checked ownership array in the write to reject concurrent sharing.
async function checkFieldOwners(userId, boardId, field) {
  try {
    for (const id of new Set(field.boardIds)) {
      if (id !== boardId) await Authentication.checkBoardWriteAccess(userId, id);
      if (field.adminOnly) await Authentication.checkBoardAdmin(userId, id);
    }
  } catch (error) {
    try {
      require('/server/lib/securityLog').record({
        key: 'authz.shared-field', action: 'blocked', source: 'rest:customFields', userId,
        detail: 'Shared custom field write refused.',
      });
    } catch (e) { /* logging must never break the guard */ }
    throw error;
  }
}

WebApp.handlers.put('/api/boards/:boardId/custom-fields/:customFieldId', async function(req, res) {
  const paramBoardId = req.params.boardId;
  const paramFieldId = req.params.customFieldId;
  await Authentication.checkBoardWriteAccess(req.userId, paramBoardId);

  const boardScopedField = {
    _id: paramFieldId,
    boardIds: { $in: [paramBoardId] },
  };
  // A custom field that is not on this board is 404, whatever the body holds -
  // not a 200 for an update that matched nothing.
  const definition = await ReactiveCache.getCustomField(boardScopedField);
  if (!definition) {
    sendJsonResult(res, { code: 404, data: { error: 'Custom field not found' } });
    return;
  }

  // Validate and save the requested fields together so a rejected value cannot
  // leave earlier fields persisted from the same request.
  const set = {};
  for (const field of [
    'name', 'type', 'settings', 'showOnCard', 'automaticallyOnCard',
    'alwaysOnCard', 'showLabelOnMiniCard', 'showSumAtTopOfList',
  ]) {
    if (Object.prototype.hasOwnProperty.call(req.body, field)) {
      set[field] = req.body[field];
    }
  }
  if (Object.keys(set).length > 0) {
    // Run the same alwaysOnCard hook as edits from Card Settings.
    await checkFieldOwners(req.userId, paramBoardId, definition);
    boardScopedField.boardIds.$eq = definition.boardIds;
    if (await CustomFields.updateAsync(boardScopedField, { $set: set }) === 0) {
      sendJsonResult(res, { code: 404, data: { error: 'Custom field not found' } });
      return;
    }
  }

  sendJsonResult(res, {
    code: 200,
    data: { _id: paramFieldId },
  });
});

WebApp.handlers.post('/api/boards/:boardId/custom-fields/:customFieldId/dropdown-items', async function(req, res) {
  const paramBoardId = req.params.boardId;
  const paramCustomFieldId = req.params.customFieldId;
  await Authentication.checkBoardWriteAccess(req.userId, paramBoardId);
  const paramItems = req.body.items;
  const field = await ReactiveCache.getCustomField({ _id: paramCustomFieldId, boardIds: { $in: [paramBoardId] } });
  if (!field) {
    sendJsonResult(res, { code: 404, data: { error: 'Custom field not found' } });
    return;
  }

  if (Object.prototype.hasOwnProperty.call(req.body, 'items') && Array.isArray(paramItems)) {
    await checkFieldOwners(req.userId, paramBoardId, field);
    const updated = await CustomFields.direct.updateAsync(
      {
        $and: [{ boardIds: field.boardIds }],
        _id: paramCustomFieldId,
        boardIds: { $in: [paramBoardId] },
      },
      {
        $push: {
          'settings.dropdownItems': {
            $each: paramItems
              .filter(name => typeof name === 'string')
              .map(name => ({
                _id: Random.id(6),
                name,
              })),
          },
        },
      },
    );
    if (updated === 0) {
      sendJsonResult(res, { code: 404, data: { error: 'Custom field not found' } });
      return;
    }
  }

  sendJsonResult(res, {
    code: 200,
    data: { _id: paramCustomFieldId },
  });
});

WebApp.handlers.put(
  '/api/boards/:boardId/custom-fields/:customFieldId/dropdown-items/:dropdownItemId',
  async function(req, res) {
    const paramBoardId = req.params.boardId;
    const paramDropdownItemId = req.params.dropdownItemId;
    const paramCustomFieldId = req.params.customFieldId;
    await Authentication.checkBoardWriteAccess(req.userId, paramBoardId);
    const paramName = req.body.name;
    // The item has to be one of this board's field's items: the update below
    // matches nothing otherwise, and that was answered 200.
    const field = await ReactiveCache.getCustomField({ _id: paramCustomFieldId, boardIds: { $in: [paramBoardId] } });
    const itemIndex = ((field && field.settings && field.settings.dropdownItems) || []).findIndex(item => item && item._id === paramDropdownItemId);
    if (itemIndex === -1) {
      sendJsonResult(res, { code: 404, data: { error: 'Dropdown item not found' } });
      return;
    }

    if (Object.prototype.hasOwnProperty.call(req.body, 'name')) {
      // An explicit index also works when validation previews the modifier
      // without positional match information. Match the ID at that index so
      // a concurrent removal/reorder cannot rename a different option.
      await checkFieldOwners(req.userId, paramBoardId, field);
      const updated = await CustomFields.direct.updateAsync(
        {
          $and: [{ boardIds: field.boardIds }],
          _id: paramCustomFieldId,
          boardIds: { $in: [paramBoardId] },
          [`settings.dropdownItems.${itemIndex}._id`]: paramDropdownItemId,
        },
        {
          $set: {
            [`settings.dropdownItems.${itemIndex}.name`]: paramName,
          },
        },
      );
      if (updated === 0) {
        sendJsonResult(res, { code: 404, data: { error: 'Dropdown item not found' } });
        return;
      }
    }

    sendJsonResult(res, {
      code: 200,
      data: { _id: paramDropdownItemId },
    });
  },
);

WebApp.handlers.delete(
  '/api/boards/:boardId/custom-fields/:customFieldId/dropdown-items/:dropdownItemId',
  async function(req, res) {
    const paramBoardId = req.params.boardId;
    const paramCustomFieldId = req.params.customFieldId;
    const paramDropdownItemId = req.params.dropdownItemId;
    await Authentication.checkBoardWriteAccess(req.userId, paramBoardId);

    const field = await ReactiveCache.getCustomField({ _id: paramCustomFieldId, boardIds: { $in: [paramBoardId] } });
    if (!field) {
      sendJsonResult(res, { code: 404, data: { error: 'Dropdown item not found' } });
      return;
    }
    await checkFieldOwners(req.userId, paramBoardId, field);
    const updated = await CustomFields.direct.updateAsync(
      {
        $and: [{ boardIds: field.boardIds }],
        _id: paramCustomFieldId,
        boardIds: { $in: [paramBoardId] },
        'settings.dropdownItems._id': paramDropdownItemId,
      },
      {
        $pull: {
          'settings.dropdownItems': { _id: paramDropdownItemId },
        },
      },
    );
    if (updated === 0) {
      sendJsonResult(res, { code: 404, data: { error: 'Dropdown item not found' } });
      return;
    }

    sendJsonResult(res, {
      code: 200,
      data: { _id: paramCustomFieldId },
    });
  },
);

WebApp.handlers.delete('/api/boards/:boardId/custom-fields/:customFieldId', async function(req, res) {
  const paramBoardId = req.params.boardId;
  await Authentication.checkBoardWriteAccess(req.userId, paramBoardId);
  const id = req.params.customFieldId;
  const field = await ReactiveCache.getCustomField({ _id: id, boardIds: { $in: [paramBoardId] } });
  if (!field) {
    sendJsonResult(res, { code: 404, data: { error: 'Custom field not found' } });
    return;
  }
  if (field.adminOnly) await Authentication.checkBoardAdmin(req.userId, paramBoardId);
  const removed = field.boardIds.length > 1
    ? await CustomFields.updateAsync({ _id: id, boardIds: { $in: [paramBoardId] }, $and: [{ boardIds: field.boardIds }] },
      { $pull: { boardIds: paramBoardId } })
    : await CustomFields.removeAsync({ _id: id, boardIds: { $in: [paramBoardId] }, $and: [{ boardIds: field.boardIds }] });
  if (removed === 0) {
    sendJsonResult(res, { code: 404, data: { error: 'Custom field not found' } });
    return;
  }
  sendJsonResult(res, {
    code: 200,
    data: {
      _id: id,
    },
  });
});
