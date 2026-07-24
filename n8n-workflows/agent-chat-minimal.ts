import { workflow, node, trigger } from '@n8n/workflow-sdk';

// agent-chat-v15 — minimal : juste callback Admin, aucune IA
// Hermes gère toute l'intelligence via ses propres agents

const webhook = trigger({
  type: 'n8n-nodes-base.webhook', version: 2,
  config: { name: 'Réception Chat', parameters: { httpMethod: 'POST', path: 'agent-chat', responseMode: 'responseNode', options: {} } },
});

const respond = node({
  type: 'n8n-nodes-base.respondToWebhook', version: 1,
  config: { name: 'Réponse', parameters: { respondWith: 'json', responseBody: '={{ JSON.stringify({ ok: true, note: "Hermes gere le chat" }) }}', options: {} } },
});

export default workflow('agent-chat-v15', 'agent-chat-v15')
  .add(webhook).to(respond);
