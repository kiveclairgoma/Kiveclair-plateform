CREATE TABLE IF NOT EXISTS "abonne_email" (
	"id" serial PRIMARY KEY NOT NULL,
	"email" varchar(180) NOT NULL,
	"source" varchar(80) DEFAULT 'ressources' NOT NULL,
	"optin_newsletter" boolean DEFAULT true NOT NULL,
	"date" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "abonne_email_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "ressource_meetup" (
	"id" serial PRIMARY KEY NOT NULL,
	"evenement_id" integer,
	"slug" varchar(160) NOT NULL,
	"titre" varchar(200) NOT NULL,
	"description" text,
	"html_path" text NOT NULL,
	"pdf_path" text NOT NULL,
	"date_pub" timestamp DEFAULT now() NOT NULL,
	"statut" "statut_moderation" DEFAULT 'pending' NOT NULL,
	CONSTRAINT "ressource_meetup_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "ressource_meetup" ADD CONSTRAINT "ressource_meetup_evenement_id_evenement_id_fk" FOREIGN KEY ("evenement_id") REFERENCES "public"."evenement"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "abonne_email_date_idx" ON "abonne_email" USING btree ("date","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "ressource_meetup_status_date_idx" ON "ressource_meetup" USING btree ("statut","date_pub","id");
