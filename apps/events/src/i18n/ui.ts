// Dictionnaire i18n FR/EN de l'espace Events Kiveclair.
// Calqué sur la vitrine : aucune dépendance externe, helper `t()` par clé pointée.
// Toutes les chaînes d'interface (nav, hero, types, libellés de formulaire,
// textes de bandeaux) sont ici. Les données (titres d'événements seed, etc.)
// restent dans src/lib/data.ts.

export const languages = ["fr", "en"] as const;
export type Lang = (typeof languages)[number];
export const defaultLang: Lang = "fr";

export const ui = {
  fr: {
    nav: {
      agenda: `Agenda`,
      proposer: `Devenir Speaker`,
      projets: `Projets communautaires`,
      site: `Kiveclair.com`,
      academy: `Academy`,
      openhub: `Open Hub`,
      community: `Community`,
      media: `Media`,
    },
    metaTitle: `Kiveclair Events — Meetups, conférences & hackathons`,
    metaDesc: `L'agenda des événements Kiveclair : meetups, conférences, activités en ligne et hackathons en Afrique.`,
    footer: `© ${"${year}"} Kiveclair — ASBL, République Démocratique du Congo. Liberté · Souveraineté · Résilience.`,
    langLabel: { fr: `Français`, en: `English` },

    // Types d'événements (clés techniques = valeurs de données)
    types: {
      meetup: `Meetup`,
      conference: `Conférence`,
      hackathon: `Hackathon`,
      atelier: `Atelier`,
    },

    // Piliers (clés techniques = valeurs de données)
    piliers: {
      bitcoin: `Bitcoin`,
      ia: `IA`,
      open_source: `Logiciel Libre`,
      entrepreneuriat: `Entrepreneuriat`,
    },

    // Accueil / agenda
    home: {
      badge: `Événements & Activités — Kiveclair`,
      title: `On se retrouve. On construit. On avance — ensemble.`,
      subtitle: `Activités en ligne chaque semaine, meetups, conférences et hackathons autour de nos quatre piliers : Bitcoin, Intelligence Artificielle, Logiciel Libre et Entrepreneuriat.`,
      proposeLink: `Partage ton expertise avec la communauté.`,
      cta: `Devenir Speaker →`,
      seed: `Aperçu illustratif — la base est indisponible, contenu de démonstration affiché.`,
    },
    chapitres: {
      title: `Nos chapitres locaux`,
      intro: `Où la communauté bouge — chaque ville est un point de rencontre.`,
      eventsSingular: `événement au programme`,
      eventsPlural: `événements au programme`,
    },
    filtres: {
      label: `Filtrer :`,
      tout: `Tout`,
    },
    aVenir: {
      title: `À venir`,
      vide: `Aucun événement à venir pour l'instant. Reviens bientôt !`,
      detail: `Voir le détail →`,
    },
    passes: {
      title: `Passés`,
    },
    financement: {
      title: `Partage ton expertise`,
      body: `Nous organisons chaque semaine des activités en ligne. Tu as une expertise sur Bitcoin, l'IA, l'Open Source ou l'Entrepreneuriat ? Propose ton intervention et deviens speaker pour Kiveclair.`,
      cta: `Devenir Speaker`,
    },

    // Détail événement
    evt: {
      retour: `← Retour à l'agenda`,
      passe: `Événement passé`,
      date: `Date`,
      lieu: `Lieu`,
      aDefinir: `À définir`,
      programme: `Le programme`,
      intervenants: `Intervenants`,
      afficheAVenir: `Affiche à venir`,
      termine: `Cet événement est terminé. Merci à tou·tes les participant·es !`,
      inscrire: `S'inscrire`,
      bientot: `Inscriptions bientôt ouvertes — reste connecté·e.`,
      seed: `Aperçu illustratif (base indisponible).`,
      prochainTitle: `Envie d'intervenir au prochain ?`,
      prochainBody: `Propose ton sujet d'intervention pour l'une de nos sessions en ligne organisées chaque semaine.`,
      prochainCta: `Devenir Speaker`,
    },

    // Proposer un événement
    proposer: {
      badge: `Ouvert à tous`,
      title: `Devenir Speaker`,
      intro: `Tu as une expertise à partager autour de Bitcoin, de l'IA, du logiciel libre ou de l'entrepreneuriat ? Propose ton intervention pour l'une de nos `,
      introStrong: `sessions en ligne hebdomadaires`,
      introSuite: `.`,
      commentTitle: `Comment ça marche :`,
      commentBody: `tu remplis ce formulaire avec ton idée de présentation. L'équipe Kiveclair étudie ta proposition et te contacte pour planifier ton intervention `,
      commentStrong: `en ligne`,
      commentSuite: ` lors de l'une de nos prochaines activités.`,
      form: {
        region: `Région`,
        regionPh: `ex. Nord-Kivu`,
        ville: `Ville`,
        villePh: `ex. Goma`,
        theme: `Thème (pilier)`,
        themePh: `Sélectionne un pilier…`,
        type: `Type d'événement`,
        typePh: `Sélectionne un type…`,
        public: `Public cible`,
        publicPh: `ex. étudiants, développeurs, commerçants`,
        date: `Date souhaitée`,
        cout: `Disponibilité`,
        coutPh: `ex. samedi prochain`,
        coutAide: `Nos activités en ligne ont généralement lieu le samedi. Indique tes disponibilités.`,
        dossier: `Ton plan / dossier`,
        dossierPh: `Raconte ton événement : objectif, déroulé, qui tu veux rassembler, et pourquoi c'est utile à la communauté.`,
        submit: `Soumettre ma proposition`,
        demo: `Formulaire de démonstration — aucune soumission n'est enregistrée pour le moment.`,
      },
    },

    // Projets communautaires
    projets: {
      title: `Projets communautaires soutenus`,
      intro: `Ce sont les initiatives portées par les membres, autour de nos quatre piliers. Kiveclair les soutient — accompagnement, matériel, formation. Le montant de soutien est fixé `,
      introStrong: `arbitrairement`,
      introSuite: ` par Kiveclair, indépendamment du coût estimé par le porteur.`,
      seed: `Aperçu illustratif — base indisponible, contenu de démonstration.`,
      impact: `Impact visé :`,
      soumettreTitle: `Soumettre un projet communautaire`,
      soumettreIntro: `Tu portes une initiative utile à la communauté ? Présente-la. Kiveclair décide librement du type et du montant de soutien — tu chiffres de ton côté, aucune grille imposée.`,
      form: {
        porteur: `Porteur (membre)`,
        porteurPh: `ton nom ou pseudo Kiveclair`,
        thematique: `Thématique (pilier)`,
        thematiquePh: `Sélectionne un pilier…`,
        titre: `Titre du projet`,
        titrePh: `ex. Éco-marché Bitcoin à Goma`,
        description: `Description`,
        descriptionPh: `De quoi il s'agit, pour qui, et pourquoi maintenant.`,
        impact: `Impact visé`,
        impactPh: `À quoi on mesurera le succès.`,
        typeSoutien: `Type de soutien souhaité`,
        cout: `Coût estimé par le porteur (en USD)`,
        coutPh: `ton estimation, libre`,
        coutAide: `Ton propre chiffrage. Le soutien accordé par Kiveclair est fixé arbitrairement et n'est pas lié à ce montant.`,
        submit: `Soumettre le projet`,
        demo: `Formulaire de démonstration — aucune soumission n'est enregistrée pour le moment.`,
      },
      // Valeurs techniques (value des checkboxes) -> libellés traduits
      soutien: {
        accompagnement: `Accompagnement`,
        mentorat: `Mentorat`,
        formation: `Formation`,
        materiel: `Matériel`,
        infrastructure: `Infrastructure`,
        hebergement: `Hébergement`,
        contenu: `Contenu`,
        financement: `Financement`,
      },
    },
  },

  en: {
    nav: {
      agenda: `Agenda`,
      proposer: `Become a speaker`,
      projets: `Community projects`,
      site: `Kiveclair.com`,
      academy: `Academy`,
      openhub: `Open Hub`,
      community: `Community`,
      media: `Media`,
    },
    metaTitle: `Kiveclair Events — Meetups, conferences & hackathons`,
    metaDesc: `The Kiveclair events agenda: meetups, conferences and hackathons across the DRC, plus the community projects we back.`,
    footer: `© ${"${year}"} Kiveclair — Non-profit, Democratic Republic of the Congo. Freedom · Sovereignty · Resilience.`,
    langLabel: { fr: `Français`, en: `English` },

    types: {
      meetup: `Meetup`,
      conference: `Conference`,
      hackathon: `Hackathon`,
      atelier: `Workshop`,
    },

    piliers: {
      bitcoin: `Bitcoin`,
      ia: `AI`,
      open_source: `Open Source`,
      entrepreneuriat: `Entrepreneurship`,
    },

    home: {
      badge: `Events & Activities — Kiveclair`,
      title: `We meet. We build. We move forward — together.`,
      subtitle: `Online activities every week, meetups, conferences and hackathons around our four pillars: Bitcoin, Artificial Intelligence, Open Source and Entrepreneurship.`,
      proposeLink: `Share your expertise with the community.`,
      cta: `Become a speaker →`,
      seed: `Illustrative preview — database unavailable, demo content shown.`,
    },
    chapitres: {
      title: `Our local chapters`,
      intro: `Where the community moves — every city is a meeting point.`,
      eventsSingular: `event on the schedule`,
      eventsPlural: `events on the schedule`,
    },
    filtres: {
      label: `Filter:`,
      tout: `All`,
    },
    aVenir: {
      title: `Upcoming`,
      vide: `No upcoming events for now. Check back soon!`,
      detail: `See details →`,
    },
    passes: {
      title: `Past`,
    },
    financement: {
      title: `Share your expertise`,
      body: `We organize online activities every week. Do you have expertise in Bitcoin, AI, Open Source or Entrepreneurship? Submit your talk and become a speaker for Kiveclair.`,
      cta: `Become a speaker`,
    },

    evt: {
      retour: `← Back to the agenda`,
      passe: `Past event`,
      date: `Date`,
      lieu: `Location`,
      aDefinir: `TBD`,
      programme: `The program`,
      intervenants: `Speakers`,
      afficheAVenir: `Poster coming soon`,
      termine: `This event is over. Thank you to all the participants!`,
      inscrire: `Register`,
      bientot: `Registration opening soon — stay tuned.`,
      seed: `Illustrative preview (database unavailable).`,
      prochainTitle: `Want to speak at the next one?`,
      prochainBody: `Propose your talk topic for one of our weekly online sessions.`,
      prochainCta: `Become a speaker`,
    },

    proposer: {
      badge: `Open to everyone`,
      title: `Become a Speaker`,
      intro: `Do you have expertise to share around Bitcoin, AI, open source or entrepreneurship? Pitch your talk for one of our `,
      introStrong: `weekly online sessions`,
      introSuite: `.`,
      commentTitle: `How it works:`,
      commentBody: `you fill in this form with your presentation idea. The Kiveclair team reviews it and contacts you to schedule your talk `,
      commentStrong: `online`,
      commentSuite: ` during one of our upcoming activities.`,
      form: {
        region: `Region`,
        regionPh: `e.g. North Kivu`,
        ville: `City`,
        villePh: `e.g. Goma`,
        theme: `Theme (pillar)`,
        themePh: `Select a pillar…`,
        type: `Event type`,
        typePh: `Select a type…`,
        public: `Target audience`,
        publicPh: `e.g. students, developers, merchants`,
        date: `Preferred date`,
        cout: `Availability`,
        coutPh: `e.g. next Saturday`,
        coutAide: `Our online activities usually take place on Saturdays. Indicate your availability.`,
        dossier: `Your plan / pitch`,
        dossierPh: `Tell us about your event: goal, rundown, who you want to bring together, and why it helps the community.`,
        submit: `Submit my proposal`,
        demo: `Demo form — no submission is stored for now.`,
      },
    },

    projets: {
      title: `Supported community projects`,
      intro: `These are initiatives led by members, around our four pillars. Kiveclair backs them — mentoring, equipment, training. The support amount is set `,
      introStrong: `at Kiveclair's discretion`,
      introSuite: `, independently of the cost estimated by the proposer.`,
      seed: `Illustrative preview — database unavailable, demo content.`,
      impact: `Targeted impact:`,
      soumettreTitle: `Submit a community project`,
      soumettreIntro: `Leading an initiative that helps the community? Pitch it. Kiveclair freely decides the type and amount of support — you do the costing, no imposed template.`,
      form: {
        porteur: `Proposer (member)`,
        porteurPh: `your Kiveclair name or handle`,
        thematique: `Theme (pillar)`,
        thematiquePh: `Select a pillar…`,
        titre: `Project title`,
        titrePh: `e.g. Bitcoin eco-market in Goma`,
        description: `Description`,
        descriptionPh: `What it's about, for whom, and why now.`,
        impact: `Targeted impact`,
        impactPh: `How we'll measure success.`,
        typeSoutien: `Type of support wanted`,
        cout: `Cost estimated by the proposer (USD)`,
        coutPh: `your own estimate, freely`,
        coutAide: `Your own costing. The support granted by Kiveclair is set at its discretion and is not tied to this amount.`,
        submit: `Submit the project`,
        demo: `Demo form — no submission is stored for now.`,
      },
      soutien: {
        accompagnement: `Mentoring`,
        mentorat: `Coaching`,
        formation: `Training`,
        materiel: `Equipment`,
        infrastructure: `Infrastructure`,
        hebergement: `Hosting`,
        contenu: `Content`,
        financement: `Funding`,
      },
    },
  },
};

export default ui;
