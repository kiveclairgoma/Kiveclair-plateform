import test from "node:test";
import assert from "node:assert/strict";
import { getTableColumns, getTableName } from "drizzle-orm";

import {
  teemLegacyIdentity,
  teemEvent,
  teemTask,
  teemTransaction,
  teemSwap,
  teemSetting,
  teemVaultEntry,
  teemDocument,
  teemSignedDocument,
  teemInvitation,
  teemProposition,
  teemComment,
  teemGoogleToken,
} from "../src/schema_teem.ts";
import {
  extractAeadEnvelope,
  mapGoogleToken,
  mapProfile,
  mapVaultEntry,
  parseArgs,
  redact,
  runImport,
} from "../scripts/import-from-supabase.mjs";

const TABLES = {
  teemLegacyIdentity,
  teemEvent,
  teemTask,
  teemTransaction,
  teemSwap,
  teemSetting,
  teemVaultEntry,
  teemDocument,
  teemSignedDocument,
  teemInvitation,
  teemProposition,
  teemComment,
  teemGoogleToken,
};

test("le schéma Teem expose exactement les 13 tables additives attendues", () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(TABLES).map(([key, table]) => [key, getTableName(table)])),
    {
      teemLegacyIdentity: "teem_legacy_identity",
      teemEvent: "teem_event",
      teemTask: "teem_task",
      teemTransaction: "teem_transaction",
      teemSwap: "teem_swap",
      teemSetting: "teem_setting",
      teemVaultEntry: "teem_vault_entry",
      teemDocument: "teem_document",
      teemSignedDocument: "teem_signed_document",
      teemInvitation: "teem_invitation",
      teemProposition: "teem_proposition",
      teemComment: "teem_comment",
      teemGoogleToken: "teem_google_token",
    },
  );
});

test("les identifiants historiques restent des UUID et les secrets n'ont aucune colonne plaintext", () => {
  for (const table of Object.values(TABLES)) {
    const columns = getTableColumns(table);
    assert.equal(columns.id?.dataType, "string", `${getTableName(table)}.id doit préserver le UUID`);
  }

  const vaultColumns = Object.keys(getTableColumns(teemVaultEntry));
  assert.ok(vaultColumns.includes("ciphertext"));
  assert.ok(vaultColumns.includes("iv"));
  assert.ok(vaultColumns.includes("authTag"));
  assert.ok(!vaultColumns.includes("password"));

  const googleColumns = Object.keys(getTableColumns(teemGoogleToken));
  assert.ok(googleColumns.includes("accessTokenCiphertext"));
  assert.ok(googleColumns.includes("accessTokenIv"));
  assert.ok(googleColumns.includes("accessTokenAuthTag"));
  assert.ok(!googleColumns.includes("accessToken"));
  assert.ok(!googleColumns.includes("refreshToken"));
});

test("l'import est dry-run par défaut et --apply doit être explicite", () => {
  assert.equal(parseArgs([]).apply, false);
  assert.equal(parseArgs(["--apply"]).apply, true);
  assert.equal(parseArgs(["--batch-size", "25", "--resume", "checkpoint.json"]).batchSize, 25);
  assert.equal(parseArgs(["--resume", "checkpoint.json"]).checkpointPath, "checkpoint.json");
});

test("les enveloppes AEAD exigent ciphertext, iv et authTag sans repli legacy", () => {
  assert.deepEqual(
    extractAeadEnvelope({ ciphertext: "cipher", iv: "nonce", authTag: "tag" }, "secret"),
    { ciphertext: "cipher", iv: "nonce", authTag: "tag" },
  );
  assert.throws(() => extractAeadEnvelope("nonce:cipher", "secret"), /AEAD/);
  assert.throws(() => extractAeadEnvelope({ ciphertext: "cipher", iv: "nonce" }, "secret"), /authTag/);
});

