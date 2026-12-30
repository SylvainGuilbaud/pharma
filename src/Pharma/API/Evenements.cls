/// Événements de l'application web /csp/pharma (EventClass) : protège les pivots affichés dans l'Analyzer depuis le portail PHARMA.
/// L'Analyzer (Zen) appelle ses méthodes serveur par POST sur %CSP.Broker.cls (WARG_2 = nom de la méthode) : l'enregistrement (SavePivotTable) et la
/// suppression (DeletePivotTable) d'un pivot sont refusés pour tous, quel que soit le chemin d'accès (portail, nouvelle fenêtre, appel direct).
/// Le contrôle a lieu avant l'authentification (l'utilisateur n'est pas encore connu à ce stade) : il n'y a donc pas d'exception pour les administrateurs ;
/// les pivots se maintiennent dans le dépôt (src/Pharma/Analytics, importés par bootstrap-pharma.sh) ou par terminal.
/// Les pivots créés à la demande par le portail (« Pharma/Questions », POST /pharma/api/pivot-mdx) ne passent pas par ces méthodes et restent possibles.
Class Pharma.API.Evenements Extends %CSP.SessionEvents
{

/// Méthodes serveur de l'Analyzer qui modifient la bibliothèque de pivots.
Parameter INTERDITES = ",SavePivotTable,DeletePivotTable,";

ClassMethod OnStartRequest() As %Status
{
	If %request.Method'="POST" Quit $$$OK
	If $ZCONVERT(%request.URL,"U")'["CSP.BROKER" Quit $$$OK
	Set tMethode=%request.Get("WARG_2")
	If (tMethode="")||(..#INTERDITES'[(","_tMethode_",")) Quit $$$OK
	Do ##class(%SYS.System).WriteToConsoleLog("PHARMA : "_tMethode_" refusé sur les pivots (Analyzer)",0,0)
	// interrompt le traitement de la requête : le broker ne s'exécute pas
	Quit $$$ERROR($$$AccessDenied)
}

}
