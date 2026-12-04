/**
 * Client JSON-RPC minimal pour Odoo Community headless.
 * Cible : remplacer progressivement les tables Teem par les modèles Odoo natifs
 * (project.task, event.event, etc.) tout en gardant Astro en UI.
 */

const ODOO_URL = process.env.ODOO_URL ?? "";
const ODOO_DB = process.env.ODOO_DB ?? "";
const ODOO_USER = process.env.ODOO_USER ?? "";
const ODOO_PASSWORD = process.env.ODOO_PASSWORD ?? "";
const ODOO_RUNTIME_CAPABILITY = process.env.ODOO_RUNTIME_CAPABILITY ?? "";
const ODOO_TIMEOUT_MS = Math.max(1_000, Number.parseInt(process.env.ODOO_TIMEOUT_MS ?? "15000", 10) || 15_000);

interface JsonRpcResponse<T = unknown> {
  jsonrpc: "2.0";
  id: number | string | null;
  result?: T;
  error?: unknown;
}

/** Erreur limitée aux indisponibilités de transport/configuration.
 * Les erreurs métier ou d'intégrité Odoo restent des Error ordinaires afin
 * que le sélecteur de source ne les transforme jamais en fallback silencieux.
 */
export class OdooUnavailableError extends Error {
  override name = "OdooUnavailableError";
}

export type OdooMethod = "read" | "search_read" | "fields_get" | "create_runtime_linked" | "update_runtime_linked" | "validate_runtime_link" | "validate_historical_archive";
const RUNTIME_METHODS = new Set<OdooMethod>(["create_runtime_linked", "update_runtime_linked", "validate_runtime_link", "validate_historical_archive"]);

async function jsonRpc<T = unknown>(service: string, method: string, args: unknown[] = [], kwargs: Record<string, unknown> = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${ODOO_URL.replace(/\/$/, "")}/jsonrpc`, {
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
  } catch (error) {
    throw new OdooUnavailableError("Odoo indisponible", { cause: error });
  }
  if (!res.ok) throw new OdooUnavailableError(`Odoo HTTP ${res.status}`);
  let data: JsonRpcResponse<T>;
  try {
    data = (await res.json()) as JsonRpcResponse<T>;
  } catch (error) {
    throw new OdooUnavailableError("Réponse JSON Odoo invalide", { cause: error });
  }
  if (data.error) {
    const rpcError = data.error as { message?: unknown; data?: { message?: unknown; name?: unknown } };
    const detail = typeof rpcError.data?.message === "string" && rpcError.data.message
      ? rpcError.data.message
      : typeof rpcError.message === "string" && rpcError.message
        ? rpcError.message
        : "Erreur Odoo sans message";
    const error = new Error(detail.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 300));
    error.name = typeof rpcError.data?.name === "string" && rpcError.data.name ? rpcError.data.name.slice(0, 80) : "OdooRpcError";
    throw error;
  }
  if (data.result === undefined) throw new Error("Réponse Odoo sans résultat");
  return data.result;
}

let cachedUid: number | null = null;

async function login(): Promise<number> {
  if (cachedUid) return cachedUid;
  if (!ODOO_URL || !ODOO_DB || !ODOO_USER || !ODOO_PASSWORD) {
    throw new OdooUnavailableError("Variables ODOO_URL, ODOO_DB, ODOO_USER, ODOO_PASSWORD requises");
  }
  const uid = await jsonRpc<number>("common", "login", [ODOO_DB, ODOO_USER, ODOO_PASSWORD]);
  if (typeof uid !== "number" || uid === 0) throw new Error("Authentification Odoo échouée");
  cachedUid = uid;
  return uid;
}

export async function executeKw(model: string, method: OdooMethod, args: unknown[] = [], kwargs: Record<string, unknown> = {}) {
  const uid = await login();
  const runtimeArgs = RUNTIME_METHODS.has(method)
    ? [...args, ODOO_RUNTIME_CAPABILITY]
    : args;
  return jsonRpc("object", "execute_kw", [ODOO_DB, uid, ODOO_PASSWORD, model, method, runtimeArgs, kwargs]);
}

export async function readRecord(model: string, id: number, fields?: string[]) {
  return executeKw(model, "read", [id], fields ? { fields } : {});
}

export async function searchRead(model: string, domain: unknown[] = [], fields: string[] = [], options: { limit?: number; order?: string } = {}) {
  return executeKw(model, "search_read", [domain, fields], { limit: options.limit ?? 80, order: options.order });
}

export async function fieldsGet(model: string) {
  return executeKw(model, "fields_get", [], { attributes: ["string", "type", "required"] });
}

export function isOdooConfigured(): boolean {
  return Boolean(ODOO_URL && ODOO_DB && ODOO_USER && ODOO_PASSWORD && ODOO_RUNTIME_CAPABILITY);
}
