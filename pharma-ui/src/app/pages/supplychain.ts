import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, firstValueFrom, forkJoin, map, of } from 'rxjs';
import { GATEWAY } from '../api';
import { Retour } from '../retour';
import { vq } from './view';
import { L, LOCALE } from '../i18n';

const VERT = '#2e9e6b', AMBRE = '#f4a62a', ROUGE = '#e0556b';
const NS = 'SC';
const URL_KPI = `/api/deepsee/v3/${NS}/Data/KPIExecute`;
const URL_BI = '/api/SC/scbi/v1/kpi';
const URL_DRILL = `/api/deepsee/v3/${NS}/Data/MDXDrillthrough`;

type Serie = Record<string, string | number>;
/** Définition d'un KPI natif de Supply Chain Orchestrator (GET /api/SC/scbi/v1/kpi/definitions) et sa valeur (GET /kpi/values/{nom}). */
interface DefKpi { name: string; label: string; description: string; watchingThreshold: number; warningThreshold: number; deepseeKpiSpec: { cube: string; valueType: string; kpiConditions: string[] } }
interface Natif { def: DefKpi; valeur: number | null; base?: number; brutVal?: number; brut: unknown }
interface Colonne { p: string; label: () => string; dec: number; unite?: string }
/** Panneau : un KPI DeepSee de la classe PharmaSC.KPI.* (namespace SC) et la requête MDX qu'il exécute (identique à celle de la classe). */
interface Panneau { id: string; icone: string; titre: () => string; kpi: string; cube: string; cle: () => string; mdx: string; colonnes: Colonne[]; ponctualite?: boolean }

const PANNEAUX: Panneau[] = [
  { id: 'cmd', icone: '🧾', titre: () => L('Commandes clients par statut', 'Customer orders by status'), kpi: 'Commandes', cube: 'SalesOrderCube', cle: () => L('Statut', 'Status'),
    mdx: 'SELECT {[MEASURES].[%COUNT],[MEASURES].[totalOrderValue],[MEASURES].[averageOrderValue]} ON 0, NON EMPTY [orderStatus].[orderStatus].Members ON 1 FROM [SalesOrderCube]',
    colonnes: [{ p: 'Commandes', label: () => L('Commandes', 'Orders'), dec: 0 }, { p: 'Valeur', label: () => L('Valeur', 'Value'), dec: 0, unite: ' €' }, { p: 'Moyenne', label: () => L('Moyenne', 'Average'), dec: 2, unite: ' €' }] },
  { id: 'liv', icone: '🚚', titre: () => L('Livraisons clients : ponctualité', 'Customer deliveries: punctuality'), kpi: 'Livraisons', cube: 'SalesShipmentCube', cle: () => L('Livraison', 'Delivery'),
    mdx: 'SELECT {[MEASURES].[%COUNT]} ON 0, NON EMPTY [actualVsCommittedDelivery].[status].Members ON 1 FROM [SalesShipmentCube]',
    colonnes: [{ p: 'Expeditions', label: () => L('Expéditions', 'Shipments'), dec: 0 }], ponctualite: true },
  { id: 'rec', icone: '📥', titre: () => L('Réceptions fournisseurs : ponctualité', 'Supplier receipts: punctuality'), kpi: 'Approvisionnements', cube: 'SupplyShipmentCube', cle: () => L('Réception', 'Receipt'),
    mdx: 'SELECT {[MEASURES].[%COUNT]} ON 0, NON EMPTY [actualVsCommittedDelivery].[status].Members ON 1 FROM [SupplyShipmentCube]',
    colonnes: [{ p: 'Receptions', label: () => L('Réceptions', 'Receipts'), dec: 0 }], ponctualite: true },
  { id: 'stk', icone: '📦', titre: () => L('Stocks par classe thérapeutique', 'Stock by therapeutic class'), kpi: 'Stocks', cube: 'ProductInventoryCube', cle: () => L('Classe', 'Class'),
    mdx: 'SELECT {[MEASURES].[totalQuantity],[MEASURES].[availableQuantity],[MEASURES].[totalValue]} ON 0, NON EMPTY [productClass].[class].Members ON 1 FROM [ProductInventoryCube]',
    colonnes: [{ p: 'Quantite', label: () => L('Boîtes', 'Boxes'), dec: 0 }, { p: 'Disponible', label: () => L('Disponibles', 'Available'), dec: 0 }, { p: 'Valeur', label: () => L('Valeur', 'Value'), dec: 0, unite: ' €' }] },
  { id: 'inc', icone: '⚠️', titre: () => L('Incidents', 'Issues'), kpi: 'Incidents', cube: 'IssueCube', cle: () => L('Statut', 'Status'),
    mdx: 'SELECT {[MEASURES].[%COUNT]} ON 0, NON EMPTY [status].[status].Members ON 1 FROM [IssueCube]',
    colonnes: [{ p: 'Incidents', label: () => L('Incidents', 'Issues'), dec: 0 }] },
];

