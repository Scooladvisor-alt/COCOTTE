// Cocotte War : la bataille. Les deux joueurs font tourner exactement la même, chacun de son côté, et ne
// s'échangent que leurs ordres. Tout doit donc donner le même résultat sur tous les appareils : ici, on
// n'utilise que les quatre opérations, la racine carrée et des entiers (ni sinus, ni puissance, ni
// Math.random, qui varient d'un navigateur à l'autre), et l'état tient dans un simple objet JSON.
import { WORLD } from '../config/balance';
import { solidCell, sizeOf, isBiome } from '../config/buildings';
import { ARSENAL, POWERS, WAR, WAR_BUILDINGS, WAR_ROLES, birdStats, isCoop, livesOf, toughness, type Roster, type Side, type WarMode } from './rules';

/** b : volaille, r : tireur, e : lanceur d'œufs, h : soigneur, f : renard lâché. */
export type Kind = 'b' | 'r' | 'e' | 'h' | 'f';
/** Ce que fait une unité (pour l'animer) : 0 elle attend, 1 elle avance, 2 elle frappe, 3 elle fuit, 4 elle vise. */
export type Act = 0 | 1 | 2 | 3 | 4;

export interface Unit {
  id: number;
  side: Side;
  k: Kind;
  /** Sa ligne dans l'armée d'origine (allure, race). */
  src: number;
  hp: number;
  max: number;
  dmg: number;
  spd: number;
  r: number;
  x: number;
  z: number;
  act: Act;
  /** Le point qu'elle regarde. */
  fx: number;
  fz: number;
  /** Adversaire visé, bâtiment attaqué (-1 : aucun). */
  tgt: number;
  bt: number;
  /** Pas avant le prochain coup. */
  cd: number;
  /** En panique jusqu'à ce pas. */
  scare: number;
  /** Fois où elle peut encore revenir. */
  life: number;
  /** Renard : il repart à ce pas. */
  until: number;
}

export interface Fort {
  id: number;
  side: Side;
  type: number;
  level: number;
  x: number;
  z: number;
  w: number;
  d: number;
  rot: number;
  hp: number;
  max: number;
  /** Volailles à l'abri, qui sortiront à leur tour : [ligne, retours possibles]. */
  bench: Array<[number, number]>;
  coop: boolean;
}

/** Un œuf en l'air : départ, arrivée, dégâts autour du point de chute. `sky` : il tombe du ciel. */
export interface Lob {
  id: number;
  side: Side;
  t0: number;
  t1: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  dmg: number;
  rad: number;
  sky: boolean;
}

/** 0 : à l'attaque ; 1 : tenir ce point ; 2 : défendre ses poulaillers. */
export interface Plan {
  m: 0 | 1 | 2;
  x: number;
  z: number;
}

export interface Camp {
  /** Consigne des volailles, puis celle de l'équipe. */
  plan: [Plan, Plan];
  energy: number;
  /** Pas à partir duquel chaque coup spécial est de nouveau prêt. */
  wait: number[];
  /** Cocorico : jusqu'à ce pas. */
  crow: number;
  /** Volailles assommées qui se remettent : [ligne, pas où elles sont tombées, retours qui leur restent ensuite]. */
  rest: Array<[number, number, number]>;
  /** Pas où elles ressortiront toutes ensemble (0 : personne ne se remet). */
  out: number;
  kos: number;
  razed: number;
  /** Forces au départ (pour les barres et le départage). */
  birds0: number;
  walls0: number;
}

export interface War {
  tick: number;
  seed: number;
  rng: number;
  nextId: number;
  mode: WarMode;
  W: number;
  H: number;
  units: Unit[];
  forts: Fort[];
  lobs: Lob[];
  camps: [Camp, Camp];
  /** null tant qu'on se bat ; ensuite, le vainqueur et la façon dont il l'a emporté. */
  over: { won: Side; by: 'coops' | 'birds' | 'time' | 'quit'; tick: number } | null;
}

/** Ordre d'un joueur : [0, groupe] à l'attaque ; [1, groupe, x, z] tenir ce point ; [2, groupe] défendre ;
 *  [3, coup spécial, x, z]. Groupe : 0 tout le monde, 1 les volailles, 2 l'équipe. Positions en dixièmes de case. */
export type Order = number[];

export type WarEvent =
  | { k: 'fall' }
  | { k: 'shot'; id: number; side: Side; x: number; z: number; x1: number; z1: number }
  | { k: 'hit'; x: number; z: number; side: Side }
  | { k: 'ko'; u: Unit }
  | { k: 'splat'; x: number; z: number; rad: number }
  | { k: 'raze'; fort: Fort }
  | { k: 'out'; u: Unit }
  | { k: 'power'; side: Side; p: number; x: number; z: number }
  | { k: 'sudden' }
  | { k: 'over'; won: Side };

/** Ce qui se recalcule à partir de l'état : jamais envoyé sur le réseau. */
interface Cache {
  /** 0 libre, 1 plein, 2 plein et haut (les balles ne passent pas), par case. */
  solid: Uint8Array;
  /** Case → bâtiment (indice + 1). */
  owner: Int16Array;
  goal: [Int32Array, Int32Array];
  rally: Map<string, Int32Array>;
  head: Int32Array;
  next: Int32Array;
  byId: Map<number, Unit>;
  hurt: Float64Array;
  /** Déplacement décidé par chacun pour ce pas. */
  step: Float64Array;
}
const caches = new WeakMap<War, Cache>();

export interface Field {
  war: War;
  rosters: [Roster, Roster];
}

const P = WORLD.PARCEL;
/** Position au 4096e de case près : les minuscules écarts d'arrondi n'ont pas le temps de grandir. */
const q = (v: number) => Math.round(v * 4096) / 4096;

