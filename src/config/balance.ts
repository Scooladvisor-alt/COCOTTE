// ============================================================================
//  ÉQUILIBRAGE CENTRALISÉ
//  Toutes les valeurs économiques et de simulation sont ici. Les montants sont
//  exprimés en CENTIMES (entiers) pour éviter toute dérive d'arrondi.
// ============================================================================

import type { EggType, Grade } from '../sim/types';

// ---------------------------------------------------------------- Temps ----
export const TIME = {
  /** Durée d'une journée de jeu en secondes simulées (vitesse x1 = temps réel) : 4 minutes. */
  DAY: 240,
  /** Pas fixe de simulation (secondes simulées). Indépendant du nombre d'images. */
  STEP: 0.1,
  /** Pas plus grossier utilisé pour la progression hors-ligne. */
  OFFLINE_STEP: 0.25,
  /** Plafond de la progression hors ligne, en jours de jeu. */
  OFFLINE_MAX_DAYS: 2,
  /** Heure de début de partie. */
  START_HOUR: 7,
  NIGHT_START: 21,
  NIGHT_END: 5.5,
  SHOP_OPEN: 8,
  SHOP_CLOSE: 20,
  CONTRACT_HOUR: 17,
  /** « Passer la nuit » : possible à partir de cette heure… */
  SKIP_FROM: 20,
  /** …jusqu'au réveil de la ferme, où l'on reprend. */
  WAKE_HOUR: 6.5,
  SPEEDS: [0, 1, 3, 10] as const,
};
/** Temps ×2 offert de temps en temps : trois minutes à vitesse double, à utiliser en une ou plusieurs fois (secondes réelles de jeu). */
export const BOOST = {
  speed: 2,
  seconds: 180,
  /** Le premier arrive vite, juste après la prise en main. */
  firstWait: 120,
  /** Attente avant le suivant. */
  wait: [480, 720] as [number, number],
};
/** Le temps ×3, contre une publicité regardée jusqu'au bout : cinq minutes (dix au plus en réserve). */
export const TURBO = { speed: 3, seconds: 300, max: 600 };
export const HOUR = TIME.DAY / 24;
/** Secondes de jour (hors nuit) par journée — base du rythme de ponte. */
export const DAYTIME_SECONDS = (TIME.NIGHT_START - TIME.NIGHT_END) * HOUR;

// ---------------------------------------------------------------- Monde ----
export const WORLD = {
  /** Côté d'une parcelle (cases). Des parcelles de 20 × 20 : de vrais prés. */
  PARCEL: 20,
  COLS: 4,
  ROWS: 3,
  /**
   * Bord nord de la grille (z). La grille s'étend de Z0 à Z0 + ROWS × PARCEL (= 30, la route au
   * sud) : la ferme grandit vers le nord et l'est, la maison et le village restent à leur place.
   */
  Z0: -30,
  START_PARCEL: '0,2',
  /**
   * Axe de la route (z) devant les parcelles. Entre la clôture (z = 30) et la route : la grande
   * place pavée de l'étal et du magasin (7 m de profondeur), puis le trottoir où marchent les passants.
   */
  ROAD_Z: 40.3,
  /** Demi-largeur de la chaussée (deux voies). */
  ROAD_HALF: 1.7,
  /** Axe du trottoir côté ferme (1,2 m de large). */
  WALK_Z: 37.9,
  /** La route traverse tout le paysage, d'un horizon à l'autre. */
  ROAD_MIN_X: -230,
  ROAD_MAX_X: 310,
};
export const GRID_W = WORLD.PARCEL * WORLD.COLS;
export const GRID_H = WORLD.PARCEL * WORLD.ROWS;
/** Première ligne (z) de la grille, et bord sud (z) juste après la dernière ligne. */
export const GRID_Z0 = WORLD.Z0;
export const GRID_Z1 = WORLD.Z0 + GRID_H;

// ------------------------------------------------------------- Départ ----
export const START = {
  /** 500 € : de quoi acheter ses premières poules des deux races de départ et s'équiper. */
  money: 50000,
  grain: 20,
  reputation: 30,
};

// ------------------------------------------------------------ Besoins ----
/** Coqs rivaux : un combat quand un nouveau coq rencontre les autres, puis rarement. */
export const ROOSTER_FIGHTS = {
  /** Combats spontanés par jour et par paire de coqs adultes (déjà présentés). */
  perPairPerDay: 0.18,
  /** Durée du face-à-face (s). */
  duration: [4, 7] as [number, number],
  /** Bien-être perdu par les deux coqs, santé perdue par le vaincu. */
  wellbeingLoss: 5,
  loserHealthLoss: 3,
};

export const NEEDS = {
  /** Perte de satiété par jour (x appétit de la race). */
  satietyPerDay: 75,
  hydrationPerDay: 85,
  /** Multiplicateur de consommation pendant le sommeil (une poule qui dort ne boit presque pas). */
  nightFactor: 0.2,
  /** Satiété gagnée par seconde à la mangeoire. */
  eatRate: 14,
  /** Hydratation gagnée par seconde à l'abreuvoir. */
  drinkRate: 22,
  /** Satiété apportée par une ration (125 : une poule mange un cinquième de grain en moins qu'avant). */
  pointsPerRation: 125,
  /** Hydratation apportée par un litre (125 : un cinquième d'eau en moins). */
  pointsPerLiter: 125,
  /** Picorage : satiété gagnée par seconde sur une herbe pleine (x aptitude de la race). */
  forageRate: 1.0,
  /** Points de satiété contenus dans une case d'herbe pleine. */
  grassPoints: 60,
  /**
   * Seuils de faim et de soif : une poule ne file à la mangeoire ou à l'abreuvoir qu'une fois
   * l'estomac à moitié vide ; le reste du temps, elle picore et gratte le sol en se baladant.
   */
  hungryAt: 38,
  thirstyAt: 36,
  urgentAt: 26,
  /** Elle quitte la mangeoire (ou l'abreuvoir) une fois rassasiée à ce niveau. */
  fullAt: 92,
};

export const GRASS = {
  /** Repousse : base + logistique (par jour). */
  regrowBase: 0.03,
  regrowLogistic: 0.35,
  start: 0.95,
  reseedCost: 1500,
  reseedBoost: 0.45,
};

