import type { APIRoute } from "astro";
import { destroySession } from "@kiveclair/auth";

const SESSION_COOKIE = "kv_session";

export const POST: APIRoute = async ({ cookies }) => {
  const sessionId = cookies.get(SESSION_COOKIE)?.value;
  if (sessionId) await destroySession(sessionId);
  cookies.delete(SESSION_COOKIE, { path: "/" });
  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};

export const prerender = false;
