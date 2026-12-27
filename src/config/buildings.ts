import type { BuildingType } from '../sim/types';

export interface BuildingLevel {
  name: string;
  /** Coût de construction (niveau 1) ou d'amélioration vers ce niveau (centimes). */
  cost: number;
  reqLevel: number;
  /** Entretien journalier (centimes). */
  upkeep: number;
  /** Capacité : poules (poulailler), œufs (pondoir/stockage), rations (mangeoire), litres (abreuvoir). */
  capacity: number;
  /** Nombre de poules pouvant utiliser l'équipement en même temps. */
  slots?: number;
  /** Poulailler : confort 0..1 */
  comfort?: number;
  /** Poulailler : vitesse d'encrassement. */
  dirtFactor?: number;
  /** Mangeoire : part de grain gaspillé. */
  waste?: number;
  /** Mangeoire / abreuvoir : remplissage automatique. */
  auto?: boolean;
  /** Pondoir : bonus de qualité des œufs. Abreuvoir : bonus de santé. */
  quality?: number;
  /** Pondoir : collecte automatique vers le stockage. */
  autoCollect?: boolean;
  /** Stockage : multiplicateur de perte de fraîcheur. */
  decay?: number;
  /** Étal : clients par heure. */
  flow?: number;
  /** Étal : multiplicateur de quantité achetée par client. */
  qtyMult?: number;
  /** Guichets de l'étal (un de plus avec un vendeur). */
  counters?: number;
  /** Bain de poussière : bonus de bien-être. */
  wellbeing?: number;
  /** Compost : vers et insectes produits par jour (portions). */
  regen?: number;
  /** Poussinière : vitesse de croissance des poussins (1 = normale). */
  growth?: number;
  perk?: string;
  /** Mangeoire, abreuvoir, pondoir : vitesse à laquelle chaque poule est servie (1 = normale). */
  rate?: number;
  /**
   * Emprise propre à ce niveau (sinon celle du bâtiment). Un bâtiment grandit à peine : au dernier niveau,
   * deux cases de plus qu'au premier, jamais davantage (GROWTH_MAX).
   */
  w?: number;
  d?: number;
}

export interface BuildingDef {
  type: BuildingType;
  name: string;
  description: string;
  w: number;
  d: number;
  access: 'front' | 'around' | 'none';
  unique: boolean;
  buildable: boolean;
  movable: boolean;
  icon: string;
  levels: BuildingLevel[];
  /** Niveau de ferme exigé même quand les niveaux requis sont désactivés (l'abri à oies : niveau 10). */
  strictLevel?: boolean;
}

/**
 * Le poulailler est dessiné à l'échelle 2 (modèles de 3 × 2 agrandis) : emprise de 6 × 4 cases,
 * trappe au milieu de la façade.
 */
export const COOP_SCALE = 2;
/** La réserve à œufs aussi : modèles de 2 × 2 agrandis, emprise de 4 × 4 cases. */
export const STORAGE_SCALE = 2;

