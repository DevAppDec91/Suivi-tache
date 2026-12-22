# Mes Tâches — suivi de tâches pour Windows

Gestionnaire de tâches **portable** pour Windows 10/11 (sans installation), pensé pour le suivi du travail personnel et d'équipe. L'application tourne discrètement en arrière-plan, rappelle les échéances et offre plusieurs vues : liste, « Ma journée », Kanban, calendrier et diagramme de Gantt.

![Écran principal](docs/captures/tasks.png)

## Fonctionnalités

| Domaine | Détail |
|---|---|
| **Tâches** | Échéance (date + heure), avancement, priorité, thème, étiquettes, étapes, pièces jointes, notes datées, jalons, modèles réutilisables |
| **Tâches récurrentes** | Jour, jour ouvré, semaine (jours au choix), 2 semaines, mois (le 15, le 3ᵉ mardi, le dernier vendredi…), trimestre, semestre, année, personnalisée ; fin de récurrence (date ou nombre) ; report au jour ouvré suivant |
| **Équipe** | Composition de l'équipe, attribution des tâches, **sous-tâches attribuées**, avancement calculé, charge par personne |
| **Hiérarchie** | 4 niveaux (N+1 à N+4) formant un groupe d'attribution ; case **« Note associée »** qui crée une sous-tâche pour la hiérarchie |
| **Rappels** | J-7, J-3, J-1, jour J, retards, rappels à l'heure près, report (15 min, 1 h, demain…) |
| **Vues** | Ma journée, liste filtrable (filtres enregistrés), Kanban (statut / personne / priorité / thème), calendrier mensuel, Gantt 4 semaines avec défilement infini, glisser-déposer, export PDF/PNG |
| **Jours non travaillés** | Fériés français (option Alsace-Moselle), vacances, repos, **RTT fixes** (un vendredi sur deux, dernier mercredi du mois…) |
| **Outlook** | Réunions (Outlook classique ou lien ICS), **mails signalés → tâches**, envoi des échéances dans le calendrier, export .ics |
| **Excel** | Import avec détection des colonnes (dont Responsable et Tâche parente), export, modèle |
| **Liens utiles** | Dossiers, fichiers, applications et sites web classés par thème ; affichage personnalisable (taille et position des encarts, intitulés, chemins visibles ou non, liens masqués) |
| **Version partagée** | Dossier commun (réseau ou SharePoint/OneDrive) pour toute l'équipe, sans serveur : tâches d'équipe, planning, **absences**, documents et liens communs ; **espace personnel** (mes tâches, tâches privées, mails à traiter, rendez-vous, mes liens) et réglages personnels ; responsables, historique, corbeille, hors connexion |
| **Documents utiles** | Fichiers et/ou liens à consulter ; **envoi par mail** (pièce jointe, lien, emplacement) et **transfert rapide** vers les favoris ou groupes du **carnet d'adresses** (alimenté par l'annuaire Outlook) |
| **Ajout rapide** | En langage naturel, depuis n'importe quel programme (`Ctrl+Alt+T`) : `Rapport vendredi 16h #Travail +Marie !! chaque mois` |
| **Aide** | Aide intégrée (F1) type CHM, fichier `.chm` et guide utilisateur PDF |

<p>
<img src="docs/captures/gantt.png" width="49%" alt="Gantt">
<img src="docs/captures/kanban-team.png" width="49%" alt="Kanban par personne">
<img src="docs/captures/modal-subs.png" width="49%" alt="Sous-tâches attribuées">
<img src="docs/captures/calendar.png" width="49%" alt="Calendrier avec congés et RTT">
</p>

## Installation

1. Téléchargez la dernière version depuis la page [Releases](https://github.com/DevAppDec91/Suivi-tache/releases).
2. Décompressez-la dans un dossier de votre choix (ex. `C:\Outils\MesTaches`) et lancez `MesTaches.exe`.
3. Vos données sont enregistrées dans le dossier `MesTaches-data`, à côté du programme (sauvegarde automatique quotidienne).

> **Antivirus (Norton « Unproven », SmartScreen).** Tant que les versions ne sont pas signées, certains antivirus bloquent le programme par réputation. Excluez le dossier du programme **avant** d'y télécharger le fichier : voir le [guide d'installation](LISEZMOI.md). Les versions signées via SignPath (voir plus bas) ne sont pas concernées.

Mise à jour : décompressez la nouvelle version par-dessus l'ancienne ; le dossier `MesTaches-data` est conservé.

## Compiler depuis les sources

Prérequis : [Node.js](https://nodejs.org) 20 ou plus récent.

```bash
npm ci
npm start             # lancer en développement
npm run check         # vérification syntaxique
npm run build:win     # dist/win-unpacked/MesTaches.exe (sous Windows)
npm run build:chm     # aide .chm (nécessite chmcmd ou hhc)
```

Les versions publiées sont compilées par [GitHub Actions](.github/workflows/release.yml) à partir des tags `v*` de ce dépôt.

## Structure

```
main.js                 processus principal (fenêtres, zone de notification, rappels, Outlook, Excel, export)
preload.js              pont sécurisé entre l'interface et le processus principal
renderer/               interface (HTML/CSS/JS), widget, fenêtre de rappel, ajout rapide
renderer/common.js      moteur partagé : récurrence, jours non travaillés, langage naturel, équipe
renderer/help/          contenu de l'aide (source unique pour F1, .chm et PDF)
tools/build-chm.js      génération du fichier d'aide Windows
```

## Signature du code

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

La signature est en cours de mise en place : voir la [politique de signature du code](CODE_SIGNING_POLICY.md). Tant qu'elle n'est pas active, les releases sont publiées sans signature.

## Confidentialité

Mes Tâches fonctionne entièrement en local et n'envoie aucune donnée sur Internet sans action de votre part : voir la [politique de confidentialité](PRIVACY.md).

## Licence

[MIT](LICENSE) © 2026 decmike91

## Autre application du dépôt : SPRE Terrain

Le dossier [`spre-terrain/`](spre-terrain/) contient **SPRE Terrain**, application Electron pour tablette tactile Windows (suivi des émissaires F7, requalification des barboteurs F11, zonage RP, stratégie de mesure / MIARO, outils de radioprotection). Elle est compilée et publiée de la même façon que Mes Tâches par le workflow `spre-terrain.yml`. Ses releases ont un tag `spre-vX.Y.Z`. Voir [`spre-terrain/LISEZMOI.md`](spre-terrain/LISEZMOI.md).

Le dossier [`apa-comptage/`](apa-comptage/) contient **APA Comptage** (APA 389), application Electron qui remplace le classeur APA-V3.xlsm : traitement des comptages APA des LB5500 (activités α/β, rapports PDF, fichiers XML SARA, envoi aux installations). Workflow `apa-comptage.yml`, releases au tag `apa389-vX.Y.Z`. Voir [`apa-comptage/LISEZMOI.md`](apa-comptage/LISEZMOI.md).

## Autre application du dépôt : Vecto Plans

Le dossier [`vecto-plans/`](vecto-plans/) contient **Vecto Plans**, application Electron portable pour Windows : vectorisation de plans de locaux PDF (plans DAO ou scannés), calques prédéfinis avec nommage automatique, fermeture automatique des portes, allègement, dessin et édition des nœuds façon Inkscape, textes, miniatures, tableau récapitulatif et export SVG type Inkscape. Elle est compilée et publiée par le workflow `vecto-plans.yml`. Ses releases ont un tag `plans-vX.Y.Z`. Voir [`vecto-plans/LISEZMOI.md`](vecto-plans/LISEZMOI.md).
