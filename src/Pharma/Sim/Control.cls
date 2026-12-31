/// Pilotage des flux simulés du distributeur. Les flux eux-mêmes sont des composants d'interopérabilité écrits avec pyprod
/// (pyprod/PharmaFlux.py, production <code>PharmaFlux.PharmaProduction</code>) : cette classe ne contient que ce qui leur est commun,
/// le coefficient de charge, la vitesse de la logistique, les compteurs et l'avancement des commandes.
/// <example>Do ##class(Pharma.Sim.Control).Status()
/// Do ##class(Pharma.Sim.Control).Configurer(3,4)   // trois fois plus de commandes, logistique quatre fois plus rapide</example>
Class Pharma.Sim.Control
{

/// Durées moyennes, en secondes, passées dans chaque statut avant d'avancer (divisées par la vitesse).
Parameter DELAIPREPARATION = 20;

Parameter DELAIEXPEDITION = 30;

Parameter DELAILIVRAISON = 60;

/// Écart minimal, en secondes, entre deux messages simulés (tous services confondus) : pas plus d'un message toutes les 15 secondes.
Parameter INTERVALLEMESSAGE = 15;

/// Écart minimal, en secondes, entre deux nouvelles commandes aléatoires (tous canaux confondus) : au plus une commande toutes les 15 secondes.
Parameter INTERVALLECOMMANDE = 15;

/// Écart minimal, en secondes, entre deux messages de workflow simulés : au plus un toutes les 15 minutes.
Parameter INTERVALLEWORKFLOW = 900;

/// Simulation activée ? Toujours : les changements d'état sont automatiques et ne sont plus pilotables par l'utilisateur (plus d'interrupteur dans l'UI).
ClassMethod Actif() As %Boolean
{
	Quit 1
}

/// Contournement de la dotation globale : si activé, le contrôle de fonds (BPL Pharma.BPL.ControleFonds) accepte toutes les commandes sans engager de budget,
/// pour que tous les scénarios de démonstration aboutissent même quand le budget annuel est épuisé. Désactivé par défaut.
ClassMethod FondsContournes() As %Boolean
{
	Quit +$GET(^Pharma.Sim("ContournerFonds"),0)
}

ClassMethod ContournerFonds(pOui As %Boolean = 1)
{
	Set ^Pharma.Sim("ContournerFonds")=+pOui
}

/// Mode « changements d'état seulement » (activé par défaut) : le simulateur ne crée plus ni commande, ni réception, ni message de workflow ;
/// il se contente de faire avancer les commandes existantes (Reçue > Préparée > Expédiée > Livrée). Désactiver avec <code>Do ##class(Pharma.Sim.Control).StatutsSeulement(0)</code>.
ClassMethod StatutsSeulement(pOui As %Boolean) As %Boolean
{
	If $DATA(pOui) Set ^Pharma.Sim("StatutsSeuls")=+pOui
	Quit +$GET(^Pharma.Sim("StatutsSeuls"),1)
}

ClassMethod Demarrer()
{
	Set ^Pharma.Sim("Actif")=1
}

ClassMethod Arreter()
{
	Set ^Pharma.Sim("Actif")=0
}

/// Garde-fou commun à tous les services simulés : renvoie 1 (et réserve le créneau) si la simulation est active et si le délai depuis le dernier message
/// est écoulé. pType "message" : 15 s entre deux messages ; "commande" : une nouvelle commande aléatoire toutes les 15 s (comme tout message) ; "workflow" : un message de workflow par quart d'heure (il compte aussi comme message).
ClassMethod Autoriser(pType As %String = "message") As %Boolean
{
	If '..Actif() Quit 0
	If ..StatutsSeulement() Quit 0
	Set tNow=$PIECE($ZTIMESTAMP,",",1)*86400+$PIECE($ZTIMESTAMP,",",2)
	Lock +^Pharma.Sim("Garde"):5
	If '$TEST Quit 0
	Set tOk=0
	If (tNow-$GET(^Pharma.Sim("Dernier","message"),0))>=..#INTERVALLEMESSAGE {
		If ((pType'="workflow")||((tNow-$GET(^Pharma.Sim("Dernier","workflow"),0))>=..#INTERVALLEWORKFLOW))&&((pType'="commande")||((tNow-$GET(^Pharma.Sim("Dernier","commande"),0))>=..#INTERVALLECOMMANDE)) {
			Set ^Pharma.Sim("Dernier","message")=tNow
			If pType="commande" Set ^Pharma.Sim("Dernier","commande")=tNow
			If pType="workflow" Set ^Pharma.Sim("Dernier","workflow")=tNow
			Set tOk=1
		}
	}
	Lock -^Pharma.Sim("Garde")
	// projection PHARMA -> Supply Chain Orchestrator (SC_Data.*) : au plus une fois toutes les 15 s, jamais bloquante
	If tOk Do ##class(Pharma.SC.Projection).Declencher()
	Quit tOk
}

/// pCharge : coefficient appliqué à la cadence de tous les services de commandes (1 = cadence réglée dans la production).
/// pVitesse : 1 = durées normales entre statuts ; 4 = quatre fois plus vite.
ClassMethod Configurer(pCharge As %Numeric = 1, pVitesse As %Numeric = 1)
{
	Set ^Pharma.Sim("Charge")=pCharge,^Pharma.Sim("Vitesse")=pVitesse
	Write "Charge x",pCharge,", logistique x",pVitesse,!
}

ClassMethod Charge() As %Numeric
{
	Quit +$GET(^Pharma.Sim("Charge"),1)
}

/// Compteur de la supervision (incrément atomique).
ClassMethod Inc(pNom As %String, pN As %Integer = 1)
{
	Do $INCREMENT(^Pharma.Sim("Stats",pNom),pN)
}

ClassMethod Status()
{
	Write "Simulation : ",$SELECT(..Actif():"active",1:"arrêtée"),"  (au plus 1 commande / ",..#INTERVALLECOMMANDE," s, 1 message / ",..#INTERVALLEMESSAGE," s, 1 workflow / ",..#INTERVALLEWORKFLOW," s)",!
	Write "Charge : x",..Charge(),"  vitesse logistique : x",+$GET(^Pharma.Sim("Vitesse"),1),!
	Write "Commandes créées : ",+$GET(^Pharma.Sim("Stats","Commandes")),"  statuts avancés : ",+$GET(^Pharma.Sim("Stats","Avances")),"  réceptions fournisseurs : ",+$GET(^Pharma.Sim("Stats","Receptions")),!
}

/// Commandes restées assez longtemps dans leur statut (durée moyenne, avec aléa, divisée par la vitesse) : tableau JSON de
/// <code>{"commande": ID, "de": statut actuel, "vers": statut suivant, "session": session de la trace du message de commande initial}</code>.
/// Le flux logistique (<code>PharmaFlux.LogistiqueBS</code>) envoie un message par commande dans la session de sa commande initiale :
/// le Visual Trace d'une commande se complète ainsi à chaque changement d'état (Reçue > Préparée > Expédiée > Livrée).
ClassMethod CommandesAAvancer() As %DynamicArray
{
	Set tVitesse=+$GET(^Pharma.Sim("Vitesse"),1)
	If tVitesse<=0 Set tVitesse=1
	Set tListe=[],tNow=$ZDATETIMEH($ZDATETIME($NOW(),3,1,3),3)
	Set tRS=##class(%SQL.Statement).%ExecDirect(,"SELECT ID, Statut, MajStatut, Session FROM Pharma.Commande WHERE Statut <> 'Livrée' AND DateHeure >= ?",$ZDATETIME($NOW()-1,3,1,3))
	While tRS.%Next() {
		Set tDe=tRS.%Get("Statut")
		Set tDelai=$CASE(tDe,"Reçue":..#DELAIPREPARATION,"Préparée":..#DELAIEXPEDITION,:..#DELAILIVRAISON)
		Set tDelai=(tDelai*(0.5+($RANDOM(100)/100)))/tVitesse
		Set tMaj=$ZDATETIMEH(tRS.%Get("MajStatut"),3)
		Set tEcoule=(($PIECE(tNow,",",1)-$PIECE(tMaj,",",1))*86400)+($PIECE(tNow,",",2)-$PIECE(tMaj,",",2))
		If tEcoule>=tDelai {
			Do tListe.%Push({"commande":(tRS.%GetData(1)),"de":(tDe),"vers":($CASE(tDe,"Reçue":"Préparée","Préparée":"Expédiée",:"Livrée")),"session":(+tRS.%Get("Session"))})
		}
	}
	Quit tListe
}

/// Fait avancer d'un statut les commandes dues, directement (sans passer par la production). Retourne leur nombre.
ClassMethod AvancerCommandes() As %Integer
{
	Set tListe=..CommandesAAvancer(),tN=0
	For i=0:1:tListe.%Size()-1 { Do ##class(Pharma.Service).Avancer(tListe.%Get(i).commande) Set tN=tN+1 }
	If tN Do ..Inc("Avances",tN)
	Quit tN
}

}
