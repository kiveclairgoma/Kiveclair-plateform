export type TeemScope = "events" | "tasks" | "ideas" | "documents" | "comments" | "finances" | "vault" | "invitations";
export type TeemOperation =
  | "event.create" | "event.update" | "event.delete" | "task.create" | "task.update" | "task.transition" | "task.delete" | "idea.create" | "idea.delete" | "comment.create"
  | "document.create" | "document.delete" | "transaction.create" | "swap.create" | "setting.update"
  | "vault.create" | "invitation.create";

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

type FormValues = { get(name: string): unknown };
const PRIVILEGED_SCOPES = new Set<TeemScope>(["finances", "vault", "invitations"]);
const ALLOWED_ROLES = new Set(["hq", "admin", "lead"]);

const text = (form: FormValues, key: string, max: number): string => String(form.get(key) ?? "").trim().slice(0, max);
const rawText = (form: FormValues, key: string): string => String(form.get(key) ?? "").trim();
const validResourceId = (value: string): boolean =>
  /^[0-9]+$/.test(value) || /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

export function canReadTeem(member: { role: string; statut: string } | null): boolean {
  return Boolean(member && member.statut === "approved" && ALLOWED_ROLES.has(member.role));
}

export function canWriteTeem(role: string, assignments: readonly string[], scope: TeemScope): boolean {
  if (role === "hq" || role === "admin") return true;
  if (role !== "lead" || PRIVILEGED_SCOPES.has(scope)) return false;
  return assignments.includes(scope) || assignments.includes(`teem.${scope}`);
}

function validHttpUrl(value: string): boolean {
  if (!value) return true;
  try {
    const protocol = new URL(value).protocol;
    return protocol === "https:" || (protocol === "http:" && new URL(value).hostname === "localhost");
  } catch {
    return false;
  }
}

function finitePositive(value: string): boolean {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 && number <= 1_000_000_000;
}

export function validateTeemPayload(operation: TeemOperation, form: FormValues): ValidationResult {
  if (operation.endsWith(".delete")) {
    if (!validResourceId(rawText(form, "id"))) return { ok: false, error: "Identifiant invalide" };
    return { ok: true };
  }

  const titleKey = operation === "document.create" ? "title" : operation === "vault.create" ? "name" : operation.startsWith("event.") ? "sujet" : "titre";
  const title = rawText(form, titleKey);
  const operationsWithoutTitle = new Set<TeemOperation>(["task.transition", "transaction.create", "swap.create", "setting.update", "invitation.create", "comment.create"]);
  if (!operationsWithoutTitle.has(operation) && (title.length < 2 || title.length > 200)) return { ok: false, error: "Titre invalide" };

  if (operation === "idea.create" && (rawText(form, "description").length < 2 || rawText(form, "description").length > 5000)) return { ok: false, error: "Description invalide" };
  if ((operation === "event.create" || operation === "event.update") && !["ia", "open_source", "entrepreneuriat", "bitcoin"].includes(rawText(form, "pole"))) return { ok: false, error: "Pôle invalide" };
  if ((operation === "event.create" || operation === "event.update") && (rawText(form, "dateStr").length < 2 || rawText(form, "dateStr").length > 80)) return { ok: false, error: "Date invalide" };
  if (operation === "event.update" && !["planned", "tbd", "done", "cancelled"].includes(rawText(form, "statut"))) return { ok: false, error: "Statut d’événement invalide" };
  if (operation === "event.update" && !validResourceId(rawText(form, "id"))) return { ok: false, error: "Événement invalide" };
  if (operation === "task.transition" && !validResourceId(rawText(form, "id"))) return { ok: false, error: "Tâche invalide" };
  if (operation === "task.transition" && !["todo", "progress", "done"].includes(rawText(form, "statut"))) return { ok: false, error: "Étape invalide" };
  if (operation === "task.update" && !validResourceId(rawText(form, "id"))) return { ok: false, error: "Tâche invalide" };
  if (operation === "task.update" && (title.length < 2 || title.length > 200)) return { ok: false, error: "Titre invalide" };
  if (operation === "task.update" && !["todo", "progress", "done"].includes(rawText(form, "statut"))) return { ok: false, error: "Étape invalide" };
  if ((operation === "task.create" || operation === "task.update") && rawText(form, "deadline") && !/^\d{4}-\d{2}-\d{2}$/.test(rawText(form, "deadline"))) return { ok: false, error: "Échéance invalide" };
  if (operation === "comment.create" && (rawText(form, "content").length < 1 || rawText(form, "content").length > 4000)) return { ok: false, error: "Commentaire invalide" };
  if (operation === "comment.create" && !validResourceId(rawText(form, "entityId"))) return { ok: false, error: "Entité invalide" };
  if (operation === "comment.create" && !["task", "proposition"].includes(rawText(form, "entityType"))) return { ok: false, error: "Type d’entité invalide" };
  if (operation === "transaction.create" && !finitePositive(rawText(form, "montant"))) return { ok: false, error: "Montant invalide" };
  if (operation === "transaction.create" && (!rawText(form, "dateStr") || !rawText(form, "description") || !["credit", "debit"].includes(rawText(form, "type")))) return { ok: false, error: "Transaction incomplète" };
  if (operation === "swap.create" && (!finitePositive(rawText(form, "btcAmount")) || !finitePositive(rawText(form, "usdtAmount")))) return { ok: false, error: "Montants de swap invalides" };
  if (operation === "swap.create" && !rawText(form, "dateStr")) return { ok: false, error: "Date du swap obligatoire" };
  if (operation === "document.create" && !validHttpUrl(rawText(form, "url"))) return { ok: false, error: "URL invalide" };
  if (operation === "document.create" && !rawText(form, "url") && !rawText(form, "storageKey")) return { ok: false, error: "URL ou clé de stockage obligatoire" };
  if (operation === "document.create" && rawText(form, "storageKey") && (!/^[A-Za-z0-9][A-Za-z0-9/_\-.]{0,499}$/.test(rawText(form, "storageKey")) || rawText(form, "storageKey").split("/").includes(".."))) return { ok: false, error: "Clé de stockage invalide" };
  if (operation === "setting.update" && !["budget_annuel", "tresorerie_btc", "tresorerie_usdt", "fonds_operationnel"].includes(rawText(form, "key"))) return { ok: false, error: "Réglage inconnu" };
  if (operation === "setting.update" && !finitePositive(rawText(form, "value"))) return { ok: false, error: "Valeur invalide" };
  if (operation === "invitation.create" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawText(form, "email")) ) return { ok: false, error: "Email invalide" };
  if (operation === "invitation.create" && !["hq", "admin", "lead"].includes(rawText(form, "role"))) return { ok: false, error: "Rôle d’invitation invalide" };
  if (operation === "vault.create" && (!rawText(form, "username") || rawText(form, "secret").length < 1 || rawText(form, "secret").length > 4096)) return { ok: false, error: "Coffre incomplet" };
  if (operation === "vault.create" && !["Infrastructure", "Email", "Finance", "Social Media", "Sécurité"].includes(rawText(form, "type"))) return { ok: false, error: "Catégorie de coffre invalide" };
  return { ok: true };
}

