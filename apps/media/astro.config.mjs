import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import node from "@astrojs/node";
import preset from "@kiveclair/design-system/tailwind";

// Kiveclair Media — Blog & Veille IA.
// SSR (server) : nécessaire pour lire les articles depuis PostgreSQL en temps réel.
export default defineConfig({
  site: "https://media.kiveclair.com",
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [tailwind({ configFile: "./tailwind.config.mjs" })],
  vite: {
    ssr: {
      noExternal: [
        "@kiveclair/db",
        "@kiveclair/design-system",
        "drizzle-orm",
        "postgres",
        "sanitize-html",
      ],
    },
  },
});
