import assert from "node:assert/strict";
import test from "node:test";
import { toPublicEvenement, toPublicProjet } from "./public-data.ts";

test("un événement public est une allowlist sans statut ni donnée interne", () => {
  const publicRow = toPublicEvenement({
    id: 1, titre: "Public", type: "meetup", pilier: "bitcoin", region: "Nord-Kivu",
    ville: "Goma", lieu: "Kiveclair", date: new Date("2026-01-01T00:00:00Z"),
    description: "Description", afficheUrl: null, intervenants: ["Alice"],
    lienInscription: "https://example.com", statut: "approved", motif: "secret",
    analyse: { verdict: "secret" }, budget: 999, email: "secret@example.com",
  });
  assert.deepEqual(Object.keys(publicRow).sort(), [
    "afficheUrl", "date", "description", "id", "intervenants", "lieu",
    "lienInscription", "pilier", "region", "titre", "type", "ville",
  ].sort());
});

test("un projet public exclut propriétaire, budget, rapport, analyse et motif", () => {
  const publicRow = toPublicProjet({
    id: 2, membreId: 42, titre: "Projet", thematique: "ia", description: "Description",
    impactVise: "Impact", etape: "Pilote", typeSoutien: ["Mentorat"], statut: "approved",
    coutEstimePorteur: 100, montantAccorde: 200, rapportUrl: "https://private.example",
    email: "secret@example.com", motif: "secret", analyse: "secret",
  });
  assert.deepEqual(Object.keys(publicRow).sort(), [
    "description", "etape", "id", "impactVise", "thematique", "titre", "typeSoutien",
  ].sort());
});
