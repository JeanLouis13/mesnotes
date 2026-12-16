# MesNotes — à lire en premier pour toute mise à jour

Application de notes façon « Keep », à nous : notes, listes à cocher, **listes de courses partagées**
(rangées par rayon), **suivi d'entretien** (échéances, garanties, factures), **recettes** (quantités
recalculées, envoi des ingrédients vers les courses), photos, dessins, notes vocales, étiquettes,
couleurs, épingles, archives, corbeille (7 jours), recherche, import Google Keep, sauvegarde.

- Version : **1.0.0** (16/12/2026).
- Type : **application web installable (PWA)**, un seul code pour PC (Chrome/Edge), Samsung (Chrome) et iPhone (Safari).
- Aucune dépendance, aucun outil de construction : de simples fichiers HTML/CSS/JS dans `app/`.
- Fonctionne hors ligne (service worker `app/sw.js` + stockage IndexedDB).

## Où sont les données

| Quoi | Où |
|---|---|
| Notes sur l'appareil | IndexedDB `mesnotes` (stores `notes`, `blobs` = photos/vocaux, `meta`, `ops` = suppressions en attente) |
| Notes privées dans le Drive | espace caché de l'appli (`appDataFolder`) : `note-<id>.json`, `att-<id>` (fichiers), `labels.json` |
| Note partagée | fichier normal du Drive du propriétaire, type `application/vnd.mesnotes.note+json`, photos incluses (base64) ; l'espace caché garde un « talon » `{stub, sharedFileId}` |
| Rappels | événements Google Agenda (agenda principal), lien `…/#note=<id>` dans la description |

## Synchronisation (`app/js/sync.js`)
- Toutes les 15 s quand l'appli est visible, au retour d'Internet, au retour sur l'appli, et 1,5 s après chaque modification.
- Réception : on liste l'espace caché ; un fichier dont la `version` Drive a changé est relu.
- **Conflit** (note modifiée ici ET ailleurs) : on garde les deux ; la copie locale devient une nouvelle note « (autre version, date) » marquée ⚠.
- Envoi : chaque note « dirty » est envoyée ; les rappels en attente créent/modifient l'événement Agenda.
- Connexion Google : jeton d'accès de Google Identity Services (1 h). À l'expiration, le premier clic le renouvelle (petite fenêtre Google), sinon bandeau « Reconnecter ».

## Fichiers
- `app/index.html`, `app/css/style.css` : écran.
- `app/js/config.js` : **réglages Google à remplir** (CLIENT_ID, API_KEY, APP_ID).
- `app/js/util.js` (modèle de note, couleurs), `db.js` (stockage), `google.js` (connexion, Drive, Agenda, sélecteur),
  `sync.js`, `types.js` (rayons, entretien, recettes), `editor.js` (fenêtre d'édition), `app.js` (écran principal, menus, paramètres, import),
  `draw.js` (dessin), `keep-import.js` (lecture du .zip Takeout + sauvegarde), `help.js` (aide F1).
- `build/make-icons.py` : régénère les icônes (post-it jaune, fond bleu nuit).
- Dans ce dépôt, le contenu de `app/` est à la racine (c'est ce que GitHub Pages publie).
- `test/` : faux Google (`mock-server.js`) + 6 séries de tests Playwright (`run.sh`).

## Mise en place Google (une seule fois, compte Google du Boss)
1. https://console.cloud.google.com → nouveau projet « MesNotes ».
2. « API et services » → Bibliothèque : activer **Google Drive API**, **Google Calendar API**, **Google Picker API**.
3. « Écran de consentement OAuth » : type **Externe**, nom MesNotes, e-mail du Boss ; champs d'application :
   `drive.appdata`, `drive.file`, `calendar.events` ; **Utilisateurs test** : le Gmail du Boss + ceux de la famille
   (mode « Test » : avertissement « Google n'a pas validé cette application » → « Continuer »).
4. « Identifiants » → **ID client OAuth** type « Application Web », origine JavaScript autorisée = l'adresse du site
   (ex. `https://<compte>.github.io`). Copier l'ID dans `CLIENT_ID`.
5. « Identifiants » → **Clé API**, restreinte à « Google Picker API » et au site. Copier dans `API_KEY`.
6. Numéro du projet (page d'accueil du projet) → `APP_ID`.

## Mise en ligne (GitHub Pages)
- Dépôt GitHub public `mesnotes`, contenu de `app/` à la racine, Pages sur la branche `main`.
- **À chaque nouvelle version : changer `VERSION` dans `app/sw.js`** (sinon les appareils gardent l'ancienne) et `VERSION` dans `app.js`.
  L'appli affiche alors « Nouvelle version disponible → Mettre à jour ».

## Tests
`sh test/run.sh` (Node 22, Playwright, Chrome dans `/usr/bin/google-chrome`).
s1 notes/listes/étiquettes/corbeille · s2 courses, recette→courses, entretien, rappels Agenda · s3 synchro 2 appareils,
hors ligne, conflit, photos, suppression · s4 liste partagée entre 2 comptes · s5 import Keep, dessin, vocal, sauvegarde ·
s6 téléphone et ouverture hors ligne. Safari/iPhone n'est pas testable ici : à vérifier sur l'appareil.
