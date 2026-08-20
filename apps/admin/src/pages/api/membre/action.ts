import type { APIRoute } from "astro";
import { db, eq, schema } from "@kiveclair/db";
import { canAssignMemberRole } from "../../../lib/agents";
import { canManageMembers, isSameOriginRequest } from "../../../lib/security";

export const prerender = false;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

export const POST: APIRoute = async ({ request, locals }) => {
  if (!locals.membre) return json({ ok: false, error: "Authentification requise" }, 401);
  if (!canManageMembers(locals.membre.role ?? "")) {
    return json({ ok: false, error: "Droits d'administration requis" }, 403);
  }
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) {
    return json({ ok: false, error: "Origine refusée" }, 403);
  }

  let payload: Record<string, unknown>;
  try {
    const contentType = request.headers.get("content-length") ?? "";
    const parsed = await request.json();
    payload = parsed as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "Données invalides" }, 400);
  }

  const memberId = Number(payload.id ?? 0);
  const action = String(payload.action ?? "").trim();

  if (!memberId) return json({ ok: false, error: "ID du membre requis" }, 422);

  try {
    const [target] = await db.select().from(schema.membre).where(eq(schema.membre.id, memberId)).limit(1);
    if (!target) return json({ ok: false, error: "Membre introuvable" }, 404);
    if (memberId === locals.membre.id) {
      return json({ ok: false, error: "Vous ne pouvez pas modifier votre propre compte via cette action" }, 400);
    }
    if (target.role === "hq" && locals.membre.role !== "hq") {
      return json({ ok: false, error: "Seul un HQ peut modifier un autre HQ" }, 403);
    }

    if (action === "delete") {
      const deleted = await db.delete(schema.membre).where(eq(schema.membre.id, memberId)).returning();
      if (deleted.length !== 1) return json({ ok: false, error: "Suppression impossible" }, 409);
      await db.insert(schema.auditLog).values({
        actorType: "human",
        actorId: locals.membre.id,
        action: "member.deleted",
        resourceType: "membre",
        resourceId: memberId,
        before: { role: target.role, statut: target.statut },
        after: null,
        metadata: {},
      });
      return json({ ok: true, deleted: true, memberId });
    }

    if (action === "update_role") {
      const newRole = String(payload.role ?? "membre");
      if (!["admin", "lead", "membre", "guest"].includes(newRole)) {
        return json({ ok: false, error: "Rôle invalide" }, 422);
      }
      if (!canAssignMemberRole(locals.membre.role, locals.membre.id, memberId, newRole)) {
        return json({ ok: false, error: "Transition de rôle refusée par la politique RBAC" }, 403);
      }
      const updated = await db.update(schema.membre).set({ role: newRole }).where(eq(schema.membre.id, memberId)).returning();
      if (updated.length !== 1) return json({ ok: false, error: "Mise à jour impossible" }, 409);
      await db.insert(schema.auditLog).values({
        actorType: "human",
        actorId: locals.membre.id,
        action: "member.role.updated",
        resourceType: "membre",
        resourceId: memberId,
        before: { role: target.role },
        after: { role: newRole },
        metadata: {},
      });
      return json({ ok: true, memberId, role: newRole });
    }

    if (action === "update_statut") {
      const newStatut = String(payload.statut ?? "approved") as "approved" | "pending" | "rejected";
      if (!["approved", "pending", "rejected"].includes(newStatut)) {
        return json({ ok: false, error: "Statut invalide" }, 422);
      }
      const updated = await db.update(schema.membre).set({ statut: newStatut }).where(eq(schema.membre.id, memberId)).returning();
      if (updated.length !== 1) return json({ ok: false, error: "Mise à jour impossible" }, 409);
      await db.insert(schema.auditLog).values({
        actorType: "human",
        actorId: locals.membre.id,
        action: "member.statut.updated",
        resourceType: "membre",
        resourceId: memberId,
        before: { statut: target.statut },
        after: { statut: newStatut },
        metadata: {},
      });
      return json({ ok: true, memberId, statut: newStatut });
    }

    return json({ ok: false, error: "Action non reconnue" }, 400);
  } catch (error) {
    console.error("[MemberActionError]", error);
    return json({ ok: false, error: "Erreur lors de l'opération sur le membre" }, 500);
  }
};
