/// Application financière simulée n° 1 : « Comptes clients ». Répond sur le statut du compte du client / de la filiale et sur son plafond par commande.
/// Rejets possibles : COMPTE_SUSPENDU, PLAFOND_COMMANDE.
Class Pharma.Fin.ComptesBO Extends Ens.BusinessOperation
{

Parameter INVOCATION = "Queue";

Method Verifier(pReq As Pharma.Fin.Req, Output pRep As Pharma.Fin.Rep) As %Status
{
	Set pRep=##class(Pharma.Fin.Rep).%New()
	Set tAn=$SELECT(pReq.Annee:pReq.Annee,1:##class(Pharma.Fin.Setup).AnneeCourante())
	Set tId=##class(Pharma.Fin.Setup).Assurer(pReq.Pharmacie,tAn)
	Set b=$SELECT(tId="":"",1:##class(Pharma.Fin.Budget).%OpenId(tId))
	If '$ISOBJECT(b) Do ##class(Pharma.Fin.Setup).Rejeter(pRep,"FINANCE_INDISPO","Comptes clients") Quit $$$OK
	Set pRep.Budget=b.BudgetAnnuel,pRep.Engage=b.Engage,pRep.Reste=b.BudgetAnnuel-b.Engage,pRep.Etape="Comptes clients"
	If b.StatutCompte'="Actif" Do ##class(Pharma.Fin.Setup).Rejeter(pRep,"COMPTE_SUSPENDU","Comptes clients") Quit $$$OK
	If pReq.Montant>b.PlafondCommande Do ##class(Pharma.Fin.Setup).Rejeter(pRep,"PLAFOND_COMMANDE","Comptes clients") Quit $$$OK
	Quit $$$OK
}

XData MessageMap
{
<MapItems>
<MapItem MessageType="Pharma.Fin.Req"><Method>Verifier</Method></MapItem>
</MapItems>
}

}
