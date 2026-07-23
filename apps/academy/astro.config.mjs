import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import node from "@astrojs/node";

export default defineConfig({
  site: "https://academy.kiveclair.com",
  output: "server",
  adapter: node({ mode: "standalone" }),
  integrations: [tailwind({ applyBaseStyles: true })],
  vite: {
    ssr: { noExternal: ["@kiveclair/db", "@kiveclair/design-system", "drizzle-orm", "postgres"] },
  },
});