export function rnd(w: War): number {
  w.rng = (w.rng + 0x6d2b79f5) | 0;
  let t = w.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Le terrain de chaque ferme dans l'arène : sa ferme telle quelle à gauche, l'autre en miroir à droite. */
export interface Ground {
  W: number;
  H: number;
  /** Coin de l'arène dans le repère du jeu (z de la première rangée). */
  z0: number;
  /** x de l'arène pour un x de la ferme, et z pour un z. */
  toX: (side: Side, x: number) => number;
  toZ: (z: number) => number;
  owned: [Set<number>, Set<number>];
  /** Bord de chaque ferme face à l'autre. */
  edge: [number, number];
}

export function layout(rosters: [Roster, Roster]): Ground {
  const span = rosters.map((r) => {
    const c = r.parcels.map((p) => Number(p.split(',')[0]));
    const row = r.parcels.map((p) => Number(p.split(',')[1]));
    return { c0: Math.min(...c), c1: Math.max(...c) + 1, r0: Math.min(...row), r1: Math.max(...row) + 1 };
  });
  const r0 = Math.min(span[0].r0, span[1].r0);
  const r1 = Math.max(span[0].r1, span[1].r1);
  const M = WAR.MARGIN;
  const wA = (span[0].c1 - span[0].c0) * P;
  const wB = (span[1].c1 - span[1].c0) * P;
  const W = M + wA + WAR.LANE + wB + M;
  const H = (r1 - r0) * P + 2 * M;
  const z0 = WORLD.Z0 + r0 * P - M;
  const x1 = M + wA + WAR.LANE + span[1].c1 * P;
  const toX = (side: Side, x: number) => (side === 0 ? M + x - span[0].c0 * P : x1 - x);
  const toZ = (z: number) => z - z0;
  const owned = rosters.map((r, side) => {
    const set = new Set<number>();
    for (const key of r.parcels) {
      const [c, row] = key.split(',').map(Number);
      for (let j = 0; j < P; j++)
        for (let i = 0; i < P; i++) {
          const x = c * P + i;
          const cx = side === 0 ? toX(0, x) : toX(1, x + 1);
          set.add((toZ(WORLD.Z0 + row * P) + j) * W + cx);
        }
    }
    return set;
  }) as [Set<number>, Set<number>];
  return { W, H, z0, toX, toZ, owned, edge: [M + wA, M + wA + WAR.LANE] };
}

const plan = (): Plan => ({ m: 0, x: 0, z: 0 });
const camp = (): Camp => ({ plan: [plan(), plan()], energy: WAR.ENERGY.start, wait: POWERS.map(() => 0), crow: 0, rest: [], out: 0, kos: 0, razed: 0, birds0: 0, walls0: 0 });

/** Tout le monde en place, face à face, derrière les grillages. */
export function createWar(rosters: [Roster, Roster], seed: number, mode: WarMode): War {
  const g = layout(rosters);
  const w: War = { tick: 0, seed, rng: seed | 0, nextId: 1, mode, W: g.W, H: g.H, units: [], forts: [], lobs: [], camps: [camp(), camp()], over: null };
  for (const side of [0, 1] as const) {
    const R = rosters[side];
    const walls = 1 + (R.up[3] ?? 0) * ARSENAL[3].per;
    for (const [t, level, bx, bz, rot] of R.buildings) {
      const type = WAR_BUILDINGS[t];
      const { w: bw, d: bd } = sizeOf(type, level, rot);
      const max = Math.round(toughness(type, level) * walls);
      w.forts.push({
        id: w.nextId++,
        side,
        type: t,
        level,
        x: side === 0 ? g.toX(0, bx) : g.toX(1, bx + bw),
        z: g.toZ(bz),
        w: bw,
        d: bd,
        // en miroir, un bâtiment tourné vers l'est regarde l'ouest
        rot: side === 1 && rot % 2 ? 4 - rot : rot,
        hp: max,
        max,
        bench: [],
        coop: isCoop(type),
      });
    }
  }
  const C = cacheOf(w);
  for (const side of [0, 1] as const) {
    const R = rosters[side];
    const own = w.forts.filter((f) => f.side === side && f.coop);
    // à armes égales, les poulaillers des deux fermes valent autant, quel que soit leur nombre
    if (mode === 'even') for (const f of own) f.hp = f.max = Math.round(5200 / own.length);
    const c = w.camps[side];
    c.birds0 = R.birds.length;
    for (const f of own) c.walls0 += f.max;

    // la première ligne se masse derrière son grillage, au bord de la parcelle la plus avancée
    const dir = side === 0 ? 1 : -1;
    let best = -1e9;
    let bz = 0;
    for (const key of R.parcels) {
      const [pc, pr] = key.split(',').map(Number);
      const score = (side === 0 ? pc : -pc) * 10 + pr;
      if (score > best) {
        best = score;
        bz = g.toZ(WORLD.Z0 + pr * P) + P / 2;
      }
    }
    const fx = g.edge[side] - dir * 4;
    const cells = [...g.owned[side]].filter((i) => !C.solid[i]).map((i) => {
      const cx = (i % g.W) + 0.5;
      const cz = ((i / g.W) | 0) + 0.5;
      const back = (fx - cx) * dir;
      // (jamais collé au grillage ; plutôt large que profond)
      const dx = back < 0 ? -back * 3 : back;
      const dz = (cz - bz) * 0.55;
      return { cx, cz, s: dx * dx + dz * dz };
    });
    cells.sort((a, b) => a.s - b.s || a.cz - b.cz || (b.cx - a.cx) * dir);
    const field = Math.min(R.birds.length, WAR.FIELD, cells.length);
    const lives = livesOf(R.birds.length);
    for (let i = 0; i < field; i++) {
      const at = cells[i];
      addBird(w, rosters, side, i, lives, at.cx + (rnd(w) - 0.5) * 0.3, at.cz + (rnd(w) - 0.5) * 0.3);
    }
    // les autres attendent leur tour au poulailler
    for (let i = field; i < R.birds.length; i++) if (own.length) own[(i - field) % own.length].bench.push([i, lives]);
    // l'équipe derrière, les tireurs espacés
    const line = cells.slice(field).filter((p) => (fx - p.cx) * dir > 0);
    R.men.forEach((m, i) => {
      const at = line[Math.min(line.length - 1, i * 3 + 2)] ?? cells[cells.length - 1];
      const role = WAR_ROLES[m[0]];
      const k: Kind = role === 'seller' ? 'e' : role === 'caretaker' ? 'h' : 'r';
      const S = k === 'r' ? WAR.RIFLE : k === 'e' ? WAR.EGGER : WAR.HEALER;
      const hp = Math.round(S.hp * (1 + (R.up[1] ?? 0) * ARSENAL[1].per));
      const boost = 1 + (R.up[2] ?? 0) * ARSENAL[2].per;
      put(w, { side, k, src: i, hp, max: hp, dmg: k === 'r' ? WAR.RIFLE.dmg * boost : k === 'e' ? WAR.EGGER.dmg * boost : 0, spd: S.speed, r: 0.26, x: at.cx, z: at.cz, life: 0, until: 0 });
    });
  }
  for (const u of w.units) {
    u.fx = w.W / 2;
    u.fz = u.z;
  }
  return w;
}

function put(w: War, o: Pick<Unit, 'side' | 'k' | 'src' | 'hp' | 'max' | 'dmg' | 'spd' | 'r' | 'x' | 'z' | 'life' | 'until'>): Unit {
  const u: Unit = { id: w.nextId++, act: 0, fx: o.x, fz: o.z, tgt: -1, bt: -1, cd: (rnd(w) * 8) | 0, scare: 0, ...o };
  u.x = q(u.x);
  u.z = q(u.z);
  w.units.push(u);
  caches.get(w)?.byId.set(u.id, u);
  return u;
}

function addBird(w: War, rosters: [Roster, Roster], side: Side, src: number, life: number, x: number, z: number) {
  const R = rosters[side];
  const s = birdStats(R.birds[src]);
  const hp = Math.round(s.hp * (1 + (R.up[1] ?? 0) * ARSENAL[1].per));
  return put(w, { side, k: 'b', src, hp, max: hp, dmg: s.dmg * (1 + (R.up[0] ?? 0) * ARSENAL[0].per), spd: s.speed, r: s.r, x, z, life, until: 0 });
}

// ---------------------------------------------------------------- Terrain ----
function cacheOf(w: War): Cache {
  let c = caches.get(w);
  if (c) return c;
  const N = w.W * w.H;
  c = { solid: new Uint8Array(N), owner: new Int16Array(N), goal: [new Int32Array(N), new Int32Array(N)], rally: new Map(), head: new Int32Array(N), next: new Int32Array(4096), byId: new Map(), hurt: new Float64Array(0), step: new Float64Array(0) };
  for (const u of w.units) c.byId.set(u.id, u);
  caches.set(w, c);
  paint(w, c);
  return c;
}
/** Les cases bâties : elles se libèrent quand un bâtiment s'écroule. */
function paint(w: War, c: Cache) {
  c.solid.fill(0);
  c.owner.fill(0);
  c.rally.clear();
  w.forts.forEach((f, n) => {
    if (f.max > 0 && f.hp <= 0) return;
    const type = WAR_BUILDINGS[f.type];
    const tall = f.coop || type === 'storage' || type === 'nursery' || type === 'tree';
    for (let j = 0; j < f.d; j++)
      for (let i = 0; i < f.w; i++) {
        // (le motif d'un petit bois se lit dans les deux sens : l'autre joueur le voit en miroir)
        if (isBiome(type) && !solidCell(type, i, j) && !solidCell(type, f.w - 1 - i, j)) continue;
        const k = (f.z + j) * w.W + f.x + i;
        if (k < 0 || k >= c.solid.length) continue;
        c.solid[k] = tall ? 2 : 1;
        if (f.max > 0) c.owner[k] = n + 1;
      }
  });
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DZ = [0, 0, 1, -1, 1, -1, 1, -1];
const FAR = 1 << 28;
/** Files de cases par distance (algorithme de Dial) : le plus court chemin depuis des points de départ. */
const buckets: number[][] = Array.from({ length: 256 }, () => []);
function flood(w: War, c: Cache, seeds: Array<[number, number]>, out: Int32Array) {
  out.fill(FAR);
  let left = 0;
  for (const [i, d] of seeds)
    if (i >= 0 && i < out.length && d < out[i]) {
      out[i] = d;
      buckets[d & 255].push(i);
      left++;
    }
  const { W, H } = w;
  for (let d = 0; left > 0; d++) {
    const b = buckets[d & 255];
    for (let n = 0; n < b.length; n++) {
      const i = b[n];
      left--;
      if (out[i] !== d) continue;
      const x = i % W;
      const z = (i / W) | 0;
      for (let k = 0; k < 8; k++) {
        const nx = x + DX[k];
        const nz = z + DZ[k];
        if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
        const j = nz * W + nx;
        if (c.solid[j]) continue;
        // (jamais en coupant l'angle d'un bâtiment)
        if (k > 3 && (c.solid[z * W + nx] || c.solid[nz * W + x])) continue;
        const nd = d + (k > 3 ? 14 : 10);
        if (nd < out[j]) {
          out[j] = nd;
          buckets[nd & 255].push(j);
          left++;
        }
      }
    }
    b.length = 0;
  }
}
const cell = (w: War, x: number, z: number) => Math.min(w.H - 1, Math.max(0, z | 0)) * w.W + Math.min(w.W - 1, Math.max(0, x | 0));

/** Les chemins vers l'ennemi : d'abord ses poulaillers, puis ce qu'on trouve en route. */
function goals(w: War, c: Cache) {
  for (const side of [0, 1] as const) {
    const seeds: Array<[number, number]> = [];
    for (const f of w.forts) {
      if (f.side === side || f.max <= 0 || f.hp <= 0) continue;
      const from = f.coop ? 0 : 110;
      for (let j = 0; j < f.d; j++) for (let i = 0; i < f.w; i++) seeds.push([(f.z + j) * w.W + f.x + i, from]);
    }
    for (const u of w.units) if (u.side !== side && u.k !== 'f') seeds.push([cell(w, u.x, u.z), 40]);
    flood(w, c, seeds, c.goal[side]);
  }
}
function rallyTo(w: War, c: Cache, x: number, z: number): Int32Array {
  const at = cell(w, x, z);
  const key = String(at);
  let f = c.rally.get(key);
  if (!f) {
    f = new Int32Array(w.W * w.H);
    const own = c.owner[at];
    const seeds: Array<[number, number]> = [[at, 0]];
    // (on a montré un bâtiment : on va jusqu'à ses murs, de tous les côtés)
    if (own) {
      const b = w.forts[own - 1];
      for (let j = 0; j < b.d; j++) for (let i = 0; i < b.w; i++) seeds.push([(b.z + j) * w.W + b.x + i, 0]);
    }
    flood(w, c, seeds, f);
    if (c.rally.size > 11) c.rally.clear();
    c.rally.set(key, f);
  }
  return f;
}

/** Peut-on aller tout droit d'un point à l'autre ? `tall` : seuls les murs hauts gênent (une balle). */
function straight(w: War, c: Cache, x0: number, z0: number, x1: number, z1: number, tall = false): boolean {
  const dx = x1 - x0;
  const dz = z1 - z0;
  const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) * 2.5);
  for (let i = 1; i < n; i++) {
    const s = c.solid[cell(w, x0 + (dx * i) / n, z0 + (dz * i) / n)];
    if (tall ? s === 2 : s) return false;
  }
  return true;
}