export function normalizeTeemPayload(operation: TeemOperation, form: FormValues): Record<string, unknown> {
  if (operation.endsWith(".delete")) return { id: rawText(form, "id") };
  switch (operation) {
    case "event.create": return { sujet: text(form, "sujet", 200), dateStr: text(form, "dateStr", 80), pole: text(form, "pole", 40), intervenant: text(form, "intervenant", 160), lieu: text(form, "lieu", 200), statut: "planned" };
    case "event.update": return { id: rawText(form, "id"), sujet: text(form, "sujet", 200), dateStr: text(form, "dateStr", 80), pole: text(form, "pole", 40), intervenant: text(form, "intervenant", 160), lieu: text(form, "lieu", 200), statut: text(form, "statut", 40) || "planned" };
    case "task.create": return { titre: text(form, "titre", 200), detail: text(form, "detail", 5000), deadline: text(form, "deadline", 10), statut: "todo", urgent: form.get("urgent") === "on" };
    case "task.update": return { id: rawText(form, "id"), titre: text(form, "titre", 200), detail: text(form, "detail", 5000), responsable: text(form, "responsable", 160), deadline: text(form, "deadline", 10), urgent: form.get("urgent") === "on", statut: text(form, "statut", 20) };
    case "task.transition": return { id: rawText(form, "id"), statut: text(form, "statut", 20) };
    case "idea.create": return { titre: text(form, "titre", 200), description: text(form, "description", 5000), statut: "pending" };
    case "comment.create": return { entityType: text(form, "entityType", 40), entityId: rawText(form, "entityId"), content: text(form, "content", 4000) };
    case "document.create": return { title: text(form, "title", 200), category: text(form, "category", 60), filePath: text(form, "url", 2000) || text(form, "storageKey", 500), fileName: text(form, "fileName", 255) || text(form, "title", 200), visibleTo: ["all"] };
    case "transaction.create": return { dateStr: text(form, "dateStr", 80), description: text(form, "description", 500), montant: rawText(form, "montant"), type: ["credit", "debit"].includes(rawText(form, "type")) ? rawText(form, "type") : "debit", categorie: text(form, "categorie", 80) };
    case "swap.create": return { btcAmount: rawText(form, "btcAmount"), usdtAmount: rawText(form, "usdtAmount"), dateStr: text(form, "dateStr", 80) };
    case "setting.update": return { key: text(form, "key", 80), value: text(form, "value", 200) };
    case "vault.create": return { name: text(form, "name", 160), type: text(form, "type", 60), username: text(form, "username", 255) };
    case "invitation.create": {
      const role = text(form, "role", 20);
      return { email: text(form, "email", 180).toLowerCase(), role, title: `${role === "hq" ? "HQ" : role === "admin" ? "Admin" : "Lead"} invité` };
    }
  }
}

