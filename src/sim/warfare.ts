// Cocotte War, côté ferme : l'arsenal qu'on achète, les trophées, les rangs et les primes. La bataille
// elle-même se joue à part (voir src/war) et n'abîme jamais la vraie ferme : on n'y perd ni poule, ni
// bâtiment, ni argent, seulement quelques trophées face à un autre joueur.
import { ARSENAL, ARSENAL_MAX, arsenalPrice, type ArsenalId } from '../war/rules';
import { addXp, earn, spend } from './economy';
import type { ActionResult, GameState, WarRecord } from './types';

export const WAR_PRIZE = {
  /** Trophées gagnés et perdus contre un joueur ; contre l'ordinateur, on s'entraîne : peu à gagner, rien à perdre. */
  win: 30,
  lose: 12,
  botWin: 6,
  /** Prime d'une victoire (centimes), au premier rang puis à chaque rang de plus. */
  money: 20_000,
  perRank: 12_000,
  /** Contre l'ordinateur, une fraction de la prime. */
  bot: 0.25,
  xp: 60,
  /** Batailles payées par jour réel : au-delà, on joue pour les trophées. */
  paidPerDay: 6,
  /** Combats gardés au palmarès. */
  log: 8,
};

/** Les rangs, du poussin au maréchal : chacun augmente la prime de victoire. */
export const RANKS = [
  { at: 0, name: 'Poussin de réserve' },
  { at: 60, name: 'Poulette de garde' },
  { at: 150, name: 'Caporal Coquelet' },
  { at: 300, name: 'Sergent Ergot' },
  { at: 500, name: 'Lieutenant Plumeau' },
  { at: 800, name: 'Capitaine Cocorico' },
  { at: 1200, name: 'Colonel Crête-Rouge' },
  { at: 1700, name: 'Général du Poulailler' },
  { at: 2400, name: 'Maréchal des Basses-Cours' },
];
export function rankOf(trophies: number) {
  let i = 0;
  while (i + 1 < RANKS.length && trophies >= RANKS[i + 1].at) i++;
  return { index: i, ...RANKS[i], next: RANKS[i + 1] ?? null };
}

export const newWarRecord = (): WarRecord => ({ up: {}, trophies: 0, won: 0, lost: 0, streak: 0, day: '', paid: 0, log: [] });

export const arsenalLevel = (s: GameState, id: ArsenalId) => s.war.up[id] ?? 0;

/** Achète le niveau suivant d'un préparatif. */
export function buyArsenal(s: GameState, id: ArsenalId): ActionResult {
  const def = ARSENAL.find((a) => a.id === id);
  if (!def) return { ok: false, reason: 'Préparatif inconnu.' };
  const lvl = arsenalLevel(s, id);
  if (lvl >= ARSENAL_MAX) return { ok: false, reason: `${def.name} : niveau maximum atteint.` };
  const cost = arsenalPrice(lvl);
  if (!spend(s, cost, 'arsenal', `Arsenal : ${def.name}, niveau ${lvl + 1}`)) return { ok: false, reason: 'Fonds insuffisants pour ce préparatif.' };
  s.war.up[id] = lvl + 1;
  return { ok: true };
}

export interface WarGain {
  trophies: number;
  money: number;
  xp: number;
  /** Rang atteint grâce à cette bataille. */
  rank: string | null;
  /** Plus de prime aujourd'hui : on joue pour les trophées. */
  spent: boolean;
}

/** Inscrit une bataille au palmarès et verse la prime. `today` : le jour réel (AAAA-MM-JJ). */
export function recordWar(s: GameState, foe: string, won: boolean, bot: boolean, today: string, at: number): WarGain {
  const r = s.war;
  const before = rankOf(r.trophies);
  if (r.day !== today) {
    r.day = today;
    r.paid = 0;
  }
  const gain: WarGain = { trophies: 0, money: 0, xp: 0, rank: null, spent: false };
  const old = r.trophies;
  if (won) {
    r.won++;
    if (!bot) r.streak++;
    // (les victoires d'affilée comptent un peu plus)
    r.trophies += bot ? WAR_PRIZE.botWin : WAR_PRIZE.win + Math.min(10, (r.streak - 1) * 2);
    if (r.paid < WAR_PRIZE.paidPerDay) {
      r.paid++;
      gain.money = Math.round(((WAR_PRIZE.money + WAR_PRIZE.perRank * before.index) * (bot ? WAR_PRIZE.bot : 1)) / 100) * 100;
      gain.xp = bot ? Math.round(WAR_PRIZE.xp / 3) : WAR_PRIZE.xp;
      earn(s, gain.money, 'primes', `Cocotte War : victoire contre ${foe}`);
      addXp(s, gain.xp);
    } else gain.spent = true;
  } else {
    r.lost++;
    if (!bot) {
      r.streak = 0;
      r.trophies = Math.max(0, r.trophies - WAR_PRIZE.lose);
    }
  }
  gain.trophies = r.trophies - old;
  const after = rankOf(r.trophies);
  if (after.index > before.index) gain.rank = after.name;
  r.log = [{ foe, won, bot, at }, ...r.log].slice(0, WAR_PRIZE.log);
  return gain;
}

/** Relit le palmarès d'une sauvegarde (absent des parties d'avant Cocotte War). */
export function readWarRecord(raw: unknown): WarRecord {
  const out = newWarRecord();
  if (!raw || typeof raw !== 'object') return out;
  const o = raw as Record<string, unknown>;
  const n = (v: unknown, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(hi, Math.round(v))) : 0);
  const up = (o.up && typeof o.up === 'object' ? o.up : {}) as Record<string, unknown>;
  for (const a of ARSENAL) {
    const l = n(up[a.id], ARSENAL_MAX);
    if (l) out.up[a.id] = l;
  }
  out.trophies = n(o.trophies, 1e6);
  out.won = n(o.won, 1e6);
  out.lost = n(o.lost, 1e6);
  out.streak = n(o.streak, 1e6);
  out.day = typeof o.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.day) ? o.day : '';
  out.paid = n(o.paid, 1000);
  if (Array.isArray(o.log))
    for (const e of o.log.slice(0, WAR_PRIZE.log)) {
      const l = e as Record<string, unknown> | null;
      if (l && typeof l.foe === 'string') out.log.push({ foe: l.foe.slice(0, 32), won: l.won === true, bot: l.bot === true, at: n(l.at, 1e15) });
    }
  return out;
}
