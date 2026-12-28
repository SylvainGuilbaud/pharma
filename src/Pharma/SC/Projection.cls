/// Projection des données de la démonstration PHARMA (<package>Pharma</package>, source de vérité) vers le modèle de données de
/// Supply Chain Orchestrator (tables <b>SC_Data.*</b>, namespace <b>SC</b>) : clients, sites, produits, fournisseurs, commandes clients et lignes,
/// expéditions, stocks, seuils, réceptions fournisseurs (commandes d'achat + expéditions d'approvisionnement) et incidents (rejets du contrôle des fonds, ruptures).
/// Les cubes SC (SalesOrderCube, SalesOrderLineCube, SalesShipmentCube, SupplyShipmentCube, ProductInventoryCube, IssueCube) sont mis à jour fait par fait.
///
/// La classe est compilée dans les deux namespaces : <method>Sync</method> lit PHARMA (étape « Stage », file ^||Q en mémoire du processus) puis bascule
/// dans SC pour écrire (<method>Ecrire</method>). Les marques de reprise (^Pharma.SC("hwm")) sont dans PHARMA : la projection est incrémentale.
Class Pharma.SC.Projection
{

/// Historique projeté à la première synchronisation (jours) ; ensuite seules les nouveautés et les changements de statut sont projetés.
Parameter HORIZON = 60;

Parameter DEVISE = "EUR";

Parameter TRANSPORTEUR = "CAR-PHARMA";

/// Délai minimal entre deux synchronisations déclenchées par la simulation (secondes).
Parameter INTERVALLE = 15;

/// Appelé par la simulation (<class>Pharma.Sim.Control</class>) : au plus une synchronisation toutes les INTERVALLE secondes. Ne lève jamais d'erreur.
ClassMethod Declencher()
{
	Try {
		If '$DATA(^Pharma.SC("hwm","cmd")) Quit   // première synchronisation : faite par le démarrage (scripts/bootstrap-pharma.sh)
		Set tNow=$PIECE($ZTIMESTAMP,",",1)*86400+$PIECE($ZTIMESTAMP,",",2)
		If (tNow-$GET(^Pharma.SC("dernier"),0))<..#INTERVALLE Quit
		Set ^Pharma.SC("dernier")=tNow
		Do ..Sync()
	} Catch ex {
		Set ^Pharma.SC("erreur")=$ZDATETIME($NOW(),3,1,0)_" "_ex.DisplayString()
	}
}

/// Synchronise PHARMA -> SC.Data.*. pForce=1 : redéfinit aussi les dimensions et le stock. Retourne un résumé.
ClassMethod Sync(pForce As %Boolean = 0) As %String
{
	Set tNs=$NAMESPACE, tRes=""
	Lock +^Pharma.SC("verrou"):0
	If '$TEST Quit "synchronisation déjà en cours"
	Try {
		Set tDeb=$ZHOROLOG
		Set $NAMESPACE="PHARMA"
		Kill ^||Q,^||H,^||R
		Set ^||Q=0
		Set tPremier='$DATA(^Pharma.SC("hwm","cmd"))
		Set ^||H("debut")=..Plus($ZDATETIME($NOW(),3,1,0),-10)
		Do ..StageDimensions(pForce||tPremier)
		Do ..StageCommandes(tPremier)
		Do ..StageInventaire(pForce||tPremier)
		Do ..StageReceptions(tPremier)
		Do ..StageIncidents(tPremier)
		Set tN=^||Q
		Set $NAMESPACE="SC"
		Do ..Ecrire(tPremier||(tN>400))
		Set $NAMESPACE="PHARMA"
		For tK="cmd","rec","fin" { If $DATA(^||H(tK)) Set ^Pharma.SC("hwm",tK)=^||H(tK) }
		Set ^Pharma.SC("hwm","maj")=^||H("debut")
		If $DATA(^||H("sig")) Set ^Pharma.SC("sig")=^||H("sig")
		If $DATA(^||H("stock")) Set ^Pharma.SC("stock")=^||H("stock")
		If $DATA(^||H("inv")) Merge ^Pharma.SC("inv")=^||H("inv")
		If $DATA(^||H("rupture")) Merge ^Pharma.SC("rupture")=^||H("rupture")
		Kill ^Pharma.SC("erreur")
		Set ^Pharma.SC("derniere")=$ZDATETIME($NOW(),3,1,0)
		Set ^Pharma.SC("dernierResume")=tN_" objets, "_+$GET(^||R("err"),0)_" erreurs"
		If $DATA(^||R("msg")) Set ^Pharma.SC("erreur")=^||R("msg")
		Set tRes=tN_" objets projetés, "_+$GET(^||R("err"),0)_" erreur(s), "_$FNUMBER($ZHOROLOG-tDeb,"",2)_" s"
	} Catch ex {
		Set $NAMESPACE=tNs
		Set tRes="ERREUR "_ex.DisplayString()
		Set ^Pharma.SC("erreur")=tRes
	}
	Set $NAMESPACE=tNs
	Kill ^||Q,^||H,^||R
	Lock -^Pharma.SC("verrou")
	Quit tRes
}

// ================== Écriture dans SC (namespace SC) ==================

/// Écrit la file ^||Q dans les classes SC.Data.* (insertion ou mise à jour par uid) et met à jour les cubes (fait par fait, ou reconstruction en masse).
ClassMethod Ecrire(pMasse As %Boolean = 0)
{
	Set tErr=0
	For i=1:1:^||Q {
		Set tL=^||Q(i), tCls=$LIST(tL,1), tUid=$LIST(tL,2), tCube=$LIST(tL,3), tP=$LIST(tL,4)
		Try {
			Set tObj=$CLASSMETHOD(tCls,"uidIndexOpen",tUid)
			If '$ISOBJECT(tObj) {
				Set tObj=$CLASSMETHOD(tCls,"%New")
				Set $PROPERTY(tObj,"uid")=tUid
			}
			For j=1:2:$LISTLENGTH(tP) { Set $PROPERTY(tObj,$LIST(tP,j))=$LIST(tP,j+1) }
			Set tSC=tObj.%Save()
			If $$$ISERR(tSC) {
				Set tErr=tErr+1
				If tErr<=5 Set ^||R("msg")=tUid_" : "_$SYSTEM.Status.GetErrorText(tSC)
			} ElseIf tCube'="" {
				Set ^||R("cubes",tCube)=1
				If 'pMasse Do ##class(%DeepSee.Utils).%ProcessFact(tCube,tObj.%Id())
			}
		} Catch ex {
			Set tErr=tErr+1
			If tErr<=5 Set ^||R("msg")=tUid_" : "_ex.DisplayString()
		}
	}
	Set ^||R("err")=tErr
	Set tCube=""
	For {
		Set tCube=$ORDER(^||R("cubes",tCube)) Quit:tCube=""
		If pMasse Do ##class(%DeepSee.Utils).%BuildCube(tCube,0,0)
		Kill ^DeepSee.Cache.Results($ZCONVERT(tCube,"U")),^DeepSee.Cache.Axis($ZCONVERT(tCube,"U")),^DeepSee.Cache.Cells($ZCONVERT(tCube,"U"))
	}
}

