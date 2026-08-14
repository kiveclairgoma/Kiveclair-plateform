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

test("le parcours entreprise-tech-open-source est entièrement supprimé", () => {
  assert.doesNotMatch(catalogue, /entreprise-tech-open-source/);
  assert.doesNotMatch(catalogue, /parcoursId: 6/);
});

test("les filtres inactifs restent lisibles sur le thème clair", () => {
  assert.doesNotMatch(index, /border-white\/15[^\n]+text-white\/80/);
  assert.match(index, /border-border bg-white[^\n]+text-text/);
});

test("le compteur filtré conserve un emplacement pour le nombre réel", () => {
  assert.match(index, /cat\.compteurFiltre\("\{n\}", "\{filtre\}"\)/);
});

test("les intitulés Plan B et les modalités du certificat DeepLearning.AI sont exacts", () => {
  assert.match(catalogue, /The Bitcoin Journey/);
  assert.match(catalogue, /Austrian School of Economics Fundamentals/);
  assert.match(catalogue, /Bitcoin Development Fundamentals/);
  assert.match(catalogue, /certificat[^\n]+abonnement Pro/i);
  assert.doesNotMatch(catalogue, /Certificat officiel\./);
});
