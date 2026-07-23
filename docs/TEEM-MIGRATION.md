# Migration Teem vers Admin Astro SSR

## Périmètre

Les vues historiques Teem sont réécrites sous `apps/admin` : agenda, tâches, idées/commentaires, documents, équipe/CRM/invitations/coffre, finances, profil et rapports. Le login, `@kiveclair/auth`, les routes HMAC n8n/Postiz et le centre des 12 agents restent les implémentations existantes.

## Dépendance de schéma

Cette branche UI ne modifie pas `packages/db` ni `packages/auth`. Elle attend le merge de la branche DB qui exporte via `schema` : `teemEvent`, `teemTask`, `teemTransaction`, `teemSwap`, `teemSetting`, `teemVaultEntry`, `teemDocument`, `teemSignedDocument`, `teemInvitation`, `teemProposition` et `teemComment`. Tant que ce merge n'est pas présent, les listes restent vides et les mutations répondent `503 Schéma Teem non déployé`.

## Sécurité et RBAC

- Lecture : membre approuvé avec rôle `hq`, `admin` ou `lead`.
- Écriture ordinaire : `hq`/`admin`, ou `lead` avec un `role_assignment` actif `tasks`, `events`, `ideas`, `documents`, `comments` (préfixe `teem.` également accepté).
- Finances, coffre et invitations : `hq`/`admin` uniquement.
- Toutes les mutations revérifient session, statut, rôle/scope, `Origin`, taille du body et allowlist ; elles répondent en PRG `303`.
- `actor`, `owner` et `role` clients sont ignorés. L'acteur provient exclusivement de `Astro.locals.membre`.
- Chaque écriture ajoute un `audit_log` dans la même transaction. Le journal n'inclut jamais un secret de coffre.

## Coffre

Définir `VAULT_ENCRYPTION_KEY` à l'exécution avec **exactement 32 octets encodés en base64 canonique**. Génération recommandée : `openssl rand -base64 32`. AES-256-GCM stocke uniquement `ciphertext`, `iv` et `authTag`. La révélation est réservée à `hq`/`admin`, auditée, servie avec `Cache-Control: no-store`, puis effacée de l'UI après 15 secondes.

Rotation : déchiffrer et rechiffrer côté serveur dans une opération administrative dédiée avant de retirer l'ancienne clé. Ne jamais placer la clé ou un secret dans HTML, logs, URL ou audit.

## Documents

L'Admin enregistre uniquement les métadonnées, une URL HTTP(S) contrôlée ou une `storageKey`. Aucun bucket ni SDK Supabase n'est requis au runtime. La livraison réelle du fichier relève du stockage d'infrastructure configuré séparément.

## Vérification

```bash
pnpm test
pnpm --filter @kiveclair/admin build   # après merge de feat/teem-db
```

Les tests couvrent RBAC, validation/allowlists, chiffrement et altération GCM, présence des routes n8n/Postiz et conservation des 12 agents.
