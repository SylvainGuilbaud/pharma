#!/bin/sh
# Déploie la démonstration PHARMA (distributeur pharmaceutique, namespace PHARMA) à chaque (re)création du container. Lancé par scripts/start.sh, DANS le container (monté sur /scripts). Idempotent : chaque étape ne s'exécute que si son résultat est absent.
#   BOOTSTRAP_FORCE=1 : recharge et recompile les classes et la production (les DONNÉES ne sont jamais régénérées : voir PHARMA_RESEED)
#   PHARMA_RESEED=1   : efface et régénère le jeu de données (24 mois d'historique, environ 45 s)
#   PHARMA_SIM=0      : ne démarre pas la production (pas de commandes simulées)
#
# Déjà fait par le CPF merge (iris-merge.cpf) : bases PHARMA_DATA / PHARMA_CODE, namespace PHARMA, application web /pharma/api, rôle PharmaValideur et comptes valideurs.
# Fait ici, dans l'ordre :
#   1. classes ObjectScript : src/Pharma (modèle, cubes, API REST, processus BPL, installation, Pharma.Prod.Connections : liens de la production)
#   1b. DSW + MDX2JSON, pivots et tableaux de bord
#   2. sécurité et workflow : rôle IRIS PharmaValideur, comptes valideurs, rôles de workflow (Pharma.Setup:Workflow), tâche de purge des messages à 180 jours (Pharma.Setup:PurgeTask)
#   3. données synthétiques et construction des cubes PharmaVentes et PharmaStocks (Pharma.Seed:Run), seulement si les tables sont vides
#   3b. contrôle de fonds : classes Pharma.Fin, cubes PharmaFonds / PharmaControles, budgets annuels (Pharma.Fin.Setup:Installer), BPL Pharma.BPL.ControleFonds
#   3d. Supply Chain Orchestrator : projection de Pharma.* dans SC_Data.* (Pharma.SC.Projection), KPI PharmaSC.KPI.* sur les cubes SC
#   4. flux pyprod : hôtes (PharmaFlux.py) et production (PharmaProduction.py) + liens de la page « Production Configuration »
#   5. démarrage automatique de la production PharmaFlux.PharmaProduction (et démarrage maintenant)
set -u
export PYTHONDONTWRITEBYTECODE=1
FORCE="${BOOTSTRAP_FORCE:-0}"
PASSWORD="${IRIS_PASSWORD:-SYS}"
PROD=PharmaFlux.PharmaProduction
VENV=/iris/venv

log() { printf '\n[%s] == PHARMA %s\n' "$(date '+%F %T')" "$*"; }
os() { { cat; printf 'halt\n'; } | iris session IRIS -U "$1" 2>&1 | grep -a -v -E '^(Node: |[%A-Za-z]*> ?)?$'; }
q() { printf 'write "R=",(%s),!\nhalt\n' "$2" | iris session IRIS -U "$1" 2>/dev/null | sed -n 's/.*R=//p' | tail -1; }
qsql() { printf 'set rs=##class(%%SQL.Statement).%%ExecDirect(,"%s") if rs.%%Next() { write "R=",rs.%%GetData(1),! }\nhalt\n' "$2" | iris session IRIS -U "$1" 2>/dev/null | sed -n 's/.*R=//p' | tail -1; }
need() { [ "$FORCE" = 1 ] || [ "$(q "$1" "$2")" != 1 ]; }
classexists() { printf '##class(%%Dictionary.ClassDefinition).%%ExistsId("%s")' "$1"; }

# --- attente : namespace PHARMA créé par le CPF merge
i=0; until [ "$(q PHARMA 1)" = 1 ]; do i=$((i+1)); [ $i -gt 60 ] && { echo "namespace PHARMA indisponible"; exit 1; }; sleep 5; done

# --- 1. classes
if need PHARMA "$(classexists Pharma.API.REST)&&$(classexists Pharma.BPL.ValidationDeuxNiveaux)&&$(classexists Pharma.Prod.Connections)"; then
  log "1. classes"
  os PHARMA <<'OS'
set sc=$system.OBJ.Import("/src/Pharma","ck/recursive") write "Pharma : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
// le processus BPL génère ses classes (Context, Thread) à sa compilation : sur une instance neuve l'import peut les laisser non compilées (CLASS DOES NOT EXIST : Context)
set sc=$system.OBJ.Compile("Pharma.BPL.*","ckf") write "Pharma.BPL : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
OS
fi

