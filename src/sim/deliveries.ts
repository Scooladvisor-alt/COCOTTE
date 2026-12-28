// Livraisons de poules par le camion du couvoir. Plusieurs lots commandés ensemble arrivent en
// convoi (jusqu'à trois camions garés l'un derrière l'autre le long du trottoir). Une fois garé,
// chaque camion lève un gros tuyau qui enjambe la place et la clôture et retombe dans le pré : les
// poules y sont aspirées une à une et propulsées jusque dans l'herbe. Tout l'horaire se lit sur le
// temps simulé : la simulation crée chaque poule à l'instant où le rendu la montre se poser
// (render/delivery.ts et render/hatcheryTruck.ts).
import { BIRD_ORDERS, DELIVERY, TRUCK_BAY, TRUCK_COURT, WORLD } from '../config/balance';
import { pickSkin } from '../config/breeds';
import { FIRST_HATCH_X, penHatch } from '../config/buildings';
import { GATE, canStand, cellIndex, isWalkable, lineClear, planPath, rt } from './core';
import type { Delivery, GameState } from './types';

/** Voie côté ferme (on roule à droite : vers l'ouest). */
export const TRUCK_LANE = WORLD.ROAD_Z - WORLD.ROAD_HALF / 2;

/** Juste derrière le portail (les volailles rendues par la boutique rentrent par là). */
export const GATE_IN: [number, number] = [GATE.x + 0.5, GATE.z + 0.6];

export function pathLength(p: Array<[number, number]>) {
  let l = 0;
  for (let i = 1; i < p.length; i++) l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  return l;
}

// ------------------------------------------------------- Le camion du revendeur ----
/** Ligne du camion garé, arrière de la caisse et pied de sa rampe (côté portail). */
export const TRUCK_Z = BIRD_ORDERS.yardZ;
export const TRUCK_REAR = BIRD_ORDERS.rearX;
export const RAMP_FOOT = TRUCK_REAR + 1.1;
/** Un bâtiment (d'une ancienne partie) gêne-t-il l'entrée du camion ? */
export function truckBlockedBy(s: GameState) {
  const r = rt(s);
  for (const A of [TRUCK_BAY, TRUCK_COURT])
    for (let z = A.z0; z <= A.z1; z++)
      for (let x = A.x0; x <= A.x1; x++) {
        const id = r.occupant[cellIndex(x, z)];
        if (id >= 0) return id;
      }
  // ... ou la sortie d'une trappe des parcs
  const shop = s.buildings.find((b) => b.type === 'petshop');
  if (shop)
    for (const goose of [false, true])
      for (const z of [28, 29]) {
        const id = r.occupant[cellIndex(Math.floor(penHatch(shop.level, goose).hatch), z)];
        if (id >= 0) return id;
      }
  return -1;
}
/** Le milieu du passage entre les deux grillages (couloir ou sas de la trappe). */
const LANE_Z = 30.52;
/** Juste derrière la trappe, puis le coin de la cour d'où l'on rejoint la rampe sans frôler le camion. */
const INSIDE_Z = 29.4;
const COURT: [number, number] = [78.5, 26.4];
const BOARD_SPEED = 1.8;
/** Où donne le couloir d'un parc : tout droit si le parc longe la parcelle, sinon à la première trappe. */
const hatchOf = (x: number) => Math.max(x, FIRST_HATCH_X);
/**
 * Trajet d'une volaille depuis la trappe de son parc : le passage entre les deux grillages, la trappe de la
 * parcelle, la cour, puis la rampe. Elle ne sort jamais à découvert.
 */
export function boardPath(x: number, z: number): Array<[number, number]> {
  const hx = hatchOf(x);
  return [[x, z], [x, LANE_Z], ...(hx !== x ? [[hx, LANE_Z] as [number, number]] : []), [hx, INSIDE_Z], COURT, [RAMP_FOOT, TRUCK_Z], [TRUCK_REAR, TRUCK_Z], [TRUCK_REAR - 0.5, TRUCK_Z]];
}
/** Le même trajet, qui contourne ce qui encombre la parcelle (bâtiments, arbres, camion). */
export function boardRoute(s: GameState, x: number, z: number): Array<[number, number]> {
  const base = boardPath(x, z);
  const hx = hatchOf(x);
  const way = planPath(s, hx, INSIDE_Z, COURT[0], COURT[1], 0.16, 'human');
  if (!way || way.length <= 2) return base;
  const i = base.indexOf(COURT);
  const detour: Array<[number, number]> = [];
  for (let k = 0; k + 1 < way.length - 2; k += 2) detour.push([way[k], way[k + 1]]);
  return [...base.slice(0, i), ...detour, ...base.slice(i)];
}
export const routeTime = (route: Array<[number, number]>) => pathLength(route) / BOARD_SPEED;
/** Quand la volaille a passé la trappe de la parcelle (secondes après son départ). */
export const hatchTime = (x: number) => (Math.abs(hatchOf(x) - x) + 2.2) / BOARD_SPEED;
/** Hauteur de la volaille sur la rampe, à la fraction k de son trajet (0 au sol, 1 dans le camion). */
export function rampProgress(route: Array<[number, number]>, k: number) {
  const total = pathLength(route);
  const up = RAMP_FOOT - TRUCK_REAR;
  return Math.max(0, Math.min(1, (k * total - (total - up - 0.5)) / up));
}

