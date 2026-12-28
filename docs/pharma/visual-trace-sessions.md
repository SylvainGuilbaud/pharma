# Visual Trace: one order, one session

*French version: [visual-trace-sessions-fr.md](visual-trace-sessions-fr.md)*

In the PHARMA demo, **an order and everything that happens to it afterwards** (funds control, recording, human validation, preparation, shipping, delivery) shows up in **a single Visual Trace**. This document explains how.

![One order = one session](visual-trace-session.png)

## Chronological sequence

![Chronological sequence of an order](visual-trace-sequence.png)

Colour code: **blue** = session opening (entry service); **purple** = funds control (BPL and finance operations); **green** = order recording; **orange** = logistics (status changes replayed in the same session). Solid arrows are requests, dashed arrows are replies. The numbers follow the message order.

## 1. What a session is

In IRIS Interoperability every message carries a header (`Ens.MessageHeader`) with a **`SessionId`**. Visual Trace groups all messages that share the same `SessionId`.

- When a **Business Service** receives an input, IRIS opens a new session: its number is that of the first message header.
- Every message later sent by that host, or by the processes and operations that handle it, **reuses the `SessionId`** of the message received, whether sent synchronously (`SendRequestSync`) or asynchronously (`SendRequestAsync`).
- A process or an operation therefore never creates a session: it stays in its caller's.

In pyprod, a host reads its session with `self.iris_host_object._SessionId`.

## 2. At creation: everything starts from the same call

The service of a channel ([`CommandeBS`](../../pyprod/PharmaFlux.py#L102)) handles an order in **one method**, [`OnProcessInput`](../../pyprod/PharmaFlux.py#L108), which makes two synchronous calls one after the other:

1. [`flow.controler_fonds(...)`](../../pyprod/PharmaFlux.py#L117) sends `Pharma.Fin.Req` to the `Pharma.BPL.ControleFonds` BPL through [`sync_call`](../../pyprod/pharma_flow.py#L146) / [`controler_fonds`](../../pyprod/pharma_flow.py#L155). The BPL calls the finance operations (Customer accounts, Global budget, Treasury, Commitment, Journal).
2. If the check passes, [`sync_call(self, cibles[0], message)`](../../pyprod/PharmaFlux.py#L121) sends `CommandeMsg` to [`CommandeBP`](../../pyprod/PharmaFlux.py#L128), which calls [`CommandeStoreBO`](../../pyprod/PharmaFlux.py#L142).

Since `SendRequestSync` waits for the reply, **the funds control always precedes recording**; on a rejection the method ends without creating `CommandeMsg`. All these messages are in the same session, opened by the service.

The other entry points follow the same principle: [`ApiBS`](../../pyprod/PharmaFlux.py#L371) (REST API) and the simulated workflow check funds before any circuit.

## 3. Where the session number is stored

![Where the session number is stored](visual-trace-memorisation.png)

| Where | What | Code |
|---|---|---|
| `Pharma.Commande.Session` | session that created the order | [`Commande.cls`](../../src/Pharma/Commande.cls#L15), written by [`creer_commande`](../../pyprod/pharma_flow.py#L192) (`UPDATE ... SET Session`, [line 201](../../pyprod/pharma_flow.py#L201)) from [`CommandeStoreBO`](../../pyprod/PharmaFlux.py#L142) |
| `Pharma.Fin.Controle.Session` | session of the funds control (feeds the PharmaControles cube) | [`Controle.cls`](../../src/Pharma/Fin/Controle.cls#L38), written by [`JournalBO.cls`](../../src/Pharma/Fin/JournalBO.cls#L13) with `..%SessionId` |
| Workflow task | session of the order to validate | [`TacheJSON`](../../src/Pharma/API/REST.cls#L474) |
| API response | `session` and `traceUrl` (201, 202, 422) | [`PasserCommande`](../../src/Pharma/API/REST.cls#L395); `ApiBS` returns the session ([lines 408 and 415](../../pyprod/PharmaFlux.py#L408)) |
| UI | “🔍 Open the Visual Trace” link | [`order.ts`](../../pharma-ui/src/app/pages/order.ts#L53) (success) and [line 58](../../pharma-ui/src/app/pages/order.ts#L58) (rejection) |

The link points to `EnsPortal.VisualTrace.zen?SESSIONID=<n>&$NAMESPACE=PHARMA`: one page for all the messages of the session.

## 4. Status changes in the same trace

![Status changes](visual-trace-logistique.png)

Logistics does not start from a portal call: a **timer** ([`LogistiqueAdapter`](../../pyprod/PharmaFlux.py#L193), every 20 s) triggers [`LogistiqueBS`](../../pyprod/PharmaFlux.py#L206). Left alone, each pass would open a new trace. The service **replays the original session**:

1. [`flow.commandes_a_avancer()`](../../pyprod/pharma_flow.py#L215) returns the orders whose delay has elapsed, with their `session` (read from the database by [`CommandesAAvancer`](../../src/Pharma/Sim/Control.cls#L92)).
2. For each one, [`host._SessionId = str(c["session"])`](../../pyprod/PharmaFlux.py#L218) imposes the order's session.
3. The service sends [`StatutMsg`](../../pyprod/PharmaFlux.py#L168) (`de`, `vers`, departure and arrival places) synchronously; [`LogistiqueBP`](../../pyprod/PharmaFlux.py#L227) forwards it to [`LogistiqueBO`](../../pyprod/PharmaFlux.py#L241), which changes the status (and issues the stock at shipping).
4. After the loop, [`host._SessionId = ""`](../../pyprod/PharmaFlux.py#L220) prevents an unrelated message from staying attached to the last order.

The delays between statuses are defined in [`Control.cls`](../../src/Pharma/Sim/Control.cls#L10) (preparation 20 s, shipping 30 s, delivery 60 s, randomly 0.5 to 1.5 times these values, divided by the simulation speed).

### What Visual Trace shows

For session 175817 the trace contains, in order: the funds control (`Req`/`Rep`, messages 1 to 12), `CommandeMsg`/`CommandeResult` (13 to 16) at t = 0, then `StatutMsg` (17 onwards) about forty seconds later: same `Session Id`, with `SourceConfigName = LogistiqueBS` and `TargetConfigName = LogistiqueBP`. The trace grows over time: just reopen it.

## 5. Limits

- Historical orders (generated by `Seed`) have `Session = 0`: each status change then opens a new trace.
- Supplier receipts (`ReceptionMsg`) have their own sessions: they relate to no order.
- A human validation resumes the task's session; another API call opens a new session.
- The budget committed by the control is not released if the order later fails or a validator refuses it.

## 6. Regenerating the diagrams

`python3 docs/pharma/generer_schemas_trace.py` produces the eight images (`-fr` and English) with headless Chrome.
