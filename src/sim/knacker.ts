// L'équarrissage : une volaille qui meurt laisse un corps, là où elle est tombée. Le joueur appelle
// l'équarrisseur et paie son déplacement ; le camion se gare devant la ferme, l'homme descend avec sa
// caisse, passe le portail à pied, ramasse les corps un à un et les emporte. Un corps qui traîne répand
// des bactéries : les poules alentour tombent malades. Rien ne se passe hors de l'écran : le rendu
// (render/knacker.ts) montre le camion et l'homme exactement là où la simulation les place.
import { DELIVERY, HOUR, KNACKER, OLD_AGE, TIME, clamp } from '../config/balance';
import { BREEDS } from '../config/breeds';
import { STAFF } from '../config/staff';
import { accessCells, birdOf, canStand, coopDoorCells, currentDay, emit, frontOf, hourOf, isShelter, nearestWalkable, newId, notify, planPath, rand, rt } from './core';
import { leaveAt } from './deliveries';
import { fmtMoney, spend } from './economy';
import { frailty } from './genetics';
import { perksAt } from './perks';
import { getBuilding } from './queries';
import type { ActionResult, Carcass, GameState, Hen, KnackerMan, KnackerVisit, NotifyAction, Subject } from './types';

type Spot = [number, number];
/** La portière côté trottoir, et l'arrière du camion garé (il roule vers l'ouest). */
export const CAB: Spot = [KNACKER.stopX - 2, 38.5];
export const REAR: Spot = [KNACKER.stopX + KNACKER.len / 2 + 0.45, 39.35];
/** Il longe le bord du trottoir, à l'écart des passants. */
const KERB: Spot = [REAR[0], 38.5];
/** Du camion à l'intérieur de la ferme : le trottoir, entre le lampadaire et le banc, la place, le portail. */
const WAY_IN: Spot[] = [KERB, [15.38, 37.35], [15.28, 36.6], [15, 33.5], [15, 31.7], [14.5, 31.2], [14.5, 30.4], [14.5, 29.4]];
const GATE_IN = WAY_IN[WAY_IN.length - 1];
/** Écart entre deux corps, et entre un corps et tout ce qui marche. */
const BODY_GAP = 0.7;

// ----------------------------------------------------------------- Les corps ----
export const hoursDead = (s: GameState, c: Carcass) => Math.max(0, (s.clock.t - c.t) / HOUR);
/** Assez vieux pour répandre des bactéries. */
export const isRotten = (s: GameState, c: Carcass) => hoursDead(s, c) >= KNACKER.freshHours;
/** À quel point : 0 tant qu'il est frais, 1 dès qu'il devient dangereux, puis de plus en plus. */
export function danger(s: GameState, c: Carcass) {
  const h = hoursDead(s, c) - KNACKER.freshHours;
  return h < 0 ? 0 : 1 + (KNACKER.worst - 1) * clamp(h / (KNACKER.worstDays * 24), 0, 1);
}
/** Les volailles à portée des bactéries de ce corps. */
export const exposed = (s: GameState, c: Carcass) => s.hens.filter((h) => !h.nursery && !h.legendary && Math.hypot(h.x - c.x, h.z - c.z) < KNACKER.reach);

/** Les cases où les volailles viennent manger, boire, pondre ou rentrer : un corps n'y reste jamais. */
function busyCells(s: GameState) {
  const out = new Set<string>();
  for (const b of s.buildings) for (const [x, z] of isShelter(b) || b.type === 'nursery' ? coopDoorCells(b) : accessCells(b)) out.add(`${x},${z}`);
  return out;
}

/** Où repose un corps : là où elle est morte, ou au plus près si la place est prise. */
function restingPlace(s: GameState, x: number, z: number, self?: Carcass): Spot {
  const busy = busyCells(s);
  const free = (px: number, pz: number) => canStand(s, px, pz, 0.22) && !busy.has(`${Math.floor(px)},${Math.floor(pz)}`) && !s.carcasses.some((c) => c !== self && Math.hypot(c.x - px, c.z - pz) < BODY_GAP);
  for (let r = 0; r <= 9; r += 0.35) {
    const n = Math.max(1, Math.round((r * Math.PI * 2) / 0.45));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r * 1.7;
      const px = x + Math.sin(a) * r;
      const pz = z + Math.cos(a) * r;
      if (free(px, pz)) return [px, pz];
    }
  }
  return nearestWalkable(s, x, z) ?? [x, z];
}