/** Une case libre près de ce point. */
function freeNear(w: War, c: Cache, x: number, z: number, side: Side = 0): [number, number] {
  // (en miroir pour le camp de droite : sinon, ses renforts sortiraient un pas plus loin du front)
  const dir = side === 0 ? 1 : -1;
  const cx = Math.min(w.W - 1, Math.max(0, side === 0 ? Math.floor(x) : Math.ceil(x) - 1));
  const cz = Math.min(w.H - 1, Math.max(0, z | 0));
  for (let r = 0; r < 14; r++)
    for (let j = -r; j <= r; j++)
      for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
        const nx = cx + i * dir;
        const nz = cz + j;
        if (nx < 0 || nz < 0 || nx >= w.W || nz >= w.H || c.solid[nz * w.W + nx]) continue;
        return [nx + 0.5, nz + 0.5];
      }
  return [x, z];
}

/** Devant la porte d'un poulailler. */
export function doorOf(f: Fort): [number, number] {
  const cx = f.x + f.w / 2;
  const cz = f.z + f.d / 2;
  return f.rot === 1 ? [f.x + f.w + 0.5, cz] : f.rot === 2 ? [cx, f.z - 0.5] : f.rot === 3 ? [f.x - 0.5, cz] : [cx, f.z + f.d + 0.5];
}

