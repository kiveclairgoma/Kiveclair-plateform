import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import preset from "@kiveclair/design-system/tailwind";

// Note : `@astrojs/tailwind` v5 n'applique PAS le `config` inline — il faut
// passer un `configFile`. Le content y est défini pour scanner ./src de l'app.
export default defineConfig({
  site: "https://media.kiveclair.com",
  integrations: [tailwind({ configFile: "./tailwind.config.mjs" })],
  vite: {
    ssr: { noExternal: ["@kiveclair/db", "@kiveclair/design-system"] },
  },
});
