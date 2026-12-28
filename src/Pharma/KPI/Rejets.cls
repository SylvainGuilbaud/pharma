/// KPI « Rejets par motif » — type MDX avec <b>requête dynamique</b> : <method>%OnGetMDX</method> (KPI avancé) remplace la requête du XData
/// pour restreindre l'analyse à une application financière (filtre « Application »), ce que le simple filtre de dimension ne fait pas ici
/// parce que la requête est réécrite à l'exécution. Le filtre « Application » est alimenté par <method>%OnGetFilterMembers</method>.
/// Appel API : <code>POST /api/deepsee/v3/PHARMA/Data/KPIExecute {"KPI":"Pharma/KPI/Rejets","FILTERS":[{"Application":"Budget global"}]}</code>
Class Pharma.KPI.Rejets Extends %DeepSee.KPI [ DependsOn = Pharma.Cube.Controles ]
{

XData KPI [ XMLNamespace = "http://www.intersystems.com/deepsee/kpi" ]
{
<kpi xmlns="http://www.intersystems.com/deepsee/kpi" name="Pharma/KPI/Rejets" displayName="Pharma - Commandes rejetées par motif" sourceType="mdx"
 mdx="SELECT {[MEASURES].[Rejets],[MEASURES].[MontantRejete],[MEASURES].[TauxRejet]} ON 0, NON EMPTY [Motif].[H1].[Motif].Members ON 1 FROM [PharmaControles]"
 caption="Motif de rejet">
  <property name="Rejets" displayName="Commandes rejetées" columnNo="1" format="#,##0"/>
  <property name="MontantRejete" displayName="Montant rejeté (€)" columnNo="2" format="#,##0"/>
  <property name="TauxRejet" displayName="Taux de rejet (%)" columnNo="3" format="#,##0.0"/>
  <filter name="Application" displayName="Application financière"/>
</kpi>
}

/// Ajoute la restriction « Application » (étape du BPL qui a rejeté) à la requête MDX.
/// Valeur d'un filtre (vide s'il n'est pas renseigné).
Method Filtre(pNom As %String) As %String [ Private ]
{
	Quit $SELECT($ISOBJECT(..%filterValues):$PROPERTY(..%filterValues,pNom),1:"")
}

Method %OnGetMDX(ByRef pMDX As %String) As %Status
{
	Set tAppli=..Filtre("Application")
	If (tAppli'="")&&(tAppli'="*") {
		Set pMDX="SELECT {[MEASURES].[Rejets],[MEASURES].[MontantRejete],[MEASURES].[TauxRejet]} ON 0, "
			_"NON EMPTY [Motif].[H1].[Motif].Members ON 1 FROM [PharmaControles] "
			_"%FILTER [Etape].[H1].[Etape].&["_tAppli_"]"
	}
	Quit $$$OK
}

/// Valeurs proposées pour le filtre « Application » (liste déroulante des tableaux de bord et de l'API Info/FilterMembers).
ClassMethod %OnGetFilterMembers(pFilter As %String, Output pMembers As %List, pSearchKey As %String = "", pRestrictions As %String = "") As %Status
{
	Kill pMembers
	If pFilter="Application" {
		&sql(DECLARE cApp CURSOR FOR SELECT DISTINCT %EXACT(Etape) INTO :tEtape FROM Pharma_Fin.Controle WHERE Etape IS NOT NULL ORDER BY 1)
		&sql(OPEN cApp)
		Set n=0
		For { &sql(FETCH cApp) Quit:SQLCODE'=0  Set pMembers($INCREMENT(n))=$LISTBUILD(tEtape,tEtape) }
		&sql(CLOSE cApp)
	}
	Quit $$$OK
}

}
