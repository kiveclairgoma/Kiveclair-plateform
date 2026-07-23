import { createHmac, timingSafeEqual } from "node:crypto";

export function signN8nPayload(rawBody: string, timestamp: string, secret: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

export function verifyN8nSignature(rawBody: string, timestamp: string, supplied: string, secret: string): boolean {
  const normalized = supplied.startsWith("sha256=") ? supplied.slice(7) : supplied;
  if (!/^[a-f0-9]{64}$/i.test(normalized)) return false;
  const expected = signN8nPayload(rawBody, timestamp, secret);
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(normalized, "hex"));
}

export function isFreshTimestamp(timestamp: string, nowSeconds = Date.now() / 1000, maxSkewSeconds = 300): boolean {
  const parsed = Number(timestamp);
  return Number.isFinite(parsed) && Math.abs(nowSeconds - parsed) <= maxSkewSeconds;
}

export function signedN8nHeaders(rawBody: string, secret: string, idempotencyKey: string): Record<string, string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  return {
    "content-type": "application/json",
    "x-kiveclair-timestamp": timestamp,
    "x-kiveclair-signature": `sha256=${signN8nPayload(rawBody, timestamp, secret)}`,
    "idempotency-key": idempotencyKey,
  };
}
