// Cocotte War : l'adversaire d'entraînement. La ferme d'un autre joueur (ou, sans réseau, une ferme
// inventée), ramenée à la mesure de la nôtre pour que la bataille soit disputée. L'ordinateur la dirige.
import { ARSENAL, cleanRoster, power, type BirdRow, type Roster } from './rules';

export function sparring(me: Roster, base: Roster | null, random: () => number = Math.random): Roster {
  const from = base ?? me;
  const birds: BirdRow[] = [];
  // un peu moins fort que nous : l'ordinateur, lui, ne se trompe pas de bouton
  const aim = power(me) * (0.82 + random() * 0.14);
  const pool = from.birds.filter((b) => !(b[2] & 12));
  const deck = pool.length ? pool : from.birds;
  const up = Math.floor((me.up.reduce((a, b) => a + b, 0) / me.up.length) * 0.8);
  const r: Roster = { ...from, name: base ? base.name : 'Ferme d’entraînement', logo: base ? base.logo : 'renard', birds, men: from.men.slice(0, Math.max(me.men.length, 0)), up: ARSENAL.map(() => up) };
  const one = (b: BirdRow) => power({ ...r, birds: [b], men: [] });
  let p = power({ ...r, birds: [] });
  for (let i = 0; i < 1500 && (p < aim || birds.length < 5); i++) {
    const b = deck[i % deck.length];
    const bird: BirdRow = [Math.floor(random() * 1e6) + 1, b[1], b[2] & 3, b[3], b[4]];
    birds.push(bird);
    p += one(bird);
  }
  return cleanRoster(JSON.parse(JSON.stringify(r))) ?? { ...me, name: r.name };
}
