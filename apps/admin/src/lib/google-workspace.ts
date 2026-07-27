import { getValidAccessToken } from "./google-auth";

/**
 * Proxies Google Workspace APIs : Gmail, Drive, Docs, Sheets.
 * Chaque fonction récupère l'access_token du membre et appelle l'API REST Google.
 */

const GOOGLE_APIS = {
  gmail: "https://gmail.googleapis.com/gmail/v1",
  drive: "https://www.googleapis.com/drive/v3",
  docs: "https://docs.googleapis.com/v1",
  sheets: "https://sheets.googleapis.com/v4",
} as const;

interface GoogleApiOptions {
  membreId: number;
  source: string; // "server" ou "client" (pour l'audit)
}

async function googleFetch(
  path: string,
  options: GoogleApiOptions,
  init?: RequestInit,
): Promise<Response> {
  const token = await getValidAccessToken(options.membreId);
  if (!token) throw new Error("GOOGLE_NOT_AUTHENTICATED");

  const res = await fetch(path, {
    ...init,
    headers: {
      ...init?.headers,
      Authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
  });

  if (res.status === 401) {
    throw new Error("GOOGLE_TOKEN_EXPIRED");
  }

  return res;
}

// ——— Gmail ———
export interface GmailMessage {
  id: string;
  threadId: string;
  snippet: string;
  payload?: { headers: Array<{ name: string; value: string }> };
  internalDate: string;
}

export async function listGmailMessages(
  options: GoogleApiOptions & { maxResults?: number; q?: string },
): Promise<{ messages: GmailMessage[]; nextPageToken?: string }> {
  const params = new URLSearchParams();
  params.set("maxResults", String(options.maxResults ?? 20));
  if (options.q) params.set("q", options.q);

  const res = await googleFetch(
    `${GOOGLE_APIS.gmail}/users/me/messages?${params}`,
    options,
  );

  const data = await res.json();
  const messages = (data.messages ?? []) as Array<{ id: string }>;

  // Récupérer les détails de chaque message (snippet, headers)
  const details: GmailMessage[] = [];
  for (const msg of messages.slice(0, 10)) {
    try {
      const detailRes = await googleFetch(
        `${GOOGLE_APIS.gmail}/users/me/messages/${msg.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        options,
      );
      if (detailRes.ok) details.push(await detailRes.json());
    } catch {
      // skip les messages qui échouent
    }
  }

  return { messages: details, nextPageToken: data.nextPageToken };
}

// ——— Drive ———
export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  webViewLink?: string;
  iconLink?: string;
  modifiedTime?: string;
  size?: string;
  owners?: Array<{ displayName: string }>;
}

export async function listDriveFiles(
  options: GoogleApiOptions & { maxResults?: number; q?: string; pageToken?: string },
): Promise<{ files: DriveFile[]; nextPageToken?: string }> {
  const params = new URLSearchParams();
  params.set("pageSize", String(options.maxResults ?? 25));
  params.set(
    "fields",
    "nextPageToken,files(id,name,mimeType,webViewLink,iconLink,modifiedTime,size,owners)",
  );
  const qParts: string[] = ["trashed = false"];
  if (options.q) qParts.push(options.q);
  params.set("q", qParts.join(" and "));
  params.set("orderBy", "modifiedTime desc");
  if (options.pageToken) params.set("pageToken", options.pageToken);

  const res = await googleFetch(
    `${GOOGLE_APIS.drive}/files?${params}`,
    options,
  );

  const data = await res.json();
  return { files: data.files ?? [], nextPageToken: data.nextPageToken };
}

// ——— Docs ———
export interface GoogleDoc {
  documentId: string;
  title: string;
  body?: unknown;
}

export async function getDoc(
  documentId: string,
  options: GoogleApiOptions,
): Promise<GoogleDoc | null> {
  const res = await googleFetch(
    `${GOOGLE_APIS.docs}/documents/${documentId}`,
    options,
  );
  if (!res.ok) return null;
  return res.json();
}

// ——— Sheets ———
export interface GoogleSheet {
  spreadsheetId: string;
  properties: { title: string };
  sheets: Array<{ properties: { title: string; sheetId: number } }>;
}

export async function getSheet(
  spreadsheetId: string,
  options: GoogleApiOptions,
): Promise<GoogleSheet | null> {
  const res = await googleFetch(
    `${GOOGLE_APIS.sheets}/spreadsheets/${spreadsheetId}`,
    options,
  );
  if (!res.ok) return null;
  return res.json();
}

export async function getSheetValues(
  spreadsheetId: string,
  range: string,
  options: GoogleApiOptions,
): Promise<unknown[][] | null> {
  const res = await googleFetch(
    `${GOOGLE_APIS.sheets}/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(range)}`,
    options,
  );
  if (!res.ok) return null;
  const data = await res.json();
  return data.values ?? null;
}

// ——— Recherche globale Drive (rapide, pour l'UI workspace) ———
export async function quickDriveOverview(
  options: GoogleApiOptions,
): Promise<{
  recentFiles: DriveFile[];
  totalFiles: number;
}> {
  try {
    const res = await listDriveFiles({ ...options, maxResults: 8 });
    return { recentFiles: res.files, totalFiles: res.files.length };
  } catch {
    return { recentFiles: [], totalFiles: 0 };
  }
}

// ——— Recherche rapide Gmail ———
export async function quickGmailOverview(
  options: GoogleApiOptions,
): Promise<{
  messages: GmailMessage[];
  total: number;
}> {
  try {
    const res = await listGmailMessages({ ...options, maxResults: 5 });
    return { messages: res.messages, total: res.messages.length };
  } catch {
    return { messages: [], total: 0 };
  }
}
