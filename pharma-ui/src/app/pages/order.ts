import { Component, OnDestroy, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { LiveTick } from './live-tick';
import { Rafale } from './rafale';
import { VentesPharmacies } from './ventes-pharmacies';
import { vq } from './view';
import { VentesMinute } from './ventes-minute';
import { TopVentes } from './top-ventes';
import { Api, Dispo, EtatCommande, GATEWAY, Pharmacie, ReponseCommande, Tache } from '../api';
import { L, LOCALE, T, actionLabel } from '../i18n';

interface Ligne { produit: number; nom: string; quantite: number; prix: number; }
const SEUIL_VALIDATION = 3000, SEUIL_BPL = 10000;

/** Détail de la commande envoyée, conservé avec son résultat pour le réafficher au retour de la Visual Trace. */
interface Recap { heure?: number; pharmacie: string; canal: string; circuit: string; remise: number; total: number; lignes: { nom: string; quantite: number; prixNet: number; total: number }[] }

@Component({
  selector: 'app-order',
  imports: [FormsModule, RouterLink, VentesMinute, VentesPharmacies, TopVentes],
  template: `
    <div class="duo"><div class="gauche">
    <div class="panel relatif">
      <button class="aide coin" (click)="aide.set(!aide())" [attr.aria-expanded]="aide()" [title]="L('Aide', 'Help')" [attr.aria-label]="L('Aide', 'Help')">ℹ️</button>
      @if (aide()) { <p class="muted aide-texte">{{ t.orderIntro }}</p> }
      <div class="ligne">
      <button class="sec" (click)="agir($event, 2, () => quick('paracétamol', 2))" [title]="titreLien(2)">{{ t.qSimple }}</button>
      <button class="sec" (click)="quick('adalimumab', 3)">{{ t.qCostly }}</button>
      <button class="sec" (click)="agir($event, 1, () => quick('adalimumab', 30, 'bpl'))" [title]="titreLien(1)">{{ t.qTwo }}</button>
      </div>
      <div class="ligne">
      <button class="sec" (click)="agir($event, 0, () => fonds('accepte'))" [title]="titreLien(0)">{{ L('Commande acceptée', 'Accepted order') }}</button>
      <button class="sec" (click)="agir($event, 0, () => fonds('suspendu'))" [title]="titreLien(0)">{{ L('Compte suspendu', 'Suspended account') }}</button>
      <button class="sec" (click)="agir($event, 0, () => fonds('plafond'))" [title]="titreLien(0)">{{ L('Plafond par commande dépassé', 'Order ceiling exceeded') }}</button>
      <button class="sec" (click)="agir($event, 0, () => fonds('tresorerie'))" [title]="titreLien(0)">{{ L('Trésorerie insuffisante', 'Insufficient treasury') }}</button>
      <label class="byp" [title]="L('Le contrôle de fonds accepte toutes les commandes (aucun budget engagé) : tous les scénarios de démo aboutissent', 'Funds control accepts every order (no budget committed): all demo scenarios succeed')"><input type="checkbox" [checked]="contourne()" (change)="contourner($any($event.target).checked)"> {{ L('Contourner la dotation globale', 'Bypass the global allocation') }}</label>
      </div>
      <div class="ligne">
      <p class="rafale">
        <button class="sec" (click)="agir($event, 3, () => rafale.lancer(rafN, rafSec / 60))" [title]="titreLien(3)">{{ L('Lancer', 'Start') }}</button>
        <input type="number" min="1" max="10000" list="listeN" [(ngModel)]="rafN" class="num"><datalist id="listeN"><option value="10"><option value="20"><option value="50"><option value="100"><option value="1000"></datalist> {{ L('commandes simples aléatoires sur cette durée', 'random simple orders over this duration') }}
        <input type="number" min="1" max="7200" step="1" list="listeS" [(ngModel)]="rafSec" class="num"><datalist id="listeS"><option value="1"><option value="5"><option value="10"><option value="20"><option value="30"></datalist> {{ L('secondes', 'seconds') }}
      </p>
      @for (l of rafale.lots(); track l.id) {
        <div class="lot" [style.--c]="l.couleur">
          <span class="pastille"></span>
          <b>{{ l.total }} {{ L('commandes', 'orders') }} · {{ duree(l.minutes) }}</b>
          @if (l.termine) { <span class="chrono">✓ {{ L('terminé', 'done') }} {{ heure(l.termine) }}</span> } @else { <span class="chrono">⏱ {{ chrono(rafale.reste(l)) }}</span> <span class="muted">{{ L('lancé à', 'started at') }} {{ heure(l.debut) }}</span> }
          <span>{{ l.envoyees }} / {{ l.total }} {{ L('envoyées', 'sent') }}@if (l.termine) { {{ L('en', 'in') }} {{ ((l.termine - l.debut) / 1000).toFixed(1) }} s }@if (l.echecs) { · {{ l.echecs }} {{ L('échec(s)', 'failed') }} }</span>
          @if (l.echecs) { <button class="sec mini" (click)="basculerEchecs(l.id)">{{ echecsOuverts().has(l.id) ? '▾' : '▸' }} {{ L('Voir les échecs', 'View failures') }}</button> }
          <button class="sec mini fin" (click)="rafale.annuler(l.id)">{{ l.termine ? '✕ ' + L('Effacer', 'Clear') : L('Arrêter', 'Stop') }}</button>
          @if (echecsOuverts().has(l.id)) {
            <ul class="echecs">@for (x of l.details ?? []; track $index) {
              <li><time>{{ heure(x.t) }}</time> {{ x.pharmacie }} · {{ x.message }}@if (x.traceUrl) { · <a [routerLink]="['/view']" [queryParams]="vq(gw + x.traceUrl, 'Visual Trace')">🔍 Visual Trace</a> }</li>
            } @empty { <li>{{ L('Détail non disponible (lot repris après un rafraîchissement).', 'Details unavailable (batch resumed after a page refresh).') }}</li> }</ul>
          }
        </div>
      }
      </div>
    </div>
    <div class="panel">
    <div class="form">
      <label>{{ t.search }}<input class="rech" [(ngModel)]="q" [placeholder]="t.search" (input)="search()" (focus)="open()" (blur)="close()"></label>
      <label>{{ t.pharmacy }}<select [(ngModel)]="pharmacie" (ngModelChange)="search()">@for (p of pharmacies(); track p.id) { <option [ngValue]="p.id">{{ p.nom }} ({{ p.ville }}){{ libReste(p) }}</option> }</select></label>
      <label>{{ t.channel }}<select [(ngModel)]="canal"><option>Portail</option><option>Mobile</option><option>EDI</option><option>Téléphone</option></select></label>
    </div>
      @if (showList()) {
        <p class="muted nb">{{ found().length }} {{ t.productsAvailable }}</p>
        <div class="hits">@for (p of found(); track p.produit) { <div class="hit" [class.rup]="p.etat === 'Rupture'">
          <button class="sec" [disabled]="p.etat === 'Rupture'" (mousedown)="$event.preventDefault()" (click)="add(p, 1)">{{ t.add }}</button>
          <span class="etat" [class.tendu]="p.etat === 'Tendu'" [class.rupt]="p.etat === 'Rupture'">{{ etat(p.etat) }}</span>
          {{ p.nom }} <span class="muted">{{ p.dci }}@if (p.laboratoire) { · {{ p.laboratoire }} } · {{ p.prix }} € · {{ t.stock }} {{ p.stock }}@if (p.froid) { · ❄ }</span></div> }
        </div>
      }
      <h3>{{ t.basket }}</h3>
      @for (l of basket(); track $index) { <div class="hit">{{ l.nom }} × <input type="number" min="1" [(ngModel)]="l.quantite" style="width:5rem"> · {{ t.unitPrice }} {{ net(l.prix).toFixed(2) }} € · <b>{{ t.lineTotal }} : {{ fmt(net(l.prix) * l.quantite) }} €</b> <button class="sec" (click)="remove($index)">{{ t.remove }}</button></div> }
      @empty { <p class="muted">{{ t.emptyBasket }}</p> }
      @if (basket().length) {
        <p class="total"><b>{{ t.grandTotal }} : {{ fmt(total()) }} €</b>@if (remise()) { <span class="muted"> ({{ t.discount }} {{ remise() }} %)</span> }</p>
        <p [class.over]="total() > seuil" class="seuil">{{ total() > seuil ? t.thresholdOver : t.thresholdUnder.replace('{r}', fmt(seuil - total())) }}</p>
      }
      <p class="muted">{{ t.thresholdInfo.replace('{a}', fmt(seuil)).replace('{b}', fmt(seuilBpl)) }}</p>
      <button [disabled]="!basket().length || busy()" (click)="send()">{{ busy() ? t.sending : t.send }}</button>
    </div>
    @if (rep(); as r) {
      <div class="panel res">
        <h3>{{ r.commande ? t.created201 + ' · ' + t.orderNo + r.commande : t.inValidation }}</h3>
        @if (etatCmd(); as e) { <p class="etat-cmd" [class.ok]="e.etat === 'Placée'" [class.ko]="e.etat === 'Non placée' || e.etat === 'Rejetée' || e.etat === 'Refusée'">
          @if (r.traceUrl) { <a class="trace" [routerLink]="['/view']" [queryParams]="vq(gw + r.traceUrl, 'Visual Trace')" [title]="t.openTrace" [attr.aria-label]="t.openTrace">🔍</a> }<b>{{ L('État de la commande', 'Order status') }} : {{ libEtat(e) }}</b>@if (e.motif) { <span class="muted"> · {{ e.motif }}</span> }
          @if (histo().length) { <span class="histo">@for (h of histo(); track $index) { <span class="jalon"><time>{{ heure(h.t) }}</time> {{ h.nom }}</span> }</span> }</p> }
        @for (k of etatCmd()?.taches ?? []; track k.id) {
          <div class="valid" [class.fait]="k.etat === 'Terminée'">
            <p><span class="chip" [class.rose]="k.role !== 'Validation commandes'">{{ k.role }}</span> <b>{{ L('Validation', 'Approval') }} #{{ k.id }}</b> · <span class="muted">{{ L('demandée le', 'requested on') }} {{ loc(k.creee) }}</span></p>
            <p class="muted">{{ k.resume }}</p>
            @if (k.etat !== 'Terminée') {
              @if (k.peutDecider) {
                <textarea [(ngModel)]="msgValid" rows="2" [placeholder]="t.comment"></textarea>
                <div class="acts">@for (a of k.actions; track a) { <button [class.ko]="a === 'Refuser'" [class.ok]="a === 'Valider'" [disabled]="busyValid()" (click)="decider(k, a)">{{ label(a) }}</button> }</div>
              } @else { <p class="muted">⏳ {{ L('En attente de la décision du rôle', 'Awaiting a decision from role') }} « {{ k.role }} ». {{ L('Connectez-vous avec un valideur (liste de travail) pour décider.', 'Sign in as an approver (worklist) to decide.') }}</p> }
            } @else {
              <p><b>{{ label(k.decision) }}</b> {{ L('par', 'by') }} <b>{{ k.valideur }}</b> · {{ loc(k.termineeLe) }}</p>
              @if (k.commentaire) { <p class="msg-valid">« {{ k.commentaire }} »</p> }
            }
          </div>
        }
        @if (r.circuit) { <p>{{ t.process }} : {{ r.niveaux }} {{ (r.niveaux ?? 0) > 1 ? t.levels : L('niveau', 'level') }} · {{ t.amount }} : {{ r.montantEstime }} €</p> }
        @for (m of r.motifs ?? []; track m) { <span class="chip rose">{{ m }}</span> }
        @if (recap(); as c) {
          <p class="muted">{{ c.pharmacie }} · {{ c.canal }}@if (c.remise) { · {{ t.discount }} {{ c.remise }} % }</p>
          <table class="recap">
            <thead><tr><th>{{ t.product }}</th><th class="n">{{ t.qty }}</th><th class="n">{{ t.unitPrice }}</th><th class="n">{{ t.lineTotal }}</th></tr></thead>
            <tbody>@for (l of c.lignes; track $index) { <tr><td>{{ l.nom }}</td><td class="n">{{ l.quantite }}</td><td class="n">{{ fmt(l.prixNet) }} €</td><td class="n">{{ fmt(l.total) }} €</td></tr> }</tbody>
            <tfoot><tr><td colspan="3"><b>{{ t.grandTotal }}</b></td><td class="n"><b>{{ fmt(c.total) }} €</b></td></tr></tfoot>
          </table>
        }
      </div>
    }
    @if (err()) { <p class="error">{{ err() }}@if (trace()) { · <a [routerLink]="['/view']" [queryParams]="vq(gw + trace(), 'Visual Trace')">🔍 {{ t.openTrace }}</a> }</p> }
    </div>
    <aside class="droite"><app-ventes-minute /><app-ventes-pharmacies /><app-top-ventes /></aside></div>`,
  styles: `.byp { display: inline-flex; align-items: center; gap: .35rem; font-size: .85rem; margin-left: .4rem; cursor: pointer; }
    .lot { flex: 1 1 100%; display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .9rem; margin: .35rem 0 0; padding: .35rem .7rem; border-radius: 8px; border-left: 5px solid var(--c); background: color-mix(in srgb, var(--c) 16%, #fff); font-size: .85rem; } .lot .pastille { width: .65rem; height: .65rem; border-radius: 50%; background: var(--c); } .lot .chrono { background: #fff; } .lot .echecs { flex: 1 1 100%; margin: .2rem 0 0; padding-left: 1.1rem; font-size: .78rem; max-height: 9rem; overflow-y: auto; } .lot .echecs time { font-weight: 600; color: var(--blue); } .lot button.fin { margin-left: auto; } .lot button {  padding: .15rem .7rem; font-size: .8rem; }
    .etat-cmd .trace { text-decoration: none; margin-right: .4rem; }
    .histo { display: flex; flex-wrap: wrap; gap: .2rem .9rem; margin-top: .15rem; font-size: .72rem; font-weight: 400; color: #5b6b82; } .jalon time { font-variant-numeric: tabular-nums; font-weight: 600; color: var(--blue); }
    .relatif { position: relative; } button.aide.coin { position: absolute; top: .5rem; right: .6rem; } .aide-ligne { margin: 0 0 .4rem; } button.aide { background: none; padding: .1rem .2rem; font-size: 1.1rem; line-height: 1; } .aide-texte { margin: 0 2.2rem .6rem 0; }
    .ligne { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem; margin: .35rem 0; } .ligne .rafale { margin: 0; }
    .ico { display: inline-block; margin-left: .25rem; padding: .2rem .45rem; border-radius: 999px; background: #e5edff; text-decoration: none; font-size: .9rem; line-height: 1; vertical-align: middle; } .ico:hover { background: #d3e0ff; }
    .rafale { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin: .3rem 0; } .rafale .num { width: 4.5rem; } .chrono { font-variant-numeric: tabular-nums; font-weight: 600; color: var(--blue); background: #e5edff; border-radius: 999px; padding: .15rem .6rem; }
    .duo { display: grid; grid-template-columns: minmax(0, 1fr) minmax(340px, 30%); gap: 1.2rem; align-items: start; } .gauche { min-width: 0; } .droite { position: sticky; top: 1rem; display: grid; gap: .6rem; max-height: calc(100vh - 2rem); overflow-y: auto; } .droite .panel { padding: .6rem .8rem; margin: 0; } @media (max-width: 1150px) { .duo { grid-template-columns: 1fr; } .droite { position: static; } } .btn-lien { display: inline-block; margin: .2rem .6rem .2rem 0; font-weight: 600; } .valid { border-left: 4px solid #373A8B; padding: .3rem .8rem; margin: .5rem 0; background: #f6f8fc; border-radius: 8px; } .valid.fait { border-left-color: #6FB0AC; } .msg-valid { background: #eef2f8; border-radius: 8px; padding: .4rem .7rem; font-style: italic; }
    .etat-cmd { padding: .4rem .7rem; border-radius: 8px; background: #eef2f8; } .etat-cmd.ok { background: #e3f2ef; } .etat-cmd.ko { background: #fbe3e7; }
    .recap { border-collapse: collapse; margin: .4rem 0 .8rem; font-size: .9rem; } .recap th, .recap td { padding: .25rem .8rem; border-bottom: 1px solid #eef2f8; text-align: left; } .recap .n { text-align: right; font-variant-numeric: tabular-nums; } .total { font-size: 1.1rem; margin: .6rem 0 .2rem; } .seuil { color: #0d6b4a; margin: 0 0 .4rem; } .seuil.over { color: #a1212f; font-weight: 600; } .panel { margin-bottom: 1rem; } .panel button { margin-right: .5rem; } .form { display: flex; gap: 1rem; flex-wrap: wrap; }
    label { display: grid; gap: .2rem; font-size: .85rem; } .rech { width: 14rem; } .hit { padding: .2rem 0; display: flex; align-items: center; gap: .4rem; font-size: .78rem; white-space: nowrap; } .hit .etat { flex: none; min-width: 4.6rem; margin-right: 0; } .hit .muted { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; } .hit button { flex: none; font-size: .75rem; border-radius: 999px; padding: .05rem .7rem; min-width: 4.6rem; line-height: 1.3; } .hit.rup { opacity: .5; } .etat { display: inline-block; min-width: 6rem; text-align: center; font-size: .75rem; border-radius: 999px; padding: .05rem .5rem; margin-right: .4rem; background: #d8f3e8; color: #0d6b4a; } .etat.tendu { background: #fdecc8; color: #8a5a00; } .etat.rupt { background: #fadadd; color: #a1212f; } .nb { margin: .3rem 0 0; } .hits { max-height: 11rem; overflow-y: auto; border: 1px solid #d8dee9; border-radius: 8px; padding: .2rem .7rem; margin: .3rem 0 .8rem; background: #fff; }`,
})
export class Order implements OnDestroy {
  private readonly api = inject(Api);
  private readonly live = inject(LiveTick);
  protected readonly rafale = inject(Rafale);
  private readonly router = inject(Router);
  protected chrono(ms: number) { const s = Math.ceil(ms / 1000); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
  /** Clic normal : l'action du bouton ; Ctrl/⌘ + clic : ouvre le schéma du processus (ou l'Analyzer) associé, lien `liensBpl[i]`. */
  protected agir(ev: MouseEvent, i: number, action: () => void) {
    if (ev.ctrlKey || ev.metaKey) { const l = this.liensBpl[i]; this.router.navigate(['/view'], { queryParams: vq(l.url, l.label) }); } else action();
  }
  protected titreLien(i: number) { return `${L('Ctrl/⌘ + clic', 'Ctrl/⌘ + click')} : ${this.liensBpl[i].label}`; }
  /** Durée d'un lot : en secondes sous la minute, sinon en minutes (décimales conservées). */
  protected duree(m: number) { return `${Math.round(m * 60)} s`; }
  protected readonly aide = signal(false);
  /** Contournement de la dotation globale (état du serveur) : le contrôle de fonds accepte toutes les commandes. */
  protected readonly contourne = signal(false);
  protected contourner(v: boolean) { this.api.contournerFonds(v).subscribe(r => this.contourne.set(!!r.contournerFonds)); }
  protected readonly echecsOuverts = signal<Set<number>>(new Set());
  protected basculerEchecs(id: number) { this.echecsOuverts.update(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; }); }
  protected rafN = 10; protected rafSec = 60;
  protected readonly t = T; protected readonly L = L; protected readonly label = actionLabel; protected readonly gw = GATEWAY; protected readonly vq = vq;
  pharmacies = signal<Pharmacie[]>([]); found = signal<Dispo[]>([]); basket = signal<Ligne[]>([]);
  /** Historique des changements d'état de la dernière commande manuelle, avec l'heure à laquelle chacun a été constaté. */
  histo = signal<{ nom: string; t: number }[]>([]);
  etatCmd = signal<EtatCommande | null>(null); private minuteur: ReturnType<typeof setInterval> | null = null;
  rep = signal<ReponseCommande | null>(null); recap = signal<Recap | null>(null); err = signal(''); trace = signal(''); busy = signal(false);
  pharmacie = 1; canal = 'Portail'; circuit = ''; q = '';

  /** Dernier résultat de commande conservé pour l'onglet (sessionStorage) : au retour de la Visual Trace, les liens et le détail de la dernière commande sont réaffichés. */
  private static readonly CLE = 'pharma_derniere_commande';
  private garder() { sessionStorage.setItem(Order.CLE, JSON.stringify({ rep: this.rep(), err: this.err(), trace: this.trace(), recap: this.recap(), histo: this.histo() })); }

  constructor() {
    try { const d = JSON.parse(sessionStorage.getItem(Order.CLE) ?? 'null'); if (d) { this.rep.set(d.rep ?? null); this.err.set(d.err ?? ''); this.trace.set(d.trace ?? ''); this.recap.set(d.recap ?? null); this.histo.set(d.histo ?? []); } } catch { /* ignoré */ }
    this.suivre(this.rep()?.session);
    this.api.simulation().subscribe({ next: r => this.contourne.set(!!r.contournerFonds), error: () => {} });
    this.api.pharmacies().subscribe(p => { this.pharmacies.set(p); if (p.length) this.pharmacie = p.reduce((m, x) => (x.resteBudget ?? -1) > (m.resteBudget ?? -1) ? x : m, p[0]).id; this.search(); }); }
  readonly seuil = SEUIL_VALIDATION; readonly seuilBpl = SEUIL_BPL;
  libReste(p: Pharmacie) { return p.resteBudget == null ? '' : ` · ${L('reste', 'left')} ${Math.round(p.resteBudget).toLocaleString(LOCALE)} €`; }
  remise() { return this.pharmacies().find(p => p.id === this.pharmacie)?.remiseNegociee ?? 0; }
  net(prix: number) { return prix * (1 - this.remise() / 100); }
  total() { return this.basket().reduce((s, l) => s + this.net(l.prix) * (l.quantite || 0), 0); }
  /** Date et heure d'envoi de la commande (heure locale du navigateur). */
  quand(t: number) { return new Date(t).toLocaleString(LOCALE, { dateStyle: 'short', timeStyle: 'medium' }); }
  fmt(n: number) { return n.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  showList = signal(false);
  /** Liste proposée dès le focus, sans saisie minimale : le catalogue complet (limité), filtré au fil de la frappe. */
  open() { this.showList.set(true); this.search(); }
  close() { setTimeout(() => this.showList.set(false), 150); }
  search() { this.api.disponibilites(this.pharmacie, this.q.trim()).subscribe(r => this.found.set(r)); }
  etat(e: string) { return e === 'Rupture' ? this.t.stockOut : e === 'Tendu' ? this.t.stockLow : this.t.stockOk; }
  add(p: Dispo, n: number) { this.basket.update(b => [...b, { produit: p.produit, nom: p.nom, quantite: n, prix: p.prix }]); this.q = ''; this.search(); }
  remove(i: number) { this.basket.update(b => b.filter((_, k) => k !== i)); }
  quick(nom: string, n: number, circuit = '') {
    this.api.disponibilites(this.pharmacie, nom, 1).subscribe(r => { if (!r.length) { this.err.set(this.t.noProduct); return; } this.err.set(''); this.basket.set([{ produit: r[0].produit, nom: r[0].nom, quantite: n, prix: r[0].prix }]); });
  }
  /** Scénarios du contrôle de fonds : choisit le client adapté et remplit le panier ; la commande part avec « Envoyer ». */
  fonds(cas: 'accepte' | 'suspendu' | 'plafond' | 'tresorerie') {
    const ph = this.pharmacies();
    const aise = ph.reduce((m, x) => (x.resteBudget ?? -1) > (m.resteBudget ?? -1) ? x : m, ph[0]);
    // compte suspendu : resteBudget absent ; trésorerie : le client actif qui a le moins de reste (mais encore positif)
    const suspendu = ph.find(p => p.resteBudget == null) ?? ph[0];
    const juste = ph.filter(p => (p.resteBudget ?? 0) > 0).reduce((m, x) => (x.resteBudget as number) < (m.resteBudget as number) ? x : m, aise);
    const [client, produit, qte] = cas === 'accepte' ? [aise, 'paracétamol', 2] : cas === 'suspendu' ? [suspendu, 'paracétamol', 2] : cas === 'plafond' ? [aise, 'adalimumab', 30] : [juste, 'adalimumab', 3] as const;
    this.pharmacie = client.id; this.circuit = '';
    this.quick(produit as string, qte as number);
  }
  /** Éditeur graphique des BPL (lecture) : contrôle de fonds (3 applications financières) et validation à deux niveaux ; Analyzer des ventes par minute pour retrouver la commande passée. */
  protected readonly liensBpl = [
    { label: L('Processus · contrôle de fonds', 'Process · funds check'), url: `${GATEWAY}/csp/pharma/EnsPortal.BPLEditor.zen?BP=Pharma.BPL.ControleFonds.bpl&$NAMESPACE=PHARMA` },
    { label: L('Processus · validation à 2 niveaux', 'Process · two-level approval'), url: `${GATEWAY}/csp/pharma/EnsPortal.BPLEditor.zen?BP=Pharma.BPL.ValidationDeuxNiveaux.bpl&$NAMESPACE=PHARMA` },
    { label: L('Production (nouvelle interface) · PharmaFlux.CommandeBP', 'Production (new UI) · PharmaFlux.CommandeBP'), url: `${GATEWAY}/ui/interop/interop-editor/index.html?$NAMESPACE=PHARMA&$PRODUCTION=PharmaFlux.PharmaProduction` },
    { label: L('Analyzer · ventes par minute', 'Analyzer · sales per minute'), url: `${GATEWAY}/csp/pharma/_DeepSee.UI.Analyzer.zen?PIVOT=Pharma/Pivots/V_Commandes_Minute.pivot&$NAMESPACE=PHARMA` },
  ];
  msgValid = ''; busyValid = signal(false);
  /** Horodatages workflow en UTC, affichés en heure locale (comme la liste de travail et les traces). */
  loc(ts: string) {
    if (!ts) return '';
    const d = new Date(ts.replace(' ', 'T').replace(/\.(\d+)$/, (_, f) => '.' + f.padEnd(3, '0').slice(0, 3)) + 'Z');
    if (isNaN(d.getTime())) return ts;
    const p = (n: number, w = 2) => String(n).padStart(w, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }
  /** Décision prise depuis l'écran de commande (même API que la liste de travail) ; l'état est ensuite relu aussitôt. */
  decider(k: Tache, action: string) {
    this.busyValid.set(true);
    this.api.decider(k.id, action, this.msgValid).subscribe({
      next: () => { this.busyValid.set(false); this.msgValid = ''; this.suivre(this.rep()?.session); },
      error: e => { this.busyValid.set(false); this.err.set(`${this.t.error} ${e.status} ${e.error?.erreur ?? ''}`); },
    });
  }
  libEtat(e: EtatCommande) {
    return e.etat === 'Placée' ? L(`Placée · n° ${e.commande} · ${e.statut}`, `Placed · #${e.commande} · ${e.statut}`)
      : e.etat === 'Non placée' ? L('Non placée', 'Not placed') : e.etat === 'Rejetée' ? L('Rejetée par le contrôle de fonds', 'Rejected by the funds check')
      : e.etat === 'Refusée' ? L('Refusée à la validation', 'Refused at validation') : e.etat === 'En attente de validation' ? L('En attente de validation', 'Awaiting approval') : L('En cours de traitement…', 'Processing…');
  }
  /** Interroge l'état de la commande (par sa session) toutes les 3 s : une commande en validation n'est placée, ou non, qu'après la décision. S'arrête quand l'état est définitif (ou livrée). */
  /** Ajoute un jalon à l'historique quand l'état ou le statut de la commande change (l'heure est celle du navigateur). */
  private noter(e: EtatCommande) {
    const nom = [e.etat, e.statut].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i).join(' · '), h = this.histo();
    if (nom && h.at(-1)?.nom !== nom) { this.histo.set([...h, { nom, t: Date.now() }]); this.garder(); }
  }
  heure(t: number) { return new Date(t).toLocaleTimeString(LOCALE, { timeStyle: 'medium' }); }
  private suivre(session?: string) {
    this.arreter(); this.etatCmd.set(null);
    if (!session) return;
    const tour = () => this.api.etatCommande(session).subscribe({ next: e => { const av = this.etatCmd(); this.etatCmd.set(e); this.noter(e); if (!av || av.etat !== e.etat || av.statut !== e.statut) this.live.pulse(); if (['Non placée', 'Rejetée', 'Refusée'].includes(e.etat) || e.statut === 'Livrée') this.arreter(); }, error: () => {} });
    tour(); this.minuteur = setInterval(tour, 3000);
  }
  private arreter() { if (this.minuteur) { clearInterval(this.minuteur); this.minuteur = null; } }
  ngOnDestroy() { this.arreter(); }
  send() {
    this.busy.set(true); this.err.set(''); this.trace.set(''); this.rep.set(null); this.arreter(); this.etatCmd.set(null);
    const ph = this.pharmacies().find(p => p.id === this.pharmacie);
    this.histo.set([]); this.recap.set({ heure: Date.now(), pharmacie: ph ? `${ph.nom} (${ph.ville})` : String(this.pharmacie), canal: this.canal, circuit: this.circuit, remise: this.remise(), total: this.total(),
      lignes: this.basket().map(l => ({ nom: l.nom, quantite: l.quantite, prixNet: this.net(l.prix), total: this.net(l.prix) * (l.quantite || 0) })) });
    const body: any = { pharmacie: this.pharmacie, canal: this.canal, lignes: this.basket().map(l => ({ produit: l.produit, quantite: l.quantite })) };
    if (this.circuit) body.circuit = this.circuit;
    this.api.commander(body).subscribe({
      next: r => { this.busy.set(false); this.rep.set(r.body); this.basket.set([]); this.garder(); this.live.pulse(); this.suivre(r.body?.session); },
      error: e => { this.busy.set(false); this.err.set(`${this.t.error} ${e.status} ${e.error?.erreur ?? ''}`); this.trace.set(e.error?.traceUrl ?? ''); this.rep.set(null); this.etatCmd.set(null); this.arreter(); this.garder(); },
    });
  }
}