/** Un bâtiment ne prend jamais plus de cases en plus que ça (largeur + profondeur), du premier au dernier niveau. */
export const GROWTH_MAX = 2;

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  coop: {
    type: 'coop',
    name: 'Poulailler',
    description: 'Abrite les poules la nuit. Sa capacité limite la taille du troupeau, son confort améliore le bien-être.',
    w: 3 * COOP_SCALE,
    d: 2 * COOP_SCALE,
    access: 'front',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🏠',
    levels: [
      { name: 'Cabane', cost: 3500, reqLevel: 1, upkeep: 20, capacity: 12, comfort: 0.35, dirtFactor: 1 },
      { name: 'Poulailler en bois', cost: 6500, reqLevel: 2, upkeep: 45, capacity: 24, comfort: 0.55, dirtFactor: 1, perk: 'Accueille les Araucana' },
      { name: 'Poulailler isolé', cost: 22000, reqLevel: 3, upkeep: 100, capacity: 45, comfort: 0.78, dirtFactor: 0.9, perk: 'Accueille les Marans' },
      { name: 'Poulailler moderne', cost: 48000, reqLevel: 5, upkeep: 200, capacity: 75, comfort: 1, dirtFactor: 0.6, perk: 'Ventilation : s’encrasse moins vite' },
      { name: 'Grand poulailler moderne', cost: 140000, reqLevel: 7, upkeep: 320, capacity: 120, comfort: 1, dirtFactor: 0.5, w: 7, perk: 'Le poulailler moderne, à peine plus long : 120 places, ventilation renforcée' },
      { name: 'Bâtiment avicole plein air', cost: 350000, reqLevel: 9, upkeep: 520, capacity: 200, comfort: 1, dirtFactor: 0.4, w: 8, perk: '200 places sur seulement deux cases de plus que la cabane, silo et ventilation' },
    ],
  },
  nest: {
    type: 'nest',
    name: 'Pondoir',
    description: 'Les poules y pondent des œufs propres, faciles à ramasser. Sans place libre, elles pondent au sol.',
    w: 2,
    d: 1,
    access: 'front',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🪺',
    levels: [
      { name: 'Pondoir simple', cost: 2000, reqLevel: 1, upkeep: 5, capacity: 8, quality: 0 },
      { name: 'Pondoir double', cost: 7500, reqLevel: 2, upkeep: 10, capacity: 20, quality: 0.04 },
      { name: 'Grand pondoir à rouleau', cost: 25000, reqLevel: 4, upkeep: 30, capacity: 80, quality: 0.08, autoCollect: true, rate: 1.5, w: 3, perk: 'Six nids où l’on pond plus vite, œufs envoyés tout seuls au stockage' },
    ],
  },
  feeder: {
    type: 'feeder',
    name: 'Mangeoire',
    description: 'Distribue le grain du stock. Complète l’herbe que les poules picorent.',
    w: 1,
    d: 1,
    access: 'around',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🌾',
    levels: [
      { name: 'Mangeoire en bois', cost: 1200, reqLevel: 1, upkeep: 3, capacity: 15, slots: 3, waste: 0.15, auto: false },
      { name: 'Trémie automatique', cost: 8500, reqLevel: 2, upkeep: 8, capacity: 40, slots: 5, waste: 0.08, auto: true, perk: 'Se remplit seule depuis le stock' },
      { name: 'Distributeur à silo', cost: 28000, reqLevel: 5, upkeep: 20, capacity: 120, slots: 8, waste: 0.03, auto: true, perk: 'Gaspillage minimal' },
      { name: 'Auge longue galvanisée', cost: 63000, reqLevel: 6, upkeep: 30, capacity: 260, slots: 10, rate: 1.4, waste: 0.03, auto: true, w: 2, perk: '10 poules côte à côte, repas plus courts' },
      { name: 'Chaîne d’alimentation', cost: 155000, reqLevel: 8, upkeep: 55, capacity: 600, slots: 14, rate: 1.6, waste: 0.02, auto: true, w: 3, perk: '14 poules à la fois, grain distribué en continu : repas bien plus courts' },
      { name: 'Grande bassine à grain', cost: 320000, reqLevel: 11, upkeep: 85, capacity: 1100, slots: 16, rate: 1.9, waste: 0.015, auto: true, w: 3, perk: 'Une belle bassine de zinc, sans gaspillage : 16 poules à la fois, repas deux fois plus courts' },
    ],
  },
  drinker: {
    type: 'drinker',
    name: 'Abreuvoir',
    description: 'Fournit l’eau, prise dans la cuve. Elle s’achète en Boutique.',
    w: 1,
    d: 1,
    access: 'around',
    unique: false,
    buildable: true,
    movable: true,
    icon: '💧',
    levels: [
      { name: 'Seau abreuvoir', cost: 800, reqLevel: 1, upkeep: 2, capacity: 8, slots: 3, auto: false, quality: 0 },
      { name: 'Abreuvoir à niveau', cost: 6500, reqLevel: 2, upkeep: 6, capacity: 25, slots: 5, auto: true, quality: 0, perk: 'Raccordé au réseau : remplissage automatique' },
      { name: 'Ligne de pipettes', cost: 22000, reqLevel: 5, upkeep: 15, capacity: 80, slots: 8, auto: true, quality: 4, perk: 'Eau propre : +santé' },
      { name: 'Abreuvoir long en inox', cost: 50000, reqLevel: 6, upkeep: 25, capacity: 200, slots: 10, rate: 1.4, auto: true, quality: 5, w: 2, perk: '10 poules côte à côte, elles boivent plus vite' },
      { name: 'Grand bac abreuvoir', cost: 125000, reqLevel: 8, upkeep: 45, capacity: 450, slots: 14, rate: 1.6, auto: true, quality: 7, w: 3, perk: 'Bac en béton à niveau constant : 14 poules à la fois, elles boivent bien plus vite' },
      { name: 'Grande bassine à eau', cost: 260000, reqLevel: 11, upkeep: 70, capacity: 800, slots: 16, rate: 1.9, auto: true, quality: 8, w: 3, perk: 'Bassine en inox à niveau constant, eau toujours claire : 16 poules à la fois, deux fois plus vite' },
    ],
  },
  storage: {
    type: 'storage',
    name: 'Stockage des œufs',
    description: 'Conserve les œufs ramassés avant la vente. Les niveaux supérieurs ralentissent leur vieillissement.',
    w: 2 * STORAGE_SCALE,
    d: 2 * STORAGE_SCALE,
    access: 'none',
    unique: true,
    buildable: false,
    movable: true,
    icon: '📦',
    levels: [
      { name: 'Garde-manger', cost: 3000, reqLevel: 1, upkeep: 5, capacity: 100, decay: 1 },
      { name: 'Étagère ventilée', cost: 10000, reqLevel: 2, upkeep: 15, capacity: 350, decay: 0.8 },
      { name: 'Chambre froide', cost: 42000, reqLevel: 4, upkeep: 60, capacity: 900, decay: 0.35, perk: 'Œufs frais 3× plus longtemps' },
      { name: 'Entrepôt réfrigéré', cost: 170000, reqLevel: 7, upkeep: 150, capacity: 2500, decay: 0.25 },
      { name: 'Plateforme frigorifique', cost: 420000, reqLevel: 9, upkeep: 320, capacity: 6000, decay: 0.15, w: 6, d: 4, perk: 'Trois quais de chargement : 6 000 œufs, fraîcheur prolongée (6 × 4 cases)' },
      { name: 'Maison des œufs', cost: 4000000, reqLevel: 12, upkeep: 450, capacity: 15000, decay: 0.1, w: 6, d: 4, perk: 'La grande réserve de bois et de pierre, avec son pavillon vitré et son toit solaire : 15 000 œufs, frais 10× plus longtemps' },
    ],
  },
  dustbath: {
    type: 'dustbath',
    name: 'Bain de poussière',
    description: 'Les poules s’y ébrouent et se débarrassent des parasites : bien-être en hausse et deux fois moins de maladies pour les poules de la parcelle.',
    w: 2,
    d: 2,
    access: 'around',
    unique: false,
    buildable: true,
    movable: true,
    icon: '⛱️',
    levels: [
      { name: 'Bain de poussière', cost: 3500, reqLevel: 2, upkeep: 3, capacity: 0, slots: 3, wellbeing: 10 },
      { name: 'Bain de sable couvert', cost: 13000, reqLevel: 4, upkeep: 6, capacity: 0, slots: 5, wellbeing: 16, perk: 'Abrité : encore moins de parasites et de maladies' },
      { name: 'Grand bain de sable', cost: 31000, reqLevel: 6, upkeep: 10, capacity: 0, slots: 8, wellbeing: 20, w: 3, d: 3, perk: 'Grand bassin de pierre à ciel ouvert (3 × 3 cases), sable fin ratissé : 8 places et très peu de maladies' },
    ],
  },
  pond: {
    type: 'pond',
    name: 'Mare',
    description: 'Un point d’eau naturel : les poules viennent y boire, et la pluie la remplit toute seule (eau gratuite, plus au printemps et en automne, moins en été). Un coin de fraîcheur qui apaise les poules de la parcelle et leur donne moins soif.',
    w: 3,
    d: 3,
    access: 'around',
    unique: false,
    buildable: true,
    movable: true,
    icon: '',
    levels: [
      { name: 'Mare', cost: 6000, reqLevel: 2, upkeep: 0, capacity: 60, slots: 6, regen: 70, wellbeing: 6 },
      { name: 'Grande mare', cost: 20000, reqLevel: 4, upkeep: 0, capacity: 160, slots: 9, regen: 160, wellbeing: 10, perk: 'Plus d’eau de pluie, des canards s’y installent' },
    ],
  },
  tree: {
    type: 'tree',
    name: 'Arbre d’ombrage',
    description: 'De l’ombre et un abri : les poules de la parcelle sont plus sereines et ont moins soif (surtout l’été), et une buse ne peut pas attraper une poule réfugiée sous ses branches. Plusieurs arbres se cumulent.',
    w: 1,
    d: 1,
    access: 'none',
    unique: false,
    buildable: true,
    movable: true,
    icon: '',
    levels: [{ name: 'Arbre d’ombrage', cost: 1500, reqLevel: 1, upkeep: 0, capacity: 0, wellbeing: 4 }],
  },
  bush: {
    type: 'bush',
    name: 'Buisson',
    description: 'Un buisson sauvage, resté là quand vous avez acheté la parcelle. Il ne gêne que si vous voulez construire à cet endroit.',
    w: 1,
    d: 1,
    access: 'none',
    unique: false,
    buildable: false,
    movable: false,
    icon: '',
    levels: [{ name: 'Buisson', cost: 0, reqLevel: 1, upkeep: 0, capacity: 0 }],
  },
  compost: {
    type: 'compost',
    name: 'Compost',
    description: 'Les déchets s’y décomposent et grouillent de vers et d’insectes : les poules s’en régalent. Plus heureuses, elles pondent davantage et leurs œufs sont plus riches en protéines.',
    w: 2,
    d: 2,
    access: 'around',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🪱',
    levels: [
      { name: 'Tas de compost', cost: 4000, reqLevel: 2, upkeep: 2, capacity: 30, slots: 4, regen: 40 },
      { name: 'Composteur en bois', cost: 17000, reqLevel: 4, upkeep: 4, capacity: 60, slots: 6, regen: 80, perk: 'Deux fois plus de vers' },
    ],
  },
  goosehouse: {
    type: 'goosehouse',
    name: 'Abri à oies',
    description: 'La maison des oies : elles y dorment à l’abri du renard, sans se mêler aux poules. Il en faut un avant d’acheter des oies ; sa capacité limite leur nombre.',
    w: 4,
    d: 3,
    access: 'front',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🪿',
    strictLevel: true,
    levels: [
      { name: 'Abri à oies', cost: 15000, reqLevel: 10, upkeep: 40, capacity: 8, comfort: 0.8, dirtFactor: 0.8, perk: 'Loge en bois basse et paillée : 8 oies' },
      { name: 'Grande loge à oies', cost: 56000, reqLevel: 10, upkeep: 80, capacity: 16, comfort: 0.95, dirtFactor: 0.7, w: 5, d: 3, perk: 'Deux fois plus de place, abreuvoir de bac : 16 oies' },
      { name: 'Maison des oies', cost: 125000, reqLevel: 10, upkeep: 140, capacity: 30, comfort: 1, dirtFactor: 0.55, w: 6, perk: 'Grande maison de pierre et de bois, petite mare : 30 oies' },
    ],
  },
  incubator: {
    type: 'incubator',
    name: 'Couveuse',
    description: 'Faite pour la poussinière : elle s’installe sur un de ses emplacements et ne se pose nulle part ailleurs. Elle garde les œufs fécondés au chaud et les retourne ; au bout de 15 jours, les poussins éclosent directement à la poussinière et deviennent pondeuses à 30 jours.',
    // aucune case au sol : elle occupe un emplacement de la poussinière
    w: 0,
    d: 0,
    access: 'none',
    unique: false,
    buildable: true,
    movable: false,
    icon: '🐣',
    levels: [
      { name: 'Petite couveuse', cost: 9000, reqLevel: 2, upkeep: 15, capacity: 12, quality: 0 },
      { name: 'Couveuse automatique', cost: 36000, reqLevel: 4, upkeep: 30, capacity: 30, quality: 0.08, perk: 'Retournement automatique : plus d’éclosions' },
      { name: 'Incubateur professionnel', cost: 91000, reqLevel: 6, upkeep: 60, capacity: 72, quality: 0.15, perk: 'Hygrométrie régulée : éclosions quasi certaines' },
    ],
  },
  gooseincubator: {
    type: 'gooseincubator',
    name: 'Couveuse à oies',
    description: 'Un grand coffre paillé sous châssis vitré, chauffé par une lampe : les œufs d’oie fécondés y éclosent en 15 jours. L’oison sort tout seul par sa petite rampe et rejoint aussitôt les oies, sans passer par la poussinière. Il faut un jars pour féconder les œufs.',
    w: 3,
    d: 2,
    access: 'none',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🪿',
    strictLevel: true,
    levels: [
      { name: 'Couveuse à oies', cost: 20000, reqLevel: 10, upkeep: 30, capacity: 6, quality: 0.04, perk: 'Six gros œufs bien au chaud' },
      { name: 'Grande couveuse à oies', cost: 77000, reqLevel: 10, upkeep: 60, capacity: 12, quality: 0.1, w: 4, d: 2, perk: 'Deux lampes et de la paille fraîche : 12 œufs, plus d’éclosions' },
      { name: 'Couvoir des oies', cost: 170000, reqLevel: 10, upkeep: 110, capacity: 24, quality: 0.16, w: 4, d: 3, perk: 'Poêle et hygrométrie réglés : 24 œufs, éclosions quasi certaines' },
    ],
  },
  nursery: {
    type: 'nursery',
    name: 'Poussinière',
    description: 'Le coin des poussins : un bâtiment chauffé, un parc grillagé et des emplacements pour les couveuses (un par niveau). Ils éclosent sur place et grandissent à part, loin des poules et des prédateurs. Grain et eau sont pris dans la réserve. Quand ils vont bientôt pondre, ils sortent seuls rejoindre le troupeau.',
    w: 7,
    d: 6,
    access: 'front',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🐤',
    levels: [
      { name: 'Poussinière', cost: 15000, reqLevel: 3, upkeep: 25, capacity: 24, comfort: 1, growth: 1.1, perk: 'Un emplacement de couveuse, parc grillagé pour 24 poussins, croissance +10 %' },
      { name: 'Grande poussinière', cost: 70000, reqLevel: 6, upkeep: 60, capacity: 60, comfort: 1, growth: 1.25, w: 9, perk: 'Deux emplacements de couveuse, parc plus large pour 60 poussins, croissance +25 %' },
    ],
  },
  // ------------------------------------------------------------ Déco & biomes ----
  fountain: {
    type: 'fountain',
    name: 'Fontaine prestigieuse',
    description: 'Une grande fontaine de pierre à trois vasques, l’eau chante en tombant de l’une à l’autre. Les poules viennent y boire une eau courante gratuite (elle ne se vide jamais), se sentent bien autour, et la ferme y gagne du prestige : la réputation monte chaque jour.',
    w: 3,
    d: 3,
    access: 'around',
    unique: false,
    buildable: true,
    movable: true,
    icon: '⛲',
    levels: [{ name: 'Fontaine prestigieuse', cost: 1000000, reqLevel: 5, upkeep: 150, capacity: 400, slots: 8, wellbeing: 10, perk: 'Eau courante gratuite (8 places), +10 de bien-être sur la parcelle, +0,6 de réputation par jour' }],
  },
  flowerbed: {
    type: 'flowerbed',
    name: 'Massif de fleurs',
    description: 'Un bac de bois débordant de fleurs. Les poules de la parcelle sont plus sereines (jusqu’à trois massifs se cumulent).',
    w: 2,
    d: 1,
    access: 'none',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🌷',
    levels: [{ name: 'Massif de fleurs', cost: 8000, reqLevel: 2, upkeep: 0, capacity: 0, wellbeing: 3 }],
  },
  scarecrow: {
    type: 'scarecrow',
    name: 'Épouvantail',
    description: 'Chapeau de paille, chemise à carreaux et bras en croix : les buses n’osent pas piquer sur les poules qui picorent autour de lui.',
    w: 1,
    d: 1,
    access: 'none',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🧑‍🌾',
    levels: [{ name: 'Épouvantail', cost: 12000, reqLevel: 3, upkeep: 0, capacity: 0, perk: 'Aucune buse ne peut attraper une poule à moins de 6 cases' }],
  },
  forest: {
    type: 'forest',
    name: 'Petit bois',
    description: 'Un biome de sous-bois sur 4 × 4 cases : quatre grands arbres, fougères, champignons et une souche. Les poules s’y promènent entre les troncs : beaucoup d’ombre (moins de soif, surtout l’été), un vrai refuge contre les buses, et un calme qui apaise toute la parcelle.',
    w: 4,
    d: 4,
    access: 'none',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🌳',
    levels: [{ name: 'Petit bois', cost: 300000, reqLevel: 5, upkeep: 0, capacity: 0, wellbeing: 4, perk: 'Ombre de quatre arbres, abri contre les buses, +4 de bien-être sur la parcelle' }],
  },
  meadow: {
    type: 'meadow',
    name: 'Prairie aux insectes',
    description: 'Un biome de prairie sauvage sur 4 × 4 cases : herbes hautes très denses, fleurs des champs, papillons et sauterelles. Les poules y entrent chasser les insectes, comme au compost mais en bien plus grand : plus de protéines, une ponte plus forte et moins de grain consommé.',
    w: 4,
    d: 4,
    access: 'around',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🦗',
    levels: [{ name: 'Prairie aux insectes', cost: 200000, reqLevel: 4, upkeep: 0, capacity: 90, slots: 8, regen: 140, perk: 'Insectes à volonté pour 8 poules à la fois, qui se renouvellent vite' }],
  },
  garden: {
    type: 'garden',
    name: 'Jardin fleuri',
    description: 'Un biome très fleuri sur 4 × 4 cases : massifs de toutes les couleurs, une ruche et ses abeilles, des papillons. Les poules s’y promènent, très apaisées, et la ferme fleurie fait parler d’elle : la réputation monte chaque jour.',
    w: 4,
    d: 4,
    access: 'none',
    unique: false,
    buildable: true,
    movable: true,
    icon: '🌼',
    levels: [{ name: 'Jardin fleuri', cost: 150000, reqLevel: 4, upkeep: 0, capacity: 0, wellbeing: 8, perk: '+8 de bien-être sur la parcelle, +0,4 de réputation par jour' }],
  },
  petshop: {
    type: 'petshop',
    name: 'Vente de poules pondeuses',
    description: 'La boutique où vous vendez vos poules et vos oies en trop, à droite du parking. Chacune a son grand parc en herbe ; les gens du village viennent avec leur carton et en emportent quelques-unes. Il lui faut un vendeur pour ouvrir.',
    // à sa place fixe, le long du trottoir : aucune case de la ferme
    w: 0,
    d: 0,
    access: 'none',
    unique: true,
    buildable: true,
    movable: false,
    strictLevel: true,
    icon: '🐔',
    levels: [
      { name: 'Petite vente de poules', cost: 100000, reqLevel: 15, upkeep: 40, capacity: 12, flow: 1.2, perk: 'Une petite grange de bois, un parc à poules et un parc à oies : 12 volailles' },
      { name: 'Vente de poules pondeuses', cost: 300000, reqLevel: 15, upkeep: 80, capacity: 30, flow: 2.1, perk: 'Pignon peint en rouge, grenier à foin, parcs plus grands : 30 volailles, davantage de clients' },
      { name: 'Belle vente de poules', cost: 800000, reqLevel: 15, upkeep: 150, capacity: 60, flow: 3.3, perk: 'Grange toute rouge, deux comptoirs : 60 volailles' },
      { name: 'Grande vente de poules', cost: 2000000, reqLevel: 15, upkeep: 280, capacity: 120, flow: 5.1, perk: 'Lanternon et girouette, des parcs très longs : 120 volailles' },
      { name: 'Maison des poules pondeuses', cost: 5000000, reqLevel: 15, upkeep: 500, capacity: 250, flow: 7.5, perk: 'La référence de la région, trois comptoirs : 250 volailles' },
    ],
  },
  stand: {
    type: 'stand',
    name: 'Étal de vente',
    description: 'Les clients du village s’y arrêtent de 8 h à 20 h et achètent au prix que vous fixez.',
    w: 2,
    d: 1,
    access: 'none',
    unique: true,
    buildable: false,
    movable: false,
    icon: '🧺',
    levels: [
      { name: 'Étal en bois', cost: 0, reqLevel: 1, upkeep: 10, capacity: 0, flow: 1.5, qtyMult: 1 },
      { name: 'Étal couvert', cost: 9000, reqLevel: 2, upkeep: 18, capacity: 0, flow: 2, qtyMult: 1.1, perk: 'Un vrai toit à deux pans et un store et plus de place pour les œufs' },
      { name: 'Échoppe en bois', cost: 24000, reqLevel: 3, upkeep: 32, capacity: 0, flow: 2.6, qtyMult: 1.25, perk: 'Fermée sur trois côtés, avec étagères : vente en boîtes, paniers plus gros' },
      { name: 'Grande échoppe', cost: 60000, reqLevel: 5, upkeep: 60, capacity: 0, flow: 3.2, qtyMult: 1.4, counters: 2, perk: 'Deux guichets sous un large auvent : la file avance deux fois plus vite' },
      { name: 'Boutique de la ferme', cost: 130000, reqLevel: 7, upkeep: 100, capacity: 0, flow: 3.8, qtyMult: 1.55, counters: 2, perk: 'Porte vitrée, vitrines garnies et perron : une clientèle fidèle' },
      { name: 'Magasin de la ferme', cost: 335000, reqLevel: 9, upkeep: 180, capacity: 0, flow: 4.6, qtyMult: 1.8, counters: 3, perk: 'Un vrai magasin à votre nom : long comptoir, trois guichets, vitrines et terrasse' },
    ],
  },
};