# --- application web de l'API (le CPF merge la crée ; ce rattrapage couvre une instance dont le CPF est antérieur)
os PHARMA <<'OS'
set sc=##class(Pharma.Setup).Application()
// pivots de l'Analyzer protégés : Save / Delete refusés (EventClass de /csp/pharma)
set sc=$system.OBJ.Load("/src/Pharma/API/Evenements.cls","ck") write "Evenements : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
set sc=##class(Pharma.Setup).ProtegerPivots()
// tâche qui termine les processus REST DeepSee bloqués (panneaux vides)
set sc=$system.OBJ.Load("/src/Pharma/Sim/NettoyerDeepSee.cls","ck") write "NettoyerDeepSee : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
set sc=##class(Pharma.Setup).NettoyageDeepSee()
OS

# --- DSW + MDX2JSON (téléchargés depuis GitHub, installés directement dans PHARMA) puis pivots et tableaux de bord DeepSee (src/Pharma/Analytics)
if need PHARMA "\$select(##class(%Dictionary.ClassDefinition).%ExistsId(\"MDX2JSON.REST\")&&##class(%File).Exists(\"/iris/dsw/index.html\"):1,1:0)"; then
  log "DSW + MDX2JSON"
  if python3 -B /scripts/dsw-fetch.py /iris/dsw /tmp/mdx2json_src; then
    os PHARMA < /scripts/dsw-configure.os
  else
    echo "!! téléchargement de DSW impossible (réseau ?) : relancer le container"
  fi
fi
os PHARMA <<'OS'
set sc=$system.OBJ.Import("/src/Pharma/Analytics","ck") write "Pivots et tableaux de bord Pharma : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
OS

# --- 2. sécurité et workflow
log "2. sécurité et workflow"
os PHARMA <<'OS'
set sc=##class(Pharma.Setup).Workflow() write "Pharma.Setup:Workflow : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
set sc=##class(Pharma.Setup).PurgeTask(180) write "Pharma.Setup:PurgeTask (rétention 180 j) : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
OS

# --- 3. données et cubes
n="$(qsql PHARMA "SELECT COUNT(*) FROM Pharma.Produit")"
if [ "${PHARMA_RESEED:-0}" = 1 ] || [ "${n:-0}" = 0 ]; then
  log "3. jeu de données synthétique (24 mois) et cubes"
  os PHARMA <<'OS'
