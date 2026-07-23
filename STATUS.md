# État de la plateforme Kiveclair — développement local

> Stack : Astro + pnpm workspace + Drizzle/Postgres. Hébergement prévu : Dokploy (plus tard).
> Tout est développé et testé EN LOCAL. **Aucun déploiement** (on reste local jusqu'à satisfaction).

## Build global (vérifié — `pnpm -r build`)
| App | Sous-domaine | Pages | Mode |
|---|---|---|---|
| vitrine | kiveclair.com | 10 (5 FR + 5 EN) | static |
| academy | academy.kiveclair.com | 16 (8+8) | static |
| hub | hub.kiveclair.com | 22 (11+11) | **server (SSR)** |
| community | community.kiveclair.com | — (SSR) | **server (SSR)** |
| events | events.kiveclair.com | 22 (11+11) | **server (SSR)** |
| media | media.kiveclair.com | 12 (6+6) | static |

Total : 92 pages (46 FR + 46 EN) — i18n complet. Les 3 espaces interactifs (community, hub, events)
sont en SSR pour servir les routes API d'auth et de soumission de contributions.

## Auth maison (membre communauté) — `packages/auth`
- Hash **bcryptjs** (pur JS, buildable en SSR — argon2 natif écarté).
- Cookie de session httpOnly `kv_session` ; tables `account` + `session` dans le Postgres commun.
- Helper : `registerMemberAccount`, `verifyMemberCredentials`, `createSession`, `getSessionMembreId`, `destroySession`.

## Soumission de contributions (bout-en-bout, modération dans HQ)
| Espace | Route API | Table DB (statut `pending`) |
|---|---|---|
| community | `/api/register`, `/api/login`, `/api/logout`, `/api/partenaire` | `membre`, `partenaire` |
| hub | `/api/outil` | `outil` |
| events | `/api/proposition-evenement`, `/api/projet` | `candidature_evt`, `projet_communaute` |

- Forms câblés (fetch POST) sur chaque espace, FR + EN.
- `candidature_evt.membreId` et `projet_communaute.membreId` rendus **nullable** (soumission publique sans login).
- Flux : membre contribue → `pending` → modéré dans HQ (`/moderation/*`) → `approved` → affiché.

## Branchement HQ (Modèle M3 — audit dans `refonte-site/AUDIT_CRM_MODELE.md`)
- HQ (Next.js/Supabase, Vercel, PROD) **non modifié** : reste maître de son équipe.
- Pages `app/moderation` + `app/moderation/[kind]` lisant/écrivant le Postgres de la plateforme
  via `lib/platformDb.ts` (connexion **optionnelle** `PLATFORM_DATABASE_URL`).
- Typecheck HQ passé → CRM déployé intact.

## Bugs résolus (Astro SSR)
1. `and is not defined` au build → `drizzle-orm` + `postgres` dans `vite.ssr.noExternal`.
2. `@node-rs/argon2` (natif) non bundleable → remplacé par `bcryptjs`.
3. Middleware : imports Drizzle **lazy** (`await import`) dans `onRequest`.
4. `drizzle-orm`/`postgres` doivent être deps **directes** de l'app SSR sinon Rollup ne résout pas
   l'import dynamique du middleware.

## À faire / bloqueurs
- [ ] **Test runtime bout-en-bout** : nécessite Docker (Postgres local). Docker daemon
      INDISPONIBLE sur cette machine → test différé. Le code compile et le serveur SSR se construit.
- [ ] Alimentation DB avec contenu réel (photos meetups, parcours, outils, articles).
- [ ] Déploiement Dokploy : reporté (« quand on sera satisfait »).

## Commandes locales
- Build : `pnpm -r build`
- Dev (SSR) : `pnpm --filter @kiveclair/<app> dev` (community:4326, hub:4325, events:4325)
- Postgres : `docker compose up -d postgres` (si Docker dispo)
