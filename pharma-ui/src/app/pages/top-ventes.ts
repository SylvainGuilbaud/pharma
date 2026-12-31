import { effect, untracked, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { map, switchMap } from 'rxjs';
import { ChartCmp } from './chart';
import { MiniTable, nombre } from './mini-table';
import { DetailPopup } from './detail-popup';
import { AUJOURDHUI, DetailLive } from './detail-live';
import { Api, GATEWAY } from '../api';
import { DeepSee, Grille } from '../deepsee';
import { L } from '../i18n';
import { Fenetre30, MINUTES_FENETRE, fenetre30 } from './fenetre30';
import { vq } from './view';
import { Chargeur, LiveTick } from './live-tick';

/** Commandes d'aujourd'hui entre deux minutes « HH:MM » (bornes incluses ; elles n'ont pas besoin d'exister dans le cube). */
const portee = (debut: string, fin: string) => ` WHERE ([Date].[H1].[Jour].&[NOW]) %FILTER [Heure].[H1].[HeureMinute].&[${debut}]:&[${fin}]`;
const MDX_PRODUITS = (debut: string, fin: string) => 'SELECT {[Measures].[CA]} ON 0, NON EMPTY TOPCOUNT([Produit].[H1].[Produit].Members,5,[Measures].[CA]) ON 1 FROM [PharmaVentes]' + portee(debut, fin);
/** Même top 5, détaillé par ville (produit × ville) : chaque barre est découpée en tronçons. */
const MDX_PRODUITS_VILLES = (debut: string, fin: string) => 'SELECT {[Measures].[CA]} ON 0, NON EMPTY CROSSJOIN(TOPCOUNT([Produit].[H1].[Produit].Members,5,[Measures].[CA]),[Ville].[H1].[Ville].Members) ON 1 FROM [PharmaVentes]' + portee(debut, fin);
const MDX_VILLES_PRODUITS = (debut: string, fin: string) => 'SELECT {[Measures].[CA]} ON 0, NON EMPTY CROSSJOIN(TOPCOUNT([Ville].[H1].[Ville].Members,5,[Measures].[CA]),[Produit].[H1].[Produit].Members) ON 1 FROM [PharmaVentes]' + portee(debut, fin);
export interface Barre { nom: string; cle: string; ca: number; troncons: { nom: string; ca: number }[]; }
/** Regroupe les lignes « Parent / Détail » d'un croisement en barres (une par parent) découpées en tronçons, triées par CA décroissant. */
/** Regroupe les lignes d'un croisement Produit × Ville en barres (une par membre de la dimension `parent`) découpées en tronçons (l'autre dimension), triées par CA décroissant.
 *  L'ordre des membres dans un tuple dépend de DeepSee : on se repère aux noms de dimension. */
export function barres(g: Grille | null, parent: string, detail: string, max = 5): Barre[] {
  const par = new Map<string, Barre>();
  for (const l of g?.lignes ?? []) {
    const ca = l.valeurs[0] ?? 0, p = l.membres?.[parent], d = l.membres?.[detail];
    if (!p || !d || ca <= 0) continue;
    const b = par.get(p) ?? { nom: p, cle: p, ca: 0, troncons: [] };
    b.ca += ca; b.troncons.push({ nom: d, ca }); par.set(p, b);
  }
  return [...par.values()].map(b => ({ ...b, troncons: b.troncons.sort((x, y) => y.ca - x.ca) })).sort((a, b) => b.ca - a.ca).slice(0, max);
}
/** Séries empilées : la série k porte le k-ième tronçon (le plus gros d'abord) de chaque barre. */
export function series(bs: Barre[], couleur: string, unite = '€') {
  const n = Math.max(0, ...bs.map(b => b.troncons.length));
  return Array.from({ length: n }, (_, k) => ({ label: `${k + 1}`, data: bs.map(b => b.troncons[k]?.ca ?? 0), color: couleur, segment: true, unite, etiquettes: bs.map(b => b.troncons[k]?.nom ?? '') }));
}
const MDX_VILLES = (debut: string, fin: string) => 'SELECT {[Measures].[CA]} ON 0, NON EMPTY TOPCOUNT([Ville].[H1].[Ville].Members,5,[Measures].[CA]) ON 1 FROM [PharmaVentes]' + portee(debut, fin);
const court = (s: string) => (s.length > 24 ? s.slice(0, 23) + '…' : s);
const analyzer = (pivot: string) => `${GATEWAY}/csp/pharma/_DeepSee.UI.Analyzer.zen?PIVOT=Pharma/Pivots/${pivot}.pivot&$NAMESPACE=PHARMA`;
const TURQUOISE = '#6FB0AC', ORANGE = '#f4a62a';

type Ville = Barre;

/** Top 5 des produits et des villes par chiffre d'affaires sur les 30 dernières minutes (cube PharmaVentes, API REST DeepSee), barres horizontales triées par ordre décroissant.
 *  Clic sur une barre : lignes sources ; « ↗ Analyzer » : pivot correspondant (tout l'historique du jour, sans la fenêtre de 30 minutes). */
@Component({
  selector: 'app-top-ventes',
  imports: [ChartCmp, DetailPopup, MiniTable],
  template: `
    <section class="panel">
      <h3>{{ L('Top 5 médicaments', 'Top 5 drugs') }} · {{ MINUTES }} min <span class="liens"><button class="loupe" (click)="basculer('produits')" [title]="table()['produits'] ? L('Graphique', 'Chart') : L('Tableau', 'Table')">{{ table()['produits'] ? '📊' : '▦' }}</button><button class="loupe" (click)="grand.set('produits')" [title]="L('Agrandir', 'Enlarge')">⤢</button><a class="ana" href="#" (click)="$event.preventDefault(); analyseur('produits')" title="Analyzer">↗</a></span></h3>
      @if (erreur()) { <p class="error">{{ erreur() }}</p> } @else if (!produits()) { <p class="muted">…</p> }
      @else if (vide()) { <p class="muted">{{ L('Aucune vente sur la période.', 'No sales in the period.') }}</p> }
      @else if (table()['produits']) { <app-mini-table [colonnes]="cols('produits')" [lignes]="rows('produits')" [nbTexte]="2" /> }
      @else { <div class="graph"><app-chart type="bar" [horizontal]="true" [labels]="libProduits()" [datasets]="serieProduits()" (pick)="detailProduit($event)" /></div> }
    </section>
    <section class="panel">
      <h3>{{ L('Top 5 villes', 'Top 5 cities') }} · {{ MINUTES }} min <span class="liens"><button class="loupe" (click)="basculer('villes')" [title]="table()['villes'] ? L('Graphique', 'Chart') : L('Tableau', 'Table')">{{ table()['villes'] ? '📊' : '▦' }}</button><button class="loupe" (click)="grand.set('villes')" [title]="L('Agrandir', 'Enlarge')">⤢</button><a class="ana" href="#" (click)="$event.preventDefault(); analyseur('villes')" title="Analyzer">↗</a></span></h3>
      @if (!produits()) { <p class="muted">…</p> } @else if (!villes().length) { <p class="muted">{{ L('Aucune vente sur la période.', 'No sales in the period.') }}</p> }
      @else if (table()['villes']) { <app-mini-table [colonnes]="cols('villes')" [lignes]="rows('villes')" [nbTexte]="2" /> }
      @else { <div class="graph"><app-chart type="bar" [horizontal]="true" [labels]="libVilles()" [datasets]="serieVilles()" (pick)="detailVille($event)" /></div> }
    </section>
    @if (grand(); as g) {
      <div class="fond" (click)="grand.set(null)"><section class="grand" (click)="$event.stopPropagation()">
        <h3>{{ g === 'produits' ? L('Top 5 médicaments', 'Top 5 drugs') : L('Top 5 villes', 'Top 5 cities') }} · {{ MINUTES }} min <span class="liens"><button class="loupe" (click)="basculer(g)" [title]="table()[g] ? L('Graphique', 'Chart') : L('Tableau', 'Table')">{{ table()[g] ? '📊' : '▦' }}</button><button class="loupe" (click)="grand.set(null)" [title]="L('Fermer', 'Close')">✕</button></span></h3>
        @if (table()[g]) { <app-mini-table style="--haut: 70vh" [colonnes]="cols(g)" [lignes]="rows(g)" [nbTexte]="2" /> } @else {
        <div class="graph">
          @if (g === 'produits') { <app-chart type="bar" [horizontal]="true" [labels]="libProduits()" [datasets]="serieProduits()" (pick)="detailProduit($event)" /> }
          @else { <app-chart type="bar" [horizontal]="true" [labels]="libVilles()" [datasets]="serieVilles()" (pick)="detailVille($event)" /> }
        </div> }
      </section></div>
    }
    @if (dl.etat(); as d) { <app-detail-popup [titre]="d.titre" [source]="d.cube" [donnees]="d.donnees" [erreur]="d.erreur" (fermer)="dl.fermer()" /> }`,
  styles: `:host { display: contents; } .fond { position: fixed; inset: 0; background: #0b254599; z-index: 60; display: grid; place-items: center; padding: 1.5rem; box-sizing: border-box; } .grand { width: min(1200px, 100%); background: #fff; border-radius: 12px; padding: 1rem 1.2rem; box-sizing: border-box; } .grand .graph { height: 70vh; } .loupe { border: 0; background: none; cursor: pointer; font-size: .95rem; padding: 0 .2rem; color: inherit; } .liens { display: inline-flex; gap: .6rem; align-items: center; } .graph { height: clamp(85px, 13vh, 130px); --chart-min: 0px; position: relative; } h3 { margin: 0 0 .2rem; font-size: .82rem; font-weight: 650; display: flex; justify-content: space-between; gap: .5rem; } .ana { font-size: .75rem; font-weight: 600; white-space: nowrap; } p { margin: 0; font-size: .8rem; }`,
})
export class TopVentes implements OnInit, OnDestroy {
  private readonly ds = inject(DeepSee);
  private readonly api = inject(Api);
  protected readonly dl = new DetailLive(this.ds);
  protected readonly L = L; protected readonly MINUTES = MINUTES_FENETRE; protected readonly vq = vq; protected readonly analyzer = analyzer;
  protected readonly vide = signal(false);
  protected readonly produits = signal<Grille | null>(null);
  protected readonly villes = signal<Ville[]>([]);
  protected readonly grand = signal<'produits' | 'villes' | null>(null);
  protected readonly erreur = signal('');
  protected readonly table = signal<Record<string, boolean>>({ produits: false, villes: false });
  protected basculer(q: string) { this.table.update(t => ({ ...t, [q]: !t[q] })); }
  protected cols(q: string) { return [q === 'produits' ? L('Médicament', 'Drug') : L('Ville', 'City'), q === 'produits' ? L('Ville', 'City') : L('Médicament', 'Drug'), L('CA HT (€)', 'Sales (€)')]; }
  protected rows(q: string) { return (q === 'produits' ? this.listeProduits() : this.villes()).flatMap(b => b.troncons.map(t => [b.nom, t.nom, nombre(t.ca)])); }
  private fenetre?: Fenetre30;
  private timer?: ReturnType<typeof setInterval>;

  private readonly listeProduits = computed(() => barres(this.produits(), 'Produit', 'Ville'));
  protected readonly libProduits = computed(() => this.listeProduits().map(x => court(x.nom)));
  protected readonly serieProduits = computed(() => series(this.listeProduits(), TURQUOISE));
  protected readonly libVilles = computed(() => this.villes().map(x => x.nom));
  protected readonly serieVilles = computed(() => series(this.villes(), ORANGE));

  /** Lignes sources du produit sur la fenêtre de 30 minutes. */
  detailProduit(i: number) {
    const p = this.listeProduits()[i], f = this.fenetre; if (!p || !f) return;
    this.dl.ouvrir(`${L('Top 5 médicaments', 'Top 5 drugs')} › ${p.nom}`, 'PharmaVentes', [AUJOURDHUI, { dim: 'Produit', hier: 'H1', niveau: 'Produit', cle: p.cle, nom: p.nom }],
      ` %FILTER [Heure].[H1].[HeureMinute].&[${f.debut}]:&[${f.fin}]`);
  }
  /** Lignes sources de la ville sur la fenêtre de 30 minutes. */
  detailVille(i: number) {
    const v = this.villes()[i], f = this.fenetre; if (!v || !f) return;
    this.dl.ouvrir(`${L('Top 5 villes', 'Top 5 cities')} › ${v.nom}`, 'PharmaVentes', [AUJOURDHUI, { dim: 'Ville', hier: 'H1', niveau: 'Ville', cle: v.cle, nom: v.nom }],
      ` %FILTER [Heure].[H1].[HeureMinute].&[${f.debut}]:&[${f.fin}]`);
  }

  /** Ouvre dans l'Analyzer la requête du graphique, fenêtre de 30 minutes comprise (pivot en mode MDX manuel, POST /pharma/api/pivot-mdx).
   *  Les villes n'ayant pas de niveau dans le cube, l'Analyzer détaille les pharmacies de la fenêtre. */
  async analyseur(quoi: 'produits' | 'villes') {
    const f = this.fenetre; if (!f) return;
    const prod = quoi === 'produits', titre = `${prod ? L('Top 5 médicaments', 'Top 5 drugs') : L('Top 5 villes', 'Top 5 cities')} · ${MINUTES_FENETRE} min`;
    const corps = {
      cube: 'PharmaVentes', titre, mesure: '[Measures].[CA]', mesures: [{ spec: '[Measures].[CA]', text: 'CA' }],
      lignes: { spec: prod ? '[Produit].[H1].[Produit].Members' : '[Ville].[H1].[Ville].Members', tete: 5, ordre: 'BDESC' },
      filtres: [{ spec: '[Date].[H1].[Jour].&[NOW]', key: '&[NOW]', text: L("Aujourd'hui", 'Today') },
        { spec: `[Heure].[H1].[HeureMinute].&[${f.debut}]:&[${f.fin}]`, key: `&[${f.debut}]:&[${f.fin}]`, text: `${f.debut}–${f.fin}` }],
    };
    try {
      const res = await firstValueFrom(this.http.post<{ pivot: string }>('/pharma/api/pivot-mdx', corps));
      this.router.navigate(['/view'], { queryParams: vq(`${GATEWAY}/csp/pharma/_DeepSee.UI.Analyzer.zen?PIVOT=${res.pivot}.pivot&$NAMESPACE=PHARMA`, 'Analyzer · ' + titre) });
    } catch (e) { this.erreur.set(String((e as Error)?.message ?? e)); }
  }
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private tick = inject(LiveTick);
  private fx = effect(() => { this.tick.n(); untracked(() => this.chargeur.declencher(1000)); });
  ngOnInit() { this.tick.demarrer(); }
  ngOnDestroy() { this.tick.arreter(); }
  private readonly chargeur = new Chargeur(
    (ok, ko) => fenetre30(this.api).pipe(
      switchMap(f => { this.fenetre = f; return this.ds.mdx(MDX_PRODUITS_VILLES(f.debut, f.fin)).pipe(switchMap(p => this.ds.mdx(MDX_VILLES_PRODUITS(f.debut, f.fin)).pipe(map(ph => [p, ph] as const)))); })).subscribe({
      next: ([p, ph]) => {
        this.produits.set(p); this.vide.set(!barres(p, 'Produit', 'Ville').length);
        this.villes.set(barres(ph, 'Ville', 'Produit'));
        ok();
      },
      error: ko,
    }),
    m => this.erreur.set(m), () => this.erreur.set(''));
}
