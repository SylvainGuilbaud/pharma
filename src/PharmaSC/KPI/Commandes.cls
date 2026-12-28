/// KPI « Commandes clients par statut (Supply Chain Orchestrator) » — type MDX sur le cube <b>SalesOrderCube</b> de Supply Chain Orchestrator (namespace SC). SC_Data.SalesOrder : une ligne par commande de Pharma.Commande (statut Closed = livrée).
/// Appel API : <code>POST /api/deepsee/v3/SC/Data/KPIExecute {"KPI":"Pharma/SC/KPI/Commandes"}</code>
/// Classe compilée dans le namespace SC (scripts/bootstrap-pharma.sh) : les cubes SC.Core.Analytics.Cube.* n'existent que là.
Class PharmaSC.KPI.Commandes Extends %DeepSee.KPI
{

XData KPI [ XMLNamespace = "http://www.intersystems.com/deepsee/kpi" ]
{
<kpi xmlns="http://www.intersystems.com/deepsee/kpi" name="Pharma/SC/KPI/Commandes" displayName="SC - Commandes clients par statut (Supply Chain Orchestrator)" sourceType="mdx"
 mdx="SELECT {[MEASURES].[%COUNT],[MEASURES].[totalOrderValue],[MEASURES].[averageOrderValue]} ON 0, NON EMPTY [orderStatus].[orderStatus].Members ON 1 FROM [SalesOrderCube]"
 caption="Statut">
  <property name="Commandes" displayName="Commandes" columnNo="1" format="#,##0"/>
  <property name="Valeur" displayName="Valeur des commandes (€)" columnNo="2" format="#,##0"/>
  <property name="Moyenne" displayName="Valeur moyenne (€)" columnNo="3" format="#,##0.00"/>
</kpi>
}

}
