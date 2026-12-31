import { Component, OnDestroy, OnInit, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, switchMap } from 'rxjs';
import { ChartCmp } from './chart';
import { MiniTable } from './mini-table';
import { DetailPopup } from './detail-popup';
import { AUJOURDHUI, DetailLive } from './detail-live';
import { Api, GATEWAY } from '../api';
import { DeepSee, Grille } from '../deepsee';
import { L } from '../i18n';
import { Fenetre30, fenetre30 } from './fenetre30';
import { Chargeur, LiveTick } from './live-tick';
import { barres, series } from './top-ventes';
import { vq } from './view';

const VERT = '#8fd19e', MINUTES = 10;   // ce graphique ne montre que les 10 dernières minutes
const MDX = (debut: string, fin: string) => 'SELECT {[Measures].[Commandes]} ON 0, NON EMPTY CROSSJOIN([Heure].[H1].[HeureMinute].Members,[Pharmacie].[H1].[Pharmacie].Members) ON 1 FROM [PharmaVentes]'
  + ` WHERE ([Date].[H1].[Jour].&[NOW]) %FILTER [Heure].[H1].[HeureMinute].&[${debut}]:&[${fin}]`;

/** Minutes (HH:MM) des 30 dernières minutes en ordonnée, la plus récente en haut ; chaque barre est découpée par pharmacie (CA de la minute). Même rythme de rafraîchissement que les autres graphiques. */
@Component({
  selector: 'app-ventes-pharmacies',
  imports: [ChartCmp, DetailPopup, MiniTable],
  template: `
    <section class="panel">
      <h3>{{ titre }} <span class="liens"><button class="loupe" (click)="table.update(v => !v)" [title]="table() ? L('Graphique', 'Chart') : L('Tableau', 'Table')">{{ table() ? '📊' : '▦' }}</button><button class="loupe" (click)="grand.set(true)" [title]="L('Agrandir', 'Enlarge')">⤢</button><a class="ana" href="#" (click)="$event.preventDefault(); analyseur()" title="Analyzer">↗</a></span></h3>
      @if (erreur()) { <p class="error">{{ erreur() }}</p> }
      @else if (!grille()) { <p class="muted">…</p> }
      @else if (!minutes().length) { <p class="muted">{{ L('Aucune vente sur la période.', 'No sales in the period.') }}</p> }
      @else if (table()) { <app-mini-table [colonnes]="cols()" [lignes]="rows()" /> }
      @else { <div class="defile"><div class="graph" [style.height.px]="hauteur()"><app-chart type="bar" [horizontal]="true" [labels]="libelles()" [datasets]="series()" (pick)="detail($event)" /></div></div> }
    </section>
    @if (grand()) {
      <div class="fond" (click)="grand.set(false)"><section class="grand" (click)="$event.stopPropagation()">
        <h3>{{ titre }} <span class="liens"><button class="loupe" (click)="table.update(v => !v)" [title]="table() ? L('Graphique', 'Chart') : L('Tableau', 'Table')">{{ table() ? '📊' : '▦' }}</button><a class="ana" href="#" (click)="$event.preventDefault(); analyseur()" title="Analyzer">↗</a><button class="loupe" (click)="grand.set(false)" [title]="L('Fermer', 'Close')">✕</button></span></h3>
        @if (table()) { <app-mini-table style="--haut: 72vh" [colonnes]="cols()" [lignes]="rows()" /> } @else {
        <div class="defile haut"><div class="graph" [style.height.px]="hauteur(26)"><app-chart type="bar" [horizontal]="true" [labels]="libelles()" [datasets]="series()" (pick)="detail($event)" /></div></div> }
      </section></div>
    }
    @if (dl.etat(); as d) { <app-detail-popup [titre]="d.titre" [source]="d.cube" [donnees]="d.donnees" [erreur]="d.erreur" (fermer)="dl.fermer()" /> }`,
  styles: `.defile { max-height: clamp(110px, 22vh, 210px); overflow-y: auto; } .defile.haut { max-height: 72vh; } .graph { position: relative; --chart-min: 0px; } h3 { margin: 0 0 .2rem; font-size: .82rem; font-weight: 650; display: flex; justify-content: space-between; gap: .5rem; } .ana { font-size: .75rem; font-weight: 600; white-space: nowrap; } p { margin: 0 0 .3rem; font-size: .78rem; }
    .fond { position: fixed; inset: 0; background: #0b254599; z-index: 60; display: grid; place-items: center; padding: 1.5rem; box-sizing: border-box; } .grand { width: min(1200px, 100%); background: #fff; border-radius: 12px; padding: 1rem 1.2rem; box-sizing: border-box; } .loupe { border: 0; background: none; cursor: pointer; font-size: .95rem; padding: 0 .2rem; color: inherit; } .liens { display: inline-flex; gap: .6rem; align-items: center; }`,
})
export class VentesPharmacies implements OnInit, OnDestroy {
  private readonly ds = inject(DeepSee);
  private readonly api = inject(Api);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly tick = inject(LiveTick);
  protected readonly dl = new DetailLive(this.ds);
  protected readonly L = L;
  protected readonly titre = L('Commandes par minute et par ville', 'Orders per minute and city') + ` · ${MINUTES} min`;
  protected readonly grille = signal<Grille | null>(null);
  protected readonly erreur = signal('');
  protected readonly grand = signal(false);
  protected readonly table = signal(false);
  protected readonly cols = computed(() => [L('Heure', 'Time'), L('Ville', 'City'), L('Commandes', 'Orders')]);
  protected readonly rows = computed(() => this.minutes().flatMap(m => m.troncons.map(t => [m.nom, /\(([^)]+)\)\s*$/.exec(t.nom)?.[1] ?? t.nom, t.ca])));
  private fenetre: Fenetre30 | null = null;
  /** Une barre par minute avec ventes, la plus récente en haut. */
  protected readonly minutes = computed(() => barres(this.grille(), 'Heure', 'Pharmacie', 1000).sort((a, b) => b.nom.localeCompare(a.nom)));
  protected readonly libelles = computed(() => this.minutes().map(m => m.nom));
  protected readonly series = computed(() => series(this.minutes().map(m => ({ ...m, troncons: m.troncons.map(t => ({ ...t, nom: /\(([^)]+)\)\s*$/.exec(t.nom)?.[1] ?? t.nom })) })), VERT, L('commande(s)', 'order(s)')));
  protected hauteur(pas = 20) { return Math.max(70, this.minutes().length * pas + 40); }

  detail(i: number) {
    const m = this.minutes()[i]; if (!m) return;
    this.dl.ouvrir(`${this.titre} › ${m.nom}`, 'PharmaVentes', [AUJOURDHUI, { dim: 'Heure', hier: 'H1', niveau: 'HeureMinute', cle: m.cle, nom: m.nom }]);
  }
  async analyseur() {
    const f = this.fenetre; if (!f) return;
    try {
      const res = await firstValueFrom(this.http.post<{ pivot: string }>('/pharma/api/pivot-mdx', { cube: 'PharmaVentes', titre: this.titre, mesure: '[Measures].[Commandes]', mesures: [{ spec: '[Measures].[Commandes]', text: 'Commandes' }],
        lignes: { spec: '[Heure].[H1].[HeureMinute].Members', sous: '[Pharmacie].[H1].[Pharmacie].Members' },
        filtres: [{ spec: '[Date].[H1].[Jour].&[NOW]', key: '&[NOW]', text: L("Aujourd'hui", 'Today') }, { spec: `[Heure].[H1].[HeureMinute].&[${f.debut}]:&[${f.fin}]`, key: `&[${f.debut}]:&[${f.fin}]`, text: `${f.debut}–${f.fin}` }] }));
      this.router.navigate(['/view'], { queryParams: vq(`${GATEWAY}/csp/pharma/_DeepSee.UI.Analyzer.zen?PIVOT=${res.pivot}.pivot&$NAMESPACE=PHARMA`, 'Analyzer · ' + this.titre) });
    } catch (e) { this.erreur.set(String((e as Error)?.message ?? e)); }
  }
  private fx = effect(() => { this.tick.n(); untracked(() => this.chargeur.declencher(500)); });
  ngOnInit() { this.tick.demarrer(); }
  ngOnDestroy() { this.tick.arreter(); }
  private readonly chargeur = new Chargeur(
    (ok, ko) => fenetre30(this.api).pipe(switchMap(f0 => { const f = { ...f0, debut: f0.minutes.at(-MINUTES) ?? f0.debut }; this.fenetre = f; return this.ds.mdx(MDX(f.debut, f.fin)); })).subscribe({ next: g => { this.grille.set(g); ok(); }, error: ko }),
    m => this.erreur.set(m), () => this.erreur.set(''));
}
