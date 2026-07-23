CREATE TABLE IF NOT EXISTS "agent_chat_message" (
	"id" serial PRIMARY KEY NOT NULL,
	"conversation_id" integer NOT NULL,
	"author_member_id" integer,
	"role" varchar(20) NOT NULL,
	"content" text NOT NULL,
	"statut" varchar(30) DEFAULT 'completed' NOT NULL,
	"automation_run_id" integer,
	"metadata" jsonb DEFAULT '{}'::jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "agent_control_state" (
	"slug" varchar(80) PRIMARY KEY NOT NULL,
	"cronjob_id" varchar(40) NOT NULL,
	"statut" varchar(30) DEFAULT 'paused' NOT NULL,
	"desired_status" varchar(30) DEFAULT 'paused' NOT NULL,
	"last_run_id" integer,
	"last_command_by" integer,
	"last_command_at" timestamp,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "agent_control_state_cronjob_id_unique" UNIQUE("cronjob_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "agent_conversation" (
	"id" serial PRIMARY KEY NOT NULL,
	"membre_id" integer NOT NULL,
	"title" varchar(160) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "agent_chat_message" ADD CONSTRAINT "agent_chat_message_conversation_id_agent_conversation_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."agent_conversation"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "agent_chat_message" ADD CONSTRAINT "agent_chat_message_author_member_id_membre_id_fk" FOREIGN KEY ("author_member_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "agent_chat_message" ADD CONSTRAINT "agent_chat_message_automation_run_id_automation_run_id_fk" FOREIGN KEY ("automation_run_id") REFERENCES "public"."automation_run"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "agent_control_state" ADD CONSTRAINT "agent_control_state_last_run_id_automation_run_id_fk" FOREIGN KEY ("last_run_id") REFERENCES "public"."automation_run"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "agent_control_state" ADD CONSTRAINT "agent_control_state_last_command_by_membre_id_fk" FOREIGN KEY ("last_command_by") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "agent_conversation" ADD CONSTRAINT "agent_conversation_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_chat_message_conversation_cursor_idx" ON "agent_chat_message" USING btree ("conversation_id","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_chat_message_run_idx" ON "agent_chat_message" USING btree ("automation_run_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_control_state_status_idx" ON "agent_control_state" USING btree ("statut","updated_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "agent_conversation_member_updated_idx" ON "agent_conversation" USING btree ("membre_id","updated_at","id");--> statement-breakpoint
INSERT INTO "agent_control_state" ("slug", "cronjob_id", "statut", "desired_status") VALUES
  ('veille', 'fa1ca44c2778', 'paused', 'paused'),
  ('social-producer', 'a8489bd64134', 'paused', 'paused'),
  ('blog', '1222f3089584', 'paused', 'paused'),
  ('performance', 'af194b2e036f', 'paused', 'paused'),
  ('correcteur', '3e978d1ee622', 'paused', 'paused'),
  ('events-intelligence', '12af8c448cf8', 'paused', 'paused'),
  ('speakers', 'b78244f8e322', 'paused', 'paused'),
  ('organisateurs', '8b06627d4f54', 'paused', 'paused'),
  ('traduction', '256f48a2dc03', 'paused', 'paused'),
  ('pre-moderation', '63c981557384', 'paused', 'paused'),
  ('hub-analyzer', 'e3cd43015fc9', 'paused', 'paused'),
  ('hub-response', 'cc9d0cf91786', 'paused', 'paused')
ON CONFLICT ("slug") DO UPDATE SET "cronjob_id" = EXCLUDED."cronjob_id", "updated_at" = now();