// ------------------------------------------------------- Santé / bien-être ----
export const HEALTH = {
  /** Une poule robuste : elle récupère vite et n'encaisse de vraies pertes qu'en cas de manque réel. */
  regenPerDay: 12,
  starvingLoss: 14,
  thirstLoss: 18,
  /** En dessous de ce niveau de satiété ou d'hydratation, la poule s'affaiblit. */
  starvingAt: 6,
  dirtyLoss: 5,
  unhappyLoss: 3,
  sickLoss: 6,
  /**
   * Plancher de santé tant que la poule n'est ni malade ni affamée ni assoiffée : le stress ou un
   * poulailler un peu sale la fatiguent, mais ne la tuent jamais.
   */
  safeFloor: 35,
  sickChancePerDay: 0.008,
  /** Guérison spontanée par jour d'une poule malade bien tenue (×2 avec un soigneur). */
  recoverPerDay: 0.7,
  vetCost: 600,
  vetHeal: 45,
  /** En dessous : la poule est signalée comme fragile. */
  warnAt: 40,
};

export const WELLBEING = {
  base: 56,
  comfortWeight: 22,
  cleanWeight: 12,
  grassWeight: 10,
  crowdPenalty: 14,
  dustbathBonus: [0, 8, 14],
  soieBonus: 4,
  needPenalty: 16,
  approachPerDay: 40,
};

export const COOP_HYGIENE = {
  /** Perte de propreté par jour à pleine occupation. */
  dirtPerDay: 22,
  cleanBase: 100,
  cleanPerSlot: 15,
};

/**
 * Trappe automatique d'un abri (50 €) : elle s'ouvre seule au lever du jour et se referme la nuit
 * dès que toutes les occupantes dorment dedans, au plus tard à l'heure limite.
 */
export const AUTO_DOOR = { cost: 5000, openHour: 5.5, deadline: 23.5 };

// ---------------------------------------------------------------- Ponte ----
export const LAYING = {
  /** Durée de l'animation de ponte (s simulées). */
  layDuration: 3.2,
  /** Âge (jours) à partir duquel une poule est vieille : sa ponte décline doucement. */
  declineStart: 600,
  declineEnd: 800,
  declineFloor: 0.35,
  /** Montée en ponte des jeunes poules. */
  rampDays: 6,
  rampStart: 0.85,
  groundQualityPenalty: 0.22,
  /** Après cette heure, une poule garde son œuf pour le lendemain matin. */
  lastLayHour: 20.25,
  /**
   * Faute de place au pondoir, la poule patiente (file d'attente) ; elle ne se résout
   * à pondre par terre qu'au-delà de cette « urgence » (layProgress, plafonné à 1,5).
   */
  holdUntil: 1.4,
};

// ------------------------------------------------------------ Les œufs ----
export interface EggTypeDef {
  id: EggType;
  name: string;
  short: string;
  /** Au pluriel, dans une phrase : « 240 œufs roux ». */
  many: string;
  /** Prix de référence du marché (centimes). */
  ref: number;
  specialty: boolean;
  color: number;
}

export const EGG_TYPES: Record<EggType, EggTypeDef> = {
  roux: { id: 'roux', name: 'Œuf roux', short: 'Roux', many: 'œufs roux', ref: 120, specialty: false, color: 0xc98a55 },
  blanc: { id: 'blanc', name: 'Œuf blanc', short: 'Blanc', many: 'œufs blancs', ref: 110, specialty: false, color: 0xf6f1e7 },
  creme: { id: 'creme', name: 'Gros œuf crème', short: 'Crème', many: 'gros œufs crème', ref: 155, specialty: false, color: 0xeedbb4 },
  mini: { id: 'mini', name: 'Petit œuf de Soie', short: 'Mini', many: 'petits œufs de Soie', ref: 95, specialty: false, color: 0xf3e6cf },
  bleu: { id: 'bleu', name: 'Œuf bleu', short: 'Bleu', many: 'œufs bleus', ref: 280, specialty: true, color: 0x9fcad6 },
  chocolat: { id: 'chocolat', name: 'Œuf chocolat', short: 'Choco', many: 'œufs chocolat', ref: 330, specialty: true, color: 0x7b4a2d },
  // les oies (niveau 10) : un gros œuf blanc très recherché par les pâtissiers
  oie: { id: 'oie', name: 'Œuf d’oie', short: 'Oie', many: 'œufs d’oie', ref: 650, specialty: true, color: 0xf3f0e8 },
  // pondu par la poule aux œufs d'or ; il ne passe ni par le stockage ni par le marché (voir sim/eggs.ts)
  or: { id: 'or', name: 'Œuf d’or', short: 'Or', many: 'œufs d’or', ref: 15000, specialty: true, color: 0xf2c230 },
  // pondu par la poule légendaire ; le collectionneur l'achète dès qu'il est ramassé (voir sim/eggs.ts)
  phenix: { id: 'phenix', name: 'Œuf légendaire', short: 'Légendaire', many: 'œufs légendaires', ref: 200000, specialty: true, color: 0xf4569a },
};
export const EGG_ORDER: EggType[] = ['roux', 'blanc', 'creme', 'mini', 'bleu', 'chocolat', 'oie'];

export const GRADES: Record<Grade, { name: string; mult: number; min: number }> = {
  extra: { name: 'Extra', mult: 1.15, min: 0.8 },
  A: { name: 'Catégorie A', mult: 1.0, min: 0.55 },
  B: { name: 'Catégorie B', mult: 0.8, min: 0 },
};
export const GRADE_RANK: Record<Grade, number> = { B: 0, A: 1, extra: 2 };

export function gradeOf(quality: number): Grade {
  if (quality >= GRADES.extra.min) return 'extra';
  if (quality >= GRADES.A.min) return 'A';
  return 'B';
}

export const FRESHNESS = {
  /** Perte de fraîcheur par jour en stockage de base. */
  decayPerDay: 9,
  /** Perte pour les œufs restés au pondoir / au sol. */
  nestDecayPerDay: 14,
  groundDecayPerDay: 30,
  /** Un œuf pondu au sol et non ramassé pourrit au bout d'un jour : invendable, perte sèche. */
  groundRotDays: 1,
  /** À partir de cet âge (jours), l'œuf au sol noircit et un écriteau prévient. */
  groundWarnDays: 0.6,
};
export function freshnessFactor(f: number): number {
  return 0.7 + 0.3 * Math.max(0, Math.min(100, f)) / 100;
}

