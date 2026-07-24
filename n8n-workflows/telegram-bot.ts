import { workflow, node, trigger } from '@n8n/workflow-sdk';

// ─── Telegram Bot DeepSeek ────────────────────────────────────
// Reçoit messages Telegram → DeepSeek → répond sur Telegram

const webhook = trigger({
  type: 'n8n-nodes-base.webhook', version: 2,
  config: { name: 'Telegram Webhook', parameters: { httpMethod: 'POST', path: 'telegram', responseMode: 'responseNode', options: {} } },
});

// Call DeepSeek API
const callDeepSeek = node({
  type: 'n8n-nodes-base.httpRequest', version: 4,
  config: {
    name: 'DeepSeek API',
    parameters: {
      method: 'POST',
      url: 'https://api.deepseek.com/v1/chat/completions',
      authentication: 'none',
      sendHeaders: true,
      headerParameters: {
        parameters: [
          { name: 'Authorization', value: 'Bearer sk-b0569effe3ce47b1ad51585fef0422ee' },
          { name: 'Content-Type', value: 'application/json' },
        ],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: `={{ JSON.stringify({
        model: "deepseek-chat",
        messages: [
          { role: "system", content: "Tu es Hermes, l'assistant IA de Kiveclair — organisation basee a Goma (RDC) qui forme au Bitcoin, IA, open source et entrepreneuriat numerique. Reponds en francais, de facon concise et utile (max 500 caracteres). Sois chaleureux et oriente action." },
          { role: "user", content: $json.body.message.text || "Bonjour" }
        ]
      }) }}`,
      bodyParameters: { },
      options: { timeout: 30000 },
    },
  },
});

// Send reply to Telegram
const sendTelegram = node({
  type: 'n8n-nodes-base.httpRequest', version: 4,
  config: {
    name: 'Reply Telegram',
    parameters: {
      method: 'POST',
      url: '={{ "https://api.telegram.org/bot8877196901:AAF9zr-RATB5wXxbUr5M4Pw694O8Yv3wAUI/sendMessage" }}',
      authentication: 'none',
      sendHeaders: true,
      headerParameters: {
        parameters: [{ name: 'Content-Type', value: 'application/json' }],
      },
      sendBody: true,
      specifyBody: 'json',
      jsonBody: `={{ JSON.stringify({
        chat_id: $('Telegram Webhook').first().json.body.message.chat.id,
        text: $json.choices?.[0]?.message?.content || "Desole, je n ai pas compris.",
        parse_mode: "HTML"
      }) }}`,
      bodyParameters: { },
      options: {},
    },
  },
});

const respond = node({
  type: 'n8n-nodes-base.respondToWebhook', version: 1,
  config: { name: 'Reponse', parameters: { respondWith: 'json', responseBody: '={{ JSON.stringify({ ok: true }) }}', options: {} } },
});

export default workflow('telegram-bot-v1', 'telegram-bot-v1')
  .add(webhook).to(callDeepSeek).to(sendTelegram).to(respond);
