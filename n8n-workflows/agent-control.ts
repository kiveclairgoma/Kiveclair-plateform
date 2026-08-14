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
const secret = $env.N8N_WEBHOOK_SECRET;
if (!secret) throw new Error('N8N_WEBHOOK_SECRET missing');
const timestamp = Math.floor(Date.now() / 1000).toString();

const body = $input.first().json.body;
const callbackPayload = {
  eventType: 'agent.command.completed',
  runId: body.runId,
  agentSlug: body.agentSlug,
  status: 'completed',
  agentStatus: 'paused',
};

const rawBody = JSON.stringify(callbackPayload);
const crypto = require('crypto');
const sig = crypto.createHmac('sha256', secret).update(timestamp + '.' + rawBody).digest('hex');
const idempotencyKey = 'n8n-' + body.runId + '-' + Date.now();

return [{
  json: {
    payload: callbackPayload,
    __url: 'https://admin.kiveclair.com/api/internal/n8n/agent-command-result',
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

// HTTP Request : POST le résultat à Admin
const notifyAdmin = node({
  type: 'n8n-nodes-base.httpRequest',
  version: 4,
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
      bodyParameters: {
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
