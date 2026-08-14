import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGhostApprovalKeyboard,
  parseGhostApprovalCallback,
} from "./ghost-approval.mjs";

test("le brouillon Ghost expose une approbation 1-click bornée au run", () => {
  const keyboard = buildGhostApprovalKeyboard(42);

  assert.deepEqual(keyboard, [
    [
      { text: "Publier sur Media", callback_data: "ghost:publish:42" },
      { text: "Rejeter", callback_data: "ghost:reject:42" },
    ],
  ]);
});

test("un callback Ghost ne peut viser qu’un identifiant numérique", () => {
  assert.deepEqual(parseGhostApprovalCallback("ghost:publish:42"), { action: "publish", runId: 42 });
  assert.deepEqual(parseGhostApprovalCallback("ghost:reject:42"), { action: "reject", runId: 42 });
  assert.equal(parseGhostApprovalCallback("decision:approve"), null);
  assert.equal(parseGhostApprovalCallback("ghost:publish:42:extra"), null);
  assert.equal(parseGhostApprovalCallback("ghost:publish:0"), null);
});
