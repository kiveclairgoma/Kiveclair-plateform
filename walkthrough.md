# Walkthrough — Refonte frontend ultime Kiveclair

## Périmètre

La refonte couvre les applications Astro suivantes : `vitrine`, `academy`, `events`, `media`, `hub`, `community` et `admin`.

## Direction artistique commune

- Système visuel documenté dans `design.md` et tokens portables dans `tokens.css`.
- Palette Kiveclair conservée : jaune `#F2BF30`, teal `#00AF91`, surfaces ardoise et encre anthracite.
- Outfit reste la police de titre ; Inter reste la police de lecture et d’interface.
- Hiérarchie éditoriale plus sobre : titres romains, accents limités, bordures fines et ombres courtes.
- Cartes uniformisées par `.card-premium`, avec une élévation de deux pixels uniquement sur les pointeurs fins.
- Transitions ciblées ; suppression des animations génériques et respect de `prefers-reduced-motion`.

## Suppression des emojis et clichés IA

- Purge Unicode sur toutes les sources applicatives `.astro`, `.ts`, `.tsx`, `.js` et `.css` des sept applications.
- Contrôle statique final : aucun caractère emoji ou pictogramme Unicode dans les sources UI et les notifications applicatives.
- Navigation Admin et composants éditoriaux Media migrés vers le composant SVG Lucide partagé `Icon.astro`.
- Badges Community migrés d’un champ `emoji` vers un identifiant d’icône SVG.
- Badges Academy conservés comme libellés textuels sobres, sans médailles Unicode.
- Formulation « Plongez dans… » remplacée par une description pédagogique directe et factuelle.
- Suppression d’une métrique newsletter non sourcée ; la promesse indique désormais simplement la fréquence et les thèmes.

## Responsive mobile-first

Le socle partagé applique désormais :

- `overflow-x: clip` sur `html` et `body` ;
- `min-width: 0` sur les conteneurs structurants ;
- médias bornés à la largeur disponible ;
- titres avec rupture sûre des mots longs ;
- zones tactiles minimales de 44 px ;
- boutons et liens de navigation sur une ligne ;
- grilles contenant des médias avec colonnes bornées ;
- scroll horizontal fluide et contenu pour les tableaux ;
- chiffres tabulaires dans les tableaux de données ;
- prise en compte des zones sûres iOS dans l’Admin.

## Admin mobile

- Sidebar desktop conservée et navigation mobile clarifiée par des icônes SVG cohérentes.
- Barre inférieure portée à quatre zones tactiles de 48 px minimum.
- Tiroir mobile conservé, avec grille à deux colonnes puis une colonne sous 420 px.
- Hauteur du tiroir basée sur `dvh`, défilement interne et arrière-plan modal.
- Contenu principal protégé contre les débordements.
- Tous les tableaux historiques deviennent défilables horizontalement sans modifier les routes ni les requêtes.
- Actions de suppression rendues textuelles et accessibles lorsque la purge des pictogrammes aurait laissé un bouton vide.

## Media — expérience éditoriale

- Grille éditoriale et carte à la une harmonisées avec les cartes premium partagées.
- Icônes SVG pour le journal, la veille, la contribution et les quatre piliers.
- Corps d’article limité à `70ch` avec `line-height: 1.7`.
- Lettrine appliquée uniquement au premier paragraphe, pas à chaque paragraphe.
- Citations Markdown commençant par `>` rendues comme exergues typographiques avec règles horizontales.
- Métadonnées d’article maintenues : pilier, date, temps de lecture et auteur.
- Biographie d’auteur et carte de contribution conservées dans un rythme plus lisible.
- CTA tactiles, cartes image et navigation de partage adaptés aux écrans étroits.

## Footers

- Les six espaces publics utilisent désormais la classe partagée `.ecosystem-footer`.
- Fond encre sombre, texte clair, séparateurs discrets et accent jaune limité aux interactions.
- Colonnes d’écosystème, organisation et ressources conservées.
- Sélecteur de langue ajouté dans la ligne de mentions de chaque footer.
- Footer Vitrine aligné sur le même traitement visuel.

## Accessibilité et robustesse

- Focus visible jaune conservé sur liens, boutons et champs.
- Réduction de mouvement centralisée.
- Icônes décoratives marquées comme non vocalisées ; boutons fonctionnels gardent leurs libellés ou `aria-label`.
- Les sept layouts ne contiennent plus qu'un seul document HTML, un seul `body` et un seul `main`; les fermetures prématurées et les structures dupliquées ont été supprimées.
- Le double header Community, à l'origine du contenu comprimé et du footer latéral, a été retiré.
- Le second `main` et le second footer du Hub ont été supprimés.
- Le hero Events ne contient plus de fermeture excédentaire et son calendrier mobile utilise une grille compacte sans fausses commandes.
- Le tiroir Admin expose désormais son état, son rôle modal, son titre accessible, une fermeture par Échap et la restauration du focus.
- Le faux formulaire Newsletter Media a été remplacé par une demande d'inscription explicite, sans prétendre enregistrer une adresse.
- Aucun changement de logique d’authentification, de base de données, de publication, de Chatwoot ou d’agent Hermes.
- Les modifications préexistantes du dépôt ont été préservées.

## Validation

- `pnpm run build` : réussi pour l’ensemble du monorepo.
- `pnpm run test` : exécuté après la refonte ; résultat consigné dans le rapport final de session.
- Contrôle Unicode des sources : zéro emoji détecté.
- `git diff --check` : les espaces finaux historiques ou issus du nettoyage sont identifiés puis normalisés avant livraison.
