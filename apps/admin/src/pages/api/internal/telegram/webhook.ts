import type { APIRoute } from "astro";
import { createChatRequest } from "../../../../lib/agent-control";
import { listTeemRows } from "../../../../lib/teem";

export const prerender = false;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export const POST: APIRoute = async ({ request }) => {
  const secretHeader = request.headers.get("x-telegram-bot-api-secret-token");
  const expectedSecret = process.env.TELEGRAM_BOT_SECRET;

  if (expectedSecret && secretHeader !== expectedSecret) {
    return json({ ok: false, error: "Secret Telegram non valide" }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "JSON invalide" }, 400);
  }

  const message = (body.message ?? body.channel_post) as Record<string, unknown> | undefined;
  if (!message) return json({ ok: true, ignored: true });

  const chatId = String((message.chat as Record<string, unknown> | undefined)?.id ?? "");
  const text = String(message.text ?? "").trim();
  const fromUser = message.from as Record<string, unknown> | undefined;
  const username = String(fromUser?.username ?? "").toLowerCase();

  if (!text || text.length < 2) return json({ ok: true, ignored: true });

  // Recherche du membre correspondant dans la base de données (matching par username ou telegramId)
  const identities = await listTeemRows("teemLegacyIdentity", 250).catch(() => []);
  const matchedIdentity = identities.find(
    (row) => String(row.email ?? "").toLowerCase().includes(username) || String(row.nom ?? "").toLowerCase().includes(username)
  );

  const membreId = matchedIdentity?.membreId ? Number(matchedIdentity.membreId) : 1; // Fallback HQ Admin
  const memberRole = matchedIdentity ? "hq" : "admin";

  try {
    const queued = await createChatRequest({
      membreId,
      memberRole,
      content: `[via Telegram @${username || "Admin"}]: ${text}`,
    });

    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    if (botToken && chatId) {
      const replyText = `✦ *Hermes Orchestrateur* :\nCommande reçue et transmise à n8n pour exécution.\n\n*ID Exécution* : \`${queued.runId.slice(0, 8)}\``;
      await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text: replyText,
          parse_mode: "Markdown",
        }),
      }).catch(() => {});
    }

    return json({ ok: true, dispatched: true, runId: queued.runId });
  } catch (error) {
    return json({ ok: false, error: "Impossible de traiter la commande Telegram" }, 500);
  }
};
