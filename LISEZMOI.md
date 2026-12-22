# Mes Tâches — gestionnaire de tâches portable pour Windows 11

## Aide
- **Dans l'application** : touche **F1** (l'aide s'ouvre sur l'écran affiché) ou menu **❓ Aide** — sommaire, index, recherche, impression.
- **Guide_utilisateur_Mes_Taches.pdf** : le guide complet à imprimer ou partager.
- **MesTaches-Aide.chm** : la même aide au format Windows (si les pages sont blanches : clic droit → Propriétés → Débloquer).

## Installation (sans blocage Norton)
1. Créez un dossier, par ex. `C:\Outils\MesTaches`.
2. **Avant d'y mettre le programme**, excluez ce dossier dans Norton : Paramètres → Antivirus → Analyses et risques → Exclusions / Faibles risques → « Éléments à exclure de la détection Auto-Protect, … SONAR et Download Intelligence » → Configurer → Ajouter des dossiers.
3. Enregistrez le .zip **dans ce dossier**, décompressez-le, lancez `MesTaches.exe`.
4. Configuration → Général → « Créer un raccourci sur le Bureau » (icône Mes Tâches).

Si vous aviez déjà des données : copiez votre ancien dossier `MesTaches-data` à côté de `MesTaches.exe`.

**Mises à jour** : quittez l'appli, téléchargez la nouvelle version depuis https://github.com/DevAppDec91/Suivi-tache/releases **dans le dossier exclu**, décompressez-la par-dessus (le dossier `MesTaches-data` est conservé), relancez. Pour la 3.2.0, remplacez **tout le dossier** (nouveau moteur Electron), pas seulement `resources\app.asar`.

## En arrière-plan
- Fermer la fenêtre ne quitte pas l'application : elle reste dans la **zone de notification** (près de l'horloge ; si l'icône est masquée, cliquez sur `^` et glissez-la dans la barre). L'icône affiche un point rouge s'il y a des tâches en retard ou dues aujourd'hui.
- Clic gauche sur l'icône : ouvrir/masquer. Clic droit : menu (Tâches, Gantt, Liens, widget, synchro Outlook, Quitter).
- **Widget flottant** (option) : petite fenêtre toujours visible avec les tâches en retard, du jour et des prochains jours + réunions du jour.
- Configuration → « Lancer automatiquement au démarrage de Windows ».

## Écrans
| Écran | Contenu |
|---|---|
| ☀ Ma journée | Les tâches choisies pour aujourd'hui + suggestions (en retard, dues aujourd'hui/demain, priorité haute, restées de la veille) et réunions du jour |
| Tâches | Liste avec priorité ⚑, étiquettes @, étapes ☑, récurrence 🔁, jalon ◆ ; barre d'**ajout rapide** ; filtres (thème, étiquette, priorité) et **filtres enregistrés** ; **sélection multiple** (Ctrl+clic / Maj+clic / Ctrl+A) pour terminer, déplacer, changer thème/priorité, archiver ou supprimer en lot |
| Kanban | Colonnes À faire / En cours / Terminé (ou par priorité, par thème) ; glisser-déposer les cartes |
| Calendrier | Vue mois avec échéances, réunions, jours non travaillés et récurrences à venir ; glisser une tâche sur un autre jour, double-clic pour créer |
| Planning (Gantt) | 4 semaines par défaut, défilement infini, glisser les barres (corps / début / fin), clic droit = couleur et aspect, ◆ jalons, récurrences futures en pointillés, congés/RTT/fériés colorés, **export PDF / PNG / impression** |
| Liens utiles | Dossiers, fichiers, applis, sites web classés par thème |
| Statistiques | Terminées par semaine, échéances à venir, respect des délais, répartition par thème et priorité |
| Archives / Configuration | Restauration ; tous les réglages |

## Travail en équipe
- **Configuration → 👥 Équipe** : composez l'équipe (nom, initiales, couleur, fonction, e-mail ; cochez « Moi »).
- **Attribuer** une tâche à une ou plusieurs personnes (fiche, ajout rapide `+Marie`, sélection multiple, Kanban par personne).
- **Sous-tâches** : onglet 🧩 de la fiche — chaque sous-tâche a son responsable, ses dates et son avancement ; la tâche principale avance (et se termine) avec elles.
- **Hiérarchie** (Configuration → 🏛 Hiérarchie) : 4 niveaux N+1 à N+4 formant le groupe « 🏛 Hiérarchie ».
- **📝 Note associée** : case sur chaque tâche (fiche, bouton 📝 de la ligne, sélection multiple) → crée une sous-tâche « Note associée » attribuée directement à la hiérarchie.
- **Thèmes** : « ＋ Nouveau thème… » dans toutes les listes de thèmes, bouton dans Liens utiles, `#NouveauThème` dans l'ajout rapide.
- **Suivi** : filtre personne / « Mes tâches » partout, Kanban et Gantt **par personne**, tableau **Charge de l'équipe** dans les Statistiques, colonnes Responsable / Tâche parente dans Excel.

