import { defineMiddleware } from "astro/middleware";
import { getSessionMembreId } from "@kiveclair/auth";

// Middleware de session : lit le cookie et expose `locals.membre`.
// IMPORTANT : les imports Drizzle (@kiveclair/db) sont faits EN LOCAL (dans la fonction)
// pour éviter qu'Astro ne tente de résoudre les ré-export `and`/`or` de Drizzle au
// top-level du bundle serveur (ce qui provoquait « and is not defined » au build).
export const onRequest = defineMiddleware(async ({ cookies, locals }, next) => {
  const sessionId = cookies.get("kv_session")?.value;
  if (!sessionId) {
    locals.membre = null;
    return next();
  }
  const membreId = await getSessionMembreId(sessionId);
  if (!membreId) {
    locals.membre = null;
    return next();
  }
  // Lazy import pour ne pas charger Drizzle au top-level du bundle
  const { db } = await import("@kiveclair/db");
  const { membre } = await import("@kiveclair/db/schema");
  const { eq } = await import("drizzle-orm");
  const rows = await db.select().from(membre).where(eq(membre.id, membreId)).limit(1);
  locals.membre = rows[0] ?? null;
  return next();
});
