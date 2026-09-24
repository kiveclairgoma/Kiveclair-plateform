# Design — Kiveclair Platform

Système visuel verrouillé pour les applications Kiveclair. Toute interface conserve la même palette, la même typographie et la même voix de composants.

> **v2 — 24 septembre 2026.** Ce document est la spécification de référence du design system
> `packages/design-system`. Les évolutions v2 sont signalées par « **v2** ». Le contenu
> pédagogique et rédactionnel n'est jamais concerné par ces règles : elles portent sur la
> forme uniquement.

## Genre

Éditorial moderne, précis et ancré dans les usages en RDC. Aucun emoji décoratif, aucune formule promotionnelle vague.

## Familles de macrostructures

- Espaces publics et pages marketing : Marquee Hero sobre, composition asymétrique, contenu prioritaire.
- Administration : Workbench dense, navigation persistante sur grand écran et tiroir mobile.
- Articles et contenus longs : Long Document, mesure de 65 à 75 caractères, rythme vertical généreux.

## Palette

Source de vérité : `packages/design-system/styles/premium.css` (bloc `:root`, puis `.dark`).

| Rôle | Valeur | Variable |
|---|---|---|
| Papier | `#F8FAFC` | `--bg` |
| Surface | `#FFFFFF` | `--surface` |
| Carte | `#FFFFFF` | `--card` |
| Puits | `#F1F5F9` | `--sunken` |
| Encre | `#111827` | `--text` |
| Texte secondaire | `#374151` | `--muted` |
| Filet | `#CBD5E1` | `--border` |
| Bordure de carte | `#94A3B8` | `--border-strong` |
| Contrôle focusable | `#64748B` | `--border-interactive` |
| Accent principal | `#F2BF30` | `--yellow` |
| Accent secondaire | `#00AF91` | `--teal` |
| Texte sur accent | `#654300` | `--accent-text` |
| Fond de colophon | `#111827` | `--ink` |

**v2 — trois niveaux de bordure.** L'ancienne valeur unique (`#94A3B8`) servait à la fois de
filet et de bordure de contrôle, ce qui rendait les champs de saisie insuffisamment
perceptibles. Trois rôles distincts existent désormais, dont `--border-interactive` qui
atteint 4.76:1 sur blanc, conforme AA pour les composants d'interface.

**v2 — accents par pilier.** `.k-accent--bitcoin`, `.k-accent--ia`, `.k-accent--opensource`,
`.k-accent--entrepreneuriat`, `.k-accent--neutral` posent `--k-accent` sur une
sous-arborescence. Les tuiles d'icône, filets de carte, badges et affordances en héritent
automatiquement. Chaque accent dispose d'une variante de texte lisible (≥ 7:1 sur blanc).

**v2 — thème sombre.** Le bloc `.dark` est un sélecteur indépendant. L'ancien
`:root, .dark` faisait hériter au thème sombre les valeurs claires, ce qui le rendait
inopérant.

## Typographie

- Titres : Outfit, 600 à 800, romain, `letter-spacing: -0.02em`, `text-wrap: balance`.
- Corps : Inter, 400 à 600, `text-wrap: pretty`.
- Code et données : JetBrains Mono lorsque nécessaire.
- Corps d'article : `line-height: 1.7`, largeur maximale `70ch` (classe `.k-prose`).

## Espacement

Échelle fondée sur 4 px. Les conteneurs utilisent un padding fluide et les grilles contenant des images emploient `minmax(0, 1fr)`.

**v2 — rythme et grilles normalisés.** `.k-container` (80 rem), `.k-section`
(`clamp(3.5rem, 7vw, 6.5rem)`), `.k-grid--2/3/4/5` en `auto-fit` + `minmax(min(100%, …))` :
les grilles se replient d'elles-mêmes sans point de rupture explicite.

## Composants

