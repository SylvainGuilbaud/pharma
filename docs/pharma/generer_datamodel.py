#!/usr/bin/env python3
"""Génère les schémas du modèle de données « à la DBeaver » (diagramme entité-relation) : docs/pharma/datamodel-pharma.png et datamodel-sc.png.
Rendu : HTML/SVG puis capture par Chrome headless (comme generer_schemas_trace.py)."""
import os, subprocess, sys, html

CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
ICI = os.path.dirname(os.path.abspath(__file__))
RH, W, HEAD = 21, 270, 30
POS_P = {'Laboratoire': (40, 40), 'Produit': (40, 200), 'StockCourant': (400, 40), 'MouvementStock': (400, 250), 'LigneCommande': (400, 640), 'Entrepot': (760, 40), 'Commande': (760, 260), 'Pharmacie': (1120, 40), 'Budget': (1120, 400), 'Controle': (1120, 600)}
POS_S = {'Customer': (40, 40), 'SalesOrder': (40, 260), 'SalesShipment': (40, 560), 'Carrier': (400, 40), 'SalesOrderLine': (400, 280), 'SalesShipmentLine': (400, 600), 'Supplier': (760, 40), 'PurchaseOrder': (760, 260), 'SupplyShipment': (760, 520), 'ProductSupplier': (1120, 40), 'PurchaseOrderLine': (1120, 260), 'SupplyShipmentLine': (1120, 560), 'Location': (1480, 40), 'Product': (1480, 260), 'ProductInventory': (1480, 520), 'InventoryThreshold': (1480, 720), 'Issue': (1480, 900)}
HUBS_S = {'Location', 'Product'}

# colonne : (nom, type, drapeau)  drapeau : 'pk' clé primaire, 'fk' clé étrangère, 'nn' obligatoire, '' facultatif
def T(nom, couleur, cols, x, y, schema=''): return dict(nom=nom, couleur=couleur, cols=cols, x=x, y=y, schema=schema)