/** Distance d'un point au bord d'un bâtiment. */
export function gapTo(f: Fort, x: number, z: number): number {
  const dx = x < f.x ? f.x - x : x > f.x + f.w ? x - f.x - f.w : 0;
  const dz = z < f.z ? f.z - z : z > f.z + f.d ? z - f.z - f.d : 0;
  return Math.sqrt(dx * dx + dz * dz);
}

// ---------------------------------------------------------------- Ordres ----
/** Relit un ordre reçu : null s'il n'a pas de sens. */
export function cleanOrder(raw: unknown): Order | null {
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 4) return null;
  const n = raw.map((v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : NaN));
  if (n.some((v) => Number.isNaN(v))) return null;
  const [k, g] = n;
  if (k < 0 || k > 3 || g < 0 || g > 3 || (k !== 3 && g > 2)) return null;
  const at = (v: number | undefined) => Math.min(4000, Math.max(0, v ?? 0));
  return k === 1 || k === 3 ? [k, g, at(n[2]), at(n[3])] : [k, g];
}

function obey(w: War, f: Field, side: Side, o: Order, ev: WarEvent[]) {
  const c = cacheOf(w);
  const C = w.camps[side];
  const [k, g] = o;
  const x = Math.min(w.W - 0.5, Math.max(0.5, (o[2] ?? 0) / 10));
  const z = Math.min(w.H - 0.5, Math.max(0.5, (o[3] ?? 0) / 10));
  if (k < 3) {
    const p: Plan = { m: k as 0 | 1 | 2, x, z };
    if (g !== 2) C.plan[0] = { ...p };
    if (g !== 1) C.plan[1] = { ...p };
    return;
  }
  const pw = POWERS[g];
  if (!pw || w.tick < WAR.COUNTDOWN || C.energy < pw.cost || w.tick < C.wait[g]) return;
  C.energy -= pw.cost;
  C.wait[g] = w.tick + pw.wait;
  ev.push({ k: 'power', side, p: g, x, z });
  if (pw.id === 'crow') C.crow = w.tick + 80;
  else if (pw.id === 'grain') {
    for (const u of w.units) if (u.side === side && u.k !== 'f') u.hp = Math.min(u.max, u.hp + u.max * 0.45);
  } else if (pw.id === 'eggs') {
    for (let i = 0; i < 14; i++) {
      const ox = rnd(w) * 2 - 1;
      const oz = rnd(w) * 2 - 1;
      const t1 = w.tick + 9 + i * 2;
      w.lobs.push({ id: w.nextId++, side, t0: t1 - 9, t1, x0: x + ox * 3, z0: z + oz * 3, x1: q(x + ox * 3), z1: q(z + oz * 3), dmg: 26, rad: 1.5, sky: true });
    }
  } else {
    const [fx, fz] = freeNear(w, c, x, z, side);
    const up = f.rosters[side].up;
    const hp = Math.round(WAR.FOX.hp * (1 + (up[1] ?? 0) * ARSENAL[1].per));
    put(w, { side, k: 'f', src: 0, hp, max: hp, dmg: WAR.FOX.dmg, spd: WAR.FOX.speed, r: 0.3, x: fx, z: fz, life: 0, until: w.tick + WAR.FOX.life });
  }
}

