# Workflow n8n — production et rattachement des `content_asset`

**Statut :** contrat backend prêt ; credentials de génération et stockage à configurer dans n8n.  
**Source de vérité :** PostgreSQL Kiveclair.  
**Callback :** `POST /api/internal/n8n/content-asset`.

## 1. Déclenchement

Le Social Producer écrit un `social-batch` via le worker allowlisté. Chaque brouillon comporte un objet `media` :

```json
{
  "plateforme": "instagram",
  "texte": "…",
  "media": {
    "type": "image",
    "productionMode": "ai",
    "prompt": "Illustration éditoriale… palette #F2BF30, #2C323D, #1B2A41, #00AF91…",
    "ratio": "4:5",
    "altText": "Illustration sur…"
  }
}
```

Pour une vidéo : `type=video`, `script`, `visualDirections`, `ratio=9:16` et `altText` sont obligatoires. Si aucun pipeline vidéo IA n’est validé, `productionMode=human` : n8n crée une tâche de montage/notification, mais ne prétend pas avoir produit un fichier.

Dans la même transaction que les `social_draft`, le worker crée une outbox :

- `job_name = n8n:content.asset.requested.v1` ;
- clé `contentAssetRequest:{socialDraft|articleDraft}:{id}:v{version}` ;
- payload conforme à [`content-asset-requested.v1.schema.json`](./contracts/content-asset-requested.v1.schema.json).

## 2. Branche n8n à configurer

1. Lire/poller la file `n8n-pending` et filtrer `content.asset.requested.v1`.
2. Valider le JSON Schema et la clé d’idempotence.
3. Router :
   - `image + ai` → provider configuré (Flux, DALL-E ou autre) ;
   - `video + ai` → pipeline vidéo seulement si le credential et le provider sont validés ;
   - `video + human` → tâche au monteur avec script et brief, sans faux fichier.
4. Stocker le média final dans le stockage objet Kiveclair.
5. Vérifier : URL HTTPS publique pour Postiz, MIME cohérent, taille/ratio, droits/crédit, alt text.
6. Appeler le callback Admin signé HMAC.

Les clés des providers, du stockage et de n8n restent dans les credentials chiffrés n8n, jamais dans le dépôt ou le payload agent.

## 3. Callback prêt côté Admin

### Enveloppe

- `X-Kiveclair-Timestamp` : Unix seconds, dérive maximale 5 minutes ;
- `X-Kiveclair-Signature` : `sha256=HMAC_SHA256(secret, timestamp + "." + rawBody)` ;
- `Idempotency-Key` : `contentAssetReady:{socialDraft|articleDraft}:{id}:v{version}` ;
- corps conforme à [`content-asset-ready.v1.schema.json`](./contracts/content-asset-ready.v1.schema.json).

Exemple :

```json
{
  "eventType": "content.asset.ready.v1",
  "eventVersion": 1,
  "resource": { "type": "socialDraft", "id": 42, "version": 3 },
  "asset": {
    "type": "image",
    "url": "https://cdn.kiveclair.org/content/42-v3.webp",
    "altText": "Illustration Kiveclair sur un usage concret de l’IA à Goma",
    "credit": "Kiveclair / Flux"
  }
}
```

### Garanties backend

Le callback :

- refuse HTTP, les types autres que `image|video`, un alt vide et les signatures invalides ;
- n’attache un média qu’à un `social_draft.pending` ou `article_draft.pending` de même version ;
- insère `content_asset`, le relie par `brief_id`, met aussi à jour `social_draft.asset_id` pour un post social et écrit l’audit dans une transaction ;
- déduplique les callbacks avec `automation_run` ;
- ne publie rien et ne change jamais le statut de modération.

## 4. Recyclage d’article

Le workflow Social Producer doit aussi interroger `articles-approved` et identifier les articles publiés non encore recyclés avec une clé stable `articleRecycle:{articleId}:v{version}`. Il produit : carrousel LinkedIn, thread X et Reel Instagram. Ces sorties repassent par `social-batch`, puis par le même workflow média.

## 5. Conditions de mise en service

- [x] contrats JSON request/callback versionnés ;
- [x] outbox créée par le worker avec les brouillons ;
- [x] callback HMAC idempotent implémenté ;
- [x] rattachement transactionnel `content_asset → social_draft` ;
- [x] tests de validation du payload ;
- [ ] credentials provider image configurés dans n8n ;
- [ ] bucket/CDN et politique de rétention configurés ;
- [ ] workflow n8n importé et testé en environnement de recette ;
- [ ] pipeline vidéo IA validé — sinon branche humaine obligatoire ;
- [ ] smoke test réel n8n → stockage → callback → aperçu Admin/Postiz.

Le backend est donc **prêt pour l’intégration n8n**, mais la production externe ne doit pas être déclarée opérationnelle avant les cinq derniers contrôles d’environnement.
