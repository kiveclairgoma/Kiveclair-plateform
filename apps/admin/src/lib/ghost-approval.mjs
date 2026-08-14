const CALLBACK_RE = /^ghost:(publish|reject):([1-9][0-9]*)$/;

export function buildGhostApprovalKeyboard(runId) {
  if (!Number.isSafeInteger(runId) || runId <= 0) throw new Error("GHOST_APPROVAL_RUN_ID_INVALID");
  return [[
    { text: "Publier sur Media", callback_data: `ghost:publish:${runId}` },
    { text: "Rejeter", callback_data: `ghost:reject:${runId}` },
  ]];
}

export function parseGhostApprovalCallback(value) {
  const match = String(value ?? "").trim().match(CALLBACK_RE);
  if (!match) return null;
  const runId = Number(match[2]);
  if (!Number.isSafeInteger(runId) || runId <= 0) return null;
  return { action: match[1], runId };
}