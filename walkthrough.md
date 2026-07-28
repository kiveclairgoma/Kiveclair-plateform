# Walkthrough — Audit et refonte Kiveclair Admin & Agents IA

_Date : 28 juillet 2026_

## Mise à niveau — Hermes AI Gateway universelle

Hermes est désormais le point d’entrée IA partagé par l’Admin, Telegram et Chatwoot via `apps/admin/src/lib/hermes-gateway.ts`.

- routage dynamique vers les spécialistes Content, Code/Dev, Modération et Analytics ;
- boucle agentique multi-étapes OpenAI-compatible, bornée à six tours et quatre actions par tour ;
- quatre capacités universelles composables : `read`, `create`, `persist`, `distribute` ;
- `read` recherche le Web, lit une URL HTTPS protégée contre les SSRF, inspecte du code confiné au dépôt ou interroge des ressources PostgreSQL allowlistées ;
- `create` produit des artefacts référencés par `artifactId`, réutilisables par les étapes suivantes sans nouvelle fonction métier ;
- `persist` enregistre tâches, événements, idées, documents et brouillons d’articles avec validation serveur, scopes Teem, transaction et `audit_log` ;
- `distribute` exige `telegram/send` ou `postiz/draft|schedule` : Telegram retourne un `message_id` vérifié, Postiz crée uniquement des brouillons `pending` soumis à approbation ;
- aucun SQL libre, shell arbitraire, accès aux secrets, publication Postiz silencieuse ou décision de modération automatique ;
- traces d’outils et métriques conservées dans `agent_chat_message.metadata` et `automation_run.output` ;
- Chatwoot utilise directement le même Gateway : audience `chatwoot` et mêmes outils que Telegram pour un membre SSO approuvé, audience publique sans outil interne pour un visiteur ;
- Telegram utilise le même moteur, avec droits d’écriture réservés au chat principal configuré ;
- l’ancien dispatch du chat Admin vers n8n a été retiré du chemin d’exécution natif.

Le Studio Agents affiche quatre cartes de copilotes, les appels réellement exécutés et les métriques agrégées de toute la boucle. Une synthèse déterministe empêche notamment le LLM de présenter un brouillon Postiz comme une publication effective. Un statut `published_verified` ne pourra être retourné qu’après intégration et réconciliation du reçu Postiz (`externalPostId`, URL et date de publication).

## 1. Audit effectué

Périmètre inspecté :

- routes Admin de modération et de gestion (`/moderation`, `/gestion`, `/support`, `/agenda`, `/taches`, `/boite-a-idees`, `/documents`, `/equipe`, `/finances`, `/membres`, `/profil`, `/agents`) ;
- layout partagé `apps/admin/src/layouts/Admin.astro` ;
- registre et contrôle des agents (`lib/agents.ts`, `lib/agent-control.ts`, API chat/command/status) ;
- widget omnisite Chatwoot et webhook Hermes Support ;
- webhook natif du Bot Telegram Admin.

Constats principaux corrigés :

1. `support` était présent dans les tableaux de navigation mais absent des unions TypeScript des sections.
2. Le thème initial ignorait `prefers-color-scheme` lorsqu’aucune préférence n’était enregistrée.
3. L’état actif dépendait trop des props transmises par chaque page ; la route courante est désormais prioritaire.
4. Plusieurs appels IA utilisaient un ancien modèle DeepSeek, des clés de repli dans le code et aucun relevé homogène de latence/tokens.
5. Le webhook Chatwoot n’était pas public dans le middleware, n’authentifiait pas sa source et ne couvrait pas les partenariats/réclamations dans l’escalade.
6. Le webhook Telegram ne validait ni le secret Telegram ni les chats autorisés, ne traitait pas les callbacks inline et pouvait annoncer une publication sans preuve de payload publié.
7. Le Studio Agents ne disposait ni d’un terminal opérationnel actualisé ni des trois raccourcis métier demandés.

## 2. UX/UI et navigation

- Navigation desktop et mobile alignée sur l’URL réelle avec `aria-current="page"` unique.
- Ajout de `support` aux types `OversightSection` et `ManagementSection`.
- Anti-FOUC du thème : préférence `kv-theme`, puis préférence système.
- Toggle de thème synchronisé avec `aria-pressed` et libellé accessible dynamique.
- Remplacement des accents orange non conformes dans le chrome principal par le Jaune Kiveclair.
- Chat Hermes global reformulé dans une posture exécutive et suppression de la mention n8n obsolète.
- Studio Agents enrichi avec surfaces sémantiques light/dark, centre de commande, terminal sombre et responsive mobile.

## 3. Moteur IA et observabilité

Nouveau module : `apps/admin/src/lib/ai-provider.ts`.

Ordre de repli configurable :

1. DeepSeek natif — `deepseek-v4-flash`, `max_tokens >= 800` ;
2. OpenAI — modèle configurable ;
3. OpenRouter — modèle configurable.

Aucune clé n’est codée dans les sources. Les résultats enregistrent : provider, modèle, latence, tokens prompt/complétion/total lorsque le provider les retourne.

Le chat Admin passe désormais exclusivement par Hermes Gateway, qui pilote le module multi-provider et les outils autorisés. Le fallback ne prétend jamais qu’une action a été exécutée. Les erreurs finales marquent l’`automation_run` en échec au lieu de le laisser indéfiniment en attente.