/**
 * Emprise d'un bâtiment à un niveau donné (cases selon x et z). Pivoté d'un quart ou de trois
 * quarts de tour (rot = 1 ou 3), il échange largeur et profondeur.
 */
export function sizeOf(type: BuildingType, level = 1, rot = 0): { w: number; d: number } {
  const def = BUILDINGS[type];
  const L = def.levels[level - 1];
  const w = L?.w ?? def.w;
  const d = L?.d ?? def.d;
  return rot % 2 ? { w: d, d: w } : { w, d };
}

/**
 * Nids d'un pondoir, dans son repère (façade vers +z) : une rangée de `n` compartiments, de x0 à x1, à la
 * profondeur z. On y entre par la façade seulement : le dos peut se coller à un mur.
 */
export function nestPlan(level = 1) {
  const { w, d } = sizeOf('nest', level);
  const n = [3, 4, 6][Math.min(level, 3) - 1];
  // (au bout du grand pondoir, la tablette où arrivent les œufs)
  const x0 = 0.1;
  const x1 = level >= 3 ? w - 0.36 : w - 0.1;
  return { n, w, d, x0, x1, z: 0.5, x: (i: number) => x0 + ((i + 0.5) * (x1 - x0)) / n };
}

export const BUILD_ORDER: BuildingType[] = ['coop', 'goosehouse', 'nest', 'feeder', 'drinker', 'pond', 'tree', 'dustbath', 'compost', 'nursery', 'incubator', 'gooseincubator'];
/** Rubrique « Déco & biomes » : de quoi embellir la ferme, chaque élément avec un vrai effet. */
export const DECO_ORDER: BuildingType[] = ['flowerbed', 'scarecrow', 'garden', 'meadow', 'forest', 'fountain'];

