import type { APIRoute } from "astro";
import { getTableColumns } from "drizzle-orm";
import { canReadTeem, readBoundedForm, type TeemRow } from "../../../lib/teem";
import { isSameOriginRequest } from "../../../lib/security";
import { decryptVaultSecret } from "../../../lib/vault";

export const prerender = false;
type SelectBuilder = (selection?: Record<string,unknown>) => { from(table: object): { where(condition: unknown): { limit(size:number): Promise<TeemRow[]> } } };
export const POST: APIRoute = async ({ request, locals }) => {
  const actor = locals.membre;
  if (!canReadTeem(actor)) return Response.json({ error:"Authentification requise" }, { status:401 });
  if (!["hq","admin"].includes(actor!.role)) return Response.json({ error:"Permission insuffisante" }, { status:403 });
  if (!isSameOriginRequest(request.url, request.headers.get("origin"))) return Response.json({ error:"Origine refusée" }, { status:403 });
  let form: FormData;
  try { form = await readBoundedForm(request, 2048); } catch { return Response.json({ error:"Corps invalide" }, { status:413 }); }
  const id = String(form.get("id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) return Response.json({ error:"Identifiant invalide" }, { status:400 });
  const { db, eq, schema } = await import("@kiveclair/db");
  const table = (schema as unknown as Record<string,object|undefined>).teemVaultEntry;
  if (!table) return Response.json({ error:"Schéma Teem non déployé" }, { status:503 });
  const columns = getTableColumns(table as never) as Record<string,unknown>;
  const rows = await (db.select as unknown as SelectBuilder)().from(table).where(eq(columns.id as never,id)).limit(1);
  const row = rows[0];
  if (!row) return Response.json({ error:"Entrée introuvable" }, { status:404 });
  let secret: string;
  try { secret = decryptVaultSecret({ ciphertext:String(row.ciphertext??""), iv:String(row.iv??""), authTag:String(row.authTag??"") }); }
  catch { return Response.json({ error:"Déchiffrement impossible" }, { status:500 }); }
  await db.insert(schema.auditLog).values({ actorType:"human", actorId:actor!.id, action:"teem.vault.revealed", resourceType:"teemVaultEntry", resourceId:null, before:null, after:null, metadata:{ resourceUuid:id } });
  return Response.json({ secret }, { headers:{ "cache-control":"no-store, max-age=0", "pragma":"no-cache", "x-content-type-options":"nosniff" } });
};
