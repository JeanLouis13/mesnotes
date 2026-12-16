// Contenu de l'aide (touche F1 ou bouton ❓).
const Help = {
  html: `
<div class="help">
<p><b>MesNotes</b> garde vos notes, listes, photos, dessins, enregistrements, listes de courses, suivis d'entretien et recettes.
Tout est enregistré sur l'appareil et, une fois votre compte Google connecté, copié dans votre Google Drive pour être retrouvé sur vos autres appareils (PC, Samsung, iPhone).</p>

<h4>✏️ Créer</h4>
<ul>
<li>Cliquez sur <b>« Créer une note… »</b> en haut, ou sur le bouton <b>＋</b> sur le téléphone.</li>
<li>Les petits boutons à droite créent directement : ☑ une liste à cocher, 🛒 une liste de courses, 🔧 un suivi d'entretien, 🍳 une recette, ✏️ un dessin, 🖼 une note avec photo.</li>
<li>Tout s'enregistre tout seul pendant que vous tapez. Fermez avec <b>Fermer</b> ou la touche <kbd>Échap</kbd>.</li>
</ul>

<h4>🗂 Ranger</h4>
<ul>
<li>📌 <b>Épingler</b> : la note reste en haut.</li>
<li>🎨 <b>Couleur</b>, 🏷 <b>Étiquettes</b> (par exemple « Maison », « Travail ») : les étiquettes apparaissent dans le menu de gauche pour retrouver vite leurs notes.</li>
<li>📦 <b>Archiver</b> : la note disparaît de l'accueil mais reste dans « Archives ».</li>
<li>🗑 <b>Supprimer</b> : la note va dans la Corbeille, d'où on peut la restaurer pendant 7 jours.</li>
<li><b>Clic droit</b> sur une note (ou appui long sur le téléphone) : menu rapide.</li>
</ul>

<h4>🔍 Rechercher</h4>
<p>Tapez dans la barre du haut (raccourci <kbd>/</kbd>) : la recherche porte sur les titres, textes, éléments de liste, étiquettes, ingrédients et entretiens.</p>

<h4>☑ Listes à cocher</h4>
<ul>
<li><kbd>Entrée</kbd> ajoute un élément, <kbd>Retour arrière</kbd> sur un élément vide le supprime.</li>
<li>Faites glisser la poignée ⠿ pour changer l'ordre. Les éléments cochés descendent en bas.</li>
<li>Vous pouvez cocher directement sur la carte, sans ouvrir la note.</li>
</ul>

<h4>🛒 Liste de courses</h4>
<ul>
<li>Les articles sont rangés tout seuls par rayon ; le petit menu à côté de chaque article permet de changer de rayon.</li>
<li>En tapant, MesNotes propose les articles déjà achetés.</li>
<li><b>Tout décocher</b> remet la liste à zéro pour les prochaines courses ; <b>Retirer les cochés</b> les enlève.</li>
<li>Partagez-la (👤) avec la famille : chacun ajoute et coche, tout le monde voit les changements.</li>
</ul>

<h4>🔧 Suivi d'entretien</h4>
<ul>
<li>Une fiche par équipement (voiture, chaudière, électroménager…).</li>
<li><b>Ajouter une intervention</b> : date, opération, coût, kilométrage et photo de la facture.</li>
<li><b>Prochaine échéance</b> : un rappel est créé dans votre Google Agenda. En enregistrant l'entretien prévu, la suivante est programmée toute seule.</li>
<li><b>Garantie</b> : date de fin et facture ; rappel un mois avant la fin.</li>
</ul>

<h4>🍳 Recettes</h4>
<ul>
<li>Onglet <b>Modifier</b> : ingrédients (une ligne par ingrédient, par exemple « 200 g de farine »), étapes, temps, nombre de personnes.</li>
<li>Onglet <b>Cuisiner</b> : changez le nombre de personnes avec − et +, les quantités sont recalculées. Touchez une étape pour la marquer faite.</li>
<li><b>Ajouter à ma liste de courses</b> : choisissez les ingrédients qui manquent, ils vont dans le bon rayon.</li>
</ul>

<h4>🖼 Photos, ✏️ dessins, 🎤 enregistrements</h4>
<ul>
<li>Sur le téléphone, 🖼 propose aussi de prendre une photo.</li>
<li>Touchez une photo pour l'agrandir, la télécharger, dessiner dessus ou la supprimer.</li>
<li>🎤 enregistre un message vocal dans la note.</li>
</ul>

<h4>🔔 Rappels</h4>
<p>Le rappel est ajouté à votre <b>Google Agenda</b> : votre téléphone et votre PC vous préviennent comme pour un rendez-vous, même si MesNotes est fermée. Dans l'événement, un lien rouvre la note.</p>

<h4>👤 Partager</h4>
<p>Entrez l'adresse Gmail de la personne. Elle reçoit un e-mail ; dans sa propre MesNotes, elle ouvre le menu <b>« Partagées avec moi »</b> puis <b>« Ajouter une note partagée »</b>. Ensuite, chacun voit les modifications de l'autre.</p>

<h4>☁️ Synchronisation</h4>
<ul>
<li>Le petit nuage en haut indique l'état : ☁️ à jour, 🔄 en cours, 📴 hors ligne (les modifications partiront au retour d'Internet), 🔑 connexion Google à renouveler (cliquez dessus).</li>
<li>Si une note a été modifiée sur deux appareils en même temps, les deux versions sont gardées : la seconde porte la mention « autre version ».</li>
<li>Vos notes sont rangées dans un espace caché de votre Google Drive, réservé à MesNotes : elles n'encombrent pas votre Drive.</li>
</ul>

<h4>📥 Importer depuis Google Keep</h4>
<p>⚙ Paramètres → <b>Importer mes notes Keep</b> : les étapes sont expliquées dans la fenêtre.</p>

<h4>📲 Installer sur un appareil</h4>
<ul>
<li><b>PC (Chrome ou Edge)</b> : icône « Installer » au bout de la barre d'adresse, ou ⚙ Paramètres → Installer.</li>
<li><b>Samsung (Chrome)</b> : menu ⋮ → « Ajouter à l'écran d'accueil » → Installer.</li>
<li><b>iPhone (Safari)</b> : bouton Partager ⬆ → « Sur l'écran d'accueil ».</li>
</ul>

<h4>⌨️ Raccourcis clavier</h4>
<p><kbd>F1</kbd> aide · <kbd>/</kbd> rechercher · <kbd>C</kbd> nouvelle note · <kbd>L</kbd> nouvelle liste · <kbd>Échap</kbd> fermer · <kbd>Ctrl</kbd>+<kbd>Z</kbd> annuler dans le dessin.</p>
<p class="hint">Astuce : laissez la souris un instant sur un bouton pour voir une bulle d'explication.</p>
</div>`,
};
