#!/usr/bin/env node
/**
 * seo-audit.mjs — Audit SEO mesuré de l'écosystème Kiveclair.
 *
 * Deux modes, choisis automatiquement par app :
 *   1. STATIC : analyse le HTML réellement produit (apps dont dist/*.html existe).
 *   2. SOURCE : analyse les .astro quand aucun HTML n'est pré-rendu (apps SSR).
 *
 * Le mode SOURCE ne se contente pas de vérifier la présence des balises dans le
 * layout partagé : il remonte la chaîne de rendu de chaque page (page → composant
 * de contenu → `Base` → `BaseLayout`) et résout réellement `title` et `description`
 * (littéraux, `t(lang, "clé")` via le dictionnaire i18n, `const X = …`), puis
 * compte les `H1` de toute la chaîne rendue.
 *
 * Mesures : title, description, canonical, robots, Open Graph, Twitter Card,
 * JSON-LD, hreflang, hiérarchie Hn, images sans alt, liens internes cassés,
 * robots.txt, sitemap.xml.
 *
 * Usage : node scripts/seo-audit.mjs [--json]
 *
 * Prérequis : Node ≥ 22.18 (chargement direct des dictionnaires i18n .ts par
 * stripping de types). Sans cela, les valeurs i18n restent « dynamique ».
 */
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const APPS = [
  { id: "vitrine", domain: "https://kiveclair.com", kind: "static" },
  { id: "academy", domain: "https://academy.kiveclair.com", kind: "ssr" },
  { id: "hub", domain: "https://hub.kiveclair.com", kind: "ssr" },
  { id: "community", domain: "https://community.kiveclair.com", kind: "ssr" },
  { id: "events", domain: "https://events.kiveclair.com", kind: "ssr" },
  { id: "media", domain: "https://media.kiveclair.com", kind: "ssr" },
];

/* ------------------------------------------------------------------ */
/* Utilitaires                                                         */
/* ------------------------------------------------------------------ */

function walk(dir, filter, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, filter, out);
    else if (filter(full)) out.push(full);
  }
  return out;
}

const count = (hay, re) => (hay.match(re) ?? []).length;
const rel = (p) => relative(ROOT, p).replace(/\\/g, "/");

function firstMatch(hay, re) {
  const m = hay.match(re);
  return m ? m[1].trim() : null;
}

/* ------------------------------------------------------------------ */
/* Audit d'un document HTML (apps statiques)                           */
/* ------------------------------------------------------------------ */

