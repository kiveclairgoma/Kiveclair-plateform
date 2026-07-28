---
name: kiveclair-source-actions
description: Rechercher et exploiter des liens Facebook/X/YouTube pour Kiveclair, puis publier ou intégrer le résultat avec preuve réelle. Utiliser dès qu’un lien social, une opportunité, un outil à ajouter au Hub ou une demande de publication est reçu.
category: kiveclair
---

# Kiveclair — Sources sociales et actions vérifiées

## Principe

Un blocage d’un premier scraper n’est jamais une conclusion. Épuiser les voies autorisées et vérifier la cible officielle avant de demander une capture à Fénelon. Ne jamais transformer une hypothèse en fait ni annoncer une action sans preuve relue.

## Facebook public

1. Résoudre un lien `/share/...` avec `curl -sSL -o /dev/null -w '%{url_effective}' URL`.
2. Ouvrir l’URL canonique avec le navigateur Hermes : les publications publiques sont souvent lisibles sans connexion dans l’arbre d’accessibilité.
3. Extraire texte, date, auteur, liens sortants et média. Utiliser la vision pour une affiche si le texte n’est pas dans le DOM.
4. Ouvrir le site officiel lié et vérifier critères, calendrier, documents et contact. Le post Facebook est une piste, pas la source finale.
5. Ne demander une capture qu’après échec documenté du redirect, navigateur, DOM et vision.

## X/Twitter public

Pour un statut d’ID `ID`, essayer d’abord :

```bash
curl -fsSL "https://api.fxtwitter.com/status/ID"
```

Lire `tweet.text`, `tweet.author`, `tweet.media` et `tweet.created_at`. Conserver le lien X original comme source publique. `xurl` est utile s’il est authentifié, mais son absence ne doit pas bloquer FxTwitter ni le navigateur.

Pour les dépôts cités dans un thread, retrouver chaque URL GitHub officielle, puis vérifier par l’API GitHub : propriétaire, description, licence, étoiles actuelles, dernière activité et contenu réel du dépôt. Ne jamais remplacer la liste demandée par une liste « similaire » sans le dire.

## YouTube

1. Charger d’abord le skill builtin `youtube-content` : il fonctionne sans clé API sur les hôtes non bloqués.
2. Exécuter son helper avec une dépendance éphémère explicite :

```bash
uv run --with youtube-transcript-api python3 SKILL_DIR/scripts/fetch_transcript.py "URL" --text-only --timestamps
```

3. Si YouTube bloque l’IP du VPS, dire précisément « IP datacenter bloquée » et non « skill inutilisable ».
4. Utiliser les skills TranscriptAPI uniquement si `TRANSCRIPT_API_KEY` existe et a été testé. Ne pas prétendre que 12 dossiers installés sont 12 capacités indépendantes : ce sont plusieurs interfaces sur la même API.
5. Pour la recherche simple, le navigateur/web reste un repli. Pour une transcription fiable sur VPS bloqué, configurer une API autorisée ou un proxy résidentiel ; ne pas inventer de transcript.

## Publication Facebook Kiveclair

Avant de dire que l’accès manque, auditer Postiz. L’intégration Facebook Kiveclair est stockée dans la base Postiz ; vérifier `providerIdentifier=facebook`, `internalId=1226693487200471`, `disabled=false`, `refreshNeeded=false`, puis valider le token avec `debug_token` sans jamais l’afficher.

Quand Fénelon dit « à publier », publier directement sur la page Kiveclair. Pour une vidéo ou image tierce, préférer un post avec lien et commentaire original ; ne pas republier le fichier complet sans droits clairs. Après création : relire l’objet Graph et retourner l’ID, l’heure et le permalien. Vérifier les vrais retours à la ligne.

## Open Hub

1. Vérifier exactement les projets demandés et leur licence.
2. Rendre l’ajout persistant : insertion dans la base `outil` ou modification versionnée du seed. Un seed modifié seulement dans une image Docker n’est pas durable.
3. Construire et redéployer le service Hub.
4. Vérifier chaque fiche en production, pas seulement le HTTP 200 de la page d’accueil.
5. Ne pas annoncer `N skills ajoutés` si seuls des scripts non suivis ont été créés.

## Opportunités et concours

Produire un dossier privé qui sépare :

- faits officiels vérifiés ;
- inconnues (prix non publié, voyage, pondération) ;
- éligibilité Kiveclair ;
- projet recommandé et raison ;
- preuves à réunir ;
- démonstration ;
- calendrier interne avec marge ;
- questions à envoyer à l’organisateur.

Une candidature forte présente une solution fonctionnelle unique avec résultats mesurables, pas une juxtaposition de piliers.

## Cron et promesses

- Un cron doit avoir un objectif exécutable, une livraison utile et un chemin existant sur la machine où il tourne.
- Ne jamais laisser un workdir Windows sur un VPS Linux.
- Après changement de modèle global, épingler ou recréer les jobs bloqués par la protection de dérive.
- Vérifier la dernière exécution, son artifact et sa livraison. « Cron créé » ne signifie pas « pipeline fonctionnel ».
- Si la publication demandée est désormais possible et effectuée, supprimer ou corriger le job temporaire afin d’éviter des doublons.

## Contrôle final obligatoire

Avant toute réponse finale : URL source canonique, artifact lisible, action externe relue, service sain, et distinction claire entre fait, recommandation et limite.
