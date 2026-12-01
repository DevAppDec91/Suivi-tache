# Politique de confidentialité

Ce programme ne transfère aucune information vers d'autres systèmes en réseau, sauf si l'utilisateur le demande expressément.

## Données enregistrées

Toutes les données (tâches, liens, documents utiles, carnet d'adresses, réglages, équipe, hiérarchie) sont enregistrées **uniquement sur votre ordinateur**, dans le dossier `MesTaches-data` situé à côté du programme. Ce dossier contient aussi des sauvegardes quotidiennes, 14 jours étant conservés. Il n'y a ni compte utilisateur, ni télémétrie, ni statistiques d'usage, ni publicité, ni vérification automatique de mise à jour.

## Connexions et échanges, uniquement si vous les activez

| Fonction | Ce qui se passe |
|---|---|
| Liaison Outlook « classique » | Lecture locale du calendrier et des mails signalés, et écriture des échéances, par l'interface COM d'Outlook installée sur le PC. Aucune donnée ne quitte l'ordinateur par l'application. |
| Liaison Outlook « lien ICS » | Téléchargement du calendrier depuis l'adresse ICS que vous avez saisie, aux intervalles choisis. |
| Version partagée | Seulement si vous l'activez : les éléments communs (tâches d'équipe, absences, documents, liens communs, contacts, équipe) et l'historique des modifications (nom et identifiant Windows de l'auteur, date) sont écrits dans le dossier commun que vous choisissez, accessible aux personnes qui ont accès à ce dossier. Rien n'est envoyé ailleurs. |
| Carnet d'adresses | Lecture locale de l'annuaire Outlook (fenêtre « Sélectionner des noms », recherche) par l'interface COM, uniquement quand vous cliquez sur ces boutons. Les personnes choisies sont enregistrées dans `MesTaches-data`. |
| Envoi de documents | Création d'un mail dans Outlook (ou dans votre messagerie par défaut) avec les destinataires, le texte, les liens et pièces jointes que vous choisissez. L'envoi est fait par votre messagerie, après votre vérification sauf si vous désactivez cette option. |
| Liens utiles, pièces jointes | Ouverture du site, du fichier ou du dossier quand vous cliquez dessus. |
| Exports (Excel, ICS, PDF, PNG, sauvegarde) | Fichiers écrits à l'emplacement que vous choisissez. |

## Suppression

Pour supprimer toutes les données, quittez l'application puis supprimez le dossier `MesTaches-data`.
