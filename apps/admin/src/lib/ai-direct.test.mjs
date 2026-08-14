import assert from "node:assert/strict";
import test from "node:test";
import { assertAgenticActor } from "./agentic-actor.mjs";

test("la voie IA directe exige l’acteur Telegram réel", () => {
  assert.throws(() => assertAgenticActor(undefined), /AGENTIC_ACTOR_REQUIRED/);
  assert.throws(() => assertAgenticActor({ id: 0, role: "admin" }), /AGENTIC_ACTOR_REQUIRED/);
  assert.throws(() => assertAgenticActor({ id: 42, role: "visitor" }), /AGENTIC_ACTOR_ROLE_FORBIDDEN/);
  assert.deepEqual(assertAgenticActor({ id: 42, role: "lead", label: "Lead Media" }), { id: 42, role: "lead", label: "Lead Media" });
});
