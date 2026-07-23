import preset from "@kiveclair/design-system/tailwind";

/**
 * Config Tailwind de la vitrine — étend le preset partagé avec des couleurs
 * SÉMANTIQUES pilotées par variables CSS (light/dark premium).
 * Les variables sont définies dans src/layouts/Base.astro (:root / .dark).
 * Le preset partagé (couleurs fixes jaune/teal/navy/anthracite) reste intact
 * pour les autres espaces du monorepo.
 *
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ["./src/**/*.{astro,html,js,jsx,ts,tsx,md,mdx}"],
  darkMode: "class",
  presets: [preset],
  theme: {
    extend: {
      colors: {
        // Couleurs sémantiques -> variables CSS (changées par le thème)
        bg: "rgb(var(--bg) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        card: "rgb(var(--card) / <alpha-value>)",
        text: "rgb(var(--text) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        bord: "rgb(var(--border) / <alpha-value>)",
      },
      fontFamily: {
        title: ["Outfit", "system-ui", "sans-serif"],
        body: ["Inter", "system-ui", "sans-serif"],
      },
      borderRadius: {
        composant: "8px",
        carte: "16px",
      },
      boxShadow: {
        "soft-dark": "0 4px 24px rgba(0,0,0,0.35)",
        "soft-light": "0 4px 24px rgba(15,23,42,0.08)",
        glow: "0 0 40px rgba(242,191,48,0.18)",
      },
      maxWidth: {
        ecran: "80rem",
      },
    },
  },
};
