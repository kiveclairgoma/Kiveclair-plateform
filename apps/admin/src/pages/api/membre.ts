import type { APIRoute } from "astro";
import { setMembreStatut } from "../../lib/moderation";
import { canManageMembers, isSameOriginRequest } from "../../lib/security";

export const prerender = false;

export const POST: APIRoute = async ({ request, redirect, locals }) => {
  if (!locals.membre) return redirect("/login", 303);
  if (!canManageMembers(locals.membre.role ?? "")) {
    return new Response("Permission insuffisante", { status: 403 });
  }
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) {
    return new Response("Origine refusée", { status: 403 });
  }

  const form = await request.formData();
  const id = Number(form.get("id") ?? 0);
  const statut = String(form.get("statut") ?? "") as "approved" | "rejected";

  if (!id || (statut !== "approved" && statut !== "rejected")) {
    return redirect("/membres", 303);
  }

  const updated = await setMembreStatut(id, statut, locals.membre.id);
  if (!updated) return new Response("Décision non appliquée", { status: 409 });
  return redirect("/membres", 303);
};
