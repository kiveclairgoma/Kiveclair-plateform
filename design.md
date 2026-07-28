# Design — Kiveclair Platform

Système visuel verrouillé pour les applications Kiveclair. Toute interface conserve la même palette, la même typographie et la même voix de composants.

## Genre

Éditorial moderne, précis et ancré dans les usages en RDC. Aucun emoji décoratif, aucune formule promotionnelle vague.

## Familles de macrostructures

- Espaces publics et pages marketing : Marquee Hero sobre, composition asymétrique, contenu prioritaire.
- Administration : Workbench dense, navigation persistante sur grand écran et tiroir mobile.
- Articles et contenus longs : Long Document, mesure de 65 à 75 caractères, rythme vertical généreux.

## Palette

- Papier : `#F8FAFC`
- Surface : `#FFFFFF`
- Encre : `#111827`
- Texte secondaire : `#374151`
- Règle : `#CBD5E1`
- Accent principal : `#F2BF30`
- Accent secondaire : `#00AF91`
- Fond de colophon : `#111827`

## Typographie

- Titres : Outfit, 600 à 800, romain.
- Corps : Inter, 400 à 600.
- Code et données : JetBrains Mono lorsque nécessaire.
- Corps d’article : `line-height: 1.7`, largeur maximale `70ch`.

## Espacement

Échelle fondée sur 4 px. Les conteneurs utilisent un padding fluide et les grilles contenant des images emploient `minmax(0, 1fr)`.

## Composants

- Boutons : hauteur tactile minimale 44 px, libellé sur une ligne, rayon 8 px.
- Cartes : une seule couche de conteneur, bordure fine, ombre courte, élévation de 2 px sur pointeur fin.
- Navigation mobile : disclosure ou tiroir, focus piégé par le navigateur, fermeture par Échap et clic sur l’arrière-plan.
- Tableaux : wrapper horizontal avec inertie tactile, en-tête lisible et chiffres tabulaires.
- Footer : colophon sombre partagé, colonnes d’écosystème, mentions et langue.

## Responsive

Contrôles obligatoires à 320, 375, 414 et 768 px. `overflow-x: clip` sur la racine, titres cassables, médias bornés, zones tactiles de 44 px minimum, aucune action principale sur deux lignes.

## Motion

Transitions sur `transform`, `opacity`, `background-color`, `border-color` et `color` uniquement. Aucun rebond. Respect de `prefers-reduced-motion`.

## Voix

Directe, concrète et professionnelle. Les messages expliquent ce que l’utilisateur peut lire, apprendre, proposer ou gérer. Les promesses vagues et le jargon de rupture technologique sont exclus.
