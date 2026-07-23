# Frontière d’orchestration n8n, Hermes et Kiveclair

**Statut :** architecture de production — validation humaine obligatoire  
**Source de vérité :** PostgreSQL Kiveclair  
**Principe :** n8n orchestre les intégrations et attentes longues ; Hermes produit les analyses et brouillons ; l’Admin applique les décisions humaines ; Postiz est l’unique couche OAuth, planification et distribution sociale.

## 1. Répartition des responsabilités

### Hermes

Hermes traite les tâches nécessitant raisonnement et rédaction :

- veille et qualification de sources ;
- brouillons sociaux et articles ;
- traductions ;
- pré-modération ;
- analyse statique de dépôts ;
- recommandations de performance ;
- analyse Speakers et Organisateurs locaux.

Hermes écrit exclusivement via le worker allowlisté `packages/db/scripts/automation-worker.mjs`. Toute sortie métier reste `pending`.

### n8n

n8n est réservé aux workflows déterministes ou externes :

- appels d’API avec OAuth et renouvellement de jetons ;
- webhooks entrants ;
- attente longue et reprise ;
- collecte planifiée de métriques ;
- transfert d’assets vers un stockage objet ;
- notifications internes ;
- publication ou email uniquement après une décision humaine persistée.

n8n ne décide jamais de l’approbation d’un contenu, dépôt, Speaker, Organisateur ou événement.

### Postiz

Postiz est auto-hébergé dans un projet Dokploy séparé. Il devient le dernier maillon officiel de
la Fabrique éditoriale pour Facebook, Instagram, LinkedIn et X :

- connexion OAuth officielle des quatre comptes ;
- stockage/transfert des médias ;
- calendrier et planification ;
- rate limits et reprises spécifiques aux fournisseurs ;
- distribution finale et exposition des IDs/URLs/métriques externes.

Postiz n’approuve aucun contenu et n’accède pas à PostgreSQL Kiveclair. Sa clé API est conservée
uniquement dans les credentials chiffrés n8n. Le contrat complet est décrit dans
[INTEGRATION-POSTIZ-N8N.md](./INTEGRATION-POSTIZ-N8N.md).

### Backend Astro/Admin

Le Backend :

- authentifie les humains ;
- applique le RBAC scoped ;
- valide les transitions ;
- journalise avant/après ;
- expose une passerelle interne n8n avec signature HMAC ;
- ne transmet à n8n que les ressources explicitement approuvées.

## 2. Contrat de sécurité n8n

La passerelle interne exige :

- `X-Kiveclair-Timestamp` : timestamp Unix ;
- `X-Kiveclair-Signature` : HMAC-SHA256 de `timestamp + "." + rawBody` ;
- `Idempotency-Key` : valeur stable par événement externe ;
- secret injecté par Dokploy dans `N8N_WEBHOOK_SECRET` ;
- tolérance temporelle maximale de cinq minutes ;
- corps JSON inférieur ou égal à 256 Kio ;
- type d’événement allowlisté ;
- réponse `202` sans traitement externe synchrone.

Le secret n’est jamais stocké dans le dépôt, la base, les logs, les payloads d’audit ou les sorties d’agents.

## 3. Événements entrants autorisés

Phase initiale :

- `external.source.discovered` ;
- `social.metrics.collected` ;
- `event.metrics.collected` ;
- `publication.receipt` ;
- `email.receipt`.

Événement sortant initial du Backend vers n8n :

- `academy.subscription.requested`, persisté dans `automation_run` avant l’appel webhook. Une indisponibilité n8n ne perd donc pas la demande et ne produit plus de faux succès d’inscription.
- `social.draft.approved.v1`, contrat signé implémenté vers le workflow Postiz. Sans date future,
  l’approbation crée un brouillon Postiz ; avec `publication_schedule` ou `horaire_recommande`
  futur, le contrat demande `schedule` ;
- `article.draft.approved.v1`, contrat signé implémenté vers la branche de publication Media n8n.
  Il ne transite pas par Postiz comme un post social.
- `content.asset.requested.v1`, créé dans l’outbox avec chaque brouillon social doté d’un brief média.
  n8n génère ou fait produire le fichier, le stocke, puis appelle le callback HMAC
  `/api/internal/n8n/content-asset` avec `content.asset.ready.v1`. Le contrat et les gates sont dans
  [`n8n/CONTENT-ASSET-WORKFLOW.md`](./n8n/CONTENT-ASSET-WORKFLOW.md).

Les reçus de publication ou d’email décrivent un effet déjà explicitement autorisé par un humain. Ils ne constituent pas une demande implicite d’envoi.

Chaque événement crée une entrée `automation_run` avec :

- `job_name = "n8n:<eventType>"` ;
- clé d’idempotence unique ;
- payload brut validé ;
- statut `pending` ;
- dates d’exécution et éventuelle erreur.

## 4. Sorties vers n8n

Aucune ressource `pending` ou `rejected` ne doit être envoyée à n8n pour publication ou communication externe.

Une sortie autorisée doit contenir :

- l’identifiant et la version de la ressource ;
- l’identifiant de la décision humaine ;
- `approved_by` et `approved_at` ;
- une clé d’idempotence stable ;
- le canal explicitement approuvé ;
- uniquement les données nécessaires à l’intégration.

Les workflows n8n doivent appliquer :

- retry exponentiel borné ;
- timeout ;
- dead-letter explicite ;
- absence de retry sur erreurs fonctionnelles 4xx ;
- stockage du reçu externe ;
- aucune fuite de PII dans les logs ;
- credentials Postiz distincts par environnement ; les tokens OAuth des réseaux restent dans Postiz.

