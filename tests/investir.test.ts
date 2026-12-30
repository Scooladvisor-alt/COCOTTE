// Le cours de la Cocotte : achat, vente, dividendes, achat programmé, comptes et sauvegarde.
import { describe, expect, it } from 'vitest';
import { TIME } from '../src/config/balance';
import { deserialize, serialize } from '../src/save/save';
import { balanceOf } from '../src/sim/accounts';
import { INVEST, LESSONS, NEWS, averagePrice, buyShares, investDay, investHour, investValue, lessonNow, newInvest, newsText, quoteBuy, quoteSell, readInvest, sellShares, setAutoInvest, sharePrice } from '../src/sim/invest';
import { step } from '../src/sim/simulation';
import { createNewGame } from '../src/sim/state';

const rich = (seed = 1) => {
  const s = createNewGame(seed);
  s.money = 1_000_000;
  return s;
};

describe('Le cours', () => {
  it('a déjà un passé le premier jour, et vaut 10 €', () => {
    const s = createNewGame(3);
    expect(sharePrice(s)).toBe(INVEST.start);
    expect(s.invest.days).toHaveLength(INVEST.days);
    expect(s.invest.hours).toHaveLength(INVEST.hours);
    expect(s.invest.shares).toBe(0);
  });

  it('monte un peu en moyenne, avec un vrai risque de perte', () => {
    const years: number[] = [];
    for (let i = 0; i < 1200; i++) {
      const d = newInvest(i * 7919 + 3, 7).days;
      years.push(d[111] / d[83]);
    }
    const mean = years.reduce((a, b) => a + b, 0) / years.length;
    const lost = years.filter((y) => y < 1).length / years.length;
    expect(mean).toBeGreaterThan(1.04);
    expect(mean).toBeLessThan(1.17);
    expect(lost).toBeGreaterThan(0.25);
    expect(lost).toBeLessThan(0.45);
  });

  it('ne change rien au hasard du reste de la partie', () => {
    const s = rich();
    const rng = s.rng;
    for (let i = 0; i < 200; i++) {
      s.clock.lastHourTick++;
      investHour(s);
    }
    expect(s.rng).toBe(rng);
    expect(s.invest.hours).toHaveLength(INVEST.hours);
    expect(s.invest.news.length).toBeLessThanOrEqual(INVEST.news);
  });

  it('le grain cher le fait baisser', () => {
    const [a, b] = [rich(5), rich(5)];
    b.market.grainIndex = a.market.grainIndex * 1.2;
    investHour(a);
    investHour(b);
    expect(b.invest.price).toBeLessThan(a.invest.price);
  });

  it('la clôture a lieu une fois par jour de jeu', () => {
    const s = rich();
    const last = s.invest.days[s.invest.days.length - 1];
    s.invest.days = [last];
    for (let t = 0; t < TIME.DAY * 2; t += 0.1) step(s, 0.1);
    expect(s.invest.days).toHaveLength(3);
  });

  it('chaque actualité a son titre et son explication', () => {
    for (const id of [...NEWS.map((n) => n.id), 'confirme', 'dementi']) expect(newsText(id)?.why.length).toBeGreaterThan(20);
  });
});

describe('Acheter et vendre', () => {
  it('le devis ne dépasse jamais la somme choisie', () => {
    const s = rich();
    for (const price of [57, 999.6, 1234.5, 88_000])
      for (const sum of [100, 2_000, 50_001, 900_000]) {
        s.invest.price = price;
        const q = quoteBuy(s, sum);
        expect(q.total).toBeLessThanOrEqual(sum);
        expect(q.shares * sharePrice(s)).toBe(q.gross);
      }
  });

  it('un gain et une perte se retrouvent au centime près sur le compte et dans le résultat', () => {
    for (const price of [1500, 700]) {
      const s = rich();
      const start = s.money;
      expect(buyShares(s, 100).ok).toBe(true);
      expect(s.money).toBe(start - 100_000 - 500);
      expect(averagePrice(s)).toBe(1000);
      // placer n'est pas dépenser : seuls les frais comptent
      expect(s.stats.totalExpense).toBe(500);
      s.invest.price = price;
      const q = quoteSell(s, 40);
      expect(sellShares(s, 40).ok).toBe(true);
      expect(s.invest.shares).toBe(60);
      expect(s.invest.cost).toBe(60_000);
      expect(sellShares(s, 999).ok).toBe(true);
      expect(s.invest.shares).toBe(0);
      expect(s.invest.cost).toBe(0);
      const fees = 500 + q.fee + quoteSell({ ...s, invest: { ...s.invest, shares: 60 } }, 60).fee;
      expect(s.money).toBe(start + (price - 1000) * 100 - fees);
      const b = balanceOf(s, 'all');
      expect(b.gained - b.spent).toBe(s.money - start);
    }
  });

  it('refuse sans argent, sans part, ou avec un nombre absurde', () => {
    const s = rich();
    for (const n of [0, -3, NaN, Infinity]) expect(buyShares(s, n).ok).toBe(false);
    expect(sellShares(s, 1).ok).toBe(false);
    s.money = 500;
    expect(buyShares(s, 1).ok).toBe(false);
    expect(s.money).toBe(500);
  });
});

describe('Chaque nuit', () => {
  it('le dividende arrive en fin de saison, à qui possède des parts', () => {
    const s = rich();
    buyShares(s, 100);
    const money = s.money;
    investDay(s, 6, 0);
    expect(s.money).toBe(money);
    investDay(s, 7, 0);
    expect(s.money).toBe(money + Math.round(s.invest.price * INVEST.dividend * 100));
  });

  it('l’achat programmé place la somme, et s’abstient si la réserve fondrait', () => {
    const s = rich();
    expect(setAutoInvest(s, 10_000).ok).toBe(true);
    investDay(s, 2, 1000);
    expect(s.invest.shares).toBeGreaterThan(0);
    expect(investValue(s)).toBeLessThanOrEqual(10_000);
    const had = s.invest.shares;
    s.money = 12_000;
    investDay(s, 3, 1000);
    expect(s.invest.shares).toBe(had);
    expect(s.invest.skipped).toBe(true);
  });

  it('la leçon suit ce que vit le joueur', () => {
    const s = rich();
    s.invest.news = [];
    s.money = 1000;
    expect(lessonNow(s, 1000).id).toBe('reserve');
    s.invest.news = [{ id: 'krach', h: Math.floor(s.clock.t / 10), move: -0.2 }];
    expect(lessonNow(s, 1000).id).toBe('panique');
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
  });
});

describe('La sauvegarde', () => {
  it('garde les parts, le prix payé et le cours', () => {
    const s = rich();
    buyShares(s, 120);
    setAutoInvest(s, 5_000);
    const back = deserialize(serialize(s))!;
    expect(back.invest).toEqual(s.invest);
  });

  it('une ferme d’avant reçoit un cours ; des données abîmées ne coûtent pas ses parts au joueur', () => {
    const fresh = readInvest(undefined, 9, 500);
    expect(fresh.days).toHaveLength(INVEST.days);
    const hurt = readInvest({ price: 'x', hours: null, days: [NaN], shares: 12, cost: 9000, news: [{ id: 'inconnu', h: 1, move: 1 }] }, 9, 500);
    expect(hurt).toMatchObject({ shares: 12, cost: 9000, news: [] });
    expect(hurt.price).toBeGreaterThan(0);
  });
});
