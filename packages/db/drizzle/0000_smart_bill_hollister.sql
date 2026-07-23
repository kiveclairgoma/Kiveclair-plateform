DO $$ BEGIN
 CREATE TYPE "public"."pilier" AS ENUM('bitcoin', 'ia', 'open_source', 'entrepreneuriat');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."role_membre" AS ENUM('membre', 'lead', 'formateur', 'hq', 'admin');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."statut_moderation" AS ENUM('pending', 'approved', 'rejected');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 CREATE TYPE "public"."type_evenement" AS ENUM('meetup', 'conference', 'hackathon', 'atelier');
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "article" (
	"id" serial PRIMARY KEY NOT NULL,
	"titre" varchar(240) NOT NULL,
	"slug" varchar(260) NOT NULL,
	"contenu" text NOT NULL,
	"categorie" varchar(80),
	"auteur_id" integer,
	"date_pub" timestamp DEFAULT now(),
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL,
	CONSTRAINT "article_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "candidature_evt" (
	"id" serial PRIMARY KEY NOT NULL,
	"membre_id" integer NOT NULL,
	"region" varchar(100) NOT NULL,
	"ville" varchar(100),
	"theme" "pilier" NOT NULL,
	"type_event" "type_evenement" NOT NULL,
	"public_cible" varchar(120),
	"date" timestamp,
	"cout_estime_porteur" integer,
	"dossier" text NOT NULL,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL,
	"montant_accorde" integer,
	"rapport_url" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "candidature_tf" (
	"id" serial PRIMARY KEY NOT NULL,
	"task_force_id" integer NOT NULL,
	"membre_id" integer NOT NULL,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "certificat" (
	"id" serial PRIMARY KEY NOT NULL,
	"membre_id" integer NOT NULL,
	"parcours_id" integer NOT NULL,
	"url_pdf" text,
	"date" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "commerce" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" varchar(160) NOT NULL,
	"ville" varchar(100),
	"lat" varchar(20),
	"lng" varchar(20),
	"moyens_paiement" jsonb DEFAULT '[]'::jsonb,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "evenement" (
	"id" serial PRIMARY KEY NOT NULL,
	"titre" varchar(200) NOT NULL,
	"type" "type_evenement" NOT NULL,
	"pilier" "pilier",
	"region" varchar(100),
	"ville" varchar(100),
	"lieu" varchar(200),
	"date" timestamp NOT NULL,
	"description" text,
	"affiche_url" text,
	"intervenants" jsonb DEFAULT '[]'::jsonb,
	"lien_inscription" text,
	"statut" "statut_moderation" DEFAULT 'approved' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "inscription_evt" (
	"id" serial PRIMARY KEY NOT NULL,
	"evenement_id" integer NOT NULL,
	"membre_id" integer,
	"email" varchar(180) NOT NULL,
	"qr_code" text,
	"date" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lecon" (
	"id" serial PRIMARY KEY NOT NULL,
	"module_id" integer NOT NULL,
	"titre" varchar(200) NOT NULL,
	"type" varchar(40) NOT NULL,
	"contenu" text,
	"media_url" text,
	"ressources" jsonb DEFAULT '[]'::jsonb,
	"ordre" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "media" (
	"id" serial PRIMARY KEY NOT NULL,
	"type" varchar(40) NOT NULL,
	"titre" varchar(200),
	"url" text NOT NULL,
	"event_id" integer,
	"date" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "membre" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" varchar(120) NOT NULL,
	"email" varchar(180) NOT NULL,
	"bio" text,
	"poles" jsonb DEFAULT '[]'::jsonb,
	"badges" jsonb DEFAULT '[]'::jsonb,
	"role" "role_membre" DEFAULT 'membre' NOT NULL,
	"date_adhesion" timestamp DEFAULT now() NOT NULL,
	"statut" "statut_moderation" DEFAULT 'approved' NOT NULL,
	CONSTRAINT "membre_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "module" (
	"id" serial PRIMARY KEY NOT NULL,
	"parcours_id" integer NOT NULL,
	"titre" varchar(200) NOT NULL,
	"ordre" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "outil" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" varchar(160) NOT NULL,
	"type" varchar(40) NOT NULL,
	"description" text,
	"readme" text,
	"langage" varchar(60),
	"tags" jsonb DEFAULT '[]'::jsonb,
	"licence" varchar(40),
	"github_url" text,
	"stars" integer DEFAULT 0,
	"auteur_id" integer,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL,
	"motif" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "parcours" (
	"id" serial PRIMARY KEY NOT NULL,
	"titre" varchar(200) NOT NULL,
	"slug" varchar(220) NOT NULL,
	"pilier" "pilier" NOT NULL,
	"niveau" varchar(40) NOT NULL,
	"langue" varchar(8) DEFAULT 'fr' NOT NULL,
	"description" text,
	"cover" text,
	"auteur_id" integer,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL,
	CONSTRAINT "parcours_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "partenaire" (
	"id" serial PRIMARY KEY NOT NULL,
	"nom" varchar(160) NOT NULL,
	"type" varchar(80),
	"logo_url" text,
	"url" text,
	"thematique" "pilier",
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL,
	"motif" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "post_social" (
	"id" serial PRIMARY KEY NOT NULL,
	"contenu_type" varchar(40),
	"contenu_id" integer,
	"reseau" varchar(40) NOT NULL,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL,
	"date_planifiee" timestamp,
	"date_envoi" timestamp
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "progression" (
	"id" serial PRIMARY KEY NOT NULL,
	"membre_id" integer NOT NULL,
	"lecon_id" integer NOT NULL,
	"complete" boolean DEFAULT false,
	"date" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "projet_communaute" (
	"id" serial PRIMARY KEY NOT NULL,
	"membre_id" integer NOT NULL,
	"titre" varchar(200) NOT NULL,
	"thematique" "pilier" NOT NULL,
	"description" text NOT NULL,
	"impact_vise" text,
	"etape" varchar(80),
	"type_soutien" jsonb DEFAULT '[]'::jsonb,
	"cout_estime_porteur" integer,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL,
	"montant_accorde" integer,
	"rapport_url" text
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "quiz" (
	"id" serial PRIMARY KEY NOT NULL,
	"module_id" integer NOT NULL,
	"questions_json" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "task_force" (
	"id" serial PRIMARY KEY NOT NULL,
	"titre" varchar(200) NOT NULL,
	"pole" varchar(60),
	"description" text,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "temoignage" (
	"id" serial PRIMARY KEY NOT NULL,
	"auteur" varchar(160) NOT NULL,
	"role" varchar(100),
	"texte" text NOT NULL,
	"photo_url" text,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "veille" (
	"id" serial PRIMARY KEY NOT NULL,
	"date" date NOT NULL,
	"source" varchar(160),
	"titre" varchar(240) NOT NULL,
	"resume" text,
	"liens" jsonb DEFAULT '[]'::jsonb,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "article" ADD CONSTRAINT "article_auteur_id_membre_id_fk" FOREIGN KEY ("auteur_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "candidature_evt" ADD CONSTRAINT "candidature_evt_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "candidature_tf" ADD CONSTRAINT "candidature_tf_task_force_id_task_force_id_fk" FOREIGN KEY ("task_force_id") REFERENCES "public"."task_force"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "candidature_tf" ADD CONSTRAINT "candidature_tf_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "certificat" ADD CONSTRAINT "certificat_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "certificat" ADD CONSTRAINT "certificat_parcours_id_parcours_id_fk" FOREIGN KEY ("parcours_id") REFERENCES "public"."parcours"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "inscription_evt" ADD CONSTRAINT "inscription_evt_evenement_id_evenement_id_fk" FOREIGN KEY ("evenement_id") REFERENCES "public"."evenement"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "inscription_evt" ADD CONSTRAINT "inscription_evt_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "lecon" ADD CONSTRAINT "lecon_module_id_module_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."module"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "media" ADD CONSTRAINT "media_event_id_evenement_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."evenement"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "module" ADD CONSTRAINT "module_parcours_id_parcours_id_fk" FOREIGN KEY ("parcours_id") REFERENCES "public"."parcours"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "outil" ADD CONSTRAINT "outil_auteur_id_membre_id_fk" FOREIGN KEY ("auteur_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "parcours" ADD CONSTRAINT "parcours_auteur_id_membre_id_fk" FOREIGN KEY ("auteur_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "progression" ADD CONSTRAINT "progression_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "progression" ADD CONSTRAINT "progression_lecon_id_lecon_id_fk" FOREIGN KEY ("lecon_id") REFERENCES "public"."lecon"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "projet_communaute" ADD CONSTRAINT "projet_communaute_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "quiz" ADD CONSTRAINT "quiz_module_id_module_id_fk" FOREIGN KEY ("module_id") REFERENCES "public"."module"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
