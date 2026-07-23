# Postiz — dernier maillon de la Fabrique éditoriale

**Statut :** architecture validée, workflows n8n à configurer après déploiement Postiz  
**Périmètre :** Facebook, Instagram, LinkedIn et X  
**Décision :** Kiveclair ne développe ni ne conserve ses propres connecteurs OAuth sociaux. Postiz est l’unique passerelle de planification et de distribution externe.

## 1. Architecture cible

```text
Hermes / agents Media
        │ brouillons uniquement
        ▼
PostgreSQL Kiveclair ── social_draft.pending
        │
        ▼
Admin Astro + RBAC Media
        │ décision humaine + audit atomique
        ▼
social_draft.approved
        │ événement signé HMAC, versionné et idempotent
        ▼
n8n — orchestration externe
        ├── validation du contrat et de la signature
        ├── ledger d’idempotence
        ├── résolution du canal Postiz
        ├── transfert du média
        ├── création du post Postiz
        └── reçu signé vers Admin
        ▼
Postiz auto-hébergé
        ├── coffre OAuth officiel
        ├── rate limits et retries fournisseur
        ├── stockage/transformation des médias
        ├── calendrier et planification
        └── distribution Facebook / Instagram / LinkedIn / X
        ▼
Réseaux sociaux
        │ IDs, URLs, statut et métriques
        ▼
n8n ── reçus HMAC ──► Admin / automation_run / audit_log / métriques
```

### Autorités

| Composant | Autorité | N’est jamais autorisé à |
|---|---|---|
| PostgreSQL Kiveclair | contenu, statut humain, version, audit | stocker les tokens OAuth sociaux |
| Admin | identité, RBAC, approbation et ordre de planification | publier directement sur un réseau |
| Hermes | recherche, analyse et brouillons | approuver, planifier ou publier |
| n8n | orchestration, reprise, transformation déterministe | approuver un brouillon ou élargir un scope |
| Postiz | OAuth, médias, calendrier, distribution, rate limits | modifier le brouillon source ou décider de sa publication |

Postiz et n8n ne disposent pas du compte propriétaire de PostgreSQL Kiveclair. Le flux nominal utilise les API/webhooks signés, pas un accès direct aux tables métier.

## 2. Contrat de déclenchement

Le workflow principal attend l’événement `social.draft.approved.v1`, décrit dans
`docs/n8n/contracts/social-draft-approved.v1.schema.json`.

L’approbation d’un article émet séparément `article.draft.approved.v1`, décrit dans
`docs/n8n/contracts/article-draft-approved.v1.schema.json`. Cet événement alimente la branche de
publication Media de n8n ; il n’est pas envoyé à Postiz comme s’il s’agissait d’un post social.

Invariants obligatoires :

- `resource.type = socialDraft` ;
- `resource.status = approved` ;
- `actor.scope = media` ;
- plateforme dans `facebook | instagram | linkedin | x` ;
- contenu non vide et version strictement positive ;
- clé d’idempotence : `socialDraft:{id}:v{version}:{platform}` ;
- aucun `integrationId` Postiz fourni par le navigateur ou le brouillon ;
- mode `draft` ou `schedule` uniquement ; le mode Postiz `now` est interdit dans le pilote ;
- pour `schedule`, date UTC explicite et encore future ;
- le média doit être une URL HTTPS stable ou un fichier transféré à Postiz.

> **État réel du backend au 21 juillet 2026 :** le pont est implémenté. La transaction de
> `apps/admin/src/lib/moderation.ts` approuve la ressource, écrit `audit_log` et réserve
> `automation_run` avec le payload immuable. `apps/admin/src/pages/api/moderer.ts` déclenche ensuite
> le POST HMAC vers n8n. Un échec HTTP ne retire pas l’approbation : l’événement reste `pending`
> dans l’outbox pour reprise et l’erreur est auditée sans exposer le contenu ni le secret.

## 3. Workflow N8N-POSTIZ-01 — brouillon approuvé vers Postiz

### Déclencheur

Webhook privé n8n : `POST /webhook/kiveclair/social-draft-approved-v1`.

En-têtes requis :

- `X-Kiveclair-Timestamp` ;
- `X-Kiveclair-Signature: sha256=<hex>` ;
- `Idempotency-Key`.

La signature couvre les octets réellement envoyés : `timestamp + "." + rawBody`. La fenêtre maximale est de cinq
minutes et la comparaison est constante. Une signature expirée, malformée ou incorrecte reçoit
`401` avant tout appel à Postiz.

