import { db } from "@kiveclair/db";
import { parcours, module as moduleTable, lecon } from "@kiveclair/db/schema";
import { eq, asc } from "drizzle-orm";

/**
 * Données statiques de secours (seed).
 * Utilisées quand la DB n'est pas joignable (build statique résilient)
 * ou quand la table `parcours` est vide. Elles garantissent que le build
 * passe toujours et que les quatre piliers Kiveclair sont représentés.
 */

type ParcoursRow = {
  id: number;
  titre: string;
  slug: string;
  pilier: "bitcoin" | "ia" | "open_source" | "entrepreneuriat";
  niveau: string;
  langue: string;
  description: string | null;
  cover: string | null;
};

type ModuleRow = {
  id: number;
  parcoursId: number;
  titre: string;
  ordre: number;
};

type LeconRow = {
  id: number;
  moduleId: number;
  titre: string;
  type: string;
  contenu: string | null;
  mediaUrl: string | null;
  ressources: string[];
  ordre: number;
};

export const SEED_PARCOURS: ParcoursRow[] = [
  {
    id: 1,
    titre: "Bitcoin Fundamentals (Plan B Network)",
    slug: "btc101",
    pilier: "bitcoin",
    niveau: "Débutant",
    langue: "en",
    description:
      "Ce cours officiel du Plan B Network démystifie Bitcoin sans jargon : son histoire, la monnaie, la cryptographie, et l'utilisation pratique d'un wallet. Certificat délivré par Plan B Network.",
    cover: "/images/events/ecole_bitcoin.png",
  },
  {
    id: 2,
    titre: "Bitcoin Economics (Plan B Network)",
    slug: "econ201",
    pilier: "bitcoin",
    niveau: "Intermédiaire",
    langue: "en",
    description:
      "Plongez dans l'économie de Bitcoin. Apprenez l'école autrichienne d'économie, la théorie monétaire, et pourquoi Bitcoin est souvent décrit comme 'l'or numérique'.",
    cover: "/images/events/conference_joie_plaza.png",
  },
  {
    id: 3,
    titre: "Prompt Engineering for Developers (OpenAI)",
    slug: "prompt-engineering-openai",
    pilier: "ia",
    niveau: "Intermédiaire",
    langue: "en",
    description:
      "Formation officielle DeepLearning.AI en partenariat avec OpenAI. Apprenez à utiliser les LLMs pour construire des applications et automatiser des tâches. Certificat officiel.",
    cover: "/images/events/trezor_academy.png",
  },
  {
    id: 4,
    titre: "Maîtriser Claude 3 (Anthropic)",
    slug: "claude-anthropic",
    pilier: "ia",
    niveau: "Intermédiaire",
    langue: "fr",
    description:
      "Le guide officiel pour utiliser les modèles de la famille Claude 3 d'Anthropic. Découvrez les meilleures pratiques pour des interactions complexes, l'analyse de documents et le code.",
    cover: "/images/generated/hero.png",
  },
  {
    id: 5,
    titre: "Bitcoin Development (Plan B Network)",
    slug: "dev301",
    pilier: "bitcoin",
    niveau: "Avancé",
    langue: "en",
    description:
      "Cours avancé pour les développeurs. Maîtrisez le protocole Bitcoin, les scripts, les transactions PSBT, et commencez à coder vos propres portefeuilles et outils.",
    cover: "/images/events/meetup_pizza_day.png",
  },
  {
    id: 6,
    titre: "Créer son entreprise tech en Open Source",
    slug: "entreprise-tech-open-source",
    pilier: "entrepreneuriat",
    niveau: "Intermédiaire",
    langue: "fr",
    description:
      "De l'idée à la rentabilité : comment structurer et financer une startup basée sur des technologies open source en Afrique.",
    cover: null,
  },
];

export const SEED_MODULES: ModuleRow[] = [
  { id: 1, parcoursId: 1, titre: "Pourquoi Bitcoin existe", ordre: 1 },
  { id: 2, parcoursId: 1, titre: "Tes premières clés", ordre: 2 },
  { id: 3, parcoursId: 1, titre: "Envoyer et recevoir", ordre: 3 },
  { id: 4, parcoursId: 2, titre: "Comprendre le Lightning Network", ordre: 1 },
  { id: 5, parcoursId: 2, titre: "Paiement en conditions réelles", ordre: 2 },
  { id: 6, parcoursId: 3, titre: "Choisir le bon outil", ordre: 1 },
  { id: 7, parcoursId: 3, titre: "Construire un prototype", ordre: 2 },
  { id: 8, parcoursId: 4, titre: "Monter sa routine de veille", ordre: 1 },
  { id: 9, parcoursId: 5, titre: "Lire du code existant", ordre: 1 },
  { id: 10, parcoursId: 5, titre: "Proposer sa contribution", ordre: 2 },
  { id: 11, parcoursId: 6, titre: "Valider le besoin", ordre: 1 },
  { id: 12, parcoursId: 6, titre: "Trouver ses premiers clients", ordre: 2 },
  { id: 13, parcoursId: 7, titre: "Cadrer en 2 heures", ordre: 1 },
  { id: 14, parcoursId: 7, titre: "Builder et démo", ordre: 2 },
];