set sc=##class(Pharma.Seed).Run(24) write "Pharma.Seed:Run : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
OS
else
  for cube in PharmaVentes PharmaStocks; do
    fc="$(q PHARMA "##class(%DeepSee.Utils).%GetCubeFactClass(\"$cube\")")"
    c=0; [ -n "$fc" ] && c="$(qsql PHARMA "SELECT COUNT(*) FROM $(echo "${fc%.*}" | tr . _).${fc##*.}")"
    if [ "${c:-0}" = 0 ]; then
      log "3. construction du cube $cube"
      os PHARMA <<OS
set sc=##class(%DeepSee.Utils).%BuildCube("$cube",1,0) write "$cube : ",\$select(sc:"OK",1:\$system.Status.GetErrorText(sc)),!
OS
    fi
  done
fi

# --- 3b. contrôle de fonds (idempotent) : classes, puis budgets annuels et cubes si aucun budget n'existe
if need PHARMA "$(classexists Pharma.Fin.Budget)&&$(classexists Pharma.Cube.Fonds)&&$(classexists Pharma.BPL.ControleFonds)"; then
  log "3b. classes du contrôle de fonds"
  os PHARMA <<'OS'
set sc=$system.OBJ.Import("/src/Pharma/Fin","ck/recursive") write "Pharma.Fin : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
set sc=$system.OBJ.Load("/src/Pharma/Cube/Fonds.cls","ck") write "Cube Fonds : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
set sc=$system.OBJ.Load("/src/Pharma/Cube/Controles.cls","ck") write "Cube Controles : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
set sc=$system.OBJ.Load("/src/Pharma/CubeSync.cls","ck")
set sc=$system.OBJ.Load("/src/Pharma/API/REST.cls","ck") write "REST : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
set sc=$system.OBJ.Load("/src/Pharma/BPL/ControleFonds.cls","ck") write "BPL ControleFonds : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
set sc=$system.OBJ.Import("/src/Pharma/Analytics","ck") write "Pivots et tableaux de bord : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
OS
fi

# --- 3c. KPI DeepSee (idempotent) : Pharma.KPI.Fonds / Rejets / Stocks / Controle (tableau de bord « Indicateurs » importé avec Analytics)
if need PHARMA "$(classexists Pharma.KPI.Fonds)&&$(classexists Pharma.KPI.Controle)"; then
  log "3c. KPI DeepSee"
  os PHARMA <<'OS'
set sc=$system.OBJ.Import("/src/Pharma/KPI","ck/recursive") write "KPI : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
set sc=$system.OBJ.Import("/src/Pharma/Analytics","ck") write "Tableaux de bord : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
OS
fi
nb="$(qsql PHARMA "SELECT COUNT(*) FROM Pharma_Fin.Budget")"
if [ "${nb:-0}" = 0 ]; then
  log "3b. budgets annuels et cubes PharmaFonds / PharmaControles"
  os PHARMA <<'OS'
set sc=##class(Pharma.Fin.Setup).Installer() write "Pharma.Fin.Setup:Installer : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
OS
fi

# --- 3d. Supply Chain Orchestrator (image supplychainorchestrator-community, namespace SC) : projection de Pharma.* dans SC_Data.* et KPI sur les cubes SC
#         (Pharma.SC.Projection est compilée dans PHARMA et dans SC ; les classes KPI PharmaSC.KPI.* seulement dans SC, où se trouvent les cubes)
if need PHARMA '$data(^Pharma.SC("hwm","cmd"))'; then
  if [ "$(q SC '##class(%Dictionary.ClassDefinition).%ExistsId("SC.Data.SalesOrder")')" = 1 ]; then
    log "3d. Supply Chain Orchestrator : classes, KPI et première projection"
    os SC <<'OS'
set sc=$system.OBJ.Load("/src/Pharma/SC/Projection.cls","ck") write "Projection (SC) : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
set sc=$system.OBJ.ImportDir("/src/PharmaSC/KPI","*.cls","ck",,1) write "KPI SC : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
write "KPI natifs SC : ",$select($system.Status.IsOK(##class(Pharma.SC.Projection).KpiNatifs()):"OK",1:"ERREUR"),!
write "Droits SC_Data : ",$system.Status.IsOK(##class(Pharma.SC.Projection).Droits()),!
OS
    os PHARMA <<'OS'
set sc=$system.OBJ.Load("/src/Pharma/SC/Projection.cls","ck") write "Projection (PHARMA) : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
write "Synchronisation : ",##class(Pharma.SC.Projection).Sync(1),!
OS
  else
    echo "!! namespace SC (Supply Chain Orchestrator) absent : image irishealth-community ? projection ignorée"
  fi
fi
# --- 4. flux pyprod
if need PHARMA "$(classexists $PROD)"; then
  log "4. composants pyprod"
  [ -x "$VENV/bin/intersystems_pyprod" ] || PYTHONPATH= "$VENV/bin/pip" install -q intersystems_pyprod
  for SCRIPT in PharmaFlux.py PharmaProduction.py; do
    echo "-- $SCRIPT"
    ( cd /pyprod && \
      IRISINSTALLDIR=/usr/irissys COMLIB=/usr/irissys/bin IRISUSERNAME=_SYSTEM IRISPASSWORD="$PASSWORD" IRISNAMESPACE=PHARMA \
      PYTHONPATH=/usr/irissys/lib/python:/iris/python LD_LIBRARY_PATH=/usr/irissys/bin \
      "$VENV/bin/intersystems_pyprod" "/pyprod/$SCRIPT" 2>&1 | grep -a -E 'rror|WARNING|finished' )
  done
  os PHARMA <<'OS'
write "Liens de la production : ",##class(Pharma.Prod.Connections).InstallInPackage("PharmaFlux")," classes mises à jour",!
OS
  # le processus BPL utilise PharmaFlux.CommandeMsg (classe pyprod) : il ne se compile qu'une fois les flux chargés
  os PHARMA <<'OS'
set sc=$system.OBJ.Compile("Pharma.BPL.*","ckf") write "Pharma.BPL (après pyprod) : ",$select(sc:"OK",1:$system.Status.GetErrorText(sc)),!
OS
fi

# --- 5. production : démarrage automatique + démarrage maintenant
if [ "${PHARMA_SIM:-1}" != 0 ]; then
  log "5. production $PROD"
  os PHARMA <<OS
if '##class(%Dictionary.ClassDefinition).%ExistsId("$PROD") { write "production absente",! quit }
set sc=##class(Ens.Director).SetAutoStart("$PROD")
write "démarrage automatique : ",\$select(sc:"OK",1:\$system.Status.GetErrorText(sc)),!
do ##class(Ens.Director).GetProductionStatus(.rp,.rs)
if \$get(rs)'=1 { set sc=##class(Ens.Director).StartProduction("$PROD") write "démarrage : ",\$select(sc:"OK",1:\$system.Status.GetErrorText(sc)),! }
OS
fi
log "terminé"
