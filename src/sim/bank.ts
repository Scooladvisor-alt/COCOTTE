// Banque : prêts express. L'argent est versé tout de suite ; on rembourse une échéance fixe chaque
// nuit à minuit (avec les autres charges), pendant 7, 14 ou 28 jours (28 jours = une année de jeu).
// Le taux annuel suit le vrai Euribor 1 an (publié chaque mois par la BCE), majoré selon la durée
// et la situation de la ferme ; il est fixé à la signature. Coût du crédit = capital × taux × durée / 28 jours.
// Même sans le sou (compte à −5 000 €), 50 € sont toujours prêtables ; le plafond grandit avec les
// ventes et la valeur de la ferme. Remboursement anticipé possible, sans frais, en tout ou en partie et
// autant de fois qu'on veut : le capital rendu ne coûte plus rien, les échéances suivantes diminuent.
import { currentDay, emit, newId, notify } from './core';
import { earn, farmLevel, fmtMoney, spend, today, withBookingDay } from './economy';
import { henValue } from './hens';
import { monthLabel, realMarkets, referenceRate } from './realMarkets';
import { YEAR_DAYS } from './seasons';
import type { ActionResult, GameState, Loan } from './types';

export const BANK = {
  /** Prêt minimum, toujours accordé (centimes). */
  minLoan: 5000,
  /** Pas du curseur (centimes). */
  step: 1000,
  durations: [7, 14, 28] as const,
  /** Prêts en cours au maximum. */
  maxLoans: 5,
  /** Remboursement anticipé minimum (centimes), sauf pour solder un reste plus petit. */
  minRepay: 100,
  /** Taux annuel minimum, même quand l'Euribor est très bas (ou négatif). */
  minRate: 0.005,
  /** Majoration selon la durée. */
  durationRate: { 7: 0, 14: 0.005, 28: 0.01 } as Record<number, number>,
  /** Majoration quand le compte est à découvert. */
  overdraftRate: 0.02,
  /** Majoration quand on est déjà très endetté (plus de la moitié du plafond). */
  heavyDebtRate: 0.015,
  /** Pauses d'échéances possibles (jours), une seule fois par prêt. */
  pauses: [3, 7] as const,
};

export type Duration = (typeof BANK.durations)[number];

/** Capital restant dû sur tous les prêts. */
export const totalDebt = (s: GameState) => s.loans.reduce((a, l) => a + l.capitalLeft, 0);
/** Échéances à payer cette nuit. */
export const dailyDue = (s: GameState) => s.loans.reduce((a, l) => a + ((l.pausedUntil ?? 0) >= currentDay(s) ? 0 : Math.min(l.daily, l.capitalLeft + l.interestLeft)), 0);

/** Ventes moyennes par jour sur la dernière semaine (sert à évaluer la capacité de remboursement). */
function avgSales(s: GameState) {
  const days = s.finance.days.slice(-8, -1);
  if (!days.length) return 0;
  const sum = days.reduce((a, d) => a + (d.income.etal ?? 0) + (d.income.cooperative ?? 0) + (d.income.commandes ?? 0) + (d.income.contrats ?? 0), 0);
  return sum / days.length;
}

/** Valeur de la ferme : installations (prix payé) et volailles. */
function farmAssets(s: GameState) {
  return s.buildings.reduce((a, b) => a + b.invested, 0) + s.hens.reduce((a, h) => a + henValue(h), 0);
}

/** Ce que la banque accepterait de prêter au total (avant déduction des dettes). */
function grossLimit(s: GameState) {
  return BANK.minLoan + avgSales(s) * 14 + farmAssets(s) * 0.4 + farmLevel(s) * 3000;
}

/** Montant maximum empruntable maintenant (jamais moins de 50 €). */
export function creditLimit(s: GameState) {
  const raw = grossLimit(s) - totalDebt(s);
  return Math.max(BANK.minLoan, Math.floor(raw / BANK.step) * BANK.step);
}

