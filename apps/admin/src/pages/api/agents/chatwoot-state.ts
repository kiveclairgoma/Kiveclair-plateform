import type { APIRoute } from "astro";
import { getChatwootAiEnabled, setChatwootAiEnabled } from "../../../lib/chatwoot-control";
import { isSameOriginRequest } from "../../../lib/security";

export const prerender = false;

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
});

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.membre) return json({ ok: false, error: "Authentification requise" }, 401);
  try {
    return json({ ok: true, enabled: await getChatwootAiEnabled() });
  } catch {
    return json({ ok: false, error: "État Chatwoot indisponible" }, 503);
  }
};

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.membre) return json({ ok: false, error: "Authentification requise" }, 401);
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) return json({ ok: false, error: "Origine refusée" }, 403);
  if (locals.membre.role !== "admin" && locals.membre.role !== "hq") return json({ ok: false, error: "Action réservée à HQ/Admin" }, 403);
  try {
    const body = await request.json();
    if (typeof body?.enabled !== "boolean") return json({ ok: false, error: "État invalide" }, 422);
    const enabled = await setChatwootAiEnabled(body.enabled);
    return json({ ok: true, enabled });
  } catch {
    return json({ ok: false, error: "Mise à jour impossible" }, 500);
  }
};
