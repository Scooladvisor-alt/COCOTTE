// Les blasons de ferme : quatre, pas un de plus. Le joueur choisit le sien à la création, et peut en changer
// dans les Réglages. Leur image 3D est dessinée dans render/crests.ts.
export type CrestId = 'poule' | 'oeuf' | 'coq' | 'renard';

export const CRESTS: Array<{ id: CrestId; name: string }> = [
  { id: 'poule', name: 'La Reine' },
  { id: 'oeuf', name: 'L’Œuf volant' },
  { id: 'coq', name: 'Le Réveille-matin' },
  { id: 'renard', name: 'Le Renard repenti' },
];

/** Les blasons d'avant : une ferme qui portait l'un d'eux reçoit le nouveau qui lui ressemble le plus. */
const BEFORE: Record<string, CrestId> = {
  coeur: 'poule',
  trophee: 'poule',
  lune: 'oeuf',
  source: 'oeuf',
  panier: 'oeuf',
  soleil: 'coq',
  etoile: 'coq',
  ble: 'coq',
  grange: 'coq',
  pousse: 'renard',
};

export const crestOf = (id?: string) => CRESTS.find((c) => c.id === (BEFORE[id ?? ''] ?? id)) ?? CRESTS[0];
