// Types partagés de la simulation. Toute la logique de jeu manipule ces structures,
// le rendu et l'interface ne font que les lire (et passer par actions.ts pour les modifier).

export type BreedId = 'rousse' | 'counu' | 'leghorn' | 'sussex' | 'soie' | 'araucana' | 'marans' | 'oie';
export type EggType = 'roux' | 'blanc' | 'creme' | 'mini' | 'bleu' | 'chocolat' | 'oie' | 'or' | 'phenix';
export type Grade = 'extra' | 'A' | 'B';
export type BuildingType =
  | 'coop'
  | 'goosehouse'
  | 'nest'
  | 'feeder'
  | 'drinker'
  | 'storage'
  | 'dustbath'
  | 'stand'
  | 'compost'
  | 'incubator'
  | 'gooseincubator'
  | 'pond'
  | 'tree'
  | 'bush'
  | 'nursery'
  | 'petshop'
  // décoration et biomes (rubrique « Déco & biomes » de la boutique)
  | 'fountain'
  | 'flowerbed'
  | 'scarecrow'
  | 'forest'
  | 'meadow'
  | 'garden';

export type HenAct =
  | 'idle'
  | 'walk'
  | 'peck'
  | 'scratch'
  | 'preen'
  | 'flap'
  | 'enter'
  | 'exit'
  | 'rest'
  | 'goEat'
  | 'eat'
  | 'goDrink'
  | 'drink'
  | 'goNest'
  | 'lay'
  | 'goBath'
  | 'bathe'
  | 'goCoop'
  | 'sleep'
  | 'wait'
  /** Panique : s'enfuit loin d'un prédateur. */
  | 'flee'
  /** Saisie par un prédateur (position imposée par celui-ci). */
  | 'caught'
  /** Va gratter le compost, puis s'y régale de vers et d'insectes. */
  | 'goCompost'
  | 'worms'
  /** Non clôturée, elle s'éloigne vers la route ou les bois. */
  | 'stray'
  /** Deux coqs se battent : face-à-face, sauts, coups d'ergots (transitoire, non sauvegardé). */
  | 'fight';

export interface Hen {
  id: number;
  name: string;
  breed: BreedId;
  /** Vendue à un revendeur : elle rejoint le camion, entré dans l'enclos. */
  ship?: boolean;
  /** Âge en jours de jeu depuis l'arrivée à la ferme. */
  age: number;
  /** 0..100 */
  health: number;
  /** 0..100 — 100 = repue (inverse de la faim). */
  satiety: number;
  /** 0..100 — 100 = bien hydratée (inverse de la soif). */
  hydration: number;
  /** 0..100 */
  wellbeing: number;
  /** Protéines (vers et insectes du compost) 0..100 : bien-être, ponte, qualité des œufs. */
  protein: number;
  /** Progression vers le prochain œuf (0..1+). */
  layProgress: number;
  eggsLaid: number;
  coopId: number;
  sick: boolean;
  dayBought: number;
  /** Jour où le joueur l'a achetée (ou reprise de la vente) : elle est pour la ferme, le vendeur n'y touche pas. */
  kept?: number;
  // --- comportement (positions en unités monde, 1 = une case) ---
  x: number;
  z: number;
  heading: number;
  act: HenAct;
  actT: number;
  tx: number;
  tz: number;
  targetId: number;
  /** Petit décalage aléatoire autour du point d'accès d'un bâtiment. */
  ox: number;
  oz: number;
  thinkT: number;
  /** Coq : ne pond pas, féconde les œufs des poules. */
  rooster?: boolean;
  /** Jeune né à la ferme : jours restants avant l'âge adulte (poussin puis poulette). */
  young?: number;
  /** Jeune élevé à la poussinière (coopId désigne alors cette poussinière) : il vit dans son parc. */
  nursery?: boolean;
  /** Qualités héréditaires (1 à 5 étoiles) : ponte, robustesse, beauté. */
  genes?: Genes;
  /** Coq entièrement noir (rarissime, se revend très cher). */
  black?: boolean;
  /** Poule aux plumes d'or (une poussine sur 830 environ) : elle pond des œufs d'or. */
  golden?: boolean;
  /** La poule légendaire : immortelle, elle pond des œufs légendaires et apaise tout le troupeau. */
  legendary?: boolean;
  /** Coq qui s'est déjà mesuré aux autres coqs (un nouveau venu se bat dès qu'il les croise). */
  ranked?: boolean;
  /** Plumage (variante de la race, voir BREEDS[].skins). */
  skin?: number;
}

/** Le corps d'une volaille morte, qui attend l'équarrisseur là où elle est tombée. */
export interface Carcass extends BirdLook {
  /** Le numéro et le nom qu'elle portait. */
  id: number;
  name: string;
  x: number;
  z: number;
  heading: number;
  /** Instant de sa mort (temps simulé), et de quoi : « de soif », « de vieillesse »… */
  t: number;
  cause: string;
}

