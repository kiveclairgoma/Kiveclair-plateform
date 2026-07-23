import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessAdmin,
  canManageMembers,
  isSafeMemberTransition,
  isSameOriginRequest,
} from "./security.ts";

test("l’admin exige un rôle autorisé et un membre approuvé", () => {
  assert.equal(canAccessAdmin({ role: "admin", statut: "approved" }), true);
  assert.equal(canAccessAdmin({ role: "lead", statut: "approved" }), true);
  assert.equal(canAccessAdmin({ role: "admin", statut: "pending" }), false);
  assert.equal(canAccessAdmin({ role: "admin", statut: "rejected" }), false);
  assert.equal(canAccessAdmin({ role: "membre", statut: "approved" }), false);
});

test("seuls hq et admin peuvent gérer les membres", () => {
  assert.equal(canManageMembers("hq"), true);
  assert.equal(canManageMembers("admin"), true);
  assert.equal(canManageMembers("lead"), false);
});

test("une décision membre ne s’applique que depuis pending", () => {
  assert.equal(isSafeMemberTransition("pending", "approved"), true);
  assert.equal(isSafeMemberTransition("pending", "rejected"), true);
  assert.equal(isSafeMemberTransition("approved", "rejected"), false);
  assert.equal(isSafeMemberTransition("rejected", "approved"), false);
});

test("une écriture exige une Origin strictement identique", () => {
  const target = "https://admin.kiveclair.com/api/membre";
  assert.equal(isSameOriginRequest(target, "https://admin.kiveclair.com"), true);
  assert.equal(isSameOriginRequest(target, "https://evil.example"), false);
  assert.equal(isSameOriginRequest(target, null), false);
});
