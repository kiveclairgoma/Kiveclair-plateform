# Gouvernance IA et gestion d’équipe — Kiveclair

**Version :** 1.0  
**Périmètre :** Academy, Open Hub, Community, Events, Media et HQ/Admin  
**Principe directeur :** l’IA prépare, classe, traduit et propose ; un humain responsable décide dès qu’une publication, une personne, un budget, une subvention ou la réputation de Kiveclair est en jeu.

---

## 1. Objectifs

1. Donner à chaque responsable un périmètre explicite et mesurable.
2. Garder une validation humaine traçable pour les décisions sensibles.
3. Automatiser les tâches répétitives sans donner à un agent IA un pouvoir budgétaire ou disciplinaire.
4. Éviter les doublons, le spam, les publications accidentelles et les traductions non relues.
5. Centraliser les décisions et journaux dans PostgreSQL, accessibles depuis Kiveclair Admin.

## 2. Instances de décision

### HQ / Administrateur système

- détient la responsabilité finale de l’organisation ;
- crée et retire les accès ;
- valide les budgets, montants accordés, engagements contractuels et exceptions ;
- approuve les politiques de publication, les connecteurs sociaux et les secrets ;
- traite les incidents critiques et les recours ;
- ne délègue jamais à l’IA une décision financière, disciplinaire ou d’accès.

### Leads humains

Chaque Lead décide dans son domaine, dans les limites du budget et de la politique validés par HQ. Il relit les propositions IA, motive les rejets et respecte la séparation des responsabilités : personne ne valide son propre contenu.

### Agents IA orchestrés par Hermes

- **Agent de pré-modération :** contrôle complétude, spam, sécurité, licence et doublons ; il recommande une décision sans approuver ni rejeter définitivement.
- **Agent Social Media :** transforme un sujet, événement ou article sélectionné en brouillons adaptés à Facebook, Instagram, LinkedIn et X ; il ne publie pas directement en phase 1.
- **Agent Traducteur :** produit des brouillons anglais et swahili à partir d’un article français approuvé ; il ne remplace jamais le texte source et ne publie pas sans validation humaine.

## 3. Responsabilités par espace

### Media — Lead Content

**Responsable de :**

- calendrier éditorial, articles, veille IA et captations ;
- vérification des sources, de la voix « Zéro-Gravité » et de l’exactitude ;
- validation des articles, traductions et brouillons sociaux ;
- conservation des liens entre événement, média, article et publication sociale ;
- suivi des délais, corrections et retraits.

**Indicateurs :** délai médian de validation, articles publiés, taux de correction après publication, couverture FR/EN/SW, publications sociales planifiées et envoyées.

### Open Hub — Lead Hub / Tech

**Responsable de :**

- revue des outils et skills soumis ;
- vérification de l’URL, du dépôt, de la licence et de la documentation ;
- test de sécurité et de maintenabilité proportionné au risque ;
- approbation technique ou rejet motivé ;
- animation des contributions open source.

**Indicateurs :** délai de revue, outils approuvés, licences vérifiées, incidents de sécurité, contributions communautaires fusionnées.

### Events — Lead Event

**Responsable de :**

- programmation, lieu, intervenants, logistique et inscriptions ;
- validation des propositions d’événements ;
- validation séparée des candidatures de speakers et des demandes d’organisateurs locaux ;
- affectation des speakers approuvés aux événements et accompagnement des porteurs de ville ;
- proposition de budget à HQ, sans validation finale du montant ;
- déclenchement de la collecte média et du bilan après événement ;
- exactitude des dates, lieux, liens d’inscription et changements de programme.

**Indicateurs :** événements organisés, taux de présence, coût réel/budget, satisfaction, dossiers clôturés avec rapport.

### Community — Community Manager / Lead Community

**Responsable de :**

- accueil, animation et modération des membres ;
- revue des projets communautaires et candidatures ;
- suivi des signalements, conflits et recours ;
- recommandation de soutien ou de subvention à HQ ;
- publication sociale quotidienne en coordination avec Media.

