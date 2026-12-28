#!/usr/bin/env python3
"""Génère les pivots et tableaux de bord IRIS BI (format DFI) de src/Pharma/Analytics/ : cubes PharmaVentes, PharmaStocks, PharmaFonds et PharmaControles (namespace PHARMA).

Ils réutilisent les fabriques de ``scripts/gen_dashboards.py`` (pivots, widgets, tableaux de bord) avec les dossiers BI « Pharma/Pivots » et « Pharma ».
Affichage : DSW (http://localhost:8580/dsw/index.html#!/d/Pharma/Ventes.dashboard?ns=PHARMA), portail IRIS (Analytics) et application PHARMA (menu « DeepSee »).

Usage : python3 scripts/gen_pharma_dashboards.py        puis        scripts/load-dashboards.sh   (ou le bootstrap PHARMA)
"""
import datetime
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import gen_dashboards as gd                                    # noqa: E402
from gen_dashboards import Widget, dashboard, measure, pivot   # noqa: E402

OUT = Path(__file__).resolve().parent.parent / "src" / "Pharma" / "Analytics"
gd.PIVOT_DIR, gd.DASH_DIR = "Pharma/Pivots", "Pharma"         # les fabriques lisent ces constantes à chaque appel


class KpiWidget:
    """Widget alimenté par un KPI (``Pharma/KPI/*.kpi``) : tableau de scores (``scorecard``) ou compteur (``meter``, aiguille).

    ``props`` = [(propriété du KPI, libellé, affichage, seuil bas, seuil haut, échelle basse, échelle haute)] : les seuils colorent le voyant / l'aiguille
    (vert < seuil bas ≤ orange < seuil haut ≤ rouge), l'échelle borne le compteur. Les seuils ne se déclarent pas dans la classe KPI mais ici, par propriété."""

    def __init__(self, name, title, kpi, kind, row, col, rows, cols, props, filters=()):
        self.name, self.title, self.kpi, self.kind = name, title, kpi, kind
        self.row, self.col, self.rows, self.cols, self.props, self.filters = row, col, rows, cols, props, filters

    def xml(self):
        from html import escape as esc
        wtype, subtype = ("scoreCardWidget", "regular") if self.kind == "scorecard" else ("meter", self.kind)
        out = [f'<widget name="{esc(self.name)}" type="{wtype}" subtype="{subtype}" subtypeClass="" title="{esc(self.title, quote=True)}" '
               f'dataSource="Pharma/KPI/{self.kpi}.kpi" dataLink="" drillDownDataSource="" width="200" height="200" sidebarContent="" showSidebar="false" '
               f'sidebarWidth="" maximized="false" homeRowL="{self.row}" homeColL="{self.col}" colSpanL="{self.cols}" rowSpanL="{self.rows}" showToolbar="true" '
               f'showToolbarBottomBorder="true" showToolbarOnlyWhenMaximized="false" colorToolbar="#F0F0F0" opacityToolbar="1" backgroundColor="#F0F0F0" '
               f'opacity="1" theme="" dataColorList="">']
        for flt, label in self.filters:
            out.append(f'<control name="" action="applyFilter" target="" targetProperty="{esc(flt, quote=True)}" location="widget" type="dropdown" controlClass="" '
                       f'label="{esc(label, quote=True)}" title="" value="" text="" readOnly="false" valueList="" displayList="" activeWhen="">'
                       f'<valueRequired>false</valueRequired></control>')
        for prop, label, display, lo, hi, rmin, rmax in self.props:
            out.append(f'<dataProperty name="{esc(prop)}" label="{esc(label, quote=True)}" width="" align="" subtype="" style="" display="{display}" format="" '
                       f'showAs="" valueColumn="false" summary="" summaryValue="" dataValue="{esc(prop)}" targetValue="" thresholdLower="{lo}" thresholdUpper="{hi}" '
                       f'rangeLower="{rmin}" rangeUpper="{rmax}" baseValue="" override=""></dataProperty>')
        return "".join(out) + "</widget>"


