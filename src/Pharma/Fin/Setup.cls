/// Contrôle de fonds : initialisation des budgets annuels, libellés des motifs de rejet et utilitaires partagés par les opérations financières simulées.
///
/// Installation (idempotente, lancée par scripts/bootstrap-pharma.sh) : <code>Do ##class(Pharma.Fin.Setup).Installer()</code>
///   - crée un budget annuel par pharmacie pour l'année en cours (réalisé de l'année + une marge de 1 à 13 %, de façon à ce que les rejets apparaissent à l'usage) ;
///   - construit les cubes PharmaFonds (budgets) et PharmaControles (journal des contrôles).
/// Réinitialiser l'année en cours : <code>Do ##class(Pharma.Fin.Setup).Init(0,1)</code> (efface budgets ET journal de l'année) puis <code>Do ##class(Pharma.Fin.Setup).Construire()</code>.
Class Pharma.Fin.Setup
{

ClassMethod AnneeCourante() As %Integer
{
	Quit +$ZDATE($HOROLOG,3)
}

/// Nombre de jours de l'année (365 ou 366).
ClassMethod JoursAnnee(pAnnee As %Integer) As %Integer
{
	Quit $ZDATEH((pAnnee+1)_"-01-01",3)-$ZDATEH(pAnnee_"-01-01",3)
}

/// Rang du jour courant dans l'année (1 = 1er janvier).
ClassMethod JourAnnee(pAnnee As %Integer) As %Integer
{
	Set j=+$HOROLOG-$ZDATEH(pAnnee_"-01-01",3)+1
	Quit $SELECT(j<1:1,j>..JoursAnnee(pAnnee):..JoursAnnee(pAnnee),1:j)
}

ClassMethod Libelle(pMotif As %String) As %String
{
	Quit $CASE(pMotif,
		"COMPTE_SUSPENDU":"Compte client suspendu (application Comptes clients)",
		"PLAFOND_COMMANDE":"Plafond par commande dépassé (application Comptes clients)",
		"BUDGET_ANNUEL":"Budget annuel insuffisant (application Budget global)",
		"TRESORERIE_ANNEE":"Disponibilité des fonds non garantie jusqu'à la fin de l'année (application Trésorerie)",
		"FINANCE_INDISPO":"Application financière indisponible (délai dépassé)",
		:pMotif)
}

/// Libellé court d'un motif (axes des graphiques et des tableaux de bord).
ClassMethod LibelleCourt(pMotif As %String) As %String
{
	Quit $CASE(pMotif,
		"COMPTE_SUSPENDU":"Compte suspendu",
		"PLAFOND_COMMANDE":"Plafond par commande",
		"BUDGET_ANNUEL":"Budget annuel insuffisant",
		"TRESORERIE_ANNEE":"Trésorerie de l'année",
		"FINANCE_INDISPO":"Application indisponible",
		"":"Aucun (acceptée)",
		:pMotif)
}

/// Marque une réponse comme rejetée.
ClassMethod Rejeter(pRep As Pharma.Fin.Rep, pMotif As %String, pEtape As %String)
{
	Set pRep.Code="KO",pRep.Decision="Rejetée",pRep.Motif=pMotif,pRep.MotifLibelle=..Libelle(pMotif),pRep.Etape=pEtape
}

/// ID de la ligne de budget de la pharmacie pour l'année ; elle est créée si elle n'existe pas (reconduction : budget de l'année précédente + 3 %, rien d'engagé).
ClassMethod Assurer(pPharmacie As %Integer, pAnnee As %Integer) As %Integer
{
	If ##class(Pharma.Fin.Budget).UneLigneExists(pPharmacie,pAnnee,.tId) Quit tId
	Set b=##class(Pharma.Fin.Budget).%New()
	Set b.Pharmacie=##class(Pharma.Pharmacie).%OpenId(pPharmacie),b.Annee=pAnnee,b.Engage=0
	Set tPrec=""
	If ##class(Pharma.Fin.Budget).UneLigneExists(pPharmacie,pAnnee-1,.tIdPrec) Set tPrec=##class(Pharma.Fin.Budget).%OpenId(tIdPrec)
	If $ISOBJECT(tPrec) {
		Set b.BudgetAnnuel=(tPrec.BudgetAnnuel*1.03)\1,b.PlafondCommande=tPrec.PlafondCommande,b.StatutCompte=tPrec.StatutCompte
	} Else {
		Set b.BudgetAnnuel=80000
	}
	Set tSC=b.%Save()
	If $$$ISERR(tSC) {
		// création concurrente par un autre process : on relit la ligne
		If ##class(Pharma.Fin.Budget).UneLigneExists(pPharmacie,pAnnee,.tId) Quit tId
		Quit ""
	}
	Quit b.%Id()
}

/// Crée les budgets de l'année qui n'existent pas encore (pForce=1 : efface d'abord budgets et journal de l'année).
ClassMethod Init(pAnnee As %Integer = 0, pForce As %Boolean = 0) As %Status
{
	Set tAn=$SELECT(pAnnee:pAnnee,1:..AnneeCourante())
	Set tDebut=$ZDATEH(tAn_"-01-01",3),tFin=$ZDATEH((tAn+1)_"-01-01",3)
	Set tSync=$GET(^Pharma.Sim("NoSync")),^Pharma.Sim("NoSync")=1
	Set tSC=$$$OK
	Try {
		If pForce {
			&sql(DELETE FROM Pharma_Fin.Budget WHERE Annee = :tAn)
			&sql(DELETE FROM Pharma_Fin.Controle WHERE Annee = :tAn)
		}
		// réalisé de l'année par pharmacie (commandes déjà enregistrées)
		Set tRS=##class(%SQL.Statement).%ExecDirect(,"SELECT l.Commande->Pharmacie, SUM(l.MontantHT) FROM Pharma.LigneCommande l WHERE l.DateCommande >= ? AND l.DateCommande < ? GROUP BY l.Commande->Pharmacie",tDebut,tFin)
		While tRS.%Next() { Set tReal(tRS.%GetData(1))=tRS.%GetData(2) }
		Set tPh=##class(%SQL.Statement).%ExecDirect(,"SELECT ID FROM Pharma.Pharmacie")
		While tPh.%Next() {
			Set tId=tPh.%GetData(1)
			If ##class(Pharma.Fin.Budget).UneLigneExists(tId,tAn) Continue
			Set tEngage=$GET(tReal(tId),0)
			Set tU=((tId*37)#100)/100
			Set tBudget=$SELECT(tEngage<=0:50000,1:((tEngage*(1.01+(0.12*tU)))\100+1)*100)
			Set b=##class(Pharma.Fin.Budget).%New()
			Set b.Pharmacie=##class(Pharma.Pharmacie).%OpenId(tId),b.Annee=tAn,b.BudgetAnnuel=tBudget,b.Engage=tEngage
			Set b.PlafondCommande=$CASE(tId#4,0:3000,1:5000,2:8000,:12000)
			Set b.StatutCompte=$SELECT(tId#29=0:"Suspendu",1:"Actif")
			Set tSC=b.%Save() If $$$ISERR(tSC) Quit
		}
	} Catch ex {
		Set tSC=ex.AsStatus()
	}
	If tSync="" { Kill ^Pharma.Sim("NoSync") } Else { Set ^Pharma.Sim("NoSync")=tSync }
	Quit tSC
}

/// (Re)construit les deux cubes de la supervision financière.
ClassMethod Construire() As %Status
{
	Set tSC=$$$OK
	For tCube="PharmaFonds","PharmaControles" {
		Set tSC1=##class(%DeepSee.Utils).%BuildCube(tCube,1,0)
		If $$$ISERR(tSC1) Set tSC=$$$ADDSC(tSC,tSC1)
	}
	Quit tSC
}

ClassMethod Installer() As %Status
{
	Set tSC=..Init()
	If $$$ISERR(tSC) Quit tSC
	Quit ..Construire()
}

}
