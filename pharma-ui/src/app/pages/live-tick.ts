import { Injectable, signal } from '@angular/core';

/** Un seul rythme de rafraîchissement pour les 3 graphiques temps réel : ils se mettent à jour ensemble. */
@Injectable({ providedIn: 'root' })
export class LiveTick {
  readonly n = signal(0);
  private abonnes = 0;
  private timer?: ReturnType<typeof setInterval>;
  /** Déclenche un rafraîchissement immédiat des 3 graphiques. */
  /** Rafraîchissements demandés au plus toutes les 3 s : pendant un gros lot de commandes, chaque commande en demande un, ce qui noierait DeepSee de requêtes. */
  private dernier = 0; private differe?: ReturnType<typeof setTimeout>;
  pulse() {
    const attente = 3000 - (Date.now() - this.dernier);
    if (attente <= 0) { this.dernier = Date.now(); this.n.update(v => v + 1); }
    else if (!this.differe) this.differe = setTimeout(() => { this.differe = undefined; this.pulse(); }, attente);
  }
  demarrer() { if (this.abonnes++ === 0) this.timer = setInterval(() => this.pulse(), 5000); }
  arreter() { if (--this.abonnes <= 0) { this.abonnes = 0; clearInterval(this.timer); } }
}

/** File d'attente unique des requêtes DeepSee des graphiques : une seule à la fois pour toute l'application (DeepSee peut échouer en interne quand plusieurs
 *  requêtes lisent son cache pendant que le cube se synchronise sous forte charge). Un maillon qui ne répond pas est libéré après 25 s. */
class FileDeepSee {
  private static attente: ((fin: () => void) => void)[] = [];
  private static occupe = false;
  static demander(travail: (fin: () => void) => void) { this.attente.push(travail); this.suivant(); }
  private static suivant() {
    if (this.occupe) return;
    const travail = this.attente.shift(); if (!travail) return;
    this.occupe = true;
    let libre = false;
    const fin = () => { if (libre) return; libre = true; clearTimeout(garde); this.occupe = false; this.suivant(); };
    const garde = setTimeout(fin, 25000);
    try { travail(fin); } catch { fin(); }
  }
}

/** Chargement robuste d'un graphique temps réel : une seule requête à la fois (un top qui arrive pendant une requête en cours est ignoré), échec transitoire
 *  (DeepSee peut renvoyer une erreur interne pendant la synchronisation du cube sous forte charge) réessayé en silence, l'erreur n'étant affichée qu'après
 *  3 échecs consécutifs ; entre-temps le graphique garde ses dernières données. */
export class Chargeur {
  private enCours = false; private echecs = 0;
  constructor(
    private readonly lancer: (ok: () => void, ko: (e: unknown) => void) => void,
    private readonly surErreur: (message: string) => void,
    private readonly surSucces: () => void,
  ) {}
  /** `delai` : décalage (ms) propre à chaque graphique, pour ne pas lancer leurs requêtes DeepSee toutes en même temps. */
  declencher(delai = 0) { setTimeout(() => this.executer(), delai); }
  private executer() {
    if (this.enCours) return;
    this.enCours = true;
    // appels synchrones : chaque requête attend la fin de la précédente (tous graphiques confondus)
    FileDeepSee.demander(fin => this.lancer(
      () => { fin(); this.enCours = false; this.echecs = 0; this.surSucces(); },
      e => {
        fin(); this.enCours = false;
        if (++this.echecs >= 3) this.surErreur(String((e as { message?: string })?.message ?? e));
        else setTimeout(() => this.executer(), 1500 + Math.random() * 1000);
      },
    ));
  }
}
