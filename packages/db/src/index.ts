import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schemaBase from "./schema";
import * as schemaAi from "./schema_ai";
import * as schemaGovernance from "./schema_governance";
import * as schemaTeem from "./schema_teem";

const schema = { ...schemaBase, ...schemaAi, ...schemaGovernance, ...schemaTeem };

const connectionString =
  process.env.DATABASE_URL ??
  "postgres://kiveclair:kiveclair_local@localhost:5432/kiveclair";

// Réutilise une seule connexion en dev (HMR Astro).
const globalForDb = globalThis as unknown as {
  __kiveclairClient?: ReturnType<typeof postgres>;
};

const client =
  globalForDb.__kiveclairClient ?? postgres(connectionString, { max: 10 });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__kiveclairClient = client;
}

export const db = drizzle(client, { schema });
export { schema };
export * from "./schema_teem";
export { clampPageSize, parseCursor, toCursorPage } from "./pagination";
export type { CursorPage } from "./pagination";

// Ré-export des opérateurs Drizzle pour éviter que les apps importent
// `drizzle-orm` directement (dépendance transitive non liée en pnpm strict).
export { eq, asc, desc, and, or, gte, lte, lt, inArray, count, isNull } from "drizzle-orm";
