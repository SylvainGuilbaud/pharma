import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { catchError, firstValueFrom, forkJoin, of } from 'rxjs';
import { GATEWAY } from '../api';
import { Retour } from '../retour';
import { vq } from './view';
import { DeepSee, Grille } from '../deepsee';
import { L, LOCALE } from '../i18n';

const ANNEE = new Date().getFullYear();
const AN = `[Annee].[H1].[Annee].&[${ANNEE}]`;
const MES = '{[Measures].[Budget],[Measures].[Engage],[Measures].[Reste],[Measures].[PctConso]}';
const VERT = '#2e9e6b', AMBRE = '#f4a62a', ROUGE = '#e0556b';

type Etat = 'ok' | 'vigilance' | 'critique';
interface Ligne { nom: string; cle?: string; budget: number; engage: number; reste: number; pctReste: number; }

/** Aplatit une grille DeepSee (Budget, Engage, Reste, PctConso) en lignes de fonds ; le pourcentage restant se déduit du % consommé. */
const lignes = (g: Grille | null): Ligne[] => (g?.lignes ?? []).map(l => ({ nom: l.libelle, cle: l.cle, budget: l.valeurs[0], engage: l.valeurs[1], reste: l.valeurs[2], pctReste: Math.max(0, 100 - l.valeurs[3]) }));

/** Fonds disponibles par client / filiale (cube PharmaFonds, API DeepSee) : jauges du reste de budget dans l'année, par groupement et au total, puis liste des clients
 *  triée du plus en tension au plus confortable. Chaque jauge se lit contre le temps : le trait noir marque la part de l'année qui reste à courir ; un reste de budget
 *  inférieur à ce trait ne couvre plus la consommation attendue jusqu'au 31 décembre (même règle que l'application Trésorerie du contrôle de fonds). */
