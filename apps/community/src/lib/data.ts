/**
 * Helpers d'accès données pour l'espace Community.
 *
 * Build STATIQUE : chaque requête DB est encapsulée dans un try/catch.
 * Si la base est indisponible (build hors-ligne, DB locale éteinte), on
 * retombe sur un jeu de données de secours (seed) pour que le build
 * réussisse toujours et que les pages restent représentatives.
 *
 * Aucune écriture n'est faite ici : les formulaires (rejoindre, partenaire)
 * sont des placeholders côté statique.
 */

import { eq } from "drizzle-orm";

// Import dynamique mais tolérant : on importe le client seulement au besoin,
// afin qu'un échec de connexion n'empêche jamais le chargement du module.
let db: import("@kiveclair/db").db | null = null;
let schema: typeof import("@kiveclair/db").schema | null = null;

async function loadDb(): Promise<boolean> {
  if (db && schema) return true;
  try {
    const mod = await import("@kiveclair/db");
    db = mod.db;
    schema = mod.schema;
    return true;
  } catch {
    return false;
  }
}

// ───────────────────────── Seeds de secours ─────────────────────────

type MembreSeed = {
  id: number;
  nom: string;
  bio: string | null;
  poles: string[];
  badges: string[];
  role: string;
};

type PartenaireSeed = {
  id: number;
  nom: string;
  type: string | null;
  logoUrl: string | null;
  url: string | null;
  thematique: string | null;
};

type TaskForceSeed = {
  id: number;
  titre: string;
  pole: string | null;
  description: string | null;
};

const MEMBRES_SEED: MembreSeed[] = [
  {
    id: 1,
    nom: "Alice Mangala",
    bio: "Ingénieure logiciel à Goma. Curieuse d'IA frugale et de Rust.",
    poles: ["ia", "open_source"],
    badges: ["Contributeur", "Traducteur"],
    role: "lead",
  },
  {
    id: 2,
    nom: "Bob Kasere",
    bio: "Entrepreneur et passionné de Bitcoin. Anime les meetups de Goma.",
    poles: ["bitcoin", "entrepreneuriat"],
    badges: ["Organisateur", "Formateur"],
    role: "lead",
  },
  {
    id: 3,
    nom: "Claire Ushindi",
    bio: "Designer UI/UX. Rend la tech locale accessible.",
    poles: ["open_source", "entrepreneuriat"],
    badges: ["Contributeur"],
    role: "membre",
  },
  {
    id: 4,
    nom: "David Lwamba",
    bio: "Développeur fullstack, mainteneur d'outils open source Kiveclair.",
    poles: ["open_source", "ia"],
    badges: ["Contributeur", "Formateur"],
    role: "membre",
  },
  {
    id: 5,
    nom: "Esther Fatuma",
    bio: "Formatrice Bitcoin, traductrice de ressources en swahili.",
    poles: ["bitcoin"],
    badges: ["Traducteur", "Formateur"],
    role: "formateur",
  },
  {
    id: 6,
    nom: "Franck Mbala",
    bio: "Étudiant en data, contributeur sur les task forces IA.",
    poles: ["ia", "entrepreneuriat"],
    badges: ["Contributeur"],
    role: "membre",
  },
];

const PARTENAIRES_SEED: PartenaireSeed[] = [
  {
    id: 1,
    nom: "Qala",
    type: "Formation",
    logoUrl: null,
    url: "https://qala.network",
    thematique: "bitcoin",
  },
  {
    id: 2,
    nom: "Open Source Collective",
    type: "Infrastructure",
    logoUrl: null,
    url: "https://www.oscollective.org",
    thematique: "open_source",
  },
  {
    id: 3,
    nom: "BTrust",
    type: "Fondation",
    logoUrl: null,
    url: "https://btrust.tech",
    thematique: "bitcoin",
  },
  {
    id: 4,
    nom: "Studio Lumière",
    type: "Design",
    logoUrl: null,
    url: null,
    thematique: "entrepreneuriat",
  },
];