### Nœuds

1. **Webhook — Social draft approved**
   - accepte uniquement `POST` ;
   - limite le corps ;
   - ne logue ni secret ni contenu sensible en clair.
2. **Verify Kiveclair HMAC**
   - vérifie format, horodatage et signature ;
   - rejette tout rejeu hors fenêtre.
3. **Validate publication contract**
   - valide le schéma JSON versionné ;
   - exige `approved`, scope `media` et plateforme allowlistée ;
   - refuse `type=now` ;
   - refuse une date passée ou un média non HTTPS.
4. **Idempotency ledger — reserve**
   - clé : `socialDraft:{id}:v{version}:{platform}` ;
   - états : `reserved | media_uploaded | accepted | scheduled | published | failed_retryable | failed_final` ;
   - un reçu déjà `accepted|scheduled|published` retourne le résultat stocké sans rappeler Postiz ;
   - une réservation active empêche deux exécutions concurrentes.
5. **Resolve Postiz integration**
   - utilise un mapping serveur, jamais un ID reçu du client :
     - `facebook → POSTIZ_INTEGRATION_FACEBOOK` ;
     - `instagram → POSTIZ_INTEGRATION_INSTAGRAM` ;
     - `linkedin → POSTIZ_INTEGRATION_LINKEDIN_PAGE` ;
     - `x → POSTIZ_INTEGRATION_X`.
   - au démarrage, compare ce mapping avec `GET /integrations` et refuse les canaux désactivés.
6. **Upload media**
   - sans média : tableau `image: []` ;
   - URL publique stable : `POST /upload-from-url` ;
   - média privé/éphémère : upload multipart après téléchargement contrôlé dans n8n ;
   - conserve uniquement `{id,path}` retourné par Postiz.
7. **Build Postiz payload**
   - forme un seul appel `POST /posts` ;
   - `type=draft` si la validation humaine autorise seulement la préparation Postiz ;
   - `type=schedule` uniquement avec ordre explicite et date UTC ;
   - `shortLink=false` par défaut ;
   - un `posts[]` par canal, avec le texte réellement adapté à ce canal.
8. **Create Postiz post**
   - URL : `${POSTIZ_BASE_URL}/posts` ;
   - authentification : credential n8n Header Auth, `Authorization: <API key>` ;
   - timeout explicite ;
   - aucune clé Postiz dans le JSON ou les logs.
9. **Persist Postiz receipt in ledger**
   - enregistre `postId`, integration alias, mode, date, correlation ID et réponse expurgée.
10. **Sign Kiveclair receipt**
    - crée `publication.receipt` ;
    - signe avec le secret HMAC n8n→Admin.
11. **Callback Admin**
    - `POST /api/internal/n8n` ;
    - le callback est idempotent ;
    - `externalUrl` reste nul jusqu’à confirmation réelle de publication.
12. **Respond to Webhook**
    - `202` avec le correlation ID et l’état Postiz ;
    - aucun secret ni token fournisseur.

### Mapping Postiz des quatre plateformes

| Kiveclair | Postiz `__type` | Réglages minimaux |
|---|---|---|
| X | `x` | `who_can_reply_post: everyone` ; `community` vide sauf décision explicite |
| LinkedIn | `linkedin-page` | `post_as_images_carousel` selon le format ; page officielle, pas profil personnel |
| Facebook | `facebook` | `url` seulement si le brouillon contient un lien validé |
| Instagram | `instagram` ou `instagram-standalone` | `post_type: post|story` ; le choix du provider est fixé au déploiement |

Le workflow ne recopie pas un même texte vers quatre canaux. Chaque `social_draft` représente une
variante spécifique à une plateforme.

## 4. Workflow N8N-POSTIZ-02 — promotion draft vers schedule

Ce workflow sépare la validation éditoriale de la mise en file externe tant que Kiveclair reste en
A1/A2.

1. réception de `social.publication.scheduled.v1` signé ;
2. revalidation de la ressource, version et identité Postiz enregistrée ;
3. contrôle que le post est encore `DRAFT` ;
4. `PUT /posts/{postId}/status` avec `{ "status": "schedule" }` ;
5. reçu signé `publication.receipt` avec état `scheduled`.

Postiz conserve la date du post lors du passage `draft → schedule`. Une annulation utilise le même
endpoint avec `status=draft`, ce qui termine le workflow de publication Postiz en cours.

## 5. Workflow N8N-POSTIZ-03 — réconciliation

