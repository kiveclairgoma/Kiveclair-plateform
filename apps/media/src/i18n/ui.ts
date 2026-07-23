// Dictionnaire i18n FR/EN de l'espace Media Kiveclair.
// Approche locale et robuste : aucune dépendance externe (calqué sur la vitrine).
// Toutes les chaînes d'interface (nav, hero, sections, labels, footer) sont ici.
// Les contenus issus de la DB (articles, veille, médias) restent dynamiques.

export const languages = ["fr", "en"] as const;
export type Lang = (typeof languages)[number];
export const defaultLang: Lang = "fr";

export const ui = {
  fr: {
    nav: {
      accueil: `Accueil`,
      veille: `Veille IA`,
    },
    home: {
      metaTitle: `Kiveclair Media — Blog & Veille IA`,
      metaDesc: `L'espace Media de Kiveclair : articles de fond et veille hebdomadaire sur l'IA en RDC. Quatre piliers, une voix.`,
      badge: `Blog · Veille IA — Kiveclair`,
      title: `Le Blog Kiveclair`,
      subtitle: `Des articles de fond sur Bitcoin, l'Intelligence Artificielle, le Logiciel Libre et l'Entrepreneuriat.`,
      seedNotice: `Aperçu illustratif — la base est indisponible, contenu de démonstration affiché.`,
      articlesRecentTitle: `Articles récents`,
      articlesRecentSub: `Du fond, pas du bruit.`,
      allBlog: `Tout le blog →`,
      veilleTitle: `Veille IA`,
      veilleSub: `Ce qu'on repère, ce qu'on teste.`,
      allVeille: `Toute la veille →`,
      galerieTitle: `Galerie média`,
      galerieSub: `Nos meetups, en images et en vidéo.`,
      allGalerie: `Toute la galerie →`,
      bandeauTitle: `Tu as une histoire à raconter ?`,
      bandeauText: `Un article ou une découverte à partager ? La communauté Kiveclair écrit et documente en continu. Rejoins le mouvement sur Community.`,
      bandeauCta: `Rejoindre la communauté`,
    },
    veille: {
      metaTitle: `Veille IA — Kiveclair Media`,
      metaDesc: `La veille IA hebdomadaire de Kiveclair : ce qu'on repère, ce qu'on teste, ce qui compte pour la RDC.`,
      badge: `Veille IA — Kiveclair`,
      title: `Ce qu'on repère, ce qu'on teste.`,
      subtitle: `L'actualité IA qui a du sens pour la RDC.`,
      seedNotice: `Aperçu illustratif — la base est indisponible, contenu de démonstration affiché.`,
      usefulLink: `Lien utile →`,
      empty: `Aucune note de veille pour l'instant. Reviens bientôt !`,
    },
    article: {
      seedNotice: `Aperçu illustratif (base indisponible).`,
      back: `← Retour au Media`,
      bandeauTitle: `Envie de lire la suite ?`,
      bandeauText: `Retrouve tous nos articles et la veille IA sur l'accueil, et rejoins la communauté pour écrire le prochain.`,
      bandeauCta: `Retour au Media`,
    },
    footer: `© ${new Date().getFullYear()} Kiveclair — ASBL, République Démocratique du Congo. Liberté · Souveraineté · Résilience.`,
    langLabel: { fr: `Français`, en: `English` },
  },

  en: {
    nav: {
      accueil: `Home`,
      veille: `AI Watch`,
    },
    home: {
      metaTitle: `Kiveclair Media — Blog & AI Watch`,
      metaDesc: `The Kiveclair Media space: in-depth articles and a weekly AI watch in the DRC. Four pillars, one voice.`,
      badge: `Blog · AI Watch — Kiveclair`,
      title: `Kiveclair Blog`,
      subtitle: `In-depth articles on Bitcoin, Artificial Intelligence, Open Source and Entrepreneurship.`,
      seedNotice: `Illustrative preview — the database is unavailable, demo content is shown.`,
      articlesRecentTitle: `Recent articles`,
      articlesRecentSub: `Depth, not noise.`,
      allBlog: `All posts →`,
      veilleTitle: `AI Watch`,
      veilleSub: `What we spot, what we test.`,
      allVeille: `All the watch →`,
      galerieTitle: `Media gallery`,
      galerieSub: `Our meetups, in pictures and video.`,
      allGalerie: `All the gallery →`,
      bandeauTitle: `Got a story to tell?`,
      bandeauText: `An article or a discovery to share? The Kiveclair community writes and documents continuously. Join the movement on Community.`,
      bandeauCta: `Join the community`,
    },
    veille: {
      metaTitle: `AI Watch — Kiveclair Media`,
      metaDesc: `Kiveclair's weekly AI watch: what we spot, what we test, what matters for the DRC.`,
      badge: `AI Watch — Kiveclair`,
      title: `What we spot, what we test.`,
      subtitle: `AI news that makes sense for the DRC.`,
      seedNotice: `Illustrative preview — the database is unavailable, demo content is shown.`,
      usefulLink: `Useful link →`,
      empty: `No watch notes for now. Come back soon!`,
    },
    article: {
      seedNotice: `Illustrative preview (database unavailable).`,
      back: `← Back to Media`,
      bandeauTitle: `Want to read more?`,
      bandeauText: `Find all our articles and the AI watch on the home page, and join the community to write the next one.`,
      bandeauCta: `Back to Media`,
    },
    footer: `© ${new Date().getFullYear()} Kiveclair — Non-profit, Democratic Republic of the Congo. Freedom · Sovereignty · Resilience.`,
    langLabel: { fr: `Français`, en: `English` },
  },
};

export default ui;
