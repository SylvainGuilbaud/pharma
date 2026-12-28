/// KPI « Livraisons : ponctualité par rapport à la date promise » — type MDX sur le cube <b>SalesShipmentCube</b> de Supply Chain Orchestrator (namespace SC). SC_Data.SalesShipment : Early / OnTime / Late = livraison réelle comparée à la date de livraison promise (committedTimeOfArrival).
/// Appel API : <code>POST /api/deepsee/v3/SC/Data/KPIExecute {"KPI":"Pharma/SC/KPI/Livraisons"}</code>
/// Classe compilée dans le namespace SC (scripts/bootstrap-pharma.sh) : les cubes SC.Core.Analytics.Cube.* n'existent que là.
Class PharmaSC.KPI.Livraisons Extends %DeepSee.KPI
{

XData KPI [ XMLNamespace = "http://www.intersystems.com/deepsee/kpi" ]
{
<kpi xmlns="http://www.intersystems.com/deepsee/kpi" name="Pharma/SC/KPI/Livraisons" displayName="SC - Livraisons : ponctualité par rapport à la date promise" sourceType="mdx"
 mdx="SELECT {[MEASURES].[%COUNT]} ON 0, NON EMPTY [actualVsCommittedDelivery].[status].Members ON 1 FROM [SalesShipmentCube]"
 caption="Ponctualité">
  <property name="Expeditions" displayName="Expéditions" columnNo="1" format="#,##0"/>
</kpi>
}

}
