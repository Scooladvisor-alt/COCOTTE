// Où poser sa ferme : la recherche des lieux et des vrais champs. En France, tout vient des services publics
// et gratuits de l'État (sans clé, usage libre) :
// - l'IGN (data.geopf.fr) : communes, registre parcellaire (les champs déclarés par les agriculteurs) et
//   photos aériennes (voir ui/AerialMap) ;
// - geo.api.gouv.fr : la commune où tombe un point.
// On ne leur envoie que l'endroit regardé sur la carte ou le nom cherché : rien sur le joueur ni sur sa ferme.
// Ailleurs dans le monde, ou sans réseau, la liste de config/places.ts suffit.
import { DEPARTMENTS, SPOTS, type Spot } from '../config/places';
import { kmBetween } from '../render/space';
import type { FarmPlace } from '../sim/types';

const IGN = 'https://data.geopf.fr';

export interface Geo {
  lat: number;
  lon: number;
}
/** Un lieu trouvé par la recherche. */
export interface Town extends Geo {
  name: string;
  detail: string;
  /** Hors de France : pas de vraie photo ni de registre des champs. */
  abroad: boolean;
  /** Une région : « en Normandie ». */
  region?: string;
}
/** Un vrai champ, du registre parcellaire. */
export interface Field extends Geo {
  id: string;
  /** Rayon du plus grand rond libre dans le champ (mètres), autour de `lat`, `lon`. */
  room: number;
  hectares: number;
  meadow: boolean;
  /** Vraiment dégagé : de la place, et des champs presque tout autour. */
  open: boolean;
  /** Contours [lon, lat], trous compris. */
  rings: number[][][];
}

