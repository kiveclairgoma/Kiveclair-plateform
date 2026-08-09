import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const seed = readFileSync(new URL("./seed.ts", import.meta.url), "utf8");
const index = readFileSync(new URL("../pages/index.astro", import.meta.url), "utf8");
const component = readFileSync(new URL("../components/HubIndexContent.astro", import.meta.url), "utf8");

const fauxOutils = [
  "BTC-Lightning-Wallet",
  "prompt-ia-local",
  "kiv-compliance-scanner",
  "business-model-canvas-rdc",
  "ln-paywall",
  "rag-knowledge-base",
  "open-data-goma",
  "pitch-investor-fr",
  "sats-tip-jar",
];

test("les neuf dépôts Kiveclair inexistants sont explicitement exclus", () => {
  assert.match(seed, /OUTILS_RETIRES/);
  for (const nom of fauxOutils) {
    assert.match(seed, new RegExp(`OUTILS_RETIRES[\\s\\S]+${nom.replace(/[.*+?^${}()|[\\]\\]/g, "\\$&")}`));
  }
  assert.match(seed, /seedOutilsCandidats\.filter/);
});

test("les cartes du Hub ouvrent les vrais dépôts et non des fiches internes", () => {
  assert.match(component, /href=\{outil\.githubUrl \?\? "#"\}/);
  assert.match(component, /target="_blank"/);
  assert.match(component, /rel="noopener noreferrer"/);
  assert.doesNotMatch(component, /href=\{`\/outils\/\$\{slugify\(outil\.nom\)\}`\}/);
});

test("la sélection NoSubscription ajoute des outils concrets et leurs sites officiels", () => {
  const attendus = [
    "BTCPay Server",
    "Ollama",
    "Penpot",
    "LibreOffice",
    "Nextcloud",
    "Dolibarr",
    "EspoCRM",
    "OBS Studio",
    "Kdenlive",
    "Audacity",
    "GIMP",
    "Inkscape",
    "LocalSend",
    "KeePassXC",
    "Aegis Authenticator",
    "Excalidraw",
    "Kiwix",
    "Moodle",
    "Jan",
    "LibreChat",
    "Blender",
    "Krita",
    "Joplin",
    "WordPress.org",
    "WooCommerce",
    "Metabase",
    "Codeberg",
  ];

  for (const nom of attendus) assert.match(seed, new RegExp(`nom: "${nom}"`));
  assert.match(seed, /https:\/\/btcpayserver\.org\//);
  assert.match(seed, /https:\/\/obsproject\.com\//);
  assert.match(component, /destinationLabel\(outil\.githubUrl\)/);
});

test("le Hub propose des filtres latéraux par type, source et domaine", () => {
  for (const filtre of ["agent", "outil", "skill"]) {
    assert.match(component, new RegExp(`"${filtre}"`));
  }
  for (const source of ["hermes", "anthropic", "openai", "vercel"]) {
    assert.match(component, new RegExp(`"${source}"`));
  }
  for (const domaine of ["ai-agents", "development", "devops", "creative", "research", "mcp"]) {
    assert.match(component, new RegExp(`"${domaine}"`));
  }
  assert.match(component, /sourceValues/);
  assert.match(component, /domainValues/);
  assert.match(component, /data-outil-source/);
  assert.match(component, /data-outil-domains/);
  assert.match(component, /appliquerFiltres/);
});

test("le catalogue présente les projets vérifiés dans une grille filtrable", () => {
  assert.match(component, /id="catalogue"/);
  assert.match(component, /id="grille-outils"/);
  assert.match(component, /data-outil/);
  assert.match(component, /entries\.map/);
  assert.match(component, /data-filter-group="type"/);
});

test("la recherche filtre réellement les cartes", () => {
  assert.match(component, /id="recherche-outils"/);
  assert.match(component, /data-outil-search/);
  assert.match(component, /recherche\?\.addEventListener\("input", appliquerFiltres\)/);
  assert.match(component, /carte\.hidden = !correspond/);
});

test("le seed expose des agents Hermes et des skills Anthropic vérifiables", () => {
  for (const nom of ["Hermes Agent", "Antigravity CLI", "Blackbox CLI", "OpenHands CLI"]) {
    assert.match(seed, new RegExp(`nom: "${nom}"`));
  }
  for (const nom of ["Frontend Design", "Webapp Testing", "MCP Builder", "DOCX", "PDF"]) {
    assert.match(seed, new RegExp(`nom: "${nom}"`));
  }
  assert.match(seed, /github\.com\/NousResearch\/hermes-agent/);
  assert.match(seed, /github\.com\/anthropics\/skills/);
  assert.match(component, /metadataForOutil/);
});
