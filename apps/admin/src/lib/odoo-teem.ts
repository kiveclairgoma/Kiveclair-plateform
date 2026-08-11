import { createHash, randomUUID } from "node:crypto";
import {
  createRecord,
  executeKw,
  isOdooConfigured,
  searchRead,
  updateRecord,
} from "./odoo-client";
import type { TeemOperation, TeemRow, TeemTableName } from "./teem";

type OdooRecord = Record<string, unknown>;

const ARCHIVE_MODEL = "kiveclair.teem.archive";
const PROJECT_NAME = "Kiveclair — Teem historique";
const ARCHIVE_FIELDS = ["id", "source_id", "payload", "odoo_model", "odoo_res_id", "secret_status"];

const PAYLOAD_KEYS: Record<string, Record<string, string>> = {
  teem_legacy_identity: { membre_id: "membreId", created_at: "createdAt", updated_at: "updatedAt" },
  teem_task: { created_at: "createdAt", created_by: "createdBy" },
  teem_event: { date_str: "dateStr", month_key: "monthKey", created_at: "createdAt", created_by: "createdBy" },
  teem_transaction: { date_str: "dateStr", created_at: "createdAt", created_by: "createdBy" },
  teem_swap: { btc_amount: "btcAmount", usdt_amount: "usdtAmount", date_str: "dateStr", created_at: "createdAt", created_by: "createdBy" },
  teem_setting: { updated_at: "updatedAt" },
  teem_comment: { entity_type: "entityType", entity_id: "entityId", created_at: "createdAt", created_by: "createdBy" },
};

const MONTHS: Record<string, string> = {
  janvier: "01", fevrier: "02", février: "02", mars: "03", avril: "04", mai: "05", juin: "06",
  juillet: "07", aout: "08", août: "08", septembre: "09", octobre: "10", novembre: "11", decembre: "12", décembre: "12",
};

function asRecords(value: unknown): OdooRecord[] {
  return Array.isArray(value) ? value.filter((row): row is OdooRecord => Boolean(row && typeof row === "object")) : [];
}

function asString(value: unknown): string {
  if (value === null || value === undefined || value === false) return "";
  return String(value);
}