const TASKFORCES_SEED: TaskForceSeed[] = [
  {
    id: 1,
    titre: "Traduction des cours IA en lingala",
    pole: "ia",
    description:
      "Adapter nos parcours IA en lingala pour atteindre les communautés non-francophones.",
  },
  {
    id: 2,
    titre: "Atelier Bitcoin à Bukavu",
    pole: "bitcoin",
    description:
      "Organiser un atelier pratique sur les paiements Lightning pour 30 commerçants.",
  },
  {
    id: 3,
    titre: "Refonte de la doc open source",
    pole: "open_source",
    description:
      "Mettre à jour le README et les guides de contribution des outils du Hub.",
  },
  {
    id: 4,
    titre: "Mentorat entrepreneuriat numérique",
    pole: "entrepreneuriat",
    description:
      "Accompagner 5 porteurs de projet dans la structuration de leur offre en ligne.",
  },
];

// ───────────────────────── Accesseurs ─────────────────────────

export async function getMembres(): Promise<MembreSeed[]> {
  if (await loadDb()) {
    try {
      const rows = await db!
        .select()
        .from(schema!.membre)
        .where(eq(schema!.membre.statut, "approved"));
      if (rows.length > 0) {
        return rows.map((r) => ({
          id: r.id,
          nom: r.nom,
          bio: r.bio ?? null,
          poles: Array.isArray(r.poles) ? (r.poles as string[]) : [],
          badges: Array.isArray(r.badges) ? (r.badges as string[]) : [],
          role: r.role ?? "membre",
        }));
      }
    } catch {
      // DB indisponible → seed
    }
  }
  return MEMBRES_SEED;
}

export async function getPartenaires(): Promise<PartenaireSeed[]> {
  if (await loadDb()) {
    try {
      const rows = await db!
        .select()
        .from(schema!.partenaire)
        .where(eq(schema!.partenaire.statut, "approved"));
      if (rows.length > 0) {
        return rows.map((r) => ({
          id: r.id,
          nom: r.nom,
          type: r.type ?? null,
          logoUrl: r.logoUrl ?? null,
          url: r.url ?? null,
          thematique: r.thematique ?? null,
        }));
      }
    } catch {
      // DB indisponible → seed
    }
  }
  return PARTENAIRES_SEED;
}

export async function getTaskForces(): Promise<TaskForceSeed[]> {
  if (await loadDb()) {
    try {
      const rows = await db!
        .select()
        .from(schema!.taskForce)
        .where(eq(schema!.taskForce.statut, "approved"));
      if (rows.length > 0) {
        return rows.map((r) => ({
          id: r.id,
          titre: r.titre,
          pole: r.pole ?? null,
          description: r.description ?? null,
        }));
      }
    } catch {
      // DB indisponible → seed
    }
  }
  return TASKFORCES_SEED;
}

// ───────────────────────── Référentiels statiques ─────────────────────────

export const PILIERS = [
  {
    slug: "ia",
    nom: "Intelligence Artificielle",
    couleur: "ia",
    desc: "Comprendre, utiliser et construire l'IA — sans dépendre du cloud occidental.",
  },
  {
    slug: "bitcoin",
    nom: "Bitcoin",
    couleur: "bitcoin",
    desc: "Souveraineté financière, Lightning et paiements sans frontières.",
  },
  {
    slug: "open_source",
    nom: "Logiciel Libre",
    couleur: "opensource",
    desc: "Partager du code, maintenir des outils, contribuer en public.",
  },
  {
    slug: "entrepreneuriat",
    nom: "Entrepreneuriat",
    couleur: "entrepreneuriat",
    desc: "Transformer une compétence en revenu, en RDC et pour le monde.",
  },
] as const;

export const BADGES = [
  {
    nom: "Contributeur",
    desc: "A poussé du code, de la doc ou des ressources à la communauté.",
    icon: "code",
  },
  {
    nom: "Formateur",
    desc: "A animé une session, un atelier ou un parcours de formation.",
    icon: "grad",
  },
  {
    nom: "Traducteur",
    desc: "A rendu nos contenus accessibles dans une langue locale.",
    icon: "globe",
  },
  {
    nom: "Organisateur",
    desc: "A porté un événement, un meetup ou une task force.",
    icon: "users",
  },
] as const;
