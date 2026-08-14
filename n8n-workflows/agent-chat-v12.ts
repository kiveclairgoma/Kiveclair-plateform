import { workflow, node, trigger } from '@n8n/workflow-sdk';

// ─── agent‑chat v12 ─────────────────────────────────────────────
// Reçoit agent.chat.requested d'Admin → callback agent-response
// Mêmes correctifs que agent-control-v12

const webhook = trigger({
  type: 'n8n-nodes-base.webhook', version: 2,
  config: { name: 'Réception Chat Agent', parameters: { httpMethod: 'POST', path: 'agent-chat', responseMode: 'responseNode', options: {} } },
});

const prepareResponse = node({
  type: 'n8n-nodes-base.code', version: 2,
  config: {
    name: 'Préparer réponse HMAC',
    parameters: {
      jsCode: `
const crypto = require('crypto');
const secret = $env.N8N_WEBHOOK_SECRET;
if (!secret) throw new Error('N8N_WEBHOOK_SECRET missing');
const timestamp = Math.floor(Date.now() / 1000).toString();

const body = $input.first().json.body;
const actor = body.actor || {};

const callbackPayload = {
  eventType: 'agent.chat.completed',
  conversationId: body.conversationId,
  runId: body.runId,
  actorId: actor.id || 0,
  scope: (actor.allowedScopes || ['media'])[0],
  message: 'Bonjour ! Agent IA Kiveclair. Demande reçue : ' + (body.instruction || '').slice(0, 200),
  proposedAction: null,
};

const rawBody = JSON.stringify(callbackPayload);
const sig = crypto.createHmac('sha256', secret).update(timestamp + '.' + rawBody).digest('hex');
const idempotencyKey = 'n8n-chat-' + body.runId + '-' + Date.now();

return [{
  json: {
    payload: callbackPayload,
    __url: 'https://admin.kiveclair.com/api/internal/n8n/agent-response',
    __headers: {
      'content-type': 'application/json',
      'x-kiveclair-timestamp': timestamp,
      'x-kiveclair-signature': 'sha256=' + sig,
      'idempotency-key': idempotencyKey,
    }
  }
}];
`.trim(),
      language: 'javaScript',
    },
  },
});

const notifyAdmin = node({
  type: 'n8n-nodes-base.httpRequest', version: 4,
  config: {
    name: 'Callback Admin',
    parameters: {
      method: 'POST',
      url: '={{ $json.__url }}',
      authentication: 'none',
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: 'content-type', value: '={{ $json.__headers["content-type"] }}' },
          { name: 'x-kiveclair-timestamp', value: '={{ $json.__headers["x-kiveclair-timestamp"] }}' },
          { name: 'x-kiveclair-signature', value: '={{ $json.__headers["x-kiveclair-signature"] }}' },
          { name: 'idempotency-key', value: '={{ $json.__headers["idempotency-key"] }}' },
        ],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: '={{ JSON.stringify($json.payload) }}',
      bodyParameters: { },
      options: {},
    },
  },
});

const respond = node({
  type: 'n8n-nodes-base.respondToWebhook', version: 1,
  config: { name: 'Réponse Webhook', parameters: { respondWith: 'json', responseBody: '={{ JSON.stringify({ ok: true }) }}', options: {} } },
});

export default workflow('agent-chat-v12', 'agent-chat-v12')
  .add(webhook).to(prepareResponse).to(notifyAdmin).to(respond);
