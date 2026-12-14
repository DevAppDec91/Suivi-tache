# Historique des versions

## 3.4.1
- Configuration → 🎨 Mon affichage → Affichage des liens : liste des **thèmes affichés** pour chaque page de liens (case à cocher par thème, avec son nombre de liens), boutons **Masquer les thèmes sans lien** et **Tout afficher**.

## 3.4.0 — Mon affichage
- Nouvel onglet **Configuration → 🎨 Mon affichage** (aussi accessible par le lien en bas du menu), avec des réglages personnels propres à chaque poste :
  - **14 thèmes** (7 sombres, 6 clairs, et Automatique qui suit Windows), couleur d'accentuation et couleur de fond au choix, motif du fond (dégradé, teinté, points, quadrillage, rayures), coins carrés ou arrondis, animations activées ou non ;
  - **11 polices** de Windows, **taille de l'interface** de 80 à 150 % (également avec Ctrl + molette, Ctrl +/−, Ctrl 0), densité compacte, normale ou aérée ;
  - **disposition** : menu à gauche, à droite, en haut ou en bas, avec texte ou en icônes seules ; panneaux de Ma journée et des Tâches à droite, à gauche, en dessous ou masqués ; compteurs et ajout rapide affichables ou non ; contenu pleine largeur ou centré ;
  - **menu et pages** : choix des pages affichées, de leur ordre et de la page d'accueil (une page précise, ou la dernière consultée) ;
  - **plannings et représentations** : présentation par défaut des Tâches, du Kanban, du Calendrier, des Absences et du Gantt (durée, regroupement, style des barres) ;
  - **affichage des liens** : éléments affichés pour chaque page de liens.
- Le réglage Sombre / Clair de l'onglet Général est repris automatiquement dans le nouveau choix de thème.

## 3.3.0 — matricule
- **Équipe et hiérarchie** : la colonne « Initiales » est remplacée par le **matricule** (1re lettre du prénom + 1re lettre du nom + 6 chiffres, ex. MD123456). Il suffit de taper les 6 chiffres, les lettres sont ajoutées d'après le nom ; le matricule complet peut aussi être saisi à la main. Le champ passe en rouge si le format n'est pas respecté ou si le matricule est déjà utilisé.
- Le matricule **remplace l'identifiant Windows** (colonne fusionnée) : il sert à reconnaître la session Windows de chacun en version partagée. Les identifiants déjà saisis sont repris ; ceux qui ne sont pas au format matricule apparaissent en rouge pour être corrigés.
- Ajout rapide : `+MD123456` attribue la tâche à la personne de ce matricule.

## 3.2.0 — corrections et sécurité (audit du code)
- **Version partagée — fiabilité** : une modification qui ne peut pas être écrite dans le dossier commun (fichier verrouillé, droits) n'est plus jamais perdue : elle est retentée automatiquement, signalée après plusieurs échecs, et peut être abandonnée depuis l'onglet Partage. Un élément supprimé ou rendu privé par un collègue n'est plus recréé par une modification simultanée sur un autre poste. Deux responsables qui créent l'espace en même temps ne s'écrasent plus (le second le rejoint).
- **Sauvegardes de l'équipe** : copie hebdomadaire de l'espace commun (8 semaines) et réintégration des éléments disparus (onglet Partage, responsables). Nettoyage automatique des propositions traitées (> 90 jours) et de la corbeille (> 180 jours).
- **Identité** : on ne peut plus se déclarer « Moi » à la place d'une personne dont l'identifiant Windows est renseigné ; les droits de responsable sont liés à la session Windows. Bandeau d'avertissement tant qu'aucun responsable n'a d'identifiant Windows.
- **Sécurité** : confirmation avant de lancer un programme ou un script ajouté par un collègue (lien commun, document, pièce jointe), lancement sans interpréteur de commandes, protection contre la navigation de l'application vers une page externe, couleurs du dossier commun vérifiées, lecture des fichiers Excel isolée dans un processus séparé (et interrompue au bout de 30 s), moteur **Electron 45** (correctifs de sécurité de Chromium) et options de durcissement de l'exécutable.
- **Données personnelles** : si le fichier de données est illisible au démarrage, la dernière sauvegarde quotidienne valide est restaurée automatiquement (le fichier abîmé est conservé) ; un échec d'enregistrement est signalé et retenté.
- Corrections : une mise à jour reçue de l'équipe n'efface plus une saisie en cours ; l'affichage d'une absence ne la modifie plus (plus de fausses modifications envoyées à l'équipe) ; Ctrl+F dans Mes tâches / Mails / Mes liens ; le réglage « Ne pas afficher le chemin » d'un lien commun est bien conservé ; recherche Outlook d'un nom avec apostrophe (O'Brien) ; dates des tâches d'exemple en heure locale.
- Tests automatiques (`npm test`) exécutés à chaque publication.
- Mise à jour : remplacer **tout le dossier** de l'application (nouveau moteur Electron) ; le dossier `MesTaches-data` est conservé.

