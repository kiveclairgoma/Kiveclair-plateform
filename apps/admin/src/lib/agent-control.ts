import { randomUUID } from "node:crypto";
import {
  and,
  db,
  desc,
  eq,
  inArray,
  schema,
} from "@kiveclair/db";
import {
  AGENT_REGISTRY,
  allowedChatScopes,
  canControlAgent,
  visibleAgents,
  type AgentAction,
  type AgentDefinition,
} from "./agents";

export interface AgentCard extends AgentDefinition {
  status: string;
  desiredStatus: string;
  lastRunAt: Date | null;
  lastRunStatus: string | null;
  lastRunError: string | null;
}

export async function getMemberScopes(membreId: number): Promise<string[]> {
  const rows = await db
    .select({ scope: schema.roleAssignment.scope })
    .from(schema.roleAssignment)
    .where(and(eq(schema.roleAssignment.membreId, membreId), eq(schema.roleAssignment.active, true)));
  return Array.from(new Set(rows.map((row) => row.scope))).sort();
}

export async function ensureAgentStates(): Promise<void> {
  await db
    .insert(schema.agentControlState)
    .values(AGENT_REGISTRY.map((agent) => ({
      slug: agent.slug,
      cronjobId: agent.cronjobId,
      statut: "paused",
      desiredStatus: "paused",
    })))
    .onConflictDoNothing();
}

function runBelongsToAgent(run: { jobName: string; input: unknown }, slug: string): boolean {
  if (run.jobName === `agent:${slug}` || run.jobName.startsWith(`agent-control:${slug}:`)) return true;
  if (!run.input || typeof run.input !== "object" || Array.isArray(run.input)) return false;
  return (run.input as Record<string, unknown>).agentSlug === slug;
}

export async function listAgentCards(membreId: number, role: string): Promise<{ scopes: string[]; agents: AgentCard[] }> {
  try {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("DB_TIMEOUT")), 1500)
    );
    const fetchWork = (async () => {
      const scopes = role === "lead" ? await getMemberScopes(membreId).catch(() => []) : [];
      const definitions = visibleAgents(role, scopes);
      if (definitions.length === 0) return { scopes, agents: [] };

      try { await ensureAgentStates(); } catch (_) {}
      const slugs = definitions.map((agent) => agent.slug);
      const [states, recentRuns] = await Promise.all([
        db.select().from(schema.agentControlState).where(inArray(schema.agentControlState.slug, slugs)).catch(() => []),
        db
          .select({
            id: schema.automationRun.id,
            jobName: schema.automationRun.jobName,
            statut: schema.automationRun.statut,
            input: schema.automationRun.input,
            erreur: schema.automationRun.erreur,
            startedAt: schema.automationRun.startedAt,
          })
          .from(schema.automationRun)
          .orderBy(desc(schema.automationRun.id))
          .limit(250)
          .catch(() => []),
      ]);
      const stateBySlug = new Map(states.map((state) => [state.slug, state]));

      return {
        scopes,
        agents: definitions.map((agent) => {
          const state = stateBySlug.get(agent.slug);
          const run = recentRuns.find((candidate) => runBelongsToAgent(candidate, agent.slug));
          return {
            ...agent,
            status: state?.statut ?? "paused",
            desiredStatus: state?.desiredStatus ?? "paused",
            lastRunAt: run?.startedAt ?? null,
            lastRunStatus: run?.statut ?? null,
            lastRunError: run?.erreur ?? null,
          };
        }),
      };
    })();

    return await Promise.race([fetchWork, timeout]);
  } catch {
    const definitions = visibleAgents(role, []);
    return {
      scopes: [],
      agents: definitions.map((agent) => ({
        ...agent,
        status: "paused",
        desiredStatus: "paused",
        lastRunAt: null,
        lastRunStatus: null,
        lastRunError: null,
      })),
    };
  }
}

export async function listConversationMessages(membreId: number, conversationId?: number) {
  try {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("DB_TIMEOUT")), 1500)
    );
    const fetchWork = (async () => {
      let resolvedConversationId = conversationId;
      if (resolvedConversationId) {
        const owned = await db
          .select({ id: schema.agentConversation.id })
          .from(schema.agentConversation)
          .where(and(eq(schema.agentConversation.id, resolvedConversationId), eq(schema.agentConversation.membreId, membreId)))
          .limit(1);
        if (owned.length === 0) return { conversationId: null, messages: [] };
      } else {
        const latest = await db
          .select({ id: schema.agentConversation.id })
          .from(schema.agentConversation)
          .where(eq(schema.agentConversation.membreId, membreId))
          .orderBy(desc(schema.agentConversation.updatedAt), desc(schema.agentConversation.id))
          .limit(1);
        resolvedConversationId = latest[0]?.id;
      }
      if (!resolvedConversationId) return { conversationId: null, messages: [] };

      const messages = await db
        .select({
          id: schema.agentChatMessage.id,
          role: schema.agentChatMessage.role,
          content: schema.agentChatMessage.content,
          statut: schema.agentChatMessage.statut,
          metadata: schema.agentChatMessage.metadata,
          createdAt: schema.agentChatMessage.createdAt,
        })
        .from(schema.agentChatMessage)
        .where(eq(schema.agentChatMessage.conversationId, resolvedConversationId))
        .orderBy(schema.agentChatMessage.id)
        .limit(200);
      return { conversationId: resolvedConversationId, messages };
    })();

    return await Promise.race([fetchWork, timeout]);
  } catch {
    return { conversationId: null, messages: [] };
  }
}

