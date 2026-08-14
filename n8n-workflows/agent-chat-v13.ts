import { workflow, node, trigger } from '@n8n/workflow-sdk';

// ─── agent‑chat v13 (OpenRouter DeepSeek) ──────────────────────
// 1. Webhook agent.chat.requested
// 2. HTTP Request → OpenRouter DeepSeek (réponse IA réelle)
// 3. Code HMAC → signe la réponse
// 4. Callback Admin

const webhook = trigger({
  type: 'n8n-nodes-base.webhook', version: 2,
  config: { name: 'Réception Chat Agent', parameters: { httpMethod: 'POST', path: 'agent-chat', responseMode: 'responseNode', options: {} } },
});

// Appel OpenRouter → DeepSeek
const callAI = node({
  type: 'n8n-nodes-base.httpRequest', version: 4,
  config: {
    name: 'OpenRouter DeepSeek',
    parameters: {
      method: 'POST',
      url: 'https://api.deepseek.com/v1/chat/completions',
      authentication: 'none',
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: 'Authorization', value: "={{ $env.DEEPSEEK_API_KEY ? 'Bearer ' + $env.DEEPSEEK_API_KEY : '' }}" },
          { name: 'Content-Type', value: 'application/json' },
        ],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: `={{ JSON.stringify({
        model: "deepseek-chat",
        messages: [
          { role: "system", content: "Tu es Hermes, l'assistant IA de Kiveclair — une organisation basée à Goma, RDC, qui forme les Africains au Bitcoin, à l'IA, à l'open source et à l'entrepreneuriat numérique. Tu réponds en français, de façon concise et utile. Tu aides les membres à comprendre les parcours Academy, les agents IA de la plateforme, et les opportunités de la communauté. Reste toujours positif et orienté action." },
          { role: "user", content: $json.body.instruction }
        ]
      }) }}`,
      bodyParameters: { },
      options: { timeout: 60000 },
    },
  },
});

// HMAC + assemble réponse
const signCallback = node({
  type: 'n8n-nodes-base.code', version: 2,
  config: {
    name: 'Signer réponse IA',
    parameters: {
      jsCode: `
const crypto = require('crypto');
const secret = $env.N8N_WEBHOOK_SECRET;
if (!secret) throw new Error('N8N_WEBHOOK_SECRET missing');
const timestamp = Math.floor(Date.now() / 1000).toString();

// Données du webhook original
const webhookData = $('Réception Chat Agent').first().json.body;
const actor = webhookData.actor || {};

// Réponse IA (venant d'OpenRouter)
const aiResponse = $input.first().json;
const aiMessage = (aiResponse.choices && aiResponse.choices[0] && aiResponse.choices[0].message)
  ? aiResponse.choices[0].message.content
  : 'Desole, je n ai pas pu generer de reponse.';

const callbackPayload = {
  eventType: 'agent.chat.completed',
  conversationId: webhookData.conversationId,
  runId: webhookData.runId,
  actorId: actor.id || 0,
  scope: (actor.allowedScopes || ['media'])[0],
  message: aiMessage.slice(0, 8000),
  proposedAction: null,
};

const rawBody = JSON.stringify(callbackPayload);
const sig = crypto.createHmac('sha256', secret).update(timestamp + '.' + rawBody).digest('hex');
const idempotencyKey = 'n8n-chat-' + webhookData.runId + '-' + Date.now();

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

// Callback Admin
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

export default workflow('agent-chat-v13', 'agent-chat-v13')
  .add(webhook).to(callAI).to(signCallback).to(notifyAdmin).to(respond);