/** L'équarrisseur à pied dans la ferme. */
export interface KnackerMan {
  x: number;
  z: number;
  heading: number;
  path: number[];
  /** Il descend de la cabine, prend sa caisse, va vers un corps, le ramasse, revient, charge, remonte en cabine. */
  act: 'out' | 'gear' | 'go' | 'pick' | 'back' | 'load' | 'home';
  /** Depuis combien de temps il fait ce geste (s). */
  t: number;
}

/** Le passage de l'équarrisseur, de l'appel au départ de son camion. */
export interface KnackerVisit {
  id: number;
  /** Camion garé devant la ferme (temps simulé). */
  eta: number;
  /** Fin prévue du passage : les camions du couvoir se garent après lui. */
  until: number;
  /** Le rendu le dit encore en chemin (circulation), et depuis combien de temps on l'attend. */
  late?: boolean;
  held?: number;
  man?: KnackerMan;
  /** Corps dans sa caisse, et corps emportés depuis son arrivée. */
  bag: number;
  got: number;
  /** Départ du camion, une fois tout chargé. */
  leave?: number;
}

/** Qualités héréditaires d'une volaille, de 1 à 5 étoiles. */
export interface Genes {
  /** Ponte : nombre d'œufs. */
  p: number;
  /** Robustesse : résistance aux maladies et aux mauvaises conditions. */
  r: number;
  /** Beauté : note au concours, valeur à la revente. */
  b: number;
}

/** Un trophée remporté au concours agricole. */
export interface Trophy {
  day: number;
  tier: number;
  place: number;
  hen: string;
  breed: BreedId;
}

/** Concours agricole hebdomadaire. */
export interface ShowState {
  /** Catégorie actuelle (0 village … 4 national). */
  tier: number;
  /** Volaille inscrite par le joueur pour le prochain concours (-1 : la meilleure, d'office). */
  entryId: number;
  /** Dernier jour de concours déjà disputé. */
  lastDay: number;
  /** Jour du dernier rappel envoyé. */
  remindDay: number;
  trophies: Trophy[];
}

export type WorkerRole = 'farmhand' | 'seller' | 'caretaker' | 'gardener';
export type WorkerJobKind =
  | 'commuteIn'
  | 'commuteOut'
  | 'collectNest'
  | 'collectGround'
  | 'deposit'
  | 'refillFeeder'
  | 'refillDrinker'
  | 'clean'
  | 'heal'
  | 'water'
  | 'stand'
  | 'wander'
  | 'waitCoop'
  | 'closeCoop'
  | 'openCoop'
  /** Salarié armé : traque un prédateur et lui tire dessus. */
  | 'hunt'
  /** Commis : pousse les volailles vers la rampe du camion du revendeur. */
  | 'loadTruck';

export interface WorkerJob {
  kind: WorkerJobKind;
  targetId: number;
  tx: number;
  tz: number;
  phase: 'walk' | 'work';
  t: number;
}

export interface BasketLot {
  type: EggType;
  grade: Grade;
  freshness: number;
  count: number;
  /** Œufs fécondés : race des poussins à naître. */
  fertile?: BreedId;
  genes?: string;
}

/** Options payantes d'un commis (voir WORKER_SKILLS). */
export type WorkerSkill = 'roosters' | 'sick';

export interface Worker {
  id: number;
  role: WorkerRole;
  skills?: WorkerSkill[];
  name: string;
  look: number;
  x: number;
  z: number;
  heading: number;
  /** Présent sur l'exploitation (sinon : chez lui). */
  onSite: boolean;
  job: WorkerJob | null;
  /** Points de passage restants (x0,z0,x1,z1…). */
  path: number[];
  /** Œufs transportés dans le panier (un lieu à part entière : jamais dupliqués). */
  basket: BasketLot[];
  today: WorkerTally;
  total: WorkerTally;
  hiredDay: number;
  /** Instant du dernier ramassage d'œufs « au passage » (animation). */
  lastPickT?: number;
  /** Instant du dernier coup de fusil (recul, éclair). */
  lastShotT?: number;
}

export interface WorkerTally {
  eggs: number;
  refills: number;
  cleans: number;
  heals: number;
  waterings: number;
  kills: number;
}

// ------------------------------------------------------------- Prédateurs ----
export type PredatorSpecies = 'fox' | 'hawk' | 'wolf';
export type PredatorState =
  /** Renard : approche au trot, traque (accroupi), poursuite, prise. */
  | 'approach'
  | 'stalk'
  | 'chase'
  | 'grab'
  /** Renard : se glisse dans un poulailler resté ouvert. */
  | 'raid'
  /** Renard : rôde devant une trappe fermée. */
  | 'prowl'
  /** Renard : creuse sous un grillage simple. */
  | 'dig'
  /** Buse : arrivée, vol circulaire, piqué. */
  | 'arrive'
  | 'circle'
  | 'dive'
  /** Repart avec sa proie, s'enfuit blessé ou renonce. */
  | 'carry'
  | 'flee'
  | 'leave'
  | 'dead';

