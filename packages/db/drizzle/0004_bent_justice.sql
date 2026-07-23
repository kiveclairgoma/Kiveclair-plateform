CREATE TABLE IF NOT EXISTS "account" (
	"id" serial PRIMARY KEY NOT NULL,
	"membre_id" integer NOT NULL,
	"email" varchar(200) NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "account_membre_id_unique" UNIQUE("membre_id"),
	CONSTRAINT "account_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "session" (
	"id" text PRIMARY KEY NOT NULL,
	"membre_id" integer NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"expires_at" timestamp NOT NULL
);
--> statement-breakpoint
ALTER TABLE "editorial_candidate" ALTER COLUMN "source_id" DROP NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "account_email_idx" ON "account" USING btree ("email");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "session_membre_idx" ON "session" USING btree ("membre_id");--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_membre_id_membre_id_fk" FOREIGN KEY ("membre_id") REFERENCES "public"."membre"("id") ON DELETE CASCADE;