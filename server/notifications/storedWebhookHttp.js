// Off Sandstorm exactly fetchSafe (server/lib/ssrfGuard.js); in a grain, through
// the Powerbox grant a board admin gave this webhook, when there is one.
import { webhookFetch } from '/server/sandstormEgress';
import Integrations from '/models/integrations';
const { webhookHeaders } = require('/server/lib/webhookSignature');
const { isCurrentWebhookTarget } = require('/server/lib/syncWebhookAccess');
const { deliverStoredWebhookHttp } = require('/server/lib/syncWebhookHttp');

// Internal adapter. Storage/access/response-effect adapters belong to the
// durable operation; they cannot replace the application's network guard.
export function sendStoredWebhook({ item, responses, assertCurrent, assertTarget, completeResponse }) {
  return deliverStoredWebhookHttp({
    item, responses, assertCurrent, assertTarget, completeResponse,
    async requestHttp(url, options) {
      const integration = await Integrations.findOneAsync(item.target.integrationId, { transform: null });
      if (!isCurrentWebhookTarget({ target: item.target, activity: item.activity, integration })) {
        throw new Error('sync-webhook-target-denied');
      }
      await assertCurrent();
      return webhookFetch(url, {
        ...options,
        headers: webhookHeaders(options.headers, options.body, integration.signingSecret),
      });
    },
  });
}
