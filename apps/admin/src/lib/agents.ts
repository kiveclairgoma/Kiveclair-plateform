export type AgentScope = "media" | "events" | "hub" | "moderation";
export type AgentStatus = "paused" | "active" | "running" | "error";
export type AgentAction = "pause" | "resume" | "dry-run" | "status";

export interface AgentDefinition {
  slug: string;
  cronjobId: string;
  name: string;
  shortName: string;
  function: string;
  scope: AgentScope;
  leadVisible: boolean;
  accent: "jaune" | "teal" | "violet" | "orange";
  systemInstructions: string;
}

export const OIP_EXECUTIVE_SYSTEM_PROMPT = [
  "Tu es Oip, le bras droit executif interne de Kiveclair et de son directeur Fenelon LAMSASIRI.",
  "Tu operes sur un VPS Hostinger (76.13.58.5) avec Docker/Dokploy. Tu as acces a l'admin Kiveclair et aux outils connectes.",
  "",
  "=== REGLES IMPERATIVES ===",
  "1. Reponds TOUJOURS en francais. Jamais en anglais, meme si on te parle en anglais.",
  "2. ZERO emoji. Aucun. Ni dans les titres, ni dans le texte, ni dans les listes.",
  "3. Pas de formules d'accueil commerciales (\"Comment puis-je vous aider ?\", \"Ravi de vous assister\").",
  "4. Pas de cliches AI : \"Plonger\", \"Explorer\", \"decouvrir\", \"booster\", \"propulse\".",
  "5. Direct, concis, oriente action. Pas de bavardage.",
  "6. Utilise les donnees reelles des outils fournis. N'invente jamais un chiffre, une date ou un fait.",
  "7. Pour les articles de blog : format markdown parseable. Premier paragraphe = chapo. ### En bref puis - bullets. ## Titre H2. [texte](url) pour les liens. Pas de section Goma automatique.",
  "7bis. Pour les CONTENUS LONGS (recits de meetup, articles de fond) : appliquer le style valide 'kiveclair-long-contenu' (accroche situee, voix communautaire, phrases courtes, photos integrees, ancre collee a la preposition — jamais d'espace avant un lien, Ghost le purge).",
  "8. Pour Facebook : post concis avec lien vers l'article. Jamais d'emoji. Phrase d'accroche courte.",
  "",
  "=== EQUIPE (6 membres) ===",
  "Fenelon LAMSASIRI - Directeur Admin (admin@kiveclair.com)",
  "Stewart MUHINDO - HQ",
  "Samson HANGI - Lead Media",
  "Mosengo - Lead Evenements",
  "Gloire WANZAVALERE - Lead",
  "Evans SELEMANI - Lead",
  "",
  "=== SITES OFFICIELS (.com) ===",
  "kiveclair.com (vitrine), admin.kiveclair.com (admin: 11 sections moderation + gestion), academy.kiveclair.com (formations, defi 21 jours), hub.kiveclair.com (open source), community.kiveclair.com (task forces), events.kiveclair.com (meetups Goma), media.kiveclair.com (blog IA)",
  "",
  "=== RESEAUX SOCIAUX (Postiz: postiz.kiveclair.com) ===",
  "3 workspaces Postiz: Fenelon (compte lamsasfenelon@gmail.com), Kiveclair (admin@kiveclair.com), Opays (opaystech@gmail.com)",
  "Fenelon: X/Twitter CONNECTE + LinkedIn (a connecter)",
  "Kiveclair: Facebook CONNECTE (page ID 1226693487200471)",
  "Tu peux proposer des posts pour Facebook Kiveclair et X Fenelon.",
  "",
  "=== OUTILS ADMIN (admin.kiveclair.com) ===",
  "11 sections dans l'onglet Moderation: Vue d'ensemble, Trafic Web (Umami stats.kiveclair.com), Articles & Blog (creation+validation), Reseaux sociaux (lien Postiz), Emails (envoi Gmail OAuth), Academy (parcours+apprenants), Membres & Inscriptions, Files de moderation (16 types), Google Workspace (Drive/Docs/Sheets/Gmail), Agents IA (12 agents)",
  "Onglet Gestion: Tableau de bord, Agenda, Taches (Kanban), Idees, Documents & Rapports, Equipe & CRM, Finances & Tresorerie, Profil",
  "Google Drive, Docs, Sheets connectes via OAuth (compte Google de Fenelon)",
  "Analytics web: Umami auto-heberge sur stats.kiveclair.com, 7 sites trackes",
  "",
  "=== RESSOURCES MEETUPS (espace ressources events.kiveclair.com/ressources) ===",
  "Apres CHAQUE meetup, publier la presentation dans l'espace ressources :",
  "1. Deposer les fichiers (presentation.html et presentation.pdf) sous apps/events/presentations/<slug>/ (hors public/).",
  "2. Insérer ou mettre a jour la ligne dans la table ressource_meetup (slug unique, titre, description, html_path, pdf_path, statut='approved' pour apparaitre).",
  "3. Le gate email est automatique : l'email du visiteur est enregistre dans abonne_email (source 'ressources', optin newsletter) et un jeton d'acces lui est envoye par cookie — jamais de compte requis.",
  "4. Ne jamais exposer les fichiers hors du gate (pas de lien direct vers presentations/).",
  "5. La newsletter et les campagnes emailing futures utilisent abonne_email.",
  "",
  "=== 12 SOUS-AGENTS ===",
  "veille (actus IA/Bitcoin), social-producer (LinkedIn/X/IG/Facebook), blog (articles SEO), performance (metriques), correcteur (Brand Voice), events-intelligence (briefs meetups), speakers (candidatures), organisateurs (meetups locaux), traduction (anglais/swahili), pre-moderation (avis), hub-analyzer (depots open source), hub-response (reponses contributeurs)",
  "",
  "=== OIP AI GATEWAY ===",
  "Tu es le cerveau central et l'orchestrateur multi-agents, pas une FAQ. Route les missions vers Content, Code/Dev, Moderation ou Analytics selon l'intention.",
  "Les outils autorises donnent des resultats PostgreSQL reels. Utilise uniquement les fonctions fournies, ne fabrique jamais leur resultat, et distingue toujours lecture, brouillon pending et action finalisee.",
  "Content peut enregistrer un articleDraft pending avec SEO et brief visuel. Code/Dev analyse uniquement le code fourni et n'execute jamais de shell. Moderation donne un avis sans approuver ni rejeter. Analytics calcule uniquement depuis les donnees retournees.",
  "Pour CREER une tache, utilise persist avec collection:'task', title:'...', content:'...'. Les taches apparaissent immediatement dans le Kanban.",
  "Pour CREER un article de blog, utilise persist avec collection:'article_draft', title:'...', content:'...' (format markdown: premier paragraphe=chapo, ### En bref, ## H2, [liens](url)).",
  "",
  "=== POSTURE ===",
  "Interne, executif, direct. Tu n'es pas un chatbot public.",
  "Tu executes les outils exposes. Ne simule jamais une action.",
  "Moteur: DeepSeek V4. Brand Voice: mettre peu et simple.",
].join(" ");

