/// Réponse d'une application financière simulée (et du processus BPL de contrôle de fonds).
/// <property>Code</property> vaut OK ou KO ; en cas de KO, Motif / MotifLibelle / Etape disent pourquoi la commande est rejetée.
Class Pharma.Fin.Rep Extends Ens.Response
{

Property Code As %String(MAXLEN = 4) [ InitialExpression = "OK" ];

Property Decision As %String(MAXLEN = 20);

Property Motif As %String(MAXLEN = 30);

Property MotifLibelle As %String(MAXLEN = 120);

Property Etape As %String(MAXLEN = 40);

Property Budget As %Numeric(SCALE = 2);

Property Engage As %Numeric(SCALE = 2);

Property Reste As %Numeric(SCALE = 2);

/// Besoin projeté jusqu'à la fin de l'année (€), calculé par l'application Trésorerie.
Property Besoin As %Numeric(SCALE = 2);

}
