/**
 * Couche d'accès aux données Events & Activités.
 *
 * Règle d'or : le build STATIQUE ne doit JAMAIS planter si la base est
 * absente ou vide. Toute requête DB passe par `safeQuery()` qui :
 *   1. tente la requête réelle (avec un garde-fou de timeout),
 *   2. en cas d'erreur OU de résultat vide, replonge sur un jeu de seed.
 *
 * Aucune grille de budget n'est jamais exposée : `coutEstimePorteur` et
 * `montantAccorde` restent côté porteur / décision interne Kiveclair.
 */
import { db, schema, eq, and, asc } from "@kiveclair/db";
import {
  toPublicEvenement,
  toPublicProjet,
  type EvenementType,
  type Pilier,
  type PublicEvenement,
  type PublicProjet,
} from "./public-data";

export type { EvenementType, Pilier } from "./public-data";
export type EvenementRow = PublicEvenement;
export type ProjetRow = PublicProjet;

export interface DataResult<T> {
  rows: T[];
  source: "db" | "seed";
}

const day = 86_400_000;
const inDays = (n: number) => new Date(Date.now() + n * day);
const agoDays = (n: number) => new Date(Date.now() - n * day);

/** Garde-fou : ne jamais laisser le build bloquer sur une base lente. */
async function safeQuery<T>(query: Promise<T[]>, fallback: T[]): Promise<DataResult<T>> {
  const timeout = new Promise<T[]>((resolve) => setTimeout(() => resolve([]), 8000));
  let rows: T[];
  try {
    rows = await Promise.race([query, timeout]);
  } catch {
    return { rows: fallback, source: "seed" };
  }
  // DB joignable mais vide -> on préfère le seed pour un site toujours vivant.
  if (!rows || rows.length === 0) {
    return { rows: fallback, source: "seed" };
  }
  return { rows, source: "db" };
}

// ───────────────────────── Seed de secours (réaliste, 4 piliers) ─────────────────────────

