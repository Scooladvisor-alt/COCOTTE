// Les fermes posées sur la Terre : de loin, celles qui se toucheraient à l'écran ne font qu'un seul point.
import type { MapFarm } from '../online/farms';
import { PLANET } from '../render/space';

export interface FarmGroup {
  /** Le nom de sa plus grande ferme : il ne change pas d'un cran de zoom à l'autre. */
  id: string;
  lat: number;
  lon: number;
  /** De la plus avancée à la plus petite. */
  farms: MapFarm[];
}

const RAD = Math.PI / 180;
const toward = (f: { lat: number; lon: number }) => {
  const c = Math.cos(f.lat * RAD);
  return [Math.cos(f.lon * RAD) * c, Math.sin(f.lon * RAD) * c, Math.sin(f.lat * RAD)];
};

/**
 * Regroupe les fermes trop proches pour être distinguées : `view` est la hauteur de vue (en cases), `height`
 * celle de l'écran, et `gap` l'écart en points sous lequel deux fermes n'en font qu'une. Le résultat ne
 * dépend pas de l'endroit regardé : faire tourner la Terre ne change pas les groupes.
 */
export function groupFarms(farms: MapFarm[], view: number, height: number, gap = 22): FarmGroup[] {
  const near = Math.cos(Math.min(Math.PI, (gap * view) / (height * PLANET.R)));
  const out: Array<{ g: FarmGroup; v: number[] }> = [];
  for (const f of [...farms].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name))) {
    const v = toward(f);
    let best = near;
    let into: FarmGroup | null = null;
    for (const o of out) {
      const d = o.v[0] * v[0] + o.v[1] * v[1] + o.v[2] * v[2];
      if (d >= best) {
        best = d;
        into = o.g;
      }
    }
    if (into) into.farms.push(f);
    else out.push({ g: { id: f.name, lat: f.lat, lon: f.lon, farms: [f] }, v });
  }
  return out.map((o) => o.g);
}