ID = ('ID', 'BIGINT', 'pk')
PHARMA = [
 T('Laboratoire', '#5b8def', [ID, ('Nom', 'VARCHAR(80)', 'nn'), ('Pays', 'VARCHAR(40)', '')], 40, 40, 'Pharma'),
 T('Produit', '#5b8def', [ID, ('CIP13', 'VARCHAR(13)', 'nn'), ('Nom', 'VARCHAR(160)', 'nn'), ('DCI', 'VARCHAR(100)', ''), ('ATC', 'VARCHAR(7)', ''), ('ATC1Libelle', 'VARCHAR(60)', ''),
   ('Forme', 'VARCHAR(40)', ''), ('Laboratoire', 'BIGINT', 'fk'), ('PrixFabricant', 'NUMERIC(18,2)', 'nn'), ('Generique', 'BIT', ''), ('Rembourse', 'BIT', ''), ('Froid', 'BIT', '')], 40, 190, 'Pharma'),
 T('Entrepot', '#5b8def', [ID, ('Code', 'VARCHAR(10)', 'nn'), ('Nom', 'VARCHAR(60)', 'nn'), ('Region', 'VARCHAR(60)', '')], 1180, 40, 'Pharma'),
 T('Pharmacie', '#5b8def', [ID, ('Nom', 'VARCHAR(80)', 'nn'), ('Ville', 'VARCHAR(60)', ''), ('Departement', 'VARCHAR(3)', ''), ('Region', 'VARCHAR(60)', ''), ('Groupement', 'VARCHAR(40)', ''),
   ('Entrepot', 'BIGINT', 'fk'), ('Poids', 'NUMERIC(18,2)', ''), ('RemiseNegociee', 'NUMERIC(18,1)', '')], 760, 40, 'Pharma'),
 T('Commande', '#e8913a', [ID, ('Pharmacie', 'BIGINT', 'fk'), ('Entrepot', 'BIGINT', 'fk'), ('DateHeure', 'TIMESTAMP', 'nn'), ('Canal', 'VARCHAR(20)', ''), ('Session', 'INTEGER', ''), ('Statut', 'VARCHAR', ''), ('MajStatut', 'TIMESTAMP', '')], 400, 40, 'Pharma'),
 T('LigneCommande', '#e8913a', [ID, ('Commande', 'BIGINT', 'fk'), ('Produit', 'BIGINT', 'fk'), ('DateCommande', 'DATE', 'nn'), ('Quantite', 'INTEGER', 'nn'), ('PrixUnitaire', 'NUMERIC(18,2)', ''), ('Remise', 'NUMERIC(18,1)', ''), ('MontantHT', 'NUMERIC(18,2)', '')], 400, 290, 'Pharma'),
 T('StockCourant', '#2e9e6b', [ID, ('Produit', 'BIGINT', 'fk'), ('Entrepot', 'BIGINT', 'fk'), ('Quantite', 'INTEGER', ''), ('Seuil', 'INTEGER', ''), ('Cible', 'INTEGER', '')], 760, 330, 'Pharma'),
 T('MouvementStock', '#2e9e6b', [ID, ('Produit', 'BIGINT', 'fk'), ('Entrepot', 'BIGINT', 'fk'), ('DateHeure', 'TIMESTAMP', 'nn'), ('DateMvt', 'DATE', 'nn'), ('Type', 'VARCHAR', 'nn'), ('Quantite', 'INTEGER', 'nn'),
   ('QteEntree', 'INTEGER', ''), ('QteSortie', 'INTEGER', ''), ('Valeur', 'NUMERIC(18,2)', ''), ('Lot', 'VARCHAR(20)', ''), ('Peremption', 'DATE', ''), ('Session', 'INTEGER', '')], 1180, 290, 'Pharma'),
 T('Budget', '#c51b8a', [ID, ('Pharmacie', 'BIGINT', 'fk'), ('Annee', 'INTEGER', 'nn'), ('BudgetAnnuel', 'NUMERIC(18,2)', 'nn'), ('Engage', 'NUMERIC(18,2)', ''), ('PlafondCommande', 'NUMERIC(18,2)', ''), ('StatutCompte', 'VARCHAR', '')], 40, 560, 'Pharma_Fin'),
 T('Controle', '#c51b8a', [ID, ('Pharmacie', 'BIGINT', 'fk'), ('DateHeure', 'TIMESTAMP', 'nn'), ('Annee', 'INTEGER', ''), ('Canal', 'VARCHAR(20)', ''), ('Montant', 'NUMERIC(18,2)', ''), ('Decision', 'VARCHAR', ''), ('Rejet', 'INTEGER', ''),
   ('MontantRejete', 'NUMERIC(18,2)', ''), ('Motif', 'VARCHAR(30)', ''), ('MotifLibelle', 'VARCHAR(120)', ''), ('Etape', 'VARCHAR(40)', ''), ('Reste', 'NUMERIC(18,2)', ''), ('Session', 'INTEGER', '')], 400, 560, 'Pharma_Fin'),
]
PHARMA_FK = [('Produit', 'Laboratoire', 'Laboratoire'), ('Pharmacie', 'Entrepot', 'Entrepot'), ('Commande', 'Pharmacie', 'Pharmacie'), ('Commande', 'Entrepot', 'Entrepot'),
 ('LigneCommande', 'Commande', 'Commande'), ('LigneCommande', 'Produit', 'Produit'), ('StockCourant', 'Produit', 'Produit'), ('StockCourant', 'Entrepot', 'Entrepot'),
 ('MouvementStock', 'Produit', 'Produit'), ('MouvementStock', 'Entrepot', 'Entrepot'), ('Budget', 'Pharmacie', 'Pharmacie'), ('Controle', 'Pharmacie', 'Pharmacie')]
PHARMA_LEG = [('#5b8def', 'Référentiels'), ('#e8913a', 'Commandes'), ('#2e9e6b', 'Stocks'), ('#c51b8a', 'Contrôle de fonds')]

