import type { APIRoute } from "astro";
import { listAgentCards } from "../../../lib/agent-control";

export const prerender = false;

export const GET: APIRoute = async ({ locals }) => {
  if (!locals.membre) {
    return new Response(JSON.stringify({ ok: false, error: "Authentification requise" }), { status: 401 });
  }
  const result = await listAgentCards(locals.membre.id, locals.membre.role);
  return new Response(JSON.stringify({ ok: true, updatedAt: new Date().toISOString(), ...result }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
};
