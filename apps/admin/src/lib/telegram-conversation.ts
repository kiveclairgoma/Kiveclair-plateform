import type { AiChatMessage } from "./ai-provider.ts";

interface TelegramRunRow {
  id: number;
  statut: string;
  input: unknown;
  output: unknown;
  startedAt: Date;
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

export function buildTelegramRunContext(
  rows: readonly TelegramRunRow[],
  currentRunId: number,
  membreId: number,
  chatId: number,
): { supersededBy: number | null; history: AiChatMessage[] } {
  const relevant = rows
    .filter((row) => {
      const input = object(row.input);
      return Number(input.membreId) === membreId && Number(input.chatId) === chatId;
    })
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime() || a.id - b.id);
  const current = relevant.find((row) => row.id === currentRunId);
  if (!current) return { supersededBy: null, history: [] };

  const superseded = relevant.find((row) => row.id > current.id && row.startedAt.getTime() >= current.startedAt.getTime());
  if (superseded) return { supersededBy: superseded.id, history: [] };

  const history = relevant
    .filter((row) => row.id !== current.id && row.startedAt.getTime() <= current.startedAt.getTime())
    .slice(-10)
    .flatMap((row): AiChatMessage[] => {
      const instruction = String(object(row.input).instruction ?? "").trim();
      const reply = String(object(row.output).reply ?? "").trim();
      return [
        ...(instruction ? [{ role: "user" as const, content: instruction }] : []),
        ...(reply ? [{ role: "assistant" as const, content: reply }] : []),
      ];
    })
    .slice(-20);

  return { supersededBy: null, history };
}