// ---------------------------------------------------------------- Un pas ----
/** Avance d'un dixième de seconde. `orders` : ce que chaque joueur a demandé pour ce pas. */
export function stepWar(f: Field, orders: [Order[], Order[]] = [[], []]): WarEvent[] {
  const w = f.war;
  const ev: WarEvent[] = [];
  if (w.over) return ev;
  const c = cacheOf(w);
  for (const side of [0, 1] as const) for (const o of orders[side]) obey(w, f, side, o, ev);
  const t = w.tick++;
  if (t === WAR.COUNTDOWN) ev.push({ k: 'fall' });
  if (t < WAR.COUNTDOWN + WAR.FALL) return ev;
  const fight = t - WAR.COUNTDOWN;
  if (fight === WAR.SUDDEN) ev.push({ k: 'sudden' });
  const heat = fight > WAR.SUDDEN ? 1 + (fight - WAR.SUDDEN) / 200 : 1;
  // (recalculés à chaque tour d'ordres : un joueur qui reprend l'état de l'autre retombe sur les mêmes)
  if (t % 5 === 0) goals(w, c);

  releases(w, f, ev);

  // qui est où
  const units = w.units;
  c.head.fill(-1);
  if (c.next.length < units.length) c.next = new Int32Array(units.length * 2);
  if (c.hurt.length < units.length) c.hurt = new Float64Array(units.length * 2 + 64);
  c.hurt.fill(0);
  if (c.step.length < units.length * 2) c.step = new Float64Array(units.length * 4 + 64);
  units.forEach((u, i) => {
    const k = cell(w, u.x, u.z);
    c.next[i] = c.head[k];
    c.head[k] = i;
  });
  const index = new Map<number, number>();
  units.forEach((u, i) => index.set(u.id, i));
  const walls = new Map<Fort, number>();
  const foxes = units.filter((u) => u.k === 'f');
  const homes = [0, 1].map((side) => homePoint(w, side as Side));
  const crowd = [0, 0];
  for (const u of units) if (u.k === 'b') crowd[u.side]++;

  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    const C = w.camps[u.side];
    const loud = t < C.crow && u.k !== 'f';
    const spd = (u.spd * (loud ? 1.35 : 1)) / WAR.HZ;
    const hit = (loud ? 1.5 : 1) * heat;
    if (u.cd > 0) u.cd -= loud ? 2 : 1;
    let mx = 0;
    let mz = 0;
    u.act = 0;

    // un renard ennemi tout près : les volailles s'éparpillent
    if (u.k === 'b' && foxes.length) {
      for (const x of foxes) {
        if (x.side === u.side) continue;
        const dx = u.x - x.x;
        const dz = u.z - x.z;
        if (dx * dx + dz * dz < WAR.FOX.scare * WAR.FOX.scare) {
          u.scare = t + 9;
          const d = Math.sqrt(dx * dx + dz * dz) || 1;
          u.fx = q(u.x + (dx / d) * 6);
          u.fz = q(u.z + (dz / d) * 6);
        }
      }
    }
    if (t < u.scare) {
      u.act = 3;
      const dx = u.fx - u.x;
      const dz = u.fz - u.z;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d > 0.2) {
        mx = (dx / d) * spd * 1.15;
        mz = (dz / d) * spd * 1.15;
      }
    } else if (u.k === 'h') {
      // le soigneur court vers le blessé le plus proche et remet d'aplomb ceux qui l'entourent
      let near: Unit | null = null;
      let bd = 1e9;
      for (const o of units) {
        if (o.side !== u.side || o === u || o.k === 'f') continue;
        const d = (o.x - u.x) * (o.x - u.x) + (o.z - u.z) * (o.z - u.z);
        if (o.hp < o.max && d < WAR.HEALER.range * WAR.HEALER.range) o.hp = Math.min(o.max, o.hp + WAR.HEALER.heal);
        const s = o.hp < o.max * 0.8 ? d : d + 200;
        if (s < bd) {
          bd = s;
          near = o;
        }
      }
      if (near) {
        const d = Math.sqrt((near.x - u.x) * (near.x - u.x) + (near.z - u.z) * (near.z - u.z));
        u.fx = near.x;
        u.fz = near.z;
        if (d > 1.8) {
          u.act = 1;
          [mx, mz] = toward(w, c, u, near.x, near.z, spd, null);
        } else u.act = near.hp < near.max ? 4 : 0;
      }
    } else {
      // --- choisir un adversaire
      const reach = u.k === 'r' ? WAR.RIFLE.range : u.k === 'e' ? WAR.EGGER.range : 0;
      const p = C.plan[u.k === 'b' ? 0 : 1];
      let foe = u.tgt >= 0 ? c.byId.get(u.tgt) : undefined;
      if (foe && foe.hp <= 0) foe = undefined;
      if (!foe || (t + u.src) % 4 === 0) {
        const sight = u.k === 'f' ? 40 : Math.max(5, reach);
        let bd = sight * sight;
        foe = undefined;
        for (const o of units) {
          if (o.side === u.side || o.hp <= 0) continue;
          if (u.k === 'f' && o.k !== 'b') continue;
          const dx = o.x - u.x;
          const dz = o.z - u.z;
          let d = dx * dx + dz * dz;
          // (un tireur vise d'abord le renard)
          if (o.k === 'f' && reach) d *= 0.3;
          if (d < bd && (!reach || straight(w, c, u.x, u.z, o.x, o.z, true))) {
            bd = d;
            foe = o;
          }
        }
        u.tgt = foe ? foe.id : -1;
      }
      let fort: Fort | null = null;
      if (!foe && u.k !== 'f') {
        // --- sinon, le bâtiment à sa portée
        const far = reach ? reach - 1 : 0.75;
        let bd = far;
        for (const b of w.forts) {
          if (b.side === u.side || b.max <= 0 || b.hp <= 0) continue;
          const d = gapTo(b, u.x, u.z) - (b.coop ? 0.4 : 0);
          if (d < bd) {
            bd = d;
            fort = b;
          }
        }
      }
      u.bt = fort ? fort.id : -1;

      if (foe) {
        const dx = foe.x - u.x;
        const dz = foe.z - u.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        u.fx = foe.x;
        u.fz = foe.z;
        const touch = reach || u.r + foe.r + 0.28;
        if (d <= touch) {
          u.act = reach ? 4 : 2;
          if (u.cd <= 0) {
            const n = index.get(foe.id)!;
            const pow = u.dmg * hit * (0.8 + rnd(w) * 0.4);
            if (u.k === 'r') {
              c.hurt[n] += pow;
              u.cd = WAR.RIFLE.cool;
              ev.push({ k: 'shot', id: u.id, side: u.side, x: u.x, z: u.z, x1: foe.x, z1: foe.z });
            } else if (u.k === 'e') {
              u.cd = WAR.EGGER.cool;
              lob(w, u, foe.x, foe.z, pow);
            } else {
              c.hurt[n] += pow;
              u.cd = u.k === 'f' ? WAR.FOX.cool : 8;
              ev.push({ k: 'hit', x: (u.x + foe.x) / 2, z: (u.z + foe.z) / 2, side: foe.side });
            }
          }
        } else {
          u.act = 1;
          [mx, mz] = toward(w, c, u, foe.x, foe.z, spd, c.goal[u.side]);
        }
      } else if (fort) {
        const fx = Math.min(fort.x + fort.w, Math.max(fort.x, u.x));
        const fz = Math.min(fort.z + fort.d, Math.max(fort.z, u.z));
        u.fx = fx;
        u.fz = fz;
        const gap = gapTo(fort, u.x, u.z);
        if (gap > (reach ? reach : u.r + 0.22)) {
          u.act = 1;
          [mx, mz] = toward(w, c, u, fx, fz, spd, null);
        } else {
          u.act = reach ? 4 : 2;
          if (u.cd <= 0) {
            const pow = u.dmg * hit * (0.8 + rnd(w) * 0.4) * WAR.VS_WALL;
            if (u.k === 'e') {
              u.cd = WAR.EGGER.cool;
              lob(w, u, fx, fz, u.dmg * hit);
            } else {
              walls.set(fort, (walls.get(fort) ?? 0) + pow);
              u.cd = u.k === 'r' ? WAR.RIFLE.cool : 8;
              if (u.k === 'r') ev.push({ k: 'shot', id: u.id, side: u.side, x: u.x, z: u.z, x1: fx, z1: fz });
              else ev.push({ k: 'hit', x: fx, z: fz, side: fort.side });
            }
          }
        }
      } else {
        // --- suivre la consigne
        let way: Int32Array;
        let stop = 0;
        if (p.m === 0 || u.k === 'f') way = c.goal[u.side];
        else {
          const [hx, hz] = p.m === 2 ? homes[u.side] : [p.x, p.z];
          way = rallyTo(w, c, hx, hz);
          stop = 16 + 6 * Math.sqrt(crowd[u.side]);
        }
        const here = way[cell(w, u.x, u.z)];
        if (here > stop) {
          u.act = 1;
          [mx, mz] = along(w, c, u, way, spd);
          u.fx = q(u.x + mx * 20);
          u.fz = q(u.z + mz * 20);
        } else {
          u.fx = u.side === 0 ? w.W : 0;
          u.fz = u.z;
        }
      }
    }
    c.step[i * 2] = mx;
    c.step[i * 2 + 1] = mz;
  }
  // tout le monde décide d'après les mêmes positions, puis bouge en même temps : aucun camp n'a un temps d'avance
  units.forEach((u, i) => move(w, c, u, c.step[i * 2], c.step[i * 2 + 1]));
  spread(w, c);

  // --- les œufs touchent le sol
  if (w.lobs.length) {
    for (const l of w.lobs) {
      if (l.t1 !== t) continue;
      ev.push({ k: 'splat', x: l.x1, z: l.z1, rad: l.rad });
      units.forEach((u, i) => {
        if (u.side === l.side) return;
        const d = (u.x - l.x1) * (u.x - l.x1) + (u.z - l.z1) * (u.z - l.z1);
        if (d < l.rad * l.rad) c.hurt[i] += l.dmg * (l.sky ? heat : 1);
      });
      for (const b of w.forts) if (b.side !== l.side && b.max > 0 && b.hp > 0 && gapTo(b, l.x1, l.z1) < l.rad) walls.set(b, (walls.get(b) ?? 0) + l.dmg * (l.sky ? 2.2 * heat : WAR.VS_WALL * 2));
    }
    w.lobs = w.lobs.filter((l) => l.t1 > t);
  }

  // --- tous les coups du pas portent en même temps
  let gone = false;
  units.forEach((u, i) => {
    if (c.hurt[i] > 0) u.hp -= c.hurt[i];
    u.hp = Math.round(u.hp * 64) / 64;
    if (u.hp <= 0) {
      gone = true;
      ev.push({ k: 'ko', u });
      const foe = w.camps[u.side === 0 ? 1 : 0];
      foe.kos++;
      gain(f, u.side === 0 ? 1 : 0, WAR.ENERGY.ko);
      if (u.k === 'b' && u.life > 0) w.camps[u.side].rest.push([u.src, t, u.life - 1]);
    } else if (u.k === 'f' && t >= u.until) {
      gone = true;
      u.hp = 0;
      ev.push({ k: 'out', u });
    }
  });
  if (gone) {
    for (const u of units) if (u.hp <= 0) c.byId.delete(u.id);
    w.units = units.filter((u) => u.hp > 0);
  }
  let fell = false;
  // (dans l'ordre des bâtiments, pas dans celui des coups)
  for (const b of w.forts) {
    const h = walls.get(b);
    if (!h) continue;
    b.hp = Math.round((b.hp - h) * 64) / 64;
    if (b.hp > 0) continue;
    b.hp = 0;
    fell = true;
    ev.push({ k: 'raze', fort: b });
    const foe: Side = b.side === 0 ? 1 : 0;
    w.camps[foe].razed++;
    gain(f, foe, b.coop ? WAR.ENERGY.coop : WAR.ENERGY.wall);
    // celles qui s'y abritaient se sauvent, on ne les reverra pas
    b.bench = [];
  }
  if (fell) {
    paint(w, c);
    goals(w, c);
  }
  gain(f, 0, WAR.ENERGY.perTick);
  gain(f, 1, WAR.ENERGY.perTick);
  judge(w, ev, fight);
  return ev;
}

