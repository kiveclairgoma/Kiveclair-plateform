/**
 * Logique de modération — portage du HQ (Next.js) vers Astro, sur le MÊME Postgres.
 * Gracieux : si la base est indisponible, les fonctions renvoient des valeurs neutres
 * (compteurs à 0, listes vides, enabled=false) plutôt que de crasher.
 */
import {
  db,
  schema,
  eq,
  desc,
  and,
  lt,
  count,
  clampPageSize,
  toCursorPage,
  type CursorPage,
} from "@kiveclair/db";
import {
  buildPublicationEvent,
  dispatchPublicationWebhook,
  type PublicationApprovedEvent,
} from "./publication-webhook";
import { articlePublicationErrors } from "./article-publication.mjs";

export type PendingKind =
  | "evenement"
  | "outil"
  | "partenaire"
  | "candidatureEvt"
  | "projetCommunaute"
  | "article"
  | "veille"
  | "parcours"
  | "temoignage"
  | "speakerApplication"
  | "meetupOrganizerApplication"
  | "editorialCandidate"
  | "socialDraft"
  | "articleDraft"
  | "optimizationProposal"
  | "messageDraft"
  | "eventOpportunity";

export const KIND_LABELS: Record<PendingKind, string> = {
  evenement: "Événements publiés",
  outil: "Outils & Skills (Open Hub)",
  partenaire: "Partenaires",
  candidatureEvt: "Événements proposés",
  projetCommunaute: "Projets communautaires",
  article: "Articles (Media)",
  veille: "Veille IA",
  parcours: "Parcours Academy",
  temoignage: "Témoignages",
  speakerApplication: "Candidatures Speakers",
  meetupOrganizerApplication: "Organisateurs Locaux",
  editorialCandidate: "Sélection éditoriale",
  socialDraft: "Brouillons réseaux sociaux",
  articleDraft: "Brouillons d’articles",
  optimizationProposal: "Propositions d’optimisation",
  messageDraft: "Brouillons de messages",
  eventOpportunity: "Opportunités Events",
};

const TABLE_MAP: Record<PendingKind, any> = {
  evenement: schema.evenement,
  outil: schema.outil,
  partenaire: schema.partenaire,
  candidatureEvt: schema.candidatureEvt,
  projetCommunaute: schema.projetCommunaute,
  article: schema.article,
  veille: schema.veille,
  parcours: schema.parcours,
  temoignage: schema.temoignage,
  speakerApplication: schema.speakerApplication,
  meetupOrganizerApplication: schema.meetupOrganizerApplication,
  editorialCandidate: schema.editorialCandidate,
  socialDraft: schema.socialDraft,
  articleDraft: schema.articleDraft,
  optimizationProposal: schema.optimizationProposal,
  messageDraft: schema.messageDraft,
  eventOpportunity: schema.eventOpportunity,
};

const KIND_SCOPES: Record<PendingKind, string> = {
  evenement: "events",
  outil: "hub",
  partenaire: "community",
  candidatureEvt: "events",
  projetCommunaute: "community",
  article: "media",
  veille: "media",
  parcours: "media",
  temoignage: "community",
  speakerApplication: "events",
  meetupOrganizerApplication: "events",
  editorialCandidate: "media",
  socialDraft: "media",
  articleDraft: "media",
  optimizationProposal: "media",
  messageDraft: "hub",
  eventOpportunity: "events",
};

export const ALL_KINDS = Object.keys(TABLE_MAP) as PendingKind[];

export interface QueuedPublication {
  runId: number;
  event: PublicationApprovedEvent;
}

export interface ModerationResult {
  row?: Record<string, unknown>;
  publication?: QueuedPublication;
}

export function moderationTable(kind: PendingKind): any {
  return TABLE_MAP[kind];
}

function publicationActorRole(role: string): "lead" | "admin" | "hq" {
  if (role === "lead" || role === "admin" || role === "hq") return role;
  throw new Error("PUBLICATION_ACTOR_ROLE_INVALID");
}