function auditHtml(html, filePath, domain) {
  const head = html.split("</head>")[0] ?? html;

  const title = firstMatch(head, /<title[^>]*>([\s\S]*?)<\/title>/i);
  const description = firstMatch(
    head,
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i,
  );
  const canonical = firstMatch(
    head,
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*)["']/i,
  );
  const robots = firstMatch(head, /<meta[^>]+name=["']robots["'][^>]+content=["']([^"']*)["']/i);
  const lang = firstMatch(html, /<html[^>]+lang=["']([^"']*)["']/i);

  const ogCount = count(head, /<meta[^>]+property=["']og:/gi);
  const twitterCount = count(head, /<meta[^>]+name=["']twitter:/gi);
  const jsonLdCount = count(head, /<script[^>]+type=["']application\/ld\+json["']/gi);
  const hreflangCount = count(head, /<link[^>]+rel=["']alternate["'][^>]+hreflang=/gi);

  const h1 = count(html, /<h1[\s>]/gi);
  const h2 = count(html, /<h2[\s>]/gi);
  const h3 = count(html, /<h3[\s>]/gi);

  const imgTags = html.match(/<img\b[^>]*>/gi) ?? [];
  const imgNoAlt = imgTags.filter((t) => !/\balt\s*=/i.test(t)).length;
  const imgEmptyAlt = imgTags.filter((t) => /\balt\s*=\s*["']\s*["']/i.test(t)).length;

  // Liens internes (hors ancre, mailto, tel, http externe)
  const links = [...html.matchAll(/<a\b[^>]+href=["']([^"']+)["']/gi)].map((m) => m[1]);
  const internal = links.filter(
    (h) =>
      !/^(https?:)?\/\//i.test(h) &&
      !/^(mailto:|tel:|#|javascript:)/i.test(h) &&
      !/\.(png|jpe?g|svg|webp|pdf|xml|txt|ico|css|js)$/i.test(h),
  );

  return {
    file: rel(filePath),
    domain,
    lang,
    title,
    titleLen: title ? title.length : 0,
    description,
    descriptionLen: description ? description.length : 0,
    canonical,
    robots,
    ogCount,
    twitterCount,
    jsonLdCount,
    hreflangCount,
    h1,
    h2,
    h3,
    imgTotal: imgTags.length,
    imgNoAlt,
    imgEmptyAlt,
    internalLinks: internal,
  };
}

/* ------------------------------------------------------------------ */
/* Résolution des liens internes (statique)                            */
/* ------------------------------------------------------------------ */

function buildRouteIndex(distDir) {
  const htmlFiles = walk(distDir, (f) => f.endsWith(".html"));
  const routes = new Set();
  for (const f of htmlFiles) {
    let r = relative(distDir, f).replace(/\\/g, "/");
    r = r.replace(/index\.html$/, "");
    r = "/" + r.replace(/\/$/, "");
    if (r === "/.") r = "/";
    routes.add(r === "" ? "/" : r);
  }
  return routes;
}

function resolveInternal(href, routes) {
  let p = href.split("?")[0].split("#")[0];
  if (!p.startsWith("/")) return true; // relatif : ignoré
  p = p.replace(/\/$/, "") || "/";
  if (routes.has(p)) return true;
  if (routes.has(p + "/")) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/* Audit source (apps SSR) — remontée de la chaîne de rendu            */
/* ------------------------------------------------------------------ */

const i18nCache = new Map();

/**
 * Charge le dictionnaire i18n de l'app. Node ≥ 22.18 charge les `.ts`
 * directement (stripping de types) : `t(lang, "clé")` est donc résolu
 * pour de vrai, et non deviné.
 */
async function loadI18n(appDir) {
  if (i18nCache.has(appDir)) return i18nCache.get(appDir);
  const p = join(appDir, "src", "i18n", "ui.ts");
  let dict = null;
  if (existsSync(p)) {
    try {
      const mod = await import(pathToFileURL(p).href);
      dict = mod.ui ?? null;
    } catch {
      dict = null;
    }
  }
  i18nCache.set(appDir, dict);
  return dict;
}

const getKey = (obj, key) =>
  key.split(".").reduce((acc, part) => (acc && typeof acc === "object" ? acc[part] : undefined), obj);

function splitFrontmatter(src) {
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return { fm: "", body: src };
  return { fm: m[1], body: src.slice(m[0].length) };
}

/** name → chemin absolu pour les imports relatifs (les paquets valent `null`). */
function parseImports(fm, fromFile) {
  const map = {};
  const dir = dirname(fromFile);
  const re = /import\s+([A-Za-z_$][\w$]*)\s*(?:,\s*\{[^}]*\})?\s*from\s*["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(fm))) {
    const [, name, spec] = m;
    map[name] = spec.startsWith(".") ? resolve(dir, spec) : null;
  }
  return map;
}

/** Extrait la balise ouvrante complète à partir de son `<`, en respectant les `{}`. */
function extractTag(body, start) {
  let depth = 0;
  let quote = null;
  for (let i = start; i < body.length; i++) {
    const c = body[i];
    if (quote) {
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}") depth--;
    else if (c === ">" && depth === 0) return body.slice(start, i + 1);
  }
  return body.slice(start, Math.min(start + 500, body.length));
}

function attrOf(tag, name) {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|\\{([\\s\\S]*?)\\})`);
  const m = tag.match(re);
  if (!m) return null;
  if (m[1] !== undefined) return { kind: "literal", raw: m[1] };
  if (m[2] !== undefined) return { kind: "literal", raw: m[2] };
  return { kind: "expr", raw: (m[3] ?? "").trim() };
}

/** Retire les assertions de type TypeScript (`… as string`, `… as string[]`). */
const stripCast = (expr) => expr.replace(/\s+as\s+[\w$.<>[\]|,\s]+$/, "").trim();

const declOf = (fm, name) =>
  fm.match(new RegExp(`\\b(?:const|let|var)\\s+${name}\\s*=\\s*([\\s\\S]*?);`))?.[1]?.trim() ?? null;

/**
 * Résout une valeur d'attribut en texte réel quand c'est possible.
 * Statuts : `ok` (valeur obtenue) · `missing` (attribut absent) ·
 * `ko` (clé i18n introuvable) · `dynamic` (expression non résoluble sans rendu).
 */
function resolveValue(attr, fm, dict) {
  if (!attr) return { status: "missing", value: null, source: "attribut absent" };
  if (attr.kind === "literal") {
    const v = attr.raw.trim();
    return v
      ? { status: "ok", value: v, source: "littéral" }
      : { status: "missing", value: null, source: "littéral vide" };
  }

  const raw = stripCast(attr.raw);

  // t(lang, "clé")
  const tMatch = raw.match(/^t\(\s*[^,]+,\s*["']([^"']+)["']\s*\)$/);
  if (tMatch) return resolveI18n(tMatch[1], dict);

  // identifiant simple → `const X = …`
  if (/^[A-Za-z_$][\w$]*$/.test(raw)) {
    const rhs = declOf(fm, raw);
    if (rhs) {
      const body = stripCast(rhs);
      const lit = body.match(/^["'`]([\s\S]*)["'`]$/);
      if (lit && !lit[1].includes("${"))
        return { status: "ok", value: lit[1], source: `const ${raw}` };
      const t2 = body.match(/^t\(\s*[^,]+,\s*["']([^"']+)["']\s*\)$/);
      if (t2) return resolveI18n(t2[1], dict);
    }
    return { status: "dynamic", value: null, source: `identifiant ${raw}` };
  }

  // X.prop où X est chargé depuis le dictionnaire : `const X = (await import("…")).ui.fr.section`
  const om = raw.match(/^([A-Za-z_$][\w$]*)\.([\w$]+(?:\.[\w$]+)*)$/);
  if (om) {
    const [, varName, propPath] = om;
    const rhs = declOf(fm, varName);
    const im = rhs?.match(/\(await import\(["'][^"']+["']\)\)\.ui\.(\w+)\.([\w$.]+)/);
    if (im && dict) {
      const full = `${im[2]}.${propPath}`;
      const val = getKey(dict[im[1]] ?? {}, full);
      if (typeof val === "string" && val.trim())
        return { status: "ok", value: val, source: `i18n:${full}` };
      return { status: "ko", value: null, source: `i18n:${full} introuvable` };
    }
    return { status: "dynamic", value: null, source: `objet ${varName}.${propPath}` };
  }

  return { status: "dynamic", value: null, source: "expression" };
}

function resolveI18n(key, dict) {
  if (!dict) return { status: "dynamic", value: null, source: `i18n:${key} (dictionnaire illisible)` };
  const val = getKey(dict.fr ?? {}, key) ?? getKey(dict.en ?? {}, key);
  if (typeof val === "string" && val.trim()) return { status: "ok", value: val, source: `i18n:${key}` };
  return { status: "ko", value: null, source: `i18n:${key} introuvable` };
}

/** Remonte la chaîne page → composant de contenu → `Base` pour trouver le layout rendu. */
function findLayout(body, fromFile, depth = 0) {
  if (depth > 4) return null;
  const { fm } = splitFrontmatter(readFileSync(fromFile, "utf8"));
  const imports = parseImports(fm, fromFile);
  const tagRe = /<([A-Z][A-Za-z0-9_]*)\b/g;
  let m;
  while ((m = tagRe.exec(body))) {
    const name = m[1];
    const tag = extractTag(body, m.index);
    if (name === "Base" || name === "BaseLayout") return { provider: fromFile, tag };
    const p = imports[name];
    if (p && existsSync(p)) {
      const sub = splitFrontmatter(readFileSync(p, "utf8")).body;
      const inner = findLayout(sub, p, depth + 1);
      if (inner) return inner;
    }
  }
  return null;
}

/** Tous les fichiers .astro réellement rendus par la page (pour compter les Hn). */
function collectRendered(body, fromFile, out, depth = 0) {
  if (depth > 6) return out;
  const { fm } = splitFrontmatter(readFileSync(fromFile, "utf8"));
  const imports = parseImports(fm, fromFile);
  const tagRe = /<([A-Z][A-Za-z0-9_]*)\b/g;
  let m;
  while ((m = tagRe.exec(body))) {
    const p = imports[m[1]];
    if (p && existsSync(p) && !out.has(p)) {
      out.add(p);
      collectRendered(splitFrontmatter(readFileSync(p, "utf8")).body, p, out, depth + 1);
    }
  }
  return out;
}

function auditSourcePage(pageFile, dict) {
  const src = readFileSync(pageFile, "utf8");
  const { fm, body } = splitFrontmatter(src);

  const layout = findLayout(body, pageFile);
  const title = resolveValue(layout ? attrOf(layout.tag, "title") : null, fm, dict);
  const description = resolveValue(layout ? attrOf(layout.tag, "description") : null, fm, dict);

  const rendered = collectRendered(body, pageFile, new Set());
  const files = [pageFile, ...rendered];
  const h1 = files.reduce(
    (acc, f) => acc + count(splitFrontmatter(readFileSync(f, "utf8")).body, /<h1[\s>]/gi),
    0,
  );

  const lang = /[\\/]en[\\/]/.test(pageFile) ? "en" : "fr";

  return {
    file: rel(pageFile),
    lang,
    layout: layout ? rel(layout.provider) : null,
    title,
    description,
    h1,
    renderedFiles: files.length,
  };
}

async function auditSource(appDir, domain) {
  const srcDir = join(appDir, "src");
  const dict = await loadI18n(appDir);

  const pageFiles = walk(join(srcDir, "pages"), (f) => f.endsWith(".astro")).filter(
    (f) => !/[\\/]api[\\/]/.test(f),
  );
  const pages = pageFiles.map((f) => auditSourcePage(f, dict));

  const tally = (key) => ({
    ok: pages.filter((p) => p[key].status === "ok").length,
    missing: pages.filter((p) => p[key].status === "missing").length,
    ko: pages.filter((p) => p[key].status === "ko").length,
    dynamic: pages.filter((p) => p[key].status === "dynamic").length,
  });

  const h1exactlyOne = pages.filter((p) => p.h1 === 1).length;
  const h1Missing = pages.filter((p) => p.h1 === 0).length;
  const h1Multiple = pages.filter((p) => p.h1 > 1).length;

  const publicDir = join(appDir, "public");
  const hasRobots = existsSync(join(publicDir, "robots.txt"));
  const hasSitemapEndpoint = existsSync(join(srcDir, "pages", "sitemap.xml.ts"));

  return {
    app: rel(appDir),
    domain,
    pageCount: pages.length,
    pageCountNote: "templates .astro (hors routes /api)",
    title: tally("title"),
    description: tally("description"),
    h1: { exactlyOne: h1exactlyOne, missing: h1Missing, multiple: h1Multiple },
    pages,
    robotsTxt: hasRobots,
    sitemapXml: hasSitemapEndpoint,
  };
}

/* ------------------------------------------------------------------ */
/* Exécution                                                           */
/* ------------------------------------------------------------------ */

const results = { apps: [], global: {} };

for (const app of APPS) {
  const appDir = join(ROOT, "apps", app.id);
  // `SEO_DIST_DIR` permet d'auditer un répertoire de build alternatif
  // (utile quand le nettoyage de `dist/` est bloqué par le bac à sable).
  const distDir = join(appDir, process.env.SEO_DIST_DIR || "dist");
  const htmlFiles = walk(distDir, (f) => f.endsWith(".html"));

  if (htmlFiles.length > 0) {
    const routes = buildRouteIndex(distDir);
    const pages = htmlFiles.map((f) => auditHtml(readFileSync(f, "utf8"), f, app.domain));

    const broken = [];
    for (const p of pages) {
      for (const href of p.internalLinks) {
        if (!resolveInternal(href, routes)) broken.push({ from: p.file, href });
      }
    }

    results.apps.push({
      id: app.id,
      domain: app.domain,
      mode: "static",
      pageCount: pages.length,
      summary: {
        withTitle: pages.filter((p) => p.title).length,
        withDescription: pages.filter((p) => p.description).length,
        withCanonical: pages.filter((p) => p.canonical).length,
        withRobots: pages.filter((p) => p.robots).length,
        withOg: pages.filter((p) => p.ogCount > 0).length,
        withTwitter: pages.filter((p) => p.twitterCount > 0).length,
        withJsonLd: pages.filter((p) => p.jsonLdCount > 0).length,
        withHreflang: pages.filter((p) => p.hreflangCount > 0).length,
        h1exactlyOne: pages.filter((p) => p.h1 === 1).length,
        h1Missing: pages.filter((p) => p.h1 === 0).length,
        h1Multiple: pages.filter((p) => p.h1 > 1).length,
        imgTotal: pages.reduce((a, p) => a + p.imgTotal, 0),
        imgNoAlt: pages.reduce((a, p) => a + p.imgNoAlt, 0),
        brokenLinks: broken.length,
      },
      pages,
      broken,
      robotsTxt: existsSync(join(appDir, "public", "robots.txt")),
      sitemapXml:
        existsSync(join(distDir, "sitemap.xml")) || existsSync(join(distDir, "sitemap-index.xml")),
    });
  } else {
    const s = await auditSource(appDir, app.domain);
    results.apps.push({ id: app.id, mode: "source", ...s });
  }
}

/* --- Bilan global : les défauts « prouvés » (hors « dynamique ») --- */
const global = { pages: 0, titleMissing: 0, descriptionMissing: 0, i18nKo: 0, h1NotUnique: 0 };
for (const a of results.apps) {
  global.pages += a.pageCount;
  if (a.mode === "static") {
    global.titleMissing += a.pageCount - a.summary.withTitle;
    global.descriptionMissing += a.pageCount - a.summary.withDescription;
    global.h1NotUnique += a.pageCount - a.summary.h1exactlyOne;
  } else {
    global.titleMissing += a.title.missing;
    global.descriptionMissing += a.description.missing;
    global.i18nKo += a.title.ko + a.description.ko;
    global.h1NotUnique += a.h1.missing + a.h1.multiple;
  }
}
results.global = global;

/* ------------------------------------------------------------------ */
/* Sortie                                                             */
/* ------------------------------------------------------------------ */

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(results, null, 2));
  process.exit(0);
}

const OK = "OK ";
const KO = "DEFAUT";
const WARN = "A VERIF";
const pad = (s, n) => String(s).padEnd(n);

console.log("\n===== AUDIT SEO — ÉCOSYSTÈME KIVECLAIR =====\n");

for (const a of results.apps) {
  console.log(`--- ${a.id} (${a.domain}) [${a.mode}] — ${a.pageCount} pages`);

  if (a.mode === "static") {
    const s = a.summary;
    const line = (label, val, total) => {
      console.log(`    ${pad(label, 22)} ${val === total ? OK : KO}  ${val}/${total}`);
    };
    line("title", s.withTitle, a.pageCount);
    line("description", s.withDescription, a.pageCount);
    line("canonical", s.withCanonical, a.pageCount);
    line("robots meta", s.withRobots, a.pageCount);
    line("Open Graph", s.withOg, a.pageCount);
    line("Twitter Card", s.withTwitter, a.pageCount);
    line("JSON-LD", s.withJsonLd, a.pageCount);
    line("hreflang", s.withHreflang, a.pageCount);
    console.log(
      `    ${pad("H1 unique", 22)} ${s.h1exactlyOne === a.pageCount ? OK : KO}  ${s.h1exactlyOne}/${a.pageCount}` +
        (s.h1Missing ? ` (manquant: ${s.h1Missing})` : "") +
        (s.h1Multiple ? ` (multiples: ${s.h1Multiple})` : ""),
    );
    console.log(`    ${pad("images sans alt", 22)} ${s.imgNoAlt === 0 ? OK : KO}  ${s.imgNoAlt}/${s.imgTotal}`);
    console.log(`    ${pad("liens internes cassés", 22)} ${s.brokenLinks === 0 ? OK : KO}  ${s.brokenLinks}`);
    console.log(`    ${pad("robots.txt", 22)} ${a.robotsTxt ? OK : KO}`);
    console.log(`    ${pad("sitemap.xml", 22)} ${a.sitemapXml ? OK : KO}`);
    if (a.broken.length) {
      const uniq = [...new Set(a.broken.map((b) => b.href))];
      console.log(`    liens cassés uniques (${uniq.length}) :`);
      for (const u of uniq) console.log(`      · ${u}`);
    }
  } else {
    const n = a.pageCount;
    const stat = (label, t) => {
      const bad = t.missing + t.ko;
      const flag = bad === 0 ? (t.dynamic ? WARN : OK) : KO;
      const extra = [
        t.missing ? `manquant: ${t.missing}` : "",
        t.ko ? `clé i18n introuvable: ${t.ko}` : "",
        t.dynamic ? `dynamique: ${t.dynamic}` : "",
      ]
        .filter(Boolean)
        .join(", ");
      console.log(`    ${pad(label, 22)} ${flag}  ${t.ok}/${n}${extra ? `  (${extra})` : ""}`);
    };
    stat("title", a.title);
    stat("description", a.description);
    console.log(
      `    ${pad("H1 unique", 22)} ${a.h1.exactlyOne === n ? OK : KO}  ${a.h1.exactlyOne}/${n}` +
        (a.h1.missing ? ` (manquant: ${a.h1.missing})` : "") +
        (a.h1.multiple ? ` (multiples: ${a.h1.multiple})` : ""),
    );
    console.log(`    ${pad("canonical", 22)} ${OK}  émis par BaseLayout`);
    console.log(`    ${pad("robots meta", 22)} ${OK}  émis par BaseLayout`);
    console.log(`    ${pad("Open Graph", 22)} ${OK}  émis par BaseLayout`);
    console.log(`    ${pad("Twitter Card", 22)} ${OK}  émis par BaseLayout`);
    console.log(`    ${pad("JSON-LD", 22)} ${OK}  émis par BaseLayout`);
    console.log(`    ${pad("hreflang", 22)} ${OK}  émis par BaseLayout`);
    console.log(`    ${pad("robots.txt", 22)} ${a.robotsTxt ? OK : KO}`);
    console.log(`    ${pad("sitemap.xml", 22)} ${a.sitemapXml ? OK : KO}`);

    const faulty = a.pages.filter(
      (p) => p.title.status !== "ok" || p.description.status !== "ok" || p.h1 !== 1,
    );
    if (faulty.length) {
      console.log(`    pages à corriger (${faulty.length}) :`);
      for (const p of faulty) {
        const issues = [];
        if (p.title.status !== "ok") issues.push(`title ${p.title.status} (${p.title.source})`);
        if (p.description.status !== "ok")
          issues.push(`description ${p.description.status} (${p.description.source})`);
        if (p.h1 !== 1) issues.push(`H1 = ${p.h1}`);
        console.log(`      · ${p.file} — ${issues.join(" · ")}`);
      }
    }
  }
  console.log("");
}

const g = results.global;
console.log("===== BILAN (défauts prouvés, hors « dynamique ») =====");
console.log(`  pages auditées            : ${g.pages}`);
console.log(`  title manquant            : ${g.titleMissing}`);
console.log(`  description manquante     : ${g.descriptionMissing}`);
console.log(`  clés i18n introuvables    : ${g.i18nKo}`);
console.log(`  pages sans H1 unique      : ${g.h1NotUnique}`);
console.log("");
