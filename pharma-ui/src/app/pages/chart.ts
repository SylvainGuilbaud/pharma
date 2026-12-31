import { Component, ElementRef, effect, input, output, signal, viewChild, OnDestroy } from '@angular/core';
import { Chart, ChartConfiguration, registerables } from 'chart.js';
import { L, LOCALE } from '../i18n';

Chart.register(...registerables);
Chart.defaults.font.family = "-apple-system, 'Helvetica Neue', Arial, sans-serif";
Chart.defaults.color = '#5b6b82';

const abrege = (v: string | number) => (Number(v) >= 1000 ? Number(v) / 1000 + ' k' : v);
export const PALETTE = ['#373A8B', '#6FB0AC', '#f4a62a', '#e0556b', '#7a5af8', '#00b8d9', '#8793a6', '#36b37e'];

/** Graphique Chart.js réutilisable : (re)dessiné quand les données changent, sans animation parasite lors des rafraîchissements temps réel. */
@Component({
  selector: 'app-chart',
  template: `<div class="wrap"><canvas #c></canvas></div>`,
  styles: `.wrap { position: relative; height: 100%; min-height: var(--chart-min, 220px); } canvas { position: absolute; inset: 0; }`,
})
export class ChartCmp implements OnDestroy {
  /** « pareto » : barres triées par ordre décroissant + courbe du pourcentage cumulé (axe de droite, 0–100 %). */
  type = input<'bar' | 'line' | 'doughnut' | 'pareto' | 'radar'>('bar');
  labels = input<string[]>([]);
  /** axe : série tracée en courbe sur un axe vertical supplémentaire à droite (y1, puis y2), d'échelle indépendante de celle de gauche. */
  datasets = input<{ label: string; data: number[]; color?: string; axe?: 'y1' | 'y2'; barre?: boolean; pointille?: boolean; segment?: boolean; unite?: string; etiquettes?: string[] }[]>([]);
  horizontal = input(false);
  /** libellé sélectionné : les autres éléments sont estompés */
  selected = input('');
  /** index de l'élément cliqué (drill-down) */
  pick = output<number>();
  stacked = input(false);
  /** sélection d'une fenêtre (plage d'indices) à la souris : glisser horizontalement sur le graphique */
  selectable = input(false);
  /** fenêtre à mettre en évidence (indices inclus) */
  fenetre = input<{ from: number; to: number } | null>(null);
  plage = output<{ from: number; to: number }>();
  /** clic droit sur un élément (index) : l'écran propose toutes les dimensions du cube */
  menuContextuel = output<number>();
  /** Pareto : rang (0 = 1er élément) sur lequel la ligne de seuil est calée ; null = premier élément qui atteint 80 %. La ligne ne se pose que sur les points de la courbe du cumul. */
  readonly rang = signal<number | null>(null);
  private cumul: number[] = [];
  private derniereMesure = '';
  private nSeuil = 0;
  private dragSeuil = false;
  private drag: { x0: number; x1: number } | null = null;
  private apresDrag = false;
  private ecoute = false;
  /** Plugin Chart.js : rectangle de la sélection en cours, ou de la fenêtre active. */
  /** Pareto avec comparaison : barre de la région et barre moitié moins large de la moyenne, accolées et centrées sur la catégorie. */
  private readonly calque = {
    id: 'calque',
    beforeDatasetDraw: (chart: Chart, args: { index: number; meta: { data: unknown[] } }) => {
      const dsC = chart.data.datasets[2] as unknown as { calque?: boolean } | undefined;
      if (!dsC?.calque || (args.index !== 0 && args.index !== 2)) return;
      const xs = chart.scales['x'], n = chart.data.labels?.length ?? 0; if (!xs || !n) return;
      const w = xs.width / n * .8 * .6;
      args.meta.data.forEach((e, i) => {
        const el = e as { x: number; width: number }, c = xs.getPixelForValue(i);
        if (args.index === 0) { el.width = w; el.x = c - w / 4; } else { el.width = w / 2; el.x = c + w / 2; }
      });
    },
  };
  private readonly surbrillance = {
    id: 'fenetre',
    beforeDatasetsDraw: (chart: Chart) => {
      const { ctx, chartArea: a, scales } = chart, x = scales['x']; if (!x) return;
      let x0: number, x1: number;
      if (this.drag) { x0 = Math.min(this.drag.x0, this.drag.x1); x1 = Math.max(this.drag.x0, this.drag.x1); }
      else { const f = this.fenetre(); if (!f) return; x0 = x.getPixelForValue(f.from); x1 = x.getPixelForValue(f.to); }
      ctx.save(); ctx.fillStyle = 'rgba(55,58,139,.14)'; ctx.strokeStyle = '#373A8B'; ctx.setLineDash([5, 4]);
      ctx.fillRect(x0, a.top, x1 - x0, a.bottom - a.top); ctx.strokeRect(x0, a.top, x1 - x0, a.bottom - a.top); ctx.restore();
    },
  };
  /** Plugin Chart.js : étiquette fine, en bleu de l'application, dans chaque tronçon de barre (séries « segment » qui portent des `etiquettes`), si elle y tient. */
  private readonly troncons = {
    id: 'troncons',
    afterDatasetsDraw: (chart: Chart) => {
      const ctx = chart.ctx; ctx.save(); ctx.font = '300 10px system-ui, -apple-system, sans-serif'; ctx.fillStyle = '#373A8B'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      chart.data.datasets.forEach((d, k) => {
        const et = (d as unknown as { etiquettes?: string[] }).etiquettes; if (!et) return;
        chart.getDatasetMeta(k).data.forEach((el, j) => {
          const b = el as unknown as { x: number; y: number; base: number; width?: number; height?: number }, t = et[j]; if (!t || !Number.isFinite(b.x) || !Number.isFinite(b.base)) return;
          const w = Math.abs(b.x - b.base) - 6; if (w < 12) return;
          let u = t; while (u.length > 1 && ctx.measureText(u).width > w) u = u.slice(0, -1);
          if (u.length < t.length) { if (u.length < 3) return; u = u.slice(0, -1) + '…'; }
          ctx.fillText(u, (b.x + b.base) / 2, b.y);
        });
      });
      ctx.restore();
    },
  };
  /** Plugin Chart.js : ligne du seuil du Pareto, avec étiquette « 80 % → k sur N ». */
  private readonly ligneSeuil = {
    id: 'seuil',
    afterDatasetsDraw: (chart: Chart) => {
      const y = chart.scales['y1']; if (this.type() !== 'pareto' || !y) return;
      const { ctx, chartArea: a } = chart, n = this.cumul.length, k = Math.min(this.nSeuil, n - 1), py = y.getPixelForValue(this.cumul[k] ?? 0);
      const txt = `${k + 1} ${L('sur', 'of')} ${n} · ${(this.cumul[k] ?? 0).toLocaleString(LOCALE)} %`;
      ctx.save();
      ctx.strokeStyle = '#6FB0AC'; ctx.lineWidth = 2; ctx.setLineDash([7, 4]); ctx.beginPath(); ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke(); ctx.setLineDash([]);
      ctx.font = '600 12px -apple-system, Arial, sans-serif'; const w = ctx.measureText(txt).width + 14, h = 20, ty = py - h - 4 < a.top ? py + 4 : py - h - 4;
      ctx.fillStyle = '#6FB0AC'; ctx.beginPath(); ctx.roundRect(a.left + 6, ty, w, h, 6); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(txt, a.left + 13, ty + h / 2);
      ctx.beginPath(); ctx.arc(a.right - 10, py, 6, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); ctx.restore();   // poignée
    },
  };
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('c');
  private chart?: Chart;
  private courant = '';

