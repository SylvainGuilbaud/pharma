import { Injectable, inject, signal } from '@angular/core';
import { Api, Dispo, Pharmacie } from '../api';
import { LiveTick } from './live-tick';

/** Un lot (« batch ») de commandes aléatoires en cours, avec sa couleur d'affichage. */
/** Une commande du lot en échec : refus de l'API (avec le lien vers sa Visual Trace quand elle en a une) ou impossibilité de composer la commande. */
export interface Echec { t: number; pharmacie: string; message: string; traceUrl?: string; }
export interface Lot { id: number; couleur: string; total: number; envoyees: number; echecs: number; minutes: number; debut: number; fin: number; /** instants (ms) des commandes pas encore parties */ restants: number[]; /** détail des commandes en échec (100 au plus) */ details?: Echec[]; /** instant où la dernière commande est partie */ vide?: number; /** instant où le lot s'est terminé (toutes ses commandes comptées) : il reste affiché avec son état final jusqu'à sa fermeture */ termine?: number; }

const COULEURS = ['#6FB0AC', '#f4a62a', '#8b8fd9', '#e0556b', '#7ec8f0', '#8fd19e'];

/** Commandes simples aléatoires envoyées en arrière-plan : n commandes réparties au hasard sur les x prochaines minutes (une pharmacie, un médicament
 *  disponible, 1 à 3 boîtes, montant très inférieur au seuil de validation). Plusieurs lots peuvent tourner en même temps, chacun avec sa couleur ; un lot
 *  terminé reste affiché avec son état final jusqu'à ce qu'on le ferme. Le service est global (le lot continue quand on change d'écran) et sauvegardé dans le sessionStorage
 *  (il reprend après un rafraîchissement) ; le résultat des commandes n'est visible que dans les graphiques en temps réel. */
@Injectable({ providedIn: 'root' })
export class Rafale {
  private static readonly CLE = 'pharma.rafales';
  private readonly api = inject(Api);
  private readonly live = inject(LiveTick);
  readonly lots = signal<Lot[]>([]);
  /** Horloge (ms) rafraîchie deux fois par seconde tant qu'un lot tourne : sert au chronomètre de chaque lot. */
  readonly maintenant = signal(Date.now());
  private timers = new Map<number, ReturnType<typeof setTimeout>[]>();
  private horloge?: ReturnType<typeof setInterval>;
  private compteur = 0;
  /** Requêtes de commande en vol au plus nombreuses : au-delà, elles attendent leur tour (des milliers de requêtes simultanées saturent les connexions du navigateur,
   *  d'où des « HTTP 0 » sans réponse du serveur). Une commande qui échoue sans réponse (HTTP 0) est retentée deux fois. */
  /** HTTP/1.1 : 6 connexions par serveur au plus côté navigateur ; HTTP/2 : les requêtes se multiplexent sur une connexion. */
  private static readonly SIMULTANEES = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.nextHopProtocol === 'h2' ? 40 : 6;
  private enVol = 0;
  private file: (() => void)[] = [];
  private pendants = new Map<number, number>();
  private pharmacies: Pharmacie[] = [];
  private catalogue = new Map<number, Dispo[]>();

  constructor() {
    try {
      const sauve = JSON.parse(sessionStorage.getItem(Rafale.CLE) ?? '[]') as Lot[];
      this.compteur = Math.max(0, ...sauve.map(l => l.id));
      this.lots.set(sauve);
      sauve.forEach(l => this.planifier(l));   // les commandes en retard partent aussitôt (étalées d'une demi-seconde)
      this.demarrerHorloge();
    } catch { sessionStorage.removeItem(Rafale.CLE); }
  }

  lancer(n: number, minutes: number) {
    n = Math.max(1, Math.min(10000, Math.floor(n))); minutes = Math.max(1 / 60, Math.min(120, Number.isFinite(minutes) ? minutes : 1));   // fractions de minute autorisées (1 s minimum)
    const debut = Date.now(), duree = minutes * 60000, id = ++this.compteur;
    // instants tirés au hasard sur la durée
    const instants = Array.from({ length: n }, () => debut + Math.random() * duree).sort((a, b) => a - b);
    const lot: Lot = { id, couleur: COULEURS[(id - 1) % COULEURS.length], total: n, envoyees: 0, echecs: 0, minutes, debut, fin: debut + duree, restants: instants };
    this.lots.update(l => [...l, lot]);
    this.planifier(lot); this.demarrerHorloge(); this.sauver();
  }
  /** Arrête un lot en cours puis le ferme, ou ferme un lot terminé : il disparaît. */
  annuler(id: number) { this.retirer(id); }

  /** Temps restant d'un lot, en millisecondes. */
  reste(l: Lot) { return l.termine ? 0 : Math.max(0, l.fin - this.maintenant()); }

