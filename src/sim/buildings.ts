// Bâtiments : validation de placement, remplissages automatiques, encrassement.
import { AUTO_DOOR, COOP_HYGIENE, GRID_H, GRID_W, GRID_Z0, NATURE, TIME, WORLD, inTruckBay } from '../config/balance';
import { seasonIndex } from './seasons';
import { BUILDINGS, sizeOf, solidCell } from '../config/buildings';
import { GATE, accessCells, cellIndex, facadeCells, cellX, cellZ, coopDoorCells, currentDay, currentHour, fenceValue, hIdx, inGrid, invalidateLayout, isNightHour, isOwnedCell, notify, rt, vIdx, isShelter, isShelterType, birdOf } from './core';
import { coopOccupancy, lvl } from './queries';
import { takeGrain, takeWater } from './stocks';
import type { Building, BuildingType, GameState } from './types';

export interface PlaceCheck {
  ok: boolean;
  reason?: string;
}

/** Parcelle où se trouve un bâtiment : celle de son centre (« colonne,rangée »). */
export function parcelOfBuilding(b: { type: BuildingType; x: number; z: number; level: number; rot?: number }) {
  const { w, d } = sizeOf(b.type, b.level, b.rot ?? 0);
  return `${Math.floor((b.x + w / 2) / WORLD.PARCEL)},${Math.floor((b.z + d / 2 - GRID_Z0) / WORLD.PARCEL)}`;
}

/**
 * Vérifie qu'un bâtiment peut être posé en (x,z) : sur des cases possédées et libres,
 * sans bloquer l'entrée ni l'accès aux autres installations.
 */