async function json<T>(url: string, signal?: AbortSignal, timeoutMs = 9000): Promise<T> {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  const timer = setTimeout(stop, timeoutMs);
  signal?.addEventListener('abort', stop);
  if (signal?.aborted) stop();
  try {
    const res = await fetch(url, { signal: ctl.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

// ----------------------------------------------------------- Recherche d'un lieu ----
/** La même apostrophe que partout dans le jeu. */
const apostrophe = (s: string) => s.replace(/'/g, '’');
/** Sans accents, majuscules ni tirets : « Saint-Étienne » et « saint etienne » se valent. */
export const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^st /, 'saint ')
    .replace(/^ste /, 'sainte ');

export const townOf = (s: Spot): Town => ({ name: s.name, detail: s.region ? 'Région de France' : s.country, lat: s.lat, lon: s.lon, abroad: s.country !== 'France', region: s.region });

/** Les lieux connus du jeu qui commencent par ce qu'on tape : régions d'abord, puis villes de France, puis du monde. */
export function knownTowns(query: string, max = 5): Town[] {
  const q = plain(query);
  if (q.length < 2) return [];
  return SPOTS.filter((s) => plain(s.name).startsWith(q) || (q.length > 3 && plain(s.name).split(' ').includes(q)) || (q.length > 3 && s.country !== 'France' && plain(s.country).startsWith(q)))
    .sort((a, b) => Number(!!b.region) - Number(!!a.region) || Number(b.country === 'France') - Number(a.country === 'France') || a.rank - b.rank)
    .slice(0, max)
    .map(townOf);
}

interface Features<P> {
  features: Array<{ id?: string; geometry: { type: string; coordinates: unknown }; properties: P }>;
}

/** Cherche un lieu : ceux du jeu tout de suite, complétés par toutes les communes de France. */
export async function searchTowns(query: string, signal?: AbortSignal): Promise<Town[]> {
  const known = knownTowns(query, 4);
  const q = new URLSearchParams({ q: query.trim().replace(/^st(e?)[ .-]+/i, 'saint$1 ').slice(0, 60), index: 'poi', category: 'commune', autocomplete: '1', limit: '6' });
  const found = await json<Features<{ toponym?: string; depcode?: string[]; score?: number }>>(`${IGN}/geocodage/search?${q}`, signal);
  const communes = found.features
    .filter((f) => f.properties.toponym && (f.properties.score ?? 0) > 0.6)
    .map((f): Town => {
      const [lon, lat] = f.geometry.coordinates as [number, number];
      return { name: apostrophe(f.properties.toponym!), detail: DEPARTMENTS[f.properties.depcode?.[0] ?? ''] ?? 'France', lat, lon, abroad: false };
    });
  // (Paris est déjà dans la liste du jeu : une seule fois suffit)
  return [...known, ...communes.filter((c) => !known.some((k) => !k.abroad && plain(k.name) === plain(c.name) && kmBetween(k, c) < 25))].slice(0, 7);
}

// ------------------------------------------------------------------ Nom du lieu ----
/** La commune où tombe un point de France ; rien si ce n'est pas en France. */
export async function communeAt(at: Geo, signal?: AbortSignal): Promise<{ name: string; area: string } | null> {
  const rows = await json<Array<{ nom: string; departement?: { nom: string }; region?: { nom: string } }>>(
    `https://geo.api.gouv.fr/communes?lat=${at.lat.toFixed(4)}&lon=${at.lon.toFixed(4)}&fields=nom,departement,region`,
    signal,
  );
  const c = rows[0];
  if (!c) return null;
  const area = [...new Set([c.departement?.nom, c.region?.nom])].filter((a) => a && a !== c.nom).join(', ');
  return { name: apostrophe(c.nom), area: apostrophe(area) };
}

/** « de Bernay », « d’Amiens », « du Havre ». */
export const ofPlace = (n: string) => (/^[AEIOUYÉÈÊÂÎÔ]/i.test(n) ? `d’${n}` : n.startsWith('Le ') ? `du ${n.slice(3)}` : n.startsWith('Les ') ? `des ${n.slice(4)}` : `de ${n}`);

/** Sans service en ligne (ou hors de France) : la grande ville la plus proche, et à quelle distance. */
export function nearestTown(at: Geo): { name: string; area: string } {
  let best = SPOTS[0];
  let d = Infinity;
  for (const s of SPOTS) {
    if (s.region) continue;
    const k = kmBetween(at, s);
    if (k < d) {
      d = k;
      best = s;
    }
  }
  const km = d < 60 ? 0 : d < 200 ? Math.round(d / 10) * 10 : Math.round(d / 50) * 50;
  return { name: km ? `À ${km} km ${ofPlace(best.name)}` : `Près ${ofPlace(best.name)}`, area: best.country };
}

/** « Valailles (Eure, Normandie) ». */
export const placeText = (p: Pick<FarmPlace, 'name' | 'area'>) => (p.area ? `${p.name} (${p.area})` : p.name);

// ------------------------------------------------------------------- Les champs ----
type Pt = [number, number];
/** Un champ en mètres, autour du lieu cherché. */
export interface Plot {
  id: string;
  rings: Pt[][];
  hectares: number;
  meadow: boolean;
  box: [number, number, number, number];
}

const KY = 111_132;
const kx = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

/** Distance (en mètres) d'un point au bord du champ : positive dedans, négative dehors. */
export function clearance(rings: Pt[][], x: number, y: number): number {
  let inside = false;
  let d = Infinity;
  for (const r of rings)
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, ay] = r[i];
      const [bx, by] = r[j];
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
      const dx = bx - ax;
      const dy = by - ay;
      const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0;
      d = Math.min(d, (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2);
    }
  return (inside ? 1 : -1) * Math.sqrt(d);
}

/** Le plus grand rond libre dans un champ : son centre et son rayon (une grille, resserrée autour du meilleur point). */
export function openSpot(p: Pick<Plot, 'rings' | 'box'>): { x: number; y: number; room: number } {
  const [x0, y0, x1, y1] = p.box;
  let best = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, room: -Infinity };
  let [w, h] = [x1 - x0, y1 - y0];
  for (let pass = 0; pass < 4; pass++) {
    const { x: cx, y: cy } = best;
    const n = pass ? 6 : 12;
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n; j++) {
        const x = cx + (i / n - 0.5) * w;
        const y = cy + (j / n - 0.5) * h;
        const room = clearance(p.rings, x, y);
        if (room > best.room) best = { x, y, room };
      }
    w /= 5;
    h /= 5;
  }
  return best;
}

/** Part du paysage alentour (150 et 300 m) qui est aussi en champs : ni bois, ni maisons, ni route large. */
export function openness(plots: Plot[], x: number, y: number): number {
  let hit = 0;
  for (let i = 0; i < 32; i++) {
    const r = i % 2 ? 300 : 150;
    const a = (i / 32) * Math.PI * 2;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (plots.some((p) => px > p.box[0] && px < p.box[2] && py > p.box[1] && py < p.box[3] && clearance(p.rings, px, py) > 0)) hit++;
  }
  return hit / 32;
}

/** Il faut au moins ce rayon libre (mètres) pour y mettre une ferme et ses prés. */
export const MIN_ROOM = 55;
export interface Ranked {
  plot: Plot;
  /** Centre du plus grand rond libre, et son rayon (mètres). */
  x: number;
  y: number;
  room: number;
  /** Vraiment dégagé : de la place, et des champs presque tout autour. */
  open: boolean;
  score: number;
}

/**
 * Les champs où une ferme serait à l'aise, du meilleur au moins bon : de la place, un paysage ouvert tout
 * autour, et pas trop loin de l'endroit demandé (le centre du repère).
 */
export function rankPlots(plots: Plot[], reach: number): Ranked[] {
  return plots
    .map((plot) => ({ plot, ...openSpot(plot) }))
    .filter((f) => f.room >= MIN_ROOM)
    .map((f) => ({ ...f, score: Math.min(1, f.room / 150) + (f.plot.meadow ? 0.12 : 0) - 0.9 * Math.min(1.5, Math.hypot(f.x, f.y) / reach) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 260)
    .map((f) => {
      const air = openness(plots, f.x, f.y);
      return { ...f, open: air >= 0.55 && f.room >= 75, score: f.score + 1.1 * air };
    })
    .sort((a, b) => Number(b.open) - Number(a.open) || b.score - a.score);
}

/** Vergers, vignes, oliviers, noyers, landes et cultures diverses : pas de la place pour des poules. */
const NOT_OPEN = "'17','20','21','22','23','28'";
/** On cherche d'abord tout près, puis de plus en plus loin (kilomètres). */
const REACH = [2, 5, 10, 18, 28, 42];

/** Le registre des champs dans un carré autour d'un point, du meilleur au moins bon. */
async function survey(at: Geo, km: number, signal?: AbortSignal): Promise<Field[]> {
  const sx = kx(at.lat);
  const [dx, dy] = [(km * 1000) / sx, (km * 1000) / KY];
  const box = [at.lon - dx, at.lat - dy, at.lon + dx, at.lat + dy].map((v) => v.toFixed(5)).join(',');
  // (de loin, seulement les grands champs : la réponse reste légère)
  const least = km > 6 ? 6 : 2.5;
  const q = new URLSearchParams({
    service: 'WFS',
    version: '2.0.0',
    request: 'GetFeature',
    typeNames: 'RPG.LATEST:parcelles_graphiques',
    outputFormat: 'application/json',
    srsName: 'EPSG:4326',
    propertyName: 'geom,surf_parc,code_group',
    count: '500',
    cql_filter: `BBOX(geom,${box},'EPSG:4326') AND surf_parc BETWEEN ${least} AND 60 AND code_group NOT IN (${NOT_OPEN})`,
  });
  const res = await json<Features<{ surf_parc: number; code_group: string }>>(`${IGN}/wfs/ows?${q}`, signal, 12000);
  const plots = res.features.map((f, i): Plot => {
    const polys = (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][];
    const rings = polys.flat().map((r) => r.map(([lon, lat]): Pt => [(lon - at.lon) * sx, (lat - at.lat) * KY]));
    const xs = rings.flat().map((p) => p[0]);
    const ys = rings.flat().map((p) => p[1]);
    return { id: f.id ?? `${km}-${i}`, rings, hectares: f.properties.surf_parc, meadow: ['18', '19'].includes(f.properties.code_group), box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  return rankPlots(plots, km * 1000).map((f) => ({
    id: f.plot.id,
    lat: at.lat + f.y / KY,
    lon: at.lon + f.x / sx,
    room: f.room,
    hectares: f.plot.hectares,
    meadow: f.plot.meadow,
    open: f.open,
    rings: f.plot.rings.map((r) => r.map(([x, y]) => [at.lon + x / sx, at.lat + y / KY])),
  }));
}

/**
 * Les champs dégagés autour d'un point de France, du meilleur au moins bon ; vide s'il n'y en a pas à moins de
 * `maxKm`. En ville, on s'éloigne jusqu'à trouver un paysage vraiment ouvert, puis on regarde ses voisins.
 */
export async function fieldsNear(at: Geo, maxKm: number, signal?: AbortSignal): Promise<Field[]> {
  let spare: Field[] = [];
  for (const km of REACH) {
    if (km > maxKm) break;
    const list = await survey(at, km, signal);
    if (list.filter((f) => f.open).length >= (km === REACH[0] ? 3 : 1)) {
      if (km === REACH[0]) return list;
      const near = await survey(list[0], REACH[0], signal).catch(() => []);
      return [list[0], ...near.filter((f) => f.id !== list[0].id)];
    }
    if (!spare.length) spare = list;
  }
  return spare;
}

/** Le champ sous un point de la carte. */
export const fieldAt = (fields: Field[], at: Geo) => fields.find((f) => clearance(f.rings as Pt[][], at.lon, at.lat) > 0);

/** « Prairie dégagée de 8 hectares ». */
export const fieldText = (f: Pick<Field, 'meadow' | 'hectares' | 'open'>) => {
  const n = Math.max(1, Math.round(f.hectares));
  return `${f.meadow ? `Prairie${f.open ? ' dégagée' : ''}` : `Champ${f.open ? ' dégagé' : ''}`} de ${n} hectare${n > 1 ? 's' : ''}`;
};

// -------------------------------------------------------------- Ma position ----
/**
 * « Près de chez moi » : la position de l'appareil, si le joueur l'autorise, arrondie à quelques kilomètres
 * avant de servir à quoi que ce soit. La ferme ne tombe donc jamais devant chez lui.
 */
export function roughPosition(): Promise<Geo> {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('absent'));
    navigator.geolocation.getCurrentPosition(
      (p) => ok(blur(p.coords.latitude, p.coords.longitude)),
      (e) => no(new Error(e.code === 1 ? 'refus' : 'absent')),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 3_600_000 },
    );
  });
}
/** Une position au vingtième de degré (de 4 à 6 km). */
export const blur = (lat: number, lon: number): Geo => ({ lat: Math.round(lat * 20) / 20, lon: Math.round(lon * 20) / 20 });

/** L'endroit gardé dans la sauvegarde : au centième de degré (environ un kilomètre). */
export const farmPlace = (at: Geo, name: string, area: string): FarmPlace => ({ lat: Math.round(at.lat * 100) / 100, lon: Math.round(at.lon * 100) / 100, name: name.slice(0, 60), area: area.slice(0, 80) });