- Boutons : hauteur tactile minimale 44 px, libellé sur une ligne, rayon 8 px.
- Cartes : **v2** — une seule couche de conteneur, bordure fine, ombre courte. La profondeur
  au survol est produite par une pseudo-couche dont seule l'**opacité** varie, et l'élévation
  par `translateY(-4px)`. Les transitions restent donc limitées aux propriétés autorisées.
  Variantes : `.k-card--interactive` (toute la surface cliquable), `.k-card--accent` (filet de
  3 px en haut), sous-éléments `.k-card__media`, `__icon`, `__title`, `__text`, `__meta`, `__more`.
- Tuiles d'icône : `.k-card__icon`, 3.25 rem, rayon 12 px, fond teinté par l'accent.
- Badges et pastilles : `.k-badge` (+ `--accent`, `--solid`, `--ink`), `.k-pill`.
- Entêtes de section : `.k-eyebrow` (sur-titre à filet), `.k-section-head`, `.k-section-title`,
  `.k-section-lead`.
- Chiffres clés : `.k-stat` (+ `__icon`, `__value`, `__label`), animables via `data-count`.
- Parcours numéroté : `.k-timeline` + `.k-step` (+ `__marker`, `__title`, `__text`).
- Listes dépliables : `.k-accordion` (+ `__trigger`, `__panel`), `aria-expanded` géré.
- Bandeau défilant : `.k-marquee` (+ `__track`, `__item`), pause au survol.
- Bandes de fond : `.k-band--paper`, `--surface`, `--sunken`, `--ink`. La bande `ink` inverse
  automatiquement les couleurs des cartes qu'elle contient.
- Navigation mobile : disclosure ou tiroir, focus piégé par le navigateur, fermeture par Échap et clic sur l'arrière-plan.
- Tableaux : wrapper horizontal avec inertie tactile, en-tête lisible et chiffres tabulaires.
- Footer : colophon sombre partagé, colonnes d'écosystème, mentions et langue.

## Responsive

Contrôles obligatoires à 320, 375, 414 et 768 px. `overflow-x: clip` sur la racine, titres cassables, médias bornés, zones tactiles de 44 px minimum, aucune action principale sur deux lignes.

## Motion

Transitions sur `transform`, `opacity`, `background-color`, `border-color` et `color` uniquement. Aucun rebond. Respect de `prefers-reduced-motion`.

**v2 — les révélations au défilement fonctionnent.** Elles étaient neutralisées par
`[data-reveal] { opacity: 1 !important }`. Le contrat est désormais : `[data-reveal]` part de
`opacity: 0` + `translateY(22px)`, la classe `.is-visible` (posée par `IntersectionObserver`)
le rétablit. Variantes : `data-reveal="fade" | "left" | "right" | "scale"`. Décalage
échelonné via `style="--reveal-delay:120ms"`. Sans JavaScript, la classe `.no-js` sur `<html>`
maintient tout visible : aucun contenu n'est jamais masqué.

**v2 — aucun `!important` de neutralisation.** Les seuls `!important` restants sont ceux du
bloc `prefers-reduced-motion`, qui est un impératif d'accessibilité.

## Voix

Directe, concrète et professionnelle. Les messages expliquent ce que l'utilisateur peut lire, apprendre, proposer ou gérer. Les promesses vagues et le jargon de rupture technologique sont exclus.

---

## Implémentation

| Chemin | Rôle |
|---|---|
| `packages/design-system/styles/premium.css` | Tokens et kit de composants |
| `packages/design-system/styles/layout.css` | En-tête, barre haute, pied de page |
| `packages/design-system/src/components/` | `Icon`, `Card`, `Section`, `SectionHead`, `Stat`, `Badge`, `Marquee`, `Steps`, `Accordion` |
| `packages/design-system/src/layouts/BaseLayout.astro` | Coque unique des 6 espaces |
| `packages/design-system/src/tailwind.ts` | Preset Tailwind partagé |

**Contrainte Tailwind.** `packages/design-system/src` doit figurer dans le `content` de chaque
app, sinon les classes utilitaires des composants partagés ne sont pas générées.
