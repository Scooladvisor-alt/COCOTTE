// Le cours de la Cocotte : une part d'une entreprise imaginaire, la Compagnie Cocotte, qui vend des œufs
// dans tout le pays. Son cours bouge chaque heure de jeu : le prix des œufs et du grain, les actualités,
// l'humeur des autres acheteurs. Personne ne peut le prévoir ; sur la durée il monte un peu, avec des
// passages difficiles. C'est un terrain d'exercice : tout est inventé, rien ne suit une vraie action.
// Le hasard est à part (v.rng) : le cours ne change rien au reste de la partie.
import { HOUR } from '../config/balance';
import { currentDay, emit, notify } from './core';
import { earn, fmtMoney, spend } from './economy';
import { SEASON_DAYS, YEAR_DAYS, seasonIndexOfDay } from './seasons';
import type { ActionResult, GameState, Invest, InvestNews } from './types';

export const INVEST = {
  /** Cours de départ (centimes). */
  start: 1000,
  min: 50,
  max: 10_000_000,
  /** Hausse moyenne visée sur une année de jeu, hors dividendes. */
  yearly: 0.09,
  /** Agitation ordinaire d'une journée. */
  dayVol: 0.016,
  /** Frais de courtage, à l'achat comme à la vente. */
  fee: 0.005,
  /** Dividende versé à la fin de chaque saison, en part du cours. */
  dividend: 0.008,
  /** Le grain cher pèse sur le cours, les œufs bien vendus le soutiennent. */
  grain: 0.25,
  eggs: 0.3,
  /** Actualités par jour, en moyenne. */
  newsPerDay: 0.4,
  /** Après un krach, le cours se redresse un peu plus vite que d'habitude, sans que rien ne le garantisse. */
  healDays: 20,
  heal: 0.0035,
  /** Relevés gardés : les 48 dernières heures et 112 clôtures (quatre années de jeu). */
  hours: 48,
  days: 112,
  news: 8,
  /** Une actualité de cette ampleur est annoncée à qui possède des parts. */
  loud: 0.06,
  /** L'achat programmé laisse toujours en caisse de quoi payer ces nuits de charges. */
  cushion: 3,
} as const;

interface NewsDef {
  id: string;
  title: string;
  why: string;
  lo: number;
  hi: number;
  w: number;
  /** Saisons où l'on en parle (0 : printemps). */
  only?: number[];
}
/** Les actualités : ce qui se passe, et pourquoi le cours réagit. */
export const NEWS: NewsDef[] = [
  { id: 'resultats', title: 'Bénéfices meilleurs que prévu', why: 'Le cours monte parce que la nouvelle dépasse ce que tout le monde attendait déjà.', lo: 0.03, hi: 0.08, w: 3 },
  { id: 'deception', title: 'Bénéfices en dessous des attentes', why: 'L’entreprise gagne de l’argent, mais moins qu’espéré : les acheteurs avaient payé trop cher.', lo: -0.08, hi: -0.03, w: 3 },
  { id: 'contrat', title: 'Un grand contrat avec des boulangeries', why: 'Plus de ventes assurées, donc plus de bénéfices à venir : une part vaut davantage.', lo: 0.04, hi: 0.09, w: 2 },
  { id: 'concurrent', title: 'Un concurrent casse ses prix', why: 'Pour garder ses clients, la Compagnie devra vendre moins cher et gagnera moins.', lo: -0.07, hi: -0.03, w: 2 },
  { id: 'recette', title: 'Une recette aux œufs fait fureur', why: 'La demande augmente : la Compagnie vend plus d’œufs, à meilleur prix.', lo: 0.02, hi: 0.06, w: 2 },
  { id: 'moisson', title: 'La moisson est excellente', why: 'Le grain sera moins cher : nourrir les poules coûtera moins.', lo: 0.02, hi: 0.05, w: 2, only: [1, 2] },
  { id: 'secheresse', title: 'La sécheresse abîme les récoltes', why: 'Le grain sera plus cher : nourrir les poules coûtera plus.', lo: -0.06, hi: -0.02, w: 2, only: [0, 1] },
  { id: 'taux', title: 'Les taux d’intérêt montent', why: 'Emprunter coûte plus cher aux entreprises, et l’épargne sans risque attire davantage.', lo: -0.05, hi: -0.02, w: 2 },
  { id: 'detente', title: 'Les taux d’intérêt baissent', why: 'Emprunter coûte moins cher aux entreprises : elles peuvent grandir plus facilement.', lo: 0.02, hi: 0.05, w: 2 },
  { id: 'grippe', title: 'Des élevages touchés par la grippe aviaire', why: 'Des poules en moins, des œufs en moins : les bénéfices vont souffrir.', lo: -0.13, hi: -0.06, w: 1.4, only: [2, 3] },
  { id: 'rumeur', title: 'Une rumeur de rachat circule', why: 'Certains achètent sans attendre la confirmation. On saura bientôt si c’était vrai.', lo: 0.04, hi: 0.07, w: 1.6 },
  { id: 'krach', title: 'Krach : tous les marchés plongent', why: 'La peur gagne tout le monde : on vend en même temps, même les entreprises solides.', lo: -0.28, hi: -0.16, w: 0.5 },
];
const TAIL: Record<string, { title: string; why: string }> = {
  confirme: { title: 'La rumeur de rachat est confirmée', why: 'Ceux qui avaient acheté avaient vu juste, cette fois : une rumeur reste un pari.' },
  dementi: { title: 'La rumeur de rachat était fausse', why: 'Le cours rend ce qu’il avait pris : la hausse ne reposait sur rien de solide.' },
};
export const newsText = (id: string) => NEWS.find((n) => n.id === id) ?? TAIL[id] ?? null;

