'use strict';
/*
 * Contenu de l'aide de Mes Tâches — source unique pour :
 *  - la fenêtre d'aide intégrée (F1),
 *  - le fichier d'aide Windows .chm,
 *  - le guide utilisateur PDF.
 * Liens internes : [[id|texte]] · Images : {{img}}/fichier.png
 */
(function () {
  const P = [];
  const page = (id, title, parent, keywords, html) => P.push({ id, title, parent, keywords, html });

  // =====================================================================
  page('accueil', 'Bienvenue dans Mes Tâches', null, ['accueil', 'présentation', 'nouveautés', 'sommaire'], `
<p class="lead"><b>Mes Tâches</b> est un gestionnaire de tâches portable pour Windows 11. Il tourne discrètement en arrière-plan, vous rappelle vos échéances et vous donne une vue claire de votre travail : liste, journée, Kanban, calendrier et planning de Gantt.</p>
<figure><img src="{{img}}/tasks.png" alt="Écran principal"><figcaption>L'écran « Tâches » avec la barre d'ajout rapide et le panneau des réunions.</figcaption></figure>
<h2>Ce que vous pouvez faire</h2>
<div class="cards">
  <div class="cardh"><b>✔ Organiser</b>Tâches avec échéance, avancement, priorité, étiquettes, étapes, pièces jointes et notes. Voir [[taches|Tâches]] et [[fiche|Fiche d'une tâche]].</div>
  <div class="cardh"><b>🔁 Automatiser</b>Tâches récurrentes (hebdo, mensuelle, semestrielle…) et modèles réutilisables. Voir [[recurrence|Tâches récurrentes]].</div>
  <div class="cardh"><b>🔔 Ne rien oublier</b>Rappels J-7, J-1, jour J, retards et rappels à l'heure près. Voir [[rappels|Rappels]].</div>
  <div class="cardh"><b>▤ Planifier</b>Gantt sur 4 semaines, glisser-déposer, jalons, congés et RTT, export PDF. Voir [[gantt|Planning (Gantt)]].</div>
  <div class="cardh"><b>📅 Se synchroniser</b>Réunions Outlook, mails signalés, envoi des échéances dans l'agenda. Voir [[outlook|Outlook]].</div>
  <div class="cardh"><b>👥 Travailler en équipe</b>Composition de l'équipe, tâches et sous-tâches attribuées, charge par personne. Voir [[equipe|Travail en équipe]].</div>
  <div class="cardh"><b>🤝 Partager</b>Version partagée : tâches d'équipe, planning, absences, documents et liens communs dans un dossier commun, avec un espace personnel pour chacun. Voir [[partage|Version partagée]].</div>
  <div class="cardh"><b>🔗 Accéder vite</b>Liens vers dossiers, applications et sites classés par thème. Voir [[liens|Liens utiles]].</div>
</div>
<h2>Par où commencer ?</h2>
<ol><li>Lisez [[demarrage|Installation et démarrage]] (2 minutes).</li><li>Suivez la [[prise-en-main|prise en main en 5 étapes]].</li><li>Gardez sous la main la liste des [[raccourcis|raccourcis clavier]].</li></ol>
<p class="tip">Dans l'application, appuyez sur <kbd>F1</kbd> à tout moment : l'aide s'ouvre directement sur la page de l'écran affiché. Cette aide existe aussi en <b>guide PDF</b> (bouton « Guide PDF » de la fenêtre d'aide) et en fichier d'aide Windows <b>MesTaches-Aide.chm</b>.</p>`);

  // =====================================================================
  page('premiers-pas', 'Premiers pas', null, ['débuter'], '');
  page('demarrage', 'Installation et démarrage', 'premiers-pas', ['installation', 'portable', 'exe', 'smartscreen', 'norton', 'antivirus', 'quarantaine', 'démarrer', 'lancer'], `
<h2>Une application portable</h2>
<p>Mes Tâches ne s'installe pas : il suffit de copier le fichier <code>MesTaches-…-portable.exe</code> dans un dossier de votre choix (par exemple <code>D:\\Outils\\MesTaches\\</code>, un dossier OneDrive ou une clé USB) puis de double-cliquer dessus. Aucun droit administrateur n'est nécessaire.</p>
<p>Au premier lancement, un dossier <b>MesTaches-data</b> est créé à côté du programme. Il contient toutes vos données (voir [[donnees|Données et sauvegardes]]).</p>
<h2>Installer sans être bloqué par l'antivirus (Norton…)</h2>
<p>Le programme n'est pas signé numériquement et il est peu répandu : Norton le classe « <i>Unproven</i> » (Insight / Download Intelligence) et le met en quarantaine, alors qu'il ne contient rien de dangereux. Pour une installation <b>une fois pour toutes</b> :</p>
<ol class="steps">
<li><h3>Créez le dossier du programme</h3><p>Par exemple <code>C:\Outils\MesTaches</code> (ou un dossier de vos Documents).</p></li>
<li><h3>Excluez ce dossier dans Norton <u>avant</u> d'y copier le programme</h3><p>Norton → <i>Paramètres</i> → <i>Antivirus</i> → onglet <i>Analyses et risques</i> → rubrique <i>Exclusions / Faibles risques</i> → ligne « <b>Éléments à exclure de la détection Auto-Protect, du contrôle de script, de la protection comportementale (SONAR) et de Download Intelligence</b> » → <i>Configurer</i> → <i>Ajouter des dossiers</i> → choisissez le dossier → OK → Appliquer. Norton précise qu'un fichier n'échappe à Download Intelligence que s'il est <b>téléchargé dans un dossier déjà exclu</b> : enregistrez donc le fichier .zip directement dans ce dossier.</p></li>
<li><h3>Décompressez le .zip dans ce dossier</h3><p>Puis lancez <code>MesTaches.exe</code>. Si SmartScreen s'affiche : <i>Informations complémentaires</i> → <i>Exécuter quand même</i>.</p></li>
<li><h3>Créez un raccourci</h3><p>[[configuration|Configuration]] → <i>Général</i> → <b>Créer un raccourci sur le Bureau</b> / <b>Ajouter au menu Démarrer</b> (avec l'icône de Mes Tâches).</p></li></ol>
<p>Si le fichier est déjà en quarantaine : Norton → <i>Sécurité</i> → <i>Historique</i> → affichez <i>Quarantaine</i> → sélectionnez l'élément → <i>Options</i> → <b>Restaurer et exclure ce fichier</b>. Vous pouvez aussi signaler le faux positif à Norton : <code>https://submit.norton.com</code> → <i>False positive</i>.</p>
<p class="tip">L'exclusion porte sur le <b>dossier</b> : les versions suivantes décompressées dans ce même dossier ne seront plus bloquées. Les versions officielles sont publiées sur <code>https://github.com/DevAppDec91/Suivi-tache/releases</code> ; dès que la signature SignPath sera active, le programme sera signé numériquement et ces précautions deviendront inutiles.</p>
<h2>Lancement automatique</h2>
<p>Dans [[configuration|Configuration]] → <i>Général</i>, cochez <b>Lancer automatiquement au démarrage de Windows</b>. Combinez avec <b>Démarrer réduite dans la zone de notification</b> pour que l'application soit active sans ouvrir de fenêtre.</p>
<h2>Mettre à jour</h2>
<ol><li>Quittez Mes Tâches (clic droit sur l'icône près de l'horloge → <b>Quitter</b>).</li>
<li>Téléchargez la nouvelle version (page <i>Releases</i> du projet GitHub) <b>dans le dossier exclu</b>, puis décompressez-la dans le même dossier en remplaçant les fichiers.</li>
<li>Relancez <code>MesTaches.exe</code>.</li></ol>
<p>Le dossier <b>MesTaches-data</b> (vos tâches, liens et réglages) n'est pas touché.</p>`);

  page('prise-en-main', 'Prise en main en 5 étapes', 'premiers-pas', ['tutoriel', 'découverte', 'premiers pas', 'exemple'], `
<ol class="steps">
<li><h3>Créez vos thèmes</h3><p>[[configuration|Configuration]] → <i>Thèmes de classement</i> : par exemple Travail, Administratif, Personnel. Chaque thème a une couleur, reprise partout (liste, Gantt, Kanban…).</p></li>
<li><h3>Ajoutez une tâche en une ligne</h3><p>Dans l'écran <b>Tâches</b>, tapez dans la barre <i>Ajout rapide</i> :<br><code>Préparer le budget vendredi 16h #Travail !!</code><br>puis <kbd>Entrée</kbd>. La date, l'heure, le thème et la priorité sont reconnus automatiquement (voir [[ajout-rapide|Ajout rapide]]).</p></li>
<li><h3>Détaillez-la si besoin</h3><p>Cliquez sur le titre pour ouvrir la [[fiche|fiche de la tâche]] : description, étapes, rappels, pièces jointes, récurrence…</p></li>
<li><h3>Planifiez votre journée</h3><p>Ouvrez <b>☀ Ma journée</b> et ajoutez les tâches proposées dans <i>Suggestions</i> (voir [[ma-journee|Ma journée]]).</p></li>
<li><h3>Laissez faire les rappels</h3><p>Fermez la fenêtre : l'application reste active près de l'horloge et vous préviendra à l'approche des échéances (voir [[rappels|Rappels]]).</p></li>
</ol>
<p class="tip">Pour importer d'un coup un planning existant, utilisez l'[[excel|import Excel]].</p>`);

  page('interface', 'L\'écran principal', 'premiers-pas', ['interface', 'menu', 'navigation', 'barre latérale', 'écran', 'thème sombre', 'thème clair'], `
<p>La fenêtre se compose d'une <b>barre latérale</b> (à gauche) et de la zone de travail.</p>
<table><tr><th>Menu</th><th>Rôle</th></tr>
<tr><td>☀ Ma journée</td><td>Les tâches choisies pour aujourd'hui. Le badge bleu indique leur nombre. → [[ma-journee|Ma journée]]</td></tr>
<tr><td>✔ Tâches</td><td>La liste complète, filtres et actions groupées. Le badge rouge = tâches en retard. → [[taches|Tâches]]</td></tr>
<tr><td>▥ Kanban</td><td>Tableau À faire / En cours / Terminé. → [[kanban|Kanban]]</td></tr>
<tr><td>📅 Calendrier</td><td>Vue mois. → [[calendrier|Calendrier]]</td></tr>
<tr><td>▤ Planning (Gantt)</td><td>Diagramme de Gantt. → [[gantt|Planning]]</td></tr>
<tr><td>🔗 Liens utiles</td><td>Raccourcis vers dossiers, applis, sites. → [[liens|Liens utiles]]</td></tr>
<tr><td>📑 Documents utiles</td><td>Documents et liens à consulter ou envoyer par mail. → [[documents|Documents utiles]]</td></tr>
<tr><td>📊 Statistiques</td><td>Indicateurs et graphiques. → [[statistiques|Statistiques]]</td></tr>
<tr><td>🗄 Archives</td><td>Tâches archivées. → [[archives|Archives]]</td></tr>
<tr><td>⚙ Configuration</td><td>Tous les réglages. → [[configuration|Configuration]]</td></tr>
<tr><td>❓ Aide</td><td>Ce manuel (ou <kbd>F1</kbd>).</td></tr></table>
<p>Le thème, les couleurs, la police, la taille et la place du menu se règlent dans [[affichage|Configuration → 🎨 Mon affichage]].</p>
<p class="tip">Fermer la fenêtre ne quitte pas l'application : elle continue dans la zone de notification. Pour quitter réellement : clic droit sur l'icône → <b>Quitter</b>. Voir [[widget|Zone de notification et widget]].</p>`);

  // =====================================================================
  page('gerer', 'Gérer ses tâches', null, ['tâches'], '');
  page('ma-journee', '☀ Ma journée', 'gerer', ['ma journée', 'aujourd\'hui', 'focus', 'suggestions', 'planifier la journée'], `
<figure><img src="{{img}}/myday.png" alt="Ma journée"></figure>
<p><b>Ma journée</b> est une liste courte des tâches sur lesquelles vous voulez vous concentrer <i>aujourd'hui</i>. Elle se vide naturellement chaque jour : les tâches non terminées restent dans la liste générale et vous sont reproposées le lendemain.</p>
<h2>Ajouter une tâche à Ma journée</h2>
<ul><li>Bouton <b>☀</b> à droite d'une tâche (écran Tâches) ;</li>
<li>bouton <b>＋</b> dans le panneau <b>Suggestions</b> (ou <i>Tout ajouter</i>) ;</li>
<li>case <b>☀ Ma journée</b> dans la [[fiche|fiche]] ;</li>
<li>en tapant une tâche dans la barre en bas de l'écran Ma journée, ou en ajoutant <code>ma journée</code> dans l'[[ajout-rapide|ajout rapide]].</li></ul>
<h2>Les suggestions</h2>
<p>Le panneau de droite propose, dans l'ordre : les tâches <b>restées d'un jour précédent</b>, <b>en retard</b>, dont l'échéance est <b>aujourd'hui</b> ou <b>demain</b>, et celles de <b>priorité haute</b>. Les réunions Outlook du jour sont aussi rappelées.</p>
<p>Une bannière signale si aujourd'hui est un [[jours-non-travailles|jour non travaillé]] (férié, congé, RTT…).</p>
<p class="tip">Le [[widget|widget flottant]] affiche aussi Ma journée en premier.</p>`);

  page('taches', '✔ La liste des tâches', 'gerer', ['liste', 'filtre', 'trier', 'tri', 'rechercher', 'recherche', 'étiquette', 'priorité', 'compteurs', 'avancement', 'terminer', 'cocher', 'filtres enregistrés'], `
<figure><img src="{{img}}/tasks-bulk.png" alt="Liste des tâches"><figcaption>Liste avec la barre d'ajout rapide, une sélection multiple et les étapes dépliées.</figcaption></figure>
<h2>Lire une ligne</h2>
<table><tr><th>Élément</th><th>Signification</th></tr>
<tr><td>Case à cocher</td><td>Marque la tâche terminée (une tâche [[recurrence|récurrente]] crée alors l'occurrence suivante).</td></tr>
<tr><td><span style="color:#ef4444">⚑</span> <span style="color:#f59e0b">⚑</span> <span style="color:#3b82f6">⚑</span></td><td>Priorité haute / moyenne / basse.</td></tr>
<tr><td>◆ 🔁 ☀ 📧 🔔 📎 💬</td><td>Jalon, récurrente, dans Ma journée, issue d'un mail Outlook (cliquer pour l'ouvrir), rappel programmé, pièces jointes, notes.</td></tr>
<tr><td>☑ 2/5</td><td>Étapes faites / total : cliquez pour les déplier et les cocher directement.</td></tr>
<tr><td>@étiquette</td><td>Cliquez pour filtrer sur cette étiquette.</td></tr>
<tr><td>Curseur</td><td>Avancement en %. À 100 % la tâche est terminée. Désactivé si la tâche a des étapes (calcul automatique).</td></tr>
<tr><td>Échéance</td><td>Date + état : <span style="color:#ef4444">En retard</span>, <span style="color:#f97316">Aujourd'hui</span>, <span style="color:#eab308">J-n (bientôt)</span>.</td></tr></table>
<h2>Compteurs</h2>
<p>Les cartes <i>En cours, En retard, Échéance aujourd'hui, Dans les 7 jours, Terminées</i> servent aussi de filtres : cliquez dessus.</p>
<h2>Filtrer et trier</h2>
<ul><li><b>Rechercher</b> (<kbd>Ctrl</kbd>+<kbd>F</kbd>) : cherche dans le titre, la description, les étiquettes et les étapes.</li>
<li>Listes <b>Thème</b>, <b>Étiquette</b>, <b>Priorité</b>.</li>
<li>Cliquez sur un en-tête de colonne (⚑, Tâche, Thème, Avancement, Échéance) pour trier ; un second clic inverse l'ordre.</li>
<li><b>✕ Effacer les filtres</b> remet tout à zéro.</li></ul>
<h2>Filtres enregistrés</h2>
<p>Réglez vos filtres puis choisissez <b>💾 Enregistrer le filtre actuel…</b> dans la liste <i>Filtres enregistrés</i>. Il suffira ensuite de le sélectionner pour le réappliquer. Renommer / supprimer : [[configuration|Configuration]] → <i>Modèles et filtres enregistrés</i>.</p>
<h2>Archiver</h2>
<p>Bouton 🗄 d'une ligne, ou <b>Archiver les terminées</b> en haut à droite. Voir [[archives|Archives]].</p>
<p class="tip">Pour agir sur plusieurs tâches à la fois, voir [[selection|Sélection multiple et annulation]].</p>`);

  page('fiche', 'La fiche d\'une tâche', 'gerer', ['fiche', 'modifier', 'créer', 'nouvelle tâche', 'description', 'échéance', 'heure', 'début', 'jalon', 'couleur', 'thème', 'étiquettes', 'priorité', 'modèle', 'pièce jointe', 'notes', 'journal'], `
<figure><img src="{{img}}/modal-steps.png" alt="Fiche tâche"></figure>
<p>Ouvrez la fiche en cliquant sur le titre d'une tâche (ou une barre du Gantt, une carte Kanban, un élément du calendrier). Nouvelle tâche : bouton <b>＋ Nouvelle tâche</b> ou <kbd>Ctrl</kbd>+<kbd>N</kbd>.</p>
<h2>Partie gauche : l'essentiel</h2>
<table>
<tr><td><b>Intitulé</b></td><td>Obligatoire.</td></tr>
<tr><td><b>Début / Échéance / Heure</b></td><td>La période de la tâche (barre du Gantt). L'heure est facultative. Un avertissement s'affiche si l'échéance tombe un [[jours-non-travailles|jour non travaillé]].</td></tr>
<tr><td><b>Thème</b></td><td>Classement et couleur.</td></tr>
<tr><td><b>Priorité</b></td><td>Aucune, basse, moyenne, haute.</td></tr>
<tr><td><b>Étiquettes</b></td><td>Mots-clés libres séparés par des virgules (ex. <code>client, urgent</code>).</td></tr>
<tr><td><b>Avancement</b></td><td>0 à 100 % (automatique s'il y a des étapes).</td></tr>
<tr><td><b>Couleur / aspect</b></td><td>Personnalise la barre dans le [[gantt-apparence|Gantt]].</td></tr>
<tr><td><b>◆ Jalon</b></td><td>Événement ponctuel (livraison, réunion clé) : affiché en losange dans le Gantt.</td></tr>
<tr><td><b>☀ Ma journée / ✔ Terminée</b></td><td>Raccourcis d'état.</td></tr>
<tr><td><b>📝 Note associée</b></td><td>Crée une sous-tâche « Note associée » attribuée à la hiérarchie. Voir [[equipe|Travail en équipe]].</td></tr>
<tr><td><b>👥 Attribuée à</b></td><td>Membres de l'équipe et/ou groupe 🏛 Hiérarchie.</td></tr></table>
<h2>Partie droite : les onglets</h2>
<ul>
<li><b>☑ Étapes</b> — voir [[etapes|Étapes]].</li>
<li><b>🔁 Récurrence</b> — voir [[recurrence|Tâches récurrentes]].</li>
<li><b>🔔 Rappels</b> — rappels à date et heure précises, voir [[rappels|Rappels]].</li>
<li><b>📎 Pièces jointes</b> — fichiers, dossiers ou liens web liés à la tâche : boutons <i>Fichier…</i>, <i>Dossier…</i>, <i>Lien web…</i> ou glisser-déposer depuis l'Explorateur (un raccourci est remplacé par sa cible). Le bouton ↗ les ouvre.</li>
<li><b>💬 Notes</b> — journal de suivi daté (« Appelé le fournisseur, relance lundi »). <kbd>Ctrl</kbd>+<kbd>Entrée</kbd> ajoute la note.</li></ul>
<h2>Boutons du bas</h2>
<ul><li><b>Supprimer</b> / <b>Archiver</b>.</li>
<li><b>📧 Ouvrir le mail</b> (tâches issues d'un [[outlook|mail Outlook signalé]]).</li>
<li><b>🧩 Enregistrer comme modèle</b> : mémorise titre, description, thème, priorité, étiquettes, étapes, durée, rappels et pièces jointes. Pour créer une tâche depuis un modèle : bouton <b>▾</b> à droite de <i>Nouvelle tâche</i>.</li></ul>
<p class="tip"><kbd>Entrée</kbd> dans un champ de la partie gauche enregistre ; <kbd>Échap</kbd> ferme sans enregistrer.</p>`);

  page('etapes', 'Étapes (sous-tâches)', 'gerer', ['étapes', 'sous-tâches', 'checklist', 'liste de contrôle', 'avancement automatique'], `
<p>Découpez une tâche en étapes à cocher. L'<b>avancement est calculé automatiquement</b> : 2 étapes cochées sur 4 = 50 %. Quand toutes les étapes sont cochées, la tâche est <b>terminée</b>.</p>
<h2>Dans la fiche</h2>
<p>Onglet <b>☑ Étapes</b> : tapez une étape dans <i>Nouvelle étape</i> puis <kbd>Entrée</kbd>. Chaque étape peut être cochée, renommée, remontée (↑) ou supprimée (✕).</p>
<h2>Directement dans la liste</h2>
<p>Cliquez sur le badge <b>☑ n/m</b> d'une tâche : les étapes se déplient sous la ligne, cochez-les ou ajoutez-en une nouvelle sans ouvrir la fiche.</p>
<p class="tip">Les étapes sont recopiées (décochées) à chaque nouvelle occurrence d'une [[recurrence|tâche récurrente]] et sont conservées dans les [[fiche|modèles]].</p>`);

  page('recurrence', '🔁 Tâches récurrentes', 'gerer', ['récurrence', 'récurrente', 'répétition', 'répéter', 'chaque semaine', 'chaque mois', 'trimestre', 'semestre', 'annuel', 'hebdomadaire', 'mensuel', 'fin de récurrence', 'jour ouvré', 'occurrence', 'série'], `
<figure><img src="{{img}}/modal-recur.png" alt="Récurrence"></figure>
<p>Une tâche récurrente se répète automatiquement : déclaration mensuelle, point hebdomadaire, contrôle semestriel…</p>
<h2>Créer une récurrence</h2>
<ol><li>Ouvrez la [[fiche|fiche]] de la tâche, onglet <b>🔁 Récurrence</b>.</li>
<li>Cochez <b>Tâche récurrente</b>.</li>
<li><b>Date de début</b> : date de la première occurrence.</li>
<li><b>Récurrence</b> : choisissez la fréquence :
<table><tr><th>Choix</th><th>Exemple</th></tr>
<tr><td>Chaque jour</td><td>tous les jours, week-end compris</td></tr>
<tr><td>Chaque jour ouvré</td><td>uniquement les jours travaillés (hors week-ends, fériés, congés, RTT)</td></tr>
<tr><td>Chaque semaine</td><td>cochez un ou plusieurs jours (ex. lundi et jeudi)</td></tr>
<tr><td>Toutes les 2 semaines</td><td>un lundi sur deux…</td></tr>
<tr><td>Chaque mois</td><td><i>le 15</i>, <i>le 3e mardi</i>, <i>le dernier vendredi</i> ou <i>le dernier jour du mois</i></td></tr>
<tr><td>Chaque trimestre / semestre / année</td><td>tous les 3, 6 ou 12 mois</td></tr>
<tr><td>Personnalisée…</td><td>« tous les N jours / semaines / mois / ans »</td></tr></table></li>
<li><b>Fin de récurrence</b> : <i>Jamais</i>, <i>Le</i> (date de fin) ou <i>Après N fois</i>.</li>
<li>Option <b>reporter au jour ouvré suivant</b> : si une date tombe un week-end, un jour férié, un congé ou un RTT ([[jours-non-travailles|jours non travaillés]]), elle est décalée au prochain jour travaillé.</li></ol>
<p>La ligne <b>Prochaines dates</b> montre immédiatement les 6 prochaines occurrences calculées.</p>
<h2>Comment ça marche</h2>
<ul><li>Une seule occurrence « active » existe à la fois. Quand vous la <b>cochez</b>, l'occurrence suivante est créée automatiquement (avancement remis à 0, étapes décochées, rappels décalés d'autant).</li>
<li>La <b>durée</b> (écart entre début et échéance) est conservée.</li>
<li>Les occurrences futures apparaissent en <b>pointillés</b> dans le [[gantt|Gantt]] et le [[calendrier|Calendrier]].</li></ul>
<h2>Modifier une série</h2>
<p>Si vous modifiez le titre, la description, le thème, la priorité, les étiquettes ou les étapes d'une tâche récurrente, l'application demande : <b>Cette occurrence seulement</b> ou <b>Toute la série</b> (les occurrences futures reprendront les nouvelles valeurs). Les changements de règle (fréquence, fin…) s'appliquent toujours à la série.</p>
<p class="tip">Avec l'[[ajout-rapide|ajout rapide]] : <code>Déclaration TVA le 15 chaque mois</code>, <code>Point équipe tous les lundis 10h</code>, <code>Sauvegarde chaque jour ouvré</code>.</p>`);

  page('rappels', '🔔 Rappels et échéances', 'gerer', ['rappel', 'rappels', 'notification', 'alerte', 'échéance', 'retard', 'J-1', 'J-7', 'rappeler plus tard', 'report', 'snooze', 'son', 'popup'], `
<h2>Les rappels automatiques</h2>
<p>Réglables dans [[configuration|Configuration]] → <i>Échéances &amp; rappels</i> :</p>
<ul><li><b>Rappels avant l'échéance</b> : par défaut J-7, J-3, J-1 et le jour J (ajoutez ou retirez des valeurs).</li>
<li><b>Heure des rappels</b> : 9 h par défaut.</li>
<li><b>Rappel quotidien des tâches en retard</b>.</li>
<li><b>Rappel des réunions Outlook</b> N minutes avant.</li>
<li><b>« Bientôt »</b> : nombre de jours sous lequel une échéance est colorée en orange.</li></ul>
<p>Si l'ordinateur était éteint au moment prévu, le rappel est affiché au démarrage suivant (un seul rappel, sans répétition).</p>
<h2>Les rappels personnalisés</h2>
<p>Dans la [[fiche|fiche]], onglet <b>🔔 Rappels</b> : <i>1 h avant</i>, <i>Le jour même 9 h</i>, <i>La veille 9 h</i>, <i>2 jours avant</i>, <i>1 semaine avant</i> ou <i>Date libre</i>. Une note facultative s'affiche dans le rappel.</p>
<h2>La fenêtre de rappel</h2>
<p>Elle apparaît en bas à droite de l'écran, au-dessus des autres fenêtres, avec un petit son (désactivable). Pour chaque tâche :</p>
<ul><li><b>✔ Terminé</b> : marque la tâche terminée ;</li>
<li><b>⏰ Rappeler…</b> : dans 15 min, 1 h, 4 h ou demain matin ;</li>
<li><b>Ouvrir</b> : affiche la tâche dans l'application.</li></ul>
<p><b>Type de rappel</b> : <i>Fenêtre de rappel</i> (recommandé, toujours visible), <i>Notification Windows</i> ou <i>Les deux</i>.</p>
<p class="tip">Bouton <b>Tester un rappel</b> dans la configuration pour vérifier l'affichage et le son. <b>Afficher les échéances proches</b> liste immédiatement ce qui arrive.</p>`);

  page('ajout-rapide', 'Ajout rapide (langage naturel)', 'gerer', ['ajout rapide', 'langage naturel', 'raccourci global', 'ctrl+alt+t', 'saisie rapide', 'syntaxe', 'hashtag', 'dièse', 'arobase'], `
<figure><img src="{{img}}/quickadd.png" alt="Ajout rapide"></figure>
<p>Créez une tâche complète en une seule ligne, depuis :</p>
<ul><li>la barre <b>＋ Ajout rapide</b> en haut de l'écran Tâches ;</li>
<li><b>n'importe quel programme</b> avec le raccourci global <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>T</kbd> (modifiable dans [[configuration|Configuration]] → <i>Ajout rapide</i>) ;</li>
<li>le menu de l'icône de la zone de notification → <i>Ajout rapide…</i></li></ul>
<p>Un aperçu montre en direct ce qui a été compris. <kbd>Entrée</kbd> valide, <kbd>Échap</kbd> ferme.</p>
<h2>Ce qui est reconnu</h2>
<table><tr><th>Vous tapez</th><th>Résultat</th></tr>
<tr><td><code>aujourd'hui</code>, <code>demain</code>, <code>après-demain</code></td><td>échéance</td></tr>
<tr><td><code>lundi</code> … <code>dimanche</code>, <code>vendredi prochain</code></td><td>le prochain jour indiqué</td></tr>
<tr><td><code>15/12</code>, <code>15/12/2027</code>, <code>3 janvier</code>, <code>le 5</code></td><td>date précise</td></tr>
<tr><td><code>dans 3 jours</code>, <code>dans 2 semaines</code>, <code>dans 1 mois</code></td><td>date relative</td></tr>
<tr><td><code>semaine prochaine</code>, <code>fin de semaine</code>, <code>fin du mois</code></td><td>lundi prochain / vendredi / dernier jour du mois</td></tr>
<tr><td><code>16h</code>, <code>16h30</code>, <code>à 9:15</code></td><td>heure</td></tr>
<tr><td><code>#Travail</code></td><td>thème (le début du nom suffit : <code>#admin</code>)</td></tr>
<tr><td><code>@client</code></td><td>étiquette</td></tr>
<tr><td><code>+Marie</code>, <code>+PM</code></td><td>attribuée à un membre de l'[[equipe|équipe]] (prénom, nom, initiales ou matricule)</td></tr>
<tr><td><code>!</code> · <code>!!</code> · <code>!!!</code> (ou <code>!haute</code>)</td><td>priorité basse · moyenne · haute</td></tr>
<tr><td><code>chaque jour</code>, <code>chaque jour ouvré</code>, <code>tous les lundis</code>, <code>toutes les 2 semaines</code>, <code>chaque mois</code>, <code>chaque trimestre</code>, <code>chaque semestre</code>, <code>chaque année</code></td><td>[[recurrence|récurrence]]</td></tr>
<tr><td><code>ma journée</code></td><td>ajoute à [[ma-journee|Ma journée]]</td></tr></table>
<h2>Exemples</h2>
<ul><li><code>Rapport mensuel vendredi 16h #Travail @direction !! chaque mois</code></li>
<li><code>Appeler Paul demain 9h30 ma journée</code></li>
<li><code>Payer loyer le 5 chaque mois #Perso</code></li>
<li><code>Relancer devis dans 2 semaines @fournisseur !!!</code></li>
<li><code>Préparer l'audit vendredi +Marie +Paul #Qualité</code></li></ul>
<p class="tip">Si le raccourci ne fonctionne pas, un autre programme l'utilise peut-être : choisissez-en un autre (la configuration indique « ✓ Actif » ou l'erreur).</p>`);

  page('selection', 'Sélection multiple et annulation', 'gerer', ['sélection multiple', 'lot', 'groupé', 'plusieurs tâches', 'annuler', 'rétablir', 'ctrl+z', 'ctrl+y', 'décaler', 'supprimer plusieurs'], `
<h2>Sélectionner plusieurs tâches</h2>
<ul><li><kbd>Ctrl</kbd>+clic sur une ligne : ajoute ou retire de la sélection ;</li>
<li><kbd>Maj</kbd>+clic : sélectionne toute une plage ;</li>
<li><kbd>Ctrl</kbd>+<kbd>A</kbd> : sélectionne toutes les tâches affichées ;</li>
<li><kbd>Échap</kbd> : désélectionne.</li></ul>
<h2>La barre d'actions groupées</h2>
<p>Dès qu'une tâche est sélectionnée, une barre bleue propose : <b>✔ Terminer</b>, <b>☀ Ma journée</b>, changer le <b>thème</b> ou la <b>priorité</b>, fixer une <b>échéance</b> commune (le début est décalé d'autant), <b>décaler</b> de +1 j, +7 j ou −1 j, <b>ajouter une étiquette</b>, <b>archiver</b>, <b>supprimer</b> (ou touche <kbd>Suppr</kbd>).</p>
<h2>Annuler une erreur</h2>
<p><kbd>Ctrl</kbd>+<kbd>Z</kbd> annule la dernière modification (jusqu'à 80 niveaux), <kbd>Ctrl</kbd>+<kbd>Y</kbd> la rétablit. Cela fonctionne pour toutes les actions : suppression, déplacement dans le Gantt, modification groupée, changement de réglage…</p>
<p class="warn">Le raccourci n'agit pas pendant la saisie dans un champ texte (il annule alors la frappe, comme d'habitude).</p>`);

  page('equipe', '👥 Travail en équipe : attribution, sous-tâches, hiérarchie', 'gerer', ['équipe', 'hiérarchie', 'N+1', 'N+2', 'chef', 'manager', 'note associée', 'note', 'membres', 'personne', 'attribuer', 'attribution', 'assigner', 'responsable', 'sous-tâche', 'sous-tâches', 'découper', 'déléguer', 'charge', 'collaborateur', 'mes tâches', 'moi'], `
<p>Mes Tâches permet de suivre le travail d'une équipe : chaque tâche — et chaque <b>sous-tâche</b> — peut être attribuée à une ou plusieurs personnes.</p>
<figure><img src="{{img}}/team-tasks.png" alt="Tâches et sous-tâches attribuées"><figcaption>Une tâche découpée en sous-tâches, chacune avec son responsable (initiales en couleur).</figcaption></figure>
<h2>1. Composer l'équipe</h2>
<p>[[configuration|Configuration]] → <b>👥 Équipe</b> → <b>＋ Ajouter un membre</b> (ou <b>Ajouter plusieurs noms…</b> pour coller une liste). Pour chaque personne : nom, <b>matricule</b>, couleur, fonction, e-mail.</p>
<p><b>Matricule</b> : 1<sup>re</sup> lettre du prénom + 1<sup>re</sup> lettre du nom + 6 chiffres (ex. <code>MD123456</code> pour Marie Dupont). Tapez seulement les 6 chiffres : les lettres sont ajoutées d'après le nom (vous pouvez aussi taper le matricule complet). Le champ passe en rouge si le format n'est pas respecté ou si le matricule est déjà utilisé. Le matricule sert aussi d'identifiant de session Windows : en version partagée, il permet de reconnaître chacun automatiquement. Les pastilles de couleur affichent les initiales du nom.</p>
<ul><li><b>Moi</b> : cochez votre propre nom. Le filtre <b>👤 Mes tâches</b> apparaît alors partout, et « Ma journée » ne vous suggère que vos tâches et celles non attribuées.</li>
<li><b>Actif</b> : décochez pour une personne qui a quitté l'équipe : elle n'est plus proposée, mais l'historique est conservé.</li></ul>
<h2>Hiérarchie (4 niveaux)</h2>
<p>[[configuration|Configuration]] → <b>🏛 Hiérarchie</b> : renseignez jusqu'à 4 niveaux (par défaut N+1 à N+4) avec nom, fonction, e-mail et couleur. Un niveau sans nom n'est pas utilisé. Ensemble, ils forment le groupe <b>🏛 Hiérarchie</b> :</p>
<ul><li>attribuable d'un clic dans la fiche (bouton <b>🏛 Hiérarchie</b> du champ « Attribuée à »), dans les sous-tâches, en sélection multiple ou par l'ajout rapide (<code>+NomDuChef</code>) ;</li>
<li>visible comme une seule pastille <span style="background:linear-gradient(90deg,#0ea5e9,#8b5cf6,#f43f5e);color:#fff;border-radius:10px;padding:0 6px;font-size:.85em">🏛 Hiérarchie</span> quand tous les niveaux sont attribués ;</li>
<li>présent dans les filtres « personne », comme colonne du Kanban par personne, comme groupe du Gantt par personne et comme ligne de la charge de l'équipe.</li></ul>
<h2>📝 Note associée</h2>
<p>Pour une tâche qui nécessite une <b>note à destination de la hiérarchie</b>, cochez <b>📝 Note associée</b> :</p>
<ul><li>dans la [[fiche|fiche]] (case à côté de « Ma journée ») ;</li>
<li>directement dans la liste, avec le bouton <b>📝</b> de la ligne ;</li>
<li>pour plusieurs tâches d'un coup : [[selection|sélection multiple]] → <b>📝 Note associée</b>.</li></ul>
<p>Une <b>sous-tâche</b> est alors créée automatiquement, <b>attribuée au groupe hiérarchie</b> (aux niveaux cochés « Notes » dans la configuration), intitulée par défaut « Note associée : <i>intitulé de la tâche</i> », avec une échéance 2 jours avant celle de la tâche et une priorité moyenne (réglables dans Configuration → Hiérarchie → Note associée).</p>
<p>Dans la liste, l'icône 📝 indique une tâche avec note associée (📝✔ quand la note est terminée) ; la sous-tâche de note est marquée 🏛📝. Décocher « Note associée » propose de supprimer ou de garder la sous-tâche. Pour une sous-tâche, la note est créée à côté d'elle, sous la même tâche principale.</p>
<h2>Groupes de personnes</h2>
<p>[[configuration|Configuration]] → <b>👥 Groupes de personnes</b> : créez des groupes (ex. « Qualité », « Équipe de nuit ») et cochez leurs membres. Un groupe s'attribue comme une personne (bouton <b>👥 Nom du groupe</b> dans « Attribuée à », dans les sous-tâches et en sélection multiple) ; la tâche apparaît alors dans « Mes tâches » de chaque membre du groupe. Voir aussi la [[partage|version partagée]].</p>
<h2>2. Attribuer une tâche</h2>
<ul><li>Dans la [[fiche|fiche]] : champ <b>👥 Attribuée à</b>, cliquez sur une ou plusieurs personnes.</li>
<li>Avec l'[[ajout-rapide|ajout rapide]] : <code>+Marie</code> (prénom, nom, initiales ou matricule) : <code>Préparer l'audit vendredi +Marie +PM</code>.</li>
<li>Pour plusieurs tâches d'un coup : [[selection|sélection multiple]] → liste <b>👥 Attribuer…</b>.</li>
<li>Dans le [[kanban|Kanban]] <b>par personne</b> : glissez une carte dans la colonne d'une autre personne.</li></ul>
<h2>3. Découper en sous-tâches</h2>
<figure><img src="{{img}}/modal-subs.png" alt="Onglet Sous-tâches"></figure>
<p>Dans la fiche d'une tâche, onglet <b>🧩 Sous-tâches</b> : tapez l'intitulé, choisissez le <b>responsable</b> et l'<b>échéance</b>, puis <kbd>Entrée</kbd>. Chaque ligne se modifie directement (case terminée, intitulé, responsable, début, échéance, %). Le bouton ↗ enregistre et ouvre la fiche complète de la sous-tâche (étapes, rappels, notes, plusieurs responsables…).</p>
<p>Une tâche existante peut aussi devenir sous-tâche : champ <b>🧩 Sous-tâche de</b> de sa fiche.</p>
<ul><li>L'<b>avancement</b> de la tâche principale est la moyenne de ses sous-tâches, et elle se <b>termine automatiquement</b> quand toutes le sont (réglable dans Configuration → Équipe → Sous-tâches).</li>
<li>Si vous cochez une tâche principale dont des sous-tâches sont en cours, l'application demande s'il faut les terminer aussi.</li>
<li>Archiver ou supprimer une tâche principale agit aussi sur ses sous-tâches (pour la suppression, vous pouvez choisir de les garder).</li>
<li>Les sous-tâches d'une [[recurrence|tâche récurrente]] sont recréées à chaque occurrence.</li></ul>
<h2>4. Suivre l'équipe</h2>
<table><tr><th>Où</th><th>Ce que vous voyez</th></tr>
<tr><td>[[taches|Tâches]]</td><td>Sous-tâches affichées sous leur tâche (badge 🧩 n/m pour replier) ; filtre <b>personne</b> (Toute l'équipe, Mes tâches, Non attribuées, chaque membre).</td></tr>
<tr><td>[[kanban|Kanban]]</td><td>Regroupement <b>Par personne</b> : une colonne par membre avec son nombre de tâches et de retards.</td></tr>
<tr><td>[[gantt|Planning]]</td><td>Sous-tâches indentées sous leur tâche ; <b>Grouper par personne</b> donne le planning de chacun ; filtre personne.</td></tr>
<tr><td>[[calendrier|Calendrier]]</td><td>Initiales des responsables sur chaque échéance ; filtre personne.</td></tr>
<tr><td>[[statistiques|Statistiques]]</td><td>Tableau <b>Charge de l'équipe</b> : tâches en cours, en retard, à 7 jours, terminées sur 30 jours, avancement moyen par personne.</td></tr>
<tr><td>[[excel|Excel]]</td><td>Colonnes <b>Responsable(s)</b> et <b>Tâche parente</b> à l'import comme à l'export.</td></tr></table>
<p class="tip">Mes Tâches reste une application personnelle : chacun garde ses propres données. Pour partager un planning avec l'équipe, utilisez l'[[excel|export Excel]], l'[[gantt-export|export PDF du Gantt]] ou l'[[outlook|envoi des échéances dans Outlook]] (le responsable figure dans la description du rendez-vous).</p>`);

  page('archives', '🗄 Archives', 'gerer', ['archives', 'archiver', 'restaurer', 'archivage automatique', 'vider'], `
<p>Archiver une tâche la retire des listes, du Gantt et des rappels sans la supprimer.</p>
<ul><li><b>Archiver</b> : bouton 🗄 d'une ligne, bouton <i>Archiver</i> de la fiche, actions groupées ou <b>Archiver les terminées</b>.</li>
<li><b>Archivage automatique</b> : [[configuration|Configuration]] → <i>Général</i> → « Archiver automatiquement N jours après la fin ».</li>
<li><b>Restaurer</b> : écran Archives, bouton ↩.</li>
<li><b>Supprimer définitivement</b> : bouton 🗑 ou <b>Vider les archives</b>.</li></ul>`);

  // =====================================================================
  page('vues', 'Les vues', null, ['vues'], '');
  page('kanban', '▥ Kanban', 'vues', ['kanban', 'tableau', 'colonnes', 'à faire', 'en cours', 'terminé', 'glisser-déposer', 'cartes'], `
<figure><img src="{{img}}/kanban.png" alt="Kanban"></figure>
<p>Le Kanban présente les tâches sous forme de cartes dans des colonnes. <b>Glissez une carte</b> d'une colonne à l'autre pour changer son état.</p>
<table><tr><th>Regroupement</th><th>Colonnes</th><th>Déposer une carte…</th></tr>
<tr><td>Par statut</td><td>À faire · En cours · Terminé</td><td>change l'état (Terminé = tâche terminée)</td></tr>
<tr><td>Par priorité</td><td>Haute · Moyenne · Basse · Aucune</td><td>change la priorité</td></tr>
<tr><td>Par thème</td><td>un thème par colonne</td><td>change le thème</td></tr>
<tr><td>Par personne</td><td>un membre de l'[[equipe|équipe]] par colonne + « Non attribuées »</td><td>change le responsable</td></tr></table>
<p>Chaque carte indique l'échéance (colorée selon l'urgence), les étapes, les étiquettes et une barre d'avancement. Cliquez sur une carte pour ouvrir sa [[fiche|fiche]] ; le <b>＋</b> d'une colonne crée une tâche déjà classée dans cette colonne.</p>
<p>Option <i>Terminées (14 derniers jours)</i> pour masquer ou afficher les tâches récemment terminées.</p>`);

  page('calendrier', '📅 Calendrier', 'vues', ['calendrier', 'mois', 'vue mensuelle', 'agenda', 'déplacer une échéance'], `
<figure><img src="{{img}}/calendar.png" alt="Calendrier"></figure>
<p>Vue d'un mois complet avec les échéances, les réunions Outlook (en bleu), les [[jours-non-travailles|jours non travaillés]] colorés (férié, vacances, repos, RTT) et, en pointillés, les prochaines occurrences des [[recurrence|tâches récurrentes]].</p>
<ul><li><b>◀ / ▶</b> ou molette : mois précédent / suivant ; <b>Aujourd'hui</b> pour revenir.</li>
<li><b>Glissez une tâche</b> sur un autre jour pour changer son échéance (le début est décalé d'autant ; un avertissement apparaît si le jour n'est pas travaillé).</li>
<li><b>Double-clic</b> sur une case ou bouton <b>＋</b> : nouvelle tâche à cette date.</li>
<li>« + n autre(s) » déplie une journée chargée.</li></ul>`);

  page('gantt', '▤ Planning (Gantt)', 'vues', ['gantt', 'planning', 'diagramme', 'barre', 'déplacer', 'glisser', 'début', 'fin', 'échéance', 'semaines', 'défiler', 'jalon', 'réunions', 'regrouper'], `
<figure><img src="{{img}}/gantt.png" alt="Gantt"></figure>
<h2>Naviguer</h2>
<ul><li>Affichage sur <b>4 semaines</b> par défaut (2, 8 ou 12 au choix ; valeur par défaut dans la configuration).</li>
<li><b>◀ / ▶</b> : semaine précédente / suivante ; <b>Aujourd'hui</b> : revient à la semaine en cours (trait bleu = maintenant).</li>
<li><b>Faites défiler horizontalement</b> (barre de défilement, <kbd>Maj</kbd>+molette, ou molette sur l'en-tête des dates) : le planning se prolonge à l'infini dans le passé comme dans le futur.</li>
<li>Filtres : thème, personne, regroupement par thème ou <b>par personne</b> (planning de chaque membre), affichage des réunions Outlook et des tâches terminées.</li>
<li>Les [[equipe|sous-tâches]] apparaissent juste sous leur tâche principale (↳), avec les initiales des responsables.</li></ul>
<h2>Modifier à la souris</h2>
<table><tr><th>Geste</th><th>Effet</th></tr>
<tr><td>Glisser le <b>milieu</b> d'une barre</td><td>déplace toute la tâche (durée conservée)</td></tr>
<tr><td>Glisser le <b>bord gauche</b></td><td>change la date de début</td></tr>
<tr><td>Glisser le <b>bord droit</b></td><td>change l'échéance</td></tr>
<tr><td>Clic simple</td><td>ouvre la [[fiche|fiche]]</td></tr>
<tr><td>Clic droit</td><td>couleur, aspect, avancement rapide, terminer (voir [[gantt-apparence|Apparence]])</td></tr>
<tr><td><kbd>Échap</kbd> pendant le glisser</td><td>annule le déplacement</td></tr></table>
<p>Une bulle affiche les nouvelles dates pendant le déplacement. <kbd>Ctrl</kbd>+<kbd>Z</kbd> annule après coup.</p>
<h2>Lire le planning</h2>
<ul><li>Partie pleine de la barre = avancement ; bordure rouge = en retard.</li>
<li><b>◆</b> = [[fiche|jalon]] ; barres et losanges en <b>pointillés</b> = occurrences futures d'une [[recurrence|tâche récurrente]].</li>
<li>Colonnes colorées = [[jours-non-travailles|jours non travaillés]] (survolez l'en-tête pour lire le libellé).</li>
<li>En haut : les réunions Outlook réparties sur plusieurs lignes.</li></ul>`);

  page('gantt-apparence', 'Couleurs et aspect des barres', 'gantt', ['apparence', 'couleur', 'style', 'aspect', 'épaisseur', 'dégradé', 'rayé', 'contour', 'pastel', 'trait fin', 'ombre', 'texte des barres'], `
<h2>Pour une barre (clic droit)</h2>
<p>Clic droit sur une barre (ou sur son nom) :</p>
<ul><li><b>Couleur</b> : 12 couleurs, 🎨 couleur libre, ou <i>Couleur du thème</i> ;</li>
<li><b>Aspect</b> : plein, dégradé, rayé, contour, pastel, trait fin ;</li>
<li><b>Avancement</b> rapide (0, 25, 50, 75, 100 %), <b>Marquer terminée</b>, <b>Modifier la tâche</b>.</li></ul>
<h2>Pour toutes les barres (🎨 Apparence)</h2>
<table>
<tr><td>Style</td><td>aspect par défaut des barres</td></tr>
<tr><td>Épaisseur</td><td>fine, normale, épaisse</td></tr>
<tr><td>Coins arrondis</td><td>de carré à très arrondi</td></tr>
<tr><td>Couleur selon</td><td><b>le thème</b> ou <b>l'état</b> (rouge en retard, orange aujourd'hui, jaune bientôt, vert à l'heure)</td></tr>
<tr><td>Texte affiché</td><td>titre + %, titre, titre + dates, dates, %, aucun</td></tr>
<tr><td>Position du texte</td><td>dans la barre ou à droite (pratique pour les tâches courtes)</td></tr>
<tr><td>Avancement / ombre</td><td>afficher ou non</td></tr></table>
<p><b>Réinitialiser</b> rétablit les réglages d'origine ; <b>Effacer les personnalisations</b> retire les couleurs et styles définis tâche par tâche.</p>`);

  page('gantt-export', 'Exporter et imprimer le planning', 'gantt', ['export', 'exporter', 'pdf', 'png', 'image', 'imprimer', 'impression'], `
<p>Bouton <b>⤓ Exporter</b> du Gantt :</p>
<ul><li><b>📄 PDF</b> : une page contenant le planning affiché ;</li>
<li><b>🖼 Image PNG</b> : à coller dans un mail, un document ou une présentation ;</li>
<li><b>🖨 Imprimer…</b> : le PDF s'ouvre dans votre lecteur PDF, d'où vous l'imprimez.</li></ul>
<p>L'export reprend <b>la période visible</b> (le nombre de semaines choisi à partir de la première colonne affichée) et les <b>filtres actuels</b>, en couleurs claires adaptées à l'impression, avec la légende et la date d'export.</p>
<figure><img src="{{img}}/export-gantt.png" alt="Export du Gantt"></figure>`);

  page('statistiques', '📊 Statistiques', 'vues', ['statistiques', 'indicateurs', 'graphiques', 'tableau de bord', 'délais respectés', 'charge'], `
<figure><img src="{{img}}/stats.png" alt="Statistiques"></figure>
<ul><li><b>Indicateurs</b> : tâches en cours, terminées cette semaine et ce mois-ci, en retard, <b>délais respectés</b> (part des tâches terminées avant leur échéance sur 90 jours), durée moyenne de réalisation.</li>
<li><b>Activité des 12 dernières semaines</b> : tâches créées et terminées par semaine.</li>
<li><b>Échéances des 8 prochaines semaines</b> : repérez les semaines chargées.</li>
<li>Répartition des tâches en cours <b>par thème</b> et <b>par priorité</b>, <b>retards par thème</b>, avancement moyen.</li>
<li><b>Charge de l'équipe</b> (si une [[equipe|équipe]] est définie) : par personne, tâches en cours, en retard, à 7 jours, terminées sur 30 jours et avancement moyen. Cliquez sur une personne pour afficher ses tâches.</li></ul>
<p>La liste en haut permet de limiter les statistiques à un thème.</p>`);

  // =====================================================================
  page('liens', '🔗 Liens utiles', null, ['liens', 'raccourcis', 'raccourci', 'lnk', 'url', 'cible', 'arguments', 'dossier', 'application', 'site internet', 'favoris', 'url', 'réseau', 'glisser-déposer', 'affichage', 'taille', 'encart', 'colonnes', 'masquer', 'intitulé', 'renommer', 'icône', 'position'], `
<p>Rassemblez vos accès fréquents — dossiers (y compris réseau), fichiers, applications, sites internet — classés par <b>thème</b>. Un clic les ouvre.</p>
<h2>Ajouter un lien</h2>
<ul><li>Bouton <b>＋ Ajouter un lien</b> (ou ＋ dans un thème) : nom, type, adresse ou chemin (<i>Parcourir…</i>), thème. <b>Tester</b> vérifie qu'il s'ouvre.</li>
<li><b>Glisser-déposer</b> : déposez un dossier, un fichier, un raccourci <code>.lnk</code>, un <code>.exe</code> ou une adresse web (depuis le navigateur) sur un thème.</li></ul>
<h2>Raccourcis Windows et Internet</h2>
<p>Quand vous déposez (ou choisissez avec <i>Parcourir…</i>) un <b>raccourci</b> — par exemple une icône du Bureau (<code>.lnk</code>) ou un favori Internet (<code>.url</code>) — Mes Tâches <b>lit sa cible réelle</b> et l'enregistre à la place du raccourci :</p>
<table><tr><th>Raccourci déposé</th><th>Lien enregistré</th></tr>
<tr><td>Raccourci vers un programme</td><td>Application : chemin du <code>.exe</code> + <b>arguments</b> + dossier de démarrage (ex. <code>mstsc.exe /v:serveur01</code>)</td></tr>
<tr><td>Raccourci vers un dossier (local ou réseau)</td><td>Dossier : ex. <code>\\\\serveur\\partage\\Qualité</code></td></tr>
<tr><td>Raccourci vers un document</td><td>Fichier : le document lui-même</td></tr>
<tr><td>Favori Internet <code>.url</code></td><td>Site internet : l'adresse web</td></tr></table>
<p>Le lien continue donc de fonctionner même si le raccourci du Bureau est supprimé ou déplacé. Les liens et pièces jointes déjà enregistrés vers des raccourcis sont convertis automatiquement au démarrage. Les champs <b>Arguments</b> et <b>Dossier de démarrage</b> de la fiche d'un lien (type Application) restent modifiables.</p>
<p class="warn">Certains raccourcis n'ont pas de cible lisible (applications du Microsoft Store, raccourcis d'installation « publiés ») : le raccourci lui-même est alors conservé, et il s'ouvre normalement.</p>
<p>Variables d'environnement acceptées : <code>%USERPROFILE%\\Documents</code>, <code>%APPDATA%</code>… Pour une application : chemin du <code>.exe</code>, raccourci, ou simple commande (<code>notepad</code>, <code>calc.exe</code>).</p>
<h2>Organiser</h2>
<p>Glissez un lien vers un autre thème pour le reclasser, ou sur un autre lien pour changer l'ordre. Survolez un lien pour le modifier (✎) ou le supprimer (🗑). Les thèmes se gèrent dans [[configuration|Configuration]].</p>
<h2>Personnaliser l'affichage</h2>
<p>Le bouton <b>⚙ Affichage</b> (en haut de la page) règle toute la page ; les changements s'appliquent immédiatement :</p>
<table><tr><th>Réglage</th><th>Effet</th></tr>
<tr><td>Intitulé de la page</td><td>Remplace « Liens utiles » (titre et menu de gauche), par exemple « Mes accès ».</td></tr>
<tr><td>Disposition</td><td><b>Colonnes libres</b> (par défaut) : les encarts s'empilent dans chaque colonne sans espace vide, et vous choisissez leur colonne par glisser-déposer. <b>Grille alignée</b> : les encarts sont rangés en lignes de même hauteur.</td></tr>
<tr><td>Taille des encarts</td><td><b>Mini</b>, <b>Compacte</b>, Normale ou <b>Grande</b> : hauteur des lignes, taille du texte et des icônes.</td></tr>
<tr><td>Colonnes / Largeur mini</td><td>Nombre de colonnes fixe (1 à 6) ou automatique selon la largeur minimale des encarts.</td></tr>
<tr><td>Ordre des liens</td><td>Manuel (glisser-déposer) ou alphabétique.</td></tr>
<tr><td>Afficher le chemin / l'adresse</td><td>Montre ou cache la ligne grise sous le nom de chaque lien (masquée par défaut ; un lien peut avoir son propre réglage).</td></tr>
<tr><td>Icônes, nombre de liens, thèmes vides</td><td>Affichés ou non.</td></tr>
<tr><td>Position et visibilité des encarts</td><td>Pour chaque encart : case pour l'afficher ou le masquer, intitulé personnalisé, ▲ ▼ pour le déplacer, ▾ pour le réduire.</td></tr></table>
<h3>Directement sur un encart</h3>
<ul><li><b>Glissez son titre</b> : en disposition <i>colonnes libres</i>, déposez-le dans n'importe quelle colonne, entre deux encarts (un trait bleu montre l'emplacement) ou en bas d'une colonne (zone en pointillés) ; les autres encarts restent à leur place. Bouton <i>↺ Répartir automatiquement les encarts</i> dans ⚙ Affichage pour revenir à la répartition automatique. En grille alignée, l'encart prend la place de celui sur lequel il est déposé.</li>
<li><b>Double-cliquez</b> sur le titre pour le renommer (l'intitulé ne change que sur cette page : le thème garde son nom ailleurs ; laissez vide pour reprendre le nom du thème).</li>
<li>▾ / ▸ réduit ou déplie l'encart (seul le titre reste visible).</li>
<li><b>⋯</b> ou clic droit sur le titre : réduire, colonne de gauche / de droite (colonnes libres) ou <b>largeur double</b> (grille), position (en premier, avant, après, en dernier), renommer, couleur du thème, masquer.</li></ul>
<h3>Sur un lien</h3>
<p><b>Clic droit</b> sur un lien : ouvrir, modifier, <b>renommer</b> (intitulé affiché), changer l'<b>icône</b> (n'importe quel emoji), <b>afficher ou non son chemin</b>, <b>masquer le lien</b>, copier son adresse. Ces options existent aussi dans la fiche du lien (✎).</p>
<p class="tip">Un lien ou un encart masqué n'est pas supprimé. Un rappel « 👁 … masqué(s) — afficher » apparaît sous les encarts ; cochez <i>Afficher les liens et encarts masqués</i> dans ⚙ Affichage pour les voir (en grisé) et les réafficher.</p>`);

  page('documents', '📑 Documents utiles', null, ['documents', 'document', 'fichier', 'pdf', 'envoyer', 'envoi', 'mail', 'courriel', 'transfert', 'transfert rapide', 'pièce jointe', 'lien', 'sharepoint', 'destinataires', 'favoris', 'groupe'], `
<p>Rassemblez les documents que vous consultez ou transmettez souvent (procédures, formulaires, modèles…) et envoyez-les par mail en deux clics.</p>
<h2>Ajouter un document</h2>
<p>Bouton <b>＋ Ajouter un document</b>. Chaque document peut avoir :</p>
<ul><li>un <b>📄 fichier</b> (sur votre PC ou un partage réseau) — bouton <i>Parcourir…</i> ou glisser-déposer ; un raccourci est remplacé par sa cible ;</li>
<li>un <b>🔗 lien</b> (page intranet, SharePoint, Teams, dossier réseau…) ;</li>
<li>ou <b>les deux</b> : par exemple le PDF et sa page SharePoint.</li></ul>
<p>Option <b>Copier le document dans les données de Mes Tâches</b> : une copie est rangée dans <code>MesTaches-data\\Documents</code> ; elle reste disponible même si l'original est déplacé, et voyage avec l'application portable. Ajoutez aussi un thème, une description et ★ favori (en tête de liste).</p>
<p><b>Glisser-déposer</b> : déposez des fichiers ou une adresse web dans la liste pour créer des documents ; déposés <b>sur</b> un document existant, ils complètent son fichier ou son lien.</p>
<h2>Envoyer par mail</h2>
<p>Bouton <b>✉ Envoyer</b> d'un document (ou cochez plusieurs documents puis <b>✉ Envoyer la sélection</b>) :</p>
<ul><li><b>Destinataires</b> : cliquez sur les personnes du [[carnet|carnet d'adresses]] (À ou Cc), sur un <b>groupe</b> pour l'ajouter en entier, sur <i>↺ Derniers</i>, ou tapez une adresse puis Entrée (elle est ajoutée au carnet). <i>Annuaire Outlook…</i> ouvre l'annuaire de l'entreprise. Cliquez sur un destinataire pour le passer de À à Cc.</li>
<li><b>Objet et message</b> pré-remplis d'après le modèle (modifiables).</li>
<li><b>Options</b> : 📎 joindre le document, 🔗 insérer le lien, 📂 insérer l'emplacement du fichier (pratique pour un fichier lourd sur un partage réseau), 👁 vérifier le mail dans Outlook avant l'envoi.</li></ul>
<p>Avec Outlook classique, le mail est créé avec la pièce jointe et <b>votre signature</b> ; il s'affiche pour que vous le vérifiiez et cliquiez sur Envoyer (ou part directement si la case 👁 est décochée).</p>
<h2>⚡ Transfert rapide</h2>
<p>La flèche <b>▾</b> à côté de ✉ Envoyer (ou un clic droit sur le document) propose en un clic : <i>Derniers destinataires</i>, vos <b>★ favoris</b> et vos <b>groupes</b> du carnet, ou un mail vide contenant le document. Le message est rédigé automatiquement avec le modèle.</p>
<p>La colonne <b>Dernier envoi</b> rappelle à qui et quand le document a été envoyé (survolez-la pour l'historique).</p>
<p class="warn">Sans Outlook classique (nouvel Outlook, autre messagerie), choisissez <i>Messagerie par défaut</i> : le message s'ouvre avec l'objet, le texte et les liens, mais <b>sans pièce jointe</b> — le dossier du fichier s'ouvre pour que vous le glissiez dans le mail. Au-delà d'environ 20 Mo, préférez le lien ou l'emplacement du fichier.</p>
<p>Réglages par défaut et modèle du message : [[carnet|Configuration → 📇 Carnet d'adresses]].</p>`);

  page('carnet', '📇 Carnet d\'adresses', 'reglages', ['carnet', 'adresses', 'carnet d\'adresses', 'contacts', 'annuaire', 'annuaire outlook', 'gal', 'carnet global', 'e-mail', 'groupe', 'favori', 'modèle de mail', 'signature'], `
<p>Configuration → onglet <b>📇 Carnet d'adresses</b>. Les personnes du carnet sont proposées lors de l'[[documents|envoi de documents]].</p>
<h2>Ajouter des personnes</h2>
<table><tr><th>Bouton</th><th>Effet</th></tr>
<tr><td>📇 Choisir dans l'annuaire Outlook…</td><td>Ouvre la fenêtre <b>« Sélectionner des noms »</b> d'Outlook sur l'annuaire de l'entreprise : sélectionnez une ou plusieurs personnes (ou listes de diffusion), cliquez sur <i>Ajouter -&gt;</i> puis OK. Nom, adresse, fonction, service et société sont repris.</td></tr>
<tr><td>🔍 Rechercher</td><td>Cherche un nom ou une adresse dans Outlook (annuaire et dossier Contacts) puis <i>＋ Ajouter</i>.</td></tr>
<tr><td>＋ Ajouter à la main</td><td>Ligne vide à compléter.</td></tr>
<tr><td>📋 Coller des adresses…</td><td>Collez par exemple <code>Marie Dupont &lt;marie.dupont@exemple.fr&gt;; paul.martin@exemple.fr</code> (copié depuis un mail).</td></tr>
<tr><td>👥 Importer l'équipe et la hiérarchie</td><td>Reprend les membres de l'[[equipe|équipe]] et de la hiérarchie qui ont une adresse e-mail.</td></tr></table>
<p>Les doublons sont évités (même adresse e-mail). Si la fenêtre d'Outlook n'apparaît pas, regardez dans la barre des tâches : elle peut s'ouvrir derrière Mes Tâches.</p>
<h2>Organiser</h2>
<ul><li><b>☆ / ★</b> : favori, proposé dans le transfert rapide.</li>
<li><b>Groupe</b> (ex. Qualité, Direction, Fournisseurs) : envoi à tout le groupe en un clic.</li>
<li>Tous les champs sont modifiables directement ; 🗑 retire la personne du carnet (rien n'est modifié dans Outlook).</li></ul>
<h2>✉ Envoi de documents</h2>
<p>Dans le même onglet : messagerie utilisée (Outlook classique ou messagerie par défaut), vérification avant envoi, options cochées par défaut, copie des nouveaux documents, et <b>modèle</b> de l'objet et du message. Variables : <code>{nom}</code>, <code>{intro}</code> (« Veuillez trouver ci-joint… » ou « Voici… » selon qu'un fichier est joint), <code>{documents}</code>, <code>{liens}</code>, <code>{chemins}</code>, <code>{date}</code>.</p>`);

  // =====================================================================
  page('version-partagee', 'Version partagée (équipe)', null, ['partage'], '');
  page('partage', '🤝 Version partagée : principe et mise en place', 'version-partagee', ['version partagée', 'partage', 'partager', 'équipe', 'dossier commun', 'réseau', 'serveur', 'sharepoint', 'onedrive', 'collègues', 'commun', 'personnel', 'mon espace', 'mes tâches', 'privée', 'rejoindre', 'créer', 'identifiant windows', 'session'], `
<p>La version partagée permet à toute une équipe de travailler sur les mêmes tâches, le même planning et les mêmes documents, tout en gardant un <b>espace personnel</b> et ses propres réglages.</p>
<figure><img src="{{img}}/partage-mes-taches.png" alt="Mon espace et Équipe"><figcaption>Le menu est divisé en « Mon espace » et « Équipe » ; le voyant en bas indique la connexion au dossier commun.</figcaption></figure>
<h2>Ce qui est commun, ce qui reste personnel</h2>
<table><tr><th>👥 Commun à l'équipe</th><th>👤 Personnel (sur votre poste)</th></tr>
<tr><td>Tâches d'équipe : ajout et modification (approuvés par un responsable), attribution par les responsables<br>Planning (Gantt), Kanban, calendrier et statistiques de l'équipe<br>Planning des [[absences|absences]]<br>[[documents|Documents utiles]] et carnet d'adresses<br>Liens communs<br>Équipe, hiérarchie, groupes de personnes, thèmes</td>
<td>Tâches privées 🔒<br>Mails à traiter (mails signalés d'Outlook)<br>Mes rendez-vous Outlook<br>Mes liens<br>« Ma journée », rappels personnels, couleurs et aspect des barres, favoris ★<br>Organisation des pages (encarts, colonnes, filtres, modèles), apparence, réglages Outlook et calendrier</td></tr></table>
<p>Chacun choisit donc sa propre présentation : masquer un lien commun, changer sa couleur ou l'ajouter à sa journée ne change rien chez les collègues.</p>
<h2>Le dossier commun</h2>
<p>Les données de l'équipe sont rangées dans un <b>dossier où tous les membres peuvent lire et écrire</b> : un partage réseau (<code>\\\\serveur\\partage\\MesTaches-Equipe</code>), ou un dossier SharePoint / Teams / OneDrive synchronisé sur chaque poste. <b>Aucun serveur n'est à installer.</b> Chaque tâche est un petit fichier : deux personnes qui modifient deux tâches différentes n'entrent jamais en conflit.</p>
<h2>Mise en place</h2>
<figure><img src="{{img}}/config-partage.png" alt="Onglet Partage"><figcaption>Configuration → onglet 🤝 Partage, une fois la version partagée activée.</figcaption></figure>
<ol><li><b>Le responsable</b> (une seule fois) : [[configuration|Configuration]] → onglet <b>🤝 Partage</b> → choisissez le dossier commun (<i>Parcourir…</i>) → <b>Activer la version partagée…</b> → <b>Créer l'espace d'équipe</b>. Son équipe, sa hiérarchie, ses groupes et ses thèmes deviennent communs ; il choisit de partager ou non ses tâches et ses liens actuels.</li>
<li>Dans Configuration → <b>👥 Équipe</b>, il coche <b>Resp.</b> pour les responsables et renseigne le <b>matricule</b> de chacun (par exemple <code>MD123456</code>, qui sert aussi à ouvrir la session Windows) : chaque collègue sera reconnu automatiquement.</li>
<li><b>Chaque collègue</b> : même chemin → choisit <b>le même dossier</b> → <b>Rejoindre</b>. Ses tâches actuelles restent privées (sauf s'il choisit de les partager), ses documents et contacts sont ajoutés à ceux de l'équipe.</li>
<li>Si l'application ne vous reconnaît pas, choisissez votre nom dans <b>Vous êtes</b> (onglet Partage).</li></ol>
<h2>Mon espace</h2>
<ul><li><b>Mes tâches</b> : les tâches qui vous sont attribuées directement <i>ou via un groupe dont vous faites partie</i> (par exemple « Qualité » ou « 🏛 Hiérarchie »), vos tâches privées et celles que vous avez créées sans les attribuer.</li>
<li><b>Mails à traiter</b> : les mails marqués d'un drapeau dans Outlook (voir [[outlook|Outlook]]) ; toujours privés.</li>
<li><b>Mes rendez-vous</b> : vos réunions Outlook des prochains jours, avec un bouton pour créer une tâche de préparation.</li>
<li><b>Mes liens</b> : vos liens personnels. Un clic droit → <i>Partager avec l'équipe</i> les fait passer dans les <b>Liens communs</b>.</li></ul>
<p>Seuls les responsables <b>attribuent</b> les tâches d'équipe, et les ajouts et modifications des membres sont soumis à leur approbation : voir [[droits|Responsables et approbations]].</p>
<p>Les rappels, le nombre affiché sur l'icône de la barre des tâches, le widget et l'envoi des échéances vers Outlook ne concernent que <b>vos</b> tâches.</p>
<h2>Tâches privées 🔒</h2>
<p>Cochez <b>🔒 Privée</b> dans la fiche d'une tâche (ou sélection multiple → Attribuer… → <i>Rendre privée(s)</i>) : elle ne quitte pas votre poste. Décochez pour la partager. Réglage « Nouvelles tâches privées par défaut » dans l'onglet Partage.</p>
<h2>Les vues de l'équipe</h2>
<p>Kanban, calendrier, planning et statistiques ont un choix <b>👥 Tâches d'équipe / 👤 Mes tâches / Équipe et privées</b> en haut de la page.</p>
<h2>En cas de coupure réseau</h2>
<p>L'application continue de fonctionner avec la dernière version connue. Vos modifications sont gardées (« n en attente » en bas du menu) et envoyées dès que le dossier est de nouveau accessible. Le voyant en bas du menu indique l'état ; un clic force la synchronisation.</p>
<h2>Modifications simultanées</h2>
<p>Les changements des collègues apparaissent en quelques secondes. Si deux personnes modifient la même tâche, seuls les champs réellement modifiés sont enregistrés : l'un change l'avancement, l'autre l'échéance, les deux sont conservés. Si le même champ est modifié des deux côtés, la dernière modification est retenue et un message vous prévient.</p>
<p>Quitter la version partagée (onglet Partage) ne touche pas au dossier commun ; vous pouvez garder une copie personnelle des éléments de l'équipe.</p>`);

  page('droits', '✅ Responsables, approbations, historique et corbeille', 'version-partagee', ['droits', 'responsable', 'responsables', 'permission', 'approbation', 'approuver', 'refuser', 'proposition', 'propositions', 'valider', 'attribuer', 'attribution', 'supprimer', 'archiver', 'historique', 'journal', 'corbeille', 'restaurer', 'qui a modifié', 'traçabilité'], `
<h2>Qui peut faire quoi ?</h2>
<table><tr><th>Action</th><th>Membre</th><th>Responsable</th></tr>
<tr><td>Ajouter une tâche d'équipe</td><td>✔ (soumise à approbation)</td><td>✔</td></tr>
<tr><td>Modifier une tâche d'équipe</td><td>✔ (soumise à approbation)</td><td>✔</td></tr>
<tr><td><b>Attribuer</b> une tâche (personnes, groupes, hiérarchie)</td><td>—</td><td>✔</td></tr>
<tr><td>Approuver ou refuser les propositions</td><td>—</td><td>✔</td></tr>
<tr><td>Ajouter et modifier documents, liens communs, contacts</td><td>✔</td><td>✔</td></tr>
<tr><td>Saisir ses propres absences et contraintes</td><td>✔</td><td>✔</td></tr>
<tr><td>Saisir celles des autres, cocher « pris en compte »</td><td>—</td><td>✔</td></tr>
<tr><td>Supprimer ou archiver un élément commun</td><td>— (sauf un élément créé il y a moins de 10 minutes)</td><td>✔</td></tr>
<tr><td>Modifier l'équipe, la hiérarchie, les groupes et les réglages communs</td><td>— (seulement indiquer « Moi »)</td><td>✔</td></tr>
<tr><td>Restaurer depuis la corbeille</td><td>—</td><td>✔</td></tr></table>
<p>Les responsables sont désignés par la case <b>Resp.</b> dans Configuration → Équipe (ou Hiérarchie). Tant qu'aucun responsable n'est désigné, tout le monde a tous les droits. Vos tâches privées et vos liens personnels restent entièrement sous votre contrôle.</p>
<h2>🔐 Identité et droits de responsable</h2>
<p>Chacun est reconnu par sa <b>session Windows</b>. Renseignez le <b>matricule</b> de chaque personne dans Configuration → Équipe (c'est aussi l'identifiant de sa session Windows) : on ne peut alors plus se déclarer « Moi » à la place d'un collègue, et les droits de responsable ne sont accordés qu'à la session Windows d'un responsable. Tant qu'aucun responsable n'a de matricule renseigné, un bandeau le rappelle.</p>
<p class="warn">Ces droits sont vérifiés par l'application. Une personne qui a accès en écriture au dossier commun peut toujours modifier ses fichiers en dehors de Mes Tâches (explorateur, autre programme). Pour une vraie protection, demandez à votre service informatique de limiter les <b>droits NTFS</b> du dossier commun aux membres de l'équipe, et conservez les <b>sauvegardes</b> (voir ci-dessous).</p>
<h2>💾 Sauvegardes, écritures bloquées et nettoyage</h2>
<ul><li><b>Sauvegarde hebdomadaire</b> : l'application d'un responsable enregistre chaque semaine une copie de l'espace d'équipe dans le sous-dossier <code>sauvegardes</code> du dossier commun (8 dernières semaines). Onglet <b>🤝 Partage → 💾 Sauvegardes de l'équipe</b> : <i>Réintégrer les éléments disparus</i> remet en place les éléments présents dans la sauvegarde et absents du dossier (sans écraser les éléments existants).</li>
<li><b>Écriture bloquée</b> : si un fichier du dossier commun ne peut pas être écrit (verrouillé, droits insuffisants), la modification n'est jamais perdue : elle reste en attente et un nouvel essai a lieu automatiquement. Après plusieurs échecs, un message l'indique et l'onglet Partage propose <i>Abandonner ces modifications</i> pour revenir à l'état du dossier.</li>
<li><b>Pas de résurrection</b> : un élément supprimé (ou rendu privé) par un collègue n'est pas recréé par une modification faite en même temps sur un autre poste.</li>
<li><b>Nettoyage automatique</b> (responsables) : les propositions traitées de plus de 90 jours et les éléments de la corbeille de plus de 180 jours sont retirés.</li></ul>
<h2>⚠ Programmes partagés</h2>
<p>Ouvrir un lien commun, un document utile ou une pièce jointe qui <b>lance un programme ou un script</b> (.exe, .bat, .cmd, .ps1, .vbs…) ajouté par un collègue demande d'abord une confirmation, avec le programme et ses arguments. Cochez « Ne plus demander pour ce programme » si vous lui faites confiance. Les liens personnels s'ouvrent directement.</p>
<h2>✅ Approbation des modifications</h2>
<p>Quand un membre ajoute ou modifie une tâche d'équipe, la tâche n'est pas modifiée tout de suite : une <b>proposition</b> est envoyée aux responsables (message « 📨 Envoyé aux responsables pour approbation »). La tâche affiche <b>⏳ modif. proposée</b> (ou <b>⏳ à approuver</b> pour une nouvelle tâche) et le bouton de la fiche devient <b>📨 Proposer la modification</b>. Plusieurs modifications successives du même membre sur la même tâche sont regroupées dans une seule proposition ; tant qu'une nouvelle tâche n'est pas approuvée, son auteur peut encore la corriger librement.</p>
<p>Les responsables traitent les propositions dans le menu <b>✅ Approbations</b> (le nombre en attente y est affiché) ou directement dans la fiche de la tâche : chaque proposition montre les champs changés (<i>avant → après</i>) ; <b>Approuver</b> applique les changements, <b>Refuser…</b> permet d'indiquer un motif (une nouvelle tâche refusée est supprimée). Un avertissement apparaît si la tâche a été modifiée depuis la proposition. L'auteur est prévenu de la décision à l'ouverture suivante ; il retrouve ses propositions dans <b>Mes propositions</b>, où il peut aussi les retirer.</p>
<p>Réglages (responsables) : Configuration → Équipe → <b>✅ Approbation des modifications</b> : activer ou non l'approbation, l'exiger aussi pour les nouvelles tâches, et dispenser d'approbation l'avancement et les étapes, le fait de terminer une tâche, ou les notes et pièces jointes.</p>
<h2>Historique</h2>
<p>Chaque modification d'un élément commun est tracée : qui, quand, quoi (et quels champs). Consultez-le dans la [[fiche|fiche]] d'une tâche (bouton <b>🕘 Historique</b>), dans <b>Archives</b> ou dans l'onglet <b>Partage</b>. La fiche indique aussi « Créé par … · modifié par … le … ».</p>
<h2>Corbeille</h2>
<p>Un élément supprimé n'est pas perdu : il va dans la <b>corbeille de l'équipe</b> (Archives → 🗑 Corbeille de l'équipe, réservée aux responsables), d'où il peut être <b>restauré</b> ou supprimé définitivement.</p>`);

  page('absences', '🌴 Absences et contraintes', 'version-partagee', ['absences', 'absence', 'contraintes', 'contrainte', 'créneau', 'créneaux', 'demi-journée', 'congés', 'vacances', 'rtt', 'formation', 'déplacement', 'maladie', 'télétravail', 'astreinte', 'réunion fixe', 'pris en compte', 'feuille d\'absence', 'planning des absences', 'disponibilité', 'absents'], `
<figure><img src="{{img}}/absences.png" alt="Planning des absences"><figcaption>Le planning des absences et contraintes de l'équipe.</figcaption></figure>
<p>Le menu <b>🌴 Absences</b> présente les absences et contraintes de toute l'équipe : une ligne par personne, une colonne par jour, chaque jour étant découpé en <b>créneaux</b> (par défaut <b>5 créneaux de 8 h 30 à 17 h</b> : 8h30, 10h12, 11h54, 13h36, 15h18 → 17h00). Week-ends et jours fériés sont hachurés.</p>
<h2>Absence ou contrainte ?</h2>
<ul><li>Une <b>absence</b> (congés, RTT, formation, déplacement, maladie…) rend la personne indisponible : elle apparaît dans « Absents aujourd'hui » et déclenche une alerte dans la fiche des tâches qui lui sont attribuées.</li>
<li>Une <b>contrainte</b> (télétravail, réunion fixe, astreinte, rendez-vous…) la rend partiellement disponible : elle apparaît dans « Contraintes du jour » et en barre hachurée.</li></ul>
<p>La liste des absences et contraintes, les heures de début et de fin de journée et le nombre de créneaux se règlent dans <b>Configuration → onglet 🌴 Absences</b> (responsables).</p>
<h2>Saisir</h2>
<ul><li>Cliquez dans votre ligne : la journée entière est proposée. <b>Glissez</b> sur plusieurs créneaux ou plusieurs jours pour une période précise. Ou bouton <b>＋ Saisir</b>.</li>
<li>Choisissez le type, les dates, le créneau de début et de fin (raccourcis <i>Journée entière / Matin / Après-midi</i>) et ajoutez un <b>💬 commentaire</b> visible par l'équipe.</li>
<li>La fenêtre indique la durée, un chevauchement éventuel et les tâches de la personne qui arrivent à échéance pendant l'absence.</li>
<li>Chaque membre saisit <b>ses propres</b> absences et contraintes ; un responsable peut saisir celles de tous.</li></ul>
<h2>✔ Pris en compte</h2>
<p>Un responsable coche <b>✔ Pris en compte par un responsable</b> dans la saisie : la barre devient pleine et affiche ✔ (les saisies non encore prises en compte sont en pointillés, leur nombre est rappelé sous le planning). Si le membre modifie ensuite les dates, le type ou les créneaux, la coche est retirée et la saisie doit être de nouveau prise en compte.</p>
<h2>📄 Feuille d'absence</h2>
<p>Le bouton <b>📄 Feuille d'absence</b> d'une saisie crée un PDF (nom, fonction, nature, période, durée, commentaire, prise en compte, signatures). <b>Modèle provisoire</b> : le modèle officiel sera intégré quand il sera fourni.</p>
<p>Vos congés déjà saisis dans [[jours-non-travailles|Jours non travaillés]] peuvent être ajoutés d'un clic (lien sous le planning). Filtres : personnes (toute l'équipe, moi, hiérarchie, un groupe) et absences / contraintes ; périodes de 4 semaines à 6 mois.</p>`);


  // =====================================================================
  page('integrations', 'Outlook et Excel', null, ['intégrations'], '');
  page('outlook', '📅 Outlook', 'integrations', ['outlook', 'réunions', 'calendrier outlook', 'synchronisation', 'ics', 'nouvel outlook', 'outlook web', 'mails signalés', 'drapeau', 'flag', 'envoyer les échéances', 'agenda'], `
<p>Configuration → <i>Calendrier Outlook</i>, cochez <b>Activer la liaison avec Outlook</b> puis choisissez la méthode.</p>
<h2>1. Lire vos réunions</h2>
<table><tr><th>Méthode</th><th>Quand l'utiliser</th></tr>
<tr><td><b>Outlook classique installé sur ce PC</b></td><td>Outlook « bureau » (Microsoft 365, 2019, 2021…). Lecture directe du calendrier, rien d'autre à faire.</td></tr>
<tr><td><b>Lien ICS</b></td><td>Nouvel Outlook ou Outlook web. Dans Outlook web : ⚙ Paramètres → Calendrier → Calendriers partagés → <i>Publier un calendrier</i> → « Peut afficher tous les détails » → copiez le lien <b>ICS</b> et collez-le dans la configuration.</td></tr></table>
<p>Les réunions apparaissent dans le panneau de l'écran Tâches, dans Ma journée, le Gantt et le Calendrier, et font l'objet d'un rappel. Le bouton ＋ d'une réunion crée une tâche « Préparer : … ». Synchronisation automatique toutes les N minutes, ou bouton ⟳.</p>
<h2>2. Mails signalés → tâches <small>(Outlook classique)</small></h2>
<p>Cochez <b>Créer une tâche pour chaque mail marqué d'un drapeau</b>. À chaque synchronisation, chaque nouveau mail signalé devient une tâche (titre = objet du mail, étiquette <code>@mail</code>, échéance = date d'échéance du drapeau). L'icône 📧 rouvre le mail dans Outlook.</p>
<ul><li><i>Tâche terminée ⇒ drapeau « terminé » dans Outlook</i> ;</li>
<li><i>Drapeau retiré dans Outlook ⇒ tâche terminée</i>.</li></ul>
<h2>3. Vos échéances dans le calendrier Outlook <small>(Outlook classique)</small></h2>
<p>Cochez <b>Ajouter mes échéances dans le calendrier Outlook</b> : chaque échéance devient un rendez-vous (catégorie « Mes Tâches », marqué <i>disponible</i>, sans rappel Outlook pour éviter les doublons), tenu à jour quand vous modifiez ou terminez la tâche. Ces rendez-vous ne sont pas réimportés comme réunions.</p>
<h2>4. Export .ics</h2>
<p>Bouton <b>📅 Exporter les échéances (.ics)</b> : fichier importable dans n'importe quel agenda (nouvel Outlook, Google Agenda, téléphone…).</p>
<p class="warn">« Outlook classique introuvable » : vous utilisez le nouvel Outlook. Passez à la méthode <b>Lien ICS</b> pour les réunions et à l'export .ics pour les échéances.</p>`);

  page('excel', '📊 Import et export Excel', 'integrations', ['excel', 'import', 'importer', 'xlsx', 'csv', 'modèle excel', 'colonnes', 'export', 'exporter', 'tableur'], `
<h2>Importer un planning</h2>
<ol><li>[[configuration|Configuration]] → <i>Import Excel</i> → <b>📥 Importer un fichier Excel…</b> (<code>.xlsx</code>, <code>.xls</code>, <code>.csv</code>, <code>.ods</code>).</li>
<li>Choisissez la <b>feuille</b>. Les colonnes sont <b>détectées automatiquement</b> (Tâche/Intitulé, Début, Échéance/Date limite, Avancement/%, Description/Commentaire, Thème/Catégorie, Statut, <b>Responsable</b>/Pilote, <b>Tâche parente</b>/Lot). Corrigez-les si besoin.</li>
<li>Vérifiez l'<b>aperçu</b> : dates non reconnues en rouge, lignes sans intitulé barrées.</li>
<li>Choisissez le <b>mode</b> : <i>Fusionner</i> (met à jour les tâches de même nom), <i>Ajouter</i>, ou <i>Remplacer les tâches importées précédemment</i>. Puis <b>Importer</b>.</li></ol>
<p><b>Responsable(s)</b> : un ou plusieurs noms séparés par virgule, « ; », « / » ou « et » ; les personnes inconnues sont ajoutées à l'[[equipe|équipe]]. <b>Tâche parente</b> : l'intitulé de la tâche principale ; la ligne devient une sous-tâche (la tâche principale est créée si elle n'existe pas).</p>
<p>Formats compris : dates Excel, <code>15/12/2026</code>, <code>2026-12-15</code>, <code>15 déc. 2026</code> ; avancement <code>50%</code>, <code>0,5</code> ou <code>50</code> ; statut <code>Terminé</code>, <code>Fait</code>, <code>Oui</code>, <code>X</code>… Les thèmes inconnus sont créés.</p>
<p class="tip"><b>Télécharger un modèle</b> fournit un fichier Excel prêt à remplir. Cochez « Mémoriser cette correspondance » pour ne plus avoir à régler les colonnes.</p>
<h2>Exporter</h2>
<p><b>📤 Exporter mes tâches en Excel</b> : toutes les tâches (y compris archivées), chaque tâche suivie de ses sous-tâches, avec tâche parente, responsables, début, échéance, avancement, statut, thème, priorité et description. Le fichier se ré-importe tel quel.</p>`);

  // =====================================================================
  page('reglages', 'Réglages', null, ['réglages', 'paramètres'], '');
  page('configuration', '⚙ Configuration', 'reglages', ['configuration', 'paramètres', 'réglages', 'options', 'onglets', 'thèmes', 'apparence', 'démarrage automatique', 'modèles', 'filtres enregistrés'], `
<p>Les réglages sont rangés en <b>onglets</b> (🎨 Mon affichage, Général, Rappels &amp; calendrier, Outlook &amp; Excel, Équipe, Carnet d'adresses, Thèmes &amp; données) ; l'onglet <i>Tout</i> affiche tout sur une seule page.</p>
<table><tr><th>Rubrique</th><th>Contenu</th></tr>
<tr><td>⚙ Général</td><td>Lancement avec Windows, démarrage réduit, comportement de la croix (zone de notification), [[widget|widget]], archivage automatique.</td></tr>
<tr><td>🎨 Mon affichage</td><td>Thème, couleurs, police, taille, disposition du menu et des panneaux, pages du menu, présentation des plannings et des liens. Voir [[affichage|Mon affichage]].</td></tr>
<tr><td>🔔 Échéances &amp; rappels</td><td>Voir [[rappels|Rappels]].</td></tr>
<tr><td>📊 Import Excel</td><td>Voir [[excel|Import et export Excel]].</td></tr>
<tr><td>📅 Calendrier Outlook</td><td>Voir [[outlook|Outlook]].</td></tr>
<tr><td>👥 Équipe</td><td>Membres (nom, matricule, couleur, fonction, e-mail, « Moi », actif) et réglages des sous-tâches. Voir [[equipe|Travail en équipe]].</td></tr>
<tr><td>📇 Carnet d'adresses · ✉ Envoi de documents</td><td>Personnes à qui envoyer des documents (annuaire Outlook), modèle du mail. Voir [[carnet|Carnet d'adresses]].</td></tr>
<tr><td>🏛 Hiérarchie</td><td>Les 4 niveaux (N+1 à N+4) et les réglages de la « Note associée » (intitulé, échéance, priorité). Voir [[equipe|Travail en équipe]].</td></tr>
<tr><td>🌴 Jours non travaillés</td><td>Voir [[jours-non-travailles|Jours non travaillés]].</td></tr>
<tr><td>⌨ Ajout rapide</td><td>Activation et choix du raccourci global : cliquez dans la case puis appuyez sur la combinaison voulue (ex. <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>N</kbd>). Voir [[ajout-rapide|Ajout rapide]].</td></tr>
<tr><td>🧩 Modèles et filtres</td><td>Renommer / supprimer les [[fiche|modèles de tâches]] et les [[taches|filtres enregistrés]].</td></tr>
<tr><td>🏷 Thèmes de classement</td><td>Nom, couleur, ordre (↑) des thèmes utilisés par les tâches et les liens. Supprimer un thème laisse ses éléments « sans thème ». Voir aussi [[themes|Ajouter des thèmes]].</td></tr>
<tr><td>💾 Données</td><td>Voir [[donnees|Données et sauvegardes]].</td></tr></table>
<p>Les réglages sont enregistrés immédiatement.</p>`);

  page('affichage', '🎨 Mon affichage', 'reglages', ['affichage', 'apparence', 'thème', 'thème sombre', 'thème clair', 'couleur', 'couleurs', 'fond', 'police', 'taille', 'zoom', 'agrandir', 'disposition', 'menu', 'fenêtres', 'panneau', 'contraste', 'page d\'accueil', 'densité'], `
<p>Configuration → onglet <b>🎨 Mon affichage</b> (ou le lien <i>🎨 Mon affichage</i> en bas du menu). Ces réglages sont <b>personnels</b> : ils restent sur votre poste et, en version partagée, chaque collègue garde les siens. Tout s'applique immédiatement.</p>
<h2>🎨 Thème et couleurs</h2>
<ul><li><b>14 thèmes</b> : sombres (Nuit bleue, Ardoise, Océan, Forêt, Aubergine, Braise, Contraste élevé), clairs (Clair, Papier, Sépia, Lavande, Menthe, Rose poudré) et <b>Automatique</b>, qui suit le mode clair ou sombre de Windows.</li>
<li><b>Couleur d'accentuation</b> (boutons, page active, curseurs) : une pastille ou n'importe quelle couleur ; la pastille hachurée revient à la couleur du thème.</li>
<li><b>Couleur de fond</b> et <b>motif</b> : uni, dégradé léger, teinté, points, quadrillage, rayures fines.</li>
<li><b>Coins</b> carrés, arrondis ou très arrondis ; animations activées ou non.</li></ul>
<h2>🔤 Police et taille</h2>
<p>Onze polices de Windows (Segoe UI, Calibri, Arial, Verdana, Georgia, Consolas…). La <b>taille de l'interface</b> va de 80 à 150 % ; elle se change aussi au clavier : <kbd>Ctrl</kbd> + molette, <kbd>Ctrl</kbd> <kbd>+</kbd> / <kbd>Ctrl</kbd> <kbd>−</kbd>, <kbd>Ctrl</kbd> <kbd>0</kbd> pour revenir à 100 %. La <b>densité</b> (compacte, normale, aérée) règle l'espacement des lignes.</p>
<h2>🧭 Disposition</h2>
<ul><li><b>Menu</b> à gauche, à droite, en haut ou en bas de la fenêtre, avec le texte ou en <b>icônes seules</b> (le nom de la page s'affiche au survol).</li>
<li><b>Panneau de Ma journée</b> (suggestions, absents, réunions) et <b>panneau des Tâches</b> (réunions à venir, jours non travaillés) : à droite, à gauche, en dessous ou masqué.</li>
<li>Compteurs et barre d'ajout rapide des Tâches affichés ou non ; contenu sur toute la largeur ou centré (grands écrans).</li></ul>
<h2>☰ Menu et pages</h2>
<p>Cochez les pages à garder dans le menu et changez leur ordre avec ▲ ▼. Choisissez la <b>page d'accueil</b> : une page précise, ou la dernière consultée.</p>
<h2>📅 Plannings et représentations</h2>
<p>Présentation proposée à l'ouverture : tri des tâches, colonnes du Kanban (statut, personne, priorité, thème), éléments du calendrier, période des absences, durée et regroupement du Gantt, style, épaisseur, couleur et texte des barres. Vous pouvez toujours changer la présentation sur la page elle-même.</p>
<h2>🔗 Affichage des liens</h2>
<p>Pour chaque page de liens : disposition, taille des encarts, nombre de colonnes, ordre, et éléments affichés (icônes, chemin, nombre de liens, encarts vides, liens masqués). La liste <b>Thèmes affichés</b> permet de cocher ou décocher chaque thème ; <i>Masquer les thèmes sans lien</i> les retire d'un clic. L'ordre et l'intitulé des encarts se règlent sur la page (glisser-déposer, ou <i>Ordre et intitulés des encarts…</i>).</p>
<p class="tip"><i>Rétablir l'affichage par défaut</i> remet le thème, la police et la disposition d'origine sans toucher à vos données.</p>`),
  page('themes', '🏷 Ajouter des thèmes', 'reglages', ['thème', 'thèmes', 'ajouter un thème', 'nouveau thème', 'catégorie', 'classement', 'couleur'], `
<p>Les thèmes classent les tâches et les liens, et donnent leur couleur aux barres du Gantt, aux cartes du Kanban, etc. Vous pouvez en ajouter autant que nécessaire, de plusieurs façons :</p>
<ul><li>dans toute liste « Thème » (fiche d'une tâche, fiche d'un lien, actions groupées, import Excel…) : choisissez <b>＋ Nouveau thème…</b>, tapez le nom, choisissez la couleur → le thème est créé et sélectionné aussitôt ;</li>
<li>écran [[liens|Liens utiles]] : bouton <b>🏷 ＋ Nouveau thème</b> ;</li>
<li>[[ajout-rapide|ajout rapide]] : un <code>#NomInconnu</code> crée automatiquement le thème (ex. <code>Audit fournisseur #Qualité</code>) ;</li>
<li>[[excel|import Excel]] : les thèmes inconnus de la colonne Thème sont créés ;</li>
<li>[[configuration|Configuration]] → <b>🏷 Thèmes de classement</b> → <b>＋ Ajouter un thème</b> : c'est aussi là que l'on renomme, change la couleur, réordonne (↑) ou supprime les thèmes.</li></ul>`);

  page('jours-non-travailles', '🌴 Jours non travaillés (congés, repos, RTT)', 'reglages', ['jours non travaillés', 'congés', 'vacances', 'repos', 'rtt', 'jrtt', 'jour férié', 'fériés', 'week-end', 'alsace', 'jours fixes', 'absence', 'jour ouvré'], `
<p>Configuration → <i>Jours non travaillés</i>. Ces jours sont colorés dans le [[gantt|Gantt]], le [[calendrier|Calendrier]] et Ma journée, signalés dans la fiche d'une tâche, et utilisés par les [[recurrence|récurrences]] « jour ouvré » ou « reporter au jour ouvré suivant ».</p>
<table><tr><th>Type</th><th>Couleur</th></tr>
<tr><td>Jour férié</td><td style="color:#ef4444">rouge</td></tr><tr><td>Vacances</td><td style="color:#22c55e">vert</td></tr>
<tr><td>Repos</td><td style="color:#06b6d4">cyan</td></tr><tr><td>RTT</td><td style="color:#a855f7">violet</td></tr>
<tr><td>Absence (autre)</td><td style="color:#f59e0b">orange</td></tr></table>
<h2>Week-end et jours fériés</h2>
<ul><li><b>Jours de week-end</b> : cliquez sur les jours concernés (par défaut samedi et dimanche ; adaptable pour un temps partiel, ex. mercredi).</li>
<li><b>Jours fériés français</b> calculés automatiquement chaque année (dont Pâques, Ascension, Pentecôte) ; option <b>Alsace-Moselle</b> (Vendredi saint, 26 décembre).</li></ul>
<h2>Vacances, congés, repos ponctuels</h2>
<p><b>＋ Ajouter une période</b> : date de début, date de fin, type (vacances, repos, RTT, férié, autre) et libellé (« Vacances d'été »). Un seul jour : même date de début et de fin.</p>
<h2>Jours fixes (RTT, repos récurrent)</h2>
<p><b>＋ Ajouter un jour fixe</b>, puis choisissez :</p>
<ul><li><b>Toutes les N semaines</b> un jour donné, à partir d'une date. Exemple : <i>RTT, chaque vendredi, toutes les 2 semaines, à partir du 04/12/2026</i> = un vendredi sur deux.</li>
<li><b>Une fois par mois</b> : le 1er, 2e, 3e, 4e ou dernier jour X du mois. Exemple : <i>Repos, chaque mercredi, dernier du mois</i>.</li>
<li><b>Jusqu'au</b> (facultatif) : date de fin de la règle.</li></ul>
<p>La ligne <b>Prochains jours non travaillés</b> permet de vérifier le résultat. Ils sont aussi rappelés dans le panneau de droite de l'écran Tâches.</p>`);

  page('widget', 'Zone de notification et widget', 'reglages', ['zone de notification', 'icône', 'barre des tâches', 'arrière-plan', 'widget', 'flottant', 'au premier plan', 'quitter', 'tray'], `
<figure class="small"><img src="{{img}}/widget.png" alt="Widget"></figure>
<h2>L'icône près de l'horloge</h2>
<p>Mes Tâches reste actif en arrière-plan avec une icône dans la zone de notification (si elle est masquée, cliquez sur <b>^</b> et glissez-la dans la barre). Un <b>point rouge</b> signale des tâches en retard ou dues aujourd'hui ; l'infobulle donne les compteurs.</p>
<ul><li><b>Clic gauche</b> : ouvre / masque la fenêtre.</li>
<li><b>Clic droit</b> : Tâches, Planning, Liens, Ajout rapide, Widget flottant, Synchroniser Outlook, Vérifier les rappels, Aide, <b>Quitter</b>.</li></ul>
<h2>Le widget flottant</h2>
<p>Petite fenêtre toujours visible listant <b>Ma journée</b>, les tâches <b>en retard</b>, <b>du jour</b> et <b>des prochains jours</b>, ainsi que les réunions du jour. Cochez une tâche pour la terminer. Déplacez-le par son titre, redimensionnez-le par ses bords (position mémorisée).</p>
<p>Activation : Configuration → <i>Général</i> → <b>Afficher le widget flottant</b> (option <i>toujours au premier plan</i>), ou par le menu de l'icône.</p>`);

  page('donnees', '💾 Données et sauvegardes', 'reglages', ['données', 'sauvegarde', 'restaurer', 'backup', 'dossier', 'MesTaches-data', 'data.json', 'onedrive', 'clé usb', 'perte'], `
<p>Toutes les données sont dans le dossier <b>MesTaches-data</b> situé à côté du programme :</p>
<table><tr><td><code>data.json</code></td><td>tâches, liens, réglages</td></tr>
<tr><td><code>sauvegardes\\</code></td><td>une copie automatique par jour, 14 jours conservés</td></tr>
<tr><td><code>cache\\</code></td><td>fichiers techniques (peut être supprimé)</td></tr></table>
<ul><li><b>Exporter une sauvegarde</b> : copie complète (.json) à conserver où vous voulez.</li>
<li><b>Restaurer une sauvegarde</b> : remplace les données actuelles (une copie de sécurité <code>data.json.avant-restauration</code> est gardée).</li>
<li>Pour revenir à une sauvegarde quotidienne : quittez l'application, copiez le fichier voulu de <code>sauvegardes</code> à la place de <code>data.json</code>.</li></ul>
<p class="tip">Copier le programme <b>et</b> son dossier MesTaches-data suffit pour changer d'ordinateur.</p>
<p class="warn">N'utilisez pas la même copie sur deux ordinateurs en même temps (par exemple via OneDrive) : les modifications de l'un écraseraient celles de l'autre.</p>`);

  // =====================================================================
  page('reference', 'Référence', null, ['référence'], '');
  page('raccourcis', '⌨ Raccourcis clavier', 'reference', ['raccourcis', 'clavier', 'touches', 'ctrl', 'f1'], `
<table><tr><th>Touches</th><th>Action</th></tr>
<tr><td><kbd>F1</kbd></td><td>Aide sur l'écran affiché</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>T</kbd></td><td>[[ajout-rapide|Ajout rapide]] depuis n'importe quel programme (modifiable)</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>N</kbd></td><td>Nouvelle tâche</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>F</kbd></td><td>Rechercher dans l'écran affiché</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>Z</kbd> / <kbd>Ctrl</kbd>+<kbd>Y</kbd></td><td>Annuler / rétablir</td></tr>
<tr><td><kbd>Ctrl</kbd>+clic, <kbd>Maj</kbd>+clic</td><td>[[selection|Sélection multiple]]</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>A</kbd></td><td>Sélectionner toutes les tâches affichées</td></tr>
<tr><td><kbd>Suppr</kbd></td><td>Supprimer la sélection</td></tr>
<tr><td><kbd>Échap</kbd></td><td>Fermer une fenêtre, désélectionner, annuler un glisser dans le Gantt</td></tr>
<tr><td><kbd>Entrée</kbd></td><td>Valider une fiche, ajouter une étape ou une tâche rapide</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>Entrée</kbd></td><td>Ajouter une note dans la fiche</td></tr>
<tr><td><kbd>Maj</kbd>+molette</td><td>Défilement horizontal du Gantt</td></tr></table>
<h2>Dans l'aide</h2>
<table><tr><td><kbd>Alt</kbd>+<kbd>←</kbd> / <kbd>Alt</kbd>+<kbd>→</kbd></td><td>Page précédente / suivante de l'historique</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>F</kbd></td><td>Onglet Rechercher</td></tr>
<tr><td><kbd>Ctrl</kbd>+<kbd>P</kbd></td><td>Imprimer la page</td></tr></table>`);

  page('faq', 'Questions fréquentes et dépannage', 'reference', ['faq', 'problème', 'dépannage', 'erreur', 'ne fonctionne pas', 'norton', 'antivirus', 'outlook introuvable', 'raccourci', 'rappel', 'notification', 'données perdues', 'quitter'], `
<details open><summary>Norton met le programme en quarantaine (« Unproven » / Insight)</summary><p>C'est lié à l'absence de signature numérique et au faible nombre d'utilisateurs, pas à un virus. Excluez le dossier du programme dans Norton <b>avant</b> d'y enregistrer et décompresser le fichier : voir [[demarrage|Installation et démarrage]]. Les mises à jour décompressées dans ce même dossier ne seront plus bloquées.</p></details>
<details><summary>Je ne vois pas les rappels</summary><p>Vérifiez que l'application tourne (icône près de l'horloge) et utilisez <b>Tester un rappel</b> dans la configuration. Avec le type « Notification Windows », vérifiez que les notifications ne sont pas désactivées (mode Concentration) : préférez « Fenêtre de rappel ».</p></details>
<details><summary>« Outlook classique introuvable »</summary><p>Vous utilisez le nouvel Outlook ou Outlook web : choisissez la méthode <b>Lien ICS</b>. Les mails signalés et l'envoi des échéances nécessitent Outlook classique ; utilisez sinon l'export .ics. Voir [[outlook|Outlook]].</p></details>
<details><summary>Le raccourci Ctrl+Alt+T ne fait rien</summary><p>Un autre logiciel l'utilise. Choisissez une autre combinaison dans Configuration → Ajout rapide ; l'état « ✓ Actif » confirme qu'elle fonctionne.</p></details>
<details><summary>J'ai supprimé une tâche par erreur</summary><p><kbd>Ctrl</kbd>+<kbd>Z</kbd> tout de suite. Sinon, les sauvegardes quotidiennes sont dans <code>MesTaches-data\\sauvegardes</code> (voir [[donnees|Données]]).</p></details>
<details><summary>Une tâche récurrente ne crée pas la suivante</summary><p>L'occurrence suivante est créée quand vous <b>cochez</b> la tâche. Vérifiez la fin de récurrence (date ou nombre de fois atteint) dans l'onglet 🔁 de la fiche.</p></details>
<details><summary>Le fichier d'aide .chm affiche des pages blanches</summary><p>Windows bloque les fichiers .chm téléchargés. Clic droit sur <code>MesTaches-Aide.chm</code> → <b>Propriétés</b> → cochez <b>Débloquer</b> en bas de l'onglet Général → OK. L'aide intégrée (<kbd>F1</kbd>) et le guide PDF ne sont pas concernés.</p></details>
<details><summary>Comment quitter complètement ?</summary><p>Clic droit sur l'icône de la zone de notification → <b>Quitter</b>. La croix de la fenêtre ne fait que la masquer (réglable).</p></details>
<details><summary>Comment ajouter un thème ?</summary><p>Choisissez « ＋ Nouveau thème… » dans n'importe quelle liste de thèmes, ou voir [[themes|Ajouter des thèmes]].</p></details>
<details><summary>La « Note associée » n'est attribuée à personne</summary><p>Renseignez au moins un niveau dans Configuration → 🏛 Hiérarchie (et cochez « Notes » pour ce niveau). Les notes déjà créées peuvent être réattribuées avec la sélection multiple → 👥 Attribuer… → ＋ 🏛 Hiérarchie.</p></details>
<details><summary>Je ne vois pas le champ « Attribuée à »</summary><p>Il faut d'abord composer l'équipe : Configuration → 👥 Équipe. Voir [[equipe|Travail en équipe]].</p></details>
<details><summary>L'avancement d'une tâche ne se modifie pas</summary><p>Il est calculé automatiquement à partir de ses étapes ou de ses sous-tâches. Pour le saisir à la main, désactivez « avancement = moyenne des sous-tâches » dans Configuration → Équipe, ou supprimez les étapes.</p></details>
<details><summary>Les dates du Gantt ne tiennent pas compte de mes congés</summary><p>Déclarez-les dans Configuration → [[jours-non-travailles|Jours non travaillés]].</p></details>
<details><summary>L'import Excel ne reconnaît pas mes dates</summary><p>Les dates en rouge dans l'aperçu ne sont pas reconnues : utilisez des cellules au format date Excel ou le format <code>jj/mm/aaaa</code>. Voir [[excel|Import Excel]].</p></details>`);

  // ---------------------------------------------------------------- utilitaires
  const byId = Object.fromEntries(P.map((p) => [p.id, p]));
  // pages de section : sommaire automatique des sous-pages
  for (const p of P) {
    if (!p.html) {
      const kids = P.filter((c) => c.parent === p.id);
      p.html = `<p>Cette partie contient :</p><ul class="toc-list">${kids.map((k) => `<li>[[${k.id}|${k.title}]]</li>`).join('')}</ul>`;
    }
  }
  /** Ordre de lecture (parcours en profondeur du sommaire). */
  const order = [];
  const walk = (parent) => P.filter((p) => p.parent === parent).forEach((p) => { order.push(p.id); walk(p.id); });
  walk(null);
  /** Page d'aide associée à chaque écran de l'application (F1). */
  const VIEW_PAGE = { tasks: 'taches', myday: 'ma-journee', kanban: 'kanban', calendar: 'calendrier', gantt: 'gantt', links: 'liens', mylinks: 'liens', mytasks: 'partage', mails: 'outlook', meetings: 'outlook', absences: 'absences', docs: 'documents', stats: 'statistiques', archives: 'archives', config: 'configuration', fiche: 'fiche' };
  /** Remplace [[id|texte]] et {{img}} selon la cible (app, chm, pdf). */
  function render(html, target, imgBase) {
    return html
      .replace(/\[\[([a-z0-9-]+)\|([^\]]+)\]\]/g, (_m, id, txt) => {
        if (!byId[id]) return txt;
        if (target === 'chm') return `<a href="${id}.html">${txt}</a>`;
        if (target === 'pdf') return `<a href="#${id}">${txt}</a>`;
        return `<a href="#" data-page="${id}">${txt}</a>`;
      })
      .replace(/\{\{img\}\}/g, imgBase || 'img');
  }
  const HELP = { pages: P, byId, order, VIEW_PAGE, render, version: '3.4.1' };
  if (typeof module !== 'undefined' && module.exports) module.exports = HELP;
  else window.HELP = HELP;
})();