// ---------------------------------------------------------- Le marché ----
export const MARKET = {
  /** Écart-type (log) du consentement à payer des clients. */
  wtpSigma: 0.22,
  gourmetShare: 0.35,
  gourmetSpecialtyBonus: 1.25,
  wantChoices: [2, 4, 6, 6, 6, 6, 10, 12, 12],
  walkSpeed: 2.1,
  /** File d'attente à l'étal : au-delà de maxQueue personnes qui attendent, les passants ne s'arrêtent pas. */
  maxQueue: 5,
  /** Patience d'un client dans la file (secondes simulées ; une heure de jeu = 7,5 s). */
  patience: [6, 13] as [number, number],
  /** Le vendeur sert plus vite (durée de service multipliée). */
  sellerServe: 0.7,
  /** Distance (le long de la route) à laquelle apparaissent les clients. */
  spawnDistance: 17,
  shopTime: 2.4,
  trendMin: 0.85,
  trendMax: 1.15,
  /** Tendance du marché : marche aléatoire lissée (élan), elle dérive lentement au lieu de sauter. */
  trendStep: 0.012,
  trendMomentum: 0.72,
  trendReversion: 0.06,
  grainMin: 0.88,
  grainMax: 1.14,
  /** Prix de gros de la coopérative (fraction du prix de référence). */
  wholesaleFactor: 0.55,
  palletFactor: 0.78,
  palletSize: 180,
  palletsPerDay: 3,
  repFlow(rep: number) {
    return 0.6 + 0.8 * rep / 100;
  },
  repWtp(rep: number) {
    return 0.95 + 0.15 * rep / 100;
  },
};

export const REPUTATION = {
  sale: 0.3,
  tooExpensive: -0.04,
  outOfStock: -0.02,
  /** Client reparti lassé d'attendre (ou qui a renoncé devant une file trop longue). */
  leftQueue: -0.05,
  /** En dessous de ce seuil, le bouche-à-oreille remonte doucement la réputation. */
  floor: 25,
  floorRecoveryPerDay: 1.5,
  orderDone: 3,
  orderFailed: -4,
  /** Annuler une commande acceptée (le client est prévenu à temps) ; résilier un contrat. */
  orderCancelled: -1.5,
  /** Vieille poule confiée à une association ou à un particulier. */
  rehomed: 1.2,
  contractCancelled: -2.5,
  contractDay: 0.4,
  contractMiss: -2,
  soiePerDay: 0.12,
};

// ------------------------------------------------- Commandes & contrats ----
/** Lots de poules : plus le lot est gros, moins chaque poule coûte. Livrés en camion. */
export const HEN_PACKS = [
  { count: 6, discount: 0.08 },
  { count: 12, discount: 0.15 },
  { count: 24, discount: 0.22 },
];
/**
 * Camion du couvoir (secondes simulées, mètres). Il se gare le long du trottoir, à l'ouest du passage
 * piéton : `stopX` pour le dernier du convoi, les autres devant lui tous les `spacing`. Son tuyau se
 * déploie (`deploy`), aspire une poule toutes les `henGap` s, la propulse jusqu'au bout (`fly`) d'où elle
 * atterrit dans l'herbe (`drop`), puis se replie (`fold`).
 */
export const DELIVERY = {
  delay: 16,
  drive: 8,
  deploy: 5,
  henGap: 0.45,
  fly: 2.5,
  drop: 0.45,
  fold: 3.8,
  /** Retard toléré : le camion pris dans la circulation ne sort son tuyau qu'une fois garé. */
  maxLate: 90,
  stopX: 12.8,
  spacing: 7.8,
  len: 6.6,
  /** Le pied du tuyau sur le camion : tant de mètres derrière son milieu. */
  turret: 2.35,
  /** Portée du tuyau, du camion au point de chute. */
  reach: 14,
  convoyGap: 1.6,
  joinMargin: 4,
  slots: 3,
};

/**
 * L'équarrissage : une volaille morte reste sur place jusqu'à ce que l'équarrisseur l'emporte. Son déplacement se
 * paie (grouper les corps coûte moins cher), mais un corps laissé trop longtemps répand des bactéries autour de lui.
 */
export const KNACKER = {
  /** Le déplacement du camion, puis chaque corps emporté (centimes). */
  travel: 1500,
  perBird: 100,
  /** Un corps ne présente aucun risque avant tant d'heures. */
  freshHours: 12,
  /** Ensuite : portée des bactéries (m), chance par heure de tomber malade juste à côté, et jusqu'où elle grimpe. */
  reach: 7,
  sickPerHour: 0.03,
  worstDays: 2,
  worst: 3,
  /** Heures de passage (appelé la nuit, il vient le lendemain matin). */
  open: 7,
  close: 19.5,
  /** De l'appel à l'arrivée, puis le retard toléré dans la circulation (s). */
  delay: 18,
  maxLate: 90,
  stopX: 12.8,
  len: 5,
  /** L'équarrisseur à pied : son pas (m/s), le temps de ramasser, de charger ou de prendre sa caisse (s). */
  speed: 1.9,
  pick: 1.3,
  load: 1.6,
  /** Il ramasse d'un coup tout ce qui est à sa portée (m), et sa caisse contient tant de volailles. */
  arm: 1.5,
  crate: 20,
};

/** La vieillesse : très tard, une poule finit par s'éteindre (ni la légendaire, ni la poule aux œufs d'or). */
export const OLD_AGE = {
  /** Âge (jours) à partir duquel elle peut mourir de vieillesse, et celui où le risque ne monte plus. */
  from: 1000,
  full: 1400,
  /** Risque par jour, à ces deux âges. */
  min: 0.002,
  max: 0.015,
  /** Une partie d'avant l'équarrissage : ses vieilles poules ont encore quelques jours devant elles. */
  graceDays: 10,
};

