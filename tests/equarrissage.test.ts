// L'équarrissage : un corps reste sur place, répand des bactéries s'il traîne, et l'équarrisseur l'emporte contre paiement.
import { describe, expect, it } from 'vitest';
import { HOUR, KNACKER, OLD_AGE } from '../src/config/balance';
import { deserialize, serialize } from '../src/save/save';
import * as A from '../src/sim/actions';
import { accessCells, canStand, crossesFence, currentDay, drainEvents, frontOf, invalidateLayout, planPath } from '../src/sim/core';
import { leaveAt } from '../src/sim/deliveries';
import { EXPENSE_LABELS, OPERATING, today } from '../src/sim/economy';
import { createHen } from '../src/sim/hens';
import { announceDeaths, besideBodies, callKnacker, danger, die, exposed, hoursDead, isRotten, knackerPrice, oldAge, oldAgeRisk, spreadBacteria } from '../src/sim/knacker';
import { buildingsOf } from '../src/sim/queries';
import { closeDay, step } from '../src/sim/simulation';
import { createNewGame, makeBuilding } from '../src/sim/state';
import type { GameState, Hen } from '../src/sim/types';

const run = (s: GameState, seconds: number, dt = 0.1) => {
  for (let t = 0; t < seconds; t += dt) step(s, dt);
};
/** Une ferme calme, à l'heure dite, avec n poules bien portantes au milieu du pré. */
function farm(n = 6, hour = 10, seed = 5) {
  const s = createNewGame(seed);
  s.settings.predators = false;
  s.money = 200000;
  s.clock.t = hour * HOUR;
  s.clock.lastHourTick = Math.floor(s.clock.t / HOUR);
  const coop = buildingsOf(s, 'coop')[0];
  for (let i = 0; i < n; i++) s.hens.push(createHen(s, 'rousse', coop, false, { at: [12.5 + (i % 4) * 0.8, 22.5 + Math.floor(i / 4) * 0.8] }));
  for (const h of s.hens) h.health = 100;
  drainEvents(s);
  return s;
}
const notes = (s: GameState) => drainEvents(s).flatMap((e) => (e.kind === 'notify' ? [e] : []));
const kill = (s: GameState, h: Hen = s.hens[0], cause = 'de maladie') => die(s, h, cause);

describe('Le corps d’une volaille morte', () => {
  it('reste là où elle est morte, avec son nom et son allure', () => {
    const s = farm();
    const h = s.hens[0];
    const n = s.hens.length;
    h.health = 0.0001;
    h.sick = true;
    h.satiety = h.hydration = 60;
    run(s, 2);
    expect(s.hens).toHaveLength(n - 1);
    expect(s.stats.hensDied).toBe(1);
    expect(s.carcasses).toHaveLength(1);
    const c = s.carcasses[0];
    expect([c.id, c.name, c.breed, c.cause]).toEqual([h.id, h.name, 'rousse', 'de maladie']);
    expect(Math.hypot(c.x - h.x, c.z - h.z)).toBeLessThan(1);
    const said = notes(s).find((e) => e.text.startsWith(`${h.name} est morte de maladie`));
    expect(said?.action?.kind).toBe('callKnacker');
    expect(said?.action?.label).toContain('16');
  });

  it('morte au poulailler, on la trouve dehors, sans gêner la porte ni les auges', () => {
    const s = farm(6);
    const coop = buildingsOf(s, 'coop')[0];
    for (const h of s.hens) h.act = 'sleep';
    while (s.hens.length) kill(s);
    expect(s.carcasses).toHaveLength(6);
    const busy = s.buildings.filter((b) => b.type !== 'coop').flatMap((b) => accessCells(b).map(String));
    for (const c of s.carcasses) {
      expect(canStand(s, c.x, c.z, 0.2)).toBe(true);
      expect(busy).not.toContain(String([Math.floor(c.x), Math.floor(c.z)]));
      const [dx, dz] = frontOf(coop, 0.4);
      expect(Math.hypot(c.x - dx, c.z - dz)).toBeGreaterThan(0.6);
      for (const o of s.carcasses) if (o !== c) expect(Math.hypot(o.x - c.x, o.z - c.z)).toBeGreaterThan(0.4);
    }
  });

  it('les poules le contournent, sans marcher dessus', () => {
    const s = farm(8);
    const c = kill(s);
    let closest = 9;
    for (let i = 0; i < 1200; i++) {
      step(s, 0.1);
      for (const h of s.hens) if (h.act !== 'sleep' && h.act !== 'eat' && h.act !== 'drink') closest = Math.min(closest, Math.hypot(h.x - c.x, h.z - c.z));
    }
    expect(closest).toBeGreaterThan(0.3);
    // et arriver droit dessus ne bloque pas : on glisse toujours du même côté
    let [x, z] = [c.x - 1, c.z];
    for (let i = 0; i < 120; i++) {
      const d = Math.hypot(c.x + 1 - x, c.z - z) || 1;
      if (d < 0.1) break;
      x += ((c.x + 1 - x) / d) * 0.05;
      z += ((c.z - z) / d) * 0.05;
      [x, z] = besideBodies(s, 1, x, z, 0.4) ?? [x, z];
    }
    expect(x).toBeGreaterThan(c.x + 0.8);
  });

  it('un bâtiment posé dessus : il est déplacé juste à côté', () => {
    const s = farm(4);
    const c = kill(s);
    s.buildings.push(makeBuilding(900, 'feeder', Math.floor(c.x), Math.floor(c.z)));
    invalidateLayout(s);
    step(s, 0.1);
    expect(canStand(s, c.x, c.z, 0.12)).toBe(true);
  });
});

