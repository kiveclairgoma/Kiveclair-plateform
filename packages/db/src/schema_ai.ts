import {
  pgTable,
  serial,
  text,
  varchar,
  integer,
  boolean,
  timestamp,
  jsonb,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { statutModeration, membre, article, evenement } from "./schema";

/**
 * FABRIQUE ÉDITORIALE MEDIA
 */

// Matière première brute trouvée par l'Agent Veille
export const editorialSource = pgTable("editorial_source", {
  id: serial("id").primaryKey(),
  url: text("url").notNull(),
  canonicalUrl: text("canonical_url"),
  titre: varchar("titre", { length: 300 }),
  resume: text("resume"),
  auteurSource: varchar("auteur_source", { length: 200 }),
  dateSource: timestamp("date_source"),
  contentHash: varchar("content_hash", { length: 64 }),
  idempotencyKey: varchar("idempotency_key", { length: 160 }).notNull().unique(),
  dateDecouverte: timestamp("date_decouverte").defaultNow().notNull(),
  fiabilite: integer("fiabilite"), // Score 1-10
  tags: jsonb("tags").$type<string[]>().default([]),
}, (t) => ({
  discoveredIdx: index("editorial_source_discovered_idx").on(t.dateDecouverte),
}));

// Shortlist présentée à l'humain
export const editorialCandidate = pgTable("editorial_candidate", {
  id: serial("id").primaryKey(),
  sourceId: integer("source_id").references(() => editorialSource.id),
  pitch: text("pitch").notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 160 }).notNull().unique(),
  dateSoumission: timestamp("date_soumission").defaultNow().notNull(),
  statut: statutModeration("statut").default("pending").notNull(), // Validé ou rejeté par l'humain
}, (t) => ({
  statusDateIdx: index("editorial_candidate_status_date_idx").on(t.statut, t.dateSoumission),
}));

// Décision humaine (Audit Log)
export const editorialDecision = pgTable("editorial_decision", {
  id: serial("id").primaryKey(),
  candidateId: integer("candidate_id").references(() => editorialCandidate.id).notNull(),
  decideurId: integer("decideur_id").references(() => membre.id).notNull(),
  decision: varchar("decision", { length: 50 }).notNull(), // e.g., 'to_social', 'to_blog', 'rejected'
  dateDecision: timestamp("date_decision").defaultNow().notNull(),
  motif: text("motif"),
});

// Plan généré par l'IA (avant rédaction)
export const contentBrief = pgTable("content_brief", {
  id: serial("id").primaryKey(),
  decisionId: integer("decision_id").references(() => editorialDecision.id),
  contenu: text("contenu").notNull(),
  version: integer("version").default(1),
  dateCreation: timestamp("date_creation").defaultNow(),
}, (t) => ({
  decisionVersionIdx: index("content_brief_decision_version_idx").on(t.decisionId, t.version),
}));

// Visuels ou médias préparés
export const contentAsset = pgTable("content_asset", {
  id: serial("id").primaryKey(),
  briefId: integer("brief_id").references(() => contentBrief.id),
  type: varchar("type", { length: 50 }), // image, video, document
  url: text("url").notNull(),
  altText: text("alt_text"),
  credit: varchar("credit", { length: 200 }),
});

// 4 brouillons distincts (Facebook, Instagram, LinkedIn, X)
export const socialDraft = pgTable("social_draft", {
  id: serial("id").primaryKey(),
  briefId: integer("brief_id").references(() => contentBrief.id),
  plateforme: varchar("plateforme", { length: 50 }).notNull(), // facebook, instagram, linkedin, x
  texte: text("texte").notNull(),
  assetId: integer("asset_id").references(() => contentAsset.id),
  horaireRecommande: timestamp("horaire_recommande"),
  statut: statutModeration("statut").default("pending").notNull(), // Doit être approuvé par l'humain
  version: integer("version").default(1),
}, (t) => ({
  briefPlatformVersionUid: uniqueIndex("social_draft_brief_platform_version_uidx").on(t.briefId, t.plateforme, t.version),
  statusIdIdx: index("social_draft_status_id_idx").on(t.statut, t.id),
}));

// Article de blog complet
export const articleDraft = pgTable("article_draft", {
  id: serial("id").primaryKey(),
  briefId: integer("brief_id").references(() => contentBrief.id),
  sourceArticleId: integer("source_article_id").references(() => article.id),
  langue: varchar("langue", { length: 10 }).default("fr").notNull(),
  titre: varchar("titre", { length: 300 }).notNull(),
  slug: varchar("slug", { length: 300 }),
  contenuMarkdown: text("contenu_markdown").notNull(),
  metaTitre: varchar("meta_titre", { length: 100 }),
  metaDesc: varchar("meta_desc", { length: 300 }),
  statut: statutModeration("statut").default("pending").notNull(),
  version: integer("version").default(1),
}, (t) => ({
  sourceLanguageVersionUid: uniqueIndex("article_draft_source_language_version_uidx").on(t.sourceArticleId, t.langue, t.version),
  statusIdIdx: index("article_draft_status_id_idx").on(t.statut, t.id),
}));

