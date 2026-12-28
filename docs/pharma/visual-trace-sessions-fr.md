# Visual Trace : une commande, une session

*Version anglaise : [visual-trace-sessions.md](visual-trace-sessions.md)*

Dans la démo PHARMA, **une commande et tout ce qui lui arrive ensuite** (contrôle de fonds, enregistrement, validation humaine, préparation, expédition, livraison) apparaissent dans **une seule trace** de Visual Trace. Ce document explique comment c'est obtenu.

![Une commande = une session](visual-trace-session-fr.png)

## Séquence chronologique

![Séquence chronologique d'une commande](visual-trace-sequence-fr.png)

Codes couleur : **bleu** = ouverture de la session (service d'entrée) ; **violet** = contrôle de fonds (BPL et opérations financières) ; **vert** = enregistrement de la commande ; **orange** = logistique (changements de statut rejoués dans la même session). Les flèches pleines sont des requêtes, les flèches pointillées des réponses. Les numéros suivent l'ordre des messages.

## 1. Ce qu'est une session

Dans IRIS Interoperability, chaque message porte un en-tête (`Ens.MessageHeader`) avec un **`SessionId`**. Visual Trace regroupe tous les messages qui ont le même `SessionId`.

- Quand un **Business Service** reçoit une entrée, IRIS ouvre une nouvelle session : son numéro est celui du premier en-tête de message.
- Tout message envoyé ensuite par cet hôte, ou par les process et opérations qui le traitent, **reprend le `SessionId`** du message reçu, qu'il parte en synchrone (`SendRequestSync`) ou en asynchrone (`SendRequestAsync`).
- Un process ou une opération ne crée donc jamais de session : il reste dans celle de son appelant.

Côté pyprod, l'hôte lit sa session avec `self.iris_host_object._SessionId`.

## 2. À la création : tout part du même appel

Le service d'un canal ([`CommandeBS`](../../pyprod/PharmaFlux.py#L102)) traite une commande dans **une seule méthode**, [`OnProcessInput`](../../pyprod/PharmaFlux.py#L108), qui fait deux appels synchrones l'un après l'autre :

1. [`flow.controler_fonds(...)`](../../pyprod/PharmaFlux.py#L117) envoie `Pharma.Fin.Req` au BPL `Pharma.BPL.ControleFonds` par [`sync_call`](../../pyprod/pharma_flow.py#L146) / [`controler_fonds`](../../pyprod/pharma_flow.py#L155). Le BPL appelle les opérations financières (Comptes clients, Budget global, Trésorerie, Engagement, Journal).
2. Si le contrôle est accepté, [`sync_call(self, cibles[0], message)`](../../pyprod/PharmaFlux.py#L121) envoie `CommandeMsg` à [`CommandeBP`](../../pyprod/PharmaFlux.py#L128), qui appelle [`CommandeStoreBO`](../../pyprod/PharmaFlux.py#L142).

Comme `SendRequestSync` attend la réponse, **le contrôle de fonds précède toujours l'enregistrement** ; en cas de rejet, la méthode se termine sans créer `CommandeMsg`. Tous ces messages sont dans la même session, ouverte par le service.

Les autres entrées suivent le même principe : [`ApiBS`](../../pyprod/PharmaFlux.py#L371) (API REST) et le workflow simulé contrôlent les fonds avant tout circuit.

## 3. Où le numéro de session est mémorisé

![Où est mémorisé le numéro de session](visual-trace-memorisation-fr.png)

| Où | Quoi | Code |
|---|---|---|
| `Pharma.Commande.Session` | session qui a créé la commande | [`Commande.cls`](../../src/Pharma/Commande.cls#L15), écrit par [`creer_commande`](../../pyprod/pharma_flow.py#L192) (`UPDATE ... SET Session`, [ligne 201](../../pyprod/pharma_flow.py#L201)) depuis [`CommandeStoreBO`](../../pyprod/PharmaFlux.py#L142) |
| `Pharma.Fin.Controle.Session` | session du contrôle de fonds (alimente le cube PharmaControles) | [`Controle.cls`](../../src/Pharma/Fin/Controle.cls#L38), écrit par [`JournalBO.cls`](../../src/Pharma/Fin/JournalBO.cls#L13) avec `..%SessionId` |
| Tâche de workflow | session de la commande à valider | [`TacheJSON`](../../src/Pharma/API/REST.cls#L474) |
| Réponse de l'API | `session` et `traceUrl` (201, 202, 422) | [`PasserCommande`](../../src/Pharma/API/REST.cls#L395) ; `ApiBS` renvoie la session ([lignes 408 et 415](../../pyprod/PharmaFlux.py#L408)) |
| Interface | lien « 🔍 Ouvrir le Visual Trace » | [`order.ts`](../../pharma-ui/src/app/pages/order.ts#L53) (succès) et [ligne 58](../../pharma-ui/src/app/pages/order.ts#L58) (rejet) |

Le lien pointe vers `EnsPortal.VisualTrace.zen?SESSIONID=<n>&$NAMESPACE=PHARMA` : une même page pour tous les messages de la session.

## 4. Les changements de statut dans la même trace

![Les changements de statut](visual-trace-logistique-fr.png)

La logistique ne naît pas d'un appel du portail : un **timer** ([`LogistiqueAdapter`](../../pyprod/PharmaFlux.py#L193), toutes les 20 s) déclenche [`LogistiqueBS`](../../pyprod/PharmaFlux.py#L206). Sans précaution, chaque passage ouvrirait une nouvelle trace. Le service **rejoue la session d'origine** :

1. [`flow.commandes_a_avancer()`](../../pyprod/pharma_flow.py#L215) renvoie les commandes dont le délai est écoulé, avec leur `session` (lue en base par [`CommandesAAvancer`](../../src/Pharma/Sim/Control.cls#L92)).
2. Pour chacune, [`host._SessionId = str(c["session"])`](../../pyprod/PharmaFlux.py#L218) impose la session de la commande.
3. Le service envoie [`StatutMsg`](../../pyprod/PharmaFlux.py#L168) (`de`, `vers`, lieux de départ et d'arrivée) en synchrone ; [`LogistiqueBP`](../../pyprod/PharmaFlux.py#L227) le transmet à [`LogistiqueBO`](../../pyprod/PharmaFlux.py#L241), qui change le statut (et fait la sortie de stock à l'expédition).
4. Après la boucle, [`host._SessionId = ""`](../../pyprod/PharmaFlux.py#L220) évite qu'un message sans rapport reste rattaché à la dernière commande.

Les délais entre statuts sont définis dans [`Control.cls`](../../src/Pharma/Sim/Control.cls#L10) (préparation 20 s, expédition 30 s, livraison 60 s, au hasard de 0,5 à 1,5 fois ces valeurs, divisés par la vitesse de simulation).

### Ce qu'on voit dans Visual Trace

Pour la session 175817, la trace contient dans l'ordre : le contrôle de fonds (`Req`/`Rep`, messages 1 à 12), `CommandeMsg`/`CommandeResult` (13 à 16) à t = 0, puis `StatutMsg` (17 et suivants) une quarantaine de secondes plus tard : même `Session Id`, avec `SourceConfigName = LogistiqueBS` et `TargetConfigName = LogistiqueBP`. La trace grandit au fil du temps : il suffit de la rouvrir.

## 5. Limites

- Les commandes de l'historique (généré par `Seed`) ont `Session = 0` : chaque changement de statut ouvre alors une nouvelle trace.
- Les réceptions fournisseurs (`ReceptionMsg`) ont leurs propres sessions : elles ne concernent aucune commande.
- Une validation humaine reprend la session de la tâche ; un autre appel à l'API ouvre une nouvelle session.
- Le budget engagé par le contrôle n'est pas libéré si la commande échoue ensuite ou si un valideur la refuse.

## 6. Régénérer les schémas

`python3 docs/pharma/generer_schemas_trace.py` produit les huit images (`-fr` et anglais) avec Chrome en mode headless.
