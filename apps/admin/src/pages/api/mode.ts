import type { APIRoute } from "astro";

/**
 * POST /api/mode — Bascule entre les modes Modération/Gestion
 * Définit un cookie kv_admin_mode et redirige vers la page d'accueil du mode.
 */
export const prerender = false;

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
  const form = await request.formData();
  const mode = String(form.get("mode") ?? "");
  const allowed = ["oversight", "management"];

  if (!allowed.includes(mode)) {
    return redirect("/", 302);
  }

  cookies.set("kv_admin_mode", mode, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 365 * 24 * 3600, // 1 an
    secure: import.meta.env.PROD,
  });

  const target = mode === "oversight" ? "/moderation" : "/gestion";
  return redirect(target, 302);
};
