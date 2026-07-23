# Fabrique éditoriale, Hub et Events — architecture multi-agents

**Version :** 1.0  
**Canaux officiels :** Facebook, Instagram, LinkedIn et X  
**Cadence cible :** au moins deux sujets publiables par jour, chacun adapté aux quatre canaux.  
**Principe :** les agents cherchent, analysent et préparent ; un humain sélectionne les sujets et valide toute publication ou intégration au site.

---

## 1. Modèle général

Chaque espace suit la même chaîne :

```text
Sources vérifiées
    ↓
Agent de veille/découverte
    ↓
Inbox éditoriale avec score + sources + risques
    ↓
SÉLECTION HUMAINE
    ↓
Agents spécialisés de production
    ↓
Contrôle qualité / SEO / GEO / sécurité
    ↓
VALIDATION HUMAINE
    ↓
n8n → Postiz (OAuth, médias, planification, distribution)
    ↓
Mesure de performance
    ↓
Agent correcteur → recommandations et nouveaux brouillons
```

Une automatisation ne doit jamais combler un manque d’information par une invention. Si l’actualité du jour est trop faible pour deux sujets solides, le système propose du contenu evergreen déjà validé plutôt que de publier du bruit.

## 2. Fabrique Media

### 2.1 Agent Veille IA & Open Source

**Mission quotidienne :** trouver les informations récentes et utiles sur :

- IA générative et appliquée, avec priorité aux usages éducatifs et africains ;
- sorties de modèles, produits, standards et recherches importantes ;
- outils et skills open source ;
- dépôts GitHub prometteurs, nouvelles versions et changements de licence ;
- initiatives pertinentes en Afrique/RDC et opportunités pour la communauté.

**Sources prioritaires :**

1. sources primaires : documentation officielle, blog du projet, dépôt GitHub, release, changelog, papier de recherche ;
2. source secondaire reconnue pour le contexte ;
3. réseaux sociaux uniquement comme signal de découverte, jamais comme preuve suffisante.

**Livrable quotidien à l’humain :** une shortlist de 5 à 10 sujets comprenant :

- titre et résumé en trois phrases maximum ;
- date réelle de l’information ;
- URLs des sources primaires ;
- ce qui est nouveau ;
- intérêt pour Kiveclair/RDC/Afrique ;
- pilier et formats recommandés ;
- potentiel `post`, `carrousel`, `vidéo`, `article` ;
- score de pertinence, fiabilité et urgence ;
- risques : rumeur, licence, sécurité, marketing non vérifié.

L’agent n’écrit pas encore les posts : il alimente une `editorial_inbox` et attend la sélection humaine.

### 2.2 Curateur humain

Le Lead Content ou son remplaçant :

- sélectionne au minimum deux sujets publiables par jour ;
- peut rejeter, reporter ou demander une recherche complémentaire ;
- désigne les sujets « costauds » qui deviennent aussi un article ;
- choisit l’angle et confirme le niveau de priorité ;
- peut compléter avec un sujet evergreen si l’actualité est faible.

### 2.3 Agent Social Producer

Avant toute rédaction, l’agent lit [`BRAND-VOICE.md`](./BRAND-VOICE.md). Cette étape est bloquante :
ton professionnel mais accessible, texte direct, phrases courtes et règle « mettre peu et simple ».

Pour chaque sujet sélectionné, l’agent crée quatre variantes réellement adaptées :

| Réseau | Format par défaut | Contraintes éditoriales |
|---|---|---|
| Facebook | texte accessible + visuel/carrousel + lien | raconter, expliquer, favoriser la discussion |
| Instagram | Reel/carrousel/visuel + légende | accroche visuelle, texte court, sous-titres, CTA |
| LinkedIn | analyse professionnelle ou carrousel | contexte, enseignement, impact, sources |
| X | post concis ou thread | information rapide, source primaire, pas de clickbait |

Chaque brouillon contient : texte, CTA, hashtags sobres, lien source, texte alternatif du visuel, format/ratio du média et horaire proposé. Il contient aussi un objet `media` exploitable : prompt image complet respectant la palette Kiveclair, ou script Short/Reel exact (accroche, développement, CTA) avec directives visuelles. Le worker crée alors une demande `content.asset.requested.v1` pour n8n. Le même texte ne doit jamais être copié tel quel sur les quatre réseaux.

