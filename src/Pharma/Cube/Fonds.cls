/// Cube des fonds disponibles : un fait = le budget annuel d'un client / d'une filiale (pharmacie) pour une année. Budget, engagé, reste et pourcentage consommé,
/// par groupement, région, département et pharmacie. Tenu à jour en temps réel : chaque commande acceptée par le contrôle de fonds met à jour le fait de sa pharmacie
/// (trigger de <class>Pharma.Fin.Budget</class>, <class>Pharma.CubeSync</class>). Alimente la jauge « reste dans l'année » du Pilotage et des tableaux de bord.
Class Pharma.Cube.Fonds Extends %DeepSee.CubeDefinition [ DependsOn = Pharma.Fin.Budget, ProcedureBlock ]
{

XData Cube [ XMLNamespace = "http://www.intersystems.com/deepsee" ]
{
<cube xmlns="http://www.intersystems.com/deepsee" name="PharmaFonds" displayName="Pharma - Fonds" description="Budgets annuels des clients et filiales : engagé, reste disponible et pourcentage consommé." sourceClass="Pharma.Fin.Budget" nullReplacement="Non renseigné" countMeasureName="Comptes" countMeasureCaption="Comptes clients" defaultListing="Détail">
  <dimension name="Annee" displayName="Année budgétaire" type="data" hasAll="true" allCaption="Toutes les années">
    <hierarchy name="H1">
      <level name="Annee" displayName="Année" sourceProperty="Annee"/>
    </hierarchy>
  </dimension>
  <dimension name="Pharmacie" displayName="Client / filiale" type="data" hasAll="true" allCaption="Tous les clients">
    <hierarchy name="H1">
      <level name="Region" displayName="Région" sourceExpression="%source.Pharmacie.Region"/>
      <level name="Departement" displayName="Département" sourceExpression="%source.Pharmacie.Departement"/>
      <level name="Pharmacie" displayName="Pharmacie" sourceExpression="%source.Pharmacie.Nom_&quot; (&quot;_%source.Pharmacie.Ville_&quot;)&quot;"/>
    </hierarchy>
  </dimension>
  <dimension name="Groupement" displayName="Groupement" type="data" hasAll="true" allCaption="Tous les groupements">
    <hierarchy name="H1">
      <level name="Groupement" displayName="Groupement" sourceExpression="%source.Pharmacie.Groupement"/>
    </hierarchy>
  </dimension>
  <dimension name="Compte" displayName="Statut du compte" type="data" hasAll="true" allCaption="Tous les statuts">
    <hierarchy name="H1">
      <level name="Statut" displayName="Statut du compte" sourceProperty="StatutCompte"/>
    </hierarchy>
  </dimension>
  <measure name="Budget" displayName="Budget annuel (€)" sourceProperty="BudgetAnnuel" aggregate="SUM" type="number" formatString="#,##0"/>
  <measure name="Engage" displayName="Engagé (€)" sourceProperty="Engage" aggregate="SUM" type="number" formatString="#,##0"/>
  <measure name="Reste" displayName="Reste disponible (€)" sourceExpression="%source.BudgetAnnuel-%source.Engage" aggregate="SUM" type="number" formatString="#,##0"/>
  <calculatedMember name="PctConso" displayName="% consommé" dimension="MEASURES" valueExpression="IIF([MEASURES].[Budget]=0,0,[MEASURES].[Engage]*100/[MEASURES].[Budget])" formatString="#,##0.0"/>
  <calculatedMember name="PctReste" displayName="% restant" dimension="MEASURES" valueExpression="IIF([MEASURES].[Budget]=0,0,[MEASURES].[Reste]*100/[MEASURES].[Budget])" formatString="#,##0.0"/>
  <listing name="Détail" displayName="Détail" fieldList="%ID AS &quot;N° budget&quot;,Annee AS &quot;Année&quot;,Pharmacie-&gt;Nom AS &quot;Pharmacie&quot;,Pharmacie-&gt;Ville AS &quot;Ville&quot;,Pharmacie-&gt;Groupement AS &quot;Groupement&quot;,StatutCompte AS &quot;Compte&quot;,BudgetAnnuel AS &quot;Budget €&quot;,Engage AS &quot;Engagé €&quot;,BudgetAnnuel-Engage AS &quot;Reste €&quot;,PlafondCommande AS &quot;Plafond commande €&quot;" orderBy="Pharmacie-&gt;Nom"/>
</cube>
}

}
