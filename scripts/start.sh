#!/bin/sh
# Lancé par iris-main (--after) une fois IRIS démarré : installe intersystems_pyprod (volume persistant /iris) puis déploie la démo (scripts/bootstrap-pharma.sh).
VENV=/iris/venv
LOG=/iris/bootstrap.log
(
  # intersystems_pyprod doit être importable par l'Embedded Python d'IRIS
  if [ ! -d /iris/python/intersystems_pyprod ]; then
    echo "== installation de intersystems_pyprod dans /iris/python" >> "$LOG"
    python3 -m pip install -q --break-system-packages --target /iris/python intersystems_pyprod >> "$LOG" 2>&1 || \
      { python3 -m venv /iris/venv-tmp && /iris/venv-tmp/bin/pip install -q --target /iris/python intersystems_pyprod >> "$LOG" 2>&1; }
  fi
  # venv fournissant la commande intersystems_pyprod (génération des classes)
  [ -x "$VENV/bin/intersystems_pyprod" ] || { python3 -m venv "$VENV" && PYTHONPATH= "$VENV/bin/pip" install -q intersystems_pyprod >> "$LOG" 2>&1; }
  sh /scripts/bootstrap-pharma.sh >> "$LOG" 2>&1
  # iris-main arrête le container quand l'exécution de --after se termine (tous ses descendants) : ce processus reste donc en vie
  exec tail -f /dev/null
) &
exit 0
