# Démonstration PHARMA : distributeur pharmaceutique

<p align="center"><img src="docs/pharma/logo.png" alt="PHARMA" width="160"></p>

> English version: [README.md](README.md)

## Présentation 

**PHARMA** montre un distributeur pharmaceutique qui tourne sur **une seule instance InterSystems IRIS 2026.1** : référentiels et tables de faits en colonnes, cubes d'analyse en temps réel, production d'interopérabilité avec validation humaine, API REST et portail Angular.
C'est un exemple complet où la même donnée sert à la transaction, au flux de messages, à la décision et à l'analyse, sans copie ni synchronisation entre outils.

**Démo en ligne : <https://pharma.63-177-72-122.sslip.io>** : connectez-vous avec `pharmacien.resp`, `logistique.resp` ou `direction.co` (mot de passe `IRIS4Good/`), passez une commande sur la page *Nouvelle commande* et regardez les quatre graphiques de droite se mettre à jour en temps réel.

Ce que vous pouvez essayer :
* **Commandes et validation** : scénarios rapides (commande simple, médicament onéreux, plus de 10 000 € qui déclenche une validation à deux niveaux) et scénarios de contrôle de fonds ; listes de travail par rôle ; chemin complet dans la Visual Trace.
* **Tableaux de bord temps réel** : ventes par minute, commandes par minute et par ville, top 5 médicaments et villes (chaque barre découpée en tronçons) ; chaque graphique bascule en tableau, s'agrandit, descend aux lignes sources et s'ouvre dans l'Analyzer avec la même requête.
* **Génération de charge** : lancez *n* commandes aléatoires sur une durée choisie (jusqu'à 10 000, plusieurs lots en parallèle, durée effective et liste des échecs).
* **API REST native de DeepSee** (onglet *Pilotage*) : chaque panneau montre sa requête MDX et l'appel REST correspondant (`MDXExecute`, `PivotExecute`, `MDXDrillthrough`), un bon support de formation.
* **InterSystems Supply Chain Orchestrator** : la démo tourne sur l'image Supply Chain Orchestrator (IRIS 2026.1). Son namespace `SC` porte le modèle SC_Data.*, alimenté depuis les commandes, stocks et réceptions de PHARMA par `Pharma.SC.Projection` ; ses cubes alimentent les panneaux *Supply Chain* de l'onglet *Pilotage*, à côté des cubes PHARMA.
* **Swagger UI** (`/swagger/`), **JupyterLab** avec Embedded Python (`/jupyter/`) et le portail de gestion IRIS (Analyzer, Visual Trace, Production).

Prérequis : Docker avec Compose. Aucune licence IRIS (image `supplychainorchestrator-community`). Démarrage avec `./up.sh`, puis ouvrir <http://localhost:4304> (environ 3 minutes au premier démarrage). Détails ci-dessous.
Un article de présentation du projet se trouve dans [article.md](article.md).

Namespace IRIS **PHARMA** : une démonstration pour des distributeurs pharmaceutiques, qui montre les quatre technologies d'IRIS agissant comme un seul produit.
Toutes les données sont **fictives** (laboratoires, pharmacies, prix, volumes) ; seules les molécules et les codes ATC sont réels.

| Technologie | Dans la démo |
|---|---|
| **Stockage multi-modèle** | tables relationnelles (référentiels, commandes, stock courant) ; **stockage colonne** pour les tables de faits `Pharma.LigneCommande` et `Pharma.MouvementStock` (agrégats rapides) |
| **Analytics** | cubes `PharmaVentes` et `PharmaStocks`, mis à jour **en temps réel** par triggers (`Pharma.CubeSync`) ; Analyzer, listings, 22 pivots et 3 tableaux de bord DSW (`src/Pharma/Analytics/`, générés par `scripts/gen_pharma_dashboards.py`, dossier BI `Pharma`) : `http://localhost:8580/dsw/index.html#/PHARMA/Pharma/Ventes.dashboard` |
| **Interopérabilité** | production pyprod `PharmaFlux.PharmaProduction` : commandes par 4 canaux, logistique, réceptions fournisseurs, validation humaine ; un processus **BPL** graphique à deux niveaux |
| **Applications** | API REST `/pharma/api` (OpenAPI, Swagger UI) ; `POST /commandes` déclenche un flux d'interopérabilité |

## Schémas

### Architecture
![Architecture](docs/pharma/architecture-fr.png)

### Cas d'usage
![Cas d'usage](docs/pharma/cas-usage-fr.png)

### Circuits de traitement d'une commande
![Circuits de validation](docs/pharma/circuits-validation-fr.png)

### Scénarios de démonstration
![Scénarios de démo](docs/pharma/scenarios-demo-fr.png)

Les PNG sont générés par `python3 docs/pharma/generer_schemas_fr.py` (Chrome headless ; version anglaise : `generer_schemas.py`).

## Démarrage

Autonome : image **`supplychainorchestrator-community:2026.1-1.7.3`** (InterSystems Supply Chain Orchestrator sur IRIS 2026.1 ; le namespace `SC` contient le modèle SC_Data.*, alimenté par `Pharma.SC.Projection` et affiché dans Pilotage › Supply Chain) (aucune licence IRIS requise), ports, conteneurs (`pharma-*`), réseau et volumes (`pharma_iris-data`, `-journal`, `-journal2`, `-wij`, `-databases`) distincts du dépôt `todo` (les deux piles peuvent tourner ensemble).

```
./up.sh          # corrige les droits du volume puis `docker compose up -d` (premier démarrage : build des UI + déploiement, environ 3 minutes)
docker exec pharma-iris tail -f /iris/bootstrap.log     # suivi du déploiement
```

| Service | URL |
|---|---|
| Portail de workflow (Angular) : **point d'entrée nginx unique**, relaie aussi l'API, DSW et le portail IRIS | <http://localhost:4304> |
| Swagger UI (même nginx) | <http://localhost:4304/swagger/> (connexion `_SYSTEM` / `SYS` : les comptes de démo ne peuvent pas lister les API de l'instance) |
| JupyterLab (même nginx, kernels Embedded Python dans IRIS, namespace PHARMA ; jeton `pharma`) | <http://localhost:4304/jupyter/> (notebooks dans `notebooks/`) |
| Web gateway : portail IRIS, Visual Trace, DSW, API | <http://localhost:8580> (DSW : `/dsw/index.html`, Production : `/csp/pharma/EnsPortal.ProductionConfig.zen?$NAMESPACE=PHARMA`) |
| Superserver | `localhost:42972` |

Tout est déployé au démarrage du container (`scripts/start.sh` puis `scripts/bootstrap-pharma.sh`) : bases, namespace, application web, rôle et comptes par `iris-merge.cpf`, puis classes, DSW + MDX2JSON (téléchargés depuis GitHub), pivots et tableaux de bord, jeu de données (24 mois, environ 45 s, seulement s'il est vide), cubes, flux pyprod et démarrage de la production. `PHARMA_SIM=0` : sans commandes simulées ; `PHARMA_RESEED=1` : régénère les données ; `BOOTSTRAP_FORCE=1` : recharge tout.
Rechargement à chaud des flux : `scripts/pharma-load.sh`. Mot de passe de `_SYSTEM` : `SYS`.

Volumes : `pharma_iris-data` (`/iris` : instance, venv Python, DSW), `pharma_iris-journal` (`/journal`), `pharma_iris-journal2` (`/journal2`), `pharma_iris-wij` (`/WIJ`) et `pharma_iris-databases` (`/databases` : `PHARMA_DATA`, `PHARMA_CODE`).

## Données

12 laboratoires, 5 agences, 58 pharmacies, 231 produits, environ 25 000 commandes et 155 000 lignes sur 24 mois. Régénération : `Do ##class(Pharma.Seed).Run(24)`.

## Flux en temps réel (pyprod)

| Flux | Services (BS) → processus (BP) → opération (BO) | Écrit dans |
|---|---|---|
| Commandes | `PortailBS`, `MobileBS`, `EdiBS`, `TelephoneBS` → `CommandeBP` → `CommandeStoreBO` | `Pharma.Commande`, `Pharma.LigneCommande` (cube PharmaVentes) |
| Logistique | `LogistiqueBS` → `LogistiqueBP` → `LogistiqueBO` | statuts Reçue, Préparée, Expédiée, Livrée ; sorties de stock |
| Réceptions | `ReceptionBS` → `ReceptionBP` → `ReceptionStoreBO` | `Pharma.MouvementStock`, `Pharma.StockCourant` (cube PharmaStocks) |
| API | `ApiBS` (sans adaptateur) → `CommandeBP`, `ValidationBP` ou le BPL | selon la commande |

Charge : `Do ##class(Pharma.Sim.Control).Configurer(charge, vitesse)` (par exemple `(3,4)` : trois fois plus de commandes, logistique quatre fois plus rapide) ; `Do ##class(Pharma.Sim.Control).Status()`.
Les cadences par canal sont dans `PharmaConfig` (`pyprod/PharmaProduction.py`).

Le message `PharmaFlux.CommandeMsg` porte tout le détail de la commande dans la Visual Trace (onglet Contents) : pharmacie et nom, canal, montant HT estimé, lignes (produit, nom, quantité, prix unitaire) et, pour une commande à valider, les motifs. Les commandes simulées tirent leur panier avant l'envoi du message (`Pharma.Service:ComposerPanier`), et la réponse `CommandeResult` donne le numéro de commande.

## Validation humaine (workflow) et Visual Trace

Une commande passée par l'API qui déclenche une règle (montant supérieur à 3 000 € HT, médicament onéreux en quantité, chaîne du froid en quantité, produit en tension) n'est pas enregistrée tout de suite :
l'API répond **202 « En validation »** avec le numéro de session et le lien vers la trace. Deux circuits, au choix (`"circuit": "auto" | "pyprod" | "bpl"`) :

* **pyprod** : `ValidationBP` crée une tâche pour le rôle « Validation commandes » et reste suspendu jusqu'à la décision ;
* **BPL** (`Pharma.BPL.ValidationDeuxNiveaux`, à ouvrir dans le Business Process Designer) : pharmacien responsable, puis, au-delà de 10 000 € HT, direction commerciale (rôle « Direction commerciale »), puis enregistrement.

`auto` choisit le BPL au-delà de 10 000 € HT, sinon pyprod. Les valideurs utilisent l'API : `GET /validations` (leur liste de travail), `POST /validations/{id}` (`Valider` ou `Refuser`), ce qui permet d'intégrer l'écran de validation aux UI des professionnels.
La trace complète (tâche créée, réponse du valideur, enregistrement) se lit dans le **Visual Trace** : `/csp/pharma/EnsPortal.VisualTrace.zen?SESSIONID=n`.

Comptes IRIS de démonstration (mot de passe `IRIS4Good/`, à changer hors démo). Ils sont créés dans `iris-merge.cpf` (rôle `PharmaValideur` + `CreateUser` avec `PasswordHash` PBKDF2-SHA512) ; `Pharma.Setup:Workflow` ajoute ensuite les privilèges SQL et les membres des rôles de workflow :
`pharmacien.resp`, `logistique.resp` (rôle « Validation commandes »), `direction.co` (rôles « Validation commandes » et « Direction commerciale »). `_SYSTEM` garde son mot de passe `SYS`.

## Portail de workflow (Angular, port 4304)

`http://localhost:4304` : connexion avec l'un des comptes de démo (mot de passe `IRIS4Good/`), liste de travail par utilisateur (tâches des rôles dont il est membre, actualisation toutes les 3 s), validation/refus avec message, création de commandes, suivi des flux et lien vers le Visual Trace. Un sélecteur permet de changer d'utilisateur ; passer d'un tableau de bord à l'autre ou cliquer sur « Ouvrir la liste » bascule automatiquement sur le compte du profil (pharmacien.resp, logistique.resp, direction.co). La page « DeepSee » intègre les tableaux de bord DeepSee du dossier `Pharma` (DSW, namespace PHARMA). Sources : `pharma-ui/`, service `pharma-ui` du `docker-compose.yml` (`docker compose up -d --build pharma-ui`).

**Nouvelle commande** (la page « Scénarios de démo » a été supprimée) :
* scénarios rapides simple / 1 niveau / 2 niveaux BPL, et boutons « Contrôle de fonds » (commande acceptée, compte suspendu, plafond dépassé, trésorerie insuffisante) ; la liste des pharmacies indique le budget restant et propose par défaut celle qui en a le plus ;
* ligne « État de la commande » (actualisée toutes les 3 s, `GET /pharma/api/commandes/session/{session}`) : en cours, en attente de validation, placée, rejetée par le contrôle de fonds, non placée (aucun produit disponible), refusée ;
* demande de validation intégrée à la page (Valider / Refuser avec message) ; la décision, le validateur, l'horodatage et le message remontent dans la page et dans la liste de travail, avec les validations précédentes de la même session ;
* accès en lecture aux BPL (contrôle de fonds, validation 2 niveaux) et à l'Analyzer ventes par minute.

### Pilotage (API REST native DeepSee)

L'onglet « Pilotage » est une démonstration de l'**API REST native DeepSee** (`/api/deepsee/v3/PHARMA/Data/MDXExecute`, `PivotExecute`, `MDXDrillthrough`, `Info/Filters`) : chaque panneau affiche sa requête MDX et l'appel REST correspondant (boutons MDX / API), avec drill-down, tableau de données et accès aux lignes sources. Onglets : Ventes, Stocks, Aujourd'hui, Fonds, Pareto, Vue radar, Indicateurs, Supply Chain, Carte, Question.
* **Pareto** : barres triées, courbe du % cumulé (turquoise, au premier plan) et seuil à 80 % déplaçable ; « Stocks · Classes d'une région vs autres régions » compare la région choisie (barres foncées) à la moyenne des autres régions (barre turquoise fine accolée).
* **Vue radar** : profil d'une région (CA, boîtes, commandes, stock, entrées, sorties), stocks (valeur, entrées, sorties par région, régions filtrables), régions, classes thérapeutiques et motifs de rejet (une région à la fois, comparée à la moyenne, échelle commune à toutes les régions).
* Les graphiques temporels acceptent une fenêtre de temps à la souris qui filtre les autres panneaux ; « Ventes d'aujourd'hui par heure:minute » superpose CA (barres), boîtes et commandes (axes propres, nouvelle mesure `Commandes` du cube PharmaVentes).
* Les mêmes comptes de démo donnent accès au détail des trois cubes (`GRANT SELECT` au rôle `PharmaValideur`, voir `Pharma.Setup:Workflow`).
* Bouton « Réinitialiser DeepSee » (`POST /pharma/api/deepsee-reset`) et tâche « Nettoyage DeepSee PHARMA » (`Pharma.Sim.NettoyerDeepSee`, chaque minute, sous `_SYSTEM`) : ils terminent les processus REST DeepSee restés bloqués (état HANG), cause connue des panneaux vides.
* L'Analyzer est protégé (nouveau / ouvrir / enregistrer / supprimer bloqués par `Pharma.API.Evenements`), et les pivots sont chargés en lecture seule par `Pharma.Setup:ProtegerPivots`.

### Simulateur de messages aléatoires

Par défaut (`^Pharma.Sim("StatutsSeuls")` = 1, `statutsSeulement` dans `GET /pharma/api/simulation`), le simulateur **ne fait que faire évoluer le statut des commandes existantes** : plus de nouvelle commande, de réception ni de workflow automatiques. Les services simulés (4 canaux de commande, logistique, réceptions, simulateur de workflow) passent toujours par le garde-fou commun `Pharma.Sim.Control:Autoriser`, qui retourne alors 0 ; mis à 0, la limite redevient **au plus un message toutes les 5 secondes** (tous services confondus) et **au plus un message de workflow par quart d'heure** (commande complexe qui crée une tâche pour les valideurs ; une fois sur trois environ elle suit le BPL à 2 niveaux). Ces messages se retrouvent dans les Visual Trace et dans les cubes.
L'interrupteur « Simulateur » (menu latéral du portail Angular, ou `GET/POST /pharma/api/simulation` avec `{"actif": true|false}`, ou `Do ##class(Pharma.Sim.Control).Arreter()`) active/arrête la génération ; l'état est conservé (`^Pharma.Sim("Actif")`, actif par défaut).

### Tableaux de bord analytiques

**Drill-down et listing synchronisé** : un clic sur un graphique (barre, secteur, point) filtre tous les autres composants (graphiques et KPI) et fait descendre le graphique d'un niveau de la dimension du cube (ex. région › département › pharmacie, classe › molécule › produit, mois › jour, heure › minute, région › agence). Les sélections s'affichent en pastilles (retrait d'une pastille = remontée d'un niveau), et le bloc « Lignes des tables sources » en bas de page affiche les lignes du listing du cube (`Pharma.LigneCommande` ou `Pharma.MouvementStock`) correspondant exactement à la sélection. **Drill-out** : chaque graphique filtré affiche un fil d'Ariane (« Tout › Île-de-France › 78 ») avec un bouton ↑ pour remonter d'un niveau ; un clic sur « Tout » ou sur un niveau du fil remonte directement (les pastilles de sélection et un second clic sur l'élément sélectionné font de même). Les barres sont triées par valeur décroissante (sauf axes temporels). Les KPI « validations en attente » ouvrent la liste de travail. API : `GET /explorer` (mesures par niveau avec filtres MDX) et `GET /explorer-listing` (listing DRILLTHROUGH). Le listing d'une cellule de l'Analyzer est limité à 1000 lignes (celles de la sélection, les plus anciennes) : pour retrouver une commande récente, filtrer sur Heure de commande › Heure:minute (le lien sur le « N° commande » des lignes sources ouvre directement le Visual Trace). La page « Suivi » liste les dernières commandes avec le lien vers le Visual Trace de leur création.

Page « Tableaux de bord » du portail : KPI et graphiques Chart.js rafraîchis toutes les 5 s, avec **un tableau de bord par profil** (affiché selon l'utilisateur connecté, les autres restent accessibles par les onglets) : `pharmacien.resp` (commandes en cours, produits les plus commandés, alertes de rupture, validations à traiter), `logistique.resp` (pipeline des commandes, entrées/sorties par agence, stocks à réapprovisionner, charge horaire), `direction.co` (CA par mois/région/canal/laboratoire, validations de direction) et une vue d'ensemble pour l'administrateur. Ils sont alimentés par des requêtes MDX nommées sur les cubes `PharmaVentes` et `PharmaStocks` (`GET /pharma/api/analytics/{kpi|mois|jours|classes|canaux|agences|laboratoires|regions|produits|heures|conservation|stocks-agences|stocks-types}`) ou des requêtes SQL opérationnelles (`statuts`, `stocks-bas`, `taches`).

## API et Swagger UI

* Swagger UI : <http://localhost:4304/swagger/> (liste toutes les API REST de l'instance, lue dans `/api/mgmnt/`) ; l'API PHARMA y a une description OpenAPI 3 complète (`GET /pharma/api/openapi`).
* Lectures : `/catalogue`, `/pharmacies`, `/pharmacies/{id}/disponibilites`, `/tarifs`, `/commandes`, `/suggestions` (calculé sur la table colonne), `/commandes/{id}`, `/supervision`.
* Écritures : `POST /commandes` (flux d'interopérabilité), `POST /validations/{id}`.

Exemple (commande complexe, circuit BPL, puis décisions) :

```
curl -u 'pharmacien.resp:IRIS4Good/' -X POST -H 'Content-Type: application/json' http://localhost:4304/pharma/api/commandes \
     -d '{"pharmacie":4,"canal":"Portail","lignes":[{"produit":202,"quantite":30}]}'
curl -u 'pharmacien.resp:IRIS4Good/' http://localhost:4304/pharma/api/validations
curl -u 'pharmacien.resp:IRIS4Good/' -X POST -H 'Content-Type: application/json' -d '{"action":"Valider"}' http://localhost:4304/pharma/api/validations/ID
```

## Pas encore fait

ruptures prévisionnelles, recherche vectorielle en langage naturel (assistant), modèle document.

## Licence

MIT : voir [LICENSE](LICENSE). Les données de la démo sont fictives.