function gain(f: Field, side: Side, n: number) {
  const C = f.war.camps[side];
  C.energy = Math.min(WAR.ENERGY.max, Math.round((C.energy + n * (1 + (f.rosters[side].up[4] ?? 0) * ARSENAL[4].per)) * 1024) / 1024);
}

function lob(w: War, u: Unit, x: number, z: number, dmg: number) {
  const d = Math.sqrt((x - u.x) * (x - u.x) + (z - u.z) * (z - u.z));
  const t = w.tick - 1;
  w.lobs.push({ id: w.nextId++, side: u.side, t0: t, t1: t + 4 + Math.round(d), x0: u.x, z0: u.z, x1: q(x), z1: q(z), dmg, rad: WAR.EGGER.splash, sky: false });
}

/** Les renforts sortent des poulaillers encore debout, tant qu'il y a de la place sur le terrain. */
function releases(w: War, f: Field, _ev: WarEvent[]) {
  const t = w.tick - 1;
  for (const side of [0, 1] as const) {
    const C = w.camps[side];
    const coops = w.forts.filter((b) => b.side === side && b.coop && b.hp > 0);
    if (!coops.length) {
      C.rest = [];
      C.out = 0;
      continue;
    }
    if (C.out && t >= C.out) {
      // la porte s'ouvre : elles se répartissent entre les poulaillers debout, le moins rempli d'abord
      const late: Camp['rest'] = [];
      for (const r of C.rest) {
        if (r[1] > t - WAR.BREATH) {
          late.push(r);
          continue;
        }
        let to = coops[0];
        for (const b of coops) if (b.bench.length < to.bench.length) to = b;
        to.bench.push([r[0], r[2]]);
      }
      C.rest = late;
      C.out = 0;
    }
    if (C.rest.length && !C.out) C.out = t + WAR.WAVE;
    let n = 0;
    for (const u of w.units) if (u.side === side && u.k === 'b') n++;
    coops.forEach((b, i) => {
      if (n >= WAR.FIELD || !b.bench.length || (t + i * 2) % WAR.RELEASE !== 0) return;
      const [src, life] = b.bench.shift()!;
      const [dx, dz] = doorOf(b);
      const [x, z] = freeNear(w, cacheOf(w), dx, dz, side);
      addBird(w, f.rosters, side, src, life, x + (rnd(w) - 0.5) * 0.5, z + (rnd(w) - 0.5) * 0.5);
      n++;
    });
  }
}

