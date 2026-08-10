import type { APIRoute } from "astro";
import { randomUUID } from "node:crypto";
import { getTableColumns } from "drizzle-orm";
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

  const { db, eq, schema } = await import("@kiveclair/db");
  const table = (schema as unknown as Record<string,object|undefined>)[OPERATION_TABLE[operationRaw]];
  if (!table) return new Response("Schéma Teem non déployé", { status: 503 });
  const values = normalizeTeemPayload(operationRaw, form);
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
      if (mutation.handled) return redirect(REDIRECTS[operationRaw.split(".")[0]] ?? "/", 303);
      if (process.env.TEEM_LEGACY_FALLBACK === "false") return new Response("Opération Odoo non disponible", { status: 409 });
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