Le sélecteur d’agent est désormais fonctionnel : `agentSlug` est envoyé par le Studio, contrôlé contre le RBAC serveur, enregistré dans l’outbox et injecté dans le contexte d’exécution. La conversation courante est réutilisée au lieu de créer un fil distinct à chaque message.

Les callbacks historiques d’orchestration refusent maintenant immédiatement toute signature HMAC invalide ; le bypass temporaire non signé a été supprimé.

Nouvelle route authentifiée : `GET /api/agents/status`. L’interface la consulte toutes les quatre secondes pour actualiser les états et le terminal.

Raccourcis ajoutés :

- lancer le scraping de veille ;
- générer le rapport hebdomadaire ;
- tester la pré-modération en dry-run.

## 4. Chatwoot et escalade humaine

- Webhook ajouté aux chemins publics du middleware, avec authentification applicative obligatoire en production.
- Chaque message entrant est transmis directement à `runHermesGateway()`, comme Telegram, sans moteur IA parallèle.
- Un contact SSO dont `identifier`, email et membre PostgreSQL approuvé concordent reçoit l’audience `chatwoot`, son rôle réel et la même allowlist d’outils que Telegram.
- Un visiteur non authentifié reste en audience `public` : même moteur et même routage, mais aucun accès aux données internes.
- Chaque instruction est journalisée dans `automation_run` avec une clé d’idempotence compte/conversation/message ; les retries Chatwoot ne produisent pas de double réponse.
- Le timeout Gateway est aligné sur Telegram (7 secondes, garde-fou webhook à 8 secondes).
- Détection étendue : humain, urgence, remboursement, plainte, réclamation, litige, conseiller, partenariat/partenaire.
- À l’escalade : aucune réponse IA n’est produite, la conversation est rouverte, l’attribut `ai_paused` est posé et Telegram reçoit un bouton direct « Prendre en main ».
- Les données insérées dans le message Telegram HTML sont échappées.
- Le widget Chatwoot ne transmet l’identité membre que si un HMAC `identifier_hash` peut être généré côté serveur.
- Suppression du website token de fallback fictif et protection contre la double injection du SDK.

Variables nécessaires :

```text
PUBLIC_CHATWOOT_URL
PUBLIC_CHATWOOT_WEBSITE_TOKEN
CHATWOOT_BOT_TOKEN
CHATWOOT_IDENTITY_VALIDATION_KEY
CHATWOOT_WEBHOOK_SECRET
```

Configurer le webhook Chatwoot vers :

```text
https://admin.kiveclair.com/api/agents/chatwoot-handler?token=<CHATWOOT_WEBHOOK_SECRET>
```

## 5. Bot Telegram Admin

- Token uniquement via `TELEGRAM_BOT_TOKEN` ; aucune valeur sensible dans le code.
- Validation de `X-Telegram-Bot-Api-Secret-Token`.
- Restriction aux chats définis dans `TELEGRAM_ADMIN_CHAT_ID` et `TELEGRAM_ALLOWED_CHAT_IDS`.
- Journalisation PostgreSQL idempotente avant les appels sortants Telegram.
- Inline keyboard sur les réponses : Approuver, Rejeter, Répondre au membre.
- Traitement des `callback_query` et accusé de réception Telegram.
- Les échecs d’envoi Telegram sont journalisés mais ne remettent pas en cause l’écriture PostgreSQL.
- Suppression du faux appel Postiz vide qui pouvait annoncer un succès sans publication vérifiée.

Variables nécessaires :

```text
TELEGRAM_BOT_TOKEN
TELEGRAM_ADMIN_CHAT_ID
TELEGRAM_ALLOWED_CHAT_IDS
TELEGRAM_WEBHOOK_SECRET
```

Lors de l’appel Telegram `setWebhook`, transmettre exactement `TELEGRAM_WEBHOOK_SECRET` dans le paramètre `secret_token`.

## 6. Validation

Compilation Admin exécutée après chaque lot logique :

```bash
pnpm --filter @kiveclair/admin build
```

Résultat final : 76/76 tests réussis, succès Astro SSR, bundle serveur et bundle client générés sans erreur. Le chargement ciblé des langages Highlight.js a ramené le chunk principal du Studio à environ 114 kB au lieu de l’import complet proche de 1 Mo.

La validation finale doit inclure :

```bash
pnpm run test
pnpm --filter @kiveclair/admin build
```

## 7. Points d’exploitation

- Ne jamais mettre les secrets Chatwoot ou Telegram dans Git.
- Le scan final a détecté d’anciens secrets codés hors du périmètre `apps/admin` (compose, scripts, Events et workflows historiques). Ils n’ont pas été modifiés afin de ne pas écraser les travaux locaux existants : révoquer/rotater ces identifiants puis les migrer vers les secrets Dokploy avant tout déploiement.
- Après configuration des secrets, renouveler le webhook Telegram avec `secret_token` et mettre à jour l’URL webhook Chatwoot.
- Les actions Telegram génériques sont journalisées ; une décision métier sur une ressource précise doit transporter son type et son identifiant dans le `callback_data` de la notification émettrice.
- Les métriques tokens dépendent du champ `usage` retourné par le provider ; elles restent `null` si le provider ne le fournit pas.