export function canPlace(s: GameState, type: BuildingType, x: number, z: number, ignoreId = -1, level = 1, rot = 0): PlaceCheck {
  const def = { ...BUILDINGS[type], ...sizeOf(type, level, rot) };
  const r = rt(s);
  const fp = new Set<number>();
  const solid = new Set<number>();
  for (let j = 0; j < def.d; j++)
    for (let i = 0; i < def.w; i++) {
      const cx = x + i;
      const cz = z + j;
      if (!inGrid(cx, cz) || !isOwnedCell(s, cx, cz)) return { ok: false, reason: 'Hors de votre terrain' };
      if (solidCell(type, i, j)) solid.add(cellIndex(cx, cz));
      const occ = r.occupant[cellIndex(cx, cz)];
      if (occ >= 0 && occ !== ignoreId) return { ok: false, reason: 'Emplacement occupé' };
      if (cx === GATE.x && cz === GATE.z) return { ok: false, reason: 'Laissez l’entrée libre' };
      if (inTruckBay(cx, cz)) return { ok: false, reason: 'Laissez libre le chemin du camion' };
      fp.add(cellIndex(cx, cz));
    }
  // pas de grillage au travers de l'emprise
  for (let j = 0; j < def.d; j++)
    for (let i = 0; i < def.w; i++) {
      if (j > 0 && fenceValue(s, hIdx(x + i, z + j))) return { ok: false, reason: 'Du grillage traverse l’emplacement' };
      if (i > 0 && fenceValue(s, -(vIdx(x + i, z + j) + 1))) return { ok: false, reason: 'Du grillage traverse l’emplacement' };
    }
  // la porte de chaque poulailler et l'avant de chaque pondoir doivent rester dégagés
  for (const b of s.buildings) {
    if (b.id === ignoreId) continue;
    if (isShelter(b) && coopDoorCells(b).some(([cx, cz]) => fp.has(cellIndex(cx, cz)))) return { ok: false, reason: b.type === 'goosehouse' ? 'Devant la porte d’un abri à oies' : 'Devant la porte d’un poulailler' };
    if (b.type === 'nursery' && coopDoorCells(b).some(([cx, cz]) => fp.has(cellIndex(cx, cz)))) return { ok: false, reason: 'Devant le portillon de la poussinière' };
    if (b.type === 'nest' && accessCells(b).some(([cx, cz]) => fp.has(cellIndex(cx, cz)))) return { ok: false, reason: 'Devant un pondoir' };
  }

  // grille praticable hypothétique
  const walk = new Uint8Array(r.owned);
  for (const b of s.buildings) {
    if (b.id === ignoreId || b.type === 'stand') continue;
    const d = sizeOf(b.type, b.level, b.rot);
    for (let j = 0; j < d.d; j++) for (let i = 0; i < d.w; i++) if (inGrid(b.x + i, b.z + j) && solidCell(b.type, i, j)) walk[cellIndex(b.x + i, b.z + j)] = 0;
  }
  for (const i of solid) walk[i] = 0;

  // l'accès du nouveau bâtiment doit exister
  const ownAccess = accessCells({ type, x, z, level, rot }).filter(([ax, az]) => walk[cellIndex(ax, az)]);
  if (def.access !== 'none' && ownAccess.length === 0) return { ok: false, reason: 'Accès bloqué' };
  if (type === 'nest' && !facadeCells({ type, x, z, level, rot }).every(([ax, az]) => inGrid(ax, az) && walk[cellIndex(ax, az)])) return { ok: false, reason: 'L’avant du pondoir doit rester libre' };
  if ((isShelterType(type) || type === 'nursery') && coopDoorCells({ x, z, level, type, rot }).some(([cx, cz]) => inGrid(cx, cz) && !walk[cellIndex(cx, cz)])) return { ok: false, reason: 'La porte doit rester dégagée' };

  // connexité : toutes les installations doivent rester accessibles depuis l'entrée
  const seen = new Uint8Array(GRID_W * GRID_H);
  const q: number[] = [];
  const g = cellIndex(GATE.x, GATE.z);
  if (!walk[g]) return { ok: false, reason: 'Laissez l’entrée libre' };
  seen[g] = 1;
  q.push(g);
  for (let k = 0; k < q.length; k++) {
    const i = q[k];
    const cx = cellX(i);
    const cz = cellZ(i);
    const nb = [
      [cx + 1, cz],
      [cx - 1, cz],
      [cx, cz + 1],
      [cx, cz - 1],
    ];
    for (const [nx, nz] of nb) {
      if (!inGrid(nx, nz)) continue;
      const ni = cellIndex(nx, nz);
      if (walk[ni] && !seen[ni]) {
        seen[ni] = 1;
        q.push(ni);
      }
    }
  }
  const check = (bt: BuildingType, bx: number, bz: number, bl: number, br = 0) => {
    if (BUILDINGS[bt].access === 'none') return true;
    return accessCells({ type: bt, x: bx, z: bz, level: bl, rot: br }).some(([ax, az]) => seen[cellIndex(ax, az)]);
  };
  if (!check(type, x, z, level, rot)) return { ok: false, reason: 'Inaccessible pour les poules' };
  for (const b of s.buildings) {
    if (b.id === ignoreId || b.type === 'stand') continue;
    if (!check(b.type, b.x, b.z, b.level, b.rot)) return { ok: false, reason: `Bloquerait l’accès : ${BUILDINGS[b.type].name.toLowerCase()}` };
  }
  return { ok: true };
}

/** Remplissage automatique (trémies, abreuvoirs raccordés). */
export function autoRefill(s: GameState) {
  for (const b of s.buildings) {
    if (b.type !== 'feeder' && b.type !== 'drinker') continue;
    const L = lvl(b);
    if (!L.auto) continue;
    const missing = L.capacity - b.stock;
    if (missing <= 0.01) continue;
    if (b.type === 'feeder') b.stock += takeGrain(s, missing);
    else b.stock += takeWater(s, missing);
  }
}

