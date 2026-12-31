import { Component, HostListener, OnDestroy, OnInit, inject, signal, viewChild } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router, RouterLink } from '@angular/router';
import { Observable, catchError, firstValueFrom, forkJoin, map, of, switchMap } from 'rxjs';
import { GATEWAY } from '../api';
import { DeepSee, Detail, Grille, Membre, Niveau } from '../deepsee';
import { L, LOCALE } from '../i18n';
import { ChartCmp } from './chart';
import { Retour } from '../retour';
import { Carte } from './carte';
import { Fonds } from './fonds';
import { Indicateurs } from './indicateurs';
import { SupplyChain } from './supplychain';
import { Question } from './question';
import { DetailPopup } from './detail-popup';
import { vq } from './view';

type Onglet = 'ventes' | 'stocks' | 'jour' | 'fonds' | 'pareto' | 'radar' | 'indicateurs' | 'supplychain' | 'carte' | 'question';
type Cube = 'PharmaVentes' | 'PharmaStocks' | 'PharmaFonds' | 'PharmaControles' | 'SalesOrderCube' | 'SalesOrderLineCube' | 'SalesShipmentCube' | 'SupplyShipmentCube' | 'ProductInventoryCube' | 'IssueCube';
/** Un panneau : une requête DeepSee (pivot enregistré ou MDX sur un cube) affichée en graphique ou en tableau. */
interface Panneau {
  id: string; titre: string; type: 'bar' | 'line' | 'doughnut' | 'table' | 'pareto' | 'radar'; /** Radar : nombre maximal d'axes (les plus forts) ; normaliser : chaque série ramenée à un indice 100 = sa valeur maximale, pour comparer des mesures d'unités différentes. */ top?: number; normaliser?: boolean; /** Radar : pastilles pour choisir les axes (régions) affichés. */ filtreAxes?: boolean; /** Radar de profil : une seule région à la fois ; les axes sont les mesures (colonnes). */ regionUnique?: boolean; /** Radar : filtre de région unique (ou toutes) appliqué à la requête. */ filtreRegion?: boolean; /** Filtre de région : comparer à la moyenne des AUTRES régions (sinon de toutes). */ autres?: boolean; /** Dimension portant la région (défaut Pharmacie). */ dimRegion?: string; /** Requête MDX (région × axe) dont le maximum par mesure fixe l'échelle commune à toutes les régions. */ echelle?: string; large?: boolean; horizontal?: boolean; chrono?: boolean; recentPremier?: boolean; fenetre?: boolean; drill?: Drill; cols?: number[]; /** Colonnes (mesures) affichées en mode graphique seulement ; le tableau les montre toutes. */ /** Requête MDX complémentaire (mêmes lignes) dont les colonnes s'ajoutent à celles du panneau, rapprochées par libellé de ligne. */ serieSup?: string; /** À partir de cette colonne, les séries sont tracées en barres empilées (une pile par libellé) sous la courbe des premières. */ barresDepuis?: number; colsGraphique?: number[]; /** Colonne tracée en courbe sur un axe vertical à droite (échelle propre) en mode graphique. */ colsDroite?: number[]; /** Pareto : mesure (colonne) affichée au départ, les autres sont proposées en bascule. */ colDef?: number; unite?: string;
  pivot?: string; filtres?: string[]; mdx?: string;
  /** Clic sur une ligne = lignes sources directement : cube, contexte fixe et niveau du membre de la ligne. */
  ligneSource?: { cube: Cube; contexte: Membre[]; dim: string; hier: string; niveau: string };
}
/** Drill-down d'un panneau : cube interrogé et mesures affichées ; les dimensions proposées viennent du cube (API Info/Filters). */
interface Drill { cube: Cube; mesures: string[]; /** Contexte permanent (ex. décision = rejetée) : conservé à tous les niveaux du drill-down et dans les lignes sources. */ fixe?: Membre[]; }
/** Étape du chemin : le membre cliqué (contexte) et le niveau choisi ensuite pour l'axe. */
interface Etape extends Membre { axe: Niveau; }
interface Fenetre { pid: string; dim: string; hier: string; niveau: string; de: string; a: string; deLib: string; aLib: string; i0: number; i1: number; }
interface Kpi { id: string; label: string; mdx: string; col: number; unite?: string; dec?: number; }

const V = 'FROM [PharmaVentes]', S = 'FROM [PharmaStocks]';
const KPI_VENTES: Kpi[] = [
  { id: 'kca', label: L("Chiffre d'affaires HT", 'Net revenue'), mdx: `SELECT {[Measures].[CA],[Measures].[Quantite],[Measures].[Lignes],[Measures].[Remise]} ON 0 ${V}`, col: 0, unite: ' €' },
  { id: 'kbo', label: L('Boîtes vendues', 'Boxes sold'), mdx: `SELECT {[Measures].[CA],[Measures].[Quantite],[Measures].[Lignes],[Measures].[Remise]} ON 0 ${V}`, col: 1 },
  { id: 'kli', label: L('Lignes de commande', 'Order lines'), mdx: `SELECT {[Measures].[CA],[Measures].[Quantite],[Measures].[Lignes],[Measures].[Remise]} ON 0 ${V}`, col: 2 },
  { id: 'kre', label: L('Remise moyenne', 'Average discount'), mdx: `SELECT {[Measures].[CA],[Measures].[Quantite],[Measures].[Lignes],[Measures].[Remise]} ON 0 ${V}`, col: 3, unite: ' %', dec: 1 },
];
const KPI_STOCKS: Kpi[] = [
  { id: 'ksn', label: L('Stock net (boîtes)', 'Net stock (boxes)'), mdx: `SELECT {[Measures].[StockNet],[Measures].[Valeur],[Measures].[Entrees],[Measures].[Sorties]} ON 0 ${S}`, col: 0 },
  { id: 'ksv', label: L('Valeur du stock', 'Stock value'), mdx: `SELECT {[Measures].[StockNet],[Measures].[Valeur],[Measures].[Entrees],[Measures].[Sorties]} ON 0 ${S}`, col: 1, unite: ' €' },
  { id: 'kse', label: L('Entrées cumulées', 'Total inbound'), mdx: `SELECT {[Measures].[StockNet],[Measures].[Valeur],[Measures].[Entrees],[Measures].[Sorties]} ON 0 ${S}`, col: 2 },
  { id: 'kss', label: L('Sorties cumulées', 'Total outbound'), mdx: `SELECT {[Measures].[StockNet],[Measures].[Valeur],[Measures].[Entrees],[Measures].[Sorties]} ON 0 ${S}`, col: 3 },
];
const KPI_JOUR: Kpi[] = [
  { id: 'jca', label: L("CA HT d'aujourd'hui", "Today's revenue"), mdx: `SELECT {[Measures].[CA],[Measures].[Quantite],[Measures].[Lignes]} ON 0 ${V} %FILTER [Date].[H1].[Jour].&[NOW]`, col: 0, unite: ' €' },
  { id: 'jbo', label: L("Boîtes vendues aujourd'hui", 'Boxes sold today'), mdx: `SELECT {[Measures].[CA],[Measures].[Quantite],[Measures].[Lignes]} ON 0 ${V} %FILTER [Date].[H1].[Jour].&[NOW]`, col: 1 },
  { id: 'jli', label: L("Lignes de commande aujourd'hui", 'Order lines today'), mdx: `SELECT {[Measures].[CA],[Measures].[Quantite],[Measures].[Lignes]} ON 0 ${V} %FILTER [Date].[H1].[Jour].&[NOW]`, col: 2 },
];

const C = 'FROM [PharmaControles]', F = 'FROM [PharmaFonds]';
const ANNEE = new Date().getFullYear();
const AN_F = `WHERE ([Annee].[H1].[Annee].&[${ANNEE}])`, REJETEES = 'WHERE ([Decision].[H1].[Decision].&[Rejetée])';
const MEMBRE_ANNEE: Membre = { dim: 'Annee', hier: 'H1', niveau: 'Annee', cle: String(ANNEE), nom: String(ANNEE) };
const MEMBRE_REJETEE: Membre = { dim: 'Decision', hier: 'H1', niveau: 'Decision', cle: 'Rejetée', nom: L('Rejetée', 'Rejected') };
const MES_F = '{[Measures].[Budget],[Measures].[Engage],[Measures].[Reste],[Measures].[PctConso]}', MES_C = '{[Measures].[Controles],[Measures].[Rejets],[Measures].[MontantRejete],[Measures].[TauxRejet]}';
const KPI_FONDS: Kpi[] = [
  { id: 'kfb', label: L('Budget annuel', 'Annual budget'), mdx: `SELECT ${MES_F} ON 0 ${F} ${AN_F}`, col: 0, unite: ' €' },
  { id: 'kfe', label: L('Engagé dans l\'année', 'Committed this year'), mdx: `SELECT ${MES_F} ON 0 ${F} ${AN_F}`, col: 1, unite: ' €' },
  { id: 'kfr', label: L('Reste disponible', 'Funds left'), mdx: `SELECT ${MES_F} ON 0 ${F} ${AN_F}`, col: 2, unite: ' €' },
  { id: 'kfp', label: L('Budget consommé', 'Budget used'), mdx: `SELECT ${MES_F} ON 0 ${F} ${AN_F}`, col: 3, unite: ' %', dec: 1 },
  { id: 'kcn', label: L('Commandes contrôlées', 'Orders checked'), mdx: `SELECT ${MES_C} ON 0 ${C}`, col: 0 },
  { id: 'kcr', label: L('Commandes rejetées', 'Orders rejected'), mdx: `SELECT ${MES_C} ON 0 ${C}`, col: 1 },
  { id: 'kcm', label: L('Montant rejeté', 'Rejected amount'), mdx: `SELECT ${MES_C} ON 0 ${C}`, col: 2, unite: ' €' },
  { id: 'kct', label: L('Taux de rejet', 'Rejection rate'), mdx: `SELECT ${MES_C} ON 0 ${C}`, col: 3, unite: ' %', dec: 1 },
];
const DR_REJETS: Drill = { cube: 'PharmaControles', mesures: ['Rejets', 'MontantRejete'], fixe: [MEMBRE_REJETEE] };
const DR_FONDS = (mesures: string[]): Drill => ({ cube: 'PharmaFonds', mesures, fixe: [MEMBRE_ANNEE] });

