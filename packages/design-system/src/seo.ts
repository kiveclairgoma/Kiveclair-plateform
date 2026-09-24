/**
 * seo.ts — Référentiel SEO unique de l'écosystème Kiveclair.
 *
 * Centralise :
 *   - les URL canoniques de chaque espace (site principal + sous-domaines) ;
 *   - l'identité de l'organisation pour les données structurées schema.org ;
 *   - les générateurs JSON-LD (Organization, WebSite, BreadcrumbList, Article) ;
 *   - le calcul des alternances de langue FR ⇄ EN (`hreflang`).
 *
 * Aucune dépendance externe : utilisable côté Astro (build) et côté SSR (runtime).
 */

/** URL racine de chaque espace public. Doit rester aligné sur `site` d'astro.config.mjs. */
export const SITES = {
  vitrine: "https://kiveclair.com",
  academy: "https://academy.kiveclair.com",
  hub: "https://hub.kiveclair.com",
  community: "https://community.kiveclair.com",
  events: "https://events.kiveclair.com",
  media: "https://media.kiveclair.com",
} as const;

export type SpaceId = keyof typeof SITES;

/** Nom d'affichage de chaque espace, tel qu'attendu par Google dans le site_name. */
export const SPACE_NAMES: Record<SpaceId, string> = {
  vitrine: "Kiveclair",
  academy: "Kiveclair Academy",
  hub: "Kiveclair Open Hub",
  community: "Kiveclair Community",
  events: "Kiveclair Events",
  media: "Kiveclair Media",
};

/** Image Open Graph par défaut (1200×630, générée par scripts/generate-og.mjs). */
export function defaultOgImage(site: string): string {
  return `${site}/images/og/kiveclair-og.png`;
}

/** Identité de l'organisation, réutilisée par tous les JSON-LD. */
export const ORGANISATION = {
  "@type": "NGO",
  name: "Kiveclair",
  alternateName: "KIVECLAIR",
  url: SITES.vitrine,
  logo: {
    "@type": "ImageObject",
    url: `${SITES.vitrine}/images/logo/LOGO%20KIVECLAIR.png`,
    width: 512,
    height: 512,
  },
  description:
    "Kiveclair forme et fédère en République démocratique du Congo autour du Bitcoin, de l'intelligence artificielle, du logiciel libre et de l'entrepreneuriat numérique.",
  foundingDate: "2021-07",
  email: "contact@kiveclair.com",
  address: {
    "@type": "PostalAddress",
    addressLocality: "Goma",
    addressRegion: "Nord-Kivu",
    addressCountry: "CD",
  },
  areaServed: { "@type": "Country", name: "République démocratique du Congo" },
  sameAs: [
    "https://x.com/kiveclair",
    "https://www.linkedin.com/company/kiveclair",
    "https://www.facebook.com/profile.php?id=61592445298476",
    "https://www.youtube.com/@kiveclair",
  ],
} as const;

/** Construit une URL absolue à partir d'un chemin et de la racine du site. */
export function absoluteUrl(path: string, site: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `${site.replace(/\/$/, "")}${clean === "/" ? "" : clean}` || site;
}

/**
 * Alternances FR ⇄ EN d'un chemin.
 * Convention Kiveclair : le français vit à la racine, l'anglais sous `/en`.
 */
export function languageAlternates(pathname: string, site: string) {
  const clean = pathname.split("?")[0].split("#")[0];
  const isEn = clean === "/en" || clean.startsWith("/en/");
  const frPath = isEn ? clean.replace(/^\/en/, "") || "/" : clean;
  const enPath = isEn ? clean : clean === "/" ? "/en" : `/en${clean}`;
  return {
    fr: absoluteUrl(frPath, site),
    en: absoluteUrl(enPath, site),
    xDefault: absoluteUrl(frPath, site),
  };
}

/* ------------------------------------------------------------------ */
/* Générateurs JSON-LD                                                 */
/* ------------------------------------------------------------------ */

/** Organisation + site web : émis sur toutes les pages publiques. */
export function organisationSchema() {
  return { "@context": "https://schema.org", ...ORGANISATION };
}

/** WebSite (avec SearchAction quand l'espace expose une recherche). */
export function websiteSchema(opts: {
  site: string;
  name: string;
  description?: string;
  lang: string;
}) {
  const { site, name, description, lang } = opts;
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name,
    url: site,
    inLanguage: lang,
    ...(description ? { description } : {}),
    publisher: { "@type": "NGO", name: "Kiveclair", url: SITES.vitrine },
  };
}

