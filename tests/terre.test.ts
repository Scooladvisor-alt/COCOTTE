// Choisir où poser sa ferme : le globe qu'on explore, les lieux connus du jeu, et le tri des vrais champs.
import { afterEach, describe, expect, it } from 'vitest';
import { DEPARTMENTS, SPOTS } from '../src/config/places';
import { blur, clearance, farmPlace, fieldText, knownTowns, nearestTown, ofPlace, openSpot, openness, plain, placeText, rankPlots, type Plot } from '../src/online/lands';
import { DEFAULT_SPOT, EARTH_AXES, EARTH_FIX, PLANET, globeAt, kmBetween, limitRoam, onGlobe, onView, setAnchor, spaceView } from '../src/render/space';
import { flat, round, zoomFor } from '../src/ui/AerialMap';
import { deserialize, serialize } from '../src/save/save';
import { newFarm } from '../src/sim/starter';

const RAD = Math.PI / 180;
type V = { x: number; y: number; z: number };
const fix = (v: V) => [0, 3, 6].map((o) => EARTH_FIX[o] * v.x + EARTH_FIX[o + 1] * v.y + EARTH_FIX[o + 2] * v.z);
/** Direction d'un endroit de la Terre dans le repère du jeu, ferme posée où elle est. */
const toward = (lat: number, lon: number) => {
  const v = spaceView(9000, PLANET.x, PLANET.z, (lon - PLANET.lon) * RAD, (lat - PLANET.lat) * RAD);
  return v.up0;
};

describe('La ferme n’importe où sur la Terre', () => {
  afterEach(() => setAnchor(DEFAULT_SPOT.lat, DEFAULT_SPOT.lon));

  it('sans choix du joueur, rien ne change : la ferme est au cœur de la France', () => {
    expect([PLANET.lat, PLANET.lon]).toEqual([46.8, 2.6]);
    [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => expect(EARTH_FIX[i]).toBeCloseTo(v, 12));
  });

  it('les dessins du globe restent accrochés à la Terre quand la ferme change d’endroit', () => {
    const spots: Array<[number, number]> = [[49.1, 0.6], [-21, 55.5], [35, 135.7], [-33.9, 18.4]];
    const before = spots.map(([a, o]) => fix(toward(a, o)));
    for (const [lat, lon] of [[35, 135.7], [-45, -70], [64, -21]]) {
      setAnchor(lat, lon);
      spots.forEach(([a, o], i) => fix(toward(a, o)).forEach((v, k) => expect(v).toBeCloseTo(before[i][k], 9)));
      // les axes restent d'équerre
      const { pole, noon } = EARTH_AXES;
      expect(pole.x * noon.x + pole.y * noon.y + pole.z * noon.z).toBeCloseTo(0, 12);
    }
  });

  it('la ferme est au centre de la vue, à sa nouvelle place', () => {
    setAnchor(49.04, -0.1);
    const v = spaceView(5000, PLANET.x, PLANET.z, 0, 0);
    const here = onView(v, PLANET.x, PLANET.z);
    expect(Math.hypot(here.x, here.y)).toBeLessThan(1e-6);
    const same = onGlobe(v, 49.04, -0.1);
    expect(Math.hypot(same.x, same.y)).toBeLessThan(1e-6);
    // Paris est à droite et un peu en bas
    const paris = onGlobe(v, 48.857, 2.352);
    expect(paris.x).toBeGreaterThan(500);
    expect(paris.y).toBeLessThan(0);
  });

  it('un clic sur le globe donne le bon endroit, et le ciel ne donne rien', () => {
    setAnchor(46.6, 2.4);
    for (const view of [1600, 6400, 40000])
      for (const [lat, lon] of [[48.8, 2.3], [43.3, 5.4], [51.5, -0.1]]) {
        const v = spaceView(view, PLANET.x, PLANET.z, 0.01, 0.02);
        const p = onGlobe(v, lat, lon);
        const back = globeAt(v, p.x, p.y)!;
        expect(back.lat).toBeCloseTo(lat, 6);
        expect(back.lon).toBeCloseTo(lon, 6);
      }
    expect(globeAt(spaceView(80000, PLANET.x, PLANET.z, 0, 0), 39000, 0)).toBeNull();
    // de l'autre côté du globe : caché
    expect(onGlobe(spaceView(80000, PLANET.x, PLANET.z, 0, 0), -46, -177).seen).toBe(false);
  });

  it('en choisissant son endroit, on se promène à toutes les hauteurs', () => {
    expect(limitRoam(1.2, -0.4, 1600, true)).toEqual([1.2, -0.4]);
    expect(Math.hypot(...limitRoam(1.2, -0.4, 100))).toBeLessThan(0.01);
  });

  it('les distances sont en vrais kilomètres', () => {
    expect(kmBetween({ lat: 48.857, lon: 2.352 }, { lat: 45.758, lon: 4.835 })).toBeCloseTo(392, -1);
  });
});

