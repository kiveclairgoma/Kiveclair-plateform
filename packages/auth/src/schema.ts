// Schéma d'authentification maison pour la plateforme Kiveclair (communauté publique).
// Indépendant de HQ (qui utilise Supabase Auth pour l'équipe). Ici on gère les MEMBRES
// de la communauté (adhérents, contributeurs) avec email + mot de passe hashé (bcryptjs).
//
// Les sessions vivent dans le MÊME Postgres que la plateforme -> en prod Dokploy, HQ et
// la plateforme partagent la base. L'auth est volontairement minimale et sans dépendance
// framework (utilisable depuis des routes API Astro en SSR).

import { pgTable, serial, integer, text, varchar, timestamp, index } from "drizzle-orm/pg-core";

// Compte de connexion d'un membre (lié à `membre.id` de la plateforme)
export const account = pgTable(
  "account",
  {
    id: serial("id").primaryKey(),
    membreId: integer("membre_id").notNull().unique(),
    email: varchar("email", { length: 200 }).notNull().unique(),
    // hash bcrypt — jamais de mot de passe en clair
    passwordHash: text("password_hash").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => ({
    emailIdx: index("account_email_idx").on(t.email),
  })
);

// Sessions (cookie httpOnly -> sessionId)
export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(), // UUID v4 généré à la création
    membreId: integer("membre_id").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    expiresAt: timestamp("expires_at").notNull(),
  },
  (t) => ({
    membreIdx: index("session_membre_idx").on(t.membreId),
    expiresIdx: index("session_expires_idx").on(t.expiresAt),
  })
);

export type Account = typeof account.$inferSelect;
export type Session = typeof session.$inferSelect;
