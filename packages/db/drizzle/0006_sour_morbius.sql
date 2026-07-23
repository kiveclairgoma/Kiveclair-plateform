ALTER TABLE "repository_analysis" ALTER COLUMN "date_analyse" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "article_draft" ADD COLUMN "source_article_id" integer;--> statement-breakpoint
ALTER TABLE "article_draft" ADD COLUMN "langue" varchar(10) DEFAULT 'fr' NOT NULL;--> statement-breakpoint
ALTER TABLE "repository_analysis" ADD COLUMN "commit_sha" varchar(64);--> statement-breakpoint
ALTER TABLE "repository_analysis" ADD COLUMN "licence_detectee" varchar(100);--> statement-breakpoint
ALTER TABLE "repository_analysis" ADD COLUMN "execution_dynamique" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "repository_analysis" ADD COLUMN "statut" "statut_moderation" DEFAULT 'pending' NOT NULL;--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "article_draft" ADD CONSTRAINT "article_draft_source_article_id_article_id_fk" FOREIGN KEY ("source_article_id") REFERENCES "public"."article"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "repository_analysis_status_date_idx" ON "repository_analysis" USING btree ("statut","date_analyse");