export interface Predator {
  id: number;
  species: PredatorSpecies;
  x: number;
  z: number;
  /** Altitude (buse). */
  y: number;
  heading: number;
  state: PredatorState;
  /** Minuteur de l'état courant. */
  t: number;
  /** Âge (secondes simulées). */
  age: number;
  hp: number;
  /** Poule visée (ou saisie). */
  targetHen: number;
  /** Poulailler visé (raid, rôde). */
  targetCoop: number;
  /** Proie emportée : race (pour l'affichage). */
  carrying: BreedId | null;
  /** Point de fuite (lisière d'où il est venu). */
  ex: number;
  ez: number;
  /** Vol circulaire de la buse : centre et angle. */
  cx: number;
  cz: number;
  ang: number;
  /** Vitesse courante (animation). */
  spd: number;
  path: number[];
  pathT: number;
  /** Repéré par le personnel armé. */
  spotted: boolean;
  /** Grillage en cours de creusement : arête codée (h ≥ 0, v < 0 : -(index+1)), -1 sinon. */
  digEdge: number;
  digX: number;
  digZ: number;
}

/** Robot ramasseur d'œufs : une machine autonome qui sillonne la ferme. */
export interface Robot {
  id: number;
  x: number;
  z: number;
  heading: number;
  /** Batterie 0..100. */
  battery: number;
  /** Œufs dans le bac du robot. */
  hopper: BasketLot[];
  task: 'idle' | 'egg' | 'nest' | 'unload' | 'dock';
  target: number;
  tx: number;
  tz: number;
  path: number[];
  /** Œufs ramassés depuis l'achat. */
  total: number;
  boughtDay: number;
  /** Robot amélioré (niveau 2 : rapide ; niveau 3 : il fonce et avale les œufs sans s'arrêter). */
  level?: 2 | 3;
  /** Œufs avalés tout récemment (le rendu les fait entrer dans la bouche) : id, instant, pondoir d'origine (-1 : au sol). */
  gulped?: Array<[number, number, number]>;
  /** Sa borne de recharge (rang parmi les places le long du stockage, la plus proche d'abord). */
  dock?: number;
  /** Cueillette en cours : avancement (s), durée, œuf visé, et s'il est déjà dans la bouche. */
  pick?: { t: number; dur: number; eggId: number; type: EggType; grabbed: boolean };
}

/** Chien de garde. */
export interface GuardDog {
  name: string;
  x: number;
  z: number;
  heading: number;
  act: 'walk' | 'sit' | 'sleep' | 'chase';
  t: number;
  path: number[];
  spd: number;
  boughtDay: number;
}

export interface WorldEgg {
  id: number;
  type: EggType;
  quality: number;
  freshness: number;
  where: 'nest' | 'ground';
  nestId: number;
  x: number;
  z: number;
  /** Instant (temps sim absolu) de ponte — sert aux animations d'apparition. */
  laidAt: number;
  /** Œuf fécondé : race du poussin qui en sortira (couveuse). */
  fertile?: BreedId;
  /** Œuf fécondé : qualités héritées du poussin (« 343 » = ponte, robustesse, beauté). */
  genes?: string;
}

export interface EggLot {
  id: number;
  type: EggType;
  grade: Grade;
  count: number;
  freshness: number;
  day: number;
  /** Lot d'œufs fécondés : race des poussins à naître. */
  fertile?: BreedId;
  genes?: string;
}

/** Œuf en incubation dans une couveuse. */
export interface IncubatingEgg {
  breed: BreedId;
  /** Instant de mise en couveuse (temps sim). */
  t: number;
  /** L'embryon se développe-t-il (décidé à la mise en couveuse) ? */
  ok: boolean;
  /** Qualités héritées (« 343 »). */
  genes?: string;
}

