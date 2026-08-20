import { defineMiddleware } from "astro/middleware";
import { getSessionMembreId } from "@kiveclair/auth";
import { canAccessAdmin, canManageMembers } from "./lib/security";

// Middleware admin : résout la session puis APPLIQUE un guard de rôle.
// Seuls les rôles hq/admin/lead approuvés peuvent accéder aux pages (sauf /login).
// IMPORTANT : imports Drizzle LAZY (dans onRequest) pour éviter « and is not defined ».
// La passerelle n8n n’utilise pas de session humaine : elle applique sa propre
// authentification HMAC, horodatage et idempotence dans le handler.
const PUBLIC_PATHS = [
  "/login",
  "/api/login",
  "/api/internal/n8n",
  "/api/telegram",
  "/api/google",
  "/api/agents/chatwoot-handler",
  // Endpoint interne de reprise des projections Teem : authentifié par son
  // propre secret HMAC (x-teem-replay-secret), pas par une session humaine.
  "/api/teem/projection-replay",
];

export const onRequest = defineMiddleware(async ({ cookies, locals, url, redirect, request }, next) => {
  locals.membre = null;
  (locals as any).adminMode = cookies.get("kv_admin_mode")?.value ?? "management";

  const sessionId = cookies.get("kv_session")?.value;
  if (sessionId) {
    const membreId = await getSessionMembreId(sessionId);
    if (membreId) {
      // Lazy imports (Drizzle) — ne pas charger au top-level du bundle serveur.
      const { db } = await import("@kiveclair/db");
      const { membre } = await import("@kiveclair/db/schema");
      const { eq } = await import("drizzle-orm");
      const rows = await db
        .select({ id: membre.id, nom: membre.nom, email: membre.email, role: membre.role, statut: membre.statut })
        .from(membre)
        .where(eq(membre.id, membreId))
        .limit(1);
      locals.membre = (rows[0] as any) ?? null;
    }
  }

  // Guard : tout sauf PUBLIC_PATHS exige un membre avec rôle admin.
  const isPublic = PUBLIC_PATHS.some((p) => {
    if (p === "/api/teem/projection-replay") return url.pathname === p && request.method === "POST";
    return url.pathname === p || url.pathname.startsWith(p + "/");
  });
  if (!isPublic) {
    if (!locals.membre) {
      return redirect("/login", 302);
    }
    if (!canAccessAdmin(locals.membre)) {
      return new Response(
        `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Accès refusé</title></head>` +
          `<body style="font-family:sans-serif;background:#0B0F17;color:#E6EAF0;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">` +
          `<div style="text-align:center"><h1 style="font-size:1.4rem">Accès refusé</h1>` +
          `<p style="color:#9AA4B2">Cet espace est réservé à l'équipe Kiveclair.</p>` +
          `<a href="/login" style="color:#F2BF30">Se connecter avec un autre compte</a></div></body></html>`,
        { status: 403, headers: { "content-type": "text/html; charset=utf-8" } },
      );
    }
    const isMemberManagement =
      url.pathname === "/membres" ||
      url.pathname.startsWith("/membres/") ||
      url.pathname === "/api/membre" ||
      url.pathname.startsWith("/api/membre/");
    if (isMemberManagement && !canManageMembers(locals.membre.role ?? "")) {
      return new Response("Permission insuffisante", { status: 403 });
    }
  }

  return next();
});