// Planification
export const publicationSchedule = pgTable("publication_schedule", {
  id: serial("id").primaryKey(),
  type: varchar("type", { length: 50 }), // social, blog
  referenceId: integer("reference_id"), // social_draft.id ou article_draft.id
  datePrevue: timestamp("date_prevue").notNull(),
  publie: boolean("publie").default(false),
}, (t) => ({
  publishedDateIdx: index("publication_schedule_published_date_idx").on(t.publie, t.datePrevue, t.id),
  referenceDateIdx: index("publication_schedule_reference_date_idx").on(t.type, t.referenceId, t.datePrevue),
}));

/**
 * PERFORMANCE & OPTIMISATION
 */

export const socialMetricSnapshot = pgTable("social_metric_snapshot", {
  id: serial("id").primaryKey(),
  socialDraftId: integer("social_draft_id").references(() => socialDraft.id),
  dateReleve: timestamp("date_releve").defaultNow(),
  impressions: integer("impressions").default(0),
  engagements: integer("engagements").default(0),
  clics: integer("clics").default(0),
}, (t) => ({
  draftDateUid: uniqueIndex("social_metric_draft_date_uidx").on(t.socialDraftId, t.dateReleve),
}));

export const eventMetricSnapshot = pgTable("event_metric_snapshot", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").references(() => evenement.id),
  dateReleve: timestamp("date_releve").defaultNow(),
  inscrits: integer("inscrits").default(0),
  presents: integer("presents").default(0),
}, (t) => ({
  eventDateUid: uniqueIndex("event_metric_event_date_uidx").on(t.eventId, t.dateReleve),
}));

export const performanceInsight = pgTable("performance_insight", {
  id: serial("id").primaryKey(),
  typeSource: varchar("type_source", { length: 50 }), // social, event, article
  sourceId: integer("source_id"),
  analyse: text("analyse").notNull(),
  dateCreation: timestamp("date_creation").defaultNow(),
});

export const optimizationProposal = pgTable("optimization_proposal", {
  id: serial("id").primaryKey(),
  insightId: integer("insight_id").references(() => performanceInsight.id),
  proposition: text("proposition").notNull(),
  statut: statutModeration("statut").default("pending"),
});

/**
 * OPEN HUB
 */

// Analyse d'un dépôt par l'Agent Repo Analyzer
export const repositoryAnalysis = pgTable("repository_analysis", {
  id: serial("id").primaryKey(),
  githubUrl: text("github_url").notNull(),
  rapportMarkdown: text("rapport_markdown").notNull(),
  scoreSecurite: integer("score_securite"),
  commitSha: varchar("commit_sha", { length: 64 }),
  licenceDetectee: varchar("licence_detectee", { length: 100 }),
  executionDynamique: boolean("execution_dynamique").default(false).notNull(),
  statut: statutModeration("statut").default("pending").notNull(),
  dateAnalyse: timestamp("date_analyse").defaultNow().notNull(),
}, (t) => ({
  statusDateIdx: index("repository_analysis_status_date_idx").on(t.statut, t.dateAnalyse),
  githubCommitUid: uniqueIndex("repository_analysis_github_commit_uidx").on(t.githubUrl, t.commitSha),
}));

// Validation Lead Hub
export const hubDecision = pgTable("hub_decision", {
  id: serial("id").primaryKey(),
  analysisId: integer("analysis_id").references(() => repositoryAnalysis.id),
  decideurId: integer("decideur_id").references(() => membre.id),
  decision: statutModeration("decision").notNull(),
  categorieProposee: varchar("categorie_proposee", { length: 100 }),
});

// Email/Message de retour
export const messageDraft = pgTable("message_draft", {
  id: serial("id").primaryKey(),
  sujet: varchar("sujet", { length: 200 }),
  contenu: text("contenu").notNull(),
  destinataireEmail: varchar("destinataire_email", { length: 200 }),
  statut: statutModeration("statut").default("pending"), // L'humain doit valider l'envoi
});

/**
 * EVENTS
 */

export const eventOpportunity = pgTable("event_opportunity", {
  id: serial("id").primaryKey(),
  sourceUrl: text("source_url"),
  titre: varchar("titre", { length: 200 }),
  description: text("description"),
  faisabilite: integer("faisabilite"), // Score 1-10
  statut: statutModeration("statut").default("pending"),
});

