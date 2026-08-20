import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("./odoo-teem.ts", import.meta.url), "utf8");

test("historical hashes are validated by capability-protected Odoo methods", () => {
  assert.doesNotMatch(source, /historicalPayloadSha/);
  assert.match(source, /Historical hashes are therefore verified authoritatively by Odoo/);
  assert.match(source, /validate_historical_archive", \[table, sourceId, RUNTIME_CAPABILITY\]/);
  assert.match(source, /validate_runtime_link", \[table, sourceId, RUNTIME_CAPABILITY\]/);
});

test("runtime archives retain a local canonical hash check", () => {
  assert.match(source, /!historical && asString\(record\.payload_sha256\) !== runtimePayloadSha\(payload\)/);
  assert.match(source, /Empreinte archive runtime invalide/);
});