/** Où se regrouper pour défendre : devant le poulailler debout le plus exposé. */
function homePoint(w: War, side: Side): [number, number] {
  let best: Fort | null = null;
  for (const b of w.forts) {
    if (b.side !== side || !b.coop || b.hp <= 0) continue;
    if (!best || (side === 0 ? b.x + b.w > best.x + best.w : b.x < best.x)) best = b;
  }
  if (!best) return [w.W / 2, w.H / 2];
  const x = side === 0 ? best.x + best.w + 2.5 : best.x - 2.5;
  return freeNear(w, cacheOf(w), x, best.z + best.d / 2, side);
}

/** Un pas droit vers un point ; si un bâtiment barre la route, on suit le chemin indiqué (à défaut, on le longe). */
function toward(w: War, c: Cache, u: Unit, x: number, z: number, spd: number, way: Int32Array | null): [number, number] {
  const dx = x - u.x;
  const dz = z - u.z;
  const d = Math.sqrt(dx * dx + dz * dz) || 1;
  if (way && d > 1.2 && !straight(w, c, u.x, u.z, x, z)) return along(w, c, u, way, spd);
  const s = Math.min(spd, d);
  return [(dx / d) * s, (dz / d) * s];
}

/** Un pas le long d'un chemin : on vise quelques cases plus loin, pour ne pas zigzaguer. */
function along(w: War, c: Cache, u: Unit, way: Int32Array, spd: number): [number, number] {
  let i = cell(w, u.x, u.z);
  let tx = u.x;
  let tz = u.z;
  for (let n = 0; n < 5; n++) {
    let best = way[i];
    let to = -1;
    const x = i % w.W;
    const z = (i / w.W) | 0;
    for (let k = 0; k < 8; k++) {
      const nx = x + DX[k];
      const nz = z + DZ[k];
      if (nx < 0 || nz < 0 || nx >= w.W || nz >= w.H) continue;
      const j = nz * w.W + nx;
      if (way[j] >= best) continue;
      if (k > 3 && (c.solid[z * w.W + nx] || c.solid[nz * w.W + x])) continue;
      best = way[j];
      to = j;
    }
    if (to < 0) break;
    const cx = (to % w.W) + 0.5;
    const cz = ((to / w.W) | 0) + 0.5;
    if (n && !straight(w, c, u.x, u.z, cx, cz)) break;
    tx = cx;
    tz = cz;
    i = to;
  }
  // (chacune garde un peu son propre couloir : un troupeau, pas une file indienne)
  // (selon son rang dans la ferme et en miroir d'un camp à l'autre : aucun côté n'est avantagé)
  tx += (((u.src * 7) % 9) - 4) * (u.side === 0 ? 0.09 : -0.09);
  tz += (((u.src * 5) % 9) - 4) * 0.09;
  const dx = tx - u.x;
  const dz = tz - u.z;
  const d = Math.sqrt(dx * dx + dz * dz);
  if (d < 0.05) return [0, 0];
  return [(dx / d) * spd, (dz / d) * spd];
}

/** Avance sans jamais entrer dans un mur : on glisse le long. */
function move(w: War, c: Cache, u: Unit, mx: number, mz: number) {
  const inside = c.solid[cell(w, u.x, u.z)] > 0;
  const r = u.r * 0.8;
  if (mx) {
    const nx = Math.min(w.W - 0.4, Math.max(0.4, u.x + mx));
    const e = nx + (mx > 0 ? r : -r);
    if (inside || (!c.solid[cell(w, e, u.z - r * 0.7)] && !c.solid[cell(w, e, u.z + r * 0.7)])) u.x = nx;
  }
  if (mz) {
    const nz = Math.min(w.H - 0.4, Math.max(0.4, u.z + mz));
    const e = nz + (mz > 0 ? r : -r);
    if (inside || (!c.solid[cell(w, u.x - r * 0.7, e)] && !c.solid[cell(w, u.x + r * 0.7, e)])) u.z = nz;
  }
  u.x = q(u.x);
  u.z = q(u.z);
}

