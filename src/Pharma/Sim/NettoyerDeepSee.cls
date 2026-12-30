/// Tâche planifiée « Nettoyage DeepSee PHARMA » : les processus de l'API REST DeepSee (<code>%DeepSee.REST.REST</code>) qui restent en attente (état HANG,
/// « ResultSet GetQueryStatus no status found ») sont terminés. Un tel processus ne rend jamais la main et, tant qu'il existe, les requêtes suivantes se bloquent
/// aussi : les panneaux du portail restent vides. La tâche tourne avec un compte privilégié, ce que l'utilisateur du portail ne peut pas faire.
/// Elle agit dans deux cas : un processus en attente depuis au moins <var>DelaiSecondes</var> secondes, ou une demande immédiate posée par
/// le bouton « Réinitialiser DeepSee » du portail (<code>^Pharma.Sim("NettoyerDeepSee")</code>).
Class Pharma.Sim.NettoyerDeepSee Extends %SYS.Task.Definition
{

Parameter TaskName = "Nettoyage DeepSee PHARMA";

/// Un processus en attente depuis plus longtemps que ce délai est terminé.
Property DelaiSecondes As %Integer [ InitialExpression = 20 ];

Method OnTask() As %Status
{
	// la tâche est relancée chaque minute ; elle surveille pendant 54 s, toutes les 2 s
	For i=1:1:27 {
		Do ..Passer(..DelaiSecondes)
		Hang 2
	}
	Quit $$$OK
}

/// Termine les processus REST DeepSee en attente ; retourne leur nombre.
ClassMethod Passer(pDelai As %Integer = 20) As %Integer
{
	Set tDemande=+$GET(^Pharma.Sim("NettoyerDeepSee")),tNow=$ZHOROLOG,tN=0
	Set tRS=##class(%SQL.Statement).%ExecDirect(,"SELECT Pid FROM %SYS.ProcessQuery WHERE Routine LIKE '%DeepSee.REST%' AND State = 'HANG'")
	Kill tVus
	While tRS.%Next() {
		Set tPid=tRS.%Get("Pid"),tVus(tPid)=""
		If tPid=$JOB Continue
		If '$DATA(^IRIS.Temp.Pharma("Attente",tPid)) Set ^IRIS.Temp.Pharma("Attente",tPid)=tNow
		If tDemande||((tNow-^IRIS.Temp.Pharma("Attente",tPid))>=pDelai) {
			Set tSC=$SYSTEM.Process.Terminate(tPid)
			If tSC Set tN=tN+1 Kill ^IRIS.Temp.Pharma("Attente",tPid)
		}
	}
	// oublie les processus qui ne sont plus en attente
	Set tPid="" For { Set tPid=$ORDER(^IRIS.Temp.Pharma("Attente",tPid)) Quit:tPid=""  If '$DATA(tVus(tPid)) Kill ^IRIS.Temp.Pharma("Attente",tPid) }
	If tDemande Kill ^Pharma.Sim("NettoyerDeepSee")
	If tN {
		Set ^Pharma.Sim("Stats","DeepSeeTermines")=+$GET(^Pharma.Sim("Stats","DeepSeeTermines"))+tN
		Do ##class(%SYS.System).WriteToConsoleLog("Pharma : "_tN_" processus REST DeepSee bloqué(s) terminé(s)",0,0)
	}
	Quit tN
}

}
