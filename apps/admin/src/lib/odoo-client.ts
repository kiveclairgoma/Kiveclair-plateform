/**
 * Client JSON-RPC minimal pour Odoo Community headless.
 * Cible : remplacer progressivement les tables Teem par les modèles Odoo natifs
 * (project.task, event.event, etc.) tout en gardant Astro en UI.
 */

const ODOO_URL = process.env.ODOO_URL ?? "";
const ODOO_DB = process.env.ODOO_DB ?? "";
const ODOO_USER = process.env.ODOO_USER ?? "";
const ODOO_PASSWORD = process.env.ODOO_PASSWORD ?? "";
const ODOO_TIMEOUT_MS = Math.max(1_000, Number.parseInt(process.env.ODOO_TIMEOUT_MS ?? "15000", 10) || 15_000);

interface JsonRpcResponse<T = unknown> {
  jsonrpc: "2.0";
  id: number | string | null;
  result?: T;
  error?: unknown;
}

export type OdooMethod = "create" | "read" | "write" | "unlink" | "search_read" | "fields_get";

async function jsonRpc<T = unknown>(service: string, method: string, args: unknown[] = [], kwargs: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(`${ODOO_URL.replace(/\/$/, "")}/jsonrpc`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(ODOO_TIMEOUT_MS),
    body: JSON.stringify({
      jsonrpc: "2.0",
      method: "call",
      params: { service, method, args, kwargs },
      id: Math.floor(Math.random() * 1_000_000),
    }),
  });
  if (!res.ok) throw new Error(`Odoo HTTP ${res.status}`);
  const data = (await res.json()) as JsonRpcResponse<T>;
  if (data.error) throw new Error(`Odoo error: ${JSON.stringify(data.error)}`);
  if (data.result === undefined) throw new Error("Réponse Odoo sans résultat");
  return data.result;
}

let cachedUid: number | null = null;

async function login(): Promise<number> {
  if (cachedUid) return cachedUid;
  if (!ODOO_URL || !ODOO_DB || !ODOO_USER || !ODOO_PASSWORD) {
    throw new Error("Variables ODOO_URL, ODOO_DB, ODOO_USER, ODOO_PASSWORD requises");
  }
  const uid = await jsonRpc<number>("common", "login", [ODOO_DB, ODOO_USER, ODOO_PASSWORD]);
  if (typeof uid !== "number" || uid === 0) throw new Error("Authentification Odoo échouée");
  cachedUid = uid;
  return uid;
}

export async function executeKw(model: string, method: OdooMethod, args: unknown[] = [], kwargs: Record<string, unknown> = {}) {
  const uid = await login();
  return jsonRpc("object", "execute_kw", [ODOO_DB, uid, ODOO_PASSWORD, model, method, args, kwargs]);
}

export async function createRecord(model: string, values: Record<string, unknown>) {
  const ids = (await executeKw(model, "create", [values])) as number[] | number;
  return Array.isArray(ids) ? ids[0] : ids;
}

export async function readRecord(model: string, id: number, fields?: string[]) {
  return executeKw(model, "read", [id], fields ? { fields } : {});
}

export async function searchRead(model: string, domain: unknown[] = [], fields: string[] = [], options: { limit?: number; order?: string } = {}) {
  return executeKw(model, "search_read", [domain, fields], { limit: options.limit ?? 80, order: options.order });
}

export async function updateRecord(model: string, id: number, values: Record<string, unknown>) {
  return executeKw(model, "write", [[id], values]);
}

export async function deleteRecord(model: string, id: number) {
  return executeKw(model, "unlink", [[id]]);
}

export async function fieldsGet(model: string) {
  return executeKw(model, "fields_get", [], { attributes: ["string", "type", "required"] });
}

export function isOdooConfigured(): boolean {
  return Boolean(ODOO_URL && ODOO_DB && ODOO_USER && ODOO_PASSWORD);
}