**Indicateurs :** délai de première réponse, file `pending` de plus de 7 jours, signalements résolus, membres actifs, projets suivis.

### Academy — Lead Academy / Responsable pédagogique

**Responsable de :**

- architecture des parcours, modules, leçons et quiz ;
- exactitude pédagogique, accessibilité et adaptation au contexte RDC/Afrique ;
- validation des formateurs et contenus ;
- suivi des progressions, évaluations et certificats ;
- revue humaine des traductions de contenus pédagogiques.

**Indicateurs :** inscriptions, complétion, réussite aux quiz, satisfaction, certificats, taux de contenus à jour.

> **Décision d’organisation :** le rôle « Lead Academy » doit être attribué explicitement. En attendant cette nomination, HQ assume ce périmètre et aucune publication pédagogique nouvelle n’est auto-validée.

## 4. Matrice RACI synthétique

Légende : **R** réalise, **A** décide/rend des comptes, **C** consulté, **I** informé.

| Activité | HQ | Lead concerné | Community Manager | Hermes/IA |
|---|---:|---:|---:|---:|
| Créer/retirer un accès | A/R | I | I | — |
| Valider une contribution non financière | I | A/R | R ou C | C (pré-analyse) |
| Valider un budget ou montant accordé | A/R | C | C | — |
| Recommander un montant | A | R | R selon projet | — |
| Publier un article source | I | A/R (Media) | C | C |
| Créer une traduction brouillon | I | A | C | R |
| Valider une traduction | I | A/R (Media/Academy) | C | — |
| Créer les brouillons Facebook/Instagram/LinkedIn/X | I | A | C | R |
| Planifier/publier sur un réseau | I | A (Media) | R | C après activation |
| Pré-analyser spam/sécurité/licence | I | A | C | R |
| Rejeter définitivement une soumission | I | A/R | R selon périmètre | C |
| Gérer un incident critique | A/R | R | R | C/alerte |

## 5. Workflows de validation

### 5.1 Soumission générale

1. Le membre soumet une ressource.
2. La base crée l’enregistrement avec `statut = pending`.
3. L’agent de pré-modération ajoute une analyse non décisionnelle : complétude, risque, doublon, licence et recommandation.
4. Le Lead du domaine relit le contenu et l’analyse.
5. Le Lead choisit :
   - `approved` : publication autorisée ;
   - `rejected` : motif obligatoire, communiqué avec respect ;
   - demande de correction : conserver `pending` avec commentaire et échéance.
6. La décision est journalisée avec décideur, date et motif.
7. Toute file `pending` âgée de plus de 7 jours déclenche une alerte.

### 5.2 Projet communautaire et subvention

1. Soumission → `projet_communaute.statut = pending`.
2. Pré-modération IA : spam, champs requis, cohérence avec un pilier, risques et doublons.
3. Lead Community : évaluation de l’impact, faisabilité et capacité du porteur.
4. Lead Community recommande un type de soutien et, si nécessaire, un montant.
5. **HQ valide seul le montant final** et l’engagement budgétaire.
6. Après décision : statut, montant, décideurs et justification sont journalisés.
7. Le projet approuvé passe au suivi ; le rapport final est obligatoire selon la convention.

> Le statut `approved` ne doit jamais suffire, à lui seul, à prouver qu’une dépense est autorisée. La validation financière HQ doit être un acte séparé et auditable.

### 5.3 Événement

1. La plateforme distingue trois objets : candidature **speaker**, demande **organisateur local**, puis événement officiel.
2. Chaque candidature entre dans sa propre file `pending` et reçoit une pré-analyse IA non décisionnelle.
3. Le Lead Event valide séparément le speaker et l’organisateur ; l’approbation de l’un n’implique pas celle de l’autre.
4. Le Lead Event affecte ensuite un ou plusieurs speakers et un organisateur à un projet d’événement.
5. Il valide contenu, date provisoire, lieu, capacité, sécurité et besoins.
6. HQ valide seul le budget et tout engagement financier.
7. L’événement officiel est créé ou passe à `approved` seulement après ces confirmations.
8. Le passage effectif à `approved` crée des **brouillons distincts** Facebook, Instagram, LinkedIn et X de façon idempotente.
9. Lead Content ou Community Manager relit, planifie puis publie.
10. Tout changement de speaker, organisateur, ville, date ou lieu invalide les brouillons non envoyés et impose une nouvelle validation.

