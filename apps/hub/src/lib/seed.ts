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
  {
    id: 10, nom: "superpowers", type: "skill",
    description: "Méthode de développement agentique : cadrage, planification, débogage systématique, TDD et revue avant livraison.",
    readme: "# Superpowers\n\nFramework de skills pour agents de code. Installation et documentation dans le dépôt officiel.",
    langage: "Markdown", tags: ["ia", "développement", "agent"], licence: "MIT",
    githubUrl: "https://github.com/obra/superpowers", stars: 262399, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 11, nom: "gstack", type: "skill",
    description: "23 outils structurés jouant les rôles de direction produit, design, ingénierie, QA, documentation et mise en production.",
    readme: "# gstack\n\nConfiguration Claude Code de Garry Tan, organisée en 23 outils spécialisés.",
    langage: "Markdown", tags: ["ia", "développement", "productivité"], licence: "MIT",
    githubUrl: "https://github.com/garrytan/gstack", stars: 124871, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 12, nom: "caveman", type: "skill",
    description: "Réduit les réponses inutiles des agents de code pour obtenir des résultats plus courts et directs.",
    readme: "# Caveman\n\nSkill de concision pour Claude Code. L'auteur annonce jusqu'à 65 % de tokens en moins selon ses propres essais.",
    langage: "Markdown", tags: ["ia", "productivité", "tokens"], licence: "MIT",
    githubUrl: "https://github.com/JuliusBrussee/caveman", stars: 93677, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 13, nom: "ponytail", type: "skill",
    description: "Aide les agents à éviter la sur-ingénierie et à privilégier la solution la plus petite qui répond réellement au besoin.",
    readme: "# Ponytail\n\nUn skill inspiré de la posture du développeur senior pragmatique : moins de code, moins de complexité.",
    langage: "Markdown", tags: ["ia", "développement", "simplicité"], licence: "MIT",
    githubUrl: "https://github.com/DietrichGebert/ponytail", stars: 90599, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 14, nom: "codex-plugin-cc", type: "skill",
    description: "Plugin officiel OpenAI permettant à Claude Code de déléguer une tâche ou une revue à Codex.",
    readme: "# Codex Plugin for Claude Code\n\nUtilise Codex depuis Claude Code pour effectuer des revues ou déléguer des tâches ciblées.",
    langage: "Markdown", tags: ["ia", "claude-code", "codex", "revue"], licence: "Apache-2.0",
    githubUrl: "https://github.com/openai/codex-plugin-cc", stars: 30172, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 15, nom: "i-have-adhd", type: "skill",
    description: "Format de réponse adapté à l'attention : réponse d'abord, peu d'options et une prochaine étape claire.",
    readme: "# i-have-adhd\n\nSkill de présentation ADHD-friendly pour les agents de code.",
    langage: "Markdown", tags: ["ia", "accessibilité", "productivité"], licence: "MIT",
    githubUrl: "https://github.com/ayghri/i-have-adhd", stars: 11900, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 16, nom: "ui-ux-pro-max", type: "skill",
    description: "Bibliothèque d'intelligence design pour choisir des palettes, typographies et patterns UI/UX adaptés.",
    readme: "# UI/UX Pro Max\n\nSkill de conception d'interfaces professionnelles pour plusieurs plateformes.",
    langage: "Python", tags: ["ia", "design", "ui", "ux"], licence: "MIT",
    githubUrl: "https://github.com/nextlevelbuilder/ui-ux-pro-max-skill", stars: 110953, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 17, nom: "taste-skill", type: "skill",
    description: "Directives de goût visuel pour éviter les interfaces génériques produites automatiquement.",
    readme: "# Taste Skill\n\nContraintes et principes destinés à améliorer la qualité des interfaces générées par un agent.",
    langage: "Markdown", tags: ["ia", "design", "interface"], licence: "MIT",
    githubUrl: "https://github.com/Leonxlnx/taste-skill", stars: 68432, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 18, nom: "impeccable", type: "skill",
    description: "Langage de design et collection de commandes pour analyser puis améliorer une interface existante.",
    readme: "# Impeccable\n\nUne passe de finition structurée pour les interfaces construites avec un agent IA.",
    langage: "Markdown", tags: ["ia", "design", "frontend"], licence: "Apache-2.0",
    githubUrl: "https://github.com/pbakaus/impeccable", stars: 51943, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 19, nom: "hyperframes", type: "outil",
    description: "Transforme du HTML et des animations web en vidéos rendues de manière programmable pour les agents.",
    readme: "# Hyperframes\n\nÉcris du HTML, anime-le, puis rends une vidéo. Projet open source de HeyGen.",
    langage: "TypeScript", tags: ["vidéo", "html", "animation", "agent"], licence: "Apache-2.0",
    githubUrl: "https://github.com/heygen-com/hyperframes", stars: 38213, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 20, nom: "emil-skills", type: "skill",
    description: "Skills d'Emil Kowalski pour concevoir des interfaces et animations web précises et naturelles.",
    readme: "# Skills for Design Engineers\n\nCompétences de design engineering et d'animation d'interface.",
    langage: "Markdown", tags: ["design", "animation", "frontend"], licence: "MIT",
    githubUrl: "https://github.com/emilkowalski/skills", stars: 21831, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 21, nom: "gsap-skills", type: "skill",
    description: "Skills officiels pour apprendre aux agents à utiliser GSAP, ses plugins et les patterns d'animation recommandés.",
    readme: "# GSAP Skills\n\nBonnes pratiques et exemples officiels pour générer des animations GSAP correctes.",
    langage: "Markdown", tags: ["animation", "javascript", "frontend", "ia"], licence: "MIT",
    githubUrl: "https://github.com/greensock/gsap-skills", stars: 12515, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 22, nom: "skill-creator", type: "skill",
    description: "Skill officiel d'Anthropic pour concevoir, tester et améliorer des compétences réutilisables pour agents.",
    readme: "# Skill Creator\n\nLe dépôt public Agent Skills d'Anthropic contient le skill-creator et des exemples de référence.",
    langage: "Markdown", tags: ["ia", "skills", "agent", "création"], licence: null,
    githubUrl: "https://github.com/anthropics/skills", stars: 164702, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 23, nom: "graphify", type: "skill",
    description: "Transforme code, documentation, schémas SQL, configurations et PDF en graphe de connaissances interrogeable.",
    readme: "# Graphify\n\nAnalyse AST locale et graphe explicable, sans base vectorielle obligatoire.",
    langage: "Python", tags: ["ia", "graphe", "code", "recherche"], licence: "Apache-2.0",
    githubUrl: "https://github.com/Graphify-Labs/graphify", stars: 97384, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 24, nom: "last30days", type: "skill",
    description: "Recherche les discussions récentes sur Reddit, X, YouTube, Hacker News, Polymarket et le web, puis produit une synthèse sourcée.",
    readme: "# Last 30 Days\n\nSkill de recherche d'actualité récente avec plusieurs sources publiques.",
    langage: "Python", tags: ["veille", "recherche", "actualité", "ia"], licence: "MIT",
    githubUrl: "https://github.com/mvanhorn/last30days-skill", stars: 54426, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 25, nom: "agent-browser", type: "outil",
    description: "CLI d'automatisation de navigateur conçu pour être piloté par des agents IA.",
    readme: "# Agent Browser\n\nNavigue, inspecte et interagit avec des pages web depuis un agent.",
    langage: "Rust", tags: ["navigateur", "automatisation", "agent", "web"], licence: "Apache-2.0",
    githubUrl: "https://github.com/vercel-labs/agent-browser", stars: 39373, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 26, nom: "find-skills", type: "outil",
    description: "CLI ouvert de Vercel Labs pour rechercher, installer et gérer des skills compatibles avec de nombreux agents.",
    readme: "# Skills\n\nUtilise `npx skills` pour trouver et installer des compétences d'agents.",
    langage: "TypeScript", tags: ["ia", "skills", "catalogue", "cli"], licence: "MIT",
    githubUrl: "https://github.com/vercel-labs/skills", stars: 27415, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 27, nom: "claude-hud", type: "outil",
    description: "Affiche dans Claude Code l'usage du contexte, les outils actifs, les agents en cours et la progression des tâches.",
    readme: "# Claude HUD\n\nUn affichage de statut pour comprendre ce que fait Claude Code pendant son exécution.",
    langage: "TypeScript", tags: ["claude-code", "observabilité", "productivité"], licence: "MIT",
    githubUrl: "https://github.com/jarrodwatts/claude-hud", stars: 26880, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 28, nom: "remotion", type: "outil",
    description: "Framework pour créer et rendre des vidéos de façon programmable avec React.",
    readme: "# Remotion\n\nCompose des vidéos avec des composants React, puis rends-les automatiquement.",
    langage: "TypeScript", tags: ["vidéo", "react", "automatisation"], licence: null,
    githubUrl: "https://github.com/remotion-dev/remotion", stars: 54607, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 29, nom: "marketingskills", type: "skill",
    description: "Skills marketing pour la conversion, le copywriting, le SEO, l'analytics et l'ingénierie de croissance.",
    readme: "# Marketing Skills\n\nCollection open source de méthodes marketing utilisables par Claude Code et d'autres agents.",
    langage: "Markdown", tags: ["marketing", "seo", "entrepreneuriat", "ia"], licence: "MIT",
    githubUrl: "https://github.com/coreyhaines31/marketingskills", stars: 42033, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 30, nom: "humanizer", type: "skill",
    description: "Détecte et retire des formulations typiques de textes générés automatiquement afin d'améliorer le naturel de la rédaction.",
    readme: "# Humanizer\n\nSkill éditorial open source. Une relecture humaine reste nécessaire avant publication.",
    langage: "Markdown", tags: ["écriture", "édition", "ia"], licence: "MIT",
    githubUrl: "https://github.com/blader/humanizer", stars: 31685, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 31, nom: "social-media-skills", type: "skill",
    description: "Pack de compétences pour structurer la stratégie et la production de contenus sur les réseaux sociaux.",
    readme: "# Social Media Skills\n\nCollection open source de skills consacrés aux médias sociaux.",
    langage: "Markdown", tags: ["réseaux-sociaux", "contenu", "marketing", "ia"], licence: "MIT",
    githubUrl: "https://github.com/charlie947/social-media-skills", stars: 2004, auteurId: null, statut: "approved", motif: null,
  },
  {
    id: 32, nom: "youtube-skills", type: "skill",
    description: "Pack de skills YouTube : transcriptions, recherche, chaînes et playlists via TranscriptAPI.",
    readme: "# YouTube Skills\n\nCompatible Hermes Agent, Claude Code et OpenClaw. Les endpoints principaux exigent une clé `TRANSCRIPT_API_KEY` ; ce pack ne contourne pas les restrictions de YouTube.",
    langage: "Markdown", tags: ["youtube", "transcription", "recherche", "ia"], licence: "MIT",
    githubUrl: "https://github.com/ZeroPointRepo/youtube-skills", stars: 397, auteurId: null, statut: "approved", motif: null,
  },
];
