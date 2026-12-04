import { createHash } from "node:crypto";
import {
  executeKw,
  searchRead,
} from "./odoo-client";
import type { TeemOperation, TeemRow, TeemTableName } from "./teem";

type OdooRecord = Record<string, unknown>;

const ARCHIVE_MODEL = "kiveclair.teem.archive";
const PROJECT_NAME = "Kiveclair — Teem historique";
const ARCHIVE_FIELDS = [
  "id", "company_id", "source_table", "source_id", "kind", "payload", "payload_sha256",
  "odoo_model", "odoo_res_id", "secret_status",
];
const ARCHIVE_KINDS: Record<string, string> = {
  teem_legacy_identity: "profile", membre: "profile", teem_task: "task", teem_event: "event", teem_transaction: "transaction",
  teem_swap: "swap", teem_setting: "setting", teem_vault_entry: "vault", teem_document: "document",
  teem_signed_document: "document", teem_invitation: "invitation", teem_proposition: "proposition",
  teem_comment: "comment",
};
const NATIVE_ARCHIVE_MODELS: Record<string, string> = {
  teem_legacy_identity: "res.partner", teem_task: "project.task", teem_event: "event.event", teem_transaction: "account.move",
};
const RUNTIME_ARCHIVE_TABLES = new Set(["teem_swap", "teem_setting", "teem_comment"]);
const SOURCE_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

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
  if (!Array.isArray(value)) {
    throw new Error("Réponse Odoo invalide : tableau d'enregistrements attendu");
  }
  return value.map((row, index) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`Enregistrement Odoo invalide à l'index ${index}`);
    }
    return row as OdooRecord;
  });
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
  const rawSourceId = values.sourceId;
  if (rawSourceId === undefined || rawSourceId === null || rawSourceId === "") throw new Error("Identité source Teem obligatoire");
  if (typeof rawSourceId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(rawSourceId) || rawSourceId !== rawSourceId.toLowerCase()) {
    throw new Error("Identité source Teem invalide ou non canonique");
  }
  return rawSourceId;
}

