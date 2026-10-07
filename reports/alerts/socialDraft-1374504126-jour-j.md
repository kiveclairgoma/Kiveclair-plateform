# Alerte interne — rappel meetup Jour J bloqué

- Clé idempotente : `socialDraft:1374504126:jour-j`
- Agent : LaCroix
- Contrôle effectué : samedi 8 août 2026 à 15:39 (heure du runner)
- Date visée : samedi 8 août 2026
- Gravité : haute
- Statut : action humaine requise

## Élément trouvé sur Events

- Référence publique : `1374504126`
- Type affiché : meetup
- Pilier affiché : IA
- Titre affiché : « Créer votre premier agent IA qui fonctionne vraiment, on le fait ensemble sans rien coder »
- Date affichée : samedi 8 août 2026
- Lieu affiché : « Goma — Goma (Nord-Kivu) »
- URL : https://events.kiveclair.com/evenement/1374504126

## Blocage de validation

Le runner n’a pas accès à PostgreSQL de production : Docker local est indisponible, le port PostgreSQL du VPS n’est pas exposé et l’accès SSH disponible a été refusé. Il est donc impossible de confirmer dans `evenement` qu’un événement du jour porte réellement le statut `approved`.

L’identifiant public `1374504126` correspond au format dérivé des entrées Agenda/Teem. L’implémentation Events peut exposer ces entrées tant qu’elles ne sont pas annulées, sans prouver une validation éditoriale dans `evenement`.

Les données indispensables au rappel restent insuffisantes :

- horaire non indiqué ;
- adresse physique précise non indiquée ;
- intervenant non indiqué ;
- lien d’inscription absent ;
- affiche annoncée « à venir ».

La page publique qualifie désormais l’élément d’« événement passé », mais ce libellé est calculé à partir d’une date Teem normalisée à midi UTC et ne confirme ni l’heure réelle ni la tenue de l’activité.

## Action appliquée

Aucun texte public n’a été finalisé avec des données supposées. Aucun brouillon social n’a été inséré, approuvé, transmis à n8n/Postiz, planifié ou publié. La validation humaine reste intacte.

## Action humaine demandée

Confirmer dans Admin l’existence de l’événement dans `evenement`, son statut `approved`, son horaire et son adresse physique précise. Après correction, relancer le rappel avec la même clé `socialDraft:1374504126:jour-j` afin d’éviter tout doublon.
