/// Demande de contrôle de fonds échangée entre le processus BPL <class>Pharma.BPL.ControleFonds</class> et les opérations des applications financières simulées.
/// En entrée : Pharmacie, Canal, Montant (et Annee, par défaut l'année en cours). Les champs de décision servent à l'écriture du journal.
Class Pharma.Fin.Req Extends Ens.Request
{

Property Pharmacie As %Integer;

Property Canal As %String(MAXLEN = 20);

/// Montant HT estimé de la commande.
Property Montant As %Numeric(SCALE = 2);

/// Année budgétaire (0 = année en cours).
Property Annee As %Integer [ InitialExpression = 0 ];

Property Code As %String(MAXLEN = 4);

Property Motif As %String(MAXLEN = 30);

Property MotifLibelle As %String(MAXLEN = 120);

Property Etape As %String(MAXLEN = 40);

Property Reste As %Numeric(SCALE = 2);

}
