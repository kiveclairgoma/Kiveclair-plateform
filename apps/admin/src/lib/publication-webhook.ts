import { createHmac } from "node:crypto";

type ModerationActorRole = "lead" | "admin" | "hq";
type SocialPlatform = "facebook" | "instagram" | "linkedin" | "x";

interface ModerationActor {
  id: number;
  role: ModerationActorRole;
}

interface SocialDraftRow {
  id: number;
  version: number | null;
  statut: string;
  plateforme: string;
  texte: string;
}

interface ArticleDraftRow {
  id: number;
  version: number | null;
  statut: string;
  sourceArticleId: number | null;
  langue: string;
  titre: string;
  slug: string | null;
  contenuMarkdown: string;
  metaTitre: string | null;
  metaDesc: string | null;
}

interface ContentAssetRow {
  url: string;
  altText: string | null;
  type: string | null;
}

interface BaseBuildParams {
  actor: ModerationActor;
  occurredAt: Date;
  scheduledAt: Date | null;
}

interface SocialBuildParams extends BaseBuildParams {
  kind: "socialDraft";
  row: SocialDraftRow;
  asset: ContentAssetRow | null;
}

interface ArticleBuildParams extends BaseBuildParams {
  kind: "articleDraft";
  row: ArticleDraftRow;
}

export interface SocialDraftApprovedEvent {
  eventType: "social.draft.approved.v1";
  eventVersion: 1;
  occurredAt: string;
  correlationId: string;
  idempotencyKey: string;
  actor: { id: number; role: ModerationActorRole; scope: "media" };
  resource: { type: "socialDraft"; id: number; version: number; status: "approved" };
  publication: {
    mode: "draft" | "schedule";
    scheduledAt: string | null;
    platform: SocialPlatform;
    content: string;
    media: Array<{ url: string; altText?: string | null }>;
    settings: {
      instagramPostType?: "post";
      linkedinCarousel?: false;
      xWhoCanReply?: "everyone";
    };
  };
}

export interface ArticleDraftApprovedEvent {
  eventType: "article.draft.approved.v1";
  eventVersion: 1;
  occurredAt: string;
  correlationId: string;
  idempotencyKey: string;
  actor: { id: number; role: ModerationActorRole; scope: "media" };
  resource: { type: "articleDraft"; id: number; version: number; status: "approved" };
  article: {
    sourceArticleId: number | null;
    language: string;
    title: string;
    slug: string | null;
    markdown: string;
    metaTitle: string | null;
    metaDescription: string | null;
    mode: "draft" | "schedule";
    scheduledAt: string | null;
  };
}

export type PublicationApprovedEvent = SocialDraftApprovedEvent | ArticleDraftApprovedEvent;

const SOCIAL_PLATFORMS = new Set<SocialPlatform>(["facebook", "instagram", "linkedin", "x"]);

function publicationTiming(occurredAt: Date, scheduledAt: Date | null) {
  const isFuture = scheduledAt instanceof Date
    && Number.isFinite(scheduledAt.getTime())
    && scheduledAt.getTime() > occurredAt.getTime();
  return {
    mode: isFuture ? "schedule" as const : "draft" as const,
    scheduledAt: isFuture ? scheduledAt.toISOString() : null,
  };
}

function assertApproved(row: { id: number; statut: string }): void {
  if (!Number.isInteger(row.id) || row.id < 1 || row.statut !== "approved") {
    throw new Error("RESOURCE_NOT_APPROVED");
  }
}

function socialSettings(platform: SocialPlatform): SocialDraftApprovedEvent["publication"]["settings"] {
  if (platform === "instagram") return { instagramPostType: "post" };
  if (platform === "linkedin") return { linkedinCarousel: false };
  if (platform === "x") return { xWhoCanReply: "everyone" };
  return {};
}

function safeHttpsAsset(asset: ContentAssetRow | null): SocialDraftApprovedEvent["publication"]["media"] {
  if (!asset) return [];
  try {
    const url = new URL(asset.url);
    if (url.protocol !== "https:") return [];
  } catch {
    return [];
  }
  return [{ url: asset.url, ...(asset.altText ? { altText: asset.altText } : {}) }];
}