export interface Building {
  id: number;
  type: BuildingType;
  level: number;
  /** Case haut-gauche de l'emprise. */
  x: number;
  z: number;
  /** Orientation en quarts de tour (0 à 3) : la façade regarde le sud, l'est, le nord ou l'ouest. */
  rot?: number;
  /** Grain (rations) pour une mangeoire, eau (litres) pour un abreuvoir. */
  stock: number;
  /** Propreté 0..100 (poulaillers). */
  cleanliness: number;
  /** Poulailler : trappe fermée pour la nuit par le commis. */
  closed: boolean;
  /** Abri équipé d'une trappe automatique (elle s'ouvre à l'aube et se ferme la nuit venue). */
  autoDoor?: boolean;
  /** Dernier jour où la trappe automatique s'est ouverte (une fois par matin). */
  doorDay?: number;
  /** Œufs présents dans un pondoir (ids de WorldEgg). */
  eggIds: number[];
  /** Couveuse : la poussinière où elle est installée (x, z et rot suivent alors son emplacement). */
  hostId?: number;
  /** Couveuse : œufs fécondés en incubation. */
  hatch?: IncubatingEgg[];
  /** Couveuse : remplissage automatique avec les œufs fécondés du stockage (vrai par défaut). */
  auto?: boolean;
  /** Poussinière : les poussins en trop (au-delà de sa capacité) sortent rejoindre les poules. */
  letOut?: boolean;
  /** Arbre ou buisson sauvage, resté en achetant la parcelle : son essence, sa taille, sa place dans la case. */
  wild?: { sp: number; sc: number; ox: number; oz: number };
  /** Total investi (construction + améliorations), en centimes — sert au remboursement. */
  invested: number;
  builtAt: number;
}

export type CustomerKind = 'classique' | 'gourmet';
export type CustomerState = 'toStand' | 'queue' | 'shopping' | 'leaving';
export type CustomerMood = 'none' | 'happy' | 'expensive' | 'empty' | 'impatient';

export interface Customer {
  id: number;
  kind: CustomerKind;
  want: number;
  wtp: number;
  state: CustomerState;
  x: number;
  z: number;
  dir: 1 | -1;
  t: number;
  mood: CustomerMood;
  bought: number;
  look: number;
  /** Patience dans la file (secondes simulées) avant de repartir sans rien acheter. */
  patience?: number;
  /** Temps déjà passé à attendre son tour. */
  wait?: number;
  /** Guichet attribué (-1 : attend son tour dans la file). */
  counter?: number;
  /** Moment où il a rejoint la file (ordre d'arrivée). */
  qt?: number;
}

/** Lot de poules en route : le camion est garé devant la ferme à l'heure `eta` (temps simulé). */
export interface Delivery {
  id: number;
  breed: BreedId;
  count: number;
  /** Camion garé (temps simulé). */
  eta: number;
  /** Rang dans le convoi (0 : le camion de tête) et convoi auquel le camion appartient. */
  slot?: number;
  wave?: number;
  /** Où il se gare, le long du trottoir. */
  x?: number;
  /** Où tombe le bout de son tuyau, dans le pré (choisi à son arrivée). */
  to?: [number, number];
  /** Le rendu le dit encore en chemin (circulation) : tout l'attend. Et depuis combien de temps. */
  late?: boolean;
  held?: number;
  /** Poules déjà livrées dans la ferme. */
  out?: number;
  /** Départ du camion (tout le convoi repart ensemble). */
  leave?: number;
  /** Le vendeur en garde davantage à la ferme depuis cette livraison (dit au joueur à la fin). */
  raised?: boolean;
}

/** Bouton proposé dans une notification (ex. : livrer une commande dont le stock est prêt). */
/** Ce qui fait l'allure d'une volaille : sa race, son sexe, son âge, son plumage. */
export type BirdLook = Pick<Hen, 'breed'> & Partial<Pick<Hen, 'rooster' | 'young' | 'skin' | 'black' | 'golden' | 'legendary'>>;
/** Ce dont parle un message : la notification en montre la photo (la vraie poule, le vrai salarié, le bon œuf…). */
export type Subject =
  /** (avec son numéro, le message mène à elle) */
  | { bird: BirdLook; id?: number }
  | { worker: Pick<Worker, 'role' | 'look' | 'name'> }
  | { egg: EggType }
  | { building: BuildingType; level: number }
  | { predator: PredatorSpecies }
  | { season: SeasonId }
  | 'order'
  | 'eggs'
  | 'truck'
  | 'knacker'
  | 'parcel'
  | 'contract'
  | 'grain'
  | 'water'
  | 'money'
  | 'loan'
  | 'bank'
  | 'invest'
  | 'ledger'
  | 'robot'
  | 'dog'
  | 'cup'
  | 'mission'
  | 'level'
  | 'boost'
  | 'boar'
  | 'deer'
  | 'greet'
  | 'war';
export type SeasonId = 'printemps' | 'ete' | 'automne' | 'hiver';

/** Ce que rapporte une publicité regardée jusqu'au bout. */
export type AdReward = 'turbo' | 'money';

export interface NotifyAction {
  kind: 'deliverOrder' | 'startBoost' | 'callKnacker' | 'joinWar';
  id: number;
  label: string;
}

export interface Order {
  id: number;
  client: string;
  type: EggType;
  qty: number;
  minGrade: Grade;
  unitPrice: number;
  deadlineDay: number;
  status: 'offer' | 'active' | 'done' | 'failed';
  offerUntilDay: number;
  /** Le stock suffit pour livrer (le joueur a été prévenu). */
  ready?: boolean;
}

