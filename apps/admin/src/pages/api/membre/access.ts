import type { APIRoute } from "astro";
import { updateMemberAccess, type ManagedRole } from "../../../lib/crm";
import { isSameOriginRequest } from "../../../lib/security";

export const prerender = false;

const ROLES = new Set<ManagedRole>(["membre", "formateur", "lead", "admin", "hq"]);

export const POST: APIRoute = async ({ request, locals, redirect }) => {
  if (!locals.membre) return new Response("Authentification requise", { status: 401 });
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) {
    return new Response("Origine refusée", { status: 403 });
  }
  const form = await request.formData();
  const targetId = Number(form.get("id"));
  const nextRole = String(form.get("role") ?? "") as ManagedRole;
  const scopes = form.getAll("scopes").map(String);
  if (!Number.isInteger(targetId) || targetId <= 0 || !ROLES.has(nextRole)) {
    return new Response("Données invalides", { status: 422 });
  }
  const updated = await updateMemberAccess({
    actorId: locals.membre.id,
    actorRole: locals.membre.role,
    targetId,
    nextRole,
    scopes,
  });
  if (!updated) return new Response("Modification refusée par la politique RBAC", { status: 403 });
  return redirect(`/membres/${targetId}?updated=1`, 303);
};
