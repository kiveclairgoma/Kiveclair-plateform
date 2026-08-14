const MAX_TELEGRAM_HTML = 3_900;
const MAX_SOURCE_TEXT = 3_400;

function escapeHtml(value) {
  return value.replace(/[&<>]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char] ?? char);
}

export function telegramHtmlFromMarkdown(value) {
  const source = String(value ?? "").trim();
  const truncated = source.length > MAX_SOURCE_TEXT;
  let rendered = escapeHtml(source.slice(0, MAX_SOURCE_TEXT))
    .replace(/^#{1,6}\s+(.+)$/gm, "<b>$1</b>")
    .replace(/\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
    .replace(/__([^_\n]+)__/g, "<b>$1</b>")
    .replace(/^\s*[-*]\s+/gm, "• ")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/^#{1,6}\s*/gm, "")
    .trim();
  if (truncated) rendered += "…";
  return rendered.slice(0, MAX_TELEGRAM_HTML);
}
