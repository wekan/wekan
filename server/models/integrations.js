import { Meteor } from 'meteor/meteor';
import { WebApp } from 'meteor/webapp';
import { Authentication } from '/server/authentication';
import { sendJsonResult } from '/server/apiMiddleware';
import { ReactiveCache } from '/imports/reactiveCache';
import Integrations from '/models/integrations';
import { validateAttachmentUrl } from '/models/lib/attachmentUrlValidation';
import { ensureIndex } from '/server/lib/mongoStartup';
const { normalizeDeliverySettings } = require('/models/lib/notificationDelivery');
// ErrorBleed: refusals answer with their real status and a safe message.
const { publicErrorData } = require('/server/lib/apiResponseHelpers');

Meteor.startup(async () => {
  await ensureIndex(Integrations, { modifiedAt: -1 });
  await ensureIndex(Integrations, { boardId: 1 });
});

// HookUrlBleed, REST sibling (IntegrationBleed area): the board publication
// sends an integration's URL to the board's admins only, because a
// Slack/Mattermost/Teams incoming-webhook URL carries its secret in the path
// (tests/webhookUrlPublication.test.cjs). These two REST reads let any member
// who reads the whole board - read-only and comment-only members included -
// receive that same URL. Board admins and site admins still get everything but
// the token; everybody else gets exactly what the publication gives them. Not
// recorded in Admin Panel -> Problems: an API client of an ordinary member
// reaches this in normal use, so it is not an attempt.
async function integrationFieldsFor(userId, boardId) {
  const board = await ReactiveCache.getBoard(boardId);
  const boardAdmin = ((board && board.members) || []).some(
    m => m.userId === userId && m.isActive && m.isAdmin,
  );
  const siteAdmin = !boardAdmin && !!(await ReactiveCache.getUser({ _id: userId, isAdmin: true }));
  return boardAdmin || siteAdmin ? { token: 0, signingSecret: 0 } : { boardId: 1, enabled: 1, activities: 1 };
}


// Admin Panel / Settings / Features / Turn off all webhooks
// (models/lib/webhooksSwitch.js): while it is on, these routes add and change
// no webhook. Asked after the caller's board-admin check, so only somebody who
// could otherwise write it is told - and recorded, because no screen offers
// the write then. 403 'webhooks-disabled'. DELETE stays allowed: the cleanup.
async function refusedWhileWebhooksOff(req, res, route) {
  const { webhooksOff, recordWebhookWriteRefused } = require('/server/webhooksSwitch');
  if (!(await webhooksOff())) return false;
  recordWebhookWriteRefused({ userId: req.userId, source: `rest:${route}`,
    detail: `REST ${route} on board ${req.params && req.params.boardId} while webhooks are turned off.` });
  const { WEBHOOKS_DISABLED } = require('/models/lib/webhooksSwitch');
  sendJsonResult(res, { code: 403, data: { ...WEBHOOKS_DISABLED } });
  return true;
}