/** Commande de volailles d'un revendeur ou d'une association (à partir du niveau 15). */
export interface BirdOrder {
  id: number;
  client: string;
  /** Des oies plutôt que des poules. */
  goose: boolean;
  /** Race demandée (toutes races sinon). */
  breed?: BreedId;
  /** Des coqs ou des jars plutôt que des femelles. */
  male?: boolean;
  /** Des coqs noirs, payés à leur vraie valeur. */
  black?: boolean;
  count: number;
  unitPrice: number;
  deadlineDay: number;
  offerUntilDay: number;
  /** queued : le camion est appelé, il attend que le précédent soit reparti. */
  status: 'offer' | 'active' | 'queued' | 'loading';
}

/** Le grand camion qui vient chercher une commande de volailles. */
export interface BirdLoad {
  id: number;
  orderId: number;
  /** Arrivée du camion à sa place, au bord de la route. */
  eta: number;
  /** Les volailles ont pris le chemin du camion. */
  called: boolean;
  henIds: number[];
  loaded: number;
  /** Volailles parties vers le camion, pour le rendu (instant et point de départ). */
  gone: Array<{ t: number; id: number; breed: BreedId; skin?: number; rooster?: boolean; black?: boolean; x: number; z: number; route: Array<[number, number]> }>;
  nextT: number;
  lastT?: number;
  warned?: boolean;
  /** Le camion n'est pas encore à sa place (circulation, camion précédent) : le rendu le signale, on l'attend. */
  late?: boolean;
  /** Depuis quand il attend à sa place. */
  since?: number;
  /** Départ du camion, une fois le chargement terminé. */
  leave?: number;
}

export interface Contract {
  id: number;
  client: string;
  type: EggType;
  qtyPerDay: number;
  unitPrice: number;
  days: number;
  daysLeft: number;
  status: 'offer' | 'active' | 'done';
  missed: number;
  delivered: number;
  offerUntilDay: number;
  /** Dernier jour déjà livré (avant 17 h, en avance, ou par la livraison automatique). */
  lastDay?: number;
}

export type IncomeCat = 'etal' | 'cooperative' | 'commandes' | 'contrats' | 'primes' | 'reventes' | 'animalerie' | 'emprunt' | 'placement' | 'gains';
export type ExpenseCat =
  | 'grain'
  | 'eau'
  | 'entretien'
  | 'foncier'
  | 'salaires'
  | 'poules'
  | 'constructions'
  | 'terrain'
  | 'notaire'
  | 'soins'
  | 'litiere'
  | 'equarrissage'
  | 'arsenal'
  | 'placement'
  | 'pertes'
  | 'courtage'
  | 'penalites'
  | 'agios'
  | 'interets'
  | 'capital';

export interface DayFinance {
  day: number;
  income: Partial<Record<IncomeCat, number>>;
  expense: Partial<Record<ExpenseCat, number>>;
  cashStart: number;
  cashEnd: number;
  /** Dette restante (capital) en fin de journée. */
  debtEnd?: number;
  /** Œufs pondus dans la journée. */
  eggs?: number;
  /** Taux de ponte moyen des pondeuses, relevé chaque heure (somme et nombre de relevés). */
  laySum?: number;
  layN?: number;
}

/** Une actualité du cours de la Cocotte : son heure absolue de jeu et son effet (0.05 : +5 %). */
export interface InvestNews {
  id: string;
  h: number;
  move: number;
}
/** Le cours de la Cocotte et les parts du joueur (voir sim/invest.ts). Sommes en centimes. */
export interface Invest {
  price: number;
  rng: number;
  /** Nervosité du marché après une grosse nouvelle. */
  heat: number;
  /** Heures de redressement qui restent après un krach. */
  heal: number;
  /** Heures avant qu'une rumeur se dénoue. */
  rumour: number;
  /** Prix du grain et des œufs au dernier relevé. */
  grain: number;
  eggs: number;
  /** Ce qui a fait bouger le cours depuis minuit. */
  why: { news: number; eggs: number; grain: number; crowd: number };
  hours: number[];
  /** Clôtures de minuit ; la dernière est celle d'hier. */
  days: number[];
  news: InvestNews[];
  shares: number;
  /** Prix payé pour les parts encore possédées, hors frais. */
  cost: number;
  /** Somme placée chaque nuit (0 : arrêté), et si le dernier achat n'a pas pu se faire. */
  auto: number;
  skipped: boolean;
  /** Gains encaissés (ventes et dividendes), et frais payés depuis le début. */
  won: number;
  fees: number;
  /** Jours des derniers achats et ventes. */
  trades: number[];
}