/** Le compost et la prairie se repeuplent d'insectes ; la pluie remplit les mares (selon la saison). */
export function compostTick(s: GameState, dt: number) {
  const rain = NATURE.rainBySeason[seasonIndex(s)];
  for (const b of s.buildings) {
    // la fontaine est branchée sur l'eau courante : elle ne se vide jamais
    if (b.type === 'fountain') {
      b.stock = lvl(b).capacity;
      continue;
    }
    if (b.type !== 'compost' && b.type !== 'pond' && b.type !== 'meadow') continue;
    const L = lvl(b);
    const k = b.type === 'pond' ? rain : 1;
    b.stock = Math.min(L.capacity, b.stock + ((L.regen ?? 0) * k * dt) / TIME.DAY);
  }
}

/**
 * Anciennes parties : les poulaillers mesuraient 3 × 2 cases, ils en mesurent 6 × 4. Chacun est
 * reposé là où il tient, au plus près de sa place (trappe au même endroit si possible).
 */
export function refitCoops(s: GameState) {
  const { w, d } = BUILDINGS.coop;
  for (const b of s.buildings) {
    if (b.type !== 'coop') continue;
    invalidateLayout(s);
    // trappe de l'ancien modèle : milieu de la façade de 3 × 2
    const doorX = b.x + 1.5;
    const front = b.z + 2;
    const x0 = Math.round(doorX - w / 2);
    const z0 = front - d;
    let best: [number, number] | null = null;
    let bd = Infinity;
    for (let dz = -12; dz <= 12; dz++)
      for (let dx = -14; dx <= 14; dx++) {
        const dist = Math.hypot(dx, dz * 1.2);
        if (dist >= bd) continue;
        if (canPlace(s, 'coop', x0 + dx, z0 + dz, b.id).ok) {
          bd = dist;
          best = [x0 + dx, z0 + dz];
        }
      }
    if (best) [b.x, b.z] = best;
  }
  invalidateLayout(s);
}

/** Anciennes parties : la réserve à œufs passe de 2 × 2 à 4 × 4 cases, reposée au plus près. */
export function refitStorage(s: GameState) {
  const { w, d } = BUILDINGS.storage;
  for (const b of s.buildings) {
    if (b.type !== 'storage') continue;
    invalidateLayout(s);
    const x0 = Math.round(b.x + 1 - w / 2);
    const z0 = Math.round(b.z + 1 - d / 2);
    let best: [number, number] | null = null;
    let bd = Infinity;
    for (let dz = -12; dz <= 12; dz++)
      for (let dx = -14; dx <= 14; dx++) {
        const dist = Math.hypot(dx, dz);
        if (dist >= bd) continue;
        if (canPlace(s, 'storage', x0 + dx, z0 + dz, b.id).ok) {
          bd = dist;
          best = [x0 + dx, z0 + dz];
        }
      }
    if (best) [b.x, b.z] = best;
  }
  invalidateLayout(s);
}

/** Emprises d'avant la version 14 (façade au sud), pour les niveaux qui prenaient trop de place. */
const LARGE: Partial<Record<BuildingType, Record<number, [number, number]>>> = {
  coop: { 5: [8, 5], 6: [10, 6] },
  nest: { 3: [3, 2] },
  feeder: { 4: [3, 1], 5: [4, 1], 6: [6, 1] },
  drinker: { 4: [3, 1], 5: [4, 1], 6: [6, 1] },
  goosehouse: { 3: [6, 4] },
  nursery: { 2: [10, 8] },
};
/**
 * Anciennes parties : les grands bâtiments prennent moins de cases. Chacun reste dans son ancienne emprise
 * (rien à recouvrir, rien à déplacer) : la porte des abris ne bouge pas, les auges se centrent. Un grand
 * pondoir, qui s'ouvrait des deux côtés, garde sa façade si elle est dégagée, sinon il se retourne ; son
 * dos recule contre l'autre bord. Rend les bâtiments déplacés.
 */