/** Elle meurt : elle quitte le troupeau, son corps reste. */
export function die(s: GameState, h: Hen, cause: string): Carcass {
  s.hens.splice(s.hens.indexOf(h), 1);
  s.stats.hensDied++;
  emit(s, { kind: 'henGone', henId: h.id, reason: 'died' });
  // morte à l'intérieur (poulailler, poussinière) : le fermier l'a sortie, à côté de la porte
  const home = h.act === 'sleep' || h.nursery ? getBuilding(s, h.coopId) : undefined;
  const [x, z] = restingPlace(s, ...(home ? frontOf(home, 1.4, h.id % 2 ? 1.5 : -1.5) : ([h.x, h.z] as Spot)));
  const c: Carcass = { id: h.id, name: h.name, breed: h.breed, x, z, heading: h.heading, t: s.clock.t, cause };
  if (h.rooster) c.rooster = true;
  if (h.young) c.young = h.young;
  if (h.skin) c.skin = h.skin;
  if (h.black) c.black = true;
  if (h.golden) c.golden = true;
  s.carcasses.push(c);
  return c;
}

/** Il est appelé, et n'a pas encore fini. */
const onTheWay = (s: GameState) => !!s.knacker && s.knacker.leave === undefined;
const callAction = (s: GameState): NotifyAction => ({ kind: 'callKnacker', id: 0, label: `Appeler · ${fmtMoney(knackerPrice(s)).replace(',00', '')}` });

/** On annonce les morts, et on propose tout de suite l'équarrisseur (ou il est appelé d'office). */
export function announceDeaths(s: GameState, dead: Carcass[]) {
  if (!dead.length) return;
  const [c] = dead;
  const what = dead.length > 1 ? `${dead.length} volailles sont mortes ${dead.every((d) => d.cause === c.cause) ? c.cause : 'en même temps'}` : `${c.name} est ${c.rooster ? 'mort' : 'morte'} ${c.cause}`;
  const about = birdOf(c as unknown as Hen);
  if (onTheWay(s)) notify(s, `${what}. L’équarrisseur, déjà appelé, passera ${dead.length > 1 ? 'les prendre' : c.rooster ? 'le prendre' : 'la prendre'} aussi.`, 'bad', about);
  else if (s.settings.autoKnacker && callKnacker(s, true).ok) notify(s, `${what}. L’équarrisseur est déjà prévenu, comme vous l’avez demandé.`, 'bad', about);
  else notify(s, `${what}. À faire enlever avant que les bactéries ne se propagent.`, 'bad', about, callAction(s));
}

/** Risque, par jour, de mourir de vieillesse. */
export function oldAgeRisk(h: Pick<Hen, 'age' | 'legendary' | 'golden'>) {
  if (h.legendary || h.golden || h.age < OLD_AGE.from) return 0;
  return OLD_AGE.min + (OLD_AGE.max - OLD_AGE.min) * clamp((h.age - OLD_AGE.from) / (OLD_AGE.full - OLD_AGE.from), 0, 1);
}
/** Une fois par jour : les très vieilles volailles, et celles qui le deviennent. */
export function oldAge(s: GameState) {
  const spared = s.elderDay !== undefined && currentDay(s) < s.elderDay;
  const dead: Carcass[] = [];
  const old: Hen[] = [];
  for (const h of [...s.hens]) {
    const risk = oldAgeRisk(h);
    if (!risk) continue;
    if (h.age < OLD_AGE.from + 1) old.push(h);
    if (!spared && rand(s) < risk) dead.push(die(s, h, 'de vieillesse'));
  }
  const seniors = old.filter((h) => s.hens.includes(h));
  if (seniors.length)
    notify(s, `${seniors.length > 1 ? `${seniors.length} de vos volailles ont` : `${seniors[0].name} a`} ${OLD_AGE.from.toLocaleString('fr-FR')} jours : c’est un très grand âge. Une association peut ${seniors.length > 1 ? 'les' : seniors[0].rooster ? 'le' : 'la'} prendre en retraite.`, 'info', birdOf(seniors[0]));
  announceDeaths(s, dead);
}

