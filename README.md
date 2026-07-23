# Kiveclair Platform

Plateforme Kiveclair — 5 espaces (Academy, Open Hub, Community, Events, Media) sur sous-domaines.
Développement **100% local d'abord** ; déploiement sur **Dokploy** une fois tout terminé.

## Stack
- **Public** : Astro + TypeScript + Tailwind + islands React/Svelte
- **DB** : PostgreSQL auto-hébergé (dans Dokploy en prod, docker-compose en local)
- **ORM** : Drizzle + postgres.js
- **Hébergement** : Dokploy (self-host, Docker)
- **Back-office** : Kiveclair HQ (Next.js) — consomme le même Postgres

## Architecture (sous-domaines)
- `kiveclair.com` → vitrine (apps/vitrine)
- `academy.kiveclair.com` → apps/academy
- `hub.kiveclair.com` → apps/hub
- `community.kiveclair.com` → apps/community
- `events.kiveclair.com` → apps/events
- `media.kiveclair.com` → apps/media

## Démarrage local
```bash
pnpm install
docker compose up -d postgres      # base locale
pnpm --filter @kiveclair/db migrate
pnpm dev                            # tous les espaces en parallèle
```

## Couleurs Kiveclair (design system)
| Rôle | Couleur |
|---|---|
| Jaune Solaire | `#F2BF30` |
| Anthracite | `#2C323D` |
| Navy | `#1B2A41` |
| Teal | `#00AF91` |

Inspiré de btrust.tech (sombre, épuré) mais aux couleurs Kiveclair.

## Gouvernance et automatisations IA

- [Gouvernance IA et gestion d’équipe](docs/GOUVERNANCE-IA-ET-EQUIPE.md)
- [Orchestration Hermes et dashboard](docs/ORCHESTRATION-HERMES-ET-DASHBOARD.md)
- [Frontière d’orchestration n8n, Hermes et Kiveclair](docs/ORCHESTRATION-N8N-HERMES.md)
- [Fabrique éditoriale, Open Hub et Events](docs/FABRIQUE-EDITORIALE-HUB-EVENTS.md)

Les agents Hermes permanents sont enregistrés comme jobs durables. Le schéma, le worker idempotent et les contrôles de gouvernance sont implémentés ; les jobs restent **en pause** jusqu’à la réussite des builds, tests d’intégration et dry-runs individuels.

## Migration de l'ancien Teem

Le schéma Drizzle additif et l'import Supabase/PostgREST sont documentés dans
[`docs/MIGRATION-TEEM-SUPABASE.md`](docs/MIGRATION-TEEM-SUPABASE.md). L'import est
en dry-run par défaut et exige `--apply` pour écrire dans PostgreSQL.

## Licence
MIT
