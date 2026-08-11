import type { APIRoute } from "astro";
import { randomUUID } from "node:crypto";
import { eq, getTableColumns } from "drizzle-orm";
import { isSameOriginRequest } from "../../../lib/security";
import {
  activeTeemScopes, canReadTeem, canWriteTeem, isTeemOperation, normalizeTeemPayload,
  OPERATION_SCOPE, OPERATION_TABLE, readBoundedForm, validateTeemPayload, listTeemRows, type TeemRow,
} from "../../../lib/teem";
import { encryptVaultSecret } from "../../../lib/vault";
import { mutateOdooTeem, odooTeemEnabled, odooTeemMethodError } from "../../../lib/odoo-teem";

export const prerender = false;
const REDIRECTS: Record<string,string> = { event:"/agenda", task:"/taches", idea:"/boite-a-idees", comment:"/boite-a-idees", document:"/documents", transaction:"/finances", swap:"/finances", setting:"/finances", vault:"/equipe", invitation:"/equipe" };
type InsertBuilder = (table: object) => { values(value: Record<string,unknown>): { returning(): Promise<TeemRow[]> } };
type UpdateBuilder = (table: object) => { set(value: Record<string,unknown>): { where(condition: unknown): { returning(): Promise<TeemRow[]> } } };

function validSourceId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function monthKey(value: unknown): string | null {
  const match = String(value ?? "").match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : null;
}

async function persistOdooProjection(
  db: typeof import("@kiveclair/db").db,
  schema: typeof import("@kiveclair/db").schema,
  operation: string,
  values: Record<string, unknown>,
  mutation: { id?: number; sourceId?: string },
  actorId: number,
): Promise<void> {
  await db.transaction(async (tx) => {
    const sourceId = mutation.sourceId;
    if (sourceId && operation === "event.create") {
      const eventValues = {
        id: sourceId,
        dateStr: String(values.dateStr ?? ""),
        pole: String(values.pole ?? ""),
        sujet: String(values.sujet ?? ""),
        intervenant: String(values.intervenant ?? "") || null,
        lieu: String(values.lieu ?? "") || null,
        statut: String(values.statut ?? "planned"),
        monthKey: monthKey(values.dateStr),
        createdAt: values.createdAt instanceof Date ? values.createdAt : new Date(),
        createdBy: typeof values.createdBy === "string" ? values.createdBy : null,
      };
      const existing = await tx.select({ id: schema.teemEvent.id }).from(schema.teemEvent).where(eq(schema.teemEvent.id, sourceId)).limit(1);
      if (existing.length === 0) await tx.insert(schema.teemEvent).values(eventValues);
      else await tx.update(schema.teemEvent).set(eventValues).where(eq(schema.teemEvent.id, sourceId));
    } else if (sourceId && operation === "event.update") {
      await tx.update(schema.teemEvent).set({
        dateStr: String(values.dateStr ?? ""),
        pole: String(values.pole ?? ""),
        sujet: String(values.sujet ?? ""),
        intervenant: String(values.intervenant ?? "") || null,
        lieu: String(values.lieu ?? "") || null,
        statut: String(values.statut ?? "planned"),
        monthKey: monthKey(values.dateStr),
      }).where(eq(schema.teemEvent.id, sourceId));
    } else if (sourceId && (operation === "task.create" || operation === "task.update" || operation === "task.transition")) {
      const taskValues = {
        id: sourceId,
        titre: String(values.titre ?? "Tâche"),
        detail: String(values.detail ?? "") || null,
        responsable: String(values.responsable ?? "") || null,
        deadline: String(values.deadline ?? "") || null,
        urgent: values.urgent === true,
        statut: String(values.statut ?? "todo"),
        createdAt: values.createdAt instanceof Date ? values.createdAt : new Date(),
        createdBy: typeof values.createdBy === "string" ? values.createdBy : null,
      };
      const existing = await tx.select({ id: schema.teemTask.id }).from(schema.teemTask).where(eq(schema.teemTask.id, sourceId)).limit(1);
      if (existing.length === 0) await tx.insert(schema.teemTask).values(taskValues);
      else {
        const { id: _id, createdAt: _createdAt, createdBy: _createdBy, ...changes } = taskValues;
        await tx.update(schema.teemTask).set(changes).where(eq(schema.teemTask.id, sourceId));
      }
    } else if (sourceId && operation === "transaction.create") {
      const existing = await tx.select({ id: schema.teemTransaction.id }).from(schema.teemTransaction).where(eq(schema.teemTransaction.id, sourceId)).limit(1);
      if (existing.length === 0) {
        await tx.insert(schema.teemTransaction).values({
          id: sourceId,
          dateStr: String(values.dateStr ?? ""),
          description: String(values.description ?? ""),
          montant: String(values.montant ?? "0"),
          type: String(values.type ?? "debit"),
          par: String(values.par ?? ""),
          createdAt: values.createdAt instanceof Date ? values.createdAt : new Date(),
          createdBy: typeof values.createdBy === "string" ? values.createdBy : null,
        });
      }
    }
    await tx.insert(schema.auditLog).values({
      actorType: "human",
      actorId,
      action: `teem.${operation}`,
      resourceType: OPERATION_TABLE[operation as keyof typeof OPERATION_TABLE],
      resourceId: mutation.id ?? null,
      before: null,
      after: operation === "vault.create" ? null : values,
      metadata: { sourceId: sourceId ?? null, odooResId: mutation.id ?? null },
    });
  });
}