// ------------------------------------------------------------- Les bactéries ----
/** Chaque heure : autour d'un corps qui se décompose, les volailles risquent de tomber malades. Renvoie les malades. */
export function spreadBacteria(s: GameState): Hen[] {
  const bad = s.carcasses.filter((c) => isRotten(s, c));
  if (!bad.length) return [];
  const care = s.workers.some((w) => w.role === 'caretaker') ? STAFF.caretakerSickFactor : 1;
  const ill: Hen[] = [];
  for (const h of s.hens) {
    if (h.sick || h.nursery || h.legendary) continue;
    let safe = 1;
    for (const c of bad) {
      const d = Math.hypot(h.x - c.x, h.z - c.z);
      if (d < KNACKER.reach) safe *= 1 - Math.min(0.9, KNACKER.sickPerHour * danger(s, c) * (1 - (0.6 * d) / KNACKER.reach));
    }
    if (safe === 1) continue;
    if (rand(s) < Math.min(0.25, 1 - safe) * care * perksAt(s, h.x, h.z).sick * BREEDS[h.breed].sensitivity * frailty(h)) {
      h.sick = true;
      ill.push(h);
    }
  }
  return ill;
}

type Warn = (key: string, text: string, everyHours: number, tone: 'warn' | 'bad', about?: Subject, action?: NotifyAction) => void;
/** Tâches de chaque heure : l'appel d'office, les bactéries et leurs alertes. */
export function knackerHourly(s: GameState, warn: Warn) {
  if (!s.carcasses.length) return;
  if (!s.knacker && s.settings.autoKnacker) {
    const r = callKnacker(s, true);
    if (!r.ok) warn('autoknacker', 'Impossible d’appeler l’équarrisseur : fonds insuffisants.', 6, 'bad', 'knacker');
  }
  const ask = s.knacker ? undefined : callAction(s);
  const ill = spreadBacteria(s);
  const rotten = s.carcasses.find((c) => isRotten(s, c));
  if (ill.length)
    warn('bacteria', `${ill.length > 1 ? `${ill.length} volailles sont tombées malades` : `${ill[0].name} est ${ill[0].rooster ? 'tombé' : 'tombée'} malade`} près d’un corps en décomposition. ${ask ? 'Faites-le enlever au plus vite.' : 'L’équarrisseur est en route.'}`, 3, 'bad', birdOf(ill[0]), ask);
  else if (rotten && ask) warn('rotten', `Le corps ${/^[aeiouyéèêàâîïôûh]/i.test(rotten.name) ? 'd’' : 'de '}${rotten.name} se décompose : ses bactéries menacent les volailles alentour.`, 8, 'bad', birdOf(rotten as unknown as Hen), ask);
}

// ------------------------------------------------------------------ L'appel ----
export const knackerPrice = (s: GameState) => KNACKER.travel + KNACKER.perBird * s.carcasses.length;

/** Le premier moment, à partir de t, où il travaille. */
function workingHour(t: number) {
  const h = hourOf(t);
  if (h >= KNACKER.open && h < KNACKER.close) return t;
  const day = Math.floor(t / TIME.DAY) * TIME.DAY;
  return (h < KNACKER.open ? day : day + TIME.DAY) + KNACKER.open * HOUR;
}
/** Le trottoir est pris par les camions du couvoir qui arrivent avant lui : il se gare après leur départ. */
function afterHatchery(s: GameState, eta: number) {
  let at = eta;
  for (const d of [...s.deliveries].sort((a, b) => a.eta - b.eta)) if (d.eta < at + DELIVERY.drive) at = Math.max(at, leaveAt(d) + DELIVERY.drive * 2 + 1);
  return at;
}
/** Combien de temps va lui prendre sa tournée, à peu près. */
function tourTime(s: GameState) {
  let len = 24;
  let [x, z] = GATE_IN;
  for (const c of s.carcasses) {
    len += Math.hypot(c.x - x, c.z - z) * 1.25;
    [x, z] = [c.x, c.z];
  }
  return (len + Math.hypot(x - GATE_IN[0], z - GATE_IN[1])) / KNACKER.speed + s.carcasses.length * KNACKER.pick + KNACKER.load * 2 + 6;
}