export function refitSmaller(s: GameState, skip: BuildingType[] = []): Building[] {
  const old = (b: Building) => (skip.includes(b.type) ? undefined : LARGE[b.type]?.[b.level]);
  const list = s.buildings.filter((b) => old(b));
  if (!list.length) return [];
  invalidateLayout(s);
  const taken = new Set<number>();
  for (const b of s.buildings) {
    const o = old(b);
    const { w, d } = o ? ((b.rot ?? 0) % 2 ? { w: o[1], d: o[0] } : { w: o[0], d: o[1] }) : sizeOf(b.type, b.level, b.rot);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) if (inGrid(b.x + i, b.z + j) && solidCell(b.type, i, j)) taken.add(cellIndex(b.x + i, b.z + j));
  }
  for (const b of list) {
    const [w0, d0] = old(b)!;
    const { w, d } = sizeOf(b.type, b.level);
    // coin (dans le repère du modèle) où se range la nouvelle emprise
    const lx = Math.floor((w0 - w) / 2);
    let lz = d0 - d;
    const q = (b.rot ?? 0) % 4;
    if (b.type === 'nest') {
      const [wx, wz] = q % 2 ? [d0, w0] : [w0, d0];
      const free = q % 2 ? Array.from({ length: wz }, (_, j) => [q === 1 ? b.x + wx : b.x - 1, b.z + j]) : Array.from({ length: wx }, (_, i) => [b.x + i, q === 0 ? b.z + wz : b.z - 1]);
      const open = free.every(([x, z]) => inGrid(x, z) && isOwnedCell(s, x, z) && !taken.has(cellIndex(x, z)));
      if (open) lz = 0;
      else if ((q + 2) % 4) b.rot = (q + 2) % 4;
      else delete b.rot;
    }
    const [dx, dz] = q === 0 ? [lx, lz] : q === 1 ? [lz, w0 - lx - w] : q === 2 ? [w0 - lx - w, d0 - lz - d] : [d0 - lz - d, lx];
    b.x += dx;
    b.z += dz;
  }
  invalidateLayout(s);
  return list;
}

/**
 * Trappes automatiques : elles s'ouvrent seules au lever du jour (une fois par matin : une trappe
 * refermée à la main reste fermée) et se referment la nuit dès que toutes les occupantes dorment
 * à l'intérieur — au plus tard à l'heure limite, retardataires ou non.
 */
export function autoDoors(s: GameState) {
  const hour = currentHour(s);
  const day = currentDay(s);
  for (const b of s.buildings) {
    if (!b.autoDoor || !isShelter(b)) continue;
    if (b.closed) {
      if (!isNightHour(hour) && hour >= AUTO_DOOR.openHour && hour < 12 && b.doorDay !== day) {
        b.closed = false;
        b.doorDay = day;
      }
      continue;
    }
    if (!isNightHour(hour)) continue;
    const residents = s.hens.filter((h) => h.coopId === b.id);
    const outside = residents.filter((h) => h.act !== 'sleep');
    const late = hour >= AUTO_DOOR.deadline || hour < TIME.NIGHT_END;
    if (outside.length && !late) continue;
    b.closed = true;
    if (outside.length) {
      const who = outside.some((h) => h.breed === 'oie') ? 'oie' : 'poule';
      notify(s, `Trappe automatique fermée : ${outside.length} ${who}${outside.length > 1 ? 's sont restées' : ' est restée'} dehors cette nuit.`, 'warn', birdOf(outside[0]));
    }
  }
}

export function coopDirt(s: GameState, dt: number) {
  const dtDay = dt / TIME.DAY;
  for (const b of s.buildings) {
    if (b.type !== 'coop') continue;
    const L = lvl(b);
    const occ = coopOccupancy(s, b.id) / Math.max(1, L.capacity);
    b.cleanliness = Math.max(0, b.cleanliness - COOP_HYGIENE.dirtPerDay * occ * (L.dirtFactor ?? 1) * dtDay);
  }
}

export function cleaningCost(b: Building) {
  return COOP_HYGIENE.cleanBase + COOP_HYGIENE.cleanPerSlot * lvl(b).capacity;
}

export function countOfType(s: GameState, type: BuildingType) {
  return s.buildings.filter((b) => b.type === type).length;
}
