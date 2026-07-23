#!/usr/bin/env node
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

const DEFAULT_CHECKPOINT = resolve("packages/db/.teem-import-checkpoint.json");
const DEFAULT_RESET_LIST = resolve("packages/db/teem-password-reset-required.json");
const SECRET_KEY = /^(password|secret|token|api[_-]?key|authorization|ciphertext|auth[_-]?tag|iv)$|(?:password|secret|token|api[_-]?key|authorization|ciphertext|auth[_-]?tag|iv)$/i;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const TABLES = [
  ["events", "teem_event", mapEvent],
  ["tasks", "teem_task", mapTask],
  ["transactions", "teem_transaction", mapTransaction],
  ["swaps", "teem_swap", mapSwap],
  ["settings", "teem_setting", mapSetting],
  ["vault", "teem_vault_entry", mapVaultEntry],
  ["documents", "teem_document", mapDocument],
  ["signed_documents", "teem_signed_document", mapSignedDocument],
  ["invitations", "teem_invitation", mapInvitation],
  ["propositions", "teem_proposition", mapProposition],
  ["comments", "teem_comment", mapComment],
  ["google_tokens", "teem_google_token", mapGoogleToken],
];

export function parseArgs(argv) {
  const options = {
    apply: false,
    batchSize: 200,
    checkpointPath: DEFAULT_CHECKPOINT,
    resetListPath: DEFAULT_RESET_LIST,
    resume: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") options.apply = true;
    else if (arg === "--batch-size") options.batchSize = positiveInteger(argv[++i], "--batch-size");
    else if (arg === "--resume") {
      options.resume = true;
      if (argv[i + 1] && !argv[i + 1].startsWith("--")) options.checkpointPath = argv[++i];
    } else if (arg === "--checkpoint") options.checkpointPath = requiredArg(argv[++i], "--checkpoint");
    else if (arg === "--reset-list") options.resetListPath = requiredArg(argv[++i], "--reset-list");
    else if (arg === "--help" || arg === "-h") options.help = true;
    else throw new Error(`Argument inconnu: ${arg}`);
  }
  return options;
}

function requiredArg(value, flag) {
  if (!value || value.startsWith("--")) throw new Error(`${flag} exige une valeur`);
  return value;
}

function positiveInteger(value, flag) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < 1 || number > 5000) throw new Error(`${flag} doit être un entier entre 1 et 5000`);
  return number;
}

export function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, SECRET_KEY.test(key) ? "[REDACTED]" : redact(child)]));
}