WebApp.handlers.get('/api/boards/:boardId/integrations', async function(req, res) {
  try {
    const paramBoardId = req.params.boardId;
    await Authentication.checkBoardAccess(req.userId, paramBoardId);
    const fields = await integrationFieldsFor(req.userId, paramBoardId);

    const data = (await ReactiveCache.getIntegrations(
      { boardId: paramBoardId },
      { fields },
    )).map(function(doc) {
      return doc;
    });

    sendJsonResult(res, { code: 200, data });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

WebApp.handlers.get('/api/boards/:boardId/integrations/:intId', async function(req, res) {
  try {
    const paramBoardId = req.params.boardId;
    const paramIntId = req.params.intId;
    await Authentication.checkBoardAccess(req.userId, paramBoardId);
    const fields = await integrationFieldsFor(req.userId, paramBoardId);

    const integration = await ReactiveCache.getIntegration(
      { _id: paramIntId, boardId: paramBoardId },
      { fields },
    );
    // 404, not a 200 with an empty body (#6862).
    if (!integration) {
      sendJsonResult(res, { code: 404, data: { error: 'Integration not found' } });
      return;
    }
    sendJsonResult(res, { code: 200, data: integration });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

const { CHANGED_FIELDS } = require('/models/lib/webhookChangedFields');

function webhookOptions(body) {
  const { signingSecret, changedFields } = body;
  if (signingSecret !== undefined && signingSecret !== null &&
      (typeof signingSecret !== 'string' || signingSecret.length > 1024)) return null;
  if (changedFields !== undefined && (!Array.isArray(changedFields) ||
      changedFields.length > Object.keys(CHANGED_FIELDS).length ||
      !changedFields.every(field => typeof field === 'string' && Object.hasOwn(CHANGED_FIELDS, field)))) return null;
  return { signingSecret, changedFields };
}

WebApp.handlers.post('/api/boards/:boardId/integrations', async function(req, res) {
  try {
    const paramBoardId = req.params.boardId;
    await Authentication.checkBoardAdmin(req.userId, paramBoardId);
    if (await refusedWhileWebhooksOff(req, res, 'POST /api/boards/:boardId/integrations')) return;

    const options = webhookOptions(req.body);
    if (!options) {
      sendJsonResult(res, { code: 400, data: { error: 'invalid-webhook-options' } });
      return;
    }

    // SSRF protection: block webhook URLs that resolve to private/loopback/
    // link-local addresses (e.g. cloud metadata at 169.254.169.254) before the
    // URL is ever stored and delivered server-side. See GHSA-hc3x-hq3m-663q.
    // ...unless a site admin listed it as an internal destination.
    const validation = (await require('/server/webhookInternalHosts').webhookHostIsInternalAllowed(req.body.url))
      ? { valid: true } : await validateAttachmentUrl(req.body.url);
    if (!validation.valid) {
      sendJsonResult(res, {
        code: 400,
        data: { error: 'invalid-webhook-url', reason: validation.reason },
      });
      return;
    }

    const id = await Integrations.insertAsync({
      userId: req.userId,
      boardId: paramBoardId,
      url: req.body.url,
      ...(options.signingSecret ? { signingSecret: options.signingSecret } : {}),
      ...(options.changedFields ? { changedFields: options.changedFields } : {}),
    });

    sendJsonResult(res, {
      code: 200,
      data: {
        _id: id,
      },
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

// An integration that is not on THIS board (a wrong id, or the id of another board's
// integration) answers 404, as GET does (#6862). The write routes used to answer 200 -
// PUT with the requested id, the activities routes with `data: null` - for an update
// that changed nothing, so a client could not tell it from a success. Checked after
// board-admin authorization, so it tells nobody without that right anything.
async function integrationOr404(res, boardId, intId) {
  const integration = await ReactiveCache.getIntegration(
    { _id: intId, boardId },
    { fields: { _id: 1 } },
  );
  if (!integration) {
    sendJsonResult(res, { code: 404, data: { error: 'Integration not found' } });
    return null;
  }
  return integration;
}

WebApp.handlers.put('/api/boards/:boardId/integrations/:intId', async function(req, res) {
  try {
    const paramBoardId = req.params.boardId;
    const paramIntId = req.params.intId;
    await Authentication.checkBoardAdmin(req.userId, paramBoardId);
    if (!(await integrationOr404(res, paramBoardId, paramIntId))) return;
    if (await refusedWhileWebhooksOff(req, res, 'PUT /api/boards/:boardId/integrations/:intId')) return;

    const options = webhookOptions(req.body);
    if (!options) {
      sendJsonResult(res, { code: 400, data: { error: 'invalid-webhook-options' } });
      return;
    }

    // #3695: how this webhook delivers - { webhook: { text, fields, grouping,
    // schedule, ... } }, or null to inherit the board / Admin Panel default
    // (models/lib/notificationDelivery.js). Validated before ANY field is
    // written, so a refused request changes nothing.
    let notificationDelivery;
    if (req.body.hasOwnProperty('notificationDelivery')) {
      try {
        notificationDelivery = normalizeDeliverySettings(req.body.notificationDelivery, ['webhook']);
      } catch (e) {
        sendJsonResult(res, {
          code: 400,
          data: { error: 'invalid-notification-delivery', reason: e.message },
        });
        return;
      }
    }

    // Validate the URL before writing any accompanying fields, just as delivery
    // settings are validated above. A rejected URL must leave the integration intact.
    if (req.body.hasOwnProperty('url')) {
      // SSRF protection: this update path uses Integrations.direct, which
      // bypasses the schema's url validator, so validate explicitly here.
      // See GHSA-hc3x-hq3m-663q.
      const validation = (await require('/server/webhookInternalHosts').webhookHostIsInternalAllowed(req.body.url))
        ? { valid: true } : await validateAttachmentUrl(req.body.url);
      if (!validation.valid) {
        sendJsonResult(res, {
          code: 400,
          data: { error: 'invalid-webhook-url', reason: validation.reason },
        });
        return;
      }
    }

    const $set = {};
    const $unset = {};
    for (const field of ['enabled', 'title', 'url', 'token', 'activities', 'changedFields']) {
      if (Object.hasOwn(req.body, field)) $set[field] = req.body[field];
    }
    if (Object.hasOwn(req.body, 'signingSecret')) {
      if (options.signingSecret) $set.signingSecret = options.signingSecret;
      else $unset.signingSecret = '';
    }
    if (Object.hasOwn(req.body, 'notificationDelivery')) {
      if (notificationDelivery) $set.notificationDelivery = notificationDelivery;
      else $unset.notificationDelivery = '';
    }
    const modifier = {
      ...(Object.keys($set).length ? { $set } : {}),
      ...(Object.keys($unset).length ? { $unset } : {}),
    };
    if (Object.keys(modifier).length) {
      await Integrations.direct.updateAsync({ _id: paramIntId, boardId: paramBoardId }, modifier);
    }

    sendJsonResult(res, {
      code: 200,
      data: {
        _id: paramIntId,
      },
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});

WebApp.handlers.delete(
  '/api/boards/:boardId/integrations/:intId/activities',
  async function(req, res) {
    try {
      const paramBoardId = req.params.boardId;
      const paramIntId = req.params.intId;
      const newActivities = req.body.activities;
      await Authentication.checkBoardAdmin(req.userId, paramBoardId);
      if (!(await integrationOr404(res, paramBoardId, paramIntId))) return;
      if (await refusedWhileWebhooksOff(req, res, 'DELETE /api/boards/:boardId/integrations/:intId/activities')) return;

      await Integrations.direct.updateAsync(
        { _id: paramIntId, boardId: paramBoardId },
        { $pullAll: { activities: newActivities } },
      );

      sendJsonResult(res, {
        code: 200,
        data: await ReactiveCache.getIntegration(
          { _id: paramIntId, boardId: paramBoardId },
          { fields: { _id: 1, activities: 1 } },
        ),
      });
    } catch (error) {
      sendJsonResult(res, publicErrorData(error));
    }
  },
);

WebApp.handlers.post(
  '/api/boards/:boardId/integrations/:intId/activities',
  async function(req, res) {
    try {
      const paramBoardId = req.params.boardId;
      const paramIntId = req.params.intId;
      const newActivities = req.body.activities;
      await Authentication.checkBoardAdmin(req.userId, paramBoardId);
      if (!(await integrationOr404(res, paramBoardId, paramIntId))) return;
      if (await refusedWhileWebhooksOff(req, res, 'POST /api/boards/:boardId/integrations/:intId/activities')) return;

      await Integrations.direct.updateAsync(
        { _id: paramIntId, boardId: paramBoardId },
        { $addToSet: { activities: { $each: newActivities } } },
      );

      sendJsonResult(res, {
        code: 200,
        data: await ReactiveCache.getIntegration(
          { _id: paramIntId, boardId: paramBoardId },
          { fields: { _id: 1, activities: 1 } },
        ),
      });
    } catch (error) {
      sendJsonResult(res, publicErrorData(error));
    }
  },
);

WebApp.handlers.delete('/api/boards/:boardId/integrations/:intId', async function(req, res) {
  try {
    const paramBoardId = req.params.boardId;
    const paramIntId = req.params.intId;
    await Authentication.checkBoardAdmin(req.userId, paramBoardId);
    if (!(await integrationOr404(res, paramBoardId, paramIntId))) return;

    await Integrations.direct.removeAsync({ _id: paramIntId, boardId: paramBoardId });
    sendJsonResult(res, {
      code: 200,
      data: {
        _id: paramIntId,
      },
    });
  } catch (error) {
    sendJsonResult(res, publicErrorData(error));
  }
});
