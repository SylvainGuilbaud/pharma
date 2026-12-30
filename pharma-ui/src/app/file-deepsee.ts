import { HttpInterceptorFn } from '@angular/common/http';
import { Observable, Subscription, finalize, timeout } from 'rxjs';

/** Les requêtes DeepSee (PivotExecute / MDXExecute) sont exécutées une par une : plusieurs requêtes simultanées sur un cache de requêtes
 *  froid (juste après une mise à jour du cube) se bloquent mutuellement dans IRIS (« Ordering subquery could not be completed »).
 *  Le délai maximal par requête évite qu'une requête bloquée n'arrête toute la file. */
let fin: Promise<void> = Promise.resolve();
export const fileDeepSee: HttpInterceptorFn = (req, next) => {
  if (req.method !== 'POST' || !/\/api\/deepsee\/[^/]+\/[^/]+\/Data\/(PivotExecute|MDXExecute)$/.test(req.url)) return next(req);
  return new Observable(obs => {
    let sub: Subscription | undefined, annule = false, fini!: () => void;
    const precedent = fin; fin = new Promise<void>(r => (fini = r));
    precedent.then(() => {
      if (annule) { fini(); return; }
      sub = next(req).pipe(timeout(30000), finalize(fini)).subscribe(obs);
    });
    return () => { annule = true; sub?.unsubscribe(); };
  });
};