export async function allowedKinds(membreId: number, role: string): Promise<PendingKind[]> {
  if (role === "hq" || role === "admin") return ALL_KINDS;
  if (role !== "lead") return [];
  try {
    const assignments = await db
      .select({ scope: schema.roleAssignment.scope })
      .from(schema.roleAssignment)
      .where(and(eq(schema.roleAssignment.membreId, membreId), eq(schema.roleAssignment.active, true)));
    const scopes = new Set(assignments.map((assignment) => assignment.scope));
    return ALL_KINDS.filter((kind) => scopes.has(KIND_SCOPES[kind]));
  } catch {
    return [];
  }
}

export async function canModerateKind(
  membreId: number,
  role: string,
  kind: PendingKind,
): Promise<boolean> {
  if (role === "hq" || role === "admin") return true;
  if (role !== "lead") return false;
  const rows = await db
    .select({ id: schema.roleAssignment.id })
    .from(schema.roleAssignment)
    .where(
      and(
        eq(schema.roleAssignment.membreId, membreId),
        eq(schema.roleAssignment.scope, KIND_SCOPES[kind]),
        eq(schema.roleAssignment.active, true),
      ),
    )
    .limit(1);
  return rows.length === 1;
}

async function isDbUp(): Promise<boolean> {
  try {
    await db.select({ id: schema.membre.id }).from(schema.membre).limit(1);
    return true;
  } catch {
    return false;
  }
}

export async function dbEnabled(): Promise<boolean> {
  return isDbUp();
}

export async function countPending(kinds: PendingKind[]): Promise<Record<string, number>> {
  const result: Record<string, number> = {};
  if (!(await isDbUp())) {
    for (const k of kinds) result[k] = 0;
    return result;
  }
  for (const kind of kinds) {
    try {
      const table = TABLE_MAP[kind];
      const rows = await db.select({ value: count(table.id) }).from(table).where(eq(table.statut, "pending"));
      result[kind] = Number(rows[0]?.value ?? 0);
    } catch {
      result[kind] = 0;
    }
  }
  return result;
}

export async function listPendingPage(
  kind: PendingKind,
  options: { limit?: number; cursor?: number; status?: "pending" | "approved" | "rejected" } = {},
): Promise<CursorPage<any>> {
  const pageSize = clampPageSize(options.limit, 50, 100);
  const status = options.status ?? "pending";
  if (!(await isDbUp())) return { rows: [] };
  try {
    const table = TABLE_MAP[kind];
    const where = options.cursor
      ? and(eq(table.statut, status), lt(table.id, options.cursor))
      : eq(table.statut, status);
    const rows = (await db
      .select()
      .from(table)
      .where(where)
      .orderBy(desc(table.id))
      .limit(pageSize + 1)) as any[];
    return toCursorPage(rows, pageSize);
  } catch {
    return { rows: [] };
  }
}

export async function listPending(kind: PendingKind, limit = 50): Promise<any[]> {
  return (await listPendingPage(kind, { limit })).rows;
}

