import type { APIRoute } from "astro";
import { verifyMemberCredentials, createSession, destroySession } from "@kiveclair/auth";

const SESSION_COOKIE = "kv_session";
const SESSION_TTL = 30 * 24 * 3600;

export const POST: APIRoute = async ({ request, cookies }) => {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");

  if (!email || !password) {
    return new Response(JSON.stringify({ ok: false, error: "Email et mot de passe requis." }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  }

  const membreId = await verifyMemberCredentials(email, password);
  if (membreId === null) {
    return new Response(JSON.stringify({ ok: false, error: "Identifiants invalides." }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }

  const sessionId = await createSession(membreId);
  cookies.set(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL,
    secure: import.meta.env.PROD,
  });

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};

export const prerender = false;
