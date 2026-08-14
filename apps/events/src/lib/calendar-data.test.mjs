import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { parseTeemEventDate, toPublicTeemEvent } from "./calendar-data.ts";

const calendar = fs.readFileSync(new URL("../components/Calendar.astro", import.meta.url), "utf8");
const data = fs.readFileSync(new URL("./data.ts", import.meta.url), "utf8");
const pageFr = fs.readFileSync(new URL("../pages/index.astro", import.meta.url), "utf8");
const pageEn = fs.readFileSync(new URL("../pages/en/index.astro", import.meta.url), "utf8");
const indexContent = fs.readFileSync(new URL("../components/IndexContent.astro", import.meta.url), "utf8");

test("les dates ISO de l'Agenda Admin deviennent des dates publiques stables", () => {
  assert.equal(parseTeemEventDate("2026-08-15", new Date("2026-07-01T00:00:00Z"))?.toISOString(), "2026-08-15T12:00:00.000Z");
});

test("les anciennes dates réelles conservent l'année de leur saisie", () => {
  assert.equal(parseTeemEventDate("09 Mai", new Date("2026-05-05T21:07:38Z"))?.toISOString(), "2026-05-09T12:00:00.000Z");
});

test("une activité Teem réelle est publiée sans données internes", () => {
  const event = toPublicTeemEvent({
    id: "edb393dc-0ced-4afc-b45b-1b32f1002476",
    dateStr: "16 Mai",
    pole: "business",
    sujet: "Entreprendre efficacement à l’ère du numérique avec Mashop",
    intervenant: "Aristide CHIZA",
    lieu: "Genesis Bar",
    statut: "done",
    createdAt: new Date("2026-05-13T09:59:22Z"),
    createdBy: "identite-interne",
  });
  assert.equal(event?.pilier, "entrepreneuriat");
  assert.equal(event?.ville, "Goma");
  assert.deepEqual(Object.keys(event ?? {}).sort(), [
    "afficheUrl", "date", "description", "id", "intervenants", "lieu",
    "lienInscription", "pilier", "region", "titre", "type", "ville",
  ].sort());
});

test("les événements futurs fictifs ont disparu du fallback", () => {
  for (const fake of [
    "Meetup Bitcoin : épargner",
    "Hackathon Logiciel Libre — 48h",
    "Conférence IA : des assistants",
    "de ton skill à ton premier client",
    "Meetup Lightning à Lubumbashi",
  ]) assert.doesNotMatch(data, new RegExp(fake));
  assert.match(data, /Intelligence artificielle, l’avenir qui nous attend/);
  assert.match(data, /Mashop/);
  assert.match(data, /Pizza Day/);
});

test("le calendrier est compact et rend chaque mois ayant une activité future", () => {
  assert.match(calendar, /data-calendar/);
  assert.match(calendar, /monthGroups/);
  assert.match(calendar, /max-w-3xl/);
  assert.doesNotMatch(calendar, /md:h-24/);
  assert.doesNotMatch(calendar, /max-w-4xl/);
});

test("la page française et la page anglaise partagent la même structure", () => {
  assert.match(pageFr, /<IndexContent lang="fr" evenements=\{evenements\}/);
  assert.match(pageEn, /<IndexContent lang="en" evenements=\{evenements\}/);
  assert.match(indexContent, /<Calendar lang=\{lang\} events=\{aVenir\}/);
});

test("la structure place l’agenda avant les archives puis l’ancrage local", () => {
  const agenda = indexContent.indexOf('data-section="upcoming"');
  const archive = indexContent.indexOf('data-section="archive"');
  const locations = indexContent.indexOf('data-section="locations"');
  assert.ok(agenda > 0 && archive > agenda && locations > archive);
  assert.doesNotMatch(indexContent, /pt-24|lg:text-7xl|min-h-\[50vh\]/);
});

test("les filtres sont dérivés des types réellement présents", () => {
  assert.match(indexContent, /typesDisponibles = \[\.\.\.new Set\(passes\.map/);
  assert.match(indexContent, /typesDisponibles\.length > 1/);
  assert.doesNotMatch(indexContent, /const types = \["meetup", "conference", "hackathon"\]/);
});
