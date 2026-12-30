// Cocotte War : ce que chaque ferme amène au combat, et tous les réglages de la bataille.
// Une armée est tirée de la vraie ferme (ses poules, ses commis, ses bâtiments) puis envoyée à l'adversaire
// sous une forme compacte. Rien de ce qui arrive du réseau n'est pris pour argent comptant : cleanRoster
// refuse ou ramène dans les limites du jeu tout ce qui n'y est pas.
import { WORLD, clamp } from '../config/balance';
import { BLACK_SKIN, BREEDS, BREED_ORDER, GOLD_SKIN, LEGEND_SKIN, isGoose } from '../config/breeds';
import { BUILDINGS, sizeOf } from '../config/buildings';
import { femName } from '../config/staff';
import { crestOf } from '../config/crests';
import { farmLevel } from '../sim/economy';
import { geneTotal, genesOf } from '../sim/genetics';
import type { BreedId, BuildingType, GameState, WorkerRole } from '../sim/types';

/** À augmenter dès que le combat change : deux joueurs ne s'affrontent qu'avec les mêmes règles. */
export const WAR_VERSION = 1;

export type Side = 0 | 1;
/** `farm` : toutes les forces de chaque ferme ; `even` : autant de poules et de tireurs des deux côtés. */
export type WarMode = 'farm' | 'even';

/** L'arsenal : préparatifs achetés avec l'argent de la ferme, gardés pour toutes les batailles. */
export const ARSENAL = [
  { id: 'training', name: 'Entraînement des poules', effect: 'Coups de bec et d’ergot plus forts', per: 0.06 },
  { id: 'armour', name: 'Casques renforcés', effect: 'Vos poules et vos commis tiennent plus longtemps', per: 0.06 },
  { id: 'rifles', name: 'Cartouches de gros sel', effect: 'Les fusils touchent plus fort', per: 0.08 },
  { id: 'walls', name: 'Poulaillers blindés', effect: 'Vos bâtiments résistent mieux', per: 0.1 },
  { id: 'barn', name: 'Réserve de guerre', effect: 'Vos coups spéciaux reviennent plus vite', per: 0.06 },
] as const;
export type ArsenalId = (typeof ARSENAL)[number]['id'];
export const ARSENAL_MAX = 10;
/** Prix du niveau suivant (centimes) : de 300 € à environ 30 000 €. */
export const arsenalPrice = (level: number) => Math.round((30_000 * 1.67 ** level) / 1000) * 1000;

/** Les rôles de l'équipe, dans l'ordre où ils voyagent sur le réseau. */
export const WAR_ROLES: WorkerRole[] = ['farmhand', 'gardener', 'caretaker', 'seller'];

/** Une volaille : [graine de son allure, race, 1 mâle + 2 noire + 4 dorée + 8 légendaire, plumage, étoiles (3 à 15)]. */
export type BirdRow = [number, number, number, number, number];
/** Un bâtiment : [type, niveau, x, z, orientation]. */
export type BuildRow = [number, number, number, number, number];
/** Un salarié : [métier, allure, 1 si c'est une femme]. */
export type ManRow = [number, number, number];

export interface Roster {
  name: string;
  logo: string;
  level: number;
  parcels: string[];
  buildings: BuildRow[];
  birds: BirdRow[];
  men: ManRow[];
  up: number[];
}

export const MAX_BIRDS = 1500;
const MAX_BUILDINGS = 260;
const MAX_MEN = 12;
/** De quoi se battre : au moins un poulailler et quelques volailles adultes. */
export const MIN_BIRDS = 5;

/** Les bâtiments posés sur l'herbe de la ferme (l'étal et la vente de poules restent au bord de la route). */
export const WAR_BUILDINGS: BuildingType[] = ['coop', 'goosehouse', 'nest', 'feeder', 'drinker', 'storage', 'dustbath', 'compost', 'gooseincubator', 'pond', 'tree', 'bush', 'nursery', 'fountain', 'flowerbed', 'scarecrow', 'forest', 'meadow', 'garden'];
export const isCoop = (t: BuildingType) => t === 'coop' || t === 'goosehouse';

