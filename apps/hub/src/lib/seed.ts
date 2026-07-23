/**
 * Données de secours (seed) pour l'Open Hub.
 *
 * Ces outils & skills sont affichés UNIQUEMENT si la base Postgres est
 * indisponible au build (DB éteinte, migrate non jouée, réseau coupé…).
 * Le build reste donc toujours vert : pas de dépendance bloquante.
 *
 * Format aligné sur le schéma `outil` de @kiveclair/db (packages/db/src/schema.ts).
 * Couvre les 4 piliers Kiveclair : Bitcoin, IA, Open Source, Entrepreneuriat.
 */

export interface OutilSeed {
  id: number;
  nom: string;
  type: "outil" | "skill";
  description: string | null;
  readme: string | null;
  langage: string | null;
  tags: string[];
  licence: string | null;
  githubUrl: string | null;
  stars: number;
  auteurId: number | null;
  statut: "pending" | "approved" | "rejected";
  motif: string | null;
}

export const seedOutils: OutilSeed[] = [
  {
    id: 1,
    nom: "BTC-Lightning-Wallet",
    type: "outil",
    description:
      "Portefeuille Lightning non-custodial pensé pour la RDC : ouverture de canal, paiement en Sats et historique hors-ligne.",
    readme:
      "# ⚡ BTC-Lightning-Wallet\n\nPortefeuille Lightning minimaliste, conçu pour fonctionner même sur connexion intermittente.\n\n## Fonctionnalités\n- Ouverture de canal en un clic\n- Paiement en Sats avec confirmation instantanée\n- Mode dégradé : historique consultable hors-ligne\n\n## Installation\n```bash\nnpm install @kiveclair/btc-lightning-wallet\n```\n\n## Licence\nMIT — contributions bienvenues.",
    langage: "TypeScript",
    tags: ["bitcoin", "lightning", "souveraineté"],
    licence: "MIT",
    githubUrl: "https://github.com/kiveclair/btc-lightning-wallet",
    stars: 142,
    auteurId: null,
    statut: "approved",
    motif: null,
  },
  {
    id: 2,
    nom: "prompt-ia-local",
    type: "skill",
    description:
      "Skill : construire des prompts robustes pour faire tourner un LLM en local (Ollama) sans dépendre du cloud.",
    readme:
      "# 🧠 prompt-ia-local\n\nUn skill pour rédiger des prompts qui marchent sur des modèles légers en local.\n\n## Quand l'utiliser\n- Confidentialité des données\n- Pas de connexion internet fiable\n\n## Exemple\n```\nTu es un assistant pédagogique. Réponds en français, en 3 points max.\n```",
    langage: "Markdown",
    tags: ["ia", "llm", "local-first"],
    licence: "CC-BY-4.0",
    githubUrl: "https://github.com/kiveclair/prompt-ia-local",
    stars: 88,
    auteurId: null,
    statut: "approved",
    motif: null,
  },
  {
    id: 3,
    nom: "kiv-compliance-scanner",
    type: "outil",
    description:
      "Scanner de licences open source : détecte les dépendances non-compliant avant un déploiement public.",
    readme:
      "# 🔍 kiv-compliance-scanner\n\nAnalyse ton `Cargo.toml` / `package.json` et signale les licences copyleft incompatibles.\n\n## Sortie\n```\n⚠️  GPL-3.0 détectée dans `dep-x` — incompatible avec un dépôt MIT\n```",
    langage: "Rust",
    tags: ["open-source", "licence", "sécurité"],
    licence: "Apache-2.0",
    githubUrl: "https://github.com/kiveclair/kiv-compliance-scanner",
    stars: 56,
    auteurId: null,
    statut: "approved",
    motif: null,
  },
  {
    id: 4,
    nom: "business-model-canvas-rdc",
    type: "skill",
    description:
      "Skill : remplir un Business Model Canvas adapté au contexte congolais (cash, mobile money, saisonnalité).",
    readme:
      "# 🚀 business-model-canvas-rdc\n\nUn canevas qui remplace « canaux » et « revenus » par des réalités locales : mobile money, marchés de proximité, cycles agricoles.",
    langage: "Markdown",
    tags: ["entrepreneuriat", "business", "rdc"],
    licence: "CC-BY-SA-4.0",
    githubUrl: "https://github.com/kiveclair/business-model-canvas-rdc",
    stars: 73,
    auteurId: null,
    statut: "approved",
    motif: null,
  },
  {
    id: 5,
    nom: "ln-paywall",
    type: "outil",
    description:
      "Micro-paiements Lightning pour protéger un article ou un fichier : 10 Sats pour déverrouiller.",
    readme:
      "# 🔐 ln-paywall\n\nAjoute une paywall Lightning à n'importe quel contenu statique.\n\n```js\nimport { protect } from 'ln-paywall';\nprotect('/article.html', { price: 10 });\n```",
    langage: "Go",
    tags: ["bitcoin", "lightning", "monétisation"],
    licence: "MIT",
    githubUrl: "https://github.com/kiveclair/ln-paywall",
    stars: 119,
    auteurId: null,
    statut: "approved",
    motif: null,
  },
  {
    id: 6,
    nom: "rag-knowledge-base",
    type: "skill",
    description:
      "Skill : monter une base de connaissances RAG légère sur les documents internes de la communauté.",
    readme:
      "# 📚 rag-knowledge-base\n\nAssemble une base RAG à partir de PDF et de notes Markdown, sans infra lourde.",
    langage: "Python",
    tags: ["ia", "rag", "vecteurs"],
    licence: "MIT",
    githubUrl: "https://github.com/kiveclair/rag-knowledge-base",
    stars: 64,
    auteurId: null,
    statut: "approved",
    motif: null,
  },
  {
    id: 7,
    nom: "open-data-goma",
    type: "outil",
    description:
      "API open data des services publics de Goma : marchés, eau, électricité. Données libres et contributives.",
    readme:
      "# 🗺️ open-data-goma\n\nAgrège les données ouvertes de la ville de Goma dans une API REST.\n\n## Endpoints\n- `GET /v1/marches`\n- `GET /v1/eau`",
    langage: "JavaScript",
    tags: ["open-source", "data", "goma"],
    licence: "ODbL",
    githubUrl: "https://github.com/kiveclair/open-data-goma",
    stars: 41,
    auteurId: null,
    statut: "approved",
    motif: null,
  },
  {
    id: 8,
    nom: "pitch-investor-fr",
    type: "skill",
    description:
      "Skill : structurer un pitch de 3 minutes pour convaincre un investisseur francophone.",
    readme:
      "# 🎤 pitch-investor-fr\n\nUn squelette de pitch : problème → solution → traction → demande.",
    langage: "Markdown",
    tags: ["entrepreneuriat", "pitch", "finance"],
    licence: "CC-BY-4.0",
    githubUrl: "https://github.com/kiveclair/pitch-investor-fr",
    stars: 37,
    auteurId: null,
    statut: "approved",
    motif: null,
  },
  {
    id: 9,
    nom: "sats-tip-jar",
    type: "outil",
    description:
      "Boîte à pourboires en Sats intégrable sur un blog ou un profil : un QR code Lightning, rien de plus.",
    readme:
      "# 🪙 sats-tip-jar\n\nAjoute un bouton « Tip en Sats » partout.\n\n```html\n<sats-tip jar=\"kiveclair\"></sats-tip>\n```",
    langage: "TypeScript",
    tags: ["bitcoin", "lightning", "don"],
    licence: "MIT",
    githubUrl: "https://github.com/kiveclair/sats-tip-jar",
    stars: 95,
    auteurId: null,
    statut: "approved",
    motif: null,
  },
];