export function checkCallKnacker(s: GameState): ActionResult {
  if (!s.carcasses.length) return { ok: false, reason: 'Aucun corps à emporter' };
  if (onTheWay(s)) return { ok: false, reason: 'L’équarrisseur est déjà prévenu' };
  if (s.knacker) return { ok: false, reason: 'L’équarrisseur repart tout juste : rappelez-le dans un instant' };
  if (s.money < knackerPrice(s)) return { ok: false, reason: 'Fonds insuffisants' };
  return { ok: true };
}

/** Appelle l'équarrisseur : payé à la commande, il emporte tout ce qu'il trouve en arrivant. */
export function callKnacker(s: GameState, quiet = false): ActionResult {
  const chk = checkCallKnacker(s);
  if (!chk.ok) return chk;
  const n = s.carcasses.length;
  if (!spend(s, knackerPrice(s), 'equarrissage', `Équarrisseur (${n} volaille${n > 1 ? 's' : ''})`)) return { ok: false, reason: 'Fonds insuffisants' };
  const eta = workingHour(afterHatchery(s, workingHour(s.clock.t + KNACKER.delay)));
  s.knacker = { id: newId(s), eta, until: eta + tourTime(s), bag: 0, got: 0 };
  if (!quiet) notify(s, `L’équarrisseur est prévenu : ${arrival(s, s.knacker)}.`, 'good', 'knacker');
  return { ok: true };
}

/** « il arrive d'ici peu », « il passera demain dès 7 h ». */
export function arrival(s: GameState, K: KnackerVisit) {
  if (K.leave !== undefined) return 'il a tout emporté et repart';
  if (K.man) return 'il ramasse les corps';
  const wait = K.eta - s.clock.t;
  if (wait < HOUR * 3) return 'son camion arrive d’ici peu';
  const h = hourOf(K.eta);
  const at = `${Math.floor(h)} h${Math.floor((h % 1) * 60) >= 10 ? ` ${Math.floor((h % 1) * 60)}` : ''}`;
  return Math.floor(K.eta / TIME.DAY) > Math.floor(s.clock.t / TIME.DAY) ? `il passera demain dès ${at}` : `il passera vers ${at}`;
}

// ----------------------------------------------------------------- Sa tournée ----
/** Depuis quand il marche vers le même but : coincé, il fait avec ce qu'il a sous la main. */
const legs = new WeakMap<KnackerMan, { t: number; max: number }>();
/** Trajets de suite sans rien ramasser : au-delà, il renonce à s'approcher davantage. */
const tries = new WeakMap<KnackerMan, number>();
const layouts = new WeakMap<GameState, number>();

const flat = (way: Spot[]) => way.flatMap(([x, z]) => [x, z]);
const pathTo = (s: GameState, m: KnackerMan, x: number, z: number) => planPath(s, m.x, m.z, x, z, 0.16, 'human') ?? planPath(s, m.x, m.z, x, z, 0.16, 'free');

function setAct(m: KnackerMan, act: KnackerMan['act'], path: number[] = []) {
  m.act = act;
  m.t = 0;
  m.path = path;
  let len = 0;
  for (let i = 0, x = m.x, z = m.z; i < path.length; x = path[i], z = path[i + 1], i += 2) len += Math.hypot(path[i] - x, path[i + 1] - z);
  legs.set(m, { t: 0, max: 12 + (len / KNACKER.speed) * 2.5 });
}