/** Solidité d'un bâtiment (0 : il ne se détruit pas, comme une mare ou un arbre). */
export function toughness(type: BuildingType, level: number): number {
  switch (type) {
    case 'coop':
      return 2100 + 420 * level;
    case 'goosehouse':
      return 2000 + 350 * level;
    case 'storage':
      return 620 + 130 * level;
    case 'nursery':
      return 620 + 120 * level;
    case 'fountain':
      return 420;
    case 'nest':
      return 170 + 40 * level;
    case 'compost':
      return 160;
    case 'feeder':
    case 'drinker':
      return 90 + 30 * level;
    case 'gooseincubator':
      return 140;
    case 'dustbath':
      return 90;
    case 'scarecrow':
      return 70;
    case 'flowerbed':
      return 50;
    default:
      return 0;
  }
}

const int = (v: unknown, lo: number, hi: number, def = lo) => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v), lo, hi) : def);

/** L'armée d'une ferme, telle qu'elle est en ce moment. Les jeunes restent à l'abri. */
export function rosterOf(s: GameState): Roster {
  const birds: BirdRow[] = s.hens
    .filter((h) => !h.young && !h.ship)
    .slice(0, MAX_BIRDS)
    .map((h) => [h.id, Math.max(0, BREED_ORDER.indexOf(h.breed)), (h.rooster ? 1 : 0) + (h.black ? 2 : 0) + (h.golden ? 4 : 0) + (h.legendary ? 8 : 0), h.skin ?? 0, geneTotal(genesOf(h))]);
  const buildings: BuildRow[] = s.buildings
    .filter((b) => WAR_BUILDINGS.includes(b.type) && b.hostId === undefined)
    .slice(0, MAX_BUILDINGS)
    .map((b) => [WAR_BUILDINGS.indexOf(b.type), b.level, b.x, b.z, b.rot ?? 0]);
  return {
    name: s.farmName.slice(0, 32),
    logo: crestOf(s.logo).id,
    level: farmLevel(s),
    parcels: [...s.parcels],
    buildings,
    birds,
    men: s.workers.slice(0, MAX_MEN).map((w) => [WAR_ROLES.indexOf(w.role), w.look, femName(w.name) ? 1 : 0]),
    up: ARSENAL.map((a) => s.war.up[a.id] ?? 0),
  };
}

/** Pourquoi cette ferme ne peut pas encore se battre (null si elle est prête). */
export function unfit(r: Roster): string | null {
  if (!r.buildings.some((b) => isCoop(WAR_BUILDINGS[b[0]]))) return 'Il vous faut au moins un poulailler à défendre.';
  if (r.birds.length < MIN_BIRDS) return `Il vous faut au moins ${MIN_BIRDS} volailles adultes pour partir au combat.`;
  return null;
}

