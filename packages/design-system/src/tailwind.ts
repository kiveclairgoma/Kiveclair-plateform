import type { Config } from "tailwindcss";

/**
 * Preset Tailwind partagé par tous les espaces Kiveclair.
 * Base sombre (navy/anthracite) + accents jaune/teal, inspiré btrust.tech
 * (sombre/épuré) mais aux couleurs de la marque.
 *
 * Inclut désormais des couleurs SÉMANTIQUES (bg/surface/card/text/muted/bord)
 * pilotées par variables CSS pour le thème light/dark premium. Ces variables
 * sont définies par chaque app dans son layout (:root = clair, .dark = sombre).
 * Rétrocompatible : une app qui ne définit pas les variables ne génère pas les classes.
 *
 * `content` en glob RELATIF à ce fichier (packages/design-system/src) :
 * on remonte à la racine du monorepo puis on scanne le src de chaque app
 * et du design-system. Sans ça, le CSS custom (bg-navy, text-jaune…) est vide.
 */
const preset: Partial<Config> = {
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        jaune: "#F2BF30",
        anthracite: "#2C323D",
        navy: "#1B2A41",
        teal: "#00AF91",
        pilier: {
          bitcoin: "#F2BF30",
          ia: "#7C8CF8",
          opensource: "#00AF91",
          entrepreneuriat: "#FF8A5B",
        },
        // Couleurs sémantiques -> variables CSS (thème light/dark par app)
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
        mono: ["JetBrains Mono", "Fira Code", "monospace"],
      },
      borderRadius: {
        composant: "8px",
        carte: "16px",
      },
      boxShadow: {
        "soft-dark": "0 4px 24px rgba(0,0,0,0.35)",
        "soft-light": "0 4px 24px rgba(15,23,42,0.08)",
      },
    },
  },
  plugins: [],
};

export default preset;
