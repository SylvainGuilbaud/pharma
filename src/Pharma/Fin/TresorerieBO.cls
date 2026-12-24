/// Application financière simulée n° 3 : « Trésorerie ». Valide la disposition continuelle de fonds dans l'année : après cette commande, ce qui reste du budget annuel
/// doit couvrir la consommation attendue jusqu'au 31 décembre (cadence journalière de l'année en cours × jours restants). Rejet possible : TRESORERIE_ANNEE.
/// Simule aussi une application parfois indisponible : environ 0,5 % des appels dépassent le délai (FINANCE_INDISPO).
Class Pharma.Fin.TresorerieBO Extends Ens.BusinessOperation
{

Parameter INVOCATION = "Queue";

Method Projeter(pReq As Pharma.Fin.Req, Output pRep As Pharma.Fin.Rep) As %Status
{
	Set pRep=##class(Pharma.Fin.Rep).%New(),pRep.Etape="Trésorerie"
	Set tAn=$SELECT(pReq.Annee:pReq.Annee,1:##class(Pharma.Fin.Setup).AnneeCourante())
	Set tId=##class(Pharma.Fin.Setup).Assurer(pReq.Pharmacie,tAn)
	Set b=$SELECT(tId="":"",1:##class(Pharma.Fin.Budget).%OpenId(tId))
	If '$ISOBJECT(b)||($RANDOM(1000)<5) Do ##class(Pharma.Fin.Setup).Rejeter(pRep,"FINANCE_INDISPO","Trésorerie") Quit $$$OK
	Set tJour=##class(Pharma.Fin.Setup).JourAnnee(tAn),tRestants=##class(Pharma.Fin.Setup).JoursAnnee(tAn)-tJour
	// cadence journalière : plancher de 30 jours en début d'année pour ne pas extrapoler quelques commandes
	Set tCadence=b.Engage/$SELECT(tJour<30:30,1:tJour)
	Set pRep.Budget=b.BudgetAnnuel,pRep.Engage=b.Engage,pRep.Reste=b.BudgetAnnuel-b.Engage-pReq.Montant,pRep.Besoin=$FNUMBER(tCadence*tRestants,"",2)
	If pRep.Reste<pRep.Besoin Do ##class(Pharma.Fin.Setup).Rejeter(pRep,"TRESORERIE_ANNEE","Trésorerie")
	Quit $$$OK
}

XData MessageMap
{
<MapItems>
<MapItem MessageType="Pharma.Fin.Req"><Method>Projeter</Method></MapItem>
</MapItems>
}

}
