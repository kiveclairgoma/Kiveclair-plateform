import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import node from "@astrojs/node";

// SSR (server) : nécessaire pour les routes API d'authentification et de soumission.
// En local : `pnpm --filter @kiveclair/community dev` ou `preview`. En prod Dokploy :
// le build standalone est servi par le conteneur (même pattern que les autres espaces).
export default defineConfig({
  site: "https://community.kiveclair.com",
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [
    tailwind({ applyBaseStyles: true, config: "./tailwind.config.mjs" }),
  ],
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