const ONGLETS: Record<Onglet, { titre: string; kpis: Kpi[]; panneaux: Panneau[] }> = {
  fonds: {
    titre: L('Fonds', 'Funds'), kpis: KPI_FONDS, panneaux: [
      { id: 'f1', titre: L('Commandes rejetées par motif', 'Rejected orders by reason'), type: 'doughnut', cols: [0], mdx: `SELECT {[Measures].[Rejets],[Measures].[MontantRejete]} ON 0, NON EMPTY [Motif].[H1].[Motif].Members ON 1 ${C} ${REJETEES}`, drill: DR_REJETS },
      { id: 'f2', titre: L('Rejets par application financière', 'Rejections by finance application'), type: 'bar', horizontal: true, cols: [0], mdx: `SELECT {[Measures].[Rejets],[Measures].[MontantRejete]} ON 0, NON EMPTY [Etape].[H1].[Etape].Members ON 1 ${C} ${REJETEES}`, drill: DR_REJETS },
      { id: 'f3', titre: L('Rejets par jour (30 derniers jours)', 'Rejections per day (last 30 days)'), type: 'line', large: true, fenetre: true, mdx: `SELECT {[Measures].[Rejets]} ON 0, TAIL([Date].[H1].[Jour].Members,30) ON 1 ${C}`, drill: { cube: 'PharmaControles', mesures: ['Rejets'], fixe: [MEMBRE_REJETEE] } },
      { id: 'f4', titre: L('Rejets par groupement', 'Rejections by group'), type: 'bar', cols: [0], mdx: `SELECT {[Measures].[Rejets],[Measures].[MontantRejete]} ON 0, NON EMPTY [Groupement].[H1].[Groupement].Members ON 1 ${C} ${REJETEES}`, drill: DR_REJETS },
      { id: 'f5', titre: L('Commandes contrôlées : acceptées / rejetées', 'Orders checked: accepted / rejected'), type: 'doughnut', cols: [0], mdx: `SELECT {[Measures].[Controles],[Measures].[MontantControle],[Measures].[TauxRejet]} ON 0, NON EMPTY [Decision].[H1].[Decision].Members ON 1 ${C}`, drill: { cube: 'PharmaControles', mesures: ['Controles', 'MontantControle'] } },
      { id: 'f6', titre: L('15 clients avec le plus de rejets', 'Top 15 customers by rejections'), type: 'table', large: true, mdx: `SELECT {[Measures].[Rejets],[Measures].[MontantRejete]} ON 0, TOPCOUNT([Pharmacie].[H1].[Pharmacie].Members,15,[Measures].[Rejets]) ON 1 ${C} ${REJETEES}`, drill: DR_REJETS },
      { id: 'f7', titre: L('Budget consommé par groupement (%)', 'Budget used by group (%)'), type: 'bar', cols: [3], mdx: `SELECT ${MES_F} ON 0, NON EMPTY [Groupement].[H1].[Groupement].Members ON 1 ${F} ${AN_F}`, drill: DR_FONDS(['Budget', 'Engage', 'Reste']) },
      { id: 'f8', titre: L('Reste disponible par région (€)', 'Funds left by region (€)'), type: 'bar', horizontal: true, cols: [2], mdx: `SELECT ${MES_F} ON 0, NON EMPTY [Pharmacie].[H1].[Region].Members ON 1 ${F} ${AN_F}`, drill: DR_FONDS(['Budget', 'Engage', 'Reste']) },
      { id: 'f9', titre: L('15 clients au budget le plus consommé', 'Top 15 customers by budget used'), type: 'table', large: true, mdx: `SELECT ${MES_F} ON 0, TOPCOUNT([Pharmacie].[H1].[Pharmacie].Members,15,[Measures].[PctConso]) ON 1 ${F} ${AN_F}`, drill: DR_FONDS(['Budget', 'Reste']) },
    ],
  },
  pareto: {
    titre: 'Pareto', kpis: [], panneaux: [
      { id: 's9', titre: L('Stocks · Régions', 'Stocks · Regions'), type: 'pareto', pivot: 'S_Stock_Region', drill: { cube: 'PharmaStocks', mesures: ['Valeur'] } },
      { id: 's10', titre: L('Stocks · Classes thérapeutiques (ATC)', 'Stocks · Therapeutic classes (ATC)'), type: 'pareto', mdx: `SELECT {[Measures].[Valeur]} ON 0, NON EMPTY [Produit].[H1].[ATC1].Members ON 1 ${S}`, drill: { cube: 'PharmaStocks', mesures: ['Valeur'] } },
      { id: 's11', titre: L('Stocks · Classes d\'une région vs autres régions', 'Stocks · Classes in one region vs other regions'), type: 'pareto', filtreRegion: true, autres: true, dimRegion: 'Entrepot', mdx: `SELECT {[Measures].[Valeur]} ON 0, NON EMPTY [Produit].[H1].[ATC1].Members ON 1 ${S}`, drill: { cube: 'PharmaStocks', mesures: ['Valeur'] } },
      { id: 'v10', titre: L('Ventes · Classes thérapeutiques (ATC)', 'Sales · Therapeutic classes (ATC)'), type: 'pareto', pivot: 'V_Classes_ATC', drill: { cube: 'PharmaVentes', mesures: ['CA'] } },
      { id: 'v11', titre: L('Ventes · Régions', 'Sales · Regions'), type: 'pareto', pivot: 'V_CA_Region', drill: { cube: 'PharmaVentes', mesures: ['CA'] } },
    ],
  },
  radar: {
    titre: L('Vue radar', 'Radar view'), kpis: [], panneaux: [
      { id: 'r7', titre: L('Profil d\'une région', 'Region profile'), type: 'radar', normaliser: true, regionUnique: true, mdx: `SELECT {[Measures].[CA],[Measures].[Quantite],[Measures].[Commandes]} ON 0, NON EMPTY [Pharmacie].[H1].[Region].Members ON 1 ${V}`, serieSup: `SELECT {[Measures].[Valeur],[Measures].[Entrees],[Measures].[Sorties]} ON 0, NON EMPTY [Entrepot].[H1].[Region].Members ON 1 ${S}` },
      { id: 'r4', titre: L('Stocks · Valeur, entrées, sorties', 'Stocks · Value, inbound, outbound'), type: 'radar', normaliser: true, filtreAxes: true, mdx: `SELECT {[Measures].[Valeur],[Measures].[Entrees],[Measures].[Sorties]} ON 0, NON EMPTY [Entrepot].[H1].[Region].Members ON 1 ${S}`, drill: { cube: 'PharmaStocks', mesures: ['Valeur', 'Entrees', 'Sorties'] } },
      { id: 'r1', titre: L('Régions · CA et boîtes', 'Regions · revenue and boxes'), type: 'radar', top: 10, normaliser: true, filtreAxes: true, pivot: 'V_CA_Region', drill: { cube: 'PharmaVentes', mesures: ['CA', 'Quantite'] } },
      { id: 'r2', titre: L('Classes · CA et boîtes', 'Classes · revenue and boxes'), type: 'radar', top: 10, normaliser: true, filtreRegion: true, echelle: `SELECT {[Measures].[CA],[Measures].[Quantite]} ON 0, NON EMPTY CROSSJOIN([Pharmacie].[H1].[Region].Members,[Produit].[H1].[ATC1].Members) ON 1 ${V}`, pivot: 'V_Classes_ATC', drill: { cube: 'PharmaVentes', mesures: ['CA', 'Quantite'] } },
      { id: 'r5', titre: L('Fonds · Motifs de rejet', 'Funds · Rejection reasons'), type: 'radar', normaliser: true, filtreRegion: true, echelle: `SELECT {[Measures].[Rejets],[Measures].[MontantRejete]} ON 0, NON EMPTY CROSSJOIN([Pharmacie].[H1].[Region].Members,[Motif].[H1].[Motif].Members) ON 1 ${C} ${REJETEES}`, mdx: `SELECT {[Measures].[Rejets],[Measures].[MontantRejete]} ON 0, NON EMPTY [Motif].[H1].[Motif].Members ON 1 ${C} ${REJETEES}`, drill: DR_REJETS },
    ],
  },
  indicateurs: { titre: L('Indicateurs', 'Indicators'), kpis: [], panneaux: [] },
  supplychain: {
    titre: 'Supply Chain', kpis: [], panneaux: [
      { id: 'sc1', titre: L('Supply Chain · Commandes clients par région', 'Supply Chain · Customer orders by region'), type: 'bar', horizontal: true, cols: [0], mdx: 'SELECT {[Measures].[totalOrderValue],[Measures].[%COUNT]} ON 0, NON EMPTY [salesRegion].[H1].[salesRegion].Members ON 1 FROM [SalesOrderCube]', drill: { cube: 'SalesOrderCube', mesures: ['totalOrderValue', '%COUNT'] } },
      { id: 'sc2', titre: L('Supply Chain · Commandes clients par mois', 'Supply Chain · Customer orders per month'), type: 'bar', chrono: true, colsDroite: [1], mdx: 'SELECT {[Measures].[totalOrderValue],[Measures].[%COUNT]} ON 0, NON EMPTY [orderPlacedDate].[H1].[Month].Members ON 1 FROM [SalesOrderCube]', drill: { cube: 'SalesOrderCube', mesures: ['totalOrderValue', '%COUNT'] } },
      { id: 'sc3', titre: L('Supply Chain · Livraisons clients : ponctualité', 'Supply Chain · Customer deliveries: punctuality'), type: 'doughnut', cols: [0], mdx: 'SELECT {[Measures].[%COUNT]} ON 0, NON EMPTY [actualVsCommittedDelivery].[H1].[status].Members ON 1 FROM [SalesShipmentCube]', drill: { cube: 'SalesShipmentCube', mesures: ['%COUNT'] } },
      { id: 'sc4', titre: L('Supply Chain · Réceptions par fournisseur', 'Supply Chain · Receipts per supplier'), type: 'bar', horizontal: true, cols: [0], mdx: 'SELECT {[Measures].[%COUNT]} ON 0, NON EMPTY [supplier].[H1].[name].Members ON 1 FROM [SupplyShipmentCube]', drill: { cube: 'SupplyShipmentCube', mesures: ['%COUNT'] } },
      { id: 'sc5', titre: L('Supply Chain · Stocks par classe thérapeutique', 'Supply Chain · Stock by therapeutic class'), type: 'pareto', mdx: 'SELECT {[Measures].[totalValue],[Measures].[totalQuantity]} ON 0, NON EMPTY [productClass].[H1].[class].Members ON 1 FROM [ProductInventoryCube]', drill: { cube: 'ProductInventoryCube', mesures: ['totalValue', 'totalQuantity'] } },
      { id: 'sc6', titre: L('Supply Chain · Ventes par classe (lignes de commande)', 'Supply Chain · Sales by class (order lines)'), type: 'pareto', mdx: 'SELECT {[Measures].[lineValue],[Measures].[quantity]} ON 0, NON EMPTY [productClass].[H1].[productClass].Members ON 1 FROM [SalesOrderLineCube]', drill: { cube: 'SalesOrderLineCube', mesures: ['lineValue', 'quantity'] } },
      { id: 'sc7', titre: L('Supply Chain · Incidents par catégorie', 'Supply Chain · Issues by category'), type: 'doughnut', cols: [0], mdx: 'SELECT {[Measures].[%COUNT]} ON 0, NON EMPTY [issueCategory].[H1].[issueCategory].Members ON 1 FROM [IssueCube]', drill: { cube: 'IssueCube', mesures: ['%COUNT'] } },
    ],
  },
  carte: { titre: L('Carte', 'Map'), kpis: [], panneaux: [] },
  question: { titre: L('Question', 'Ask'), kpis: [], panneaux: [] },
  ventes: {
    titre: L('Ventes', 'Sales'), kpis: KPI_VENTES, panneaux: [
      { id: 'v1', titre: L('CA HT par mois (ensemble des données)', 'Revenue per month (all data)'), type: 'line', large: true, fenetre: true, mdx: 'SELECT {[Measures].[CA]} ON 0, NON EMPTY [Date].[H1].[Mois].Members ON 1 FROM [PharmaVentes]', barresDepuis: 1, serieSup: 'SELECT TOPCOUNT([Pharmacie].[H1].[Region].Members,5,[Measures].[CA]) ON 0, NON EMPTY [Date].[H1].[Mois].Members ON 1 FROM [PharmaVentes] WHERE [Measures].[CA]', drill: { cube: 'PharmaVentes', mesures: ['CA'] } },
      { id: 'v2', titre: L('CA par canal', 'Revenue by channel'), type: 'doughnut', pivot: 'V_Canal', drill: { cube: 'PharmaVentes', mesures: ['CA'] } },
      { id: 'v3', titre: L('CA par région', 'Revenue by region'), type: 'bar', horizontal: true, pivot: 'V_CA_Region', drill: { cube: 'PharmaVentes', mesures: ['CA'] } },
      { id: 'v4', titre: L('Classes thérapeutiques (ATC niveau 1)', 'Therapeutic classes (ATC level 1)'), type: 'bar', horizontal: true, pivot: 'V_Classes_ATC', cols: [0], drill: { cube: 'PharmaVentes', mesures: ['CA'] } },
      { id: 'v6', titre: L('10 laboratoires', 'Top 10 labs'), type: 'bar', horizontal: true, pivot: 'V_Top_Labos', drill: { cube: 'PharmaVentes', mesures: ['CA'] } },
      { id: 'v5', titre: L('15 produits les plus vendus', 'Top 15 products'), type: 'table', large: true, pivot: 'V_Top_Produits', drill: { cube: 'PharmaVentes', mesures: ['CA', 'Quantite'] } },
      { id: 'v8', titre: L('Groupements de pharmacies', 'Pharmacy groups'), type: 'bar', pivot: 'V_Groupement', drill: { cube: 'PharmaVentes', mesures: ['CA'] } },
      { id: 'v7', titre: L('15 pharmacies par CA', 'Top 15 pharmacies'), type: 'table', large: true, pivot: 'V_Top_Pharmacies', drill: { cube: 'PharmaVentes', mesures: ['CA', 'Quantite'] } },
      { id: 'v9', titre: L('Région × canal', 'Region × channel'), type: 'table', pivot: 'V_Region_Canal' },
    ],
  },
  stocks: {
    titre: L('Stocks', 'Stocks'), kpis: KPI_STOCKS, panneaux: [
      { id: 's8', titre: L('Entrées / sorties, 30 derniers jours', 'Inbound / outbound, last 30 days'), type: 'line', large: true, fenetre: true, pivot: 'S_Evolution_Jour' },
      { id: 's5', titre: L('Mouvements par type', 'Movements by type'), type: 'bar', pivot: 'S_Type_Mouvement', drill: { cube: 'PharmaStocks', mesures: ['Entrees', 'Sorties'] } },
      { id: 's1', titre: L('Entrées et sorties par mois', 'Inbound and outbound per month'), type: 'bar', large: true, chrono: true, pivot: 'S_Flux_Mois', drill: { cube: 'PharmaStocks', mesures: ['Entrees', 'Sorties'] } },
      { id: 's2', titre: L('Stock net par entrepôt (boîtes)', 'Net stock per warehouse (boxes)'), type: 'bar', pivot: 'S_Stock_Entrepot', drill: { cube: 'PharmaStocks', mesures: ['StockNet'] } },
      { id: 's3', titre: L('Valeur du stock par région (€)', 'Stock value per region (€)'), type: 'bar', horizontal: true, pivot: 'S_Stock_Region', drill: { cube: 'PharmaStocks', mesures: ['Valeur'] } },
      { id: 's4', titre: L('Chaîne du froid', 'Cold chain'), type: 'doughnut', pivot: 'S_Froid', cols: [1] },
      { id: 's7', titre: L('Valeur du stock par laboratoire (€)', 'Stock value by lab (€)'), type: 'bar', horizontal: true, pivot: 'S_Top_Labos', drill: { cube: 'PharmaStocks', mesures: ['Valeur'] } },
      { id: 's6', titre: L('15 produits les plus valorisés', 'Top 15 products by value'), type: 'table', large: true, pivot: 'S_Top_Produits', drill: { cube: 'PharmaStocks', mesures: ['StockNet', 'Valeur'] } },
    ],
  },
  jour: {
    titre: L("Aujourd'hui", 'Today'), kpis: KPI_JOUR, panneaux: [
      { id: 'j1', titre: L("Ventes d'aujourd'hui par heure:minute", "Today's sales per minute"), type: 'bar', chrono: true, colsGraphique: [0, 1, 2], colsDroite: [1, 2], large: true, recentPremier: true, pivot: 'V_Commandes_Minute',
        ligneSource: { cube: 'PharmaVentes', contexte: [{ dim: 'Date', hier: 'H1', niveau: 'Jour', cle: 'NOW', nom: L("Aujourd'hui", 'Today') }], dim: 'Heure', hier: 'H1', niveau: 'HeureMinute' } },
      { id: 'j2', titre: L("Lignes de commande par heure (toutes dates)", 'Order lines per hour (all dates)'), type: 'bar', mdx: `SELECT {[Measures].[Lignes]} ON 0, [Heure].[H1].[Heure].Members ON 1 ${V}` },
      { id: 'j3', titre: L('Commandes par statut', 'Orders by status'), type: 'doughnut', pivot: 'V_Statut', cols: [0], drill: { cube: 'PharmaVentes', mesures: ['CA'] } },
      { id: 'j4', titre: L('CA des 14 derniers jours', 'Revenue, last 14 days'), type: 'line', large: true, fenetre: true, mdx: `SELECT {[Measures].[CA]} ON 0, TAIL([Date].[H1].[Jour].Members,14) ON 1 ${V}` },
      { id: 'j5', titre: L('CA par agence', 'Revenue per branch'), type: 'bar', horizontal: true, pivot: 'V_Agence', cols: [0], drill: { cube: 'PharmaVentes', mesures: ['CA'] } },
      { id: 'j6', titre: L('Conservation (chaîne du froid)', 'Storage (cold chain)'), type: 'bar', pivot: 'V_Conservation', cols: [0] },
    ],
  },
};

