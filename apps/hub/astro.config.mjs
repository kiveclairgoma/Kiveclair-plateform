import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import node from "@astrojs/node";

// Open Hub — espace dépôt public d'outils & skills Kiveclair.
// SSR (server) : nécessaire pour la route API de soumission d'outil et la session membre.
export default defineConfig({
  site: "https://hub.kiveclair.com",
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [tailwind({ applyBaseStyles: true })],
  vite: {
    ssr: {
      // Bundler nos packages TS maison ET drizzle-orm/postgres (sinon la ré-export
      // `and`/`or` de @kiveclair/db laisse une référence non résolue au chargement).
      noExternal: [
        "@kiveclair/db",
        "@kiveclair/design-system",
        "@kiveclair/auth",
        "drizzle-orm",
        "postgres",
      ],
    },
  },
});
