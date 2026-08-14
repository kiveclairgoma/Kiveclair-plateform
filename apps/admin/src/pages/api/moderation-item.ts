import type { APIRoute } from "astro";
import { eq } from "@kiveclair/db";
import { getModerationFields } from "../../lib/moderation-fields.mjs";
import { ALL_KINDS, canModerateKind, moderationTable, type PendingKind } from "../../lib/moderation";
import { isSameOriginRequest } from "../../lib/security";
import { readBoundedForm } from "../../lib/teem";
import { articlePublicationErrors } from "../../lib/article-publication.mjs";

export const prerender = false;

type EditableField = {
  name: string;
  label: string;
  type: string;
  required?: boolean;
  options?: string[];
};

function parseValue(field: EditableField, raw: string): unknown {
  const value = raw.trim();
  if (field.type === "list") return value ? value.split(",").map((item) => item.trim()).filter(Boolean).slice(0, 100) : [];
  if (field.type === "datetime-local") {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new Error("DATE_INVALID");
    return date;
  }
  if (field.type === "date") {
    if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("DATE_INVALID");
    return value ? new Date(`${value}T00:00:00.000Z`) : null;
  }
  if (field.type === "url" && value) {
    const url = new URL(value);
    if (url.protocol !== "https:" && !(url.protocol === "http:" && url.hostname === "localhost")) throw new Error("URL_INVALID");
  }
  if (field.type === "select" && value && field.options && !field.options.includes(value)) throw new Error("OPTION_INVALID");
  return value || null;
}

export const POST: APIRoute = async ({ request, locals, redirect }) => {
  const actor = locals.membre;
  if (!actor) return redirect("/login", 303);
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) return new Response("Origine refusée", { status: 403 });

  let form: FormData;
  try { form = await readBoundedForm(request, 262_144); }
  catch { return new Response("Corps invalide ou trop volumineux", { status: 413 }); }

  const kind = String(form.get("kind") ?? "") as PendingKind;
  const id = Number(form.get("id") ?? 0);
  const action = String(form.get("action") ?? "");
  const status = ["pending", "approved", "rejected"].includes(String(form.get("status")))
    ? String(form.get("status"))
    : "pending";

  if (!ALL_KINDS.includes(kind) || !Number.isInteger(id) || id <= 0 || !["update", "delete"].includes(action)) {
    return new Response("Mutation invalide", { status: 400 });
  }
  if (!(await canModerateKind(actor.id, actor.role ?? "", kind))) return new Response("Permission insuffisante", { status: 403 });

  const table = moderationTable(kind);
  const fields = getModerationFields(kind) as EditableField[];
  if (action === "update" && fields.length === 0) return new Response("Ce type n’est pas modifiable ici", { status: 400 });

  const changes: Record<string, unknown> = {};
  if (action === "update") {
    try {
      for (const field of fields) {
        const raw = String(form.get(field.name) ?? "");
        if (field.required && !raw.trim()) return new Response(`${field.label} est obligatoire`, { status: 400 });
        changes[field.name] = parseValue(field, raw);
      }
      if (kind === "article" && articlePublicationErrors(changes).length > 0) {
        return new Response("Une couverture valide et au moins un lien Markdown HTTPS sont obligatoires", { status: 400 });
      }
    } catch {
      return new Response("Valeur invalide", { status: 400 });
    }
  }

  try {
    const result = await (await import("@kiveclair/db")).db.transaction(async (tx) => {
      const before = await tx.select().from(table).where(eq(table.id, id)).limit(1);
      if (before.length !== 1) return null;

      let after: unknown = null;
      if (action === "delete") {
        const deleted = await tx.delete(table).where(eq(table.id, id)).returning();
        if (deleted.length !== 1) return null;
      } else {
        const updated = await tx.update(table).set(changes).where(eq(table.id, id)).returning();
        if (updated.length !== 1) return null;
        after = updated[0];
      }

      const { schema } = await import("@kiveclair/db");
      await tx.insert(schema.auditLog).values({
        actorType: "human",
        actorId: actor.id,
        action: `moderation.${action}`,
        resourceType: kind,
        resourceId: id,
        before: before[0],
        after,
        metadata: { source: "moderation-queue" },
      } as any);
      return true;
    });
    if (!result) return new Response("Élément introuvable", { status: 404 });
  } catch (error) {
    console.error("[moderation-item] mutation non appliquée", { kind, id, action, error: error instanceof Error ? error.name : "UNKNOWN" });
    return new Response("Mutation non appliquée", { status: 409 });
  }

  return redirect(`/moderation/${kind}?status=${status}`, 303);
};
