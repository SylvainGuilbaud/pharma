/// Cube de supervision des contrôles de fonds : un fait = une commande contrôlée par le processus BPL <class>Pharma.BPL.ControleFonds</class> (acceptée ou rejetée).
/// Sert à superviser les commandes rejetées : par motif, application financière, groupement, pharmacie, canal et période.
/// Tenu à jour en temps réel par le trigger de <class>Pharma.Fin.Controle</class> (<class>Pharma.CubeSync</class>).
Class Pharma.Cube.Controles Extends %DeepSee.CubeDefinition [ DependsOn = Pharma.Fin.Controle, ProcedureBlock ]
{

XData Cube [ XMLNamespace = "http://www.intersystems.com/deepsee" ]
{
<cube xmlns="http://www.intersystems.com/deepsee" name="PharmaControles" displayName="Pharma - Contrôles de fonds" description="Commandes contrôlées par les applications financières : acceptées ou rejetées, avec le motif du rejet." sourceClass="Pharma.Fin.Controle" nullReplacement="Non renseigné" countMeasureName="Controles" countMeasureCaption="Commandes contrôlées" defaultListing="Détail">
  <dimension name="Date" displayName="Date du contrôle" sourceProperty="DateHeure" type="time" calendar="gregorian" hasAll="true" allCaption="Toutes les dates">
    <hierarchy name="H1">
      <level name="Annee" displayName="Année" timeFunction="Year"/>
      <level name="Mois" displayName="Mois" timeFunction="MonthYear"/>
      <level name="Jour" displayName="Jour" timeFunction="DayMonthYear"/>
    </hierarchy>
  </dimension>
  <dimension name="Heure" displayName="Heure du contrôle" type="data" hasAll="true" allCaption="Toutes les heures">
    <hierarchy name="H1">
      <level name="Heure" displayName="Heure" sourceExpression="$EXTRACT(%source.DateHeure,12,13)_&quot;h&quot;"/>
      <level name="HeureMinute" displayName="Heure:minute" sourceExpression="$EXTRACT(%source.DateHeure,12,16)"/>
    </hierarchy>
  </dimension>
  <dimension name="Decision" displayName="Décision" type="data" hasAll="true" allCaption="Toutes les décisions">
    <hierarchy name="H1">
      <level name="Decision" displayName="Décision" sourceProperty="Decision"/>
    </hierarchy>
  </dimension>
  <dimension name="Motif" displayName="Motif de rejet" type="data" hasAll="true" allCaption="Tous les motifs">
    <hierarchy name="H1">
      <level name="Motif" displayName="Motif" sourceExpression="##class(Pharma.Fin.Setup).LibelleCourt(%source.Motif)"/>
    </hierarchy>
  </dimension>
  <dimension name="Etape" displayName="Application financière" type="data" hasAll="true" allCaption="Toutes les applications">
    <hierarchy name="H1">
      <level name="Etape" displayName="Application" sourceExpression="$SELECT(%source.Etape=&quot;&quot;:&quot;Aucune (acceptée)&quot;,1:%source.Etape)"/>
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
  <dimension name="Canal" displayName="Canal de commande" type="data" hasAll="true" allCaption="Tous les canaux">
    <hierarchy name="H1">
      <level name="Canal" displayName="Canal" sourceProperty="Canal"/>
    </hierarchy>
  </dimension>
  <measure name="Rejets" displayName="Commandes rejetées" sourceProperty="Rejet" aggregate="SUM" type="integer" formatString="#,##0"/>
  <measure name="MontantControle" displayName="Montant contrôlé (€)" sourceProperty="Montant" aggregate="SUM" type="number" formatString="#,##0"/>
  <measure name="MontantRejete" displayName="Montant rejeté (€)" sourceProperty="MontantRejete" aggregate="SUM" type="number" formatString="#,##0"/>
  <calculatedMember name="TauxRejet" displayName="Taux de rejet (%)" dimension="MEASURES" valueExpression="IIF([MEASURES].[Controles]=0,0,[MEASURES].[Rejets]*100/[MEASURES].[Controles])" formatString="#,##0.0"/>
  <listing name="Détail" displayName="Détail" fieldList="%ID AS &quot;N° contrôle&quot;,DateHeure AS &quot;Date et heure&quot;,Pharmacie-&gt;Nom AS &quot;Pharmacie&quot;,Pharmacie-&gt;Groupement AS &quot;Groupement&quot;,Canal AS &quot;Canal&quot;,Montant AS &quot;Montant €&quot;,Decision AS &quot;Décision&quot;,Motif AS &quot;Code motif&quot;,MotifLibelle AS &quot;Motif&quot;,Etape AS &quot;Application&quot;,Reste AS &quot;Reste budget €&quot;,Session AS &quot;Session trace&quot;" orderBy="DateHeure DESC"/>
</cube>
}

}
