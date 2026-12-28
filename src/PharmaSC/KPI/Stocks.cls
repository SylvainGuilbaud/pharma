/// KPI « Stocks par classe thérapeutique (Supply Chain Orchestrator) » — type MDX sur le cube <b>ProductInventoryCube</b> de Supply Chain Orchestrator (namespace SC). SC_Data.ProductInventory : une ligne par produit et par entrepôt (Pharma.StockCourant).
/// Appel API : <code>POST /api/deepsee/v3/SC/Data/KPIExecute {"KPI":"Pharma/SC/KPI/Stocks"}</code>
/// Classe compilée dans le namespace SC (scripts/bootstrap-pharma.sh) : les cubes SC.Core.Analytics.Cube.* n'existent que là.
Class PharmaSC.KPI.Stocks Extends %DeepSee.KPI
{

XData KPI [ XMLNamespace = "http://www.intersystems.com/deepsee/kpi" ]
{
<kpi xmlns="http://www.intersystems.com/deepsee/kpi" name="Pharma/SC/KPI/Stocks" displayName="SC - Stocks par classe thérapeutique (Supply Chain Orchestrator)" sourceType="mdx"
 mdx="SELECT {[MEASURES].[totalQuantity],[MEASURES].[availableQuantity],[MEASURES].[totalValue]} ON 0, NON EMPTY [productClass].[class].Members ON 1 FROM [ProductInventoryCube]"
 caption="Classe">
  <property name="Quantite" displayName="Quantité en stock" columnNo="1" format="#,##0"/>
  <property name="Disponible" displayName="Quantité disponible" columnNo="2" format="#,##0"/>
  <property name="Valeur" displayName="Valeur du stock (€)" columnNo="3" format="#,##0"/>
</kpi>
}

}
