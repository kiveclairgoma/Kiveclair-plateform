import type { APIRoute } from "astro";
import { destroySession } from "@kiveclair/auth";

export const prerender = false;

export const POST: APIRoute = async ({ cookies, redirect }) => {
  const sessionId = cookies.get("kv_session")?.value;
  if (sessionId) {
    try {
      await destroySession(sessionId);
    } catch {
      /* ignore */
    }
  }
  cookies.delete("kv_session", { path: "/" });
  return redirect("/login", 303);
};
