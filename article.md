# PHARMA : un distributeur pharmaceutique sur une seule plateforme de données

![PHARMA : une commande, quatre technologies](docs/pharma/banniere-article.png)

*Une démo InterSystems IRIS qui réunit stockage, analytique, interopérabilité et application web, et que l'on peut regarder réagir en direct.*

**Démo en ligne : <https://pharma.63-177-72-122.sslip.io>** (connexion automatique).

Un distributeur pharmaceutique manipule en permanence quatre sortes de choses : des **référentiels** (laboratoires, pharmacies, produits), des **flux** (commandes, expéditions, réceptions), des **décisions humaines** (valider une commande coûteuse) et des **indicateurs** (chiffre d'affaires, stocks, ruptures). Dans la plupart des systèmes d'information, chacune vit dans un outil différent, relié aux autres par des exports et des synchronisations.

PHARMA est un projet de démonstration qui fait l'inverse : les quatre sont portés par **une seule instance InterSystems IRIS 2026.1**. Toutes les données sont fictives (laboratoires, pharmacies, prix, volumes). Seules les molécules et les codes ATC sont réels.

![Architecture](docs/pharma/architecture-fr.png)

## Ce que montre la démo

| Besoin | Technologie IRIS mise en œuvre |
|---|---|
| Stocker référentiels et historique | Tables relationnelles, et **stockage en colonnes** pour les tables de faits (lignes de commande, mouvements de stock) |
| Suivre l'activité en temps réel | Cubes DeepSee `PharmaVentes`, `PharmaStocks`, `PharmaFonds`, `PharmaControles`, mis à jour au fil de l'eau |
| Orchestrer les flux | Production d'interopérabilité : commandes par quatre canaux, logistique, réceptions fournisseurs |
| Faire intervenir des humains | Processus de validation à un ou deux niveaux, avec liste de travail par rôle |
| Exposer le tout | API REST documentée (OpenAPI, Swagger UI) et portail Angular |

Le jeu de données couvre 24 mois : 12 laboratoires, 5 agences, 58 pharmacies, 231 produits, environ 25 000 commandes et 155 000 lignes.

## Une commande, de bout en bout

Le portail propose à un « pharmacien » de passer une commande. Ce qui se passe ensuite est le cœur de la démo.

1. **Contrôle de la dotation.** La pharmacie dispose d'un budget. Un processus vérifie le compte : commande acceptée, compte suspendu, plafond par commande dépassé ou trésorerie insuffisante.
2. **Règles de validation.** Au-delà de 3 000 € HT, ou pour un médicament onéreux ou à chaîne du froid en quantité, la commande n'est pas enregistrée tout de suite. L'API répond *202 En validation* et crée une tâche pour le rôle « Validation commandes ».
3. **Deux niveaux au-delà de 10 000 €.** Le pharmacien responsable valide d'abord, puis la direction commerciale. Le circuit est choisi par le montant, jamais par l'utilisateur.
4. **Enregistrement et logistique.** La commande est écrite, puis suit ses statuts : reçue, préparée, expédiée, livrée. Les sorties de stock sont tracées.
5. **Trace complète.** Chaque étape se relit dans la *Visual Trace* d'IRIS : tâche créée, réponse du validateur, enregistrement.

![Circuits de validation](docs/pharma/circuits-validation-fr.png)

Les comptes de démonstration (pharmacien, responsable logistique, direction commerciale) voient chacun leur propre liste de travail, rafraîchie toutes les trois secondes.

## Voir le résultat sans quitter l'écran

La page « Nouvelle commande » affiche, à droite du formulaire, quatre graphiques qui se mettent à jour dès qu'une commande est passée :

- les **ventes des 30 dernières minutes** (chiffre d'affaires en barres, boîtes, commandes et lignes de commande en courbes) ;
- les **commandes par minute et par ville** sur 10 minutes ;
- le **top 5 des médicaments**, chaque barre découpée par ville ;
- le **top 5 des villes**, chaque barre découpée par médicament.

Chaque graphique peut être agrandi, basculé en tableau, ou ouvert dans l'**Analyzer** InterSystems avec exactement la même requête : mesures, lignes et filtres compris. Un clic sur une barre ouvre les lignes sources.

Pour éprouver cet ensemble, un bouton lance en arrière-plan **N commandes simples aléatoires sur une durée choisie**, avec plusieurs lots simultanés, un chrono, la durée effective et la liste des échecs. Dans nos essais, 1 000 commandes partent en 4 à 5 secondes. Le goulot est le traitement côté serveur (de l'ordre de 200 à 270 commandes par seconde), pas le réseau : passer en HTTP/2 n'a apporté qu'un gain modeste.

## Supply Chain Orchestrator

Le projet s'appuie sur l'image **InterSystems Supply Chain Orchestrator** (IRIS 2026.1). Son espace de noms `SC` contient le modèle `SC_Data.*`, alimenté à partir des commandes, des stocks et des réceptions de PHARMA par une projection (`Pharma.SC.Projection`). Les cubes de l'orchestrateur nourrissent les panneaux *Supply Chain* de l'onglet Pilotage, à côté des cubes PHARMA.

## Un support de formation à l'API DeepSee native

L'onglet « Pilotage » est conçu comme un support de formation sur l'**API REST native de DeepSee** (`MDXExecute`, `PivotExecute`, `MDXDrillthrough`, `Info/Filters`). Chaque panneau montre sa requête MDX et l'appel REST correspondant, avec drill-down, tableau de données et accès aux lignes sources. On y trouve un diagramme de Pareto avec seuil réglable, des vues radar par région et un onglet Supply Chain alimenté par les cubes de l'orchestrateur InterSystems.

Cela a un coût qu'il vaut mieux connaître. En charge, DeepSee peut renvoyer des erreurs internes lorsque plusieurs requêtes s'exécutent en même temps. Le portail y répond côté client par une file qui sérialise les requêtes, des nouveaux essais silencieux et un rafraîchissement limité à une fois toutes les trois secondes.

## Lancer le projet

Sans rien installer, la démo est accessible en ligne : <https://pharma.63-177-72-122.sslip.io>. Pour la faire tourner chez soi :

```
./up.sh
```

Le premier démarrage construit l'interface et déploie tout (bases, espace de noms, classes, cubes, tableaux de bord, jeu de données, production) en trois minutes environ. L'image est `supplychainorchestrator-community` : aucune licence IRIS n'est nécessaire. Le portail est ensuite sur `http://localhost:4304`, avec Swagger UI sur `/swagger/` et JupyterLab sur `/jupyter/`.

## Pourquoi c'est intéressant

Le projet n'est pas un tutoriel sur une fonctionnalité, mais un exemple complet : **la même donnée sert à la transaction, au flux, à la décision et à l'analyse**, sans copie ni synchronisation entre outils. Une commande passée sur le portail apparaît quelques secondes plus tard dans un graphique, une trace de production et un cube, parce que ce sont les mêmes tables.

Le code est organisé en trois dossiers : `src/` (classes IRIS, cubes, pivots), `pyprod/` (la production en Python embarqué) et `pharma-ui/` (le portail Angular).

---

Projet publié sous licence MIT.