  /** Sauvegarde différée (au plus une écriture par demi-seconde) : un lot de plusieurs milliers de commandes réécrirait sinon toute sa liste à chaque envoi. */
  private sauvegarde?: ReturnType<typeof setTimeout>;
  private sauver() {
    if (this.sauvegarde) return;
    this.sauvegarde = setTimeout(() => { this.sauvegarde = undefined; sessionStorage.setItem(Rafale.CLE, JSON.stringify(this.lots())); }, 500);
  }
  private demarrerHorloge() {
    if (this.horloge || !this.lots().some(l => !l.termine)) return;
    this.horloge = setInterval(() => {
      const t = Date.now(); this.maintenant.set(t);
      // lot dont une commande en vol a été perdue (rafraîchissement) : considéré comme terminé 30 s après le départ de la dernière commande
      this.lots().filter(l => !l.termine && !l.restants.length && !(this.pendants.get(l.id) ?? 0) && t - (l.vide ?? t) > 30000).forEach(l => this.terminer(l.id));
      if (!this.lots().some(l => !l.termine)) { clearInterval(this.horloge); this.horloge = undefined; }
    }, 500);
  }
  private planifier(lot: Lot) {
    const maintenant = Date.now(); let retard = 0;
    this.timers.set(lot.id, [...lot.restants].sort((a, b) => a - b).map(t => setTimeout(() => this.partir(lot.id), t > maintenant ? t - maintenant : (retard++) * 500)));
  }
  private retirer(id: number) {
    (this.timers.get(id) ?? []).forEach(clearTimeout); this.timers.delete(id);
    this.lots.update(l => l.filter(x => x.id !== id)); this.sauver();
  }
  private terminer(id: number) { (this.timers.get(id) ?? []).forEach(clearTimeout); this.timers.delete(id); this.modifier(id, l => ({ ...l, restants: [], termine: Date.now() })); }
  private modifier(id: number, f: (l: Lot) => Lot) { this.lots.update(ls => ls.map(l => l.id === id ? f(l) : l)); this.sauver(); }
  private partir(id: number) {
    this.modifier(id, l => { const restants = l.restants.slice(1); return { ...l, restants, vide: restants.length ? l.vide : Date.now() }; });
    this.pendants.set(id, (this.pendants.get(id) ?? 0) + 1);
    this.file.push(() => this.envoyer(id, 0));
    this.pomper();
  }
  private pomper() {
    while (this.enVol < Rafale.SIMULTANEES && this.file.length) { this.enVol++; this.file.shift()!(); }
  }
  private liberer() { this.enVol--; this.pomper(); }
  private compter(id: number, ok: boolean, echec?: Echec) {
    this.pendants.set(id, Math.max(0, (this.pendants.get(id) ?? 1) - 1));
    const l = this.lots().find(x => x.id === id); if (!l) return;
    const e = l.envoyees + (ok ? 1 : 0), f = l.echecs + (ok ? 0 : 1);
    this.live.pulse();
    this.modifier(id, x => ({ ...x, envoyees: e, echecs: f, details: echec ? [...(x.details ?? []), echec].slice(-100) : x.details }));
    if (e + f >= l.total) this.terminer(id);
  }
  private envoyer(id: number, essai: number) {
    const choisir = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)];
    let nom = '';
    const fin = (ok: boolean, message = '', traceUrl?: string) => { this.liberer(); this.compter(id, ok, ok ? undefined : { t: Date.now(), pharmacie: nom, message, traceUrl }); };
    const reessayer = () => { this.liberer(); setTimeout(() => { this.file.push(() => this.envoyer(id, essai + 1)); this.pomper(); }, 400 * (essai + 1)); };
    const echec = (message: string, http?: number, traceUrl?: string) => (http === 0 && essai < 2) ? reessayer() : fin(false, message, traceUrl);
    const avecPharmacies = (suite: (p: Pharmacie[]) => void) => this.pharmacies.length ? suite(this.pharmacies) : this.api.pharmacies().subscribe({ next: p => { this.pharmacies = p; suite(p); }, error: e => echec(`Pharmacies : HTTP ${e?.status ?? '?'}`, e?.status) });
    avecPharmacies(ph => {
      if (!ph.length) { echec('Aucune pharmacie'); return; }
      const pharma = choisir(ph); nom = `${pharma.nom} (${pharma.ville})`;
      const avecCatalogue = (suite: (d: Dispo[]) => void) => { const c = this.catalogue.get(pharma.id); c ? suite(c) : this.api.disponibilites(pharma.id, '', 200).subscribe({ next: d => { this.catalogue.set(pharma.id, d); suite(d); }, error: e => echec(`Catalogue : HTTP ${e?.status ?? '?'}`, e?.status) }); };
      avecCatalogue(d => {
        const q = 1 + Math.floor(Math.random() * 3), ok = d.filter(x => x.etat === 'Disponible' && x.stock > 10 && x.prix * q < 300);
        if (!ok.length) { echec('Aucun médicament disponible'); return; }
        this.api.commander({ pharmacie: pharma.id, canal: 'Portail', lignes: [{ produit: choisir(ok).produit, quantite: q }] }).subscribe({
          next: () => fin(true),
          error: e => echec(`HTTP ${e?.status ?? '?'}${e?.error?.erreur ? ' · ' + e.error.erreur : ''}`, e?.status, e?.error?.traceUrl),
        });
      });
    });
  }
}