const seedEvenements: EvenementRow[] = [
  {
    id: 101,
    titre: "Meetup Bitcoin : épargner et s'échanger sans banque",
    type: "meetup",
    pilier: "bitcoin",
    region: "Nord-Kivu",
    ville: "Goma",
    lieu: "Coworking Kiveclair, Av. des Volcans",
    date: inDays(12),
    description:
      "Une soirée pratique pour comprendre les portefeuilles auto-déposés, la Lightning et comment recevoir un paiement en sats le jour même. Apporte ton téléphone, on configure ensemble.",
    afficheUrl: null,
    intervenants: ["Jean-Paul M.", "Grace K."],
    lienInscription: "https://community.kiveclair.com/events",
  },
  {
    id: 102,
    titre: "Hackathon Logiciel Libre — 48h de code utile",
    type: "hackathon",
    pilier: "open_source",
    region: "Nord-Kivu",
    ville: "Goma",
    lieu: "Incubateur Kiveclair",
    date: inDays(34),
    description:
      "Quarante-huit heures pour construire un outil open source à impact local : éducation, santé, agriculture. Équipes de 3 à 5, mentors sur place, licences libres obligatoires.",
    afficheUrl: null,
    intervenants: ["Équipe Open Hub", "Fabrice L."],
    lienInscription: "https://community.kiveclair.com/events",
  },
  {
    id: 103,
    titre: "Conférence IA : des assistants qu'on maîtrise",
    type: "conference",
    pilier: "ia",
    region: "Kinshasa",
    ville: "Kinshasa",
    lieu: "Centre numérique de la Gombe",
    date: inDays(48),
    description:
      "Panorama des outils génératifs utiles au quotidien en RDC : rédaction, traduction, analyse de données. On démystifie le prompt engineering sans jargon et sans dépendance étrangère.",
    afficheUrl: null,
    intervenants: ["Dr. Amina T.", "Kiveclair IA Lab"],
    lienInscription: "https://community.kiveclair.com/events",
  },
  {
    id: 104,
    titre: "Atelier Entrepreneuriat : de ton skill à ton premier client",
    type: "atelier",
    pilier: "entrepreneuriat",
    region: "Sud-Kivu",
    ville: "Bukavu",
    lieu: "Maison des Jeunes, Bukavu",
    date: inDays(21),
    description:
      "Un atelier terrain pour transformer une compétence numérique en activité qui dure : pricing, premier client, et présence en ligne. Retours d'entrepreneurs locaux.",
    afficheUrl: null,
    intervenants: ["Sandrine B."],
    lienInscription: "https://community.kiveclair.com/events",
  },
  {
    id: 105,
    titre: "Meetup Lightning à Lubumbashi",
    type: "meetup",
    pilier: "bitcoin",
    region: "Haut-Katanga",
    ville: "Lubumbashi",
    lieu: "Tech Hub Lubumbashi",
    date: inDays(63),
    description:
      "Démonstration de paiements instantanés et quasi gratuits avec Lightning. On teste un micro-paiement en direct et on discute des cas d'usage au Katanga.",
    afficheUrl: null,
    intervenants: ["Kiveclair Bitcoin Club"],
    lienInscription: "https://community.kiveclair.com/events",
  },
  {
    id: 201,
    titre: "Conférence 2024 à La Joie Plaza",
    type: "conference",
    pilier: "bitcoin",
    region: "Nord-Kivu",
    ville: "Goma",
    lieu: "La Joie Plaza",
    date: agoDays(28),
    description:
      "Rencontre avec les étudiants et professionnels de l'écosystème",
    afficheUrl: "/images/conference_joie_plaza.png",
    intervenants: ["Jean-Paul M.", "Grace K."],
    lienInscription: null,
  },
  {
    id: 202,
    titre: "École Bitcoin",
    type: "atelier",
    pilier: "bitcoin",
    region: "Nord-Kivu",
    ville: "Goma",
    lieu: "Coworking Kiveclair",
    date: agoDays(55),
    description:
      "Session intensive de formation technique",
    afficheUrl: "/images/ecole_bitcoin.png",
    intervenants: ["Sandrine B."],
    lienInscription: null,
  },
  {
    id: 203,
    titre: "Trezor Academy",
    type: "atelier",
    pilier: "open_source",
    region: "Nord-Kivu",
    ville: "Goma",
    lieu: "Incubateur Kiveclair",
    date: agoDays(92),
    description:
      "Sécurité et conservation des clés privées",
    afficheUrl: "/images/trezor_academy.png",
    intervenants: ["Équipe Open Hub"],
    lienInscription: null,
  },
  {
    id: 204,
    titre: "Meetup Pizza Day",
    type: "meetup",
    pilier: "bitcoin",
    region: "Nord-Kivu",
    ville: "Goma",
    lieu: "Goma",
    date: agoDays(120),
    description:
      "Célébration de la première transaction Bitcoin",
    afficheUrl: "/images/meetup_pizza_day.png",
    intervenants: ["Kiveclair Bitcoin Club"],
    lienInscription: null,
  },
];