U = ('uid', 'VARCHAR', 'pk')
SC = [
 T('Location', '#5b8def', [U, ('name', 'VARCHAR', ''), ('type', 'VARCHAR', ''), ('city', 'VARCHAR', ''), ('region', 'VARCHAR', ''), ('country', 'VARCHAR', ''), ('status', 'VARCHAR', '')], 1240, 40, 'SC_Data'),
 T('Customer', '#5b8def', [U, ('name', 'VARCHAR', ''), ('type', 'VARCHAR', ''), ('status', 'VARCHAR', ''), ('primaryLocationId', 'VARCHAR', 'fk'), ('shipToLocationId', 'VARCHAR', 'fk')], 40, 40, 'SC_Data'),
 T('Supplier', '#5b8def', [U, ('name', 'VARCHAR', ''), ('type', 'VARCHAR', ''), ('primaryLocationId', 'VARCHAR', 'fk')], 40, 960, 'SC_Data'),
 T('Carrier', '#5b8def', [U, ('name', 'VARCHAR', ''), ('type', 'VARCHAR', ''), ('scac', 'VARCHAR', '')], 640, 960, 'SC_Data'),
 T('Product', '#5b8def', [U, ('name', 'VARCHAR', ''), ('productNumber', 'VARCHAR', ''), ('productClass', 'VARCHAR', ''), ('productCategory', 'VARCHAR', ''), ('productFamily', 'VARCHAR', ''), ('productBrand', 'VARCHAR', ''), ('standardCost', 'NUMERIC', '')], 640, 40, 'SC_Data'),
 T('ProductSupplier', '#5b8def', [U, ('productId', 'VARCHAR', 'fk'), ('supplierId', 'VARCHAR', 'fk'), ('unitPrice', 'NUMERIC', ''), ('leadTime', 'NUMERIC', '')], 340, 960, 'SC_Data'),
 T('SalesOrder', '#e8913a', [U, ('customerId', 'VARCHAR', 'fk'), ('shipToLocationId', 'VARCHAR', 'fk'), ('orderStatus', 'VARCHAR', ''), ('orderPlacedDate', 'DATETIME', ''), ('committedDeliveryDate', 'DATETIME', ''), ('orderValue', 'NUMERIC', ''), ('salesRegion', 'VARCHAR', '')], 40, 300, 'SC_Data'),
 T('SalesOrderLine', '#e8913a', [U, ('salesOrderId', 'VARCHAR', 'fk'), ('productId', 'VARCHAR', 'fk'), ('lineNumber', 'VARCHAR', ''), ('quantity', 'NUMERIC', ''), ('value', 'NUMERIC', ''), ('status', 'VARCHAR', '')], 340, 300, 'SC_Data'),
 T('SalesShipment', '#e8913a', [U, ('customerId', 'VARCHAR', 'fk'), ('carrierId', 'VARCHAR', 'fk'), ('originLocationId', 'VARCHAR', 'fk'), ('destinationLocationId', 'VARCHAR', 'fk'), ('purchaseOrder', 'VARCHAR', 'fk'), ('status', 'VARCHAR', ''), ('actualShipDate', 'DATETIME', ''), ('committedTimeOfArrival', 'DATETIME', ''), ('actualTimeOfArrival', 'DATETIME', '')], 40, 560, 'SC_Data'),
 T('SalesShipmentLine', '#e8913a', [U, ('salesShipmentId', 'VARCHAR', 'fk'), ('salesOrderLineId', 'VARCHAR', 'fk'), ('productId', 'VARCHAR', 'fk'), ('quantityShipped', 'NUMERIC', '')], 340, 600, 'SC_Data'),
 T('ProductInventory', '#2e9e6b', [U, ('siteLocationId', 'VARCHAR', 'fk'), ('productId', 'VARCHAR', 'fk'), ('quantity', 'NUMERIC', ''), ('inventoryValue', 'NUMERIC', ''), ('status', 'VARCHAR', '')], 940, 300, 'SC_Data'),
 T('InventoryThreshold', '#2e9e6b', [U, ('siteLocationId', 'VARCHAR', 'fk'), ('productId', 'VARCHAR', 'fk'), ('quantityLowerThreshold', 'NUMERIC', ''), ('quantityUpperThreshold', 'NUMERIC', '')], 940, 520, 'SC_Data'),
 T('PurchaseOrder', '#8a63d2', [U, ('supplierId', 'VARCHAR', 'fk'), ('shipToLocationId', 'VARCHAR', 'fk'), ('orderStatus', 'VARCHAR', ''), ('orderValue', 'NUMERIC', '')], 640, 620, 'SC_Data'),
 T('PurchaseOrderLine', '#8a63d2', [U, ('purchaseOrderId', 'VARCHAR', 'fk'), ('productId', 'VARCHAR', 'fk'), ('quantity', 'NUMERIC', '')], 940, 740, 'SC_Data'),
 T('SupplyShipment', '#8a63d2', [U, ('supplierId', 'VARCHAR', 'fk'), ('carrierId', 'VARCHAR', 'fk'), ('originLocationId', 'VARCHAR', 'fk'), ('destinationLocationId', 'VARCHAR', 'fk'), ('purchaseOrder', 'VARCHAR', 'fk'), ('status', 'VARCHAR', ''), ('actualTimeOfArrival', 'DATETIME', '')], 1240, 560, 'SC_Data'),
 T('SupplyShipmentLine', '#8a63d2', [U, ('supplyShipmentId', 'VARCHAR', 'fk'), ('purchaseOrderLineId', 'VARCHAR', 'fk'), ('productId', 'VARCHAR', 'fk'), ('quantityShipped', 'NUMERIC', '')], 1240, 880, 'SC_Data'),
 T('Issue', '#d9434f', [U, ('description', 'VARCHAR', ''), ('issueCategory', 'VARCHAR', ''), ('processName', 'VARCHAR', ''), ('impactedObjectId', 'VARCHAR', 'fk'), ('severity', 'INTEGER', ''), ('status', 'VARCHAR', '')], 1240, 300, 'SC_Data'),
]
SC_FK = [('Customer', 'primaryLocationId', 'Location'), ('Customer', 'shipToLocationId', 'Location'), ('Supplier', 'primaryLocationId', 'Location'),
 ('ProductSupplier', 'productId', 'Product'), ('ProductSupplier', 'supplierId', 'Supplier'),
 ('SalesOrder', 'customerId', 'Customer'), ('SalesOrder', 'shipToLocationId', 'Location'), ('SalesOrderLine', 'salesOrderId', 'SalesOrder'), ('SalesOrderLine', 'productId', 'Product'),
 ('SalesShipment', 'customerId', 'Customer'), ('SalesShipment', 'carrierId', 'Carrier'), ('SalesShipment', 'originLocationId', 'Location'), ('SalesShipment', 'purchaseOrder', 'SalesOrder'),
 ('SalesShipmentLine', 'salesShipmentId', 'SalesShipment'), ('SalesShipmentLine', 'salesOrderLineId', 'SalesOrderLine'), ('SalesShipmentLine', 'productId', 'Product'),
 ('ProductInventory', 'siteLocationId', 'Location'), ('ProductInventory', 'productId', 'Product'), ('InventoryThreshold', 'siteLocationId', 'Location'), ('InventoryThreshold', 'productId', 'Product'),
 ('PurchaseOrder', 'supplierId', 'Supplier'), ('PurchaseOrder', 'shipToLocationId', 'Location'), ('PurchaseOrderLine', 'purchaseOrderId', 'PurchaseOrder'), ('PurchaseOrderLine', 'productId', 'Product'),
 ('SupplyShipment', 'supplierId', 'Supplier'), ('SupplyShipment', 'carrierId', 'Carrier'), ('SupplyShipment', 'destinationLocationId', 'Location'), ('SupplyShipment', 'purchaseOrder', 'PurchaseOrder'),
 ('SupplyShipmentLine', 'supplyShipmentId', 'SupplyShipment'), ('SupplyShipmentLine', 'purchaseOrderLineId', 'PurchaseOrderLine'), ('SupplyShipmentLine', 'productId', 'Product'),
 ]