/** Point du trajet à la fraction k (0 → 1) et direction de marche. */
export function alongPath(p: Array<[number, number]>, k: number): { x: number; z: number; dx: number; dz: number } {
  let rest = Math.max(0, Math.min(1, k)) * pathLength(p);
  for (let i = 1; i < p.length; i++) {
    const [ax, az] = p[i - 1];
    const [bx, bz] = p[i];
    const seg = Math.hypot(bx - ax, bz - az);
    if (rest <= seg || i === p.length - 1) {
      const u = seg > 0 ? Math.min(1, rest / seg) : 1;
      return { x: ax + (bx - ax) * u, z: az + (bz - az) * u, dx: (bx - ax) / (seg || 1), dz: (bz - az) / (seg || 1) };
    }
    rest -= seg;
  }
  const [x, z] = p[p.length - 1];
  return { x, z, dx: 0, dz: -1 };
}

// ------------------------------------------------------- Le camion du couvoir ----
/** Où se gare le camion n° slot d'un convoi de n : le dernier devant la place, les autres plus loin, à l'ouest. */
export const truckStopX = (slot: number, n = 1) => DELIVERY.stopX - DELIVERY.spacing * Math.max(0, n - 1 - slot);
export const parkX = (d: Delivery) => d.x ?? truckStopX(0);
/** Le pied du tuyau, sur le camion garé (il roule vers l'ouest : son arrière est à l'est). */
export const turretX = (d: Delivery) => parkX(d) + DELIVERY.turret;

/** Le tuyau est en place : la première poule est aspirée ; puis une toutes les henGap s. */
export const suckAt = (d: Delivery, i: number) => d.eta + DELIVERY.deploy + 0.2 + i * DELIVERY.henGap;
/** Instant où la i-ème poule se pose dans l'herbe (la simulation la crée alors). */
export const arriveAt = (d: Delivery, i: number) => suckAt(d, i) + DELIVERY.fly + DELIVERY.drop;
/** La dernière poule est sortie : le tuyau se replie. */
export const foldAt = (d: Delivery) => arriveAt(d, d.count - 1) + 0.5;
/** Tuyau replié sur le toit. */
export const unloadEnd = (d: Delivery) => foldAt(d) + DELIVERY.fold + 0.3;
/** Départ du camion (le convoi repart ensemble, le camion de tête d'abord). */
export const leaveAt = (d: Delivery) => d.leave ?? unloadEnd(d);
/** Le tuyau, de 0 (replié sur le toit) à 1 (posé dans le pré). */
export function pipeOut(d: Delivery, t: number) {
  if (t >= foldAt(d)) return Math.max(0, 1 - (t - foldAt(d)) / DELIVERY.fold);
  return Math.max(0, Math.min(1, (t - d.eta) / DELIVERY.deploy));
}

const frac = (x: number) => x - Math.floor(x);
/** Plumage de la i-ème poule du lot, fixé d'avance : c'est la même dans le tuyau et dans le pré. */
export const deliverySkin = (d: Delivery, i: number) => pickSkin(d.breed, frac(Math.sin(d.id * 12.9898 + i * 78.233) * 43758.5453));
export const birdSeed = (d: Delivery, i: number) => 1e7 + d.id * 200 + i;

/** Direction du tuyau au-dessus du pré (du camion vers le point de chute). */
function pipeDir(d: Delivery): [number, number] {
  const [x, z] = d.to!;
  const dx = x - turretX(d);
  const dz = z - TRUCK_LANE;
  const l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l];
}
/** Où se pose la i-ème poule : en éventail devant la bouche du tuyau, jamais deux de suite au même endroit. */
export function landing(s: GameState, d: Delivery, i: number): [number, number] {
  const [x, z] = d.to!;
  const [ux, uz] = pipeDir(d);
  const a = (frac(i * 0.618034 + d.id * 0.37) - 0.5) * 2.3;
  const r = 0.85 + frac(i * 0.7548 + d.id * 0.21) * 0.75;
  const lx = x + (ux * Math.cos(a) - uz * Math.sin(a)) * r;
  const lz = z + (ux * Math.sin(a) + uz * Math.cos(a)) * r;
  return lineClear(s, x, z, lx, lz) ? [lx, lz] : [x, z];
}

