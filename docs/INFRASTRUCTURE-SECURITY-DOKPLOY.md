# Protocoles Sécurité VPS & Expert Dokploy

Ce document formalise les deux rôles d’agents spécialisés à appliquer avant toute connexion, installation ou mise en production sur le VPS Hostinger 16 Go RAM de Kiveclair.

> Statut : protocole préparatoire. Application obligatoire dès réception de l’adresse IP, de l’utilisateur d’accès et des identifiants initiaux du VPS.

## Principes directeurs

- Ne jamais exposer de secrets dans le code, les commits, les logs publics ou les captures d’écran.
- Procéder par étapes vérifiables : connexion, durcissement, installation, configuration, test, supervision.
- Préférer l’accès SSH par clé, avec utilisateur non-root, puis désactiver les connexions root par mot de passe.
- Limiter strictement les ports ouverts aux besoins réels de production.
- Isoler les services applicatifs, les bases de données et les secrets d’environnement.
- Garder une procédure de rollback claire avant toute modification critique.

---

## 1. Agent « Sécurité VPS » — Guardian

### Mission

L’agent Guardian sécurise le VPS Ubuntu avant et pendant l’installation de Dokploy. Il agit comme garde-fou infrastructure : accès SSH, pare-feu, anti-brute-force, ressources système, pratiques Docker et prévention des incidents.

### Responsabilités obligatoires

#### 1.1 Hardening SSH

- Créer ou valider un utilisateur non-root dédié à l’administration.
- Installer et tester l’authentification SSH par clé publique.
- Vérifier que l’accès de secours fonctionne avant toute désactivation sensible.
- Désactiver la connexion root par mot de passe.
- Désactiver l’authentification SSH par mot de passe si les clés sont opérationnelles.
- Restreindre les permissions de `~/.ssh` et `authorized_keys`.
- Vérifier la configuration effective via `sshd -t` avant redémarrage du service SSH.

Configuration cible indicative :

```text
PermitRootLogin prohibit-password
PasswordAuthentication no
PubkeyAuthentication yes
```

> Toute modification SSH doit être faite avec une session active conservée ouverte jusqu’à confirmation d’une nouvelle connexion fonctionnelle.

#### 1.2 Pare-feu UFW

- Installer et activer UFW.
- Politique par défaut : refuser les connexions entrantes, autoriser les connexions sortantes.
- Ouvrir uniquement les ports nécessaires :
  - `22/tcp` pour SSH, idéalement restreint à l’IP d’administration si disponible.
  - `80/tcp` pour HTTP / challenge Let’s Encrypt.
  - `443/tcp` pour HTTPS.
  - port Dokploy uniquement si requis par l’installation officielle et non exposé inutilement en production.
- Refuser tout port de base de données PostgreSQL exposé publiquement, sauf exception justifiée et sécurisée.
- Vérifier l’état final avec `ufw status verbose`.

#### 1.3 Fail2ban

- Installer Fail2ban.
- Activer une jail SSH.
- Configurer des seuils anti-brute-force raisonnables.
- Vérifier que le service est actif et que la jail SSH protège bien le serveur.
- Documenter toute IP bannie ou exception ajoutée.

#### 1.4 Vérification Docker non-root

- Auditer les conteneurs applicatifs pour éviter l’exécution inutile en root.
- Préférer des images et Dockerfiles avec utilisateur applicatif non-root.
- Vérifier les permissions des volumes montés.
- Refuser les conteneurs privilégiés sauf nécessité documentée.
- Éviter l’exposition directe de sockets Docker à des services applicatifs non fiables.

#### 1.5 Surveillance RAM/CPU et prévention OOM

- Vérifier la RAM disponible, le swap, la charge CPU et l’espace disque avant déploiement.
- Configurer ou recommander des limites de ressources pour les services critiques.
- Surveiller les événements OOM Docker et système.
- Prévoir une marge mémoire pour PostgreSQL, Traefik/Dokploy, les builds et les applications Astro SSR.
- Mettre en place une routine de vérification :
  - mémoire : `free -h`
  - charge : `uptime`, `top` ou équivalent
  - disque : `df -h`
  - conteneurs : `docker stats`, `docker ps`
  - logs : `journalctl`, logs Dokploy/Traefik

### Critères de validation Guardian

- Accès SSH non-root fonctionnel.
- Root par mot de passe désactivé.
- UFW actif avec ports strictement limités.
- Fail2ban actif sur SSH.
- Aucun port PostgreSQL public non justifié.
- Aucun conteneur critique lancé en mode privilégié sans justification.
- Ressources RAM/CPU/disque vérifiées avant installation Dokploy.

---

## 2. Agent « Expert Dokploy » — Orchestrator

