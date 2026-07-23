import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";

export interface VaultCiphertext {
  ciphertext: string;
  iv: string;
  authTag: string;
}

function canonicalBase64(value: string): boolean {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value) || value.length % 4 !== 0) return false;
  try {
    return Buffer.from(value, "base64").toString("base64") === value;
  } catch {
    return false;
  }
}

function configuredVaultKey(): string {
  const environmentKey = process.env.VAULT_ENCRYPTION_KEY?.trim();
  if (environmentKey) return environmentKey;
  const keyFile = process.env.VAULT_ENCRYPTION_KEY_FILE?.trim();
  if (!keyFile) return "";
  try {
    return readFileSync(keyFile, "utf8").trim();
  } catch {
    throw new Error("Fichier de clé du coffre inaccessible");
  }
}

export function parseVaultKey(encoded = configuredVaultKey()): Buffer {
  if (!canonicalBase64(encoded)) throw new Error("VAULT_ENCRYPTION_KEY doit être en base64 canonique");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("VAULT_ENCRYPTION_KEY doit contenir exactement 32 octets");
  return key;
}

export function encryptVaultSecret(secret: string, encodedKey?: string): VaultCiphertext {
  if (!secret || Buffer.byteLength(secret, "utf8") > 4096) throw new Error("Secret de coffre invalide");
  const key = parseVaultKey(encodedKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptVaultSecret(value: VaultCiphertext, encodedKey?: string): string {
  const key = parseVaultKey(encodedKey);
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(value.iv, "base64"));
  decipher.setAuthTag(Buffer.from(value.authTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