Déclenchement toutes les 15 minutes :

1. charge dans le ledger les publications `accepted|scheduled` non terminales ;
2. interroge `GET /posts` sur une fenêtre temporelle bornée ;
3. rapproche par `postId`/groupe Postiz, jamais par similarité de texte seule ;
4. met à jour `scheduled | published | failed` ;
5. récupère l’URL/ID externe disponible ;
6. envoie un reçu signé et idempotent à Admin ;
7. alerte le Lead Média après le nombre maximal de reprises.

Politique d’erreur :

| Réponse | Traitement |
|---|---|
| 400 | échec final, payload à corriger humainement |
| 401/403 | pause globale du workflow, alerte secrets/OAuth |
| 404 DELETE | déjà supprimé, résultat idempotent |
| 413 | média à transférer autrement, pas de base64 dans `/posts` |
| 429 | retry avec backoff et jitter, respect de `Retry-After` |
| 5xx/timeout | retry borné ; jamais recréer sans vérifier le ledger et Postiz |

## 6. Workflow N8N-POSTIZ-04 — métriques

Déclenchement quotidien, puis consolidation hebdomadaire :

1. liste les posts Kiveclair publiés et leurs `postId` ;
2. appelle les endpoints Postiz Analytics par intégration/post ;
3. normalise uniquement les métriques réellement disponibles ;
4. envoie `social.metrics.collected` au callback Admin HMAC ;
5. alimente `social_metric_snapshot` via le chemin serveur autorisé ;
6. signale les métriques absentes sans les remplacer par zéro arbitraire.

Le workflow ne dispose d’aucun droit d’écriture métier direct dans PostgreSQL Kiveclair.

## 7. Workflow N8N-POSTIZ-05 — santé et dérive de configuration

Déclenchement toutes les heures :

- vérifie `GET /integrations` avec la clé API ;
- exige exactement les quatre aliases officiels attendus ;
- signale `disabled=true`, OAuth expiré ou provider incorrect ;
- vérifie que le mapping LinkedIn pointe vers une page officielle ;
- vérifie l’espace de stockage, Redis, Temporal et la disponibilité Postiz ;
- n’effectue aucune publication de test en production.

Un canary de recette doit utiliser des intégrations sociales dédiées ou créer un post Postiz
`type=draft`, jamais `now`.

## 8. Idempotence et atomicité

Postiz ne documente pas un en-tête d’idempotence natif pour `POST /posts`. n8n doit donc maintenir
un ledger transactionnel durable, indépendant de la mémoire d’une exécution.

Champs minimums du ledger n8n :

- `idempotency_key` unique ;
- `resource_id`, `resource_version`, `platform` ;
- `correlation_id` ;
- `status` ;
- `postiz_post_id`, `postiz_integration_alias` ;
- `attempt_count`, `next_retry_at`, `last_error_redacted` ;
- `created_at`, `updated_at`.

Le ledger peut utiliser une Data Table n8n ou une base d’orchestration dédiée. Il ne doit pas être
une table modifiée silencieusement dans la base métier Kiveclair.

## 9. Déploiement Dokploy

### Topologie recommandée

Déployer Postiz comme projet Dokploy séparé à partir du dépôt canonique
`gitroomhq/postiz-docker-compose`, avec une version testée et épinglée. La documentation officielle
requiert désormais :

- PostgreSQL 14+ dédié à Postiz ;
- Redis 6+ dédié ;
- Temporal, requis depuis Postiz 2.12.0 ;
- stockage local persistant ou Cloudflare R2 ;
- image officielle `ghcr.io/gitroomhq/postiz-app` ;
- reverse proxy HTTPS et domaine public stable.

Point de départ petite équipe recommandé par Postiz : 4 vCPU, 8 Go RAM et 50 Go de disque avec
volume persistant. Ne pas fusionner la base Postiz avec PostgreSQL Kiveclair.

Domaines proposés :

- `postiz.kiveclair.org` — interface et API publique Postiz ;
- `n8n.kiveclair.org` — orchestration privée ;
- Admin Kiveclair conserve son domaine actuel.

### Secrets

| Secret | Emplacement exclusif |
|---|---|
| API key Postiz | credential chiffré n8n Header Auth |
| OAuth Facebook/Instagram/LinkedIn/X | Postiz uniquement |
| HMAC Kiveclair↔n8n | secrets Dokploy Admin et n8n |
| JWT/Postiz/Temporal/Postgres/Redis | projet Postiz Dokploy |