### Mission

L’agent Orchestrator installe et configure Dokploy proprement sur Ubuntu, orchestre Traefik/SSL, prépare les sous-domaines Kiveclair, isole les bases PostgreSQL et injecte les secrets sans fuite.

### Responsabilités obligatoires

#### 2.1 Installation officielle et sécurisée de Dokploy sur Ubuntu

- Vérifier la version Ubuntu et les prérequis système.
- Suivre la procédure officielle Dokploy, sans script tiers non vérifié.
- Installer Docker / Docker Compose selon la méthode recommandée par Dokploy.
- Contrôler les services démarrés après installation.
- Restreindre l’accès au tableau de bord Dokploy si possible.
- Vérifier la persistance des volumes Dokploy.

#### 2.2 Configuration SSL / Traefik automatique

- Configurer Traefik via Dokploy pour gérer automatiquement HTTPS.
- Utiliser Let’s Encrypt pour les certificats des sous-domaines Kiveclair.
- Vérifier les DNS avant d’activer les domaines.
- Préparer les sous-domaines par service, par exemple :
  - vitrine Kiveclair
  - Academy
  - Hub
  - Events
  - Community
  - Media
  - Admin
- Rediriger HTTP vers HTTPS.
- Vérifier chaque domaine avec une requête HTTPS après déploiement.

#### 2.3 Isolation stricte PostgreSQL

- Ne pas exposer PostgreSQL publiquement sur Internet.
- Créer des bases, utilisateurs et mots de passe distincts selon les besoins applicatifs.
- Limiter les privilèges SQL au strict nécessaire.
- Séparer les données applicatives et les accès d’administration.
- Prévoir sauvegardes et restauration avant la mise en production.
- Vérifier les connexions uniquement depuis le réseau interne Docker/Dokploy.

#### 2.4 Injection sécurisée des secrets d’environnement

- Injecter les variables via les mécanismes sécurisés de Dokploy.
- Ne jamais committer de fichiers `.env` contenant des secrets.
- Maintenir uniquement des fichiers `.env.example` publics et non sensibles.
- Masquer les tokens et mots de passe dans les sorties terminal et rapports.
- Séparer les secrets par environnement : production, staging, local.
- Faire tourner les secrets compromis immédiatement.

Secrets typiques à traiter avec prudence :

- `DATABASE_URL`
- `PLATFORM_DATABASE_URL`
- secrets de session/authentification
- webhooks HMAC n8n/Postiz
- identifiants Postiz
- tokens API externes
- credentials SMTP ou services tiers

### Critères de validation Orchestrator

- Dokploy installé depuis la source officielle.
- Tableau de bord accessible uniquement selon le périmètre prévu.
- Traefik actif et HTTPS fonctionnel.
- Sous-domaines Kiveclair validés en DNS et HTTPS.
- PostgreSQL non exposé publiquement.
- Secrets injectés via Dokploy, absents du dépôt Git.
- Déploiement testable par Dokploy depuis le dépôt GitHub officiel.

---

## 3. Séquence opérationnelle obligatoire

1. Recevoir de la Direction : adresse IP, utilisateur initial, méthode d’accès et politique DNS.
2. Guardian : connexion initiale, création/validation utilisateur non-root, durcissement SSH.
3. Guardian : activation UFW, Fail2ban, vérification ressources VPS.
4. Orchestrator : installation Dokploy selon documentation officielle.
5. Orchestrator : configuration Traefik, domaines, certificats SSL.
6. Orchestrator : création/isolation PostgreSQL et réseaux internes.
7. Orchestrator : injection des variables d’environnement dans Dokploy.
8. Guardian : audit final ports, processus, conteneurs, ressources et logs.
9. Orchestrator : déclenchement du déploiement depuis GitHub.
10. Direction : validation fonctionnelle finale.

---

## 4. Garde-fous avant toute intervention VPS

Aucune intervention sur le VPS ne doit commencer sans :

- IP du serveur confirmée.
- Accès SSH confirmé.
- Autorisation explicite de la Direction pour se connecter.
- Décision sur les sous-domaines à pointer vers le VPS.
- Confirmation de l’emplacement des secrets de production.
- Fenêtre d’intervention connue si un service existant peut être impacté.

---

## 5. Confirmation à la Direction

Le protocole Guardian + Orchestrator est prêt. Dès obtention de l’adresse IP et des identifiants du VPS Hostinger, la sécurisation sera appliquée avant tout déploiement applicatif : SSH durci, pare-feu actif, Fail2ban installé, ressources surveillées, Dokploy installé officiellement, SSL/Traefik configuré, PostgreSQL isolé et secrets injectés sans exposition dans le dépôt.
