import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";

export default defineConfig({
  site: "https://kiveclair.com",
  integrations: [tailwind({ configFile: "./tailwind.config.mjs" })],
  vite: {
    ssr: { noExternal: ["@kiveclair/db", "@kiveclair/design-system"] },
  },
});
