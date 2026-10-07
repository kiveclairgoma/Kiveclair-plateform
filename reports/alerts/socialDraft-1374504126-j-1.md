# Alerte interne — rappel meetup J-1 bloqué

- Clé idempotente : `socialDraft:1374504126:j-1`
- Agent : LaCroix
- Contrôle effectué : vendredi 7 août 2026 à 16:01 (UTC+02:00)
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

La page publique ne permet pas d’établir que cet élément est un meetup réellement approuvé dans `evenement`. Son identifiant public est dérivé d’une entrée Agenda/Teem, et l’implémentation Events expose les entrées Teem tant qu’elles ne sont pas annulées, y compris lorsqu’elles ne portent pas une validation éditoriale explicite.

Les données indispensables au rappel sont également absentes ou insuffisantes :

- heure non indiquée ;
- adresse physique précise non indiquée ;
- intervenant non indiqué ;
- lien d’inscription absent ;
- affiche annoncée « à venir ».

## Action appliquée

Aucun texte public n’a été finalisé avec des données supposées. Aucun brouillon Postiz n’a été créé, modifié, approuvé, planifié ou publié.

## Action humaine demandée

Confirmer dans Admin le statut réellement validé, l’heure, l’adresse physique, l’intervenant, le lien d’inscription et l’affiche. Après correction, relancer le rappel avec la même clé `socialDraft:1374504126:j-1` afin d’éviter tout doublon.
