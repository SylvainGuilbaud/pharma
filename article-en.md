![](/sites/default/files/inline-images/image_1798722051.png)

![PHARMA: one order, four technologies](docs/pharma/banniere-article-en.png)

_An InterSystems IRIS demo that brings together storage, analytics, interoperability and a web application, and that you can watch react live._

**Live demo: <https://pharma.63-177-72-122.sslip.io>** (automatic login).

A pharmaceutical distributor constantly handles four kinds of things: **reference data** (laboratories, pharmacies, products), **flows** (orders, shipments, receipts), **human decisions** (approving an expensive order) and **indicators** (revenue, stock, shortages). In most information systems, each one lives in a different tool, linked to the others by exports and synchronizations.

PHARMA is a demonstration project that does the opposite: all four are carried by **a single InterSystems IRIS 2026.1 instance**. All data is fictitious (laboratories, pharmacies, prices, volumes). Only the molecules and the ATC codes are real.

![Architecture](docs/pharma/architecture.png)

## What the demo shows

| Need                                  | IRIS technology used                                                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Store reference data and history      | Relational tables, and **columnar storage** for the fact tables (order lines, stock movements)                         |
| Follow activity in real time          | DeepSee cubes `PharmaVentes`, `PharmaStocks`, `PharmaFonds`, `PharmaControles`, updated as data arrives                |
| Orchestrate the flows                 | Interoperability production: orders from four channels, logistics, supplier receipts                                   |
| Involve people                        | One- or two-level approval process, with a worklist per role                                                           |
| Expose everything                     | Documented REST API (OpenAPI, Swagger UI) and an Angular portal                                                        |

The dataset covers 24 months: 12 laboratories, 5 branches, 58 pharmacies, 231 products, about 25,000 orders and 155,000 order lines.

## An order, end to end

The portal lets a "pharmacist" place an order. What happens next is the heart of the demo.

1. **Funds control.** The pharmacy has a budget. A process checks the account: order accepted, account suspended, per-order ceiling exceeded or insufficient treasury.
2. **Approval rules.** Above €3,000 excl. VAT, or for an expensive or cold-chain drug in quantity, the order is not saved right away. The API answers _202 In validation_ and creates a task for the "Validation commandes" role.
3. **Two levels above €10,000.** The responsible pharmacist approves first, then the sales management. The path is chosen by the amount, never by the user.
4. **Saving and logistics.** The order is written, then follows its statuses: received, prepared, shipped, delivered. Stock outflows are traced.
5. **Full trace.** Every step can be read back in IRIS's _Visual Trace_: task created, validator's answer, saving.

![One order, three paths](docs/pharma/circuits-validation.png)

The demo accounts (pharmacist, logistics manager, sales management) each see their own worklist, refreshed every three seconds.

## Seeing the result without leaving the screen

The "New order" page shows, to the right of the form, four charts that update as soon as an order is placed:

* **sales over the last 30 minutes** (revenue as bars, boxes, orders and order lines as curves);
* **orders per minute and per city** over 10 minutes;
* the **top 5 drugs**, each bar split by city;
* the **top 5 cities**, each bar split by drug.

Each chart can be enlarged, switched to a table, or opened in the InterSystems **Analyzer** with exactly the same query: measures, rows and filters included. Clicking a bar opens the source rows.

To stress this whole setup, a button launches in the background **N random simple orders over a chosen duration**, with several simultaneous batches, a timer, the actual duration and the list of failures. In our tests, 1,000 orders go out in 4 to 5 seconds. The bottleneck is server-side processing (around 200 to 270 orders per second), not the network: moving to HTTP/2 brought only a modest gain.

## Supply Chain Orchestrator

The project builds on the **InterSystems Supply Chain Orchestrator** image (IRIS 2026.1). Its `SC` namespace holds the `SC_Data.*` model, fed from the PHARMA orders, stocks and receipts by a projection (`Pharma.SC.Projection`). The orchestrator's cubes feed the _Supply Chain_ panels of the Pilotage tab, next to the PHARMA cubes.

## Training material for the native DeepSee API

The "Pilotage" tab is designed as training material on the **native DeepSee REST API** (`MDXExecute`, `PivotExecute`, `MDXDrillthrough`, `Info/Filters`). Each panel shows its MDX query and the matching REST call, with drill-down, a data table and access to the source rows. It includes a Pareto chart with an adjustable threshold, radar views by region and a Supply Chain tab fed by the InterSystems orchestrator cubes.

This comes at a cost worth knowing about. Under load, DeepSee can return internal errors when several queries run at the same time. The portal answers this on the client side with a queue that serializes the queries, silent retries and a refresh limited to once every three seconds.

## Running the project

Nothing to install to try it: the demo is online at <https://pharma.63-177-72-122.sslip.io>. To run it yourself:

```
./up.sh
```

The first start builds the interface and deploys everything (databases, namespace, classes, cubes, dashboards, dataset, production) in about three minutes. The image is `supplychainorchestrator-community`: no IRIS license is needed. The portal is then at `http://localhost:4304`, with Swagger UI at `/swagger/` and JupyterLab at `/jupyter/`.

## Why it matters

The project is not a tutorial on a single feature but a complete example: **the same data serves the transaction, the flow, the decision and the analysis**, with no copy or synchronization between tools. An order placed on the portal shows up a few seconds later in a chart, a production trace and a cube, because they are the same tables.

The code is organized in three folders: `src/` (IRIS classes, cubes, pivots), `pyprod/` (the production in Embedded Python) and `pharma-ui/` (the Angular portal).