**Trigger « Recyclage d’Article » :** lorsqu’un article approuvé est publié, le Social Producer le
décline en carrousel LinkedIn, thread X et Reel Instagram éducatif. Les trois productions conservent
les sources et nuances de l’article, renvoient vers lui et restent `pending` jusqu’à validation humaine.

### 2.4 Agent Visuel

- choisit d’abord une image officielle réutilisable dont la licence est documentée ;
- sinon produit une image ou infographie originale alignée au design Kiveclair ;
- interdit les logos trompeurs, fausses captures, visages inventés présentés comme réels et images sans droit clair ;
- génère les ratios nécessaires : Instagram/Facebook, LinkedIn et X ;
- ajoute un texte alternatif accessible et la provenance/licence.

Toute image représentant un fait, une personne ou un événement réel doit provenir d’une source authentique, pas d’une génération illustrative ambiguë.

### 2.5 Agent Rédacteur Blog

Il intervient uniquement sur un sujet marqué `long_form_approved` par l’humain.

**Livrable :**

- titre clair et non sensationnaliste ;
- résumé exécutif répondant immédiatement aux questions principales ;
- article structuré H1/H2/H3 ;
- contexte Afrique/RDC sans forcer artificiellement l’angle ;
- explication technique accessible ;
- cas d’usage, limites et risques ;
- sources primaires citées et datées ;
- image principale avec crédit/licence et texte alternatif ;
- méta-titre, méta-description, slug, canonical et Open Graph ;
- données structurées proposées (`Article`, `NewsArticle` ou `Event`) ;
- liens internes et CTA communautaire.

Le Rédacteur Blog lit aussi `BRAND-VOICE.md`, fournit un prompt d’image principale précis et marque
le contenu comme recyclable. Il ne déclenche le recyclage social qu’après approbation et publication
de l’article ; le Social Producer reste responsable des déclinaisons par canal.

### 2.6 Contrôle SEO et GEO

**SEO :** intention de recherche, titre, structure, maillage interne, canonical, métadonnées, performance de l’image et absence de bourrage de mots-clés.

**GEO — optimisation pour moteurs génératifs :**

- réponses factuelles et extractibles dès le début ;
- entités, dates, auteurs et sources explicites ;
- citations et liens primaires ;
- sections questions/réponses seulement si utiles ;
- tableaux/listes pour les comparaisons ;
- limites et incertitudes visibles ;
- contenu original, pas de paraphrase massive d’une source.

Le score SEO/GEO est un avis de qualité, jamais une autorisation de publication.

### 2.7 Agent Planificateur

- vérifie qu’un humain a approuvé texte et visuel ;
- garantit au moins deux créneaux éditoriaux par jour sans publier deux contenus trop proches ;
- évite les collisions avec les événements et annonces importantes ;
- transmet à n8n uniquement les quatre déclinaisons approuvées et versionnées ;
- n8n crée ou planifie les posts via l’API publique du Postiz auto-hébergé ;
- Postiz est l’unique connecteur OAuth et distributeur pour Facebook, Instagram, LinkedIn et X ;
- journalise les IDs Postiz, IDs/URLs externes et correlation IDs via des reçus HMAC ;
- s’arrête complètement si un réseau échoue, plutôt que de multiplier les doublons.

La publication automatique reste désactivée jusqu’au pilote A3 approuvé par HQ. En phase A1/A2,
l’approbation crée un brouillon Postiz (`type=draft`) ; la promotion vers `schedule` est une décision
humaine distincte. Le contrat détaillé est dans
[INTEGRATION-POSTIZ-N8N.md](./INTEGRATION-POSTIZ-N8N.md).

### 2.8 Agent Performance

Analyse chaque jour et consolide chaque semaine :

- portée, impressions, engagement et clics ;
- croissance et rétention d’audience ;
- vues vidéo, complétion et sauvegardes ;
- performance par sujet, pilier, format, heure et réseau ;
- trafic vers le site, inscriptions et conversions attribuables ;
- résultats organiques séparés des campagnes payantes.

Il compare des périodes cohérentes, signale les données manquantes et ne confond pas corrélation et causalité.

### 2.9 Agent Correcteur / Optimiseur

À partir des rapports de performance, il prépare :

- trois observations maximum, basées sur des données suffisantes ;
- tests A/B proposés avec une seule variable principale ;
- nouvelles accroches, formats ou horaires ;
- brouillons améliorés pour les contenus réutilisables ;
- signalement des posts trompeurs, faibles ou incohérents.