/** Fil d'Ariane : renforce la compréhension de la hiérarchie par Google. */
export function breadcrumbSchema(
  items: { name: string; path: string }[],
  site: string,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: absoluteUrl(item.path, site),
    })),
  };
}

/** Article / actualité : émis par l'espace Media. */
export function articleSchema(opts: {
  headline: string;
  description?: string;
  image?: string;
  url: string;
  datePublished?: string;
  dateModified?: string;
  authorName?: string;
  authorUrl?: string;
  section?: string;
  keywords?: string[];
  lang: string;
}) {
  const {
    headline, description, image, url,
    datePublished, dateModified, authorName, authorUrl, section, keywords, lang,
  } = opts;
  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline,
    ...(description ? { description } : {}),
    ...(image ? { image: [image] } : {}),
    ...(datePublished ? { datePublished } : {}),
    ...(dateModified ? { dateModified } : {}),
    ...(section ? { articleSection: section } : {}),
    ...(keywords?.length ? { keywords } : {}),
    inLanguage: lang,
    author: [
      {
        "@type": "Person",
        name: authorName ?? "Rédaction Kiveclair",
        ...(authorUrl ? { url: authorUrl } : {}),
      },
    ],
    publisher: {
      "@type": "NGO",
      name: "Kiveclair",
      logo: { "@type": "ImageObject", url: ORGANISATION.logo.url },
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
  };
}

/** Événement : émis par l'espace Events. */
export function eventSchema(opts: {
  name: string;
  description?: string;
  startDate: string;
  endDate?: string;
  url: string;
  image?: string;
  locationName?: string;
  city?: string;
  country?: string;
  isOnline?: boolean;
  lang: string;
}) {
  const {
    name, description, startDate, endDate, url, image,
    locationName, city, country, isOnline, lang,
  } = opts;
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name,
    ...(description ? { description } : {}),
    startDate,
    ...(endDate ? { endDate } : {}),
    ...(image ? { image: [image] } : {}),
    eventAttendanceMode: isOnline
      ? "https://schema.org/OnlineEventAttendanceMode"
      : "https://schema.org/OfflineEventAttendanceMode",
    eventStatus: "https://schema.org/EventScheduled",
    inLanguage: lang,
    location: isOnline
      ? { "@type": "VirtualLocation", url }
      : {
          "@type": "Place",
          name: locationName ?? "Goma",
          address: {
            "@type": "PostalAddress",
            addressLocality: city ?? "Goma",
            addressCountry: country ?? "CD",
          },
        },
    organizer: { "@type": "NGO", name: "Kiveclair", url: SITES.vitrine },
    url,
  };
}

/** Formation : émis par l'espace Academy. */
export function courseSchema(opts: {
  name: string;
  description?: string;
  url: string;
  providerName?: string;
  lang: string;
  level?: string;
}) {
  const { name, description, url, providerName, lang, level } = opts;
  return {
    "@context": "https://schema.org",
    "@type": "Course",
    name,
    ...(description ? { description } : {}),
    url,
    inLanguage: lang,
    ...(level ? { educationalLevel: level } : {}),
    provider: {
      "@type": "NGO",
      name: providerName ?? "Kiveclair Academy",
      url: SITES.academy,
    },
    offers: {
      "@type": "Offer",
      category: "Free",
      price: "0",
      priceCurrency: "USD",
      availability: "https://schema.org/InStock",
    },
    hasCourseInstance: {
      "@type": "CourseInstance",
      courseMode: "online",
      courseWorkload: "PT1H",
    },
  };
}

/** Logiciel / outil open source : émis par l'espace Open Hub. */
export function softwareSchema(opts: {
  name: string;
  description?: string;
  url: string;
  codeRepository?: string;
  programmingLanguage?: string;
  license?: string;
  keywords?: string[];
}) {
  const { name, description, url, codeRepository, programmingLanguage, license, keywords } = opts;
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareSourceCode",
    name,
    ...(description ? { description } : {}),
    url,
    ...(codeRepository ? { codeRepository } : {}),
    ...(programmingLanguage ? { programmingLanguage } : {}),
    ...(license ? { license } : {}),
    ...(keywords?.length ? { keywords } : {}),
    author: { "@type": "NGO", name: "Kiveclair", url: SITES.vitrine },
  };
}

/**
 * Sérialise un ou plusieurs objets JSON-LD pour injection dans le `<head>`.
 * Accepte `null`/`undefined` et les entrées vides sans casser le rendu.
 */
export function jsonLdString(input: unknown): string {
  const items = (Array.isArray(input) ? input : [input]).filter(Boolean);
  if (items.length === 0) return "";
  return JSON.stringify(items.length === 1 ? items[0] : items);
}
