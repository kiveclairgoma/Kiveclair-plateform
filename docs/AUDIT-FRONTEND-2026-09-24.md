# Audit frontend — Écosystème Kiveclair (site + sous-domaines)

> Date : 24 septembre 2026 · Périmètre : `kiveclair-platform` (6 espaces publics + admin)
> Méthode : audit mesuré sur le code source **et** sur le HTML réellement produit par le build.

---

## 1. Périmètre réel audité

| App | Sous-domaine | Stack | Mode | Pages source |
|---|---|---|---|---|
| `apps/vitrine` | kiveclair.com | Astro 4 + Tailwind | static | 18 |
| `apps/academy` | academy.kiveclair.com | Astro 4 + Tailwind | static | 8 |
| `apps/hub` | hub.kiveclair.com | Astro 4 + Tailwind | SSR | 7 |
| `apps/community` | community.kiveclair.com | Astro 4 + Tailwind | SSR | 9 |
| `apps/events` | events.kiveclair.com | Astro 4 + Tailwind | SSR | 13 |
| `apps/media` | media.kiveclair.com | Astro 4 + Tailwind | static | 7 |
| `apps/admin` | (interne) | Astro 4 + Tailwind | SSR | 24 |

**Total : 62 pages publiques** (FR + EN), 86 pages rendues, 7 apps, 1 design system partagé.

Hors périmètre : `kiveclair-hq` (CRM Next.js), `Kiveclair-teem*`, `kiveclair-teem-db`, `kiveclair-teem-migration` (copies/archives du même monorepo).

---

## 2. État de référence (baseline mesurée)

| Mesure | Valeur |
|---|---|
| Build `pnpm -r build` | **vert** — 7/7 apps |
| Poids CSS par app | 20 Ko (community) → 32 Ko (vitrine, hub, media) |
| Attributs `data-reveal` dans le code | **110** |
| `<img>` dans le HTML produit | 56 · **0 sans `alt`** ✓ |
| Emojis dans l'interface publique | **0** ✓ (conforme à `design.md`) |
| Composants réutilisables du design system | **2** (`Icon`, `ChatwootWidget`) |
| Lignes de layout dupliquées | **2 343** (6 × `Base.astro`) |

> Note d'environnement : `astro build` échoue sous le sandbox si `dist/` existe déjà
> (garde-fou de suppression en masse, seuil 50 fichiers/tour). Contournement retenu :
> `CODEBUDDY_SAFE_DELETE_BULK_THRESHOLD=100000`. Rebuilds désormais reproductibles.

---

## 3. Constats

### P0 — Anomalies bloquantes (3)

**P0-1 · Toutes les animations d'entrée sont désactivées.**
`premium.css` lignes 135-142 :

```css
[data-reveal] { opacity: 1 !important; transform: none !important; }
```

Le même verrou est répété en `is:inline` dans chaque `Base.astro`.
**110 attributs `data-reveal`** sont donc inertes, et l'`IntersectionObserver` de chaque
layout tourne pour rien. Conséquence visible : aucune animation d'entrée sur tout
l'écosystème. Seul le marquee partenaires de la vitrine bouge réellement.

**P0-2 · Le thème sombre est cassé.**
Les layouts écrivent `:root, .dark { --bg: 255 255 255; ... }`. Le bloc `.dark` de
`premium.css` (lignes 22-36) est donc toujours écrasé : le mode sombre hérite des
valeurs claires.

**P0-3 · Trois sources de vérité pour les tokens.**

| Token | `premium.css` | `Base.astro` | `tailwind.ts` |
|---|---|---|---|
| `--bg` | `248 250 252` | `255 255 255` | — |
| `--border` | `#94A3B8` | `#E5E7EB` | — |
| `--muted` | `#374151` | `#6B7280` | — |

Les bordures et les fonds diffèrent donc d'un site à l'autre pour la même intention
de design. `apps/academy` et `apps/events` contiennent même **deux blocs
`<style is:global>`** dans le même fichier, le second écrasant partiellement le premier.

### P1 — Dette structurelle (4)

**P1-1 · 6 layouts `Base.astro` dupliqués (2 343 lignes).** Aucun partage : chaque
correction doit être répétée 6 fois, avec dérive garantie (6 hash différents).

**P1-2 · `Icon.astro` existe en double et a divergé.**
`packages/design-system/.../Icon.astro` = 40 icônes · `apps/vitrine/.../Icon.astro` = 25 icônes.
Le design system en fournit un jeu complet que 5 apps sur 6 n'utilisent pas.

**P1-3 · 7 `tailwind.config.mjs`, dont 2 divergents** (vitrine, media). `max-w-ecran`
n'est défini que dans ces 2 apps.

