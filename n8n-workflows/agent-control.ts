import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

// ─── agent‑control workflow ───────────────────────────────────
// Reçoit agent.command.authorized d'Admin → callback agent-command-result

const webhook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2,
  config: {
    name: 'Réception Commande Agent',
    parameters: {
      httpMethod: 'POST',
      path: 'agent-control',
      responseMode: 'responseNode',
      options: {},
    },
  },
});

// Code node : calcule HMAC de callback + prépare le payload
const signCallback = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Préparer callback HMAC',
    parameters: {
      jsCode: `
const secret = 'kiveclair_hmac_secret_key_prod_2026!';
const timestamp = Math.floor(Date.now() / 1000).toString();

const body = $input.first().json;
const callbackPayload = {
  eventType: 'agent.command.completed',
  runId: body.runId,
  agentSlug: body.agentSlug,
  status: 'completed',
  agentStatus: 'paused',
};

const rawBody = JSON.stringify(callbackPayload);
const sig = crypto.createHmac('sha256', secret).update(timestamp + '.' + rawBody).digest('hex');
const idempotencyKey = 'n8n-' + body.runId + '-' + Date.now();

return [{
  json: callbackPayload,
  binary: undefined,
  url: 'https://admin.kiveclair.com/api/internal/n8n/agent-command-result',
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

// HTTP Request : POST le résultat à Admin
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
          { name: 'content-type', value: '={{ $json.headers[\"content-type\"] }}' },
          { name: 'x-kiveclair-timestamp', value: '={{ $json.headers[\"x-kiveclair-timestamp\"] }}' },
          { name: 'x-kiveclair-signature', value: '={{ $json.headers[\"x-kiveclair-signature\"] }}' },
          { name: 'idempotency-key', value: '={{ $json.headers[\"idempotency-key\"] }}' },
        ],
      },
      sendBody: true,
      bodyParameters: {
        parameters: [],
      },
      options: {},
    },
  },
});

// Respond to Webhook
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

export default workflow('agent-control-v1', 'agent-control')
  .add(webhook)
  .to(signCallback)
  .to(notifyAdmin)
  .to(respond);
