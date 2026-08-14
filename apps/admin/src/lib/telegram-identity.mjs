const USERNAME_RE = /^[a-z0-9_]{5,32}$/;

export function normalizeTelegramUsername(value) {
  return String(value ?? "").trim().replace(/^@/, "").toLowerCase();
}

export function parseTelegramEnrollmentMap(value) {
  const entries = new Map();
  for (const rawEntry of String(value ?? "").split(",")) {
    const [rawUsername, rawMemberId, rawRole] = rawEntry.split(":").map((part) => part?.trim());
    const username = normalizeTelegramUsername(rawUsername);
    const membreId = Number(rawMemberId);
    const role = rawRole === "admin" || rawRole === "hq" || rawRole === "lead" ? rawRole : null;
    if (USERNAME_RE.test(username) && Number.isInteger(membreId) && membreId > 0 && role) {
      entries.set(username, { username, membreId, role });
    }
  }
  return entries;
}

export function telegramBindingKey(username) {
  return `telegram.identity.${normalizeTelegramUsername(username)}`;
}

export function parseTelegramBinding(value) {
  try {
    const parsed = JSON.parse(String(value ?? ""));
    const telegramUserId = Number(parsed.telegramUserId);
    const chatId = Number(parsed.chatId);
    const membreId = Number(parsed.membreId);
    const role = parsed.role === "admin" || parsed.role === "hq" || parsed.role === "lead" ? parsed.role : null;
    if (!Number.isSafeInteger(telegramUserId) || !Number.isSafeInteger(chatId) || !Number.isInteger(membreId) || membreId <= 0 || !role) return null;
    return { telegramUserId, chatId, membreId, role };
  } catch {
    return null;
  }
}

export function resolveTelegramBinding({ chatId, userId, bindings }) {
  if (!Number.isSafeInteger(chatId) || !Number.isSafeInteger(userId) || chatId !== userId) return null;
  return bindings.find((binding) => binding && binding.chatId === chatId && binding.telegramUserId === userId) ?? null;
}

export function canEnrollTelegramAccount({ chatId, userId, username, text, enrollmentMap }) {
  if (!Number.isSafeInteger(chatId) || !Number.isSafeInteger(userId) || chatId !== userId) return null;
  if (!String(text ?? "").trim().toLowerCase().startsWith("/start")) return null;
  return enrollmentMap.get(normalizeTelegramUsername(username)) ?? null;
}