/** La vente de poules pondeuses : les volailles au détail (en interne : l'animalerie, petshop). */
export const PETSHOP = {
  /** Prix conseillé : environ la moitié du prix d'achat. */
  priceShare: 0.5,
  /** Le joueur fixe son prix entre ces deux parts du prix d'achat. */
  priceMin: 0.2,
  priceMax: 1.5,
  /** Les clients acceptent en moyenne ce prix (part du prix d'achat), plus ou moins selon chacun. */
  wtpShare: 0.66,
  wtpSigma: 0.24,
  /** Combien de volailles un client emporte dans son carton. */
  wantChoices: [1, 1, 2, 2, 2, 3, 3, 4, 6],
  /** Part des clients qui viennent plutôt pour une oie. */
  gooseShare: 0.25,
  serveTime: 1.2,
  servePerBird: 0.45,
  maxQueue: 3,
  patience: [8, 16] as [number, number],
  /** Part des clients venus pour un coq ou un jars (ils n'en prennent qu'un ou deux). */
  maleShare: 0.35,
  /** Le vendeur, sans qui la boutique ne vend rien : son salaire, et ce qu'il remet en vente à chaque heure. */
  sellerWage: 1500,
  sellerPerHour: 8,
  /** L'option à acheter : il met en vente la race choisie, accepte les commandes et appelle les camions. */
  autoPrice: 500000,
  /** Il ne fait pas venir un camion pour moins que ça. */
  autoMinLot: 2,
  /** Poules et oies qu'il laisse toujours à la ferme, par défaut. */
  keepDefault: 30,
  keepGeese: 4,
  /** Une volaille achetée est pour la ferme : même quand on vend sa race, le vendeur n'y touche pas avant tant de jours. */
  boughtDays: 10,
  /** Il ne met jamais en vente une reproductrice de cette valeur (étoiles) ou plus. */
  rareStars: 4,
};

/** Options payantes d'un commis de ferme : un droit de plus, une fois pour toutes. */
export const WORKER_SKILLS = {
  roosters: { name: 'Vendre les coqs en trop', price: 100000, desc: 'Il vend de lui-même les coqs et les jars les moins bons, et garde toujours le meilleur de chaque.' },
  sick: { name: 'Remplacer les malades', price: 300000, desc: 'Il vend les poules et les oies malades, et en rachète une de la même race quand c’est possible.' },
} as const;

/** Les commandes de revendeurs et d'associations, et le grand camion qui vient les chercher. */
export const BIRD_ORDERS = {
  reqLevel: 15,
  maxOffers: 3,
  maxActive: 3,
  offerDays: 3,
  daysMin: 3,
  daysMax: 6,
  henQty: [12, 20, 30, 40, 60, 80, 120],
  gooseQty: [4, 6, 8, 12, 16],
  /** Commandes de coqs et de jars, fréquentes : c'est le moyen de se débarrasser des mâles en trop. */
  maleShare: 0.8,
  maleQty: [3, 5, 8, 12, 20, 30, 50],
  jarsShare: 0.3,
  /** Coqs noirs : par petits lots, au prix qu'ils valent vraiment. */
  blackShare: 0.6,
  blackQty: [2, 3, 5],
  gooseShare: 0.25,
  /** Part des commandes de poules qui demandent une race précise (un peu mieux payées). */
  breedShare: 0.35,
  breedBonus: 1.12,
  /** Prix payé par volaille (part du prix d'achat) : du gros, donc un peu moins qu'au détail. */
  priceMin: 0.42,
  priceMax: 0.6,
  xp: 25,
  repDone: 2,
  repLate: 4,
  /** Le camion arrive tant de secondes après l'appel. */
  delay: 42,
  /** Les commis et les volailles se préparent tant de secondes avant l'arrivée du camion. */
  prep: 40,
  /** Le camion n'arrive qu'aux heures où les commis peuvent finir le chargement. */
  earliestHour: 7,
  marginHours: 3,
  morningHour: 8,
  /** Durée visée du chargement (secondes), bornée pour chaque volaille. */
  loadSeconds: 30,
  gapMin: 0.3,
  gapMax: 0.85,
  helpers: 2,
  /** Une volaille monte quand elle est assez près du portail ; une retardataire finit par être portée. */
  maxWait: 80,
  closeUp: 2,
  /** Le temps que le camion sorte de la parcelle à reculons : personne ne reprend sa place avant (secondes). */
  backOut: 8,
  /**
   * La parcelle du bas à droite : le chemin de terre y arrive, et il faut la posséder pour vendre ses
   * volailles. Le camion quitte la route en x = stopX, suit la branche de terre, passe le grand portail
   * et s'arrête dans la parcelle, sur la ligne z = yardZ, le nez à l'ouest : son hayon (x = rearX) regarde
   * le portail, et les volailles attendent entre les deux.
   */
  parcel: '3,2',
  parcelName: 'D3',
  stopX: 96,
  yardZ: 25,
  rearX: 76.6,
  /** Demi-longueur du camion (de son milieu à l'arrière). */
  tail: 2.7,
  clients: [
    'Volailles du Val',
    'Basse-cour & Compagnie',
    'Association Poules Heureuses',
    'Les Amis du Poulailler',
    'Refuge La Plume',
    'Jardinerie Verdier',
    'Coopérative des Particuliers',
    'Comptoir Avicole Morel',
    'Mairie de Saint-Aubin',
    'École des Tilleuls',
  ],
};

/**
 * Le chemin du camion dans la parcelle du bout : la ligne où il se gare (du portail jusqu'à son nez) et
 * la cour où les volailles attendent devant la rampe. Jamais de bâtiment sur ces cases.
 */
export const TRUCK_BAY = { x0: 70, x1: 79, z0: 24, z1: 25 };
export const TRUCK_COURT = { x0: 77, x1: 79, z0: 22, z1: 29 };
/** Les cases de la parcelle juste derrière les trappes des parcs (selon le niveau de la boutique) : on n'y construit rien. */
export const TRUCK_HATCH_CELLS = [60, 61, 65, 66, 70, 72, 78];
export const inTruckBay = (x: number, z: number) => (x >= TRUCK_BAY.x0 && x <= TRUCK_BAY.x1 && z >= TRUCK_BAY.z0 && z <= TRUCK_BAY.z1) || (x >= TRUCK_COURT.x0 && x <= TRUCK_COURT.x1 && z >= TRUCK_COURT.z0 && z <= TRUCK_COURT.z1) || (z >= 28 && z <= 29 && TRUCK_HATCH_CELLS.includes(x));

export const ORDERS = {
  maxOffers: 3,
  maxActive: 3,
  /** Tailles possibles des petites et des grosses commandes (les moyennes vont de 36 à 96 œufs). */
  smallQty: [6, 10, 12, 18, 20, 24, 30],
  largeQty: [120, 144, 150, 180, 200],
  priceMin: 1.15,
  priceMax: 1.4,
  daysMin: 2,
  daysMax: 4,
  offerDays: 2,
  xp: 12,
  clients: [
    'Boulangerie Martin',
    'Crêperie du Port',
    'Restaurant Le Coq d’Or',
    'Pâtisserie Lemoine',
    'Cantine de l’école',
    'Auberge des Tilleuls',
    'Traiteur Dubois',
    'Café de la Place',
    'Biscuiterie Rolland',
    'Hôtel du Lac',
  ],
};