Il ne modifie pas rétroactivement un post publié et ne change jamais la stratégie sans validation du Lead Content.

## 3. Pipeline Open Hub

### 3.1 Agent Découverte GitHub

- surveille releases, tendances et dépôts liés aux piliers ;
- privilégie les outils utiles, accessibles, documentés et adaptés à une connectivité/machine modeste ;
- crée une fiche de découverte `pending` avec URL, date, licence apparente et raison de l’intérêt.

### 3.2 Agent Analyse de dépôt

Il traite les dépôts découverts et ceux soumis par la communauté.

**Analyse obligatoire :**

- existence, propriétaire, activité récente et version/release ;
- licence exacte et compatibilité open source ;
- README, installation, exemples et documentation ;
- langages, taille et architecture ;
- dépendances, CI, tests, maintenance et bus factor approximatif ;
- vulnérabilités connues et signaux de code malveillant/télémétrie cachée ;
- permissions, collecte de données et appels réseau ;
- adéquation au pilier et à la réalité Kiveclair ;
- catégorie Hub proposée, tags, niveau technique et prérequis ;
- score de confiance et limites de l’analyse.

**Sandbox obligatoire :** ne jamais exécuter un dépôt soumis directement sur la machine de production. Utiliser une copie éphémère sans secret, réseau limité et quotas.

**Skills disponibles :**

- `github-repo-management` pour GitHub et les métadonnées ;
- `codebase-inspection` pour composition et métriques ;
- `kiveclair-pilier-opensource` pour licence/sécurité ;
- `kiveclair-moderation-workflow` pour la décision assistée.

> La recherche du catalogue Hermes n’a trouvé aucune skill nommée « NVIDIA repository analysis ». L’intégration reste prévue dès que son identifiant ou URL exact est fourni. Elle ne remplacera pas les contrôles de licence, sécurité et sandbox ci-dessus.

### 3.3 Intégration au Hub

1. L’agent produit une fiche et une catégorie `pending`.
2. Le Lead Hub relit l’analyse, corrige la catégorie et choisit `approved` ou `rejected`.
3. Après approbation, un worker déterministe rend la fiche visible sur le site.
4. Une nouvelle release ou un changement de licence déclenche une réévaluation.

L’agent ne doit pas rendre public un dépôt avant validation humaine, même si son score est élevé.

### 3.4 Agent Réponse communauté

Pour un dépôt soumis par un membre :

- récupère l’analyse et la décision humaine ;
- prépare un email personnalisé en français ;
- remercie, résume les points forts et indique clairement les corrections demandées ;
- en cas de rejet, utilise un motif explicite et indique comment resoumettre ;
- n’expose jamais les scores internes de sécurité ni les données d’un autre membre ;
- crée un brouillon email lié à la soumission.

L’envoi exige une validation humaine en phase initiale. Un envoi automatique ne sera permis qu’après preuve anti-doublon et configuration fiable du dossier « Envoyés ».

## 4. Pipeline Events

### 4.1 Agent Veille Events

Cherche quotidiennement :

- sujets de meetup issus de l’actualité IA/open source/Bitcoin/entrepreneuriat ;
- appels à conférences, hackathons, formations et événements partenaires ;
- intervenants potentiels et ressources pédagogiques ;
- opportunités pertinentes pour Goma, la RDC et l’Afrique.

Il remet au Lead Event une shortlist sourcée, datée et classée par pertinence, faisabilité, coût estimatif et délai.

### 4.2 Sélection et préparation

Après sélection humaine, l’Agent Event Planner prépare :

- objectif, public, format, intervenants et déroulé ;
- besoins de lieu, connectivité, électricité, matériel et sécurité ;
- calendrier, inscriptions et capacité ;
- budget estimatif à soumettre à HQ ;
- risques, plan de secours et responsables ;
- fiche événement `pending`.

Le Lead Event valide l’organisation ; HQ reste seul décisionnaire du budget.

### 4.3 Parcours « Devenir speaker »

Ce parcours concerne une personne qui veut **animer une session**, sans nécessairement organiser toute la logistique du meetup.

**Informations demandées :**

- identité, coordonnées et ville ;
- bio courte et langues d’intervention ;
- pilier et domaine d’expertise ;
- titre, résumé et objectifs pédagogiques de la session ;
- public visé, format, durée et disponibilités ;
- expérience précédente et liens vers des interventions/contributions, si disponibles ;
- besoins techniques et consentement aux règles de conduite/captation.