## 3.1.0
- **Approbation des modifications** : les ajouts et modifications de tâches d'équipe par un membre deviennent des **propositions** (regroupées par tâche et par auteur), appliquées seulement quand un responsable les approuve. Menu **✅ Approbations** (avant → après, approuver, refuser avec motif, tout approuver), badge ⏳ sur les tâches, bloc d'approbation dans la fiche, « Mes propositions » et notification de la décision à l'auteur. Réglages : activer, nouvelles tâches, dispenses (avancement/étapes, terminer, notes/pièces jointes).
- **Attribution réservée aux responsables** (fiche, sous-tâches, sélection multiple, Kanban par personne, ajout rapide).
- **Absences et contraintes** : journée découpée en **créneaux** (par défaut 5, de 8 h 30 à 17 h, réglables), **liste des absences et des contraintes** dans Configuration → 🌴 Absences, saisie au créneau près (glisser), **commentaire**, coche **✔ pris en compte** par un responsable (retirée si la saisie change), absents et contraintes du jour.
- **📄 Feuille d'absence** en PDF (modèle provisoire, en attente du modèle officiel).

## 3.0.0 — version partagée
- **Version partagée** : un dossier commun (partage réseau, SharePoint/OneDrive synchronisé) réunit l'équipe, sans serveur. Un fichier par élément, fusion champ par champ des modifications simultanées, fonctionnement hors connexion avec envoi différé, cache local.
- **Mon espace** : Ma journée, **Mes tâches** (attribuées directement ou via un groupe, tâches privées 🔒), **Mails à traiter**, **Mes rendez-vous** (Outlook, création d'une tâche de préparation), **Mes liens**.
- **Équipe** : tâches d'équipe, Kanban / calendrier / planning / statistiques avec choix « équipe / mes tâches / équipe et privées », **planning des absences** (congés, RTT, formation, déplacement, maladie, télétravail ; absents du jour ; alerte dans la fiche), documents utiles, **liens communs**, carnet d'adresses commun.
- **Groupes de personnes** attribuables comme une personne.
- **Responsables** : suppression, archivage et gestion de l'équipe réservés ; **historique** des modifications (qui, quand, quels champs) ; **corbeille** de l'équipe restaurable.
- Identification automatique par la **session Windows** ; réglages d'apparence et d'organisation (Ma journée, couleurs, rappels, favoris, masquage et ordre des liens, encarts…) toujours personnels.
- Configuration : onglet **🤝 Partage** (créer, rejoindre, quitter en gardant une copie).
- Mise à jour depuis la 2.x : remplacer seulement `resources\app.asar` suffit (même moteur Electron). Sans activation du partage, l'application fonctionne comme avant.

## 2.7.0
- Liens utiles : disposition **colonnes libres** (par défaut) — les encarts s'empilent sans espace vide et se déplacent par glisser-déposer du titre vers n'importe quelle colonne, entre deux encarts ou en bas d'une colonne ; menu ⋯ « Colonne de gauche / de droite » ; « Répartir automatiquement ». La grille alignée reste disponible.
- Le chemin / l'adresse sous le nom des liens est masqué par défaut.

## 2.6.0
- Nouvel onglet **📑 Documents utiles** : chaque élément peut avoir un fichier, un lien, ou les deux ; thème, description, favori ; copie facultative dans `MesTaches-data\Documents` ; glisser-déposer (un dépôt sur un document le complète).
- **Envoi par mail** d'un ou plusieurs documents : destinataires À/Cc depuis le carnet, groupes, derniers destinataires ; pièce jointe, lien et/ou emplacement du fichier ; signature Outlook ; vérification avant envoi ou envoi direct. Messagerie par défaut (mailto) si Outlook classique est absent.
- **⚡ Transfert rapide** (▾ ou clic droit) vers les favoris, les groupes ou les derniers destinataires ; historique « Dernier envoi ».
- Configuration en **onglets**, dont **📇 Carnet d'adresses** : ajout depuis l'annuaire Outlook (fenêtre « Sélectionner des noms »), recherche Outlook, collage d'adresses, import de l'équipe ; favoris et groupes ; réglages et modèle de l'envoi de documents.
- Mise à jour depuis la 2.4.0 ou 2.5.0 : remplacer seulement `resources\app.asar` suffit (même moteur Electron).

## 2.5.0
- Liens utiles : bouton **⚙ Affichage** — intitulé de la page, taille des encarts (mini, compacte, normale, grande), nombre de colonnes ou largeur minimale, tri manuel ou alphabétique, affichage ou non des chemins, des icônes, du nombre de liens et des thèmes vides.
- Encarts : déplacement par glisser-déposer du titre ou par ▲ ▼, réduction/dépliage, largeur double, intitulé personnalisé (double-clic), masquage.
- Liens : clic droit pour renommer, changer l'icône (emoji), afficher ou non le chemin, masquer, copier l'adresse ; mêmes options dans la fiche du lien.
- Mise à jour depuis la 2.4.0 : remplacer seulement `resources\app.asar` suffit (même moteur Electron).

## 2.4.0
- Liens utiles et pièces jointes : un raccourci déposé ou choisi (`.lnk` du Bureau, favori Internet `.url`) est remplacé par sa **cible réelle** (programme + arguments + dossier de démarrage, dossier local ou réseau, document, adresse web).
- Conversion automatique des liens déjà enregistrés vers des raccourcis.
- Fiche d'un lien « Application » : champs Arguments et Dossier de démarrage.

## 2.3.1
- Données toujours enregistrées à côté du programme, quel que soit le nom de l'exécutable.
- Boutons « Créer un raccourci sur le Bureau » et « Ajouter au menu Démarrer ».
- Aide : procédure d'installation sans blocage antivirus (exclusion du dossier Norton).
- Publication sur GitHub, compilation par GitHub Actions, préparation de la signature SignPath.

## 2.3.0
- Hiérarchie à 4 niveaux (N+1 à N+4) formant le groupe d'attribution « Hiérarchie ».
- Case « Note associée » : crée une sous-tâche attribuée à la hiérarchie.
- Création de thèmes depuis toutes les listes, depuis les Liens utiles et par l'ajout rapide (`#NouveauThème`).

## 2.2.0
- Équipe : membres, « Moi », attribution des tâches, filtre par personne.
- Sous-tâches attribuées, avec avancement calculé et clôture automatique.
- Kanban et Gantt par personne, charge de l'équipe, colonnes Responsable et Tâche parente dans Excel.

## 2.1.0
- Aide intégrée de type CHM (F1 contextuel, sommaire, index, recherche), fichier `.chm` et guide PDF.

## 2.0.0
- Tâches récurrentes, étapes, priorités, rappels personnalisés, Ma journée, ajout rapide en langage naturel avec raccourci global.
- Jalons, export du Gantt en PDF/PNG, jours fériés, congés, repos et RTT fixes.
- Étiquettes et filtres enregistrés, Kanban, calendrier mensuel, statistiques.
- Mails Outlook signalés → tâches, envoi des échéances vers Outlook, export ICS.
- Pièces jointes, notes, sélection multiple, annuler/rétablir, modèles.

## 1.1.0
- Gantt : couleur et aspect des barres, déplacement du début, de la fin ou de la barre entière à la souris.

## 1.0.0
- Première version : tâches, rappels, archives, import Excel, Gantt, réunions Outlook, liens utiles, widget.