/** Taux annuel proposé aujourd'hui pour une durée, avec le détail de son calcul. */
export function loanRate(s: GameState, days: Duration) {
  const parts: Array<{ label: string; rate: number }> = [{ label: `Euribor 1 an (${monthLabel(realMarkets().euriborPeriod)})`, rate: referenceRate() }];
  if (BANK.durationRate[days]) parts.push({ label: `Durée ${days} jours`, rate: BANK.durationRate[days] });
  if (s.money < 0) parts.push({ label: 'Compte à découvert', rate: BANK.overdraftRate });
  if (totalDebt(s) > grossLimit(s) * 0.5) parts.push({ label: 'Déjà très endetté', rate: BANK.heavyDebtRate });
  const rate = Math.max(BANK.minRate, parts.reduce((a, p) => a + p.rate, 0));
  return { rate: Math.round(rate * 10000) / 10000, parts };
}

/** Simulation d'un prêt : échéance quotidienne, total remboursé, coût du crédit. */
export function quoteLoan(s: GameState, amount: number, days: Duration) {
  const { rate, parts } = loanRate(s, days);
  const interest = Math.round(amount * rate * (days / YEAR_DAYS));
  const daily = Math.ceil((amount + interest) / days);
  return { amount, days, rate, parts, interest, daily, total: amount + interest };
}

export function takeLoan(s: GameState, amount: number, days: Duration): ActionResult {
  if (!BANK.durations.includes(days)) return { ok: false, reason: 'Durée invalide' };
  amount = Math.round(amount);
  if (!Number.isFinite(amount) || amount < BANK.minLoan) return { ok: false, reason: `Minimum ${fmtMoney(BANK.minLoan)}` };
  if (s.loans.length >= BANK.maxLoans) return { ok: false, reason: `${BANK.maxLoans} prêts en cours au maximum : remboursez-en un d’abord` };
  const limit = creditLimit(s);
  if (amount > limit) return { ok: false, reason: `La banque vous prête au plus ${fmtMoney(limit)}` };
  const q = quoteLoan(s, amount, days);
  const loan: Loan = { id: newId(s), principal: amount, rate: q.rate, days, daily: q.daily, paid: 0, capitalLeft: amount, interestLeft: q.interest, day: currentDay(s) };
  s.loans.push(loan);
  earn(s, amount, 'emprunt', `Prêt de ${fmtMoney(amount)} sur ${days} jours`);
  today(s).debtEnd = totalDebt(s);
  notify(s, `Prêt accordé : ${fmtMoney(amount)} versés. Échéance de ${fmtMoney(q.daily)} chaque nuit pendant ${days} jours.`, 'good', 'loan');
  emit(s, { kind: 'money', amount, x: 15, z: 26 });
  return { ok: true };
}

/** Échéance qui solde ce qui reste dû sur les nuits restantes. */
const dailyOf = (loan: Loan, capital: number, interest: number) => Math.ceil((capital + interest) / Math.max(1, loan.days - loan.paid));

/**
 * Ce que donne un remboursement anticipé de `amount` centimes de capital : les intérêts à venir baissent
 * dans la même proportion, la durée ne change pas, l'échéance de chaque nuit diminue.
 */
export function quoteRepay(loan: Loan, amount: number) {
  const pay = Math.max(0, Math.min(loan.capitalLeft, Math.round(amount)));
  const capitalLeft = loan.capitalLeft - pay;
  const interestLeft = loan.capitalLeft ? Math.round((loan.interestLeft * capitalLeft) / loan.capitalLeft) : 0;
  return { pay, capitalLeft, interestLeft, saved: loan.interestLeft - interestLeft, daily: capitalLeft ? Math.min(loan.daily, dailyOf(loan, capitalLeft, interestLeft)) : 0 };
}

/** Rembourse une partie du capital d'un prêt (tout, si `amount` atteint le capital restant). */
export function repayPart(s: GameState, id: number, amount: number): ActionResult {
  const loan = s.loans.find((l) => l.id === id);
  if (!loan) return { ok: false, reason: 'Prêt introuvable' };
  if (!Number.isFinite(amount)) return { ok: false, reason: 'Montant invalide' };
  if (amount >= loan.capitalLeft) return repayLoan(s, id);
  const q = quoteRepay(loan, amount);
  if (q.pay < BANK.minRepay) return { ok: false, reason: `Minimum ${fmtMoney(BANK.minRepay)}` };
  if (!spend(s, q.pay, 'capital', `Remboursement partiel du prêt de ${fmtMoney(loan.principal)}`)) return { ok: false, reason: `Il faut ${fmtMoney(q.pay)} sur le compte` };
  loan.capitalLeft = q.capitalLeft;
  loan.interestLeft = q.interestLeft;
  loan.daily = q.daily;
  today(s).debtEnd = totalDebt(s);
  notify(s, `${fmtMoney(q.pay)} remboursés, ${fmtMoney(q.saved)} d’intérêts économisés. Il reste ${fmtMoney(q.capitalLeft)} de capital, soit ${fmtMoney(q.daily)} par nuit.`, 'good', 'bank');
  return { ok: true };
}