/** Tableaux de bord de pilotage : toutes les données viennent de l'API REST DeepSee d'IRIS (/api/deepsee), par pivots enregistrés ou requêtes MDX sur les cubes. */
@Component({
  selector: 'app-pilotage',
  imports: [ChartCmp, RouterLink, Carte, DetailPopup, Question, Fonds, Indicateurs, SupplyChain],
  template: `
    <h1>🧭 {{ L('Pilotage', 'Steering') }}</h1>
    <p class="muted">{{ L("Tableaux de bord alimentés par l'API REST DeepSee d'IRIS : pivots enregistrés et requêtes MDX sur les cubes PharmaVentes et PharmaStocks (actualisation toutes les 10 s).",
      'Dashboards fed by the IRIS DeepSee REST API: saved pivots and MDX queries on the PharmaVentes and PharmaStocks cubes (refreshed every 10 s).') }}</p>
    <div class="tabs">
      @for (o of onglets; track o) { <button [class.sec]="onglet() !== o" (click)="choisir(o)">{{ def[o].titre }}</button> }
      <span class="reset"><button class="mini" [class.sec]="!bloque()" [disabled]="reinit() === 'cours'" (click)="reinitialiser()"
        [title]="L('Réinitialise DeepSee (agents, tâches en attente, cache des résultats ; les données des cubes ne sont pas touchées) : à utiliser quand les panneaux restent vides ou en erreur', 'Reset DeepSee (agents, pending tasks, result cache; cube data is untouched): use it when panels stay empty or in error')">
        {{ reinit() === 'cours' ? '⏳' : '↻' }} {{ L('Réinitialiser DeepSee', 'Reset DeepSee') }}</button>
        @if (reinit() === 'ok') { <small class="src">✓ {{ L('DeepSee réinitialisé', 'DeepSee reset') }}</small> }
        @if (reinit() === 'erreur') { <small class="error">{{ L('Réinitialisation impossible', 'Reset failed') }}</small> }
        @else if (bloque() && reinit() !== 'ok') { <small class="src">{{ L('Des panneaux sont en erreur ou ne répondent pas', 'Some panels are failing or not responding') }}</small> }</span>
    </div>
    @if (onglet() === 'carte') { <app-carte (lien)="memoriser($event)" /> }
    @if (onglet() === 'question') { <app-question /> }
    @if (onglet() === 'indicateurs') { <app-indicateurs /> }
    @if (onglet() === 'supplychain') { <app-supplychain /> }
    @if (fenetre(); as f) {
      <p class="fenetre">🕒 {{ L('Fenêtre temporelle', 'Time window') }} : <b>{{ f.deLib }} → {{ f.aLib }}</b> <span class="src">{{ L('appliquée aux autres panneaux et indicateurs', 'applied to the other panels and indicators') }}</span>
        <button class="sec mini" (click)="effacerFenetre()">✕ {{ L('Effacer', 'Clear') }}</button></p>
    }
    <div class="kpis">
      @for (k of def[onglet()].kpis; track k.id) { <div class="kpi"><span>{{ k.label }}</span><b>{{ kpi(k) }}</b><small class="src">MDX · {{ cubeDe(k.mdx) }}</small></div> }
    </div>
    @if (onglet() === 'fonds') { <app-fonds /> }
    @if (detail(); as d) { <app-detail-popup [titre]="d.titre" [source]="d.cube" [donnees]="d.donnees" [erreur]="d.erreur" [pageInitiale]="pageDetail().page" [tailleInitiale]="pageDetail().taille" (fermer)="detail.set(null)" (lien)="memoriser($event)" /> }
    @if (menu(); as m) {
      <div class="fond" (click)="menu.set(null)"><section class="panel modale menu" (click)="$event.stopPropagation()">
        <header><h3>@if (m.membre) { {{ L('Détailler', 'Drill into') }} « {{ m.membre.nom }} » <span class="src">({{ m.niveau }})</span> } @else { {{ L('Afficher', 'Show') }} « {{ m.p.titre }} » {{ L('par une autre dimension', 'by another dimension') }} }</h3><button class="sec mini" (click)="menu.set(null)">✕</button></header>
        <p class="muted">{{ L('Choisissez la dimension du cube à afficher (le contexte déjà sélectionné est conservé) :', 'Choose the cube dimension to show (the current context is kept):') }} ({{ m.p.drill!.cube }})</p>
        <div class="opts">@for (n of m.options; track n.dim + n.hier + n.niveau; let k = $index) { <button [class.sec]="k > 0" (click)="descendre(n)">{{ n.caption }}</button> }</div>
        @if (m.membre) { <p style="margin-top:1rem"><button class="sec" (click)="voirDetail(m.p, m.membre!)">🔎 {{ L('Afficher les lignes sources', 'Show source rows') }}</button></p> }
      </section></div>
    }
    <div class="grid">
      @for (p of def[onglet()].panneaux; track p.id) {
        <section class="panel" [class.large]="p.large" [class.plein]="agrandi() === p.id">
          <header><h3>{{ p.titre }}</h3>
            <span class="src">{{ chemin(p).length ? 'MDX · drill-down' : p.pivot ? 'Pivot · ' + p.pivot : 'MDX' }}</span>
            @if ((p.type === 'pareto' || p.filtreRegion) && mode(p) === 'graphique' && toutesColonnes(p).length > 1) {
              <span class="bascule" [title]="L('Mesure analysée', 'Measure analysed')">@for (c of toutesColonnes(p); track $index; let i = $index) { <button class="mini" [class.sec]="i !== colActive(p)" (click)="choisirCol(p, i)">{{ c }}</button> }</span>
            }
            @if (p.drill) { <button class="sec mini dim" (click)="ouvrirDimensions(p)" [title]="L('Afficher par une autre dimension du cube (ou clic droit sur un élément)', 'Show by another cube dimension (or right-click an item)')">⤵</button> }
            <button class="sec mini" (click)="agrandir(p)" [title]="agrandi() === p.id ? L('Revenir à la taille initiale (Échap)', 'Back to normal size (Esc)') : L('Afficher en grand', 'Enlarge')">{{ agrandi() === p.id ? '⤡' : '⤢' }}</button>
            <button class="sec mini" (click)="basculer(p)" [title]="mode(p) === 'graphique' ? L('Afficher le tableau de données', 'Show the data table') : L('Afficher le graphique', 'Show the chart')">{{ mode(p) === 'graphique' ? '▦' : '📊' }}</button>
            <button class="sec mini" (click)="basculerMdx(p)" [title]="L('Afficher la requête MDX de ce composant', 'Show the MDX query of this component')">MDX</button>
            <button class="sec mini" (click)="basculerApi(p)" [title]="L('Afficher les API REST consommées par ce composant', 'Show the REST APIs used by this component')">API</button>
            @if (!(p.pivot && !chemin(p).length) && !(p.drill && (chemin(p).length || axeLibre(p)))) { <button class="sec mini" (click)="analyzerMdx(p)" [title]="L('Ouvrir cette requête MDX dans l\\'Analyzer', 'Open this MDX query in the Analyzer')">↗</button> }
            @if (p.drill && (chemin(p).length || axeLibre(p))) { <button class="sec mini" (click)="analyzerDrill(p)" title="Analyzer">↗</button> }
            @if (p.pivot && !chemin(p).length) { <a [routerLink]="['/view']" [queryParams]="vq(analyzer(p.pivot), 'Analyzer · ' + p.pivot)" title="Analyzer" (click)="memoriser()">↗</a> }</header>
          @if (p.ligneSource) { <small class="src">{{ L('Cliquez sur une ligne ou une barre pour afficher le détail des commandes (lignes sources)', 'Click a row or a bar to show the order details (source rows)') }}</small> }
          @if (p.drill) {
            <nav class="fil">
              @if (axeLibre(p); as al) { <b>{{ L('par', 'by') }} {{ al.caption }}</b> <a (click)="remonter(p, chemin(p).length)">↺ {{ L('Vue d\'origine', 'Original view') }}</a> }
              @if (chemin(p).length) {
                <button class="sec mini" (click)="remonter(p, chemin(p).length - 1)" [title]="L('Niveau supérieur', 'Drill out one level')">↑ {{ L('Remonter', 'Drill out') }}</button>
 <button class="mini" (click)="voirDetail(p)" [title]="L('Lignes sources de la sélection (DRILLTHROUGH)', 'Source rows of the selection (DRILLTHROUGH)')">🔎 {{ L('Détail', 'Detail') }}</button>
                <a (click)="remonter(p, 0)">{{ L('Tout', 'All') }}</a>
                @for (e of chemin(p); track $index; let i = $index) { <span>›</span> <a (click)="remonter(p, i + 1)" [title]="e.niveau">{{ e.nom }}</a> }
                @if (!axeLibre(p)) { <span>›</span> <b>{{ L('par', 'by') }} {{ chemin(p)[chemin(p).length - 1].axe.caption }}</b> }
              } @else { <small class="src">{{ L('Cliquez sur un élément pour le détailler (drill-down)', 'Click an item to drill down') }}{{ p.fenetre ? ' · ' + L('glissez sur le graphique pour choisir une fenêtre de temps', 'drag on the chart to select a time window') : '' }}</small> }
            </nav>
          }
          @if (mdxOuvertes().has(p.id)) { <div class="api"><b>MDX</b><pre>{{ mdxTexte(p) }}</pre></div> }
          @if (apiOuvertes().has(p.id)) {
            <div class="api">
              @for (a of appels(p); track $index) { <div><b>{{ a.methode }}</b> <code>{{ a.url }}</code> <span class="src">{{ a.note }}</span>@if (a.corps) { <pre>{{ a.corps }}</pre> }</div> }
            </div>
          }
          @if (p.filtreAxes && donnees()[p.id]) {
            <div class="filtre-axes"><button class="mini sec" (click)="axesTout(p, true)">{{ L('Toutes', 'All') }}</button><button class="mini sec" (click)="axesTout(p, false)">{{ L('Aucune', 'None') }}</button>@for (a of axesTous(p); track a) { <button class="mini" [class.sec]="!axeActif(p, a)" (click)="basculerAxe(p, a)">{{ a }}</button> }</div>
          }
          @if (p.filtreRegion) {
            <div class="filtre-axes">@for (a of regionsListe(); track a) { <button class="mini" [class.sec]="a !== regionCourante(p)" (click)="choisirFiltreRegion(p, a)">{{ a }}</button> }</div>
          }
          @if (p.regionUnique && donnees()[p.id]) {
            <div class="filtre-axes">@for (a of axesTous(p); track a) { <button class="mini" [class.sec]="a !== regionActive(p)" (click)="choisirRegion(p, a)">{{ a }}</button> }</div>
          }
          @if (erreurs()[p.id]) { <p class="error">{{ erreurs()[p.id] }}</p> }
          @else if (!donnees()[p.id]) { <p class="muted">…</p> }
          @else if (mode(p) === 'table') {
            <div class="scroll"><table><thead><tr><th></th>@for (c of colonnes(p); track $index) { <th class="n">{{ c }}</th> }</tr></thead>
              <tbody>@for (l of lignes(p); track $index) { <tr [class.drillable]="!!p.drill || !!p.ligneSource" (click)="p.ligneSource ? ligneSource(p, $index) : plonger(p, $index)" (contextmenu)="$event.preventDefault(); plonger(p, $index, true)"><td>{{ l.libelle }}</td>@for (c of indices(p); track c) { <td class="n">{{ nb(l.valeurs[c]) }}</td> }</tr> }</tbody></table></div>
          } @else {
            <div class="chart"><app-chart [type]="typeGraphique(p)" [labels]="libelles(p)" [datasets]="series(p)" [horizontal]="!!p.horizontal || p.type === 'table'" (pick)="p.ligneSource ? ligneSource(p, $event) : plonger(p, $event)" (menuContextuel)="p.ligneSource ? ligneSource(p, $event) : plonger(p, $event, true)"
              [selectable]="!!p.fenetre && !chemin(p).length" [fenetre]="surbrillance(p)" (plage)="plage(p, $event)" /></div>
          }
        </section>
      }
    </div>`,
  styles: `
    .api { background: #f6f8fc; border-radius: 8px; padding: .5rem .7rem; margin-bottom: .6rem; font-size: .8rem; } .api pre { margin: .2rem 0 .5rem; white-space: pre-wrap; word-break: break-word; } .api b { color: #373A8B; }
    .fenetre { background: #eaf1ff; border-radius: 10px; padding: .5rem .9rem; margin: 0 0 1rem; display: flex; gap: .7rem; align-items: center; flex-wrap: wrap; }
    .reset { margin-left: auto; display: inline-flex; align-items: center; gap: .6rem; }
    .tabs { display: flex; flex-wrap: wrap; gap: .5rem; margin: .8rem 0; }
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); gap: 1rem; margin-bottom: 1rem; }
    .kpi { background: #fff; border-radius: 14px; padding: 1rem 1.2rem; box-shadow: 0 2px 10px #0b254514; border-left: 5px solid var(--blue); display: grid; gap: .2rem; }
    .kpi span { color: #5b6b82; font-size: .8rem; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; } .kpi b { font-size: 1.7rem; color: #0b2545; font-variant-numeric: tabular-nums; }
    .src { color: #8793a6; font-size: .72rem; font-weight: 600; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(24rem, 100%), 1fr)); gap: 1rem; }
    .panel.plein { position: fixed; inset: 1rem; z-index: 90; grid-column: auto; overflow: auto; box-shadow: 0 10px 40px #0b254599; display: flex; flex-direction: column; margin: 0; }
    .panel.plein .chart { height: auto; flex: 1; min-height: 20rem; } .panel.plein .scroll { max-height: none; flex: 1; }
    .panel.large { grid-column: span 2; } @media (max-width: 1100px) { .panel.large { grid-column: span 1; } }
    header { display: flex; flex-wrap: wrap; align-items: baseline; gap: .3rem .6rem; } header h3 { margin: 0 0 .6rem; flex: 1 1 10rem; min-width: 0; } header a { text-decoration: none; font-weight: 700; }
    .fil { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; margin: -.2rem 0 .5rem; font-size: .85rem; } .fil a { cursor: pointer; color: var(--blue); font-weight: 600; } .fil a.cur { color: #0b2545; cursor: default; }
    button.mini { padding: .15rem .6rem; font-size: .8rem; } tr.drillable { cursor: pointer; } tr.drillable:hover td { background: #f3f7ff; }
    .fond { position: fixed; inset: 0; background: #0b254566; z-index: 50; display: grid; place-items: center; padding: 1.5rem; }
    .modale { width: min(1200px, 100%); max-height: 90vh; display: flex; flex-direction: column; } .scroll.tall { max-height: none; flex: 1; overflow: auto; }
    .filtre-axes { display: flex; flex-wrap: wrap; gap: .3rem; margin: .4rem 0; } .filtre-axes button { font-size: .72rem; }
    .modale th { position: sticky; top: 0; background: #fff; white-space: nowrap; } .modale td { white-space: nowrap; }
    button.dim { padding: .1rem .6rem; font-size: .8rem; }
    .bascule { display: inline-flex; gap: 2px; } .bascule button { padding: .1rem .5rem; font-size: .85rem; }
    .modale.menu { width: min(640px, 100%); } .opts { display: flex; flex-wrap: wrap; gap: .5rem; }
    .chart { height: 17rem; } .scroll { max-height: 19rem; overflow: auto; }
    table { width: 100%; border-collapse: collapse; font-size: .88rem; } th, td { padding: .3rem .5rem; border-bottom: 1px solid #eef2f8; text-align: left; } th.n, td.n { text-align: right; font-variant-numeric: tabular-nums; }`,
})
export class Pilotage implements OnInit, OnDestroy {
  private readonly ds = inject(DeepSee);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  protected readonly L = L; protected readonly vq = vq;
  protected readonly def = ONGLETS;
  protected readonly onglets: Onglet[] = ['ventes', 'stocks', 'jour', 'fonds', 'pareto', 'radar', 'indicateurs', 'supplychain', 'carte', 'question'];
  onglet = signal<Onglet>('ventes');
  donnees = signal<Record<string, Grille>>({});
  erreurs = signal<Record<string, string>>({});
  private timer?: ReturnType<typeof setInterval>;

