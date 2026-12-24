/// Journal des contrôles de fonds : une ligne par commande contrôlée par le processus BPL <class>Pharma.BPL.ControleFonds</class>, acceptée ou rejetée.
/// Les commandes rejetées n'existent PAS dans <class>Pharma.Commande</class> : ce journal est leur seule trace (avec la session de la trace visuelle).
/// Source du cube PharmaControles (supervision des rejets), tenu à jour en temps réel.
Class Pharma.Fin.Controle Extends %Persistent
{

Property Pharmacie As Pharma.Pharmacie [ Required ];

Property DateHeure As %TimeStamp [ Required ];

Property Annee As %Integer;

Property Canal As %String(MAXLEN = 20);

/// Montant HT estimé de la commande contrôlée.
Property Montant As %Numeric(SCALE = 2);

Property Decision As %String(VALUELIST = ",Acceptée,Rejetée");

/// 1 si la commande est rejetée (somme = nombre de rejets dans le cube).
Property Rejet As %Integer [ InitialExpression = 0 ];

/// Montant de la commande si elle est rejetée, sinon 0.
Property MontantRejete As %Numeric(SCALE = 2) [ InitialExpression = 0 ];

/// Code du motif de rejet (COMPTE_SUSPENDU, PLAFOND_COMMANDE, BUDGET_ANNUEL, TRESORERIE_ANNEE, FINANCE_INDISPO) ; vide si acceptée.
Property Motif As %String(MAXLEN = 30);

Property MotifLibelle As %String(MAXLEN = 120);

/// Application financière qui a rendu la décision (Comptes clients, Budget global, Trésorerie).
Property Etape As %String(MAXLEN = 40);

/// Reste du budget annuel après la commande (si acceptée) ou avant (si rejetée).
Property Reste As %Numeric(SCALE = 2);

/// Session de la trace visuelle du contrôle.
Property Session As %Integer;

Index PharmacieIdx On Pharmacie [ Type = bitmap ];

Index DecisionIdx On Decision [ Type = bitmap ];

Index DateIdx On DateHeure;

Trigger CubeInsert [ Event = INSERT, Foreach = row/object, Time = AFTER ]
{
	Do ##class(Pharma.CubeSync).Process("PharmaControles",{ID})
}

}