// ------------------------------------------------------------------ Le cours ----
function roll(v: Invest) {
  v.rng = (v.rng + 0x6d2b79f5) | 0;
  let t = Math.imul(v.rng ^ (v.rng >>> 15), 1 | v.rng);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const gauss = (v: Invest) => Math.sqrt(-2 * Math.log(1 - roll(v))) * Math.cos(2 * Math.PI * roll(v));

/** Ce que les actualités changent en moyenne : la pente ordinaire le compense, pour tenir la hausse visée. */
const offered = [0, 1, 2, 3].map((sea) => NEWS.filter((n) => !n.only || n.only.includes(sea)));
const newsMean =
  offered.reduce((a, list) => {
    const w = list.reduce((x, n) => x + n.w, 0);
    // (un krach est suivi d'un redressement partiel)
    return a + list.reduce((x, n) => x + n.w * (Math.log(1 + (n.lo + n.hi) / 2) + (n.id === 'krach' ? INVEST.healDays * INVEST.heal : 0)), 0) / w;
  }, 0) / 4;
const DRIFT = (Math.log(1 + INVEST.yearly) / YEAR_DAYS - INVEST.newsPerDay * newsMean) / 24;

function publish(v: Invest, id: string, move: number, h: number) {
  v.news = [{ id, h, move: Math.round(move * 1000) / 1000 }, ...v.news].slice(0, INVEST.news);
  v.heat = Math.min(2.5, v.heat + Math.abs(move) * 9);
  v.why.news += Math.log(1 + move);
  return Math.log(1 + move);
}

/** Une heure de cotation. `h` : l'heure absolue de jeu ; `grain` et `eggs` : le marché de la ferme. */
function tick(v: Invest, h: number, grain: number, eggs: number): InvestNews | null {
  const day = Math.floor(h / 24) + 1;
  let move = 0;
  const crowd = DRIFT + (gauss(v) * INVEST.dayVol * (1 + v.heat)) / Math.sqrt(24) + (v.heal > 0 ? INVEST.heal / 24 : 0);
  if (v.heal > 0) v.heal--;
  v.heat *= 0.95;
  v.why.crowd += crowd;
  move += crowd;
  const g = -INVEST.grain * Math.log(grain / v.grain);
  const e = INVEST.eggs * Math.log(eggs / v.eggs);
  v.why.grain += g;
  v.why.eggs += e;
  v.grain = grain;
  v.eggs = eggs;
  move += g + e;

  const before = v.news[0];
  if (v.rumour > 0) {
    // la rumeur se dénoue : une fois sur deux elle était fausse
    if (--v.rumour === 0) {
      const size = 0.04 + roll(v) * 0.03;
      const real = roll(v) < 0.5;
      move += publish(v, real ? 'confirme' : 'dementi', real ? size : -size, h);
    }
  } else if (roll(v) < INVEST.newsPerDay / 24) {
    // (on ne relit pas deux fois de suite la même chose)
    const told = v.news.slice(0, 3).map((n) => n.id);
    const list = offered[seasonIndexOfDay(((day - 1) % YEAR_DAYS + YEAR_DAYS) % YEAR_DAYS + 1)].filter((n) => !told.includes(n.id));
    let k = roll(v) * list.reduce((a, n) => a + n.w, 0);
    const n = list.find((x) => (k -= x.w) < 0) ?? list[0];
    move += publish(v, n.id, n.lo + roll(v) * (n.hi - n.lo), h);
    if (n.id === 'rumeur') v.rumour = 20 + Math.floor(roll(v) * 30);
    if (n.id === 'krach') v.heal = INVEST.healDays * 24;
  }
  v.price = Math.max(INVEST.min, Math.min(INVEST.max, v.price * Math.exp(move)));
  v.hours.push(Math.round(v.price));
  if (v.hours.length > INVEST.hours) v.hours.splice(0, v.hours.length - INVEST.hours);
  return v.news[0] !== before ? v.news[0] : null;
}
function close(v: Invest) {
  v.days.push(Math.round(v.price));
  if (v.days.length > INVEST.days) v.days.splice(0, v.days.length - INVEST.days);
}

/** Un cours tout neuf, avec son passé : la courbe n'est pas vide le premier jour. */
export function newInvest(seed: number, hour: number): Invest {
  const v: Invest = {
    price: INVEST.start, rng: (seed ^ 0x51ed270b) | 0, heat: 0, heal: 0, rumour: 0, grain: 1, eggs: 1,
    why: { news: 0, eggs: 0, grain: 0, crowd: 0 }, hours: [], days: [], news: [], shares: 0, cost: 0, auto: 0, skipped: false, won: 0, fees: 0, trades: [],
  };
  const from = (Math.floor(hour / 24) - INVEST.days) * 24;
  for (let h = from; h <= hour; h++) {
    if (h > from && h % 24 === 0) {
      close(v);
      v.why = { news: 0, eggs: 0, grain: 0, crowd: 0 };
    }
    tick(v, h, 1, 1);
  }
  // (on ramène la courbe pour que la part vaille 10 € au moment où la partie commence)
  const k = INVEST.start / v.price;
  v.price = INVEST.start;
  v.hours = v.hours.map((p) => Math.round(p * k));
  v.days = v.days.map((p) => Math.round(p * k));
  return v;
}

const eggTrend = (s: GameState) => {
  const all = Object.values(s.market.trend);
  return all.length ? all.reduce((a, b) => a + b, 0) / all.length : 1;
};

/** Chaque heure de jeu : le cours bouge. */
export function investHour(s: GameState) {
  const v = s.invest;
  const news = tick(v, s.clock.lastHourTick, s.market.grainIndex || 1, eggTrend(s));
  if (news && v.shares > 0 && Math.abs(news.move) >= INVEST.loud)
    notify(s, `${newsText(news.id)!.title}. La Cocotte ${news.move > 0 ? 'gagne' : 'perd'} ${pct(Math.abs(news.move))} : elle vaut ${fmtMoney(sharePrice(s))}.`, news.move > 0 ? 'good' : 'warn', 'invest');
}

/** À minuit : la clôture, le dividende en fin de saison, puis l'achat programmé. */
export function investDay(s: GameState, day: number, charges: number) {
  const v = s.invest;
  close(v);
  v.why = { news: 0, eggs: 0, grain: 0, crowd: 0 };
  v.trades = v.trades.filter((d) => d > day - 7);
  if (day % SEASON_DAYS === 0 && v.shares > 0) {
    const paid = Math.round(v.price * INVEST.dividend * v.shares);
    if (paid > 0) {
      v.won += paid;
      earn(s, paid, 'gains', 'Dividende de la Cocotte');
      notify(s, `Dividende de la saison : vos ${v.shares.toLocaleString('fr-FR')} parts de Cocotte vous rapportent ${fmtMoney(paid)}.`, 'good', 'invest');
    }
  }
  if (v.auto > 0) {
    const q = quoteBuy(s, v.auto);
    v.skipped = q.shares < 1 || s.money - q.total < charges * INVEST.cushion;
    if (!v.skipped) buy(s, q.shares, 'Achat programmé de Cocotte');
  }
}

// --------------------------------------------------------- Acheter, vendre ----
export const pct = (r: number, digits = 1) => `${(r * 100).toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}\u00a0%`;
export const sharePrice = (s: GameState) => Math.round(s.invest.price);
/** Valeur des parts au cours du moment. */
export const investValue = (s: GameState) => s.invest.shares * sharePrice(s);
/** Prix moyen payé pour une part (0 : aucune part). */
export const averagePrice = (s: GameState) => (s.invest.shares ? s.invest.cost / s.invest.shares : 0);
/** Variation du cours depuis la clôture de la veille. */
export const dayMove = (s: GameState) => {
  const last = s.invest.days[s.invest.days.length - 1];
  return last ? sharePrice(s) / last - 1 : 0;
};
const feeOf = (gross: number) => Math.ceil(gross * INVEST.fee);

/** Ce qu'on obtient pour une somme : des parts entières, frais compris. */
export function quoteBuy(s: GameState, amount: number) {
  const p = sharePrice(s);
  let shares = Math.max(0, Math.floor(amount / (p * (1 + INVEST.fee))));
  while (shares > 0 && shares * p + feeOf(shares * p) > amount) shares--;
  const gross = shares * p;
  return { shares, gross, fee: feeOf(gross), total: gross + feeOf(gross) };
}
/** Ce que rapporte une vente : le montant reçu, et le gain ou la perte par rapport au prix payé. */
export function quoteSell(s: GameState, shares: number) {
  const v = s.invest;
  const n = Math.max(0, Math.min(v.shares, Math.round(shares)));
  const gross = n * sharePrice(s);
  const basis = n === v.shares ? v.cost : Math.round((v.cost * n) / Math.max(1, v.shares));
  return { shares: n, gross, fee: feeOf(gross), net: gross - feeOf(gross), basis, gain: gross - basis };
}

function buy(s: GameState, shares: number, label: string): boolean {
  const v = s.invest;
  const gross = shares * sharePrice(s);
  const fee = feeOf(gross);
  if (s.money < gross + fee) return false;
  spend(s, gross, 'placement', label);
  spend(s, fee, 'courtage', 'Frais de courtage');
  v.shares += shares;
  v.cost += gross;
  v.fees += fee;
  return true;
}

export function buyShares(s: GameState, shares: number): ActionResult {
  shares = Math.round(shares);
  if (!Number.isFinite(shares) || shares < 1) return { ok: false, reason: `Il faut au moins ${fmtMoney(quoteBuyOne(s))} pour une part` };
  if (s.invest.shares + shares > 1e9) return { ok: false, reason: 'Vous possédez déjà presque toute la Compagnie' };
  if (!buy(s, shares, 'Achat de parts de Cocotte')) return { ok: false, reason: 'Pas assez d’argent sur le compte' };
  s.invest.trades.push(currentDay(s));
  notify(s, `${shares.toLocaleString('fr-FR')} part${shares > 1 ? 's' : ''} de Cocotte achetée${shares > 1 ? 's' : ''} à ${fmtMoney(sharePrice(s))}.`, 'good', 'invest');
  return { ok: true };
}
/** Le prix d'une seule part, frais compris. */
export const quoteBuyOne = (s: GameState) => sharePrice(s) + feeOf(sharePrice(s));

export function sellShares(s: GameState, shares: number): ActionResult {
  const v = s.invest;
  if (!v.shares) return { ok: false, reason: 'Vous n’avez aucune part à vendre' };
  const q = quoteSell(s, shares);
  if (!Number.isFinite(shares) || q.shares < 1) return { ok: false, reason: 'Choisissez au moins une part' };
  // le prix payé revient sur le compte ; seul l'écart est un gain ou une perte de la ferme
  earn(s, q.basis, 'placement', 'Vente de parts de Cocotte');
  if (q.gain >= 0) earn(s, q.gain, 'gains', 'Gain sur la vente de Cocotte');
  else spend(s, -q.gain, 'pertes', 'Perte sur la vente de Cocotte', true);
  spend(s, q.fee, 'courtage', 'Frais de courtage', true);
  v.shares -= q.shares;
  v.cost -= q.basis;
  v.won += q.gain;
  v.fees += q.fee;
  v.trades.push(currentDay(s));
  notify(
    s,
    `${q.shares.toLocaleString('fr-FR')} part${q.shares > 1 ? 's' : ''} vendue${q.shares > 1 ? 's' : ''} : ${fmtMoney(q.net)} reçus, ${q.gain >= 0 ? `dont ${fmtMoney(q.gain)} de gain` : `soit ${fmtMoney(-q.gain)} de perte`}.`,
    q.gain >= 0 ? 'good' : 'info',
    'invest',
  );
  emit(s, { kind: 'money', amount: q.net, x: 15, z: 26 });
  return { ok: true };
}

/** Achat programmé : la somme placée chaque nuit (0 : arrêté). */
export function setAutoInvest(s: GameState, amount: number): ActionResult {
  if (!Number.isFinite(amount) || amount < 0) return { ok: false, reason: 'Montant invalide' };
  s.invest.auto = Math.min(100_000_000, Math.round(amount));
  s.invest.skipped = false;
  return { ok: true };
}

// ------------------------------------------------------------------ Les leçons ----
export interface Lesson {
  id: string;
  title: string;
  text: string;
}
/** À retenir : des principes qui valent aussi pour de l'argent réel. */
export const LESSONS: Lesson[] = [
  { id: 'reserve', title: 'Gardez d’abord une réserve', text: 'On ne place que l’argent dont on n’aura pas besoin bientôt. Sinon, une panne ou une facture vous oblige à vendre au pire moment.' },
  { id: 'dette', title: 'Pas d’emprunt pour investir', text: 'Les intérêts du prêt sont certains, les gains ne le sont jamais. Si le cours baisse, vous perdez sur les deux tableaux.' },
  { id: 'panier', title: 'Pas tous vos œufs dans le même panier', text: 'Si tout votre argent dépend d’une seule entreprise, une seule mauvaise nouvelle suffit. Répartir entre plusieurs placements réduit ce risque.' },
  { id: 'panique', title: 'Vendre dans la panique coûte cher', text: 'Tant que vous gardez vos parts, la baisse reste sur le papier ; vendre la rend définitive. Mais attendre n’est pas une garantie : une action peut ne jamais remonter.' },
  { id: 'euphorie', title: 'Une hausse passée ne promet rien', text: 'Acheter parce que « ça monte », c’est souvent payer cher juste avant que cela se calme. Les performances passées ne disent pas la suite.' },
  { id: 'frais', title: 'Les frais grignotent les gains', text: 'Chaque achat et chaque vente coûtent 0,5 %. À force d’aller et venir, ce sont surtout les frais qui gagnent.' },
  { id: 'regulier', title: 'Investir un peu, régulièrement', text: 'Une même somme placée chaque jour achète plus de parts quand le cours est bas et moins quand il est haut. On n’a plus à deviner le bon moment.' },
  { id: 'temps', title: 'Le temps est votre allié', text: 'Sur quelques jours, le cours est imprévisible. Plus on reste longtemps, plus les bons et les mauvais passages se compensent, sans jamais supprimer le risque.' },
  { id: 'rendement', title: 'Pas de gain sans risque', text: 'Ce qui peut rapporter plus peut aussi perdre plus. Si l’on vous promet beaucoup, sûrement et vite, méfiez-vous : c’est souvent une arnaque.' },
];

/** La leçon qui compte le plus maintenant, d'après ce que vit le joueur. */
export function lessonNow(s: GameState, charges: number): Lesson {
  const v = s.invest;
  const pick = (id: string) => LESSONS.find((l) => l.id === id)!;
  const value = investValue(s);
  const now = Math.floor(s.clock.t / HOUR);
  const month = v.days.slice(-28);
  const mean = month.length ? month.reduce((a, b) => a + b, 0) / month.length : v.price;
  if (v.news.some((n) => n.id === 'krach' && now - n.h < 24 * 5)) return pick('panique');
  if (v.shares && s.loans.length) return pick('dette');
  if (s.money < charges * 7) return pick('reserve');
  if (v.shares && value > s.money) return pick('panier');
  if (v.trades.length >= 5) return pick('frais');
  if (v.shares && value < v.cost * 0.93) return pick('panique');
  if (v.price > mean * 1.15) return pick('euphorie');
  if (!v.shares) return pick('rendement');
  if (!v.auto) return pick('regulier');
  return pick('temps');
}

// ------------------------------------------------------------- La sauvegarde ----
/** Relit le placement d'une sauvegarde (absent des parties plus anciennes : un cours tout neuf). */
export function readInvest(raw: unknown, seed: number, hour: number): Invest {
  const fresh = newInvest(seed, hour);
  if (!raw || typeof raw !== 'object') return fresh;
  const o = raw as Record<string, unknown>;
  const n = (v: unknown, def: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : def);
  const list = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0).map(Math.round).slice(-max) : []);
  const price = n(o.price, 0, 0, INVEST.max);
  const hours = list(o.hours, INVEST.hours);
  const days = list(o.days, INVEST.days);
  const shares = Math.round(n(o.shares, 0, 0, 1e9));
  const cost = shares ? Math.round(n(o.cost, 0, 0, 1e15)) : 0;
  const why = (o.why ?? {}) as Record<string, unknown>;
  // (un cours illisible repart de zéro, mais les parts et leur prix d'achat restent au joueur)
  const base = price >= INVEST.min && hours.length && days.length ? { price, hours, days } : { price: fresh.price, hours: fresh.hours, days: fresh.days };
  return {
    ...base,
    rng: Math.round(n(o.rng, fresh.rng, -2147483648, 2147483647)) | 0,
    heat: n(o.heat, 0, 0, 2.5),
    heal: Math.round(n(o.heal, 0, 0, INVEST.healDays * 24)),
    rumour: Math.round(n(o.rumour, 0, 0, 60)),
    grain: n(o.grain, 1, 0.1, 10),
    eggs: n(o.eggs, 1, 0.1, 10),
    why: { news: n(why.news, 0, -5, 5), eggs: n(why.eggs, 0, -5, 5), grain: n(why.grain, 0, -5, 5), crowd: n(why.crowd, 0, -5, 5) },
    news: (Array.isArray(o.news) ? o.news : [])
      .filter((x): x is InvestNews => !!x && typeof x.id === 'string' && !!newsText(x.id) && Number.isFinite(x.h) && Number.isFinite(x.move))
      .map((x) => ({ id: x.id, h: Math.round(x.h), move: x.move }))
      .slice(0, INVEST.news),
    shares,
    cost,
    auto: Math.round(n(o.auto, 0, 0, 100_000_000)),
    skipped: o.skipped === true,
    won: Math.round(n(o.won, 0, -1e15, 1e15)),
    fees: Math.round(n(o.fees, 0, 0, 1e15)),
    trades: list(o.trades, 20),
  };
}
