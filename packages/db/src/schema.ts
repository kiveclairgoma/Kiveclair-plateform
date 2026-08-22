import {
  pgTable,
  serial,
  text,
  varchar,
  integer,
  boolean,
  timestamp,
  jsonb,
  date,
  pgEnum,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * Source de vérité du schéma Postgres Kiveclair (hébergé dans Dokploy en prod,
 * docker-compose en local). Toute contribution publique passe par le statut
 * `pending` avant affichage ; la décision (montant/soutien) est fixée
 * arbitrairement par Kiveclair — jamais affichée en grille publique.
 */

export const statutModeration = pgEnum("statut_moderation", ["pending", "approved", "rejected"]);
export const pilierEnum = pgEnum("pilier", [
  "bitcoin",
  "ia",
  "open_source",
  "entrepreneuriat",
]);
export const typeEvenementEnum = pgEnum("type_evenement", [
  "meetup",
  "conference",
  "hackathon",
  "atelier",
]);
export const roleMembreEnum = pgEnum("role_membre", ["membre", "lead", "formateur", "hq", "admin"]);

// ───────────────────────── Communauté & auth ─────────────────────────
export const membre = pgTable("membre", {
  id: serial("id").primaryKey(),
  nom: varchar("nom", { length: 120 }).notNull(),
  email: varchar("email", { length: 180 }).notNull().unique(),
  bio: text("bio"),
  poles: jsonb("poles").$type<string[]>().default([]),
  badges: jsonb("badges").$type<string[]>().default([]),
  role: roleMembreEnum("role").default("membre").notNull(),
  dateAdhesion: timestamp("date_adhesion").defaultNow().notNull(),
  statut: statutModeration("statut").default("pending").notNull(),
}, (t) => ({
  statusDateIdx: index("membre_status_date_idx").on(t.statut, t.dateAdhesion, t.id),
}));

export const partenaire = pgTable("partenaire", {
  id: serial("id").primaryKey(),
  nom: varchar("nom", { length: 160 }).notNull(),
  type: varchar("type", { length: 80 }),
  logoUrl: text("logo_url"),
  url: text("url"),
  thematique: pilierEnum("thematique"),
  statut: statutModeration("statut").default("pending").notNull(),
  motif: text("motif"),
});

// ───────────────────────── Academy (P1) ─────────────────────────
export const parcours = pgTable("parcours", {
  id: serial("id").primaryKey(),
  titre: varchar("titre", { length: 200 }).notNull(),
  slug: varchar("slug", { length: 220 }).notNull().unique(),
  pilier: pilierEnum("pilier").notNull(),
  niveau: varchar("niveau", { length: 40 }).notNull(),
  langue: varchar("langue", { length: 8 }).default("fr").notNull(),
  description: text("description"),
  cover: text("cover"),
  auteurId: integer("auteur_id").references(() => membre.id),
  statut: statutModeration("statut").default("pending").notNull(),
});

export const module = pgTable("module", {
  id: serial("id").primaryKey(),
  parcoursId: integer("parcours_id").references(() => parcours.id).notNull(),
  titre: varchar("titre", { length: 200 }).notNull(),
  ordre: integer("ordre").notNull().default(0),
});

export const lecon = pgTable("lecon", {
  id: serial("id").primaryKey(),
  moduleId: integer("module_id").references(() => module.id).notNull(),
  titre: varchar("titre", { length: 200 }).notNull(),
  type: varchar("type", { length: 40 }).notNull(),
  contenu: text("contenu"),
  mediaUrl: text("media_url"),
  ressources: jsonb("ressources").$type<string[]>().default([]),
  ordre: integer("ordre").notNull().default(0),
});

export const quiz = pgTable("quiz", {
  id: serial("id").primaryKey(),
  moduleId: integer("module_id").references(() => module.id).notNull(),
  questionsJson: jsonb("questions_json").notNull(),
});

export const progression = pgTable("progression", {
  id: serial("id").primaryKey(),
  membreId: integer("membre_id").references(() => membre.id).notNull(),
  leconId: integer("lecon_id").references(() => lecon.id).notNull(),
  complete: boolean("complete").default(false),
  date: timestamp("date").defaultNow(),
});

export const certificat = pgTable("certificat", {
  id: serial("id").primaryKey(),
  membreId: integer("membre_id").references(() => membre.id).notNull(),
  parcoursId: integer("parcours_id").references(() => parcours.id).notNull(),
  urlPdf: text("url_pdf"),
  date: timestamp("date").defaultNow().notNull(),
});

// ───────────────────────── Open Hub (P2) ─────────────────────────
export const outil = pgTable("outil", {
  id: serial("id").primaryKey(),
  nom: varchar("nom", { length: 160 }).notNull(),
  type: varchar("type", { length: 40 }).notNull(), // outil | skill
  description: text("description"),
  readme: text("readme"),
  langage: varchar("langage", { length: 60 }),
  tags: jsonb("tags").$type<string[]>().default([]),
  licence: varchar("licence", { length: 40 }),
  githubUrl: text("github_url"),
  stars: integer("stars").default(0),
  auteurId: integer("auteur_id").references(() => membre.id),
  statut: statutModeration("statut").default("pending").notNull(),
  motif: text("motif"),
}, (t) => ({
  statusIdIdx: index("outil_status_id_idx").on(t.statut, t.id),
}));

// ───────────────────────── Events & Activités (P5) + Community (P3) ─────────────────────────
export const evenement = pgTable("evenement", {
  id: serial("id").primaryKey(),
  titre: varchar("titre", { length: 200 }).notNull(),
  type: typeEvenementEnum("type").notNull(),
  pilier: pilierEnum("pilier"),
  region: varchar("region", { length: 100 }),
  ville: varchar("ville", { length: 100 }),
  lieu: varchar("lieu", { length: 200 }),
  date: timestamp("date").notNull(),
  description: text("description"),
  afficheUrl: text("affiche_url"),
  intervenants: jsonb("intervenants").$type<string[]>().default([]),
  lienInscription: text("lien_inscription"),
  statut: statutModeration("statut").default("pending").notNull(),
}, (t) => ({
  statusDateIdx: index("evenement_status_date_idx").on(t.statut, t.date, t.id),
}));

export const inscriptionEvt = pgTable("inscription_evt", {
  id: serial("id").primaryKey(),
  evenementId: integer("evenement_id").references(() => evenement.id).notNull(),
  membreId: integer("membre_id").references(() => membre.id),
  email: varchar("email", { length: 180 }).notNull(),
  qrCode: text("qr_code"),
  date: timestamp("date").defaultNow().notNull(),
}, (t) => ({
  eventDateIdx: index("inscription_evt_event_date_idx").on(t.evenementId, t.date, t.id),
}));

// ───────────────────────── Espace ressources meetups (email gate) ─────────────────────────
// Ressources (présentations) publiées après chaque meetup : accès après renseignement
// d'un email (cookie), fichiers servis hors `public/` par les routes API protégées.
export const ressourceMeetup = pgTable("ressource_meetup", {
  id: serial("id").primaryKey(),
  evenementId: integer("evenement_id").references(() => evenement.id),
  slug: varchar("slug", { length: 160 }).notNull().unique(),
  titre: varchar("titre", { length: 200 }).notNull(),
  description: text("description"),
  htmlPath: text("html_path").notNull(), // relatif au dossier presentations/ (ex: meetup-08-08-2026/presentation.html)
  pdfPath: text("pdf_path").notNull(), // relatif au dossier presentations/ (ex. meetup-08-08-2026/presentation.pdf)
  datePub: timestamp("date_pub").defaultNow().notNull(),
  statut: statutModeration("statut").default("pending").notNull(),
}, (t) => ({
  statusDateIdx: index("ressource_meetup_status_date_idx").on(t.statut, t.datePub, t.id),
}));

// Emails collectés par le gate des ressources — base des futures campagnes emailing.
export const abonneEmail = pgTable("abonne_email", {
  id: serial("id").primaryKey(),
  email: varchar("email", { length: 180 }).notNull().unique(),
  source: varchar("source", { length: 80 }).default("ressources").notNull(),
  optinNewsletter: boolean("optin_newsletter").default(true).notNull(),
  jeton: varchar("jeton", { length: 64 }).unique(), // jeton d'accès aux ressources (cookie + lien de rappel)
  date: timestamp("date").defaultNow().notNull(),
}, (t) => ({
  dateIdx: index("abonne_email_date_idx").on(t.date, t.id),
}));

export const candidatureEvt = pgTable("candidature_evt", {
  id: serial("id").primaryKey(),
  membreId: integer("membre_id").references(() => membre.id), // nullable : soumission publique sans login
  region: varchar("region", { length: 100 }).notNull(),
  ville: varchar("ville", { length: 100 }),
  theme: pilierEnum("theme").notNull(),
  typeEvent: typeEvenementEnum("type_event").notNull(),
  publicCible: varchar("public_cible", { length: 120 }),
  date: timestamp("date"),
  coutEstimePorteur: integer("cout_estime_porteur"), // chiffré par le porteur, JAMAIS affiché en grille
  dossier: text("dossier").notNull(),
  statut: statutModeration("statut").default("pending").notNull(),
  montantAccorde: integer("montant_accorde"), // fixé arbitrairement par Kiveclair
  rapportUrl: text("rapport_url"),
}, (t) => ({
  statusDateIdx: index("candidature_evt_status_date_idx").on(t.statut, t.date, t.id),
}));

export const projetCommunaute = pgTable("projet_communaute", {
  id: serial("id").primaryKey(),
  membreId: integer("membre_id").references(() => membre.id), // nullable : soumission publique sans login
  titre: varchar("titre", { length: 200 }).notNull(),
  thematique: pilierEnum("thematique").notNull(),
  description: text("description").notNull(),
  impactVise: text("impact_vise"),
  etape: varchar("etape", { length: 80 }),
  typeSoutien: jsonb("type_soutien").$type<string[]>().default([]),
  coutEstimePorteur: integer("cout_estime_porteur"), // chiffré par le porteur
  statut: statutModeration("statut").default("pending").notNull(),
  montantAccorde: integer("montant_accorde"), // fixé arbitrairement par Kiveclair
  rapportUrl: text("rapport_url"),
  siteUrl: text("site_url"), // lien public du projet (site ou page officielle)
}, (t) => ({
  statusIdIdx: index("projet_communaute_status_id_idx").on(t.statut, t.id),
}));

export const taskForce = pgTable("task_force", {
  id: serial("id").primaryKey(),
  titre: varchar("titre", { length: 200 }).notNull(),
  pole: varchar("pole", { length: 60 }),
  description: text("description"),
  statut: statutModeration("statut").default("pending").notNull(),
});

export const candidatureTf = pgTable("candidature_tf", {
  id: serial("id").primaryKey(),
  taskForceId: integer("task_force_id").references(() => taskForce.id).notNull(),
  membreId: integer("membre_id").references(() => membre.id).notNull(),
  statut: statutModeration("statut").default("pending").notNull(),
});

// ───────────────────────── Media (P4) ─────────────────────────
export const article = pgTable("article", {
  id: serial("id").primaryKey(),
  titre: varchar("titre", { length: 240 }).notNull(),
  slug: varchar("slug", { length: 260 }).notNull().unique(),
  contenu: text("contenu").notNull(),
  categorie: varchar("categorie", { length: 80 }),
  coverImage: text("cover_image").notNull(),
  auteurId: integer("auteur_id").references(() => membre.id),
  datePub: timestamp("date_pub").defaultNow(),
  statut: statutModeration("statut").default("pending").notNull(),
}, (t) => ({
  statusDateIdx: index("article_status_date_idx").on(t.statut, t.datePub, t.id),
}));

export const veille = pgTable("veille", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(),
  source: varchar("source", { length: 160 }),
  titre: varchar("titre", { length: 240 }).notNull(),
  resume: text("resume"),
  liens: jsonb("liens").$type<string[]>().default([]),
  statut: statutModeration("statut").default("pending").notNull(),
}, (t) => ({
  statusDateIdx: index("veille_status_date_idx").on(t.statut, t.date, t.id),
}));

