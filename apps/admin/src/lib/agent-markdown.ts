import { marked, Renderer } from "marked";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char] ?? char);
}

function safeHref(value: string): string | null {
  try {
    const url = new URL(value, "https://admin.kiveclair.com");
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? value : null;
  } catch {
    return null;
  }
}

export function renderAgentMarkdown(source: string): string {
  const codeBlocks: string[] = [];
  const withoutReservedTokens = String(source ?? "").replace(/@@KV_CODE_\d+@@/g, "");
  const markdown = withoutReservedTokens.replace(/```([\w#+.-]*)\n([\s\S]*?)```/g, (_match, rawLanguage: string, rawCode: string) => {
    const language = rawLanguage.toLowerCase() || "text";
    const escaped = escapeHtml(rawCode);
    const index = codeBlocks.push(
      `<div class="agent-code-block"><div class="agent-code-toolbar"><span>${escapeHtml(language)}</span><button type="button" data-copy-code>Copier le code</button></div><pre><code class="hljs language-${escapeHtml(language)}">${escaped}</code></pre></div>`,
    ) - 1;
    return `\n\n@@KV_CODE_${index}@@\n\n`;
  });

  const renderer = new Renderer();
  renderer.link = ({ href, title, text }) => {
    const safe = safeHref(href);
    if (!safe) return text;
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
    return `<a href="${safe}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`;
  };

  const html = marked.parse(markdown, { renderer, async: false }) as string;

  return html.replace(/@@KV_CODE_(\d+)@@/g, (_match, index: string) => codeBlocks[Number(index)] ?? "");
}
