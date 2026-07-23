CREATE TABLE IF NOT EXISTS "event_assignment" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer NOT NULL,
	"speaker_profile_id" integer,
	"organizer_profile_id" integer,
	"role" varchar(50) NOT NULL,
	"date_assignation" timestamp DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "local_organizer_profile" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer,
	"membre_id" integer,
	"ville_geree" varchar(100) NOT NULL,
	"kit_accompagnement" boolean DEFAULT false,
	"date_approbation" timestamp DEFAULT now(),
	CONSTRAINT "local_organizer_profile_application_id_unique" UNIQUE("application_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "meetup_organizer_application" (
	"id" serial PRIMARY KEY NOT NULL,
	"membre_id" integer,
	"pays" varchar(100),
	"region" varchar(100),
	"ville" varchar(100) NOT NULL,
	"experience_communautaire" text,
	"equipe_locale" text,
	"besoin_identifie" text,
	"public_vise" varchar(100),
	"pilier" varchar(50),
	"format_souhaite" varchar(100),
	"nombre_estime_participants" integer,
	"lieux_envisages" text,
	"connectivite_electricite" text,
	"partenaires_potentiels" text,
	"budget_estime" integer,
	"date_soumission" timestamp DEFAULT now(),
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "speaker_application" (
	"id" serial PRIMARY KEY NOT NULL,
	"membre_id" integer,
	"ville" varchar(100),
	"bio" text,
	"langues" jsonb DEFAULT '[]'::jsonb,
	"domaine_expertise" varchar(150),
	"pilier" varchar(50),
	"titre_presentation" varchar(200),
	"resume_presentation" text,
	"objectifs_pedagogiques" text,
	"public_vise" varchar(100),
	"format" varchar(50),
	"duree_prevue" integer,
	"interventions_precedentes" text,
	"besoins_techniques" text,
	"date_soumission" timestamp DEFAULT now(),
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "speaker_profile" (
	"id" serial PRIMARY KEY NOT NULL,
	"application_id" integer,
	"membre_id" integer,
	"titre" varchar(200) NOT NULL,
	"expertises" jsonb DEFAULT '[]'::jsonb,
	"date_approbation" timestamp DEFAULT now(),
	CONSTRAINT "speaker_profile_application_id_unique" UNIQUE("application_id")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_assignment" ADD CONSTRAINT "event_assignment_event_id_evenement_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."evenement"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_assignment" ADD CONSTRAINT "event_assignment_speaker_profile_id_speaker_profile_id_fk" FOREIGN KEY ("speaker_profile_id") REFERENCES "public"."speaker_profile"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "event_assignment" ADD CONSTRAINT "event_assignment_organizer_profile_id_local_organizer_profile_id_fk" FOREIGN KEY ("organizer_profile_id") REFERENCES "public"."local_organizer_profile"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "local_organizer_profile" ADD CONSTRAINT "local_organizer_profile_application_id_meetup_organizer_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."meetup_organizer_application"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "local_organizer_profile" ADD CONSTRAINT "local_organizer_profile_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "meetup_organizer_application" ADD CONSTRAINT "meetup_organizer_application_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "speaker_application" ADD CONSTRAINT "speaker_application_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "speaker_profile" ADD CONSTRAINT "speaker_profile_application_id_speaker_application_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."speaker_application"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "speaker_profile" ADD CONSTRAINT "speaker_profile_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
