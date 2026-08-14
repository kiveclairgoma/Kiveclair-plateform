// Dictionnaire i18n FR/EN de l'Academy Kiveclair.
// Approche locale et robuste : aucune dépendance externe.
// Calqué sur le pattern de la vitrine (apps/vitrine/src/i18n/ui.ts).

export const languages = ["fr", "en"] as const;
export type Lang = (typeof languages)[number];
export const defaultLang: Lang = "fr";

export const ui = {
  fr: {
    nav: {
      accueil: `Accueil`,
      parcours: `Parcours`,
      openhub: `Open Hub`,
      community: `Community`,
      events: `Events`,
      media: `Media`,
    },
    hero: {
      badge: `Formations gratuites · Goma, RDC`,
      title: `Apprendre, construire et devenir souverain — à ton rythme.`,
      subtitle: `L'Academy Kiveclair, c'est des parcours concrets sur Bitcoin, l'IA, le logiciel libre et l'entrepreneuriat numérique. Pas de théorie dans le vide : on part d'un besoin réel, on touche à l'outil, et on passe à l'action. Tout est gratuit.`,
      cta: `Se former`,
    },
    catalogue: {
      filtreTous: `Tous les parcours`,
      compteur: (n: number) => `${n} parcours disponibles`,
      compteurFiltre: (n: number | string, filtre: string) => `${n} parcours · ${filtre}`,
      fallbackDesc: `Un parcours Kiveclair pour avancer concrètement.`,
      gratuit: `Gratuit`,
      niveau: `Niveau`,
      langue: `Langue`,
      siteOfficiel: `Site officiel`,
    },
    piliers: {
      bitcoin: `Bitcoin`,
      ia: `IA`,
      open_source: `Open Source`,
      entrepreneuriat: `Entrepreneuriat`,
    },
    parcours: {
      tous: `Tous`,
      retour: `← Tous les parcours`,
      auProgramme: `Au programme`,
      pretTitre: `Prêt à commencer ?`,
      pretTexte: `Ce parcours est gratuit et accessible à la demande. Rejoins la communauté Kiveclair pour partager ta progression et décrocher ta certification.`,
      ctaCommunauté: `Rejoindre la communauté`,
      leconVideo: `vidéo`,
      leconLecture: `lecture`,
      leconTutoriel: `tutoriel`,
      leconPratique: `pratique`,
    },
    footer: `Kiveclair — ASBL, République Démocratique du Congo. Liberté · Souveraineté · Résilience.`,
    langLabel: { fr: `Français`, en: `English` },
    meta: {
      title: `Kiveclair Academy — Formations gratuites, à la demande`,
      desc: `L'Academy Kiveclair : des parcours gratuits sur Bitcoin, l'IA, le logiciel libre et l'entrepreneuriat numérique. Apprendre, construire et devenir souverain — depuis Goma.`,
    },
  },

  en: {
    nav: {
      accueil: `Home`,
      parcours: `Courses`,
      openhub: `Open Hub`,
      community: `Community`,
      events: `Events`,
      media: `Media`,
    },
    hero: {
      badge: `Free training · Goma, DRC`,
      title: `Learn, build and take back your sovereignty — at your own pace.`,
      subtitle: `Kiveclair Academy is hands-on courses on Bitcoin, AI, open source software and digital entrepreneurship. No empty theory: we start from a real need, we touch the tool, and we take action. It's all free.`,
      cta: `Get started`,
    },
    catalogue: {
      filtreTous: `All courses`,
      compteur: (n: number) => `${n} courses available`,
      compteurFiltre: (n: number | string, filtre: string) => `${n} courses · ${filtre}`,
      fallbackDesc: `A Kiveclair course to move forward for real.`,
      gratuit: `Free`,
      niveau: `Level`,
      langue: `Language`,
      siteOfficiel: `Official site`,
    },
    piliers: {
      bitcoin: `Bitcoin`,
      ia: `AI`,
      open_source: `Open Source`,
      entrepreneuriat: `Entrepreneurship`,
    },
    parcours: {
      tous: `All`,
      retour: `← All courses`,
      auProgramme: `What's in the course`,
      pretTitre: `Ready to start?`,
      pretTexte: `This course is free and available on demand. Join the Kiveclair community to share your progress and earn your certification.`,
      ctaCommunauté: `Join the community`,
      leconVideo: `video`,
      leconLecture: `reading`,
      leconTutoriel: `tutorial`,
      leconPratique: `hands-on`,
    },
    footer: `Kiveclair — Non-profit, Democratic Republic of the Congo. Freedom · Sovereignty · Resilience.`,
    langLabel: { fr: `Français`, en: `English` },
    meta: {
      title: `Kiveclair Academy — Free, on-demand training`,
      desc: `Kiveclair Academy: free courses on Bitcoin, AI, open source software and digital entrepreneurship. Learn, build and take back your sovereignty — from Goma.`,
    },
  },
};

// Helpers de traduction des labels de piliers (utiles dans les composants).
export function pilierLabel(lang: Lang, slug: string): string {
  const map = (ui[lang] ?? ui[defaultLang]).piliers as Record<string, string>;
  return map[slug] ?? slug;
}

export default ui;
