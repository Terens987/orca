# Tests d'ORCA

Les tests ouvrent l'appli dans un navigateur automatique (Playwright) et remplacent Supabase par une
**base simulée** : ils ne touchent jamais la vraie base et n'utilisent que des données fictives
(`donnees-demo.json` : agents ALP, BRA, CHA, DEL, ECH, FOX).

| Fichier | Ce qui est vérifié |
| --- | --- |
| `test_moteur.js` | Calcul des vacations, pauses, heures effectives, MEDEVAC (moteur) |
| `test_pages.py` | Chaque page s'affiche sans erreur |
| `test_synchro.py` | Connexion, synchro entre deux postes, hors ligne puis retour du réseau, refus des droits, création et validation d'un compte |
| `test_fusion.py` | Deux personnes modifient le même PV en même temps : les deux saisies sont gardées |
| `test_vols_hors_ad.py` | Vol hors aérodrome en deux temps : départ validé, vol en cours en haut de la liste, puis lieu et heure d'arrivée |
| `test_import_vols.py` | Programme du BRIA (immatriculations coupées sur deux lignes) et fichier STATADS qui remplace les vols prévus |
| `test_import_pv.py` | PV Excel : ajouts montrés un par un, sans doublon ; résumé « Plus de détails » d'un vol |
| `test_terrains.py` | Raiatea et Moorea, encore vides : chaque page s'affiche sans rien reprendre de Bora Bora |

Lancer : `sh tests/lancer.sh` (depuis le dossier du dépôt).
Prérequis : `pip install playwright` puis `python3 -m playwright install chromium`.

- `test_parcours.py` : parcours complet à l'écran (30 saisies : PV, vols, TdS, absences, heures, licences…), sur ordinateur, téléphone et mode sombre. Avec deux adresses en argument, compare les données enregistrées par deux versions d'ORCA.
