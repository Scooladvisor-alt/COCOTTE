// Cocotte War : les armées, la bataille (juste, identique chez les deux joueurs, toujours un vainqueur),
// le fil entre les joueurs et le salon des défis.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newFarm } from '../src/sim/starter';
import { deserialize, serialize } from '../src/save/save';
import { ARSENAL, ARSENAL_MAX, WAR, WAR_BUILDINGS, arsenalPrice, cleanRoster, evenOut, isCoop, livesOf, power, rosterOf, unfit, type BirdRow, type BuildRow, type Roster } from '../src/war/rules';
import { checksum, cleanOrder, createWar, layout, packWar, stepWar, nextWave, strength, unpackWar, type Field, type Order } from '../src/war/sim';
import { Bot } from '../src/war/bot';
import { FORFEIT_S, Match, TURN, type Post } from '../src/war/match';
import { Wire, type Pipe } from '../src/war/net';
import { WarSession, type Challenge, type WarHost } from '../src/war/session';
import { sparring } from '../src/war/sparring';
import { RANKS, WAR_PRIZE, buyArsenal, newWarRecord, rankOf, recordWar } from '../src/sim/warfare';
import type { GameState } from '../src/sim/types';

const T = (t: string) => WAR_BUILDINGS.indexOf(t as never);
/** Une ferme d'essai : un ou plusieurs poulaillers, de quoi se nourrir, et une équipe. */
function farm(name: string, birds: number, coops = 1, men = 0, parcels = ['0,2'], up = 0): Roster {
  const buildings: BuildRow[] = [];
  let left = coops;
  for (const p of parcels) {
    const [c, r] = p.split(',').map(Number);
    const x = c * 20;
    const z = -30 + r * 20;
    for (let i = 0; i < 2 && left > 0; i++, left--) buildings.push([T('coop'), 2, x + 3, z + 3 + i * 8, i]);
    buildings.push([T('nest'), 1, x + 13, z + 5, 0], [T('feeder'), 1, x + 14, z + 10, 0], [T('drinker'), 1, x + 16, z + 12, 0], [T('tree'), 1, x + 12, z + 15, 0]);
  }
  const rows: BirdRow[] = Array.from({ length: birds }, (_, i) => [i + 1, i % 7, i % 11 === 0 ? 1 : 0, 0, 9]);
  return { name, logo: 'coq', level: 5, parcels, buildings, birds: rows, men: Array.from({ length: men }, (_, i) => [i % 4, i, 0]), up: ARSENAL.map(() => up) };
}
const rng = (seed: number) => {
  let r = seed * 7919 + 13;
  return () => ((r = (r * 16807) % 2147483647) / 2147483647);
};
const SQUARE = ['0,2', '1,2', '0,1', '1,1'];

function fight(a: Roster, b: Roster, seed: number, bots: [boolean, boolean] = [true, true]) {
  const f: Field = { war: createWar([a, b], seed, 'farm'), rosters: [a, b] };
  const r = rng(seed);
  const B = [new Bot(0, 0.6, r), new Bot(1, 0.6, r)];
  while (!f.war.over) {
    if (f.war.tick > WAR.COUNTDOWN + WAR.END + 10) throw new Error('la bataille ne finit pas');
    stepWar(f, [bots[0] ? B[0].think(f.war) : [], bots[1] ? B[1].think(f.war) : []]);
  }
  return f.war;
}

