import type { APIRoute } from "astro";
import { createHash, randomUUID } from "node:crypto";
import { and, asc, eq, getTableColumns, lt, sql } from "drizzle-orm";
import { isSameOriginRequest } from "../../../lib/security";
import {
  activeTeemScopes, canReadTeem, canWriteTeem, isTeemOperation, normalizeTeemPayload,
  OPERATION_SCOPE, OPERATION_TABLE, readBoundedForm, validateTeemPayload, listTeemRows, type TeemRow,
} from "../../../lib/teem";
import { encryptVaultSecret } from "../../../lib/vault";
import { mutateOdooTeem, odooConfigurationState, odooTeemEnabled, odooTeemMethodError, odooTeemSupports } from "../../../lib/odoo-teem";

export const prerender = false;
const REDIRECTS: Record<string,string> = { event:"/agenda", task:"/taches", idea:"/boite-a-idees", comment:"/boite-a-idees", document:"/documents", transaction:"/finances", swap:"/finances", setting:"/finances", vault:"/equipe", invitation:"/equipe" };
type InsertBuilder = (table: object) => { values(value: Record<string,unknown>): { returning(): Promise<TeemRow[]> } };
type UpdateBuilder = (table: object) => { set(value: Record<string,unknown>): { where(condition: unknown): { returning(): Promise<TeemRow[]> } } };

function odooErrorRedirect(request: Request, operation: string): Response {
  const fallback = REDIRECTS[operation.split(".")[0]] ?? "/";
  const referer = request.headers.get("referer");
  let target = fallback;
  if (referer) {
    try {
      const refUrl = new URL(referer);
      if (refUrl.origin === new URL(request.url).origin) target = refUrl.pathname;
    } catch {}
  }
  return new Response(null, { status: 303, headers: { Location: `${target}?erreur=odoo` } });
}

function validSourceId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value) && value === value.toLowerCase();
}

function stableSettingSourceId(key: string): string {
  const digest = createHash("sha256").update(`kiveclair:teem:setting:${key}`).digest("hex");
  const variant = (8 + (Number.parseInt(digest[16], 16) % 4)).toString(16);
  return `${digest.slice(0, 8)}-${digest.slice(8, 12)}-5${digest.slice(13, 16)}-${variant}${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
}

function monthKey(value: unknown): string | null {
  const raw = value instanceof Date ? value.toISOString() : typeof value === "string" ? value : "";
  const match = raw.match(/^(\d{4})-(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : null;
}

function canonicalProjectionJson(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map((item) => canonicalProjectionJson(item)).join(",")}]`;
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonicalProjectionJson(object[key])}`).join(",")}}`;
  }
  if (value === undefined) return "null";
  return JSON.stringify(value);
}

function idempotencyFingerprint(values: Record<string, unknown>): string {
  const stableValues = Object.fromEntries(Object.entries(values).filter(([key]) =>
    !["createdAt", "updatedAt", "ciphertext", "iv", "authTag"].includes(key),
  ));
  return createHash("sha256").update(canonicalProjectionJson(stableValues)).digest("hex");
}

const NULLABLE_TEXT_COLUMNS = new Set(["detail", "responsable", "intervenant", "lieu", "par"]);
const SENSITIVE_KEY_RE = /(?:password|passwd|secret|token|api[_-]?key|authorization|private[_-]?key|ciphertext|auth[_-]?tag|nsec)/i;
const SENSITIVE_VALUE_RE = /(?:-----BEGIN [^-]+ PRIVATE KEY-----|\bnsec1[0-9a-z]+\b|\bsk-[A-Za-z0-9_-]{16,}\b|\bbearer\s+[A-Za-z0-9._~+/=-]{16,}\b|(?:password|secret|token|api[_-]?key|private[_-]?key|authorization)\s*[:=])/i;
const CREDENTIAL_VALUE_RE = /(?:\b(?:AKIA|ASIA|AROA)[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{20,}\b|\b(?:gh[pousr]_|github_pat_|xox[baprs]-|sk_(?:live|test)_|rk_(?:live|test)_|sq0atp-)[A-Za-z0-9_-]{12,}\b|\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b|(?:access[_-]?token|refresh[_-]?token|client[_-]?secret|credential)\s*[:=])/i;
const UUID_VALUE_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function looksOpaqueSecret(value: string): boolean {
  const compact = value.trim();
  if (CREDENTIAL_VALUE_RE.test(compact)) return true;
  if (UUID_VALUE_RE.test(compact) || /^\d{4}-\d{2}-\d{2}(?:[T ][0-9:.+-]+Z?)?$/.test(compact) || /^-?\d+(?:\.\d+)?$/.test(compact) || /^https?:\/\/[^\s]+$/i.test(compact) || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(compact) || compact.length < 20 || /\s/.test(compact)) return false;
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(compact)).length;
  return classes >= 2 && new Set(compact).size >= 8;
}

function assertSafeDurablePayload(value: unknown, path = ""): void {
  if (value instanceof Date) return;
  if (Array.isArray(value)) {
    value.forEach((child, index) => assertSafeDurablePayload(child, `${path}${index}.`));
    return;
  }
  if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      if (["ciphertext", "iv", "authTag", "auth_tag"].includes(key)) continue;
      if (SENSITIVE_KEY_RE.test(key)) throw new Error(`PAYLOAD_SENSITIVE_KEY:${path}${key}`);
      assertSafeDurablePayload(child, `${path}${key}.`);
    }
    return;
  }
  if (typeof value === "string" && (SENSITIVE_VALUE_RE.test(value) || CREDENTIAL_VALUE_RE.test(value) || looksOpaqueSecret(value))) {
    throw new Error(`PAYLOAD_SENSITIVE_VALUE:${path || "<root>"}`);
  }
}