describe('Les lieux que le jeu connaît', () => {
  it('chaque lieu a une vraie position, et aucun nom n’est en double dans un même pays', () => {
    const seen = new Set<string>();
    for (const s of SPOTS) {
      expect(Math.abs(s.lat), s.name).toBeLessThan(70);
      expect(Math.abs(s.lon), s.name).toBeLessThanOrEqual(180);
      expect(Number.isFinite(s.lat + s.lon), s.name).toBe(true);
      expect(seen.has(`${s.country}/${s.name}`), s.name).toBe(false);
      seen.add(`${s.country}/${s.name}`);
    }
    expect(SPOTS.filter((s) => s.region)).toHaveLength(18);
    expect(Object.keys(DEPARTMENTS)).toHaveLength(101);
    expect(DEPARTMENTS['2A']).toBe('Corse-du-Sud');
  });

  it('la recherche ignore accents, majuscules et tirets, et met la France d’abord', () => {
    expect(plain('Saint-Étienne')).toBe('saint etienne');
    expect(plain('St Malo')).toBe('saint malo');
    expect(knownTowns('norm')[0]).toMatchObject({ name: 'Normandie', region: 'en Normandie', abroad: false });
    expect(knownTowns('ile de')[0].name).toBe('Île-de-France');
    expect(knownTowns('VALENCE')[0]).toMatchObject({ name: 'Valence', detail: 'France' });
    expect(knownTowns('tokyo')[0]).toMatchObject({ detail: 'Japon', abroad: true });
    expect(knownTowns('p')).toHaveLength(0);
  });

  it('sans réseau, un endroit se nomme par la grande ville la plus proche', () => {
    expect(nearestTown({ lat: 49.2, lon: -0.3 })).toEqual({ name: 'Près de Caen', area: 'France' });
    expect(nearestTown({ lat: 49.5, lon: 0.2 }).name).toBe('Près du Havre');
    expect(nearestTown({ lat: 36.2, lon: 137.5 }).name).toMatch(/^À \d+ km d/);
    expect([ofPlace('Amiens'), ofPlace('Le Mans'), ofPlace('Bernay')]).toEqual(['d’Amiens', 'du Mans', 'de Bernay']);
  });
});

