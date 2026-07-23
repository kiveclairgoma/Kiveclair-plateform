import {
  bigint,
  boolean,
  index,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { membre } from "./schema.ts";

/**
 * Données historiques de l'ancien back-office Teem.
 *
 * Les tables sont volontairement préfixées et additives : elles conservent les
 * UUID Supabase comme clés stables sans entrer en collision avec le modèle de
 * la plateforme. `teem_legacy_identity` fait le pont vers `membre`/`account`.
 */
export const teemLegacyIdentity = pgTable(
  "teem_legacy_identity",
  {
    id: uuid("id").primaryKey(),
    membreId: integer("membre_id").references(() => membre.id).notNull().unique(),
    email: varchar("email", { length: 200 }).notNull().unique(),
    legacyRole: varchar("legacy_role", { length: 80 }).notNull(),
    name: varchar("name", { length: 200 }).notNull(),
    initials: varchar("initials", { length: 20 }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    importedAt: timestamp("imported_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({ roleIdx: index("teem_legacy_identity_role_idx").on(t.legacyRole) }),
);

export const teemEvent = pgTable(
  "teem_event",
  {
    id: uuid("id").primaryKey(),
    dateStr: text("date_str").notNull(),
    pole: text("pole").notNull(),
    sujet: text("sujet"),
    intervenant: text("intervenant"),
    lieu: text("lieu"),
    statut: text("statut").default("tbd"),
    monthKey: text("month_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by").references(() => teemLegacyIdentity.id),
  },
  (t) => ({ monthIdx: index("teem_event_month_idx").on(t.monthKey, t.createdAt) }),
);

export const teemTask = pgTable(
  "teem_task",
  {
    id: uuid("id").primaryKey(),
    titre: text("titre").notNull(),
    detail: text("detail"),
    responsable: text("responsable"),
    deadline: text("deadline"),
    urgent: boolean("urgent").default(false),
    statut: text("statut").default("todo"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by").references(() => teemLegacyIdentity.id),
  },
  (t) => ({ statusIdx: index("teem_task_status_idx").on(t.statut, t.createdAt) }),
);

export const teemTransaction = pgTable(
  "teem_transaction",
  {
    id: uuid("id").primaryKey(),
    dateStr: text("date_str").notNull(),
    description: text("description").notNull(),
    montant: numeric("montant").notNull(),
    type: text("type").notNull(),
    categorie: text("categorie"),
    par: text("par").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by").references(() => teemLegacyIdentity.id),
  },
  (t) => ({ dateIdx: index("teem_transaction_date_idx").on(t.createdAt) }),
);

export const teemSwap = pgTable(
  "teem_swap",
  {
    id: uuid("id").primaryKey(),
    dateStr: text("date_str").notNull(),
    btcAmount: numeric("btc_amount").notNull(),
    usdtAmount: numeric("usdt_amount").notNull(),
    par: text("par").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by").references(() => teemLegacyIdentity.id),
  },
  (t) => ({ dateIdx: index("teem_swap_date_idx").on(t.createdAt) }),
);

export const teemSetting = pgTable("teem_setting", {
  id: uuid("id").primaryKey(),
  key: text("key").notNull().unique(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
});

/** Secret Vault authentifié (AEAD). Aucune colonne de mot de passe en clair. */
export const teemVaultEntry = pgTable("teem_vault_entry", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  username: text("username").notNull(),
  type: text("type").notNull(),
  accessRoles: text("access_roles").array().notNull(),
  ciphertext: text("ciphertext").notNull(),
  iv: text("iv").notNull(),
  authTag: text("auth_tag").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const teemDocument = pgTable(
  "teem_document",
  {
    id: uuid("id").primaryKey(),
    title: text("title").notNull(),
    category: text("category").default("Autre").notNull(),
    filePath: text("file_path").notNull(),
    fileName: text("file_name").notNull(),
    visibleTo: text("visible_to").array().default(["all"]).notNull(),
    uploadedBy: uuid("uploaded_by").references(() => teemLegacyIdentity.id),
    createdAt: timestamp("created_at", { withTimezone: true }),
  },
  (t) => ({ uploadedIdx: index("teem_document_uploaded_idx").on(t.uploadedBy, t.createdAt) }),
);

export const teemSignedDocument = pgTable("teem_signed_document", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
  filePath: text("file_path").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  createdBy: uuid("created_by").references(() => teemLegacyIdentity.id),
});

export const teemInvitation = pgTable(
  "teem_invitation",
  {
    id: uuid("id").primaryKey(),
    email: text("email").notNull(),
    role: text("role").notNull(),
    title: text("title").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => ({ emailUid: uniqueIndex("teem_invitation_email_uidx").on(t.email) }),
);

export const teemProposition = pgTable(
  "teem_proposition",
  {
    id: uuid("id").primaryKey(),
    titre: text("titre").notNull(),
    description: text("description").notNull(),
    statut: text("statut").default("en attente").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by").references(() => teemLegacyIdentity.id),
  },
  (t) => ({ statusIdx: index("teem_proposition_status_idx").on(t.statut, t.createdAt) }),
);

export const teemComment = pgTable(
  "teem_comment",
  {
    id: uuid("id").primaryKey(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    createdBy: uuid("created_by").references(() => teemLegacyIdentity.id),
  },
  (t) => ({ entityIdx: index("teem_comment_entity_idx").on(t.entityType, t.entityId, t.createdAt) }),
);

/** Tokens OAuth enveloppés en AEAD ; refresh absent = trois colonnes nulles. */
export const teemGoogleToken = pgTable("teem_google_token", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id").references(() => teemLegacyIdentity.id).notNull().unique(),
  accessTokenCiphertext: text("access_token_ciphertext").notNull(),
  accessTokenIv: text("access_token_iv").notNull(),
  accessTokenAuthTag: text("access_token_auth_tag").notNull(),
  refreshTokenCiphertext: text("refresh_token_ciphertext"),
  refreshTokenIv: text("refresh_token_iv"),
  refreshTokenAuthTag: text("refresh_token_auth_tag"),
  expiryDate: bigint("expiry_date", { mode: "number" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});
