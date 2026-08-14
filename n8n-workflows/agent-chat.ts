import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

// ─── agent‑chat workflow ───────────────────────────────────────
// Reçoit agent.chat.requested d'Admin → callback agent-response

const webhook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2,
  config: {
    name: 'Réception Chat Agent',
    parameters: {
      httpMethod: 'POST',
      path: 'agent-chat',
      responseMode: 'responseNode',
      options: {},
    },
  },
});

// Code node : prépare la réponse + signe HMAC
const prepareResponse = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Préparer réponse HMAC',
    parameters: {
      jsCode: `
const secret = $env.N8N_WEBHOOK_SECRET;
if (!secret) throw new Error('N8N_WEBHOOK_SECRET missing');
const timestamp = Math.floor(Date.now() / 1000).toString();

const body = $input.first().json;
const responsePayload = {
  eventType: 'agent.chat.completed',
  conversationId: body.conversationId,
  runId: body.runId,
  actorId: body.actor?.id || 0,
  scope: body.actor?.allowedScopes?.[0] || 'media',
  message: 'Bonjour ! Je suis l\\'agent IA de Kiveclair. Demande reçue : ' + (body.instruction || '').slice(0, 200),
  proposedAction: null,
};

const rawBody = JSON.stringify(responsePayload);
const sig = crypto.createHmac('sha256', secret).update(timestamp + '.' + rawBody).digest('hex');
const idempotencyKey = 'n8n-chat-' + body.runId + '-' + Date.now();

return [{
  json: responsePayload,
  url: 'https://admin.kiveclair.com/api/internal/n8n/agent-response',
  headers: {
    'content-type': 'application/json',
    'x-kiveclair-timestamp': timestamp,
    'x-kiveclair-signature': 'sha256=' + sig,
    'idempotency-key': idempotencyKey,
  },
}];
`.trim(),
      language: 'javaScript',
    },
  },
});

// HTTP Request → Admin callback
const notifyAdmin = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4,
  config: {
    name: 'Callback Admin',
    parameters: {
      method: 'POST',
      url: '={{ $json.url }}',
      authentication: 'none',
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: 'content-type', value: '={{ $json.headers["content-type"] }}' },
          { name: 'x-kiveclair-timestamp', value: '={{ $json.headers["x-kiveclair-timestamp"] }}' },
          { name: 'x-kiveclair-signature', value: '={{ $json.headers["x-kiveclair-signature"] }}' },
          { name: 'idempotency-key', value: '={{ $json.headers["idempotency-key"] }}' },
        ],
      },
      sendBody: true,
      bodyParameters: { parameters: [] },
      options: {},
    },
  },
});

const respond = node({
  type: 'n8n-nodes-base.respondToWebhook',
  version: 1,
  config: {
    name: 'Réponse Webhook',
    parameters: {
      respondWith: 'json',
      responseBody: '={{ JSON.stringify({ ok: true, accepted: true }) }}',
      options: {},
    },
  },
});

export default workflow('agent-chat-v1', 'agent-chat')
  .add(webhook)
  .to(prepareResponse)
  .to(notifyAdmin)
  .to(respond);
