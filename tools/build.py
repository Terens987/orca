#!/usr/bin/env python3
"""Assemble app.js à partir des fichiers de src/ (dans l'ordre des numéros).
Tout le code partage un même bloc { … } : les fonctions et constantes d'un fichier
sont visibles dans les autres, comme avant le découpage.
Usage : python3 tools/build.py          (régénère app.js)
        python3 tools/build.py --check  (vérifie qu'app.js est à jour, pour les tests)"""
import pathlib, sys
root = pathlib.Path(__file__).resolve().parent.parent
src = root / 'src'
files = sorted(src.glob('[0-9][0-9]-*.js'))
out = (src / '_entete.txt').read_text(encoding='utf-8') + '{\n' + ''.join(f.read_text(encoding='utf-8') for f in files) + '}\n'
dest = root / 'app.js'
if '--check' in sys.argv:
    ok = dest.read_text(encoding='utf-8') == out
    print('app.js à jour' if ok else 'app.js PAS à jour : lancer python3 tools/build.py'); sys.exit(0 if ok else 1)
dest.write_text(out, encoding='utf-8'); print('app.js régénéré depuis', len(files), 'fichiers')