VENTES, STOCKS, FONDS, CONTROLES = "PHARMAVENTES", "PHARMASTOCKS", "PHARMAFONDS", "PHARMACONTROLES"
L = lambda dim, lvl, hier="H1": f"[{dim}].[{hier}].[{lvl}]"    # noqa: E731

# dimensions communes
ANNEE, MOIS, JOUR = L("Date", "Annee"), L("Date", "Mois"), L("Date", "Jour")
ATC, MOLECULE, PRODUIT, LABO = L("Produit", "ATC1"), L("Produit", "Molecule"), L("Produit", "Produit"), L("Laboratoire", "Laboratoire")
# cube Ventes
REGION, DEPT, PHARMACIE = L("Pharmacie", "Region"), L("Pharmacie", "Departement"), L("Pharmacie", "Pharmacie")
GROUPEMENT, AGENCE, CANAL, STATUT = L("Groupement", "Groupement"), L("Entrepot", "Entrepot"), L("Canal", "Canal"), L("Statut", "Statut")
FROID_V = L("Type", "Froid", "H2")                              # niveau « chaîne du froid » de la dimension Type (hiérarchie H2)
# cube Stocks
REGION_E, ENTREPOT, TYPEMVT, FROID = L("Entrepot", "Region"), L("Entrepot", "Entrepot"), L("TypeMvt", "Type"), L("Froid", "Froid")


# cubes de la supervision financière (contrôle de fonds)
REGION_F, PHARMACIE_F, GROUPEMENT_F, ANNEE_F = L("Pharmacie", "Region"), L("Pharmacie", "Pharmacie"), L("Groupement", "Groupement"), L("Annee", "Annee")
MOTIF, ETAPE, DECISION = L("Motif", "Motif"), L("Etape", "Etape"), L("Decision", "Decision")


def members(level, **kw):
    return dict(spec=f"{level}.Members", **kw)


