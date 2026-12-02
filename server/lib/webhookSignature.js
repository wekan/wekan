'use strict';

const { createHmac } = require('node:crypto');

function webhookHeaders(headers, body, secret, timestamp = Math.floor(Date.now() / 1000)) {
  if (!secret) return headers;
  const signature = createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest('hex');
  return {
    ...headers,
    'X-Wekan-Timestamp': String(timestamp),
    'X-Wekan-Signature': `sha256=${signature}`,
  };
}

module.exports = { webhookHeaders };
