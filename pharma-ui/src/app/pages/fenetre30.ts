import { Observable, map } from 'rxjs';
import { Api } from '../api';

export const MINUTES_FENETRE = 30;
export interface Fenetre30 { debut: string; fin: string; /** toutes les minutes « HH:MM » de la fenêtre, de la plus ancienne à la plus récente */ minutes: string[]; }

const hhmm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;

/** Fenêtre glissante des 30 dernières minutes, calée sur l'horloge du serveur (l'heure des commandes est celle de l'instance, pas celle du navigateur). Limitée au jour courant. */
export function fenetre30(api: Api): Observable<Fenetre30> {
  return api.simulation().pipe(map(s => {
    const m = /(\d{2}):(\d{2}):\d{2}$/.exec(s.heure ?? '');
    const maintenant = m ? Number(m[1]) * 60 + Number(m[2]) : new Date().getHours() * 60 + new Date().getMinutes();
    const debut = Math.max(0, maintenant - MINUTES_FENETRE);
    return { debut: hhmm(debut), fin: hhmm(maintenant), minutes: Array.from({ length: maintenant - debut + 1 }, (_, i) => hhmm(debut + i)) };
  }));
}