export const CONTRACTS = {
  maxOffers: 2,
  maxActive: [0, 0, 0, 0, 1, 1, 2, 2, 3, 3],
  priceMin: 0.98,
  priceMax: 1.12,
  daysMin: 6,
  daysMax: 12,
  offerDays: 3,
  missPenalty: 0.35,
  xpPerDay: 4,
  clients: [
    'Épicerie Duval',
    'Supérette du Bourg',
    'Marché Couvert',
    'Primeur Bonnet',
    'Coopérative Bio Vallée',
    'Grande Surface Hyper’Prix',
    'Collège Jean-Moulin',
  ],
};

// ---------------------------------------------------- Dépenses diverses ----
/** Enlever un arbre ou un buisson : ce que coûte le passage du bûcheron. */
export const CLEARING = { tree: 1000, bush: 500 };

export const COSTS = {
  landTaxPerParcel: 30,
  /** Taux d'agios journalier appliqué à un solde négatif. */
  overdraftRate: 0.03,
  demolishRefund: 0.4,
  /** Revente directe d'une volaille : un prix dérisoire, 4 à 5 fois moins que l'achat (avant âge et santé). */
  henResale: 0.25,
};

export interface GrainSack {
  id: string;
  name: string;
  rations: number;
  price: number;
  reqLevel: number;
}
export const GRAIN_SACKS: GrainSack[] = [
  { id: 'small', name: 'Petit sac', rations: 25, price: 600, reqLevel: 1 },
  { id: 'medium', name: 'Sac de 100', rations: 100, price: 2000, reqLevel: 2 },
  { id: 'bigbag', name: 'Big bag', rations: 500, price: 8500, reqLevel: 5 },
];
export function sackPrice(sack: GrainSack, grainIndex: number): number {
  return Math.round(sack.price * grainIndex);
}

/** Réserve à grain et cuve d'eau : capacités par niveau (agrandissables en boutique). */
export interface StoreLevel {
  name: string;
  capacity: number;
  cost: number;
  reqLevel: number;
}
export const GRAIN_BINS: StoreLevel[] = [
  { name: 'Coffre à grain', capacity: 250, cost: 0, reqLevel: 1 },
  { name: 'Silo de stockage', capacity: 800, cost: 6000, reqLevel: 3 },
  { name: 'Grand silo', capacity: 2500, cost: 25000, reqLevel: 6 },
];
export const WATER_TANKS: StoreLevel[] = [
  { name: 'Cuve de 300 L', capacity: 300, cost: 0, reqLevel: 1 },
  { name: 'Citerne de 1 000 L', capacity: 1000, cost: 4500, reqLevel: 2 },
  { name: 'Réservoir de 4 000 L', capacity: 4000, cost: 18000, reqLevel: 5 },
];

/** L'eau s'achète (peu chère) et se stocke dans la cuve ; tarif dégressif selon la quantité. */
export const WATER = {
  start: 150,
  autoUnlock: 2,
  pricePerLiter(liters: number) {
    return liters >= 1000 ? 3 : liters >= 250 ? 3.5 : 4;
  },
};
export interface WaterPack {
  id: string;
  name: string;
  liters: number;
  reqLevel: number;
}
export const WATER_PACKS: WaterPack[] = [
  { id: 'w50', name: 'Bidons', liters: 50, reqLevel: 1 },
  { id: 'w250', name: 'Livraison', liters: 250, reqLevel: 1 },
  { id: 'w1000', name: 'Camion-citerne', liters: 1000, reqLevel: 3 },
];
export function waterPrice(liters: number) {
  return Math.max(1, Math.round(liters * WATER.pricePerLiter(liters)));
}

// --------------------------------------------------- Progression (XP) ----
export interface LevelDef {
  level: number;
  xp: number;
  title: string;
  phase: number;
  maxParcels: number;
  maxCoops: number;
}
/**
 * Niveaux requis pour acheter : désactivés (tout s'achète dès le début, seul l'argent limite).
 * Les niveaux restent (XP, titres, missions, débouchés commerciaux) ; remettre à true pour
 * réactiver les déblocages progressifs.
 */
export const LEVEL_GATES = false;

export const LEVELS: LevelDef[] = [
  { level: 1, xp: 0, title: 'Débutant', phase: 0, maxParcels: 1, maxCoops: 2 },
  { level: 2, xp: 45, title: 'Petit éleveur', phase: 1, maxParcels: 2, maxCoops: 2 },
  { level: 3, xp: 170, title: 'Petit éleveur', phase: 1, maxParcels: 3, maxCoops: 3 },
  { level: 4, xp: 420, title: 'Propriétaire de ferme', phase: 2, maxParcels: 4, maxCoops: 3 },
  { level: 5, xp: 850, title: 'Propriétaire de ferme', phase: 2, maxParcels: 5, maxCoops: 4 },
  { level: 6, xp: 1550, title: 'Entrepreneur avicole', phase: 3, maxParcels: 6, maxCoops: 4 },
  { level: 7, xp: 2600, title: 'Entrepreneur avicole', phase: 3, maxParcels: 8, maxCoops: 5 },
  { level: 8, xp: 4200, title: 'Grande exploitation', phase: 4, maxParcels: 10, maxCoops: 5 },
  { level: 9, xp: 6500, title: 'Grande exploitation', phase: 4, maxParcels: 12, maxCoops: 6 },
  { level: 10, xp: 9800, title: 'Grande exploitation', phase: 4, maxParcels: 12, maxCoops: 6 },
];
export const PHASES = ['Débutant', 'Petit éleveur', 'Propriétaire', 'Entrepreneur', 'Grande exploitation'];

/**
 * Au-delà du niveau 10, pas de plafond : chaque niveau demande 15 % d'XP de plus que le précédent
 * (le 11e coûte 4 000 XP de plus que le 10e), avec de nouveaux titres en chemin.
 */
