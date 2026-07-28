import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import { marked, Renderer } from "marked";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("shell", bash);
hljs.registerLanguage("css", css);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("js", javascript);
hljs.registerLanguage("json", json);
hljs.registerLanguage("python", python);
hljs.registerLanguage("py", python);
hljs.registerLanguage("sql", sql);
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("ts", typescript);
hljs.registerLanguage("html", xml);
hljs.registerLanguage("xml", xml);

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
    const language = rawLanguage.toLowerCase();
    const highlighted = language && hljs.getLanguage(language)
      ? hljs.highlight(rawCode, { language }).value
      : hljs.highlightAuto(rawCode).value;
    const index = codeBlocks.push(
      `<div class="agent-code-block"><div class="agent-code-toolbar"><span>${escapeHtml(language || "code")}</span><button type="button" data-copy-code>Copier le code</button></div><pre><code class="hljs language-${escapeHtml(language || "text")}">${highlighted}</code></pre></div>`,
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

  // Neutraliser le HTML brut avant de le passer à marked
  const sanitized = markdown.replace(/<[^>]*>/g, (match) => escapeHtml(match));

  const html = marked.parse(sanitized, { renderer, async: false }) as string;

  return html.replace(/@@KV_CODE_(\d+)@@/g, (_match, index: string) => codeBlocks[Number(index)] ?? "");
}
