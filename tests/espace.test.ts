// Le zoom de la ferme jusqu'à l'espace : la vue se redresse, le globe tient dans l'écran, on retrouve la ferme.
import { describe, expect, it } from 'vitest';
import { FARM_ZOOM, PLANET, limitRoam, minZoom, onView, roam, spaceView, stage, sunAt, tiltAt, turnAt, viewAt } from '../src/render/space';

const deg = (r: number) => (r * 180) / Math.PI;
const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => a.x * b.x + a.y * b.y + a.z * b.z;

describe('De la ferme à l’espace', () => {
  it('près du sol, exactement la vue du jeu ; tout en haut, à la verticale et le nord en haut', () => {
    const ground = viewAt(FARM_ZOOM);
    expect(deg(tiltAt(ground))).toBeCloseTo(40, 6);
    expect(deg(turnAt(ground))).toBeCloseTo(45, 6);
    expect(deg(tiltAt(viewAt(minZoom(1.6))))).toBeCloseTo(90, 6);
    expect(deg(turnAt(viewAt(minZoom(1.6))))).toBeCloseTo(0, 6);
  });

  it('la caméra se redresse sans à-coup, du début à la fin du zoom', () => {
    let last = -1;
    for (let v = 60; v < 90000; v *= 1.05) {
      expect(tiltAt(v)).toBeGreaterThanOrEqual(last);
      if (last >= 0) expect(deg(tiltAt(v) - last)).toBeLessThan(2.5);
      last = tiltAt(v);
    }
    expect(stage(10, 100, 200)).toBe(0);
    expect(stage(900, 100, 200)).toBe(1);
  });

  it('au plus loin, la Terre entière tient dans l’écran, en large comme en haut', () => {
    for (const aspect of [16 / 9, 4 / 3, 1, 9 / 19.5]) {
      const h = viewAt(minZoom(aspect));
      expect(h).toBeGreaterThan(2 * PLANET.R);
      expect(h * aspect).toBeGreaterThan(2 * PLANET.R);
    }
  });

  it('les axes de la caméra restent d’équerre, où que l’on soit sur le globe', () => {
    for (const [view, lon, lat] of [[80, 0, 0], [3000, 0.01, -0.02], [60000, 2.4, -1.1], [80000, -3, 0.6]]) {
      const v = spaceView(view, 15, 25, lon, lat);
      for (const a of [v.right, v.up, v.dir, v.up0]) expect(Math.hypot(a.x, a.y, a.z)).toBeCloseTo(1, 6);
      expect(dot(v.right, v.up)).toBeCloseTo(0, 6);
      expect(dot(v.right, v.dir)).toBeCloseTo(0, 6);
      expect(dot(v.up, v.dir)).toBeCloseTo(0, 6);
    }
  });

  it('la ferme reste au centre quand on s’éloigne, et passe derrière le globe si on le fait tourner', () => {
    const over = onView(spaceView(70000, PLANET.x, PLANET.z, 0, 0), PLANET.x, PLANET.z);
    expect(Math.hypot(over.x, over.y)).toBeLessThan(1);
    expect(over.seen).toBe(true);
    // (aux antipodes : l'autre longitude, et l'hémisphère sud)
    expect(onView(spaceView(70000, PLANET.x, PLANET.z, Math.PI, -1.4), PLANET.x, PLANET.z).seen).toBe(false);
  });

  it('on tourne librement autour de la Terre, mais on redescend toujours chez soi', () => {
    expect(roam(viewAt(FARM_ZOOM))).toBe(0);
    expect(roam(PLANET.R * 2)).toBeCloseTo(Math.PI, 6);
    // de l'autre côté du globe, puis on se rapproche du sol : l'écart se referme
    const [lon, lat] = limitRoam(3, 0.4, viewAt(FARM_ZOOM));
    expect(Math.hypot(lon, lat)).toBeCloseTo(0, 9);
    // un tour complet ramène au même endroit
    expect(limitRoam(Math.PI + 0.2, 0, PLANET.R * 2)[0]).toBeCloseTo(0.2 - Math.PI, 6);
  });

  it('il fait jour sur la ferme à midi, nuit à minuit', () => {
    expect(sunAt(12).y).toBeGreaterThan(0.5);
    expect(sunAt(0).y).toBeLessThan(0);
  });
});