describe('Les bactéries', () => {
  it('aucun risque pendant les premières heures, puis de plus en plus', () => {
    const s = farm(6);
    const c = kill(s);
    expect(isRotten(s, c)).toBe(false);
    expect(danger(s, c)).toBe(0);
    for (let i = 0; i < 200; i++) expect(spreadBacteria(s)).toHaveLength(0);
    c.t = s.clock.t - KNACKER.freshHours * HOUR;
    expect(danger(s, c)).toBe(1);
    c.t = s.clock.t - (KNACKER.freshHours + KNACKER.worstDays * 24) * HOUR;
    expect(danger(s, c)).toBe(KNACKER.worst);
    c.t = s.clock.t - 500 * HOUR;
    expect(danger(s, c)).toBe(KNACKER.worst);
    expect(hoursDead(s, c)).toBeCloseTo(500, 3);
  });

  it('elles touchent les poules proches, jamais celles qui sont loin, ni la légendaire', () => {
    const s = farm(9);
    const c = kill(s);
    c.t = s.clock.t - 60 * HOUR;
    s.hens[0].legendary = true;
    const far = s.hens[1];
    far.x = c.x + KNACKER.reach + 1;
    expect(exposed(s, c)).not.toContain(far);
    let ill = 0;
    for (let i = 0; i < 400; i++) ill += spreadBacteria(s).length;
    expect(ill).toBe(6);
    expect(far.sick).toBe(false);
    expect(s.hens[0].sick).toBe(false);
  });

  it('un corps oublié ne condamne pas un troupeau bien tenu', () => {
    const s = farm(10);
    kill(s);
    const care = () => {
      s.water = s.grain = 200;
      for (const b of s.buildings) {
        b.cleanliness = 100;
        if (b.type === 'feeder' || b.type === 'drinker') b.stock = 20;
      }
    };
    let sick = 0;
    for (let k = 0; k < 24 * 4; k++) {
      care();
      run(s, HOUR, 0.25);
      sick = Math.max(sick, s.hens.filter((h) => h.sick).length);
    }
    expect(sick).toBeGreaterThan(0);
    expect(s.hens).toHaveLength(9);
  }, 30000);

  it('le joueur est prévenu, sans être noyé de messages', () => {
    const s = farm(10);
    const c = kill(s);
    c.t = s.clock.t - 40 * HOUR;
    drainEvents(s);
    run(s, HOUR * 9, 0.25);
    const told = notes(s).filter((e) => e.action?.kind === 'callKnacker');
    expect(told.length).toBeGreaterThan(0);
    expect(told.length).toBeLessThanOrEqual(4);
  });
});