export const ENDLESS = { firstStep: 4000, growth: 1.15 };
export const ENDLESS_TITLES: Array<[number, string]> = [
  [11, 'Grande exploitation'],
  [15, 'Domaine agricole'],
  [20, 'Maison avicole renommée'],
  [30, 'Empire de la plume'],
  [50, 'Légende de la basse-cour'],
];

/** Définition de n'importe quel niveau (table jusqu'au 10, puis calculé sans fin). */
export function levelAt(n: number): LevelDef {
  const last = LEVELS[LEVELS.length - 1];
  if (n <= last.level) return LEVELS[Math.max(0, n - 1)];
  let xp = last.xp;
  let step = ENDLESS.firstStep;
  for (let k = last.level + 1; k <= n; k++) {
    xp += Math.round(step / 50) * 50;
    step *= ENDLESS.growth;
  }
  const title = [...ENDLESS_TITLES].reverse().find(([from]) => n >= from)?.[1] ?? last.title;
  // la ferme continue de grandir : un poulailler de plus tous les deux niveaux, des parcelles aussi
  const k = n - last.level;
  return { level: n, xp, title, phase: last.phase, maxParcels: Math.min(WORLD.COLS * WORLD.ROWS, last.maxParcels + Math.floor(k / 2)), maxCoops: last.maxCoops + Math.floor(k / 2) };
}

/**
 * Débouchés commerciaux selon le niveau : contrats et commandes simultanés, offres proposées,
 * palettes vendues par jour. Ils continuent de grandir après le niveau 10 (un de plus tous les
 * deux niveaux), sans plafond trop tôt.
 */
export function tradeAt(n: number) {
  const past = Math.max(0, n - 10);
  return {
    contracts: n <= 10 ? CONTRACTS.maxActive[Math.max(0, n - 1)] : Math.min(15, 3 + Math.ceil(past / 2)),
    contractOffers: Math.min(6, CONTRACTS.maxOffers + Math.floor(past / 3)),
    orders: Math.min(15, ORDERS.maxActive + Math.ceil(past / 2)),
    orderOffers: Math.min(7, ORDERS.maxOffers + Math.floor(past / 3)),
    pallets: Math.min(12, MARKET.palletsPerDay + Math.floor(past / 2)),
  };
}

export const XP = {
  eggCollected: 1,
  /** XP par tranche de 2 œufs vendus. */
  perTwoSold: 1,
  orderDelivered: ORDERS.xp,
};

/** Fonctionnalités débloquées par niveau. */
export const UNLOCKS = {
  wholesale: 2,
  orders: 2,
  autoGrain: 3,
  contracts: 5,
  autoWholesale: 6,
  pallets: 7,
};

// ---------------------------------------------------------------- Compost ----
/** Vers et insectes du compost : des protéines pour des poules plus heureuses et plus productives. */
/** Reproduction : coqs, œufs fécondés, couveuse, poussins. */
export const BREEDING = {
  /** Prix d'un coq par rapport à une poule de la même race. */
  roosterPriceMult: 1.5,
  /** Un coq suffit pour une dizaine de poules. */
  hensPerRooster: 10,
  /** Part maximale d'œufs fécondés (troupeau bien pourvu en coqs). */
  maxFertility: 0.9,
  /** Jours de couvaison avant l'éclosion. */
  incubationDays: 15,
  /** Jours de croissance avant l'âge adulte (ponte) ; le jeune change d'aspect par petites étapes. */
  growthDays: 30,
  /** Quand il ne reste que ces jours de croissance, les jeunes quittent la poussinière pour le troupeau. */
  nurseryLeaveDays: 6,
  /**
   * Poussinière surpeuplée : les poussins y restent quand même, mais à l'étroit. Pour chaque place
   * manquante (en proportion de la capacité), leur bien-être baisse et leur santé s'use ; trop
   * entassés, ils peuvent en mourir.
   */
  nurseryCrowdWellbeing: 45,
  nurseryCrowdHealth: 16,
  /** Part de mâles à l'éclosion : un poussin sur deux, comme dans la nature. */
  roosterShare: 0.5,
  /** Taux d'éclosion : base + bonus de fraîcheur de l'œuf (+ bonus de la couveuse). */
  hatchBase: 0.55,
  hatchFresh: 0.35,
  /** Les jeunes mangent et boivent moins. */
  youngAppetite: 0.55,
  /** Valeur de revente d'un poussin (part du prix de la race). */
  chickValue: 0.3,
};

export const COMPOST = {
  /** Portions avalées par seconde de grattage. */
  eatRate: 0.6,
  /** Protéines gagnées par portion. */
  proteinPerPortion: 14,
  proteinDecayPerDay: 45,
  /** Effets à 100 de protéines. */
  wellbeing: 10,
  laying: 0.25,
  /** Les vers et insectes remplacent une partie du grain (à 100 de protéines). */
  grainSaving: 0.2,
  quality: 0.1,
  /** Une poule y retourne quand ses protéines descendent sous ce seuil. */
  seekBelow: 55,
  seekChance: 0.2,
};

// ------------------------------------------------------ Robot ramasseur ----
/** Robot ramasseur d'œufs (type aspirateur robot) : ramasse œufs au sol et pondoirs. */
export const ROBOT = {
  name: 'Robot ramasseur d’œufs',
  price: 15000,
  reqLevel: 2,
  max: (level: number) => (level >= 6 ? 3 : level >= 4 ? 2 : 1),
  /** Vitesse de déplacement (cases/s). */
  speed: 0.95,
  /** Contenance du bac (œufs). */
  capacity: 24,
  /** Distance entre le centre du robot et l'œuf qu'il avale (sa bouche est à l'avant). */
  reach: 0.34,
  /** Durée pour avaler un œuf (il se met face à lui, la brosse l'aspire). */
  pickTime: 1,
  /** Niveau 2 : plus rapide, il file vers les œufs sans s'arrêter pour pivoter, et cueille plus vite. */
  upgradePrice: 500000,
  speed2: 1.75,
  capacity2: 36,
  pickTime2: 0.5,
  /** Niveau 3 : il fonce à travers les œufs et les avale au vol, plusieurs à la fois, sans s'arrêter. */
  upgradePrice3: 8000000,
  speed3: 2.3,
  capacity3: 60,
  pickTime3: 0.25,
  /** Gabarit du robot (pour ne jamais toucher une poule) : demi-largeur, avant (brosses comprises), arrière. */
  halfWidth: 0.27,
  front: 0.42,
  back: 0.25,
  /** Distance gardée aux murs et aux grillages en roulant. */
  clearance: 0.26,
  drainPerHour: 8,
  chargePerHour: 45,
  lowBattery: 18,
  /** Électricité, en centimes par jour et par robot. */
  upkeepPerDay: 100,
  resale: 0.5,
};

