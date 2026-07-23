import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: [
    "./src/schema.ts",
    "./src/schema_ai.ts",
    "./src/schema_governance.ts",
    "./src/schema_teem.ts",
    "../auth/src/schema.ts",
  ],
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://kiveclair:kiveclair_local@localhost:5432/kiveclair",
  },
  verbose: true,
  strict: true,
});
