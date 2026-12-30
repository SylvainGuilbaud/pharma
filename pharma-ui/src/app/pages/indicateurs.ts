import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { catchError, forkJoin, map, of } from 'rxjs';
import { L, LOCALE } from '../i18n';

const VERT = '#2e9e6b', AMBRE = '#f4a62a', ROUGE = '#e0556b';
const URL_KPI = '/api/deepsee/v3/PHARMA/Data/KPIExecute';
const URL_INFO = '/api/deepsee/v3/PHARMA/Info/FilterMembers/Pharma/KPI';

/** Réponse de KPIExecute : propriétés du KPI et une série (ligne) par membre ; les valeurs vides arrivent en chaîne vide. */
interface ReponseKpi { Info: { Error?: string | { ErrorMessage: string } }; Result?: { Series?: Record<string, string | number>[] } }
type Serie = Record<string, string | number>;
interface Filtre { name: string; value: string }
interface Option { text: string; value: string }

/** Seuils et échelles par propriété de KPI [seuil orange, seuil rouge, échelle min, échelle max] : les mêmes valeurs que celles du tableau de bord DeepSee « Indicateurs ».
 *  Les seuils ne se déclarent pas dans la classe KPI : ils appartiennent à celui qui affiche l'indicateur. */
const SEUILS: Record<string, [number, number, number, number]> = {
  PctConso: [80, 95, 0, 100], TauxRejet: [10, 20, 0, 50], Suspendus: [1, 5, 0, 10], SousSeuil: [1, 5, 0, 20],
};

/** Indicateurs clés (KPI DeepSee) : consomme l'API REST /api/deepsee/v3/PHARMA/Data/KPIExecute sur les classes Pharma.KPI.* :
 *  Controle (KPI manuel : %OnExecute), Fonds (MDX + filtres via %OnGetMDX), Rejets (MDX dynamique) et Stocks (SQL).
 *  Les valeurs des filtres viennent de Info/FilterMembers/{kpi}.kpi/{filtre}. Chaque bloc montre la requête REST et la réponse JSON (bouton API). */