**Workflow :**

1. La candidature entre en `pending` dans une file dédiée.
2. L’Agent Speaker analyse complétude, cohérence, pédagogie, sécurité et adéquation au pilier.
3. Il vérifie uniquement les références publiques fournies et signale ce qui n’est pas vérifiable.
4. Le Lead Event et, si nécessaire, le Lead du pilier relisent la candidature.
5. Ils peuvent demander un plan détaillé, un extrait ou un court entretien.
6. La décision crée soit un profil speaker approuvé, soit une demande de correction, soit un rejet motivé.
7. L’Agent Réponse Events prépare un email ; l’envoi attend la validation humaine.
8. Être speaker approuvé ne confirme pas automatiquement une date : l’affectation à un événement reste une décision distincte.

L’IA ne juge pas la personne sur son diplôme, son accent ou sa notoriété. Elle pré-analyse la qualité du sujet, les preuves disponibles, la capacité pédagogique et le respect des règles.

### 4.4 Parcours « Organiser un meetup dans ma ville »

Ce parcours concerne un porteur local responsable de la coordination du meetup, qu’il soit ou non speaker.

**Informations demandées :**

- identité, coordonnées, pays, province/région et ville ;
- expérience communautaire et équipe locale disponible ;
- besoin local et public visé ;
- pilier, thème, format et fenêtre de dates ;
- estimation du nombre de participants ;
- lieux pressentis et capacité ;
- situation de connectivité, électricité, accessibilité et sécurité ;
- partenaires locaux envisagés ;
- matériel, communication et budget estimatif ;
- engagement à respecter le code de conduite, le reporting et les règles de marque Kiveclair.

**Workflow :**

1. La demande entre en `pending` dans une file distincte des speakers.
2. L’Agent Organisateur local contrôle les champs, géocode la ville et prépare une étude de faisabilité.
3. Les données OpenStreetMap peuvent suggérer des lieux ou distances, mais doivent être confirmées localement par un humain.
4. L’agent prépare checklist, risques, plan de secours, calendrier et budget indicatif.
5. Le Lead Event évalue le porteur, le besoin local et la faisabilité.
6. HQ décide seul de tout montant, financement ou engagement contractuel.
7. Après approbation, le porteur reçoit un kit organisateur, un responsable Kiveclair et des étapes d’onboarding.
8. L’événement officiel reste `pending` jusqu’à confirmation de la date, du lieu, du budget et du speaker.
9. L’Agent Réponse Events prépare les emails de réception, correction, approbation ou rejet motivé.

Un organisateur local ne peut pas approuver sa propre demande, son budget ou son rapport final.

### 4.5 Articulation speaker ↔ organisateur ↔ événement

- une même personne peut candidater aux deux rôles, mais les deux décisions restent séparées ;
- un événement relie un ou plusieurs speakers approuvés à un organisateur local approuvé ;
- aucune candidature approuvée ne crée automatiquement un événement public ;
- le Lead Event confirme l’affectation, puis HQ confirme le budget éventuel ;
- tout changement de speaker, ville, date ou lieu invalide les contenus sociaux non publiés et déclenche une nouvelle vérification.

### 4.6 Contenu événementiel

**Avant :** annonce, rappels, visuels, formulaire et posts adaptés aux quatre réseaux.  
**Pendant :** checklist de captation, citations réelles, photos consenties et notes.  
**Après :** remerciement, chiffres vérifiés, album, short, carrousel, article récap et ressources.

Aucun agent ne doit annoncer une date, un lieu, un intervenant ou un partenaire sans confirmation enregistrée.

### 4.7 Performance Events

- inscriptions, présence réelle et taux de participation ;
- coût par participant et respect du budget ;
- satisfaction et apprentissages ;
- contenus produits et performance par réseau ;
- suites concrètes : projets, adhésions, contributions Hub/Academy.

L’Agent Correcteur propose ensuite les améliorations du prochain événement, sans modifier l’historique.

## 5. Données à ajouter au backend

### Inbox et sélection éditoriale

- `editorial_source` : URL canonique, type, date source, auteur/organisation, hash ;
- `editorial_candidate` : résumé, pilier, scores, risques, formats proposés ;
- `editorial_decision` : sélection/rejet/report, angle, décideur, date ;
- `content_brief` : sujet sélectionné, réseau/article/event/hub, version et responsable.