// --------------------------------------------------------- Chien de garde ----
/** Chien de garde : il patrouille, aboie et fait fuir renards et buses. */
export const DOG = {
  price: 15000,
  reqLevel: 1,
  /** Les prédateurs n'osent presque plus s'approcher : -96 % d'apparitions (et délai doublé). */
  predatorFactor: 0.04,
  walk: 1.05,
  run: 3.3,
  /** Distance à laquelle il fait détaler un renard (ou une buse au ras du sol). */
  scare: 1.8,
  /** Croquettes, en centimes par jour. */
  upkeepPerDay: 150,
  names: ['Rex', 'Filou', 'Médor', 'Pépite', 'Balto', 'Câline', 'Ouragan', 'Biscotte'],
};

// -------------------------------------------------------------- Clôture ----
// La ferme est clôturée d'office (grillage + portail) : les poules ne s'échappent pas.
export const FENCE = {
  /** Probabilité, par heure de jeu, qu'une poule non clôturée prenne la fuite. */
  escapePerHour: 0.035,
  /** Une poule rattrapée ne repart pas avant ce délai (heures de jeu). */
  recallHours: 3,
};

// ----------------------------------------------------------- Prédateurs ----
// De temps en temps, un renard (crépuscule, nuit, aube) ou une buse (en journée) tente
// d'emporter une poule. Le joueur les abat d'un clic ; le commis et le jardinier sortent le fusil.
export const PREDATORS = {
  /** Prime versée pour chaque renard abattu (centimes). */
  foxBounty: 500,
  /** Conditions minimales avant la première attaque. */
  minLevel: 2,
  minDay: 3,
  minHens: 5,
  /** Délai minimal entre deux attaques (heures de jeu) : un jour et demi. Doublé avec un chien. */
  minGapHours: 36,
  /** Probabilité d'apparition par heure de jeu (environ une attaque tous les 3 à 4 jours sans chien). */
  foxNightChance: 0.025,
  foxDayChance: 0.004,
  hawkLevel: 3,
  hawkChance: 0.012,
  /** Abandon d'une chasse infructueuse (secondes simulées). */
  maxLife: 75,
  /** Cadavre visible avant de disparaître. */
  corpseTime: 5,
  xpKill: 15,
  /** Rayon dans lequel les poules paniquent et s'enfuient. */
  fleeRadius: 3.4,
  fox: {
    hp: 2,
    /** À son arrivée, il observe la ferme depuis la lisière (le temps de réagir). */
    lurk: 2.6,
    trot: 1.7,
    stalk: 1.15,
    chase: 2.6,
    run: 3.3,
    /** Distance à laquelle le renard passe de l'approche à la traque, puis bondit. */
    stalkAt: 6,
    chaseAt: 2.6,
    grabAt: 0.42,
    grabTime: 2.0,
    raidTime: 2.4,
    prowlTime: 5,
    /** Un renard qui poursuit sans succès finit par changer de cible. */
    chaseMax: 6,
  },
  /**
   * Le loup (à partir du niveau 20) : une meute d'une dizaine sort du bois en fin d'après-midi, une
   * fois tous les 15 à 30 jours. Plus grand, plus rapide et plus coriace que le renard (trois balles),
   * il ne lâche rien quand il est touché : seule la mort de la moitié de la meute la fait fuir. Il
   * faut beaucoup de commis armés (et le chien) pour la repousser.
   */
  wolf: {
    /** Cinq balles pour le joueur ; trois coups de fusil d'un commis. */
    hp: 5,
    level: 20,
    /** Taille de la meute : la moitié du niveau du joueur (niveau 27 → 13 loups), au plus 60. */
    packMax: 60,
    gapMin: 15,
    gapMax: 30,
    /** Fenêtre d'attaque (heures) : les poules sont encore dehors. */
    fromHour: 16.5,
    toHour: 19,
    lurk: 5,
    trot: 2.1,
    stalk: 1.5,
    chase: 3.1,
    run: 3.6,
    stalkAt: 7,
    chaseAt: 3.2,
    grabAt: 0.55,
    grabTime: 1.4,
    raidTime: 2,
    prowlTime: 6,
    chaseMax: 7,
    /** La meute reste longtemps : jusqu'à trois minutes de jeu. */
    maxLife: 180,
    bounty: 1500,
  },
  hawk: {
    hp: 1,
    altitude: 6.5,
    radius: 4.2,
    /** Vitesse angulaire en vol circulaire (rad/s). */
    spin: 0.6,
    circleMin: 9,
    circleMax: 13,
    fly: 5,
    diveTime: 1.7,
    grabTime: 1.3,
  },
  /** Salariés armés (commis, jardinier) : délai de réaction, portée et précision. */
  staff: {
    detectDelay: 1.2,
    range: 6.5,
    runFactor: 1.7,
    aimTime: 0.55,
    cooldown: 1.1,
    /** Un coup de fusil de chasse suffit (le joueur, lui, doit toucher le renard deux fois). */
    damage: 2,
    hitNear: 0.72,
    hitFar: 0.42,
    /** Malus de précision sur une buse en plein vol. */
    airFactor: 0.65,
    /** Un loup lancé au galop est bien plus dur à toucher. */
    wolfFactor: 0.5,
  },
  /** Blessures d'une poule arrachée aux griffes d'un prédateur. */
  rescueDamage: 35,
};

