const PILIERS = ["bitcoin", "ia", "open_source", "entrepreneuriat"];

const text = (name, label, required = false) => ({ name, label, type: "text", required });
const textarea = (name, label, required = false) => ({ name, label, type: "textarea", required });
const url = (name, label, required = false) => ({ name, label, type: "url", required });
const select = (name, label, options, required = false) => ({ name, label, type: "select", options, required });

const FIELD_MAP = {
  evenement: [
    text("titre", "Titre", true),
    select("type", "Format", ["meetup", "conference", "hackathon", "atelier"], true),
    select("pilier", "Pilier", PILIERS),
    text("region", "Région"), text("ville", "Ville"), text("lieu", "Lieu"),
    { name: "date", label: "Date et heure", type: "datetime-local", required: true },
    textarea("description", "Description"), url("afficheUrl", "URL de l’affiche"),
    { name: "intervenants", label: "Intervenants (séparés par des virgules)", type: "list", required: false },
    url("lienInscription", "Lien d’inscription"),
  ],
  article: [text("titre", "Titre", true), text("slug", "Slug", true), select("categorie", "Catégorie", ["bitcoin", "ia", "open_source", "entrepreneuriat", "evenement", "communaute"]), text("coverImage", "Image de couverture HTTPS ou chemin Media", true), textarea("contenu", "Contenu Markdown avec sources HTTPS", true)],
  veille: [{ name: "date", label: "Date", type: "date", required: true }, text("source", "Source"), text("titre", "Titre", true), textarea("resume", "Résumé"), { name: "liens", label: "Liens (séparés par des virgules)", type: "list", required: false }],
  outil: [text("nom", "Nom", true), select("type", "Type", ["outil", "skill"], true), textarea("description", "Description"), textarea("readme", "Documentation"), text("langage", "Langage"), text("licence", "Licence"), url("githubUrl", "Dépôt GitHub")],
  partenaire: [text("nom", "Nom", true), text("type", "Type"), select("thematique", "Thématique", PILIERS), url("logoUrl", "Logo"), url("url", "Site web")],
  candidatureEvt: [text("region", "Région", true), text("ville", "Ville"), select("theme", "Thème", PILIERS, true), select("typeEvent", "Format", ["meetup", "conference", "hackathon", "atelier"], true), text("publicCible", "Public cible"), { name: "date", label: "Date", type: "datetime-local", required: false }, textarea("dossier", "Dossier", true)],
  projetCommunaute: [text("titre", "Titre", true), select("thematique", "Thématique", PILIERS, true), textarea("description", "Description", true), textarea("impactVise", "Impact visé"), text("etape", "Étape"), { name: "typeSoutien", label: "Soutiens (séparés par des virgules)", type: "list", required: false }],
  parcours: [text("titre", "Titre", true), text("slug", "Slug", true), select("pilier", "Pilier", PILIERS, true), select("niveau", "Niveau", ["débutant", "intermédiaire", "avancé"], true), select("langue", "Langue", ["fr", "en"], true), textarea("description", "Description"), url("cover", "Couverture")],
  temoignage: [text("auteur", "Auteur", true), text("role", "Rôle"), textarea("texte", "Témoignage", true), url("photoUrl", "Photo")],
  socialDraft: [select("plateforme", "Plateforme", ["linkedin", "x", "facebook", "instagram"], true), textarea("texte", "Texte", true)],
  articleDraft: [text("titre", "Titre", true), textarea("contenu", "Contenu", true)],
};

export function getModerationFields(kind) {
  return FIELD_MAP[kind] ?? [];
}

function slugify(value) {
  return String(value ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export function publicItemUrl(kind, row) {
  if (kind === "article" && row.slug) return `https://media.kiveclair.com/article/${row.slug}`;
  if (kind === "veille") return "https://media.kiveclair.com/veille";
  if (kind === "evenement" && row.id) return `https://events.kiveclair.com/evenement/${row.id}`;
  if (kind === "projetCommunaute") return "https://events.kiveclair.com/projets";
  if (kind === "outil" && row.nom) return `https://hub.kiveclair.com/outils/${slugify(row.nom)}`;
  if (kind === "parcours" && row.slug) return `https://academy.kiveclair.com/parcours/${row.slug}`;
  if (kind === "partenaire" || kind === "temoignage") return "https://community.kiveclair.com";
  return null;
}

const CREATE_URLS = {
  article: "/moderation/articles#article-form-panel",
  parcours: "/moderation/academy#parcours-form-panel",
  socialDraft: "/moderation/social#social-form-panel",
};

export function managementCreateUrl(kind) {
  return CREATE_URLS[kind] ?? null;
}

export function formatModerationValue(value, type) {
  if (value === null || value === undefined) return "";
  if (type === "list") return Array.isArray(value) ? value.join(", ") : String(value);
  if (type === "datetime-local") {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 16);
  }
  return String(value);
}
