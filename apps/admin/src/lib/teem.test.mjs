import assert from "node:assert/strict";
import test from "node:test";
import {
  canReadTeem,
  canWriteTeem,
  normalizeTeemPayload,
  validateTeemPayload,
} from "./teem.ts";

test("la lecture Teem exige hq/admin/lead approuvé", () => {
  assert.equal(canReadTeem({ role: "hq", statut: "approved" }), true);
  assert.equal(canReadTeem({ role: "admin", statut: "approved" }), true);
  assert.equal(canReadTeem({ role: "lead", statut: "approved" }), true);
  assert.equal(canReadTeem({ role: "membre", statut: "approved" }), false);
  assert.equal(canReadTeem({ role: "lead", statut: "pending" }), false);
});

test("finances, coffre et invitations sont réservés à hq/admin", () => {
  for (const scope of ["finances", "vault", "invitations"]) {
    assert.equal(canWriteTeem("admin", [], scope), true);
    assert.equal(canWriteTeem("hq", [], scope), true);
    assert.equal(canWriteTeem("lead", [scope], scope), false);
  }
});

test("un lead écrit uniquement dans un scope Teem actif", () => {
  assert.equal(canWriteTeem("lead", ["teem.tasks"], "tasks"), true);
  assert.equal(canWriteTeem("lead", ["teem.events"], "tasks"), false);
  assert.equal(canWriteTeem("lead", ["tasks"], "tasks"), true);
});

test("les payloads ignorent actor, owner et role venant du client", () => {
  const payload = normalizeTeemPayload("task.create", new Map([
    ["titre", "  Préparer le meetup  "],
    ["detail", "Programme"],
    ["deadline", "2026-08-03"],
    ["actorId", "999"],
    ["owner", "admin"],
    ["role", "hq"],
  ]));
  assert.deepEqual(payload, { titre: "Préparer le meetup", detail: "Programme", deadline: "2026-08-03", statut: "todo", urgent: false });
});

test("un commentaire conserve un UUID d’entité sans le convertir en nombre", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const payload = normalizeTeemPayload("comment.create", new Map([["entityType", "proposition"], ["entityId", id], ["content", "Bonne idée"]]));
  assert.equal(payload.entityId, id);
});

test("la validation accepte le champ sujet d’un événement", () => {
  assert.equal(validateTeemPayload("event.create", new Map([["sujet", "Atelier Bitcoin"], ["pole", "bitcoin"], ["dateStr", "3 août 2026"]])).ok, true);
});

test("un événement public Teem peut être modifié avec son UUID ou son ID Odoo", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const form = new Map([
    ["id", id], ["sujet", "Atelier Lightning"], ["dateStr", "2026-08-22"],
    ["pole", "bitcoin"], ["intervenant", "Stewart"], ["lieu", "Goma"], ["statut", "planned"],
  ]);
  assert.equal(validateTeemPayload("event.update", form).ok, true);
  assert.deepEqual(normalizeTeemPayload("event.update", form), {
    id, sujet: "Atelier Lightning", dateStr: "2026-08-22", pole: "bitcoin",
    intervenant: "Stewart", lieu: "Goma", statut: "planned",
  });
  assert.equal(validateTeemPayload("event.update", new Map([...form, ["id", "1"]])).ok, true);
  assert.equal(validateTeemPayload("event.update", new Map([...form, ["id", "not-an-id"]])).ok, false);
  assert.equal(validateTeemPayload("event.update", new Map([...form, ["pole", "admin"]])).ok, false);
});

test("une transition Kanban exige un UUID ou un ID Odoo et un statut fermé", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  assert.equal(validateTeemPayload("task.transition", new Map([["id", id], ["statut", "progress"]])).ok, true);
  assert.equal(validateTeemPayload("task.transition", new Map([["id", "1"], ["statut", "done"]])).ok, true);
  assert.equal(validateTeemPayload("task.transition", new Map([["id", "not-an-id"], ["statut", "done"]])).ok, false);
  assert.equal(validateTeemPayload("task.transition", new Map([["id", id], ["statut", "admin"]])).ok, false);
  assert.deepEqual(normalizeTeemPayload("task.transition", new Map([["id", id], ["statut", "done"]])), { id, statut: "done" });
});

test("une tâche peut être modifiée avec urgence, responsable, échéance et statut contrôlés", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const form = new Map([
    ["id", id],
    ["titre", "  Finaliser le rapport  "],
    ["detail", "Ajouter les indicateurs"],
    ["responsable", "Samson"],
    ["deadline", "2026-08-15"],
    ["urgent", "on"],
    ["statut", "progress"],
  ]);

  assert.equal(validateTeemPayload("task.update", form).ok, true);
  assert.deepEqual(normalizeTeemPayload("task.update", form), {
    id,
    titre: "Finaliser le rapport",
    detail: "Ajouter les indicateurs",
    responsable: "Samson",
    deadline: "2026-08-15",
    urgent: true,
    statut: "progress",
  });
  assert.equal(validateTeemPayload("task.update", new Map([...form, ["statut", "admin"]])).ok, false);
});

test("une invitation accepte uniquement les rôles hq, admin et lead", () => {
  for (const role of ["hq", "admin", "lead"]) {
    assert.equal(validateTeemPayload("invitation.create", new Map([["email", "invite@example.org"], ["role", role]])).ok, true);
  }
  assert.equal(validateTeemPayload("invitation.create", new Map([["email", "invite@example.org"], ["role", "membre"]])).ok, false);
  assert.deepEqual(normalizeTeemPayload("invitation.create", new Map([["email", "INVITE@example.org"], ["role", "lead"]])), {
    email: "invite@example.org",
    role: "lead",
    title: "Lead invité",
  });
});

test("la validation rejette montants invalides, URLs non HTTP et champs trop longs", () => {
  assert.equal(validateTeemPayload("transaction.create", new Map([["montant", "NaN"]])).ok, false);
  assert.equal(validateTeemPayload("document.create", new Map([["title", "Rapport"], ["url", "javascript:alert(1)"]])).ok, false);
  assert.equal(validateTeemPayload("document.create", new Map([["title", "Rapport"], ["storageKey", "../../secret"]])).ok, false);
  assert.equal(validateTeemPayload("setting.update", new Map([["key", "admin_role"], ["value", "hq"]])).ok, false);
  assert.equal(validateTeemPayload("event.create", new Map([["sujet", "Atelier"], ["pole", "superadmin"]])).ok, false);
  assert.equal(validateTeemPayload("vault.create", new Map([["name", "GitHub"], ["type", "inconnu"], ["secret", "x"]])).ok, false);
  assert.equal(validateTeemPayload("transaction.create", new Map([["montant", "10"], ["type", "credit"]])).ok, false);
  assert.equal(validateTeemPayload("swap.create", new Map([["btcAmount", "1"], ["usdtAmount", "50000"]])).ok, false);
  assert.equal(validateTeemPayload("vault.create", new Map([["name", "GitHub"], ["type", "Infrastructure"], ["secret", "x"]])).ok, false);
  assert.equal(validateTeemPayload("idea.create", new Map([["titre", "x".repeat(201)], ["description", "ok"]])).ok, false);
});