describe('L’équarrisseur', () => {
  it('se paie à la commande : un déplacement, plus un euro par corps', () => {
    const s = farm(6);
    expect(callKnacker(s).ok).toBe(false);
    kill(s);
    kill(s);
    kill(s);
    expect(knackerPrice(s)).toBe(1800);
    s.money = 1000;
    expect(callKnacker(s).reason).toBe('Fonds insuffisants');
    s.money = 5000;
    expect(callKnacker(s).ok).toBe(true);
    expect(s.money).toBe(3200);
    expect(today(s).expense.equarrissage).toBe(1800);
    expect(EXPENSE_LABELS.equarrissage).toBe('Équarrissage');
    expect(OPERATING).toContain('equarrissage');
    // pas deux fois
    expect(callKnacker(s).ok).toBe(false);
    expect(s.money).toBe(3200);
  });

  it('il vient, passe le portail à pied, ramasse tout et repart', () => {
    const s = farm(9);
    for (let i = 0; i < 4; i++) kill(s);
    callKnacker(s);
    const acts = new Set<string>();
    let man = 0;
    let last: [number, number] | null = null;
    for (let i = 0; i < 2400 && s.knacker; i++) {
      step(s, 0.1);
      const m = s.knacker?.man;
      if (!m) {
        last = null;
        continue;
      }
      man++;
      acts.add(m.act);
      // il marche, il ne se téléporte jamais, et ne traverse aucun grillage (le portail est ouvert pour lui)
      if (last) {
        expect(Math.hypot(m.x - last[0], m.z - last[1])).toBeLessThan(0.7);
        expect(crossesFence(s, last[0], last[1], m.x, m.z, 'human')).toBe(false);
      }
      last = [m.x, m.z];
    }
    expect(man).toBeGreaterThan(100);
    expect([...acts].sort()).toEqual(['back', 'gear', 'go', 'home', 'load', 'out', 'pick']);
    expect(s.carcasses).toHaveLength(0);
    expect(s.knacker).toBeNull();
    expect(notes(s).some((e) => e.text.includes('4 corps emportés'))).toBe(true);
  });

  it('il emporte aussi celles qui meurent pendant qu’il arrive', () => {
    const s = farm(6);
    kill(s);
    callKnacker(s);
    announceDeaths(s, [kill(s)]);
    expect(notes(s).at(-1)?.action).toBeUndefined();
    run(s, 90);
    expect(s.carcasses).toHaveLength(0);
    expect(today(s).expense.equarrissage).toBe(1600);
  });

  it('appelé la nuit, il vient le matin', () => {
    const s = farm(4, 21);
    kill(s);
    callKnacker(s);
    expect(notes(s).at(-1)?.text).toContain('demain');
    expect(s.knacker!.eta / HOUR).toBeCloseTo(24 + KNACKER.open, 5);
    run(s, (24 + KNACKER.open - 21) * HOUR + 90, 0.25);
    expect(s.carcasses).toHaveLength(0);
  });

  it('jamais en même temps que les camions du couvoir', () => {
    const s = farm(4);
    kill(s);
    s.buildings.push(makeBuilding(900, 'coop', 2, 12));
    invalidateLayout(s);
    expect(A.buyHenPack(s, 'rousse', 6).ok).toBe(true);
    callKnacker(s);
    expect(s.knacker!.eta).toBeGreaterThan(leaveAt(s.deliveries[0]));
    expect(A.buyHenPack(s, 'rousse', 6).ok).toBe(true);
    for (let i = 0; i < 4000 && (s.knacker || s.deliveries.length); i++) {
      step(s, 0.1);
      const K = s.knacker;
      if (K && s.clock.t >= K.eta) for (const d of s.deliveries) expect(s.clock.t < d.eta + 0.2 || !(d.out ?? 0)).toBe(true);
    }
    expect(s.deliveries).toHaveLength(0);
    expect(s.carcasses).toHaveLength(0);
  });

  it('après une catastrophe, trois voyages au plus', () => {
    const s = farm(0);
    const coop = buildingsOf(s, 'coop')[0];
    for (let i = 0; i < 90; i++) s.hens.push(createHen(s, 'rousse', coop, false, { at: [11 + (i % 9) * 0.6, 21 + Math.floor(i / 9) * 0.6] }));
    while (s.hens.length) kill(s);
    callKnacker(s);
    let loads = 0;
    let was = '';
    for (let i = 0; i < 6000 && s.knacker; i++) {
      step(s, 0.1);
      const act = s.knacker?.man?.act ?? '';
      if (act === 'load' && was !== 'load') loads++;
      was = act;
    }
    expect(s.carcasses).toHaveLength(0);
    expect(loads).toBeLessThanOrEqual(3);
  });

  it('appel automatique : prévenu dès la mort, si l’argent suffit', () => {
    const s = farm(6);
    s.settings.autoKnacker = true;
    announceDeaths(s, [kill(s)]);
    expect(s.knacker).not.toBeNull();
    expect(notes(s).some((e) => e.text.includes('déjà prévenu'))).toBe(true);
    const p = farm(6);
    p.settings.autoKnacker = true;
    p.money = 0;
    announceDeaths(p, [kill(p)]);
    expect(p.knacker).toBeNull();
    expect(notes(p).at(-1)?.action?.kind).toBe('callKnacker');
    // l'argent rentre : il est appelé à l'heure suivante
    p.money = 100000;
    run(p, HOUR + 1);
    expect(p.knacker).not.toBeNull();
  });

  it('le corps enfermé entre des bâtiments est emporté quand même', () => {
    const s = farm(3);
    const c = kill(s);
    [c.x, c.z] = [6.5, 14.5];
    for (const [x, z] of [[4, 12], [6, 12], [8, 12], [4, 14], [8, 14], [4, 16], [6, 16], [8, 16]]) s.buildings.push(makeBuilding(900 + s.buildings.length, 'storage', x, z));
    invalidateLayout(s);
    expect(planPath(s, 14.5, 29.4, c.x, c.z, 0.16, 'free')).toBeNull();
    callKnacker(s);
    run(s, 160);
    expect(s.carcasses).toHaveLength(0);
    expect(s.knacker).toBeNull();
  });
});

