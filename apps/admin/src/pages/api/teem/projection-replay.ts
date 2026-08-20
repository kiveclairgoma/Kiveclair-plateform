import type { APIRoute } from "astro";
import { timingSafeEqual } from "node:crypto";
import { isTeemOperation } from "../../../lib/teem";
import { replayProjectionRetries } from "./[operation]";

export const prerender = false;

// Garde-fou : au plus un rejeu complet par seconde (le timer systemd tourne toutes les 2 min).
const REPLAY_MIN_INTERVAL_MS = 1_000;
let lastReplayAt = 0;

function secretMatches(provided: string | null, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export const POST: APIRoute = async ({ request }) => {
  const expected = process.env.TEEM_PROJECTION_REPLAY_SECRET ?? "";
  if (!expected || !secretMatches(request.headers.get("x-teem-replay-secret"), expected)) {
    return new Response("Non autorisé", { status: 401 });
  }
  const now = Date.now();
  if (now - lastReplayAt < REPLAY_MIN_INTERVAL_MS) {
    return new Response(JSON.stringify({ ok: false, reason: "rate_limited" }), { status: 429 });
  }
  lastReplayAt = now;
  const { db, schema } = await import("@kiveclair/db");
  const operations = [
    "event.create", "event.update", "task.create", "task.update", "task.transition",
    "transaction.create", "swap.create", "setting.update", "comment.create",
  ].filter(isTeemOperation);
  const results: Record<string, string> = {};
  for (const operation of operations) {
    try {
      await replayProjectionRetries(db, schema, operation);
      results[operation] = "ok";
    } catch (error) {
      results[operation] = error instanceof Error ? error.name : "UNKNOWN";
    }
  }
  return new Response(JSON.stringify({ ok: true, results }), {
    status: 200,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
};