export const SEED_LECONS: LeconRow[] = [
  { id: 1, moduleId: 1, titre: "L'argent que tu détiens perd-il de la valeur ?", type: "video", contenu: "Une mise en bouche sur l'inflation et la souveraineté.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 2, moduleId: 1, titre: "La blockchain en une image", type: "lecture", contenu: "Le registre partagé, expliqué sans équation.", mediaUrl: null, ressources: [], ordre: 2 },
  { id: 3, moduleId: 2, titre: "Choisir un wallet non-custodial", type: "tutoriel", contenu: "Pourquoi garder ses clés, c'est garder ses droits.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 4, moduleId: 2, titre: "Sauvegarder sa phrase de récupération", type: "tutoriel", contenu: "Rien à perdre, tout à protéger.", mediaUrl: null, ressources: [], ordre: 2 },
  { id: 5, moduleId: 3, titre: "Ta première transaction", type: "pratique", contenu: "On envoie et on reçoit des satoshis entre pairs.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 6, moduleId: 4, titre: "Canaux et paiements instantanés", type: "video", contenu: "Comment Lightning rend le paiement quasi gratuit.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 7, moduleId: 5, titre: "Payer dans un commerce partenaire", type: "pratique", contenu: "On sort, on paie, on note les frais réels.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 8, moduleId: 6, titre: "Les bons cas d'usage de l'IA", type: "lecture", contenu: "Quand l'IA t'aide vraiment, quand elle te ralentit.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 9, moduleId: 7, titre: "Du prompt au prototype", type: "pratique", contenu: "On part d'un besoin et on livre un artefact.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 10, moduleId: 8, titre: "Trois sources, une routine", type: "lecture", contenu: "Construire une veille qui tient dans 30 minutes.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 11, moduleId: 9, titre: "Lire un dépôt GitHub", type: "tutoriel", contenu: "Issues, README, historique : où regarder.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 12, moduleId: 10, titre: "Ouvrir sa première PR", type: "pratique", contenu: "Fork, branche, commit, pull request.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 13, moduleId: 11, titre: "Parler à 5 personnes réelles", type: "pratique", contenu: "Valider avant de coder.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 14, moduleId: 12, titre: "La première vente compte", type: "lecture", contenu: "Trouver ses premiers clients à Goma.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 15, moduleId: 13, titre: "Cadrer le problème en 2h", type: "pratique", contenu: "Post-it, personne cible, critère de réussite.", mediaUrl: null, ressources: [], ordre: 1 },
  { id: 16, moduleId: 14, titre: "Builder et démo dimanche", type: "pratique", contenu: "MVP, démo de 3 minutes, retours.", mediaUrl: null, ressources: [], ordre: 1 },
];

export type ParcoursAvecModules = ParcoursRow & {
  modules: { module: ModuleRow; lecons: LeconRow[] }[];
};

/**
 * Récupère tous les parcours depuis la DB.
 * Fallback sur le seed si la DB est injoignable ou vide.
 */
export async function getParcours(): Promise<ParcoursRow[]> {
  try {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("DB_TIMEOUT")), 1500)
    );
    const data = await Promise.race([db.select().from(parcours), timeout]);
    if (data && data.length > 0) return data as ParcoursRow[];
    return SEED_PARCOURS;
  } catch {
    return SEED_PARCOURS;
  }
}

/**
 * Récupère un parcours par slug, avec ses modules et leçons.
 * Fallback sur le seed si la DB est injoignable. Renvoie null si introuvable.
 */