const seedProjets: ProjetRow[] = [
  {
    id: 301,
    titre: "Éco-marché Bitcoin à Goma",
    thematique: "bitcoin",
    description:
      "Un réseau de 12 commerçants formés pour accepter les paiements Bitcoin et Lightning, avec un guichet de conversion en franc congolais.",
    impactVise:
      "Réduire les frais de transaction et protéger l'épargne contre l'inflation pour les petits commerces.",
    etape: "Déploiement pilote",
    typeSoutien: ["Accompagnement", "Matériel"],
  },
  {
    id: 302,
    titre: "Kit IA pour écoles de Bukavu",
    thematique: "ia",
    description:
      "Un coffre à outils libres (cours, modèles légers, fiches) pour introduire l'IA responsable dans 5 établissements secondaires.",
    impactVise:
      "1000 élèves sensibilisés à l'IA maîtrisée d'ici la fin de l'année scolaire.",
    etape: "Conception",
    typeSoutien: ["Formation", "Contenu"],
  },
  {
    id: 303,
    titre: "Miroir de logiciels libres hors-ligne",
    thematique: "open_source",
    description:
      "Un dépôt local reflétant les paquets essentiels (éducation, santé, dev) pour installer sans connexion stable.",
    impactVise:
      "Accès aux outils libres même avec une connexion intermittente, dans 3 villes.",
    etape: "Mise en place serveur",
    typeSoutien: ["Infrastructure", "Hébergement"],
  },
  {
    id: 304,
    titre: "Incubateur de micro-entreprises numériques",
    thematique: "entrepreneuriat",
    description:
      "Un parcours de 8 semaines pour lancer une activité numérique : accompagnement, mentorat et premiers clients réels.",
    impactVise:
      "20 micro-entreprises lancées et autonomes sur 12 mois.",
    etape: "Recrutement cohorte 2",
    typeSoutien: ["Mentorat", "Accompagnement"],
  },
];

// ───────────────────────── API publique (résiliente) ─────────────────────────

export async function getEvenements(): Promise<DataResult<EvenementRow>> {
  try {
    const query = db
      .select()
      .from(schema.evenement)
      .where(eq(schema.evenement.statut, "approved"))
      .orderBy(asc(schema.evenement.date))
      .limit(100);
    const result = await safeQuery(query, []);
    if (result.source === "seed" || result.rows.length === 0) {
      return { rows: seedEvenements, source: "seed" };
    }
    return { rows: result.rows.map((row) => toPublicEvenement(row)), source: "db" };
  } catch {
    return { rows: seedEvenements, source: "seed" };
  }
}

export async function getEvenementById(
  id: number,
): Promise<{ row: EvenementRow | null; source: "db" | "seed" }> {
  // Seed d'abord pour garantir une page détail même sans DB.
  const fromSeed = seedEvenements.find((e) => e.id === id) ?? null;
  try {
    const found = await db
      .select()
      .from(schema.evenement)
      .where(and(eq(schema.evenement.id, id), eq(schema.evenement.statut, "approved")))
      .limit(1);
    if (found && found.length > 0) {
      return { row: toPublicEvenement(found[0]), source: "db" };
    }
  } catch {
    /* repli seed */
  }
  return { row: fromSeed, source: fromSeed ? "seed" : "db" };
}

export async function getProjets(): Promise<DataResult<ProjetRow>> {
  try {
    const query = db
      .select()
      .from(schema.projetCommunaute)
      .where(eq(schema.projetCommunaute.statut, "approved"))
      .orderBy(asc(schema.projetCommunaute.id))
      .limit(100);
    const result = await safeQuery(query, []);
    if (result.source === "seed" || result.rows.length === 0) {
      return { rows: seedProjets, source: "seed" };
    }
    return { rows: result.rows.map((row) => toPublicProjet(row)), source: "db" };
  } catch {
    return { rows: seedProjets, source: "seed" };
  }
}

// ───────────────────────── Helpers de présentation ─────────────────────────

export const PILIERS: Record<Pilier, { label: string; couleur: string }> = {
  bitcoin: { label: "Bitcoin", couleur: "#F2BF30" },
  ia: { label: "IA", couleur: "#7C8CF8" },
  open_source: { label: "Logiciel Libre", couleur: "#00AF91" },
  entrepreneuriat: { label: "Entrepreneuriat", couleur: "#FF8A5B" },
};

export const TYPES: Record<EvenementType, string> = {
  meetup: "Meetup",
  conference: "Conférence",
  hackathon: "Hackathon",
  atelier: "Atelier",
};

export function formatDate(d: Date): string {
  return new Date(d).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function formatDateCourt(d: Date): string {
  return new Date(d).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