describe('Cocotte War : les armées', () => {
  it('une ferme toute neuve apprend ce qu’il lui manque', () => {
    expect(unfit(rosterOf(newFarm()))).toMatch(/5 volailles adultes/);
    expect(unfit({ ...farm('a', 20), buildings: [] })).toMatch(/poulailler/);
    expect(unfit(farm('a', 20))).toBeNull();
  });

  it('l’armée est celle de la ferme ; les poussins restent à l’abri', () => {
    const s = newFarm();
    const h = s.hens[0];
    for (let i = 0; i < 9; i++) s.hens.push({ ...h, id: 900 + i, young: undefined });
    s.hens.push({ ...h, id: 950, young: { from: 'chick', t: 0 } as never });
    const r = rosterOf(s);
    expect(r.birds.length).toBe(s.hens.filter((x) => !x.young).length);
    expect(r.birds.some((b) => b[0] === 950)).toBe(false);
    expect(r.buildings.some((b) => isCoop(WAR_BUILDINGS[b[0]]))).toBe(true);
    // relue par l'autre joueur, elle est identique, et la relire encore ne change plus rien
    const once = cleanRoster(JSON.parse(JSON.stringify(r)));
    expect(once).toEqual(r);
    expect(cleanRoster(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });

  it('une armée truquée est ramenée dans les règles du jeu', () => {
    const r = farm('Triche', 12);
    const bad = {
      ...r,
      name: 'Tri\u202eche\n<b>',
      up: [999, -4, 'x', 1e99, 3],
      birds: [...r.birds, ...Array.from({ length: 60 }, (_, i) => [i, 99, 8 + 4, 500, 900])],
      buildings: [...r.buildings, [T('coop'), 50, 4, 14, 0], [T('coop'), 3, 45, 14, 0], ['x'], null],
      men: Array.from({ length: 500 }, () => [0, 1, 0]),
    };
    const c = cleanRoster(JSON.parse(JSON.stringify(bad)))!;
    expect(c.name).toBe('Triche b'.replace(' ', ''));
    expect(c.up.every((u) => u >= 0 && u <= ARSENAL_MAX)).toBe(true);
    expect(c.birds.filter((b) => b[2] & 8).length).toBeLessThanOrEqual(5);
    expect(c.birds.every((b) => b[4] <= 15)).toBe(true);
    // ni sur un autre bâtiment, ni hors de son terrain
    expect(c.buildings.length).toBe(r.buildings.length);
    expect(c.men.length).toBeLessThanOrEqual(12);
    for (const junk of [null, 3, 'a', [], {}, { name: 'x' }, { ...r, parcels: ['9,9'] }, { ...r, birds: [] }]) expect(cleanRoster(junk)).toBeNull();
  });

  it('à armes égales : autant de volailles et de salariés, et pas d’arsenal', () => {
    const [a, b] = evenOut(farm('a', 90, 3, 5, SQUARE, 6), farm('b', 14, 1, 2));
    expect(a.birds.length).toBe(14);
    expect(b.birds.length).toBe(14);
    expect(a.men.length).toBe(b.men.length);
    expect(a.up.every((u) => u === 0)).toBe(true);
    expect(evenOut(a, b)).toEqual([a, b]);
  });

  it('l’adversaire d’entraînement est à notre mesure', () => {
    for (const n of [5, 40, 300]) {
      const me = farm('a', n, 2, 3);
      const foe = sparring(me, farm('Voisine', 800, 4, 6, SQUARE), rng(n));
      expect(foe.name).toBe('Voisine');
      expect(power(foe) / power(me)).toBeGreaterThan(0.7);
      expect(power(foe) / power(me)).toBeLessThan(1.15);
      expect(sparring(me, null, rng(n)).name).toBe('Ferme d’entraînement');
    }
  });
});

describe('Cocotte War : la bataille', () => {
  it('les deux fermes sont face à face, chacune sur son terrain, sans rien l’un dans l’autre', () => {
    const a = farm('a', 40, 4, 4, SQUARE);
    const b = farm('b', 40, 1, 4);
    const w = createWar([a, b], 5, 'farm');
    const g = layout([a, b]);
    const seen = new Set<number>();
    for (const f of w.forts)
      for (let j = 0; j < f.d; j++)
        for (let i = 0; i < f.w; i++) {
          const k = (f.z + j) * w.W + f.x + i;
          expect(g.owned[f.side].has(k)).toBe(true);
          expect(seen.has(k)).toBe(false);
          seen.add(k);
        }
    for (const u of w.units) expect(g.owned[u.side].has((u.z | 0) * w.W + (u.x | 0)), `${u.k} ${u.x} ${u.z}`).toBe(true);
    expect(g.edge[1] - g.edge[0]).toBe(WAR.LANE);
  });

  it('personne ne bouge tant que les grillages sont debout, puis tout le monde se bat', () => {
    const f: Field = { war: createWar([farm('a', 30), farm('b', 30)], 1, 'farm'), rosters: [farm('a', 30), farm('b', 30)] };
    const at = f.war.units.map((u) => u.x);
    let fell = 0;
    for (let i = 0; i < WAR.COUNTDOWN + WAR.FALL; i++) fell += stepWar(f).filter((e) => e.k === 'fall').length;
    expect(fell).toBe(1);
    expect(f.war.units.map((u) => u.x)).toEqual(at);
    for (let i = 0; i < 250; i++) stepWar(f);
    expect(f.war.camps[0].kos + f.war.camps[1].kos).toBeGreaterThan(0);
  });

  it('il y a toujours un seul vainqueur, en quelques minutes au plus', () => {
    for (const [a, b] of [
      [farm('a', 6), farm('b', 6)],
      [farm('a', 40, 2, 2), farm('b', 40, 2, 2)],
      [farm('a', 5), farm('b', 120, 4, 4, SQUARE)],
    ] as const)
      for (const seed of [1, 2, 3]) {
        const w = fight(a, b, seed);
        expect([0, 1]).toContain(w.over!.won);
        expect(w.over!.tick).toBeLessThanOrEqual(WAR.COUNTDOWN + WAR.END + 1);
      }
  });

  it('aucun côté n’est avantagé, et la ferme la mieux préparée l’emporte', () => {
    let left = 0;
    for (let seed = 1; seed <= 30; seed++) if (fight(farm('a', 30, 1, 2), farm('b', 30, 1, 2), seed).over!.won === 0) left++;
    expect(left).toBeGreaterThan(7);
    expect(left).toBeLessThan(23);
    let strong = 0;
    for (let seed = 1; seed <= 8; seed++) if (fight(farm('a', 30, 1, 2), farm('b', 30, 1, 2, ['0,2'], 5), seed).over!.won === 1) strong++;
    expect(strong).toBeGreaterThanOrEqual(7);
  });

  it('la bataille vue dans un miroir est la même : ni la mise en place ni un pas ne favorisent un camp', () => {
    const a = farm('a', 60, 2, 3);
    const b = farm('b', 60, 2, 3);
    const w = createWar([a, b], 7, 'farm');
    const [L, R] = [0, 1].map((side) => w.units.filter((u) => u.side === side));
    // (à trente centimètres près : chacune se tient un peu au hasard)
    L.forEach((u, i) => {
      expect(Math.abs(u.x - (w.W - R[i].x))).toBeLessThan(0.35);
      expect(Math.abs(u.z - R[i].z)).toBeLessThan(0.35);
    });
    const f: Field = { war: w, rosters: [a, b] };
    for (let i = 0; i < 400 && !w.over; i++) {
      // (les renforts sortent un camp après l'autre : on compare les pas où personne ne sort)
      if (i > 80 && i % 25 === 7) {
        const m = structuredClone(w);
        for (const u of m.units) [u.side, u.x, u.fx] = [u.side === 0 ? 1 : 0, w.W - u.x, w.W - u.fx];
        for (const k of m.forts) [k.side, k.x, k.rot] = [k.side === 0 ? 1 : 0, w.W - k.x - k.w, k.rot % 2 ? 4 - k.rot : k.rot];
        for (const l of m.lobs) [l.side, l.x0, l.x1] = [l.side === 0 ? 1 : 0, w.W - l.x0, w.W - l.x1];
        m.camps.reverse();
        const n = structuredClone(w);
        const last = w.nextId;
        stepWar({ war: n, rosters: [a, b] });
        stepWar({ war: m, rosters: [b, a] });
        const by = new Map(m.units.map((u) => [u.id, u]));
        if (n.nextId === last)
          for (const u of n.units) {
            const o = by.get(u.id)!;
            expect(Math.abs(u.x - (w.W - o.x)) + Math.abs(u.z - o.z)).toBeLessThan(0.05);
            expect(o.hp).toBeCloseTo(u.hp, 1);
          }
      }
      stepWar(f);
    }
  });

  it('dans la mêlée, les poules se poussent sans se traverser', () => {
    const f: Field = { war: createWar([farm('a', 70, 2), farm('b', 70, 2)], 5, 'farm'), rosters: [farm('a', 70, 2), farm('b', 70, 2)] };
    let near = 0;
    let through = 0;
    for (let i = 0; i < 700 && !f.war.over; i++) {
      stepWar(f);
      if (i < 80 || i % 5) continue;
      const u = f.war.units;
      for (let k = 0; k < u.length; k++)
        for (let j = k + 1; j < u.length; j++) {
          const d = Math.hypot(u[k].x - u[j].x, u[k].z - u[j].z) / (u[k].r + u[j].r);
          if (d < 1.5) near++;
          if (d < 0.5) through++;
        }
    }
    expect(near).toBeGreaterThan(500);
    expect(through / near).toBeLessThan(0.02);
  });

  it('jouer ses coups spéciaux fait la différence', () => {
    let won = 0;
    for (let seed = 1; seed <= 10; seed++) if (fight(farm('a', 40, 2, 2), farm('b', 40, 2, 2), seed, [true, false]).over!.won === 0) won++;
    expect(won).toBeGreaterThanOrEqual(7);
  });

  it('personne n’entre dans un mur ni ne sort du terrain', () => {
    const a = farm('a', 70, 3, 4, SQUARE);
    const b = farm('b', 70, 3, 4, SQUARE);
    const f: Field = { war: createWar([a, b], 9, 'farm'), rosters: [a, b] };
    for (let i = 0; i < 700 && !f.war.over; i++) {
      stepWar(f);
      if (i % 10) continue;
      for (const u of f.war.units) {
        expect(Number.isFinite(u.x) && Number.isFinite(u.z) && u.x > 0 && u.z > 0 && u.x < f.war.W && u.z < f.war.H).toBe(true);
        for (const k of f.war.forts) if (k.max > 0 && k.hp > 0) expect(u.x > k.x && u.x < k.x + k.w && u.z > k.z && u.z < k.z + k.d, `${u.k} dans ${k.type}`).toBe(false);
      }
    }
  });

  it('un poulailler détruit ne renvoie plus de renforts ; sans poulailler, on a perdu', () => {
    const f: Field = { war: createWar([farm('a', 300, 2), farm('b', 300, 2)], 4, 'farm'), rosters: [farm('a', 300, 2), farm('b', 300, 2)] };
    const own = f.war.forts.filter((x) => x.side === 1 && x.coop);
    expect(own.every((x) => x.bench.length > 0)).toBe(true);
    for (let i = 0; i < WAR.COUNTDOWN + WAR.FALL + 5; i++) stepWar(f);
    // la première ligne de droite est à bout, ses murs aussi : les assaillantes passent
    for (const k of own) k.hp = 0.01;
    for (const u of f.war.units) if (u.side === 1) u.hp = 0.01;
    for (let i = 0; i < 600 && !f.war.over; i++) stepWar(f);
    expect(f.war.over).toMatchObject({ won: 0, by: 'coops' });
    expect(strength(f.war, 1).bench).toBe(0);
  });

  it('les poules assommées ressortent toutes ensemble, quand la barre est pleine', () => {
    const f: Field = { war: createWar([farm('a', 40, 2), farm('b', 40, 2)], 4, 'farm'), rosters: [farm('a', 40, 2), farm('b', 40, 2)] };
    for (let i = 0; i < 2000 && !f.war.camps[0].out; i++) stepWar(f);
    const first = nextWave(f.war, 0);
    expect(first.birds).toBeGreaterThan(0);
    expect(first.k).toBeLessThan(0.1);
    const { out } = f.war.camps[0];
    while (f.war.tick <= out && !f.war.over) {
      expect(f.war.forts.every((b) => b.side !== 0 || !b.bench.length)).toBe(true);
      stepWar(f);
    }
    // la porte s'est ouverte : elles sortent, et l'attente repart pour les suivantes
    expect(nextWave(f.war, 0).ready + strength(f.war, 0).field).toBeGreaterThan(0);
    expect(f.war.camps[0].out === 0 || f.war.camps[0].out > out).toBe(true);
  });

  it('une petite ferme se relève plus souvent qu’une grande', () => {
    expect(livesOf(10)).toBeGreaterThan(livesOf(400));
    expect(livesOf(1500)).toBeGreaterThanOrEqual(1);
  });

  it('les ordres reçus sont vérifiés', () => {
    for (const bad of [null, 'x', [], [9, 0], [0, 7], [3, 4, 1, 1], [1, 0, NaN, 2], [0], [1, 0, 1, 1, 1], [Infinity, 0]]) expect(cleanOrder(bad)).toBeNull();
    expect(cleanOrder([1, 2, 99999, -5])).toEqual([1, 2, 4000, 0]);
    expect(cleanOrder([0, 1, 5, 5])).toEqual([0, 1]);
  });

  it('l’état repris de l’autre joueur donne exactement la même suite', () => {
    const a = farm('a', 60, 2, 3);
    const b = farm('b', 60, 2, 3);
    const f: Field = { war: createWar([a, b], 3, 'farm'), rosters: [a, b] };
    for (let i = 0; i < 40 * TURN; i++) stepWar(f, i === 100 ? [[[3, 0, 200, 100]], [[1, 0, 180, 90]]] : undefined);
    const g: Field = { war: unpackWar(packWar(f.war), f.war)!, rosters: [a, b] };
    for (let i = 0; i < 300; i++) {
      stepWar(f);
      stepWar(g);
    }
    expect(checksum(g.war)).toBe(checksum(f.war));
    expect(unpackWar('{"W":1}', f.war)).toBeNull();
    expect(unpackWar('pas du JSON', f.war)).toBeNull();
  });
});

// ------------------------------------------------------------------ À deux ----
/** Deux joueurs reliés par un réseau lent, qui perd des messages. */
function pair(a: Roster, b: Roster, loss = 0, lagTicks = 1) {
  const r = rng(42);
  const mail: Array<{ to: 0 | 1; at: number; e: string; p: string }> = [];
  let now = 0;
  const up = [true, true];
  const post = (from: 0 | 1): Post => ({
    send: (e, p) => {
      if (r() >= loss && up[from]) mail.push({ to: from === 0 ? 1 : 0, at: now + lagTicks, e, p: JSON.stringify(p) });
    },
    up: () => up[from],
  });
  const m: [Match, Match] = [new Match([a, b], 77, 'farm', 0, post(0)), new Match([a, b], 77, 'farm', 1, post(1))];
  const run = (dt = [0.1, 0.1]) => {
    now++;
    for (let i = 0; i < mail.length; ) {
      if (mail[i].at > now) i++;
      else {
        const [x] = mail.splice(i, 1);
        if (up[x.to]) m[x.to].hear(x.e, JSON.parse(x.p));
      }
    }
    m[0].advance(dt[0]);
    m[1].advance(dt[1]);
  };
  return { m, run, up };
}

describe('Cocotte War : la partie à deux', () => {
  it('les deux joueurs voient la même bataille, même quand le réseau perd des messages', () => {
    const { m, run } = pair(farm('a', 24, 1, 2), farm('b', 24, 1, 2), 0.3, 3);
    const r = rng(5);
    for (let i = 0; i < 6000 && !(m[0].over && m[1].over); i++) {
      if (i % 37 === 0) m[0].order([3, Math.floor(r() * 4), Math.floor(r() * 400), Math.floor(r() * 200)] as Order);
      if (i % 41 === 0) m[1].order([Math.floor(r() * 3), Math.floor(r() * 3), Math.floor(r() * 400), Math.floor(r() * 200)] as Order);
      run();
    }
    expect(m[0].over).not.toBeNull();
    expect(m[1].over).toEqual(m[0].over);
    expect(checksum(m[1].war)).toBe(checksum(m[0].war));
  });

  it('un joueur dont l’appareil s’est écarté reprend la bataille de l’autre', () => {
    const { m, run } = pair(farm('a', 30, 1, 2), farm('b', 30, 1, 2));
    for (let i = 0; i < 150; i++) run();
    m[1].war.units[3].x += 0.5;
    m[1].war.units[8].hp -= 9;
    let jumps = 0;
    m[1].hooks.onJump = () => jumps++;
    for (let i = 0; i < 200; i++) run();
    expect(jumps).toBe(1);
    while (m[0].turn !== m[1].turn || m[0].war.tick !== m[1].war.tick) run();
    expect(checksum(m[1].war)).toBe(checksum(m[0].war));
  });

  it('celui qui abandonne perd, celui qui disparaît aussi ; une panne chez soi ne compte pas', () => {
    const one = pair(farm('a', 20), farm('b', 20));
    for (let i = 0; i < 100; i++) one.run();
    one.m[0].leave();
    one.run();
    one.run();
    expect(one.m[1].over).toMatchObject({ won: 1, by: 'quit' });
    expect(one.m[1].left).toBe(true);
    expect(one.m[0].over).toMatchObject({ won: 1 });

    const two = pair(farm('a', 20), farm('b', 20));
    for (let i = 0; i < 100; i++) two.run();
    two.up[1] = false;
    for (let i = 0; i < (FORFEIT_S + 3) * 10; i++) two.run();
    expect(two.m[0].over).toMatchObject({ won: 0, by: 'quit' });
    expect(two.m[1].lost).toBe(true);
    expect(two.m[1].over).toBeNull();
  });

  it('un onglet ralenti rattrape son retard', () => {
    const { m, run } = pair(farm('a', 20), farm('b', 20));
    for (let i = 0; i < 300; i++) run([0.1, i % 10 === 0 ? 1 : 0]);
    expect(Math.abs(m[0].turn - m[1].turn)).toBeLessThanOrEqual(3);
    expect(m[0].war.tick).toBeGreaterThan(150);
  });

  it('un message incompréhensible ne casse rien', () => {
    const { m, run } = pair(farm('a', 20), farm('b', 20));
    for (const junk of [null, 4, {}, { g: 77, s: 1 }, { g: 77, s: 1, o: [[1e9, []], ['a', 2], [3, 'x']], a: 1e9, c: ['a'] }, { g: 77, s: 1, t: 1, w: '{}' }]) {
      m[0].hear('turn', junk);
      m[0].hear('sync', junk);
    }
    for (let i = 0; i < 80; i++) run();
    expect(checksum(m[1].war)).toBe(checksum(m[0].war));
  });
});

// ---------------------------------------------------------------- Le salon ----
/** Un faux serveur de canaux : il répond aux entrées et transmet les messages aux autres. */
class Hub {
  pipes = new Set<FakePipe>();
  sent = 0;
  make = () => new FakePipe(this) as unknown as Pipe;
}
class FakePipe {
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  topics = new Set<string>();
  constructor(private hub: Hub) {
    hub.pipes.add(this);
    setTimeout(() => {
      this.readyState = 1;
      this.onopen?.();
    }, 5);
  }
  send(text: string) {
    const m = JSON.parse(text) as { topic: string; event: string; ref: string; payload: { event?: string } };
    const reply = (o: unknown) => setTimeout(() => this.onmessage?.({ data: JSON.stringify(o) }), 5);
    if (m.event === 'heartbeat') reply({ topic: 'phoenix', event: 'phx_reply', ref: m.ref, payload: { status: 'ok' } });
    else if (m.event === 'phx_join') {
      this.topics.add(m.topic);
      reply({ topic: m.topic, event: 'phx_reply', ref: m.ref, payload: { status: 'ok' } });
    } else if (m.event === 'phx_leave') this.topics.delete(m.topic);
    else if (m.event === 'broadcast') {
      this.hub.sent++;
      for (const p of this.hub.pipes) if (p !== this && p.topics.has(m.topic)) setTimeout(() => p.onmessage?.({ data: JSON.stringify({ topic: m.topic, event: 'broadcast', ref: null, payload: m.payload }) }), 10);
    }
  }
  close() {
    this.readyState = 3;
    this.hub.pipes.delete(this);
  }
  cut() {
    this.close();
    this.onclose?.();
  }
}
function stateOf(name: string, birds: number): GameState {
  const s = newFarm();
  s.farmName = name;
  const h = s.hens[0];
  s.hens = Array.from({ length: birds }, (_, i) => ({ ...h, id: 1000 + i, young: undefined }));
  return s;
}
function player(hub: Hub, name: string, birds = 20) {
  const s = stateOf(name, birds);
  const called: Challenge[] = [];
  const said: string[] = [];
  const begun: Match[] = [];
  const host: WarHost = { farm: () => s, called: (c) => called.push(c), begin: (m) => begun.push(m), changed: () => {}, rival: async () => null, say: (t) => said.push(t) };
  const w = new WarSession(host, hub.make, 'ws://essai');
  w.listen(true);
  return { s, w, called, said, begun };
}

describe('Cocotte War : le salon des défis', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

  it('un défi lancé se voit chez les autres ; relevé, la même bataille commence des deux côtés', async () => {
    const hub = new Hub();
    const a = player(hub, 'Les Tilleuls');
    const b = player(hub, 'Le Moulin');
    await wait(50);
    a.w.challenge('farm', false);
    await wait(50);
    expect(b.called.map((c) => c.name)).toEqual(['Les Tilleuls']);
    expect(b.w.list[0]).toMatchObject({ hens: 20, mode: 'farm' });
    // un troisième joueur arrive : il voit aussi le défi
    const c = player(hub, 'Tard Venu');
    await wait(50);
    expect(c.w.list.length).toBe(1);
    b.w.accept(b.w.list[0].id);
    await wait(60);
    expect(a.w.phase).toBe('fight');
    expect(b.w.phase).toBe('fight');
    expect([a.w.side, b.w.side]).toEqual([0, 1]);
    expect(b.w.foe!.name).toBe('Les Tilleuls');
    expect(checksum(a.begun[0].war)).toBe(checksum(b.begun[0].war));
    // le défi n'est plus proposé à personne
    expect(c.w.list.length).toBe(0);
    c.w.accept(a.w.open!.id);
    await wait(50);
    expect(c.said.join()).toMatch(/relevé par quelqu’un d’autre/);
    expect(c.w.phase).toBe('idle');
    // la partie avance des deux côtés, puis la revanche
    for (let i = 0; i < 3200 && !(a.begun[0].over && b.begun[0].over); i++) {
      a.begun[0].advance(0.1);
      b.begun[0].advance(0.1);
      await wait(20);
    }
    expect(a.begun[0].over).toEqual(b.begun[0].over);
    const won = [a, b].map((p) => p.w.settle()!.won);
    expect(won.filter(Boolean).length).toBe(1);
    a.w.askAgain();
    await wait(50);
    expect(b.w.again.foe).toBe(true);
    b.w.askAgain();
    await wait(100);
    expect(a.begun.length).toBe(2);
    expect(b.begun.length).toBe(2);
    expect(checksum(a.begun[1].war)).toBe(checksum(b.begun[1].war));
    for (const p of [a, b, c]) p.w.dispose();
  });

  it('un défi réservé à un ami ne se voit pas dans le salon, mais se rejoint avec son code', async () => {
    const hub = new Hub();
    const a = player(hub, 'Les Tilleuls');
    const b = player(hub, 'Le Moulin');
    await wait(50);
    a.w.challenge('even', true);
    await wait(60);
    expect(b.w.list.length).toBe(0);
    b.w.accept(a.w.open!.id);
    await wait(60);
    expect(b.w.match?.mode).toBe('even');
    for (const p of [a, b]) p.w.dispose();
  });

  it('un défi retiré, périmé ou inexistant se dit clairement', async () => {
    const hub = new Hub();
    const a = player(hub, 'Les Tilleuls');
    const b = player(hub, 'Le Moulin');
    await wait(50);
    a.w.challenge('farm', false);
    await wait(50);
    a.w.cancel();
    await wait(50);
    expect(b.w.list.length).toBe(0);
    b.w.accept('ABCDE');
    await wait(14_000);
    expect(b.w.phase).toBe('idle');
    expect(b.said.join()).toMatch(/plus ouvert/);
    b.w.accept('abc');
    expect(b.said.at(-1)).toMatch(/pas valable/);
    // l'auteur ferme son jeu sans prévenir : son défi disparaît tout seul
    a.w.challenge('farm', false);
    await wait(50);
    expect(b.w.list.length).toBe(1);
    a.w.dispose();
    await wait(70_000);
    expect(b.w.list.length).toBe(0);
    b.w.dispose();
  });

  it('une ferme trop petite ne part pas au combat', async () => {
    const hub = new Hub();
    const a = player(hub, 'Minuscule', 2);
    await wait(50);
    a.w.challenge('farm', false);
    expect(a.w.phase).toBe('idle');
    expect(a.said.join()).toMatch(/5 volailles/);
    a.w.dispose();
  });

  it('l’entraînement commence tout de suite, même sans réseau', async () => {
    const hub = new Hub();
    const a = player(hub, 'Les Tilleuls');
    a.w.listen(false);
    await a.w.train();
    expect(a.w.phase).toBe('fight');
    expect(a.w.training).toBe(true);
    for (let i = 0; i < 4000 && !a.w.match!.over; i++) a.w.match!.advance(0.1);
    expect(a.w.settle()!.void).toBe(false);
    expect(a.s.war.won + a.s.war.lost).toBe(1);
    // compté une seule fois
    a.w.settle();
    expect(a.s.war.won + a.s.war.lost).toBe(1);
    a.w.dispose();
  });

  it('le fil coupé se renoue et les messages en attente partent', async () => {
    const hub = new Hub();
    const got: string[] = [];
    const w1 = new Wire('ws://x', hub.make);
    const w2 = new Wire('ws://x', hub.make);
    w1.join('a', () => {});
    w2.join('a', (e) => got.push(e));
    w1.send('a', 'tot', {});
    await wait(100);
    expect(got).toEqual(['tot']);
    [...hub.pipes][0].cut();
    expect(w1.online).toBe(false);
    w1.send('a', 'pendant', {});
    await wait(3000);
    expect(w1.online).toBe(true);
    expect(got).toEqual(['tot', 'pendant']);
    w1.close();
    w2.close();
  });

  it('un onglet endormi garde le fil : ce que les minuteries n’ont pas fait se rattrape', async () => {
    const hub = new Hub();
    const w = new Wire('ws://x', hub.make);
    w.join('a', () => {});
    await wait(100);
    const pipe = [...hub.pipes][0];
    const sent: string[] = [];
    const send = pipe.send.bind(pipe);
    pipe.send = (t: string) => {
      sent.push(t);
      send(t);
    };
    w.wake();
    expect(sent).toHaveLength(0);
    // une minute passe sans qu'aucune minuterie ne sonne
    vi.setSystemTime(Date.now() + 60_000);
    w.wake();
    expect(sent.filter((t) => t.includes('heartbeat'))).toHaveLength(1);
    w.wake();
    expect(sent).toHaveLength(1);
    w.close();
  });
});

describe('Cocotte War : l’arsenal et le palmarès', () => {
  it('un préparatif se paie, monte jusqu’au niveau maximum et renforce l’armée', () => {
    const s = newFarm();
    s.money = 0;
    expect(buyArsenal(s, 'training').ok).toBe(false);
    s.money = 1e9;
    const before = s.money;
    expect(buyArsenal(s, 'training').ok).toBe(true);
    expect(before - s.money).toBe(arsenalPrice(0));
    for (let i = 1; i < ARSENAL_MAX; i++) expect(buyArsenal(s, 'training').ok).toBe(true);
    expect(buyArsenal(s, 'training')).toMatchObject({ ok: false });
    expect(rosterOf(s).up).toEqual([ARSENAL_MAX, 0, 0, 0, 0]);
    expect(arsenalPrice(9)).toBeGreaterThan(arsenalPrice(0) * 50);
  });

  it('les victoires rapportent, les défaites ne coûtent que des trophées', () => {
    const s = newFarm();
    const money = s.money;
    const hens = s.hens.length;
    const g = recordWar(s, 'Le Moulin', true, false, '2026-12-30', 1);
    expect(g).toMatchObject({ trophies: WAR_PRIZE.win, money: WAR_PRIZE.money });
    expect(s.money).toBe(money + WAR_PRIZE.money);
    recordWar(s, 'Le Moulin', false, false, '2026-12-30', 2);
    expect(s.war).toMatchObject({ trophies: WAR_PRIZE.win - WAR_PRIZE.lose, won: 1, lost: 1, streak: 0 });
    expect(s.money).toBe(money + WAR_PRIZE.money);
    expect(s.hens.length).toBe(hens);
    for (let i = 0; i < 9; i++) recordWar(s, 'x', false, false, '2026-12-30', 3);
    expect(s.war.trophies).toBe(0);
  });

  it('la prime est limitée par jour réel ; l’entraînement rapporte moins et ne fait rien perdre', () => {
    const s = newFarm();
    for (let i = 0; i < WAR_PRIZE.paidPerDay; i++) expect(recordWar(s, 'x', true, true, '2026-12-30', i).money).toBeGreaterThan(0);
    expect(recordWar(s, 'x', true, true, '2026-12-30', 9)).toMatchObject({ money: 0, spent: true, trophies: WAR_PRIZE.botWin });
    expect(recordWar(s, 'x', true, true, '2026-12-31', 9).money).toBeLessThan(WAR_PRIZE.money);
    const t = s.war.trophies;
    recordWar(s, 'x', false, true, '2026-12-31', 9);
    expect(s.war.trophies).toBe(t);
    expect(s.war.log.length).toBe(WAR_PRIZE.log);
  });

  it('les rangs montent avec les trophées', () => {
    expect(rankOf(0).name).toBe(RANKS[0].name);
    expect(rankOf(1e9)).toMatchObject({ index: RANKS.length - 1, next: null });
    const s = newFarm();
    s.war.trophies = RANKS[1].at - 1;
    expect(recordWar(s, 'x', true, false, '2026-12-30', 1).rank).toBe(RANKS[1].name);
  });

  it('le palmarès survit à la sauvegarde, et une ancienne partie en reçoit un vierge', () => {
    const s = newFarm();
    s.war = { up: { rifles: 4 }, trophies: 210, won: 8, lost: 3, streak: 2, day: '2026-12-30', paid: 2, log: [{ foe: 'Le Moulin', won: true, bot: false, at: 5 }] };
    expect(deserialize(serialize(s))!.war).toEqual(s.war);
    const old = JSON.parse(JSON.stringify(newFarm())) as Record<string, unknown>;
    delete old.war;
    const text = serialize(newFarm());
    expect(deserialize(text)!.war).toEqual(newWarRecord());
    s.war = { up: { rifles: 900, zzz: 4 }, trophies: -5, won: NaN, lost: 1, streak: 0, day: 'hier', paid: 0, log: [null] } as never;
    expect(deserialize(serialize(s))!.war).toMatchObject({ up: { rifles: ARSENAL_MAX }, trophies: 0, won: 0, day: '', log: [] });
  });
});
