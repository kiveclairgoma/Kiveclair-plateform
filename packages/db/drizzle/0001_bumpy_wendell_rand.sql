CREATE TABLE IF NOT EXISTS "article_draft" (
	"id" serial PRIMARY KEY NOT NULL,
	"brief_id" integer,
	"titre" varchar(300) NOT NULL,
	"slug" varchar(300),
	"contenu_markdown" text NOT NULL,
	"meta_titre" varchar(100),
	"meta_desc" varchar(300),
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL,
	"version" integer DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "content_asset" (
	"id" serial PRIMARY KEY NOT NULL,
	"brief_id" integer,
	"type" varchar(50),
	"url" text NOT NULL,
	"alt_text" text,
	"credit" varchar(200)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "content_brief" (
	"id" serial PRIMARY KEY NOT NULL,
	"decision_id" integer,
	"contenu" text NOT NULL,
	"version" integer DEFAULT 1,
	"date_creation" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "editorial_candidate" (
	"id" serial PRIMARY KEY NOT NULL,
	"source_id" integer,
	"pitch" text NOT NULL,
	"date_soumission" timestamp DEFAULT now() NOT NULL,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "editorial_decision" (
	"id" serial PRIMARY KEY NOT NULL,
	"candidate_id" integer NOT NULL,
	"decideur_id" integer NOT NULL,
	"decision" varchar(50) NOT NULL,
	"date_decision" timestamp DEFAULT now() NOT NULL,
	"motif" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "editorial_source" (
	"id" serial PRIMARY KEY NOT NULL,
	"url" text NOT NULL,
	"titre" varchar(300),
	"resume" text,
	"date_decouverte" timestamp DEFAULT now() NOT NULL,
	"fiabilite" integer,
	"tags" jsonb DEFAULT '[]'::jsonb
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "event_brief" (
	"id" serial PRIMARY KEY NOT NULL,
	"opportunity_id" integer,
	"planifier_markdown" text NOT NULL,
	"budget_estime" integer
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "event_content_plan" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer,
	"phase" varchar(50),
	"contenu" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "event_metric_snapshot" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer,
	"date_releve" timestamp DEFAULT now(),
	"inscrits" integer DEFAULT 0,
	"presents" integer DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "event_opportunity" (
	"id" serial PRIMARY KEY NOT NULL,
	"source_url" text,
	"titre" varchar(200),
	"description" text,
	"faisabilite" integer,
	"statut" "statut_moderation" DEFAULT 'pending'
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "hub_decision" (
	"id" serial PRIMARY KEY NOT NULL,
	"analysis_id" integer,
	"decideur_id" integer,
	"decision" "statut_moderation" NOT NULL,
	"categorie_proposee" varchar(100)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "message_draft" (
	"id" serial PRIMARY KEY NOT NULL,
	"sujet" varchar(200),
	"contenu" text NOT NULL,
	"destinataire_email" varchar(200),
	"statut" "statut_moderation" DEFAULT 'pending'
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "optimization_proposal" (
	"id" serial PRIMARY KEY NOT NULL,
	"insight_id" integer,
	"proposition" text NOT NULL,
	"statut" "statut_moderation" DEFAULT 'pending'
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "performance_insight" (
	"id" serial PRIMARY KEY NOT NULL,
	"type_source" varchar(50),
	"source_id" integer,
	"analyse" text NOT NULL,
	"date_creation" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "publication_schedule" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" varchar(50),
	"reference_id" integer,
	"date_prevue" timestamp NOT NULL,
	"publie" boolean DEFAULT false
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "repository_analysis" (
	"id" serial PRIMARY KEY NOT NULL,
	"github_url" text NOT NULL,
	"rapport_markdown" text NOT NULL,
	"score_securite" integer,
	"date_analyse" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_draft" (
	"id" serial PRIMARY KEY NOT NULL,
	"brief_id" integer,
	"plateforme" varchar(50) NOT NULL,
	"texte" text NOT NULL,
	"asset_id" integer,
	"horaire_recommande" timestamp,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL,
	"version" integer DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "social_metric_snapshot" (
	"id" serial PRIMARY KEY NOT NULL,
	"social_draft_id" integer,
	"date_releve" timestamp DEFAULT now(),
	"impressions" integer DEFAULT 0,
	"engagements" integer DEFAULT 0,
	"clics" integer DEFAULT 0
);
--> statement-breakpoint
ALTER TABLE "candidature_evt" ALTER COLUMN "membre_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "projet_communaute" ALTER COLUMN "membre_id" DROP NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "article_draft" ADD CONSTRAINT "article_draft_brief_id_content_brief_id_fk" FOREIGN KEY ("brief_id") REFERENCES "public"."content_brief"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "content_asset" ADD CONSTRAINT "content_asset_brief_id_content_brief_id_fk" FOREIGN KEY ("brief_id") REFERENCES "public"."content_brief"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "content_brief" ADD CONSTRAINT "content_brief_decision_id_editorial_decision_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."editorial_decision"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "editorial_candidate" ADD CONSTRAINT "editorial_candidate_source_id_editorial_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."editorial_source"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "editorial_decision" ADD CONSTRAINT "editorial_decision_candidate_id_editorial_candidate_id_fk" FOREIGN KEY ("candidate_id") REFERENCES "public"."editorial_candidate"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "editorial_decision" ADD CONSTRAINT "editorial_decision_decideur_id_membre_id_fk" FOREIGN KEY ("decideur_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_brief" ADD CONSTRAINT "event_brief_opportunity_id_event_opportunity_id_fk" FOREIGN KEY ("opportunity_id") REFERENCES "public"."event_opportunity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_content_plan" ADD CONSTRAINT "event_content_plan_event_id_evenement_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."evenement"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_metric_snapshot" ADD CONSTRAINT "event_metric_snapshot_event_id_evenement_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."evenement"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "hub_decision" ADD CONSTRAINT "hub_decision_analysis_id_repository_analysis_id_fk" FOREIGN KEY ("analysis_id") REFERENCES "public"."repository_analysis"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "hub_decision" ADD CONSTRAINT "hub_decision_decideur_id_membre_id_fk" FOREIGN KEY ("decideur_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "optimization_proposal" ADD CONSTRAINT "optimization_proposal_insight_id_performance_insight_id_fk" FOREIGN KEY ("insight_id") REFERENCES "public"."performance_insight"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "social_draft" ADD CONSTRAINT "social_draft_brief_id_content_brief_id_fk" FOREIGN KEY ("brief_id") REFERENCES "public"."content_brief"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "social_draft" ADD CONSTRAINT "social_draft_asset_id_content_asset_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."content_asset"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "social_metric_snapshot" ADD CONSTRAINT "social_metric_snapshot_social_draft_id_social_draft_id_fk" FOREIGN KEY ("social_draft_id") REFERENCES "public"."social_draft"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