@Component({
  selector: 'app-indicateurs',
  template: `
    <p class="muted">{{ L('Indicateurs fournis par des classes KPI DeepSee (Pharma.KPI.*), lus via l\\'API KPIExecute. Les couleurs viennent de seuils (orange / rouge) appliqués à chaque propriété.',
      'Indicators provided by DeepSee KPI classes (Pharma.KPI.*), read through the KPIExecute API. Colours come from thresholds (amber / red) applied to each property.') }}</p>
    @if (erreur()) { <p class="error">{{ erreur() }}</p> }

    <section class="panel">
      <header>
        <h3>🩺 {{ L('Santé du contrôle de fonds', 'Funds control health') }}</h3>
        <span class="src">KPI · Pharma/KPI/Controle · {{ L('manuel (%OnExecute)', 'manual (%OnExecute)') }}</span>
        <label class="flt">{{ L('Année', 'Year') }} <select [value]="anneeC()" (change)="anneeC.set($any($event.target).value); charger()">@for (o of annees(); track o.value) { <option [value]="o.value">{{ o.text }}</option> }</select></label>
        <button class="sec mini" (click)="api.set(api() === 'c' ? '' : 'c')">API</button>
      </header>
      @if (api() === 'c') { <div class="api"><div><b>POST</b> <code>{{ URL }}</code><pre>{{ corps('Controle', filtresC()) }}</pre></div><pre>{{ json('c') }}</pre></div> }
      @if (c(); as v) {
        <div class="meters">
          @for (m of metres; track m.p) {
            <div class="meter" [title]="m.aide()">
              <svg viewBox="0 0 180 112" role="img">
                <path [attr.d]="arc(100)" class="fond" />
                <path [attr.d]="arc(fraction(m.p, +v[m.p]))" class="val" [style.stroke]="couleur(m.p, +v[m.p])" />
                <text x="90" y="82" class="pc">{{ nombre(+v[m.p], m.dec) }}{{ m.unite }}</text>
              </svg>
              <b>{{ m.label() }}</b><small>{{ seuilsTexte(m.p) }}</small>
            </div>
          }
        </div>
        <div class="tuiles">
          <div><span>{{ L('Reste disponible', 'Funds left') }}</span><b>{{ nombre(+v['ResteM'], 2) }} M€</b></div>
          <div><span>{{ L('Année écoulée', 'Year elapsed') }}</span><b>{{ nombre(+v['PctAnnee'], 1) }} %</b></div>
          <div><span>{{ L('Contrôles sur 24 h', 'Checks in 24 h') }}</span><b>{{ nombre(+v['Controles24h'], 0) }}</b></div>
          <div><span>{{ L('Rejets sur 24 h', 'Rejections in 24 h') }}</span><b>{{ nombre(+v['Rejets24h'], 0) }}</b></div>
        </div>
      } @else { <p class="muted">…</p> }
    </section>

    <section class="panel">
      <header>
        <h3>💶 {{ L('Fonds par groupement', 'Funds by group') }}</h3>
        <span class="src">KPI · Pharma/KPI/Fonds · MDX</span>
        <label class="flt">{{ L('Année', 'Year') }} <select [value]="anneeF()" (change)="anneeF.set($any($event.target).value); charger()">@for (o of annees(); track o.value) { <option [value]="o.value">{{ o.text }}</option> }</select></label>
        <label class="flt">{{ L('Groupement', 'Group') }} <select [value]="groupe()" (change)="groupe.set($any($event.target).value); charger()"><option value="">{{ L('Tous', 'All') }}</option>@for (o of groupes(); track o.value) { <option [value]="o.value">{{ o.text }}</option> }</select></label>
        <button class="sec mini" (click)="api.set(api() === 'f' ? '' : 'f')">API</button>
      </header>
      @if (api() === 'f') { <div class="api"><div><b>POST</b> <code>{{ URL }}</code><pre>{{ corps('Fonds', filtresF()) }}</pre></div><pre>{{ json('f') }}</pre></div> }
      <table>
        <thead><tr><th>{{ L('Groupement', 'Group') }}</th><th class="n">{{ L('Budget', 'Budget') }}</th><th class="n">{{ L('Engagé', 'Committed') }}</th><th class="n">{{ L('Reste', 'Left') }}</th><th class="n">{{ L('% consommé', '% used') }}</th></tr></thead>
        <tbody>
          @for (s of f(); track s['seriesName']) {
            <tr><td>{{ s['seriesName'] }}</td><td class="n">{{ eur(+s['Budget']) }}</td><td class="n">{{ eur(+s['Engage']) }}</td><td class="n">{{ eur(+s['Reste']) }}</td>
              <td class="n"><span class="lampe" [style.background]="couleur('PctConso', +s['PctConso'])"></span>{{ nombre(+s['PctConso'], 1) }} %</td></tr>
          } @empty { <tr><td colspan="5" class="muted">{{ L('Aucune donnée', 'No data') }}</td></tr> }
        </tbody>
      </table>
    </section>

    <section class="panel">
      <header>
        <h3>⛔ {{ L('Commandes rejetées par motif', 'Rejected orders by reason') }}</h3>
        <span class="src">KPI · Pharma/KPI/Rejets · {{ L('MDX dynamique (%OnGetMDX)', 'dynamic MDX (%OnGetMDX)') }}</span>
        <label class="flt">{{ L('Application', 'Application') }} <select [value]="appli()" (change)="appli.set($any($event.target).value); charger()"><option value="">{{ L('Toutes', 'All') }}</option>@for (o of applis(); track o.value) { <option [value]="o.value">{{ o.text }}</option> }</select></label>
        <button class="sec mini" (click)="api.set(api() === 'r' ? '' : 'r')">API</button>
      </header>
      @if (api() === 'r') { <div class="api"><div><b>POST</b> <code>{{ URL }}</code><pre>{{ corps('Rejets', filtresR()) }}</pre></div><pre>{{ json('r') }}</pre></div> }
      <table>
        <thead><tr><th>{{ L('Motif', 'Reason') }}</th><th class="n">{{ L('Rejets', 'Rejections') }}</th><th class="barre">{{ L('Part', 'Share') }}</th><th class="n">{{ L('Montant rejeté', 'Amount rejected') }}</th><th class="n">{{ L('Taux', 'Rate') }}</th></tr></thead>
        <tbody>
          @for (s of r(); track s['seriesName']) {
            <tr><td>{{ s['seriesName'] }}</td><td class="n">{{ nombre(+s['Rejets'], 0) }}</td>
              <td class="barre"><div class="rail"><div class="plein" [style.width.%]="part(+s['Rejets'])"></div></div></td>
              <td class="n">{{ eur(+s['MontantRejete']) }}</td>
              <td class="n"><span class="lampe" [style.background]="couleur('TauxRejet', +s['TauxRejet'])"></span>{{ nombre(+s['TauxRejet'], 1) }} %</td></tr>
          } @empty { <tr><td colspan="5" class="muted">{{ L('Aucune donnée', 'No data') }}</td></tr> }
        </tbody>
      </table>
    </section>

    <section class="panel">
      <header>
        <h3>📦 {{ L('Stocks sous le seuil de réapprovisionnement', 'Stocks below the reorder threshold') }}</h3>
        <span class="src">KPI · Pharma/KPI/Stocks · SQL</span>
        <button class="sec mini" (click)="api.set(api() === 's' ? '' : 's')">API</button>
      </header>
      @if (api() === 's') { <div class="api"><div><b>POST</b> <code>{{ URL }}</code><pre>{{ corps('Stocks', []) }}</pre></div><pre>{{ json('s') }}</pre></div> }
      <div class="scroll">
        <table>
          <thead><tr><th>{{ L('Entrepôt', 'Warehouse') }}</th><th class="n">{{ L('Références', 'Items') }}</th><th class="n">{{ L('Boîtes', 'Boxes') }}</th><th class="n">{{ L('Sous le seuil', 'Below threshold') }}</th></tr></thead>
          <tbody>
            @for (s of st(); track s['seriesName']) {
              <tr><td>{{ s['seriesName'] }}</td><td class="n">{{ nombre(+s['Lignes'], 0) }}</td><td class="n">{{ nombre(+s['Boites'], 0) }}</td>
                <td class="n"><span class="lampe" [style.background]="couleur('SousSeuil', +s['SousSeuil'])"></span>{{ nombre(+s['SousSeuil'], 0) }}</td></tr>
            } @empty { <tr><td colspan="4" class="muted">{{ L('Aucune donnée', 'No data') }}</td></tr> }
          </tbody>
        </table>
      </div>
    </section>`,
  styles: `
    :host { display: block; }
    .panel { margin-bottom: 1rem; }
    header { display: flex; flex-wrap: wrap; align-items: baseline; gap: .3rem .6rem; } header h3 { margin: 0 0 .6rem; flex: 1 1 12rem; min-width: 0; }
    .src { color: #8793a6; font-size: .72rem; font-weight: 600; } button.mini { padding: .1rem .5rem; font-size: .8rem; }
    .flt { font-size: .8rem; color: #5b6b82; display: inline-flex; align-items: center; gap: .3rem; } .flt select { padding: .15rem .3rem; font-size: .85rem; }
    .api { background: #f6f8fc; border-radius: 8px; padding: .5rem .7rem; margin-bottom: .6rem; font-size: .8rem; } .api pre { margin: .2rem 0 .5rem; white-space: pre-wrap; word-break: break-word; max-height: 14rem; overflow: auto; } .api b { color: #373A8B; }
    .meters { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: .8rem; }
    .meter { display: grid; justify-items: center; gap: .1rem; padding: .6rem .4rem .7rem; background: #f6f8fc; border-radius: 14px; } .meter svg { width: 100%; max-width: 13rem; height: auto; } .meter small { color: #5b6b82; font-size: .75rem; }
    path { fill: none; stroke-width: 15; stroke-linecap: butt; } path.fond { stroke: #dfe5ef; } .pc { text-anchor: middle; font-size: 24px; font-weight: 700; fill: #0b2545; font-variant-numeric: tabular-nums; }
    .tuiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: .6rem; margin-top: .8rem; } .tuiles div { background: #f6f8fc; border-radius: 10px; padding: .5rem .7rem; display: grid; } .tuiles span { color: #5b6b82; font-size: .78rem; } .tuiles b { font-size: 1.2rem; }
    .scroll { max-height: 22rem; overflow: auto; }
    table { width: 100%; border-collapse: collapse; font-size: .88rem; } th, td { padding: .35rem .5rem; border-bottom: 1px solid #eef2f8; text-align: left; white-space: nowrap; }
    th { position: sticky; top: 0; z-index: 1; background: #fff; } th.n, td.n { text-align: right; font-variant-numeric: tabular-nums; }
    .barre { min-width: 9rem; width: 30%; } .rail { height: .7rem; background: #dfe5ef; border-radius: 6px; } .plein { height: 100%; border-radius: 6px; background: #c51b8a; min-width: 2px; }
    .lampe { display: inline-block; width: .7rem; height: .7rem; border-radius: 50%; margin-right: .45rem; vertical-align: baseline; }`,
})
export class Indicateurs implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  protected readonly L = L;
  protected readonly URL = URL_KPI;
  private timer?: ReturnType<typeof setInterval>;
  private readonly annee = String(new Date().getFullYear());

  erreur = signal(''); api = signal('');
  c = signal<Serie | null>(null); f = signal<Serie[]>([]); r = signal<Serie[]>([]); st = signal<Serie[]>([]);
  annees = signal<Option[]>([{ text: this.annee, value: this.annee }]); groupes = signal<Option[]>([]); applis = signal<Option[]>([]);
  anneeC = signal(this.annee); anneeF = signal(this.annee); groupe = signal(''); appli = signal('');
  private brut: Record<string, unknown> = {};

  /** Compteurs du KPI Controle : propriété, libellé, unité, décimales, aide. */
  readonly metres = [
    { p: 'PctConso', label: () => L('Budget consommé', 'Budget used'), unite: ' %', dec: 1, aide: () => L('Part du budget annuel déjà engagée', 'Share of the annual budget already committed') },
    { p: 'TauxRejet', label: () => L('Taux de rejet', 'Rejection rate'), unite: ' %', dec: 1, aide: () => L('Commandes rejetées / commandes contrôlées', 'Rejected / checked orders') },
    { p: 'Suspendus', label: () => L('Comptes suspendus', 'Suspended accounts'), unite: '', dec: 0, aide: () => L('Clients dont le compte est suspendu', 'Customers whose account is suspended') },
  ];

  ngOnInit() {
    const membres = (kpi: string, filtre: string, cible: (o: Option[]) => void) =>
      this.http.get<{ Result?: { FilterMembers?: Option[] } }>(`${URL_INFO}/${kpi}.kpi/${filtre}`).pipe(catchError(() => of(null)))
        .subscribe(r => { const o = r?.Result?.FilterMembers; if (o?.length) cible(o.map(x => ({ text: String(x.text), value: String(x.value) }))); });
    membres('Controle', 'Annee', o => this.annees.set(o));
    membres('Fonds', 'Groupement', o => this.groupes.set(o));
    membres('Rejets', 'Application', o => this.applis.set(o));
    this.charger(); this.timer = setInterval(() => this.charger(), 15000);
  }
  ngOnDestroy() { clearInterval(this.timer); }

  filtresC(): Filtre[] { return [{ name: 'Annee', value: this.anneeC() }]; }
  filtresF(): Filtre[] { return [{ name: 'Annee', value: this.anneeF() }, ...(this.groupe() ? [{ name: 'Groupement', value: this.groupe() }] : [])]; }
  filtresR(): Filtre[] { return this.appli() ? [{ name: 'Application', value: this.appli() }] : []; }
  /** Corps de la requête KPIExecute (affiché par le bouton API et envoyé tel quel). */
  corps(kpi: string, filtres: Filtre[]): string { return JSON.stringify({ KPI: `Pharma/KPI/${kpi}`, ...(filtres.length ? { FILTERS: filtres } : {}) }, null, 2); }
  json(cle: string): string { const s = JSON.stringify(this.brut[cle] ?? {}, null, 1); return s.length > 2500 ? s.slice(0, 2500) + '\n…' : s; }

  private appel(cle: string, kpi: string, filtres: Filtre[]) {
    return this.http.post<ReponseKpi>(URL_KPI, { KPI: `Pharma/KPI/${kpi}`, ...(filtres.length ? { FILTERS: filtres } : {}) }).pipe(
      map(rep => {
        this.brut[cle] = rep;
        const err = rep.Info?.Error; if (err) throw new Error(typeof err === 'string' ? err : err.ErrorMessage);
        return rep.Result?.Series ?? [];
      }),
      catchError(e => { this.erreur.set(`${kpi} : ${e?.message ?? e}`); return of(null); }));
  }

  charger() {
    this.erreur.set('');
    forkJoin([this.appel('c', 'Controle', this.filtresC()), this.appel('f', 'Fonds', this.filtresF()), this.appel('r', 'Rejets', this.filtresR()), this.appel('s', 'Stocks', [])])
      .subscribe(([c, f, r, s]) => {
        if (c) this.c.set(c[0] ?? null);
        if (f) this.f.set(f.filter(x => x['Budget'] !== ''));
        if (r) this.r.set(r.filter(x => x['Rejets'] !== '').sort((a, b) => +b['Rejets'] - +a['Rejets']));
        if (s) this.st.set([...s].sort((a, b) => +b['SousSeuil'] - +a['SousSeuil']));
      });
  }

  /** Couleur d'une valeur : vert sous le seuil orange, orange jusqu'au seuil rouge, rouge au-delà. */
  couleur(p: string, v: number) { const s = SEUILS[p]; return !s || !isFinite(v) ? VERT : v >= s[1] ? ROUGE : v >= s[0] ? AMBRE : VERT; }
  fraction(p: string, v: number) { const s = SEUILS[p]; return s ? Math.min(100, Math.max(0, ((v - s[2]) / (s[3] - s[2])) * 100)) : 0; }
  seuilsTexte(p: string) { const s = SEUILS[p]; return s ? `${L('orange', 'amber')} ≥ ${s[0]} · ${L('rouge', 'red')} ≥ ${s[1]}` : ''; }
  part(v: number) { const t = this.r().reduce((a, x) => a + (+x['Rejets'] || 0), 0); return t ? (v * 100) / t : 0; }
  /** Arc de la jauge (demi-cercle) pour ``p`` % : de la gauche (0 %) à la droite (100 %). */
  arc(p: number) { const t = Math.PI * Math.min(100, Math.max(0, p)) / 100; return `M 15 95 A 75 75 0 0 1 ${(90 - 75 * Math.cos(t)).toFixed(2)} ${(95 - 75 * Math.sin(t)).toFixed(2)}`; }
  nombre(v: number, dec: number) { return (isFinite(v) ? v : 0).toLocaleString(LOCALE, { minimumFractionDigits: dec, maximumFractionDigits: dec }); }
  eur(v: number) { return (isFinite(v) ? v : 0).toLocaleString(LOCALE, { maximumFractionDigits: 0 }) + ' €'; }
}