  private readonly retour = inject(Retour);
  private readonly carte = viewChild(Carte);
  /** Page et taille de page du pop-up de détail (restaurées après un retour). */
  pageDetail = signal({ page: 0, taille: 25 });
  private detailCtx: { pid: string; extra?: Membre | Membre[] } | null = null;

  /** Mémorise l'écran (onglet, drill-down, bascules, pop-up de détail ouvert et sa page, carte) avant d'ouvrir une page IRIS. */
  memoriser(pop?: { page: number; taille: number }) {
    const c = this.carte(), d = this.onglet() === 'carte' ? null : this.detail();
    this.retour.memoriser(`Pilotage › ${ONGLETS[this.onglet()].titre}${c?.libelleContexte() ? ' › ' + c.libelleContexte() : ''}${d ? ' › ' + d.titre : ''}`, {
      pilotage: { onglet: this.onglet(), chemins: this.chemins(), modes: this.modes(), fenetre: this.fenetre(), detail: d && this.detailCtx ? { ...this.detailCtx, ...pop } : null },
      ...(c ? { carte: c.etat(pop) } : {}),
    });
  }

  ngOnInit() {
    this.retour.restaurerSiPrecedent('/pilotage');
    const e = this.retour.consommer<{ onglet: Onglet; chemins: Record<string, Etape[]>; modes: Record<string, 'graphique' | 'table'>; fenetre?: Fenetre | null; detail: { pid: string; extra?: Membre; page?: number; taille?: number } | null }>('pilotage');
    if (e) {
      this.onglet.set(e.onglet); this.chemins.set(e.chemins ?? {}); this.modes.set(e.modes ?? {}); this.fenetre.set(e.fenetre ?? null);
      const p = e.detail && Object.values(ONGLETS).flatMap(o => o.panneaux).find(x => x.id === e.detail!.pid);
      if (p) { this.voirDetail(p, e.detail!.extra); this.pageDetail.set({ page: e.detail!.page ?? 0, taille: e.detail!.taille ?? 25 }); }
    }
    for (const c of ['PharmaVentes', 'PharmaStocks', 'PharmaFonds', 'PharmaControles']) this.ds.niveaux(c).subscribe(n => this.niv.update(m => ({ ...m, [c]: n })));
    this.charger(); this.timer = setInterval(() => { this.evaluerBlocage(); this.charger(); }, 10000); }
  /** Panneaux sans donnée 20 s après l'ouverture de l'onglet, ou en erreur : propose la réinitialisation de DeepSee. */
  private evaluerBlocage() {
    const d = ONGLETS[this.onglet()], ids = [...d.kpis.map(k => k.id), ...d.panneaux.map(p => p.id)];
    const sansDonnee = ids.some(id => !this.donnees()[id]) && Date.now() - this.depuis > 20000;
    this.bloque.set(sansDonnee || ids.some(id => !!this.erreurs()[id]));
  }
  ngOnDestroy() { clearInterval(this.timer); }
  /** Réinitialisation de DeepSee (POST /pharma/api/deepsee-reset) : les panneaux restent vides ou en erreur quand les requêtes DeepSee sont bloquées. */
  reinit = signal<'repos' | 'cours' | 'ok' | 'erreur'>('repos');
  /** Au moins un panneau ou indicateur de l'onglet en erreur, ou sans réponse depuis plus de 20 s. */
  bloque = signal(false);
  private depuis = Date.now();
  async reinitialiser() {
    if (this.reinit() === 'cours') return;
    this.reinit.set('cours');
    try {
      await firstValueFrom(this.http.post('/pharma/api/deepsee-reset', {}));
      this.donnees.set({}); this.erreurs.set({}); this.bloque.set(false); this.depuis = Date.now(); this.reinit.set('ok'); this.charger();
      setTimeout(() => this.reinit() === 'ok' && this.reinit.set('repos'), 6000);
    } catch { this.reinit.set('erreur'); setTimeout(() => this.reinit.set('repos'), 6000); }
  }
  choisir(o: Onglet) { this.agrandi.set(null); this.onglet.set(o); this.depuis = Date.now(); this.bloque.set(false); this.charger(); }

