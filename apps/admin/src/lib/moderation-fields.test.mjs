import assert from "node:assert/strict";
import test from "node:test";
import { getModerationFields, managementCreateUrl, publicItemUrl } from "./moderation-fields.mjs";

test("les contenus publics principaux exposent des champs modifiables sans statut ni identifiant", () => {
  for (const kind of ["evenement", "article", "veille", "outil", "partenaire", "projetCommunaute", "parcours", "temoignage"]) {
    const names = getModerationFields(kind).map((field) => field.name);
    assert.ok(names.length > 0, kind);
    assert.equal(names.includes("id"), false, kind);
    assert.equal(names.includes("statut"), false, kind);
  }
});

test("les URLs publiques pointent vers le même contenu approuvé", () => {
  assert.equal(publicItemUrl("article", { slug: "graphrag-rag" }), "https://media.kiveclair.com/article/graphrag-rag");
  assert.equal(publicItemUrl("evenement", { id: 3 }), "https://events.kiveclair.com/evenement/3");
  assert.equal(publicItemUrl("parcours", { slug: "bitcoin-101" }), "https://academy.kiveclair.com/parcours/bitcoin-101");
  assert.equal(publicItemUrl("article", { slug: "" }), null);
});

test("les types qui ont déjà un écran de création restent ajoutables depuis la file", () => {
  assert.equal(managementCreateUrl("article"), "/moderation/articles#article-form-panel");
  assert.equal(managementCreateUrl("parcours"), "/moderation/academy#parcours-form-panel");
  assert.equal(managementCreateUrl("socialDraft"), "/moderation/social#social-form-panel");
});