/** Il avance d'un pas ; vrai une fois arrivé (ou s'il est bloqué depuis trop longtemps). */
function walk(s: GameState, m: KnackerMan, dt: number) {
  let left = KNACKER.speed * dt;
  const leg = legs.get(m);
  if (leg) leg.t += dt;
  // un client traverse juste devant lui : il le laisse passer
  if (m.path.length >= 2 && m.z > 31 && (leg?.t ?? 0) < (leg?.max ?? 0)) {
    const d = Math.hypot(m.path[0] - m.x, m.path[1] - m.z) || 1;
    const ux = (m.path[0] - m.x) / d;
    const uz = (m.path[1] - m.z) / d;
    if ([...s.customers, ...s.petCustomers].some((c) => (c.x - m.x) * ux + (c.z - m.z) * uz > 0.05 && Math.hypot(c.x - m.x - ux * 0.35, c.z - m.z - uz * 0.35) < 0.45)) return false;
  }
  while (m.path.length >= 2 && left > 0) {
    const dx = m.path[0] - m.x;
    const dz = m.path[1] - m.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-3) {
      let turn = Math.atan2(dx, dz) - m.heading;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      m.heading += clamp(turn, -8 * dt, 8 * dt);
      const step = Math.min(d, left);
      m.x += (dx / d) * step;
      m.z += (dz / d) * step;
      left -= step;
      if (step < d) break;
    }
    m.path.splice(0, 2);
  }
  return m.path.length < 2 || (!!leg && leg.t > leg.max);
}

const face = (m: KnackerMan, x: number, z: number) => (m.heading = Math.atan2(x - m.x, z - m.z));
/** Sa caisse : assez grande pour finir en trois voyages, même après une catastrophe. */
const crateSize = (K: KnackerVisit, s: GameState) => Math.max(KNACKER.crate, Math.ceil((s.carcasses.length + K.bag + K.got) / 3));

/** Le corps le plus proche, et un point juste à côté d'où le ramasser. */
function nextBody(s: GameState, m: KnackerMan) {
  let best: Carcass | null = null;
  let bd = Infinity;
  for (const c of s.carcasses) {
    const d = Math.hypot(c.x - m.x, c.z - m.z);
    if (d < bd) [best, bd] = [c, d];
  }
  return best;
}
function goNext(s: GameState, K: KnackerVisit, m: KnackerMan) {
  const c = K.bag < crateSize(K, s) ? nextBody(s, m) : null;
  if (!c) {
    const out = [...WAY_IN].reverse();
    setAct(m, 'back', [...(pathTo(s, m, ...GATE_IN) ?? []), ...flat(out), ...REAR]);
    return;
  }
  // il s'arrête un pas avant, sans marcher dessus
  const n = (tries.get(m) ?? 0) + 1;
  tries.set(m, n);
  const near = Math.hypot(c.x - m.x, c.z - m.z) < 0.75;
  const way = near || n > 5 ? null : pathTo(s, m, c.x, c.z);
  if (!way) {
    // déjà à côté (ou hors d'atteinte, enfermé entre des bâtiments : il le prend d'où il est)
    setAct(m, 'pick');
    face(m, c.x, c.z);
    return;
  }
  const [px, pz] = way.length >= 4 ? [way[way.length - 4], way[way.length - 3]] : [m.x, m.z];
  const l = Math.hypot(c.x - px, c.z - pz);
  const k = Math.max(0, l - 0.5) / (l || 1);
  way.splice(-2, 2, px + (c.x - px) * k, pz + (c.z - pz) * k);
  setAct(m, 'go', way);
}

/** Un bâtiment vient d'être posé sur un corps : il est déplacé juste à côté. */
function settleBodies(s: GameState) {
  const v = rt(s).version;
  if (layouts.get(s) === v) return;
  layouts.set(s, v);
  for (const c of s.carcasses) if (!canStand(s, c.x, c.z, 0.12)) [c.x, c.z] = restingPlace(s, c.x, c.z, c);
}

/** Le camion est garé devant la ferme : les livraisons attendent leur tour. */
export const knackerParked = (s: GameState) => !!s.knacker && s.clock.t >= s.knacker.eta;

/** Tout est chargé : le camion repart. */
function finish(s: GameState, K: KnackerVisit) {
  const n = K.got + K.bag;
  delete K.man;
  K.leave = K.until = s.clock.t + 1.2;
  if (n) notify(s, `L’équarrisseur est passé : ${n > 1 ? `${n} corps emportés` : 'le corps est emporté'}, plus aucun risque de bactéries.`, 'good', 'knacker');
}

