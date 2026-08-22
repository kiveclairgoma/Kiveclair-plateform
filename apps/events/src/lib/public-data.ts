export type EvenementType = "meetup" | "conference" | "hackathon" | "atelier";
export type Pilier = "bitcoin" | "ia" | "open_source" | "entrepreneuriat";

export interface PublicEvenement {
  id: number;
  titre: string;
  type: EvenementType;
  pilier: Pilier | null;
  region: string | null;
  ville: string | null;
  lieu: string | null;
  date: Date;
  description: string | null;
  afficheUrl: string | null;
  intervenants: string[];
  lienInscription: string | null;
}

export interface PublicProjet {
  id: number;
  titre: string;
  thematique: Pilier;
  description: string;
  impactVise: string | null;
  etape: string | null;
  typeSoutien: string[];
  /** Lien public du projet (site ou page officielle), optionnel. */
  siteUrl?: string | null;
}

type DataRecord = Record<string, unknown>;

export function toPublicEvenement(row: DataRecord): PublicEvenement {
  return {
    id: row.id as number,
    titre: row.titre as string,
    type: row.type as EvenementType,
    pilier: row.pilier as Pilier | null,
    region: row.region as string | null,
    ville: row.ville as string | null,
    lieu: row.lieu as string | null,
    date: row.date as Date,
    description: row.description as string | null,
    afficheUrl: row.afficheUrl as string | null,
    intervenants: (row.intervenants as string[] | null) ?? [],
    lienInscription: row.lienInscription as string | null,
  };
}

export function toPublicProjet(row: DataRecord): PublicProjet {
  return {
    id: row.id as number,
    titre: row.titre as string,
    thematique: row.thematique as Pilier,
    description: row.description as string,
    impactVise: row.impactVise as string | null,
    etape: row.etape as string | null,
    typeSoutien: (row.typeSoutien as string[] | null) ?? [],
    siteUrl: (row.siteUrl as string | null) ?? null,
  };
}
