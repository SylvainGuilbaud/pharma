import { HttpClient } from '@angular/common/http';
import { Component, ElementRef, OnDestroy, OnInit, computed, inject, signal, viewChild } from '@angular/core';
import { geoMercator, geoPath } from 'd3-geo';
import type { Feature, FeatureCollection } from 'geojson';
import { Api, DerniereCommande } from '../api';
import { L } from '../i18n';

const W = 640, H = 640;
/** Géoplateforme de l'IGN (cartes.gouv.fr) : tuiles WMTS publiques, sans clé. */
const WMTS = 'https://data.geopf.fr/wmts';
const LIMITES = 'LIMITES_ADMINISTRATIVES_EXPRESS.LATEST';   // superposition transparente : limites administratives
type Fond = 'plan' | 'photo';
const FONDS: Record<Fond, { label: string; couche: string; fmt: string; voile: number; limites: boolean }> = {
  plan: { label: 'Plan IGN', couche: 'GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', fmt: 'image/png', voile: .45, limites: false },
  photo: { label: L('Photos aériennes', 'Aerial photos'), couche: 'ORTHOIMAGERY.ORTHOPHOTOS', fmt: 'image/jpeg', voile: .1, limites: true },
};
/** Statut -> couleur (cycle de vie Reçue → Livrée) : « Reçue » en magenta pour ne pas se confondre avec les routes orange du Plan IGN. */
const STATUTS = ['Reçue', 'Préparée', 'Expédiée', 'Livrée'];
const COULEUR: Record<string, string> = { 'Reçue': '#c51b8a', 'Préparée': '#56b4e9', 'Expédiée': '#0072b2', 'Livrée': '#009e73' };
/** Agences (code de l'entrepôt -> longitude, latitude). */
const AGENCE: Record<string, [number, number]> = {
  LYO: [4.83, 45.76], LIL: [3.06, 50.63], BDX: [-0.58, 44.84], MRS: [5.37, 43.3], EVR: [2.43, 48.63], ROU: [1.1, 49.44], NTE: [-1.55, 47.22], STR: [7.75, 48.57],
  TLS: [1.44, 43.6], NCE: [7.27, 43.7], RNS: [-1.68, 48.11], MPL: [3.88, 43.61], TRS: [0.69, 47.39], DJN: [5.04, 47.32], AMN: [2.3, 49.89], CFD: [3.09, 45.78],
  RMS: [4.03, 49.26], AJA: [8.74, 41.92],
};

interface Tuile { url: string; x: number; y: number; w: number; }
interface Fleche { cle: string; d: string; couleur: string; largeur: number; marqueur: string; titre: string; }