/** Prêt bancaire : versé tout de suite, remboursé par échéances quotidiennes fixes (à minuit). */
export interface Loan {
  id: number;
  /** Montant emprunté (centimes). */
  principal: number;
  /** Taux annuel (une année de jeu = 28 jours), fixé à la signature. */
  rate: number;
  /** Durée en jours. */
  days: number;
  /** Échéance quotidienne (centimes). */
  daily: number;
  /** Échéances déjà payées. */
  paid: number;
  capitalLeft: number;
  interestLeft: number;
  /** Jour de la signature. */
  day: number;
  /** Échéances suspendues jusqu'à ce jour inclus (pause pour remonter la pente). */
  pausedUntil?: number;
  /** Une pause a déjà été accordée sur ce prêt. */
  paused?: boolean;
}

export interface LogEntry {
  day: number;
  hour: number;
  label: string;
  amount: number;
  cat: IncomeCat | ExpenseCat;
}

export interface Stats {
  eggsLaid: number;
  eggsCollected: number;
  eggsSold: number;
  eggsSpoiled: number;
  eggsLost: number;
  salesRevenue: number;
  totalIncome: number;
  totalExpense: number;
  customersServed: number;
  /** Clients repartis sans acheter à cause de l'attente. */
  customersLost: number;
  ordersDelivered: number;
  ordersFailed: number;
  contractsCompleted: number;
  hensBought: number;
  hensDied: number;
  hensSold: number;
  birdsSoldRetail?: number;
  birdsSoldDealers?: number;
  birdOrdersDone?: number;
  /** Vieilles poules confiées à une association ou à un particulier. */
  hensRehomed: number;
  /** Œufs d'or ramassés et vendus. */
  goldEggs?: number;
  goldEggsSold?: number;
  /** Œufs légendaires ramassés (achetés aussitôt par le collectionneur). */
  phoenixEggs?: number;
  coopsCleaned: number;
  feederFills: number;
  /** Poules emportées par un prédateur (comptées à part des décès). */
  hensTaken: number;
  predatorsKilled: number;
  /** Œufs pondus au sol, pourris faute d'avoir été ramassés à temps. */
  eggsRotten: number;
  /** Poules échappées faute de clôture. */
  hensEscaped: number;
  /** Poussins nés à la couveuse. */
  chicksHatched: number;
  roostersBought: number;
  showsEntered: number;
  showsWon: number;
  grainBought: number;
  priceSet: boolean;
  soldByType: Partial<Record<EggType, number>>;
  boughtBreeds: Partial<Record<BreedId, number>>;
}

export interface Settings {
  sound: boolean;
  music: boolean;
  musicVolume: number;
  offline: boolean;
  autoGrain: boolean;
  autoGrainThreshold: number;
  autoGrainSack: string;
  autoWater: boolean;
  /** L'équarrisseur est appelé dès qu'une volaille meurt. */
  autoKnacker: boolean;
  /** Le commis commande lui-même l'eau et le grain quand les réserves baissent. */
  staffRestock: boolean;
  /** Graphismes allégés pour les petites machines (par défaut : seulement sur les petits téléphones). */
  lowGraphics?: boolean;
  /** Seuil (en % de la cuve) sous lequel l'eau est rachetée automatiquement. */
  autoWaterThreshold: number;
  autoWholesale: boolean;
  autoWholesaleThreshold: number;
  labels: boolean;
  /** Renards et buses attaquent de temps en temps. */
  predators: boolean;
  /** Être prévenu quand un joueur lance un défi à Cocotte War. */
  warCalls: boolean;
  /** Repasser en vitesse normale quand un prédateur surgit. */
  predatorSlowdown: boolean;
}

/** L'endroit de la ferme : position (au centième de degré) et noms à afficher. */
export interface FarmPlace {
  lat: number;
  lon: number;
  /** « Valailles », ou « Près de Kyoto ». */
  name: string;
  /** « Eure, Normandie », ou « Japon ». */
  area: string;
}

/** Ce que la ferme garde de ses batailles (voir sim/warfare.ts). */
export interface WarRecord {
  /** Niveau de chaque préparatif de l'arsenal. */
  up: Record<string, number>;
  trophies: number;
  won: number;
  lost: number;
  /** Victoires d'affilée contre d'autres joueurs. */
  streak: number;
  /** Primes déjà touchées aujourd'hui (jour réel). */
  day: string;
  paid: number;
  /** Les derniers combats, le plus récent d'abord. */
  log: Array<{ foe: string; won: boolean; bot: boolean; at: number }>;
}