  /** Chemin de drill-down de chaque panneau (vide = vue d'origine : pivot ou MDX du panneau). */
  chemins = signal<Record<string, Etape[]>>({});
  chemin(p: Panneau): Etape[] { return this.chemins()[p.id] ?? []; }
  /** Dimensions de chaque cube (Info/Filters) : fournissent les niveaux proposés au drill-down. */
  private readonly niv = signal<Record<string, Niveau[]>>({});
  /** Affichage de chaque panneau : graphique ou tableau de données. */
  modes = signal<Record<string, 'graphique' | 'table'>>({});
  mode(p: Panneau): 'graphique' | 'table' { return this.modes()[p.id] ?? (p.type === 'table' ? 'table' : 'graphique'); }
  basculer(p: Panneau) { this.modes.update(m => ({ ...m, [p.id]: this.mode(p) === 'table' ? 'graphique' : 'table' })); }
  /** Pareto : mesure (colonne) analysée, au choix parmi toutes les colonnes de la requête. */
  colPareto = signal<Record<string, number>>({});
  /** Radars : libellés d'axes (régions) décochés par panneau. */
  axesMasques = signal<Record<string, string[]>>({});
  axesTous(p: Panneau) { return (this.donnees()[p.id]?.lignes ?? []).map(l => l.libelle).sort((a, b) => a.localeCompare(b)); }
  axeActif(p: Panneau, a: string) { return !(this.axesMasques()[p.id] ?? []).includes(a); }
  basculerAxe(p: Panneau, a: string) { this.axesMasques.update(m => { const c = m[p.id] ?? []; return { ...m, [p.id]: c.includes(a) ? c.filter(x => x !== a) : [...c, a] }; }); }
  axesTout(p: Panneau, tous: boolean) { this.axesMasques.update(m => ({ ...m, [p.id]: tous ? [] : this.axesTous(p) })); }
  toutesColonnes(p: Panneau): string[] { const c = this.donnees()[p.id]?.colonnes ?? []; return p.filtreRegion ? c.slice(0, c.length / 2) : c; }
  colActive(p: Panneau): number { const n = this.toutesColonnes(p).length; return Math.min(this.colPareto()[p.id] ?? p.colDef ?? 0, Math.max(0, n - 1)); }
  choisirCol(p: Panneau, i: number) { this.colPareto.update(m => ({ ...m, [p.id]: i })); }
  typeGraphique(p: Panneau): 'bar' | 'line' | 'doughnut' | 'pareto' | 'radar' { return p.type === 'table' ? 'bar' : p.type; }