function positiveId(value: unknown): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function metadata(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function sourceIdFrom(values: Record<string, unknown>): string {
  const sourceId = asString(values.sourceId);
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(sourceId)
    ? sourceId
    : `runtime-${randomUUID()}`;
}

function many2oneName(value: unknown): string {
  return Array.isArray(value) ? asString(value[1]) : asString(value);
}

function many2oneId(value: unknown): number | null {
  return Array.isArray(value) && typeof value[0] === "number" ? value[0] : typeof value === "number" ? value : null;
}

function stripHtml(value: unknown): string {
  return asString(value).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function mappedPayload(table: string, payload: unknown): TeemRow {
  const source = payload && typeof payload === "object" ? { ...(payload as Record<string, unknown>) } : {};
  for (const [sourceKey, targetKey] of Object.entries(PAYLOAD_KEYS[table] ?? {})) {
    if (source[targetKey] === undefined && source[sourceKey] !== undefined) source[targetKey] = source[sourceKey];
  }
  return source;
}

async function archiveRows(table: string, limit: number): Promise<TeemRow[]> {
  const raw = asRecords(await searchRead(
    ARCHIVE_MODEL,
    [["source_table", "=", table]],
    ARCHIVE_FIELDS,
    { limit: Math.min(Math.max(limit, 1), 250), order: "id desc" },
  ));
  const rows = raw.map((record) => {
    const sourceId = asString(record.source_id);
    return {
      ...mappedPayload(table, record.payload),
      id: sourceId,
      sourceId,
      archiveId: record.id ?? null,
      odooModel: asString(record.odoo_model),
      odooResId: record.odoo_res_id ?? null,
      secretStatus: asString(record.secret_status),
    } satisfies TeemRow;
  });
  if (table !== "teem_setting") return rows;
  const latestByKey = new Map<string, TeemRow>();
  for (const row of rows) {
    const key = asString(row.key);
    if (key && !latestByKey.has(key)) latestByKey.set(key, row);
  }
  return [...latestByKey.values()];
}

function archiveByNativeId(rows: TeemRow[]): Map<number, TeemRow> {
  const result = new Map<number, TeemRow>();
  for (const row of rows) {
    const id = Number(row.odooResId);
    if (Number.isInteger(id) && id > 0) result.set(id, row);
  }
  return result;
}

function statusFromStage(value: unknown): string {
  const stage = many2oneName(value).toLowerCase();
  if (stage === "done" || stage === "terminé" || stage === "termine") return "done";
  if (stage.includes("week") || stage.includes("today") || stage.includes("encours")) return "progress";
  return "todo";
}

async function listOdooTasks(limit: number): Promise<TeemRow[]> {
  const archives = archiveByNativeId(await archiveRows("teem_task", limit));
  const records = asRecords(await searchRead(
    "project.task",
    [["project_id.name", "=", PROJECT_NAME], ["kiveclair_teem_managed", "=", true]],
    ["id", "name", "description", "date_deadline", "priority", "stage_id", "kiveclair_teem_metadata"],
    { limit: Math.min(Math.max(limit, 1), 250), order: "date_deadline,id" },
  ));
  return records.map((record) => {
    const id = Number(record.id);
    const archive = archives.get(id) ?? {};
    const nativeMetadata = metadata(record.kiveclair_teem_metadata);
    return {
      ...archive,
      id: String(id),
      titre: asString(record.name) || asString(archive.titre) || "Tâche",
      detail: archive.detail ?? stripHtml(record.description),
      responsable: asString(nativeMetadata.responsable) || asString(archive.responsable),
      deadline: asString(record.date_deadline) || asString(archive.deadline),
      urgent: asString(record.priority) === "1",
      statut: statusFromStage(record.stage_id),
    } satisfies TeemRow;
  });
}

function isoDateFromOdoo(value: unknown): string {
  return asString(value).slice(0, 10);
}

async function listOdooEvents(limit: number): Promise<TeemRow[]> {
  const archives = archiveByNativeId(await archiveRows("teem_event", limit));
  const records = asRecords(await searchRead(
    "event.event",
    [["kiveclair_teem_managed", "=", true]],
    ["id", "name", "date_begin", "date_end", "description", "kiveclair_teem_metadata"],
    { limit: Math.min(Math.max(limit, 1), 250), order: "date_begin,id" },
  ));
  return records.filter((record) => archives.has(Number(record.id))).map((record) => {
    const id = Number(record.id);
    const archive = archives.get(id) ?? {};
    const nativeMetadata = metadata(record.kiveclair_teem_metadata);
    return {
      ...archive,
      id: String(id),
      sujet: asString(record.name) || asString(archive.sujet) || "Événement",
      dateStr: isoDateFromOdoo(record.date_begin) || asString(archive.dateStr),
      description: archive.description ?? stripHtml(record.description),
      pole: asString(nativeMetadata.pole) || asString(archive.pole),
      intervenant: asString(nativeMetadata.intervenant) || asString(archive.intervenant),
      lieu: asString(nativeMetadata.lieu) || asString(archive.lieu),
      statut: asString(nativeMetadata.statut) || asString(archive.statut),
    } satisfies TeemRow;
  });
}

async function listOdooTransactions(limit: number): Promise<TeemRow[]> {
  const archives = archiveByNativeId(await archiveRows("teem_transaction", limit));
  const records = asRecords(await searchRead(
    "account.move",
    [["ref", "like", "TEEM/"], ["kiveclair_teem_managed", "=", true]],
    ["id", "date", "ref", "amount_total", "narration", "state", "kiveclair_teem_metadata"],
    { limit: Math.min(Math.max(limit, 1), 250), order: "date,id" },
  ));
  return records.map((record) => {
    const id = Number(record.id);
    const archive = archives.get(id) ?? {};
    const sourceType = asString(archive.type) || "debit";
    const nativeMetadata = metadata(record.kiveclair_teem_metadata);
    return {
      ...archive,
      id: String(id),
      dateStr: asString(record.date) || asString(archive.dateStr),
      description: asString(archive.description) || stripHtml(record.narration) || asString(record.ref),
      montant: asString(archive.montant) || asString(record.amount_total),
      type: asString(nativeMetadata.type) || sourceType,
      state: asString(record.state),
    } satisfies TeemRow;
  });
}

export async function listOdooTeemRows(tableName: TeemTableName, limit = 100): Promise<TeemRow[]> {
  if (!isOdooConfigured()) throw new Error("Odoo non configuré");
  switch (tableName) {
    case "teemTask": return listOdooTasks(limit);
    case "teemEvent": return listOdooEvents(limit);
    case "teemTransaction": return listOdooTransactions(limit);
    case "teemLegacyIdentity": return archiveRows("teem_legacy_identity", limit);
    case "teemSwap": return archiveRows("teem_swap", limit);
    case "teemSetting": return archiveRows("teem_setting", limit);
    case "teemComment": return archiveRows("teem_comment", limit);
    case "teemVaultEntry": return archiveRows("teem_vault_entry", limit);
    case "teemDocument": return archiveRows("teem_document", limit);
    case "teemSignedDocument": return archiveRows("teem_signed_document", limit);
    case "teemInvitation": return archiveRows("teem_invitation", limit);
    case "teemProposition": return archiveRows("teem_proposition", limit);
    default: return [];
  }
}

function parseDate(value: unknown): string {
  const raw = asString(value).trim();
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const numeric = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (numeric) return `${numeric[3]}-${numeric[2].padStart(2, "0")}-${numeric[1].padStart(2, "0")}`;
  const normalized = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^(le|la|l')\s+/, "");
  const french = normalized.match(/(?:^|\s)(\d{1,2})\s+([a-z]+)(?:\s+(\d{4}))?/);
  if (french) {
    const month = MONTHS[french[2]];
    if (month) return `${french[3] ?? new Date().getUTCFullYear()}-${month}-${french[1].padStart(2, "0")}`;
  }
  throw new Error("Date Teem invalide");
}

function odooDateTime(date: string, hour: number): string {
  const value = new Date(`${date}T${String(hour).padStart(2, "0")}:00:00Z`);
  if (Number.isNaN(value.valueOf())) throw new Error("Date Odoo invalide");
  return value.toISOString().slice(0, 19).replace("T", " ");
}

async function resolveNativeId(table: string, value: unknown): Promise<{ id: number; sourceId?: string }> {
  const direct = positiveId(value);
  const archiveDomain = direct
    ? [["source_table", "=", table], ["odoo_res_id", "=", direct]]
    : [["source_table", "=", table], ["source_id", "=", asString(value)]];
  const archives = asRecords(await searchRead(ARCHIVE_MODEL, archiveDomain, ["source_id", "odoo_model", "odoo_res_id"], { limit: 2 }));
  const archive = archives[0];
  const id = positiveId(archive?.odoo_res_id) ?? direct;
  if (!id || archives.length > 1) throw new Error("Ressource Odoo Teem introuvable");

  if (table === "teem_task") {
    if (!archive || asString(archive.odoo_model) !== "project.task") throw new Error("Tâche Odoo non archivée par Teem");
    const rows = asRecords(await searchRead(
      "project.task",
      [["id", "=", id], ["project_id.name", "=", PROJECT_NAME], ["kiveclair_teem_managed", "=", true]],
      ["id"],
      { limit: 1 },
    ));
    if (rows.length !== 1) throw new Error("Tâche Odoo hors périmètre Teem");
  } else if (table === "teem_event") {
    if (!archive || asString(archive.odoo_model) !== "event.event") throw new Error("Événement Odoo non archivé par Teem");
    const rows = asRecords(await searchRead("event.event", [["id", "=", id], ["kiveclair_teem_managed", "=", true]], ["id"], { limit: 1 }));
    if (rows.length !== 1) throw new Error("Événement Odoo hors périmètre Teem");
  }
  return { id, sourceId: asString(archive?.source_id) || undefined };
}

async function projectId(): Promise<number> {
  const userRows = asRecords(await searchRead("res.users", [["login", "=", process.env.ODOO_USER ?? ""]], ["company_id"], { limit: 1 }));
  const companyId = many2oneId(userRows[0]?.company_id);
  if (!companyId) throw new Error("Société Odoo de l'utilisateur API introuvable");
  const rows = asRecords(await searchRead("project.project", [["name", "=", PROJECT_NAME], ["company_id", "=", companyId]], ["id"], { limit: 2 }));
  const id = positiveId(rows.length === 1 ? rows[0]?.id : null);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Projet Odoo Kiveclair introuvable");
  return id;
}

async function stageId(status: unknown, urgent = false): Promise<number | undefined> {
  const name = asString(status) === "done" ? "Done" : asString(status) === "progress" ? "This Week" : urgent ? "Today" : "Later";
  const rows = asRecords(await searchRead("project.task.type", [["name", "=", name]], ["id"], { limit: 1 }));
  const id = Number(rows[0]?.id);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

function taskValues(values: Record<string, unknown>, project: number, stage: number | undefined) {
  return {
    name: asString(values.titre) || "Tâche Kiveclair",
    description: asString(values.detail),
    date_deadline: asString(values.deadline) ? parseDate(values.deadline) : false,
    priority: values.urgent === true ? "1" : "0",
    project_id: project,
    kiveclair_teem_managed: true,
    kiveclair_teem_metadata: {
      responsable: asString(values.responsable),
      source_id: sourceIdFrom(values),
      statut: asString(values.statut),
    },
    ...(stage ? { stage_id: stage } : {}),
  };
}

function eventValues(values: Record<string, unknown>) {
  const date = parseDate(values.dateStr);
  const begin = odooDateTime(date, 9);
  const end = odooDateTime(date, 10);
  const metadata = [
    ["Pôle", values.pole], ["Intervenant", values.intervenant], ["Lieu", values.lieu], ["Statut", values.statut],
  ].filter(([, value]) => asString(value));
  return {
    name: asString(values.sujet) || "Événement Kiveclair",
    date_begin: begin,
    date_end: end,
    description: metadata.map(([key, value]) => `${key}: ${asString(value)}`).join("\n"),
    kiveclair_teem_managed: true,
    kiveclair_teem_metadata: {
      pole: asString(values.pole),
      intervenant: asString(values.intervenant),
      lieu: asString(values.lieu),
      statut: asString(values.statut),
      source_id: sourceIdFrom(values),
    },
  };
}

async function accountingValues(values: Record<string, unknown>) {
  const amount = Number(values.montant);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Montant invalide");
  const userRows = asRecords(await searchRead("res.users", [["login", "=", process.env.ODOO_USER ?? ""]], ["company_id"], { limit: 1 }));
  const companyId = many2oneId(userRows[0]?.company_id);
  if (!companyId) throw new Error("Société Odoo de l'utilisateur API introuvable");
  const journals = asRecords(await searchRead("account.journal", [["type", "in", ["bank", "cash"]], ["company_id", "=", companyId]], ["id", "default_account_id"], { limit: 1, order: "id" }));
  const journal = journals[0];
  const cashId = many2oneId(journal?.default_account_id);
  if (!journal?.id || !cashId) throw new Error("Journal de trésorerie Odoo incomplet");
  const expenseRows = asRecords(await searchRead("account.account", [["code", "=", "600000"], ["company_ids", "in", [companyId]]], ["id"], { limit: 1 }));
  const incomeRows = asRecords(await searchRead("account.account", [["code", "=", "450000"], ["company_ids", "in", [companyId]]], ["id"], { limit: 1 }));
  const fallbackExpense = expenseRows[0]?.id ? expenseRows[0].id : (await searchRead("account.account", [["account_type", "=", "expense"], ["company_ids", "in", [companyId]]], ["id"], { limit: 1 }) as OdooRecord[])[0]?.id;
  const fallbackIncome = incomeRows[0]?.id ? incomeRows[0].id : (await searchRead("account.account", [["account_type", "in", ["income", "income_other"]], ["company_ids", "in", [companyId]]], ["id"], { limit: 1 }) as OdooRecord[])[0]?.id;
  if (!fallbackExpense || !fallbackIncome) throw new Error("Comptes comptables Odoo introuvables");
  const debit = values.type === "credit" ? cashId : fallbackExpense;
  const credit = values.type === "credit" ? fallbackIncome : cashId;
  return {
    move_type: "entry",
    date: parseDate(values.dateStr),
    ref: `TEEM/WEB/${sourceIdFrom(values)}`,
    journal_id: journal.id,
    company_id: companyId,
    kiveclair_teem_managed: true,
    kiveclair_teem_metadata: { source_id: sourceIdFrom(values), type: asString(values.type) },
    narration: asString(values.description),
    line_ids: [
      [0, 0, { name: asString(values.description) || "Transaction Kiveclair", account_id: debit, debit: values.type === "credit" ? amount : amount, credit: 0 }],
      [0, 0, { name: asString(values.description) || "Transaction Kiveclair", account_id: credit, debit: 0, credit: amount }],
    ],
  };
}

async function createArchiveRuntime(
  kind: string,
  table: string,
  payload: Record<string, unknown>,
  odooModel: string | false = false,
  odooResId: number | false = false,
): Promise<number> {
  const sourceId = sourceIdFrom(payload);
  const existing = asRecords(await searchRead(ARCHIVE_MODEL, [["source_table", "=", table], ["source_id", "=", sourceId]], ["id", "odoo_res_id"], { limit: 1 }));
  if (existing[0]?.odoo_res_id && Number(existing[0].odoo_res_id) !== Number(odooResId || 0)) {
    throw new Error("Archive Teem déjà liée à une autre ressource Odoo");
  }
  if (existing[0] && (!odooResId || Number(existing[0].odoo_res_id || 0) === Number(odooResId))) return Number(existing[0].id);
  const payloadSha = createHash("sha256").update(JSON.stringify(payload, Object.keys(payload).sort())).digest("hex");
  return createRecord(ARCHIVE_MODEL, {
    source_table: table,
    source_id: sourceId,
    kind,
    odoo_model: odooModel,
    odoo_res_id: odooResId,
    payload,
    payload_sha256: payloadSha,
    secret_status: "not_secret",
    source_created_at: new Date().toISOString().slice(0, 19).replace("T", " "),
  });
}

export interface OdooMutationResult {
  handled: boolean;
  id?: number;
  sourceId?: string;
}

export async function mutateOdooTeem(operation: TeemOperation, values: Record<string, unknown>): Promise<OdooMutationResult> {
  if (!isOdooConfigured()) return { handled: false };
  switch (operation) {
    case "task.create": {
      const sourceId = sourceIdFrom(values);
      const existing = asRecords(await searchRead(ARCHIVE_MODEL, [["source_table", "=", "teem_task"], ["source_id", "=", sourceId]], ["odoo_res_id"], { limit: 1 }));
      const existingId = positiveId(existing[0]?.odoo_res_id);
      if (existingId) return { handled: true, id: existingId, sourceId };
      const project = await projectId();
      const stage = await stageId(values.statut, values.urgent === true);
      const id = await createRecord("project.task", taskValues({ ...values, sourceId }, project, stage));
      await createArchiveRuntime("task", "teem_task", { ...values, sourceId }, "project.task", id);
      return { handled: true, id, sourceId };
    }
    case "task.update": {
      const resolved = await resolveNativeId("teem_task", values.id);
      const project = await projectId();
      const stage = await stageId(values.statut, values.urgent === true);
      await updateRecord("project.task", resolved.id, taskValues({ ...values, sourceId: resolved.sourceId }, project, stage));
      return { handled: true, id: resolved.id, sourceId: resolved.sourceId };
    }
    case "task.transition": {
      const resolved = await resolveNativeId("teem_task", values.id);
      const stage = await stageId(values.statut);
      if (!stage) throw new Error("Étape Odoo introuvable");
      await updateRecord("project.task", resolved.id, { stage_id: stage });
      return { handled: true, id: resolved.id, sourceId: resolved.sourceId };
    }
    case "task.delete":
      throw new Error("Suppression des tâches Odoo désactivée par les ACL minimales");
    case "event.create": {
      const sourceId = sourceIdFrom(values);
      const existing = asRecords(await searchRead(ARCHIVE_MODEL, [["source_table", "=", "teem_event"], ["source_id", "=", sourceId]], ["odoo_res_id"], { limit: 1 }));
      const existingId = positiveId(existing[0]?.odoo_res_id);
      if (existingId) return { handled: true, id: existingId, sourceId };
      const id = await createRecord("event.event", eventValues({ ...values, sourceId }));
      await createArchiveRuntime("event", "teem_event", { ...values, sourceId }, "event.event", id);
      return { handled: true, id, sourceId };
    }
    case "event.update": {
      const resolved = await resolveNativeId("teem_event", values.id);
      await updateRecord("event.event", resolved.id, eventValues({ ...values, sourceId: resolved.sourceId }));
      return { handled: true, id: resolved.id, sourceId: resolved.sourceId };
    }
    case "event.delete":
      throw new Error("Suppression des événements Odoo désactivée par les ACL minimales");
    case "transaction.create": {
      const sourceId = sourceIdFrom(values);
      const existing = asRecords(await searchRead(ARCHIVE_MODEL, [["source_table", "=", "teem_transaction"], ["source_id", "=", sourceId]], ["odoo_res_id"], { limit: 1 }));
      const existingId = positiveId(existing[0]?.odoo_res_id);
      if (existingId) return { handled: true, id: existingId, sourceId };
      const id = await createRecord("account.move", await accountingValues({ ...values, sourceId }));
      await createArchiveRuntime("transaction", "teem_transaction", { ...values, sourceId }, "account.move", id);
      return { handled: true, id, sourceId };
    }
    case "swap.create":
      return { handled: true, id: await createArchiveRuntime("swap", "teem_swap", values) };
    case "setting.update":
      return { handled: true, id: await createArchiveRuntime("setting", "teem_setting", { ...values, updatedAt: new Date().toISOString() }) };
    case "comment.create":
      return { handled: true, id: await createArchiveRuntime("comment", "teem_comment", values) };
    default:
      return { handled: false };
  }
}

export function odooTeemEnabled(): boolean {
  return isOdooConfigured();
}

export function odooTeemMethodError(error: unknown): string {
  return error instanceof Error ? error.name : "ODOO_ERROR";
}

export { executeKw };
