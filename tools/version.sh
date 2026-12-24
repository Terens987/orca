#!/bin/sh
# Monte la version de l'appli d'un cran : cache du service worker (sw.js) et numéro affiché (index.html).
cd "$(dirname "$0")/.."
n=$(grep -o "orca-v[0-9]*" sw.js | head -1 | tr -dc 0-9); m=$((n+1))
sed -i "s/orca-v$n/orca-v$m/" sw.js && sed -i "s/window.ORCA_V = $n;/window.ORCA_V = $m;/" index.html && echo "version $m"