export async function setStatus(
  kind: PendingKind,
  id: number,
  statut: "approved" | "rejected",
  actorId: number,
  actorRole: string,
  motif?: string,
): Promise<ModerationResult | null> {
  if (!(await isDbUp())) return null;
  if (statut === "rejected" && !motif) return null;
  try {
    return await db.transaction(async (tx) => {
      const table = TABLE_MAP[kind];
      const before = await tx.select().from(table).where(eq(table.id, id)).limit(1);
      if (before.length !== 1 || before[0].statut !== "pending") return null;
      if (kind === "article" && statut === "approved" && articlePublicationErrors(before[0]).length > 0) return null;

      const payload: Record<string, unknown> = { statut };
      if (motif && "motif" in table) payload.motif = motif;
      const updated = await tx
        .update(table)
        .set(payload)
        .where(and(eq(table.id, id), eq(table.statut, "pending")))
        .returning();
      if (updated.length !== 1) return null;

      if (kind === "speakerApplication" && statut === "approved") {
        const application = updated[0];
        await tx.insert(schema.speakerProfile).values({
          applicationId: application.id,
          membreId: application.membreId,
          titre: application.titrePresentation || application.domaineExpertise || `Speaker #${application.id}`,
          expertises: [application.domaineExpertise, application.pilier].filter(Boolean),
        } as any).onConflictDoNothing();
      }
      if (kind === "meetupOrganizerApplication" && statut === "approved") {
        const application = updated[0];
        await tx.insert(schema.localOrganizerProfile).values({
          applicationId: application.id,
          membreId: application.membreId,
          villeGeree: application.ville,
        } as any).onConflictDoNothing();
      }

      let publication: QueuedPublication | undefined;
      if (statut === "approved" && (kind === "socialDraft" || kind === "articleDraft")) {
        const approved = updated[0] as any;
        const scheduleType = kind === "socialDraft" ? "social" : "blog";
        const schedules = await tx
          .select({ datePrevue: schema.publicationSchedule.datePrevue })
          .from(schema.publicationSchedule)
          .where(
            and(
              eq(schema.publicationSchedule.type, scheduleType),
              eq(schema.publicationSchedule.referenceId, id),
              eq(schema.publicationSchedule.publie, false),
            ),
          )
          .orderBy(desc(schema.publicationSchedule.id))
          .limit(1);
        const scheduledAt = schedules[0]?.datePrevue
          ?? (kind === "socialDraft" ? approved.horaireRecommande ?? null : null);
        let asset: any = null;
        if (kind === "socialDraft" && approved.assetId) {
          const assets = await tx
            .select({
              url: schema.contentAsset.url,
              altText: schema.contentAsset.altText,
              type: schema.contentAsset.type,
            })
            .from(schema.contentAsset)
            .where(eq(schema.contentAsset.id, approved.assetId))
            .limit(1);
          asset = assets[0] ?? null;
        }
        const occurredAt = new Date();
        const actor = { id: actorId, role: publicationActorRole(actorRole) };
        const event = kind === "socialDraft"
          ? buildPublicationEvent({ kind, actor, occurredAt, scheduledAt, row: approved, asset })
          : buildPublicationEvent({ kind, actor, occurredAt, scheduledAt, row: approved });
        const runs = await tx
          .insert(schema.automationRun)
          .values({
            jobName: `n8n:${event.eventType}`,
            idempotencyKey: event.idempotencyKey,
            statut: "pending",
            input: event,
          } as any)
          .onConflictDoNothing()
          .returning({ id: schema.automationRun.id });
        const run = runs[0] ?? (await tx
          .select({ id: schema.automationRun.id })
          .from(schema.automationRun)
          .where(eq(schema.automationRun.idempotencyKey, event.idempotencyKey))
          .limit(1))[0];
        if (!run) throw new Error("PUBLICATION_OUTBOX_NOT_CREATED");
        publication = { runId: run.id, event };
      }

      await tx.insert(schema.auditLog).values({
        actorType: "human",
        actorId,
        action: `moderation.${statut}`,
        resourceType: kind,
        resourceId: id,
        before: before[0],
        after: updated[0],
        metadata: {
          ...(motif ? { motif } : {}),
          ...(publication ? {
            automationRunId: publication.runId,
            eventType: publication.event.eventType,
            idempotencyKey: publication.event.idempotencyKey,
          } : {}),
        },
      } as any);
      return { row: updated[0], publication };
    });
  } catch (error) {
    console.error("[moderation] décision non appliquée", {
      kind,
      id,
      statut,
      error: error instanceof Error ? error.message : "UNKNOWN",
    });
    return null;
  }
}

