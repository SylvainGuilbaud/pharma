import { Component, input } from '@angular/core';

/** Tableau compact pour la bascule graphique ⇄ tableau des widgets temps réel. Les nombres sont alignés à droite. */
@Component({
  selector: 'app-mini-table',
  template: `<div class="d"><table><thead><tr>@for (c of colonnes(); track $index) { <th [class.n]="$index >= nbTexte()">{{ c }}</th> }</tr></thead>
    <tbody>@for (l of lignes(); track $index) { <tr>@for (v of l; track $index) { <td [class.n]="$index >= nbTexte()">{{ v }}</td> }</tr> }</tbody></table></div>`,
  styles: `.d { max-height: var(--haut, 210px); overflow: auto; } table { border-collapse: collapse; width: 100%; font-size: .74rem; } th, td { padding: .12rem .4rem; border-bottom: 1px solid #e3ecf3; text-align: left; white-space: nowrap; } th { position: sticky; top: 0; background: #fff; font-weight: 650; } .n { text-align: right; font-variant-numeric: tabular-nums; }`,
})
export class MiniTable {
  readonly colonnes = input<string[]>([]);
  readonly lignes = input<(string | number)[][]>([]);
  /** Nombre de colonnes de texte (les suivantes sont numériques). */
  readonly nbTexte = input(1);
}

export const nombre = (v: number) => new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(v);