describe('La vieillesse', () => {
  it('jamais avant 1 000 jours, jamais la légendaire, et le risque monte doucement', () => {
    expect(oldAgeRisk({ age: OLD_AGE.from - 1 })).toBe(0);
    expect(oldAgeRisk({ age: OLD_AGE.from })).toBe(OLD_AGE.min);
    expect(oldAgeRisk({ age: 5000 })).toBe(OLD_AGE.max);
    expect(oldAgeRisk({ age: 5000, legendary: true })).toBe(0);
    // la moitié s'éteint entre 1 100 et 1 250 jours
    let alive = 1;
    let half = 0;
    for (let age = OLD_AGE.from; !half; age++) if ((alive *= 1 - oldAgeRisk({ age })) < 0.5) half = age;
    expect(half).toBeGreaterThan(1100);
    expect(half).toBeLessThan(1250);
  });

  it('elle s’éteint au passage du jour, et on prévient au grand âge', () => {
    const s = farm(40);
    for (const h of s.hens) h.age = 3000;
    s.hens[0].age = OLD_AGE.from + 0.4;
    const first = s.hens[0].name;
    for (let k = 0; k < 20; k++) oldAge(s);
    expect(s.stats.hensDied).toBeGreaterThan(3);
    expect(s.carcasses.every((c) => c.cause === 'de vieillesse')).toBe(true);
    expect(notes(s).some((e) => e.text.startsWith(`${first} a 1`) && e.text.includes('association'))).toBe(true);
  });

  it('une ancienne partie a quelques jours de répit', () => {
    const s = farm(30);
    const raw = JSON.parse(serialize(s));
    delete raw.carcasses;
    delete raw.knacker;
    delete raw.settings.autoKnacker;
    const old = deserialize(JSON.stringify(raw))!;
    expect([old.carcasses, old.knacker, old.settings.autoKnacker]).toEqual([[], null, false]);
    expect(old.elderDay).toBe(currentDay(old) + OLD_AGE.graceDays);
    for (const h of old.hens) h.age = 4000;
    for (let k = 0; k < 40; k++) oldAge(old);
    expect(old.stats.hensDied).toBe(0);
    old.elderDay = 1;
    closeDay(old, 1);
    for (let k = 0; k < 40; k++) oldAge(old);
    expect(old.stats.hensDied).toBeGreaterThan(0);
  });
});

describe('Sauvegarde', () => {
  it('les corps et le passage en cours sont gardés ; il finit son travail au retour', () => {
    const s = farm(8);
    const black = s.hens[2];
    black.rooster = black.black = true;
    kill(s, black, 'de vieillesse');
    kill(s);
    callKnacker(s);
    while (!s.knacker?.man || s.knacker.man.act !== 'go') step(s, 0.1);
    const back = deserialize(serialize(s))!;
    expect(back.carcasses).toEqual(s.carcasses);
    expect(back.knacker?.man).toBeUndefined();
    expect(back.knacker!.eta).toBeCloseTo(s.clock.t, 5);
    expect(back.nextId).toBeGreaterThan(s.knacker!.id);
    run(back, 160);
    expect(back.carcasses).toHaveLength(0);
    expect(back.knacker).toBeNull();
    // abîmée : on ignore ce qui ne se lit pas
    const raw = JSON.parse(serialize(s));
    raw.carcasses = [{ breed: 'dragon' }, 7, { breed: 'marans', x: 'ici' }];
    raw.knacker = 'demain';
    const mended = deserialize(JSON.stringify(raw))!;
    expect(mended.carcasses).toHaveLength(1);
    expect(mended.knacker).toBeNull();
  });
});