## 5. Publication sociale et email

Le cycle obligatoire est :

```text
Hermes génère pending
→ humain révise
→ humain approuve
→ Backend crée une commande sortante immuable
→ n8n crée le brouillon dans Postiz
→ humain planifie, ou l’ordre approuvé contient déjà une date
→ n8n place le post en schedule dans Postiz
→ Postiz distribue via les API officielles
→ n8n renvoie un reçu signé
→ Backend journalise sent/failed
```

Le clic humain d’approbation déclenche la préparation du contenu dans Postiz, mais ne vaut pas
automatiquement ordre de publication immédiate. La planification/envoi reste une action distincte,
sauf si le même ordre humain approuvé contient explicitement `mode=schedule` et une date UTC.

## 6. Analyse Open Hub

n8n et Hermes ne doivent jamais exécuter le code d’un dépôt soumis sur les hôtes Kiveclair.

Toute analyse dynamique future doit utiliser un runner isolé :

- VM ou conteneur éphémère ;
- réseau désactivé par défaut ;
- aucun secret ;
- filesystem jetable ;
- quotas CPU, RAM, disque et temps ;
- image durcie ;
- destruction après résultat.

La phase actuelle reste strictement statique.

## 7. Disponibilité et montée en charge

- n8n fonctionne avec PostgreSQL persistant ;
- le mode queue n8n utilisera Redis lorsque plusieurs workers seront déployés ;
- PgBouncer protège PostgreSQL ;
- les webhooks n8n passent par le réseau privé Dokploy ;
- la passerelle API applique rate limiting et limite de taille ;
- `automation_run` sert de journal de reprise, pas de queue infinie ;
- les événements anciens sont archivés selon une politique de rétention.

## 8. Gates de production

Avant d’autoriser un workflow externe :

- [ ] signature HMAC testée ;
- [ ] replay rejeté ou dédupliqué ;
- [ ] payload trop grand rejeté ;
- [ ] type inconnu rejeté ;
- [ ] ressource `pending` impossible à publier ;
- [ ] reçu externe audité ;
- [ ] retry borné testé ;
- [ ] credentials production hors dépôt ;
- [ ] kill switch documenté ;
- [ ] procédure de rotation du secret testée.

## 9. Centre de contrôle IA et chat Admin

L’Admin expose `/agents` aux membres `approved` autorisés. Le registre versionné se trouve dans
`apps/admin/src/lib/agents.ts`, tandis que PostgreSQL conserve l’état confirmé, l’état demandé,
les conversations, les messages, les exécutions et la piste d’audit.

### Variables Dokploy

- `N8N_WEBHOOK_SECRET` : secret partagé utilisé dans les deux directions ;
- `N8N_PUBLICATION_WEBHOOK_URL` : workflow dédié recevant les approbations sociales et articles ;
- `N8N_AGENT_CHAT_WEBHOOK_URL` : workflow d’interprétation des instructions naturelles ;
- `N8N_AGENT_CONTROL_WEBHOOK_URL` : workflow déterministe de pause, reprise et dry-run. Il peut
  pointer vers le même workflow que le chat si le routage s’effectue avec `eventType`.

Une URL sortante doit utiliser HTTPS. HTTP est accepté uniquement pour `localhost` et
`127.0.0.1` pendant la recette locale. Si n8n est indisponible, la demande demeure `pending`
dans `automation_run` : l’interface ne simule jamais une exécution réussie.

### Contrats du workflow n8n

1. `agent.chat.requested` est envoyé par Admin après authentification, calcul des scopes et
   persistance de la demande.
2. n8n interprète l’intention mais ne l’exécute pas encore. Il renvoie
   `agent.chat.completed` à `/api/internal/n8n/agent-response` avec un `scope` déclaré et,
   éventuellement, une `proposedAction`.
3. Admin recharge le membre, exige `approved`, recalcule ses scopes et vérifie l’agent. Une
   action autorisée devient une nouvelle ligne `automation_run`; une action hors périmètre
   reçoit `403` et n’est pas créée.
4. n8n peut exécuter uniquement l’objet `authorizedAction` retourné par le callback Admin.
5. Après exécution Hermes, n8n envoie `agent.command.completed` à
   `/api/internal/n8n/agent-command-result`. Admin vérifie la concordance `runId`, `agentSlug`
   et `cronjobId`, puis met à jour l’état confirmé et l’audit.

### Invariants de sécurité

- le navigateur ne reçoit jamais le secret HMAC ;
- les boutons rapides et le chat passent par la même politique RBAC côté serveur ;
- un Lead Média ne peut jamais commander un agent Events ou Hub ;
- une réponse n8n ne peut pas élargir les scopes enregistrés avec la demande ;
- n8n ne doit pas interroger les tables métier avec le compte propriétaire PostgreSQL ;
- les métriques sensibles doivent être obtenues via des outils/API internes allowlistés qui
  reçoivent l’identité et les scopes de l’acteur ;
- le compte DB de n8n doit être distinct, sans droit d’écriture métier direct ;
- `desired_status` décrit une commande enregistrée, `statut` décrit seulement un état confirmé
  par un reçu signé ;
- aucune réponse LLM ne vaut approbation humaine, publication, email ou décision métier.

### Matrice visible

| Rôle | Agents visibles et pilotables |
|---|---|
| HQ / Admin | Les 12 agents |
| Lead Média | Veille, Social Producer, Blog, Performance, Correcteur |
| Lead Events | Events Intelligence, Speakers, Organisateurs Locaux |
| Lead Hub | Hub Analyzer, Réponses Hub |
| Autre | Aucun agent |
