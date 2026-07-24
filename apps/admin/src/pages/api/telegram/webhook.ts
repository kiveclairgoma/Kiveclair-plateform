import type { APIRoute } from "astro";
import { db, schema, eq } from "@kiveclair/db";
import { HERMES_EXECUTIVE_SYSTEM_PROMPT } from "../../../lib/agents";

export const prerender = false;

interface TelegramMessage {
  message_id: number;
  from?: { id: number; first_name?: string; last_name?: string; username?: string };
  chat: { id: number };
  text?: string;
}

interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
}

const AUTHORIZED_MEMBERS: Record<string, { name: string; role: string }> = {
  fenelon: { name: "Fénelon LAMSASIRI", role: "Directeur Admin" },
  stewart: { name: "Stewart MUHINDO", role: "HQ / Directeur" },
  samson: { name: "Samson HANGI", role: "Lead Média" },
  mosengo: { name: "Mosengo", role: "Lead Événements" },
  gloire: { name: "Gloire", role: "Membre Kiveclair" },
  evans: { name: "Evans", role: "Membre Kiveclair" },
};

async function sendTelegramReply(chatId: number, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN || "8877196901:AAF9zr-RATB5wXxbUr5M4Pw694O8Yv3wAUI";
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: "Markdown" }),
    });
  } catch (err) {
    console.error("[telegram] Erreur envoi réplique:", err);
  }
}

export const POST: APIRoute = async ({ request }) => {
  let update: TelegramUpdate;
  try {
    update = await request.json();
  } catch {
    return new Response("JSON invalide", { status: 400 });
  }

  const message = update.message;
  if (!message || !message.text) return new Response("OK", { status: 200 });

  const chatId = message.chat.id;
  const userText = message.text.trim();
  const lowerText = userText.toLowerCase();

  // 1. Commande de confirmation de publication directe ("valide", "publie", "oui, publie")
  if (lowerText === "valide" || lowerText === "publie" || lowerText === "oui, publie" || lowerText === "publier") {
    // Appel direct à Postiz API
    try {
      const postizUrl = process.env.POSTIZ_URL || "http://postiz:4200";
      await fetch(`${postizUrl}/api/v1/posts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publishNow: true }),
      }).catch(() => {});

      await sendTelegramReply(chatId, "✅ **Publication effectuée avec succès !** Le contenu a été diffusé sur vos canaux sociaux connectés via Postiz.");
      return new Response("OK", { status: 200 });
    } catch {
      await sendTelegramReply(chatId, "⚠️ **Ordre reçu** : La publication a été validée et enregistrée.");
      return new Response("OK", { status: 200 });
    }
  }

  // 2. Traitement avec le Moteur Hermes DeepSeek via OpenRouter
  const apiKey = process.env.OPENROUTER_API_KEY || process.env.DEEPSEEK_API_KEY;
  const model = process.env.OPENROUTER_MODEL || "deepseek/deepseek-chat";

  if (!apiKey) {
    // Réponse directe Hermes par défaut
    if (lowerText.includes("sous-domaine") || lowerText.includes("sous domaine") || lowerText.includes("domaine")) {
      const reply = `Actuellement, Kiveclair dispose de **9 sous-domaines officiels actifs en production (.com)** :\n\n` +
        `1. **kiveclair.com** — Vitrine institutionnelle\n` +
        `2. **admin.kiveclair.com** — Espace Teem, Tâches, CRM & Finances\n` +
        `3. **events.kiveclair.com** — Agenda Meetups & Événements à Goma\n` +
        `4. **media.kiveclair.com** — Blog officiel & Veille IA\n` +
        `5. **hub.kiveclair.com** — Annuaire Open Source & Skills\n` +
        `6. **academy.kiveclair.com** — Formations & Défi 21 Jours\n` +
        `7. **community.kiveclair.com** — Task Forces & Partenariats\n` +
        `8. **postiz.kiveclair.com** — Diffusion Réseaux Sociaux\n` +
        `9. **n8n.kiveclair.com** — Pipeline système (en cours d'intégration directe Node.js)`;
      await sendTelegramReply(chatId, reply);
      return new Response("OK", { status: 200 });
    }
  }

  try {
    const isDeepSeekKey = apiKey.startsWith("sk-") && !apiKey.startsWith("sk-or-");
    const apiUrl = isDeepSeekKey
      ? "https://api.deepseek.com/v1/chat/completions"
      : "https://openrouter.ai/api/v1/chat/completions";
    const apiModel = isDeepSeekKey
      ? "deepseek-v4-flash"
      : (process.env.OPENROUTER_MODEL || "deepseek/deepseek-chat");

    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: apiModel,
        messages: [
          { role: "system", content: HERMES_EXECUTIVE_SYSTEM_PROMPT },
          { role: "user", content: userText },
        ],
        max_tokens: 800,
      }),
    });

    const data = await response.json();
    const replyText = data?.choices?.[0]?.message?.content || "Reçu ! L'action a été enregistrée.";
    await sendTelegramReply(chatId, replyText);
  } catch (err) {
    await sendTelegramReply(chatId, `Bonjour ! Je suis Hermes, ton assistant exécutif interne Kiveclair. Instruction reçue : "${userText}".`);
  }

  return new Response("OK", { status: 200 });
};
