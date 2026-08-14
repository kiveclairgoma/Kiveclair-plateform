import type { APIRoute } from "astro";
import {
  setStatus,
  dispatchQueuedPublication,
  canModerateKind,
  ALL_KINDS,
  KIND_LABELS,
  type PendingKind,
} from "../../lib/moderation";
import { isSameOriginRequest } from "../../lib/security";

export const prerender = false;

export const POST: APIRoute = async ({ request, redirect, locals }) => {
  // Sécurité : le middleware a déjà garanti le rôle admin. Double vérification.
  if (!locals.membre) return redirect("/login", 303);

  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) {
    return new Response("Origine refusée", { status: 403 });
  }

  const form = await request.formData();
  const kind = String(form.get("kind") ?? "") as PendingKind;
  const id = Number(form.get("id") ?? 0);
  const statut = String(form.get("statut") ?? "") as "approved" | "rejected";
  const motif = String(form.get("motif") ?? "").trim() || undefined;

  if (!ALL_KINDS.includes(kind) || !id || (statut !== "approved" && statut !== "rejected")) {
    return redirect("/", 303);
  }

  if (statut === "rejected" && !motif) {
    return new Response("Le motif de rejet est obligatoire", { status: 400 });
  }
  if (!(await canModerateKind(locals.membre.id, locals.membre.role ?? "", kind))) {
    return new Response("Permission insuffisante", { status: 403 });
  }

  const updated = await setStatus(kind, id, statut, locals.membre.id, locals.membre.role ?? "", motif);
  if (!updated) return new Response("Décision non appliquée", { status: 409 });

  // Notification e-mail automatique au candidat
  try {
    const { sendEmailNotification, getStatusDecisionEmail } = await import("../../lib/email-notifications");
    const item = updated.row as any;
    const targetEmail = item?.email || item?.membreEmail;
    const targetNom = item?.nom || item?.auteurNom || item?.auteur || "Candidat";
    const titre = item?.titre || item?.nom || `#${id}`;

    if (targetEmail) {
      const emailContent = getStatusDecisionEmail(targetNom, KIND_LABELS[kind] || kind, titre, statut === "approved", motif);
      await sendEmailNotification({
        to: targetEmail,
        subject: emailContent.subject,
        html: emailContent.html,
      });
    }
  } catch {
    /* l'échec d'envoi d'email ne bloque pas la modération */
  }

  if (updated.publication) {
    try {
      await dispatchQueuedPublication(updated.publication);
    } catch (error) {
      console.error("[publication-webhook] dispatch non finalisé", {
        runId: updated.publication.runId,
        eventType: updated.publication.event.eventType,
        error: error instanceof Error ? error.message : "UNKNOWN",
      });
    }
  }
  return redirect(`/moderation/${kind}`, 303);
};