export const eventBrief = pgTable("event_brief", {
  id: serial("id").primaryKey(),
  opportunityId: integer("opportunity_id").references(() => eventOpportunity.id),
  planifierMarkdown: text("planifier_markdown").notNull(),
  budgetEstime: integer("budget_estime"),
});

export const eventContentPlan = pgTable("event_content_plan", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").references(() => evenement.id),
  phase: varchar("phase", { length: 50 }), // avant, pendant, apres
  contenu: text("contenu").notNull(),
}, (t) => ({
  eventPhaseIdx: index("event_content_plan_event_phase_idx").on(t.eventId, t.phase),
}));

/**
 * NOUVEAUX PARCOURS EVENTS (Speakers & Organisateurs Locaux)
 */

export const speakerApplication = pgTable("speaker_application", {
  id: serial("id").primaryKey(),
  membreId: integer("membre_id").references(() => membre.id), // Nullable si public
  ville: varchar("ville", { length: 100 }),
  bio: text("bio"),
  langues: jsonb("langues").$type<string[]>().default([]),
  domaineExpertise: varchar("domaine_expertise", { length: 150 }),
  pilier: varchar("pilier", { length: 50 }),
  titrePresentation: varchar("titre_presentation", { length: 200 }),
  resumePresentation: text("resume_presentation"),
  objectifsPedagogiques: text("objectifs_pedagogiques"),
  publicVise: varchar("public_vise", { length: 100 }),
  format: varchar("format", { length: 50 }), // e.g. talk, atelier
  dureePrevue: integer("duree_prevue"), // en minutes
  interventionsPrecedentes: text("interventions_precedentes"),
  besoinsTechniques: text("besoins_techniques"),
  dateSoumission: timestamp("date_soumission").defaultNow(),
  statut: statutModeration("statut").default("pending").notNull(),
}, (t) => ({
  statusDateIdx: index("speaker_application_status_date_idx").on(t.statut, t.dateSoumission, t.id),
  memberStatusIdx: index("speaker_application_member_status_idx").on(t.membreId, t.statut),
}));

export const speakerProfile = pgTable("speaker_profile", {
  id: serial("id").primaryKey(),
  applicationId: integer("application_id").references(() => speakerApplication.id).unique(),
  membreId: integer("membre_id").references(() => membre.id),
  titre: varchar("titre", { length: 200 }).notNull(),
  expertises: jsonb("expertises").$type<string[]>().default([]),
  dateApprobation: timestamp("date_approbation").defaultNow(),
});

export const meetupOrganizerApplication = pgTable("meetup_organizer_application", {
  id: serial("id").primaryKey(),
  membreId: integer("membre_id").references(() => membre.id),
  pays: varchar("pays", { length: 100 }),
  region: varchar("region", { length: 100 }),
  ville: varchar("ville", { length: 100 }).notNull(),
  experienceCommunautaire: text("experience_communautaire"),
  equipeLocale: text("equipe_locale"),
  besoinIdentifie: text("besoin_identifie"),
  publicVise: varchar("public_vise", { length: 100 }),
  pilier: varchar("pilier", { length: 50 }),
  formatSouhaite: varchar("format_souhaite", { length: 100 }),
  nombreEstimeParticipants: integer("nombre_estime_participants"),
  lieuxEnvisages: text("lieux_envisages"),
  connectiviteElectricite: text("connectivite_electricite"),
  partenairesPotentiels: text("partenaires_potentiels"),
  budgetEstime: integer("budget_estime"),
  dateSoumission: timestamp("date_soumission").defaultNow(),
  statut: statutModeration("statut").default("pending").notNull(),
}, (t) => ({
  statusDateIdx: index("meetup_organizer_status_date_idx").on(t.statut, t.dateSoumission, t.id),
  memberStatusIdx: index("meetup_organizer_member_status_idx").on(t.membreId, t.statut),
}));

export const localOrganizerProfile = pgTable("local_organizer_profile", {
  id: serial("id").primaryKey(),
  applicationId: integer("application_id").references(() => meetupOrganizerApplication.id).unique(),
  membreId: integer("membre_id").references(() => membre.id),
  villeGeree: varchar("ville_geree", { length: 100 }).notNull(),
  kitAccompagnement: boolean("kit_accompagnement").default(false),
  dateApprobation: timestamp("date_approbation").defaultNow(),
});

export const eventAssignment = pgTable("event_assignment", {
  id: serial("id").primaryKey(),
  eventId: integer("event_id").references(() => evenement.id).notNull(),
  speakerProfileId: integer("speaker_profile_id").references(() => speakerProfile.id),
  organizerProfileId: integer("organizer_profile_id").references(() => localOrganizerProfile.id),
  role: varchar("role", { length: 50 }).notNull(), // 'speaker', 'local_organizer'
  dateAssignation: timestamp("date_assignation").defaultNow(),
});