function canonicalJson(value: unknown): string {
  if (value === null) return "null";
  if (value === undefined) return "null";
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  if (typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object).filter((key) => object[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function runtimePayloadSha(payload: Record<string, unknown>): string {
  const { createdAt: _createdAt, updatedAt: _updatedAt, ...stablePayload } = payload;
  return createHash("sha256").update(canonicalJson(stablePayload)).digest("hex");
}

function expectedRuntimePayloadSha(archive: OdooRecord): string {
  const stored = asString(archive.payload_sha256);
  if (/^[0-9a-f]{64}$/.test(stored)) return stored;
  const payload = archive.payload;
  if (payload && typeof payload === "object" && !Array.isArray(payload)) return runtimePayloadSha(payload as Record<string, unknown>);
  throw new Error("Archive Teem sans empreinte de précondition exploitable");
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

function readableArchivePayload(table: string, payload: unknown): unknown {
  if (!(payload && typeof payload === "object") || Array.isArray(payload)) return {};
  if (table !== "teem_vault_entry" && table !== "teem_google_token") return payload;
  const source = payload as Record<string, unknown>;
  return Object.fromEntries(["name", "type", "username", "accessRoles", "createdAt", "updatedAt"].filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
}

function runtimePayloadFromArchive(table: "teem_task" | "teem_event", payload: unknown, sourceId: string): Record<string, unknown> {
  const mapped = mappedPayload(table, payload) as Record<string, unknown>;
  const fields = table === "teem_task"
    ? ["titre", "detail", "responsable", "deadline", "urgent", "statut", "createdAt", "createdBy"]
    : ["sujet", "dateStr", "pole", "intervenant", "lieu", "statut", "createdAt", "createdBy"];
  const required = table === "teem_task" ? ["titre", "urgent", "statut"] : ["sujet", "dateStr", "pole", "statut"];
  if (required.some((key) => mapped[key] === undefined)) throw new Error("Archive Teem historique incomplète pour une mutation runtime");
  return {
    ...Object.fromEntries(fields.filter((key) => mapped[key] !== undefined).map((key) => [key, mapped[key]])),
    sourceId,
  };
}

async function archiveRows(table: string, limit: number): Promise<TeemRow[]> {
  const companyId = await apiCompanyId();
  const raw = asRecords(await searchRead(
    ARCHIVE_MODEL,
    [["source_table", "=", table], ["company_id", "=", companyId]],
    ARCHIVE_FIELDS,
    { limit: Math.min(Math.max(limit, 1), 250), order: "id desc" },
  ));
  const expectedKind = ARCHIVE_KINDS[table];
  if (!expectedKind || raw.some((record) => (
    asString(record.source_table) !== table
    || asString(record.kind) !== expectedKind
    || many2oneId(record.company_id) !== companyId
  ))) {
    throw new Error("Archive Teem de lecture incohérente");
  }
  for (const record of raw) {
    const sourceId = asString(record.source_id);
    if (!SOURCE_ID_RE.test(sourceId) || sourceId !== sourceId.toLowerCase()) {
      throw new Error("Archive Teem avec identité source invalide");
    }
    const payload = record.payload && typeof record.payload === "object" && !Array.isArray(record.payload)
      ? record.payload as Record<string, unknown>
      : null;
    if (!payload) throw new Error("Archive Teem sans payload objet");
    const nativeModel = NATIVE_ARCHIVE_MODELS[table];
    if (nativeModel) {
      if (asString(record.secret_status) !== "not_secret" || asString(record.odoo_model) !== nativeModel || !positiveId(record.odoo_res_id)) {
        throw new Error("Archive native Teem hors périmètre");
      }
      const historical = payload._migration && typeof payload._migration === "object";
      // Python preserves numeric float identity (for example 135.0) while JSON-RPC/JavaScript does not.
      // Historical hashes are therefore verified authoritatively by Odoo under the runtime capability.
      if (!historical && asString(record.payload_sha256) !== runtimePayloadSha(payload)) {
        throw new Error("Empreinte archive runtime native invalide");
      }
      await executeKw(ARCHIVE_MODEL, "validate_runtime_link", [table, sourceId]);
    } else if (RUNTIME_ARCHIVE_TABLES.has(table) && payload._migration && typeof payload._migration === "object") {
      if (asString(record.secret_status) !== "not_secret" || asString(record.odoo_model) || positiveId(record.odoo_res_id)) {
        throw new Error("Archive historique archive-only hors périmètre");
      }
      const payloadIdentity = asString(payload.sourceId ?? payload.source_id ?? payload.id);
      if (payloadIdentity !== sourceId) throw new Error("Identité payload/archive incohérente");
      await executeKw(ARCHIVE_MODEL, "validate_historical_archive", [table, sourceId]);
    } else if (RUNTIME_ARCHIVE_TABLES.has(table)) {
      if (asString(record.secret_status) !== "not_secret" || asString(record.odoo_model) || positiveId(record.odoo_res_id)) {
        throw new Error("Archive runtime archive-only hors périmètre");
      }
      if (asString(record.payload_sha256) !== runtimePayloadSha(payload)) throw new Error("Empreinte archive runtime invalide");
      await executeKw(ARCHIVE_MODEL, "validate_runtime_link", [table, sourceId]);
    } else if (table === "teem_vault_entry") {
      if (asString(record.secret_status) !== "encrypted" || asString(record.odoo_model) || positiveId(record.odoo_res_id)) {
        throw new Error("Archive coffre Teem hors périmètre");
      }
      if (asString(payload.id ?? payload.sourceId ?? payload.source_id) !== sourceId) throw new Error("Identité coffre/archive incohérente");
      await executeKw(ARCHIVE_MODEL, "validate_historical_archive", [table, sourceId]);
    } else {
      if (asString(record.secret_status) !== "not_secret" || asString(record.odoo_model) || positiveId(record.odoo_res_id)) {
        throw new Error("Archive historique archive-only hors périmètre");
      }
      const payloadIdentity = asString(payload.sourceId ?? payload.source_id ?? payload.id);
      if (payloadIdentity !== sourceId) throw new Error("Identité payload/archive incohérente");
      await executeKw(ARCHIVE_MODEL, "validate_historical_archive", [table, sourceId]);
    }
  }
  const rows = raw.map((record) => {
    const sourceId = asString(record.source_id);
    return {
      ...mappedPayload(table, readableArchivePayload(table, record.payload)),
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

function archiveByNativeId(rows: TeemRow[], expectedModel: string): Map<number, TeemRow> {
  const result = new Map<number, TeemRow>();
  for (const row of rows) {
    if (row.odooModel !== expectedModel) continue;
    const id = Number(row.odooResId);
    if (Number.isInteger(id) && id > 0) {
      if (result.has(id)) throw new Error("Archives Teem natives dupliquées");
      result.set(id, row);
    }
  }
  return result;
}

async function validatedNativeArchives(
  table: "teem_task" | "teem_event" | "teem_transaction",
  rows: TeemRow[],
): Promise<TeemRow[]> {
  await Promise.all(rows.map(async (row) => {
    const sourceId = asString(row.sourceId);
    if (!SOURCE_ID_RE.test(sourceId) || sourceId !== sourceId.toLowerCase()) {
      throw new Error("Archive Teem avec identité source invalide");
    }
    try {
      await executeKw(ARCHIVE_MODEL, "validate_runtime_link", [table, sourceId]);
      return true;
    } catch (error) {
      throw new Error(`Archive Teem invalide: ${error instanceof Error ? error.name : "VALIDATION_ERROR"}`);
    }
  }));
  return rows;
}

function numericValue(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function centsValue(value: unknown): bigint | null {
  const raw = asString(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) return null;
  const [whole, fraction = ""] = raw.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

async function validTransactionRecord(record: OdooRecord, archive: TeemRow, companyId: number): Promise<boolean> {
  if (asString(record.state) !== "draft" || asString(record.move_type) !== "entry" || many2oneId(record.company_id) !== companyId || asString(record.ref) !== `TEEM/${asString(archive.sourceId)}`) return false;
  const moveId = positiveId(record.id);
  const journalId = many2oneId(record.journal_id);
  if (!moveId || !journalId) return false;
  const journals = asRecords(await searchRead("account.journal", [["id", "=", journalId], ["company_id", "=", companyId]], ["id", "type", "company_id", "default_account_id"], { limit: 2 }));
  if (journals.length !== 1 || !["bank", "cash"].includes(asString(journals[0].type))) return false;
  const cashAccountId = many2oneId(journals[0].default_account_id);
  if (!cashAccountId) return false;
  const cashAccounts = asRecords(await searchRead("account.account", [["id", "=", cashAccountId], ["company_ids", "in", [companyId]]], ["id", "account_type", "company_ids"], { limit: 2 }));
  if (cashAccounts.length !== 1 || asString(cashAccounts[0].account_type) !== "asset_cash") return false;
  const lines = asRecords(await searchRead("account.move.line", [["move_id", "=", moveId], ["company_id", "=", companyId]], ["id", "account_id", "debit", "credit", "company_id"], { limit: 3 }));
  if (lines.length !== 2) return false;
  const cashLines = lines.filter((line) => many2oneId(line.account_id) === cashAccountId);
  const otherLines = lines.filter((line) => many2oneId(line.account_id) !== cashAccountId);
  if (cashLines.length !== 1 || otherLines.length !== 1) return false;
  const otherAccountId = many2oneId(otherLines[0].account_id);
  if (!otherAccountId) return false;
  const otherAccounts = asRecords(await searchRead("account.account", [["id", "=", otherAccountId], ["company_ids", "in", [companyId]]], ["id", "account_type", "company_ids"], { limit: 2 }));
  if (otherAccounts.length !== 1) return false;
  const type = asString(metadata(record.kiveclair_teem_metadata).type) || asString(archive.type);
  const allowedTypes = type === "credit" ? ["income", "income_other"] : type === "debit" ? ["expense", "expense_depreciation"] : [];
  if (!allowedTypes.includes(asString(otherAccounts[0].account_type))) return false;
  const amount = centsValue(archive.montant);
  const cashDebit = centsValue(cashLines[0].debit);
  const cashCredit = centsValue(cashLines[0].credit);
  const otherDebit = centsValue(otherLines[0].debit);
  const otherCredit = centsValue(otherLines[0].credit);
  if ([amount, cashDebit, cashCredit, otherDebit, otherCredit].some((value) => value === null) || amount === null || amount <= 0n) return false;
  if ((cashDebit ?? 0n) + (otherDebit ?? 0n) !== (cashCredit ?? 0n) + (otherCredit ?? 0n)) return false;
  return type === "credit"
    ? cashDebit === amount && otherCredit === amount && cashCredit === 0n && otherDebit === 0n
    : otherDebit === amount && cashCredit === amount && cashDebit === 0n && otherCredit === 0n;
}

function statusFromStage(value: unknown): string {
  const stage = many2oneName(value).toLowerCase();
  if (stage === "done" || stage === "terminé" || stage === "termine") return "done";
  if (stage.includes("week") || stage.includes("today") || stage.includes("encours")) return "progress";
  return "todo";
}

async function listOdooTasks(limit: number): Promise<TeemRow[]> {
  const archives = archiveByNativeId(await validatedNativeArchives("teem_task", await archiveRows("teem_task", limit),), "project.task");
  const project = await projectId();
  const records = asRecords(await searchRead(
    "project.task",
    [["project_id", "=", project], ["kiveclair_teem_managed", "=", true]],
    ["id", "name", "description", "date_deadline", "priority", "stage_id", "kiveclair_teem_metadata"],
    { limit: Math.min(Math.max(limit, 1), 250), order: "date_deadline,id" },
  ));
  return records.map((record) => {
    const archive = archives.get(Number(record.id));
    if (!archive || asString(metadata(record.kiveclair_teem_metadata).source_id) !== asString(archive.sourceId)) {
      throw new Error("Tâche Odoo gérée sans archive native exacte");
    }
    const id = Number(record.id);
    const nativeMetadata = metadata(record.kiveclair_teem_metadata);
    return {
      ...archive,
      id: String(id),
      titre: asString(record.name) || asString(archive.titre) || "Tâche",
      detail: stripHtml(record.description) || asString(archive.detail),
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
  const archives = archiveByNativeId(await validatedNativeArchives("teem_event", await archiveRows("teem_event", limit)), "event.event");
  const companyId = await apiCompanyId();
  const records = asRecords(await searchRead(
    "event.event",
    [["company_id", "=", companyId], ["kiveclair_teem_managed", "=", true]],
    ["id", "name", "date_begin", "date_end", "description", "kiveclair_teem_metadata"],
    { limit: Math.min(Math.max(limit, 1), 250), order: "date_begin,id" },
  ));
  return records.map((record) => {
    const archive = archives.get(Number(record.id));
    if (!archive || asString(metadata(record.kiveclair_teem_metadata).source_id) !== asString(archive.sourceId)) {
      throw new Error("Événement Odoo géré sans archive native exacte");
    }
    const id = Number(record.id);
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
  const archives = archiveByNativeId(await validatedNativeArchives("teem_transaction", await archiveRows("teem_transaction", limit)), "account.move");
  const companyId = await apiCompanyId();
  const exactRefs = [...archives.values()].map((row) => `TEEM/${asString(row.sourceId)}`).filter((ref) => ref !== "TEEM/");
  if (exactRefs.length === 0) return [];
  const records = asRecords(await searchRead(
    "account.move",
    [["ref", "in", exactRefs], ["company_id", "=", companyId], ["kiveclair_teem_managed", "=", true]],
    ["id", "date", "ref", "amount_total", "narration", "state", "move_type", "company_id", "journal_id", "kiveclair_teem_metadata"],
    { limit: Math.min(Math.max(limit, 1), 250), order: "date,id" },
  ));
  const validRecords = await Promise.all([...archives.values()].map(async (archive) => {
    const record = records.find((candidate) => Number(candidate.id) === Number(archive.odooResId));
    if (!record || asString(metadata(record.kiveclair_teem_metadata).source_id) !== asString(archive.sourceId)) {
      throw new Error("Écriture Odoo gérée sans archive native exacte");
    }
    if (!await validTransactionRecord(record, archive, companyId)) {
      throw new Error("Écriture comptable Odoo hors invariants Teem");
    }
    return { record, archive };
  }));
  return validRecords.map(({ record, archive }) => {
    const id = Number(record.id);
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
  if (odooConfigurationState() !== "ready") throw new Error("Odoo non configuré");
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

async function resolveNativeId(table: string, value: unknown): Promise<{ id: number; sourceId?: string; archive: OdooRecord }> {
  const direct = positiveId(value);
  const companyId = await apiCompanyId();
  const archiveDomain = direct
    ? [["source_table", "=", table], ["company_id", "=", companyId], ["odoo_res_id", "=", direct]]
    : [["source_table", "=", table], ["company_id", "=", companyId], ["source_id", "=", asString(value)]];
  const archives = asRecords(await searchRead(ARCHIVE_MODEL, archiveDomain, ["company_id", "source_id", "odoo_model", "odoo_res_id", "payload", "payload_sha256", "secret_status", "kind"], { limit: 2 }));
  const archive = archives[0];
  const id = positiveId(archive?.odoo_res_id);
  if (!archive || !id || archives.length > 1) throw new Error("Ressource Odoo Teem introuvable");
  if (many2oneId(archive.company_id) !== companyId) throw new Error("Archive Odoo Teem d'une autre société");
  await executeKw(ARCHIVE_MODEL, "validate_runtime_link", [table, asString(archive.source_id)]);
  if (table === "teem_task") {
    if (!archive || asString(archive.odoo_model) !== "project.task") throw new Error("Tâche Odoo non archivée par Teem");
    const project = await projectId();
    const rows = asRecords(await searchRead(
      "project.task",
      [["id", "=", id], ["project_id", "=", project], ["kiveclair_teem_managed", "=", true]],
      ["id", "kiveclair_teem_metadata"],
      { limit: 1 },
    ));
    if (rows.length !== 1 || asString(metadata(rows[0].kiveclair_teem_metadata).source_id) !== asString(archive.source_id)) throw new Error("Tâche Odoo hors périmètre Teem");
  } else if (table === "teem_event") {
    if (!archive || asString(archive.odoo_model) !== "event.event") throw new Error("Événement Odoo non archivé par Teem");
    const rows = asRecords(await searchRead("event.event", [["id", "=", id], ["company_id", "=", companyId], ["kiveclair_teem_managed", "=", true]], ["id", "kiveclair_teem_metadata"], { limit: 1 }));
    if (rows.length !== 1 || asString(metadata(rows[0].kiveclair_teem_metadata).source_id) !== asString(archive.source_id)) throw new Error("Événement Odoo hors périmètre Teem");
  } else if (table === "teem_transaction") {
    if (asString(archive.odoo_model) !== "account.move") throw new Error("Écriture Odoo non archivée par Teem");
    const rows = asRecords(await searchRead("account.move", [["id", "=", id], ["company_id", "=", companyId], ["ref", "=", `TEEM/${asString(archive.source_id)}`], ["state", "=", "draft"], ["kiveclair_teem_managed", "=", true]], ["id", "state", "kiveclair_teem_metadata"], { limit: 1 }));
    if (rows.length !== 1 || asString(rows[0].state) !== "draft" || asString(metadata(rows[0].kiveclair_teem_metadata).source_id) !== asString(archive.source_id)) throw new Error("Écriture Odoo hors périmètre Teem");
  }
  return { id, sourceId: asString(archive?.source_id) || undefined, archive };
}

async function apiCompanyId(): Promise<number> {
  const userRows = asRecords(await searchRead("res.users", [["login", "=", process.env.ODOO_USER ?? ""]], ["company_id"], { limit: 1 }));
  const companyId = many2oneId(userRows[0]?.company_id);
  if (!companyId) throw new Error("Société Odoo de l'utilisateur API introuvable");
  return companyId;
}

async function assertNativeArchiveLink(
  table: "teem_task" | "teem_event" | "teem_transaction",
  archive: OdooRecord,
  sourceId: string,
): Promise<number> {
  const expectedModel = { teem_task: "project.task", teem_event: "event.event", teem_transaction: "account.move" }[table];
  if (asString(archive.odoo_model) !== expectedModel) throw new Error("Archive Teem liée à un modèle inattendu");
  const id = positiveId(archive.odoo_res_id);
  if (!id) throw new Error("Archive Teem native incomplète");
  const companyId = await apiCompanyId();
  if (many2oneId(archive.company_id) !== companyId) throw new Error("Archive Teem d'une autre société");
  const project = table === "teem_task" ? await projectId() : null;
  const domain = table === "teem_task"
    ? [["id", "=", id], ["project_id", "=", project], ["kiveclair_teem_managed", "=", true]]
    : table === "teem_event"
      ? [["id", "=", id], ["company_id", "=", companyId], ["kiveclair_teem_managed", "=", true]]
      : [["id", "=", id], ["company_id", "=", companyId], ["ref", "=", `TEEM/${sourceId}`], ["state", "=", "draft"], ["kiveclair_teem_managed", "=", true]];
  const rows = asRecords(await searchRead(expectedModel, domain, ["id", "kiveclair_teem_metadata"], { limit: 1 }));
  if (rows.length !== 1 || asString(metadata(rows[0].kiveclair_teem_metadata).source_id) !== sourceId) {
    throw new Error("Archive Teem liée à un record natif hors périmètre");
  }
  await executeKw(ARCHIVE_MODEL, "validate_runtime_link", [table, sourceId]);
  return id;
}

async function projectId(): Promise<number> {
  const companyId = await apiCompanyId();
  const rows = asRecords(await searchRead("project.project", [["name", "=", PROJECT_NAME], ["company_id", "=", companyId]], ["id"], { limit: 2 }));
  const id = positiveId(rows.length === 1 ? rows[0]?.id : null);
  if (!Number.isInteger(id) || id <= 0) throw new Error("Projet Odoo Kiveclair introuvable");
  return id;
}

async function stageId(status: unknown, urgent = false, projectIdValue?: number): Promise<number | undefined> {
  const name = asString(status) === "done" ? "Done" : asString(status) === "progress" ? "This Week" : urgent ? "Today" : "Later";
  if (!projectIdValue || !positiveId(projectIdValue)) throw new Error("Projet Odoo Teem invalide pour l'étape");
  const rows = asRecords(await searchRead("project.task.type", [["name", "=", name], ["project_ids", "in", [projectIdValue]]], ["id", "project_ids"], { limit: 2 }));
  if (rows.length !== 1) throw new Error("Étape Odoo Teem absente ou ambiguë pour le projet exact");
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

function eventValues(values: Record<string, unknown>, companyId: number) {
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
    company_id: companyId,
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
  const journals = asRecords(await searchRead("account.journal", [["type", "in", ["bank", "cash"]], ["company_id", "=", companyId]], ["id", "default_account_id"], { limit: 2, order: "id" }));
  if (journals.length !== 1) throw new Error("Journal de trésorerie Odoo absent ou ambigu");
  const journal = journals[0];
  const cashId = many2oneId(journal?.default_account_id);
  if (!journal?.id || !cashId) throw new Error("Journal de trésorerie Odoo incomplet");
  const cashRows = asRecords(await searchRead("account.account", [["id", "=", cashId], ["account_type", "=", "asset_cash"], ["company_ids", "in", [companyId]]], ["id"], { limit: 1 }));
  if (cashRows.length !== 1) throw new Error("Compte de trésorerie Odoo hors allowlist");
  const expenseRows = asRecords(await searchRead("account.account", [["code", "=", "600000"], ["account_type", "in", ["expense", "expense_depreciation"]], ["company_ids", "in", [companyId]]], ["id"], { limit: 2 }));
  const incomeRows = asRecords(await searchRead("account.account", [["code", "=", "450000"], ["account_type", "in", ["income", "income_other"]], ["company_ids", "in", [companyId]]], ["id"], { limit: 2 }));
  if (expenseRows.length !== 1 || incomeRows.length !== 1) throw new Error("Comptes comptables Odoo exacts 600000 / 450000 absents ou ambigus");
  const expenseId = expenseRows[0]?.id ? positiveId(expenseRows[0].id) : null;
  const incomeId = incomeRows[0]?.id ? positiveId(incomeRows[0].id) : null;
  if (!expenseId || !incomeId) throw new Error("Comptes comptables Odoo exacts 600000 / 450000 introuvables");
  const debit = values.type === "credit" ? cashId : expenseId;
  const credit = values.type === "credit" ? incomeId : cashId;
  const lineName = asString(values.description) || "Transaction Kiveclair";
  const narrationParts = [asString(values.description)];
  if (asString(values.categorie)) narrationParts.push(`Catégorie: ${asString(values.categorie)}`);
  if (asString(values.par)) narrationParts.push(`Par: ${asString(values.par)}`);
  return {
    move_type: "entry",
    date: parseDate(values.dateStr),
    ref: `TEEM/${sourceIdFrom(values)}`,
    journal_id: journal.id,
    company_id: companyId,
    kiveclair_teem_managed: true,
    kiveclair_teem_metadata: {
      source_id: sourceIdFrom(values),
      type: asString(values.type),
      categorie: asString(values.categorie),
      par: asString(values.par),
    },
    narration: narrationParts.join("\n"),
    line_ids: [
      [0, 0, { name: lineName, account_id: debit, debit: amount, credit: 0 }],
      [0, 0, { name: lineName, account_id: credit, debit: 0, credit: amount }],
    ],
  };
}

async function updateRuntimeArchive(
  table: "teem_setting",
  payload: Record<string, unknown>,
): Promise<{ id: number; before: Record<string, unknown> }> {
  const sourceId = sourceIdFrom(payload);
  const companyId = await apiCompanyId();
  const existing = asRecords(await searchRead(
    ARCHIVE_MODEL,
    [["source_table", "=", table], ["company_id", "=", companyId], ["source_id", "=", sourceId]],
    ["id", "company_id", "source_id", "payload", "payload_sha256", "secret_status", "odoo_model", "odoo_res_id"],
    { limit: 2 },
  ));
  if (existing.length !== 1) throw new Error("Réglage Teem absent ou archive ambiguë");
  const archive = existing[0];
  if (asString(archive.secret_status) !== "not_secret" || asString(archive.odoo_model) || positiveId(archive.odoo_res_id)) {
    throw new Error("Archive du réglage Teem hors périmètre");
  }
  const result = await executeKw(ARCHIVE_MODEL, "update_runtime_linked", [
    table,
    {},
    {
      source_id: sourceId,
      company_id: companyId,
      payload,
      payload_sha256: runtimePayloadSha(payload),
      expected_payload_sha256: expectedRuntimePayloadSha(archive),
      secret_status: "not_secret",
    },
  ]) as OdooRecord;
  const id = positiveId(result?.archive_id) ?? positiveId(archive.id);
  if (!id) throw new Error("Odoo n'a pas retourné l'archive runtime mise à jour");
  return { id, before: mappedPayload("teem_setting", archive.payload) as Record<string, unknown> };
}

async function createArchiveRuntime(
  table: "teem_swap" | "teem_setting" | "teem_comment",
  payload: Record<string, unknown>,
): Promise<number> {
  const sourceId = sourceIdFrom(payload);
  const payloadSha = runtimePayloadSha(payload);
  const companyId = await apiCompanyId();
  const existing = asRecords(await searchRead(
    ARCHIVE_MODEL,
    [["source_table", "=", table], ["company_id", "=", companyId], ["source_id", "=", sourceId]],
    ["id", "company_id", "odoo_model", "odoo_res_id", "payload_sha256", "secret_status"],
    { limit: 2 },
  ));
  if (existing.length > 1) throw new Error("Archives runtime ambiguës");
  if (existing[0] && asString(existing[0].payload_sha256) !== payloadSha) {
    throw new Error("Clé d'idempotence déjà utilisée avec un payload différent");
  }
  if (existing[0]) {
    if (asString(existing[0].odoo_model) || positiveId(existing[0].odoo_res_id) || asString(existing[0].secret_status) !== "not_secret") {
      throw new Error("Archive runtime existante hors périmètre");
    }
    return Number(existing[0].id);
  }
  try {
    const result = await executeKw(ARCHIVE_MODEL, "create_runtime_linked", [
      table,
      {},
      {
        source_id: sourceId,
        company_id: companyId,
        payload,
        payload_sha256: payloadSha,
        secret_status: "not_secret",
        source_created_at: new Date().toISOString().slice(0, 19).replace("T", " "),
      },
    ]) as OdooRecord;
    const id = positiveId(result?.archive_id);
    if (!id) throw new Error("Odoo n'a pas retourné l'archive runtime");
    return id;
  } catch (error) {
    const raced = asRecords(await searchRead(ARCHIVE_MODEL, [["source_table", "=", table], ["company_id", "=", companyId], ["source_id", "=", sourceId]], ["id", "company_id", "odoo_model", "odoo_res_id", "payload_sha256", "secret_status"], { limit: 1 }));
    if (raced[0] && asString(raced[0].payload_sha256) === payloadSha && !asString(raced[0].odoo_model) && !positiveId(raced[0].odoo_res_id) && asString(raced[0].secret_status) === "not_secret") return Number(raced[0].id);
    throw error;
  }
}

async function updateOrCreateSettingRuntime(payload: Record<string, unknown>): Promise<{ id: number; before?: Record<string, unknown> }> {
  const sourceId = sourceIdFrom(payload);
  const companyId = await apiCompanyId();
  const byKey = asRecords(await searchRead(
    ARCHIVE_MODEL,
    [["source_table", "=", "teem_setting"], ["company_id", "=", companyId]],
    ["id", "source_id", "payload", "payload_sha256", "secret_status", "odoo_model", "odoo_res_id"],
    { limit: 250 },
  )).filter((record) => {
    const recordPayload = record.payload && typeof record.payload === "object" && !Array.isArray(record.payload) ? record.payload as Record<string, unknown> : {};
    return asString(recordPayload.key) === asString(payload.key);
  });
  if (byKey.length > 1) throw new Error("Archives du réglage Teem ambiguës par clé");
  if (byKey[0]) {
    const matchedSourceId = asString(byKey[0].source_id) || sourceId;
    return updateRuntimeArchive("teem_setting", { ...payload, sourceId: matchedSourceId });
  }
  const existing = asRecords(await searchRead(
    ARCHIVE_MODEL,
    [["source_table", "=", "teem_setting"], ["company_id", "=", companyId], ["source_id", "=", sourceId]],
    ["id", "payload", "payload_sha256", "secret_status", "odoo_model", "odoo_res_id"],
    { limit: 2 },
  ));
  if (existing.length > 1) throw new Error("Archives du réglage Teem ambiguës");
  if (!existing.length) return { id: await createArchiveRuntime("teem_setting", payload) };
  return updateRuntimeArchive("teem_setting", payload);
}

async function createRuntimeNative(
  table: "teem_task" | "teem_event" | "teem_transaction",
  nativeValues: Record<string, unknown>,
  payload: Record<string, unknown>,
): Promise<number> {
  const sourceId = sourceIdFrom(payload);
  const payloadSha = runtimePayloadSha(payload);
  const companyId = await apiCompanyId();
  const existing = asRecords(await searchRead(
    ARCHIVE_MODEL,
    [["source_table", "=", table], ["company_id", "=", companyId], ["source_id", "=", sourceId]],
    ["company_id", "source_id", "odoo_model", "odoo_res_id", "payload_sha256", "secret_status"],
    { limit: 2 },
  ));
  if (existing.length > 1) throw new Error("Archives runtime ambiguës");
  if (existing[0] && asString(existing[0].payload_sha256) !== payloadSha) {
    throw new Error("Clé d'idempotence déjà utilisée avec un payload différent");
  }
  if (existing[0]) {
    if (asString(existing[0].secret_status) !== "not_secret") throw new Error("Archive native runtime hors périmètre");
    return assertNativeArchiveLink(table, existing[0], sourceId);
  }
  let result: OdooRecord;
  try {
    result = await executeKw(ARCHIVE_MODEL, "create_runtime_linked", [
      table,
      nativeValues,
      {
        source_id: sourceId,
        company_id: companyId,
        payload,
        payload_sha256: payloadSha,
        secret_status: "not_secret",
        source_created_at: new Date().toISOString().slice(0, 19).replace("T", " "),
      },
    ]) as OdooRecord;
  } catch (error) {
    const raced = asRecords(await searchRead(ARCHIVE_MODEL, [["source_table", "=", table], ["company_id", "=", companyId], ["source_id", "=", sourceId]], ["company_id", "source_id", "odoo_model", "odoo_res_id", "payload_sha256", "secret_status"], { limit: 1 }));
    if (raced[0] && asString(raced[0].payload_sha256) === payloadSha && asString(raced[0].secret_status) === "not_secret") return assertNativeArchiveLink(table, raced[0], sourceId);
    throw error;
  }
  const id = positiveId(result?.odoo_res_id);
  if (!id) throw new Error("Odoo n'a pas retourné le record natif runtime");
  return id;
}

async function updateRuntimeNative(
  table: "teem_task" | "teem_event",
  nativeValues: Record<string, unknown>,
  payload: Record<string, unknown>,
  expectedPayloadSha256: string,
): Promise<number> {
  const sourceId = sourceIdFrom(payload);
  const companyId = await apiCompanyId();
  if (!/^[0-9a-f]{64}$/.test(expectedPayloadSha256)) throw new Error("Précondition runtime Teem invalide");
  const result = await executeKw(ARCHIVE_MODEL, "update_runtime_linked", [
    table,
    nativeValues,
    {
      source_id: sourceId,
      company_id: companyId,
      payload,
      payload_sha256: runtimePayloadSha(payload),
      expected_payload_sha256: expectedPayloadSha256,
      secret_status: "not_secret",
    },
  ]) as OdooRecord;
  const id = positiveId(result?.odoo_res_id);
  if (!id) throw new Error("Odoo n'a pas retourné le record natif runtime mis à jour");
  return id;
}

export interface OdooMutationResult {
  handled: boolean;
  id?: number;
  sourceId?: string;
  before?: Record<string, unknown>;
}

export async function mutateOdooTeem(operation: TeemOperation, values: Record<string, unknown>): Promise<OdooMutationResult> {
  if (odooConfigurationState() !== "ready") return { handled: false };
  switch (operation) {
    case "task.create": {
      const sourceId = sourceIdFrom(values);
      const project = await projectId();
      const stage = await stageId(values.statut, values.urgent === true, project);
      const payload = { ...values, sourceId };
      const id = await createRuntimeNative("teem_task", taskValues(payload, project, stage), payload);
      return { handled: true, id, sourceId };
    }
    case "task.update": {
      const resolved = await resolveNativeId("teem_task", values.id);
      const project = await projectId();
      if (!resolved.sourceId) throw new Error("Tâche Odoo sans identité source");
      const { id: _id, ...payloadValues } = values;
      const historical = resolved.archive.payload && typeof resolved.archive.payload === "object" && !Array.isArray(resolved.archive.payload) && (resolved.archive.payload as Record<string, unknown>)._migration;
      const base = historical
        ? runtimePayloadFromArchive("teem_task", resolved.archive.payload, resolved.sourceId)
        : {};
      const payload = { ...base, ...payloadValues, sourceId: resolved.sourceId };
      const stage = await stageId(payload.statut, payload.urgent === true, project);
      await updateRuntimeNative("teem_task", taskValues(payload, project, stage), payload, expectedRuntimePayloadSha(resolved.archive));
      return { handled: true, id: resolved.id, sourceId: resolved.sourceId, before: mappedPayload("teem_task", resolved.archive.payload) as Record<string, unknown> };
    }
    case "task.transition": {
      const resolved = await resolveNativeId("teem_task", values.id);
      if (!resolved.sourceId || !resolved.archive.payload || typeof resolved.archive.payload !== "object" || Array.isArray(resolved.archive.payload)) throw new Error("Tâche Odoo sans payload runtime");
      const currentPayload = runtimePayloadFromArchive("teem_task", resolved.archive.payload, resolved.sourceId);
      const payload = { ...currentPayload, statut: asString(values.statut), sourceId: resolved.sourceId };
      const project = await projectId();
      const stage = await stageId(payload.statut, payload.urgent === true, project);
      if (!stage) throw new Error("Étape Odoo introuvable");
      await updateRuntimeNative("teem_task", taskValues(payload, project, stage), payload, expectedRuntimePayloadSha(resolved.archive));
      return { handled: true, id: resolved.id, sourceId: resolved.sourceId, before: currentPayload as Record<string, unknown> };
    }
    case "task.delete":
      throw new Error("Suppression des tâches Odoo désactivée par les ACL minimales");
    case "event.create": {
      const sourceId = sourceIdFrom(values);
      const payload = { ...values, sourceId };
      const id = await createRuntimeNative("teem_event", eventValues(payload, await apiCompanyId()), payload);
      return { handled: true, id, sourceId };
    }
    case "event.update": {
      const resolved = await resolveNativeId("teem_event", values.id);
      if (!resolved.sourceId) throw new Error("Événement Odoo sans identité source");
      const { id: _id, ...payloadValues } = values;
      const historical = resolved.archive.payload && typeof resolved.archive.payload === "object" && !Array.isArray(resolved.archive.payload) && (resolved.archive.payload as Record<string, unknown>)._migration;
      const base = historical
        ? runtimePayloadFromArchive("teem_event", resolved.archive.payload, resolved.sourceId)
        : {};
      const payload = { ...base, ...payloadValues, sourceId: resolved.sourceId };
      await updateRuntimeNative("teem_event", eventValues(payload, await apiCompanyId()), payload, expectedRuntimePayloadSha(resolved.archive));
      return { handled: true, id: resolved.id, sourceId: resolved.sourceId, before: mappedPayload("teem_event", resolved.archive.payload) as Record<string, unknown> };
    }
    case "event.delete":
      throw new Error("Suppression des événements Odoo désactivée par les ACL minimales");
    case "transaction.create": {
      const sourceId = sourceIdFrom(values);
      const payload = { ...values, sourceId };
      const id = await createRuntimeNative("teem_transaction", await accountingValues(payload), payload);
      return { handled: true, id, sourceId };
    }
    case "swap.create": {
      const sourceId = sourceIdFrom(values);
      return { handled: true, id: await createArchiveRuntime("teem_swap", { ...values, sourceId }), sourceId };
    }
    case "setting.update": {
      const sourceId = sourceIdFrom(values);
      const payload = { ...values, sourceId, updatedAt: new Date().toISOString() };
      const result = await updateOrCreateSettingRuntime(payload);
      return { handled: true, id: result.id, sourceId, before: result.before };
    }
    case "comment.create": {
      const sourceId = sourceIdFrom(values);
      return { handled: true, id: await createArchiveRuntime("teem_comment", { ...values, sourceId }), sourceId };
    }
    default:
      return { handled: false };
  }
}

export function odooTeemEnabled(): boolean {
  return odooConfigurationState() === "ready";
}

const ODOO_HANDLED_OPERATIONS = new Set([
  "task.create", "task.update", "task.transition",
  "event.create", "event.update", "transaction.create",
  "swap.create", "setting.update", "comment.create",
]);

export function odooTeemSupports(operation: string): boolean {
  return ODOO_HANDLED_OPERATIONS.has(operation);
}

export function odooConfigurationState(): "disabled" | "partial" | "ready" {
  const configured = [process.env.ODOO_URL, process.env.ODOO_DB, process.env.ODOO_USER, process.env.ODOO_PASSWORD, process.env.ODOO_RUNTIME_CAPABILITY]
    .map((value) => Boolean(value));
  if (configured.every(Boolean)) return "ready";
  if (configured.some(Boolean)) return "partial";
  return "disabled";
}

export function odooTeemMethodError(error: unknown): string {
  if (!(error instanceof Error)) return "ODOO_ERROR";
  const message = error.message.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 300);
  return message ? `${error.name}: ${message}` : error.name;
}

export { executeKw };
