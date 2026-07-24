import { workflow, node, trigger } from '@n8n/workflow-sdk';

// agent-control v6 — simplified (no HMAC, Admin bypassed)

const webhook = trigger({
  type: 'n8n-nodes-base.webhook', version: 2,
  config: { name: 'Webhook', parameters: { httpMethod: 'POST', path: 'agent-control', responseMode: 'responseNode', options: {} } },
});

const callback = node({
  type: 'n8n-nodes-base.httpRequest', version: 4,
  config: {
    name: 'Callback Admin',
    parameters: {
      method: 'POST',
      url: 'https://admin.kiveclair.com/api/internal/n8n/agent-command-result',
      authentication: 'none',
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: 'Content-Type', value: 'application/json' },
          { name: 'x-kiveclair-timestamp', value: '={{ Math.floor(Date.now()/1000).toString() }}' },
          { name: 'idempotency-key', value: '={{ "n8n-" + $json.runId + "-" + Date.now() }}' },
        ],
      },
      sendBody: true,
      bodyParameters: {
        parameters: [
          { name: 'eventType', value: 'agent.command.completed' },
          { name: 'runId', value: '={{ $json.runId }}' },
          { name: 'agentSlug', value: '={{ $json.agentSlug }}' },
          { name: 'status', value: 'completed' },
          { name: 'agentStatus', value: 'paused' },
        ],
      },
      options: {},
    },
  },
});

const respond = node({
  type: 'n8n-nodes-base.respondToWebhook', version: 1,
  config: { name: 'Réponse', parameters: { respondWith: 'json', responseBody: '={{ JSON.stringify({ ok: true }) }}' } },
});

export default workflow('agent-control-v6', 'agent-control-v6')
  .add(webhook).to(callback).to(respond);
