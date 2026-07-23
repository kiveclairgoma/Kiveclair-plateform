import preset from "@kiveclair/design-system/tailwind";

// Config Tailwind propre à l'app Media.
// IMPORTANT : on redéfinit `content` ici car le preset partagé pointe vers
// `./src/**/*` relatif au package design-system (où il n'y a aucun .astro).
// Sans ça, Tailwind ne génère AUCUNE classe utilitaire.
export default {
  presets: [preset],
  content: ["./src/**/*.{astro,html,js,jsx,ts,tsx,md,mdx}"],
};
