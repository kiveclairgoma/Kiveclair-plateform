import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";
import { membre } from "./schema";

/** Attribution de responsabilités limitée à un domaine fonctionnel. */
export const roleAssignment = pgTable(
  "role_assignment",
  {
    id: serial("id").primaryKey(),
    membreId: integer("membre_id").references(() => membre.id).notNull(),
    scope: varchar("scope", { length: 60 }).notNull(),
    role: varchar("role", { length: 60 }).notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    memberScopeRoleUnique: uniqueIndex("role_assignment_member_scope_role_uidx").on(
      t.membreId,
      t.scope,
      t.role,
    ),
    activeScopeIdx: index("role_assignment_active_scope_idx").on(t.active, t.scope),
  }),
);

/** Journal append-only des décisions humaines et écritures d'agents. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: serial("id").primaryKey(),
    actorType: varchar("actor_type", { length: 30 }).notNull(),
    actorId: integer("actor_id").references(() => membre.id),
    action: varchar("action", { length: 80 }).notNull(),
    resourceType: varchar("resource_type", { length: 80 }).notNull(),
    resourceId: integer("resource_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    resourceIdx: index("audit_log_resource_idx").on(t.resourceType, t.resourceId, t.createdAt),
    actorIdx: index("audit_log_actor_idx").on(t.actorType, t.actorId, t.createdAt),
  }),
);

/** Exécution idempotente et observable d'un worker Hermes. */
export const automationRun = pgTable(
  "automation_run",
  {
    id: serial("id").primaryKey(),
    jobName: varchar("job_name", { length: 100 }).notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 180 }).notNull().unique(),
    statut: varchar("statut", { length: 30 }).default("running").notNull(),
    input: jsonb("input"),
    output: jsonb("output"),
    erreur: text("erreur"),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    finishedAt: timestamp("finished_at"),
  },
  (t) => ({
    jobStatusIdx: index("automation_run_job_status_idx").on(t.jobName, t.statut, t.startedAt),
  }),
);

/** État opérationnel visible du registre versionné des agents Hermes. */
export const agentControlState = pgTable(
  "agent_control_state",
  {
    slug: varchar("slug", { length: 80 }).primaryKey(),
    cronjobId: varchar("cronjob_id", { length: 40 }).notNull().unique(),
    statut: varchar("statut", { length: 30 }).default("paused").notNull(),
    desiredStatus: varchar("desired_status", { length: 30 }).default("paused").notNull(),
    lastRunId: integer("last_run_id").references(() => automationRun.id),
    lastCommandBy: integer("last_command_by").references(() => membre.id),
    lastCommandAt: timestamp("last_command_at"),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => ({
    statusIdx: index("agent_control_state_status_idx").on(t.statut, t.updatedAt),
  }),
);

/** Conversation privée entre un opérateur humain et l’orchestrateur IA. */
export const agentConversation = pgTable(
  "agent_conversation",
  {
    id: serial("id").primaryKey(),
    membreId: integer("membre_id").references(() => membre.id).notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => ({
    memberUpdatedIdx: index("agent_conversation_member_updated_idx").on(t.membreId, t.updatedAt, t.id),
  }),
);

/** Messages append-only ; les réponses peuvent référencer leur automation_run. */
export const agentChatMessage = pgTable(
  "agent_chat_message",
  {
    id: serial("id").primaryKey(),
    conversationId: integer("conversation_id").references(() => agentConversation.id).notNull(),
    authorMemberId: integer("author_member_id").references(() => membre.id),
    role: varchar("role", { length: 20 }).notNull(),
    content: text("content").notNull(),
    statut: varchar("statut", { length: 30 }).default("completed").notNull(),
    automationRunId: integer("automation_run_id").references(() => automationRun.id),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    conversationCursorIdx: index("agent_chat_message_conversation_cursor_idx").on(t.conversationId, t.id),
    runIdx: index("agent_chat_message_run_idx").on(t.automationRunId),
  }),
);

/** Avis IA non décisionnel, séparé du statut humain de la ressource. */
export const moderationAnalysis = pgTable(
  "moderation_analysis",
  {
    id: serial("id").primaryKey(),
    resourceType: varchar("resource_type", { length: 80 }).notNull(),
    resourceId: integer("resource_id").notNull(),
    agentVersion: varchar("agent_version", { length: 100 }).notNull(),
    verdict: varchar("verdict", { length: 40 }).notNull(),
    score: integer("score"),
    flags: jsonb("flags").$type<string[]>().default([]),
    rapport: text("rapport").notNull(),
    idempotencyKey: varchar("idempotency_key", { length: 180 }).notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    resourceIdx: index("moderation_analysis_resource_idx").on(t.resourceType, t.resourceId, t.createdAt),
  }),
);
