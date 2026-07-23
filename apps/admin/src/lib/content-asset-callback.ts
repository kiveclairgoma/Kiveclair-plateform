export interface ContentAssetReadyPayload {
  eventType: "content.asset.ready.v1";
  eventVersion: 1;
  resource: {
    type: "socialDraft" | "articleDraft";
    id: number;
    version: number;
  };
  asset: {
    type: "image" | "video";
    url: string;
    altText: string;
    credit: string | null;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function positiveInteger(value: unknown): value is number {
  return Number.isInteger(value) && Number(value) > 0;
}

export function parseContentAssetReadyPayload(value: unknown): ContentAssetReadyPayload | null {
  if (!isRecord(value) || value.eventType !== "content.asset.ready.v1" || value.eventVersion !== 1) return null;
  if (!isRecord(value.resource) || !isRecord(value.asset)) return null;
  if (!["socialDraft", "articleDraft"].includes(String(value.resource.type)) || !positiveInteger(value.resource.id) || !positiveInteger(value.resource.version)) return null;
  if (value.asset.type !== "image" && value.asset.type !== "video") return null;
  if (typeof value.asset.url !== "string" || typeof value.asset.altText !== "string") return null;
  if (!value.asset.altText.trim() || value.asset.altText.length > 2_000) return null;
  if (value.asset.credit !== undefined && value.asset.credit !== null && typeof value.asset.credit !== "string") return null;

  try {
    const url = new URL(value.asset.url);
    if (url.protocol !== "https:") return null;
  } catch {
    return null;
  }

  return {
    eventType: "content.asset.ready.v1",
    eventVersion: 1,
    resource: {
      type: value.resource.type as "socialDraft" | "articleDraft",
      id: value.resource.id,
      version: value.resource.version,
    },
    asset: {
      type: value.asset.type,
      url: value.asset.url,
      altText: value.asset.altText.trim(),
      credit: typeof value.asset.credit === "string" ? value.asset.credit.trim() || null : null,
    },
  };
}
