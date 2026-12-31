import { effect, untracked, Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, forkJoin } from 'rxjs';
import { ChartCmp } from './chart';
import { DetailPopup } from './detail-popup';
import { AUJOURDHUI, DetailLive } from './detail-live';
import { DeepSee, Grille } from '../deepsee';
import { Api, GATEWAY } from '../api';
import { L } from '../i18n';
import { Fenetre30, MINUTES_FENETRE as MINUTES, fenetre30 } from './fenetre30';
import { vq } from './view';
import { LiveTick } from './live-tick';

const PIVOT = 'V_Commandes_Minute';

/** Ventes du jour par heure:minute (pivot V_Commandes_Minute, API REST DeepSee) sur les 30 dernières minutes : CA en barres, boîtes et commandes en courbes. Clic sur une barre : lignes sources de la minute. */
@Component({
  selector: 'app-ventes-minute',
  imports: [ChartCmp, DetailPopup],
  template: `
    <section class="panel">
      <h3>{{ titre }} <a class="ana" href="#" (click)="$event.preventDefault(); analyseur()" title="Analyzer">↗</a></h3>
      <p class="muted">{{ L(MINUTES + ' dernières minutes (heure du serveur) · clic sur une barre : lignes sources', 'Last ' + MINUTES + ' minutes (server time) · click a bar: source rows') }}</p>
      @if (erreur()) { <p class="error">{{ erreur() }}</p> }
      @else if (!grille()) { <p class="muted">…</p> }
      @else { <div class="graph"><app-chart type="bar" [labels]="libelles()" [datasets]="series()" (pick)="detail($event)" /></div> }
    </section>
    @if (dl.etat(); as d) { <app-detail-popup [titre]="d.titre" [source]="d.cube" [donnees]="d.donnees" [erreur]="d.erreur" (fermer)="dl.fermer()" /> }`,
  styles: `.graph { height: clamp(140px, 24vh, 230px); --chart-min: 0px; position: relative; } h3 { margin: 0 0 .2rem; font-size: 1rem; display: flex; justify-content: space-between; gap: .5rem; } .ana { font-size: .75rem; font-weight: 600; white-space: nowrap; } p { margin: 0 0 .3rem; font-size: .78rem; }`,
})
export class VentesMinute implements OnInit, OnDestroy {
  private readonly ds = inject(DeepSee);
  private readonly api = inject(Api);
  protected readonly dl = new DetailLive(this.ds);
  protected readonly vq = vq; protected readonly pivot = PIVOT;
  protected readonly analyzer = `${GATEWAY}/csp/pharma/_DeepSee.UI.Analyzer.zen?PIVOT=Pharma/Pivots/${PIVOT}.pivot&$NAMESPACE=PHARMA`;
  private readonly fenetre = signal<Fenetre30 | null>(null);
  protected readonly L = L; protected readonly MINUTES = MINUTES;
  protected readonly titre = L("Ventes par heure:minute", 'Sales per minute');
  protected readonly grille = signal<Grille | null>(null);
  protected readonly erreur = signal('');
  private timer?: ReturnType<typeof setInterval>;

  /** Toutes les minutes de la fenêtre (0 quand aucune commande) : l'axe du temps reste régulier. */
  private readonly lignes = computed(() => {
    const f = this.fenetre(), par = new Map((this.grille()?.lignes ?? []).map(l => [l.libelle, l.valeurs]));
    return (f?.minutes ?? []).map(m => ({ libelle: m, valeurs: par.get(m) ?? [] }));
  });
  protected readonly libelles = computed(() => this.lignes().map(l => l.libelle));
  protected readonly series = computed(() => {
    const g = this.grille(); if (!g) return [];
    const axes = [undefined, 'y1', 'y2'] as const;
    return [0, 1, 2].filter(i => g.colonnes[i] !== undefined).map(i => ({ label: g.colonnes[i], data: this.lignes().map(l => l.valeurs[i] ?? 0), axe: axes[i] }));
  });

  detail(i: number) {
    const m = this.libelles()[i]; if (!m) return;
    this.dl.ouvrir(`${this.titre} › ${m}`, 'PharmaVentes', [AUJOURDHUI, { dim: 'Heure', hier: 'H1', niveau: 'HeureMinute', cle: m, nom: m }]);
  }
  /** Ouvre dans l'Analyzer la requête du graphique sur la fenêtre de 30 minutes (pivot en mode MDX manuel, POST /pharma/api/pivot-mdx). */
  async analyseur() {
    const f = this.fenetre(); if (!f) return;
    const titre = `${this.titre} · ${MINUTES} min`;
    const corps = {
      cube: 'PharmaVentes', titre, mesure: '[Measures].[CA]',
      mesures: [{ spec: '[Measures].[CA]', text: 'CA' }, { spec: '[Measures].[Quantite]', text: 'Quantite' }, { spec: '[Measures].[Commandes]', text: 'Commandes' }],
      lignes: { spec: '[Heure].[H1].[HeureMinute].Members' },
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
    forkJoin([fenetre30(this.api), this.ds.pivot(PIVOT)]).subscribe({ next: ([f, g]) => { this.fenetre.set(f); this.grille.set(g); this.erreur.set(''); }, error: e => this.erreur.set(String(e?.message ?? e)) });
  }
}
