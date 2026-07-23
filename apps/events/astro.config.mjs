import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import preset from "@kiveclair/design-system/tailwind";
import node from "@astrojs/node";

// Kiveclair Events — agenda + projets communautaires.
// SSR (server) : nécessaire pour les routes API de soumission (événement / projet) et la session.
export default defineConfig({
  site: "https://events.kiveclair.com",
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [tailwind({ configFile: "./tailwind.config.mjs" })],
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
