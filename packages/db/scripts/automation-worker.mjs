#!/usr/bin/env node
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import postgres from "postgres";

const connectionString = process.env.DATABASE_URL?.trim() || (process.env.NODE_ENV === "production" ? "" : "postgres://localhost:5432/kiveclair");
if (!connectionString) {
  console.error("FATAL: DATABASE_URL is required.");
  process.exit(1);
}
const sql = postgres(connectionString, { max: 2, idle_timeout: 10, connect_timeout: 10 });

const REQUIRED_TABLES = [
  "editorial_source", "editorial_candidate", "content_brief", "social_draft",
  "content_asset", "article_draft", "publication_schedule", "repository_analysis", "hub_decision",
  "message_draft", "event_opportunity", "speaker_application",
  "meetup_organizer_application", "automation_run", "moderation_analysis",
  "audit_log", "role_assignment", "account", "session",
];

const QUEUES = {
  "moderation-pending": () => sql`
    select resource_type, resource_id, payload from (
      select 'speakerApplication'::text as resource_type, s.id as resource_id, to_jsonb(s) as payload, s.date_soumission as created_at
      from speaker_application s where s.statut='pending'
      union all
      select 'meetupOrganizerApplication', o.id, to_jsonb(o), o.date_soumission
      from meetup_organizer_application o where o.statut='pending'
      union all
      select 'editorialCandidate', c.id, to_jsonb(c), c.date_soumission
      from editorial_candidate c where c.statut='pending'
      union all
      select 'outil', h.id, to_jsonb(h), now()
      from outil h where h.statut='pending'
    ) q
    where not exists (
      select 1 from moderation_analysis m
      where m.resource_type=q.resource_type and m.resource_id=q.resource_id
    )
    order by created_at asc limit 25`,
  "editorial-approved": () => sql`
    select c.*, row_to_json(s) as source
    from editorial_candidate c
    left join editorial_source s on s.id = c.source_id
    where c.statut = 'approved'
    order by c.date_soumission asc limit 25`,
  "speaker-pending": () => sql`
    select * from speaker_application where statut = 'pending'
    order by date_soumission asc limit 25`,
  "organizer-pending": () => sql`
    select * from meetup_organizer_application where statut = 'pending'
    order by date_soumission asc limit 25`,
  "repository-pending": () => sql`
    select * from outil where statut = 'pending' and github_url is not null
    order by id asc limit 25`,
  "hub-approved": () => sql`
    select d.*, r.github_url, r.rapport_markdown
    from hub_decision d join repository_analysis r on r.id = d.analysis_id
    where d.decision in ('approved', 'rejected')
    order by d.id asc limit 25`,
  "articles-approved": () => sql`
    select * from article where statut = 'approved' order by id asc limit 25`,
  "drafts-pending": () => sql`
    select 'socialDraft'::text as resource_type, id as resource_id, to_jsonb(social_draft) as payload
    from social_draft where statut='pending'
    union all
    select 'articleDraft', id, to_jsonb(article_draft)
    from article_draft where statut='pending'
    limit 25`,
  "social-metrics": () => sql`
    select * from social_metric_snapshot order by date_releve desc limit 100`,
  "event-metrics": () => sql`
    select * from event_metric_snapshot order by date_releve desc limit 100`,
  "events-approved": () => sql`
    select * from evenement where statut = 'approved' order by date asc limit 25`,
  "n8n-pending": () => sql`
    select id, job_name, idempotency_key, input, started_at
    from automation_run
    where statut = 'pending' and job_name like 'n8n:%'
    order by started_at asc limit 25`,
  "telegram-reconciliation": () => sql`
    select id, job_name, idempotency_key, input, output, statut, erreur, started_at
    from automation_run
    where statut in ('failed', 'reconciliation')
      and (job_name like 'telegram:%' or job_name like 'ghost:%')
      and started_at < now() - interval '5 minutes'
    order by started_at asc limit 25`,
};

function keyFor(jobName, entity, payload) {
  if (typeof payload.idempotencyKey === "string" && payload.idempotencyKey.length >= 8) {
    return payload.idempotencyKey;
  }
  return createHash("sha256")
    .update(JSON.stringify([jobName, entity, payload]))
    .digest("hex");
}

