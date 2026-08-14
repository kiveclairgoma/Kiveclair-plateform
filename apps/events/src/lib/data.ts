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
import { toPublicTeemEvent } from "./calendar-data";

export type { EvenementType, Pilier } from "./public-data";
export type EvenementRow = PublicEvenement;
export type ProjetRow = PublicProjet;

export interface DataResult<T> {
  rows: T[];
  source: "db" | "seed";
}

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

// Repli hors-ligne fondé uniquement sur les activités réellement saisies dans l'Agenda Admin.

const seedEvenements: EvenementRow[] = [
  {
    id: 101,
    titre: "Intelligence artificielle, l’avenir qui nous attend",
    type: "meetup",
    pilier: "ia",
    region: "Nord-Kivu",
    ville: "Goma",
    lieu: "Genesis",
    date: new Date("2026-05-09T12:00:00Z"),
    description: "Activité Kiveclair consacrée à l’intelligence artificielle.",
    afficheUrl: null,
    intervenants: ["Gloire", "Fenelon"],
    lienInscription: null,
  },
  {
    id: 102,
    titre: "Entreprendre efficacement à l’ère du numérique avec Mashop",
    type: "atelier",
    pilier: "entrepreneuriat",
    region: "Nord-Kivu",
    ville: "Goma",
    lieu: "Genesis Bar",
    date: new Date("2026-05-16T12:00:00Z"),
    description: "Rencontre Kiveclair sur l’entrepreneuriat numérique avec Mashop.",
    afficheUrl: null,
    intervenants: ["Aristide CHIZA"],
    lienInscription: null,
  },
  {
    id: 103,
    titre: "Pizza Day",
    type: "meetup",
    pilier: "bitcoin",
    region: "Nord-Kivu",
    ville: "Goma",
    lieu: "Genesis",
    date: new Date("2026-05-23T12:00:00Z"),
    description: "Célébration communautaire du Bitcoin Pizza Day.",
    afficheUrl: "/images/meetup_pizza_day.png",
    intervenants: [],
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
    const [publicResult, agendaResult] = await Promise.all([
      safeQuery(
        db.select().from(schema.evenement)
          .where(eq(schema.evenement.statut, "approved"))
          .orderBy(asc(schema.evenement.date)).limit(100),
        [],
      ),
      safeQuery(
        db.select().from(schema.teemEvent)
          .orderBy(asc(schema.teemEvent.createdAt)).limit(250),
        [],
      ),
    ]);
    const publics = publicResult.rows.map((row) => toPublicEvenement(row));
    const agenda = agendaResult.rows
      .map((row) => toPublicTeemEvent(row as unknown as Record<string, unknown>))
      .filter((row): row is EvenementRow => row !== null);
    const uniques = new Map<string, EvenementRow>();
    for (const row of [...publics, ...agenda]) {
      uniques.set(`${new Date(row.date).toISOString().slice(0, 10)}:${row.titre.toLocaleLowerCase("fr")}`, row);
    }
    const rows = [...uniques.values()].sort((a, b) => +new Date(a.date) - +new Date(b.date));
    if (rows.length === 0) return { rows: seedEvenements, source: "seed" };
    return { rows, source: "db" };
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
    const agendaRows = await db.select().from(schema.teemEvent).limit(250);
    const agendaRow = agendaRows
      .map((row) => toPublicTeemEvent(row as unknown as Record<string, unknown>))
      .find((row) => row?.id === id) ?? null;
    if (agendaRow) return { row: agendaRow, source: "db" };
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
