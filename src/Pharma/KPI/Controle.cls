/// KPI « Santé du contrôle de fonds » — KPI <b>manuel</b> (le plus souple) : <method>%OnExecute</method> calcule lui-même les valeurs, ici avec du SQL.
/// Une seule série « Global » avec des indicateurs à seuils pour les compteurs (meters) et les scoreboards ; le filtre « Année » est alimenté
/// par <method>%OnGetFilterMembers</method>. Échelles et seuils : réglés dans les widgets du tableau de bord « Indicateurs ».
/// Appel API : <code>POST /api/deepsee/v3/PHARMA/Data/KPIExecute {"KPI":"Pharma/KPI/Controle","FILTERS":[{"Annee":"2026"}]}</code>
Class Pharma.KPI.Controle Extends %DeepSee.KPI [ DependsOn = (Pharma.Fin.Budget, Pharma.Fin.Controle) ]
{

XData KPI [ XMLNamespace = "http://www.intersystems.com/deepsee/kpi" ]
{
<kpi xmlns="http://www.intersystems.com/deepsee/kpi" name="Pharma/KPI/Controle" displayName="Pharma - Santé du contrôle de fonds" sourceType="manual" caption="Indicateur">
  <property name="PctConso" displayName="Budget consommé (%)" defaultValue="0" format="#,##0.0"/>
  <property name="PctAnnee" displayName="Année écoulée (%)" defaultValue="0" format="#,##0.0"/>
  <property name="ResteM" displayName="Reste disponible (M€)" defaultValue="0" format="#,##0.00"/>
  <property name="Suspendus" displayName="Comptes suspendus" defaultValue="0" format="#,##0"/>
  <property name="TauxRejet" displayName="Taux de rejet (%)" defaultValue="0" format="#,##0.0"/>
  <property name="Controles24h" displayName="Contrôles sur 24 h" defaultValue="0" format="#,##0"/>
  <property name="Rejets24h" displayName="Rejets sur 24 h" defaultValue="0" format="#,##0"/>
  <filter name="Annee" displayName="Année budgétaire"/>
</kpi>
}

/// Valeur d'un filtre (vide s'il n'est pas renseigné).
Method Filtre(pNom As %String) As %String [ Private ]
{
	Quit $SELECT($ISOBJECT(..%filterValues):$PROPERTY(..%filterValues,pNom),1:"")
}

Method %OnExecute() As %Status
{
	Set tAnnee=+..Filtre("Annee")
	If 'tAnnee Set tAnnee=##class(Pharma.Fin.Setup).AnneeCourante()
	&sql(SELECT NVL(SUM(BudgetAnnuel),0), NVL(SUM(Engage),0), NVL(SUM(CASE WHEN StatutCompte='Suspendu' THEN 1 ELSE 0 END),0)
		INTO :tBudget, :tEngage, :tSusp FROM Pharma_Fin.Budget WHERE Annee=:tAnnee)
	&sql(SELECT COUNT(*), NVL(SUM(Rejet),0) INTO :tNb, :tRej FROM Pharma_Fin.Controle WHERE Annee=:tAnnee)
	Set tDepuis=$ZDATETIME($HOROLOG-1_","_$PIECE($HOROLOG,",",2),3)
	&sql(SELECT COUNT(*), NVL(SUM(Rejet),0) INTO :tNb24, :tRej24 FROM Pharma_Fin.Controle WHERE DateHeure>=:tDepuis)
	Set ..%seriesCount=1, ..%seriesNames(1)="Global"
	Set ..%data(1,"PctConso")=$SELECT(tBudget:$FNUMBER(tEngage*100/tBudget,"",1),1:0)
	Set ..%data(1,"PctAnnee")=$FNUMBER(##class(Pharma.Fin.Setup).JourAnnee(tAnnee)*100/##class(Pharma.Fin.Setup).JoursAnnee(tAnnee),"",1)
	Set ..%data(1,"ResteM")=$FNUMBER((tBudget-tEngage)/1000000,"",2)
	Set ..%data(1,"Suspendus")=tSusp
	Set ..%data(1,"TauxRejet")=$SELECT(tNb:$FNUMBER(tRej*100/tNb,"",1),1:0)
	Set ..%data(1,"Controles24h")=tNb24
	Set ..%data(1,"Rejets24h")=tRej24
	Quit $$$OK
}

ClassMethod %OnGetFilterMembers(pFilter As %String, Output pMembers As %List, pSearchKey As %String = "", pRestrictions As %String = "") As %Status
{
	Kill pMembers
	If pFilter="Annee" {
		&sql(DECLARE cAn CURSOR FOR SELECT DISTINCT Annee INTO :tAn FROM Pharma_Fin.Budget ORDER BY Annee DESC)
		&sql(OPEN cAn)
		Set n=0
		For { &sql(FETCH cAn) Quit:SQLCODE'=0  Set pMembers($INCREMENT(n))=$LISTBUILD(tAn,tAn) }
		&sql(CLOSE cAn)
	}
	Quit $$$OK
}

}
