ALTER TABLE "abonne_email" ADD COLUMN "jeton" varchar(64);--> statement-breakpoint
ALTER TABLE "abonne_email" ADD CONSTRAINT "abonne_email_jeton_unique" UNIQUE("jeton");