export function extractAeadEnvelope(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label}: enveloppe AEAD requise; les formats legacy/plaintext sont interdits`);
  }
  const ciphertext = nonEmpty(value.ciphertext, `${label}.ciphertext`);
  const iv = nonEmpty(value.iv, `${label}.iv`);
  const authTag = nonEmpty(value.authTag ?? value.auth_tag, `${label}.authTag`);
  return { ciphertext, iv, authTag };
}

function envelopeFromColumns(row, prefix, legacyColumn, label, optional = false) {
  const objectValue = row[`${prefix}_envelope`];
  const values = objectValue ?? {
    ciphertext: row[`${prefix}_ciphertext`],
    iv: row[`${prefix}_iv`],
    authTag: row[`${prefix}_auth_tag`],
  };
  const absent = Object.values(values).every((value) => value === null || value === undefined || value === "");
  if (optional && absent && !row[legacyColumn]) return null;
  if (row[legacyColumn] && absent) return extractAeadEnvelope(row[legacyColumn], label);
  return extractAeadEnvelope(values, label);
}

function nonEmpty(value, label) {
  if (typeof value !== "string" || value.trim() === "") throw new Error(`${label} est requis`);
  return value;
}

function requiredUuid(value, label) {
  if (typeof value !== "string" || !UUID_RE.test(value)) throw new Error(`${label} doit être un UUID`);
  return value;
}

function requiredTimestamp(value, label) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.valueOf())) throw new Error(`${label} doit être une date valide`);
  return date.toISOString();
}

function nullableUuid(value, label) {
  return value == null || value === "" ? null : requiredUuid(value, label);
}

function normalizeEmail(value) {
  const email = nonEmpty(value, "email").trim().toLowerCase();
  if (!email.includes("@")) throw new Error("email invalide");
  return email;
}

function legacyPlatformAccess() {
  // Les rôles Supabase sont des attributs métier historiques, jamais des
  // autorisations plateforme. Toute élévation passe par le CRM Kiveclair.
  return { role: "membre", statut: "pending" };
}

export function mapProfile(profile = {}, authUser = {}) {
  const id = requiredUuid(profile.id ?? authUser.id, "profile.id");
  const metadata = authUser.user_metadata ?? {};
  const email = normalizeEmail(profile.email ?? authUser.email);
  const name = nonEmpty(profile.name ?? metadata.name ?? metadata.full_name ?? email.split("@")[0], "profile.name");
  const legacyRole = nonEmpty(profile.role ?? metadata.role ?? "inconnu", "profile.role");
  const createdAt = requiredTimestamp(profile.created_at ?? authUser.created_at, "profile.created_at");
  const access = legacyPlatformAccess(legacyRole);
  return {
    membre: {
      nom: name,
      email,
      role: access.role,
      date_adhesion: createdAt,
      statut: access.statut,
    },
    account: {
      email,
      passwordHash: `!teem-reset-required:${id}`,
      created_at: createdAt,
    },
    identity: {
      id,
      email,
      legacy_role: legacyRole,
      name,
      initials: nonEmpty(profile.initials ?? metadata.initials ?? name.split(/\s+/).map((part) => part[0]).join("").slice(0, 4), "profile.initials"),
      title: nonEmpty(profile.title ?? metadata.title ?? "Membre Teem", "profile.title"),
      created_at: createdAt,
    },
    reset: { legacyUserId: id, email, reason: "password_reset_required" },
  };
}

export function mapVaultEntry(row) {
  const secret = envelopeFromColumns(row, "password", "password", "vault.password");
  return {
    id: requiredUuid(row.id, "vault.id"),
    name: nonEmpty(row.name, "vault.name"),
    username: nonEmpty(row.username, "vault.username"),
    type: nonEmpty(row.type, "vault.type"),
    access_roles: Array.isArray(row.access_roles) ? row.access_roles.map(String) : (() => { throw new Error("vault.access_roles doit être un tableau"); })(),
    ciphertext: secret.ciphertext,
    iv: secret.iv,
    auth_tag: secret.authTag,
    created_at: requiredTimestamp(row.created_at, "vault.created_at"),
  };
}

export function mapGoogleToken(row) {
  const access = envelopeFromColumns(row, "access_token", "access_token", "google_tokens.access_token");
  const refresh = envelopeFromColumns(row, "refresh_token", "refresh_token", "google_tokens.refresh_token", true);
  const expiry = Number(row.expiry_date);
  if (!Number.isSafeInteger(expiry)) throw new Error("google_tokens.expiry_date doit être un entier sûr");
  return {
    id: requiredUuid(row.id, "google_tokens.id"),
    user_id: requiredUuid(row.user_id, "google_tokens.user_id"),
    access_token_ciphertext: access.ciphertext,
    access_token_iv: access.iv,
    access_token_auth_tag: access.authTag,
    refresh_token_ciphertext: refresh?.ciphertext ?? null,
    refresh_token_iv: refresh?.iv ?? null,
    refresh_token_auth_tag: refresh?.authTag ?? null,
    expiry_date: expiry,
    created_at: requiredTimestamp(row.created_at, "google_tokens.created_at"),
  };
}

function baseCreated(row, table) {
  return { id: requiredUuid(row.id, `${table}.id`), created_at: requiredTimestamp(row.created_at, `${table}.created_at`) };
}
function mapEvent(row) { return { ...baseCreated(row, "events"), date_str: nonEmpty(row.date_str, "events.date_str"), pole: nonEmpty(row.pole, "events.pole"), sujet: row.sujet ?? null, intervenant: row.intervenant ?? null, lieu: row.lieu ?? null, statut: row.statut ?? "tbd", month_key: row.month_key ?? null, created_by: nullableUuid(row.created_by, "events.created_by") }; }
function mapTask(row) { return { ...baseCreated(row, "tasks"), titre: nonEmpty(row.titre, "tasks.titre"), detail: row.detail ?? null, responsable: row.responsable ?? null, deadline: row.deadline ?? null, urgent: Boolean(row.urgent), statut: row.statut ?? "todo", created_by: nullableUuid(row.created_by, "tasks.created_by") }; }
function mapTransaction(row) { return { ...baseCreated(row, "transactions"), date_str: nonEmpty(row.date_str, "transactions.date_str"), description: nonEmpty(row.description, "transactions.description"), montant: nonEmpty(String(row.montant ?? ""), "transactions.montant"), type: nonEmpty(row.type, "transactions.type"), categorie: row.categorie ?? null, par: nonEmpty(row.par, "transactions.par"), created_by: nullableUuid(row.created_by, "transactions.created_by") }; }
function mapSwap(row) { return { ...baseCreated(row, "swaps"), date_str: nonEmpty(row.date_str, "swaps.date_str"), btc_amount: nonEmpty(String(row.btc_amount ?? ""), "swaps.btc_amount"), usdt_amount: nonEmpty(String(row.usdt_amount ?? ""), "swaps.usdt_amount"), par: nonEmpty(row.par, "swaps.par"), created_by: nullableUuid(row.created_by, "swaps.created_by") }; }
function mapSetting(row) { return { id: requiredUuid(row.id, "settings.id"), key: nonEmpty(row.key, "settings.key"), value: nonEmpty(row.value, "settings.value"), updated_at: requiredTimestamp(row.updated_at, "settings.updated_at") }; }
function mapDocument(row) { return { ...baseCreated(row, "documents"), title: nonEmpty(row.title, "documents.title"), category: row.category ?? "Autre", file_path: nonEmpty(row.file_path, "documents.file_path"), file_name: nonEmpty(row.file_name, "documents.file_name"), visible_to: Array.isArray(row.visible_to) ? row.visible_to.map(String) : ["all"], uploaded_by: nullableUuid(row.uploaded_by, "documents.uploaded_by") }; }
function mapSignedDocument(row) { return { ...baseCreated(row, "signed_documents"), title: nonEmpty(row.title, "signed_documents.title"), file_path: nonEmpty(row.file_path, "signed_documents.file_path"), created_by: nullableUuid(row.created_by, "signed_documents.created_by") }; }
function mapInvitation(row) { return { ...baseCreated(row, "invitations"), email: normalizeEmail(row.email), role: nonEmpty(row.role, "invitations.role"), title: nonEmpty(row.title, "invitations.title") }; }
function mapProposition(row) { return { ...baseCreated(row, "propositions"), titre: nonEmpty(row.titre, "propositions.titre"), description: nonEmpty(row.description, "propositions.description"), statut: row.statut ?? "en attente", created_by: nullableUuid(row.created_by, "propositions.created_by") }; }
function mapComment(row) { return { ...baseCreated(row, "comments"), entity_type: nonEmpty(row.entity_type, "comments.entity_type"), entity_id: requiredUuid(row.entity_id, "comments.entity_id"), content: nonEmpty(row.content, "comments.content"), created_by: nullableUuid(row.created_by, "comments.created_by") }; }

function createSourceClient(url, serviceRoleKey, fetchImpl) {
  const root = url.replace(/\/$/, "");
  const headers = { apikey: serviceRoleKey, authorization: `Bearer ${serviceRoleKey}` };
  return {
    async rows(table, offset, limit) {
      const response = await fetchImpl(`${root}/rest/v1/${table}?select=*&order=id.asc&offset=${offset}&limit=${limit}`, {
        headers: { ...headers, prefer: "count=exact" },
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) throw new Error(`Supabase ${table}: HTTP ${response.status}`);
      const rows = await response.json();
      const range = response.headers.get("content-range");
      const total = range?.split("/")[1] === "*" ? null : Number(range?.split("/")[1]);
      return { rows, total: Number.isFinite(total) ? total : null };
    },
    async tableExists(table) {
      const response = await fetchImpl(`${root}/rest/v1/${table}?select=id&limit=0`, {
        headers,
        signal: AbortSignal.timeout(10_000),
      });
      return response.ok;
    },
    async authUsers() {
      const users = [];
      for (let page = 1; ; page += 1) {
        const response = await fetchImpl(`${root}/auth/v1/admin/users?page=${page}&per_page=1000`, {
          headers,
          signal: AbortSignal.timeout(30_000),
        });
        if (!response.ok) throw new Error(`Supabase auth.users: HTTP ${response.status}`);
        const payload = await response.json();
        const batch = Array.isArray(payload) ? payload : payload.users ?? [];
        users.push(...batch);
        if (batch.length < 1000) return users;
      }
    },
  };
}

async function loadCheckpoint(path, resume) {
  if (!resume) return { version: 1, tables: {} };
  try {
    const parsed = JSON.parse(await readFile(path, "utf8"));
    if (parsed.version !== 1 || typeof parsed.tables !== "object") throw new Error("format incompatible");
    return parsed;
  } catch (error) {
    if (error?.code === "ENOENT") return { version: 1, tables: {} };
    throw new Error(`Checkpoint invalide: ${error.message}`);
  }
}

async function saveJsonAtomic(path, value) {
  await mkdir(dirname(resolve(path)), { recursive: true });
  const temporary = `${path}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  await rename(temporary, path);
}