/** Mares et arbres d'ombrage. */
export const NATURE = {
  /** Bonus de bien-être maximal apporté par les arbres d'une même parcelle. */
  shadeMax: 12,
  /** Ombre : soif en moins par arbre de la parcelle (×1,6 en été), plafonnée. */
  treeThirst: 0.06,
  treeThirstMax: 0.3,
  /** Une poule à moins de cette distance d'un arbre est à l'abri des buses. */
  shelterRadius: 2.4,
  /** Fraîcheur de la mare : soif en moins sur la parcelle (mare, grande mare). */
  pondThirst: [0, 0.12, 0.2],
  /** Bain de poussière : il débarrasse des parasites, les maladies se font plus rares (mult. par niveau). */
  dustSick: [1, 0.5, 0.3, 0.2],
  /** La pluie remplit les mares : multiplicateur selon la saison (printemps, été, automne, hiver). */
  rainBySeason: [1.25, 0.45, 1.35, 0.8],
  /** Fontaine : soif en moins sur sa parcelle, et réputation gagnée chaque jour. */
  fountainThirst: 0.12,
  fountainPrestige: 0.6,
  /** Jardin fleuri : réputation gagnée chaque jour. */
  gardenPrestige: 0.4,
  /** Réputation par jour due à la décoration, au plus. */
  prestigeMax: 2,
  /** Massifs de fleurs qui comptent sur une même parcelle. */
  flowerbedMax: 3,
  /** Bien-être apporté par la décoration sur une parcelle, au plus. */
  decoMax: 20,
  /** Autour d'un épouvantail, aucune buse ne pique. */
  scarecrowRadius: 6,
};

/**
 * Rareté : le coq entièrement noir (plumes à reflets verts, crête, peau, bec et pattes noirs,
 * comme l'Ayam Cemani). Il peut sortir d'un achat de coq ou d'une éclosion, très rarement, et se
 * revend une fortune.
 */
export const RARE = {
  /** Chance qu'une volaille achetée (coq ou poule) soit entièrement noire : une sur 1 000. */
  blackRoosterBuy: 0.001,
  /** Chance qu'un poussin né à la ferme soit entièrement noir : un sur 400. */
  blackRoosterHatch: 0.0025,
  /** Valeur de revente d'un coq noir adulte en bonne santé (centimes, selon l'oiseau). */
  blackValue: [60000, 70000] as [number, number],
  /** Chance qu'une poussine née à la ferme ait des plumes d'or : environ une sur 830, deux fois plus rare que la volaille noire. */
  goldenHenHatch: 0.0012,
  /** La poule aux œufs d'or pond un œuf d'or tous les deux jours (en bonne forme). */
  goldEggsPerDay: 0.5,
  // (le prix de l'œuf d'or suit le vrai cours de l'or : voir MARKETS)
  /** Part des clients de l'étal tentés par un œuf d'or affiché au prix de référence. */
  goldCustomerShare: 0.06,
  /** Valeur de la poule elle-même : une vingtaine d'œufs d'or. */
  goldHenEggs: 20,
  /** Chance qu'une poussine née à la ferme soit légendaire : une sur 10 000, douze fois plus rare que la poule aux œufs d'or. */
  legendaryHenHatch: 0.0001,
  /** La poule légendaire pond un œuf légendaire tous les quatre jours (en bonne forme). */
  phoenixEggsPerDay: 0.25,
  /** L'œuf légendaire vaut trois œufs d'or au cours du jour (le collectionneur le paie dès qu'il est ramassé). */
  phoenixGoldEggs: 3,
  /** La poule légendaire adulte vaut deux fois et demie la poule aux œufs d'or. */
  legendaryGoldHens: 2.5,
  /** Bien-être gagné par tout le troupeau tant qu'elle vit à la ferme. */
  phoenixWellbeing: 6,
};

export const PARCELS = {
  /** Une parcelle de 20 × 20 (quatre fois les anciennes) : prix en conséquence. */
  basePrice: 45000,
  growth: 1.5,
  /** Frais de notaire à l'achat d'un terrain (droits de mutation compris) : environ 8 % du prix. */
  notaryRate: 0.08,
  /** Nombre de poules que peut accueillir une parcelle confortablement (limite dure). */
  hensPerParcel: 100,
};
export function parcelPrice(owned: number): number {
  return Math.round(PARCELS.basePrice * Math.pow(PARCELS.growth, Math.max(0, owned - 1)) / 100) * 100;
}
/** Frais de notaire de la prochaine parcelle (arrondis à l'euro). */
export function notaryFee(owned: number): number {
  return Math.round((parcelPrice(owned) * PARCELS.notaryRate) / 100) * 100;
}
/** Ce que coûte vraiment la prochaine parcelle : le terrain et le notaire. */
export const parcelCost = (owned: number) => parcelPrice(owned) + notaryFee(owned);

/** Publicité récompensée : cinq minutes en ×3 (voir TURBO) ou, à la Boutique, 1 000 €. Au plus une toutes les deux minutes. */
export const AD_REWARD = { amount: 100000, cooldownMs: 2 * 60 * 1000 };

/** Cours réels (or, change, Euribor), téléchargés au lancement du jeu puis toutes les 30 minutes. */
export const MARKETS = {
  /** Un œuf d'or contient 60 g d'or (un œuf de poule pèse de 60 à 90 g). */
  goldEggGrams: 60,
  /** Une once troy, en grammes. */
  troyOunceGrams: 31.1035,
  /** Le collectionneur rachète l'or 20 % sous le cours du jour (sa marge). */
  collectorShare: 0.8,
  /** Derniers cours relevés (28 novembre 2026), utilisés tant que le réseau ne répond pas. */
  fallback: {
    goldUsdOz: 3650,
    eurPerUsd: 0.9127,
    euribor: 0.0324,
    euriborPeriod: '2026-10',
    at: Date.UTC(2026, 10, 28),
    // indice des prix des œufs en France (Eurostat, IPCH, base 100 = moyenne 2025), inflation sur un an
    eggIndex: 103.66,
    eggInflation: 0.03,
    inflation: 0.037,
    pricePeriod: '2026-10',
  },
  /** Nouveau relevé toutes les 30 minutes de jeu ouvert. */
  refreshMs: 30 * 60 * 1000,
};

export const AUTOSAVE_SECONDS = 15;
export const SAVE_VERSION = 14;

/**
 * Mentions légales (obligatoires en France, même pour un site personnel non commercial).
 * Un particulier peut rester anonyme : il suffit d'indiquer comment le joindre et l'hébergeur.
 */
export const LEGAL = {
  editor: 'Cocotte est un jeu gratuit, financé par la publicité, édité par Antonin à titre individuel.',
  /** À compléter : une adresse e-mail de contact (ou un lien vers la page GitHub du projet). */
  contact: 'antoninsilandre.pro@gmail.com',
  host: 'Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis — vercel.com',
};

// Utilitaires de formules ---------------------------------------------------
export function clamp(v: number, a: number, b: number) {
  return v < a ? a : v > b ? b : v;
}
export function smoothstep(a: number, b: number, v: number) {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
