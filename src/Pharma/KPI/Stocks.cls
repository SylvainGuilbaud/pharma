/// KPI « Stocks sous le seuil » — type SQL : le KPI exécute une requête SQL opérationnelle (hors cube, donc toujours à l'instant),
/// une ligne = un entrepôt. Utile pour des indicateurs qui doivent refléter l'état courant, sans attendre la synchronisation d'un cube.
/// Appel API : <code>POST /api/deepsee/v3/PHARMA/Data/KPIExecute {"KPI":"Pharma/KPI/Stocks"}</code>
Class Pharma.KPI.Stocks Extends %DeepSee.KPI
{

XData KPI [ XMLNamespace = "http://www.intersystems.com/deepsee/kpi" ]
{
<kpi xmlns="http://www.intersystems.com/deepsee/kpi" name="Pharma/KPI/Stocks" displayName="Pharma - Stocks sous le seuil par entrepôt" sourceType="sql"
 sql="SELECT e.Nom, COUNT(*) AS Lignes, SUM(CASE WHEN s.Quantite &lt; s.Seuil THEN 1 ELSE 0 END) AS SousSeuil, SUM(s.Quantite) AS Boites FROM Pharma.StockCourant s JOIN Pharma.Entrepot e ON s.Entrepot = e.ID GROUP BY e.Nom ORDER BY e.Nom"
 caption="Entrepôt">
  <property name="Lignes" displayName="Références en stock" columnNo="2" format="#,##0"/>
  <property name="SousSeuil" displayName="Sous le seuil de réapprovisionnement" columnNo="3" format="#,##0"/>
  <property name="Boites" displayName="Boîtes en stock" columnNo="4" format="#,##0"/>
</kpi>
}

}
