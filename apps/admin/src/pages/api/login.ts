import type { APIRoute } from "astro";
import { verifyMemberCredentials, createSession } from "@kiveclair/auth";

export const prerender = false;

const SESSION_COOKIE = "kv_session";
const SESSION_TTL = 30 * 24 * 3600;
const ADMIN_ROLES = new Set(["hq", "admin", "lead"]);

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
  const form = await request.formData();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");

  if (!email || !password) {
    return redirect("/login?erreur=1", 303);
  }

  const membreId = await verifyMemberCredentials(email, password);
  if (!membreId) {
    return redirect("/login?erreur=1", 303);
  }

  // Vérifier le rôle (lazy import Drizzle pour éviter « and is not defined »).
  try {
    const { db } = await import("@kiveclair/db");
    const { membre } = await import("@kiveclair/db/schema");
    const { eq } = await import("drizzle-orm");
    const rows = await db
      .select({ role: membre.role, statut: membre.statut })
      .from(membre)
      .where(eq(membre.id, membreId))
      .limit(1);
    const role = rows[0]?.role ?? "membre";
    if (!ADMIN_ROLES.has(role) || rows[0]?.statut !== "approved") {
      return redirect("/login?erreur=1", 303);
    }
  } catch {
    return redirect("/login?erreur=1", 303);
  }

  const sessionId = await createSession(membreId);
  cookies.set(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL,
    secure: import.meta.env.PROD,
  });

  return redirect("/", 303);
};
