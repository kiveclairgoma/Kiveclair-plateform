import type { APIRoute } from "astro";
import { and, db, eq, isNull, schema } from "@kiveclair/db";
import { parseContentAssetReadyPayload } from "../../../../lib/content-asset-callback";
import { isFreshTimestamp, verifyN8nSignature } from "../../../../lib/n8n-auth";

export const prerender = false;

const MAX_BODY_BYTES = 256 * 1024;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

export const POST: APIRoute = async ({ request }) => {
  const secret = process.env.N8N_WEBHOOK_SECRET;
  if (!secret) return json({ ok: false, error: "Passerelle n8n indisponible" }, 503);

  const timestamp = request.headers.get("x-kiveclair-timestamp") ?? "";
  const signature = request.headers.get("x-kiveclair-signature") ?? "";
  const idempotencyKey = request.headers.get("idempotency-key")?.trim() ?? "";
  const contentLength = Number(request.headers.get("content-length") ?? 0);

  if (contentLength > MAX_BODY_BYTES) return json({ ok: false, error: "Payload trop volumineux" }, 413);
  if (!isFreshTimestamp(timestamp) || !/^contentAssetReady:(socialDraft|articleDraft):[1-9][0-9]*:v[1-9][0-9]*$/.test(idempotencyKey)) {
    return json({ ok: false, error: "Enveloppe invalide" }, 401);
  }

  const rawBody = Buffer.from(await request.arrayBuffer()).toString("utf8");
  if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) return json({ ok: false, error: "Payload trop volumineux" }, 413);
  if (!verifyN8nSignature(rawBody, timestamp, signature, secret)) return json({ ok: false, error: "Signature invalide" }, 401);

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return json({ ok: false, error: "JSON invalide" }, 400);
  }
  const payload = parseContentAssetReadyPayload(parsed);
  if (!payload) return json({ ok: false, error: "Contrat content.asset.ready.v1 invalide" }, 422);

  const expectedKey = `contentAssetReady:${payload.resource.type}:${payload.resource.id}:v${payload.resource.version}`;
  if (idempotencyKey !== expectedKey) return json({ ok: false, error: "Clé d’idempotence incompatible" }, 409);

  try {
    const result = await db.transaction(async (tx) => {
      const claimed = await tx
        .insert(schema.automationRun)
        .values({
          jobName: "n8n:content.asset.ready.v1",
          idempotencyKey,
          statut: "running",
          input: payload,
        } as any)
        .onConflictDoNothing()
        .returning({ id: schema.automationRun.id });
      if (claimed.length === 0) return { duplicate: true, assetId: null };

      const resource = payload.resource.type === "socialDraft"
        ? (await tx.select({
            id: schema.socialDraft.id,
            briefId: schema.socialDraft.briefId,
            version: schema.socialDraft.version,
            statut: schema.socialDraft.statut,
            assetId: schema.socialDraft.assetId,
          }).from(schema.socialDraft).where(eq(schema.socialDraft.id, payload.resource.id)).limit(1))[0]
        : (await tx.select({
            id: schema.articleDraft.id,
            briefId: schema.articleDraft.briefId,
            version: schema.articleDraft.version,
            statut: schema.articleDraft.statut,
            assetId: schema.articleDraft.id,
          }).from(schema.articleDraft).where(eq(schema.articleDraft.id, payload.resource.id)).limit(1))[0];
      if (!resource || resource.statut !== "pending" || Number(resource.version ?? 1) !== payload.resource.version) {
        throw new Error("CONTENT_RESOURCE_NOT_ATTACHABLE");
      }
      if (payload.resource.type === "socialDraft" && resource.assetId) throw new Error("SOCIAL_DRAFT_ALREADY_HAS_ASSET");

      const assets = await tx
        .insert(schema.contentAsset)
        .values({
          briefId: resource.briefId,
          type: payload.asset.type,
          url: payload.asset.url,
          altText: payload.asset.altText,
          credit: payload.asset.credit,
        } as any)
        .returning({ id: schema.contentAsset.id });
      if (!assets[0]) throw new Error("CONTENT_ASSET_NOT_CREATED");

      if (payload.resource.type === "socialDraft") {
        const attached = await tx
          .update(schema.socialDraft)
          .set({ assetId: assets[0].id } as any)
          .where(and(
            eq(schema.socialDraft.id, resource.id),
            eq(schema.socialDraft.statut, "pending"),
            isNull(schema.socialDraft.assetId),
          ))
          .returning({ id: schema.socialDraft.id });
        if (attached.length !== 1) throw new Error("SOCIAL_DRAFT_ATTACH_CONFLICT");
      }

      await tx.update(schema.automationRun).set({
        statut: "completed",
        output: { resourceType: payload.resource.type, resourceId: resource.id, assetId: assets[0].id },
        finishedAt: new Date(),
      } as any).where(eq(schema.automationRun.id, claimed[0].id));
      await tx.insert(schema.auditLog).values({
        actorType: "n8n",
        action: "content_asset.attached",
        resourceType: payload.resource.type,
        resourceId: resource.id,
        metadata: { assetId: assets[0].id, type: payload.asset.type, idempotencyKey },
      } as any);

      return { duplicate: false, assetId: assets[0].id };
    });

    return json({ ok: true, accepted: true, ...result }, result.duplicate ? 200 : 201);
  } catch (error) {
    const code = error instanceof Error ? error.message : "CONTENT_ASSET_CALLBACK_FAILED";
    const status = code === "SOCIAL_DRAFT_ALREADY_HAS_ASSET" ? 409 : code === "CONTENT_RESOURCE_NOT_ATTACHABLE" ? 422 : 500;
    return json({ ok: false, error: code }, status);
  }
};
