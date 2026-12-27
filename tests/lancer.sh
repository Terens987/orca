#!/bin/sh
# Lance tous les tests d'ORCA (base simulée : aucune donnée réelle, aucun accès à Supabase).
# Prérequis : python3, pip install playwright && python3 -m playwright install chromium
set -e
cd "$(dirname "$0")/.."
python3 tools/build.py --check
python3 -m http.server 8765 >/dev/null 2>&1 & SRV=$!
trap 'kill $SRV' EXIT
sleep 1
cd tests
node test_moteur.js
for t in test_pages.py test_synchro.py test_fusion.py test_formations.py test_poste_partage.py test_vols_hors_ad.py test_terrains.py test_import_vols.py test_import_pv.py test_parcours.py; do echo "== $t"; python3 "$t"; done
