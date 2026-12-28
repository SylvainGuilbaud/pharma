/// KPI « Réceptions fournisseurs : ponctualité » — type MDX sur le cube <b>SupplyShipmentCube</b> de Supply Chain Orchestrator (namespace SC). SC_Data.SupplyShipment : réceptions fournisseurs (mouvements de stock de type Réception).
/// Appel API : <code>POST /api/deepsee/v3/SC/Data/KPIExecute {"KPI":"Pharma/SC/KPI/Approvisionnements"}</code>
/// Classe compilée dans le namespace SC (scripts/bootstrap-pharma.sh) : les cubes SC.Core.Analytics.Cube.* n'existent que là.
Class PharmaSC.KPI.Approvisionnements Extends %DeepSee.KPI
{

XData KPI [ XMLNamespace = "http://www.intersystems.com/deepsee/kpi" ]
{
<kpi xmlns="http://www.intersystems.com/deepsee/kpi" name="Pharma/SC/KPI/Approvisionnements" displayName="SC - Réceptions fournisseurs : ponctualité" sourceType="mdx"
 mdx="SELECT {[MEASURES].[%COUNT]} ON 0, NON EMPTY [actualVsCommittedDelivery].[status].Members ON 1 FROM [SupplyShipmentCube]"
 caption="Ponctualité">
  <property name="Receptions" displayName="Réceptions" columnNo="1" format="#,##0"/>
</kpi>
}

}