export function updateKnacker(s: GameState, dt: number) {
  if (s.carcasses.length) settleBodies(s);
  const K = s.knacker;
  if (!K) return;
  const t = s.clock.t;
  const m = K.man;
  if (!m) {
    if (K.leave !== undefined) {
      if (t >= K.leave) s.knacker = null;
      return;
    }
    if (t < K.eta) {
      const at = afterHatchery(s, K.eta);
      if (at > K.eta) {
        K.until += at - K.eta;
        K.eta = at;
      }
      return;
    }
    // pris dans la circulation : on l'attend
    if (K.late && (K.held ?? 0) < KNACKER.maxLate) {
      K.held = (K.held ?? 0) + dt;
      K.eta = t + dt * 0.5;
      K.until += dt;
      return;
    }
    if (!s.carcasses.length) return finish(s, K);
    K.man = { x: CAB[0], z: CAB[1], heading: 0, path: [], act: 'out', t: 0 };
    setAct(K.man, 'out', [...KERB, ...REAR]);
    return;
  }
  m.t += dt;
  K.until = Math.max(K.until, t + 6);
  switch (m.act) {
    case 'out':
      if (walk(s, m, dt)) setAct(m, 'gear');
      break;
    case 'gear':
      face(m, KNACKER.stopX, 39.3);
      if (m.t >= KNACKER.load) setAct(m, 'go', flat(WAY_IN));
      break;
    case 'go':
      // (passé le portail, il se dirige vers le premier corps ; arrivé près de l'un d'eux, il le ramasse)
      if (walk(s, m, dt)) goNext(s, K, m);
      break;
    case 'pick': {
      const c = nextBody(s, m);
      if (!c || m.t < KNACKER.pick) break;
      // tout ce qu'il a à portée de bras, tant que la caisse n'est pas pleine
      const near = s.carcasses.filter((o) => o === c || Math.hypot(o.x - m.x, o.z - m.z) < KNACKER.arm).slice(0, Math.max(1, crateSize(K, s) - K.bag));
      s.carcasses = s.carcasses.filter((o) => !near.includes(o));
      K.bag += near.length;
      tries.delete(m);
      goNext(s, K, m);
      break;
    }
    case 'back':
      if (walk(s, m, dt)) {
        [m.x, m.z] = REAR;
        setAct(m, 'load');
      }
      break;
    case 'load':
      face(m, KNACKER.stopX, 39.3);
      if (m.t < KNACKER.load) break;
      K.got += K.bag;
      K.bag = 0;
      if (s.carcasses.length) setAct(m, 'go', flat(WAY_IN));
      else setAct(m, 'home', [...KERB, ...CAB]);
      break;
    case 'home':
      if (!walk(s, m, dt)) break;
      finish(s, K);
  }
}

/**
 * Personne ne marche sur un corps : quand (x, z) est trop près, un point juste à côté où l'on peut se tenir (`ok`),
 * toujours contourné du même côté tant qu'il y a la place (sans quoi celui qui arrive tout droit buterait dessus).
 */
export function besideBodies(s: GameState, id: number, x: number, z: number, gap: number, ok: (x: number, z: number) => boolean = () => true): Spot | null {
  for (const c of s.carcasses) {
    const dx = x - c.x;
    const dz = z - c.z;
    if (Math.abs(dx) >= gap || Math.abs(dz) >= gap) continue;
    const d = Math.hypot(dx, dz);
    if (d >= gap) continue;
    const side = (id + c.id) % 2 ? 1 : -1;
    const turn = 0.12 + ((gap - d) / gap) * 0.5;
    // (contre un mur : de l'autre côté du corps, ou plus loin autour)
    for (const k of [turn, 0, -turn, 0.7, -0.7, 1.3, -1.3, 2, -2]) {
      const a = Math.atan2(dx, dz) + side * k;
      const px = c.x + Math.sin(a) * (gap + 0.01);
      const pz = c.z + Math.cos(a) * (gap + 0.01);
      if (ok(px, pz)) return [px, pz];
    }
  }
  return null;
}
