import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Chiffrement/déchiffrement AES-256-GCM pour les tokens Google OAuth.
 * Réutilise VAULT_ENCRYPTION_KEY (même clé que le coffre-fort Teem).
 */

function getKey(): Buffer {
  const encoded = process.env.VAULT_ENCRYPTION_KEY?.trim();
  if (!encoded) throw new Error("VAULT_ENCRYPTION_KEY manquante — chiffrement Google impossible");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4 !== 0) {
    throw new Error("VAULT_ENCRYPTION_KEY doit être en base64 canonique");
  }
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("VAULT_ENCRYPTION_KEY doit contenir exactement 32 octets");
  return key;
}

export interface GoogleTokenCiphertext {
  ciphertext: string;
  iv: string;
  authTag: string;
}

export function encryptGoogleTokens(payload: string): GoogleTokenCiphertext {
  const key = getKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]);
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

export function decryptGoogleTokens(value: GoogleTokenCiphertext): string {
  const key = getKey();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(value.iv, "base64"));
  decipher.setAuthTag(Buffer.from(value.authTag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