/** Rembourse un prêt par anticipation : seul le capital restant est dû (intérêts restants annulés). */
export function repayLoan(s: GameState, id: number): ActionResult {
  const loan = s.loans.find((l) => l.id === id);
  if (!loan) return { ok: false, reason: 'Prêt introuvable' };
  if (s.money < loan.capitalLeft) return { ok: false, reason: `Il faut ${fmtMoney(loan.capitalLeft)} sur le compte` };
  spend(s, loan.capitalLeft, 'capital', `Remboursement anticipé du prêt de ${fmtMoney(loan.principal)}`);
  s.loans = s.loans.filter((l) => l !== loan);
  today(s).debtEnd = totalDebt(s);
  notify(s, `Prêt remboursé par anticipation : ${fmtMoney(loan.interestLeft)} d’intérêts économisés.`, 'good', 'bank');
  return { ok: true };
}

/** Intérêts supplémentaires d'une pause : le capital restant continue de coûter pendant la pause. */
export function pauseCost(loan: Loan, days: number) {
  return Math.round(loan.capitalLeft * loan.rate * (days / YEAR_DAYS));
}

export const isPaused = (s: GameState, loan: Loan) => (loan.pausedUntil ?? 0) >= currentDay(s);

/**
 * Suspend les échéances d'un prêt pendant quelques jours (une fois par prêt). Les intérêts courent
 * toujours : leur surcoût est réparti sur les échéances restantes, qui reprennent ensuite.
 */
export function pauseLoan(s: GameState, id: number, days: number): ActionResult {
  const loan = s.loans.find((l) => l.id === id);
  if (!loan) return { ok: false, reason: 'Prêt introuvable' };
  if (!BANK.pauses.includes(days as 3 | 7)) return { ok: false, reason: 'Durée de pause invalide' };
  if (loan.paused) return { ok: false, reason: 'Ce prêt a déjà bénéficié d’une pause' };
  const extra = pauseCost(loan, days);
  loan.interestLeft += extra;
  loan.pausedUntil = currentDay(s) + days - 1;
  loan.paused = true;
  loan.daily = dailyOf(loan, loan.capitalLeft, loan.interestLeft);
  notify(s, `Échéances suspendues ${days} jours (jusqu’au jour ${loan.pausedUntil}). Intérêts en plus : ${fmtMoney(extra)} ; nouvelle échéance ensuite : ${fmtMoney(loan.daily)}.`, 'info', 'bank');
  return { ok: true };
}

/** À minuit (clôture du jour) : prélèvement des échéances, même à découvert. */
export function payLoans(s: GameState, day: number) {
  withBookingDay(day, () => {
    for (const loan of [...s.loans]) {
      if ((loan.pausedUntil ?? 0) >= day) continue; // échéances suspendues
      const last = loan.paid === loan.days - 1;
      const capital = last ? loan.capitalLeft : Math.min(loan.capitalLeft, Math.round(loan.capitalLeft / (loan.days - loan.paid)));
      const interest = last ? loan.interestLeft : Math.min(loan.interestLeft, Math.max(0, loan.daily - capital));
      spend(s, capital, 'capital', `Échéance du prêt (${loan.paid + 1}/${loan.days})`, true);
      spend(s, interest, 'interets', `Intérêts du prêt (${loan.paid + 1}/${loan.days})`, true);
      loan.capitalLeft -= capital;
      loan.interestLeft -= interest;
      loan.paid++;
      if (loan.paid >= loan.days || loan.capitalLeft + loan.interestLeft <= 0) {
        s.loans = s.loans.filter((l) => l !== loan);
        notify(s, `Prêt de ${fmtMoney(loan.principal)} entièrement remboursé.`, 'good', 'bank');
      }
    }
    today(s).debtEnd = totalDebt(s);
  });
}