/** Biomes : on marche dedans (les poules y entrent), seuls quelques éléments sont pleins (le motif ne change pas quand on les tourne). */
export const isBiome = (type: BuildingType) => type === 'forest' || type === 'meadow' || type === 'garden';
/** Troncs du petit bois (cases de son emprise de 4 × 4) : le motif reste le même une fois tourné. */
export const FOREST_TRUNKS: Array<[number, number]> = [
  [0, 1],
  [2, 0],
  [3, 2],
  [1, 3],
];
/**
 * Case (i, j) de l'emprise réellement bâtie ? Toutes pour un bâtiment ; dans un biome, on circule :
 * seuls les troncs du petit bois sont pleins.
 */
export function solidCell(type: BuildingType, i: number, j: number) {
  if (type === 'forest') return FOREST_TRUNKS.some(([a, b]) => a === i && b === j);
  // jardin fleuri : le grand massif rond du milieu (et sa ruche) occupe les quatre cases centrales
  if (type === 'garden') return (i === 1 || i === 2) && (j === 1 || j === 2);
  return !isBiome(type);
}

/**
 * Hôtel de ville (décor, à l'ouest de la grille), où logent les salariés : ligne de sa façade, et
 * point devant sa porte par lequel ils arrivent et repartent.
 */
export const HALL_FRONT = 25.2;
export const HALL_DOOR: [number, number] = [-11, 25.72];
/** La cour pavée : de l'allée qui descend au trottoir (x = HALL_ALLEY) jusqu'au bout de l'hôtel de ville. */
export const HALL_ALLEY = -6;
export const HALL_COURT = { x0: HALL_DOOR[0] - 5.3, x1: HALL_DOOR[0] + 5.3, z0: 20.6, z1: 28.8 };
/** Ce que le bâtiment occupe au sol (perron compris) : personne ne passe au travers. */
export const HALL_BODY = { x0: HALL_DOOR[0] - 4.7, x1: HALL_DOOR[0] + 4.7, z0: 20.7, z1: 25.75 };
export const HALL_STEPS = { x0: HALL_DOOR[0] - 1.45, x1: HALL_DOOR[0] + 1.45, z0: 25.2, z1: 27.3 };