@Component({
  selector: 'app-fonds',
  template: `
    <section class="panel">
      <header>
        <h3>💶 {{ L('Fonds disponibles dans l\\'année', 'Funds available this year') }} · {{ annee }}</h3>
        <span class="src">MDX · PharmaFonds · {{ L('jour', 'day') }} {{ jour }}/{{ jours }}</span>
        <button class="sec mini" (click)="mdxJauges.set(!mdxJauges())" [title]="L('Afficher les requêtes MDX de ce composant', 'Show the MDX queries of this component')">MDX</button>
        <button class="sec mini" (click)="analyzer(false)" [title]="L('Ouvrir la requête par groupement dans l\\'Analyzer', 'Open the per-group query in the Analyzer')">↗</button>
        <button class="sec mini" (click)="apiJauges.set(!apiJauges())" [title]="L('Afficher les API REST consommées par ce composant', 'Show the REST APIs used by this component')">API</button>
      </header>
      @if (mdxJauges()) { <div class="api"><b>MDX</b>@for (a of appels(false); track $index) { <pre>{{ mdxDe(a.corps) }}</pre> }</div> }
      @if (apiJauges()) {
        <div class="api">
          @for (a of appels(false); track $index) { <div><b>POST</b> <code>{{ a.url }}</code> <span class="src">{{ a.note }}</span><pre>{{ a.corps }}</pre></div> }
        </div>
      }
      <p class="muted">{{ L('Chaque jauge montre ce qui reste du budget annuel. Le trait noir indique la part de l\\'année qui reste à courir : sous ce trait, le reste ne couvre plus la consommation attendue jusqu\\'au 31 décembre.',
        'Each gauge shows what is left of the annual budget. The black tick marks the share of the year still to run: below it, what is left no longer covers the expected consumption until 31 December.') }}</p>
      @if (erreur()) { <p class="error">{{ erreur() }}</p> }
      <div class="jauges">
        @for (g of jauges(); track g.nom) {
          <button class="jauge" [class.sel]="groupement() === g.cle" [class.total]="!g.cle" (click)="choisir(g)" [title]="g.cle ? L('Filtrer les clients de ce groupement', 'Filter this group\\'s clients') : L('Tous les groupements', 'All groups')">
            <svg viewBox="0 0 180 112" role="img" [attr.aria-label]="g.nom + ' ' + pct(g.pctReste) + ' %'">
              <path [attr.d]="arc(100)" class="fond" />
              <path [attr.d]="arc(g.pctReste)" class="val" [style.stroke]="couleur(etat(g.pctReste))" />
              <line [attr.x1]="repere.x1" [attr.y1]="repere.y1" [attr.x2]="repere.x2" [attr.y2]="repere.y2" class="repere" />
              <text x="90" y="82" class="pc">{{ pct(g.pctReste) }} %</text>
              <text x="90" y="104" class="eur">{{ eur(g.reste) }}</text>
            </svg>
            <b>{{ g.nom }}</b>
            <small>{{ L('budget', 'budget') }} {{ eur(g.budget) }}</small>
          </button>
        }
        @if (!jauges().length && !erreur()) { <p class="muted">…</p> }
      </div>
    </section>

    <section class="panel">
      <header>
        <h3>{{ L('Clients et filiales', 'Customers and subsidiaries') }}@if (groupement()) { · {{ groupement() }} <button class="sec mini" (click)="groupement.set(null); charger()">✕</button> }</h3>
        <span class="src">{{ visibles().length }} / {{ clients().length }}</span>
        <button class="sec mini" (click)="mdxClients.set(!mdxClients())" [title]="L('Afficher la requête MDX de ce composant', 'Show the MDX query of this component')">MDX</button>
        <button class="sec mini" (click)="analyzer(true)" [title]="L('Ouvrir cette requête dans l\\'Analyzer', 'Open this query in the Analyzer')">↗</button>
        <button class="sec mini" (click)="apiClients.set(!apiClients())" [title]="L('Afficher les API REST consommées par ce composant', 'Show the REST APIs used by this component')">API</button>
      </header>
      @if (mdxClients()) { <div class="api"><b>MDX</b>@for (a of appels(true); track $index) { <pre>{{ mdxDe(a.corps) }}</pre> }</div> }
      @if (apiClients()) {
        <div class="api">
          @for (a of appels(true); track $index) { <div><b>POST</b> <code>{{ a.url }}</code> <span class="src">{{ a.note }}</span><pre>{{ a.corps }}</pre></div> }
        </div>
      }
      <div class="outils">
        <input type="search" [placeholder]="L('Rechercher un client ou une ville', 'Search a customer or city')" [value]="q()" (input)="q.set($any($event.target).value)" />
        <span class="pastilles">
          <button [class.sec]="filtre() !== ''" (click)="filtre.set('')">{{ L('Tous', 'All') }} ({{ clients().length }})</button>
          <button class="p-crit" [class.sec]="filtre() !== 'critique'" (click)="filtre.set('critique')">{{ L('Critique', 'Critical') }} ({{ compte('critique') }})</button>
          <button class="p-vig" [class.sec]="filtre() !== 'vigilance'" (click)="filtre.set('vigilance')">{{ L('Vigilance', 'Watch') }} ({{ compte('vigilance') }})</button>
        </span>
      </div>
      <div class="scroll">
        <table>
          <thead><tr><th>{{ L('Client', 'Customer') }}</th><th class="n">{{ L('Budget', 'Budget') }}</th><th class="n">{{ L('Engagé', 'Committed') }}</th><th class="n">{{ L('Reste', 'Left') }}</th><th class="barre">{{ L('Reste dans l\\'année', 'Left this year') }}</th><th>{{ L('État', 'Status') }}</th></tr></thead>
          <tbody>
            @for (c of visibles(); track c.nom) {
              <tr>
                <td>{{ c.nom }}</td><td class="n">{{ eur(c.budget) }}</td><td class="n">{{ eur(c.engage) }}</td><td class="n">{{ eur(c.reste) }}</td>
                <td class="barre"><div class="rail"><div class="plein" [style.width.%]="largeur(c.pctReste)" [style.background]="couleur(etat(c.pctReste))"></div><div class="trait" [style.left.%]="resteAnnee"></div></div><small>{{ pct(c.pctReste) }} %</small></td>
                <td><span class="chip" [class.crit]="etat(c.pctReste) === 'critique'" [class.vig]="etat(c.pctReste) === 'vigilance'">{{ libelleEtat(etat(c.pctReste)) }}</span></td>
              </tr>
            } @empty { <tr><td colspan="6" class="muted">{{ L('Aucun client', 'No customer') }}</td></tr> }
          </tbody>
        </table>
      </div>
    </section>`,
  styles: `
    :host { display: block; }
    .panel { margin-bottom: 1rem; }
    header { display: flex; flex-wrap: wrap; align-items: baseline; gap: .3rem .6rem; } header h3 { margin: 0 0 .6rem; flex: 1 1 12rem; min-width: 0; }
    .src { color: #8793a6; font-size: .72rem; font-weight: 600; } button.mini { padding: .1rem .5rem; font-size: .8rem; }
    .api { background: #f6f8fc; border-radius: 8px; padding: .5rem .7rem; margin-bottom: .6rem; font-size: .8rem; } .api pre { margin: .2rem 0 .5rem; white-space: pre-wrap; word-break: break-word; } .api b { color: #1d4ed8; }
    .jauges { display: grid; grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr)); gap: .8rem; }
    .jauge { display: grid; justify-items: center; gap: .1rem; padding: .6rem .4rem .7rem; background: #f6f8fc; color: #0b2545; border: 2px solid transparent; border-radius: 14px; cursor: pointer; font: inherit; }
    .jauge:hover { background: #eef3fb; } .jauge.sel { border-color: var(--blue); background: #eaf1ff; } .jauge.total { background: #0b2545; color: #fff; } .jauge.total small { color: #c7d1e0; }
    .jauge svg { width: 100%; max-width: 13rem; height: auto; } .jauge b { font-size: .95rem; } .jauge small { color: #5b6b82; }
    path { fill: none; stroke-width: 15; stroke-linecap: butt; } path.fond { stroke: #dfe5ef; } .jauge.total path.fond { stroke: #324a6d; }
    .repere { stroke: #0b2545; stroke-width: 3; } .jauge.total .repere { stroke: #fff; }
    .pc { text-anchor: middle; font-size: 24px; font-weight: 700; fill: currentColor; font-variant-numeric: tabular-nums; } .eur { text-anchor: middle; font-size: 12px; fill: currentColor; opacity: .75; }
    .outils { display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; margin-bottom: .6rem; } .outils input { flex: 1 1 14rem; max-width: 24rem; }
    .pastilles { display: flex; flex-wrap: wrap; gap: .4rem; } .pastilles button { padding: .25rem .8rem; font-size: .85rem; }
    .scroll { max-height: 26rem; overflow: auto; }
    table { width: 100%; border-collapse: collapse; font-size: .88rem; } th, td { padding: .35rem .5rem; border-bottom: 1px solid #eef2f8; text-align: left; white-space: nowrap; }
    th { position: sticky; top: 0; z-index: 1; background: #fff; } th.n, td.n { text-align: right; font-variant-numeric: tabular-nums; }
    .barre { min-width: 11rem; } td.barre { display: flex; align-items: center; gap: .5rem; border-bottom: 1px solid #eef2f8; } td.barre small { color: #5b6b82; min-width: 3.2rem; text-align: right; font-variant-numeric: tabular-nums; }
    .rail { position: relative; flex: 1; height: .7rem; background: #dfe5ef; border-radius: 6px; overflow: visible; } .plein { height: 100%; border-radius: 6px; min-width: 2px; }
    .trait { position: absolute; top: -.2rem; bottom: -.2rem; width: 3px; background: #0b2545; border-radius: 2px; }
    .chip { display: inline-block; padding: .05rem .6rem; border-radius: 999px; font-size: .75rem; background: #d8f3e8; color: #0d6b4a; } .chip.vig { background: #fdecc8; color: #8a5a00; } .chip.crit { background: #fadadd; color: #a1212f; }
    .p-crit:not(.sec) { background: ${ROUGE}; } .p-vig:not(.sec) { background: ${AMBRE}; color: #0b2545; }`,
})
export class Fonds implements OnInit, OnDestroy {
  private readonly ds = inject(DeepSee);
  protected readonly L = L;
  readonly annee = ANNEE;
  readonly jours = Math.round((new Date(ANNEE + 1, 0, 1).getTime() - new Date(ANNEE, 0, 1).getTime()) / 86400000);
  readonly jour = Math.min(this.jours, Math.floor((Date.now() - new Date(ANNEE, 0, 1).getTime()) / 86400000) + 1);
  /** Part de l'année qui reste à courir (%) : repère des jauges. */
  readonly resteAnnee = Math.max(0, 100 - (this.jour / this.jours) * 100);
  readonly repere = (() => { const t = Math.PI * this.resteAnnee / 100, c = (r: number) => ({ x: 90 - r * Math.cos(t), y: 95 - r * Math.sin(t) }), a = c(64), b = c(86); return { x1: a.x, y1: a.y, x2: b.x, y2: b.y }; })();

