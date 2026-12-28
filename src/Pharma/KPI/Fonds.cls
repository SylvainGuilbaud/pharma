/// KPI « Fonds disponibles » — type MDX (le plus simple : une requête MDX sur le cube <b>PharmaFonds</b>, une ligne de résultat = une série du KPI).
/// Chaque ligne est un groupement ; chaque colonne MDX devient une propriété du KPI (<code>columnNo</code>).
/// Les filtres « Année » et « Groupement » sont convertis en tuple WHERE par <method>%OnGetMDX</method> (réécriture de la requête à l'exécution) ;
/// leurs valeurs possibles viennent de <method>%OnGetFilterMembers</method>.
/// Les seuils et échelles (rangeLower/Upper, thresholdLower/Upper) ne se déclarent pas ici : ils se règlent par propriété dans les widgets du tableau de bord « Indicateurs ».
/// Appel API : <code>POST /api/deepsee/v3/PHARMA/Data/KPIExecute {"KPI":"Pharma/KPI/Fonds"}</code>
Class Pharma.KPI.Fonds Extends %DeepSee.KPI [ DependsOn = Pharma.Cube.Fonds ]
{

Parameter DOMAIN;

XData KPI [ XMLNamespace = "http://www.intersystems.com/deepsee/kpi" ]
{
<kpi xmlns="http://www.intersystems.com/deepsee/kpi" name="Pharma/KPI/Fonds" displayName="Pharma - Fonds disponibles par groupement" sourceType="mdx"
 mdx="SELECT {[MEASURES].[Budget],[MEASURES].[Engage],[MEASURES].[Reste],[MEASURES].[PctConso]} ON 0, NON EMPTY [Groupement].[H1].[Groupement].Members ON 1 FROM [PharmaFonds]"
 caption="Groupement">
  <property name="Budget" displayName="Budget annuel (€)" columnNo="1" format="#,##0"/>
  <property name="Engage" displayName="Engagé (€)" columnNo="2" format="#,##0"/>
  <property name="Reste" displayName="Reste disponible (€)" columnNo="3" format="#,##0"/>
  <property name="PctConso" displayName="% consommé" columnNo="4" format="#,##0.0"/>
  <filter name="Annee" displayName="Année budgétaire"/>
  <filter name="Groupement" displayName="Groupement"/>
</kpi>
}

/// Valeur d'un filtre (vide s'il n'est pas renseigné).
Method Filtre(pNom As %String) As %String [ Private ]
{
	Quit $SELECT($ISOBJECT(..%filterValues):$PROPERTY(..%filterValues,pNom),1:"")
}

/// Ajoute à la requête les restrictions « Année » et « Groupement » : un tuple WHERE (un membre par dimension). Une clause %FILTER ne convient pas ici :
/// deux filtres croisés par « * » sont refusés par MDX (« Measures cannot exist on multiple axes »).
Method %OnGetMDX(ByRef pMDX As %String) As %Status
{
	Set tAnnee=..Filtre("Annee"), tGroupe=..Filtre("Groupement"), tCtx=""
	If (tAnnee'="")&&(tAnnee'="*") Set tCtx="[Annee].[H1].[Annee].&["_tAnnee_"]"
	If (tGroupe'="")&&(tGroupe'="*") Set tCtx=tCtx_$SELECT(tCtx="":"",1:",")_"[Groupement].[H1].[Groupement].&["_$REPLACE(tGroupe,"]","]]")_"]"
	If tCtx'="" Set pMDX=pMDX_" WHERE ("_tCtx_")"
	Quit $$$OK
}

ClassMethod %OnGetFilterMembers(pFilter As %String, Output pMembers As %List, pSearchKey As %String = "", pRestrictions As %String = "") As %Status
{
	Kill pMembers
	Set n=0
	If pFilter="Annee" {
		&sql(DECLARE cAn CURSOR FOR SELECT DISTINCT Annee INTO :tVal FROM Pharma_Fin.Budget ORDER BY Annee DESC)
		&sql(OPEN cAn)
		For { &sql(FETCH cAn) Quit:SQLCODE'=0  Set pMembers($INCREMENT(n))=$LISTBUILD(tVal,tVal) }
		&sql(CLOSE cAn)
	} ElseIf pFilter="Groupement" {
		&sql(DECLARE cGr CURSOR FOR SELECT DISTINCT %EXACT(Groupement) INTO :tVal FROM Pharma.Pharmacie WHERE Groupement IS NOT NULL ORDER BY 1)
		&sql(OPEN cGr)
		For { &sql(FETCH cGr) Quit:SQLCODE'=0  Set pMembers($INCREMENT(n))=$LISTBUILD(tVal,tVal) }
		&sql(CLOSE cGr)
	}
	Quit $$$OK
}

}