/** Position fixe de l'étal (hors parcelles, sur la place pavée qui donne sur le trottoir). */
export const STAND_POS = { x: 17.2, z: 31.8 };
/** La vente de poules pondeuses (l'animalerie) : son coin nord-ouest, juste à droite du parking. */
export const PET_POS = { x: 42.7, z: 30.45 };
/** L'emplacement à construire, tant qu'elle n'existe pas (on clique dessus). */
export const PET_PLOT = { x0: 42.6, x1: 55.7, z0: 30.3, z1: 37.3 };

/** Par où les volailles quittent leur parc pour rejoindre le camion : un portillon dans la clôture du fond. */
export function penGate(level: number, goose: boolean): [number, number] {
  const L = petLayout(level);
  const pen = goose ? L.geese : L.hens;
  return [penHatch(level, goose).door, PET_POS.z + pen.z0];
}

/** La première trappe possible : à l'ouest, ce n'est plus la parcelle du camion. */
export const FIRST_HATCH_X = 60.5;
/**
 * La trappe d'un parc vers la parcelle du camion. Dès que le parc longe cette parcelle, sa porte donne tout
 * droit dessus, d'un grillage à l'autre (door = hatch, une par case de clôture). Sinon, un couloir grillagé
 * prolonge le parc jusqu'à la première case de la parcelle : les volailles ne sortent jamais à découvert.
 */
