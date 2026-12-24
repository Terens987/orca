# ORCA — Organisation des Ressources du Contrôle Aérien

Application web de la tour de Bora Bora (NTTB) : PV journalier, tableau de service, absences, licences,
formations, heures effectives et envois mensuels. Elle fonctionne hors ligne et se synchronise avec Supabase.

Ce dépôt ne contient **que du code** : aucune donnée de personnel. Les données sont dans la base.

## Organisation du code

| Fichier | Rôle |
| --- | --- |
| `index.html` | Page unique : menu, styles, configuration (adresse et clé publique Supabase) |
| `sync.js` | Connexion, synchronisation (avec fusion des modifications simultanées), hors ligne, comptes, import, sauvegarde |
| `engine.js` | Moteur de calcul : vacations, pauses, heures, nuits, extensions, MEDEVAC |
| `lic.js` | Échéances des licences |
| `pvxl.js` | Lecture des PV Excel |
| `xport.js` | Exports Excel et Word |
| `src/*.js` | **Les pages de l'appli, un fichier par module** (PV, TdS, absences, licences, formations…) |
| `app.js` | Fichier assemblé à partir de `src/` : **ne pas le modifier à la main** |
| `sw.js` | Mise en cache pour l'usage hors ligne |

## Modifier une page

1. Modifier le fichier concerné dans `src/` (par exemple `src/15-formations.js`).
2. Régénérer `app.js` : `python3 tools/build.py`.
3. Monter le numéro de cache dans `sw.js` (`orca-vNN`).
4. Lancer les tests : `sh tests/lancer.sh`.
5. Pousser sur `main` : le site est en ligne une à deux minutes plus tard.

Les fichiers de `src/` partagent le même espace de noms : une fonction définie dans l'un est utilisable dans les autres.
Les réglages propres à chaque aérodrome (horaires ATS, règles locales) sont dans le tableau `SITES` de `src/00-coeur.js`.
