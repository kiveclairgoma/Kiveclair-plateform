ALTER TABLE "evenement" ALTER COLUMN "statut" SET DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE "membre" ALTER COLUMN "statut" SET DEFAULT 'pending';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "article_status_date_idx" ON "article" USING btree ("statut","date_pub","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "candidature_evt_status_date_idx" ON "candidature_evt" USING btree ("statut","date","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "evenement_status_date_idx" ON "evenement" USING btree ("statut","date","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "inscription_evt_event_date_idx" ON "inscription_evt" USING btree ("evenement_id","date","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "membre_status_date_idx" ON "membre" USING btree ("statut","date_adhesion","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "outil_status_id_idx" ON "outil" USING btree ("statut","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "projet_communaute_status_id_idx" ON "projet_communaute" USING btree ("statut","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "veille_status_date_idx" ON "veille" USING btree ("statut","date","id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "article_draft_source_language_version_uidx" ON "article_draft" USING btree ("source_article_id","langue","version");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "article_draft_status_id_idx" ON "article_draft" USING btree ("statut","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "content_brief_decision_version_idx" ON "content_brief" USING btree ("decision_id","version");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "event_content_plan_event_phase_idx" ON "event_content_plan" USING btree ("event_id","phase");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "event_metric_event_date_uidx" ON "event_metric_snapshot" USING btree ("event_id","date_releve");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meetup_organizer_status_date_idx" ON "meetup_organizer_application" USING btree ("statut","date_soumission","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "meetup_organizer_member_status_idx" ON "meetup_organizer_application" USING btree ("membre_id","statut");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "publication_schedule_published_date_idx" ON "publication_schedule" USING btree ("publie","date_prevue","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "publication_schedule_reference_date_idx" ON "publication_schedule" USING btree ("type","reference_id","date_prevue");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "repository_analysis_github_commit_uidx" ON "repository_analysis" USING btree ("github_url","commit_sha");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_draft_brief_platform_version_uidx" ON "social_draft" USING btree ("brief_id","plateforme","version");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "social_draft_status_id_idx" ON "social_draft" USING btree ("statut","id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "social_metric_draft_date_uidx" ON "social_metric_snapshot" USING btree ("social_draft_id","date_releve");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "speaker_application_status_date_idx" ON "speaker_application" USING btree ("statut","date_soumission","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "speaker_application_member_status_idx" ON "speaker_application" USING btree ("membre_id","statut");