/** Personne ne se marche dessus : ceux qui se touchent s'écartent. */
function spread(w: War, c: Cache) {
  const us = w.units;
  // (plusieurs passes : dans la mêlée, écarter deux voisines en rapproche d'autres)
  for (let pass = 0; pass < 4; pass++) {
    c.head.fill(-1);
    us.forEach((u, i) => {
      const k = cell(w, u.x, u.z);
      c.next[i] = c.head[k];
      c.head[k] = i;
    });
    let moved = false;
    for (let i = 0; i < us.length; i++) {
      const u = us[i];
      const cx = u.x | 0;
      const cz = u.z | 0;
      let px = 0;
      let pz = 0;
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const nx = cx + k;
          const nz = cz + j;
          if (nx < 0 || nz < 0 || nx >= w.W || nz >= w.H) continue;
          for (let n = c.head[nz * w.W + nx]; n >= 0; n = c.next[n]) {
            if (n === i) continue;
            const o = us[n];
            const min = u.r + o.r;
            const dx = u.x - o.x;
            const dz = u.z - o.z;
            const d2 = dx * dx + dz * dz;
            if (d2 >= min * min) continue;
            const d = Math.sqrt(d2);
            const over = (min - d) * (u.k === 'b' && o.k !== 'b' ? 0.7 : 0.45);
            if (d > 0.001) {
              px += (dx / d) * over;
              pz += (dz / d) * over;
            } else {
              px += u.id > o.id ? 0.05 : -0.05;
              pz += u.id % 2 === o.id % 2 ? 0.04 : -0.04;
            }
          }
        }
      c.step[i * 2] = Math.min(0.25, Math.max(-0.25, px));
      c.step[i * 2 + 1] = Math.min(0.25, Math.max(-0.25, pz));
      moved ||= Math.abs(px) + Math.abs(pz) > 0.01;
    }
    if (!moved) return;
    us.forEach((u, i) => {
      if (c.step[i * 2] || c.step[i * 2 + 1]) move(w, c, u, c.step[i * 2], c.step[i * 2 + 1]);
    });
  }
}

/** La prochaine sortie des poulaillers : combien de volailles, dans combien de secondes, et où en est l'attente (0 à 1). */
export function nextWave(w: War, side: Side) {
  const C = w.camps[side];
  let ready = 0;
  for (const b of w.forts) if (b.side === side && b.coop && b.hp > 0) ready += b.bench.length;
  const left = C.out ? Math.max(0, C.out - w.tick) : 0;
  return { birds: C.out ? C.rest.length : 0, secs: Math.ceil(left / WAR.HZ), k: C.out ? 1 - left / WAR.WAVE : 0, ready };
}

/** Forces restantes d'un camp : volailles (sur le terrain, au poulailler, en train de se remettre) et poulaillers. */
export function strength(w: War, side: Side) {
  const C = w.camps[side];
  let field = 0;
  let men = 0;
  let life = 0;
  for (const u of w.units) {
    if (u.side !== side || u.k === 'f') continue;
    if (u.k === 'b') field++;
    else men++;
    life += u.hp / u.max;
  }
  let bench = 0;
  let walls = 0;
  let coops = 0;
  for (const b of w.forts) {
    if (b.side !== side || !b.coop) continue;
    bench += b.bench.length;
    walls += b.hp;
    if (b.hp > 0) coops++;
  }
  const back = C.rest.length;
  return { field, men, bench, back, birds: field + bench + back, coops, walls: C.walls0 ? walls / C.walls0 : 0, life: life + bench + back * 0.6 };
}

/** Il ne reste qu'une ferme : celle dont tous les poulaillers sont tombés, ou qui n'a plus personne, a perdu. */
function judge(w: War, ev: WarEvent[], fight: number) {
  const s = [strength(w, 0), strength(w, 1)];
  const razed = s.map((x) => x.coops === 0);
  const empty = s.map((x) => x.birds + x.men === 0);
  const lost = [razed[0] || empty[0], razed[1] || empty[1]];
  const late = fight >= WAR.END;
  if (!lost[0] && !lost[1] && !late) return;
  let won: Side;
  let by: NonNullable<War['over']>['by'];
  if (lost[0] !== lost[1]) {
    won = lost[0] ? 1 : 0;
    by = razed[won === 0 ? 1 : 0] ? 'coops' : 'birds';
  } else {
    // les deux à la fois, ou le temps écoulé : la ferme encore la plus vaillante l'emporte
    const score = ([0, 1] as const).map((i) => s[i].walls + s[i].life / Math.max(1, w.camps[i].birds0));
    const d = score[0] - score[1] || w.camps[0].kos - w.camps[1].kos || (w.seed % 2 ? 1 : -1);
    won = d > 0 ? 0 : 1;
    by = 'time';
  }
  w.over = { won, by, tick: w.tick };
  ev.push({ k: 'over', won });
}

/** Un joueur s'en va : l'autre gagne. */
export function quit(w: War, side: Side) {
  if (!w.over) w.over = { won: side === 0 ? 1 : 0, by: 'quit', tick: w.tick };
}

// --------------------------------------------------- Vérification entre les deux joueurs ----
/** Empreinte de la bataille : la même des deux côtés, ou l'un des deux s'est écarté. */
export function checksum(w: War): number {
  let h = 2166136261;
  const mix = (v: number) => {
    h = Math.imul(h ^ (v | 0), 16777619);
  };
  mix(w.tick);
  mix(w.rng);
  for (const u of w.units) {
    mix(u.id);
    mix(u.x * 4096);
    mix(u.z * 4096);
    mix(u.hp * 64);
  }
  for (const b of w.forts) mix(b.hp * 64);
  for (const c of w.camps) {
    mix(c.energy * 1024);
    mix(c.out);
  }
  return h | 0;
}

/** Reprend la bataille telle que l'autre joueur la voit (après un écart). */
export const packWar = (w: War): string => JSON.stringify(w);
export function unpackWar(text: string, like: War): War | null {
  try {
    const o = JSON.parse(text) as War;
    if (!o || o.W !== like.W || o.H !== like.H || !Array.isArray(o.units) || !Array.isArray(o.forts) || o.forts.length !== like.forts.length) return null;
    if (o.units.length > 1200 || !Array.isArray(o.camps) || o.camps.length !== 2 || !Array.isArray(o.lobs)) return null;
    const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
    if (![o.tick, o.rng, o.seed, o.nextId].every(num)) return null;
    for (const u of o.units) if (![u.id, u.x, u.z, u.hp, u.max, u.dmg, u.spd, u.r, u.src, u.cd].every(num) || (u.side !== 0 && u.side !== 1)) return null;
    for (const b of o.forts) if (![b.id, b.x, b.z, b.w, b.d, b.hp, b.max].every(num) || !Array.isArray(b.bench)) return null;
    for (const c of o.camps) if (!c || !num(c.out) || !num(c.energy) || !Array.isArray(c.rest)) return null;
    return o;
  } catch {
    return null;
  }
}