  private charger() {
    const d = ONGLETS[this.onglet()];
    for (const k of d.kpis) this.lancer(k.id, this.ds.mdx(this.avecFenetre(k.mdx)));
    for (const p of d.panneaux) this.lancerPanneau(p);
  }
  /** Ajoute à la grille principale les colonnes d'une requête complémentaire, rapprochées par libellé de ligne (0 si la ligne manque). */
  private fusionner(a: Grille, b: Grille): Grille {
    const parLigne = new Map(b.lignes.map(l => [l.libelle, l.valeurs]));
    return { ...a, colonnes: [...a.colonnes, ...b.colonnes], lignes: a.lignes.map(l => ({ ...l, valeurs: [...l.valeurs, ...(parLigne.get(l.libelle) ?? b.colonnes.map(() => 0))] })) };
  }
  /** CA des 5 premières régions (de la période affichée) sur les membres de l'axe, dans le contexte du zoom. */
  private regionsVue(cube: string, axe: { dim: string; hier: string; niveau: string }, ctx: Membre[]) {
    const w = DeepSee.contexte(ctx), where = w ? w.replace(/\)$/, ',[Measures].[CA])') : ' WHERE ([Measures].[CA])';
    return `SELECT TOPCOUNT([Pharmacie].[H1].[Region].Members,5,[Measures].[CA]) ON 0, NON EMPTY [${axe.dim}].[${axe.hier}].[${axe.niveau}].Members ON 1 FROM [${cube}]${where}`;
  }
  private lancerPanneau(p: Panneau) {
    const c = this.chemin(p), dr = p.drill;
    const libre = this.axeLibre(p);
    if (dr && (c.length || libre)) {
      const axe = libre ?? c[c.length - 1].axe, ctx = [...(dr.fixe ?? []), ...c];
      if (p.filtreRegion) {   // le détail garde la région choisie (et sa comparaison) : mêmes colonnes que la vue de départ
        const r = this.regionCourante(p), dim = p.dimRegion ?? 'Pharmacie', n = this.regionsListe().length || 1;
        this.lancer(p.id, forkJoin([this.ds.vue(dr.cube, dr.mesures, axe, ctx), this.ds.vue(dr.cube, dr.mesures, axe, [...ctx, { dim, hier: 'H1', niveau: 'Region', cle: r, nom: r }])]).pipe(map(([t, g]) => this.combiner(p, t, g, n))));
        return;
      }
      const principal = this.ds.vue(dr.cube, dr.mesures, axe, ctx);
      // les courbes des 5 premières régions suivent le zoom (sauf si le contexte ou l'axe porte déjà sur les pharmacies)
      const regions = !!p.serieSup && dr.mesures[0] === 'CA' && axe.dim !== 'Pharmacie' && !ctx.some(m => m.dim === 'Pharmacie');
      this.lancer(p.id, regions ? forkJoin([principal, this.ds.mdx(this.regionsVue(dr.cube, axe, ctx))]).pipe(map(([a, b]) => this.fusionner(a, b))) : principal);
    }
    else {
      if (p.filtreRegion) { this.lancer(p.id, this.profilRegion(p)); return; }
      const f = this.fenetre(), filtre = f && f.pid !== p.id ? [this.specFenetre(f)] : [];   // le graphique où la fenêtre est tracée reste complet
      const fen = f && f.pid !== p.id;
      const principal = p.pivot ? this.ds.pivot(p.pivot, [...(p.filtres ?? []), ...filtre]) : this.ds.mdx(fen ? this.avecFenetre(p.mdx!) : p.mdx!);
      this.lancer(p.id, p.serieSup ? forkJoin([principal, this.ds.mdx(fen ? this.avecFenetre(p.serieSup) : p.serieSup)]).pipe(map(([a, b]) => this.fusionner(a, b))) : principal);
    }
  }

  /** Fenêtre temporelle choisie à la souris sur un graphique : appliquée en filtre (plage de membres) aux autres panneaux et indicateurs. */
  fenetre = signal<Fenetre | null>(null);
  /** Radars à filtre de région : une seule région (par défaut la première), comparée à la moyenne des régions. */
  regionFiltre = signal<Record<string, string>>({});
  regionsListe = signal<string[]>([]);
  /** Maximum par mesure sur toutes les régions : échelle fixe des radars à filtre de région. */
  echelles = signal<Record<string, number[]>>({});
  regionCourante(p: Panneau) { return this.regionFiltre()[p.id] || this.regionsListe()[0] || ''; }
  private specReg(r: string, p?: Panneau) { return `[${p?.dimRegion ?? 'Pharmacie'}].[H1].[Region].&[${r.replace(/]/g, ']]')}]`; }
  private mdxReg(p: Panneau, r: string) { return !p.mdx!.includes('%FILTER') ? `${p.mdx} %FILTER ${this.specReg(r, p)}` : p.mdx!; }
  private profilRegion(p: Panneau): Observable<Grille> {
    return this.ds.mdx('SELECT {[Measures].[CA]} ON 0, NON EMPTY [Pharmacie].[H1].[Region].Members ON 1 FROM [PharmaVentes]').pipe(switchMap(lr => {
      const liste = lr.lignes.map(l => l.libelle).sort((a, b) => a.localeCompare(b)); this.regionsListe.set(liste);
      const r = this.regionFiltre()[p.id] && liste.includes(this.regionFiltre()[p.id]) ? this.regionFiltre()[p.id] : liste[0];
      const reg$ = p.pivot ? this.ds.pivot(p.pivot, [this.specReg(r, p)]) : this.ds.mdx(this.mdxReg(p, r));
      const tot$ = p.pivot ? this.ds.pivot(p.pivot) : this.ds.mdx(p.mdx!);
      const ech$ = p.echelle ? this.ds.mdx(p.echelle).pipe(catchError(() => of(null))) : of(null);
      return forkJoin([tot$, reg$, ech$]).pipe(map(([t, g, e]) => {
        if (e) this.echelles.update(m => ({ ...m, [p.id]: e.colonnes.map((_, i) => Math.max(...e.lignes.map(x => Math.abs(x.valeurs[i] ?? 0)), 0)) }));
        return this.combiner(p, t, g, liste.length || 1);
      }));
    }));
  }
  /** Région (g) et moyenne (total t divisé par n, ou des autres régions) : colonnes de la région puis colonnes « (moyenne) ». */
  private combiner(p: Panneau, t: Grille, g: Grille, n: number): Grille {
    const par = new Map(g.lignes.map(l => [l.libelle, l.valeurs]));
    return { ...t, colonnes: [...g.colonnes, ...t.colonnes.map(c => `${c} (${L('moyenne', 'average')})`)], lignes: t.lignes.map(l => ({ ...l, valeurs: [...(par.get(l.libelle) ?? t.colonnes.map(() => 0)), ...l.valeurs.map((v, k) => p.autres ? (v - (par.get(l.libelle)?.[k] ?? 0)) / Math.max(1, n - 1) : v / n)] })) } as Grille;
  }
  private membreRegion(p: Panneau): Membre { const r = this.regionCourante(p); return { dim: p.dimRegion ?? 'Pharmacie', hier: 'H1', niveau: 'Region', cle: r, nom: r }; }
  choisirFiltreRegion(p: Panneau, r: string) { this.regionFiltre.update(m => ({ ...m, [p.id]: r })); this.charger(); }
  private specFenetre(f: Fenetre) { return `[${f.dim}].[${f.hier}].[${f.niveau}].&[${f.de}]:&[${f.a}]`; }
  private avecFenetre(mdx: string) { const f = this.fenetre(); return f && !mdx.includes('%FILTER') ? `${mdx} %FILTER ${this.specFenetre(f)}` : mdx; }
  plage(p: Panneau, r: { from: number; to: number }) {
    const l = this.lignes(p), a = l[r.from], b = l[r.to];
    if (!a?.cle || !b?.cle || !a.dim || !a.hier || !a.niveau || a.dim !== 'Date') return;
    this.fenetre.set({ pid: p.id, dim: a.dim, hier: a.hier, niveau: a.niveau, de: a.cle, a: b.cle, deLib: a.libelle, aLib: b.libelle, i0: r.from, i1: r.to });
    this.charger();
  }
  surbrillance(p: Panneau) { const f = this.fenetre(); return f && f.pid === p.id ? { from: f.i0, to: f.i1 } : null; }
  effacerFenetre() { this.fenetre.set(null); this.charger(); }
  /** Drill-down en cours : enregistre la vue affichée (axe, contexte, mesures) comme pivot structuré et l'ouvre dans l'Analyzer. */
  async analyzerDrill(p: Panneau) {
    const dr = p.drill; if (!dr) return;
    const c = this.chemin(p), ax = this.axeLibre(p) ?? c.at(-1)?.axe; if (!ax) return;
    const g = this.donnees()[p.id], par = new Map<string, Membre>(); for (const m of [...(dr.fixe ?? []), ...c]) par.set(`${m.dim}.${m.hier}`, m);
    const filtres = [...par.values()].map(m => ({ spec: DeepSee.membre(m), key: `&[${m.cle}]`, text: m.nom }));
    const titre = `${p.titre}${c.length ? ' › ' + c.map(e => e.nom).join(' › ') : ''} › ${ax.caption}`;
    try {
      const res = await firstValueFrom(this.http.post<{ pivot: string }>('/pharma/api/pivot-mdx', { cube: dr.cube, titre, mesure: `[Measures].[${dr.mesures[0]}]`,
        mesures: dr.mesures.map((m, i) => ({ spec: `[Measures].[${m}]`, text: g?.colonnes[i] ?? m })), lignes: { spec: `[${ax.dim}].[${ax.hier}].[${ax.niveau}].Members` }, filtres }));
      this.memoriser();
      this.router.navigate(['/view'], { queryParams: vq(`${GATEWAY}/csp/pharma/_DeepSee.UI.Analyzer.zen?PIVOT=${res.pivot}.pivot&$NAMESPACE=PHARMA`, 'Analyzer · ' + titre) });
    } catch (e) { this.erreurs.update(m => ({ ...m, [p.id]: String((e as Error)?.message ?? e) })); }
  }
  /** Panneaux dont la requête MDX est affichée. */
  mdxOuvertes = signal<Set<string>>(new Set());
  basculerMdx(p: Panneau) { this.mdxOuvertes.update(s => { const n = new Set(s); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n; }); }
  /** Requête MDX exécutée par le panneau (celle que renvoie DeepSee pour un pivot ou un drill-down, sinon le MDX du panneau). */
  mdxTexte(p: Panneau) { const g = this.donnees()[p.id]; return p.mdx && !p.pivot && !this.chemin(p).length && !this.axeLibre(p) ? this.avecFenetre(p.mdx) + (p.serieSup ? '\n\n' + this.avecFenetre(p.serieSup) : '') : g?.mdx ?? p.mdx ?? ''; }
  /** Ouvre la requête MDX du panneau dans l'Analyzer : pivot enregistré en mode manuel (POST /pharma/api/pivot-mdx). */
  async analyzerMdx(p: Panneau) {
    const mdx = this.mdxTexte(p), m = /FROM \[(\w+)\]/i.exec(mdx), cube = ['PharmaVentes', 'PharmaStocks', 'PharmaFonds', 'PharmaControles'].find(c => c.toUpperCase() === m?.[1]?.toUpperCase());
    if (!cube) return;
    try {
      const res = await firstValueFrom(this.http.post<{ pivot: string }>('/pharma/api/pivot-mdx', this.pivotStructure(p, mdx, cube) ?? { cube, titre: p.titre, mdx }));
      this.memoriser();
      this.router.navigate(['/view'], { queryParams: vq(`${GATEWAY}/csp/pharma/_DeepSee.UI.Analyzer.zen?PIVOT=${res.pivot}.pivot&$NAMESPACE=PHARMA`, 'Analyzer · ' + p.titre) });
    } catch (e) { this.erreurs.update(m2 => ({ ...m2, [p.id]: String((e as Error)?.message ?? e) })); }
  }
  /** Requête « SELECT {mesures} ON 0, [NON EMPTY] niveau.Members ON 1 FROM [cube] [WHERE (membres)] » convertie en pivot structuré (lignes, mesures, filtres) : l'Analyzer permet alors d'ajouter des mesures
   *  ou de changer l'axe, ce que le mode MDX manuel interdit. Renvoie null si la requête est plus complexe (le pivot reste alors en mode manuel). */
  private pivotStructure(p: Panneau, mdx: string, cube: string) {
    const m = /^\s*SELECT\s+\{([^}]*)\}\s+ON\s+0\s*,\s*(?:NON\s+EMPTY\s+)?(\[[^\]]+\]\.\[[^\]]+\]\.\[[^\]]+\]\.Members)\s+ON\s+1\s+FROM\s+\[\w+\]\s*(?:WHERE\s*\(([^)]*)\))?\s*$/i.exec(mdx);
    const g = this.donnees()[p.id]; if (!m || !g) return null;
    const mesures = m[1].split(',').map(x => x.trim());
    if (mesures.length !== g.colonnes.length || mesures.some(x => !/^\[Measures\]\.\[[^\]]+\]$/.test(x))) return null;
    const filtres: { spec: string; key: string; text: string }[] = [];
    for (const f of m[3] ? m[3].split(/,(?=\s*\[)/) : []) {
      const k = /^\s*(\[[^\]]+\]\.\[[^\]]+\]\.\[[^\]]+\])\.&\[(.*)\]\s*$/.exec(f); if (!k) return null;
      filtres.push({ spec: `${k[1]}.&[${k[2]}]`, key: `&[${k[2]}]`, text: k[2] });
    }
    const tri = p.type === 'bar' || p.type === 'pareto', c = p.type === 'pareto' ? this.colActive(p) : 0;
    return { cube, titre: p.titre, mesure: mesures[c], mesures: mesures.map((x, i) => ({ spec: x, text: g.colonnes[i] })), lignes: { spec: m[2], ...(tri ? { ordre: 'BDESC' } : {}) }, filtres };
  }
  /** Panneaux dont la liste des API REST consommées est affichée. */
  apiOuvertes = signal<Set<string>>(new Set());
  basculerApi(p: Panneau) { this.apiOuvertes.update(s => { const n = new Set(s); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n; }); }
  /** API REST DeepSee consommées par un panneau : requête d'affichage (rafraîchie toutes les 10 s), dimensions du drill-down et lignes sources à la demande. */
  appels(p: Panneau): { methode: string; url: string; note: string; corps?: string }[] {
    const cubeP = p.drill?.cube ?? this.cubeDe(p.mdx ?? ''), base = `/api/deepsee/v3/${/^Pharma/.test(cubeP) || !cubeP ? 'PHARMA' : 'SC'}`, r: { methode: string; url: string; note: string; corps?: string }[] = [];
    const c = this.chemin(p), libre = this.axeLibre(p), dr = p.drill, f = this.fenetre();
    const json = (o: unknown) => JSON.stringify(o, null, 2);
    const fen = f && f.pid !== p.id;
    if (dr && (c.length || libre)) {
      const ax = libre ?? c[c.length - 1].axe;
      r.push({ methode: 'POST', url: `${base}/Data/MDXExecute`, note: L('vue drill-down (toutes les 10 s)', 'drill-down view (every 10 s)'), corps: json({ MDX: `SELECT {${dr.mesures.map(m => `[Measures].[${m}]`).join(',')}} ON 0, NON EMPTY [${ax.dim}].[${ax.hier}].[${ax.niveau}].Members ON 1 FROM [${dr.cube}]${DeepSee.contexte(c)}` }) });
    } else if (p.pivot) {
      r.push({ methode: 'POST', url: `${base}/Data/PivotExecute`, note: L('pivot enregistré (toutes les 10 s)', 'saved pivot (every 10 s)'), corps: json({ PIVOT: `Pharma/Pivots/${p.pivot}.pivot`, FILTERS: [...(p.filtres ?? []), ...(fen ? [this.specFenetre(f!)] : [])] }) });
    } else {
      r.push({ methode: 'POST', url: `${base}/Data/MDXExecute`, note: L('requête MDX (toutes les 10 s)', 'MDX query (every 10 s)'), corps: json({ MDX: fen ? this.avecFenetre(p.mdx!) : p.mdx }) });
    }
    if (dr) r.push({ methode: 'GET', url: `${base}/Info/Filters/${dr.cube}`, note: L('dimensions proposées au drill-down', 'dimensions offered for drill-down') });
    if (dr || p.ligneSource) {
      const cube = dr?.cube ?? p.ligneSource!.cube;
      r.push({ methode: 'POST', url: `${base}/Data/MDXDrillthrough`, note: L('lignes sources, à la demande (🔎 ou clic)', 'source rows, on demand (🔎 or click)'), corps: json({ MDX: `DRILLTHROUGH MAXROWS 10000 SELECT {[Measures].[${cube === 'PharmaStocks' ? 'Entrees' : 'CA'}]} ON 0 FROM [${cube}]${DeepSee.contexte([...(p.ligneSource?.contexte ?? []), ...c])}` }) });
    }
    return r;
  }
  private recharger(p: Panneau) { this.donnees.update(m => { const { [p.id]: _, ...r } = m; return r; }); this.lancerPanneau(p); }

  /** Dimension choisie librement pour un panneau (bouton ⤵) : remplace l'axe affiché, dans le contexte déjà filtré. */
  axesLibres = signal<Record<string, Niveau>>({});
  axeLibre(p: Panneau): Niveau | undefined { return this.axesLibres()[p.id]; }
  private effacerAxeLibre(p: Panneau) { this.axesLibres.update(m => { const { [p.id]: _, ...r } = m; return r; }); }
  menu = signal<{ p: Panneau; membre: Membre | null; options: Niveau[]; niveau: string } | null>(null);
  /** Bouton ⤵ : propose toutes les dimensions du cube (hors dimensions déjà filtrées) pour réafficher le panneau. */
  ouvrirDimensions(p: Panneau) {
    const dr = p.drill, tous = dr ? this.niv()[dr.cube] ?? [] : []; if (!dr) return;
    const filtrees = new Set([...(dr.fixe ?? []), ...this.chemin(p)].map(e => e.dim));
    this.menu.set({ p, membre: null, options: tous.filter(n => !filtrees.has(n.dim)), niveau: '' });
  }
  /** Clic sur un élément : propose les dimensions du cube pour le détailler (jamais les lignes sources d'emblée). */
  plonger(p: Panneau, i: number, toutes = false) {
    if (p.regionUnique) return;
    const dr = p.drill, l = this.lignes(p)[i], tous = dr ? this.niv()[dr.cube] ?? [] : [];
    if (!dr || !l?.cle || !l.niveau || !l.dim || !l.hier) return;
    const membre: Membre = { dim: l.dim, hier: l.hier, niveau: l.niveau, cle: l.cle, nom: l.libelle };
    const dejaFiltrees = new Set([...(dr.fixe ?? []), ...this.chemin(p)].map(e => e.dim).concat(l.dim));
    const rang = tous.findIndex(n => n.dim === l.dim && n.hier === l.hier && n.niveau === l.niveau);
    // 1) hiérarchie de la dimension : on descend automatiquement au niveau suivant tant qu'il en existe un
    const suivant = tous.find((n, k) => n.dim === l.dim && n.hier === l.hier && k > rang);
    if (suivant && !toutes) { this.descendre(suivant, p, membre); return; }
    // 2) niveau le plus fin atteint : on propose les autres dimensions du cube (hors dimensions déjà filtrées)
    const options = toutes ? tous.filter(n => n.dim === l.dim ? n.hier === l.hier && tous.indexOf(n) > rang : !dejaFiltrees.has(n.dim)) : tous.filter(n => !dejaFiltrees.has(n.dim));   // clic droit : niveaux plus fins ET toutes les autres dimensions
    this.menu.set({ p, membre, options, niveau: tous[rang]?.caption ?? l.niveau });
  }
  /** Descend sur le niveau ``n`` dans le contexte du membre cliqué (choix du menu, ou niveau suivant de la hiérarchie). */
  descendre(n: Niveau, p?: Panneau, membre?: Membre) {
    const m = this.menu(), pp = p ?? m?.p, mm = membre ?? m?.membre; if (!pp) return;
    // la fenêtre de temps tracée sur ce graphique est consommée par le drill-down : elle est effacée (les autres panneaux retrouvent l'ensemble)
    const viderFenetre = () => { if (this.fenetre()?.pid !== pp.id) return false; this.fenetre.set(null); this.charger(); return true; };
    if (!mm) { this.axesLibres.update(a => ({ ...a, [pp.id]: n })); this.menu.set(null); if (!viderFenetre()) this.recharger(pp); return; }   // bouton ⤵ : nouvel axe, même contexte
    this.effacerAxeLibre(pp);
    this.chemins.update(c => ({ ...c, [pp.id]: [...this.chemin(pp), { ...mm, axe: n }] }));
    this.menu.set(null); if (!viderFenetre()) this.recharger(pp);
  }
  /** Drill-out : revient à n étapes du chemin (0 = vue d'origine). */
  remonter(p: Panneau, n: number) {
    this.effacerAxeLibre(p);
    this.chemins.update(m => ({ ...m, [p.id]: this.chemin(p).slice(0, n) }));
    // la fenêtre de temps tracée sur ce graphique ne vaut plus une fois remonté : elle est effacée (et les autres panneaux retrouvent l'ensemble)
    if (this.fenetre()?.pid === p.id) { this.fenetre.set(null); this.charger(); return; }
    this.recharger(p);
  }

  /** Panneau affiché en grand (plein écran) ; Échap ou le même bouton revient à la taille initiale. */
  agrandi = signal<string | null>(null);
  agrandir(p: Panneau) { this.agrandi.update(a => a === p.id ? null : p.id); }
  @HostListener('document:keydown.escape') echapAgrandi() { if (!this.detail() && !this.menu()) this.agrandi.set(null); }

  detail = signal<{ titre: string; cube: string; donnees?: Detail; erreur?: string } | null>(null);
  /** Détail à la demande : lignes sources du contexte (DRILLTHROUGH = requête SQL dans le contexte de la cellule MDX). */
  /** Clic sur une ligne d'un panneau « ligneSource » : lignes sources du contexte fixe + membre de la ligne. */
  ligneSource(p: Panneau, i: number) {
    const ls = p.ligneSource, l = this.lignes(p)[i]; if (!ls || !l) return;
    this.voirDetail(p, [...ls.contexte, { dim: ls.dim, hier: ls.hier, niveau: ls.niveau, cle: l.cle ?? l.libelle, nom: l.libelle }]);
  }
  voirDetail(p: Panneau, extra?: Membre | Membre[]) {
    const dr = p.drill ?? { cube: p.ligneSource!.cube, fixe: undefined as Membre[] | undefined }, filtres = [...(dr.fixe ?? []), ...(p.filtreRegion ? [this.membreRegion(p)] : []), ...this.chemin(p), ...(extra ? [extra].flat() : [])];
    this.menu.set(null); this.pageDetail.set({ page: 0, taille: 25 }); this.detailCtx = { pid: p.id, extra };
    this.detail.set({ titre: `${p.titre} › ${filtres.map(x => x.nom).join(' › ') || L('tout', 'all')}`, cube: dr.cube });
    this.ds.detail(dr.cube, filtres).subscribe({
      next: d => this.detail.update(x => x && { ...x, donnees: d }), error: er => this.detail.update(x => x && { ...x, erreur: String(er?.error?.Info?.Error?.ErrorMessage ?? er?.message ?? er) }) });
  }
  isNum(v: unknown) { return typeof v === 'number'; }
  sessionCol(cols: string[], j: number) { return /^session/i.test(cols[j] ?? ''); }
  trace(s: string | number) { return `${GATEWAY}/csp/pharma/EnsPortal.VisualTrace.zen?SESSIONID=${s}&$NAMESPACE=PHARMA`; }
  private lancer(id: string, o: Observable<Grille>) {
    o.pipe(catchError(e => { this.erreurs.update(m => ({ ...m, [id]: String(e?.message ?? e) })); return of(null); }))
      .subscribe(g => { if (g) { this.donnees.update(m => ({ ...m, [id]: g })); this.erreurs.update(m => { const { [id]: _, ...r } = m; return r; }); } });
  }

  analyzer(pivot: string) { return `${GATEWAY}/csp/pharma/_DeepSee.UI.Analyzer.zen?PIVOT=Pharma/Pivots/${pivot}.pivot&$NAMESPACE=PHARMA`; }
  nb(v: number | undefined) { return (v ?? 0).toLocaleString(LOCALE, { maximumFractionDigits: 2 }); }
  /** Cube interrogé par une requête MDX de KPI (« FROM [Cube] »). */
  cubeDe(mdx: string) { return /FROM \[(\w+)\]/.exec(mdx)?.[1] ?? ''; }
  kpi(k: Kpi) { const v = this.donnees()[k.id]?.lignes[0]?.valeurs[k.col]; return v === undefined ? '…' : v.toLocaleString(LOCALE, { minimumFractionDigits: k.dec ?? 0, maximumFractionDigits: k.dec ?? 0 }) + (k.unite ?? ''); }
  indices(p: Panneau) { const g = this.donnees()[p.id]; if (p.filtreRegion && this.mode(p) === 'graphique') { const m = this.toutesColonnes(p).length, i = this.colActive(p); return [i, i + m]; } if (p.type === 'pareto' && this.mode(p) === 'graphique') return [this.colActive(p)]; if (p.colsGraphique && this.mode(p) === 'graphique') return p.colsGraphique; return (this.chemin(p).length ? undefined : p.cols) ?? g?.colonnes.map((_, i) => i) ?? []; }
  colonnes(p: Panneau) { const g = this.donnees()[p.id]; return this.indices(p).map(i => g?.colonnes[i] ?? ''); }
  /** Lignes du panneau ; les histogrammes sont triés par ordre décroissant de la première série affichée (sauf axe temporel). */
  lignes(p: Panneau) {
    const l = [...(this.donnees()[p.id]?.lignes ?? [])], c = this.indices(p)[0] ?? 0;
    if (p.recentPremier) return this.mode(p) === 'table' ? l.reverse() : l;   // lignes chronologiques : les plus récentes en premier
    if (p.type === 'radar' && p.filtreRegion && this.mode(p) === 'graphique') { const t = l.sort((a, b) => (b.valeurs[this.indices(p)[1]] ?? 0) - (a.valeurs[this.indices(p)[1]] ?? 0)); return p.top ? t.slice(0, p.top) : t; }   // ordre des axes fixe : selon la moyenne des régions
    if (p.type === 'radar') { const ex = this.axesMasques()[p.id] ?? []; const t = l.filter(x => !ex.includes(x.libelle)).sort((a, b) => (b.valeurs[c] ?? 0) - (a.valeurs[c] ?? 0)); return p.top ? t.slice(0, p.top) : t; }
    return (p.type === 'bar' || p.type === 'pareto') && !p.chrono ? l.sort((a, b) => (b.valeurs[c] ?? 0) - (a.valeurs[c] ?? 0)) : l;
  }
  libelles(p: Panneau) { if (p.regionUnique) return this.toutesColonnes(p); return this.lignes(p).map(l => l.libelle); }
  /** Radar normalisé : indice 100 = valeur maximale de la série (une décimale). */
  private normalise(p: Panneau, v: number[], tous: number[] = v) { if (!p.normaliser || this.mode(p) !== 'graphique') return v; const m = Math.max(...tous.map(Math.abs), 0) || 1; return v.map(x => Math.round(x / m * 1000) / 10); }
  /** Radar de profil : région choisie (par défaut la plus forte sur la première mesure). */
  regionActive(p: Panneau): string { const l = this.donnees()[p.id]?.lignes ?? [], c = this.regionChoisie()[p.id]; if (c && l.some(x => x.libelle === c)) return c; return [...l].sort((a, b) => (b.valeurs[0] ?? 0) - (a.valeurs[0] ?? 0))[0]?.libelle ?? ''; }
  regionChoisie = signal<Record<string, string>>({});
  choisirRegion(p: Panneau, r: string) { this.regionChoisie.update(m => ({ ...m, [p.id]: r })); }
  private profil(p: Panneau) {
    const l = this.donnees()[p.id]?.lignes ?? [], n = this.toutesColonnes(p).length, r = this.regionActive(p), cur = l.find(x => x.libelle === r);
    const max = Array.from({ length: n }, (_, i) => Math.max(...l.map(x => Math.abs(x.valeurs[i] ?? 0)), 0) || 1);
    const idx = (v: number, i: number) => Math.round(v / max[i] * 1000) / 10;
    return [
      { label: r, data: max.map((_, i) => idx(cur?.valeurs[i] ?? 0, i)), barre: false, axe: undefined },
      { label: L('Moyenne des régions', 'Regions average'), data: max.map((_, i) => idx(l.reduce((a, x) => a + (x.valeurs[i] ?? 0), 0) / (l.length || 1), i)), barre: false, axe: undefined },
    ];
  }
  series(p: Panneau) {
    if (p.filtreRegion && p.type === 'pareto' && this.mode(p) === 'graphique') {
      const [i, j] = this.indices(p), l = this.lignes(p);
      return [{ label: this.regionCourante(p), data: l.map(x => x.valeurs[i] ?? 0), barre: false, axe: undefined }, { label: L('Moyenne des autres régions', 'Average of other regions'), data: l.map(x => x.valeurs[j] ?? 0), barre: false, axe: undefined }];
    }
    if (p.filtreRegion && this.mode(p) === 'graphique') {
      const g = this.donnees()[p.id], [i, j] = this.indices(p), l = this.lignes(p), tous = (g?.lignes ?? []).flatMap(x => [x.valeurs[i] ?? 0, x.valeurs[j] ?? 0]);
      const mx = (this.chemin(p).length ? 0 : this.echelles()[p.id]?.[i]) || Math.max(...tous.map(Math.abs), 0) || 1, idx = (v: number) => Math.round(v / mx * 1000) / 10;
      return [{ label: this.regionCourante(p), data: l.map(x => idx(x.valeurs[i] ?? 0)), barre: false, axe: undefined }, { label: L('Moyenne des régions', 'Regions average'), data: l.map(x => idx(x.valeurs[j] ?? 0)), barre: false, axe: undefined }];
    }
    if (p.regionUnique && this.mode(p) === 'graphique') return this.profil(p); const g = this.donnees()[p.id], l = this.lignes(p); return this.indices(p).map(i => ({ label: g?.colonnes[i] ?? '', data: this.normalise(p, l.map(x => x.valeurs[i] ?? 0), (g?.lignes ?? []).map(x => x.valeurs[i] ?? 0)), barre: p.barresDepuis !== undefined && i >= p.barresDepuis, axe: this.mode(p) === 'graphique' && p.colsDroite?.includes(i) ? (p.colsDroite.indexOf(i) === 0 ? 'y1' as const : 'y2' as const) : undefined })); }
}
