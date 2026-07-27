import type { APIRoute } from "astro";
import { getTokenInfo } from "../../../lib/google-auth";
import {
  quickDriveOverview,
  quickGmailOverview,
  listDriveFiles,
  listGmailMessages,
} from "../../../lib/google-workspace";

/**
 * GET /api/google/workspace — Proxy unifié pour l'UI workspace Google
 *
 * Query params :
 *   service=info       → infos du compte connecté
 *   service=overview   → résumé rapide (derniers emails + fichiers)
 *   service=drive      → liste fichiers Drive
 *   service=gmail      → liste emails Gmail
 *   q=...              → filtre de recherche
 *   pageToken=...      → pagination
 *   maxResults=...     → nb résultats
 */
export const prerender = false;

interface WorkspaceResponse {
  ok: boolean;
  error?: string;
  connected?: boolean;
  info?: { email: string; picture?: string; scopes: string[] };
  drive?: { files: unknown[]; nextPageToken?: string };
  gmail?: { messages: unknown[]; nextPageToken?: string };
}

export const GET: APIRoute = async ({ locals, url }) => {
  const membre = locals.membre;
  if (!membre) {
    return new Response(JSON.stringify({ ok: false, error: "Authentification requise" }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  }

  const service = url.searchParams.get("service") ?? "info";

  try {
    switch (service) {
      case "info": {
        const info = await getTokenInfo(membre.id);
        if (!info) {
          return json({ ok: true, connected: false });
        }
        return json({
          ok: true,
          connected: true,
          info: { email: info.email, picture: info.picture, scopes: info.scopes },
        });
      }

      case "overview": {
        const [info, drive, gmail] = await Promise.all([
          getTokenInfo(membre.id).catch(() => null),
          quickDriveOverview({ membreId: membre.id, source: "client" }).catch(() => ({ recentFiles: [], totalFiles: 0 })),
          quickGmailOverview({ membreId: membre.id, source: "client" }).catch(() => ({ messages: [], total: 0 })),
        ]);

        if (!info) {
          return json({ ok: true, connected: false });
        }

        return json({
          ok: true,
          connected: true,
          info: { email: info.email, picture: info.picture, scopes: info.scopes },
          drive: { files: drive.recentFiles },
          gmail: { messages: gmail.messages },
        });
      }

      case "drive": {
        const q = url.searchParams.get("q") ?? undefined;
        const pageToken = url.searchParams.get("pageToken") ?? undefined;
        const maxResults = Math.min(Number(url.searchParams.get("maxResults") ?? "25"), 50);
        const drive = await listDriveFiles({
          membreId: membre.id,
          source: "client",
          q,
          pageToken,
          maxResults,
        });
        return json({ ok: true, connected: true, drive: { files: drive.files, nextPageToken: drive.nextPageToken } });
      }

      case "gmail": {
        const q = url.searchParams.get("q") ?? undefined;
        const maxResults = Math.min(Number(url.searchParams.get("maxResults") ?? "10"), 20);
        const gmail = await listGmailMessages({
          membreId: membre.id,
          source: "client",
          q,
          maxResults,
        });
        return json({ ok: true, connected: true, gmail: { messages: gmail.messages, nextPageToken: gmail.nextPageToken } });
      }

      default:
        return json({ ok: false, error: `Service inconnu: ${service}` }, 400);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "UNKNOWN";
    if (message === "GOOGLE_NOT_AUTHENTICATED") {
      return json({ ok: true, connected: false });
    }
    console.error("[google/workspace]", { service, error: message });
    return json({ ok: false, error: message }, 502);
  }
};

function json(body: WorkspaceResponse, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