export const OPERATION_SCOPE: Readonly<Record<TeemOperation, TeemScope>> = {
  "event.create": "events", "event.update": "events", "event.delete": "events", "task.create": "tasks", "task.update": "tasks", "task.transition": "tasks", "task.delete": "tasks",
  "idea.create": "ideas", "idea.delete": "ideas", "comment.create": "comments",
  "document.create": "documents", "document.delete": "documents", "transaction.create": "finances", "swap.create": "finances", "setting.update": "finances",
  "vault.create": "vault", "invitation.create": "invitations",
};

export const OPERATION_TABLE: Readonly<Record<TeemOperation, string>> = {
  "event.create": "teemEvent", "event.update": "teemEvent", "event.delete": "teemEvent", "task.create": "teemTask", "task.update": "teemTask", "task.transition": "teemTask", "task.delete": "teemTask",
  "idea.create": "teemProposition", "idea.delete": "teemProposition", "comment.create": "teemComment",
  "document.create": "teemDocument", "document.delete": "teemDocument", "transaction.create": "teemTransaction", "swap.create": "teemSwap", "setting.update": "teemSetting",
  "vault.create": "teemVaultEntry", "invitation.create": "teemInvitation",
};

export function isTeemOperation(value: string): value is TeemOperation {
  return Object.hasOwn(OPERATION_SCOPE, value);
}

export async function readBoundedForm(request: Request, maxBytes = 16_384): Promise<FormData> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > maxBytes) throw new Error("Corps trop volumineux");
  const form = await request.formData();
  let bytes = 0;
  for (const [key, value] of form.entries()) bytes += Buffer.byteLength(key) + (typeof value === "string" ? Buffer.byteLength(value) : value.size);
  if (bytes > maxBytes) throw new Error("Corps trop volumineux");
  return form;
}

export type TeemTableName =
  | "teemLegacyIdentity" | "teemEvent" | "teemTask" | "teemTransaction" | "teemSwap" | "teemSetting"
  | "teemVaultEntry" | "teemDocument" | "teemSignedDocument" | "teemInvitation"
  | "teemProposition" | "teemComment";

export type TeemRow = Record<string, unknown>;

/** Lecture historique locale, conservée comme fallback explicite de transition. */
async function listLegacyTeemRows(tableName: TeemTableName, limit = 100): Promise<TeemRow[]> {
  const { db, schema } = await import("@kiveclair/db");
  const table = (schema as unknown as Record<string, object | undefined>)[tableName];
  if (!table) throw new Error(`Schéma Teem non déployé: ${tableName}`);
  const rows = await db.select().from(table as never).limit(Math.min(Math.max(limit, 1), 250));
  return rows as unknown as TeemRow[];
}

/** Odoo est primaire ; la base Teem locale reste un fallback tant que la bascule est validée. */
export async function listTeemRows(tableName: TeemTableName, limit = 100): Promise<TeemRow[]> {
  const configured = [process.env.ODOO_URL, process.env.ODOO_DB, process.env.ODOO_USER, process.env.ODOO_PASSWORD, process.env.ODOO_RUNTIME_CAPABILITY]
    .map((value) => Boolean(value));
  if (configured.some(Boolean) && !configured.every(Boolean)) throw new Error("Configuration Odoo incomplète");
  if (configured.every(Boolean)) {
    try {
      const { listOdooTeemRows } = await import("./odoo-teem");
      return await listOdooTeemRows(tableName, limit);
    } catch (error) {
      console.error("[teem] lecture Odoo indisponible", { tableName, error: error instanceof Error ? error.name : "ODOO_ERROR" });
      const { OdooUnavailableError } = await import("./odoo-client");
      if (!(error instanceof OdooUnavailableError) || process.env.TEEM_LEGACY_FALLBACK !== "true") throw error;
    }
  }
  if (process.env.TEEM_LEGACY_FALLBACK !== "true") throw new Error("Odoo non configuré");
  return listLegacyTeemRows(tableName, limit);
}

export async function activeTeemScopes(membreId: number): Promise<string[]> {
  const { and, db, eq, schema } = await import("@kiveclair/db");
  const rows = await db
    .select({ scope: schema.roleAssignment.scope })
    .from(schema.roleAssignment)
    .where(and(eq(schema.roleAssignment.membreId, membreId), eq(schema.roleAssignment.active, true)));
  return Array.from(new Set(rows.map((row) => row.scope)));
}

export function field(row: TeemRow, ...keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (value instanceof Date) return value.toLocaleString("fr-FR");
    if (value !== null && value !== undefined && value !== "") return String(value);
  }
  return "—";
}
