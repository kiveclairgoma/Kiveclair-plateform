import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const mediaData = readFileSync(new URL("./data.ts", import.meta.url), "utf8");
const academyCatalogue = readFileSync(new URL("../../../academy/src/lib/catalogue.ts", import.meta.url), "utf8");

test("le Blog public utilise PostgreSQL approved sans fusion Ghost ni veille fictive", () => {
  assert.doesNotMatch(mediaData, /getGhostArticles|getGhostArticleBySlug/);
  assert.match(mediaData, /and\(eq\(schema\.article\.slug, slug\), eq\(schema\.article\.statut, "approved"\)\)/);
  assert.match(mediaData, /const seedVeille: VeilleRow\[\] = \[\]/);
  assert.match(mediaData, /coverImage: string/);
});

test("Academy masque les parcours non approuvés et n'affiche pas le seed en secours", () => {
  assert.match(academyCatalogue, /where\(eq\(parcours\.statut, "approved"\)\)/);
  assert.match(academyCatalogue, /and\(eq\(parcours\.slug, slug\), eq\(parcours\.statut, "approved"\)\)/);
  const publicFunctions = academyCatalogue.slice(academyCatalogue.indexOf("export async function getParcours"), academyCatalogue.indexOf("/** Labels lisibles"));
  assert.doesNotMatch(publicFunctions, /return SEED_PARCOURS|SEED_PARCOURS\.find/);
});
