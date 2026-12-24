/// Processus BPL graphique (Business Process Designer : Interoperability > Build > Business Processes) : contrôle de fonds d'une commande avant son enregistrement.
/// Il interroge des opérations (BO) qui simulent des applications financières gérant les clients et filiales en budget global par année, pour valider la disposition
/// continuelle de fonds dans l'année. Chaque étape ne s'exécute que si la précédente a répondu OK :
///
///   1. « Comptes clients » (<class>Pharma.Fin.ComptesBO</class>) : compte actif ? commande sous le plafond du client ? sinon rejet COMPTE_SUSPENDU / PLAFOND_COMMANDE ;
///   2. « Budget global » (<class>Pharma.Fin.BudgetBO</class>) : le montant tient-il dans le reste du budget annuel ? sinon rejet BUDGET_ANNUEL ;
///   3. « Trésorerie » (<class>Pharma.Fin.TresorerieBO</class>) : après la commande, le reste couvre-t-il la consommation attendue jusqu'au 31 décembre ? sinon rejet TRESORERIE_ANNEE ;
///   4. « Engagement » (BudgetBO, écriture atomique) : réserve le montant sur le budget de l'année (un échec ici est aussi un rejet BUDGET_ANNUEL) ;
///   5. « Journal » (<class>Pharma.Fin.JournalBO</class>) : décision et motif dans <class>Pharma.Fin.Controle</class> (cube PharmaControles).
///
/// La réponse (<class>Pharma.Fin.Rep</class>) porte Code OK / KO et le motif. L'appelant (services PharmaFlux) n'enregistre la commande que si le code est OK :
/// une commande rejetée n'existe pas dans Pharma.Commande, elle est supervisée par le cube PharmaControles (Pilotage > Fonds, tableaux de bord DSW).
Class Pharma.BPL.ControleFonds Extends Ens.BusinessProcessBPL [ ClassType = persistent, ProcedureBlock ]
{

/// BPL Definition
XData BPL [ XMLNamespace = "http://www.intersystems.com/bpl" ]
{
<process language='objectscript' request='Pharma.Fin.Req' response='Pharma.Fin.Rep' height='2400' width='2000' >
<context>
<property name='Code' type='%String' initialexpression='"OK"' />
<property name='Motif' type='%String' />
<property name='MotifLibelle' type='%String' >
<parameters>
<parameter name='MAXLEN' value='200' />
</parameters>
</property>
<property name='Etape' type='%String' />
<property name='Budget' type='%Numeric' initialexpression='0' />
<property name='Engage' type='%Numeric' initialexpression='0' />
<property name='Reste' type='%Numeric' initialexpression='0' />
<property name='Besoin' type='%Numeric' initialexpression='0' />
</context>
<sequence xend='200' yend='2000' >
<trace name='Réception' value='"Contrôle de fonds : pharmacie "_request.Pharmacie_", "_request.Montant_" € HT, canal "_request.Canal' >
<annotation>Trace d'entrée, visible dans la trace visuelle de la session.</annotation>
</trace>
<call name='Comptes clients' target='Fin Comptes clients' async='0' xpos='200' ypos='250' >
<annotation>Application financière n° 1 (simulée) : statut du compte du client / de la filiale et plafond par commande. Rejets : compte suspendu, plafond dépassé.</annotation>
<request type='Pharma.Fin.Req' >
<assign property='callrequest.Pharmacie' value='request.Pharmacie' action='set' />
<assign property='callrequest.Canal' value='request.Canal' action='set' />
<assign property='callrequest.Montant' value='request.Montant' action='set' />
<assign property='callrequest.Annee' value='request.Annee' action='set' />
</request>
<response type='Pharma.Fin.Rep' >
<assign property='context.Code' value='callresponse.Code' action='set' />
<assign property='context.Motif' value='callresponse.Motif' action='set' />
<assign property='context.MotifLibelle' value='callresponse.MotifLibelle' action='set' />
<assign property='context.Etape' value='callresponse.Etape' action='set' />
<assign property='context.Budget' value='callresponse.Budget' action='set' />
<assign property='context.Engage' value='callresponse.Engage' action='set' />
<assign property='context.Reste' value='callresponse.Reste' action='set' />
</response>
</call>
<if name='Compte et plafond acceptés ?' condition='context.Code="OK"' xpos='200' ypos='350' xend='200' yend='1500' >
<true>
<call name='Budget global (consultation)' target='Fin Budget global' async='0' xpos='335' ypos='500' >
<annotation>Application financière n° 2 (simulée) : budget global annuel du client / de la filiale. Le montant doit tenir dans ce qui reste du budget de l'année.</annotation>
<request type='Pharma.Fin.Req' >
<assign property='callrequest.Pharmacie' value='request.Pharmacie' action='set' />
<assign property='callrequest.Canal' value='request.Canal' action='set' />
<assign property='callrequest.Montant' value='request.Montant' action='set' />
<assign property='callrequest.Annee' value='request.Annee' action='set' />
</request>
<response type='Pharma.Fin.Rep' >
<assign property='context.Code' value='callresponse.Code' action='set' />
<assign property='context.Motif' value='callresponse.Motif' action='set' />
<assign property='context.MotifLibelle' value='callresponse.MotifLibelle' action='set' />
<assign property='context.Etape' value='callresponse.Etape' action='set' />
<assign property='context.Budget' value='callresponse.Budget' action='set' />
<assign property='context.Engage' value='callresponse.Engage' action='set' />
<assign property='context.Reste' value='callresponse.Reste' action='set' />
</response>
</call>
<if name='Budget annuel suffisant ?' condition='context.Code="OK"' xpos='335' ypos='600' xend='335' yend='1350' >
<true>
<call name='Trésorerie (fonds jusqu en fin d année)' target='Fin Tresorerie' async='0' xpos='470' ypos='750' >
<annotation>Application financière n° 3 (simulée) : disposition continuelle de fonds. Après cette commande, le reste du budget doit couvrir la consommation attendue jusqu'au 31 décembre (cadence de l'année en cours × jours restants).</annotation>
<request type='Pharma.Fin.Req' >
<assign property='callrequest.Pharmacie' value='request.Pharmacie' action='set' />
<assign property='callrequest.Canal' value='request.Canal' action='set' />
<assign property='callrequest.Montant' value='request.Montant' action='set' />
<assign property='callrequest.Annee' value='request.Annee' action='set' />
</request>
<response type='Pharma.Fin.Rep' >
<assign property='context.Code' value='callresponse.Code' action='set' />
<assign property='context.Motif' value='callresponse.Motif' action='set' />
<assign property='context.MotifLibelle' value='callresponse.MotifLibelle' action='set' />
<assign property='context.Etape' value='callresponse.Etape' action='set' />
<assign property='context.Budget' value='callresponse.Budget' action='set' />
<assign property='context.Engage' value='callresponse.Engage' action='set' />
<assign property='context.Reste' value='callresponse.Reste' action='set' />
<assign property='context.Besoin' value='callresponse.Besoin' action='set' />
</response>
</call>
<if name='Fonds garantis toute l année ?' condition='context.Code="OK"' xpos='470' ypos='850' xend='470' yend='1250' >
<true>
<call name='Engagement du budget' target='Fin Budget global' async='0' xpos='605' ypos='1000' >
<annotation>Réservation atomique du montant sur le budget annuel (UPDATE conditionnel) : deux commandes simultanées ne peuvent pas dépasser l'enveloppe. Si la réservation échoue, la commande est rejetée.</annotation>
<request type='Pharma.Fin.Engagement' >
<assign property='callrequest.Pharmacie' value='request.Pharmacie' action='set' />
<assign property='callrequest.Canal' value='request.Canal' action='set' />
<assign property='callrequest.Montant' value='request.Montant' action='set' />
<assign property='callrequest.Annee' value='request.Annee' action='set' />
</request>
<response type='Pharma.Fin.Rep' >
<assign property='context.Code' value='callresponse.Code' action='set' />
<assign property='context.Motif' value='callresponse.Motif' action='set' />
<assign property='context.MotifLibelle' value='callresponse.MotifLibelle' action='set' />
<assign property='context.Etape' value='callresponse.Etape' action='set' />
<assign property='context.Budget' value='callresponse.Budget' action='set' />
<assign property='context.Engage' value='callresponse.Engage' action='set' />
<assign property='context.Reste' value='callresponse.Reste' action='set' />
</response>
</call>
</true>
</if>
</true>
</if>
</true>
</if>
<call name='Journal des contrôles' target='Fin Journal controles' async='0' xpos='200' ypos='1600' >
<annotation>Écrit la décision (acceptée ou rejetée, avec le motif) dans Pharma.Fin.Controle : source du cube PharmaControles, supervisé dans les tableaux de bord et le Pilotage.</annotation>
<request type='Pharma.Fin.Req' >
<assign property='callrequest.Pharmacie' value='request.Pharmacie' action='set' />
<assign property='callrequest.Canal' value='request.Canal' action='set' />
<assign property='callrequest.Montant' value='request.Montant' action='set' />
<assign property='callrequest.Annee' value='request.Annee' action='set' />
<assign property='callrequest.Code' value='context.Code' action='set' />
<assign property='callrequest.Motif' value='context.Motif' action='set' />
<assign property='callrequest.MotifLibelle' value='context.MotifLibelle' action='set' />
<assign property='callrequest.Etape' value='context.Etape' action='set' />
<assign property='callrequest.Reste' value='context.Reste' action='set' />
</request>
<response type='Pharma.Fin.Rep' />
</call>
<assign name='Code' property='response.Code' value='context.Code' action='set' xpos='200' ypos='1700' />
<assign name='Décision' property='response.Decision' value='$SELECT(context.Code="OK":"Acceptée",1:"Rejetée")' action='set' xpos='200' ypos='1800' />
<assign name='Motif' property='response.Motif' value='context.Motif' action='set' xpos='200' ypos='1900' />
<assign name='Libellé du motif' property='response.MotifLibelle' value='context.MotifLibelle' action='set' xpos='200' ypos='2000' />
<assign name='Application' property='response.Etape' value='context.Etape' action='set' xpos='200' ypos='2100' />
<assign name='Budget' property='response.Budget' value='context.Budget' action='set' xpos='200' ypos='2200' />
<assign name='Reste' property='response.Reste' value='context.Reste' action='set' xpos='200' ypos='2300' />
</sequence>
</process>
}

Storage Default
{
<Type>%Storage.Persistent</Type>
}

}
