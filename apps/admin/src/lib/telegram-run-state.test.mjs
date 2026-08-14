import assert from "node:assert/strict";
import test from "node:test";
import { classifyTelegramRun, TELEGRAM_RUN_RETRY_AFTER_MS } from "./telegram-run-state.mjs";

test("un update déjà complété reste idempotent", () => {
  assert.equal(classifyTelegramRun({ statut: "completed", startedAt: new Date(0) }), "duplicate");
});

test("un run failed peut être repris", () => {
  assert.equal(classifyTelegramRun({ statut: "failed", startedAt: new Date() }), "retry");
});

test("un run running récent reste protégé contre le double traitement", () => {
  const now = Date.now();
  assert.equal(classifyTelegramRun({ statut: "running", startedAt: new Date(now - 1_000) }, now), "in_flight");
});

test("un run running orphelin devient reprenable après le lease", () => {
  const now = Date.now();
  assert.equal(
    classifyTelegramRun({ statut: "running", startedAt: new Date(now - TELEGRAM_RUN_RETRY_AFTER_MS - 1) }, now),
    "retry",
  );
});

test("un run publishing ou reconciliation orphelin devient reprenable après le lease", () => {
  const now = Date.now();
  for (const statut of ["publishing", "reconciliation"]) {
    assert.equal(
      classifyTelegramRun({ statut, startedAt: new Date(now - TELEGRAM_RUN_RETRY_AFTER_MS - 1) }, now),
      "retry",
    );
  }
});