async function upsertRows(sql, table, rows) {
  if (!rows.length) return;
  const columns = Object.keys(rows[0]);
  const placeholders = rows.map((_, rowIndex) => `(${columns.map((__, columnIndex) => `$${rowIndex * columns.length + columnIndex + 1}`).join(",")})`).join(",");
  const quoted = columns.map((column) => `"${column}"`).join(",");
  const updates = columns.filter((column) => column !== "id").map((column) => `"${column}"=EXCLUDED."${column}"`).join(",");
  const values = rows.flatMap((row) => columns.map((column) => row[column]));
  await sql.unsafe(`INSERT INTO "${table}" (${quoted}) VALUES ${placeholders} ON CONFLICT ("id") DO UPDATE SET ${updates}`, values);
}

async function upsertProfile(sql, mapped) {
  return sql.begin(async (tx) => {
    const [member] = await tx`
      INSERT INTO membre (nom, email, role, date_adhesion, statut)
      VALUES (${mapped.membre.nom}, ${mapped.membre.email}, ${mapped.membre.role}, ${mapped.membre.date_adhesion}, ${mapped.membre.statut})
      ON CONFLICT (email) DO UPDATE SET nom = EXCLUDED.nom
      RETURNING id`;
    await tx`
      INSERT INTO account (membre_id, email, password_hash, created_at)
      VALUES (${member.id}, ${mapped.account.email}, ${mapped.account.passwordHash}, ${mapped.account.created_at})
      ON CONFLICT (email) DO UPDATE SET membre_id = EXCLUDED.membre_id`;
    await tx`
      INSERT INTO teem_legacy_identity (id, membre_id, email, legacy_role, name, initials, title, created_at)
      VALUES (${mapped.identity.id}, ${member.id}, ${mapped.identity.email}, ${mapped.identity.legacy_role}, ${mapped.identity.name}, ${mapped.identity.initials}, ${mapped.identity.title}, ${mapped.identity.created_at})
      ON CONFLICT (id) DO UPDATE SET membre_id = EXCLUDED.membre_id, email = EXCLUDED.email, legacy_role = EXCLUDED.legacy_role, name = EXCLUDED.name, initials = EXCLUDED.initials, title = EXCLUDED.title`;
  });
}