export function penHatch(level: number, goose: boolean) {
  const L = petLayout(level);
  const x1 = PET_POS.x + (goose ? L.geese : L.hens).x1;
  const cell = Math.floor(Math.min(x1 - 0.7, 78.5));
  if (cell + 0.5 >= FIRST_HATCH_X) return { door: cell + 0.5, hatch: cell + 0.5, w: 0.92, direct: true };
  return { door: x1 - 0.47, hatch: FIRST_HATCH_X, w: 0.84, direct: false };
}
/** Le couloir grillagé des premiers niveaux, entre les parcs et la clôture de la ferme (absent ensuite). */
export function petLane(level: number) {
  const list = [penHatch(level, false), penHatch(level, true)].filter((h) => !h.direct);
  if (!list.length) return null;
  return { x0: Math.min(...list.map((h) => h.door - h.w / 2)) - 0.04, x1: FIRST_HATCH_X + 0.46 };
}

/**
 * Plan de la vente de poules (coordonnées locales depuis PET_POS, façade vers le trottoir) : la boutique et
 * son dallage à l'ouest, puis les parcs en herbe, de plus en plus longs : poules d'abord, oies ensuite.
 */
export function petLayout(level = 1) {
  const i = Math.max(0, Math.min(4, level - 1));
  const w = [13, 19, 25, 31, 38][i];
  // (la grange gagne deux cases du premier au dernier niveau, pas plus ; ce sont les parcs qui s'allongent)
  const bw = [5.5, 6, 6.5, 7, 7.5][i];
  const x0 = bw + 0.9;
  // la limite entre les deux parcs : chacun garde devant la parcelle D3 la place de sa trappe
  const split = [10.76, 15.06, 19.53, 23.83, 28.96][i];
  return {
    w,
    bw,
    /** Milieu des comptoirs (monde), où s'arrêtent les clients, écart entre comptoirs. */
    cx: PET_POS.x + 0.3 + bw / 2,
    stopZ: PET_POS.z + 4.55,
    gap: 1.15,
    counters: level >= 5 ? 3 : level >= 3 ? 2 : 1,
    // (au fond, l'espace laissé contre la clôture de la ferme : un jars y passe sans toucher le grillage)
    hens: { x0, x1: split, z0: 0.55, z1: 6.2 },
    geese: { x0: split + 0.3, x1: w - 0.1, z0: 0.55, z1: 6.2 },
    center: { x: PET_POS.x + w / 2, z: PET_POS.z + 3.2 },
  };
}