def top(level, n, by):
    return dict(spec=f"{level}.Members", head=n, order=f"[Measures].[{by}]")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.xml"):
        old.unlink()
    pivots, dashboards = {}, {}
    m = measure

    # Principes de lisibilité : un graphique = une seule unité (jamais € et boîtes ensemble) ; les libellés longs (produits, pharmacies) vont dans des
    # tableaux, pas dans des barres ; les séries temporelles ne couvrent que les 13 derniers mois / 30 derniers jours (le premier mois de chargement
    # initial écraserait l'échelle) ; les tableaux ont assez de largeur pour ne pas être tronqués.
    mois13 = dict(spec=f"TAIL({MOIS}.Members,13)")
    jours30 = dict(spec=f"TAIL({JOUR}.Members,30)")

    # ---- cube PharmaVentes ---------------------------------------------------------------------------------------------
    pivots["V_CA_Mois"] = pivot("V_CA_Mois", VENTES, [mois13], [m("CA")], (), "Chiffre d'affaires par mois (13 derniers mois)")
    pivots["V_CA_Region"] = pivot("V_CA_Region", VENTES, [members(REGION)], [m("CA")], (), "Chiffre d'affaires par région")
    pivots["V_Region_Canal"] = pivot("V_Region_Canal", VENTES, [members(REGION)], [members(CANAL), m("CA")], (), "Chiffre d'affaires par région et par canal")
    pivots["V_Top_Produits"] = pivot("V_Top_Produits", VENTES, [top(PRODUIT, 15, "CA")], [m("CA"), m("Quantite")], (), "15 produits les plus vendus")
    pivots["V_Top_Labos"] = pivot("V_Top_Labos", VENTES, [top(LABO, 10, "CA")], [m("CA")], (), "10 laboratoires par chiffre d'affaires")
    pivots["V_Top_Pharmacies"] = pivot("V_Top_Pharmacies", VENTES, [top(PHARMACIE, 15, "CA")], [m("CA"), m("Quantite")], (), "15 pharmacies par chiffre d'affaires")
    pivots["V_Classes_ATC"] = pivot("V_Classes_ATC", VENTES, [members(ATC)], [m("CA"), m("Quantite")], (), "Chiffre d'affaires par classe thérapeutique (ATC niveau 1)")
    pivots["V_Canal"] = pivot("V_Canal", VENTES, [members(CANAL)], [m("CA")], (), "Chiffre d'affaires par canal de commande")
    pivots["V_Statut"] = pivot("V_Statut", VENTES, [members(STATUT)], [m("CA"), m("Quantite")], (), "Commandes par statut")
    pivots["V_Groupement"] = pivot("V_Groupement", VENTES, [members(GROUPEMENT)], [m("CA")], (), "Chiffre d'affaires par groupement de pharmacies")
    pivots["V_Agence"] = pivot("V_Agence", VENTES, [members(AGENCE)], [m("CA"), m("Quantite")], (), "Chiffre d'affaires par agence")
    pivots["V_Conservation"] = pivot("V_Conservation", VENTES, [members(FROID_V)], [m("CA"), m("Quantite")], (), "Ventes par conservation (chaîne du froid)")
    # Ventes d'aujourd'hui par heure:minute (lignes vides masquées) : lien « Analyzer » des scénarios de démo, pour retrouver la commande qu'on vient de passer
    pivots["V_Commandes_Minute"] = pivot("V_Commandes_Minute", VENTES, [members(L("Heure", "HeureMinute"))], [m("CA"), m("Quantite")],
                                         [(JOUR, "&[NOW]", "Aujourd'hui")], "Ventes d'aujourd'hui par heure:minute")
    pivots["V_Evolution_Jour"] = pivot("V_Evolution_Jour", VENTES, [jours30], [m("CA")], (), "Chiffre d'affaires par jour (30 derniers jours)")

    # ---- cube PharmaStocks ---------------------------------------------------------------------------------------------
    pivots["S_Stock_Entrepot"] = pivot("S_Stock_Entrepot", STOCKS, [members(ENTREPOT)], [m("StockNet")], (), "Stock net par entrepôt (boîtes)")
    pivots["S_Stock_Region"] = pivot("S_Stock_Region", STOCKS, [members(REGION_E)], [m("Valeur")], (), "Valeur du stock par région (€)")
    pivots["S_Flux_Mois"] = pivot("S_Flux_Mois", STOCKS, [mois13], [m("Entrees"), m("Sorties")], (), "Entrées et sorties de stock par mois (13 derniers mois)")
    pivots["S_Top_Produits"] = pivot("S_Top_Produits", STOCKS, [top(PRODUIT, 15, "Valeur")], [m("StockNet"), m("Valeur")], (), "15 produits en stock les plus valorisés")
    pivots["S_Top_Labos"] = pivot("S_Top_Labos", STOCKS, [top(LABO, 10, "Valeur")], [m("Valeur")], (), "10 laboratoires par valeur de stock (€)")
    pivots["S_Type_Mouvement"] = pivot("S_Type_Mouvement", STOCKS, [members(TYPEMVT)], [m("Entrees"), m("Sorties")], (), "Mouvements de stock par type")
    pivots["S_Froid"] = pivot("S_Froid", STOCKS, [members(FROID)], [m("StockNet"), m("Valeur")], (), "Stock par type de conservation (chaîne du froid)")
    pivots["S_Classes_ATC"] = pivot("S_Classes_ATC", STOCKS, [members(ATC)], [m("StockNet"), m("Valeur")], (), "Stock par classe thérapeutique (ATC niveau 1)")
    pivots["S_Evolution_Jour"] = pivot("S_Evolution_Jour", STOCKS, [jours30], [m("Entrees"), m("Sorties")], (), "Entrées et sorties par jour (30 derniers jours)")

    # ---- cube PharmaFonds : budgets annuels des clients / filiales (année en cours) -----------------------------------------
    an = [(ANNEE_F, f"&[{datetime.date.today().year}]", str(datetime.date.today().year))]    # année budgétaire en cours (régénérer en janvier)
    pivots["F_Groupements"] = pivot("F_Groupements", FONDS, [members(GROUPEMENT_F)], [m("Budget"), m("Engage"), m("Reste"), m("PctConso")], an, "Budget, engagé et reste par groupement (année en cours)")
    pivots["F_Pct_Groupement"] = pivot("F_Pct_Groupement", FONDS, [members(GROUPEMENT_F)], [m("PctConso")], an, "Budget consommé par groupement (%)")
    pivots["F_Reste_Groupement"] = pivot("F_Reste_Groupement", FONDS, [members(GROUPEMENT_F)], [m("Reste")], an, "Reste disponible par groupement (€)")
    pivots["F_Reste_Region"] = pivot("F_Reste_Region", FONDS, [members(REGION_F)], [m("Reste")], an, "Reste disponible par région (€)")
    pivots["F_Clients_Critiques"] = pivot("F_Clients_Critiques", FONDS, [top(PHARMACIE_F, 15, "PctConso")], [m("Budget"), m("Reste"), m("PctConso")], an, "15 clients au budget le plus consommé")

    # ---- cube PharmaControles : commandes contrôlées, rejets par motif ----------------------------------------------------
    rej = [(DECISION, "&[Rejetée]", "Rejetée")]
    pivots["C_Motifs"] = pivot("C_Motifs", CONTROLES, [members(MOTIF)], [m("Rejets"), m("MontantRejete")], rej, "Commandes rejetées par motif")
    pivots["C_Applications"] = pivot("C_Applications", CONTROLES, [members(ETAPE)], [m("Rejets")], rej, "Rejets par application financière")
    pivots["C_Groupements"] = pivot("C_Groupements", CONTROLES, [members(GROUPEMENT_F)], [m("Rejets")], rej, "Rejets par groupement")
    pivots["C_Evolution_Jour"] = pivot("C_Evolution_Jour", CONTROLES, [jours30], [m("Rejets")], (), "Rejets par jour (30 derniers jours)")
    pivots["C_Decisions"] = pivot("C_Decisions", CONTROLES, [members(DECISION)], [m("Controles"), m("MontantControle"), m("TauxRejet")], (), "Commandes contrôlées : acceptées et rejetées")
    pivots["C_Top_Pharmacies"] = pivot("C_Top_Pharmacies", CONTROLES, [top(PHARMACIE_F, 15, "Rejets")], [m("Rejets"), m("MontantRejete")], rej, "15 clients avec le plus de rejets")

    # Widget(nom, titre, pivot, type, colonne, ligne, largeur, hauteur) : grille de 12 colonnes
    fv = [(REGION, "Région"), (LABO, "Laboratoire"), (CANAL, "Canal"), (MOIS, "Mois")]
    dashboards["Ventes"] = dashboard(
        "Ventes", "PHARMA : ventes aux pharmacies",
        "Chiffre d'affaires et boîtes vendues (cube PharmaVentes, mis à jour en temps réel) : par mois, région, canal, produit, laboratoire et statut.", [
            Widget("CAMois", "Chiffre d'affaires par mois (€)", "V_CA_Mois", "column", 0, 0, 8, 4, filters=fv),
            Widget("Canaux", "Chiffre d'affaires par canal (€)", "V_Canal", "column", 8, 0, 4, 4),
            Widget("Regions", "Chiffre d'affaires par région (€)", "V_CA_Region", "bar", 0, 4, 6, 5),
            Widget("TopLabos", "10 laboratoires par chiffre d'affaires (€)", "V_Top_Labos", "bar", 6, 4, 6, 5),
            Widget("TopProduits", "15 produits les plus vendus", "V_Top_Produits", "pivot", 0, 9, 8, 6),
            Widget("Statuts", "Commandes par statut", "V_Statut", "pivot", 8, 9, 4, 3),
            Widget("Evolution", "Chiffre d'affaires par jour, 30 derniers jours (€)", "V_Evolution_Jour", "line", 8, 12, 4, 3),
            Widget("RegionCanal", "Région × canal (€)", "V_Region_Canal", "pivot", 0, 15, 12, 5),
        ])
    dashboards["VentesDetail"] = dashboard(
        "VentesDetail", "PHARMA : ventes, détail",
        "Classes thérapeutiques, pharmacies, groupements, agences et chaîne du froid (cube PharmaVentes).", [
            Widget("ATC", "Classes thérapeutiques (ATC1)", "V_Classes_ATC", "pivot", 0, 0, 7, 6, filters=fv),
            Widget("Groupements", "Groupements de pharmacies (€)", "V_Groupement", "column", 7, 0, 5, 6),
            Widget("Pharmacies", "15 pharmacies par chiffre d'affaires", "V_Top_Pharmacies", "pivot", 0, 6, 8, 7),
            Widget("Agences", "Agences", "V_Agence", "pivot", 8, 6, 4, 4),
            Widget("Froid", "Chaîne du froid", "V_Conservation", "pivot", 8, 10, 4, 3),
        ])
    fs = [(REGION_E, "Région"), (ENTREPOT, "Entrepôt"), (LABO, "Laboratoire"), (MOIS, "Mois")]
    dashboards["Stocks"] = dashboard(
        "Stocks", "PHARMA : stocks et mouvements",
        "Stock net, valeur, entrées et sorties (cube PharmaStocks, mis à jour en temps réel) : par entrepôt, région, produit, laboratoire et type de mouvement.", [
            Widget("StockEntrepot", "Stock net par entrepôt (boîtes)", "S_Stock_Entrepot", "column", 0, 0, 6, 4, filters=fs),
            Widget("StockRegion", "Valeur du stock par région (€)", "S_Stock_Region", "bar", 6, 0, 6, 4),
            Widget("FluxMois", "Entrées et sorties par mois (boîtes)", "S_Flux_Mois", "column", 0, 4, 8, 4),
            Widget("EvolutionFlux", "Entrées et sorties, 30 derniers jours", "S_Evolution_Jour", "line", 8, 4, 4, 4),
            Widget("TopProduits", "15 produits les plus valorisés", "S_Top_Produits", "pivot", 0, 8, 8, 7),
            Widget("TopLabos", "10 laboratoires par valeur de stock (€)", "S_Top_Labos", "bar", 8, 8, 4, 4),
            Widget("Types", "Type de mouvement", "S_Type_Mouvement", "pivot", 8, 12, 4, 2),
            Widget("FroidStock", "Chaîne du froid", "S_Froid", "pivot", 8, 14, 4, 2),
        ])

    ff = [(GROUPEMENT_F, "Groupement"), (REGION_F, "Région")]
    dashboards["Fonds"] = dashboard(
        "Fonds", "PHARMA : fonds disponibles (budgets annuels)",
        "Budget global annuel de chaque client / filiale : engagé, reste disponible et % consommé (cube PharmaFonds, mis à jour à chaque commande acceptée par le contrôle de fonds).", [
            Widget("Groupements", "Budget, engagé et reste par groupement", "F_Groupements", "pivot", 0, 0, 7, 4, filters=ff),
            Widget("PctGroupement", "Budget consommé par groupement (%)", "F_Pct_Groupement", "bar", 7, 0, 5, 4),
            Widget("ResteGroupement", "Reste disponible par groupement (€)", "F_Reste_Groupement", "column", 0, 4, 6, 4),
            Widget("ResteRegion", "Reste disponible par région (€)", "F_Reste_Region", "bar", 6, 4, 6, 4),
            Widget("Critiques", "15 clients au budget le plus consommé", "F_Clients_Critiques", "pivot", 0, 8, 12, 6),
        ])
    fr = [(GROUPEMENT_F, "Groupement"), (MOTIF, "Motif"), (ETAPE, "Application")]
    dashboards["Rejets"] = dashboard(
        "Rejets", "PHARMA : commandes rejetées (contrôle de fonds)",
        "Commandes rejetées par le processus BPL de contrôle de fonds (applications financières simulées) : par motif, application, groupement et jour (cube PharmaControles).", [
            Widget("Motifs", "Commandes rejetées par motif", "C_Motifs", "column", 0, 0, 6, 4, filters=fr),
            Widget("Applications", "Rejets par application financière", "C_Applications", "bar", 6, 0, 6, 4),
            Widget("EvolutionRejets", "Rejets par jour, 30 derniers jours", "C_Evolution_Jour", "line", 0, 4, 8, 4),
            Widget("Decisions", "Commandes contrôlées", "C_Decisions", "pivot", 8, 4, 4, 4),
            Widget("RejetsGroupement", "Rejets par groupement", "C_Groupements", "column", 0, 8, 5, 4),
            Widget("TopRejets", "15 clients avec le plus de rejets", "C_Top_Pharmacies", "pivot", 5, 8, 7, 6),
        ])

    # ---- tableau de bord « Indicateurs » : widgets alimentés par les KPI (classes Pharma.KPI.*), sans cube ni pivot -----------------------
    K = KpiWidget
    dashboards["Indicateurs"] = dashboard(
        "Indicateurs", "PHARMA : indicateurs (KPI)",
        "Indicateurs clés DeepSee (classes Pharma.KPI.Fonds, Rejets, Stocks, Controle) : compteurs à seuils, voyants et tableaux de scores. API : POST /api/deepsee/v3/PHARMA/Data/KPIExecute.", [
            K("Conso", "Budget consommé (%)", "Controle", "speedometer", 0, 0, 4, 4, [("PctConso", "% consommé", "", 80, 95, 0, 100)], filters=[("Annee", "Année")]),
            K("TauxRejet", "Taux de rejet des commandes (%)", "Controle", "speedometer", 0, 4, 4, 4, [("TauxRejet", "Taux de rejet", "", 10, 20, 0, 50)], filters=[("Annee", "Année")]),
            K("Suspendus", "Comptes clients suspendus", "Controle", "speedometer", 0, 8, 4, 4, [("Suspendus", "Comptes suspendus", "", 1, 5, 0, 10)], filters=[("Annee", "Année")]),
            K("ScoreFonds", "Fonds par groupement", "Fonds", "scorecard", 4, 0, 5, 7, [
                ("Budget", "Budget (€)", "value", "", "", "", ""), ("Engage", "Engagé (€)", "value", "", "", "", ""),
                ("Reste", "Reste (€)", "value", "", "", "", ""), ("PctConso", "% consommé", "lamp", 80, 95, 0, 100)], filters=[("Annee", "Année"), ("Groupement", "Groupement")]),
            K("ScoreControle", "Santé du contrôle de fonds", "Controle", "scorecard", 4, 7, 5, 5, [
                ("ResteM", "Reste (M€)", "value", "", "", "", ""), ("PctAnnee", "Année écoulée (%)", "value", "", "", "", ""),
                ("Controles24h", "Contrôles 24 h", "value", "", "", "", ""), ("Rejets24h", "Rejets 24 h", "value", "", "", "", "")]),
            K("ScoreRejets", "Rejets par motif", "Rejets", "scorecard", 9, 0, 5, 6, [
                ("Rejets", "Rejets", "value", "", "", "", ""), ("MontantRejete", "Montant (€)", "value", "", "", "", ""),
                ("TauxRejet", "Taux (%)", "lamp", 10, 20, 0, 50)], filters=[("Application", "Application")]),
            K("ScoreStocks", "Stocks sous le seuil par entrepôt", "Stocks", "scorecard", 9, 6, 5, 6, [
                ("Lignes", "Références", "value", "", "", "", ""), ("SousSeuil", "Sous le seuil", "lamp", 1, 5, 0, 20), ("Boites", "Boîtes", "value", "", "", "", "")]),
        ])

    for name, xml in pivots.items():
        (OUT / f"{gd.PIVOT_DIR.replace('/', '-')}-{name}.pivot.xml").write_text(xml, encoding="utf-8")
    for name, xml in dashboards.items():
        (OUT / f"{gd.DASH_DIR}-{name}.dashboard.xml").write_text(xml, encoding="utf-8")
    print(f"{len(pivots)} pivots et {len(dashboards)} tableaux de bord écrits dans {OUT}")


if __name__ == "__main__":
    main()