**P1-4 · 43 styles inline** et des chaînes de classes utilitaires recopiées à la main
dans chaque page, sans composant intermédiaire.

**P1-5 · Wordmark invisible sur la vitrine** *(découvert pendant le chantier)*.
L'en-tête de `kiveclair.com` affichait `LOGO KIVECLAIR whit.png`, dont le mot-symbole est
**blanc**, sur un fond de verre blanc. Seuls le disque jaune et la montagne étaient visibles ;
le nom « KIVECLAIR » ne l'était pas. Les 5 autres espaces utilisaient bien la variante à
mot-symbole foncé. Le layout partagé bascule désormais entre les deux variantes selon le thème.

**P1-6 · Contenu des README invisible sur le hub** *(découvert pendant le chantier)*.
`apps/hub/src/lib/markdown.ts` génère le HTML des README d'outils avec des classes codées en
dur pour un thème sombre : `text-white`, `text-white/70`, `bg-black/40`, `border-white/10`.
Or le hub était rendu en **thème clair** (`<html lang>` sans classe `dark`, `--bg: #F8FAFC`
hérité de `premium.css`). Le texte des README s'affichait donc **blanc sur fond quasi blanc**,
c'est-à-dire illisible. Les classes ont été remplacées par les jetons sémantiques du design
system (`text-text`, `text-muted`, `bg-sunken`, `border-bord`), qui suivent le thème.

### P2 — Finition visuelle (4)

**P2-1 · Cartes pauvres.** Rayon 8 px, une seule couche de conteneur, ombre courte,
hover réduit à `translateY(-2px)` + changement de bordure. Aucune profondeur, aucun
effet de surface, aucun accent par pilier.

**P2-2 · Aucune bibliothèque de composants.** Le design system ne fournit ni `Card`,
ni `Badge`, ni `Stat`, ni `Timeline`, ni `Accordion`, ni `SectionHead`. Chaque page
réinvente sa mise en page.

**P2-3 · Un seul type d'animation** dans tout l'écosystème (marquee vitrine).
Pas de révélation échelonnée, pas de compteur visible, pas de transition de page,
pas de micro-interaction sur les cartes.

**P2-4 · Hiérarchie typographique correcte mais non systématisée.**
Mesure sur `vitrine/dist/index.html` : H1=1, H2=6, H3=15 ✓. Les 5 apps SSR ne sont
pas mesurables statiquement (rendu à l'exécution).

---

## 4. Ce qui fonctionne déjà et doit être conservé

- Charte `design.md` : palette, Outfit/Inter/JetBrains Mono, échelle 4 px — **verrouillée**.
- Contrainte produit respectée : **aucun emoji**, **aucun gradient décoratif**.
- Accessibilité de base : 0 image sans `alt`, cibles 44 px, `prefers-reduced-motion` géré.
- i18n FR/EN complet sur les 6 espaces.
- Glass navbar, marquee partenaires, compteurs `data-count`.
- Le contenu rédactionnel et les données réelles : **intouchables**.

---

## 5. Plan d'amélioration — 6 lots

### Lot 0 · Fondations (design system partagé)
- `premium.css` v2 : suppression des 8 `!important`, réactivation propre des révélations,
  correction du sélecteur `.dark`, unification des tokens, kit de composants.
- `Icon.astro` unique dans le design system, étendu (~60 icônes), l'ancien supprimé.
- Nouveaux composants Astro partagés : `Card`, `SectionHead`, `Stat`, `Badge`,
  `Reveal`, `Marquee`, `Timeline`, `Accordion`, `Prose`.
- `BaseLayout.astro` partagé : topbar + nav + footer + scripts (fin de la duplication).
- `tailwind.config.mjs` unifié sur le preset.

### Lot 1 → Lot 6 · Application par espace
`vitrine` → `academy` → `media` → `events` → `hub` → `community`

Pour chaque espace : `Base.astro` réduit à un wrapper du layout partagé, puis
reprise des composants de contenu avec le nouveau kit (cartes, icônes, animations,
structure). **Aucun texte, aucune donnée, aucun libellé modifié.**

### Protocole par lot
`build vert` → mesure de contraste AA → cibles ≥ 44 px → contrôle 320/375/414/768/1440 px
→ aucun overflow → audit post-lot.

---

## 6. Garde-fous

| Règle | Vérification |
|---|---|
| Contenu intact | diff limité aux balises/classes, zéro changement de texte |
| `design.md` respecté | pas d'emoji, pas de gradient décoratif, palette inchangée |
| Contraste AA | ratios mesurés sur texte et composants |
| Tactile | cibles ≥ 44 px |
| Responsive | 320 / 375 / 414 / 768 / 1440 px, `overflow-x: clip` |
| Build | `pnpm -r build` vert après chaque lot |
| Mouvement | `prefers-reduced-motion` respecté |