// ================== Lecture dans PHARMA (étapes « Stage ») ==================

/// Ajoute un objet à écrire : classe SC, uid, cube à mettre à jour (ou ""), puis couples nom de propriété / valeur.
ClassMethod Q(pCls As %String, pUid As %String, pCube As %String, pP...)
{
	Set tP=""
	For i=1:1:pP { Set tP=tP_$LISTBUILD(pP(i)) }
	Set ^||Q=^||Q+1
	Set ^||Q(^||Q)=$LISTBUILD(pCls,pUid,pCube,tP)
}

/// Clients, sites, produits, fournisseurs, transporteur : reprojetés seulement si le nombre d'éléments a changé (ou en forçant).
ClassMethod StageDimensions(pForce As %Boolean)
{
	Set tSig=""
	For tT="Pharmacie","Entrepot","Produit","Laboratoire" {
		Set tRS=##class(%SQL.Statement).%ExecDirect(,"SELECT COUNT(*) FROM Pharma."_tT)
		Do tRS.%Next() Set tSig=tSig_tRS.%GetData(1)_"/"
	}
	If 'pForce,tSig=$GET(^Pharma.SC("sig")) Quit
	Set ^||H("sig")=tSig
	Set tEur=..#DEVISE
	Do ..Q("SC.Data.Carrier",..#TRANSPORTEUR,"","name","Transporteur pharmaceutique","type","Road","status","Active","scac","PHRM")
	// Entrepôts
	Set tRS=##class(%SQL.Statement).%ExecDirect(,"SELECT ID, Code, Nom, Region FROM Pharma.Entrepot")
	While tRS.%Next() {
		Do ..Q("SC.Data.Location","LOC-WH-"_tRS.ID,"","name",tRS.Nom,"type","Distribution Center","status","Active","city",tRS.Nom,"region",tRS.Region,"country","France","countryIso2","FR","countryIso3","FRA","currencyIso3",tEur)
	}
	// Pharmacies : client + site de livraison
	Set tRS=##class(%SQL.Statement).%ExecDirect(,"SELECT ID, Nom, Ville, Departement, Region FROM Pharma.Pharmacie")
	While tRS.%Next() {
		Do ..Q("SC.Data.Location","LOC-PH-"_tRS.ID,"","name",tRS.Nom,"type","Customer Site","status","Active","city",tRS.Ville,"stateProvince",tRS.Departement,"region",tRS.Region,"country","France","countryIso2","FR","countryIso3","FRA","currencyIso3",tEur)
		Do ..Q("SC.Data.Customer","PH-"_tRS.ID,"","name",tRS.Nom,"type","Pharmacy","status","Active","primaryLocationId","LOC-PH-"_tRS.ID,"shipToLocationId","LOC-PH-"_tRS.ID,"dataSource","PHARMA","sourceId",tRS.ID)
	}
	// Laboratoires : fournisseur + site
	Set tRS=##class(%SQL.Statement).%ExecDirect(,"SELECT ID, Nom, Pays FROM Pharma.Laboratoire")
	While tRS.%Next() {
		Do ..Q("SC.Data.Location","LOC-SUP-"_tRS.ID,"","name",tRS.Nom,"type","Supplier Site","status","Active","country",tRS.Pays,"currencyIso3",tEur)
		Do ..Q("SC.Data.Supplier","SUP-"_tRS.ID,"","name",tRS.Nom,"type","Manufacturer","status","Active","primaryLocationId","LOC-SUP-"_tRS.ID,"dataSource","PHARMA","sourceId",tRS.ID)
	}
	// Produits + fournisseur du produit
	Set tRS=##class(%SQL.Statement).%ExecDirect(,"SELECT p.ID, p.CIP13, p.Nom, p.DCI, p.ATC, p.ATC1Libelle, p.Forme, p.Laboratoire, l.Nom LabNom, p.PrixFabricant, p.Froid FROM Pharma.Produit p JOIN Pharma.Laboratoire l ON p.Laboratoire=l.ID")
	While tRS.%Next() {
		Do ..Q("SC.Data.Product","PRD-"_tRS.ID,"","name",tRS.Nom,"productNumber",tRS.CIP13,"gtin",tRS.CIP13,"sourceProductId",tRS.ID,"dataSource","PHARMA","productClass",tRS.ATC1Libelle,"productCategory",$EXTRACT(tRS.ATC,1,3),"productFamily",tRS.Forme,"productBrand",tRS.LabNom,"productSegment",$SELECT(tRS.Froid:"Chaîne du froid",1:"Température ambiante"),"description",tRS.DCI,"type","Finished Good","status","Active","defaultUom","BOX","standardCost",tRS.PrixFabricant,"costCurrency",tEur,"defaultLeadTime",5,"leadTimeUom","days")
		Do ..Q("SC.Data.ProductSupplier","PS-"_tRS.ID,"","productId","PRD-"_tRS.ID,"supplierId","SUP-"_tRS.Laboratoire,"supplierType","Primary","hasContract",1,"unitPrice",tRS.PrixFabricant,"currency",tEur,"unitOfMeasure","BOX","supplierStatus","Active","leadTime",5,"leadTimeUnit","days")
	}
}

/// Commandes (nouvelles ou dont le statut a changé) : commande + lignes, et expédition + lignes d'expédition dès l'état « Expédiée ».
ClassMethod StageCommandes(pPremier As %Boolean)
{
	Set tEur=..#DEVISE, tMax=+$GET(^Pharma.SC("hwm","cmd"))
	Set tSel="SELECT c.ID, c.Pharmacie, c.Entrepot, c.DateHeure, c.Session, c.Statut, c.MajStatut, p.Region FROM Pharma.Commande c JOIN Pharma.Pharmacie p ON c.Pharmacie=p.ID WHERE "
	If pPremier||(tMax=0) { Set tRS=##class(%SQL.Statement).%ExecDirect(,tSel_"c.DateHeure >= ?",..Coupure()) }
	Else { Set tRS=##class(%SQL.Statement).%ExecDirect(,tSel_"c.ID > ? OR c.MajStatut >= ?",tMax,$GET(^Pharma.SC("hwm","maj"))) }
	While tRS.%Next() {
		Set tId=tRS.ID, tMax=$SELECT(tId>tMax:tId,1:tMax)
		Set tPlace=..Ts(tRS.DateHeure), tCode=$EXTRACT(tRS.Statut,1)
		Set tSt=$CASE(tCode,"P":"Processing","E":"Shipped","L":"Closed",:"Open")
		Set tLigSt=$CASE(tCode,"P":"Processing","E":"Shipped","L":"Delivered",:"Open")
		Set tPh="PH-"_tRS.Pharmacie, tLoc="LOC-PH-"_tRS.Pharmacie, tWh="LOC-WH-"_tRS.Entrepot
		Set tLive=(+tRS.Session>0)
		Set tReqLiv=..Plus(tPlace,48*3600), tReqExp=..Plus(tPlace,12*3600)
		// dates réelles d'expédition et de livraison
		Set tExp="", tArr=""
		If tLive {
			If tCode="E" Set tExp=..Ts(tRS.MajStatut)
			If tCode="L" Set tArr=..Ts(tRS.MajStatut), tExp=..Plus(tArr,-60)
		} Else {
			If (tCode="E")||(tCode="L") Set tExp=..Plus(tPlace,(6+(tId#6))*3600)
			If tCode="L" Set tArr=..Plus(tPlace,(20+((tId#10)*3)+$SELECT(tId#13=0:15,1:0))*3600)
		}
		// lignes
		Set tTot=0, tQte=0, tLn=0
		Set tRL=##class(%SQL.Statement).%ExecDirect(,"SELECT ID, Produit, Quantite, MontantHT FROM Pharma.LigneCommande WHERE Commande = ?",tId)
		Kill tLig
		While tRL.%Next() {
			Set tLn=tLn+1, tLig(tLn)=$LISTBUILD(tRL.ID,tRL.Produit,tRL.Quantite,tRL.MontantHT)
			Set tTot=tTot+tRL.MontantHT, tQte=tQte+tRL.Quantite
		}
		Do ..Q("SC.Data.SalesOrder","SO-"_tId,"SalesOrderCube","customerId",tPh,"orderStatus",tSt,"orderPlacedDate",tPlace,"requestedShipDate",tReqExp,"requestedDeliveryDate",tReqLiv,"committedShipDate",tReqExp,"committedDeliveryDate",tReqLiv,"orderValue",tTot,"orderCurrency",tEur,"salesRegion",tRS.Region,"salesOrganization","PHARMA","dataSource","PHARMA","sourceOrderId",tId,"shipToLocationId",tLoc)
		For i=1:1:tLn {
			Set tLg=tLig(i)
			Do ..Q("SC.Data.SalesOrderLine","SOL-"_$LIST(tLg,1),"SalesOrderLineCube","salesOrderId","SO-"_tId,"lineNumber",i,"productId","PRD-"_$LIST(tLg,2),"quantity",$LIST(tLg,3),"unitOfMeasure","BOX","value",$LIST(tLg,4),"valueCurrency",tEur,"status",tLigSt,"type","Standard","requestedShipDate",tReqExp,"requestedDeliveryDate",tReqLiv,"shipToLocationId",tLoc)
		}
		If tExp="" Continue
		Do ..Q("SC.Data.SalesShipment","SH-"_tId,"SalesShipmentCube","customerId",tPh,"carrierId",..#TRANSPORTEUR,"originLocationId",tWh,"destinationLocationId",tLoc,"purchaseOrder","SO-"_tId,"orderCreatedSource","PHARMA","shipmentCreatedDateTime",tPlace,"actualShipDate",tExp,"requestedTimeOfArrival",tReqLiv,"committedTimeOfArrival",tReqLiv,"estimatedTimeOfArrival",tReqLiv,"actualTimeOfArrival",tArr,"deliveredDateTime",tArr,"status",$SELECT(tCode="L":"Delivered",1:"In Transit"),"trackingStatus",$SELECT(tCode="L":"Delivered",1:"In Transit"),"transportMode","Road","type","Outbound","weight",tQte*0.3,"weightUom","kg","shippingCost",$FNUMBER(8+(tQte*0.05),"",2),"shippingCostCurrency",tEur,"recipientName",tRS.Pharmacie)
		For i=1:1:tLn {
			Set tLg=tLig(i)
			Do ..Q("SC.Data.SalesShipmentLine","SHL-"_$LIST(tLg,1),"","salesShipmentId","SH-"_tId,"salesOrderId","SO-"_tId,"salesOrderLineNumber",i,"salesOrderLineId","SOL-"_$LIST(tLg,1),"lineNumber",i,"productId","PRD-"_$LIST(tLg,2),"quantityShipped",$LIST(tLg,3),"unitOfMeasure","BOX","value",$LIST(tLg,4),"valueCurrency",tEur)
		}
	}
	Set ^||H("cmd")=tMax
}

/// Stock courant par entrepôt (ProductInventory), seuils (InventoryThreshold) et incidents de rupture (Issue) ; seuls les stocks modifiés sont réécrits.
ClassMethod StageInventaire(pForce As %Boolean)
{
	Set tNow=$PIECE($ZTIMESTAMP,",",1)*86400+$PIECE($ZTIMESTAMP,",",2)
	If 'pForce,(tNow-$GET(^Pharma.SC("stock"),0))<120 Quit
	Set ^||H("stock")=tNow
	Set tEur=..#DEVISE, tStamp=$ZDATETIME($NOW(),3,1,0)
	Set tRS=##class(%SQL.Statement).%ExecDirect(,"SELECT s.ID, s.Produit, s.Entrepot, s.Quantite, s.Seuil, s.Cible, p.PrixFabricant FROM Pharma.StockCourant s JOIN Pharma.Produit p ON s.Produit=p.ID")
	While tRS.%Next() {
		Set tId=tRS.ID, tSeuil=+tRS.Seuil, tQ=+tRS.Quantite
		Set tEtat=tQ_"|"_tSeuil_"|"_+tRS.Cible
		If $GET(^Pharma.SC("inv",tId))=tEtat Continue
		Set ^||H("inv",tId)=tEtat
		Set tWh="LOC-WH-"_tRS.Entrepot, tPr="PRD-"_tRS.Produit
		Do ..Q("SC.Data.ProductInventory","INV-"_tId,"ProductInventoryCube","siteLocationId",tWh,"productId",tPr,"quantity",tQ,"quantityUom","BOX","quantityReserved",0,"quantityReservedUom","BOX","status","Available","inventoryType","Finished Goods","inventoryClass","Pharmaceutical","inventoryValue",tQ*tRS.PrixFabricant,"valueCurrency",tEur,"storageDate",tStamp)
		Do ..Q("SC.Data.InventoryThreshold","THR-"_tId,"","siteLocationId",tWh,"productId",tPr,"quantityLowerThreshold",tSeuil,"quantityUpperThreshold",+tRS.Cible,"quantityUom","BOX","safetyStock",tSeuil,"minSafetyStock",tSeuil,"expectedLeadTime",5)
		// incident de rupture : ouvert tant que le stock est sous le seuil
		Set tSous=(tQ<tSeuil)
		If tSous||$GET(^Pharma.SC("rupture",tId)) {
			Do ..Q("SC.Data.Issue","ISS-STK-"_tId,"IssueCube","description","Stock sous le seuil de sécurité","issueCategory","Inventory","processName","Stock","source","Pharma.StockCourant","triggerType","externalEvent","triggerObjectId","INV-"_tId,"impactedObjectType","Location","impactedObjectId",tWh,"severity",$SELECT(tQ=0:1,1:2),"urgency",2,"status",$SELECT(tSous:"open",1:"closed"),"closeTime",$SELECT(tSous:"",1:tStamp),"resolutionType",$SELECT(tSous:"",1:"noLongerValid"),"issueRegion","France")
			Set ^||H("rupture",tId)=tSous
		}
	}
}

/// Réceptions fournisseurs (mouvements de type Réception) : commande d'achat + ligne + expédition d'approvisionnement + ligne.
ClassMethod StageReceptions(pPremier As %Boolean)
{
	Set tEur=..#DEVISE, tMax=+$GET(^Pharma.SC("hwm","rec"))
	Set tSel="SELECT m.ID, m.Produit, m.Entrepot, m.DateHeure, m.Quantite, m.Valeur, p.Laboratoire FROM Pharma.MouvementStock m JOIN Pharma.Produit p ON m.Produit=p.ID WHERE m.Type %STARTSWITH 'R' AND "
	If pPremier||(tMax=0) { Set tRS=##class(%SQL.Statement).%ExecDirect(,tSel_"m.DateHeure >= ?",..Coupure()) }
	Else { Set tRS=##class(%SQL.Statement).%ExecDirect(,tSel_"m.ID > ?",tMax) }
	While tRS.%Next() {
		Set tId=tRS.ID, tMax=$SELECT(tId>tMax:tId,1:tMax)
		Set tArr=..Ts(tRS.DateHeure), tCom=..Plus(tArr,((tId#4)-1)*6*3600), tExp=..Plus(tArr,-2*86400)
		Set tSup="SUP-"_tRS.Laboratoire, tWh="LOC-WH-"_tRS.Entrepot, tVal=+tRS.Valeur
		Do ..Q("SC.Data.PurchaseOrder","PO-"_tId,"","supplierId",tSup,"orderStatus","Closed","orderPlacedDate",..Plus(tArr,-5*86400),"requestedShipDate",tExp,"requestedDeliveryDate",tCom,"committedShipDate",tExp,"committedDeliveryDate",tCom,"type","Standard","shipToLocationId",tWh,"orderValue",tVal,"orderCurrency",tEur,"dataSource","PHARMA","sourceOrderId",tId)
		Do ..Q("SC.Data.PurchaseOrderLine","POL-"_tId,"","purchaseOrderId","PO-"_tId,"lineNumber","1","productId","PRD-"_tRS.Produit,"quantity",tRS.Quantite,"unitOfMeasure","BOX","status","Closed","type","Standard","value",tVal,"valueCurrency",tEur,"shipToLocationId",tWh,"requestedDeliveryDate",tCom)
		Do ..Q("SC.Data.SupplyShipment","SSH-"_tId,"SupplyShipmentCube","supplierId",tSup,"carrierId",..#TRANSPORTEUR,"originLocationId","LOC-SUP-"_tRS.Laboratoire,"destinationLocationId",tWh,"purchaseOrder","PO-"_tId,"orderCreatedSource","PHARMA","shipmentCreatedDateTime",..Plus(tArr,-4*86400),"actualShipDate",tExp,"requestedTimeOfArrival",tCom,"committedTimeOfArrival",tCom,"estimatedTimeOfArrival",tCom,"actualTimeOfArrival",tArr,"deliveredDateTime",tArr,"status","Delivered","trackingStatus","Delivered","transportMode","Road","type","Inbound","shippingCost",$FNUMBER(40+(tRS.Quantite*0.05),"",2),"shippingCostCurrency",tEur)
		Do ..Q("SC.Data.SupplyShipmentLine","SSL-"_tId,"","supplyShipmentId","SSH-"_tId,"purchaseOrderId","PO-"_tId,"purchaseOrderLineNumber","1","purchaseOrderLineId","POL-"_tId,"lineNumber","1","productId","PRD-"_tRS.Produit,"quantityShipped",tRS.Quantite,"unitOfMeasure","BOX","value",tVal,"valueCurrency",tEur)
	}
	Set ^||H("rec")=tMax
}

/// Incidents : commandes rejetées par le contrôle des fonds (Pharma.Fin.Controle, décision Rejetée).
ClassMethod StageIncidents(pPremier As %Boolean)
{
	Set tMax=+$GET(^Pharma.SC("hwm","fin")), tStamp=$ZDATETIME($NOW(),3,1,0)
	Set tSel="SELECT c.ID, c.Pharmacie, c.DateHeure, c.Montant, c.Motif, c.MotifLibelle, c.Etape, p.Region FROM Pharma_Fin.Controle c JOIN Pharma.Pharmacie p ON c.Pharmacie=p.ID WHERE c.Decision %STARTSWITH 'Rej' AND "
	If pPremier||(tMax=0) { Set tRS=##class(%SQL.Statement).%ExecDirect(,tSel_"c.DateHeure >= ?",..Coupure()) }
	Else { Set tRS=##class(%SQL.Statement).%ExecDirect(,tSel_"c.ID > ?",tMax) }
	While tRS.%Next() {
		Set tId=tRS.ID, tMax=$SELECT(tId>tMax:tId,1:tMax)
		Set tDate=..Ts(tRS.DateHeure), tAncien=(tDate']..Plus(tStamp,-86400))
		Do ..Q("SC.Data.Issue","ISS-FIN-"_tId,"IssueCube","description",tRS.MotifLibelle_" ("_tRS.Montant_" "_..#DEVISE_")","issueCategory","Financial Control","issueRegion",tRS.Region,"processName",tRS.Etape,"source","Pharma.Fin.Controle","triggerType","externalEvent","triggerObjectId",tId,"impactedObjectType","Customer","impactedObjectId","PH-"_tRS.Pharmacie,"severity",2,"urgency",$SELECT(tRS.Motif="BUDGET":1,1:2),"status",$SELECT(tAncien:"closed",1:"open"),"closeTime",$SELECT(tAncien:tStamp,1:""),"resolutionType",$SELECT(tAncien:"manual",1:""))
	}
	Set ^||H("fin")=tMax
}

// ================== Utilitaires ==================

/// Date de début de l'historique projeté à la première synchronisation.
ClassMethod Coupure() As %String
{
	Quit $ZDATETIME(($PIECE($NOW(),",")-..#HORIZON)_",0",3,1,0)
}

/// Horodatage sans fraction de seconde.
ClassMethod Ts(pTs As %String) As %String
{
	Quit $PIECE(pTs,".",1)
}

/// Horodatage + pSecondes (négatif possible).
ClassMethod Plus(pTs As %String, pSecondes As %Integer) As %String
{
	Set tH=$ZDATETIMEH($PIECE(pTs,".",1),3)
	Set tTot=($PIECE(tH,",",1)*86400)+$PIECE(tH,",",2)+pSecondes
	Quit $ZDATETIME((tTot\86400)_","_(tTot#86400),3,1,0)
}

/// Cubes de Supply Chain Orchestrator alimentés par la projection (namespace SC).
ClassMethod Cubes() As %List
{
	Quit $LISTBUILD("SalesOrderCube","SalesOrderLineCube","SalesShipmentCube","SupplyShipmentCube","ProductInventoryCube","IssueCube")
}

/// À exécuter dans le namespace SC : enregistre (ou remplace) un pivot en mode MDX manuel « Pharma/Questions/pNom » pour l'ouvrir dans l'Analyzer.
ClassMethod PivotMdx(pNom As %String, pTitre As %String, pCube As %String, pMdx As %String) As %Status
{
	Set tFull="Pharma/Questions/"_pNom_".pivot"
	If ##class(%DeepSee.UserLibrary.Utils).%FolderItemExists(tFull) Do ##class(%DeepSee.UserLibrary.Utils).%DeleteFolderItem(tFull)
	Set tP=##class(%DeepSee.Dashboard.Pivot).%New()
	Set tP.name=pNom,tP.folderName="Pharma/Questions",tP.title=pTitre,tP.cubeName=$ZCONVERT(pCube,"U")
	Set tP.shared=1,tP.userMDX=pMdx,tP.manualMode=1
	Quit tP.%Save()
}

/// À exécuter dans le namespace SC : droit de lecture (SELECT) des valideurs sur les tables SC_Data.* (nécessaire au DRILLTHROUGH des cubes).
ClassMethod Droits() As %Status
{
	For tSchema="SC_Data","SC_Core_Analytics_KPI" {
		Set tRS=##class(%SQL.Statement).%ExecDirect(,"SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=? AND TABLE_TYPE='BASE TABLE'",tSchema)
		While tRS.%Next() {
			Set tR=##class(%SQL.Statement).%ExecDirect(,"GRANT SELECT ON "_tSchema_"."_tRS.%GetData(1)_" TO PharmaValideur")
			If tR.%SQLCODE<0 Quit
		}
	}
	Quit $$$OK
}

/// À exécuter dans le namespace SC : définit les KPI <b>natifs</b> de Supply Chain Orchestrator (tables SC_Core_Analytics_KPI.*, API /api/SC/scbi/v1/kpi/values/{nom}) sur les cubes alimentés par la projection.
/// Chaque KPI porte ses seuils (surveillance « watching » et alerte « warning ») ; ils sont idempotents (recréés à chaque appel).
ClassMethod KpiNatifs() As %Status
{
	Set tDefs=$LISTBUILD(
		$LISTBUILD("commandes-ouvertes","Commandes clients ouvertes","Commandes non livrées (statut Open)","raw","SalesOrderCube","[orderStatus].[orderStatus].&[Open]",10,25),
		$LISTBUILD("livraisons-en-retard","Livraisons clients en retard (%)","Part des livraisons clients livrées après la date promise","percentage","SalesShipmentCube","[actualVsCommittedDelivery].[status].&[Late]",3,8),
		$LISTBUILD("receptions-en-retard","Réceptions fournisseurs en retard (%)","Part des réceptions fournisseurs arrivées après la date promise","percentage","SupplyShipmentCube","[actualVsCommittedDelivery].[status].&[Late]",3,8),
		$LISTBUILD("incidents-ouverts","Incidents ouverts","Incidents non clos (rejets du contrôle de fonds, ruptures)","raw","IssueCube","[status].[status].&[open]",3,10))
	Set tPtr=0
	While $LISTNEXT(tDefs,tPtr,tD) {
		Set tNom=$LIST(tD,1)
		Set tRS=##class(%SQL.Statement).%ExecDirect(,"SELECT ID FROM SC_Core_Analytics_KPI.KpiDefinition WHERE name = ?",tNom)
		While tRS.%Next() { Do ##class(SC.Core.Analytics.KPI.KpiDefinition).%DeleteId(tRS.ID) }
		Set tJson={"name":(tNom),"type":"deepsee","status":"active","deepseeKpiSpec":{"namespace":"SC","cube":($LIST(tD,5)),"kpiMeasure":"%COUNT","valueType":($LIST(tD,4)),"kpiConditions":[($LIST(tD,6))]}}
		Set tK=##class(SC.Core.Analytics.KPI.KpiDefinition).%New()
		Set tSC=tK.%JSONImport(tJson) If $$$ISERR(tSC) Quit
		Set tK.label=$LIST(tD,2),tK.description=$LIST(tD,3),tK.watchingThreshold=$LIST(tD,7),tK.warningThreshold=$LIST(tD,8)
		Set tSC=tK.%Save() If $$$ISERR(tSC) Quit
	}
	Quit $GET(tSC,$$$OK)
}

/// Remet à zéro les marques de reprise (la prochaine synchronisation reprojette l'historique : les uid sont stables, il n'y a pas de doublon).
ClassMethod Reinitialiser()
{
	Kill ^Pharma.SC
}

}
