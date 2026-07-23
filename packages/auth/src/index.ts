// Helpers d'authentification maison (membre communauté).
// Usage côté routes API Astro (SSR) : login -> createSession -> cookie httpOnly.
// Le package est ADDITIF : il n'est câblé à aucune page pour l'instant (branchement
// prévu après l'i18n). Aucun impact sur le build statique des espaces.
//
// Hash : bcryptjs (pur JS, aucun binaire natif) — se bundle et s'exécute partout sans souci.

import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db } from "@kiveclair/db";
import { account, session } from "./schema";

const SESSION_TTL_DAYS = 30;

export async function registerMemberAccount(membreId: number, email: string, password: string) {
  const passwordHash = await bcrypt.hash(password, 10);
  await db.insert(account).values({ membreId, email, passwordHash });
  return true;
}

export async function verifyMemberCredentials(email: string, password: string): Promise<number | null> {
  const rows = await db.select().from(account).where(eq(account.email, email)).limit(1);
  if (rows.length === 0) return null;
  const ok = await bcrypt.compare(password, rows[0].passwordHash);
  return ok ? rows[0].membreId : null;
}

export async function createSession(membreId: number): Promise<string> {
  const id = randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000);
  await db.insert(session).values({ id, membreId, expiresAt });
  return id;
}

export async function getSessionMembreId(sessionId: string | undefined): Promise<number | null> {
  if (!sessionId) return null;
  const rows = await db.select().from(session).where(eq(session.id, sessionId)).limit(1);
  if (rows.length === 0) return null;
  if (rows[0].expiresAt.getTime() < Date.now()) {
    await db.delete(session).where(eq(session.id, sessionId));
    return null;
  }
  return rows[0].membreId;
}

export async function destroySession(sessionId: string) {
  await db.delete(session).where(eq(session.id, sessionId));
}
