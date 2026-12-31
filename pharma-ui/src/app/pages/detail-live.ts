import { signal } from '@angular/core';
import { DeepSee, Detail, Membre } from '../deepsee';

/** Aujourd'hui (membre « NOW » du niveau Jour du cube PharmaVentes). */
export const AUJOURDHUI: Membre = { dim: 'Date', hier: 'H1', niveau: 'Jour', cle: 'NOW', nom: "aujourd'hui" };

/** État d'un pop-up de détail (lignes sources, DRILLTHROUGH) ouvert depuis un graphique : titre, cube, lignes, erreur éventuelle. */
export class DetailLive {
  readonly etat = signal<{ titre: string; cube: string; donnees?: Detail; erreur?: string } | null>(null);
  constructor(private readonly ds: DeepSee) {}

  /** depuis : « HH:MM » ; ne garde que les lignes dont la colonne « Date et heure » est à cette minute ou après (fenêtre glissante). */
  ouvrir(titre: string, cube: string, filtres: Membre[], extra = '', depuis?: string) {
    this.etat.set({ titre, cube });
    this.ds.detail(cube, filtres, 10000, extra).subscribe({
      next: d => this.etat.update(x => x && { ...x, donnees: depuis ? this.depuis(d, depuis) : d }),
      error: e => this.etat.update(x => x && { ...x, erreur: String(e?.error?.Info?.Error?.ErrorMessage ?? e?.message ?? e) }),
    });
  }
  fermer() { this.etat.set(null); }

  private depuis(d: Detail, hhmm: string): Detail {
    const j = d.colonnes.indexOf('Date et heure');
    return j < 0 ? d : { ...d, lignes: d.lignes.filter(l => String(l[j]).slice(11, 16) >= hhmm) };
  }
}
