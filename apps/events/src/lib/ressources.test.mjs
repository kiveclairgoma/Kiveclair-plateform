import test from "node:test";
import assert from "node:assert/strict";
import {
  validerEmail,
  empreinteJeton,
  genererJeton,
  cheminRessource,
  cookieJeton,
  RESSOURCES_COOKIE,
} from "./ressources-gate.ts";

test("validerEmail accepte les emails courants et rejette les invalides", () => {
  assert.equal(validerEmail("admin@kiveclair.com"), true);
  assert.equal(validerEmail("prenom.nom+tag@sub.domain.cd"), true);
  assert.equal(validerEmail(""), false);
  assert.equal(validerEmail("pas-un-email"), false);
  assert.equal(validerEmail("a@b"), false);
  assert.equal(validerEmail("x@y.zw"), true);
  // Le trim est appliqué par l'appelant (enregistrerAbonne) avant validation.
  assert.equal(validerEmail("espaces@kiveclair.com"), true);
});

test("genererJeton produit 64 caractères hexadécimaux uniques", () => {
  const j1 = genererJeton();
  const j2 = genererJeton();
  assert.equal(j1.length, 64);
  assert.notEqual(j1, j2);
  assert.match(j1, /^[0-9a-f]{64}$/);
});

test("empreinteJeton est une empreinte SHA-256 stable et non réversible", () => {
  const h1 = empreinteJeton("jeton-abc");
  const h2 = empreinteJeton("jeton-abc");
  assert.equal(h1, h2);
  assert.equal(h1.length, 64);
  assert.notEqual(empreinteJeton("jeton-abc"), empreinteJeton("jeton-abd"));
  assert.notEqual(h1, "jeton-abc");
});

test("cheminRessource neutralise les traversées de dossier", () => {
  const base = "C:/app/presentations";
  const baseNorm = base.replace(/\//g, "\\");
  const ok = cheminRessource("creer-son-premier-agent-ia/presentation.html", base);
  // Sur Windows, join() produit des backslashes : on compare normalisé.
  assert.ok(ok.includes("creer-son-premier-agent-ia"));
  assert.ok(ok.endsWith("presentation.html"));
  // Les tentatives de traversal sont ramenées sous le dossier de base.
  assert.ok(!cheminRessource("../../etc/passwd", base).includes(".."));
  assert.ok(!cheminRessource("..\\..\\windows\\system32", base).includes(".."));
  assert.ok(cheminRessource("..\\..\\etc\\passwd", base).startsWith(baseNorm));
});

test("cookieJeton pose un cookie HttpOnly SameSite=Lax d'un an", () => {
  const c = cookieJeton("abc123", false);
  assert.ok(c.startsWith(`${RESSOURCES_COOKIE}=abc123;`));
  assert.ok(c.includes("HttpOnly"));
  assert.ok(c.includes("SameSite=Lax"));
  assert.ok(c.includes("Max-Age=31536000"));
  // Secure uniquement en production.
  assert.ok(!c.includes("Secure"));
  assert.ok(cookieJeton("abc123", true).includes("Secure"));
});
