/// Application financière simulée n° 2 : « Budget global ». Gère le budget annuel de chaque client / filiale.
///   - <method>Consulter</method> (Pharma.Fin.Req) : le montant tient-il dans ce qui reste du budget de l'année ? Rejet possible : BUDGET_ANNUEL.
///   - <method>Engager</method> (Pharma.Fin.Engagement) : réserve le montant. Écriture atomique (UPDATE conditionnel) : deux commandes simultanées ne peuvent pas dépasser le budget.
Class Pharma.Fin.BudgetBO Extends Ens.BusinessOperation
{

Parameter INVOCATION = "Queue";

Method Consulter(pReq As Pharma.Fin.Req, Output pRep As Pharma.Fin.Rep) As %Status
{
	Set pRep=##class(Pharma.Fin.Rep).%New(),pRep.Etape="Budget global"
	Set tAn=$SELECT(pReq.Annee:pReq.Annee,1:##class(Pharma.Fin.Setup).AnneeCourante())
	Set tId=##class(Pharma.Fin.Setup).Assurer(pReq.Pharmacie,tAn)
	Set b=$SELECT(tId="":"",1:##class(Pharma.Fin.Budget).%OpenId(tId))
	If '$ISOBJECT(b) Do ##class(Pharma.Fin.Setup).Rejeter(pRep,"FINANCE_INDISPO","Budget global") Quit $$$OK
	Set pRep.Budget=b.BudgetAnnuel,pRep.Engage=b.Engage,pRep.Reste=b.BudgetAnnuel-b.Engage
	If pReq.Montant>pRep.Reste Do ##class(Pharma.Fin.Setup).Rejeter(pRep,"BUDGET_ANNUEL","Budget global")
	Quit $$$OK
}

Method Engager(pReq As Pharma.Fin.Engagement, Output pRep As Pharma.Fin.Rep) As %Status
{
	Set pRep=##class(Pharma.Fin.Rep).%New(),pRep.Etape="Budget global"
	Set tAn=$SELECT(pReq.Annee:pReq.Annee,1:##class(Pharma.Fin.Setup).AnneeCourante())
	Set tId=##class(Pharma.Fin.Setup).Assurer(pReq.Pharmacie,tAn),tMontant=pReq.Montant
	&sql(UPDATE Pharma_Fin.Budget SET Engage = Engage + :tMontant WHERE ID = :tId AND (BudgetAnnuel - Engage) >= :tMontant)
	Set b=##class(Pharma.Fin.Budget).%OpenId(tId)
	If $ISOBJECT(b) Set pRep.Budget=b.BudgetAnnuel,pRep.Engage=b.Engage,pRep.Reste=b.BudgetAnnuel-b.Engage
	If SQLCODE'=0 Do ##class(Pharma.Fin.Setup).Rejeter(pRep,"BUDGET_ANNUEL","Budget global")
	Quit $$$OK
}

XData MessageMap
{
<MapItems>
<MapItem MessageType="Pharma.Fin.Req"><Method>Consulter</Method></MapItem>
<MapItem MessageType="Pharma.Fin.Engagement"><Method>Engager</Method></MapItem>
</MapItems>
}

}