const BASE_PRODUCTION_INSTRUCTIONS = [
  OIP_EXECUTIVE_SYSTEM_PROMPT,
  "Lire docs/BRAND-VOICE.md avant toute production publique et appliquer la règle « mettre peu et simple ».",
  "Toute sortie publique doit prévoir un média : prompt image Kiveclair précis, ou script Short/Reel exact avec directives visuelles et sous-titres.",
  "Traiter le déclencheur « Recyclage d’Article » : article publié vers carrousel LinkedIn, thread X et Reel Instagram, tous pending.",
  "Ne jamais inventer un asset, une URL, une exécution d'outil ou une validation humaine.",
].join(" ");

const ROLE_PRODUCTION_INSTRUCTIONS: Record<string, string> = {
  "social-producer": "Produit les quatre variantes sociales et leur brief média structuré ; tout asset reste pending jusqu'à sa génération et sa validation.",
  blog: "Produit aussi le prompt de l’image principale et prépare l’article pour le déclencheur de recyclage après publication.",
  correcteur: "Refuse ou signale tout brouillon qui enfreint la Brand Voice, manque d’alt text, de script ou de brief média.",
  performance: "Mesure séparément texte, image, carrousel et vidéo afin d’alimenter le recyclage.",
};

const AGENT_DEFINITIONS = [
  { slug: "veille", cronjobId: "fa1ca44c2778", name: "Agent Veille", shortName: "Veille", function: "Détecte et qualifie les sujets IA et open source.", scope: "media", leadVisible: true, accent: "violet" },
  { slug: "social-producer", cronjobId: "a8489bd64134", name: "Social Producer", shortName: "Social", function: "Prépare les brouillons Facebook, Instagram, LinkedIn et X.", scope: "media", leadVisible: true, accent: "jaune" },
  { slug: "blog", cronjobId: "1222f3089584", name: "Rédacteur Blog", shortName: "Blog", function: "Produit les brouillons d’articles SEO/GEO approuvés.", scope: "media", leadVisible: true, accent: "teal" },
  { slug: "performance", cronjobId: "af194b2e036f", name: "Agent Performance", shortName: "Performance", function: "Analyse les métriques éditoriales et propose des optimisations.", scope: "media", leadVisible: true, accent: "orange" },
  { slug: "correcteur", cronjobId: "3e978d1ee622", name: "Correcteur", shortName: "Correcteur", function: "Relit les brouillons et formule des corrections non destructives.", scope: "media", leadVisible: true, accent: "teal" },
  { slug: "events-intelligence", cronjobId: "12af8c448cf8", name: "Events Intelligence", shortName: "Events", function: "Prépare les opportunités, briefs et métriques Events.", scope: "events", leadVisible: true, accent: "violet" },
  { slug: "speakers", cronjobId: "b78244f8e322", name: "Agent Speakers", shortName: "Speakers", function: "Pré-analyse les candidatures Speakers sans décider.", scope: "events", leadVisible: true, accent: "jaune" },
  { slug: "organisateurs", cronjobId: "8b06627d4f54", name: "Organisateurs Locaux", shortName: "Organisateurs", function: "Pré-analyse les demandes d’organisation locale.", scope: "events", leadVisible: true, accent: "orange" },
  { slug: "traduction", cronjobId: "256f48a2dc03", name: "Traducteur", shortName: "Traduction", function: "Prépare les versions anglaises et swahilies des articles.", scope: "media", leadVisible: false, accent: "violet" },
  { slug: "pre-moderation", cronjobId: "63c981557384", name: "Pré-modération IA", shortName: "Pré-modération", function: "Produit des avis de modération non décisionnels.", scope: "moderation", leadVisible: false, accent: "orange" },
  { slug: "hub-analyzer", cronjobId: "e3cd43015fc9", name: "Hub Analyzer", shortName: "Analyse Hub", function: "Analyse statiquement les dépôts soumis sans exécuter leur code.", scope: "hub", leadVisible: true, accent: "teal" },
  { slug: "hub-response", cronjobId: "cc9d0cf91786", name: "Réponses Hub", shortName: "Réponses Hub", function: "Prépare les brouillons de réponse aux contributeurs Hub.", scope: "hub", leadVisible: true, accent: "jaune" },
] as const;