### Production

- `social_draft` : Facebook/Instagram/LinkedIn/X, texte, média, alt, statut, approbation ;
- `content_asset` : fichier, origine, licence, crédit, ratios, hash ;
- `article_draft` : contenu, sources, SEO/GEO, image, version, approbation ;
- `publication_schedule` : canal, date, état, external ID/URL et erreurs.

### Performance

- `social_metric_snapshot` : post, réseau, date, métriques brutes ;
- `performance_insight` : période, analyse, confiance et recommandation ;
- `optimization_proposal` : hypothèse, variable testée, brouillon et décision humaine.

### Hub et réponses

- `repository_analysis` : commit analysé, licence, métriques, sécurité, catégorie et rapport ;
- `hub_decision` : décideur, catégorie finale, décision et motif ;
- `message_draft` : destinataire lié au membre, sujet, corps, statut et approbateur.

### Events

- `speaker_application` et `speaker_profile` : candidature, expertise, sujets, langues, analyse et décision ;
- `meetup_organizer_application` et `local_organizer_profile` : ville, équipe, faisabilité, onboarding et décision ;
- `event_assignment` : événement, organisateur, speakers, rôle, confirmation et version ;
- `event_opportunity`, `event_brief`, `event_content_plan` et `event_metric_snapshot` ;
- version et idempotence sur tous les objets dérivés.

## 6. Agents Hermes durables

| Agent | Fréquence cible | Sortie | Publication autonome |
|---|---:|---|---|
| Veille IA & Open Source | chaque matin | shortlist humaine | non |
| Social Producer + Visuel | après sélection/polling | 4 brouillons par sujet | non |
| Blog SEO/GEO | après marquage long-form | article + image + métadonnées | non |
| Performance | quotidien + synthèse hebdo | rapport | non applicable |
| Correcteur | après rapport | propositions/tests | non |
| Hub Repo Analyzer | polling + veille quotidienne | analyse `pending` | non |
| Réponse communauté | après décision humaine | email brouillon | non |
| Events Intelligence | quotidien + polling | opportunités/plans/contenus | non |
| Candidatures Speakers | toutes les 30 min | pré-analyse + email brouillon | non |
| Organisateurs locaux | toutes les 30 min | faisabilité + accompagnement | non |

Tous restent en pause tant que les migrations, workers, secrets, permissions, APIs et tests d’idempotence ne sont pas disponibles.

## 7. Dashboard humain

La page **Gouvernance IA** doit ajouter :

- **Inbox du jour** : sélectionner/rejeter/report, choisir post/article/event/Hub ;
- **Calendrier éditorial** : vérifier les deux sujets quotidiens et les quatre canaux ;
- **Studio social** : aperçu par réseau, image, alt, source et validation ;
- **Studio article** : sources, SEO/GEO, image, version et planification ;
- **Hub review** : rapport dépôt, licence, risques, catégorie et réponse email ;
- **Events desk** : onglets séparés Speakers, Organisateurs locaux, Événements, opportunités, briefs, budget à soumettre et contenu avant/après ;
- **Performance** : comparaisons par période, canal, pilier et format ;
- **Optimisation** : propositions d’expériences à accepter ou rejeter ;
- **Agents** : pause, dernière exécution, coûts, erreurs, prompts et permissions.

## 8. Critères de recette

- une source identique n’apparaît qu’une fois malgré plusieurs URLs ou passages ;
- chaque affirmation d’actualité conserve sa source primaire et sa date ;
- seuls les sujets sélectionnés deviennent des brouillons ;
- les quatre réseaux reçoivent des variantes distinctes ;
- deux sujets quotidiens sont planifiables ou remplacés par des evergreen approuvés ;
- aucun article n’est planifié sans sources, image/licence, SEO/GEO et validation ;
- aucun dépôt n’est exécuté hors sandbox ni publié avant revue ;
- aucun email n’est envoyé deux fois ;
- une candidature speaker ne peut pas être confondue avec une demande d’organisation locale ;
- aucun speaker ou organisateur approuvé ne crée automatiquement un événement public ;
- toute suggestion de lieu issue d’une carte est confirmée localement ;
- les métriques sont horodatées et ne sont pas inventées en cas d’API indisponible ;
- le correcteur propose mais ne modifie rien sans validation ;
- tous les agents peuvent être arrêtés immédiatement depuis le dashboard.
