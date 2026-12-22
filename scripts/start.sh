#!/bin/sh
# Lancé par iris-main (--after) une fois IRIS démarré : installe intersystems_pyprod et JupyterLab (volume persistant /iris), lance JupyterLab
# (kernels Embedded Python dans le container, namespace PHARMA ; publié par nginx sur /jupyter/) puis déploie la démo (scripts/bootstrap-pharma.sh).
VENV=/iris/venv
LOG=/iris/bootstrap.log
(
  # intersystems_pyprod doit être importable par l'Embedded Python d'IRIS
  if [ ! -d /iris/python/intersystems_pyprod ]; then
    echo "== installation de intersystems_pyprod dans /iris/python" >> "$LOG"
    python3 -m pip install -q --break-system-packages --target /iris/python intersystems_pyprod >> "$LOG" 2>&1 || \
      { python3 -m venv /iris/venv-tmp && /iris/venv-tmp/bin/pip install -q --target /iris/python intersystems_pyprod >> "$LOG" 2>&1; }
  fi
  # venv : commande intersystems_pyprod (génération des classes) + JupyterLab et bibliothèques des notebooks
  [ -x "$VENV/bin/pip" ] || python3 -m venv "$VENV"
  [ -x "$VENV/bin/intersystems_pyprod" ] || PYTHONPATH= "$VENV/bin/pip" install -q intersystems_pyprod >> "$LOG" 2>&1
  [ -x "$VENV/bin/jupyter-lab" ] || { echo "== installation de JupyterLab" >> "$LOG"; PYTHONPATH= "$VENV/bin/pip" install -q jupyterlab ipykernel pandas matplotlib >> "$LOG" 2>&1; }

  # JupyterLab : environnement hérité par les kernels = connexion locale (mémoire partagée) à IRIS, namespace PHARMA
  (
    export PYTHONPATH=/usr/irissys/lib/python IRISINSTALLDIR=/usr/irissys IRISUSERNAME=_SYSTEM IRISPASSWORD="${IRIS_PASSWORD:-SYS}" IRISNAMESPACE=PHARMA
    exec "$VENV/bin/jupyter-lab" --ip=0.0.0.0 --port=8889 --no-browser --ServerApp.base_url=/jupyter \
      --ServerApp.token="${JUPYTER_TOKEN:-pharma}" --ServerApp.root_dir=/notebooks >> /iris/jupyter.log 2>&1
  ) &

  sh /scripts/bootstrap-pharma.sh >> "$LOG" 2>&1
  # iris-main arrête le container quand l'exécution de --after se termine (tous ses descendants) : ce processus reste donc en vie
  exec tail -f /dev/null
) &
exit 0