/** La place est-elle dégagée autour de la bouche du tuyau ? */
function pipeRoom(s: GameState, x: number, z: number) {
  if (!canStand(s, x, z, 0.3)) return false;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    if (!isWalkable(s, x + Math.cos(a) * 0.85, z + Math.sin(a) * 0.85)) return false;
  }
  return true;
}
/**
 * Le point de chute du tuyau : dans l'herbe, pas trop loin de la clôture, dégagé, sans bâtiment sous la fin
 * du tuyau, à l'écart des tuyaux voisins, et d'où l'on rejoint à pied le reste de la ferme.
 */
export function pipeSpot(s: GameState, d: Delivery): [number, number] {
  const tx = turretX(d);
  const others = s.deliveries.filter((o) => o !== d && o.to).map((o) => o.to!);
  const spots: Array<{ x: number; z: number; cost: number }> = [];
  for (let z = 28.5; z >= 20; z -= 0.5)
    for (let x = tx - 8; x <= tx + 8; x += 0.5) {
      const dz = TRUCK_LANE - z;
      if (Math.hypot(x - tx, dz) > DELIVERY.reach + (z > 26 ? 1 : 0)) continue;
      if (others.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 3.2)) continue;
      if (!pipeRoom(s, x, z)) continue;
      let cost = Math.abs(x - tx + 0.6) + Math.abs(z - 26.8) * 1.1;
      // ce que le tuyau survole avant de redescendre, et la place pour se poser devant
      for (let q = z + 0.6; q < 30; q += 0.5) if (!isWalkable(s, x + ((tx - x) * (q - z)) / dz, q)) cost += 5;
      const ux = (x - tx) / Math.hypot(x - tx, dz);
      const uz = -dz / Math.hypot(x - tx, dz);
      for (const a of [-0.9, 0, 0.9]) if (!lineClear(s, x, z, x + (ux * Math.cos(a) - uz * Math.sin(a)) * 1.6, z + (ux * Math.sin(a) + uz * Math.cos(a)) * 1.6)) cost += 2;
      spots.push({ x, z, cost });
    }
  spots.sort((a, b) => a.cost - b.cost);
  let tries = 0;
  for (const p of spots) {
    if (planPath(s, GATE_IN[0], GATE_IN[1], p.x, p.z)) return [p.x, p.z];
    if (++tries > 40) break;
  }
  return [GATE_IN[0], GATE_IN[1] - 0.6];
}

/**
 * Place un nouveau camion : il rejoint le convoi en préparation s'il reste une place et qu'il
 * n'est pas encore arrivé ; sinon un nouveau convoi part après le précédent.
 */
export function scheduleTruck(s: GameState): Pick<Delivery, 'eta' | 'slot' | 'wave'> {
  const t = s.clock.t;
  const lastWave = s.deliveries.reduce((a, d) => Math.max(a, d.wave ?? 0), 0);
  const wave = s.deliveries.filter((d) => (d.wave ?? 0) === lastWave);
  const head = wave.find((d) => (d.slot ?? 0) === 0);
  if (head && wave.length < DELIVERY.slots && head.eta - t > DELIVERY.joinMargin) {
    // (commandé après coup, il vient quand même du bout de la route)
    const last = wave.reduce((a, d) => Math.max(a, d.eta), 0);
    return { eta: Math.max(last + DELIVERY.convoyGap, t + DELIVERY.delay - 2), slot: wave.length, wave: lastWave };
  }
  // le convoi précédent doit être reparti (et hors de vue) avant que le suivant se gare
  // (l'équarrisseur se gare au même endroit : on attend aussi qu'il soit reparti)
  const gone = s.deliveries.reduce((a, d) => Math.max(a, leaveAt(d) + DELIVERY.drive + 1), s.knacker ? s.knacker.until + DELIVERY.drive + 1 : 0);
  return { eta: Math.max(t + DELIVERY.delay, gone + DELIVERY.drive), slot: 0, wave: lastWave + 1 };
}

/** Le convoi repart quand tous ses camions sont vidés : le camion de tête d'abord. */
export function syncWaveLeave(s: GameState, wave: number) {
  const members = s.deliveries.filter((d) => (d.wave ?? 0) === wave);
  const end = members.reduce((a, d) => Math.max(a, unloadEnd(d)), 0);
  for (const d of members) d.leave = end + (d.slot ?? 0) * DELIVERY.convoyGap;
}
/** Un camion de plus dans le convoi : chacun avance d'une place, le nouveau se gare derrière eux. */
export function parkWave(s: GameState, wave: number) {
  const members = s.deliveries.filter((d) => (d.wave ?? 0) === wave);
  for (const d of members) d.x = truckStopX(d.slot ?? 0, members.length);
}
