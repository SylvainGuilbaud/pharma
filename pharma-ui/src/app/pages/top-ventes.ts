import { effect, untracked, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { forkJoin, switchMap } from 'rxjs';
import { ChartCmp } from './chart';
import { DetailPopup } from './detail-popup';
import { AUJOURDHUI, DetailLive } from './detail-live';
import { Api, GATEWAY } from '../api';
import { DeepSee, Grille } from '../deepsee';
import { L } from '../i18n';
import { Fenetre30, MINUTES_FENETRE, fenetre30 } from './fenetre30';
import { vq } from './view';
import { LiveTick } from './live-tick';

/** Commandes d'aujourd'hui entre deux minutes « HH:MM » (bornes incluses ; elles n'ont pas besoin d'exister dans le cube). */
const portee = (debut: string, fin: string) => ` WHERE ([Date].[H1].[Jour].&[NOW]) %FILTER [Heure].[H1].[HeureMinute].&[${debut}]:&[${fin}]`;
const MDX_PRODUITS = (debut: string, fin: string) => 'SELECT {[Measures].[CA]} ON 0, NON EMPTY TOPCOUNT([Produit].[H1].[Produit].Members,5,[Measures].[CA]) ON 1 FROM [PharmaVentes]' + portee(debut, fin);
const MDX_VILLES = (debut: string, fin: string) => 'SELECT {[Measures].[CA]} ON 0, NON EMPTY TOPCOUNT([Ville].[H1].[Ville].Members,5,[Measures].[CA]) ON 1 FROM [PharmaVentes]' + portee(debut, fin);
const court = (s: string) => (s.length > 24 ? s.slice(0, 23) + '…' : s);
const analyzer = (pivot: string) => `${GATEWAY}/csp/pharma/_DeepSee.UI.Analyzer.zen?PIVOT=Pharma/Pivots/${pivot}.pivot&$NAMESPACE=PHARMA`;
const TURQUOISE = '#6FB0AC', ORANGE = '#f4a62a';

interface Ville { nom: string; cle: string; ca: number; }

/** Top 5 des produits et des villes par chiffre d'affaires sur les 30 dernières minutes (cube PharmaVentes, API REST DeepSee), barres horizontales triées par ordre décroissant.
 *  Clic sur une barre : lignes sources ; « ↗ Analyzer » : pivot correspondant (tout l'historique du jour, sans la fenêtre de 30 minutes). */
@Component({
  selector: 'app-top-ventes',
  imports: [ChartCmp, DetailPopup],
  template: `
    <section class="panel">
      <h3>{{ L('Top 5 médicaments', 'Top 5 drugs') }} · {{ MINUTES }} min <a class="ana" href="#" (click)="$event.preventDefault(); analyseur('produits')" title="Analyzer">↗</a></h3>
      @if (erreur()) { <p class="error">{{ erreur() }}</p> } @else if (!produits()) { <p class="muted">…</p> }
      @else if (vide()) { <p class="muted">{{ L('Aucune vente sur la période.', 'No sales in the period.') }}</p> }
      @else { <div class="graph"><app-chart type="bar" [horizontal]="true" [labels]="libProduits()" [datasets]="serieProduits()" (pick)="detailProduit($event)" /></div> }
    </section>
    <section class="panel">
      <h3>{{ L('Top 5 villes', 'Top 5 cities') }} · {{ MINUTES }} min <a class="ana" href="#" (click)="$event.preventDefault(); analyseur('villes')" title="Analyzer">↗</a></h3>
      @if (!produits()) { <p class="muted">…</p> } @else if (!villes().length) { <p class="muted">{{ L('Aucune vente sur la période.', 'No sales in the period.') }}</p> }
      @else { <div class="graph"><app-chart type="bar" [horizontal]="true" [labels]="libVilles()" [datasets]="serieVilles()" (pick)="detailVille($event)" /></div> }
    </section>
    @if (dl.etat(); as d) { <app-detail-popup [titre]="d.titre" [source]="d.cube" [donnees]="d.donnees" [erreur]="d.erreur" (fermer)="dl.fermer()" /> }`,
  styles: `:host { display: contents; } .graph { height: clamp(85px, 13vh, 130px); --chart-min: 0px; position: relative; } h3 { margin: 0 0 .2rem; font-size: 1rem; display: flex; justify-content: space-between; gap: .5rem; } .ana { font-size: .75rem; font-weight: 600; white-space: nowrap; } p { margin: 0; font-size: .8rem; }`,
})
export class TopVentes implements OnInit, OnDestroy {
  private readonly ds = inject(DeepSee);
  private readonly api = inject(Api);
  protected readonly dl = new DetailLive(this.ds);
  protected readonly L = L; protected readonly MINUTES = MINUTES_FENETRE; protected readonly vq = vq; protected readonly analyzer = analyzer;
  protected readonly vide = signal(false);
  protected readonly produits = signal<Grille | null>(null);
  protected readonly villes = signal<Ville[]>([]);
  protected readonly erreur = signal('');
  private fenetre?: Fenetre30;
  private timer?: ReturnType<typeof setInterval>;

  private readonly listeProduits = computed(() => (this.produits()?.lignes ?? []).map(l => ({ nom: l.libelle, cle: l.cle ?? l.libelle, ca: l.valeurs[0] ?? 0 })).filter(x => x.nom && x.ca > 0).sort((a, b) => b.ca - a.ca).slice(0, 5));
  protected readonly libProduits = computed(() => this.listeProduits().map(x => court(x.nom)));
  protected readonly serieProduits = computed(() => [{ label: L('CA HT (€)', 'Revenue (€)'), data: this.listeProduits().map(x => x.ca), color: TURQUOISE }]);
  protected readonly libVilles = computed(() => this.villes().map(x => x.nom));
  protected readonly serieVilles = computed(() => [{ label: L('CA HT (€)', 'Revenue (€)'), data: this.villes().map(x => x.ca), color: ORANGE }]);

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
  private fx = effect(() => { this.tick.n(); untracked(() => this.charger()); });
  ngOnInit() { this.tick.demarrer(); }
  ngOnDestroy() { this.tick.arreter(); }
  private charger() {
    fenetre30(this.api).pipe(switchMap(f => { this.fenetre = f; return forkJoin([this.ds.mdx(MDX_PRODUITS(f.debut, f.fin)), this.ds.mdx(MDX_VILLES(f.debut, f.fin))]); })).subscribe({
      next: ([p, ph]) => {
        this.produits.set(p); this.erreur.set(''); this.vide.set(!p.lignes.some(l => (l.valeurs[0] ?? 0) > 0));
        this.villes.set(ph.lignes.map(l => ({ nom: l.libelle, cle: l.cle ?? l.libelle, ca: l.valeurs[0] ?? 0 })).filter(x => x.nom && x.ca > 0).sort((a, b) => b.ca - a.ca).slice(0, 5));
      },
      error: e => this.erreur.set(String(e?.message ?? e)),
    });
  }
}
