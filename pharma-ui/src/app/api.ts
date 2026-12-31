import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';

const BASE = '/pharma/api';

/** Le Visual Trace et le Management Portal sont servis par la web gateway (port 8580), pas par le nginx de ce portail. */
/** Les pages IRIS (Visual Trace, Message Viewer, Analyzer, DSW...) sont relayées par le nginx du portail : même origine, donc affichables dans le portail (iframe). */
export const GATEWAY = '';
export const SWAGGER = '/swagger/';

export interface LigneCommande { produit: number; nom: string; quantite: number; }
export interface DetailCommande { pharmacie: number; pharmacieNom: string; canal: string; motifs: string[]; lignes: LigneCommande[]; }
export interface Tache {
  id: number; resume: string; role: string; etat: 'Non assignée' | 'Assignée' | 'Terminée'; valideur: string; assigneeA: string; decision: string;
  priorite: number; creee: string; termineeLe: string; actions: string[]; commande: DetailCommande; session?: number; traceUrl?: string;
  /** Message saisi par le valideur en décidant ; peutDecider : l'utilisateur courant peut traiter la tâche (renseigné par GET /commandes/session/:session). */
  commentaire?: string; peutDecider?: boolean;
}
export interface Produit { id: number; cip13: string; nom: string; dci: string; laboratoire: string; prixFabricant: number; froid: number; }
export interface Dispo { produit: number; cip13: string; nom: string; dci: string; forme: string; laboratoire: string; prix: number; froid: number; stock: number; etat: 'Disponible' | 'Tendu' | 'Rupture'; }
export interface Pharmacie { id: number; nom: string; ville: string; region: string; agence: string; remiseNegociee?: number; resteBudget?: number | null; }
export interface Supervision {
  production: string; etat: string; charge: number; commandes: number; statutsAvances: number; receptions: number; parStatut: { statut: string; n: number }[];
}
/** État d'une commande suivie par sa session (GET /commandes/session/:session). */
export interface EtatCommande { session: number; etat: 'Placée' | 'Non placée' | 'Rejetée' | 'Refusée' | 'En attente de validation' | 'En cours'; commande?: number; statut?: string; motif?: string; taches?: Tache[]; }
export interface ReponseCommande {
  commande?: number; lignes?: number; statut?: string; circuit?: string; niveaux?: number; montantEstime?: number; motifs?: string[]; session?: string; traceUrl?: string; erreur?: string; motif?: string; application?: string; resteBudget?: number;
}

export interface Analytique { colonnes: string[]; lignes: { libelle: string; valeurs: number[] }[]; /** requête MDX (cube) ou SQL (état opérationnel) exécutée par l'API */ mdx?: string; sql?: string; }
export interface Simulation { /** Heure du serveur « AAAA-MM-JJ HH:MM:SS » (fenêtres glissantes calées sur l'horloge de l'instance). */ heure?: string; actif: number; intervalleMessageSecondes: number; intervalleCommandeSecondes?: number; intervalleWorkflowSecondes: number; commandes: number; workflows: number; prochainWorkflowDans: number; contournerFonds?: boolean; statutsSeulement?: boolean; }

export interface Membre { libelle: string; cle: string; valeurs: number[]; }
export interface Exploration { colonnes: string[]; lignes: Membre[]; mdx?: string; }
export interface FiltreMdx { dim: string; hier: string; niveau: string; cle: string; }
export interface ListingSource { colonnes: string[]; lignes: (string | number)[][]; total: number | ''; max: number; }
export interface DerniereCommande { id: number; dateHeure: string; pharmacie: string; canal: string; statut: string; departement?: string | number; agence?: string; montant: number; session: number | ''; traceUrl?: string; }

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);

  validations(etat: 'actives' | 'terminees') { return this.http.get<Tache[]>(`${BASE}/validations`, { params: new HttpParams().set('etat', etat) }); }
  decider(id: number, action: string, commentaire: string) { return this.http.post<{ id: string; decision: string; valideur: string }>(`${BASE}/validations/${id}`, { action, commentaire }); }
  catalogue(q: string, limit = 8) { return this.http.get<Produit[]>(`${BASE}/catalogue`, { params: new HttpParams().set('q', q).set('limit', limit) }); }
  disponibilites(pharmacie: number, q = '', limit = 500) { return this.http.get<Dispo[]>(`${BASE}/pharmacies/${pharmacie}/disponibilites`, { params: new HttpParams().set('q', q).set('limit', limit) }); }
  pharmacies() { return this.http.get<Pharmacie[]>(`${BASE}/pharmacies`); }
  commander(body: { pharmacie: number; canal: string; circuit?: string; lignes: { produit: number; quantite: number }[] }) {
    return this.http.post<ReponseCommande>(`${BASE}/commandes`, body, { observe: 'response' });
  }
  supervision() { return this.http.get<Supervision>(`${BASE}/supervision`); }
  etatCommande(session: string | number) { return this.http.get<EtatCommande>(`${BASE}/commandes/session/${session}`); }
  commande(id: number) { return this.http.get<{ id: number; dateHeure: string; agence: string }>(`${BASE}/commandes/${id}`); }
  analytics(requete: string) { return this.http.get<Analytique>(`${BASE}/analytics/${requete}`); }
  simulation() { return this.http.get<Simulation>(`${BASE}/simulation`); }
  piloterSimulation(actif: boolean) { return this.http.post<Simulation>(`${BASE}/simulation`, { actif }); }
  contournerFonds(contournerFonds: boolean) { return this.http.post<Simulation>(`${BASE}/simulation`, { contournerFonds }); }
  explorer(p: { cube: string; dim?: string; hier?: string; niveau?: string; mesures: string[]; filtres: FiltreMdx[]; top?: number; tri?: string; queue?: number }) {
    let q = new HttpParams().set('cube', p.cube).set('mesures', p.mesures.join(',')).set('filtres', JSON.stringify(p.filtres)).set('tri', p.tri ?? 'valeur');
    if (p.dim) q = q.set('dim', p.dim).set('hier', p.hier ?? 'H1').set('niveau', p.niveau ?? '');
    if (p.top) q = q.set('top', p.top);
    if (p.queue) q = q.set('queue', p.queue);
    return this.http.get<Exploration>(`${BASE}/explorer`, { params: q });
  }
  listing(cube: string, filtres: FiltreMdx[], max = 100) {
    return this.http.get<ListingSource>(`${BASE}/explorer-listing`, { params: new HttpParams().set('cube', cube).set('filtres', JSON.stringify(filtres)).set('max', max) });
  }
  dernieres(limit = 15) { return this.http.get<DerniereCommande[]>(`${BASE}/dernieres-commandes`, { params: new HttpParams().set('limit', limit) }); }
}
