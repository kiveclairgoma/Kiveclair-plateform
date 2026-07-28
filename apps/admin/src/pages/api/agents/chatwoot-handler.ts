import type { APIRoute } from "astro";

export const prerender = false;

/**
 * Webhook Handler Chatwoot -> Agent IA Kiveclair (Hermes)
 * Répond automatiquement 24/7 aux questions des membres et visiteurs sur le chat.
 */
export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const event = body.event;

    // Seuls les messages entrants des utilisateurs (incoming) déclenchent l'Agent IA
    if (event !== "message_created" || body.message_type !== "incoming") {
      return new Response(JSON.stringify({ ok: true, ignored: true }), { status: 200 });
    }

    const content = body.content || "";
    const conversationId = body.conversation?.id;
    const accountId = body.account?.id || 1;
    const sender = body.sender || {};

    if (!content || !conversationId) {
      return new Response(JSON.stringify({ ok: false, error: "Contenu ou conversation manquant" }), { status: 400 });
    }

    // 1. Détection de besoin d'escalade humaine (mots clés urgents / réclamations)
    const needsHuman = /humain|administrateur|urgence|remboursement|plainte|responsable/i.test(content);

    const chatwootUrl = process.env.PUBLIC_CHATWOOT_URL || "https://support.kiveclair.com";
    const apiToken = process.env.CHATWOOT_BOT_TOKEN;

    if (needsHuman) {
      // Escalade Telegram directe vers l'équipe Admin
      const botToken = process.env.TELEGRAM_BOT_TOKEN || "8877196901:AAF9zr-RATB5wXxbUr5M4Pw694O8Yv3wAUI";
      const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID || "1809054707";

      if (botToken && chatId) {
        const alertMsg = `⚠️ <b>DEMANDE D'INTERVENTION HUMAINE (CHATWOOT)</b>\n\n` +
          `👤 <b>Membre/Visiteur</b>: ${sender.name || "Visiteur"} (${sender.email || "Email non fourni"})\n` +
          `💬 <b>Message</b>:\n"${content}"\n\n` +
          `🔗 <b>Prendre en main dans Chatwoot</b>: ${chatwootUrl}/app/accounts/${accountId}/conversations/${conversationId}`;

        await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, text: alertMsg, parse_mode: "HTML" }),
        }).catch(() => {});
      }

      return new Response(JSON.stringify({ ok: true, escalated: true }), { status: 200 });
    }

    // 2. Appel à l'IA Hermes pour générer la réponse automatique
    const deepseekKey = process.env.DEEPSEEK_API_KEY || "sk-b0569effe3ce47b1ad51585fef0422ee";
    const systemPrompt = `Tu es Hermes, l'Agent IA Support de Kiveclair à Goma (RDC).
Tu réponds poliment, clairement et brièvement aux questions des utilisateurs sur :
- Le Bitcoin, Lightning Network et le portefeuille auto-déposé.
- Les formations Academy (kiveclair.com/academy).
- Les événements et meetups (events.kiveclair.com).
- Les outils Open Source (hub.kiveclair.com).
Reste concis (maximum 3-4 phrases). Sois chaleureux et professionnel.`;

    const aiRes = await fetch("https://api.deepseek.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${deepseekKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content },
        ],
        max_tokens: 250,
      }),
    });

    if (!aiRes.ok) {
      return new Response(JSON.stringify({ ok: false, error: "Erreur IA DeepSeek" }), { status: 500 });
    }

    const aiData = await aiRes.json();
    const replyText = aiData.choices?.[0]?.message?.content || "Bonjour ! Comment puis-je vous aider aujourd'hui sur Kiveclair ?";

    // 3. Poster la réponse automatique sur la conversation Chatwoot
    if (apiToken) {
      await fetch(`${chatwootUrl}/api/v1/accounts/${accountId}/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: {
          "api_access_token": apiToken,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          content: replyText,
          message_type: "outgoing",
          private: false,
        }),
      }).catch(() => {});
    }

    return new Response(JSON.stringify({ ok: true, replied: true }), { status: 200 });
  } catch (error) {
    return new Response(
      JSON.stringify({ ok: false, error: error instanceof Error ? error.message : "Erreur interne" }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }
};
