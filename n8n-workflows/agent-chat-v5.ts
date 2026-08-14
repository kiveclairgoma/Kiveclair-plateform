import { workflow, node, trigger, expr } from '@n8n/workflow-sdk';

// ─── agent‑chat v5 (Python HMAC) ───────────────────────────────

const webhook = trigger({
  type: 'n8n-nodes-base.webhook',
  version: 2,
  config: {
    name: 'Réception Chat Agent',
    parameters: { httpMethod: 'POST', path: 'agent-chat', responseMode: 'responseNode', options: {} },
  },
});

const prepareResponse = node({
  type: 'n8n-nodes-base.code',
  version: 2,
  config: {
    name: 'Préparer réponse HMAC',
    parameters: {
      pythonCode: `
import hmac, hashlib, json, time, os

secret = os.environ.get("N8N_WEBHOOK_SECRET", "").encode()
if not secret:
    raise RuntimeError("N8N_WEBHOOK_SECRET missing")
ts = str(int(time.time()))
body = _input.first().json
actor = body.get('actor', {})

cb = {
  'eventType': 'agent.chat.completed',
  'conversationId': body['conversationId'],
  'runId': body['runId'],
  'actorId': actor.get('id', 0),
  'scope': (actor.get('allowedScopes') or ['media'])[0],
  'message': 'Bonjour ! Agent IA Kiveclair. Demande reçue : ' + str(body.get('instruction', ''))[:200],
  'proposedAction': None,
}
raw = json.dumps(cb, separators=(',', ':'))
sig = hmac.new(secret, (ts + '.' + raw).encode(), hashlib.sha256).hexdigest()
ik = 'n8n-chat-' + str(body['runId']) + '-' + str(int(time.time() * 1000))

return [{'json': {
  **cb,
  'url': 'https://admin.kiveclair.com/api/internal/n8n/agent-response',
  'headers': {
    'content-type': 'application/json',
    'x-kiveclair-timestamp': ts,
    'x-kiveclair-signature': 'sha256=' + sig,
    'idempotency-key': ik,
  }
}}]
`.trim(),
      language: 'python',
    },
  },
});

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
  config: { name: 'Réponse Webhook', parameters: { respondWith: 'json', responseBody: '={{ JSON.stringify({ ok: true }) }}', options: {} } },
});

export default workflow('agent-chat-v5', 'agent-chat-v5')
  .add(webhook)
  .to(prepareResponse)
  .to(notifyAdmin)
  .to(respond);
