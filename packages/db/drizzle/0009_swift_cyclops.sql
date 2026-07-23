CREATE TABLE IF NOT EXISTS "teem_comment" (
	"id" uuid PRIMARY KEY NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_document" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"category" text DEFAULT 'Autre' NOT NULL,
	"file_path" text NOT NULL,
	"file_name" text NOT NULL,
	"visible_to" text[] DEFAULT '{"all"}' NOT NULL,
	"uploaded_by" uuid,
	"created_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_event" (
	"id" uuid PRIMARY KEY NOT NULL,
	"date_str" text NOT NULL,
	"pole" text NOT NULL,
	"sujet" text,
	"intervenant" text,
	"lieu" text,
	"statut" text DEFAULT 'tbd',
	"month_key" text,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_google_token" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"access_token_ciphertext" text NOT NULL,
	"access_token_iv" text NOT NULL,
	"access_token_auth_tag" text NOT NULL,
	"refresh_token_ciphertext" text,
	"refresh_token_iv" text,
	"refresh_token_auth_tag" text,
	"expiry_date" bigint NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "teem_google_token_user_id_unique" UNIQUE("user_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_invitation" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"title" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_legacy_identity" (
	"id" uuid PRIMARY KEY NOT NULL,
	"membre_id" integer NOT NULL,
	"email" varchar(200) NOT NULL,
	"legacy_role" varchar(80) NOT NULL,
	"name" varchar(200) NOT NULL,
	"initials" varchar(20) NOT NULL,
	"title" varchar(200) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"imported_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "teem_legacy_identity_membre_id_unique" UNIQUE("membre_id"),
	CONSTRAINT "teem_legacy_identity_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_proposition" (
	"id" uuid PRIMARY KEY NOT NULL,
	"titre" text NOT NULL,
	"description" text NOT NULL,
	"statut" text DEFAULT 'en attente' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_setting" (
	"id" uuid PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"value" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "teem_setting_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_signed_document" (
	"id" uuid PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"file_path" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_swap" (
	"id" uuid PRIMARY KEY NOT NULL,
	"date_str" text NOT NULL,
	"btc_amount" numeric NOT NULL,
	"usdt_amount" numeric NOT NULL,
	"par" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_task" (
	"id" uuid PRIMARY KEY NOT NULL,
	"titre" text NOT NULL,
	"detail" text,
	"responsable" text,
	"deadline" text,
	"urgent" boolean DEFAULT false,
	"statut" text DEFAULT 'todo',
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_transaction" (
	"id" uuid PRIMARY KEY NOT NULL,
	"date_str" text NOT NULL,
	"description" text NOT NULL,
	"montant" numeric NOT NULL,
	"type" text NOT NULL,
	"categorie" text,
	"par" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"created_by" uuid
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "teem_vault_entry" (
	"id" uuid PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"username" text NOT NULL,
	"type" text NOT NULL,
	"access_roles" text[] NOT NULL,
	"ciphertext" text NOT NULL,
	"iv" text NOT NULL,
	"auth_tag" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "teem_comment" ADD CONSTRAINT "teem_comment_created_by_teem_legacy_identity_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."teem_legacy_identity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "teem_document" ADD CONSTRAINT "teem_document_uploaded_by_teem_legacy_identity_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."teem_legacy_identity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "teem_event" ADD CONSTRAINT "teem_event_created_by_teem_legacy_identity_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."teem_legacy_identity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "teem_google_token" ADD CONSTRAINT "teem_google_token_user_id_teem_legacy_identity_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."teem_legacy_identity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "teem_legacy_identity" ADD CONSTRAINT "teem_legacy_identity_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "teem_proposition" ADD CONSTRAINT "teem_proposition_created_by_teem_legacy_identity_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."teem_legacy_identity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "teem_signed_document" ADD CONSTRAINT "teem_signed_document_created_by_teem_legacy_identity_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."teem_legacy_identity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "teem_swap" ADD CONSTRAINT "teem_swap_created_by_teem_legacy_identity_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."teem_legacy_identity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "teem_task" ADD CONSTRAINT "teem_task_created_by_teem_legacy_identity_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."teem_legacy_identity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "teem_transaction" ADD CONSTRAINT "teem_transaction_created_by_teem_legacy_identity_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."teem_legacy_identity"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "teem_comment_entity_idx" ON "teem_comment" USING btree ("entity_type","entity_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "teem_document_uploaded_idx" ON "teem_document" USING btree ("uploaded_by","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "teem_event_month_idx" ON "teem_event" USING btree ("month_key","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "teem_invitation_email_uidx" ON "teem_invitation" USING btree ("email");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "teem_legacy_identity_role_idx" ON "teem_legacy_identity" USING btree ("legacy_role");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "teem_proposition_status_idx" ON "teem_proposition" USING btree ("statut","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "teem_swap_date_idx" ON "teem_swap" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "teem_task_status_idx" ON "teem_task" USING btree ("statut","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "teem_transaction_date_idx" ON "teem_transaction" USING btree ("created_at");