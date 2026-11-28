/**
 * Ce que le joueur a demandé sur l'accueil : une nouvelle partie tout de suite, reprendre sa ferme,
 * le menu complet (nouvelle partie, autre ferme) ou retrouver une ferme en ligne.
 */
export type BootIntent = 'new' | 'continue' | 'menu' | 'restore';

/** Échec du démarrage, avec sa cause (la 3D, ou autre chose). */
export class BootError extends Error {
  constructor(
    readonly kind: 'webgl' | 'init',
    readonly cause?: unknown,
  ) {
    super(kind === 'webgl' ? 'WebGL indisponible' : `Démarrage impossible : ${String((cause as Error | undefined)?.message ?? cause)}`);
  }
}
