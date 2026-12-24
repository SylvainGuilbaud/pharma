/// Écrit le résultat du contrôle (acceptée ou rejetée, avec le motif) dans le journal <class>Pharma.Fin.Controle</class> : source du cube PharmaControles.
Class Pharma.Fin.JournalBO Extends Ens.BusinessOperation
{

Parameter INVOCATION = "Queue";

Method Ecrire(pReq As Pharma.Fin.Req, Output pRep As Pharma.Fin.Rep) As %Status
{
	Set pRep=##class(Pharma.Fin.Rep).%New()
	Set c=##class(Pharma.Fin.Controle).%New()
	Set c.Pharmacie=##class(Pharma.Pharmacie).%OpenId(pReq.Pharmacie)
	Set c.DateHeure=$ZDATETIME($NOW(),3,1,3),c.Annee=$SELECT(pReq.Annee:pReq.Annee,1:##class(Pharma.Fin.Setup).AnneeCourante())
	Set c.Canal=pReq.Canal,c.Montant=pReq.Montant,c.Reste=pReq.Reste,c.Session=..%SessionId
	Set tOK=(pReq.Code="OK")
	Set c.Decision=$SELECT(tOK:"Acceptée",1:"Rejetée"),c.Rejet='tOK,c.MontantRejete=$SELECT(tOK:0,1:pReq.Montant)
	Set c.Motif=pReq.Motif,c.MotifLibelle=pReq.MotifLibelle,c.Etape=pReq.Etape
	Set tSC=c.%Save()
	Set pRep.Code=$SELECT($$$ISOK(tSC):"OK",1:"KO")
	Quit tSC
}

XData MessageMap
{
<MapItems>
<MapItem MessageType="Pharma.Fin.Req"><Method>Ecrire</Method></MapItem>
</MapItems>
}

}