export const media = pgTable("media", {
  id: serial("id").primaryKey(),
  type: varchar("type", { length: 40 }).notNull(), // photo | video | short
  titre: varchar("titre", { length: 200 }),
  url: text("url").notNull(),
  eventId: integer("event_id").references(() => evenement.id),
  date: timestamp("date").defaultNow(),
});

export const postSocial = pgTable("post_social", {
  id: serial("id").primaryKey(),
  contenuType: varchar("contenu_type", { length: 40 }),
  contenuId: integer("contenu_id"),
  reseau: varchar("reseau", { length: 40 }).notNull(),
  statut: statutModeration("statut").default("pending").notNull(),
  datePlanifiee: timestamp("date_planifiee"),
  dateEnvoi: timestamp("date_envoi"),
});

// ───────────────────────── Bitcoin ─────────────────────────
export const commerce = pgTable("commerce", {
  id: serial("id").primaryKey(),
  nom: varchar("nom", { length: 160 }).notNull(),
  ville: varchar("ville", { length: 100 }),
  lat: varchar("lat", { length: 20 }),
  lng: varchar("lng", { length: 20 }),
  moyensPaiement: jsonb("moyens_paiement").$type<string[]>().default([]),
  statut: statutModeration("statut").default("pending").notNull(),
});

// ───────────────────────── Transversal ─────────────────────────
export const temoignage = pgTable("temoignage", {
  id: serial("id").primaryKey(),
  auteur: varchar("auteur", { length: 160 }).notNull(),
  role: varchar("role", { length: 100 }),
  texte: text("texte").notNull(),
  photoUrl: text("photo_url"),
  statut: statutModeration("statut").default("pending").notNull(),
});

export type * from "./schema";
