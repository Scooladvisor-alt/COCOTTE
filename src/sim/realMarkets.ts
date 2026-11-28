// Cours réels : le prix de l'or et le taux Euribor viennent du vrai monde (voir src/markets.ts, qui
// les télécharge). Ils sont communs à toutes les parties, comme dans la vraie vie : ce module garde
// les derniers cours connus ; sans réseau, le jeu utilise les derniers relevés (valeurs de secours).
import { EGG_TYPES, MARKETS, RARE } from '../config/balance';
import type { EggType } from './types';

export interface RealMarkets {
  /** Cours de l'or, en dollars l'once troy. */
  goldUsdOz: number;
  /** Euros pour un dollar. */
  eurPerUsd: number;
  /** Euribor 1 an (taux annuel, 0.032 = 3,2 %). */
  euribor: number;
  /** Mois de l'Euribor (AAAA-MM). */
  euriborPeriod: string;
  /** Indice des prix des œufs en France (Eurostat, base 100 = moyenne 2025). */
  eggIndex: number;
  /** Hausse du prix des œufs sur un an (0.03 = +3 %). */
  eggInflation: number;
  /** Inflation générale en France sur un an. */
  inflation: number;
  /** Mois de ces chiffres (AAAA-MM). */
  pricePeriod: string;
  /** Date du cours de l'or (horloge réelle, ms). */
  at: number;
  /** true quand les cours viennent d'être téléchargés, false pour les valeurs de secours. */
  live: boolean;
}

let current: RealMarkets = { ...MARKETS.fallback, live: false };

export const realMarkets = (): RealMarkets => current;

const ok = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

/** Remplace les cours connus par ceux reçus (chaque valeur absurde ou manquante est ignorée). */
export function setRealMarkets(m: Partial<RealMarkets>) {
  current = {
    goldUsdOz: ok(m.goldUsdOz, 300, 50000) ? m.goldUsdOz : current.goldUsdOz,
    eurPerUsd: ok(m.eurPerUsd, 0.3, 3) ? m.eurPerUsd : current.eurPerUsd,
    euribor: ok(m.euribor, -0.02, 0.2) ? m.euribor : current.euribor,
    euriborPeriod: typeof m.euriborPeriod === 'string' && /^\d{4}-\d{2}$/.test(m.euriborPeriod) ? m.euriborPeriod : current.euriborPeriod,
    eggIndex: ok(m.eggIndex, 50, 300) ? m.eggIndex : current.eggIndex,
    eggInflation: ok(m.eggInflation, -0.5, 1) ? m.eggInflation : current.eggInflation,
    inflation: ok(m.inflation, -0.2, 0.5) ? m.inflation : current.inflation,
    pricePeriod: typeof m.pricePeriod === 'string' && /^\d{4}-\d{2}$/.test(m.pricePeriod) ? m.pricePeriod : current.pricePeriod,
    at: ok(m.at, 0, 1e15) ? m.at : current.at,
    live: m.live ?? current.live,
  };
  return current;
}

/** Revient aux valeurs de secours (tests). */
export function resetRealMarkets() {
  current = { ...MARKETS.fallback, live: false };
}

/** Prix d'un gramme d'or, en euros. */
export const goldEurPerGram = () => (current.goldUsdOz * current.eurPerUsd) / MARKETS.troyOunceGrams;

/** Valeur de l'or d'un œuf d'or (centimes, à l'euro près) : son poids d'or au cours du jour. */
export const goldEggValue = () => Math.max(100, Math.round(goldEurPerGram() * MARKETS.goldEggGrams) * 100);

/** Ce que le collectionneur paie un œuf d'or : le cours du jour moins sa marge. */
export const goldCollectorValue = () => Math.round((goldEggValue() * MARKETS.collectorShare) / 100) * 100;

/** Taux de référence des prêts de la banque : l'Euribor 1 an. */
export const referenceRate = () => current.euribor;

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** « octobre 2026 » pour « 2026-10 ». */
export function monthLabel(period: string) {
  const [y, m] = period.split('-').map(Number);
  return MONTHS[(m ?? 1) - 1] ? `${MONTHS[m - 1]} ${y}` : period;
}

/** Prix d'un œuf légendaire chez le collectionneur : plusieurs œufs d'or au cours du jour. */
export const phoenixEggValue = () => goldEggValue() * RARE.phoenixGoldEggs;

/** Valeur d'une poule légendaire adulte (centimes). */
export const legendaryHenValue = () => Math.round((goldEggValue() * RARE.goldHenEggs * RARE.legendaryGoldHens) / 100) * 100;

/**
 * Valeur de référence d'un œuf aujourd'hui (centimes) : son prix de 2025, indexé sur l'inflation réelle
 * du prix des œufs en France. Le cours du marché du jour (saison, tendance) part de cette valeur.
 */
export const eggRefNow = (type: EggType) => Math.max(1, Math.round((EGG_TYPES[type].ref * current.eggIndex) / 100));
