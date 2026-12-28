// Banque : remboursement partiel d'un prêt, et bilan sur 14 jours, un mois ou depuis toujours.
import { describe, expect, it } from 'vitest';
import { TIME } from '../src/config/balance';
import { deserialize, serialize } from '../src/save/save';
import { balanceOf } from '../src/sim/accounts';
import { rotate, canRotate } from '../src/sim/actions';
import { dailyDue, payLoans, quoteRepay, repayPart, takeLoan } from '../src/sim/bank';
import { earn, spend } from '../src/sim/economy';
import { createNewGame } from '../src/sim/state';
import type { GameState } from '../src/sim/types';

const HOUR = TIME.DAY / 24;
const at = (s: GameState, day: number) => {
  s.clock.t = (day - 1) * TIME.DAY + 10 * HOUR;
};
const rich = (seed: number) => {
  const s = createNewGame(seed);
  at(s, 3);
  s.money = 1_000_000;
  s.xp = 5000;
  return s;
};

describe('Remboursement partiel', () => {
  it('le capital rendu quitte la dette, les intérêts et l’échéance baissent, autant de fois qu’on veut', () => {
    const s = rich(1);
    expect(takeLoan(s, 20000, 14).ok).toBe(true);
    const loan = s.loans[0];
    const [interest, daily, money] = [loan.interestLeft, loan.daily, s.money];
    expect(repayPart(s, loan.id, 10000).ok).toBe(true);
    expect(s.money).toBe(money - 10000);
    expect(loan.capitalLeft).toBe(10000);
    expect(loan.interestLeft).toBe(Math.round(interest / 2));
    expect(Math.abs(loan.daily - daily / 2)).toBeLessThanOrEqual(1);
    expect(repayPart(s, loan.id, 2500).ok).toBe(true);
    expect(repayPart(s, loan.id, 2500).ok).toBe(true);
    expect(loan.capitalLeft).toBe(5000);
    // rembourser n'est pas une dépense de la ferme
    expect(s.stats.totalExpense).toBe(0);
    expect(repayPart(s, loan.id, 999_999).ok).toBe(true);
    expect(s.loans).toHaveLength(0);
    expect(s.money).toBe(money - 20000);
  });

  it('chaque nuit prélève ensuite l’échéance annoncée, et le prêt finit à la date prévue', () => {
    const s = rich(2);
    expect(takeLoan(s, 20000, 28).ok).toBe(true);
    for (let d = 3; d < 8; d++) payLoans(s, d);
    const loan = s.loans[0];
    const q = quoteRepay(loan, 10033);
    repayPart(s, loan.id, 10033);
    expect(loan.daily).toBe(q.daily);
    const owed = loan.capitalLeft + loan.interestLeft;
    const before = s.money;
    let nights = 0;
    while (s.loans.length && nights < 60) {
      const m = s.money;
      const due = dailyDue(s);
      payLoans(s, 8 + nights++);
      expect(Math.abs(m - s.money - due)).toBeLessThanOrEqual(30);
    }
    expect(nights).toBe(23);
    expect(before - s.money).toBe(owed);
  });

  it('refuse un montant nul, invalide ou plus grand que le compte', () => {
    const s = rich(3);
    takeLoan(s, 20000, 14);
    const id = s.loans[0].id;
    s.money = 5000;
    for (const v of [0, -100, NaN, 50, 6000, 20000]) expect(repayPart(s, id, v).ok).toBe(false);
    expect(s.money).toBe(5000);
    expect(s.loans[0].capitalLeft).toBe(20000);
  });
});

describe('Bilan', () => {
  const live = (s: GameState, from: number, to: number) => {
    for (let d = from; d <= to; d++) {
      at(s, d);
      earn(s, 1000 + d, 'etal', 'Vente');
      spend(s, 400, 'grain', 'Grain', true);
    }
  };

  it('14 jours, un mois, depuis toujours : les totaux restent justes et la sauvegarde légère', () => {
    let s = createNewGame(4);
    live(s, 1, 250);
    s = deserialize(serialize(s))!;
    const size = serialize(s).length;
    live(s, 251, 500);
    // seuls 40 jours de détail : 250 jours de plus n'alourdissent pas la sauvegarde
    expect(s.finance.days).toHaveLength(40);
    expect(serialize(s).length).toBeLessThan(size * 1.02);
    expect(balanceOf(s, 'two').slices).toHaveLength(14);
    expect(balanceOf(s, 'two').spent).toBe(14 * 400);
    expect(balanceOf(s, 'month').slices).toHaveLength(30);
    const all = balanceOf(s, 'all');
    expect(all.from).toBe(461);
    expect(all.gained).toBe(500 * 1000 + (500 * 501) / 2);
    expect(all.spent).toBe(500 * 400);
    expect(all.olderExpense).toBe(460 * 400);
    expect(all.slices.at(-1)!.cash).toBe(s.money);
  });
});

it('touche R : ce qui se déplace se tourne, pas les plantes', () => {
  expect(canRotate({ type: 'coop' })).toBe(true);
  expect(canRotate({ type: 'tree' })).toBe(false);
  expect(rotate(createNewGame(6), -1).ok).toBe(false);
});
