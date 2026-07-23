# Migration Teem : Supabase vers PostgreSQL/Drizzle

## Périmètre

La migration `0009` ajoute 13 tables préfixées `teem_*`. Elle ne modifie et ne supprime aucune table existante. Les UUID historiques sont conservés. `teem_legacy_identity` relie chaque UUID Supabase à `membre.id`; un `account` est créé sans reprendre le hash Supabase incompatible.

Sources importées : `profiles`, `events`, `tasks`, `transactions`, `swaps`, `settings`, `vault`, `documents`, `signed_documents`, `invitations`, `propositions`, `comments`, `google_tokens`, ainsi que `auth.users` via l'API Admin Supabase.

## Préparation

1. Appliquer les migrations Drizzle sur la cible :

   ```bash
   pnpm --filter @kiveclair/db migrate
   ```

2. Injecter les variables depuis un gestionnaire de secrets (ne pas charger/versionner un `.env`) :
   - `TEEM_SUPABASE_URL`
   - `TEEM_SUPABASE_SERVICE_ROLE_KEY`
   - `DATABASE_URL` (seulement pour `--apply`)

   Les noms et exemples non secrets figurent dans `.env.teem-import.example`.

3. Pour `vault` et `google_tokens`, préparer des enveloppes AEAD complètes. L'import exige **strictement** `ciphertext`, `iv`, `authTag`; il ne copie ni plaintext, ni ancien format `iv:ciphertext`, et n'invente aucune valeur de repli.

   Colonnes PostgREST acceptées :
   - Vault : `password_ciphertext`, `password_iv`, `password_auth_tag` (ou objet `password_envelope`).
   - Google access token : `access_token_ciphertext`, `access_token_iv`, `access_token_auth_tag` (ou `access_token_envelope`).
   - Google refresh token optionnel : les trois colonnes `refresh_token_*` (ou `refresh_token_envelope`) doivent être toutes présentes ou toutes absentes.

   Les anciennes lignes non authentifiées apparaissent comme `skipped` dans le bilan et ne sont jamais recopiées sous une forme moins sûre.

## Exécution

Le dry-run est le mode par défaut et n'ouvre aucune connexion à PostgreSQL :

```bash
pnpm --filter @kiveclair/db teem:import
```

Écriture explicite, par lots de 200 :

```bash
pnpm --filter @kiveclair/db teem:import -- --apply --batch-size 200
```

Reprise après interruption :

```bash
pnpm --filter @kiveclair/db teem:import -- --apply --resume
# ou checkpoint dédié
pnpm --filter @kiveclair/db teem:import -- --apply --resume C:/secure/teem-checkpoint.json
```

Le script utilise `fetch` vers PostgREST et l'API Admin Auth; il n'emploie pas `@supabase/supabase-js`. La cible est alimentée par `INSERT ... ON CONFLICT DO UPDATE`, sans `DELETE`. Le checkpoint est écrit atomiquement après chaque lot appliqué.

## Comptage et contrôles

Le bilan JSON donne par table :

- `source` : total annoncé par PostgREST;
- `valid` / `skipped` : lignes validées ou refusées;
- `upserted` : lignes écrites dans ce passage;
- `validated` : UUID du lot retrouvés dans PostgreSQL.

Les champs de secrets sont expurgés des journaux. Après un `--apply`, `packages/db/teem-password-reset-required.json` contient la liste des comptes à inviter dans un flux de réinitialisation. Le placeholder `!teem-reset-required:<uuid>` ne correspond à aucun hash bcrypt valide, et un compte déjà doté d'un hash Kiveclair n'est jamais écrasé.

Les fichiers de checkpoint et de reset par défaut sont ignorés par Git. Déplacer la reset list vers un stockage sécurisé après traitement.

## Vérification locale

```bash
pnpm test
pnpm --filter @kiveclair/db typecheck
pnpm --filter @kiveclair/db generate
```

Auditer la migration générée avant application : elle doit contenir uniquement des créations additives (`CREATE TABLE`, index et clés étrangères), aucun `DROP`.
