# Procédure de déploiement n8n + Postiz sur Dokploy (Kiveclair)

## Prérequis DNS (BLOQUANT)
Les A/AAAA records suivants doivent pointer vers **76.13.58.5** (VPS Dokploy/Traefik) :
- n8n.kiveclair.com  → 76.13.58.5
- postiz.kiveclair.com → 76.13.58.5

Vérifier : `nslookup n8n.kiveclair.com` doit renvoyer 76.13.58.5 (pas une IP Hostinger).

## 1. Créer le projet Compose n8n dans Dokploy
- Nouveau projet → Compose
- Source : dépôt Git `Kiveclair-plateform` (branche main)
- Chemin du compose : `deploy/n8n/docker-compose.yml`
- Variables d'environnement : voir `deploy/n8n/.env.example`
- Déployer

## 2. Créer le projet Compose Postiz dans Dokploy
- Nouveau projet → Compose
- Chemin du compose : `deploy/postiz/docker-compose.yml`
- Variables d'environnement : voir `deploy/postiz/.env.example`
- Déployer

## 3. Câblage HMAC (Kiveclair ↔ n8n ↔ Postiz)
- `N8N_WEBHOOK_SECRET` DOIT être identique dans :
  - le Compose Admin (`docker-compose.prod.yml` → service admin)
  - le Compose n8n (`deploy/n8n/docker-compose.yml`)
- URLs webhook déjà référencées côté Admin :
  - N8N_PUBLICATION_WEBHOOK_URL = https://n8n.kiveclair.com/webhook/social-draft-approved
  - N8N_AGENT_CHAT_WEBHOOK_URL    = https://n8n.kiveclair.com/webhook/agent-chat
  - N8N_AGENT_CONTROL_WEBHOOK_URL = https://n8n.kiveclair.com/webhook/agent-control
- n8n reçoit les events HMAC `article.draft.approved.v1` et `social.draft.approved.v1`,
  puis déclenche le workflow "Recyclage d'Article" qui pousse vers Postiz
  (Postiz expose son API interne sur http://postiz:3000 au sein du réseau dokploy-network).

## 4. Validation
- https://n8n.kiveclair.com  → HTTP 200 (auth basique)
- https://postiz.kiveclair.com → HTTP 200
- Test signature : `curl -H "x-kiveclair-signature: sha256=..." ...`

## 5. Mise en pause des agents
Après les tests, remettre les 12 agents en `desiredStatus=paused` via
POST /api/agents/command (action=pause) depuis l'Admin, ou directement :
`UPDATE agent_control_state SET desired_status='paused' WHERE desired_status<>'paused';`
