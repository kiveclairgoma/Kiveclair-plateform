import type { APIRoute } from "astro";
import { db, schema } from "@kiveclair/db";
import { canModerateKind } from "../../../lib/moderation";
import { isSameOriginRequest } from "../../../lib/security";
import { readBoundedForm } from "../../../lib/teem";

/**
 * POST /api/parcours/create — Crée un nouveau parcours Academy (statut pending)
 */
export const prerender = false;

const PILIERS = ["bitcoin", "ia", "open_source", "entrepreneuriat"] as const;
const NIVEAUX = ["débutant", "intermédiaire", "avancé"] as const;

export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const membre = locals.membre;
  if (!membre) return new Response("Authentification requise", { status: 401 });
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) return new Response("Origine refusée", { status: 403 });
  if (!(await canModerateKind(membre.id, membre.role ?? "", "parcours"))) return new Response("Permission insuffisante", { status: 403 });

  const form = await readBoundedForm(request, 65_536);
  const titre = String(form.get("titre") ?? "").trim().slice(0, 200);
  const pilier = String(form.get("pilier") ?? "").trim();
  const niveau = String(form.get("niveau") ?? "").trim();
  const langue = String(form.get("langue") ?? "fr").trim().slice(0, 8);
  const description = String(form.get("description") ?? "").trim().slice(0, 2000) || null;

  if (titre.length < 3) return new Response("Titre trop court", { status: 400 });
  if (!PILIERS.includes(pilier as any)) return new Response("Pilier invalide", { status: 400 });
  if (!NIVEAUX.includes(niveau as any)) return new Response("Niveau invalide", { status: 400 });

  const slug = titre
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 200) + "-" + Date.now().toString(36);

  try {
    await db.insert(schema.parcours).values({
      titre,
      slug,
      pilier: pilier as any,
      niveau: niveau as any,
      langue,
      description,
      auteurId: membre.id,
      statut: "pending" as any,
    });
  } catch (err) {
    console.error("[parcours/create]", err);
    return new Response("Échec de création du parcours", { status: 500 });
  }

  return redirect("/moderation/academy?created=1", 302);
};
