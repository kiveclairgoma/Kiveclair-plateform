CREATE TABLE IF NOT EXISTS "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"actor_type" varchar(30) NOT NULL,
	"actor_id" integer,
	"action" varchar(80) NOT NULL,
	"resource_type" varchar(80) NOT NULL,
	"resource_id" integer,
	"before" jsonb,
	"after" jsonb,
	"metadata" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "automation_run" (
	"id" serial PRIMARY KEY NOT NULL,
	"job_name" varchar(100) NOT NULL,
	"idempotency_key" varchar(180) NOT NULL,
	"statut" varchar(30) DEFAULT 'running' NOT NULL,
	"input" jsonb,
	"output" jsonb,
	"erreur" text,
	"started_at" timestamp DEFAULT now() NOT NULL,
	"finished_at" timestamp,
	CONSTRAINT "automation_run_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "moderation_analysis" (
	"id" serial PRIMARY KEY NOT NULL,
	"resource_type" varchar(80) NOT NULL,
	"resource_id" integer NOT NULL,
	"agent_version" varchar(100) NOT NULL,
	"verdict" varchar(40) NOT NULL,
	"score" integer,
	"flags" jsonb DEFAULT '[]'::jsonb,
	"rapport" text NOT NULL,
	"idempotency_key" varchar(180) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "moderation_analysis_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "role_assignment" (
	"id" serial PRIMARY KEY NOT NULL,
	"membre_id" integer NOT NULL,
	"scope" varchar(60) NOT NULL,
	"role" varchar(60) NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "editorial_candidate" ADD COLUMN "idempotency_key" varchar(160);--> statement-breakpoint
ALTER TABLE "editorial_source" ADD COLUMN "canonical_url" text;--> statement-breakpoint
ALTER TABLE "editorial_source" ADD COLUMN "auteur_source" varchar(200);--> statement-breakpoint
ALTER TABLE "editorial_source" ADD COLUMN "date_source" timestamp;--> statement-breakpoint
ALTER TABLE "editorial_source" ADD COLUMN "content_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "editorial_source" ADD COLUMN "idempotency_key" varchar(160);--> statement-breakpoint
UPDATE "editorial_candidate" SET "idempotency_key" = 'legacy:editorial_candidate:' || "id" WHERE "idempotency_key" IS NULL;--> statement-breakpoint
UPDATE "editorial_source" SET "idempotency_key" = 'legacy:editorial_source:' || "id" WHERE "idempotency_key" IS NULL;--> statement-breakpoint
ALTER TABLE "editorial_candidate" ALTER COLUMN "idempotency_key" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "editorial_source" ALTER COLUMN "idempotency_key" SET NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_membre_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "role_assignment" ADD CONSTRAINT "role_assignment_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_resource_idx" ON "audit_log" USING btree ("resource_type","resource_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "audit_log_actor_idx" ON "audit_log" USING btree ("actor_type","actor_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "automation_run_job_status_idx" ON "automation_run" USING btree ("job_name","statut","started_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "moderation_analysis_resource_idx" ON "moderation_analysis" USING btree ("resource_type","resource_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "role_assignment_member_scope_role_uidx" ON "role_assignment" USING btree ("membre_id","scope","role");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "role_assignment_active_scope_idx" ON "role_assignment" USING btree ("active","scope");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "editorial_candidate_status_date_idx" ON "editorial_candidate" USING btree ("statut","date_soumission");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "editorial_source_discovered_idx" ON "editorial_source" USING btree ("date_decouverte");--> statement-breakpoint
ALTER TABLE "editorial_candidate" ADD CONSTRAINT "editorial_candidate_idempotency_key_unique" UNIQUE("idempotency_key");--> statement-breakpoint
ALTER TABLE "editorial_source" ADD CONSTRAINT "editorial_source_idempotency_key_unique" UNIQUE("idempotency_key");