describe('Trouver un champ dégagé', () => {
  const square = (id: string, x: number, y: number, side: number, more: Partial<Plot> = {}): Plot => {
    const [a, b, c, d] = [x - side / 2, y - side / 2, x + side / 2, y + side / 2];
    return { id, rings: [[[a, b], [c, b], [c, d], [a, d], [a, b]]], hectares: (side * side) / 10_000, meadow: false, box: [a, b, c, d], ...more };
  };

  it('le plus grand rond libre est au milieu d’un champ carré, et évite un trou', () => {
    const p = square('a', 100, 50, 300);
    expect(clearance(p.rings, 100, 50)).toBeCloseTo(150, 6);
    expect(clearance(p.rings, 400, 50)).toBeLessThan(0);
    const spot = openSpot(p);
    expect(spot.room).toBeGreaterThan(145);
    expect(Math.hypot(spot.x - 100, spot.y - 50)).toBeLessThan(8);
    // un étang au milieu : la ferme se met à côté
    const pond = { ...p, rings: [...p.rings, [[60, 10], [140, 10], [140, 90], [60, 90], [60, 10]] as [number, number][]] };
    const beside = openSpot(pond);
    expect(clearance(pond.rings, 100, 50)).toBeLessThan(0);
    expect(beside.room).toBeGreaterThan(50);
    expect(beside.room).toBeLessThan(80);
  });

  it('un champ entouré de champs passe devant un pré coincé entre les maisons, même plus proche', () => {
    const plain9 = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((k) => square(`p${i}${k}`, 1500 + i * 260, k * 260, 250)));
    const alone = square('ville', 100, 0, 170, { meadow: true });
    const all = [alone, ...plain9];
    expect(openness(all, 1500, 0)).toBeGreaterThan(0.8);
    expect(openness(all, 100, 0)).toBeLessThan(0.2);
    const best = rankPlots(all, 2000);
    expect(best[0].plot.id).toBe('p00');
    expect(best[0].open).toBe(true);
    expect(best.find((b) => b.plot.id === 'ville')!.open).toBe(false);
  });

  it('un lopin trop petit ou trop étroit n’est pas proposé', () => {
    const strip: Plot = { id: 'bande', rings: [[[0, 0], [900, 0], [900, 60], [0, 60], [0, 0]]], hectares: 5.4, meadow: true, box: [0, 0, 900, 60] };
    expect(rankPlots([strip, square('mini', 0, 500, 90)], 2000)).toHaveLength(0);
  });

  it('on ne dit « dégagé » que quand c’est vrai', () => {
    expect(fieldText({ meadow: true, hectares: 8.2, open: true })).toBe('Prairie dégagée de 8 hectares');
    expect(fieldText({ meadow: false, hectares: 25, open: true })).toBe('Champ dégagé de 25 hectares');
    expect(fieldText({ meadow: true, hectares: 0.8, open: false })).toBe('Prairie de 1 hectare');
  });

  it('la carte en photos : aller et retour entre l’endroit et la carte plate', () => {
    for (const g of [{ lat: 49.04, lon: -0.1 }, { lat: -21.1, lon: 55.5 }]) {
      const p = flat(g);
      const back = round(p.x, p.y);
      expect(back.lat).toBeCloseTo(g.lat, 9);
      expect(back.lon).toBeCloseTo(g.lon, 9);
    }
    expect(zoomFor(0, 156543.034)).toBeCloseTo(0, 9);
  });
});

describe('L’endroit de la ferme, gardé et protégé', () => {
  it('« Près de chez moi » ne garde jamais la position exacte', () => {
    expect(blur(45.76543, 4.83271)).toEqual({ lat: 45.75, lon: 4.85 });
    expect(farmPlace({ lat: 49.043211, lon: -0.098765 }, 'Valailles', 'Eure, Normandie')).toEqual({ lat: 49.04, lon: -0.1, name: 'Valailles', area: 'Eure, Normandie' });
    expect(placeText({ name: 'Valailles', area: 'Eure, Normandie' })).toBe('Valailles (Eure, Normandie)');
    expect(placeText({ name: 'Valailles', area: '' })).toBe('Valailles');
  });

  it('il est sauvegardé avec la ferme ; une position abîmée est ignorée', () => {
    const s = newFarm(7);
    expect(deserialize(serialize(s))!.place).toBeUndefined();
    s.place = farmPlace({ lat: 49.04, lon: -0.1 }, 'Mézidon Vallée d’Auge', 'Calvados, Normandie');
    expect(deserialize(serialize(s))!.place).toEqual(s.place);
    const raw = JSON.parse(serialize(s)) as { place: unknown };
    for (const bad of [{ lat: 'x', lon: 2 }, { lat: 91, lon: 2 }, { lat: 12, lon: 400 }, null, 'Paris']) {
      raw.place = bad;
      expect(deserialize(JSON.stringify(raw))!.place).toBeUndefined();
    }
  });
});
