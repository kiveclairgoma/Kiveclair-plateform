export const TELEGRAM_RUN_RETRY_AFTER_MS = 5 * 60 * 1000;

export function classifyTelegramRun(
  run,
  nowMs = Date.now(),
) {
  if (!run) return "insert";
  if (run.statut === "completed") return "duplicate";
  if (run.statut === "failed") return "retry";
  if (["running", "publishing", "reconciliation"].includes(run.statut)) {
    const startedAt = run.startedAt == null ? Number.NaN : new Date(run.startedAt).getTime();
    return Number.isFinite(startedAt) && nowMs - startedAt >= TELEGRAM_RUN_RETRY_AFTER_MS
      ? "retry"
      : "in_flight";
  }
  return "in_flight";
}