/** Couleur d'un libellé de ponctualité du cube (Early / OnTime / Late). */
const COULEUR_PONCT: Record<string, string> = { Early: VERT, OnTime: VERT, Late: ROUGE };

/** Supply Chain Orchestrator : les cubes SC (SalesOrderCube, SalesShipmentCube, SupplyShipmentCube, ProductInventoryCube, IssueCube) alimentés par la projection
 *  de Pharma.* dans les tables SC_Data.* (classe Pharma.SC.Projection), lus via l'API REST DeepSee du namespace SC (KPIExecute des classes PharmaSC.KPI.*,
 *  MDXDrillthrough pour les lignes sources). Mêmes boutons que les autres onglets : MDX, ↗ Analyzer (namespace SC) et API. */
@Component({
  selector: 'app-supplychain',
  template: `
    <p class="muted">{{ L('Image InterSystems Supply Chain Orchestrator : le modèle de données SC_Data.* (clients, sites, produits, commandes, expéditions, stocks, incidents) est alimenté en continu à partir des commandes, livraisons et stocks de la démonstration (Pharma.SC.Projection). Les indicateurs ci-dessous sont des KPI DeepSee sur les cubes du namespace SC.',
      'InterSystems Supply Chain Orchestrator image: the SC_Data.* data model (customers, sites, products, orders, shipments, inventory, issues) is continuously fed from the demo orders, deliveries and stock (Pharma.SC.Projection). The indicators below are DeepSee KPIs on the cubes of the SC namespace.') }}</p>
    @if (erreur()) { <p class="error">{{ erreur() }}</p> }

    <section class="panel etat">
      <div>
        <b>🔗 {{ L('Projection Pharma.* → SC_Data.*', 'Projection Pharma.* → SC_Data.*') }}</b>
        <span class="src">{{ etat()?.derniere ? L('dernière synchronisation', 'last sync') + ' ' + etat()?.derniere + ' · ' + (etat()?.resume ?? '') : '…' }}</span>
        @if (etat()?.erreur) { <small class="error">{{ etat()?.erreur }}</small> }
      </div>
      <button class="sec mini" (click)="synchroniser()" [disabled]="occupe()">{{ L('Synchroniser maintenant', 'Sync now') }}</button>
    </section>

    <div class="tuiles">
      @for (t of tuiles(); track t.label) { <div><span>{{ t.label }}</span><b [style.color]="t.couleur">{{ t.valeur }}</b></div> }
    </div>

    <section class="panel">
      <header>
        <h3>🎯 {{ L('KPI natifs Supply Chain Orchestrator', 'Supply Chain Orchestrator native KPIs') }}</h3>
        <span class="src">API REST /api/SC/scbi/v1/kpi · {{ L('définitions SC_Core_Analytics_KPI', 'SC_Core_Analytics_KPI definitions') }}</span>
        <button class="sec mini" (click)="ouvert.set(ouvert() === 'anat' ? '' : 'anat')">API</button>
      </header>
      @if (ouvert() === 'anat') { <div class="api"><div><b>GET</b> <code>{{ URL_BI }}/definitions</code></div><div><b>GET</b> <code>{{ URL_BI }}/values/{{ '{' }}{{ L('nom', 'name') }}{{ '}' }}</code></div><pre>{{ jsonNatifs() }}</pre></div> }
      <div class="natifs">
        @for (k of natifs(); track k.def.name) {
          <div class="natif" [title]="k.def.description">
            <span class="lampe" [style.background]="couleurNatif(k)"></span><b>{{ k.def.label }}</b>
            <div class="val" [style.color]="couleurNatif(k)">{{ k.valeur === null ? '–' : nombre(k.valeur, 0) }}{{ k.def.deepseeKpiSpec.valueType === 'percentage' ? ' %' : '' }}</div>
            <small>{{ L('surveillance', 'watching') }} ≥ {{ k.def.watchingThreshold }} · {{ L('alerte', 'warning') }} ≥ {{ k.def.warningThreshold }}@if (k.base) { · {{ nombre(k.brutVal ?? 0, 0) }} / {{ nombre(k.base, 0) }} }</small>
          </div>
        } @empty { <p class="muted">{{ L('Aucun KPI défini (namespace SC).', 'No KPI defined (SC namespace).') }}</p> }
      </div>
    </section>

    @for (p of panneaux; track p.id) {
      <section class="panel">
        <header>
          <h3>{{ p.icone }} {{ p.titre() }}</h3>
          <span class="src">KPI · Pharma/SC/KPI/{{ p.kpi }} · {{ p.cube }}</span>
          <button class="sec mini" (click)="ouvert.set(ouvert() === 'm' + p.id ? '' : 'm' + p.id)" [title]="L('Afficher la requête MDX de ce composant', 'Show the MDX query of this component')">MDX</button>
          <button class="sec mini" (click)="analyzer(p)" [title]="L('Ouvrir cette requête MDX dans l\\'Analyzer (namespace SC)', 'Open this MDX query in the Analyzer (SC namespace)')">↗</button>
          <button class="sec mini" (click)="ouvert.set(ouvert() === 'a' + p.id ? '' : 'a' + p.id)">API</button>
        </header>
        @if (ouvert() === 'm' + p.id) { <div class="api"><b>MDX</b><pre>{{ p.mdx }}</pre></div> }
        @if (ouvert() === 'a' + p.id) { <div class="api"><div><b>POST</b> <code>{{ URL }}</code><pre>{{ corps(p) }}</pre></div><pre>{{ json(p.id) }}</pre></div> }
        <table>
          <thead><tr><th>{{ p.cle() }}</th>@for (c of p.colonnes; track c.p) { <th class="n">{{ c.label() }}</th> }@if (p.ponctualite) { <th class="barre">{{ L('Part', 'Share') }}</th> }</tr></thead>
          <tbody>
            @for (s of lignes()[p.id] ?? []; track s['seriesName']) {
              <tr><td>@if (p.ponctualite) { <span class="lampe" [style.background]="couleurPonct(s['seriesName'])"></span> }{{ s['seriesName'] }}</td>
                @for (c of p.colonnes; track c.p) { <td class="n">{{ nombre(+s[c.p], c.dec) }}{{ c.unite ?? '' }}</td> }
                @if (p.ponctualite) { <td class="barre"><div class="rail"><div class="plein" [style.width.%]="part(p, s)" [style.background]="couleurPonct(s['seriesName'])"></div></div></td> }</tr>
            } @empty { <tr><td [attr.colspan]="p.colonnes.length + 2" class="muted">{{ L('Aucune donnée', 'No data') }}</td></tr> }
          </tbody>
        </table>
      </section>
    }

    <section class="panel">
      <header>
        <h3>📋 {{ L('Commandes (table SC_Data.SalesOrder)', 'Orders (SC_Data.SalesOrder table)') }}</h3>
        <span class="src">MDXDrillthrough · SalesOrderCube</span>
        <button class="sec mini" (click)="ouvert.set(ouvert() === 'md' ? '' : 'md')">MDX</button>
        <button class="sec mini" (click)="ouvert.set(ouvert() === 'ad' ? '' : 'ad')">API</button>
      </header>
      @if (ouvert() === 'md') { <div class="api"><b>MDX</b><pre>{{ mdxDetail }}</pre></div> }
      @if (ouvert() === 'ad') { <div class="api"><div><b>POST</b> <code>{{ URL_DRILL }}</code><pre>{{ corpsDetail }}</pre></div></div> }
      <div class="scroll">
        <table>
          <thead><tr>@for (c of detail().colonnes; track c) { <th>{{ c }}</th> }</tr></thead>
          <tbody>
            @for (l of detail().lignes; track $index) { <tr>@for (v of l; track $index) { <td>{{ v }}</td> }</tr> } @empty { <tr><td class="muted">{{ L('Aucune donnée', 'No data') }}</td></tr> }
          </tbody>
        </table>
      </div>
    </section>`,
  styles: `
    :host { display: block; }
    .panel { margin-bottom: 1rem; }
    .etat { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; } .etat > div { display: grid; gap: .15rem; }
    header { display: flex; flex-wrap: wrap; align-items: baseline; gap: .3rem .6rem; } header h3 { margin: 0 0 .6rem; flex: 1 1 12rem; min-width: 0; }
    .src { color: #8793a6; font-size: .72rem; font-weight: 600; } button.mini { padding: .1rem .5rem; font-size: .8rem; }
    .api { background: #f6f8fc; border-radius: 8px; padding: .5rem .7rem; margin-bottom: .6rem; font-size: .8rem; } .api pre { margin: .2rem 0 .5rem; white-space: pre-wrap; word-break: break-word; max-height: 14rem; overflow: auto; } .api b { color: #1d4ed8; }
    .tuiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); gap: .6rem; margin-bottom: 1rem; } .tuiles div { background: #f6f8fc; border-radius: 10px; padding: .5rem .7rem; display: grid; } .tuiles span { color: #5b6b82; font-size: .78rem; } .tuiles b { font-size: 1.3rem; }
    .natifs { display: grid; grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); gap: .6rem; } .natif { background: #f6f8fc; border-radius: 12px; padding: .6rem .8rem; display: grid; gap: .15rem; } .natif .val { font-size: 1.8rem; font-weight: 700; } .natif small { color: #5b6b82; font-size: .72rem; }
    .scroll { max-height: 22rem; overflow: auto; }
    table { width: 100%; border-collapse: collapse; font-size: .88rem; } th, td { padding: .35rem .5rem; border-bottom: 1px solid #eef2f8; text-align: left; white-space: nowrap; }
    th { position: sticky; top: 0; z-index: 1; background: #fff; } th.n, td.n { text-align: right; font-variant-numeric: tabular-nums; }
    .barre { min-width: 9rem; width: 30%; } .rail { height: .7rem; background: #dfe5ef; border-radius: 6px; } .plein { height: 100%; border-radius: 6px; min-width: 2px; }
    .lampe { display: inline-block; width: .7rem; height: .7rem; border-radius: 50%; margin-right: .45rem; vertical-align: baseline; }`,
})
export class SupplyChain implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly retour = inject(Retour);
  protected readonly L = L;
  protected readonly URL = URL_KPI;
  protected readonly URL_DRILL = URL_DRILL;
  protected readonly URL_BI = URL_BI;
  protected readonly panneaux = PANNEAUX;
  protected readonly mdxDetail = 'DRILLTHROUGH MAXROWS 50 SELECT {[Measures].[totalOrderValue]} ON 0 FROM [SalesOrderCube]';
  protected readonly corpsDetail = JSON.stringify({ MDX: this.mdxDetail }, null, 2);
  private timer?: ReturnType<typeof setInterval>;
  private brut: Record<string, unknown> = {};

  erreur = signal(''); ouvert = signal(''); occupe = signal(false);
  lignes = signal<Record<string, Serie[]>>({});
  detail = signal<{ colonnes: string[]; lignes: (string | number)[][] }>({ colonnes: [], lignes: [] });
  natifs = signal<Natif[]>([]);
  etat = signal<{ derniere: string; resume: string; erreur: string } | null>(null);

  ngOnInit() { this.charger(); this.timer = setInterval(() => this.charger(), 15000); }
  ngOnDestroy() { clearInterval(this.timer); }

  corps(p: Panneau): string { return JSON.stringify({ KPI: `Pharma/SC/KPI/${p.kpi}` }, null, 2); }
  json(id: string): string { const s = JSON.stringify(this.brut[id] ?? {}, null, 1); return s.length > 2500 ? s.slice(0, 2500) + '\n…' : s; }

  charger() {
    this.erreur.set('');
    const appel = (p: Panneau) => this.http.post<{ Info: { Error?: string | { ErrorMessage: string } }; Result?: { Series?: Serie[] } }>(URL_KPI, { KPI: `Pharma/SC/KPI/${p.kpi}` }).pipe(
      map(rep => { this.brut[p.id] = rep; const err = rep.Info?.Error; if (err) throw new Error(typeof err === 'string' ? err : err.ErrorMessage); return (rep.Result?.Series ?? []).filter(s => s['seriesName'] !== ''); }),
      catchError(e => { this.erreur.set(`${p.kpi} : ${e?.status === 403 || e?.status === 401 ? L('accès au namespace SC refusé', 'access to the SC namespace denied') : (e?.message ?? e)}`); return of(null); }));
    forkJoin(PANNEAUX.map(appel)).subscribe(rs => {
      const m = { ...this.lignes() };
      PANNEAUX.forEach((p, i) => { if (rs[i]) m[p.id] = rs[i]!; });
      this.lignes.set(m);
    });
    this.http.post<{ Result?: { children?: Record<string, string | number>[] } }>(URL_DRILL, { MDX: this.mdxDetail }).pipe(catchError(() => of(null))).subscribe(r => {
      const rows = r?.Result?.children ?? [], colonnes = rows.length ? Object.keys(rows[0]) : [];
      if (rows.length) this.detail.set({ colonnes, lignes: rows.map(o => colonnes.map(c => o[c])) });
    });
    this.http.get<DefKpi[]>(`${URL_BI}/definitions`).pipe(catchError(() => of([] as DefKpi[]))).subscribe(defs => {
      if (!Array.isArray(defs) || !defs.length) return;
      forkJoin(defs.map(def => this.http.get<{ values?: { value: number; details?: { rawValue: number; baseValue: number } }[] }>(`${URL_BI}/values/${def.name}`).pipe(
        map(r => { const v = r.values?.[0]; return { def, valeur: v ? +v.value : null, base: v?.details?.baseValue, brutVal: v?.details?.rawValue, brut: r } as Natif; }),
        catchError(() => of({ def, valeur: null, brut: null } as Natif))))).subscribe(n => this.natifs.set(n));
    });
    this.http.get<{ derniere: string; resume: string; erreur: string }>('/pharma/api/supplychain').pipe(catchError(() => of(null))).subscribe(e => this.etat.set(e));
  }

  async synchroniser() {
    this.occupe.set(true);
    try { await firstValueFrom(this.http.post('/pharma/api/supplychain', {})); this.charger(); }
    catch (e) { this.erreur.set(String((e as Error)?.message ?? e)); }
    this.occupe.set(false);
  }

  /** Ouvre la requête MDX du panneau dans l'Analyzer du namespace SC : pivot enregistré en mode manuel (POST /pharma/api/pivot-mdx, cube SC). */
  async analyzer(p: Panneau) {
    try {
      const res = await firstValueFrom(this.http.post<{ pivot: string }>('/pharma/api/pivot-mdx', { cube: p.cube, titre: p.titre(), mdx: p.mdx }));
      this.retour.memoriser('Pilotage › Supply Chain', { pilotage: { onglet: 'supplychain', chemins: {}, modes: {}, fenetre: null, detail: null } });
      this.router.navigate(['/view'], { queryParams: vq(`${GATEWAY}/csp/sc/_DeepSee.UI.Analyzer.zen?PIVOT=${res.pivot}.pivot&$NAMESPACE=${NS}`, 'Analyzer · ' + p.titre()) });
    } catch (e) { this.erreur.set(String((e as Error)?.message ?? e)); }
  }

  /** Tuiles de synthèse calculées à partir des séries des panneaux. */
  tuiles() {
    const l = this.lignes(), somme = (id: string, p: string, f?: (s: Serie) => boolean) => (l[id] ?? []).filter(f ?? (() => true)).reduce((a, s) => a + (+s[p] || 0), 0);
    const ponct = (id: string, p: string) => { const t = somme(id, p); return t ? (somme(id, p, s => s['seriesName'] !== 'Late') * 100) / t : NaN; };
    const lv = ponct('liv', 'Expeditions'), rc = ponct('rec', 'Receptions');
    const coul = (v: number) => (!isFinite(v) ? '' : v >= 95 ? VERT : v >= 90 ? AMBRE : ROUGE);
    const ouverts = somme('inc', 'Incidents', s => s['seriesName'] === 'open');
    return [
      { label: L('Commandes', 'Orders'), valeur: this.nombre(somme('cmd', 'Commandes'), 0), couleur: '' },
      { label: L('Valeur des commandes', 'Order value'), valeur: this.nombre(somme('cmd', 'Valeur'), 0) + ' €', couleur: '' },
      { label: L('Livraisons à l\'heure', 'On-time deliveries'), valeur: isFinite(lv) ? this.nombre(lv, 1) + ' %' : '–', couleur: coul(lv) },
      { label: L('Réceptions à l\'heure', 'On-time receipts'), valeur: isFinite(rc) ? this.nombre(rc, 1) + ' %' : '–', couleur: coul(rc) },
      { label: L('Valeur du stock', 'Stock value'), valeur: this.nombre(somme('stk', 'Valeur'), 0) + ' €', couleur: '' },
      { label: L('Incidents ouverts', 'Open issues'), valeur: this.nombre(ouverts, 0), couleur: ouverts ? AMBRE : VERT },
    ];
  }
  /** Vert sous le seuil de surveillance, orange jusqu'au seuil d'alerte, rouge au-delà (seuils définis dans le KPI natif). */
  couleurNatif(k: Natif) { const v = k.valeur; return v === null ? '#8793a6' : v >= k.def.warningThreshold ? ROUGE : v >= k.def.watchingThreshold ? AMBRE : VERT; }
  jsonNatifs(): string { const s = JSON.stringify(this.natifs().map(k => ({ kpi: k.def.name, ...(k.brut as object) })), null, 1); return s.length > 2500 ? s.slice(0, 2500) + '\n…' : s; }
  couleurPonct(n: string | number) { return COULEUR_PONCT[String(n)] ?? AMBRE; }
  part(p: Panneau, s: Serie) { const t = (this.lignes()[p.id] ?? []).reduce((a, x) => a + (+x[p.colonnes[0].p] || 0), 0); return t ? (+s[p.colonnes[0].p] * 100) / t : 0; }
  nombre(v: number, dec: number) { return (isFinite(v) ? v : 0).toLocaleString(LOCALE, { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
}