  total = signal<Ligne | null>(null);
  groupes = signal<Ligne[]>([]);
  clients = signal<Ligne[]>([]);
  groupement = signal<string | null>(null);
  q = signal(''); filtre = signal<'' | Etat>('');
  erreur = signal('');
  private timer?: ReturnType<typeof setInterval>;

  jauges = computed(() => [...(this.total() ? [{ ...this.total()!, nom: L('Tous les groupements', 'All groups'), cle: undefined as string | undefined }] : []), ...this.groupes()]);
  visibles = computed(() => {
    const q = this.q().trim().toLowerCase(), f = this.filtre();
    return [...this.clients()].filter(c => (!q || c.nom.toLowerCase().includes(q)) && (!f || this.etat(c.pctReste) === f)).sort((a, b) => a.pctReste - b.pctReste);
  });

  ngOnInit() { this.charger(); this.timer = setInterval(() => this.charger(), 10000); }
  ngOnDestroy() { clearInterval(this.timer); }

  apiJauges = signal(false); apiClients = signal(false); mdxJauges = signal(false); mdxClients = signal(false);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly retour = inject(Retour);
  /** Mémorise l'écran d'origine (onglet Fonds du Pilotage, ou profil Direction financière des tableaux de bord) pour le bouton « Retour » de l'Analyzer. */
  private memoriser() {
    const url = this.router.url.split('?')[0];
    if (url === '/pilotage') this.retour.memoriser('Pilotage › Fonds', { pilotage: { onglet: 'fonds', chemins: {}, modes: {}, fenetre: null, detail: null } });
    else if (url === '/dashboard') this.retour.memoriser('Tableaux de bord › ' + L('Direction financière', 'Finance'), { dashboard: { profil: 'finance' } });
  }
  mdxDe(corps: string): string { return (JSON.parse(corps) as { MDX: string }).MDX; }
  /** Ouvre dans l'Analyzer la requête par groupement (jauges) ou par client (liste) : pivot enregistré en mode manuel (POST /pharma/api/pivot-mdx). */
  async analyzer(clients: boolean) {
    const mdx = this.mdxDe(this.appels(clients).at(-1)!.corps), titre = clients ? L('Fonds par client', 'Funds per customer') : L('Fonds par groupement', 'Funds per group');
    try {
      const res = await firstValueFrom(this.http.post<{ pivot: string }>('/pharma/api/pivot-mdx', { cube: 'PharmaFonds', titre, mdx }));
      this.memoriser();
      this.router.navigate(['/view'], { queryParams: vq(`${GATEWAY}/csp/healthshare/pharma/_DeepSee.UI.Analyzer.zen?PIVOT=${res.pivot}.pivot&$NAMESPACE=PHARMA`, 'Analyzer · ' + titre) });
    } catch (e) { this.erreur.set(String((e as Error)?.message ?? e)); }
  }
  private readonly URL = '/api/deepsee/v3/PHARMA/Data/MDXExecute';
  private contexte(client: boolean) { const g = this.groupement(); return g && client ? `(${AN},${DeepSee.membre({ dim: 'Groupement', hier: 'H1', niveau: 'Groupement', cle: g })})` : `(${AN})`; }
  private mdx(axe: string, ctx: string) { return `SELECT ${MES} ON 0${axe} FROM [PharmaFonds] WHERE ${ctx}`; }
  private readonly AXE_G = ', NON EMPTY [Groupement].[H1].[Groupement].Members ON 1';
  private readonly AXE_C = ', NON EMPTY [Pharmacie].[H1].[Pharmacie].Members ON 1';
  /** API REST DeepSee consommées (rafraîchies toutes les 10 s) : requêtes MDX envoyées à MDXExecute. */
  appels(clients: boolean) {
    const j = (m: string) => JSON.stringify({ MDX: m }, null, 2);
    return clients
      ? [{ url: this.URL, note: L('clients et filiales du groupement choisi (ou tous)', 'customers and subsidiaries of the chosen group (or all)'), corps: j(this.mdx(this.AXE_C, this.contexte(true))) }]
      : [{ url: this.URL, note: L('jauge « Tous les groupements » (total)', '"All groups" gauge (total)'), corps: j(this.mdx('', this.contexte(false))) },
         { url: this.URL, note: L('une jauge par groupement', 'one gauge per group'), corps: j(this.mdx(this.AXE_G, this.contexte(false))) }];
  }

