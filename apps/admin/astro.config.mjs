import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import node from "@astrojs/node";

// SSR (server) : nécessaire pour la session, le guard admin et les actions de modération.
// Même pattern que apps/community. En prod Dokploy : build standalone servi par le conteneur.
export default defineConfig({
  site: "https://admin.kiveclair.com",
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [tailwind({ applyBaseStyles: true, config: "./tailwind.config.mjs" })],
  vite: {
    ssr: {
      // Bundler nos packages maison + drizzle-orm/postgres (sinon « and is not defined »).
      noExternal: [
        "@kiveclair/db",
        "@kiveclair/design-system",
        "@kiveclair/auth",
        "drizzle-orm",
        "postgres",
        "marked",
        "highlight.js",
      ],
    },
  },
});