test("le mapping profil prépare membre, account à réinitialiser et identité UUID sans promotion plateforme", () => {
  const mapped = mapProfile(
    {
      id: "11111111-1111-4111-8111-111111111111",
      email: " USER@Example.org ",
      name: "Alice",
      role: "programme",
      initials: "AL",
      title: "Programme",
      created_at: "2024-01-02T03:04:05Z",
    },
    { id: "11111111-1111-4111-8111-111111111111", email: "user@example.org" },
  );

  assert.equal(mapped.membre.email, "user@example.org");
  assert.equal(mapped.membre.role, "membre");
  assert.equal(mapped.membre.statut, "pending");
  assert.equal(mapped.identity.id, "11111111-1111-4111-8111-111111111111");
  assert.match(mapped.account.passwordHash, /^!teem-reset-required:/);
  assert.deepEqual(mapped.reset, {
    legacyUserId: "11111111-1111-4111-8111-111111111111",
    email: "user@example.org",
    reason: "password_reset_required",
  });
});

test("aucun rôle Supabase nominatif ne confère admin ou hq", () => {
  for (const [index, role] of ["fenelon", "mosengo", "stewart", "evan", "gloire"].entries()) {
    const mapped = mapProfile({
      id: `33333333-3333-4333-8${String(index).padStart(3, "0")}-333333333333`,
      email: `${role}@example.org`,
      name: role,
      role,
      created_at: "2024-01-02T03:04:05Z",
    });
    assert.equal(mapped.membre.role, "membre");
    assert.equal(mapped.membre.statut, "pending");
  }
});

test("un rôle Supabase inconnu reste membre en attente", () => {
  const mapped = mapProfile({
    id: "22222222-2222-4222-8222-222222222222",
    email: "unknown@example.org",
    name: "Unknown",
    role: "inconnu",
    created_at: "2024-01-02T03:04:05Z",
  });
  assert.equal(mapped.membre.role, "membre");
  assert.equal(mapped.membre.statut, "pending");
});

test("vault et Google tokens refusent les anciens secrets sans authTag", () => {
  assert.throws(
    () => mapVaultEntry({ id: "1", password: "plaintext", name: "x", username: "u", type: "Email", access_roles: [] }),
    /AEAD/,
  );
  assert.throws(
    () => mapGoogleToken({ id: "1", user_id: "u", access_token: "nonce:cipher", expiry_date: 1 }),
    /AEAD/,
  );
});

test("la journalisation masque tokens, mots de passe et clés sans masquer les compteurs", () => {
  assert.deepEqual(
    redact({ email: "a@example.org", password: "secret", access_token: "token", nested: { apiKey: "key", ok: 1 }, tables: { google_tokens: { valid: 2 } } }),
    { email: "a@example.org", password: "[REDACTED]", access_token: "[REDACTED]", nested: { apiKey: "[REDACTED]", ok: 1 }, tables: { google_tokens: { valid: 2 } } },
  );
});

test("le dry-run parcourt PostgREST et auth.users sans ouvrir la cible", async () => {
  const urls = [];
  const summary = await runImport(parseArgs([]), {
    env: {
      TEEM_SUPABASE_URL: "https://example.supabase.co",
      TEEM_SUPABASE_SERVICE_ROLE_KEY: "test-only-key",
    },
    fetch: async (url) => {
      urls.push(String(url));
      if (String(url).includes("/auth/v1/admin/users")) return Response.json({ users: [] });
      return Response.json([], { headers: { "content-range": "*/0" } });
    },
    sql: new Proxy({}, { get() { throw new Error("la cible ne doit pas être ouverte en dry-run"); } }),
    logger: { log() {} },
  });

  assert.equal(summary.mode, "dry-run");
  assert.equal(summary.tables.profiles.source, 0);
  assert.equal(Object.keys(summary.tables).length, 13);
  assert.ok(urls.some((url) => url.includes("/rest/v1/google_tokens")));
});
