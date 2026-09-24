import type { Config } from "tailwindcss";

/**
 * Preset Tailwind partagé par tous les espaces Kiveclair.
 *
 * Source de vérité unique pour les couleurs, la typographie, les rayons et
 * les ombres. Toute app du monorepo hérite de ces valeurs : une seule
 * modification se propage partout.
 *
 * Couleurs sémantiques (bg / surface / card / text / muted / bord) pilotées
 * par variables CSS, définies dans packages/design-system/styles/premium.css.
 *
 * ATTENTION `content` : Tailwind ne scanne pas `packages/design-system/src`
 * depuis ce fichier. Chaque app doit donc ajouter ce glob à son propre
 * `content`, sinon les classes utilitaires utilisées dans les composants
 * partagés ne sont pas générées :
 *   "../../packages/design-system/src/**\/*.{astro,js,ts}"
 */
const preset: Partial<Config> = {
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        /* Marque */
        jaune: "#F2BF30",
        anthracite: "#2C323D",
        navy: "#1B2A41",
        teal: "#00AF91",
        ink: "#111827",

        /* Piliers */
        pilier: {
          bitcoin: "#F2BF30",
          ia: "#7C8CF8",
          opensource: "#00AF91",
          entrepreneuriat: "#FF8A5B",
        },

        /* Variantes de texte accessibles (AA sur fond clair) */
        "jaune-dark": "#654300",
        "teal-dark": "#005F50",
        "ia-dark": "#3730A3",
        "entrepreneuriat-dark": "#8A3A12",

        /* Couleurs sémantiques -> variables CSS (thème clair/sombre) */
        bg: "rgb(var(--bg) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        card: "rgb(var(--card) / <alpha-value>)",
        sunken: "rgb(var(--sunken) / <alpha-value>)",
        text: "rgb(var(--text) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        bord: "rgb(var(--border) / <alpha-value>)",
        "bord-strong": "rgb(var(--border-strong) / <alpha-value>)",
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
        glow: "0 0 40px rgba(242,191,48,0.18)",
      },

      maxWidth: {
        ecran: "80rem",
        mesure: "70ch",
      },
    },
  },
  plugins: [],
};

export default preset;