function durableText(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(`${label}_DURABLE_TYPE_INVALID`);
  return value;
}

function projectionValuesEqual(column: string, left: unknown, right: unknown): boolean {
  if (NULLABLE_TEXT_COLUMNS.has(column) && ((left === null && right === "") || (left === "" && right === null))) return true;
  if (left === null || left === undefined || right === null || right === undefined) return left === right;
  if (left instanceof Date || right instanceof Date) {
    if (!(left instanceof Date) || !(right instanceof Date) || Number.isNaN(left.valueOf()) || Number.isNaN(right.valueOf())) return false;
    return left.valueOf() === right.valueOf();
  }
  if (typeof left !== typeof right) return false;
  return left === right;
}

function projectionMatchesPayload(row: Record<string, unknown>, payload: Record<string, unknown>, mapping: Record<string, string>): boolean {
  return Object.entries(mapping).every(([column, payloadKey]) => {
    if (!(payloadKey in payload)) return true;
    return projectionValuesEqual(column, row[column], payload[payloadKey]);
  });
}

function projectionDate(value: unknown, label: string): Date {
  if (value instanceof Date && !Number.isNaN(value.valueOf())) return value;
  if (typeof value !== "string" || !value.trim()) throw new Error(`${label}_PROJECTION_DATE_INVALID`);
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) throw new Error(`${label}_PROJECTION_DATE_INVALID`);
  return date;
}

function projectionText(value: unknown, label: string): string {
  if (value === null || value === undefined || value === false) return "";
  if (typeof value !== "string") throw new Error(`${label}_PROJECTION_TYPE_INVALID`);
  return value;
}

function projectionNullableText(value: unknown, label: string): string | null {
  const text = projectionText(value, label);
  return text || null;
}

function projectionCreatedBy(value: unknown): string | null {
  return typeof value === "string" && value ? value : null;
}

const FALLBACK_SOURCE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function fallbackSourceId(value: unknown, label: string): string {
  if (typeof value !== "string" || !FALLBACK_SOURCE_ID_RE.test(value) || value !== value.toLowerCase()) {
    throw new Error(`${label}_SOURCE_ID_INVALID`);
  }
  return value;
}

function fallbackSnapshot(row: Record<string, unknown>): Record<string, unknown> {
  const snapshot = Object.fromEntries(Object.entries(row).filter(([key]) => !["ciphertext", "iv", "authTag"].includes(key)));
  assertSafeDurablePayload(snapshot);
  return snapshot;
}

async function requireFallbackOwnership(
  tx: any,
  schema: typeof import("@kiveclair/db").schema,
  resourceType: string,
  sourceId: string,
): Promise<void> {
  const owners = await tx.select({ id: schema.auditLog.id }).from(schema.auditLog).where(and(
    eq(schema.auditLog.resourceType, resourceType),
    sql`(${schema.auditLog.metadata}->>'resourceUuid' = ${sourceId} OR ${schema.auditLog.metadata}->>'sourceId' = ${sourceId})`,
  )).limit(2);
  if (owners.length !== 1) throw new Error("LEGACY_RESOURCE_OWNERSHIP_MISSING");
}

function projectionField(payload: Record<string, unknown> | undefined, ...keys: string[]): unknown {
  for (const key of keys) {
    if (payload && payload[key] !== undefined) return payload[key];
  }
  return undefined;
}

