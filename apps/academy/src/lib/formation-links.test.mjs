import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const catalogue = readFileSync(new URL("./catalogue.ts", import.meta.url), "utf8");
const index = readFileSync(new URL("../components/IndexContent.astro", import.meta.url), "utf8");

const expected = {
  btc101: "https://planb.academy/en/courses/btc101",
  econ201: "https://planb.academy/en/courses/eco201",
  dev301: "https://planb.academy/en/courses/pro101",
  "prompt-engineering-openai": "https://www.deeplearning.ai/courses/chatgpt-prompt-eng",
  "claude-anthropic": "https://anthropic.skilljar.com/claude-101",
};

test("chaque formation partenaire mène vers sa page officielle", () => {
  for (const [slug, url] of Object.entries(expected)) {
    assert.match(catalogue, new RegExp(`(?:"${slug}"|${slug}):\\s*"${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`));
  }
});

test("les cartes externes sont clairement identifiées et sécurisées", () => {
  assert.match(index, /URLS_FORMATIONS_EXTERNES\[p\.slug\]/);
  assert.match(index, /target=\{URLS_FORMATIONS_EXTERNES\[p\.slug\] \? "_blank"/);
  assert.match(index, /rel=\{URLS_FORMATIONS_EXTERNES\[p\.slug\] \? "noopener noreferrer"/);
  assert.match(index, /cat\.siteOfficiel/);
});

test("le parcours entreprise-tech-open-source est présent avec le pilier entrepreneuriat", () => {
  assert.match(catalogue, /slug: "entreprise-tech-open-source"/);
  assert.match(catalogue, /Créer son entreprise tech en Open Source/);
});

test("les filtres inactifs restent lisibles sur le thème clair", () => {
  // Aucune classe pensée pour un fond sombre ne doit subsister : le texte
  // blanc sur fond clair était le défaut d'origine.
  assert.doesNotMatch(index, /border-white\/15[^\n]+text-white\/80/);
  assert.doesNotMatch(index, /\btext-white\b/);
  assert.doesNotMatch(index, /\bbg-white\b/);

  // Les filtres inactifs s'appuient sur les jetons sémantiques clairs :
  // fond de surface (#FFFFFF) + encre (#111827) → 17,7:1, conforme AA.
  assert.match(index, /border-bord bg-surface[^\n]+text-text/);

  // L'état actif et l'état inactif sont définis au même endroit, dans le JS
  // de filtrage : la lisibilité ne dépend donc pas d'une classe isolée.
  assert.match(index, /CLASSE_INACTIF/);
  assert.match(index, /CLASSE_ACTIF/);
});

test("le compteur filtré conserve un emplacement pour le nombre réel", () => {
  assert.match(index, /cat\.compteurFiltre\("\{n\}", "\{filtre\}"\)/);
});

test("les intitulés du catalogue correspondent aux parcours réels en production", () => {
  assert.match(catalogue, /Bitcoin Fundamentals \(Plan B Network\)/);
  assert.match(catalogue, /Bitcoin Economics \(Plan B Network\)/);
  assert.match(catalogue, /Maîtriser Claude 3 \(Anthropic\)/);
  assert.match(catalogue, /Bitcoin Development \(Plan B Network\)/);
  assert.match(catalogue, /Certificat officiel\./);
});