/** Relit l'armée reçue d'un autre joueur. Null si elle ne tient pas debout. */
export function cleanRoster(raw: unknown): Roster | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
  const name = cleanName(o.name);
  if (!name) return null;
  const parcels = [...new Set(list(o.parcels, 12).filter((p): p is string => typeof p === 'string' && /^\d,\d$/.test(p)))].filter((p) => {
    const [c, r] = p.split(',').map(Number);
    return c < WORLD.COLS && r < WORLD.ROWS;
  });
  if (!parcels.length) return null;
  const owned = new Set(parcels);
  const parcelAt = (x: number, z: number) => `${Math.floor(x / WORLD.PARCEL)},${Math.floor((z - WORLD.Z0) / WORLD.PARCEL)}`;
  const taken = new Set<string>();
  const buildings: BuildRow[] = [];
  for (const b of list(o.buildings, MAX_BUILDINGS)) {
    if (!Array.isArray(b)) continue;
    const t = int(b[0], -1, WAR_BUILDINGS.length - 1, -1);
    if (t < 0) continue;
    const type = WAR_BUILDINGS[t];
    const level = int(b[1], 1, BUILDINGS[type].levels.length);
    const rot = int(b[4], 0, 3);
    const { w, d } = sizeOf(type, level, rot);
    const x = int(b[2], 0, WORLD.PARCEL * WORLD.COLS, -1);
    const z = int(b[3], WORLD.Z0, WORLD.Z0 + WORLD.PARCEL * WORLD.ROWS, -999);
    // (sur sa ferme, et jamais l'un dans l'autre)
    const cells: string[] = [];
    let ok = x >= 0 && z >= WORLD.Z0;
    for (let j = 0; ok && j < d; j++)
      for (let i = 0; i < w; i++) {
        const key = `${x + i},${z + j}`;
        if (!owned.has(parcelAt(x + i, z + j)) || taken.has(key)) ok = false;
        cells.push(key);
      }
    if (!ok) continue;
    for (const c of cells) taken.add(c);
    buildings.push([t, level, x, z, rot]);
  }
  const birds: BirdRow[] = [];
  for (const b of list(o.birds, MAX_BIRDS)) {
    if (!Array.isArray(b)) continue;
    const breed = int(b[1], 0, BREED_ORDER.length - 1);
    const flags = int(b[2], 0, 15);
    birds.push([int(b[0], 0, 2_000_000_000), breed, flags, int(b[3], 0, Math.max(0, (BREEDS[BREED_ORDER[breed]].skins?.length ?? 1) - 1)), int(b[4], 3, 15, 9)]);
  }
  // une seule légendaire et quelques poules d'or au plus : au-delà, ce ne sont que des poules ordinaires
  let legends = 0;
  let golds = 0;
  for (const b of birds) {
    if (b[2] & 8 && ++legends > 5) b[2] &= ~8;
    if (b[2] & 4 && ++golds > 40) b[2] &= ~4;
  }
  const men: ManRow[] = list(o.men, MAX_MEN)
    .filter((m): m is unknown[] => Array.isArray(m))
    .map((m) => [int(m[0], 0, WAR_ROLES.length - 1), int(m[1], 0, 1_000_000), int(m[2], 0, 1)]);
  const up = list(o.up, ARSENAL.length);
  const r: Roster = { name, logo: crestOf(typeof o.logo === 'string' ? o.logo : undefined).id, level: int(o.level, 1, 999), parcels, buildings, birds, men, up: ARSENAL.map((_, i) => int(up[i], 0, ARSENAL_MAX, 0)) };
  return unfit(r) ? null : r;
}

/** Un nom de ferme reçu du réseau : court, sur une ligne, sans caractère de mise en forme. */
export function cleanName(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  // eslint-disable-next-line no-control-regex
  const n = v.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>]/g, '').trim().slice(0, 32);
  return n.length ? n : null;
}

export const breedOf = (b: BirdRow): BreedId => BREED_ORDER[b[1]];
export const skinOfRow = (b: BirdRow) => (b[2] & 8 ? LEGEND_SKIN : b[2] & 4 ? GOLD_SKIN : b[2] & 2 ? BLACK_SKIN : b[3]);

/** La force d'une volaille : ce qu'elle encaisse, ce que vaut son coup de bec. */
export function birdStats(b: BirdRow): { hp: number; dmg: number; speed: number; r: number } {
  const male = !!(b[2] & 1);
  const goose = isGoose(breedOf(b));
  let hp = goose ? (male ? 130 : 105) : male ? 90 : 46;
  let dmg = goose ? (male ? 13 : 10) : male ? 11 : 6;
  const speed = goose ? 2.1 : 2.6;
  // (neuf étoiles en tout : la moyenne)
  const k = 1 + (b[4] - 9) * 0.03;
  if (b[2] & 2) {
    hp *= 1.8;
    dmg *= 1.6;
  }
  if (b[2] & 4) {
    hp *= 2.6;
    dmg *= 2;
  }
  if (b[2] & 8) {
    hp = 700;
    dmg = 34;
  }
  return { hp: Math.round(hp * k), dmg: Math.round(dmg * k * 10) / 10, speed, r: goose ? 0.3 : b[2] & 8 ? 0.34 : 0.21 };
}