## Version partagée (équipe)
Toute l'équipe travaille sur les mêmes tâches, le même planning, les mêmes absences, documents et liens communs, grâce à un **dossier commun** (partage réseau ou dossier SharePoint/OneDrive synchronisé) où chacun peut lire et écrire. Aucun serveur à installer.
1. **Le responsable** : Configuration → onglet **🤝 Partage** → choisir le dossier → *Activer la version partagée…* → *Créer l'espace d'équipe*. Puis Configuration → Équipe : cocher **Resp.** pour les responsables et renseigner le **matricule** de chaque personne (ex. MD123456 : c'est aussi l'identifiant de sa session Windows).
2. **Chaque collègue** : même chemin, même dossier → *Rejoindre*.
- **Mon espace** (sur votre poste) : Ma journée, Mes tâches (attribuées à moi ou à un de mes groupes, et mes tâches privées 🔒), Mails à traiter, Mes rendez-vous, Mes liens. Tous les réglages d'apparence et d'organisation restent personnels.
- **Équipe** (dossier commun) : tâches d'équipe, Kanban, calendrier, planning, absences, documents utiles, liens communs, carnet d'adresses, équipe, hiérarchie, groupes, thèmes.
- Tout le monde ajoute et modifie les tâches d'équipe, mais ces changements sont **soumis à l'approbation** d'un responsable (menu ✅ Approbations) ; seuls les **responsables attribuent** les tâches, suppriment, archivent et gèrent l'équipe. Chaque modification est tracée (🕘 Historique) et les suppressions vont dans une **corbeille** restaurable.
- **Absences et contraintes** : journée en 5 créneaux (8 h 30 – 17 h, réglable), liste des absences/contraintes dans Configuration → 🌴 Absences, commentaire, coche « pris en compte » par un responsable, feuille d'absence PDF (modèle provisoire).
- Hors réseau, l'application continue avec la dernière version connue ; les modifications partent au retour du réseau.
- Une modification qui n'arrive pas à être écrite dans le dossier commun n'est jamais perdue (nouvel essai automatique). Un responsable enregistre chaque semaine une **sauvegarde** de l'espace d'équipe (sous-dossier `sauvegardes`, 8 semaines).
- Les droits (responsables, approbation) sont vérifiés par l'application : pour une vraie protection, limitez aussi les **droits NTFS** du dossier commun aux membres de l'équipe.

## Fiche d'une tâche
Priorité, étiquettes, jalon, Ma journée, couleur de barre + onglets :
- **☑ Étapes** : liste à cocher, l'avancement se calcule tout seul (toutes cochées = tâche terminée).
- **🔁 Récurrence** : case « Tâche récurrente », date de début, fréquence (jour, jour ouvré, semaine avec choix des jours, 2 semaines, mois — le 15 / le 3e mardi / le dernier vendredi / le dernier jour —, trimestre, semestre, année, ou personnalisée « tous les N … »), fin (jamais / à une date / après N fois), report au jour ouvré suivant. Aperçu des prochaines dates. Quand on coche une occurrence, la suivante est créée.
- **🔔 Rappels** : rappels à date et heure précises (1 h avant, la veille, date libre…).
- **📎 Pièces jointes** : fichiers, dossiers, liens web (glisser-déposer possible).
- **💬 Notes** : journal de suivi horodaté.
- **🧩 Enregistrer comme modèle** : réutilisable via le bouton ▾ à côté de « Nouvelle tâche ».

## Ajout rapide (langage naturel)
Barre en haut de l'écran Tâches, ou depuis **n'importe quel programme** avec le raccourci **Ctrl+Alt+T** (modifiable).
Exemples : `Rapport vendredi 16h #Travail @client !!` · `Payer loyer le 5 chaque mois` · `Appeler Paul demain 9h30 ma journée` · `Relancer devis dans 2 semaines !!!`
(`#thème`, `@étiquette`, `!` basse / `!!` moyenne / `!!!` haute, `chaque lundi`, `tous les mois`, `chaque trimestre`…)

## Jours non travaillés (Configuration)
Jours de week-end, jours fériés français (option Alsace-Moselle), **périodes** de vacances / congés / repos, et **jours fixes** : RTT ou repos « tous les N semaines à partir du … » ou « le Nième jour X du mois » (ex. RTT un vendredi sur deux, repos le dernier mercredi du mois).

## Raccourcis clavier
Ctrl+N nouvelle tâche · Ctrl+F rechercher · **Ctrl+Z annuler / Ctrl+Y rétablir** · Ctrl+A tout sélectionner · Suppr supprimer la sélection · Échap désélectionner

## Rappels
Rappels J-7, J-3, J-1 et jour J (modifiables), à l'heure choisie, + rappel quotidien des retards et rappel des réunions X min avant.
La fenêtre de rappel permet : ✔ Terminé, ⏰ Rappeler plus tard (15 min, 1 h, 4 h, demain), Ouvrir.

## Import Excel
Configuration → **Importer un fichier Excel…** (.xlsx, .xls, .csv). Les colonnes sont détectées automatiquement (Tâche, Début, Échéance, Avancement, Description, Thème, Statut) et modifiables avant import, avec un aperçu. Modes : fusionner / ajouter / remplacer. Un **modèle** est téléchargeable.

## Outlook
- **Outlook classique** (installé sur le PC) : lecture directe du calendrier par défaut.
  - **Mails signalés** (drapeau) → tâches automatiquement ; bouton 📧 pour rouvrir le mail ; tâche terminée ⇒ drapeau terminé dans Outlook.
  - **Échéances → calendrier Outlook** : vos échéances sont ajoutées (catégorie « Mes Tâches », sans rappel Outlook) et tenues à jour.
- **Export .ics** des échéances : importable dans tout agenda (nouvel Outlook, Google…).
- **Nouvel Outlook / Outlook web** : publiez votre calendrier (Outlook web → Paramètres → Calendrier → Calendriers partagés → Publier) et collez le lien **ICS** dans la configuration.

## Recompiler depuis les sources
```
npm install
npm start          # lancer en développement
npm run dist       # produit dist/MesTaches-1.0.0-portable.exe
```
