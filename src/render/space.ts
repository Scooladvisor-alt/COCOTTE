// La vue, de la ferme jusqu'à l'espace : un seul geste de zoom. Près du sol, la vue isométrique du jeu ;
// en s'éloignant, la caméra se redresse à la verticale, le nord revient en haut, la campagne devient une
// région, puis la France, l'Europe, et enfin la Terre entière. Ici, seulement les calculs (voir planet.ts
// pour le dessin).

/** Zoom en dessous duquel on quitte la ferme : la planète prend le relais tout autour. */
export const FARM_ZOOM = 0.28;
/** Hauteur visible (en cases) au zoom 1. */
export const VIEW_UNITS = 22;
export const PLANET = {
  /** Rayon de la planète, en cases : petite, pour qu'il se passe quelque chose à chaque cran de zoom. */
  R: 30000,
  /** Où se trouve la ferme : au cœur de la France. */
  lat: 46.8,
  lon: 2.6,
  /** Le point du jeu posé exactement là. */
  x: 32,
  z: 8,
};

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const ease = (t: number) => t * t * (3 - 2 * t);
/** Où en est la hauteur de vue entre deux paliers (0 à 1), à l'échelle du zoom, en douceur. */
export const stage = (view: number, from: number, to: number) => ease(clamp(Math.log(view / from) / Math.log(to / from), 0, 1));

export const viewAt = (zoom: number) => VIEW_UNITS / zoom;

/** Zoom le plus éloigné : la Terre entière tient dans l'écran, avec un peu de ciel autour. */
export const minZoom = (aspect: number) => VIEW_UNITS / (PLANET.R * Math.max(2.72, 2.3 / Math.max(0.2, aspect)));

export interface Vec {
  x: number;
  y: number;
  z: number;
}
const add = (a: Vec, b: Vec, k: number): Vec => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;

/** Ce que voit la caméra : la verticale du point visé, ses axes, et sa place par rapport à la ferme. */
export interface SpaceView {
  /** Hauteur visible, en cases. */
  view: number;
  /** Direction du point visé depuis le centre de la planète. */
  up0: Vec;
  /** Point visé, par rapport au point d'ancrage de la ferme. */
  at: Vec;
  right: Vec;
  up: Vec;
  /** Du sol vers la caméra. */
  dir: Vec;
}

const RAD = Math.PI / 180;
const SIN0 = Math.sin(PLANET.lat * RAD);
const COS0 = Math.cos(PLANET.lat * RAD);
/** Axes de la Terre dans le repère du jeu (x vers l'est, y vers le ciel, z vers le sud). */
export const EARTH_AXES = { pole: { x: 0, y: SIN0, z: -COS0 }, noon: { x: 0, y: COS0, z: SIN0 }, east: { x: 1, y: 0, z: 0 } };

/** Direction d'un point de la Terre, d'après son écart de longitude avec la ferme et sa latitude (radians). */
export function direction(dLon: number, lat: number): Vec {
  const c = Math.cos(lat);
  return add(add({ x: Math.sin(dLon) * c, y: 0, z: 0 }, EARTH_AXES.noon, Math.cos(dLon) * c), EARTH_AXES.pole, Math.sin(lat));
}

/** Inclinaison de la vue au-dessus de l'horizon, et son orientation (radians). */
export const tiltAt = (view: number) => (40 + 50 * stage(view, 130, 1900)) * RAD;
export const turnAt = (view: number) => 45 * (1 - stage(view, 260, 11000)) * RAD;

/** La vue pour une hauteur donnée, un point visé près de la ferme et un écart sur le globe (radians). */
export function spaceView(view: number, x: number, z: number, dLon: number, dLat: number): SpaceView {
  const lon = (x - PLANET.x) / (PLANET.R * COS0) + dLon;
  const lat = PLANET.lat * RAD - (z - PLANET.z) / PLANET.R + dLat;
  const n = direction(lon, lat);
  // est et nord, à l'endroit visé
  const east: Vec = { x: Math.cos(lon), y: -Math.sin(lon) * EARTH_AXES.noon.y, z: -Math.sin(lon) * EARTH_AXES.noon.z };
  const north: Vec = { x: n.y * east.z - n.z * east.y, y: n.z * east.x - n.x * east.z, z: n.x * east.y - n.y * east.x };
  const e = tiltAt(view);
  const a = turnAt(view);
  const flat = add({ x: east.x * Math.sin(a), y: east.y * Math.sin(a), z: east.z * Math.sin(a) }, north, -Math.cos(a));
  const dir = add({ x: flat.x * Math.cos(e), y: flat.y * Math.cos(e), z: flat.z * Math.cos(e) }, n, Math.sin(e));
  const up = add({ x: -flat.x * Math.sin(e), y: -flat.y * Math.sin(e), z: -flat.z * Math.sin(e) }, n, Math.cos(e));
  const right = add({ x: east.x * Math.cos(a), y: east.y * Math.cos(a), z: east.z * Math.cos(a) }, north, Math.sin(a));
  return { view, up0: n, at: { x: n.x * PLANET.R, y: (n.y - 1) * PLANET.R, z: n.z * PLANET.R }, right, up, dir };
}

/**
 * Jusqu'où l'on peut s'écarter de la ferme (en radians) : pas du tout au ras du sol, sans la perdre de
 * vue à mi-hauteur, et partout sur le globe une fois dans l'espace. En redescendant, la vue revient donc
 * d'elle-même au-dessus de la ferme.
 */
export function roam(view: number) {
  const near = (0.3 * Math.max(0, view - VIEW_UNITS / FARM_ZOOM)) / PLANET.R;
  const k = stage(view, PLANET.R * 0.4, PLANET.R * 1.5);
  return k <= 0 ? near : Math.exp(Math.log(near) * (1 - k) + Math.log(Math.PI) * k);
}

/** L'écart sur le globe, ramené dans ce que permet la hauteur de vue. */
export function limitRoam(dLon: number, dLat: number, view: number): [number, number] {
  // (une fois dans l'espace, on peut faire autant de tours qu'on veut)
  let lon = dLon > Math.PI ? dLon - 2 * Math.PI : dLon < -Math.PI ? dLon + 2 * Math.PI : dLon;
  let lat = clamp(dLat, (-78 - PLANET.lat) * RAD, (82 - PLANET.lat) * RAD);
  const far = Math.hypot(lon * COS0, lat);
  const max = roam(view);
  if (max < Math.PI && far > max) {
    const k = max / far;
    lon *= k;
    lat *= k;
  }
  return [lon, lat];
}

/** Où se trouve le Soleil dans le ciel de la ferme, à une heure donnée (repère du jeu). */
export function sunAt(hour: number): Vec {
  const H = ((hour - 12) / 12) * Math.PI;
  const d = 14 * RAD;
  return add(add({ x: -Math.sin(H) * Math.cos(d), y: 0, z: 0 }, EARTH_AXES.noon, Math.cos(H) * Math.cos(d)), EARTH_AXES.pole, Math.sin(d));
}

/** Position à l'écran (en cases, depuis le centre de la vue) d'un point du jeu, et s'il est du bon côté du globe. */
export function onView(v: SpaceView, x: number, z: number) {
  const rel = { x: x - PLANET.x - v.at.x, y: -v.at.y, z: z - PLANET.z - v.at.z };
  return { x: dot(rel, v.right), y: dot(rel, v.up), seen: v.dir.y > 0.04 };
}