/** La puissance d'une armée, pour se situer avant d'accepter un défi. */
export function power(r: Roster): number {
  let p = 0;
  for (const b of r.birds) {
    const { hp, dmg } = birdStats(b);
    p += Math.sqrt(hp * dmg);
  }
  p *= Math.sqrt((1 + r.up[0] * ARSENAL[0].per) * (1 + r.up[1] * ARSENAL[1].per));
  for (const m of r.men) p += m[0] <= 1 ? 90 : 45;
  return Math.round(p);
}

/** Réglages de la bataille (durées en pas de simulation : dix par seconde). */
export const WAR = {
  HZ: 10,
  /** On se regarde à travers le grillage, puis il tombe. */
  COUNTDOWN: 60,
  /** Le temps que les grillages touchent le sol. */
  FALL: 9,
  /** Après trois minutes, les coups portent de plus en plus fort ; à cinq minutes, la plus vaillante gagne. */
  SUDDEN: 1800,
  END: 3000,
  /** Volailles sur le terrain en même temps, par ferme : les autres attendent leur tour au poulailler. */
  FIELD: 140,
  /** Un poulailler lâche une volaille tous les… */
  RELEASE: 5,
  /**
   * Les volailles assommées se remettent au poulailler puis ressortent toutes ensemble : la porte s'ouvre
   * WAVE pas après la première. Celles qui viennent de tomber (BREATH) attendent la sortie suivante.
   */
  WAVE: 150,
  BREATH: 20,
  LANE: 6,
  MARGIN: 3,
  /** Contre un mur, une poule gratte plus qu'elle ne frappe. */
  VS_WALL: 0.9,
  RIFLE: { hp: 230, dmg: 34, range: 8.5, cool: 15, speed: 1.9 },
  EGGER: { hp: 190, dmg: 13, range: 6, cool: 12, speed: 1.9, splash: 1.1 },
  HEALER: { hp: 190, heal: 1.1, range: 3.2, speed: 2 },
  FOX: { hp: 260, dmg: 60, speed: 4.4, cool: 7, life: 95, scare: 3.6 },
  ENERGY: { start: 35, max: 100, perTick: 0.17, ko: 0.7, wall: 6, coop: 18 },
} as const;

/** Fois où une volaille assommée peut revenir : une petite ferme se relève plus souvent qu'une grande. */
export const livesOf = (birds: number) => clamp(Math.round(7.5 - Math.sqrt(birds) / 4.5), 1, 7);

/** Les coups spéciaux. `aim` : on touche le terrain pour dire où. */
export const POWERS = [
  { id: 'eggs', name: 'Pluie d’œufs', effect: 'Une volée d’œufs pourris tombe où vous touchez', cost: 35, wait: 70, aim: true },
  { id: 'crow', name: 'Cocorico', effect: 'Vos troupes courent et frappent plus fort pendant 8 secondes', cost: 40, wait: 110, aim: false },
  { id: 'grain', name: 'Ration de grain', effect: 'Toutes vos troupes reprennent des forces', cost: 45, wait: 130, aim: false },
  { id: 'fox', name: 'Lâcher le renard', effect: 'Un renard sème la panique où vous touchez', cost: 55, wait: 160, aim: true },
] as const;
export type PowerId = (typeof POWERS)[number]['id'];

/** À armes égales : autant de volailles et de salariés de chaque côté, et l'arsenal reste au placard. */
export function evenOut(a: Roster, b: Roster): [Roster, Roster] {
  const n = Math.min(a.birds.length, b.birds.length);
  const m = Math.min(a.men.length, b.men.length);
  const cut = (r: Roster): Roster => ({ ...r, birds: r.birds.slice(0, n), men: [...r.men].sort((x, y) => x[0] - y[0]).slice(0, m), up: r.up.map(() => 0) });
  return [cut(a), cut(b)];
}
