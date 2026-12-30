// Cocotte War : l'adversaire joué par l'ordinateur, pour s'entraîner quand personne n'est en ligne. Il donne
// ses ordres exactement comme un joueur : il ne voit et ne peut rien de plus.
import { POWERS, WAR, type Side } from './rules';
import { strength, type Order, type War } from './sim';

export class Bot {
  private next = 0;
  private mode = -1;
  constructor(
    private side: Side,
    /** 0 à 1 : à quel point il joue ses coups spéciaux sans attendre. */
    private skill = 0.6,
    private random: () => number = Math.random,
  ) {}

  think(w: War): Order[] {
    if (w.over || w.tick < this.next) return [];
    this.next = w.tick + 12 + Math.floor(this.random() * 10);
    const out: Order[] = [];
    const me = strength(w, this.side);
    const foe = strength(w, this.side === 0 ? 1 : 0);
    // débordé, il se replie devant ses poulaillers le temps que les renforts sortent
    const swamped = me.field < foe.field * 0.45 && me.bench + me.back > 4;
    const mode = swamped ? 2 : 0;
    if (mode !== this.mode) {
      this.mode = mode;
      out.push([mode, 0]);
    }
    const c = w.camps[this.side];
    const ready = (i: number) => c.energy >= POWERS[i].cost && w.tick >= c.wait[i];
    if (w.tick < WAR.COUNTDOWN + 40 || this.random() > this.skill) return out;
    // le plus gros attroupement adverse
    const spots = new Map<string, { n: number; x: number; z: number }>();
    let busy = 0;
    let hurt = 0;
    let mine = 0;
    for (const u of w.units) {
      if (u.k === 'f') continue;
      if (u.side === this.side) {
        mine++;
        if (u.act === 2 || u.act === 4) busy++;
        if (u.hp < u.max * 0.6) hurt++;
        continue;
      }
      const k = `${((this.side === 0 ? u.x : w.W - u.x) / 4) | 0},${(u.z / 4) | 0}`;
      const s = spots.get(k) ?? { n: 0, x: 0, z: 0 };
      s.n++;
      s.x += u.x;
      s.z += u.z;
      spots.set(k, s);
    }
    let best: { n: number; x: number; z: number } | null = null;
    for (const s of spots.values()) if (!best || s.n > best.n) best = s;
    const at = best ? [Math.round((best.x / best.n) * 10), Math.round((best.z / best.n) * 10)] : null;
    if (ready(2) && mine > 3 && hurt > mine * 0.4) out.push([3, 2, 0, 0]);
    else if (ready(1) && busy >= Math.max(3, mine * 0.3)) out.push([3, 1, 0, 0]);
    else if (at && best!.n >= 4 && ready(3) && this.random() < 0.4) out.push([3, 3, at[0], at[1]]);
    else if (at && best!.n >= 3 && ready(0)) out.push([3, 0, at[0], at[1]]);
    return out;
  }
}