export function buildPublicationEvent(params: SocialBuildParams): SocialDraftApprovedEvent;
export function buildPublicationEvent(params: ArticleBuildParams): ArticleDraftApprovedEvent;
export function buildPublicationEvent(params: SocialBuildParams | ArticleBuildParams): PublicationApprovedEvent {
  assertApproved(params.row);
  const version = Number.isInteger(params.row.version) && Number(params.row.version) > 0
    ? Number(params.row.version)
    : 1;
  const timing = publicationTiming(params.occurredAt, params.scheduledAt);
  const eventActor = { ...params.actor, scope: "media" as const };

  if (params.kind === "socialDraft") {
    const platform = params.row.plateforme.toLowerCase() as SocialPlatform;
    if (!SOCIAL_PLATFORMS.has(platform)) throw new Error("PLATFORM_UNSUPPORTED");
    const idempotencyKey = `socialDraft:${params.row.id}:v${version}:${platform}`;
    return {
      eventType: "social.draft.approved.v1",
      eventVersion: 1,
      occurredAt: params.occurredAt.toISOString(),
      correlationId: `social-draft-${params.row.id}-v${version}-${platform}`,
      idempotencyKey,
      actor: eventActor,
      resource: { type: "socialDraft", id: params.row.id, version, status: "approved" },
      publication: {
        ...timing,
        platform,
        content: params.row.texte,
        media: safeHttpsAsset(params.asset),
        settings: socialSettings(platform),
      },
    };
  }

  const language = params.row.langue || "fr";
  const idempotencyKey = `articleDraft:${params.row.id}:v${version}:${language}`;
  return {
    eventType: "article.draft.approved.v1",
    eventVersion: 1,
    occurredAt: params.occurredAt.toISOString(),
    correlationId: `article-draft-${params.row.id}-v${version}-${language}`,
    idempotencyKey,
    actor: eventActor,
    resource: { type: "articleDraft", id: params.row.id, version, status: "approved" },
    article: {
      sourceArticleId: params.row.sourceArticleId,
      language,
      title: params.row.titre,
      slug: params.row.slug,
      markdown: params.row.contenuMarkdown,
      metaTitle: params.row.metaTitre,
      metaDescription: params.row.metaDesc,
      ...timing,
    },
  };
}

export function validPublicationWebhookUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      || (url.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname));
  } catch {
    return false;
  }
}

interface DispatchablePublicationEvent {
  eventType: string;
  idempotencyKey: string;
}

type PublicationFetch = (url: string, init: RequestInit) => Promise<Response>;

export type PublicationDispatchResult =
  | { configured: false; accepted: false; error: "WEBHOOK_NOT_CONFIGURED" | "WEBHOOK_URL_INVALID" }
  | { configured: true; accepted: true; statusCode: number }
  | { configured: true; accepted: false; statusCode?: number; error: "WEBHOOK_REJECTED" | "WEBHOOK_UNREACHABLE" };

function publicationHeaders(rawBody: string, secret: string, idempotencyKey: string): Record<string, string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return {
    "content-type": "application/json",
    "x-kiveclair-timestamp": timestamp,
    "x-kiveclair-signature": `sha256=${signature}`,
    "idempotency-key": idempotencyKey,
  };
}

export async function dispatchPublicationWebhook(params: {
  event: DispatchablePublicationEvent;
  webhookUrl: string;
  secret: string;
  fetchImpl?: PublicationFetch;
  timeoutMs?: number;
}): Promise<PublicationDispatchResult> {
  if (!params.webhookUrl || !params.secret) {
    return { configured: false, accepted: false, error: "WEBHOOK_NOT_CONFIGURED" };
  }
  if (!validPublicationWebhookUrl(params.webhookUrl)) {
    return { configured: false, accepted: false, error: "WEBHOOK_URL_INVALID" };
  }

  const body = JSON.stringify(params.event);
  try {
    const response = await (params.fetchImpl ?? fetch)(params.webhookUrl, {
      method: "POST",
      headers: publicationHeaders(body, params.secret, params.event.idempotencyKey),
      body,
      signal: AbortSignal.timeout(params.timeoutMs ?? 5_000),
    });
    if (!response.ok) {
      return { configured: true, accepted: false, statusCode: response.status, error: "WEBHOOK_REJECTED" };
    }
    return { configured: true, accepted: true, statusCode: response.status };
  } catch {
    return { configured: true, accepted: false, error: "WEBHOOK_UNREACHABLE" };
  }
}
