import test from "node:test";
import assert from "node:assert/strict";
import { isFreshTimestamp, signN8nPayload, verifyN8nSignature } from "./n8n-auth.ts";

test("la signature n8n couvre timestamp et corps exact", () => {
  const body = JSON.stringify({ eventType: "agent.chat.requested", runId: 42 });
  const signature = signN8nPayload(body, "1700000000", "secret-test");
  assert.equal(verifyN8nSignature(body, "1700000000", `sha256=${signature}`, "secret-test"), true);
  assert.equal(verifyN8nSignature(`${body} `, "1700000000", signature, "secret-test"), false);
});

test("les signatures malformées sont rejetées sans exception", () => {
  assert.equal(verifyN8nSignature("{}", "1", "non-hex", "secret-test"), false);
});

test("la fraîcheur du timestamp est bornée", () => {
  assert.equal(isFreshTimestamp("1000", 1100, 300), true);
  assert.equal(isFreshTimestamp("1000", 1401, 300), false);
  assert.equal(isFreshTimestamp("NaN", 1000, 300), false);
});
