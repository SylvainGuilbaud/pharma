/// Budget global annuel d'un client (pharmacie) ou d'une filiale, tel que le tient l'application financière simulée (<class>Pharma.Fin.BudgetBO</class>).
/// <property>Engage</property> cumule les commandes acceptées de l'année : le reste disponible est <code>BudgetAnnuel - Engage</code>.
/// Une ligne par pharmacie et par année ; la ligne de l'année suivante est créée au premier contrôle (<method>Pharma.Fin.Setup:Assurer</method>).
/// Tenu à jour en temps réel dans le cube PharmaFonds (<class>Pharma.CubeSync</class>).
Class Pharma.Fin.Budget Extends %Persistent
{

Property Pharmacie As Pharma.Pharmacie [ Required ];

Property Annee As %Integer [ Required ];

/// Enveloppe annuelle (€ HT) accordée au client / à la filiale.
Property BudgetAnnuel As %Numeric(SCALE = 2) [ Required ];

/// Montant déjà engagé dans l'année (€ HT) : historique de l'année puis commandes acceptées par le contrôle de fonds.
Property Engage As %Numeric(SCALE = 2) [ InitialExpression = 0 ];

/// Montant maximal d'une commande (application Comptes clients).
Property PlafondCommande As %Numeric(SCALE = 2) [ InitialExpression = 5000 ];

/// Un compte suspendu (impayé, contentieux) ne peut plus commander.
Property StatutCompte As %String(VALUELIST = ",Actif,Suspendu") [ InitialExpression = "Actif" ];

Index UneLigne On (Pharmacie, Annee) [ Unique ];

Index AnneeIdx On Annee [ Type = bitmap ];

Trigger CubeInsert [ Event = INSERT, Foreach = row/object, Time = AFTER ]
{
	Do ##class(Pharma.CubeSync).Process("PharmaFonds",{ID})
}

Trigger CubeUpdate [ Event = UPDATE, Foreach = row/object, Time = AFTER ]
{
	Do ##class(Pharma.CubeSync).Process("PharmaFonds",{ID})
}

}
