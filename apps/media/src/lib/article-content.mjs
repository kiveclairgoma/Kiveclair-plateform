const INTERNAL_HOSTS = new Set([
  "kiveclair.com",
  "www.kiveclair.com",
  "academy.kiveclair.com",
  "admin.kiveclair.com",
  "community.kiveclair.com",
  "events.kiveclair.com",
  "hub.kiveclair.com",
  "media.kiveclair.com",
]);

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderStrong(value) {
  return value.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

function linkAttributes(rawUrl) {
  try {
    const url = rawUrl.startsWith("/")
      ? new URL(rawUrl, "https://media.kiveclair.com")
      : new URL(rawUrl);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    const internal = rawUrl.startsWith("/") || INTERNAL_HOSTS.has(url.hostname.toLowerCase());
    return {
      href: escapeHtml(rawUrl),
      suffix: internal ? "" : ' target="_blank" rel="noopener noreferrer"',
    };
  } catch {
    return null;
  }
}

export function extractArticleLinks(value) {
  const links = [];
  const seen = new Set();
  const linkPattern = /\[([^\]]+)\]\(([^)]+)\)/g;

  for (const match of String(value ?? "").matchAll(linkPattern)) {
    const label = match[1].replace(/\*\*/g, "").trim();
    const rawUrl = match[2].trim();
    const attributes = linkAttributes(rawUrl);
    if (!label || !attributes || seen.has(attributes.href)) continue;
    seen.add(attributes.href);
    links.push({
      label,
      url: rawUrl,
      external: attributes.suffix !== "",
    });
  }

  return links;
}

export function renderInlineMarkdown(value) {
  const raw = String(value ?? "");
  const linkPattern = /\[([^\]]+)\]\(([^)]+)\)/g;
  let html = "";
  let cursor = 0;

  for (const match of raw.matchAll(linkPattern)) {
    const index = match.index ?? 0;
    html += renderStrong(escapeHtml(raw.slice(cursor, index)));
    const label = renderStrong(escapeHtml(match[1]));
    const attributes = linkAttributes(match[2].trim());
    html += attributes
      ? `<a href="${attributes.href}"${attributes.suffix} class="article-link">${label}</a>`
      : label;
    cursor = index + match[0].length;
  }

  html += renderStrong(escapeHtml(raw.slice(cursor)));
  return html;
}

export function stripMarkdown(value, maxLength = 220) {
  const plain = String(value ?? "")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^[-*>]\s+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

export function parseArticle(content) {
  const rawBlocks = String(content ?? "").split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  const blocks = [];

  for (const block of rawBlocks) {
    const lines = block.split(/\n/).map((line) => line.trim()).filter(Boolean);
    const first = lines[0] ?? "";

    if (/^#{2,3}\s+en bref\s*$/i.test(first) || /^\*{0,2}en bref\*{0,2}\s*$/i.test(first)) {
      const items = lines.slice(1)
        .filter((line) => /^[-*]\s+/.test(line))
        .map((line) => line.replace(/^[-*]\s+/, "").trim());
      blocks.push({ type: "enbref", items });
      continue;
    }
    if (/^##\s+/.test(first)) {
      blocks.push({ type: "h2", text: first.replace(/^##\s+/, "") });
      continue;
    }
    if (/^###\s+/.test(first)) {
      blocks.push({ type: "h3", text: first.replace(/^###\s+/, "") });
      continue;
    }
    if (first.startsWith(">")) {
      blocks.push({ type: "blockquote", text: renderInlineMarkdown(block.replace(/^>\s*/, "")) });
      continue;
    }
    blocks.push({ type: "p", text: renderInlineMarkdown(block.replace(/\n+/g, " ")) });
  }

  const chapo = blocks.find((block) => block.type === "p") ?? null;
  const enBref = blocks.find((block) => block.type === "enbref") ?? null;
  return {
    chapo,
    enBref,
    body: blocks.filter((block) => block !== chapo && block !== enBref),
  };
}