async function validateIds(sql, table, ids) {
  if (!ids.length) return 0;
  const result = await sql.unsafe(`SELECT count(*)::int AS count FROM "${table}" WHERE id = ANY($1::uuid[])`, [ids]);
  return result[0].count;
}

export async function runImport(options, dependencies = {}) {
  const env = dependencies.env ?? process.env;
  const logger = dependencies.logger ?? console;
  const fetchImpl = dependencies.fetch ?? globalThis.fetch;
  const sourceUrl = nonEmpty(env.TEEM_SUPABASE_URL, "TEEM_SUPABASE_URL");
  const sourceKey = nonEmpty(env.TEEM_SUPABASE_SERVICE_ROLE_KEY, "TEEM_SUPABASE_SERVICE_ROLE_KEY");
  const source = createSourceClient(sourceUrl, sourceKey, fetchImpl);
  const checkpoint = await loadCheckpoint(options.checkpointPath, options.resume);
  const summary = { mode: options.apply ? "apply" : "dry-run", tables: {}, resetRequired: 0, errors: [] };
  let sql = dependencies.sql;
  if (options.apply && !sql) {
    const databaseUrl = nonEmpty(env.DATABASE_URL, "DATABASE_URL");
    const postgres = require("/app/node_modules/.pnpm/postgres@3.4.9/node_modules/postgres/cjs/src/index.js");
    sql = postgres(databaseUrl, { max: 1, prepare: false });
  }

  const authUsers = await source.authUsers();
  const authById = new Map(authUsers.map((user) => [user.id, user]));
  const resetList = [];

  try {
    let offset = checkpoint.tables.profiles?.offset ?? 0;
    const profileStats = { source: 0, valid: 0, skipped: 0, upserted: 0, validated: 0 };
    const seen = new Set();
    if (offset > 0) {
      for (let previousOffset = 0; previousOffset < offset;) {
        const previous = await source.rows("profiles", previousOffset, Math.min(options.batchSize, offset - previousOffset));
        for (const profile of previous.rows) {
          seen.add(profile.id);
          try { resetList.push(mapProfile(profile, authById.get(profile.id)).reset); }
          catch (error) { summary.errors.push({ table: "profiles", id: profile.id ?? null, error: `reset list: ${error.message}` }); }
        }
        if (!previous.rows.length) break;
        previousOffset += previous.rows.length;
      }
    }
    while (true) {
      const { rows, total } = await source.rows("profiles", offset, options.batchSize);
      if (total != null) profileStats.source = total;
      for (const profile of rows) {
        seen.add(profile.id);
        try {
          const mapped = mapProfile(profile, authById.get(profile.id));
          profileStats.valid += 1;
          resetList.push(mapped.reset);
          if (options.apply) { await upsertProfile(sql, mapped); profileStats.upserted += 1; }
        } catch (error) {
          profileStats.skipped += 1;
          summary.errors.push({ table: "profiles", id: profile.id ?? null, error: error.message });
        }
      }
      offset += rows.length;
      if (options.apply) { checkpoint.tables.profiles = { offset, done: rows.length < options.batchSize }; await saveJsonAtomic(options.checkpointPath, checkpoint); }
      if (rows.length < options.batchSize) break;
    }
    for (const user of authUsers.filter((user) => !seen.has(user.id))) {
      try {
        const mapped = mapProfile({}, user);
        profileStats.source += 1; profileStats.valid += 1; resetList.push(mapped.reset);
        if (options.apply) { await upsertProfile(sql, mapped); profileStats.upserted += 1; }
      } catch (error) {
        profileStats.skipped += 1;
        summary.errors.push({ table: "auth.users", id: user.id ?? null, error: error.message });
      }
    }
    if (options.apply) profileStats.validated = Number((await sql`SELECT count(*)::int AS count FROM teem_legacy_identity`)[0].count);
    summary.tables.profiles = profileStats;

    for (const [sourceTable, targetTable, mapper] of TABLES) {
      if (!(await source.tableExists(sourceTable))) {
        console.log(`[SKIP] ${sourceTable} → ${targetTable} : table source introuvable`);
        continue;
      }
      let tableOffset = checkpoint.tables[sourceTable]?.offset ?? 0;
      const stats = { source: 0, valid: 0, skipped: 0, upserted: 0, validated: 0 };
      while (true) {
        const { rows, total } = await source.rows(sourceTable, tableOffset, options.batchSize);
        if (total != null) stats.source = total;
        const mappedRows = [];
        for (const row of rows) {
          try { mappedRows.push(mapper(row)); stats.valid += 1; }
          catch (error) { stats.skipped += 1; summary.errors.push({ table: sourceTable, id: row.id ?? null, error: error.message }); }
        }
        if (options.apply && mappedRows.length) {
          await upsertRows(sql, targetTable, mappedRows);
          stats.upserted += mappedRows.length;
          stats.validated += await validateIds(sql, targetTable, mappedRows.map((row) => row.id));
        }
        tableOffset += rows.length;
        if (options.apply) { checkpoint.tables[sourceTable] = { offset: tableOffset, done: rows.length < options.batchSize }; await saveJsonAtomic(options.checkpointPath, checkpoint); }
        if (rows.length < options.batchSize) break;
      }
      summary.tables[sourceTable] = stats;
    }

    summary.resetRequired = resetList.length;
    if (options.apply) await saveJsonAtomic(options.resetListPath, resetList);
    logger.log(JSON.stringify(redact(summary), null, 2));
    return summary;
  } finally {
    if (options.apply && sql && !dependencies.sql) await sql.end({ timeout: 5 });
  }
}

function printHelp() {
  console.log(`Import Teem Supabase -> PostgreSQL\n\nUsage: node packages/db/scripts/import-from-supabase.mjs [options]\n\nSans --apply, le script est toujours en dry-run.\n  --apply                 écrit par upserts idempotents (aucun DELETE)\n  --batch-size N          taille de lot (défaut: 200)\n  --resume [fichier]      reprend depuis le checkpoint\n  --checkpoint fichier    chemin du checkpoint\n  --reset-list fichier    liste des comptes à réinitialiser\n\nVariables: TEEM_SUPABASE_URL, TEEM_SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL (apply seulement)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) printHelp();
    else await runImport(options);
  } catch (error) {
    console.error(JSON.stringify(redact({ ok: false, error: error.message })));
    process.exitCode = 1;
  }
}