async function readPayload(path) {
  const raw = path ? await readFile(path, "utf8") : await new Promise((resolve, reject) => {
    let data = "";
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (chunk) => { data += chunk; });
    process.stdin.on("end", () => resolve(data));
    process.stdin.on("error", reject);
  });
  const value = JSON.parse(raw);
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Le payload doit être un objet JSON");
  return value;
}

function required(payload, fields) {
  for (const field of fields) {
    if (payload[field] === undefined || payload[field] === null || payload[field] === "") {
      throw new Error(`Champ obligatoire manquant: ${field}`);
    }
  }
}

async function writeEntity(tx, entity, p) {
  switch (entity) {
    case "editorial-source": {
      required(p, ["url"]);
      const key = keyFor("veille", entity, p);
      return tx`
        insert into editorial_source
          (url, canonical_url, titre, resume, auteur_source, date_source, content_hash,
           idempotency_key, fiabilite, tags)
        values (${p.url}, ${p.canonicalUrl ?? p.url}, ${p.titre ?? null}, ${p.resume ?? null},
          ${p.auteurSource ?? null}, ${p.dateSource ?? null}, ${p.contentHash ?? null}, ${key},
          ${p.fiabilite ?? null}, ${tx.json(p.tags ?? [])})
        on conflict (idempotency_key) do nothing returning *`;
    }
    case "editorial-candidate": {
      required(p, ["pitch"]);
      const key = keyFor("veille", entity, p);
      return tx`
        insert into editorial_candidate (source_id, pitch, idempotency_key, statut)
        values (${p.sourceId ?? null}, ${p.pitch}, ${key}, 'pending')
        on conflict (idempotency_key) do nothing returning *`;
    }
    case "moderation-analysis": {
      required(p, ["resourceType", "resourceId", "verdict", "rapport"]);
      const key = keyFor("pre-moderation", entity, p);
      return tx`
        insert into moderation_analysis
          (resource_type, resource_id, agent_version, verdict, score, flags, rapport, idempotency_key)
        values (${p.resourceType}, ${p.resourceId}, ${p.agentVersion ?? "hermes-v1"},
          ${p.verdict}, ${p.score ?? null}, ${tx.json(p.flags ?? [])}, ${p.rapport}, ${key})
        on conflict (idempotency_key) do nothing returning *`;
    }
    case "social-batch": {
      required(p, ["brief", "drafts"]);
      if (!Array.isArray(p.drafts) || p.drafts.length !== 4) throw new Error("social-batch exige exactement 4 brouillons");
      const platforms = new Set(p.drafts.map((d) => String(d.plateforme).toLowerCase()));
      for (const expected of ["facebook", "instagram", "linkedin", "x"]) {
        if (!platforms.has(expected)) throw new Error(`Plateforme manquante: ${expected}`);
      }
      const [brief] = await tx`
        insert into content_brief (decision_id, contenu, version)
        values (${p.decisionId ?? null}, ${p.brief}, ${p.version ?? 1}) returning id`;
      const rows = [];
      for (const draft of p.drafts) {
        required(draft, ["plateforme", "texte"]);
        const [row] = await tx`
          insert into social_draft
            (brief_id, plateforme, texte, horaire_recommande, statut, version)
          values (${brief.id}, ${String(draft.plateforme).toLowerCase()}, ${draft.texte},
            ${draft.horaireRecommande ?? null}, 'pending', ${p.version ?? 1}) returning *`;
        rows.push(row);

        if (draft.media !== undefined) {
          if (!draft.media || typeof draft.media !== "object" || Array.isArray(draft.media)) {
            throw new Error("Le brief média doit être un objet");
          }
          const mediaType = String(draft.media.type ?? "").toLowerCase();
          const productionMode = String(draft.media.productionMode ?? "").toLowerCase();
          if (!["image", "video"].includes(mediaType)) throw new Error("Type média invalide");
          if (!["ai", "human"].includes(productionMode)) throw new Error("Mode de production média invalide");
          if (mediaType === "image") required(draft.media, ["prompt", "ratio", "altText"]);
          if (mediaType === "video") required(draft.media, ["script", "visualDirections", "ratio", "altText"]);

          const requestKey = `contentAssetRequest:socialDraft:${row.id}:v${p.version ?? 1}`;
          const request = {
            eventType: "content.asset.requested.v1",
            eventVersion: 1,
            idempotencyKey: requestKey,
            resource: {
              type: "socialDraft",
              id: row.id,
              briefId: brief.id,
              platform: String(draft.plateforme).toLowerCase(),
              version: p.version ?? 1,
            },
            asset: {
              type: mediaType,
              productionMode,
              prompt: draft.media.prompt ?? null,
              script: draft.media.script ?? null,
              visualDirections: draft.media.visualDirections ?? null,
              ratio: draft.media.ratio,
              altText: draft.media.altText,
            },
          };
          await tx`
            insert into automation_run (job_name, idempotency_key, statut, input)
            values ('n8n:content.asset.requested.v1', ${requestKey}, 'pending', ${tx.json(request)})
            on conflict (idempotency_key) do nothing`;
        }
      }
      return rows;
    }
    case "article-draft": {
      required(p, ["titre", "contenuMarkdown"]);
      const [brief] = await tx`
        insert into content_brief (decision_id, contenu, version)
        values (${p.decisionId ?? null}, ${p.brief ?? p.titre}, ${p.version ?? 1}) returning id`;
      const articles = await tx`
        insert into article_draft
          (brief_id, source_article_id, langue, titre, slug, contenu_markdown, meta_titre, meta_desc, statut, version)
        values (${brief.id}, ${p.sourceArticleId ?? null}, ${p.langue ?? "fr"}, ${p.titre}, ${p.slug ?? null}, ${p.contenuMarkdown},
          ${p.metaTitre ?? null}, ${p.metaDesc ?? null}, 'pending', ${p.version ?? 1}) returning *`;
      const article = articles[0];

      if (p.media !== undefined) {
        if (!p.media || typeof p.media !== "object" || Array.isArray(p.media)) throw new Error("Le brief média article doit être un objet");
        const mediaType = String(p.media.type ?? "").toLowerCase();
        const productionMode = String(p.media.productionMode ?? "").toLowerCase();
        if (!["image", "video"].includes(mediaType)) throw new Error("Type média article invalide");
        if (!["ai", "human"].includes(productionMode)) throw new Error("Mode de production média article invalide");
        if (mediaType === "image") required(p.media, ["prompt", "ratio", "altText"]);
        if (mediaType === "video") required(p.media, ["script", "visualDirections", "ratio", "altText"]);
        const requestKey = `contentAssetRequest:articleDraft:${article.id}:v${p.version ?? 1}`;
        const request = {
          eventType: "content.asset.requested.v1",
          eventVersion: 1,
          idempotencyKey: requestKey,
          resource: { type: "articleDraft", id: article.id, briefId: brief.id, version: p.version ?? 1 },
          asset: {
            type: mediaType,
            productionMode,
            prompt: p.media.prompt ?? null,
            script: p.media.script ?? null,
            visualDirections: p.media.visualDirections ?? null,
            ratio: p.media.ratio,
            altText: p.media.altText,
          },
        };
        await tx`
          insert into automation_run (job_name, idempotency_key, statut, input)
          values ('n8n:content.asset.requested.v1', ${requestKey}, 'pending', ${tx.json(request)})
          on conflict (idempotency_key) do nothing`;
      }
      return articles;
    }
    case "repository-analysis": {
      required(p, ["githubUrl", "rapportMarkdown"]);
      return tx`
        insert into repository_analysis
          (github_url, rapport_markdown, score_securite, commit_sha, licence_detectee,
           execution_dynamique, statut)
        values (${p.githubUrl}, ${p.rapportMarkdown}, ${p.scoreSecurite ?? null},
          ${p.commitSha ?? null}, ${p.licenceDetectee ?? null}, false, 'pending') returning *`;
    }
    case "message-draft": {
      required(p, ["sujet", "contenu", "destinataireEmail"]);
      return tx`
        insert into message_draft (sujet, contenu, destinataire_email, statut)
        values (${p.sujet}, ${p.contenu}, ${p.destinataireEmail}, 'pending') returning *`;
    }
    case "event-opportunity": {
      required(p, ["titre", "description"]);
      return tx`
        insert into event_opportunity (source_url, titre, description, faisabilite, statut)
        values (${p.sourceUrl ?? null}, ${p.titre}, ${p.description}, ${p.faisabilite ?? null}, 'pending') returning *`;
    }
    case "event-content-plan": {
      required(p, ["eventId", "phase", "contenu"]);
      if (!["avant", "pendant", "apres"].includes(p.phase)) throw new Error("Phase Events invalide");
      return tx`
        insert into event_content_plan (event_id, phase, contenu)
        values (${p.eventId}, ${p.phase}, ${p.contenu}) returning *`;
    }
    case "performance-insight": {
      required(p, ["typeSource", "sourceId", "analyse"]);
      const [insight] = await tx`
        insert into performance_insight (type_source, source_id, analyse)
        values (${p.typeSource}, ${p.sourceId}, ${p.analyse}) returning *`;
      if (p.proposition) {
        await tx`insert into optimization_proposal (insight_id, proposition, statut)
          values (${insight.id}, ${p.proposition}, 'pending')`;
      }
      return [insight];
    }
    default:
      throw new Error(`Entité non autorisée: ${entity}`);
  }
}