export interface GameState {
  version: number;
  farmName: string;
  /** Blason choisi par le joueur (voir config/crests). */
  logo?: string;
  /** Où se trouve la ferme sur la Terre, si le joueur l'a choisi (voir ui/PlacePicker). */
  place?: FarmPlace;
  seed: number;
  rng: number;
  nextId: number;
  clock: {
    /** Temps simulé absolu en secondes (jour 1 à 00:00 = 0). */
    t: number;
    speed: number;
    /** Dernier jour dont la clôture quotidienne a été appliquée. */
    lastClosedDay: number;
    /** Dernier jour où les contrats ont été livrés (17h). */
    lastContractDay: number;
    /** Dernière tranche de dix minutes où le vendeur de poules a fait sa ronde. */
    lastPetTick?: number;
    /** Dernière heure de jeu traitée par les tâches horaires (automatisations). */
    lastHourTick: number;
  };
  money: number;
  xp: number;
  reputation: number;
  /** Jour où la prochaine meute de loups sortira du bois (à partir du niveau 20). */
  wolfDay?: number;
  /** Dernière publicité récompensée regardée (horloge réelle, ms). */
  lastAdAt?: number;
  /** Prix de l'œuf d'or à l'étal, en multiple du cours de l'or (1 = au cours du jour). */
  goldMarkup?: number;
  grain: number;
  /** Litres d'eau dans la cuve. */
  water: number;
  /** Niveaux de la réserve à grain et de la cuve (1..3). */
  grainBin: number;
  waterTank: number;
  /** Consommation des stocks (aujourd'hui et hier) pour estimer l'autonomie. */
  usage: { day: number; grain: number; water: number; lastGrain: number; lastWater: number };
  hens: Hen[];
  buildings: Building[];
  worldEggs: WorldEgg[];
  lots: EggLot[];
  /** La vente de poules pondeuses : volailles en vente, prix fixés par le joueur, surplus envoyé d'office. */
  petShop: {
    birds: Hen[];
    prices: Partial<Record<BreedId, number>>;
    /** Prix des coqs et des jars. */
    malePrices?: Partial<Record<BreedId, number>>;
    /** Vendeur embauché (salaire quotidien) ; il remet des volailles en vitrine si restock est coché. */
    seller?: boolean;
    restock?: boolean;
    /** Poules qu'il laisse toujours à la ferme. */
    keep?: number;
    /** De même pour les oies. */
    keepGeese?: number;
    /** La sorte de volaille qu'il met en vente d'abord (ou seule, en mode automatique). */
    priority?: { breed: BreedId; male: boolean };
    /** L'option achetée, et si elle est en marche : il gère seul la vente de cette race, commandes et camions compris. */
    autoBought?: boolean;
    autoOn?: boolean;
    /** Le joueur a été prévenu que l'emplacement est disponible. */
    announced?: boolean;
    soldDay?: number;
    soldToday?: number;
  };
  petCustomers: Customer[];
  birdOrders: BirdOrder[];
  birdLoad: BirdLoad | null;
  /** Les commandes dont le camion attend son tour : un seul à la fois dans la parcelle. */
  birdQueue: number[];
  /** Le camion précédent sort de la parcelle à reculons, jusqu'à cet instant. */
  truckOutAt?: number;
  /** Parcelles possédées, clé "col,row". */
  parcels: string[];
  /** Niveau d'herbe 0..1 pour chaque case (W*H). */
  grass: number[];
  prices: Record<EggType, number>;
  market: {
    trend: Record<EggType, number>;
    grainIndex: number;
    palletDay: number;
    pallets: number;
    /** Élan de la tendance de chaque type d'œuf (variation lissée d'un jour à l'autre). */
    vel?: Partial<Record<EggType, number>>;
    /** Cours du marché jour après jour (prix de référence de chaque type, dans l'ordre EGG_ORDER). */
    history?: Array<{ d: number; p: number[] }>;
    /** Clients perdus aujourd'hui à cause de l'attente (jour de référence lostDay). */
    lost?: number;
    lostDay?: number;
  };
  customers: Customer[];
  orders: Order[];
  contracts: Contract[];
  workers: Worker[];
  /**
   * Clôtures sur les lignes de la grille : fenceH[z * W + x] = arête horizontale sur la ligne z
   * (entre les cases (x, z-1) et (x, z)) ; fenceV[z * (W + 1) + x] = arête verticale sur la ligne x.
   * 0 rien, 1 grillage, 2 renforcé, 3 portail, 4 grillage troué.
   */
  fenceH: number[];
  fenceV: number[];
  robots: Robot[];
  /** Lots de poules commandés, livrés en camion au portail. */
  deliveries: Delivery[];
  /** Volailles mortes qui attendent l'équarrisseur, et son passage en cours. */
  carcasses: Carcass[];
  knacker: KnackerVisit | null;
  /** Jour à partir duquel les très vieilles poules peuvent mourir (partie d'avant l'équarrissage). */
  elderDay?: number;
  /** Œufs d'or en réserve (ils ne vont pas au stockage : on les vend au collectionneur). */
  goldEggs?: number;
  /** Œufs légendaires en réserve, en attendant qu'on les vende au collectionneur. */
  legendEggs?: number;
  dog: GuardDog | null;
  /** Concours agricole : catégorie, inscription, palmarès. */
  show: ShowState;
  /** Prêts en cours. */
  loans: Loan[];
  /** Prédateurs présents (non sauvegardés, comme les clients de passage). */
  predators: Predator[];
  /** Instant de la dernière attaque (espacement des apparitions). */
  lastPredatorT: number;
  finance: {
    days: DayFinance[];
    log: LogEntry[];
  };
  stats: Stats;
  missionIndex: number;
  missionsDone: string[];
  tutorial: { step: number; done: boolean };
  /** Temps ×2 offert : ce qu'il en reste, s'il est en marche, et l'attente avant le prochain une fois épuisé. */
  boost: { left: number; wait: number; on: boolean };
  /** Temps ×3 gagné en regardant une publicité : ce qu'il en reste, et s'il est en marche. */
  turbo: { left: number; on: boolean };
  settings: Settings;
  /** Cocotte War : l'arsenal, les trophées et le palmarès de la ferme. */
  war: WarRecord;
  /** Le cours de la Cocotte et les parts du joueur. */
  invest: Invest;
  /** Horodatage réel de la dernière sauvegarde (ms). */
  savedAt: number;
  unlockedSeen: string[];
}