SC_LEG = [('#5b8def', 'Référentiels'), ('#e8913a', 'Ventes'), ('#2e9e6b', 'Stocks'), ('#8a63d2', 'Approvisionnements'), ('#d9434f', 'Incidents')]


for _t in PHARMA: _t['x'], _t['y'] = POS_P[_t['nom']]
for _t in SC: _t['x'], _t['y'] = POS_S[_t['nom']]
SC_FK_DESSIN = [f for f in SC_FK if f[2] not in HUBS_S]   # arêtes vers les tables « pivot » (Location, Product) : indiquées dans la colonne, non tracées

def hauteur(t): return HEAD + RH * len(t['cols']) + 6

def rendu(tables, fks, legende, titre, sous_titre, largeur, hauteur_page, dessin=None):
    par = {t['nom']: t for t in tables}
    def ancre(t, i, cote):
        y = t['y'] + HEAD + RH * i + RH / 2
        return (t['x'] + (W if cote == 'd' else 0), y)
    aretes = []
    for src, col, dst in (dessin if dessin is not None else fks):
        a, b = par[src], par[dst]
        i = [c[0] for c in a['cols']].index(col)
        if b['x'] == a['x']: cote_a = cote_b = 'd'
        elif b['x'] > a['x']: cote_a, cote_b = 'd', 'g'
        else: cote_a, cote_b = 'g', 'd'
        p1 = ancre(a, i, cote_a); p2 = (b['x'] + (W if cote_b == 'd' else 0), b['y'] + HEAD / 2)
        sens1 = 1 if cote_a == 'd' else -1; sens2 = 1 if cote_b == 'd' else -1
        dx = 70 if b['x'] == a['x'] else max(60, abs(p2[0] - p1[0]) / 2)
        c1 = (p1[0] + sens1 * dx, p1[1]); c2 = (p2[0] + sens2 * dx, p2[1])
        aretes.append((p1, p2, c1, c2, sens1, sens2, a['couleur']))
    hauteur_page = max(t['y'] + hauteur(t) for t in tables) + 90
    largeur = max(t['x'] for t in tables) + W + 110
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{largeur}" height="{hauteur_page}" font-family="Helvetica Neue,Arial,sans-serif">',
         '<defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#e8ebf1" stroke-width="1"/></pattern></defs>',
         f'<rect width="{largeur}" height="{hauteur_page}" fill="#fbfcfe"/><rect width="{largeur}" height="{hauteur_page}" fill="url(#g)"/>',
         f'<text x="40" y="26" font-size="22" font-weight="700" fill="#0b2545">{html.escape(titre)}</text>']
    # arêtes sous les tables
    for p1, p2, c1, c2, s1, s2, col in aretes:
        s.append(f'<path d="M{p1[0]},{p1[1]} C{c1[0]},{c1[1]} {c2[0]},{c2[1]} {p2[0]},{p2[1]}" fill="none" stroke="#7a889e" stroke-width="1.4"/>')
        # pied de corbeau (côté « plusieurs ») et barre (côté « un »)
        x, y = p1; d = s1
        s.append(f'<path d="M{x},{y} L{x+d*12},{y-6} M{x},{y} L{x+d*12},{y+6} M{x+d*12},{y-7} L{x+d*12},{y+7}" stroke="#7a889e" stroke-width="1.4" fill="none"/>' if False else
                 f'<path d="M{x+d*12},{y-6} L{x},{y} L{x+d*12},{y+6}" stroke="#4b5870" stroke-width="1.6" fill="none"/><circle cx="{x}" cy="{y}" r="3" fill="#4b5870"/>')
        x, y = p2; d = s2
        s.append(f'<path d="M{x+d*10},{y-7} L{x+d*10},{y+7} M{x+d*15},{y-7} L{x+d*15},{y+7}" stroke="#4b5870" stroke-width="1.6" fill="none"/>')
    for t in tables:
        h = hauteur(t); x, y = t['x'], t['y']
        s.append(f'<g><rect x="{x+3}" y="{y+4}" width="{W}" height="{h}" rx="6" fill="#0b2545" opacity=".10"/>'
                 f'<rect x="{x}" y="{y}" width="{W}" height="{h}" rx="6" fill="#fff" stroke="{t["couleur"]}" stroke-width="1.6"/>'
                 f'<path d="M{x},{y+HEAD} V{y+6} Q{x},{y} {x+6},{y} H{x+W-6} Q{x+W},{y} {x+W},{y+6} V{y+HEAD} Z" fill="{t["couleur"]}"/>'
                 f'<text x="{x+30}" y="{y+20}" font-size="14" font-weight="700" fill="#fff">{html.escape(t["nom"])}</text>'
                 f'<text x="{x+W-8}" y="{y+19}" font-size="10" text-anchor="end" fill="#fff" opacity=".85">{html.escape(t["schema"])}</text>'
                 f'<rect x="{x+8}" y="{y+8}" width="14" height="14" rx="2" fill="none" stroke="#fff" stroke-width="1.4"/><path d="M{x+8},{y+13} H{x+22} M{x+14},{y+8} V{y+22}" stroke="#fff" stroke-width="1.1"/>')
        for i, (n, ty, fl) in enumerate(t['cols']):
            yy = y + HEAD + RH * i
            if i % 2: s.append(f'<rect x="{x+1}" y="{yy}" width="{W-2}" height="{RH}" fill="#f5f7fb"/>')
            if fl == 'pk': ico = f'<circle cx="{x+14}" cy="{yy+RH/2}" r="4.5" fill="#f2b705" stroke="#b58500"/><path d="M{x+18},{yy+RH/2} H{x+25} M{x+22},{yy+RH/2} v3" stroke="#b58500" stroke-width="1.5"/>'
            elif fl == 'fk': ico = f'<circle cx="{x+14}" cy="{yy+RH/2}" r="4.5" fill="#9fb4d6" stroke="#5b79a8"/><path d="M{x+18},{yy+RH/2} H{x+25}" stroke="#5b79a8" stroke-width="1.5"/>'
            else: ico = f'<rect x="{x+10}" y="{yy+RH/2-3}" width="7" height="7" rx="1" fill="{"#4b5870" if fl=="nn" else "#fff"}" stroke="#8793a6"/>'
            gras = ' font-weight="700"' if fl == 'pk' else ''
            cible = next((d for (sr, c, d) in fks if sr == t['nom'] and c == n), None)
            ty_txt = f'→ {cible}' if cible else ty + (' ·NN' if fl == 'nn' else '')
            s.append(ico + f'<text x="{x+32}" y="{yy+15}" font-size="12" fill="#0b2545"{gras}>{html.escape(n)}</text>'
                     f'<text x="{x+W-8}" y="{yy+15}" font-size="10.5" text-anchor="end" fill="{"#2f5fb3" if cible else "#6b7a90"}"{" font-weight=\"600\"" if cible else ""}>{html.escape(ty_txt)}</text>')
        s.append('</g>')
    # légende
    lx = 40; ly = hauteur_page - 34
    s.append(f'<text x="{lx}" y="{ly-14}" font-size="12" fill="#5b6b82">{html.escape(sous_titre)}</text>')
    for c, l in legende:
        s.append(f'<rect x="{lx}" y="{ly-6}" width="14" height="14" rx="3" fill="{c}"/><text x="{lx+20}" y="{ly+6}" font-size="12" fill="#0b2545">{html.escape(l)}</text>'); lx += 40 + 8 * len(l)
    s.append(f'<circle cx="{lx+10}" cy="{ly+1}" r="4.5" fill="#f2b705" stroke="#b58500"/><text x="{lx+22}" y="{ly+6}" font-size="12" fill="#0b2545">clé primaire</text>')
    lx += 110
    s.append(f'<circle cx="{lx+10}" cy="{ly+1}" r="4.5" fill="#9fb4d6" stroke="#5b79a8"/><text x="{lx+22}" y="{ly+6}" font-size="12" fill="#0b2545">clé étrangère</text>')
    lx += 110
    s.append(f'<path d="M{lx+12},{ly-5} L{lx},{ly+1} L{lx+12},{ly+7}" stroke="#4b5870" stroke-width="1.6" fill="none"/><text x="{lx+20}" y="{ly+6}" font-size="12" fill="#0b2545">plusieurs</text>')
    lx += 90
    s.append(f'<path d="M{lx+6},{ly-5} V{ly+7} M{lx+11},{ly-5} V{ly+7}" stroke="#4b5870" stroke-width="1.6"/><text x="{lx+20}" y="{ly+6}" font-size="12" fill="#0b2545">un</text>')
    s.append('</svg>')
    return '\n'.join(s), largeur, hauteur_page