export async function listAgentConversations(membreId: number, limit = 30) {
  try {
    return await db
      .select({
        id: schema.agentConversation.id,
        title: schema.agentConversation.title,
        createdAt: schema.agentConversation.createdAt,
        updatedAt: schema.agentConversation.updatedAt,
      })
      .from(schema.agentConversation)
      .where(eq(schema.agentConversation.membreId, membreId))
      .orderBy(desc(schema.agentConversation.updatedAt), desc(schema.agentConversation.id))
      .limit(Math.min(Math.max(limit, 1), 50));
  } catch {
    return [];
  }
}

export async function createChatRequest(params: {
  membreId: number;
  memberRole: string;
  content: string;
  conversationId?: number;
  agentSlug?: string;
}) {
  const scopes = params.memberRole === "lead" ? await getMemberScopes(params.membreId) : [];
  const allowedAgents = visibleAgents(params.memberRole, scopes).map((agent) => agent.slug);
  const chatScopes = allowedChatScopes(params.memberRole, scopes);
  if (allowedAgents.length === 0 || chatScopes.length === 0) throw new Error("CHAT_FORBIDDEN");
  if (params.agentSlug && !allowedAgents.includes(params.agentSlug)) throw new Error("AGENT_FORBIDDEN");
  const targetedAgents = params.agentSlug ? [params.agentSlug] : allowedAgents;

  return db.transaction(async (tx) => {
    let conversationId = params.conversationId;
    if (conversationId) {
      const owned = await tx
        .select({ id: schema.agentConversation.id })
        .from(schema.agentConversation)
        .where(and(eq(schema.agentConversation.id, conversationId), eq(schema.agentConversation.membreId, params.membreId)))
        .limit(1);
      if (owned.length === 0) throw new Error("CONVERSATION_FORBIDDEN");
    } else {
      const created = await tx
        .insert(schema.agentConversation)
        .values({ membreId: params.membreId, title: params.content.slice(0, 157) })
        .returning({ id: schema.agentConversation.id });
      conversationId = created[0].id;
    }

    const idempotencyKey = `agent-chat:${conversationId}:${randomUUID()}`;
    const runs = await tx
      .insert(schema.automationRun)
      .values({
        jobName: "agent-chat",
        idempotencyKey,
        statut: "pending",
        input: {
          conversationId,
          actorId: params.membreId,
          actorRole: params.memberRole,
          allowedAgents: targetedAgents,
          allowedScopes: chatScopes,
          agentSlug: params.agentSlug ?? null,
          instruction: params.content,
        },
      })
      .returning({ id: schema.automationRun.id });
    const messages = await tx
      .insert(schema.agentChatMessage)
      .values({
        conversationId,
        authorMemberId: params.membreId,
        role: "user",
        content: params.content,
        statut: "queued",
        automationRunId: runs[0].id,
        metadata: { allowedAgents: targetedAgents, allowedScopes: chatScopes, agentSlug: params.agentSlug ?? null },
      })
      .returning({ id: schema.agentChatMessage.id });
    await tx
      .update(schema.agentConversation)
      .set({ updatedAt: new Date() })
      .where(eq(schema.agentConversation.id, conversationId));
    await tx.insert(schema.auditLog).values({
      actorType: "human",
      actorId: params.membreId,
      action: "agent.chat.requested",
      resourceType: "agent_conversation",
      resourceId: conversationId,
      metadata: { runId: runs[0].id, messageId: messages[0].id },
    });
    return {
      conversationId,
      messageId: messages[0].id,
      runId: runs[0].id,
      idempotencyKey,
      allowedAgents: targetedAgents,
      allowedScopes: chatScopes,
    };
  });
}

export async function queueAgentCommand(params: {
  actorId: number;
  actorRole: string;
  agentSlug: string;
  action: AgentAction;
  source: "ui" | "chat" | "n8n";
}) {
  const scopes = params.actorRole === "lead" ? await getMemberScopes(params.actorId) : [];
  if (!canControlAgent(params.actorRole, scopes, params.agentSlug)) throw new Error("AGENT_FORBIDDEN");
  const agent = AGENT_REGISTRY.find((candidate) => candidate.slug === params.agentSlug);
  if (!agent) throw new Error("AGENT_UNKNOWN");

  return db.transaction(async (tx) => {
    const idempotencyKey = `agent-control:${params.agentSlug}:${params.action}:${randomUUID()}`;
    const runs = await tx
      .insert(schema.automationRun)
      .values({
        jobName: `agent-control:${params.agentSlug}:${params.action}`,
        idempotencyKey,
        statut: "pending",
        input: {
          agentSlug: params.agentSlug,
          cronjobId: agent.cronjobId,
          action: params.action,
          actorId: params.actorId,
          source: params.source,
        },
      })
      .returning({ id: schema.automationRun.id });
    const desiredStatus = params.action === "pause" ? "paused" : params.action === "resume" ? "active" : undefined;
    await tx
      .insert(schema.agentControlState)
      .values({
        slug: agent.slug,
        cronjobId: agent.cronjobId,
        statut: "paused",
        desiredStatus: desiredStatus ?? "paused",
        lastRunId: runs[0].id,
        lastCommandBy: params.actorId,
        lastCommandAt: new Date(),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: schema.agentControlState.slug,
        set: {
          ...(desiredStatus ? { desiredStatus } : {}),
          lastRunId: runs[0].id,
          lastCommandBy: params.actorId,
          lastCommandAt: new Date(),
          updatedAt: new Date(),
        },
      });
    await tx.insert(schema.auditLog).values({
      actorType: "human",
      actorId: params.actorId,
      action: `agent.${params.action}.requested`,
      resourceType: "agent",
      metadata: { agentSlug: agent.slug, cronjobId: agent.cronjobId, runId: runs[0].id, source: params.source },
    });
    return { runId: runs[0].id, idempotencyKey, agent, scopes };
  });
}