export type GameEvent =
  | { kind: 'eggLaid'; eggId: number; x: number; z: number; ground: boolean }
  | { kind: 'eggsCollected'; count: number; x: number; z: number }
  | { kind: 'sale'; amount: number; qty: number; x: number; z: number; channel: IncomeCat }
  /** Commande partie chez le client (auto : d'elle-même, dès que le stock a suffi). */
  | { kind: 'orderDelivered'; id: number; client: string; type: EggType; qty: number; amount: number; auto: boolean }
  | { kind: 'boost'; state: 'ready' | 'over' }
  /** Le temps ×3 est épuisé. */
  | { kind: 'turboOver' }
  | { kind: 'money'; amount: number; x: number; z: number; label?: string }
  | { kind: 'purchase'; amount: number; label: string }
  | { kind: 'build'; buildingId: number }
  | { kind: 'upgrade'; buildingId: number }
  | { kind: 'demolish'; buildingId: number; x: number; z: number }
  | { kind: 'parcel'; key: string }
  /** `from` : la poule qu'on voyait déjà sortir du tuyau du couvoir. */
  | { kind: 'henArrived'; henId: number; from?: number }
  | { kind: 'hatch'; count: number; x: number; z: number }
  | { kind: 'showResult'; result: ShowResult }
  | { kind: 'incubated'; count: number; x: number; z: number }
  | { kind: 'crow'; x: number; z: number }
  | { kind: 'grownUp'; henId: number }
  /** La poule légendaire se relève, ou pond : gerbe d'éclats. */
  | { kind: 'phoenix'; x: number; z: number; big: boolean }
  | { kind: 'workerArrived'; workerId: number; x: number; z: number }
  | { kind: 'henGone'; henId: number; reason: 'died' | 'sold' | 'escaped' | 'moved' }
  | { kind: 'fence'; placed: number }
  | { kind: 'customerMood'; customerId: number; mood: CustomerMood }
  | { kind: 'levelUp'; level: number }
  | { kind: 'mission'; id: string; title: string; money: number }
  | { kind: 'notify'; text: string; tone: 'info' | 'good' | 'warn' | 'bad'; about?: Subject; action?: NotifyAction }
  | { kind: 'newDay'; day: number }
  | { kind: 'cluck'; henId: number }
  | { kind: 'predatorSpawn'; id: number; species: PredatorSpecies; x: number; z: number }
  /** Coup de feu : `by` = id du salarié, -1 pour le joueur. */
  | { kind: 'shot'; by: number; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; hit: boolean }
  | { kind: 'predatorHit'; id: number; species: PredatorSpecies; x: number; y: number; z: number; killed: boolean }
  | { kind: 'henTaken'; henId: number; species: PredatorSpecies; x: number; z: number }
  | { kind: 'henRescued'; henId: number; x: number; z: number }
  | { kind: 'eggRotten'; x: number; z: number }
  | { kind: 'dogBark'; x: number; z: number };

export interface ActionResult {
  ok: boolean;
  reason?: string;
}

/** Résultat d'un concours (affiché dans une fenêtre). */
export interface ShowResult {
  day: number;
  tier: number;
  place: number;
  prize: number;
  henId: number;
  henName: string;
  breed: BreedId;
  score: number;
  /** Tous les concurrents, du premier au dernier. */
  ranking: Array<{ name: string; farm: string; breed: BreedId; score: number; mine: boolean }>;
  promoted: boolean;
  auto: boolean;
}
