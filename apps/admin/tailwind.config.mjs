import preset from "@kiveclair/design-system/tailwind";

/**
 * Config Tailwind — admin (interface interne)
 *
 * `content` doit inclure le src du design system : Tailwind ne le scanne pas
 * automatiquement, et les composants partagés (Icon, BaseLayout…)
 * utilisent des classes utilitaires qui, sinon, ne seraient pas générées.
 *
 * @type {import('tailwindcss').Config}
 */
export default {
  presets: [preset],
  content: [
    "./src/**/*.{astro,html,js,jsx,ts,tsx,md,mdx}",
    "../../packages/design-system/src/**/*.{astro,html,js,jsx,ts,tsx}",
  ],
};