async function health() {
  const rows = await sql`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_name = any(${REQUIRED_TABLES})`;
  const present = new Set(rows.map((r) => r.table_name));
  const missing = REQUIRED_TABLES.filter((name) => !present.has(name));
  const migrations = await sql`select count(*)::int as count from drizzle.__drizzle_migrations`;
  return { ok: missing.length === 0, present: present.size, required: REQUIRED_TABLES.length, missing, migrations: migrations[0]?.count ?? 0 };
}

async function main() {
  const [command, name, ...rest] = process.argv.slice(2);
  if (command === "health") {
    const result = await health();
    console.log(JSON.stringify(result, null, 2));
    if (!result.ok) process.exitCode = 2;
    return;
  }
  if (command === "list") {
    if (!(name in QUEUES)) throw new Error(`File inconnue: ${name}`);
    console.log(JSON.stringify(await QUEUES[name](), null, 2));
    return;
  }
  if (command === "write") {
    const inputIndex = rest.indexOf("--input");
    const payload = await readPayload(inputIndex >= 0 ? rest[inputIndex + 1] : undefined);
    const jobName = String(payload.jobName ?? name);
    const idempotencyKey = keyFor(jobName, name, payload);
    const claimed = await sql`
      insert into automation_run (job_name, idempotency_key, statut, input)
      values (${jobName}, ${idempotencyKey}, 'running', ${sql.json(payload)})
      on conflict (idempotency_key) do update
        set statut='running', input=excluded.input, erreur=null, finished_at=null, started_at=now()
        where automation_run.statut='failed'
      returning id`;
    if (claimed.length === 0) {
      console.log(JSON.stringify({ ok: true, duplicate: true, idempotencyKey }));
      return;
    }
    try {
      const result = await sql.begin((tx) => writeEntity(tx, name, payload));
      await sql`update automation_run set statut='completed', output=${sql.json(result)}, finished_at=now()
        where id=${claimed[0].id}`;
      await sql`insert into audit_log (actor_type, action, resource_type, metadata)
        values ('agent', 'automation.write', ${name}, ${sql.json({ jobName, idempotencyKey })})`;
      const rows = Array.isArray(result) ? result : [result];
      const summary = { count: rows.length, ids: rows.map((row) => row?.id).filter(Boolean) };
      console.log(JSON.stringify({ ok: true, duplicate: false, idempotencyKey, result: summary }, null, 2));
    } catch (error) {
      await sql`update automation_run set statut='failed', erreur=${String(error)}, finished_at=now()
        where id=${claimed[0].id}`;
      throw error;
    }
    return;
  }
  console.log("Usage: automation-worker.mjs health | list <queue> | write <entity> [--input file.json]");
  process.exitCode = command ? 2 : 0;
}

try {
  await main();
} catch (error) {
  console.error(JSON.stringify({ ok: false, error: String(error) }));
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