/** Où se passe la vente, selon le niveau de l'étal (coordonnées du monde). */
export interface StandLayout {
  /** Milieu des guichets, ligne où s'arrêtent les clients, écart entre guichets. */
  cx: number;
  stopZ: number;
  gap: number;
  /** Boutique et magasin : un long comptoir devant la façade, les vendeurs derrière (rangée sellerZ). */
  shop: boolean;
  sellerZ: number;
  /** Le bâtiment (pour la caméra et le halo de sélection) et sa hauteur (étiquette). */
  center: { x: number; z: number };
  w: number;
  d: number;
  height: number;
  /** Ce qu'on ne traverse pas : murs et comptoirs, [x0, x1, z0, z1]. */
  solids: Array<[number, number, number, number]>;
  /** Vitrine de l'œuf d'or. */
  gold: [number, number, number];
}
/** Étals sans vendeurs au comptoir : un seul bloc, du sol au toit, centré sur x = 18,2. */
const openStand = (w: number, front: number, gap: number, height: number): StandLayout => ({
  cx: 18.2,
  stopZ: front + 0.48,
  gap,
  shop: false,
  sellerZ: front - 0.4,
  center: { x: 18.2, z: (31.7 + front) / 2 },
  w,
  d: front - 31.7,
  height,
  solids: [[18.2 - w / 2 - 0.1, 18.2 + w / 2 + 0.1, 31.6, front + 0.1]],
  gold: [18.2 - w / 2 - 0.42, 0, front - 0.1],
});
const STAND_LAYOUTS: StandLayout[] = [
  openStand(2.4, 32.6, 0.62, 2.1),
  openStand(2.8, 32.75, 0.62, 2.4),
  openStand(3.2, 33, 0.62, 2.6),
  openStand(4.4, 33.35, 1.2, 2.9),
  { cx: 18.6, stopZ: 34.98, gap: 1.1, shop: true, sellerZ: 34.03, center: { x: 18.9, z: 33.1 }, w: 6.2, d: 3.6, height: 3.2, solids: [[15.8, 22, 31.4, 33.65], [16.8, 20.4, 34.22, 34.72]], gold: [16.42, 0.07, 34.45] },
  { cx: 20, stopZ: 35.35, gap: 1.1, shop: true, sellerZ: 34.4, center: { x: 20, z: 33.4 }, w: 8.6, d: 4.2, height: 3.6, solids: [[15.8, 24.2, 31.4, 34.05], [17.5, 22.5, 34.6, 35.1]], gold: [23.8, 0.09, 34.7] },
];
export const standLayout = (level = 1): StandLayout => STAND_LAYOUTS[Math.max(1, Math.min(STAND_LAYOUTS.length, level)) - 1];