export const POST: APIRoute = async ({ request, locals, params, redirect }) => {
  const actor = locals.membre;
  if (!canReadTeem(actor)) return new Response("Authentification requise", { status: 401 });
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) return new Response("Origine refusée", { status: 403 });
  const operationRaw = String(params.operation ?? "");
  if (!isTeemOperation(operationRaw)) return new Response("Opération inconnue", { status: 404 });
  const scopes = await activeTeemScopes(actor!.id);
  if (!canWriteTeem(actor!.role, scopes, OPERATION_SCOPE[operationRaw])) return new Response("Permission insuffisante", { status: 403 });

  let form: FormData;
  try { form = await readBoundedForm(request); } catch { return new Response("Corps invalide ou trop volumineux", { status: 413 }); }
  const validation = validateTeemPayload(operationRaw, form);
  if (!validation.ok) return new Response(validation.error ?? "Données invalides", { status: 400 });

  const { db, schema } = await import("@kiveclair/db");
  const table = (schema as unknown as Record<string,object|undefined>)[OPERATION_TABLE[operationRaw]];
  if (!table) return new Response("Schéma Teem non déployé", { status: 503 });
  const values = normalizeTeemPayload(operationRaw, form);
  if (operationRaw.endsWith(".create") || operationRaw === "setting.update") {
    const requestedSourceId = form.get("idempotencyKey") ?? request.headers.get("idempotency-key");
    values.sourceId = validSourceId(requestedSourceId) ? requestedSourceId : randomUUID();
  }
  const legacyIdentity = (await listTeemRows("teemLegacyIdentity", 250)).find((row) => Number(row.membreId ?? 0) === actor!.id);
  const legacyActorId = typeof legacyIdentity?.id === "string" ? legacyIdentity.id : undefined;
  const actorColumns: Partial<Record<typeof operationRaw,string>> = {
    "event.create":"createdBy", "task.create":"createdBy", "idea.create":"createdBy", "comment.create":"createdBy",
    "document.create":"uploadedBy", "transaction.create":"createdBy", "swap.create":"createdBy",
  };
  const actorColumn = actorColumns[operationRaw];
  if (actorColumn && legacyActorId) values[actorColumn] = legacyActorId;
  const now = new Date();
  if (operationRaw === "setting.update") values.updatedAt = now;
  else if (operationRaw !== "task.transition" && operationRaw !== "task.update" && operationRaw !== "event.update") values.createdAt = now;
  if (operationRaw === "transaction.create" || operationRaw === "swap.create") values.par = actor!.nom;
  if (operationRaw === "vault.create") values.accessRoles = ["hq", "admin"];
  if (operationRaw === "vault.create") {
    const encrypted = encryptVaultSecret(String(form.get("secret") ?? ""));
    Object.assign(values, encrypted);
  }

  if (odooTeemEnabled()) {
    try {
      const mutation = await mutateOdooTeem(operationRaw, values);
      if (mutation.handled) {
        await persistOdooProjection(db, schema, operationRaw, values, mutation, actor!.id);
        return redirect(REDIRECTS[operationRaw.split(".")[0]] ?? "/", 303);
      }
      if (process.env.TEEM_LEGACY_FALLBACK !== "true") return new Response("Opération Odoo non disponible", { status: 409 });
    } catch (error) {
      console.error("[teem] mutation Odoo échouée", { operation: operationRaw, error: odooTeemMethodError(error) });
      return new Response("Écriture Odoo non appliquée", { status: 409 });
    }
  }

  try {
    await db.transaction(async (tx) => {
      let created: TeemRow | undefined;
      if (operationRaw.endsWith(".delete")) {
        type DeleteBuilder = (table: object) => { where(condition: unknown): Promise<unknown> };
        const columns = getTableColumns(table as never) as Record<string,unknown>;
        const id = String(values.id ?? "");
        await (tx.delete as unknown as DeleteBuilder)(table).where(eq(columns.id as never, id));
        created = { id };
      }
      else if (operationRaw === "setting.update") {
        const columns = getTableColumns(table as never) as Record<string,unknown>;
        const key = String(values.key ?? "");
        const updated = await (tx.update as unknown as UpdateBuilder)(table).set(values).where(eq(columns.key as never, key)).returning();
        created = updated[0];
      }
      else if (operationRaw === "task.transition") {
        const columns = getTableColumns(table as never) as Record<string,unknown>;
        const id = String(values.id ?? "");
        const statut = String(values.statut ?? "");
        const updated = await (tx.update as unknown as UpdateBuilder)(table).set({ statut }).where(eq(columns.id as never, id)).returning();
        created = updated[0];
        if (!created) throw new Error("TASK_NOT_FOUND");
      }
      else if (operationRaw === "task.update" || operationRaw === "event.update") {
        const columns = getTableColumns(table as never) as Record<string,unknown>;
        const id = String(values.id ?? "");
        const { id: _id, ...changes } = values;
        const updated = await (tx.update as unknown as UpdateBuilder)(table).set(changes).where(eq(columns.id as never, id)).returning();
        created = updated[0];
        if (!created) throw new Error("RESOURCE_NOT_FOUND");
      }
      if (!created) created = (await (tx.insert as unknown as InsertBuilder)(table).values({ id: randomUUID(), ...values }).returning())[0];
      const resourceUuid = typeof created?.id === "string" ? created.id : undefined;
      const safeAfter = operationRaw === "vault.create" ? { name: values.name, type: values.type, username: values.username } : values;
      await tx.insert(schema.auditLog).values({ actorType:"human", actorId:actor!.id, action:`teem.${operationRaw}`, resourceType:OPERATION_TABLE[operationRaw], resourceId:null, before:null, after:safeAfter, metadata:resourceUuid ? { resourceUuid } : {} });
    });
  } catch (error) {
    // Ne jamais journaliser le formulaire ni un secret. Le type d'opération suffit au diagnostic.
    console.error("[teem] mutation échouée", { operation: operationRaw, error: error instanceof Error ? error.name : "UNKNOWN" });
    return new Response("Écriture non appliquée", { status: 409 });
  }
  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refUrl = new URL(referer);
      if (refUrl.origin === new URL(request.url).origin) return redirect(refUrl.pathname, 303);
    } catch {}
  }
  return redirect(REDIRECTS[operationRaw.split(".")[0]] ?? "/", 303);
};
