/**
 * Design tokens Kiveclair — inspirés de btrust.tech (sombre, épuré, high-signal)
 * mais aux couleurs de la marque.
 */
export const colors = {
  jaune: "#F2BF30", // Jaune Solaire (Primary)
  anthracite: "#2C323D", // Secondary
  navy: "#1B2A41", // fond sombre (sceau)
  teal: "#00AF91", // Accent
  blanc: "#FFFFFF",
} as const;

export const fontFamily = {
  title: "'Outfit', system-ui, sans-serif",
  body: "'Inter', system-ui, sans-serif",
  mono: "'JetBrains Mono', 'Fira Code', monospace",
} as const;

export const radius = {
  composant: "8px",
  carte: "16px",
} as const;

export const palette = {
  // piliers
  bitcoin: colors.jaune,
  ia: "#7C8CF8",
  openSource: tealSafe(),
  entrepreneuriat: "#FF8A5B",
} as const;

function tealSafe() {
  return "#00AF91";
}