/** Flux des dernières commandes sur une carte de la Géoplateforme (Plan IGN ou photographies aériennes + limites) : une flèche par (agence → département, statut). */
@Component({
  selector: 'app-carte-flux',
  template: `
    <div class="bar">
      @for (f of fonds; track f) { <button [class.sec]="fond() !== f" (click)="fond.set(f)">{{ FONDS[f].label }}</button> }
      <span class="annees"><span class="src">{{ L('Commandes', 'Orders') }}</span>
        @for (n of tailles; track n) { <button [class.sec]="nb() !== n" (click)="choisirNb(n)">{{ n }}</button> }</span>
      <span class="src">{{ L("Flux des dernières commandes : de l'agence vers le département de la pharmacie", "Flow of the latest orders: from the branch to the pharmacy département") }}</span>
    </div>
    <section class="panel map">
      @if (erreur()) { <p class="error">{{ erreur() }}</p> }
      <div class="zoombtn" role="group" [attr.aria-label]="L('Zoom', 'Zoom')">
        <button (click)="zoomer(1.6)" [title]="L('Zoom avant', 'Zoom in')" aria-label="+">+</button>
        <button (click)="zoomer(1 / 1.6)" [title]="L('Zoom arrière', 'Zoom out')" aria-label="−">−</button>
        <button (click)="reinitialiser()" [disabled]="zoom().k === 1" [title]="L('Vue globale', 'Reset view')" aria-label="⟲">⟲</button>
      </div>
      <svg #carte [attr.viewBox]="'0 0 ' + W + ' ' + H" role="img" [attr.aria-label]="L('Carte des flux de commandes', 'Order flow map')" [class.zoome]="zoom().k > 1"
        (wheel)="molette($event)" (pointerdown)="appui($event)" (pointermove)="deplacement($event)" (pointerup)="relache($event)" (pointercancel)="relache($event)" (dblclick)="zoomer(2, $event)">
        <defs>
          @for (s of statuts; track s) {
            <marker [attr.id]="'fl-' + $index" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.5" markerHeight="4.5" orient="auto" markerUnits="strokeWidth">
              <path d="M0,0 L10,5 L0,10 z" [attr.fill]="couleur[s]" /></marker>
          }
        </defs>
        <g [attr.transform]="transformation()">
          @for (t of tuiles(); track t.url) { <image [attr.href]="t.url" [attr.x]="t.x" [attr.y]="t.y" [attr.width]="t.w" [attr.height]="t.w" preserveAspectRatio="none" /> }
        </g>
        <rect x="0" y="0" [attr.width]="W" [attr.height]="H" fill="#fff" [attr.opacity]="FONDS[fond()].voile" pointer-events="none" />
        <g [attr.transform]="transformation()">
          @for (f of fleches(); track f.cle) {
            <path [attr.d]="f.d" fill="none" stroke="#fff" [attr.stroke-width]="(f.largeur + 2.4) / zoom().k" stroke-opacity=".8" stroke-linecap="round" />
            <path [attr.d]="f.d" fill="none" [attr.stroke]="f.couleur" [attr.stroke-width]="f.largeur / zoom().k" stroke-linecap="round" [attr.marker-end]="'url(#' + f.marqueur + ')'"><title>{{ f.titre }}</title></path>
          }
          @for (d of departementsLivres(); track d.code) {
            <rect [attr.x]="d.x - 3.5 / zoom().k" [attr.y]="d.y - 3.5 / zoom().k" [attr.width]="7 / zoom().k" [attr.height]="7 / zoom().k" fill="#fff" stroke="#111" [attr.stroke-width]="1.2 / zoom().k"><title>{{ d.nom }}</title></rect>
            @if (zoom().k >= 3) { <text [attr.x]="d.x + 6 / zoom().k" [attr.y]="d.y + 3 / zoom().k" class="et" [style.font-size.px]="9 / zoom().k" [style.stroke-width.px]="3 / zoom().k">{{ d.nom }}</text> }
          }
          @for (a of agences(); track a.code) {
            <circle [attr.cx]="a.x" [attr.cy]="a.y" [attr.r]="4.2 / zoom().k" fill="#111" stroke="#fff" [attr.stroke-width]="1.4 / zoom().k"><title>{{ a.code }}</title></circle>
            @if (zoom().k >= 1.8) { <text [attr.x]="a.x + 6 / zoom().k" [attr.y]="a.y - 5 / zoom().k" class="et ag2" [style.font-size.px]="10 / zoom().k" [style.stroke-width.px]="3 / zoom().k">{{ a.code }}</text> }
          }
        </g>
        <text [attr.x]="W - 6" [attr.y]="H - 6" text-anchor="end" class="attr">{{ FONDS[fond()].label }} · © IGN – Géoplateforme (cartes.gouv.fr)</text>
      </svg>
      <div class="leg2">
        @for (s of statuts; track s) { <span><i [style.background]="couleur[s]"></i>{{ s }}</span> }
        <span><b class="ag">●</b> {{ L('Agence', 'Branch') }}</span><span><b>□</b> {{ L('Département livré', 'Delivered département') }}</span>
        <span class="src">{{ L('Épaisseur ~ √ du nombre de commandes', 'Width ~ √ of the number of orders') }} · {{ total() }} {{ L('commandes', 'orders') }}</span>
        <span class="src">{{ L('Molette / pincement : zoom · glisser : déplacer · double-clic : zoom avant', 'Wheel / pinch: zoom · drag: pan · double-click: zoom in') }}</span>
      </div>
    </section>`,
  styles: `
    .bar { display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; margin-bottom: 1rem; } .annees { display: inline-flex; align-items: center; gap: .3rem; margin: 0 .6rem; }
    .src { color: #8793a6; font-size: .75rem; font-weight: 600; }
    section.map { position: relative; }
    svg { width: 100%; max-height: 46rem; background: #eef1f6; border-radius: 8px; touch-action: none; cursor: grab; user-select: none; } svg.zoome:active { cursor: grabbing; }
    .zoombtn { position: absolute; z-index: 2; top: 1.6rem; right: 1.6rem; display: grid; gap: .3rem; } .zoombtn button { width: 2.2rem; height: 2.2rem; padding: 0; font-size: 1.2rem; line-height: 1; box-shadow: 0 1px 4px #0b254533; } .zoombtn button:disabled { opacity: .45; }
    .et { fill: #111; paint-order: stroke; stroke: #fff; font-weight: 700; } .et.ag2 { fill: #0b2545; } .attr { font-size: 8px; fill: #333; paint-order: stroke; stroke: #fff; stroke-width: 3px; }
    .leg2 { display: flex; flex-wrap: wrap; gap: .4rem 1rem; align-items: center; font-size: .8rem; color: #5b6b82; margin-top: .6rem; }
    .leg2 i { display: inline-block; width: 1.4rem; height: .35rem; border-radius: 2px; margin-right: .3rem; vertical-align: middle; } .ag { color: #111; }`,
})
export class CarteFlux implements OnInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly api = inject(Api);
  protected readonly L = L; protected readonly W = W; protected readonly H = H; protected readonly FONDS = FONDS;
  protected readonly fonds: Fond[] = ['plan', 'photo']; protected readonly statuts = STATUTS; protected readonly couleur = COULEUR; protected readonly tailles = [100, 300, 500];
  fond = signal<Fond>('plan'); nb = signal(300); erreur = signal('');
  private readonly geo = signal<FeatureCollection | null>(null);
  private readonly commandes = signal<DerniereCommande[]>([]);
  private timer?: ReturnType<typeof setInterval>;
  private readonly svg = viewChild<ElementRef<SVGSVGElement>>('carte');
  /** Zoom / déplacement de la carte : écran = (tx, ty) + k · repère du dessin (k = 1 : la France entière). */
  zoom = signal({ k: 1, tx: 0, ty: 0 });
  protected readonly transformation = computed(() => { const z = this.zoom(); return `translate(${z.tx},${z.ty}) scale(${z.k})`; });
  private static readonly K_MAX = 96;
  /** Garde la carte dans le cadre : on ne peut pas faire glisser la France hors de l'écran. */
  private borner(k: number, tx: number, ty: number) {
    k = Math.min(CarteFlux.K_MAX, Math.max(1, k));
    return { k, tx: Math.min(0, Math.max(W - W * k, tx)), ty: Math.min(0, Math.max(H - H * k, ty)) };
  }
  /** Coordonnées d'un événement souris/tactile dans le repère du viewBox (indépendant de la taille affichée de la carte). */
  private point(e: { clientX: number; clientY: number }): [number, number] {
    const el = this.svg()?.nativeElement, m = el?.getScreenCTM(); if (!el || !m) return [W / 2, H / 2];
    const pt = el.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; const q = pt.matrixTransform(m.inverse()); return [q.x, q.y];
  }
  /** Zoom d'un facteur f autour d'un point (par défaut le centre de la carte). */
  zoomer(f: number, e?: { clientX: number; clientY: number }) {
    const [cx, cy] = e ? this.point(e) : [W / 2, H / 2];
    this.zoom.update(z => { const k = Math.min(CarteFlux.K_MAX, Math.max(1, z.k * f)), r = k / z.k; return this.borner(k, cx - (cx - z.tx) * r, cy - (cy - z.ty) * r); });
  }
  reinitialiser() { this.zoom.set({ k: 1, tx: 0, ty: 0 }); }
  molette(e: WheelEvent) { e.preventDefault(); this.zoomer(Math.exp(-e.deltaY * (e.deltaMode === 1 ? .05 : .0016)), e); }
  // glisser (souris ou un doigt) et pincement (deux doigts)
  private readonly doigts = new Map<number, [number, number]>();
  private pincement = 0;
  appui(e: PointerEvent) { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); this.doigts.set(e.pointerId, [e.clientX, e.clientY]); this.pincement = this.ecart(); }
  deplacement(e: PointerEvent) {
    const avant = this.doigts.get(e.pointerId); if (!avant) return;
    const apres: [number, number] = [e.clientX, e.clientY];
    if (this.doigts.size === 1) {
      const a = this.point({ clientX: avant[0], clientY: avant[1] }), b = this.point({ clientX: apres[0], clientY: apres[1] });
      this.zoom.update(z => this.borner(z.k, z.tx + b[0] - a[0], z.ty + b[1] - a[1]));
    }
    this.doigts.set(e.pointerId, apres);
    if (this.doigts.size === 2) {
      const d = this.ecart(), [[x1, y1], [x2, y2]] = [...this.doigts.values()];
      if (this.pincement > 0 && d > 0) this.zoomer(d / this.pincement, { clientX: (x1 + x2) / 2, clientY: (y1 + y2) / 2 });
      this.pincement = d;
    }
  }
  relache(e: PointerEvent) { this.doigts.delete(e.pointerId); this.pincement = this.ecart(); }
  private ecart() { const v = [...this.doigts.values()]; return v.length === 2 ? Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]) : 0; }

  ngOnInit() {
    this.http.get<FeatureCollection>('geo/departements.geojson').subscribe(g => this.geo.set(g));
    this.charger(); this.timer = setInterval(() => this.charger(), 10000);
  }
  ngOnDestroy() { clearInterval(this.timer); }
  choisirNb(n: number) { this.nb.set(n); this.charger(); }
  private charger() {
    this.api.dernieres(this.nb()).subscribe({ next: c => { this.commandes.set(c); this.erreur.set(''); }, error: e => this.erreur.set(String(e?.message ?? e)) });
  }

  /** Projection Web Mercator (celle des tuiles) cadrée sur la France : les tuiles s'alignent exactement sur les coordonnées du dessin. */
  private readonly proj = computed(() => { const g = this.geo(); return g ? geoMercator().fitSize([W, H], g) : null; });

  /** Tuiles WMTS couvrant la partie visible de la carte : au niveau de zoom z, la tuile (x, y) de 256 px mesure 2π·échelle / (256·2^z) par pixel dans le repère du dessin ;
   *  le niveau z suit le zoom (plus on zoome, plus les tuiles sont détaillées). */
  protected readonly tuiles = computed<Tuile[]>(() => {
    const p = this.proj(); if (!p) return [];
    const f = FONDS[this.fond()], s = p.scale(), [tx, ty] = p.translate(), zm = this.zoom();
    const z = Math.max(3, Math.min(17, Math.ceil(Math.log2(2 * Math.PI * s * zm.k * 1.5 / 256)))), n = 2 ** z, k = 2 * Math.PI * s / (256 * n);
    const px = (x: number) => (x - tx) / k + 128 * n, py = (y: number) => (y - ty) / k + 128 * n;
    // partie du dessin visible à l'écran : (0..W, 0..H) - translation, divisé par le zoom
    const vx0 = -zm.tx / zm.k, vx1 = (W - zm.tx) / zm.k, vy0 = -zm.ty / zm.k, vy1 = (H - zm.ty) / zm.k;
    const x0 = Math.max(0, Math.floor(px(vx0) / 256)), x1 = Math.min(n - 1, Math.floor(px(vx1) / 256)), y0 = Math.max(0, Math.floor(py(vy0) / 256)), y1 = Math.min(n - 1, Math.floor(py(vy1) / 256));
    const url = (couche: string, fmt: string, x: number, y: number) =>
      `${WMTS}?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${couche}&STYLE=normal&FORMAT=${encodeURIComponent(fmt)}&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;
    const out: Tuile[] = [];
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const pos = { x: tx + (x * 256 - 128 * n) * k, y: ty + (y * 256 - 128 * n) * k, w: 256 * k + .6 };   // +.6 : pas de couture entre tuiles
      out.push({ url: url(f.couche, f.fmt, x, y), ...pos });
      if (f.limites) out.push({ url: url(LIMITES, 'image/png', x, y), ...pos });
    }
    return out;
  });

  private static dept(c: DerniereCommande) { const d = String(c.departement ?? ''); return /^\d$/.test(d) ? '0' + d : d; }   // l'API renvoie 6 pour « 06 »
  private readonly centres = computed(() => {
    const g = this.geo(), p = this.proj(); if (!g || !p) return new Map<string, { x: number; y: number; nom: string }>();
    const path = geoPath(p);
    return new Map(g.features.map(f => { const [x, y] = path.centroid(f as Feature); return [String(f.properties?.['code']), { x, y, nom: String(f.properties?.['nom']) }] as const; }));
  });
  protected readonly agences = computed(() => {
    const p = this.proj(); if (!p) return [];
    const codes = new Set(this.commandes().map(c => c.agence ?? ''));
    return Object.entries(AGENCE).filter(([c]) => codes.has(c)).map(([code, ll]) => { const xy = p(ll)!; return { code, x: xy[0], y: xy[1] }; });
  });
  protected readonly departementsLivres = computed(() => {
    const c = this.centres(), vus = new Set(this.commandes().map(x => CarteFlux.dept(x)));
    return [...vus].filter(code => c.has(code)).map(code => ({ code, ...c.get(code)! }));
  });
  protected readonly total = computed(() => this.commandes().length);

  /** Une flèche par (agence, département, statut) : courbe légèrement arquée, épaisseur ~ √ du nombre de commandes. */
  protected readonly fleches = computed<Fleche[]>(() => {
    const p = this.proj(), c = this.centres(); if (!p) return [];
    const n = new Map<string, number>();
    for (const o of this.commandes()) { const k = `${o.agence}|${CarteFlux.dept(o)}|${o.statut}`; n.set(k, (n.get(k) ?? 0) + 1); }
    return [...n.entries()].flatMap(([cle, nb]) => {
      const [ag, dp, st] = cle.split('|'), a = AGENCE[ag], d = c.get(dp), i = STATUTS.indexOf(st);
      const A = a && p(a); if (!A || !d || i < 0) return [];
      const dx = d.x - A[0], dy = d.y - A[1], len = Math.hypot(dx, dy); if (len < 1) return [];
      const ux = dx / len, uy = dy / len, x0 = A[0] + ux * 5, y0 = A[1] + uy * 5, x1 = d.x - ux * 4, y1 = d.y - uy * 4;
      const cx = (x0 + x1) / 2 - .12 * (y1 - y0), cy = (y0 + y1) / 2 + .12 * (x1 - x0);   // point de contrôle : arc léger
      return [{ cle, d: `M${x0},${y0} Q${cx},${cy} ${x1},${y1}`, couleur: COULEUR[st], largeur: 1 + .55 * Math.sqrt(nb), marqueur: `fl-${i}`,
                titre: `${ag} → ${d.nom} (${dp}) : ${nb} ${L('commande(s)', 'order(s)')} · ${st}` }];
    });
  });
}
