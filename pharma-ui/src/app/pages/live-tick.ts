import { Injectable, signal } from '@angular/core';

/** Un seul rythme de rafraîchissement pour les 3 graphiques temps réel : ils se mettent à jour ensemble. */
@Injectable({ providedIn: 'root' })
export class LiveTick {
  readonly n = signal(0);
  private abonnes = 0;
  private timer?: ReturnType<typeof setInterval>;
  /** Déclenche un rafraîchissement immédiat des 3 graphiques. */
  pulse() { this.n.update(v => v + 1); }
  demarrer() { if (this.abonnes++ === 0) this.timer = setInterval(() => this.pulse(), 5000); }
  arreter() { if (--this.abonnes <= 0) { this.abonnes = 0; clearInterval(this.timer); } }
}