async function persistOdooProjection(
  db: typeof import("@kiveclair/db").db,
  schema: typeof import("@kiveclair/db").schema,
  operation: string,
  values: Record<string, unknown>,
  mutation: { id?: number; sourceId?: string; before?: Record<string, unknown> },
  actorId: number,
  requestIdempotencyKey?: string,
): Promise<void> {
  assertSafeDurablePayload(values);
  if (mutation.before) assertSafeDurablePayload(mutation.before);
  await db.transaction(async (tx) => {
    const sourceId = mutation.sourceId;
    const idempotencyHash = sourceId ? idempotencyFingerprint(values) : undefined;
    if (sourceId) {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`teem:${operation}:${sourceId}`}, 0))`);
    }
    const priorOdooAudits = sourceId && mutation.id
      ? await tx.select({ metadata: schema.auditLog.metadata, after: schema.auditLog.after }).from(schema.auditLog).where(and(
        eq(schema.auditLog.action, `teem.${operation}`),
        sql`${schema.auditLog.metadata}->>'sourceId' = ${sourceId}`,
        sql`${schema.auditLog.metadata}->>'odooResId' = ${String(mutation.id)}`,
      )).limit(2)
      : [];
    const projectionOwned = priorOdooAudits.length > 0;
    const sourceIdIsIdempotencyKey = operation.endsWith(".create");
    if (projectionOwned && idempotencyHash && sourceIdIsIdempotencyKey) {
      for (const row of priorOdooAudits) {
        const metadata = (row.metadata ?? {}) as Record<string, unknown>;
        const priorHash = typeof metadata.idempotencyFingerprint === "string"
          ? metadata.idempotencyFingerprint
          : row.after && typeof row.after === "object" && !Array.isArray(row.after)
            ? idempotencyFingerprint(row.after as Record<string, unknown>)
            : undefined;
        if (priorHash && priorHash !== idempotencyHash) throw new Error("IDEMPOTENCY_KEY_PAYLOAD_MISMATCH");
      }
    }
    if (sourceId && operation === "event.create") {
      const eventValues = {
        id: sourceId,
        dateStr: projectionText(values.dateStr, "dateStr"),
        pole: projectionText(values.pole, "pole"),
        sujet: projectionText(values.sujet, "sujet"),
        intervenant: projectionNullableText(values.intervenant, "intervenant"),
        lieu: projectionNullableText(values.lieu, "lieu"),
        statut: projectionText(values.statut, "statut"),
        monthKey: monthKey(values.dateStr),
        createdAt: projectionDate(values.createdAt, "EVENT"),
        createdBy: projectionCreatedBy(values.createdBy),
      };
      const existing = await tx.select({ id: schema.teemEvent.id }).from(schema.teemEvent).where(eq(schema.teemEvent.id, sourceId)).limit(1);
      if (existing.length === 0) await tx.insert(schema.teemEvent).values(eventValues);
      else {
        if (!projectionOwned) throw new Error("LEGACY_EVENT_PROJECTION_COLLISION");
        const { createdAt: _createdAt, createdBy: _createdBy, ...eventChanges } = eventValues;
        await tx.update(schema.teemEvent).set(eventChanges).where(eq(schema.teemEvent.id, sourceId));
      }
    } else if (sourceId && operation === "event.update") {
      const existing = await tx.select().from(schema.teemEvent).where(eq(schema.teemEvent.id, sourceId)).limit(1);
      if (existing[0] && !projectionOwned && !mutation.before) throw new Error("LEGACY_EVENT_PRECONDITION_MISSING");
      if (existing[0] && mutation.before && !projectionMatchesPayload(existing[0] as Record<string, unknown>, mutation.before, { dateStr: "dateStr", pole: "pole", sujet: "sujet", intervenant: "intervenant", lieu: "lieu", statut: "statut" })) throw new Error("LEGACY_EVENT_PROJECTION_COLLISION");
      const updated = await tx.update(schema.teemEvent).set({
        dateStr: projectionText(values.dateStr, "dateStr"),
        pole: projectionText(values.pole, "pole"),
        sujet: projectionText(values.sujet, "sujet"),
        intervenant: projectionNullableText(values.intervenant, "intervenant"),
        lieu: projectionNullableText(values.lieu, "lieu"),
        statut: projectionText(values.statut, "statut"),
        monthKey: monthKey(values.dateStr),
      }).where(eq(schema.teemEvent.id, sourceId)).returning();
      if (updated.length === 0) await tx.insert(schema.teemEvent).values({
        id: sourceId,
        dateStr: projectionText(values.dateStr, "dateStr"),
        pole: projectionText(values.pole, "pole"),
        sujet: projectionText(values.sujet, "sujet"),
        intervenant: projectionNullableText(values.intervenant, "intervenant"),
        lieu: projectionNullableText(values.lieu, "lieu"),
        statut: projectionText(values.statut, "statut"),
        monthKey: monthKey(values.dateStr),
        createdAt: projectionDate(projectionField(mutation.before, "createdAt", "created_at") ?? values.createdAt, "EVENT"),
        createdBy: projectionCreatedBy(projectionField(mutation.before, "createdBy", "created_by") ?? values.createdBy),
      });
    } else if (sourceId && operation === "task.transition") {
      const existing = await tx.select().from(schema.teemTask).where(eq(schema.teemTask.id, sourceId)).limit(1);
      if (existing[0] && !projectionOwned && !mutation.before) throw new Error("LEGACY_TASK_TRANSITION_PRECONDITION_MISSING");
      if (existing[0] && mutation.before && !projectionMatchesPayload(existing[0] as Record<string, unknown>, mutation.before, { titre: "titre", detail: "detail", responsable: "responsable", deadline: "deadline", urgent: "urgent", statut: "statut" })) throw new Error("LEGACY_TASK_PROJECTION_COLLISION");
      const updated = await tx.update(schema.teemTask).set({
        statut: projectionText(values.statut, "statut"),
      }).where(eq(schema.teemTask.id, sourceId)).returning();
      if (updated.length === 0) {
        const before = mutation.before;
        if (!before) throw new Error("TASK_PROJECTION_PAYLOAD_MISSING");
        await tx.insert(schema.teemTask).values({
          id: sourceId,
          titre: projectionText(before.titre, "titre"),
          detail: projectionNullableText(before.detail, "detail"),
          responsable: projectionNullableText(before.responsable, "responsable"),
          deadline: projectionNullableText(before.deadline, "deadline"),
          urgent: before.urgent === true,
          statut: projectionText(values.statut, "statut"),
          createdAt: projectionDate(projectionField(before, "createdAt", "created_at"), "TASK"),
          createdBy: projectionCreatedBy(projectionField(before, "createdBy", "created_by")),
        });
      }
    } else if (sourceId && (operation === "task.create" || operation === "task.update")) {
      const taskValues = {
        id: sourceId,
        titre: projectionText(values.titre, "titre"),
        detail: projectionNullableText(values.detail, "detail"),
        responsable: projectionNullableText(values.responsable, "responsable"),
        deadline: projectionNullableText(values.deadline, "deadline"),
        urgent: values.urgent === true,
        statut: projectionText(values.statut, "statut"),
        createdAt: projectionDate(values.createdAt ?? projectionField(mutation.before, "createdAt", "created_at"), "TASK"),
        createdBy: projectionCreatedBy(values.createdBy ?? projectionField(mutation.before, "createdBy", "created_by")),
      };
      const existing = await tx.select({ id: schema.teemTask.id }).from(schema.teemTask).where(eq(schema.teemTask.id, sourceId)).limit(1);
      if (existing.length === 0) await tx.insert(schema.teemTask).values(taskValues);
      else {
        if (!projectionOwned && operation === "task.create") throw new Error("LEGACY_TASK_PROJECTION_COLLISION");
        if (!projectionOwned && operation === "task.update" && !mutation.before) throw new Error("LEGACY_TASK_PRECONDITION_MISSING");
        if (mutation.before) {
          const current = await tx.select().from(schema.teemTask).where(eq(schema.teemTask.id, sourceId)).limit(1);
          if (current[0] && !projectionMatchesPayload(current[0] as Record<string, unknown>, mutation.before, { titre: "titre", detail: "detail", responsable: "responsable", deadline: "deadline", urgent: "urgent", statut: "statut" })) throw new Error("LEGACY_TASK_PROJECTION_COLLISION");
        }
        const { id: _id, createdAt: _createdAt, createdBy: _createdBy, ...changes } = taskValues;
        const updated = await tx.update(schema.teemTask).set(changes).where(eq(schema.teemTask.id, sourceId)).returning();
        if (updated.length === 0) throw new Error("TASK_PROJECTION_NOT_FOUND");
      }
    } else if (sourceId && operation === "transaction.create") {
      const existing = await tx.select({ id: schema.teemTransaction.id }).from(schema.teemTransaction).where(eq(schema.teemTransaction.id, sourceId)).limit(1);
      if (existing.length === 0) {
        await tx.insert(schema.teemTransaction).values({
          id: sourceId,
          dateStr: projectionText(values.dateStr, "dateStr"),
          description: projectionText(values.description, "description"),
          montant: projectionText(values.montant, "montant"),
          type: projectionText(values.type, "type"),
          categorie: projectionNullableText(values.categorie, "categorie"),
          par: projectionText(values.par, "par"),
          createdAt: projectionDate(values.createdAt, "TRANSACTION"),
          createdBy: projectionCreatedBy(values.createdBy),
        });
      } else {
        if (!projectionOwned) throw new Error("LEGACY_TRANSACTION_PROJECTION_COLLISION");
        const current = await tx.select().from(schema.teemTransaction).where(eq(schema.teemTransaction.id, sourceId)).limit(1);
        if (current[0] && mutation.before && !projectionMatchesPayload(current[0] as Record<string, unknown>, mutation.before, { dateStr: "dateStr", description: "description", montant: "montant", type: "type", categorie: "categorie", par: "par" })) throw new Error("LEGACY_TRANSACTION_PROJECTION_COLLISION");
        const expected = {
          dateStr: projectionText(values.dateStr, "dateStr"),
          description: projectionText(values.description, "description"),
          montant: projectionText(values.montant, "montant"),
          type: projectionText(values.type, "type"),
          categorie: projectionNullableText(values.categorie, "categorie"),
          par: projectionText(values.par, "par"),
        };
        if (!current[0] || Object.entries(expected).some(([key, value]) => !projectionValuesEqual(key, (current[0] as Record<string, unknown>)[key], value))) {
          throw new Error("TRANSACTION_PROJECTION_PAYLOAD_MISMATCH");
        }
      }
    } else if (sourceId && operation === "swap.create") {
      const swapValues = {
        id: sourceId,
        dateStr: projectionText(values.dateStr, "dateStr"),
        btcAmount: projectionText(values.btcAmount, "btcAmount"),
        usdtAmount: projectionText(values.usdtAmount, "usdtAmount"),
        par: projectionText(values.par, "par"),
        createdAt: projectionDate(values.createdAt, "SWAP"),
        createdBy: projectionCreatedBy(values.createdBy),
      };
      const existing = await tx.select().from(schema.teemSwap).where(eq(schema.teemSwap.id, sourceId)).limit(1);
      if (existing.length === 0) await tx.insert(schema.teemSwap).values(swapValues);
      else if (!projectionOwned) throw new Error("LEGACY_SWAP_PROJECTION_COLLISION");
      else if (Object.entries(swapValues).some(([key, value]) => key !== "createdAt" && !projectionValuesEqual(key, (existing[0] as Record<string, unknown>)[key], value))) {
        throw new Error("SWAP_PROJECTION_PAYLOAD_MISMATCH");
      }
    } else if (sourceId && operation === "setting.update") {
      const key = projectionText(values.key, "key");
      const settingValues = {
        key,
        value: durableText(values.value, "SETTING_VALUE"),
        updatedAt: projectionDate(values.updatedAt, "SETTING"),
      };
      const existing = await tx.select().from(schema.teemSetting).where(eq(schema.teemSetting.key, key)).limit(1);
      if (existing.length === 0) {
        await tx.insert(schema.teemSetting).values({ id: sourceId, ...settingValues });
      } else {
        await tx.update(schema.teemSetting).set({ value: settingValues.value, updatedAt: settingValues.updatedAt }).where(eq(schema.teemSetting.key, key));
      }
    } else if (sourceId && operation === "comment.create") {
      const commentValues = {
        id: sourceId,
        entityType: durableText(values.entityType, "COMMENT_ENTITY_TYPE"),
        entityId: durableText(values.entityId, "COMMENT_ENTITY_ID"),
        content: durableText(values.content, "COMMENT_CONTENT"),
        createdAt: projectionDate(values.createdAt, "COMMENT"),
        createdBy: projectionCreatedBy(values.createdBy),
      };
      const existing = await tx.select().from(schema.teemComment).where(eq(schema.teemComment.id, sourceId)).limit(1);
      if (existing.length === 0) await tx.insert(schema.teemComment).values(commentValues);
      else if (!projectionOwned) throw new Error("LEGACY_COMMENT_PROJECTION_COLLISION");
      else if (Object.entries(commentValues).some(([key, value]) => key !== "createdAt" && !projectionValuesEqual(key, (existing[0] as Record<string, unknown>)[key], value))) {
        throw new Error("COMMENT_PROJECTION_PAYLOAD_MISMATCH");
      }
    }
    const idempotencyKey = requestIdempotencyKey ?? sourceId;
    if (sourceId && mutation.id && idempotencyHash) {
      const prior = await tx.select({ id: schema.auditLog.id, metadata: schema.auditLog.metadata, after: schema.auditLog.after }).from(schema.auditLog).where(and(
        eq(schema.auditLog.action, `teem.${operation}`),
        sql`${schema.auditLog.metadata}->>'sourceId' = ${sourceId}`,
      )).limit(2);
      for (const row of prior) {
        const priorMetadata = (row.metadata ?? {}) as Record<string, unknown>;
        if (String(priorMetadata.odooResId ?? "") !== String(mutation.id)) continue;
        const priorHash = typeof priorMetadata.idempotencyFingerprint === "string"
          ? priorMetadata.idempotencyFingerprint
          : row.after && typeof row.after === "object" && !Array.isArray(row.after)
            ? idempotencyFingerprint(row.after as Record<string, unknown>)
            : undefined;
        if (priorHash === idempotencyHash) return;
      }
    }
    await tx.insert(schema.auditLog).values({
      actorType: "human",
      actorId,
      action: `teem.${operation}`,
      resourceType: OPERATION_TABLE[operation as keyof typeof OPERATION_TABLE],
      resourceId: mutation.id ?? null,
      before: mutation.before ?? null,
      after: operation === "vault.create" ? null : values,
      metadata: {
        sourceId: sourceId ?? null,
        odooResId: mutation.id ?? null,
        ...(requestIdempotencyKey ? { requestIdempotencyKey } : {}),
        ...(idempotencyKey && idempotencyHash ? { idempotencyKey, idempotencyFingerprint: idempotencyHash } : {}),
      },
    });
  });
}

type ProjectionMutation = { id?: number; sourceId?: string; before?: Record<string, unknown> };

function projectionRetryValues(values: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(values).filter(([key]) => !["ciphertext", "iv", "authTag"].includes(key)));
}

async function enqueueProjectionRetry(
  db: typeof import("@kiveclair/db").db,
  schema: typeof import("@kiveclair/db").schema,
  operation: string,
  values: Record<string, unknown>,
  mutation: ProjectionMutation,
  actorId: number,
  requestIdempotencyKey?: string,
): Promise<boolean> {
  if (!("automationRun" in schema) || !schema.automationRun) return false;
  const identity = mutation.sourceId ?? (mutation.id ? String(mutation.id) : "");
  if (!identity) throw new Error("PROJECTION_RETRY_IDENTITY_MISSING");
  assertSafeDurablePayload(values);
  if (mutation.before) assertSafeDurablePayload(mutation.before);
  await db.insert(schema.automationRun).values({
    jobName: "teem:projection",
    idempotencyKey: `teem-projection:${operation}:${identity}:${idempotencyFingerprint(values)}`,
    statut: "pending",
    input: {
      operation,
      ...(requestIdempotencyKey ? { requestIdempotencyKey } : {}),
      values: projectionRetryValues(values),
      mutation: {
        id: mutation.id ?? null,
        sourceId: mutation.sourceId ?? null,
        before: mutation.before ?? null,
      },
      actorId,
    },
    output: null,
    erreur: null,
    finishedAt: null,
  }).onConflictDoNothing();
  return true;
}

const MAX_PROJECTION_RETRY_ATTEMPTS = 5;
const PROJECTION_RETRY_LEASE_MS = 10 * 60 * 1000;

function projectionRetryState(value: unknown): { attempts: number; nextAttemptAt: number | null } {
  if (typeof value !== "string") return { attempts: 0, nextAttemptAt: null };
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    return {
      attempts: Number.isInteger(parsed.attempts) && Number(parsed.attempts) >= 0 ? Number(parsed.attempts) : 0,
      nextAttemptAt: typeof parsed.nextAttemptAt === "string" ? Date.parse(parsed.nextAttemptAt) : null,
    };
  } catch {
    return { attempts: 0, nextAttemptAt: null };
  }
}

function projectionRetryError(code: string, attempts: number, nextAttemptAt?: Date): string {
  return JSON.stringify({ code, attempts, nextAttemptAt: nextAttemptAt?.toISOString() ?? null });
}

export async function replayProjectionRetries(
  db: typeof import("@kiveclair/db").db,
  schema: typeof import("@kiveclair/db").schema,
  operation: string,
): Promise<void> {
  if (!("automationRun" in schema) || !schema.automationRun) return;
  const staleLease = new Date(Date.now() - PROJECTION_RETRY_LEASE_MS);
  await db.update(schema.automationRun).set({ statut: "pending" }).where(and(
    eq(schema.automationRun.jobName, "teem:projection"),
    eq(schema.automationRun.statut, "running"),
    lt(schema.automationRun.startedAt, staleLease),
  ));
  const rows = await db.select({ id: schema.automationRun.id, input: schema.automationRun.input, erreur: schema.automationRun.erreur })
    .from(schema.automationRun)
    .where(and(
      eq(schema.automationRun.jobName, "teem:projection"),
      eq(schema.automationRun.statut, "pending"),
      sql`${schema.automationRun.input}->>'operation' = ${operation}`,
    ))
    .orderBy(asc(schema.automationRun.startedAt), asc(schema.automationRun.id))
    .limit(10);
  for (const row of rows) {
    const input = row.input && typeof row.input === "object" && !Array.isArray(row.input) ? row.input as Record<string, unknown> : null;
    if (!input || input.operation !== operation || !isTeemOperation(String(input.operation))) continue;
    const retryState = projectionRetryState(row.erreur);
    if (retryState.nextAttemptAt !== null && retryState.nextAttemptAt > Date.now()) continue;
    if (retryState.attempts >= MAX_PROJECTION_RETRY_ATTEMPTS) {
      await db.update(schema.automationRun).set({ statut: "failed", erreur: projectionRetryError("PROJECTION_RETRY_DEAD_LETTER", retryState.attempts), finishedAt: new Date() }).where(eq(schema.automationRun.id, row.id));
      continue;
    }
    const claimed = await db.update(schema.automationRun).set({ statut: "running", startedAt: new Date() }).where(and(eq(schema.automationRun.id, row.id), eq(schema.automationRun.statut, "pending"))).returning({ id: schema.automationRun.id });
    if (claimed.length !== 1) continue;
    const values = input.values && typeof input.values === "object" && !Array.isArray(input.values) ? input.values as Record<string, unknown> : null;
    const rawMutation = input.mutation && typeof input.mutation === "object" && !Array.isArray(input.mutation) ? input.mutation as Record<string, unknown> : null;
    const actorId = Number(input.actorId);
    const replayIdempotencyKey = typeof input.requestIdempotencyKey === "string" ? input.requestIdempotencyKey : undefined;
    if (!values || !rawMutation || !Number.isInteger(actorId) || actorId <= 0) {
      await db.update(schema.automationRun).set({ statut: "failed", erreur: projectionRetryError("PROJECTION_RETRY_PAYLOAD_INVALID", retryState.attempts + 1), finishedAt: new Date() }).where(eq(schema.automationRun.id, row.id));
      continue;
    }
    const mutation: ProjectionMutation = {
      id: Number.isInteger(Number(rawMutation.id)) ? Number(rawMutation.id) : undefined,
      sourceId: typeof rawMutation.sourceId === "string" ? rawMutation.sourceId : undefined,
      before: rawMutation.before && typeof rawMutation.before === "object" && !Array.isArray(rawMutation.before) ? rawMutation.before as Record<string, unknown> : undefined,
    };
    try {
      await persistOdooProjection(db, schema, operation, values, mutation, actorId, replayIdempotencyKey);
      await db.update(schema.automationRun).set({ statut: "completed", output: { projection: "completed" }, erreur: null, finishedAt: new Date() }).where(eq(schema.automationRun.id, row.id));
    } catch (error) {
      const attempts = retryState.attempts + 1;
      const code = error instanceof Error ? error.name : "PROJECTION_RETRY_FAILED";
      if (attempts >= MAX_PROJECTION_RETRY_ATTEMPTS) {
        await db.update(schema.automationRun).set({ statut: "failed", erreur: projectionRetryError(code, attempts), finishedAt: new Date() }).where(eq(schema.automationRun.id, row.id));
      } else {
        const nextAttemptAt = new Date(Date.now() + Math.min(300_000, 2 ** attempts * 1_000));
        await db.update(schema.automationRun).set({ statut: "pending", erreur: projectionRetryError(code, attempts, nextAttemptAt) }).where(eq(schema.automationRun.id, row.id));
      }
    }
  }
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
  try { await replayProjectionRetries(db, schema, operationRaw); } catch (error) { console.error("[teem] reprise projection impossible", { operation: operationRaw, error: error instanceof Error ? error.name : "UNKNOWN" }); }
  const values = normalizeTeemPayload(operationRaw, form);
  let requestIdempotencyKey: string | undefined;
  if (operationRaw === "setting.update") {
    const key = typeof values.key === "string" ? values.key : "";
    if (!key) return new Response("Clé de réglage requise", { status: 400 });
    values.sourceId = stableSettingSourceId(key);
    requestIdempotencyKey = (form.get("idempotencyKey") as string) || (request.headers.get("idempotency-key") as string) || values.sourceId;
  } else if (operationRaw.endsWith(".create")) {
    const requestedSourceId = form.get("idempotencyKey") ?? request.headers.get("idempotency-key");
    if (!validSourceId(requestedSourceId)) return new Response("Clé d'idempotence UUID requise", { status: 400 });
    values.sourceId = requestedSourceId;
  }
  if (["task.update", "task.transition", "event.update"].includes(operationRaw)) {
    const requestedKey = form.get("idempotencyKey") ?? request.headers.get("idempotency-key");
    if (typeof requestedKey !== "string" || !validSourceId(requestedKey) || requestedKey.length > 180) return new Response("Clé d'idempotence UUID requise", { status: 400 });
    requestIdempotencyKey = requestedKey;
  }
  const odooState = odooConfigurationState();
  if (odooState === "partial") return new Response("Configuration Odoo incomplète", { status: 503 });
  if (odooState === "disabled" && process.env.TEEM_LEGACY_FALLBACK !== "true") return new Response("Odoo non configuré", { status: 409 });
  if (odooState === "ready" && !odooTeemSupports(operationRaw)) return new Response("Opération non modélisée dans Odoo; fallback local interdit", { status: 409 });
  const legacyIdentities = (await listTeemRows("teemLegacyIdentity", 250)).filter((row) => Number(row.membreId ?? 0) === actor!.id);
  if (legacyIdentities.length !== 1 || !validSourceId(legacyIdentities[0]?.id)) {
    return new Response("Identité historique du membre absente ou ambiguë", { status: 409 });
  }
  const legacyActorId = legacyIdentities[0].id as string;
  const actorColumns: Partial<Record<typeof operationRaw,string>> = {
    "event.create":"createdBy", "task.create":"createdBy", "idea.create":"createdBy", "comment.create":"createdBy",
    "document.create":"uploadedBy", "transaction.create":"createdBy", "swap.create":"createdBy",
  };
  const actorColumn = actorColumns[operationRaw];
  if (actorColumn) values[actorColumn] = legacyActorId;
  const now = new Date();
  if (operationRaw === "setting.update") values.updatedAt = now;
  else if (operationRaw !== "task.transition" && operationRaw !== "task.update" && operationRaw !== "event.update") values.createdAt = now;
  if (operationRaw === "transaction.create" || operationRaw === "swap.create") values.par = actor!.nom;
  if (operationRaw === "vault.create") values.accessRoles = ["hq", "admin"];
  if (operationRaw === "vault.create") {
    const encrypted = encryptVaultSecret(String(form.get("secret") ?? ""));
    Object.assign(values, encrypted);
  }
  if (operationRaw === "comment.create") {
    const entityType = typeof values.entityType === "string" ? values.entityType : "";
    const entityId = typeof values.entityId === "string" ? values.entityId : "";
    if (entityType === "task") {
      const tasks = await listTeemRows("teemTask", 250);
      const target = tasks.find((t) => String(t.id) === entityId || String(t.sourceId) === entityId || String(t.odooResId) === entityId);
      if (!target) return new Response("Tâche ciblée introuvable", { status: 404 });
      const canonical = typeof target.sourceId === "string" && target.sourceId ? target.sourceId : String(target.id);
      if (!validSourceId(canonical)) return new Response("Identité canonique de la tâche invalide", { status: 409 });
      values.entityId = canonical;
    } else if (entityType === "proposition") {
      const ideas = await listTeemRows("teemProposition", 250);
      const exists = ideas.some((i) => String(i.id) === entityId || String(i.sourceId) === entityId);
      if (!exists) return new Response("Idée/Proposition ciblée introuvable", { status: 404 });
    } else {
      return new Response("Type d'entité non supporté", { status: 400 });
    }
  }
  try { assertSafeDurablePayload(values); } catch { return new Response("Payload sensible refusé", { status: 400 }); }

  if (odooTeemEnabled()) {
    try {
      const mutation = await mutateOdooTeem(operationRaw, values);
      if (mutation.handled) {
        try {
          await persistOdooProjection(db, schema, operationRaw, values, mutation, actor!.id, requestIdempotencyKey);
        } catch (error) {
          try {
            const queued = await enqueueProjectionRetry(db, schema, operationRaw, values, mutation, actor!.id, requestIdempotencyKey);
            return queued
              ? new Response("Écriture Odoo appliquée ; projection locale mise en file de reprise", { status: 202 })
              : new Response("État Odoo appliqué mais projection locale non persistée ; réconciliation requise", { status: 503 });
          } catch (retryError) {
            console.error("[teem] mise en file projection impossible", { operation: operationRaw, error: retryError instanceof Error ? retryError.name : "UNKNOWN" });
            return new Response("État Odoo appliqué mais projection locale non persistée ; réconciliation requise", { status: 503 });
          }
        }
        return redirect(REDIRECTS[operationRaw.split(".")[0]] ?? "/", 303);
      }
      if (process.env.TEEM_LEGACY_FALLBACK !== "true") return odooErrorRedirect(request, operationRaw);
    } catch (error) {
      console.error("[teem] mutation Odoo échouée", { operation: operationRaw, error: odooTeemMethodError(error) });
      return odooErrorRedirect(request, operationRaw);
    }
  }
  if (process.env.TEEM_LEGACY_FALLBACK !== "true") return new Response("Odoo non configuré", { status: 409 });

  try {
    const sourceId = typeof values.sourceId === "string"
      ? values.sourceId
      : ["task.update", "task.transition", "event.update"].includes(operationRaw) || operationRaw.endsWith(".delete")
        ? String(values.id ?? "")
        : undefined;
    if (sourceId && !validSourceId(sourceId)) throw new Error("LEGACY_SOURCE_ID_INVALID");
    const sourceIdIsIdempotencyKey = operationRaw.endsWith(".create");
    const idempotencyKey = sourceIdIsIdempotencyKey
      ? sourceId
      : requestIdempotencyKey;
    if (["task.update", "task.transition", "event.update", "setting.update"].includes(operationRaw) && !idempotencyKey) {
      throw new Error("LEGACY_IDEMPOTENCY_KEY_MISSING");
    }
    const idempotencyHash = sourceId ? idempotencyFingerprint(values) : undefined;
    await db.transaction(async (tx) => {
      let legacyBefore: Record<string, unknown> | null = null;
      const columns = getTableColumns(table as never) as Record<string, unknown>;
      const readOwnedById = async (id: string): Promise<TeemRow> => {
        const rows = await tx.select().from(table as never).where(eq(columns.id as never, id)).limit(2) as TeemRow[];
        if (rows.length !== 1) throw new Error("LEGACY_RESOURCE_NOT_FOUND");
        await requireFallbackOwnership(tx, schema, OPERATION_TABLE[operationRaw], id);
        return rows[0];
      };
      const lockIdentity = idempotencyKey ?? sourceId;
      if (lockIdentity && idempotencyHash) {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`${operationRaw}:${lockIdentity}`}, 0))`);
      }
      if (idempotencyKey && idempotencyHash) {
        const prior = await tx.select({ metadata: schema.auditLog.metadata, after: schema.auditLog.after }).from(schema.auditLog).where(and(
          eq(schema.auditLog.action, `teem.${operationRaw}`),
          sql`${schema.auditLog.metadata}->>'idempotencyKey' = ${idempotencyKey}`,
        )).limit(1);
        if (prior[0]) {
          const priorMetadata = prior[0].metadata as Record<string, unknown> | null;
          const priorAfter = prior[0].after;
          const priorFingerprint = typeof priorMetadata?.idempotencyFingerprint === "string"
            ? priorMetadata.idempotencyFingerprint
            : priorAfter && typeof priorAfter === "object" && !Array.isArray(priorAfter)
              ? idempotencyFingerprint(priorAfter as Record<string, unknown>)
              : undefined;
          if (priorFingerprint !== idempotencyHash) throw new Error("IDEMPOTENCY_KEY_PAYLOAD_MISMATCH");
          return;
        }
      }
      let created: TeemRow | undefined;
      if (operationRaw.endsWith(".delete")) {
        type DeleteBuilder = (table: object) => { where(condition: unknown): Promise<unknown> };
        const id = fallbackSourceId(values.id, "LEGACY_DELETE");
        legacyBefore = fallbackSnapshot(await readOwnedById(id));
        await (tx.delete as unknown as DeleteBuilder)(table).where(eq(columns.id as never, id));
        created = { id };
      }
      else if (operationRaw === "setting.update") {
        const key = projectionText(values.key, "key");
        const sourceId = fallbackSourceId(values.sourceId, "LEGACY_SETTING");
        if (sourceId !== stableSettingSourceId(key)) throw new Error("LEGACY_SETTING_IDENTITY_MISMATCH");
        const { sourceId: _sourceId, ...settingValues } = values;
        const existing = await tx.select().from(table as never).where(eq(columns.key as never, key)).limit(2) as TeemRow[];
        if (existing.length > 1) throw new Error("LEGACY_SETTING_AMBIGUOUS");
        if (existing[0]) {
          if (String(existing[0].id ?? "") !== sourceId) throw new Error("LEGACY_SETTING_IDENTITY_MISMATCH");
          await requireFallbackOwnership(tx, schema, OPERATION_TABLE[operationRaw], sourceId);
          legacyBefore = fallbackSnapshot(existing[0]);
        }
        const updated = await (tx.update as unknown as UpdateBuilder)(table).set(settingValues).where(eq(columns.key as never, key)).returning();
        created = updated[0];
        if (!created) created = (await (tx.insert as unknown as InsertBuilder)(table).values({ id: sourceId, ...settingValues }).returning())[0];
      }
      else if (operationRaw === "task.transition") {
        const id = fallbackSourceId(values.id, "LEGACY_TASK");
        legacyBefore = fallbackSnapshot(await readOwnedById(id));
        const statut = String(values.statut ?? "");
        const updated = await (tx.update as unknown as UpdateBuilder)(table).set({ statut }).where(eq(columns.id as never, id)).returning();
        created = updated[0];
        if (!created) throw new Error("TASK_NOT_FOUND");
      }
      else if (operationRaw === "task.update" || operationRaw === "event.update") {
        const id = fallbackSourceId(values.id, "LEGACY_UPDATE");
        legacyBefore = fallbackSnapshot(await readOwnedById(id));
        const { id: _id, sourceId: _sourceId, ...changes } = values;
        const updated = await (tx.update as unknown as UpdateBuilder)(table).set(changes).where(eq(columns.id as never, id)).returning();
        created = updated[0];
        if (!created) throw new Error("RESOURCE_NOT_FOUND");
      }
      else if (operationRaw.endsWith(".create")) {
        const columns = getTableColumns(table as never) as Record<string,unknown>;
        const sourceId = String(values.sourceId ?? "");
        const existing = await tx.select().from(table as never).where(eq(columns.id as never, sourceId)).limit(1) as TeemRow[];
        if (existing[0]) {
          const owned = await tx.select({ id: schema.auditLog.id }).from(schema.auditLog).where(and(
            eq(schema.auditLog.action, `teem.${operationRaw}`),
            sql`${schema.auditLog.metadata}->>'idempotencyKey' = ${sourceId}`,
          )).limit(1);
          if (!owned[0]) throw new Error("LEGACY_PROJECTION_COLLISION");
          created = existing[0];
        } else {
          const { sourceId: _sourceId, ...insertValues } = values;
          created = (await (tx.insert as unknown as InsertBuilder)(table).values({ id: sourceId, ...insertValues }).returning())[0];
        }
      }
      if (!created) created = (await (tx.insert as unknown as InsertBuilder)(table).values({ id: randomUUID(), ...values }).returning())[0];
      const resourceUuid = typeof created?.id === "string" ? created.id : undefined;
      const safeAfter = operationRaw.endsWith(".delete") ? null : operationRaw === "vault.create" ? { name: values.name, type: values.type, username: values.username } : values;
      await tx.insert(schema.auditLog).values({ actorType:"human", actorId:actor!.id, action:`teem.${operationRaw}`, resourceType:OPERATION_TABLE[operationRaw], resourceId:null, before:legacyBefore, after:safeAfter, metadata:resourceUuid || sourceId ? { ...(resourceUuid ? { resourceUuid } : {}), ...(sourceId ? { sourceId } : {}), ...(idempotencyKey && idempotencyHash ? { idempotencyKey, idempotencyFingerprint: idempotencyHash } : {}) } : {} });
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
