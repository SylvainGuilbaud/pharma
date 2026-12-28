/// KPI « Incidents (Supply Chain Orchestrator) » — type MDX sur le cube <b>IssueCube</b> de Supply Chain Orchestrator (namespace SC). SC_Data.Issue : commandes rejetées par le contrôle des fonds et ruptures de stock sous le seuil.
/// Appel API : <code>POST /api/deepsee/v3/SC/Data/KPIExecute {"KPI":"Pharma/SC/KPI/Incidents"}</code>
/// Classe compilée dans le namespace SC (scripts/bootstrap-pharma.sh) : les cubes SC.Core.Analytics.Cube.* n'existent que là.
Class PharmaSC.KPI.Incidents Extends %DeepSee.KPI
{

XData KPI [ XMLNamespace = "http://www.intersystems.com/deepsee/kpi" ]
{
<kpi xmlns="http://www.intersystems.com/deepsee/kpi" name="Pharma/SC/KPI/Incidents" displayName="SC - Incidents (Supply Chain Orchestrator)" sourceType="mdx"
 mdx="SELECT {[MEASURES].[%COUNT]} ON 0, NON EMPTY [status].[status].Members ON 1 FROM [IssueCube]"
 caption="Statut">
  <property name="Incidents" displayName="Incidents" columnNo="1" format="#,##0"/>
</kpi>
}

}
