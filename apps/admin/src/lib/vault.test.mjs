import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { decryptVaultSecret, encryptVaultSecret, parseVaultKey } from "./vault.ts";

const key = Buffer.alloc(32, 7).toString("base64");

test("la clé du coffre doit être un base64 canonique de 32 octets", () => {
  assert.equal(parseVaultKey(key).length, 32);
  assert.throws(() => parseVaultKey(Buffer.alloc(31).toString("base64")), /32 octets/);
  assert.throws(() => parseVaultKey("pas-du-base64"), /base64/);
});

test("la clé du coffre peut être lue depuis un fichier monté en lecture seule", () => {
  const directory = mkdtempSync(join(tmpdir(), "kiveclair-vault-"));
  const keyFile = join(directory, "vault.key");
  const previousKey = process.env.VAULT_ENCRYPTION_KEY;
  const previousFile = process.env.VAULT_ENCRYPTION_KEY_FILE;
  writeFileSync(keyFile, key, { mode: 0o400 });
  delete process.env.VAULT_ENCRYPTION_KEY;
  process.env.VAULT_ENCRYPTION_KEY_FILE = keyFile;
  try {
    assert.equal(parseVaultKey().length, 32);
  } finally {
    if (previousKey === undefined) delete process.env.VAULT_ENCRYPTION_KEY;
    else process.env.VAULT_ENCRYPTION_KEY = previousKey;
    if (previousFile === undefined) delete process.env.VAULT_ENCRYPTION_KEY_FILE;
    else process.env.VAULT_ENCRYPTION_KEY_FILE = previousFile;
    rmSync(directory, { recursive: true, force: true });
  }
});

test("AES-256-GCM chiffre sans conserver le secret en clair", () => {
  const encrypted = encryptVaultSecret("mot-de-passe-très-secret", key);
  assert.deepEqual(Object.keys(encrypted).sort(), ["authTag", "ciphertext", "iv"]);
  assert.equal(JSON.stringify(encrypted).includes("mot-de-passe"), false);
  assert.equal(decryptVaultSecret(encrypted, key), "mot-de-passe-très-secret");
});

test("une altération du ciphertext est détectée", () => {
  const encrypted = encryptVaultSecret("secret", key);
  const changed = { ...encrypted, ciphertext: `${encrypted.ciphertext.slice(0, -2)}AA` };
  assert.throws(() => decryptVaultSecret(changed, key));
});