def png(res, sortie, w=None, h=None):
    svg, w, h = res
    page = os.path.join('/tmp/dm', os.path.basename(sortie) + '.html'); os.makedirs('/tmp/dm', exist_ok=True)
    open(page, 'w').write(f'<html><body style="margin:0">{svg}</body></html>')
    open(sortie.replace('.png', '.svg'), 'w').write(svg)
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', f'--window-size={w},{h}', '--force-device-scale-factor=1.5', f'--screenshot={sortie}', 'file://' + page],
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=90)   # Chrome peut sortir en code 2 même si le PNG est écrit
    assert os.path.getsize(sortie) > 5000, sortie
    pub = os.path.join(ICI, '..', '..', 'pharma-ui', 'public', 'datamodel'); os.makedirs(pub, exist_ok=True)   # servi par le portail (lien « Modèle de données »)
    for ext in ('png', 'svg'):
        open(os.path.join(pub, os.path.basename(sortie).replace('.png', '.' + ext)), 'wb').write(open(sortie.replace('.png', '.' + ext), 'rb').read())

if __name__ == '__main__':
    png(rendu(PHARMA, PHARMA_FK, PHARMA_LEG, 'Modèle de données PHARMA — schémas Pharma et Pharma_Fin (namespace PHARMA)', 'Tables persistantes de la démonstration (source de vérité)', 1500, 900), os.path.join(ICI, 'datamodel-pharma.png'))
    png(rendu(SC, SC_FK, SC_LEG, 'Modèle de données Supply Chain Orchestrator — schéma SC_Data (namespace SC), tables alimentées par Pharma.SC.Projection', 'Colonnes principales (33 tables dans le modèle complet). Clés étrangères = uid ; les liens vers Location et Product ne sont pas tracés (→ indiqué dans la colonne)', 1560, 1150, SC_FK_DESSIN), os.path.join(ICI, 'datamodel-sc.png'))
    print('OK')