export async function dispatchQueuedPublication(queued: QueuedPublication): Promise<void> {
  const webhookUrl = process.env.N8N_PUBLICATION_WEBHOOK_URL
    ?? process.env.N8N_AGENT_CONTROL_WEBHOOK_URL
    ?? "";
  const secret = process.env.N8N_WEBHOOK_SECRET ?? "";
  const result = await dispatchPublicationWebhook({
    event: queued.event,
    webhookUrl,
    secret,
    timeoutMs: 5_000,
  });

  if (result.accepted) {
    await db.transaction(async (tx) => {
      await tx
        .update(schema.automationRun)
        .set({
          statut: "completed",
          output: { acceptedByN8n: true, statusCode: result.statusCode },
          erreur: null,
          finishedAt: new Date(),
        } as any)
        .where(eq(schema.automationRun.id, queued.runId));
      await tx.insert(schema.auditLog).values({
        actorType: "system",
        action: "publication.webhook.accepted",
        resourceType: "automation_run",
        resourceId: queued.runId,
        metadata: {
          eventType: queued.event.eventType,
          idempotencyKey: queued.event.idempotencyKey,
          statusCode: result.statusCode,
        },
      } as any);
    });
    return;
  }

  const error = "error" in result ? result.error : "WEBHOOK_UNREACHABLE";
  await db.transaction(async (tx) => {
    await tx
      .update(schema.automationRun)
      .set({
        statut: "pending",
        output: {
          acceptedByN8n: false,
          ...(result.configured && result.statusCode ? { statusCode: result.statusCode } : {}),
        },
        erreur: error,
        finishedAt: null,
      } as any)
      .where(eq(schema.automationRun.id, queued.runId));
    await tx.insert(schema.auditLog).values({
      actorType: "system",
      action: "publication.webhook.pending",
      resourceType: "automation_run",
      resourceId: queued.runId,
      metadata: {
        eventType: queued.event.eventType,
        idempotencyKey: queued.event.idempotencyKey,
        error,
        ...(result.configured && result.statusCode ? { statusCode: result.statusCode } : {}),
      },
    } as any);
  });
  console.error("[publication-webhook] événement conservé en attente", {
    runId: queued.runId,
    eventType: queued.event.eventType,
    error,
    ...(result.configured && result.statusCode ? { statusCode: result.statusCode } : {}),
  });
}

// ───────────────────────── CRM : membres ─────────────────────────
export async function countMembres(): Promise<number> {
  if (!(await isDbUp())) return 0;
  try {
    const rows = await db.select({ value: count(schema.membre.id) }).from(schema.membre);
    return Number(rows[0]?.value ?? 0);
  } catch {
    return 0;
  }
}

export async function countMembresPending(): Promise<number> {
  if (!(await isDbUp())) return 0;
  try {
    const rows = await db
      .select({ value: count(schema.membre.id) })
      .from(schema.membre)
      .where(eq(schema.membre.statut, "pending"));
    return Number(rows[0]?.value ?? 0);
  } catch {
    return 0;
  }
}

export async function listMembresPage(
  options: { limit?: number; cursor?: number } = {},
): Promise<CursorPage<any>> {
  const pageSize = clampPageSize(options.limit, 50, 100);
  if (!(await isDbUp())) return { rows: [] };
  try {
    const rows = (await db
      .select()
      .from(schema.membre)
      .where(options.cursor ? lt(schema.membre.id, options.cursor) : undefined)
      .orderBy(desc(schema.membre.id))
      .limit(pageSize + 1)) as any[];
    return toCursorPage(rows, pageSize);
  } catch {
    return { rows: [] };
  }
}

export async function listMembres(limit = 50): Promise<any[]> {
  return (await listMembresPage({ limit })).rows;
}

export async function setMembreStatut(
  id: number,
  statut: "approved" | "rejected",
  actorId: number,
): Promise<boolean> {
  if (!(await isDbUp())) return false;
  try {
    return await db.transaction(async (tx) => {
      const before = await tx.select().from(schema.membre).where(eq(schema.membre.id, id)).limit(1);
      if (before.length !== 1 || before[0].statut !== "pending") return false;
      const updated = await tx
        .update(schema.membre)
        .set({ statut } as any)
        .where(and(eq(schema.membre.id, id), eq(schema.membre.statut, "pending")))
        .returning();
      if (updated.length !== 1) return false;
      await tx.insert(schema.auditLog).values({
        actorType: "human",
        actorId,
        action: `member.${statut}`,
        resourceType: "membre",
        resourceId: id,
        before: before[0],
        after: updated[0],
        metadata: {},
      } as any);
      return true;
    });
  } catch {
    return false;
  }
}