Les IDs d’intégration ne sont pas des secrets, mais restent des paramètres serveur. Ils ne doivent
pas être acceptés depuis un événement non fiable.

### Variables n8n

- `POSTIZ_BASE_URL=https://postiz.kiveclair.org/api/public/v1` ;
- `POSTIZ_INTEGRATION_FACEBOOK` ;
- `POSTIZ_INTEGRATION_INSTAGRAM` ;
- `POSTIZ_INTEGRATION_LINKEDIN_PAGE` ;
- `POSTIZ_INTEGRATION_X` ;
- `KIVECLAIR_ADMIN_INTERNAL_URL` ;
- `KIVECLAIR_N8N_HMAC_SECRET` ;
- `NODE_FUNCTION_ALLOW_BUILTIN=crypto` uniquement si le nœud Code vérifie/signe le HMAC ; préférer
  le nœud Crypto natif quand sa version est validée.

Le fichier sans secret `docs/n8n/postiz-workflow-config.example.json` fixe les aliases, modes,
retries et cadences recommandés. Il sert de matrice de configuration, pas de coffre de credentials.

### OAuth et réseau

Les connexions sociales sont créées manuellement dans Postiz par un compte HQ/Lead Média autorisé.
Postiz doit joindre en HTTPS les API officielles de Meta, X et LinkedIn. Les redirect URLs OAuth
doivent correspondre exactement au domaine public Postiz.

Pour `upload-from-url`, la source doit être une URL HTTPS publique, stable et sans authentification.
Postiz bloque localhost et les plages privées pour prévenir les SSRF. Pour la production, R2 est
préférable aux URLs signées qui expirent avant la publication.

### Rate limit

La documentation Postiz consultée présente une divergence : l’Overview indique 90 requêtes/heure
pour le create-post self-hosted (100 cloud), tandis que certains extraits OpenAPI indiquent encore
30 requêtes/heure. Kiveclair adopte **30 requêtes/heure par prudence** jusqu’au test de la version
épinglée, puis fixe explicitement `API_LIMIT` si nécessaire. Un appel peut contenir plusieurs posts.

### Version et licence vérifiées

Au 21 juillet 2026 :

- dépôt : `gitroomhq/postiz-app` ;
- licence du serveur : AGPL-3.0 ;
- dernière release GitHub observée : `v2.21.10` publiée le 22 juin 2026 ;
- nœud communautaire n8n observé : `n8n-nodes-postiz@0.2.17`, licence MIT.

Utiliser d’abord le nœud HTTP Request n8n contre l’API publique documentée. Le nœud communautaire
Postiz peut être évalué séparément, épinglé et scanné avant installation ; il n’est pas requis pour
l’architecture.

## 10. Gates avant activation

- [ ] Postiz déployé avec volumes et sauvegardes testées ;
- [ ] version d’image épinglée, changelog et AGPL documentés ;
- [ ] quatre canaux connectés avec comptes officiels ;
- [ ] `GET /integrations` retourne les quatre mappings attendus et non désactivés ;
- [ ] clé API Postiz stockée uniquement dans les credentials n8n ;
- [ ] webhook Admin sortant implémenté ou outbox équivalente, sans accès DB propriétaire n8n ;
- [ ] HMAC valide, expiré, altéré et rejeu testés ;
- [ ] ledger d’idempotence testé sur timeout après réponse Postiz ;
- [ ] image, carrousel, vidéo courte et post texte testés en `draft` ;
- [ ] mapping Instagram et LinkedIn Page confirmé ;
- [ ] rollback `schedule → draft` testé ;
- [ ] callback `publication.receipt` et audit visibles dans Admin ;
- [ ] réconciliation et métriques testées ;
- [ ] publication `now` désactivée ;
- [ ] pilote A2 sur comptes de test, puis décision HQ avant A3.

## 11. Sources primaires consultées

- dépôt : <https://github.com/gitroomhq/postiz-app> ;
- documentation API : <https://docs.postiz.com/public-api/introduction> ;
- création de posts : <https://docs.postiz.com/public-api/posts/create> ;
- changement de statut : <https://docs.postiz.com/public-api/posts/change-status> ;
- intégrations : <https://docs.postiz.com/public-api/integrations/list> ;
- upload depuis URL : <https://docs.postiz.com/public-api/uploads/upload-from-url> ;
- exigences système : <https://docs.postiz.com/installation/system-requirements> ;
- Docker Compose canonique : <https://github.com/gitroomhq/postiz-docker-compose>.
