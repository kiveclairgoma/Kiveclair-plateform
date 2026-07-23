import type { APIRoute } from "astro";
import { db } from "@kiveclair/db";
import { membre } from "@kiveclair/db/schema";
import { registerMemberAccount, verifyMemberCredentials, createSession, destroySession } from "@kiveclair/auth";

const SESSION_COOKIE = "kv_session";
const SESSION_TTL = 30 * 24 * 3600;

export const POST: APIRoute = async ({ request, cookies }) => {
  const form = await request.formData();
  const nom = String(form.get("nom") ?? "").trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const bio = String(form.get("bio") ?? "").trim();
  const poles = form.getAll("poles").map(String);

  if (!nom || !email || password.length < 8) {
    return new Response(JSON.stringify({ ok: false, error: "Nom, email et mot de passe (8+ caractères) requis." }), {
      status: 400,
      headers: { "content-type": "application/json" },
    });
  }

  // Créer le membre (statut pending — modéré dans HQ)
  const [created] = await db
    .insert(membre)
    .values({ nom, email, bio, poles: poles as any, statut: "pending" })
    .returning({ id: membre.id });

  await registerMemberAccount(created.id, email, password);
  const sessionId = await createSession(created.id);

  cookies.set(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL,
    secure: import.meta.env.PROD,
  });

  return new Response(JSON.stringify({ ok: true, membreId: created.id }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};

export const prerender = false;