export async function getParcoursParSlug(
  slug: string
): Promise<ParcoursAvecModules | null> {
  try {
    const found = await db.select().from(parcours).where(eq(parcours.slug, slug));
    if (found && found.length > 0) {
      const p = found[0] as ParcoursRow;
      const mods = await db
        .select()
        .from(moduleTable)
        .where(eq(moduleTable.parcoursId, p.id))
        .orderBy(asc(moduleTable.ordre));
      const modulesAvecLecons = await Promise.all(
        mods.map(async (m: ModuleRow) => {
          const leconsData = await db
            .select()
            .from(lecon)
            .where(eq(lecon.moduleId, m.id))
            .orderBy(asc(lecon.ordre));
          return { module: m, lecons: leconsData as LeconRow[] };
        })
      );
      return { ...p, modules: modulesAvecLecons };
    }
  } catch {
    // DB injoignable : on bascule sur le seed.
  }
  // Fallback seed
  const seedP = SEED_PARCOURS.find((p) => p.slug === slug);
  if (!seedP) return null;
  const mods = SEED_MODULES.filter((m) => m.parcoursId === seedP.id).sort(
    (a, b) => a.ordre - b.ordre
  );
  const modulesAvecLecons = mods.map((m) => ({
    module: m,
    lecons: SEED_LECONS.filter((l) => l.moduleId === m.id).sort(
      (a, b) => a.ordre - b.ordre
    ),
  }));
  return { ...seedP, modules: modulesAvecLecons };
}

/** Labels lisibles des piliers (pour l'affichage et les filtres). */
export const PILIERS: { slug: ParcoursRow["pilier"]; label: string; couleur: string }[] = [
  { slug: "bitcoin", label: "Bitcoin", couleur: "#F2BF30" },
  { slug: "ia", label: "IA", couleur: "#7C8CF8" },
  { slug: "open_source", label: "Open Source", couleur: "#00AF91" },
  { slug: "entrepreneuriat", label: "Entrepreneuriat", couleur: "#FF8A5B" },
];

export function pilierLabel(slug: string): string {
  return PILIERS.find((p) => p.slug === slug)?.label ?? slug;
}

export function pilierCouleur(slug: string): string {
  return PILIERS.find((p) => p.slug === slug)?.couleur ?? "#F2BF30";
}

/**
 * Données statiques pour le Hall of Fame (Certifiés)
 */
export const SEED_CERTIFIES = [
  {
    id: 1,
    nom: "Gloire Mutaliko",
    photoUrl: "https://i.pravatar.cc/150?u=gloire",
    badges: ["🥇 Bitcoin Expert", "🥈 IA Praticien"],
    date: "2024-05-12",
  },
  {
    id: 2,
    nom: "Amina Diallo",
    photoUrl: "https://i.pravatar.cc/150?u=amina",
    badges: ["🥇 IA Specialist", "🥉 Open Source"],
    date: "2024-06-20",
  },
  {
    id: 3,
    nom: "David Ngeleka",
    photoUrl: "https://i.pravatar.cc/150?u=david",
    badges: ["🥈 Bitcoin Initié"],
    date: "2024-07-01",
  },
  {
    id: 4,
    nom: "Sarah Kasongo",
    photoUrl: "https://i.pravatar.cc/150?u=sarah",
    badges: ["🥇 Open Source Lead", "🥇 Entrepreneuriat"],
    date: "2024-07-15",
  },
];

/**
 * Données statiques pour les Quizzes par slug de parcours
 */
export const SEED_QUIZZES: Record<string, any[]> = {
  "btc101": [
    {
      id: 1,
      question: "Qu'est-ce que Bitcoin principalement ?",
      options: ["Une entreprise", "Une monnaie numérique décentralisée", "Une banque", "Une action en bourse"],
      reponseCorrecte: 1
    },
    {
      id: 2,
      question: "Quelle technologie sécurise le réseau Bitcoin ?",
      options: ["L'intelligence artificielle", "Le cloud computing", "La cryptographie et la preuve de travail (PoW)", "Le chiffrement symétrique simple"],
      reponseCorrecte: 2
    },
    {
      id: 3,
      question: "Qui a créé Bitcoin ?",
      options: ["Satoshi Nakamoto", "Vitalik Buterin", "Elon Musk", "Mark Zuckerberg"],
      reponseCorrecte: 0
    }
  ],
  "prompt-engineering-openai": [
    {
      id: 1,
      question: "Qu'est-ce qu'un 'prompt' dans le contexte des LLMs ?",
      options: ["Un message d'erreur", "Les instructions données au modèle", "Une vitesse d'exécution", "Un langage de programmation"],
      reponseCorrecte: 1
    },
    {
      id: 2,
      question: "Quelle est une bonne pratique de prompt engineering ?",
      options: ["Être vague", "Utiliser des majuscules partout", "Être précis et donner du contexte", "Demander au modèle de deviner"],
      reponseCorrecte: 2
    },
    {
      id: 3,
      question: "Comment éviter les 'hallucinations' d'un modèle ?",
      options: ["Lui demander d'inventer", "Lui fournir des textes de référence à utiliser", "Écrire en anglais uniquement", "Utiliser un ordinateur plus puissant"],
      reponseCorrecte: 1
    }
  ]
};
