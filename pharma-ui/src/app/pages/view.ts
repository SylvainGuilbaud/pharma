import { Component, computed, inject } from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import { ActivatedRoute } from '@angular/router';
import { Retour } from '../retour';
import { toSignal } from '@angular/core/rxjs-interop';
import { SWAGGER } from '../api';
import { L } from '../i18n';

/** Paramètres de la route /view pour afficher une adresse dans le portail : ``[routerLink]="['/view']" [queryParams]="vq(url, titre)"``. */
export const vq = (u: string, t = '') => ({ u, t });


/** Adresse autorisée : chemin du même site (relayé vers IRIS par nginx) ou Swagger UI. */
const permise = (u: string) => (u.startsWith('/') && !u.startsWith('//')) || u === SWAGGER;

/** Affiche une page IRIS ou Swagger dans le portail, sans le quitter. */
@Component({
  selector: 'app-view',
  template: `
    @if (url(); as u) {
      <div class="bar">
        @if (retour.dernier(); as c) { <button class="sec" (click)="retour.revenir()" [title]="c.titre">← {{ L('Retour', 'Back') }} : {{ c.titre }}</button> }
        <h2>{{ titre() }}</h2><a [href]="u" target="_blank" class="muted">↗ {{ L('Nouvelle fenêtre', 'New window') }}</a></div>
      <iframe [src]="src()" [title]="titre()" (load)="proteger($event)"></iframe>
    } @else { <p class="muted">{{ L('Adresse non autorisée.', 'Address not allowed.') }}</p> }`,
  styles: `.bar { display: flex; align-items: center; gap: 1rem; } h2 { margin: .2rem 0 .6rem; font-size: 1.1rem; }
    iframe { width: 100%; height: calc(100vh - 7rem); min-height: 32rem; border: 1px solid #d8dee9; border-radius: 8px; background: #fff; }`,
})
export class View {
  private readonly san = inject(DomSanitizer);
  protected readonly retour = inject(Retour);
  protected readonly L = L;
  private readonly q = toSignal(inject(ActivatedRoute).queryParamMap);
  readonly url = computed(() => { const u = this.q()?.get('u') ?? ''; return permise(u) ? u : ''; });
  readonly titre = computed(() => this.q()?.get('t') || L('Page IRIS', 'IRIS page'));
  /** Analyzer affiché dans le portail : New, Open, Save, Save As et Delete sont interdits. Les boutons sont masqués et les méthodes de la page neutralisées
   *  (l'iframe est de même origine, nginx relaie IRIS). Réappliqué à chaque chargement de la page, y compris après « New » ou « Open ». */
  protected proteger(e: Event) {
    try {
      const f = e.target as HTMLIFrameElement, w = f.contentWindow as (Window & { zenPage?: Record<string, unknown> }) | null, d = f.contentDocument;
      if (!w || !d || !/_DeepSee\.UI\.Analyzer\.zen$/i.test(w.location.pathname)) return;
      const st = d.createElement('style'); st.textContent = '[onclick*="savePivot"], [onclick*="deletePivot"], [onclick*="newPivot"], [onclick*="loadPivot"] { display: none !important; }'; d.head.appendChild(st);
      const interdit = () => w.alert(L("Créer, ouvrir, enregistrer ou supprimer un pivot n'est pas autorisé depuis le portail PHARMA.", 'Creating, opening, saving or deleting a pivot is not allowed from the PHARMA portal.'));
      if (w.zenPage) { for (const m of ['savePivot', 'deletePivot', 'newPivot', 'loadPivot']) w.zenPage[m] = interdit; }
    } catch { /* page non accessible : rien à protéger */ }
  }
  readonly src = computed(() => this.san.bypassSecurityTrustResourceUrl(this.url()));
}