  charger() {
    const run = (m: string) => this.ds.mdx(m).pipe(catchError(e => { this.erreur.set(String(e?.message ?? e)); return of(null); }));
    forkJoin([run(this.mdx('', this.contexte(false))), run(this.mdx(this.AXE_G, this.contexte(false))), run(this.mdx(this.AXE_C, this.contexte(true)))]).subscribe(([t, gr, cl]) => {
      if (t && gr && cl) this.erreur.set('');
      if (t) this.total.set(lignes(t)[0] ?? null);
      if (gr) this.groupes.set(lignes(gr));
      if (cl) this.clients.set(lignes(cl));
    });
  }
  choisir(j: Ligne) { this.groupement.set(j.cle && this.groupement() !== j.cle ? j.cle : null); this.charger(); }

  etat(pctReste: number): Etat { return pctReste < this.resteAnnee ? 'critique' : pctReste < this.resteAnnee + 3 ? 'vigilance' : 'ok'; }
  couleur(e: Etat) { return e === 'critique' ? ROUGE : e === 'vigilance' ? AMBRE : VERT; }
  libelleEtat(e: Etat) { return e === 'critique' ? L('Critique', 'Critical') : e === 'vigilance' ? L('Vigilance', 'Watch') : L('Confortable', 'Comfortable'); }
  compte(e: Etat) { return this.clients().filter(c => this.etat(c.pctReste) === e).length; }
  /** Arc de la jauge (demi-cercle) pour ``p`` % : de la gauche (0 %) à la droite (100 %). */
  arc(p: number) { const t = Math.PI * Math.min(100, Math.max(0, p)) / 100; return `M 15 95 A 75 75 0 0 1 ${(90 - 75 * Math.cos(t)).toFixed(2)} ${(95 - 75 * Math.sin(t)).toFixed(2)}`; }
  largeur(p: number) { return Math.min(100, Math.max(0, p)); }
  pct(p: number) { return p.toLocaleString(LOCALE, { minimumFractionDigits: 1, maximumFractionDigits: 1 }); }
  eur(v: number) { return v.toLocaleString(LOCALE, { maximumFractionDigits: 0 }) + ' €'; }
}
