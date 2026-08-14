import type { PublicEvenement, Pilier } from "./public-data";

const MOIS_FR: Record<string, number> = {
  janvier: 0,
  fevrier: 1,
  février: 1,
  mars: 2,
  avril: 3,
  mai: 4,
  juin: 5,
  juillet: 6,
  aout: 7,
  août: 7,
  septembre: 8,
  octobre: 9,
  novembre: 10,
  decembre: 11,
  décembre: 11,
};

function sansAccents(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
}

export function parseTeemEventDate(value: unknown, createdAt: unknown): Date | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (iso) {
    const date = new Date(`${iso[1]}-${iso[2]}-${iso[3]}T12:00:00Z`);
    return Number.isNaN(date.valueOf()) ? null : date;
  }

  const legacy = raw.match(/^(\d{1,2})\s+([A-Za-zÀ-ÿ]+)(?:\s+(\d{4}))?$/);
  if (!legacy) return null;
  const month = MOIS_FR[legacy[2].toLocaleLowerCase("fr")] ?? MOIS_FR[sansAccents(legacy[2])];
  const created = new Date(createdAt as string | number | Date);
  const year = legacy[3] ? Number(legacy[3]) : created.getUTCFullYear();
  if (month === undefined || !Number.isInteger(year)) return null;
  const day = Number(legacy[1]);
  const date = new Date(Date.UTC(year, month, day, 12));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return null;
  return date;
}

export function publicIdForTeemEvent(value: unknown): number {
  const text = String(value ?? "");
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return 1_000_000_000 + (hash >>> 0) % 1_000_000_000;
}

function pilierFor(value: unknown): Pilier | null {
  const pole = sansAccents(String(value ?? "").trim()).replace(/[ -]+/g, "_");
  if (pole === "business") return "entrepreneuriat";
  if (["bitcoin", "ia", "open_source", "entrepreneuriat"].includes(pole)) return pole as Pilier;
  return null;
}

export function toPublicTeemEvent(row: Record<string, unknown>): PublicEvenement | null {
  const statut = String(row.statut ?? "").toLocaleLowerCase("fr");
  if (["cancelled", "canceled", "annule", "annulé", "rejected"].includes(statut)) return null;
  const date = parseTeemEventDate(row.dateStr, row.createdAt);
  const titre = typeof row.sujet === "string"
    ? row.sujet.trim().replace(/l’avenir qui nous attends/i, "l’avenir qui nous attend")
    : "";
  if (!date || !titre) return null;
  const pilier = pilierFor(row.pole);
  const intervenant = typeof row.intervenant === "string" ? row.intervenant.trim() : "";
  const lieu = typeof row.lieu === "string" && row.lieu.trim() ? row.lieu.trim() : null;

  return {
    id: publicIdForTeemEvent(row.id),
    titre,
    type: pilier === "entrepreneuriat" ? "atelier" : "meetup",
    pilier,
    region: lieu && /genesis|goma/i.test(lieu) ? "Nord-Kivu" : null,
    ville: lieu && /genesis|goma/i.test(lieu) ? "Goma" : null,
    lieu,
    date,
    description: null,
    afficheUrl: /pizza day/i.test(titre) ? "/images/meetup_pizza_day.png" : null,
    intervenants: intervenant ? [intervenant] : [],
    lienInscription: null,
  };
}