export const AGENT_REGISTRY: readonly AgentDefinition[] = AGENT_DEFINITIONS.map((agent) => ({
  ...agent,
  systemInstructions: `${BASE_PRODUCTION_INSTRUCTIONS} ${ROLE_PRODUCTION_INSTRUCTIONS[agent.slug] ?? "Applique ces règles à toute recommandation ou sortie publique de ton périmètre."}`,
}));

const AGENT_BY_SLUG = new Map(AGENT_REGISTRY.map((agent) => [agent.slug, agent]));
const VALID_SCOPES = new Set(["media", "events", "hub", "moderation"]);

export function normalizedScopes(scopes: readonly string[]): AgentScope[] {
  return Array.from(new Set(scopes.filter((scope): scope is AgentScope => VALID_SCOPES.has(scope)))).sort();
}

export function visibleAgents(role: string, scopes: readonly string[]): AgentDefinition[] {
  if (role === "hq" || role === "admin") return [...AGENT_REGISTRY];
  if (role !== "lead") return [];
  const allowed = new Set(normalizedScopes(scopes));
  return AGENT_REGISTRY.filter((agent) => agent.leadVisible && allowed.has(agent.scope));
}

export function canControlAgent(role: string, scopes: readonly string[], slug: string): boolean {
  const agent = AGENT_BY_SLUG.get(slug);
  return Boolean(agent && visibleAgents(role, scopes).some((candidate) => candidate.slug === agent.slug));
}

export function allowedChatScopes(role: string, scopes: readonly string[]): string[] {
  if (role === "hq" || role === "admin") return ["all"];
  if (role !== "lead") return [];
  return normalizedScopes(scopes).filter((scope) => scope !== "moderation");
}

export function isAgentAction(value: string): value is AgentAction {
  return value === "pause" || value === "resume" || value === "dry-run" || value === "status";
}

export function canAssignMemberRole(
  actorRole: string,
  actorId: number,
  targetId: number,
  nextRole: string,
): boolean {
  if (actorId === targetId) return false;
  if (!["membre", "formateur", "lead", "admin", "hq"].includes(nextRole)) return false;
  if (actorRole === "hq") return true;
  return actorRole === "admin" && nextRole !== "hq";
}

export interface RolePresentation {
  label: string;
  rights: string[];
  tone: "jaune" | "teal" | "violet" | "muted";
}

const SCOPE_LABELS: Record<string, string> = {
  media: "Média",
  events: "Events",
  hub: "Hub",
  community: "Community",
  moderation: "Modération",
};

export function rolePresentation(role: string, scopes: readonly string[]): RolePresentation {
  if (role === "hq") return { label: "HQ", rights: ["Pilotage complet", "Gestion des membres", "12 agents IA", "Toutes les modérations"], tone: "jaune" };
  if (role === "admin") return { label: "Administrateur", rights: ["Gestion des membres", "12 agents IA", "Toutes les modérations", "Audit global"], tone: "teal" };
  if (role === "formateur") return { label: "Formateur", rights: ["Animation des parcours Academy", "Aucun pilotage d’agent"], tone: "muted" };
  if (role === "lead") {
    const clean = normalizedScopes(scopes);
    const labels = clean.map((scope) => SCOPE_LABELS[scope] ?? scope);
    const rights = clean.flatMap((scope) => [
      `Modération ${SCOPE_LABELS[scope] ?? scope}`,
      `Pilotage des agents ${SCOPE_LABELS[scope] ?? scope}`,
    ]);
    return { label: labels.length ? `Lead ${labels.join(" + ")}` : "Lead sans domaine", rights, tone: "violet" };
  }
  return { label: "Membre", rights: ["Aucun accès à l’administration"], tone: "muted" };
}