  constructor() {
    effect(() => {
      const type = this.type(), sel = this.selected(), pareto = type === 'pareto';
      const base: 'bar' | 'line' | 'doughnut' | 'radar' = pareto ? 'bar' : type;
      const radar = type === 'radar';
      let labels = this.labels(), ds = this.datasets();
      const comp = pareto ? ds[1] : undefined;   // 2ᵉ série éventuelle : valeurs de comparaison (barres plus pâles, même ordre)
      if (pareto && ds[0]) {   // Pareto : première série seule, triée, + cumul en %
        const ordre = labels.map((_, i) => i).sort((a, b) => (ds[0].data[b] ?? 0) - (ds[0].data[a] ?? 0));
        const tot = ds[0].data.reduce((t, v) => t + Math.max(0, v ?? 0), 0) || 1;
        let cum = 0;
        labels = ordre.map(i => labels[i]);
        const data = ordre.map(i => ds[0].data[i] ?? 0);
        ds = [{ label: ds[0].label, data }, { label: '% cumulé', data: data.map(v => Math.round((cum += Math.max(0, v)) / tot * 1000) / 10) }, ...(comp ? [{ label: comp.label, data: ordre.map(i => comp.data[i] ?? 0) }] : [])];
        if (ds[0].label !== this.derniereMesure) { this.derniereMesure = ds[0].label; this.rang.set(null); }   // autre mesure : le seuil revient à 80 %
        this.cumul = ds[1].data; const r = this.rang(), k = this.cumul.findIndex(v => v >= 80);
        this.nSeuil = Math.min(r ?? (k < 0 ? this.cumul.length - 1 : k), this.cumul.length - 1);
      }
      const dim = (colors: string[]) => (sel ? colors.map((c, i) => (labels[i] === sel ? c : c + '44')) : colors);
      const donut = type === 'doughnut';
      // deux axes verticaux : chaque échelle prend la couleur de sa série (gauche : barres ; droite : courbe)
      const droite = !pareto && !donut && ds.some(d => d.axe);
      const couleurDe = (cond: (d: { axe?: string }) => boolean) => { const i = ds.findIndex(cond); return i < 0 ? undefined : (ds[i].color ?? PALETTE[i % PALETTE.length]); };
      const cGauche = droite ? couleurDe(d => !d.axe) : undefined;
      const axeDroit = (id: 'y1' | 'y2') => ds.some(d => d.axe === id) ? { [id]: { position: 'right' as const, min: 0, grid: { display: false }, border: { display: false }, ticks: { callback: abrege, color: couleurDe(d => d.axe === id) } } } : {};
      const data = {
        labels,
        datasets: ds.map((d, i) => {
          const color = d.color ?? PALETTE[i % PALETTE.length];
          if (radar) return { label: d.label, data: d.data, borderColor: color, backgroundColor: color + '33', borderWidth: 2, pointRadius: 3, pointBackgroundColor: color, fill: true, tension: 0 };
          if (!pareto && !donut && d.segment) return { type: 'bar' as const, label: d.label, data: d.data, etiquettes: d.etiquettes, stack: 'seg', unite: d.unite, backgroundColor: color + (i % 2 ? '66' : 'aa'), borderColor: '#fff', borderWidth: 1, borderRadius: 0 };
          if (!pareto && !donut && d.barre) return { type: 'bar' as const, label: d.label, data: d.data, stack: 'pile', backgroundColor: color, borderColor: color, borderWidth: 0, borderRadius: 0, order: 1 };
          if (!pareto && !donut && d.axe) return { type: 'line' as const, label: d.label, data: d.data, yAxisID: d.axe, borderColor: color, backgroundColor: color, borderWidth: d.axe ? 1.5 : 2.5, tension: .5, pointRadius: d.axe === 'y1' ? 1.5 : d.axe === 'y2' ? 0 : 3, fill: false, order: -1, ...(d.axe === 'y2' || d.pointille ? { borderDash: [7, 5] } : {}) };   // order le plus bas : dessinée par-dessus les barres
          if (pareto && i === 1) return { type: 'line' as const, label: d.label, data: d.data, yAxisID: 'y1', borderColor: '#6FB0AC', backgroundColor: '#6FB0AC', borderWidth: 2.5, tension: 0, pointRadius: 1.5, fill: false, order: -2 };
          if (pareto && i === 2) return { label: d.label, data: d.data, backgroundColor: '#6FB0AC99', borderColor: '#6FB0AC', borderWidth: 1, borderRadius: 3, order: 0, grouped: false, calque: true };   // calque turquoise translucide : barre plus fine à droite de celle de la région
          if (pareto && i === 0) return { label: d.label, data: d.data, grouped: false, backgroundColor: labels.map((_, k) => (k <= this.nSeuil ? color : color + '40')), borderColor: color, borderWidth: 0, borderRadius: 5 };
          return donut
            ? { label: d.label, data: d.data, backgroundColor: dim(labels.map((_, i) => PALETTE[i % PALETTE.length])), borderWidth: 2, borderColor: '#fff' }
            : { label: d.label, data: d.data, backgroundColor: base === 'line' ? color + '22' : (sel ? dim(labels.map(() => color)) : color), borderColor: color, borderWidth: base === 'line' ? 2.5 : 0,
                borderRadius: base === 'bar' ? 5 : 0, fill: base === 'line' && !ds.some(x => x.barre) && (ds.length <= 2 || i === 0), tension: .5, pointRadius: base === 'line' ? 2 : 0 };
        }),
      };
      const options: ChartConfiguration['options'] = {
        responsive: true, maintainAspectRatio: false, animation: false, onHover: (e, els) => { const t = e.native?.target as HTMLElement | undefined; if (t) t.style.cursor = els.length ? 'pointer' : 'default'; },
        onClick: (e, _els, chart) => { if (this.apresDrag) return; const r = chart.getElementsAtEventForMode(e.native as Event, base === 'line' ? 'index' : 'nearest', { intersect: base !== 'line' }, true); if (r.length) this.pick.emit(r[0].index); }, indexAxis: this.horizontal() && !pareto ? 'y' : 'x',
        plugins: { legend: { display: donut || (ds.length > 1 && !ds.some(d => d.segment)), position: donut ? 'right' : 'top', labels: { usePointStyle: true, boxWidth: 6, boxHeight: 6, padding: 10, font: { size: 11 },
            // légende compacte : le texte prend la couleur de sa courbe
            ...(donut ? {} : { generateLabels: (c: Chart) => Chart.defaults.plugins.legend.labels.generateLabels(c).map(l => ({ ...l, fontColor: String(l.strokeStyle ?? l.fillStyle ?? '#1c2a3d') })) }) } },
          ...(ds.some(d => d.segment) ? { tooltip: { callbacks: { label: (c: unknown) => { const k = c as { dataset: { etiquettes?: string[]; unite?: string }; dataIndex: number; parsed: { x: number; y: number } }; return `${k.dataset.etiquettes?.[k.dataIndex] ?? ''} : ${Math.round(this.horizontal() ? k.parsed.x : k.parsed.y).toLocaleString('fr-FR')} ${k.dataset.unite ?? '€'}`; } } } } as never : {}) },
        scales: donut ? {} : radar ? { r: { beginAtZero: true, grid: { color: '#e3e8f1' }, angleLines: { color: '#e3e8f1' }, pointLabels: { font: { size: 11 } }, ticks: { backdropColor: 'transparent', callback: abrege } } } : {
          x: { stacked: this.stacked() || ds.some(d => d.barre || d.segment), offset: pareto || base === 'bar' || ds.some(d => d.barre) || undefined, grid: { display: this.horizontal() && !pareto, color: '#eef2f8' }, border: { display: false }, ticks: this.horizontal() && !pareto ? { callback: abrege } : {} },
          y: { stacked: this.stacked() || ds.some(d => d.barre || d.segment), grid: { color: '#eef2f8' }, border: { display: false }, ticks: this.horizontal() && !pareto ? {} : { callback: abrege, ...(cGauche ? { color: cGauche } : {}) } },
          ...axeDroit('y1'), ...axeDroit('y2'),
          ...(pareto ? { y1: { position: 'right' as const, min: 0, max: 100, grid: { display: false }, border: { display: false }, ticks: { callback: (v: string | number) => v + ' %' } } } : {}),
        },
      };
      this.fenetre();   // la mise en évidence se redessine quand la fenêtre change
      if (this.chart && this.courant === type) { this.chart.data = data as never; this.chart.options = options; this.chart.update(); }
      else { this.chart?.destroy(); this.courant = type; this.chart = new Chart(this.canvas().nativeElement, { type: base, data: data as never, options, plugins: [this.calque, this.surbrillance, this.ligneSeuil, this.troncons] }); this.ecouter(); }
    });
  }
  /** Glisser-déposer horizontal : mousedown dans la zone du graphique, mousemove pour étendre, mouseup (n'importe où) pour valider. */
  private ecouter() {
    if (this.ecoute) return; this.ecoute = true;
    const c = this.canvas().nativeElement;
    const px = (e: MouseEvent) => e.clientX - c.getBoundingClientRect().left;
    c.addEventListener('mousedown', e => {
      const a = this.chart?.chartArea; if (!this.selectable() || !a || e.button !== 0) return;
      const x = px(e); if (x < a.left || x > a.right) return;
      this.drag = { x0: x, x1: x };
    });
    const surSeuil = (e: MouseEvent) => {
      const y = this.chart?.scales['y1'], a = this.chart?.chartArea; if (this.type() !== 'pareto' || !y || !a) return false;
      const x = px(e), yy = e.clientY - c.getBoundingClientRect().top;
      return x >= a.left && x <= a.right && Math.abs(yy - y.getPixelForValue(this.cumul[this.nSeuil] ?? 0)) <= 8;
    };
    c.addEventListener('mousedown', e => { if (e.button === 0 && surSeuil(e)) { this.dragSeuil = true; e.preventDefault(); } });
    c.addEventListener('mousemove', e => {
      if (this.dragSeuil && this.chart) { const v = this.chart.scales['y1'].getValueForPixel(e.clientY - c.getBoundingClientRect().top) ?? 80;
        const k = this.cumul.reduce((m, c2, i) => (Math.abs(c2 - v) < Math.abs(this.cumul[m] - v) ? i : m), 0);   // point de la courbe le plus proche
        if (k !== this.nSeuil) this.rang.set(k);
        return; }
      if (surSeuil(e)) c.style.cursor = 'ns-resize';
    });
    c.addEventListener('mousemove', e => { if (this.drag && this.chart) { const a = this.chart.chartArea; this.drag.x1 = Math.min(a.right, Math.max(a.left, px(e))); this.chart.draw(); } });
    c.addEventListener('contextmenu', e => {
      if (!this.chart) return;
      const t = this.type() === 'pareto' ? 'bar' : this.type(), r = this.chart.getElementsAtEventForMode(e, t === 'line' ? 'index' : 'nearest', { intersect: t !== 'line' }, true);
      if (r.length) { e.preventDefault(); this.menuContextuel.emit(r[0].index); }
    });
    window.addEventListener('mouseup', this.relache);
  }
  private readonly relache = () => {
    if (this.dragSeuil) { this.dragSeuil = false; this.apresDrag = true; setTimeout(() => (this.apresDrag = false)); return; }
    const d = this.drag, x = this.chart?.scales['x']; this.drag = null;
    if (!d || !x || !this.chart) return;
    if (Math.abs(d.x1 - d.x0) > 6) {
      const n = this.labels().length, i = (v: number) => Math.min(n - 1, Math.max(0, Math.round(x.getValueForPixel(v) ?? 0)));
      this.apresDrag = true; setTimeout(() => (this.apresDrag = false));
      this.plage.emit({ from: Math.min(i(d.x0), i(d.x1)), to: Math.max(i(d.x0), i(d.x1)) });
    }
    this.chart.draw();
  };
  ngOnDestroy() { window.removeEventListener('mouseup', this.relache); this.chart?.destroy(); }
}
