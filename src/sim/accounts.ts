// Le bilan de la ferme sur une période : 14 jours, un mois (30 jours) ou depuis toujours. Ce qui est
// gagné et dépensé, poste par poste, et l'évolution de la trésorerie et de la dette.
// Seuls les 40 derniers jours sont gardés en détail (la sauvegarde reste légère) : au-delà, le total
// « depuis toujours » vient des compteurs de la ferme.
import { currentDay } from './core';
import { sumExpense, sumIncome } from './economy';
import type { ExpenseCat, GameState, IncomeCat } from './types';

export type Period = 'two' | 'month' | 'all';
const PERIOD_DAYS: Record<Period, number> = { two: 14, month: 30, all: Infinity };

/** Un jour du graphique : gagné, dépensé, puis trésorerie et dette en fin de journée. */
export interface DayBalance {
  day: number;
  income: number;
  expense: number;
  cash: number;
  debt: number;
}

export interface Balance {
  slices: DayBalance[];
  /** Premier jour dont on a le détail. */
  from: number;
  gained: number;
  spent: number;
  income: Partial<Record<IncomeCat, number>>;
  expense: Partial<Record<ExpenseCat, number>>;
  /** Gagné et dépensé avant ce premier jour : seul le total est connu. */
  olderIncome: number;
  olderExpense: number;
}

export function balanceOf(s: GameState, period: Period): Balance {
  const now = currentDay(s);
  const all = period === 'all';
  const days = s.finance.days.filter((d) => d.day > now - PERIOD_DAYS[period]);
  const income: Balance['income'] = {};
  const expense: Balance['expense'] = {};
  for (const d of days) {
    for (const [k, v] of Object.entries(d.income)) income[k as IncomeCat] = (income[k as IncomeCat] ?? 0) + (v ?? 0);
    for (const [k, v] of Object.entries(d.expense)) expense[k as ExpenseCat] = (expense[k as ExpenseCat] ?? 0) + (v ?? 0);
  }
  const slices = days.map((d) => ({ day: d.day, income: sumIncome(d), expense: sumExpense(d), cash: d.cashEnd, debt: d.debtEnd ?? 0 }));
  const gained = slices.reduce((a, d) => a + d.income, 0);
  const spent = slices.reduce((a, d) => a + d.expense, 0);
  const olderIncome = all ? Math.max(0, s.stats.totalIncome - gained) : 0;
  const olderExpense = all ? Math.max(0, s.stats.totalExpense - spent) : 0;
  return { slices, from: slices[0]?.day ?? now, gained: gained + olderIncome, spent: spent + olderExpense, income, expense, olderIncome, olderExpense };
}