### 5.4 Article et traduction

1. Article français → `pending`.
2. Lead Content vérifie sources, droits, voix et exactitude.
3. Après `approved`, l’Agent Traducteur crée deux variantes brouillons : `en` et `sw`.
4. Les variantes conservent un lien immuable vers l’article source et sa version.
5. Un relecteur humain valide chaque langue ; en swahili, la relecture par une personne compétente est obligatoire.
6. Une modification substantielle du français marque les traductions existantes `outdated`.
7. Seules les variantes validées deviennent publiques.

### 5.5 Outil open source

1. Outil → `pending`.
2. Pré-modération : URL, licence explicite, champs requis, doublon et signaux de risque.
3. Lead Hub vérifie dépôt, README, licence et comportement annoncé.
4. Si le niveau de risque le justifie, exécution uniquement en environnement isolé.
5. `approved` ou `rejected` avec motif obligatoire.

## 6. Niveaux d’autonomie IA

| Niveau | Autorisé | État initial |
|---|---|---|
| A0 — Observer | lire les enregistrements nécessaires et produire une alerte | actif après accès DB lecture seule |
| A1 — Proposer | écrire analyses, traductions et brouillons | cible de la phase 1 |
| A2 — Planifier | fixer une date de publication après validation humaine | désactivé par défaut |
| A3 — Publier | envoyer vers un réseau externe | interdit tant que pilote, rollback et approbation HQ ne sont pas validés |
| A4 — Décider | approuver/rejeter, attribuer rôle ou argent | interdit à l’IA |

## 7. Contrôles obligatoires

- compte DB dédié par automatisation, avec privilèges minimaux ;
- secrets dans le gestionnaire de secrets, jamais dans les prompts, logs ou tables ;
- idempotence par couple `(source_type, source_id, source_version, langue/reseau)` ;
- journal append-only pour chaque lecture sensible, écriture, erreur et validation ;
- aucun contenu `pending` ou `rejected` exposé publiquement ;
- aucune publication externe lors d’un échec partiel ;
- seuil de confiance : les faibles confiances sont routées vers un humain ;
- bouton d’arrêt global par agent ;
- revue mensuelle des accès et trimestrielle des prompts/skills ;
- conservation minimale des données personnelles et interdiction de copier des candidatures complètes dans les sorties du modèle.

## 8. Escalade et délais de service

| Situation | Délai cible | Escalade |
|---|---:|---|
| Soumission normale | première réponse ≤ 3 jours | Lead du domaine |
| `pending` > 7 jours | immédiate | HQ + Lead |
| Spam évident | ≤ 24 h | Community Manager |
| Risque sécurité, haine, fraude | immédiate | HQ ; aucune auto-publication |
| Erreur de traduction sensible | retrait immédiat | Lead Content/Academy |
| Publication sociale incorrecte | pause agent + correction | Lead Content puis HQ si impact majeur |
| Incident financier ou accès | immédiat | HQ uniquement |

## 9. Réunion et cadence

- **Hebdomadaire (30 min) :** files en attente, événements à venir, calendrier éditorial et incidents IA.
- **Mensuelle (60 min) :** KPIs par espace, charge des Leads, qualité des traductions et performance sociale.
- **Trimestrielle :** rôles et accès, coûts IA, biais/erreurs, prompts/skills, continuité d’activité.

## 10. Conditions de mise en production

Une automatisation ne passe d’A1 à A2/A3 qu’après :

1. schéma de données compatible et migration Drizzle revue ;
2. tests sur environnement local avec données fictives ;
3. preuve d’idempotence et de reprise sur erreur ;
4. permissions DB minimales ;
5. tableau de bord et arrêt d’urgence fonctionnels ;
6. validation écrite de HQ et du Lead métier ;
7. pilote d’au moins deux semaines sans publication autonome.
