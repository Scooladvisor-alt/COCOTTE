// Poulaillers et réserves à œufs, un modèle par niveau : cabane sur pilotis au toit de tôle, la
// même agrandie sous un toit à deux pans, poulailler isolé en clins de bois et tuiles, poulailler
// moderne en mélèze et bac acier rouge (panneaux solaires, ventilateurs), en grand puis en long ;
// garde-manger en planches, cellier à persiennes et son étagère, chambre froide, entrepôt
// réfrigéré à quai de chargement. Volumes simples fusionnés, détails en légère saillie
// (planches, colombages, tuiles…) visibles sous l'angle de la caméra (façade +z, côté +x).
import * as THREE from 'three';
import { C, GLOW, box, cone, cyl, finalizeExport, ico, merge, mesh, prism, sph, type V3 } from './geo';
import { nurseryPlan } from '../sim/nursery';

export type Parts = THREE.BufferGeometry[];

const TRIM = 0xf3eee4;
const TIMBER = 0x6d4a35;
const STONE = 0xbdb2a0;
const STONE_DARK = 0xa99d8a;
const IRON = 0x3a3f4a;
const GALVA = 0xc3cad0;
const GALVA_DARK = 0x9aa3ab;
const GERANIUMS = [0xd9534f, 0xe85d75, 0xf08a3a, 0xffffff];

const shade = (c: number, k: number) => new THREE.Color(c).multiplyScalar(k).getHex();
function rnd(i: number) {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Vitre qui s'allume le soir (matériau partagé GLOW). */
export function glassPane(w: number, h: number, p: V3, ry = 0, d = 0.03) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), GLOW);
  m.position.set(...p);
  m.rotation.y = ry;
  return m;
}

/** Volume extrudé le long de x à partir d'un profil (z, y) : murs à une pente, pignons… */
function extrudeX(profile: Array<[number, number]>, w: number, color: number, cx: number) {
  const sh = new THREE.Shape();
  profile.forEach(([z, y], i) => (i ? sh.lineTo(-z, y) : sh.moveTo(-z, y)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(Math.PI / 2);
  return finalizeExport(g, color, [cx, 0, 0]);
}

/** Bardage de planches verticales sur une façade tournée vers +z (les joints laissent voir le mur sombre). */
function boardsZ(parts: Parts, x0: number, x1: number, y0: number, y1: number | ((x: number) => number), z: number, a: number, b: number, step = 0.17) {
  const n = Math.max(1, Math.round((x1 - x0) / step));
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const x = x0 + w * (i + 0.5);
    const top = typeof y1 === 'function' ? y1(x) : y1;
    parts.push(box(w - 0.014, top - y0, 0.022, i % 3 === 1 ? b : a, [x, (y0 + top) / 2, z + 0.011]));
  }
}
/** Même chose sur un côté tourné vers +x. */
function boardsX(parts: Parts, z0: number, z1: number, y0: number, y1: number | ((z: number) => number), x: number, a: number, b: number, step = 0.17) {
  const n = Math.max(1, Math.round((z1 - z0) / step));
  const w = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const z = z0 + w * (i + 0.5);
    const top = typeof y1 === 'function' ? y1(z) : y1;
    parts.push(box(0.022, top - y0, w - 0.014, i % 3 === 1 ? b : a, [x + 0.011, (y0 + top) / 2, z]));
  }
}

/** Moellons du soubassement, sur la façade (+z) et le côté (+x). */
function stones(parts: Parts, x0: number, x1: number, z0: number, z1: number, h: number) {
  const rows = Math.max(1, Math.round(h / 0.1));
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    const y = rh * (r + 0.5);
    let k = r * 7;
    for (let x = x0 + (r % 2 ? 0.13 : 0); x < x1 - 0.06; x += 0.26) {
      const w = Math.min(0.22, x1 - x - 0.02);
      parts.push(box(w, rh - 0.022, 0.02, rnd(k++) < 0.5 ? STONE_DARK : 0xcabfac, [x + w / 2, y, z1 + 0.01]));
    }
    for (let z = z0 + (r % 2 ? 0.13 : 0); z < z1 - 0.06; z += 0.26) {
      const w = Math.min(0.22, z1 - z - 0.02);
      parts.push(box(0.02, rh - 0.022, w, rnd(k++) < 0.5 ? STONE_DARK : 0xcabfac, [x1 + 0.01, y, z + w / 2]));
    }
  }
}

/** Jardinière fleurie (géraniums) sous une fenêtre de façade. */
function flowerBox(parts: Parts, x: number, y: number, z: number, w: number, seed: number) {
  parts.push(box(w, 0.09, 0.12, C.woodDark, [x, y, z]));
  for (let i = 0; i < 6; i++) {
    const fx = x - w / 2 + 0.06 + (i * (w - 0.12)) / 5;
    parts.push(ico(0.055, 0, i % 2 ? 0x5f9a4a : 0x6ea84f, [fx, y + 0.07, z]));
    parts.push(ico(0.035, 0, GERANIUMS[(seed + i) % GERANIUMS.length], [fx + 0.01, y + 0.12, z + 0.02]));
  }
}

interface WinOpts {
  shutters?: number;
  flowers?: boolean;
  panes?: boolean;
}
/** Fenêtre de façade (+z) : vitre, cadre, croisillons, appui, volets et jardinière en option. */
function windowZ(parts: Parts, windows: THREE.Mesh[], x: number, y: number, z: number, w: number, h: number, frame: number, o: WinOpts = {}) {
  windows.push(glassPane(w, h, [x, y, z + 0.018]));
  const f = 0.045;
  parts.push(box(w + 2 * f, f, 0.04, frame, [x, y + h / 2 + f / 2, z + 0.02]));
  parts.push(box(w + 2 * f, f, 0.04, frame, [x, y - h / 2 - f / 2, z + 0.02]));
  parts.push(box(f, h, 0.04, frame, [x - w / 2 - f / 2, y, z + 0.02]));
  parts.push(box(f, h, 0.04, frame, [x + w / 2 + f / 2, y, z + 0.02]));
  if (o.panes !== false) {
    parts.push(box(0.022, h, 0.025, frame, [x, y, z + 0.036]));
    parts.push(box(w, 0.022, 0.025, frame, [x, y, z + 0.036]));
  }
  parts.push(box(w + 0.14, 0.035, 0.09, frame, [x, y - h / 2 - f - 0.012, z + 0.045]));
  if (o.shutters !== undefined) {
    const sw = w / 2 + 0.03;
    for (const s of [-1, 1]) {
      const sx = x + s * (w / 2 + f + sw / 2 + 0.012);
      parts.push(box(sw, h + 2 * f, 0.03, o.shutters, [sx, y, z + 0.015]));
      // barres et écharpe en Z
      for (const yy of [y + h * 0.32, y - h * 0.32]) parts.push(box(sw * 0.86, 0.03, 0.02, shade(o.shutters, 0.82), [sx, yy, z + 0.035]));
      parts.push(box(0.03, h * 0.72, 0.02, shade(o.shutters, 0.82), [sx, y, z + 0.035], [0, 0, s * Math.atan2(sw * 0.7, h * 0.64)]));
    }
  }
  if (o.flowers) flowerBox(parts, x, y - h / 2 - f - 0.075, z + 0.075, w + 0.16, Math.round(x * 10));
}
/** Fenêtre de côté (+x). */
function windowX(parts: Parts, windows: THREE.Mesh[], x: number, y: number, z: number, w: number, h: number, frame: number, panes = true) {
  windows.push(glassPane(w, h, [x + 0.018, y, z], Math.PI / 2));
  const f = 0.045;
  parts.push(box(0.04, f, w + 2 * f, frame, [x + 0.02, y + h / 2 + f / 2, z]));
  parts.push(box(0.04, f, w + 2 * f, frame, [x + 0.02, y - h / 2 - f / 2, z]));
  parts.push(box(0.04, h, f, frame, [x + 0.02, y, z - w / 2 - f / 2]));
  parts.push(box(0.04, h, f, frame, [x + 0.02, y, z + w / 2 + f / 2]));
  if (panes) {
    parts.push(box(0.025, h, 0.022, frame, [x + 0.036, y, z]));
    parts.push(box(0.025, 0.022, w, frame, [x + 0.036, y, z]));
  }
  parts.push(box(0.09, 0.035, w + 0.14, frame, [x + 0.045, y - h / 2 - f - 0.012, z]));
}

/** Ouverture de la trappe à poules : fond sombre et encadrement (la trappe elle-même est animée à part). */
function henDoor(parts: Parts, x: number, bottom: number, top: number, w: number, z: number, frame: number) {
  parts.push(box(w, top - bottom, 0.02, 0x3b2a20, [x, (bottom + top) / 2, z]));
  parts.push(box(0.05, top - bottom + 0.05, 0.035, frame, [x - w / 2 - 0.025, (bottom + top) / 2 + 0.025, z + 0.012]));
  parts.push(box(0.05, top - bottom + 0.05, 0.035, frame, [x + w / 2 + 0.025, (bottom + top) / 2 + 0.025, z + 0.012]));
  parts.push(box(w + 0.1, 0.05, 0.035, frame, [x, top + 0.025, z + 0.012]));
}

/** Rampe à tasseaux du seuil (hauteur sill, en zDoor) jusqu'au sol (zFoot). */
function ramp(parts: Parts, x: number, sill: number, zDoor: number, zFoot: number, w: number, color: number, cleat: number) {
  const run = zFoot - zDoor;
  const L = Math.hypot(run, sill);
  const a = Math.atan2(sill, run);
  parts.push(box(w, 0.03, L, color, [x, sill / 2 - 0.012, zDoor + run / 2], [a, 0, 0]));
  for (const t of [0.18, 0.38, 0.58, 0.78]) parts.push(box(w, 0.018, 0.025, cleat, [x, sill * (1 - t) + 0.008, zDoor + run * t], [a, 0, 0]));
  for (const s of [-1, 1]) parts.push(box(0.025, 0.05, L, cleat, [x + s * (w / 2 + 0.012), sill / 2 - 0.005, zDoor + run / 2], [a, 0, 0]));
}

/** Petite enseigne de bois peinte d'un œuf. */
function eggSign(parts: Parts, x: number, y: number, z: number, board: number) {
  parts.push(box(0.36, 0.13, 0.02, board, [x, y, z]));
  parts.push(sph(0.034, 7, 5, 0xf6efe2, [x - 0.06, y, z + 0.012], [1, 1.3, 0.35]));
  parts.push(sph(0.034, 7, 5, 0xd9a873, [x + 0.03, y, z + 0.012], [1, 1.3, 0.35]));
  parts.push(sph(0.034, 7, 5, 0xf6efe2, [x + 0.11, y, z + 0.012], [1, 1.3, 0.35]));
}

/** Lanterne murale (sa vitre s'allume le soir). */
function lantern(parts: Parts, windows: THREE.Mesh[], x: number, y: number, z: number) {
  parts.push(box(0.03, 0.03, 0.1, IRON, [x, y + 0.08, z + 0.05]));
  parts.push(box(0.11, 0.025, 0.11, IRON, [x, y + 0.07, z + 0.1]));
  parts.push(cone(0.07, 0.05, 4, IRON, [x, y + 0.1, z + 0.1], [0, Math.PI / 4, 0]));
  parts.push(box(0.1, 0.02, 0.1, IRON, [x, y - 0.06, z + 0.1]));
  const g = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.08), GLOW);
  g.position.set(x, y, z + 0.1);
  windows.push(g);
}

/** Girouette au coq sur le faîtage. */
function weathervane(parts: Parts, x: number, y: number, z: number, s = 1) {
  parts.push(cyl(0.012 * s, 0.014 * s, 0.46 * s, 5, IRON, [x, y + 0.23 * s, z]));
  parts.push(box(0.22 * s, 0.012, 0.012, IRON, [x, y + 0.2 * s, z]));
  parts.push(box(0.012, 0.012, 0.22 * s, IRON, [x, y + 0.2 * s, z]));
  parts.push(box(0.3 * s, 0.014, 0.014, IRON, [x, y + 0.36 * s, z]));
  parts.push(cone(0.035 * s, 0.07 * s, 4, IRON, [x + 0.17 * s, y + 0.36 * s, z], [0, 0, -Math.PI / 2]));
  parts.push(box(0.06 * s, 0.07 * s, 0.012, IRON, [x - 0.15 * s, y + 0.36 * s, z]));
  // le coq, de profil face à la caméra
  parts.push(sph(0.065 * s, 7, 5, IRON, [x - 0.02 * s, y + 0.47 * s, z], [1.25, 0.85, 0.22]));
  parts.push(sph(0.032 * s, 6, 5, IRON, [x + 0.06 * s, y + 0.54 * s, z], [1, 1, 0.35]));
  parts.push(box(0.05 * s, 0.1 * s, 0.012, IRON, [x - 0.1 * s, y + 0.52 * s, z], [0, 0, 0.55]));
  parts.push(box(0.04 * s, 0.03 * s, 0.012, IRON, [x + 0.07 * s, y + 0.58 * s, z]));
  parts.push(cone(0.012 * s, 0.035 * s, 3, IRON, [x + 0.1 * s, y + 0.54 * s, z], [0, 0, -Math.PI / 2]));
}

interface RoofOpts {
  cx: number;
  cz: number;
  /** Hauteur de l'égout (haut des murs). */
  y: number;
  /** Longueur (x) et profondeur (z) des murs, hauteur du faîtage au-dessus de l'égout. */
  w: number;
  d: number;
  h: number;
  /** Débord en bas de pente et sur les pignons. */
  over?: number;
  side?: number;
  a: number;
  b: number;
  /** Rangées (tuiles plates, bardeaux, ardoises) ou nervures (tuiles canal, bac acier). */
  style?: 'rows' | 'ribs';
  n?: number;
  ridge: number;
  rive?: number;
  /** Couleur du pignon (triangle sous le toit) ; absent : pas de pignon. */
  gable?: number;
}
interface Roof {
  slope: number;
  len: number;
  /** Point du pan (côté ±z) à la distance s du faîtage, soulevé de lift au-dessus du pan : [y, z]. */
  at(side: 1 | -1, s: number, lift: number): [number, number];
  ridgeY: number;
}
/** Toit à deux pans : faîtage le long de x, pans vers ±z, couverture en rangées ou nervures. */
function gableRoof(parts: Parts, o: RoofOpts): Roof {
  const over = o.over ?? 0.14;
  const ox = o.side ?? over;
  const half = o.d / 2;
  const slope = Math.atan2(o.h, half);
  const len = Math.hypot(o.h, half) + over / Math.cos(slope);
  const W = o.w + 2 * ox;
  const t = 0.05;
  const at = (side: 1 | -1, s: number, lift: number): [number, number] => [o.y + o.h - Math.sin(slope) * s + Math.cos(slope) * lift, o.cz + side * (Math.cos(slope) * s + Math.sin(slope) * lift)];
  if (o.gable !== undefined) parts.push(prism(o.w, o.h, o.d, o.gable, [o.cx, o.y, o.cz]));
  for (const side of [1, -1] as const) {
    const r: V3 = [side * slope, 0, 0];
    const [y0, z0] = at(side, len / 2, t / 2);
    parts.push(box(W, t, len, o.a, [o.cx, y0, z0], r));
    if (o.style === 'ribs') {
      const n = Math.max(2, Math.round(W / 0.19));
      const [y, z] = at(side, len / 2, t + 0.014);
      for (let i = 0; i <= n; i++) parts.push(box(0.05, 0.03, len, o.b, [o.cx - W / 2 + 0.03 + (i * (W - 0.06)) / n, y, z], r));
    } else {
      const n = o.n ?? 6;
      for (let k = 0; k < n; k++) {
        const s = ((k + 0.5) / n) * len;
        const [y, z] = at(side, s, t + 0.012);
        parts.push(box(W + 0.01, 0.024, len / n + 0.01, k % 2 ? o.b : o.a, [o.cx, y, z], r));
        // nez de la rangée : une ombre nette entre deux rangs
        const [ly, lz] = at(side, ((k + 1) / n) * len - 0.012, t + 0.028);
        parts.push(box(W + 0.012, 0.03, 0.024, shade(o.b, 0.82), [o.cx, ly, lz], r));
      }
    }
    if (o.rive !== undefined)
      for (const ex of [-1, 1]) {
        // assez haute pour couvrir le bout des rangées (leur nez ne dépasse jamais au-dessus)
        const [y, z] = at(side, len / 2, t / 2 + 0.01);
        parts.push(box(0.045, 0.13, len + 0.02, o.rive, [o.cx + ex * (W / 2 + 0.02), y, z], r));
      }
  }
  const ridgeY = o.y + o.h + t / Math.cos(slope);
  parts.push(box(W + 0.04, 0.075, 0.14, o.ridge, [o.cx, ridgeY + 0.012, o.cz]));
  return { slope, len, at, ridgeY: ridgeY + 0.05 };
}

// ============================================================ POULAILLERS ====
// Repères communs : bâtiment de 3 × 2, façade et trappe vers +z, trappe centrée en x = 1,5 ; la
// profondeur du mur de façade, la hauteur du seuil et le pied de la rampe suivent COOP_DOORS
// (farmRenderer.ts) pour que les poules gravissent la rampe et passent la trappe.
// Une seule famille, qui grandit pas à pas : du bois et un toit rouge à tous les niveaux (tôle
// ondulée, puis tuiles, puis bac acier rouge tuile), chaque modèle reprend le précédent en plus
// grand et mieux équipé.

/** Bardage moderne des niveaux 4 à 6 : mélèze à lames verticales, finitions anthracite, toit rouge tuile. */
const LARCH = 0xbf9f78;
const LARCH2 = 0xad8d68;
const LARCH_CORE = 0x4e4239;
const ANTHRACITE = 0x41464e;
const STEEL_ROOF = 0xa9533c;
const STEEL_RIB = 0xb8634a;
const STEEL_RIDGE = 0x7d3c2d;

/** Pignon (côté +x) bardé de planches verticales qui suivent les deux pentes, sous le toit. */
function gableBoardsX(parts: Parts, zb: number, zf: number, y1: number, H: number, x: number, a: number, b: number, step: number) {
  const cz = (zb + zf) / 2;
  const half = (zf - zb) / 2;
  boardsX(parts, zb, zf, y1, (z) => Math.max(y1 + 0.012, y1 + H * (1 - (Math.abs(z - cz) + step / 2) / half) - 0.02), x, a, b, step);
}

/** Clins horizontaux sur une façade tournée vers +z : rangées de planches, chacune avec son nez d'ombre. */
function lapZ(parts: Parts, x0: number, x1: number, y0: number, y1: number, z: number, a: number, b: number, step = 0.095) {
  const n = Math.max(1, Math.round((y1 - y0) / step));
  const h = (y1 - y0) / n;
  const cx = (x0 + x1) / 2;
  for (let r = 0; r < n; r++) {
    const y = y0 + r * h;
    parts.push(box(x1 - x0, h - 0.01, 0.022, r % 3 === 1 ? b : a, [cx, y + h / 2 + 0.003, z + 0.011]));
    parts.push(box(x1 - x0, 0.014, 0.03, shade(a, 0.78), [cx, y + 0.009, z + 0.015]));
  }
}
/**
 * Même chose sur un côté tourné vers +x. width(y), si donné, est la demi-largeur de la rangée autour
 * du milieu (pignon triangulaire) : la rangée s'arrête là où le toit commence.
 */
function lapX(parts: Parts, z0: number, z1: number, y0: number, y1: number, x: number, a: number, b: number, step = 0.095, width?: (y: number) => number) {
  const n = Math.max(1, Math.round((y1 - y0) / step));
  const h = (y1 - y0) / n;
  const cz = (z0 + z1) / 2;
  for (let r = 0; r < n; r++) {
    const y = y0 + r * h;
    const hw = width ? Math.min((z1 - z0) / 2, width(y + h)) : (z1 - z0) / 2;
    if (hw < 0.03) break;
    parts.push(box(0.022, h - 0.01, 2 * hw, r % 3 === 1 ? b : a, [x + 0.011, y + h / 2 + 0.003, cz]));
    parts.push(box(0.03, 0.014, 2 * hw, shade(a, 0.78), [x + 0.015, y + 0.009, cz]));
  }
}

/** Corps des poulaillers modernes : longrine de béton, bardage de mélèze, angles et bandeau anthracite (H : hauteur du pignon). */
function larchBody(parts: Parts, x0: number, x1: number, zb: number, zf: number, y0: number, y1: number, H: number) {
  const cx = (x0 + x1) / 2;
  const cz = (zb + zf) / 2;
  parts.push(box(x1 - x0 + 0.08, y0, zf - zb + 0.08, 0x9aa0a6, [cx, y0 / 2, cz]));
  parts.push(box(x1 - x0, y1 - y0, zf - zb, LARCH_CORE, [cx, (y0 + y1) / 2, cz]));
  boardsZ(parts, x0, x1, y0, y1, zf, LARCH, LARCH2, 0.12);
  boardsX(parts, zb, zf, y0, y1, x1, LARCH, LARCH2, 0.12);
  // l'arrière et l'autre pignon : le même bardage (on les voit dès qu'on tourne le bâtiment)
  const back: Parts = [];
  const [hx, hz] = [(x1 - x0) / 2, (zf - zb) / 2];
  boardsZ(back, -hx, hx, y0, y1, hz, LARCH, LARCH2, 0.12);
  boardsX(back, -hz, hz, y0, y1, hx, LARCH, LARCH2, 0.12);
  gableBoardsX(back, -hz, hz, y1, H, hx, LARCH, LARCH2, 0.12);
  back.push(box(2 * hx + 0.06, 0.07, 0.035, ANTHRACITE, [0, y1 - 0.035, hz + 0.035]));
  back.push(box(0.035, 0.07, 2 * hz + 0.06, ANTHRACITE, [hx + 0.035, y1 - 0.035, 0]));
  place(parts, back, cx, 0, cz, Math.PI);
  for (const [x, z] of [
    [x0 - 0.02, zf + 0.02],
    [x1 + 0.02, zf + 0.02],
    [x1 + 0.02, zb - 0.02],
    [x0 - 0.02, zb - 0.02],
  ])
    parts.push(box(0.06, y1 - y0, 0.06, ANTHRACITE, [x, (y0 + y1) / 2, z]));
  parts.push(box(x1 - x0 + 0.06, 0.07, 0.035, ANTHRACITE, [cx, y1 - 0.035, zf + 0.035]));
  parts.push(box(0.035, 0.07, zf - zb + 0.06, ANTHRACITE, [x1 + 0.035, y1 - 0.035, cz]));
}

/** Bandeau vitré horizontal sur la façade (+z), de a à b, cadre anthracite en n travées. */
function glassBandZ(parts: Parts, windows: THREE.Mesh[], a: number, b: number, y: number, zf: number, n: number) {
  const m = (a + b) / 2;
  windows.push(glassPane(b - a, 0.2, [m, y, zf + 0.03]));
  for (const dy of [-0.12, 0.12]) parts.push(box(b - a + 0.06, 0.04, 0.04, ANTHRACITE, [m, y + dy, zf + 0.04]));
  for (let k = 0; k <= n; k++) parts.push(box(0.03, 0.24, 0.035, ANTHRACITE, [a + (k * (b - a)) / n, y, zf + 0.045]));
}
/** Même chose sur le côté (+x), de z = a à b. */
function glassBandX(parts: Parts, windows: THREE.Mesh[], a: number, b: number, y: number, x1: number, n: number) {
  const m = (a + b) / 2;
  windows.push(glassPane(b - a, 0.2, [x1 + 0.03, y, m], Math.PI / 2));
  for (const dy of [-0.12, 0.12]) parts.push(box(0.04, 0.04, b - a + 0.06, ANTHRACITE, [x1 + 0.04, y + dy, m]));
  for (let k = 0; k <= n; k++) parts.push(box(0.035, 0.24, 0.03, ANTHRACITE, [x1 + 0.045, y, a + (k * (b - a)) / n]));
}

/** Ventilateur d'extraction sur le côté (+x). */
function fanX(parts: Parts, x1: number, y: number, z: number) {
  parts.push(cyl(0.2, 0.2, 0.07, 16, ANTHRACITE, [x1 + 0.05, y, z], [0, 0, Math.PI / 2]));
  parts.push(cyl(0.165, 0.165, 0.02, 16, 0x2a2f3a, [x1 + 0.085, y, z], [0, 0, Math.PI / 2]));
  for (const a of [0, Math.PI / 4, Math.PI / 2, -Math.PI / 4]) parts.push(box(0.012, 0.33, 0.018, 0xb7c0c7, [x1 + 0.097, y, z], [a, 0, 0]));
  parts.push(cyl(0.045, 0.045, 0.03, 10, 0xb7c0c7, [x1 + 0.103, y, z], [0, 0, Math.PI / 2]));
}

/** Panneau solaire posé sur le pan avant, à la fraction t de la longueur du pan. */
function solarPanel(parts: Parts, roof: Roof, px: number, t: number, w: number, d: number) {
  const r: V3 = [roof.slope, 0, 0];
  const [y, z] = roof.at(1, roof.len * t, 0.1);
  parts.push(box(w + 0.06, 0.03, d + 0.06, 0xc9ced4, [px, y - 0.012, z], r));
  parts.push(box(w, 0.03, d, 0x22407a, [px, y, z], r));
  const [gy, gz] = roof.at(1, roof.len * t, 0.117);
  for (const dx of [-w / 4, 0, w / 4]) parts.push(box(0.012, 0.01, d, 0x4a6fb5, [px + dx, gy, gz], r));
  for (const ds of [-d / 4, 0, d / 4]) {
    const [ly, lz] = roof.at(1, roof.len * t + ds, 0.117);
    parts.push(box(w, 0.01, 0.012, 0x4a6fb5, [px, ly, lz], r));
  }
}

/** Cheminée d'extraction sur le faîtage, avec son chapeau. */
function chimney(parts: Parts, px: number, ridgeY: number, cz: number, r: number, h: number) {
  parts.push(cyl(r, r, h, 14, 0xb7c0c7, [px, ridgeY + h / 2 - 0.03, cz]));
  parts.push(cyl(r * 1.55, r * 1.55, 0.035, 14, ANTHRACITE, [px, ridgeY + h - 0.02, cz]));
  parts.push(cone(r * 1.62, r * 0.82, 14, ANTHRACITE, [px, ridgeY + h + 0.04, cz]));
}

/** Gouttière anthracite au bas du pan avant et sa descente au coin. */
function gutter(parts: Parts, roof: Roof, x0: number, x1: number, zf: number) {
  const [ey, ez] = roof.at(1, roof.len, 0);
  parts.push(box(x1 - x0 + 0.2, 0.06, 0.08, ANTHRACITE, [(x0 + x1) / 2, ey - 0.045, ez - 0.02]));
  parts.push(cyl(0.025, 0.025, ey - 0.1, 8, ANTHRACITE, [x1 + 0.06, (ey + 0.05) / 2, zf + 0.07]));
  parts.push(box(0.05, 0.04, Math.max(0.02, ez - zf - 0.05), ANTHRACITE, [x1 + 0.06, ey - 0.06, (ez + zf) / 2 + 0.03]));
}

/** Niveau 1 — cabane sur pilotis, planches et toit de tôle ondulée à une pente. */
export function coopCabin(parts: Parts, windows: THREE.Mesh[]) {
  const RED = 0xb8553e;
  // paille sous la cabane
  parts.push(box(1.7, 0.012, 1.02, 0xe6cd86, [1.5, 0.056, 0.98]));
  for (let i = 0; i < 10; i++) parts.push(box(0.16, 0.012, 0.02, 0xd4b462, [0.8 + rnd(i) * 1.4, 0.065, 0.55 + rnd(i + 20) * 0.85], [0, rnd(i + 40) * 3, 0]));
  // pilotis et écharpes
  for (const x of [0.72, 2.28]) for (const z of [0.5, 1.46]) parts.push(box(0.08, 0.34, 0.08, TIMBER, [x, 0.17, z]));
  parts.push(box(0.045, 0.44, 0.035, TIMBER, [0.95, 0.16, 1.48], [0, 0, 1.0]));
  parts.push(box(0.045, 0.44, 0.035, TIMBER, [2.05, 0.16, 1.48], [0, 0, -1.0]));
  parts.push(box(0.035, 0.44, 0.045, TIMBER, [2.3, 0.16, 0.98], [-1.05, 0, 0]));
  parts.push(box(1.82, 0.06, 1.16, C.woodDark, [1.5, 0.3, 0.98]));
  // caisse : façade plus haute que l'arrière, sous un toit à une pente
  const yb = 0.33;
  const zb = 0.45;
  const zf = 1.51;
  const yF = 1.12;
  const yB = 0.98;
  const top = (z: number) => yB + ((z - zb) / (zf - zb)) * (yF - yB);
  parts.push(extrudeX([[zb, yb], [zf, yb], [zf, yF], [zb, yB]], 1.7, 0x8a5d36, 1.5));
  boardsZ(parts, 0.65, 2.35, yb, yF, zf, C.wood, 0xc98f52, 0.17);
  boardsX(parts, zb, zf, yb, top, 2.35, C.wood, 0xc98f52, 0.17);
  for (const x of [0.67, 2.33]) parts.push(box(0.06, yF - yb, 0.05, C.woodDark, [x, (yb + yF) / 2, zf + 0.03]));
  parts.push(box(0.05, top(zb + 0.03) - yb, 0.06, C.woodDark, [2.37, (yb + top(zb + 0.03)) / 2, zb + 0.03]));
  // toit de tôle ondulée
  const k = (yF - yB) / (zf - zb);
  const a = Math.atan(k);
  const z0 = zb - 0.2;
  const z1 = zf + 0.22;
  const zc = (z0 + z1) / 2;
  const L = (z1 - z0) / Math.cos(a);
  const yc = top(zc) + 0.035;
  parts.push(box(2.02, 0.035, L, RED, [1.5, yc, zc], [-a, 0, 0]));
  for (let x = 0.56; x <= 2.46; x += 0.12) parts.push(box(0.04, 0.03, L, x % 0.24 < 0.12 ? 0xa3482f : 0xc0604a, [x, yc + 0.028, zc], [-a, 0, 0]));
  parts.push(box(1.8, 0.07, 0.035, C.woodDark, [1.5, yF - 0.02, zf + 0.05]));
  // trappe, fenêtre, enseigne
  henDoor(parts, 1.5, 0.31, 0.75, 0.32, zf + 0.03, C.woodDark);
  windowZ(parts, windows, 2.02, 0.8, zf + 0.022, 0.26, 0.22, C.woodLight);
  eggSign(parts, 1.08, 0.86, zf + 0.035, C.woodLight);
  // pondoir accroché sur le côté, couvercle de tôle
  parts.push(box(0.3, 0.34, 0.62, C.wood, [2.52, 0.6, 0.98]));
  boardsX(parts, 0.67, 1.29, 0.43, 0.77, 2.67, C.woodLight, C.wood, 0.155);
  parts.push(box(0.42, 0.035, 0.72, RED, [2.55, 0.82, 0.98], [0, 0, -0.38]));
  for (const z of [0.78, 1.18]) parts.push(box(0.05, 0.03, 0.08, 0x5b5f66, [2.38, 0.8, z]));
  ramp(parts, 1.5, 0.32, 1.56, 2.09, 0.3, C.plank, C.woodDark);
}

/**
 * Niveau 2 — la cabane qui a grandi : mêmes planches brutes, même tôle ondulée rouge et mêmes
 * pilotis que le niveau 1, mais plus longue, sous un vrai toit à deux pans, avec deux fenêtres et un
 * pondoir plus grand accroché sur le côté.
 */
export function coopWood(parts: Parts, windows: THREE.Mesh[]) {
  const x0 = 0.42;
  const x1 = 2.58;
  const zb = 0.38;
  const zf = 1.58;
  const yb = 0.28;
  const y1 = 1.02;
  const cz = (zb + zf) / 2;
  // paille sous la cabane
  parts.push(box(2.3, 0.012, 1.34, 0xe6cd86, [1.5, 0.056, cz]));
  for (let i = 0; i < 14; i++) parts.push(box(0.16, 0.012, 0.02, 0xd4b462, [0.6 + rnd(i) * 1.8, 0.065, 0.45 + rnd(i + 20) * 1.05], [0, rnd(i + 40) * 3, 0]));
  // pilotis et écharpes (comme la cabane)
  for (const x of [x0 + 0.08, 1.5, x1 - 0.08]) for (const z of [zb + 0.07, zf - 0.07]) parts.push(box(0.09, yb, 0.09, TIMBER, [x, yb / 2, z]));
  parts.push(box(0.045, 0.4, 0.035, TIMBER, [x0 + 0.3, 0.14, zf - 0.05], [0, 0, 1.05]));
  parts.push(box(0.045, 0.4, 0.035, TIMBER, [x1 - 0.3, 0.14, zf - 0.05], [0, 0, -1.05]));
  parts.push(box(0.035, 0.4, 0.045, TIMBER, [x1 - 0.06, 0.14, cz], [-1.05, 0, 0]));
  parts.push(box(x1 - x0 + 0.1, 0.06, zf - zb + 0.1, C.woodDark, [1.5, yb - 0.03, cz]));
  // caisse en planches brutes
  parts.push(box(x1 - x0, y1 - yb, zf - zb, 0x8a5d36, [1.5, (yb + y1) / 2, cz]));
  boardsZ(parts, x0, x1, yb, y1, zf, C.wood, 0xc98f52, 0.17);
  boardsX(parts, zb, zf, yb, y1, x1, C.wood, 0xc98f52, 0.17);
  for (const [x, z] of [
    [x0 + 0.01, zf + 0.03],
    [x1 + 0.03, zf + 0.03],
    [x1 + 0.03, zb + 0.02],
  ])
    parts.push(box(0.065, y1 - yb, 0.065, C.woodDark, [x, (yb + y1) / 2, z]));
  parts.push(box(x1 - x0 + 0.06, 0.07, 0.035, C.woodDark, [1.5, y1 - 0.03, zf + 0.045]));
  // toit à deux pans en tôle ondulée rouge, pignon bardé
  const H = 0.44;
  gableRoof(parts, { cx: 1.5, cz, y: y1, w: x1 - x0, d: zf - zb, h: H, over: 0.16, side: 0.12, a: 0xb8553e, b: 0xa3482f, style: 'ribs', ridge: 0x9a4430, rive: C.woodDark, gable: 0x8a5d36 });
  gableBoardsX(parts, zb, zf, y1, H, x1, C.wood, 0xc98f52, 0.17);
  // aération du pignon
  parts.push(box(0.03, 0.12, 0.22, 0x3b2a20, [x1 + 0.03, y1 + 0.17, cz]));
  for (let i = 0; i < 3; i++) parts.push(box(0.045, 0.016, 0.2, C.woodDark, [x1 + 0.05, y1 + 0.13 + i * 0.04, cz], [0, 0, -0.6]));
  parts.push(box(0.035, 0.035, 0.28, C.woodDark, [x1 + 0.04, y1 + 0.245, cz]));
  // trappe, deux petites fenêtres
  henDoor(parts, 1.5, yb, 0.74, 0.32, zf + 0.03, C.woodDark);
  windowZ(parts, windows, 0.86, 0.72, zf + 0.022, 0.26, 0.22, C.woodLight);
  windowZ(parts, windows, 2.14, 0.72, zf + 0.022, 0.26, 0.22, C.woodLight);
  // pondoir accroché sur le côté, couvercle de tôle, équerres
  parts.push(box(0.32, 0.34, 0.72, C.wood, [x1 + 0.16, 0.6, cz]));
  boardsX(parts, cz - 0.36, cz + 0.36, 0.44, 0.76, x1 + 0.32, C.woodLight, C.wood, 0.155);
  parts.push(box(0.46, 0.035, 0.82, 0xb8553e, [x1 + 0.19, 0.87, cz], [0, 0, -0.38]));
  for (const z of [cz - 0.22, cz + 0.22]) {
    parts.push(box(0.05, 0.03, 0.08, 0x5b5f66, [x1 + 0.04, 0.86, z]));
    parts.push(box(0.035, 0.24, 0.035, C.woodDark, [x1 + 0.13, 0.36, z], [0, 0, 0.75]));
  }
  ramp(parts, 1.5, yb, zf + 0.05, 2.1, 0.32, C.plank, C.woodDark);
}

/**
 * Niveau 3 — le même poulailler de bois, en mieux bâti : murs doublés en clins de chêne miel sur un
 * soubassement de pierre, angles blancs, toit de tuiles rouges (la tôle devient tuile), fenêtres à
 * petits carreaux et jardinières, lanterne, girouette, pondoir en appentis.
 */
export function coopInsulated(parts: Parts, windows: THREE.Mesh[]) {
  const x0 = 0.34;
  const x1 = 2.66;
  const zb = 0.28;
  const zf = 1.64;
  const y0 = 0.18;
  const y1 = 1.14;
  const cz = (zb + zf) / 2;
  const A = 0xc8904f;
  const B = 0xb98243;
  const CORE = 0x6b4a30;
  parts.push(box(x1 - x0 + 0.06, y0, zf - zb + 0.06, STONE, [1.5, y0 / 2, cz]));
  stones(parts, x0 - 0.03, x1 + 0.03, zb - 0.03, zf + 0.03, y0);
  parts.push(box(x1 - x0, y1 - y0, zf - zb, CORE, [1.5, (y0 + y1) / 2, cz]));
  lapZ(parts, x0, x1, y0, y1, zf, A, B);
  lapX(parts, zb, zf, y0, y1, x1, A, B);
  for (const [x, z] of [
    [x0, zf + 0.02],
    [x1 + 0.02, zf + 0.02],
    [x1 + 0.02, zb],
  ])
    parts.push(box(0.075, y1 - y0, 0.075, TRIM, [x, (y0 + y1) / 2, z]));
  parts.push(box(x1 - x0 + 0.08, 0.06, 0.04, TRIM, [1.5, y1 - 0.03, zf + 0.04]));
  parts.push(box(0.04, 0.06, zf - zb + 0.08, TRIM, [x1 + 0.04, y1 - 0.03, cz]));
  // toit de tuiles, pignon en clins, abat-vent, girouette
  const H = 0.58;
  const roof = gableRoof(parts, { cx: 1.5, cz, y: y1, w: x1 - x0, d: zf - zb, h: H, over: 0.17, side: 0.14, a: 0xb8603f, b: 0xa9553a, n: 7, ridge: 0x8c4a33, rive: TRIM, gable: CORE });
  const half = (zf - zb) / 2;
  lapX(parts, zb, zf, y1, y1 + H, x1, A, B, 0.095, (y) => half * (1 - (y - y1) / H) - 0.07);
  parts.push(box(0.03, 0.22, 0.32, TRIM, [x1 + 0.03, y1 + 0.25, cz]));
  parts.push(box(0.012, 0.18, 0.27, 0x3b2a20, [x1 + 0.05, y1 + 0.25, cz]));
  for (let i = 0; i < 4; i++) parts.push(box(0.05, 0.018, 0.26, 0x4a3328, [x1 + 0.05, y1 + 0.17 + i * 0.05, cz], [0, 0, -0.6]));
  weathervane(parts, 2.25, roof.ridgeY, cz, 0.85);
  // trappe, fenêtres fleuries, lanterne
  henDoor(parts, 1.5, y0, 0.76, 0.36, zf + 0.03, TRIM);
  for (const x of [0.74, 2.26]) {
    farmWindow(parts, windows, x, 0.8, zf + 0.012, 0.34, 0.28);
    flowerBox(parts, x, 0.565, zf + 0.12, 0.48, Math.round(x * 10));
  }
  lantern(parts, windows, 1.9, 0.68, zf + 0.02);
  // côté : fenêtre et pondoir en appentis couvert de tuiles
  farmWindow(parts, windows, x1 + 0.012, 0.82, 0.54, 0.28, 0.26, true);
  const nz = 1.17;
  parts.push(box(0.26, 0.4, 0.7, A, [x1 + 0.13, 0.59, nz]));
  lapX(parts, nz - 0.35, nz + 0.35, 0.39, 0.79, x1 + 0.26, A, B);
  parts.push(box(0.38, 0.04, 0.84, 0xb8603f, [x1 + 0.15, 0.88, nz], [0, 0, -0.35]));
  parts.push(box(0.035, 0.05, 0.84, TRIM, [x1 + 0.315, 0.815, nz]));
  ramp(parts, 1.5, y0, zf + 0.05, 2.12, 0.36, C.plank, C.woodDark);
}

/**
 * Niveau 4 — le poulailler se modernise sans changer de famille : bardage de mélèze à lames
 * verticales sur longrine de béton, toit en bac acier rouge tuile (la couleur des toits précédents),
 * bandeaux vitrés, deux panneaux solaires, un ventilateur, écran de contrôle et rampe de béton.
 */
export function coopModern(parts: Parts, windows: THREE.Mesh[]) {
  const x0 = 0.14;
  const x1 = 2.86;
  const zb = 0.18;
  const zf = 1.74;
  const y0 = 0.12;
  const y1 = 1.24;
  const cz = (zb + zf) / 2;
  larchBody(parts, x0, x1, zb, zf, y0, y1, 0.5);
  // bandeaux vitrés (au-dessus de la trappe automatique) et ventilateur sur le côté
  glassBandZ(parts, windows, 0.3, 0.92, 0.88, zf, 3);
  glassBandZ(parts, windows, 1.86, 2.7, 0.88, zf, 3);
  glassBandX(parts, windows, 0.34, 1.06, 0.98, x1, 3);
  fanX(parts, x1, 0.52, 1.4);
  // toit en bac acier, pignon bardé, panneaux solaires, lanterneau d'aération
  const H = 0.5;
  const roof = gableRoof(parts, { cx: 1.5, cz, y: y1, w: x1 - x0, d: zf - zb, h: H, over: 0.13, side: 0.1, a: STEEL_ROOF, b: STEEL_RIB, style: 'ribs', ridge: STEEL_RIDGE, rive: STEEL_RIDGE, gable: LARCH_CORE });
  gableBoardsX(parts, zb, zf, y1, H, x1, LARCH, LARCH2, 0.12);
  for (const px of [1.02, 1.98]) solarPanel(parts, roof, px, 0.47, 0.8, 0.66);
  parts.push(box(1.4, 0.08, 0.2, ANTHRACITE, [1.5, roof.ridgeY + 0.03, cz]));
  for (let i = 0; i < 5; i++) parts.push(box(0.14, 0.05, 0.21, 0x2c3037, [0.98 + i * 0.26, roof.ridgeY + 0.03, cz]));
  gutter(parts, roof, x0, x1, zf);
  // trappe assez haute pour un coq, écran de contrôle, rampe de béton rainurée jusqu'au sol
  // (le moteur de la trappe automatique est un kit à part, posé à l'achat : models.ts)
  henDoor(parts, 1.5, y0, 0.62, 0.42, zf + 0.028, ANTHRACITE);
  parts.push(box(0.22, 0.17, 0.02, 0x2a2f3a, [2.02, 0.62, zf + 0.034]));
  windows.push(glassPane(0.17, 0.12, [2.02, 0.62, zf + 0.047], 0, 0.012));
  ramp(parts, 1.5, y0, zf + 0.04, 2.17, 0.5, 0xc4c7cb, 0xaeb2b7);
}

/**
 * Fenêtre à petits carreaux et cadre blanc, sur une façade bardée tournée vers +z (ou +x) ; (x, z)
 * est la surface du mur. Chaque couche est franchement devant la précédente — fond sombre, vitre,
 * puis cadre et croisillons — et toutes devant les planches (2,2 cm) : rien ne scintille au zoom.
 */
function farmWindow(parts: Parts, windows: THREE.Mesh[], x: number, y: number, z: number, w: number, h: number, onX = false) {
  const ry = onX ? Math.PI / 2 : 0;
  const B = (bw: number, bh: number, bd: number, c: number, p: V3) => parts.push(onX ? box(bd, bh, bw, c, p) : box(bw, bh, bd, c, p));
  const u0 = onX ? z : x;
  const at = (u: number, v: number, o: number): V3 => (onX ? [x + o, v, u] : [u, v, z + o]);
  // embrasure sombre, puis la vitre (qui s'allume le soir)
  B(w + 0.03, h + 0.03, 0.012, 0x2e2a28, at(u0, y, 0.028));
  const pane = at(u0, y, 0.04);
  windows.push(glassPane(w, h, pane, ry, 0.01));
  // cadre, appui saillant, croisillons devant la vitre
  B(w + 0.08, 0.045, 0.03, TRIM, at(u0, y + h / 2 + 0.022, 0.05));
  B(w + 0.14, 0.05, 0.08, TRIM, at(u0, y - h / 2 - 0.024, 0.055));
  for (const s2 of [-1, 1]) B(0.045, h + 0.07, 0.03, TRIM, at(u0 + s2 * (w / 2 + 0.022), y, 0.05));
  B(0.022, h, 0.016, TRIM, at(u0, y, 0.052));
  B(w, 0.022, 0.016, TRIM, at(u0, y + h * 0.1, 0.052));
}

/**
 * Niveau 5 — grand poulailler moderne (dessiné sur 3,5 × 2) : le niveau 4, une case plus long et un peu
 * plus haut. Même mélèze, même bac acier rouge tuile, trois panneaux solaires, deux ventilateurs et deux
 * cheminées d'extraction sur le faîtage.
 */
export function coopModernLarge(parts: Parts, windows: THREE.Mesh[]) {
  const x0 = 0.13;
  const x1 = 3.37;
  const zb = 0.18;
  const zf = 1.74;
  const y0 = 0.12;
  const y1 = 1.32;
  const cx = 1.75;
  const cz = (zb + zf) / 2;
  larchBody(parts, x0, x1, zb, zf, y0, y1, 0.52);
  glassBandZ(parts, windows, 0.32, 1.16, 0.92, zf, 4);
  glassBandZ(parts, windows, 2.12, 3.18, 0.92, zf, 4);
  glassBandX(parts, windows, 0.34, 1.3, 1.04, x1, 4);
  for (const z of [0.86, 1.4]) fanX(parts, x1, 0.52, z);
  const H = 0.52;
  const roof = gableRoof(parts, { cx, cz, y: y1, w: x1 - x0, d: zf - zb, h: H, over: 0.13, side: 0.1, a: STEEL_ROOF, b: STEEL_RIB, style: 'ribs', ridge: STEEL_RIDGE, rive: STEEL_RIDGE, gable: LARCH_CORE });
  gableBoardsX(parts, zb, zf, y1, H, x1, LARCH, LARCH2, 0.12);
  for (const px of [0.77, 1.75, 2.73]) solarPanel(parts, roof, px, 0.47, 0.82, 0.66);
  parts.push(box(x1 - x0 - 0.3, 0.08, 0.2, ANTHRACITE, [cx, roof.ridgeY + 0.03, cz]));
  for (let i = 0; i < 9; i++) parts.push(box(0.12, 0.05, 0.21, 0x2c3037, [0.47 + i * 0.32, roof.ridgeY + 0.03, cz]));
  for (const px of [0.95, 2.55]) chimney(parts, px, roof.ridgeY, cz, 0.11, 0.34);
  gutter(parts, roof, x0, x1, zf);
  henDoor(parts, cx, y0, 0.62, 0.44, zf + 0.028, ANTHRACITE);
  parts.push(box(0.22, 0.17, 0.02, 0x2a2f3a, [cx + 0.5, 0.62, zf + 0.034]));
  windows.push(glassPane(0.17, 0.12, [cx + 0.5, 0.62, zf + 0.047], 0, 0.012));
  ramp(parts, cx, y0, zf + 0.04, 2.17, 0.5, 0xc4c7cb, 0xaeb2b7);
}

/**
 * Niveau 6 — bâtiment avicole plein air (dessiné sur 4 × 2) : la même construction de mélèze et de bac
 * acier rouge tuile, un peu plus haute, avec tout son équipement au bout. Trois trappes de sortie (celle
 * du centre a sa rampe), cheminées d'extraction, panneaux solaires, local technique et silo à grain.
 */
export function coopAviary(parts: Parts, windows: THREE.Mesh[]) {
  const x0 = 0.1;
  const x1 = 3.2;
  const zb = 0.18;
  const zf = 1.74;
  const y0 = 0.12;
  const y1 = 1.4;
  const cx = (x0 + x1) / 2;
  const cz = (zb + zf) / 2;
  larchBody(parts, x0, x1, zb, zf, y0, y1, 0.52);
  glassBandZ(parts, windows, 0.3, 1.62, 0.96, zf, 5);
  glassBandZ(parts, windows, 2.3, 3.02, 0.96, zf, 3);
  // côté : le local technique occupe l'avant du pignon, le silo l'arrière ; le vitrage passe au-dessus
  glassBandX(parts, windows, 0.34, 1.58, 1.2, x1, 4);
  // trappes de sortie : trois sur la façade (celle du centre a sa rampe, x = 2), volets relevés
  for (const x of [0.75, 2, 2.72]) {
    henDoor(parts, x, y0, 0.64, 0.4, zf + 0.028, ANTHRACITE);
    if (x !== 2) parts.push(box(0.44, 0.03, 0.1, ANTHRACITE, [x, 0.69, zf + 0.08], [0.6, 0, 0]));
  }
  ramp(parts, 2, y0, zf + 0.04, 2.17, 0.42, 0xc4c7cb, 0xaeb2b7);
  for (const x of [0.75, 2.72]) parts.push(box(0.5, 0.04, 0.2, 0xc4c7cb, [x, 0.02, zf + 0.14]));
  const H = 0.52;
  const roof = gableRoof(parts, { cx, cz, y: y1, w: x1 - x0, d: zf - zb, h: H, over: 0.13, side: 0.1, a: STEEL_ROOF, b: STEEL_RIB, style: 'ribs', ridge: STEEL_RIDGE, rive: STEEL_RIDGE, gable: LARCH_CORE });
  gableBoardsX(parts, zb, zf, y1, H, x1, LARCH, LARCH2, 0.12);
  for (const px of [0.51, 1.27, 2.03, 2.79]) solarPanel(parts, roof, px, 0.47, 0.66, 0.66);
  for (const px of [0.7, 1.65, 2.6]) chimney(parts, px, roof.ridgeY, cz, 0.13, 0.42);
  gutter(parts, roof, x0, x1, zf);
  // local technique au bout (porte, climatiseur), même bardage
  const ax0 = x1 + 0.08;
  const ax1 = 3.84;
  const az0 = 0.88;
  const az1 = zf - 0.05;
  parts.push(box(ax1 - ax0, 0.95, az1 - az0, LARCH_CORE, [(ax0 + ax1) / 2, 0.475, (az0 + az1) / 2]));
  boardsZ(parts, ax0, ax1, 0, 0.95, az1, LARCH, LARCH2, 0.12);
  boardsX(parts, az0, az1, 0, 0.95, ax1, LARCH, LARCH2, 0.12);
  parts.push(box(ax1 - ax0 + 0.1, 0.06, az1 - az0 + 0.1, ANTHRACITE, [(ax0 + ax1) / 2, 0.98, (az0 + az1) / 2]));
  parts.push(box(0.3, 0.62, 0.03, ANTHRACITE, [(ax0 + ax1) / 2, 0.33, az1 + 0.035]));
  parts.push(box(0.03, 0.03, 0.035, 0xd9b35a, [(ax0 + ax1) / 2 + 0.1, 0.33, az1 + 0.055]));
  parts.push(box(0.1, 0.16, 0.26, 0xd8dcdf, [ax1 + 0.075, 0.7, az0 + 0.42]));
  // silo à grain sur pieds, échelle, vis d'alimentation vers le bâtiment
  // (assez loin du pignon pour ne pas toucher le débord du toit)
  const sx = 3.68;
  const sz = 0.48;
  for (const [dx, dz2] of [
    [-0.18, -0.18],
    [0.18, -0.18],
    [-0.18, 0.18],
    [0.18, 0.18],
  ])
    parts.push(box(0.04, 0.55, 0.04, 0x8e939b, [sx + dx, 0.27, sz + dz2]));
  parts.push(cone(0.27, 0.3, 18, 0xd9dee2, [sx, 0.68, sz], [Math.PI, 0, 0]));
  parts.push(cyl(0.28, 0.28, 1.45, 20, 0xeef1f3, [sx, 1.55, sz]));
  for (let i = 0; i < 6; i++) parts.push(cyl(0.283, 0.283, 0.02, 20, i === 3 ? STEEL_ROOF : 0xc9ced3, [sx, 0.92 + i * 0.25, sz]));
  parts.push(cone(0.29, 0.3, 20, 0xc9ced3, [sx, 2.42, sz]));
  for (const dx of [-0.07, 0.07]) parts.push(box(0.015, 1.9, 0.015, 0x8e939b, [sx + dx, 1.45, sz + 0.3]));
  for (let i = 0; i < 11; i++) parts.push(box(0.15, 0.012, 0.012, 0x8e939b, [sx, 0.6 + i * 0.17, sz + 0.3]));
  parts.push(cyl(0.035, 0.035, 0.62, 8, 0x8e939b, [sx - 0.27, 0.62, sz], [0, 0, 1.0]));
}

// ============================================================ ABRIS À OIES ====
/**
 * Abri à oies, un modèle par niveau (dessiné à l'échelle 1, façade et porte vers +z, porte centrée
 * en x = W/2) : les oies entrent de plain-pied par une porte large et basse (seuil presque nul).
 * Niveau 1 : loge en planches au toit de bardeaux, vantail ouvert, paille, bassine.
 * Niveau 2 : grande loge sur soubassement de pierre, planches gris-bleu, tuiles, abat-vent, bac.
 * Niveau 3 : maison de pierre à pignons colombés, ardoises, grande porte cintrée, petite mare.
 * Repères (profondeur de la façade, seuil, pied) dans GOOSE_DOORS (farmRenderer.ts).
 */
export function gooseHouse(parts: Parts, windows: THREE.Mesh[], level: number) {
  const W = level === 1 ? 4 : level === 2 ? 5 : 6;
  const D = 3;
  const x0 = 0.25;
  const x1 = W - 0.25;
  const zb = 0.3;
  const zf = D - 0.55;
  const cx = W / 2;
  const cz = (zb + zf) / 2;
  const yb = level === 1 ? 0.06 : 0.3;
  const y1 = level === 3 ? 1.55 : level === 2 ? 1.25 : 1.05;
  const doorW = 0.95;
  const doorH = level === 3 ? 0.95 : 0.78;
  // murs
  if (level === 1) {
    parts.push(box(x1 - x0, y1, zf - zb, 0x8a6a48, [cx, y1 / 2, cz]));
    boardsZ(parts, x0, x1, 0.02, y1, zf, C.wood, 0xc2884d, 0.18);
    boardsX(parts, zb, zf, 0.02, y1, x1, C.wood, 0xc2884d, 0.18);
  } else if (level === 2) {
    parts.push(box(x1 - x0 + 0.06, yb, zf - zb + 0.06, STONE, [cx, yb / 2, cz]));
    parts.push(box(x1 - x0, y1 - yb, zf - zb, 0x5d6d78, [cx, (yb + y1) / 2, cz]));
    boardsZ(parts, x0, x1, yb, y1, zf, 0x7b8d99, 0x6c7d89, 0.16);
    boardsX(parts, zb, zf, yb, y1, x1, 0x7b8d99, 0x6c7d89, 0.16);
    for (const [x, z] of [
      [x0, zf],
      [x1, zf],
      [x1, zb],
    ])
      parts.push(box(0.07, y1 - yb, 0.07, TRIM, [x, (yb + y1) / 2, z]));
  } else {
    parts.push(box(x1 - x0, y1, zf - zb, STONE, [cx, y1 / 2, cz]));
    // moellons en relief et chaînes d'angle
    for (let i = 0; i < 40; i++) parts.push(box(0.16 + rnd(i) * 0.12, 0.08 + rnd(i + 50) * 0.06, 0.025, rnd(i + 90) < 0.5 ? STONE_DARK : 0xcabfad, [x0 + 0.12 + rnd(i + 7) * (x1 - x0 - 0.24), 0.08 + rnd(i + 13) * (y1 - 0.16), zf + 0.015]));
    for (let i = 0; i < 24; i++) parts.push(box(0.025, 0.08 + rnd(i + 150) * 0.06, 0.16 + rnd(i + 170) * 0.12, rnd(i + 190) < 0.5 ? STONE_DARK : 0xcabfad, [x1 + 0.015, 0.08 + rnd(i + 210) * (y1 - 0.16), zb + 0.12 + rnd(i + 230) * (zf - zb - 0.24)]));
    for (const sx of [-1, 1])
      for (let y = 0.12, k = 0; y < y1 - 0.1; y += 0.2, k++) parts.push(box(k % 2 ? 0.18 : 0.3, 0.17, 0.04, 0xe4dccb, [cx + sx * (W / 2 - 0.25 - (k % 2 ? 0.09 : 0.15)), y + 0.08, zf + 0.02]));
  }
  // porte large et basse (plain-pied), encadrement
  const frame = level === 3 ? 0xd8cfbd : TRIM;
  parts.push(box(doorW, doorH, 0.03, 0x2f2620, [cx, doorH / 2 + 0.02, zf + 0.035]));
  parts.push(box(doorW + 0.14, 0.08, 0.06, frame, [cx, doorH + 0.06, zf + 0.05]));
  for (const s2 of [-1, 1]) parts.push(box(0.07, doorH + 0.06, 0.06, frame, [cx + s2 * (doorW / 2 + 0.035), doorH / 2 + 0.04, zf + 0.05]));
  if (level === 3) parts.push(cyl(doorW / 2 + 0.07, doorW / 2 + 0.07, 0.06, 14, frame, [cx, doorH + 0.04, zf + 0.05], [Math.PI / 2, 0, 0], [1, 0.45, 1]));
  // vantail grand ouvert, contre la façade
  const leafC = level === 2 ? 0x6c7d89 : C.woodDark;
  parts.push(box(0.04, doorH - 0.04, doorW * 0.95, leafC, [cx + doorW / 2 + 0.08, doorH / 2 + 0.03, zf + 0.05 + doorW * 0.47], [0, 0.12, 0]));
  for (const y of [0.18, doorH - 0.15]) parts.push(box(0.05, 0.05, doorW * 0.9, IRON, [cx + doorW / 2 + 0.11, y, zf + 0.05 + doorW * 0.47], [0, 0.12, 0]));
  // toit
  if (level === 1) {
    gableRoof(parts, { cx, cz, y: y1, w: x1 - x0, d: zf - zb, h: 0.62, over: 0.16, side: 0.12, a: 0x8b7458, b: 0x7a6449, n: 7, ridge: 0x5e4c38, rive: TIMBER, gable: C.wood });
  } else if (level === 2) {
    const roof = gableRoof(parts, { cx, cz, y: y1, w: x1 - x0, d: zf - zb, h: 0.72, over: 0.16, side: 0.14, a: 0xb5573b, b: 0xa24b33, n: 7, ridge: 0x8a3c29, rive: TIMBER, gable: 0x7b8d99 });
    // abat-vent d'aération sur le faîtage
    for (const ax of [cx - 1.1, cx + 1.1]) {
      parts.push(box(0.36, 0.22, 0.3, 0x7b8d99, [ax, roof.ridgeY + 0.1, cz]));
      for (let k = 0; k < 3; k++) parts.push(box(0.3, 0.025, 0.04, TRIM, [ax, roof.ridgeY + 0.04 + k * 0.06, cz + 0.155], [0.5, 0, 0]));
      parts.push(prism(0.44, 0.16, 0.4, 0xa24b33, [ax, roof.ridgeY + 0.21, cz]));
    }
  } else {
    const roof = gableRoof(parts, { cx, cz, y: y1, w: x1 - x0, d: zf - zb, h: 0.86, over: 0.18, side: 0.16, a: 0x5f6b78, b: 0x55606b, n: 9, ridge: 0x46505a, rive: 0x46505a, gable: 0xf1e8d6 });
    // pignon à colombages et lucarne-girouette
    for (const t of [0.3, 0.55, 0.8]) parts.push(box(0.05, 0.05, 0.05, TIMBER, [x1 + 0.02, y1 + t * 0.6, cz]));
    weathervane(parts, cx, roof.ridgeY, cz, 1);
  }
  // fenêtres et aérations
  if (level === 1) {
    for (const z of [cz - 0.4, cz + 0.4]) {
      parts.push(box(0.03, 0.18, 0.34, 0x2f2620, [x1 + 0.03, 0.72, z]));
      for (let k = 0; k < 4; k++) parts.push(box(0.035, 0.02, 0.36, C.woodDark, [x1 + 0.04, 0.65 + k * 0.045, z]));
    }
  } else {
    const fy = level === 3 ? 1.1 : 0.92;
    for (const x of [cx - (level === 3 ? 1.75 : 1.4), cx + (level === 3 ? 1.75 : 1.4)]) farmWindow(parts, windows, x, fy, zf + 0.012, 0.4, 0.32);
    farmWindow(parts, windows, x1 + 0.012, fy, cz, 0.36, 0.3, true);
  }
  // abords : paille devant la porte, plumes, bassine ou bac à eau, bottes de paille
  for (let i = 0; i < 9; i++) parts.push(box(0.2 + rnd(i + 400) * 0.25, 0.015, 0.03, 0xe8cf7a, [cx + (rnd(i + 410) - 0.5) * 1.2, 0.012, zf + 0.15 + rnd(i + 420) * 0.35], [0, rnd(i + 430) * 3, 0]));
  for (let i = 0; i < 5; i++) parts.push(box(0.05, 0.008, 0.02, 0xf4f2ec, [cx + (rnd(i + 500) - 0.5) * 2, 0.012, zf + 0.3 + rnd(i + 510) * 0.25], [0, rnd(i + 520) * 3, 0]));
  if (level === 1) {
    parts.push(cyl(0.22, 0.19, 0.12, 16, 0xc3cad0, [x0 + 0.45, 0.07, zf + 0.3]));
    parts.push(cyl(0.2, 0.2, 0.01, 16, 0x7cc7ee, [x0 + 0.45, 0.12, zf + 0.3]));
    parts.push(box(0.36, 0.24, 0.24, C.straw, [x1 - 0.35, 0.12, zf + 0.25]));
  } else if (level === 2) {
    parts.push(box(0.8, 0.2, 0.32, 0x3a3f46, [x0 + 0.65, 0.1, zf + 0.28]));
    parts.push(box(0.72, 0.01, 0.24, 0x7cc7ee, [x0 + 0.65, 0.19, zf + 0.28]));
    for (const [x, y] of [
      [x1 - 0.55, 0.12],
      [x1 - 0.2, 0.12],
      [x1 - 0.38, 0.36],
    ])
      parts.push(box(0.34, 0.24, 0.24, C.straw, [x, y, zf + 0.25]));
  } else {
    // petite mare de pierre au coin, roseaux
    const px = x1 - 0.45;
    const pz = zf + 0.28;
    parts.push(cyl(0.48, 0.5, 0.08, 18, STONE, [px, 0.04, pz], undefined, [1, 1, 0.55]));
    parts.push(cyl(0.4, 0.4, 0.02, 18, 0x6fb7d8, [px, 0.085, pz], undefined, [1, 1, 0.5]));
    for (let k = 0; k < 6; k++) parts.push(cyl(0.008, 0.012, 0.32 + rnd(k + 600) * 0.15, 4, 0x6f8f4a, [px + 0.35 + rnd(k + 610) * 0.1, 0.2, pz - 0.15 + k * 0.05]));
    parts.push(box(0.36, 0.24, 0.24, C.straw, [x0 + 0.35, 0.12, zf + 0.25]));
  }
  // enseigne à l'oie au-dessus de la porte
  parts.push(box(0.4, 0.15, 0.025, level === 2 ? TRIM : 0xe7d5b0, [cx, doorH + 0.24, zf + 0.06]));
  parts.push(sph(0.045, 8, 6, 0xf4f2ec, [cx - 0.03, doorH + 0.24, zf + 0.08], [1.5, 1, 0.3]));
  parts.push(box(0.012, 0.07, 0.01, 0xf4f2ec, [cx + 0.04, doorH + 0.28, zf + 0.08], [0, 0, -0.3]));
  parts.push(box(0.04, 0.012, 0.01, 0xf09a3c, [cx + 0.07, doorH + 0.31, zf + 0.08]));
}

// ================================================================ RÉSERVES ====
/** Cageot d'œufs (une rangée de six œufs sur alvéoles). Hauteur 0,17 : on les empile de 0,17 en 0,17. */
export function eggCrate() {
  const p: Parts = [box(0.32, 0.1, 0.24, 0xc99a63, [0, 0.05, 0]), box(0.3, 0.02, 0.22, 0xe9dcc2, [0, 0.1, 0])];
  for (const x of [-0.06, 0.06]) p.push(box(0.012, 0.1, 0.25, 0xb4844f, [x, 0.05, 0]));
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 2; j++) p.push(sph(0.04, 6, 4, (i + j) % 3 === 2 ? 0xd9a873 : 0xf6efe2, [-0.09 + i * 0.09, 0.125, -0.05 + j * 0.1], [1, 1.2, 1]));
  return merge(p);
}
/** Emplacements des cageots devant la réserve [x, z, y, rotation] (remplis selon le stock). */
export type CrateSpot = [number, number, number, number];

// Une seule famille, du garde-manger à la maison des œufs (et la même que les pondoirs) : planches
// claires, poteaux sombres, toit de bardeaux bruns. Chaque niveau reprend le précédent en un peu plus
// grand et y ajoute son équipement. Les quatre côtés sont finis : le joueur peut tourner la réserve.
const BARN_A = C.woodLight;
const BARN_B = 0xdcb27c;
const BARN_CORE = 0x8a5d36;
const SHINGLE_A = 0x8a6a4a;
const SHINGLE_B = 0x7d5f42;
const SHINGLE_RIDGE = 0x6b4f37;

interface Barn {
  x0: number;
  x1: number;
  zb: number;
  zf: number;
  /** Hauteur du soubassement de pierre, des murs, et du faîtage au-dessus des murs. */
  plinth: number;
  H: number;
  rise: number;
  over?: number;
  n?: number;
}
/** La grange à œufs : soubassement, murs de planches et pignons sur les quatre côtés, toit de bardeaux. */
function eggBarn(parts: Parts, o: Barn): Roof {
  const w = o.x1 - o.x0;
  const d = o.zf - o.zb;
  const cx = (o.x0 + o.x1) / 2;
  const cz = (o.zb + o.zf) / 2;
  const [hw, hd] = [w / 2, d / 2];
  parts.push(box(w + 0.06, o.plinth, d + 0.06, STONE, [cx, o.plinth / 2, cz]));
  parts.push(box(w, o.H - o.plinth, d, BARN_CORE, [cx, (o.plinth + o.H) / 2, cz]));
  for (const ry of [0, Math.PI]) {
    const sub: Parts = [];
    boardsZ(sub, -hw, hw, o.plinth, o.H, hd, BARN_A, BARN_B, 0.16);
    boardsX(sub, -hd, hd, o.plinth, o.H, hw, BARN_A, BARN_B, 0.16);
    gableBoardsX(sub, -hd, hd, o.H, o.rise, hw, BARN_A, BARN_B, 0.16);
    if (o.plinth > 0.12) stones(sub, -hw - 0.03, hw + 0.03, -hd - 0.03, hd + 0.03, o.plinth);
    for (const s of [-1, 1]) sub.push(box(0.07, o.H - o.plinth, 0.07, C.woodDark, [s * hw, (o.plinth + o.H) / 2, hd]));
    sub.push(box(w + 0.06, 0.06, 0.05, C.woodDark, [0, o.H - 0.03, hd + 0.025]));
    place(parts, sub, cx, 0, cz, ry);
  }
  return gableRoof(parts, { cx, cz, y: o.H, w, d, h: o.rise, over: o.over ?? 0.13, side: 0.12, a: SHINGLE_A, b: SHINGLE_B, n: o.n ?? 5, ridge: SHINGLE_RIDGE, rive: C.woodDark, gable: BARN_A });
}

/** Panneau de persiennes (l'air circule), sur un mur tourné de `ry` (0 : façade, π/2 : côté +x). */
function louvre(parts: Parts, x: number, y: number, z: number, w: number, h: number, ry = 0) {
  const sub: Parts = [box(w + 0.06, h + 0.06, 0.03, C.woodDark, [0, 0, 0.036]), box(w, h, 0.02, 0x4a3324, [0, 0, 0.045])];
  const n = Math.max(3, Math.round(h / 0.065));
  for (let i = 0; i < n; i++) sub.push(box(w, 0.03, 0.03, BARN_A, [0, -h / 2 + ((i + 0.5) * h) / n, 0.062], [0.5, 0, 0]));
  for (const s of [-1, 1]) sub.push(box(0.035, h + 0.07, 0.05, C.woodDark, [s * (w / 2 + 0.017), 0, 0.05]));
  place(parts, sub, x, y, z, ry);
}

/** Porte de planches à barres et écharpe, pentures de fer (bas en y0, sur la façade z). */
function plankDoor(parts: Parts, x: number, y0: number, z: number, w: number, h: number, flip: 1 | -1 = 1) {
  const dz = z + 0.022;
  parts.push(box(w, h, 0.03, C.wood, [x, y0 + h / 2, dz + 0.012]));
  const [lo, hi] = [y0 + h * 0.22, y0 + h * 0.81];
  for (const y of [lo, hi]) parts.push(box(w * 0.91, 0.06, 0.02, C.woodDark, [x, y, dz + 0.035]));
  const [bw, bh] = [w * 0.77, hi - lo - 0.02];
  parts.push(box(0.05, Math.hypot(bw, bh) - 0.03, 0.02, C.woodDark, [x, (lo + hi) / 2, dz + 0.035], [0, 0, -flip * Math.atan2(bw, bh)]));
  for (const y of [lo, hi]) parts.push(box(w * 0.4, 0.025, 0.02, IRON, [x - flip * w * 0.27, y, dz + 0.048]));
  parts.push(sph(0.022, 6, 4, IRON, [x + flip * w * 0.39, y0 + h * 0.5, dz + 0.04]));
}

/** Grande porte coulissante sur son rail : mêmes planches et mêmes écharpes que la petite. */
function slidingDoor(parts: Parts, x: number, y0: number, z: number, w: number, h: number) {
  parts.push(box(w + 0.1, h + 0.05, 0.03, C.woodDark, [x, y0 + h / 2 + 0.01, z + 0.03]));
  const n = Math.max(3, Math.round(w / 0.12));
  for (let i = 0; i < n; i++) parts.push(box(w / n - 0.012, h - 0.02, 0.03, i % 3 === 1 ? 0xc98f52 : C.wood, [x - w / 2 + ((i + 0.5) * w) / n, y0 + h / 2, z + 0.055]));
  const [lo, hi] = [y0 + 0.07, y0 + h - 0.08];
  for (const y of [lo, (lo + hi) / 2, hi]) parts.push(box(w - 0.02, 0.055, 0.02, C.woodDark, [x, y, z + 0.078]));
  const bh = (hi - lo) / 2 - 0.05;
  for (const [y, s] of [
    [(lo * 3 + hi) / 4, 1],
    [(lo + hi * 3) / 4, -1],
  ])
    parts.push(box(0.04, Math.hypot(w - 0.12, bh), 0.018, C.woodDark, [x, y, z + 0.077], [0, 0, s * Math.atan2(w - 0.12, bh)]));
  parts.push(box(w * 1.3, 0.028, 0.03, IRON, [x, y0 + h + 0.055, z + 0.085]));
  for (const s of [-1, 1]) {
    parts.push(cyl(0.03, 0.03, 0.02, 10, IRON, [x + s * w * 0.32, y0 + h + 0.06, z + 0.108], [Math.PI / 2, 0, 0]));
    parts.push(box(0.03, 0.1, 0.014, IRON, [x + s * w * 0.32, y0 + h + 0.005, z + 0.1]));
  }
  parts.push(box(0.025, 0.16, 0.03, IRON, [x + w * 0.38, y0 + h * 0.42, z + 0.1]));
}

/** Petit auvent de bardeaux sur ses jambes de force, au-dessus d'une porte (de xa à xb). */
function hood(parts: Parts, xa: number, xb: number, y: number, z: number, depth: number) {
  const drop = depth * 0.42;
  shedRoof(parts, { x0: xa, x1: xb, z0: z, z1: z + depth, y0: y, y1: y - drop, a: SHINGLE_A, b: SHINGLE_B, n: depth > 0.3 ? 3 : 2 });
  parts.push(box(xb - xa + 0.02, 0.045, 0.03, C.woodDark, [(xa + xb) / 2, y - drop - 0.01, z + depth]));
  const L = Math.hypot(depth * 0.8, 0.24);
  for (const x of [xa + 0.05, xb - 0.05]) parts.push(box(0.04, L, 0.04, C.woodDark, [x, y - drop - 0.1, z + depth * 0.42], [Math.atan2(depth * 0.8, 0.24), 0, 0]));
}

/** Groupe froid dans son coffre de bois, contre un mur tourné vers +x (ventilateur, tuyaux de cuivre). */
function coldUnit(parts: Parts, x1: number, z: number, y = 0.1) {
  parts.push(box(0.22, 0.44, 0.44, 0xd7dce2, [x1 + 0.13, y + 0.22, z]));
  for (const s of [-1, 1]) parts.push(box(0.26, 0.5, 0.05, C.woodDark, [x1 + 0.14, y + 0.25, z + s * 0.235]));
  parts.push(box(0.29, 0.035, 0.58, SHINGLE_A, [x1 + 0.14, y + 0.52, z], [0, 0, -0.16]));
  parts.push(cyl(0.155, 0.155, 0.03, 16, 0x2a2f3a, [x1 + 0.245, y + 0.23, z], [0, 0, Math.PI / 2]));
  for (const a of [0, Math.PI / 4, Math.PI / 2, -Math.PI / 4]) parts.push(box(0.01, 0.29, 0.016, 0xb7c0c7, [x1 + 0.264, y + 0.23, z], [a, 0, 0]));
  for (const [dz, c] of [
    [-0.08, 0xc98a55],
    [0.0, 0xb7c0c7],
  ] as const)
    parts.push(cyl(0.018, 0.018, 0.24, 6, c, [x1 + 0.045, y + 0.64, z + dz]));
}

/** Lanternon d'aération à cheval sur le faîtage, coiffé des mêmes bardeaux. */
function ridgeVent(parts: Parts, x: number, ridgeY: number, cz: number, w: number) {
  const y = ridgeY - 0.12;
  parts.push(box(w, 0.32, 0.34, BARN_CORE, [x, y + 0.16, cz]));
  for (const ry of [0, Math.PI]) {
    const sub: Parts = [];
    for (let k = 0; k < 3; k++) sub.push(box(w - 0.06, 0.02, 0.05, BARN_A, [0, 0.13 + k * 0.065, 0.178], [0.6, 0, 0]), box(0.05, 0.02, 0.26, BARN_A, [w / 2 + 0.01, 0.13 + k * 0.065, 0], [0, 0, -0.6]));
    for (const s of [-1, 1]) sub.push(box(0.045, 0.32, 0.045, C.woodDark, [s * (w / 2 - 0.01), 0.16, 0.165]));
    place(parts, sub, x, y, cz, ry);
  }
  return gableRoof(parts, { cx: x, cz, y: y + 0.32, w, d: 0.34, h: 0.15, over: 0.07, side: 0.07, a: SHINGLE_A, b: SHINGLE_B, n: 2, ridge: SHINGLE_RIDGE, rive: C.woodDark, gable: BARN_A });
}

/** Boîtier du thermomètre : un petit écran qui s'allume le soir. */
function thermometer(parts: Parts, windows: THREE.Mesh[], x: number, y: number, z: number) {
  parts.push(box(0.19, 0.13, 0.03, 0x2a2f3a, [x, y, z + 0.034]));
  windows.push(glassPane(0.14, 0.08, [x, y, z + 0.052], 0, 0.012));
}

/** Palette de bois sous les cageots. */
function pallet(parts: Parts, x: number, z: number, w: number, d: number, y = 0.04) {
  for (const k of [-1, 0, 1]) parts.push(box(0.07, 0.05, d, BARN_CORE, [x + k * (w / 2 - 0.045), y + 0.025, z]));
  for (let i = 0; i < 4; i++) parts.push(box(w, 0.022, d / 4 - 0.02, i % 2 ? 0xc98f52 : C.wood, [x, y + 0.06, z - d / 2 + ((i + 0.5) * d) / 4]));
}

/** Niveau 1 — garde-manger en planches, porte à écharpe, aération, lanterne, petite table. */
export function storeLarder(parts: Parts, windows: THREE.Mesh[]): CrateSpot[] {
  const zf = 1.35;
  eggBarn(parts, { x0: 0.35, x1: 1.65, zb: 0.25, zf, plinth: 0.08, H: 0.98, rise: 0.44 });
  plankDoor(parts, 0.78, 0.08, zf, 0.44, 0.74);
  louvre(parts, 1.33, 0.68, zf, 0.25, 0.22);
  lantern(parts, windows, 1.08, 0.86, zf + 0.022);
  louvre(parts, 1.65, 0.62, 0.8, 0.3, 0.22, Math.PI / 2);
  // petite table où l'on pose les cageots
  crateTable(parts, 1.42, 1.66, 0.62, [0.3]);
  return [
    [1.26, 1.66, 0.32, 0],
    [1.58, 1.66, 0.32, 0],
    [0.5, 1.7, 0.05, 0.2],
    [1.42, 1.66, 0.49, 0.1],
    [0.5, 1.7, 0.22, 0.25],
    [0.5, 1.7, 0.39, 0.15],
  ];
}

/** La table du garde-manger ; un plateau de plus à chaque hauteur donnée, elle devient étagère. */
function crateTable(parts: Parts, x: number, z: number, w: number, tops: number[]) {
  const h = tops[tops.length - 1];
  for (const y of tops) parts.push(box(w, 0.04, 0.42, C.wood, [x, y, z]));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(0.04, h - 0.03, 0.04, C.woodDark, [x + sx * (w / 2 - 0.04), 0.03 + (h - 0.03) / 2, z + sz * 0.17]));
}

/**
 * Niveau 2 — le garde-manger qui a grandi : mêmes planches, même toit, mais deux portes au lieu d'une,
 * de grandes persiennes sur la façade et le côté, et la table devient une étagère à deux plateaux.
 */
export function storeVented(parts: Parts, windows: THREE.Mesh[]): CrateSpot[] {
  const zf = 1.36;
  eggBarn(parts, { x0: 0.24, x1: 1.76, zb: 0.2, zf, plinth: 0.1, H: 1.06, rise: 0.48 });
  plankDoor(parts, 0.55, 0.1, zf, 0.33, 0.78);
  plankDoor(parts, 0.89, 0.1, zf, 0.33, 0.78, -1);
  louvre(parts, 1.42, 0.7, zf, 0.44, 0.4);
  louvre(parts, 1.76, 0.62, 0.78, 0.6, 0.42, Math.PI / 2);
  louvre(parts, 0.24, 0.62, 0.78, 0.6, 0.42, -Math.PI / 2);
  lantern(parts, windows, 1.13, 0.92, zf + 0.022);
  crateTable(parts, 1.5, 1.7, 0.72, [0.22, 0.52]);
  return [
    [1.32, 1.7, 0.24, 0],
    [1.68, 1.7, 0.24, 0],
    [1.32, 1.7, 0.54, 0],
    [1.68, 1.7, 0.54, 0],
    [0.5, 1.72, 0.05, 0.2],
    [0.5, 1.72, 0.22, 0.25],
    [1.5, 1.7, 0.71, 0.06],
    [0.5, 1.72, 0.39, 0.15],
  ];
}

/**
 * Niveau 3 — chambre froide : la même réserve sur un vrai soubassement de pierre, avec une porte
 * isolée sous un petit auvent, un thermomètre et un groupe froid dans son coffre de bois.
 */
export function storeCold(parts: Parts, windows: THREE.Mesh[]): CrateSpot[] {
  const zf = 1.36;
  const x0 = 0.12;
  const x1 = 1.68;
  eggBarn(parts, { x0, x1, zb: 0.16, zf, plinth: 0.2, H: 1.16, rise: 0.5 });
  // porte isolée : les mêmes planches dans un cadre épais, longue poignée
  parts.push(box(0.64, 0.84, 0.04, C.woodDark, [0.52, 0.62, zf + 0.03]));
  plankDoor(parts, 0.52, 0.2, zf + 0.028, 0.55, 0.8);
  parts.push(box(0.03, 0.26, 0.05, 0xb7c0c7, [0.72, 0.6, zf + 0.115]));
  parts.push(box(0.7, 0.1, 0.16, STONE_DARK, [0.52, 0.09, zf + 0.1]));
  hood(parts, 0.15, 0.89, 1.14, zf + 0.02, 0.24);
  thermometer(parts, windows, 1.05, 0.52, zf);
  louvre(parts, 1.4, 0.72, zf, 0.36, 0.36);
  lantern(parts, windows, 1.05, 0.84, zf + 0.022);
  louvre(parts, x0, 0.72, 0.76, 0.6, 0.36, -Math.PI / 2);
  coldUnit(parts, x1 + 0.022, 0.76);
  pallet(parts, 1.4, 1.73, 0.76, 0.46);
  return [
    [1.22, 1.62, 0.11, 0],
    [1.58, 1.62, 0.11, 0],
    [1.22, 1.85, 0.11, 0],
    [1.58, 1.85, 0.11, 0],
    [1.22, 1.62, 0.28, 0],
    [1.58, 1.62, 0.28, 0],
    [1.22, 1.85, 0.28, 0],
    [1.4, 1.62, 0.45, 0],
  ];
}

/** Quai de chargement devant la façade : pierre, plancher de bois, bord et butoirs. */
function loadingDock(parts: Parts, xa: number, xb: number, zf: number, h: number, depth: number) {
  const w = xb - xa;
  const cx = (xa + xb) / 2;
  parts.push(box(w, h - 0.03, depth, STONE, [cx, (h - 0.03) / 2, zf + depth / 2]));
  stones(parts, xa, xb, zf + 0.03, zf + depth, h - 0.03);
  const n = Math.round(w / 0.16);
  for (let i = 0; i < n; i++) parts.push(box(w / n - 0.01, 0.03, depth + 0.03, i % 3 === 1 ? 0xc98f52 : C.wood, [xa + ((i + 0.5) * w) / n, h - 0.015, zf + depth / 2 + 0.015]));
  parts.push(box(w + 0.02, 0.06, 0.04, C.woodDark, [cx, h - 0.03, zf + depth + 0.03]));
}

/**
 * Niveau 4 — entrepôt réfrigéré : la chambre froide agrandie. Même soubassement, mêmes planches, même
 * toit ; la porte devient une grande porte coulissante sur un quai de chargement, l'auvent s'allonge,
 * un second groupe froid et un lanternon d'aération s'ajoutent.
 */
export function storeWarehouse(parts: Parts, windows: THREE.Mesh[]): CrateSpot[] {
  const x0 = 0.12;
  const x1 = 1.68;
  const zb = 0.14;
  const zf = 1.36;
  const cz = (zb + zf) / 2;
  const roof = eggBarn(parts, { x0, x1, zb, zf, plinth: 0.22, H: 1.32, rise: 0.54, n: 6 });
  loadingDock(parts, x0, x1, zf + 0.03, 0.22, 0.44);
  slidingDoor(parts, 1.1, 0.22, zf, 0.76, 0.76);
  hood(parts, 0.62, 1.58, 1.28, zf + 0.02, 0.28);
  louvre(parts, 0.33, 0.82, zf, 0.28, 0.34);
  thermometer(parts, windows, 0.565, 0.52, zf);
  lantern(parts, windows, 0.575, 0.84, zf + 0.022);
  louvre(parts, x0, 0.8, cz, 0.66, 0.42, -Math.PI / 2);
  for (const z of [cz - 0.31, cz + 0.31]) coldUnit(parts, x1 + 0.022, z);
  louvre(parts, x1, 1.02, cz, 0.5, 0.2, Math.PI / 2);
  ridgeVent(parts, (x0 + x1) / 2, roof.ridgeY, cz, 0.5);
  return [
    [0.3, 1.58, 0.22, 0],
    [0.63, 1.58, 0.22, 0],
    [0.3, 1.58, 0.39, 0],
    [0.63, 1.58, 0.39, 0],
    [0.3, 1.58, 0.56, 0.05],
    [1.5, 1.64, 0.22, 0.1],
    [1.5, 1.64, 0.39, 0.02],
    [1.5, 1.64, 0.56, 0.12],
  ];
}

/**
 * Niveau 5 — plateforme frigorifique (dessinée sur 3 × 2) : l'entrepôt en long. Trois portes
 * coulissantes sous un auvent continu, un quai plus long avec son escalier, le bureau d'expédition au
 * bout, deux lanternons.
 */
export function storeColdHub(parts: Parts, windows: THREE.Mesh[]): CrateSpot[] {
  const x0 = 0.34;
  const x1 = 2.76;
  const zb = 0.14;
  const zf = 1.36;
  const cz = (zb + zf) / 2;
  const roof = eggBarn(parts, { x0, x1, zb, zf, plinth: 0.22, H: 1.38, rise: 0.56, n: 6 });
  loadingDock(parts, x0, 2.08, zf + 0.03, 0.22, 0.44);
  const doors = [0.62, 1.2, 1.78];
  for (const x of doors) slidingDoor(parts, x, 0.22, zf, 0.44, 0.76);
  hood(parts, x0 + 0.02, 2.06, 1.32, zf + 0.02, 0.28);
  for (const x of [0.91, 1.49]) lantern(parts, windows, x, 0.84, zf + 0.022);
  // escalier du quai
  for (let k = 0; k < 2; k++) parts.push(box(0.14, 0.13 - k * 0.06, 0.34, STONE_DARK, [2.15 + k * 0.13, (0.13 - k * 0.06) / 2, zf + 0.25]));
  // bureau d'expédition : fenêtre fleurie en façade, porte et fenêtre au bout
  farmWindow(parts, windows, 2.4, 0.8, zf + 0.004, 0.34, 0.34);
  flowerBox(parts, 2.4, 0.53, zf + 0.1, 0.44, 3);
  {
    const sub: Parts = [];
    plankDoor(sub, 0, 0.1, 0, 0.36, 0.78);
    sub.push(box(0.44, 0.1, 0.14, STONE_DARK, [0, 0.05, 0.1]));
    hood(sub, -0.26, 0.26, 1.1, 0.02, 0.2);
    eggSign(sub, 0.28, 1.5, 0.03, C.wood);
    place(parts, sub, x1, 0, cz + 0.28, Math.PI / 2);
  }
  farmWindow(parts, windows, x1 + 0.004, 0.8, cz - 0.28, 0.32, 0.32, true);
  // groupes froids sur le pignon opposé et à l'arrière
  {
    const sub: Parts = [];
    for (const z of [-0.3, 0.3]) coldUnit(sub, 0.022, z);
    place(parts, sub, x0, 0, cz, Math.PI);
  }
  for (const x of [0.85, 1.55, 2.25]) louvre(parts, x, 0.84, zb, 0.44, 0.38, Math.PI);
  for (const x of [0.95, 2.15]) ridgeVent(parts, x, roof.ridgeY, cz, 0.5);
  // piles de cageots entre les portes, puis devant
  const spots: CrateSpot[] = [];
  for (const k of [0, 1, 2]) for (const x of [0.51, 0.91, 1.49, 1.9]) spots.push([x, zf + 0.3 + (k % 2) * 0.02, 0.22 + k * 0.17, k * 0.05]);
  return spots;
}

/** Panneau de verre à montants de bois, de xa à xb et de ya à yb, sur la façade z. */
function glassFront(parts: Parts, windows: THREE.Mesh[], xa: number, xb: number, ya: number, yb: number, z: number, n: number) {
  const cx = (xa + xb) / 2;
  parts.push(box(xb - xa, yb - ya, 0.02, 0x3a332c, [cx, (ya + yb) / 2, z + 0.02]));
  windows.push(glassPane(xb - xa - 0.02, yb - ya - 0.02, [cx, (ya + yb) / 2, z + 0.036], 0, 0.014));
  for (let k = 0; k <= n; k++) parts.push(box(0.04, yb - ya + 0.02, 0.05, C.woodDark, [xa + (k * (xb - xa)) / n, (ya + yb) / 2, z + 0.045]));
  for (const y of [ya, ya + (yb - ya) * 0.72, yb]) parts.push(box(xb - xa + 0.04, 0.035, 0.045, C.woodDark, [cx, y, z + 0.045]));
}

/**
 * Niveau 6 — la maison des œufs (3 × 2 aussi) : la plateforme devenue belle demeure. Mêmes planches,
 * même pierre, mêmes bardeaux ; au centre s'avance un pavillon vitré coiffé d'un pignon à l'œuf d'or,
 * de chaque côté une aile avec sa porte coulissante, des panneaux solaires sur le toit, des fleurs.
 */
export function storeEggHouse(parts: Parts, windows: THREE.Mesh[]): CrateSpot[] {
  const GOLD = 0xe0b13f;
  const x0 = 0.13;
  const x1 = 2.87;
  const zb = 0.14;
  const zf = 1.24;
  const cx = 1.5;
  const cz = (zb + zf) / 2;
  const H = 1.4;
  const rise = 0.6;
  const roof = eggBarn(parts, { x0, x1, zb, zf, plinth: 0.22, H, rise, n: 6 });
  // le pavillon central, en avancée : murs, vitrage sur toute la façade, pignon de bois à l'œuf d'or
  const pw = 1.04;
  const [px0, px1] = [cx - pw / 2, cx + pw / 2];
  const pz = 1.52;
  parts.push(box(pw + 0.06, 0.12, pz - zf + 0.04, STONE, [cx, 0.06, (zf + pz) / 2 + 0.01]));
  parts.push(box(pw - 0.02, H - 0.12, pz - zf, BARN_CORE, [cx, (H + 0.12) / 2, (zf + pz) / 2]));
  for (const ry of [0, Math.PI]) {
    const sub: Parts = [];
    boardsX(sub, -(pz - zf) / 2, (pz - zf) / 2, 0.12, H, pw / 2 - 0.012, BARN_A, BARN_B, 0.14);
    place(parts, sub, cx, 0, (zf + pz) / 2, ry);
  }
  glassFront(parts, windows, px0 + 0.07, px1 - 0.07, 0.14, H - 0.1, pz, 4);
  for (const x of [px0, px1]) parts.push(box(0.08, H, 0.08, C.woodDark, [x, H / 2, pz]));
  // double porte vitrée : poignées dorées, seuil de pierre
  for (const s of [-1, 1]) parts.push(box(0.018, 0.2, 0.03, GOLD, [cx + s * 0.045, 0.52, pz + 0.085]));
  parts.push(box(0.6, 0.07, 0.18, STONE_DARK, [cx, 0.055, pz + 0.12]));
  const gh = 0.46;
  const gz = pz + 0.1;
  {
    const back = cz + ((zf - zb) / 2) * (1 - (gh + 0.1) / rise);
    const sub: Parts = [];
    gableRoof(sub, { cx: 0, cz: 0, y: H, w: gz - back, d: pw + 0.06, h: gh, over: 0.11, side: 0.04, a: SHINGLE_A, b: SHINGLE_B, n: 4, ridge: SHINGLE_RIDGE, rive: C.woodDark, gable: BARN_A });
    place(parts, sub, cx, 0, (gz + back) / 2, Math.PI / 2);
    boardsZ(parts, px0, px1, H - 0.02, (bx) => H + gh * (1 - (Math.abs(bx - cx) + 0.06) / (pw / 2 + 0.03)), gz - 0.004, BARN_A, BARN_B, 0.12);
    parts.push(box(pw + 0.06, 0.08, 0.05, C.woodDark, [cx, H - 0.02, gz + 0.02]));
  }
  parts.push(cyl(0.15, 0.15, 0.03, 24, C.woodDark, [cx, H + gh * 0.4, gz + 0.03], [Math.PI / 2, 0, 0]));
  parts.push(cyl(0.128, 0.128, 0.012, 24, 0xf6efe2, [cx, H + gh * 0.4, gz + 0.05], [Math.PI / 2, 0, 0]));
  parts.push(sph(0.088, 18, 14, GOLD, [cx, H + gh * 0.4, gz + 0.056], [0.8, 1.05, 0.3]));
  // les deux ailes : porte coulissante sous son auvent, sur son petit quai
  for (const s of [-1, 1]) {
    const wx = cx + s * 0.95;
    loadingDock(parts, wx - 0.4, wx + 0.4, zf + 0.03, 0.22, 0.3);
    slidingDoor(parts, wx, 0.22, zf, 0.52, 0.76);
    hood(parts, wx - 0.38, wx + 0.38, 1.3, zf + 0.02, 0.26);
    lantern(parts, windows, cx + s * 0.605, 0.82, zf + 0.022);
    for (const t of [0.44]) solarPanel(parts, roof, cx + s * 0.96, t, 0.7, 0.44);
    ridgeVent(parts, cx + s * 0.86, roof.ridgeY, cz, 0.44);
    // bacs fleuris de part et d'autre de l'entrée
    flowerBox(parts, cx + s * 0.58, 0.12, pz + 0.24, 0.36, 5 + s);
    parts.push(box(0.4, 0.09, 0.14, STONE_DARK, [cx + s * 0.58, 0.05, pz + 0.24]));
  }
  // pignons et arrière : fenêtre et grandes persiennes (le froid est sous le plancher)
  farmWindow(parts, windows, x1 + 0.004, 0.84, cz, 0.4, 0.38, true);
  louvre(parts, x0, 0.84, cz, 0.6, 0.4, -Math.PI / 2);
  for (const s of [-1, 0, 1]) louvre(parts, cx + s * 0.88, 0.84, zb, 0.52, 0.42, Math.PI);
  // l'œuf d'or dans son coquetier, au sommet
  parts.push(box(0.2, 0.1, 0.2, C.woodDark, [cx, roof.ridgeY + 0.03, cz]));
  parts.push(cyl(0.1, 0.05, 0.07, 14, IRON, [cx, roof.ridgeY + 0.115, cz]));
  parts.push(sph(0.12, 20, 16, GOLD, [cx, roof.ridgeY + 0.26, cz], [0.82, 1.12, 0.82]));
  // piles de cageots sur les quais, et deux palettes devant
  const spots: CrateSpot[] = [];
  for (const s of [-1, 1]) pallet(parts, cx + s * 1.13, 1.81, 0.68, 0.3);
  for (const k of [0, 1, 2]) for (const s of [-1, 1]) for (const o of [-0.17, 0.17]) spots.push([cx + s * 1.13 + o, 1.81, 0.11 + k * 0.17, 0]);
  for (const s of [-1, 1]) for (const k of [0, 1]) spots.push([cx + s * 1.18, zf + 0.21, 0.22 + k * 0.17, 0.04 * k]);
  return spots;
}

// ================================================================ PONDOIRS ====
// Une seule famille, qui grandit pas à pas : planches de bois et toit de bardeaux bruns à tous les
// niveaux (les mêmes que la réserve à œufs), paille dans les nids. Le niveau 2 est le pondoir simple
// mieux équipé ; le dernier, deux pondoirs dos à dos sous un toit à deux pans.
// Repères (nestPlan) : fond de nid à y = 0,42, poule et œufs au milieu de leur case. Le toit couvre
// seulement l'arrière des nids : sous l'angle de la caméra, on voit la poule qui couve et les œufs.

const NEST_TOP = 0.42;
const NEST_WOOD = C.wood;
const NEST_ALT = 0xc98f52;
const NEST_FRAME = 0x9a6a3e;

/** Toit à une pente qui descend vers +z (de y0 en z0 à y1 en z1), en rangées de bardeaux. */
function shedRoof(parts: Parts, o: { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; a: number; b: number; n?: number }) {
  const ang = Math.atan2(o.y0 - o.y1, o.z1 - o.z0);
  const L = Math.hypot(o.z1 - o.z0, o.y0 - o.y1);
  const W = o.x1 - o.x0;
  const cx = (o.x0 + o.x1) / 2;
  const t = 0.04;
  const at = (s: number, lift: number): [number, number] => [o.y0 - Math.sin(ang) * s + Math.cos(ang) * lift, o.z0 + Math.cos(ang) * s + Math.sin(ang) * lift];
  const r: V3 = [ang, 0, 0];
  const [cy, cz] = at(L / 2, t / 2);
  parts.push(box(W, t, L, o.a, [cx, cy, cz], r));
  const n = o.n ?? 4;
  for (let k = 0; k < n; k++) {
    const [y, z] = at(((k + 0.5) / n) * L, t + 0.011);
    parts.push(box(W + 0.01, 0.022, L / n + 0.008, k % 2 ? o.b : o.a, [cx, y, z], r));
    const [ly, lz] = at(((k + 1) / n) * L - 0.01, t + 0.024);
    parts.push(box(W + 0.012, 0.026, 0.02, shade(o.b, 0.82), [cx, ly, lz], r));
  }
  return { at, ang, L };
}

/** Bord des compartiments (x des cloisons, de x0 à x1). */
const nestEdges = (n: number, x0 = 0.1, x1 = 1.9) => Array.from({ length: n + 1 }, (_, i) => x0 + (i * (x1 - x0)) / n);

/**
 * Caisse des pondoirs : pieds, coffre sous les nids, joues, cloisons et toit, finie des quatre côtés.
 * `x0` et `x1` : bouts de la rangée de nids ; `zF` : devant de la caisse.
 */
function nestShell(parts: Parts, n: number, back: number, front: number, x0 = 0.1, x1 = 1.9, zF = 0.88) {
  const zB = 0.12;
  const cx = (x0 + x1) / 2;
  const L = x1 - x0;
  const roofY = (z: number) => back + ((z - 0.04) / (0.6 - 0.04)) * (front - back);
  for (const x of L > 2 ? [x0 + 0.02, cx, x1 - 0.02] : [x0 + 0.02, x1 - 0.02]) for (const z of [0.18, zF - 0.06]) parts.push(box(0.06, 0.15, 0.06, shade(NEST_FRAME, 0.8), [x, 0.075, z]));
  // coffre sous les nids
  parts.push(box(L, 0.24, zF - zB, NEST_FRAME, [cx, 0.27, (zB + zF) / 2]));
  for (const y of [0.21, 0.33]) parts.push(box(L, 0.11, 0.022, y < 0.3 ? NEST_WOOD : NEST_ALT, [cx, y, zF + 0.011]));
  // fond, joues et cloisons découpées en biais (le profil suit le toit)
  parts.push(box(L + 0.04, roofY(zB) - 0.15, 0.05, NEST_FRAME, [cx, (0.15 + roofY(zB)) / 2, zB]));
  boardsZ(parts, x0 + 0.01, x1 - 0.01, NEST_TOP, roofY(zB + 0.03) - 0.02, zB + 0.025, NEST_ALT, NEST_WOOD, 0.15);
  const side: Array<[number, number]> = [
    [zB - 0.02, 0.15],
    [zF, 0.15],
    [zF, 0.52],
    [0.52, roofY(0.52) - 0.01],
    [zB - 0.02, roofY(zB - 0.02) - 0.01],
  ];
  for (const x of [x0 - 0.015, x1 + 0.015]) parts.push(extrudeX(side, 0.05, NEST_FRAME, x));
  const top = (z: number) => Math.min(z < 0.52 ? roofY(z) - 0.02 : 0.52 + ((zF - z) / (zF - 0.52)) * (roofY(0.52) - 0.53), 0.95);
  boardsX(parts, zB, zF, 0.15, top, x1 + 0.04, NEST_WOOD, NEST_ALT, 0.15);
  // l'arrière et l'autre joue : les mêmes planches (on les voit quand le pondoir est tourné)
  const sub: Parts = [];
  boardsZ(sub, -L / 2 - 0.03, L / 2 + 0.03, 0.15, roofY(zB - 0.03) - 0.03, 0.5 - zB + 0.025, NEST_WOOD, NEST_ALT, 0.17);
  boardsX(sub, 0.5 - zF, 0.5 - zB, 0.15, (z) => top(0.5 - z), L / 2 + 0.04, NEST_WOOD, NEST_ALT, 0.15);
  place(parts, sub, cx, 0, 0.5, Math.PI);
  const div: Array<[number, number]> = [
    [zB + 0.04, NEST_TOP - 0.02],
    [zF - 0.04, NEST_TOP - 0.02],
    [zF - 0.04, 0.52],
    [0.52, roofY(0.52) - 0.04],
    [zB + 0.04, roofY(zB + 0.04) - 0.03],
  ];
  const edges = nestEdges(n, x0, x1);
  for (let i = 1; i < n; i++) parts.push(extrudeX(div, 0.035, NEST_FRAME, edges[i]));
  return shedRoof(parts, { x0: x0 - 0.08, x1: x1 + 0.08, z0: 0.0, z1: 0.62, y0: roofY(0.0) + 0.02, y1: roofY(0.62) + 0.02, a: SHINGLE_A, b: SHINGLE_B, n: 4 });
}

/** Litière de paille : tapis, creux du nid dans chaque compartiment, brins qui dépassent (nids en zc, rebord en zLip). */
function strawBed(parts: Parts, edges: number[], zc = 0.5, zLip = 0.9) {
  const n = edges.length - 1;
  parts.push(box(edges[n] - edges[0] - 0.02, 0.05, 2 * (zLip - 0.05 - zc), C.straw, [(edges[0] + edges[n]) / 2, NEST_TOP - 0.025, zc]));
  for (let i = 0; i < n; i++) {
    const cx = (edges[i] + edges[i + 1]) / 2;
    parts.push(ico(0.15, 1, 0xf2d987, [cx, NEST_TOP - 0.005, zc], [1, 0.3, 0.95]));
    parts.push(ico(0.1, 0, 0xe2c25c, [cx, NEST_TOP + 0.01, zc], [1, 0.25, 1]));
    for (let k = 0; k < 7; k++) {
      const a = rnd(i * 13 + k) * Math.PI * 2;
      const r = 0.12 + rnd(i * 7 + k * 3) * 0.06;
      parts.push(box(0.12, 0.01, 0.014, k % 2 ? 0xe9cf7a : 0xd9b85a, [cx + Math.cos(a) * r, NEST_TOP + 0.012, zc + Math.sin(a) * r * 0.9], [0, a + 1.2, 0.1]));
    }
    // brins qui pendent par-dessus le rebord
    for (let k = 0; k < 3; k++) parts.push(box(0.013, 0.12, 0.012, 0xe9cf7a, [edges[i] + 0.06 + rnd(i * 5 + k) * (edges[i + 1] - edges[i] - 0.12), NEST_TOP - 0.02, zLip + 0.012], [0.25, 0, (rnd(k + i) - 0.5) * 0.6]));
  }
}

/** Rideaux vichy noués de chaque côté des compartiments, sur leur tringle. */
function nestCurtain(parts: Parts, edges: number[], z: number) {
  const n = edges.length - 1;
  parts.push(cyl(0.012, 0.012, edges[n] - edges[0] + 0.04, 6, C.woodDark, [(edges[0] + edges[n]) / 2, 0.78, z], [0, 0, Math.PI / 2]));
  for (let i = 0; i <= n; i++)
    for (const s of [-1, 1]) {
      if ((i === 0 && s < 0) || (i === n && s > 0)) continue;
      const x = edges[i] + s * 0.06;
      for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) parts.push(box(0.045, 0.065, 0.02, (r + c) % 2 ? 0xc9574a : 0xf6f2ea, [x - 0.0225 + c * 0.045, 0.745 - r * 0.065, z + 0.005]));
      parts.push(box(0.1, 0.02, 0.03, 0xc9574a, [x, 0.55, z + 0.015]));
    }
}

/** Perchoir rond sur ses consoles, devant les nids. */
function nestPerch(parts: Parts, xa: number, xb: number, y: number, z: number, wall: number) {
  const cx = (xa + xb) / 2;
  parts.push(cyl(0.022, 0.022, xb - xa, 8, C.woodLight, [cx, y, z], [0, 0, Math.PI / 2]));
  for (const x of [xa + 0.06, cx, xb - 0.06]) parts.push(box(0.04, 0.04, z - wall + 0.02, C.woodDark, [x, y - 0.012, (z + wall) / 2 - 0.01]));
}

/** Niveau 1 — pondoir simple : caisse de planches sur petits pieds, toit de bardeaux, perchoir. */
export function nestSimple(parts: Parts, n: number) {
  nestShell(parts, n, 1.0, 0.82);
  strawBed(parts, nestEdges(n));
  parts.push(box(1.82, 0.08, 0.035, C.woodLight, [1, NEST_TOP + 0.03, 0.89]));
  // planche d'envol devant les nids
  parts.push(box(1.8, 0.03, 0.1, C.plank, [1, 0.3, 0.948]));
  for (const x of [0.2, 1.0, 1.8]) parts.push(box(0.04, 0.1, 0.06, C.woodDark, [x, 0.25, 0.925], [0.5, 0, 0]));
}

/**
 * Niveau 2 — le même pondoir, mieux équipé : un nid de plus, des poteaux d'angle et une rive sombres,
 * des rideaux vichy pour pondre au calme, un tiroir pour ramasser les œufs, un perchoir rond.
 */
export function nestCurtains(parts: Parts, n: number) {
  const roof = nestShell(parts, n, 1.04, 0.84);
  strawBed(parts, nestEdges(n));
  parts.push(box(1.82, 0.08, 0.035, C.woodLight, [1, NEST_TOP + 0.03, 0.89]));
  // rive sous le toit, sur le devant et les côtés
  const [ey, ez] = roof.at(roof.L, 0);
  parts.push(box(1.98, 0.06, 0.03, C.woodDark, [1, ey - 0.02, ez]));
  for (const x of [0.01, 1.99]) parts.push(box(0.03, 0.07, roof.L, C.woodDark, [x, ...roof.at(roof.L / 2, 0.02)], [roof.ang, 0, 0]));
  for (const x of [0.085, 1.915]) parts.push(box(0.07, 0.38, 0.05, C.woodDark, [x, 0.33, 0.9]));
  // tiroir de ramassage et ses boutons
  parts.push(box(1.6, 0.15, 0.025, C.woodLight, [1, 0.25, 0.912]));
  for (const x of [0.55, 1.45]) parts.push(sph(0.025, 6, 4, C.woodDark, [x, 0.25, 0.935]));
  nestCurtain(parts, nestEdges(n), 0.9);
  nestPerch(parts, 0.1, 1.9, 0.33, 0.975, 0.9);
}

/**
 * Niveau 3 — grand pondoir à rouleau : le pondoir du niveau 2, une case plus long. Mêmes planches, même toit
 * de bardeaux, mêmes rideaux et même perchoir ; les œufs roulent dans une gouttière à tapis jusqu'à la
 * tablette, au bout. Une seule façade : le dos se colle à un mur.
 */
export function nestRollaway(parts: Parts, plan: { n: number; x0: number; x1: number }) {
  const { n, x0, x1 } = plan;
  const cx = (x0 + x1) / 2;
  const L = x1 - x0;
  const zF = 0.77;
  const roof = nestShell(parts, n, 1.08, 0.86, x0, x1, zF);
  const edges = nestEdges(n, x0, x1);
  strawBed(parts, edges, 0.47, zF + 0.02);
  parts.push(box(L + 0.02, 0.08, 0.035, C.woodLight, [cx, NEST_TOP + 0.03, zF + 0.01]));
  // rive sous le toit et poteaux d'angle, comme au niveau 2
  const [ey, ez] = roof.at(roof.L, 0);
  parts.push(box(L + 0.18, 0.06, 0.03, C.woodDark, [cx, ey - 0.02, ez]));
  for (const x of [x0 - 0.09, x1 + 0.09]) parts.push(box(0.03, 0.07, roof.L, C.woodDark, [x, ...roof.at(roof.L / 2, 0.02)], [roof.ang, 0, 0]));
  for (const x of [x0 - 0.015, x1 + 0.015]) parts.push(box(0.07, 0.38, 0.05, C.woodDark, [x, 0.33, zF + 0.02]));
  nestCurtain(parts, edges, zF + 0.02);
  // gouttière de bois où les œufs roulent sur leur tapis, jusqu'à la tablette
  const end = x1 + 0.3;
  const gl = end - x0;
  const gx = (x0 + end) / 2;
  parts.push(box(gl, 0.02, 0.13, C.woodDark, [gx, 0.35, zF + 0.09]));
  parts.push(box(gl - 0.01, 0.01, 0.1, 0x4a4f57, [gx, 0.366, zF + 0.085]));
  for (let x = x0 + 0.06; x < end - 0.03; x += 0.1) parts.push(box(0.012, 0.005, 0.1, 0x6b7280, [x, 0.373, zF + 0.085]));
  parts.push(box(gl, 0.075, 0.02, C.woodLight, [gx, 0.375, zF + 0.16]));
  nestPerch(parts, x0, x1, 0.27, zF + 0.205, zF);
  // la tablette au bout : plateau de planches, alvéoles empilées, petit moteur du tapis
  const tx = x1 + 0.2;
  for (let i = 0; i < 4; i++) parts.push(box(0.24, 0.03, 0.165, i % 3 === 1 ? NEST_ALT : NEST_WOOD, [tx, 0.33, 0.2 + i * 0.17]));
  for (const z of [0.18, 0.72]) parts.push(box(0.045, 0.31, 0.045, C.woodDark, [tx + 0.08, 0.155, z]));
  for (let i = 0; i < 4; i++) parts.push(box(0.21, 0.022, 0.24, i % 2 ? 0xc9c0ae : 0xd9d1c0, [tx + (i % 2) * 0.006, 0.358 + i * 0.026, 0.3]));
  parts.push(box(0.12, 0.11, 0.12, 0x5b6470, [tx + 0.02, 0.4, 0.58]));
  parts.push(cyl(0.035, 0.035, 0.03, 10, 0xc9574a, [tx + 0.02, 0.4, 0.65], [Math.PI / 2, 0, 0]));
}

// ===================================================== BAIN DE POUSSIÈRE ====
// Bac de 2 × 2 : les poules s'y vautrent autour du centre (rayon 0,42), enfoncées dans le sable
// (fond du bac à y = 0,1) ; elles y entrent par-dessus la bordure.
const SAND = 0xe3cf9f;

/** Sable fin mêlé de cendre : léger dôme, plaques de cendre, cuvettes creusées, plumes. */
function sandBed(parts: Parts, slots: number) {
  parts.push(box(1.64, 0.1, 1.64, SAND, [1, 0.05, 1]));
  // plaques de cendre grise et sable remué plus clair
  for (let i = 0; i < 12; i++) {
    const x = 0.32 + rnd(i * 3) * 1.36;
    const z = 0.32 + rnd(i * 3 + 1) * 1.36;
    const col = i % 3 === 0 ? 0xb3ab9d : i % 3 === 1 ? 0xc9c1b2 : 0xeedcb2;
    const r = 0.06 + rnd(i * 3 + 2) * 0.08;
    parts.push(cyl(r, r, 0.01, 9, col, [x, 0.104, z], [0, rnd(i * 11) * 3, 0], [1, 1, 0.55 + rnd(i * 5) * 0.4]));
  }
  // cuvettes creusées là où les poules se roulent (bourrelet clair, fond plus sombre)
  for (let i = 0; i < slots; i++) {
    const a = 0.6 + (i * Math.PI * 2) / slots;
    const x = 1 + Math.sin(a) * 0.42;
    const z = 1 + Math.cos(a) * 0.42;
    parts.push(cyl(0.21, 0.23, 0.02, 12, 0xeedcb2, [x, 0.108, z]));
    parts.push(cyl(0.16, 0.16, 0.012, 12, 0xc4a874, [x, 0.115, z]));
  }
  // plumes tombées
  for (let i = 0; i < 6; i++) {
    const x = 0.3 + rnd(i * 7 + 50) * 1.4;
    const z = 0.3 + rnd(i * 7 + 51) * 1.4;
    const ry = rnd(i * 7 + 52) * 6;
    const col = [0xf6f2ea, 0xb5652e, 0x8a5a30, 0xf3e3c8][i % 4];
    parts.push(sph(0.05, 6, 3, col, [x, 0.13, z], [1, 0.12, 0.35], [0, ry, 0]));
    parts.push(box(0.11, 0.008, 0.008, 0xf3eee4, [x, 0.135, z], [0, ry, 0]));
  }
  // éclaboussures de sable autour du bac
  for (let i = 0; i < 10; i++) {
    const a = rnd(i + 90) * Math.PI * 2;
    const r = 0.95 + rnd(i + 120) * 0.12;
    parts.push(sph(0.06 + rnd(i + 140) * 0.05, 7, 3, SAND, [1 + Math.sin(a) * r, 0.012, 1 + Math.cos(a) * r], [1, 0.25, 1]));
  }
}

/** Niveau 1 — bac de vieilles traverses, sable et cendre, seau de cendre de bois. */
export function dustbathSleepers(parts: Parts, slots: number) {
  sandBed(parts, slots);
  const SLEEPER = 0x7a5a3e;
  for (const [w, d, x, z] of [
    [1.86, 0.15, 1, 0.1],
    [1.86, 0.15, 1, 1.9],
    [0.15, 1.56, 0.1, 1],
    [0.15, 1.56, 1.9, 1],
  ]) {
    parts.push(box(w, 0.17, d, SLEEPER, [x, 0.085, z]));
    // veines du bois sur le dessus et la tranche
    const along = w > d;
    for (const o of [-0.035, 0.03]) parts.push(box(along ? w - 0.1 : 0.012, 0.006, along ? 0.012 : d - 0.1, 0x5e4430, [x + (along ? 0 : o), 0.172, z + (along ? o : 0)]));
  }
  // seau de cendre posé sur la traverse du fond
  parts.push(cyl(0.11, 0.09, 0.17, 12, GALVA, [1.72, 0.255, 0.12]));
  parts.push(cyl(0.1, 0.1, 0.01, 12, 0x8e8a84, [1.72, 0.33, 0.12]));
  parts.push(box(0.2, 0.012, 0.012, GALVA_DARK, [1.72, 0.39, 0.12], [0, 0, 0]));
  for (const s of [-1, 1]) parts.push(box(0.012, 0.07, 0.012, GALVA_DARK, [1.72 + s * 0.1, 0.355, 0.12]));
  // petite pelle plantée dans le sable
  parts.push(box(0.1, 0.012, 0.13, GALVA_DARK, [0.3, 0.14, 1.62], [0.5, 0.4, 0]));
  parts.push(cyl(0.012, 0.012, 0.3, 5, C.wood, [0.36, 0.26, 1.52], [0.6, 0.4, 0]));
}

/** Niveau 2 — bain de sable couvert : bordure de galets, abri en appentis, pare-vent de planches. */
export function dustbathShelter(parts: Parts, slots: number) {
  sandBed(parts, slots);
  // bordure de galets arrondis
  let k = 0;
  for (let i = 0; i < 40; i++) {
    const t = i / 40;
    const side = Math.floor(t * 4);
    const u = (t * 4) % 1;
    const [x, z] = side === 0 ? [0.1 + u * 1.8, 0.1] : side === 1 ? [1.9, 0.1 + u * 1.8] : side === 2 ? [1.9 - u * 1.8, 1.9] : [0.1, 1.9 - u * 1.8];
    parts.push(ico(0.1 + rnd(k) * 0.03, 1, rnd(k + 1) < 0.5 ? 0xbdb2a0 : 0xa99d8a, [x, 0.08, z], [1, 0.75, 1]));
    k += 2;
  }
  // abri : poteaux, pare-vent à l'arrière, toit de bardeaux qui ne couvre que l'arrière
  for (const [x, z, h] of [
    [0.08, 0.08, 1.52],
    [1.92, 0.08, 1.52],
    [0.08, 1.2, 1.32],
    [1.92, 1.2, 1.32],
  ])
    parts.push(box(0.08, h, 0.08, TIMBER, [x, h / 2, z]));
  for (const x of [0.08, 1.92]) parts.push(box(0.06, 0.06, 1.2, TIMBER, [x, 1.36, 0.64], [-0.17, 0, 0]));
  boardsZ(parts, 0.12, 1.88, 0.16, 0.78, 0.06, C.wood, 0xc98f52, 0.16);
  parts.push(box(1.84, 0.06, 0.06, TIMBER, [1, 0.8, 0.1]));
  for (const x of [0.08, 1.92]) parts.push(box(0.05, 0.5, 0.04, TIMBER, [x, 0.42, 0.42], [-0.9, 0, 0]));
  shedRoof(parts, { x0: -0.08, x1: 2.08, z0: -0.08, z1: 1.32, y0: 1.58, y1: 1.33, a: 0x8a6a4a, b: 0x7d5f42, n: 7 });
  // panneau peint d'une plume, accroché au pare-vent
  parts.push(box(0.4, 0.2, 0.025, TRIM, [1, 0.58, 0.115]));
  parts.push(sph(0.07, 7, 4, 0xb5652e, [1, 0.58, 0.135], [1.6, 0.45, 0.2], [0, 0, 0.5]));
}

/**
 * Niveau 3 — grand bain de sable (3 × 3 cases), à ciel ouvert : bassin de pierre taillée posé sur un
 * dallage propre, sable fin ratissé en lignes régulières, cuvettes nettes, quatre buis en boule.
 */
export function dustbathBasin(parts: Parts, slots: number) {
  const C0 = 1.5;
  // dallage clair et ses joints
  parts.push(box(2.94, 0.05, 2.94, 0xd8cfbd, [C0, 0.025, C0]));
  for (const t of [0.24, 2.76]) {
    parts.push(box(2.94, 0.006, 0.02, 0xc2b8a4, [C0, 0.052, t]));
    parts.push(box(0.02, 0.006, 2.94, 0xc2b8a4, [t, 0.052, C0]));
  }
  // margelle de pierre taillée
  const M = 0.17;
  const A = 0.34;
  const B = 2.66;
  const L = B - A + M;
  for (const [w, d, x, z] of [
    [L, M, C0, A],
    [L, M, C0, B],
    [M, L, A, C0],
    [M, L, B, C0],
  ] as const) {
    parts.push(box(w, 0.17, d, 0xc9bea9, [x, 0.13, z]));
    parts.push(box(w + 0.02, 0.025, d + 0.02, 0xe2d9c6, [x, 0.22, z]));
    // joints des blocs
    const along = w > d;
    for (let k = 1; k < 5; k++) {
      const o = -L / 2 + (k * L) / 5;
      parts.push(box(along ? 0.012 : w + 0.024, 0.027, along ? d + 0.024 : 0.012, 0xb5ab97, [x + (along ? o : 0), 0.221, z + (along ? 0 : o)]));
    }
  }
  // sable fin, ratissé en lignes parallèles
  const inner = B - A - M;
  parts.push(box(inner, 0.08, inner, 0xeadcb4, [C0, 0.09, C0]));
  for (let k = 0; k < 12; k++) parts.push(box(inner - 0.04, 0.005, 0.016, 0xdccba0, [C0, 0.132, A + M / 2 + 0.1 + (k * (inner - 0.2)) / 11]));
  // cuvettes là où les poules se roulent, bien rangées
  for (let i = 0; i < slots; i++) {
    const a = 0.6 + (i * Math.PI * 2) / slots;
    const x = C0 + Math.sin(a) * 0.63;
    const z = C0 + Math.cos(a) * 0.63;
    parts.push(cyl(0.2, 0.21, 0.014, 14, 0xf1e4c0, [x, 0.136, z]));
    parts.push(cyl(0.15, 0.15, 0.01, 14, 0xcdb587, [x, 0.143, z]));
  }
  // buis en boule dans leurs pots, aux quatre coins du dallage
  for (const [x, z] of [
    [0.16, 0.16],
    [2.84, 0.16],
    [0.16, 2.84],
    [2.84, 2.84],
  ]) {
    parts.push(cyl(0.11, 0.08, 0.15, 10, 0xb9694a, [x, 0.125, z]));
    parts.push(cyl(0.115, 0.115, 0.022, 10, 0xa35a3f, [x, 0.2, z]));
    parts.push(ico(0.14, 1, 0x5f9c52, [x, 0.33, z]));
    parts.push(ico(0.08, 1, 0x74b163, [x + 0.04, 0.38, z + 0.03]));
  }
}

// ============================================================ VENTE DE POULES ====
/** Les cotes de la grange de vente : ses murs, son toit brisé, et où poser l'enseigne et le nid du faîtage. */
export interface SaleBarn {
  /** L'enseigne, sur le pignon : milieu, hauteur du milieu, façade. */
  sign: { x: number; y: number; z: number; w: number; h: number };
  /** Le nid de paille sur le faîtage, et la taille de la grande poule qui y couve. */
  nest: { x: number; y: number; z: number; r: number; hen: number };
}

/**
 * La grange où l'on vend les poules, pignon vers le trottoir (+z) : un toit brisé, de grandes portes
 * coulissantes à croisillons ouvertes sur les casiers de ponte, le comptoir sous un petit auvent, le grenier
 * à foin et sa poulie. Du bois nu au premier niveau ; la peinture rouge gagne le pignon, puis toute la
 * grange ; ensuite viennent les fanions, le lanternon et les guirlandes. Coordonnées depuis le coin
 * nord-ouest de la parcelle.
 */
export function petShopHouse(parts: Parts, windows: THREE.Mesh[], level: number, bw: number, counters: number): SaleBarn {
  const i = level - 1;
  const x0 = 0.3;
  const x1 = x0 + bw;
  const cx = x0 + bw / 2;
  const z0 = 0.2;
  const z1 = 3.0;
  const cz = (z0 + z1) / 2;
  const d = z1 - z0;
  const half = bw / 2;
  const base = 0.26;
  const y1 = [1.95, 2.0, 2.08, 2.2, 2.3][i];
  // le toit brisé : une pente raide jusqu'à la cassure, puis une pente douce jusqu'au faîtage
  const kx = half * 0.66;
  const ky = y1 + [1.12, 1.18, 1.26, 1.34, 1.42][i];
  const ridge = ky + [0.62, 0.66, 0.7, 0.75, 0.8][i];
  const WOOD: [number, number] = [C.wood, 0xc98f52];
  const RED: [number, number] = [0xb0473a, 0xa43f33];
  const [wa, wb] = level >= 3 ? RED : WOOD;
  const [ga, gb] = level >= 2 ? RED : WOOD;
  const CREAM = 0xf6efdf;
  const STRAW = 0xe6c766;
  const ROOF_A = 0x77665b;
  const ROOF_B = 0x6b5b51;
  const roofX = (y: number) => (y <= ky ? half - ((y - y1) / (ky - y1)) * (half - kx) : kx * (1 - (y - ky) / (ridge - ky)));
  const roofY = (x: number) => (Math.abs(x) >= kx ? y1 + ((half - Math.abs(x)) / (half - kx)) * (ky - y1) : ky + (1 - Math.abs(x) / kx) * (ridge - ky));

  // ------ les murs : la grande ouverture de la façade est un vrai renfoncement
  const hw = Math.max(2.5, counters * 1.15 + 1.1);
  const top = 1.5;
  const deep = 0.95;
  const zb = z1 - deep;
  parts.push(box(bw + 0.08, base, d + 0.08, STONE, [cx, base / 2, cz]));
  stones(parts, x0 - 0.04, x1 + 0.04, z0 - 0.04, z1 + 0.04, base);
  parts.push(box(bw, y1 - base, d - deep, wb, [cx, (y1 + base) / 2, (z0 + zb) / 2]));
  const sideW = (bw - hw) / 2;
  for (const s of [-1, 1]) parts.push(box(sideW, y1 - base, deep, wb, [cx + s * (hw / 2 + sideW / 2), (y1 + base) / 2, z1 - deep / 2]));
  parts.push(box(hw, y1 - top, deep, wb, [cx, (y1 + top) / 2, z1 - deep / 2]));
  const gable = new THREE.Shape();
  gable.moveTo(-half, y1);
  gable.lineTo(half, y1);
  gable.lineTo(kx, ky);
  gable.lineTo(0, ridge);
  gable.lineTo(-kx, ky);
  gable.closePath();
  parts.push(finalizeExport(new THREE.ExtrudeGeometry(gable, { depth: d, bevelEnabled: false }), gb, [cx, 0, z0]));
  // planches debout, en bas puis sur le pignon
  for (const s of [-1, 1]) boardsZ(parts, s < 0 ? x0 : cx + hw / 2, s < 0 ? cx - hw / 2 : x1, base, y1, z1, wa, wb, 0.2);
  boardsZ(parts, cx - hw / 2, cx + hw / 2, top, y1, z1, wa, wb, 0.2);
  boardsX(parts, z0, z1, base, y1, x1, wa, wb, 0.2);
  boardsZ(parts, x0, x1, y1, (x) => Math.max(y1 + 0.02, Math.min(roofY(x - cx - 0.1), roofY(x - cx + 0.1)) - 0.01), z1, ga, gb, 0.2);
  // les chants peints : angles, bandeau entre la grange et son pignon, bas de mur
  for (const [x, z] of [
    [x0, z1],
    [x1, z1],
    [x1, z0],
  ])
    parts.push(box(0.13, y1 - base - 0.14, 0.13, CREAM, [x, (y1 + base - 0.14) / 2, z]));
  // (tout s'arrête sous les pans du toit : rien ne perce les bardeaux)
  parts.push(box(bw - 0.12, 0.1, 0.05, CREAM, [cx, y1 + 0.01, z1 + 0.04]), box(0.05, 0.1, d + 0.1, CREAM, [x1 + 0.04, y1 - 0.2, cz]));

  // ------ dans l'ouverture : deux rangs de casiers de ponte garnis de paille, leurs œufs, la réserve de grain
  const back = zb + 0.012;
  parts.push(box(hw, top - base, 0.02, 0x5b4230, [cx, (top + base) / 2, back]));
  for (const s of [-1, 1]) parts.push(box(0.02, top - base, deep, 0x6b4f39, [cx + s * (hw / 2 - 0.01), (top + base) / 2, z1 - deep / 2]));
  parts.push(box(hw, 0.02, deep, 0xcaa56c, [cx, base + 0.01, z1 - deep / 2]));
  const cells = Math.max(3, Math.round((hw - 0.3) / 0.56));
  const cw = (hw - 0.3) / cells;
  const EGGS = [0xd9a57a, 0xf3e6d2, 0xc98a5a, 0xa9cfc2];
  const cd = 0.42;
  // (tout devant et au ras du sol : c'est ce qu'on voit d'en haut, entre l'auvent et le comptoir)
  const zc = z1 - 0.08 - cd / 2;
  for (const [r, y] of [0.31, 0.74].entries()) {
    parts.push(box(hw - 0.24, 0.045, cd, 0xb98a55, [cx, y, zc]), box(hw - 0.24, 0.1, 0.03, 0xd9ad74, [cx, y + 0.05, zc + cd / 2]));
    for (let k = 0; k <= cells; k++) parts.push(box(0.035, 0.4, cd, 0xc99a62, [cx - (hw - 0.3) / 2 + k * cw, y + 0.2, zc]));
    for (let k = 0; k < cells; k++) {
      const x = cx - (hw - 0.3) / 2 + (k + 0.5) * cw;
      parts.push(ico(cw * 0.44, 1, k % 2 ? STRAW : 0xd9b655, [x, y + 0.08, zc + 0.02], [1, 0.42, 0.72]));
      const n = 1 + ((k + r) % 3);
      for (let e = 0; e < n; e++) parts.push(sph(0.058, 8, 6, EGGS[(k * 2 + r + e) % 4], [x + (e - (n - 1) / 2) * 0.115, y + 0.19, zc + 0.05 + (e % 2) * 0.05], [0.82, 1, 0.82]));
    }
  }
  parts.push(box(hw - 0.2, 0.045, cd + 0.04, 0xb98a55, [cx, 1.18, zc]));

  // ------ les portes coulissantes, ouvertes de part et d'autre, pendues à leur rail
  parts.push(box(bw - 0.3, 0.05, 0.05, IRON, [cx, top + 0.1, z1 + 0.1]));
  const dw = Math.min(1.12, sideW - 0.16);
  const dh = 1.26;
  const door = (x: number) => {
    const y = base + 0.03 + dh / 2;
    parts.push(box(dw, dh, 0.045, level >= 3 ? 0x97382e : RED[0], [x, y, z1 + 0.075]));
    for (const s of [-1, 1]) {
      parts.push(box(0.09, dh, 0.03, CREAM, [x + s * (dw / 2 - 0.045), y, z1 + 0.108]), box(dw, 0.09, 0.03, CREAM, [x, y + s * (dh / 2 - 0.045), z1 + 0.108]));
      const a = Math.atan2(dh - 0.18, dw - 0.18);
      parts.push(box(Math.hypot(dw - 0.18, dh - 0.18), 0.08, 0.022, CREAM, [x, y, z1 + 0.105 + s * 0.002], [0, 0, s * a]));
      parts.push(box(0.05, 0.16, 0.03, IRON, [x + s * dw * 0.3, y + dh / 2 + 0.03, z1 + 0.115]));
    }
  };
  for (const s of [-1, 1]) door(cx + s * (hw / 2 + sideW / 2 + 0.02));
  // le cadre de l'ouverture
  for (const s of [-1, 1]) parts.push(box(0.1, top - base, 0.05, CREAM, [cx + s * (hw / 2 + 0.01), (top + base) / 2, z1 + 0.035]));

  // ------ le petit auvent rayé, au-dessus du comptoir
  const awLen = hw + 0.3;
  const stripes = Math.round(awLen / 0.28) | 1;
  const awW = awLen / stripes;
  const ya = y1 - 0.07;
  const drop = 0.24;
  const out = 0.72;
  for (let k = 0; k < stripes; k++) {
    const x = cx - awLen / 2 + (k + 0.5) * awW;
    const c = k % 2 ? 0xfbf5e6 : 0xf0b840;
    parts.push(box(awW, 0.03, Math.hypot(out, drop), c, [x, ya - drop / 2, z1 + 0.05 + out / 2], [Math.atan2(drop, out), 0, 0]));
    // (le bord festonné)
    parts.push(box(awW, 0.08, 0.022, c, [x, ya - drop - 0.03, z1 + 0.05 + out]), cyl(awW / 2, awW / 2, 0.022, 12, c, [x, ya - drop - 0.07, z1 + 0.05 + out], [Math.PI / 2, 0, 0], [1, 1, 0.8]));
  }
  for (const s of [-1, 1]) parts.push(box(0.035, 0.035, Math.hypot(out, 0.42), IRON, [cx + s * (awLen / 2 - 0.05), ya - 0.42, z1 + 0.06 + out / 2], [-Math.atan2(0.3, out), 0, 0]));

  // ------ le comptoir de planches, le trébuchet, un panier d'œufs et un carton prêt à partir
  const cl = counters * 1.15 + 0.7;
  const kz = z1 + 0.72;
  parts.push(box(cl, 0.62, 0.42, C.wood, [cx, 0.37, kz]));
  for (let k = 0; k < Math.floor(cl / 0.26); k++) parts.push(box(0.012, 0.6, 0.426, 0xb07f4a, [cx - cl / 2 + 0.13 + k * 0.26, 0.37, kz]));
  parts.push(box(cl + 0.14, 0.05, 0.52, 0xe0b98a, [cx, 0.705, kz]));
  const sx = cx - cl / 2 + 0.3;
  parts.push(cyl(0.11, 0.13, 0.04, 12, 0x8e939b, [sx, 0.75, kz]), cyl(0.02, 0.02, 0.12, 6, 0x8e939b, [sx, 0.82, kz]), box(0.3, 0.02, 0.2, 0xc9ccd1, [sx, 0.88, kz]));
  const ex = cx + cl / 2 - 0.3;
  parts.push(box(0.36, 0.22, 0.28, 0xc9a26b, [ex, 0.84, kz]), box(0.37, 0.012, 0.1, 0xb48c58, [ex, 0.96, kz - 0.07], [0.5, 0, 0]), box(0.37, 0.012, 0.1, 0xb48c58, [ex, 0.96, kz + 0.07], [-0.5, 0, 0]));
  parts.push(cyl(0.15, 0.11, 0.12, 12, 0xb07f4a, [cx, 0.79, kz]), cyl(0.155, 0.155, 0.025, 12, 0xd2a26a, [cx, 0.85, kz]));
  for (let k = 0; k < 6; k++) parts.push(sph(0.045, 7, 5, EGGS[k % 4], [cx + Math.cos(k * 1.05) * (k ? 0.08 : 0), 0.885, kz + Math.sin(k * 1.05) * (k ? 0.08 : 0)], [0.82, 1, 0.82]));

  // ------ devant la porte de droite, les caisses à claire-voie garnies de paille ; à gauche, sacs et cartons
  const crate = (x: number, y: number, z: number, ry: number) => {
    const w = 0.58;
    const h = 0.34;
    const e = 0.42;
    const cs = Math.cos(ry);
    const sn = Math.sin(ry);
    const at = (u: number, v: number, o: number): V3 => [x + u * cs + o * sn, y + v, z - u * sn + o * cs];
    parts.push(box(w - 0.04, 0.03, e - 0.04, 0xa8794a, at(0, 0.03, 0), [0, ry, 0]), box(w - 0.08, h * 0.5, e - 0.08, STRAW, at(0, h * 0.34, 0), [0, ry, 0]));
    for (const u of [-1, 1]) for (const o of [-1, 1]) parts.push(box(0.045, h, 0.045, 0x9a6d40, at(u * (w / 2 - 0.022), h / 2, o * (e / 2 - 0.022)), [0, ry, 0]));
    for (const v of [0.06, 0.18, 0.31]) {
      for (const o of [-1, 1]) parts.push(box(w, 0.055, 0.02, v > 0.3 ? 0xd9ad74 : 0xcb9c62, at(0, v, (o * e) / 2), [0, ry, 0]));
      for (const u of [-1, 1]) parts.push(box(0.02, 0.055, e, v > 0.3 ? 0xd9ad74 : 0xcb9c62, at((u * w) / 2, v, 0), [0, ry, 0]));
    }
  };
  const px = x1 - 0.42;
  crate(px, 0.06, z1 + 0.5, 0.06);
  crate(px + 0.03, 0.4, z1 + 0.5, -0.14);
  if (level >= 2) crate(px - 0.62, 0.06, z1 + 0.42, -0.08);
  if (level >= 4) crate(px - 0.01, 0.74, z1 + 0.5, 0.1);
  const lx = x0 + 0.5;
  parts.push(box(0.8, 0.08, 0.6, 0x9a7a52, [lx, 0.1, z1 + 0.5]));
  for (const [dx, dz, y, c] of [
    [-0.18, -0.1, 0.24, 0xe9dfc8],
    [0.2, -0.08, 0.24, 0xd8c08a],
    [0.02, 0.14, 0.24, 0xe9dfc8],
    [0, -0.02, 0.44, 0xd8c08a],
  ] as const)
    parts.push(ico(0.2, 1, c, [lx + dx, y, z1 + 0.5 + dz], [1, 0.62, 0.72]));
  for (const [dx, y, r] of [
    [0, 0.19, 0],
    [0.04, 0.45, 0.3],
  ] as const) {
    parts.push(box(0.42, 0.26, 0.34, 0xc9a26b, [lx - 0.1 + dx, y, z1 + 1.12], [0, r, 0]));
    parts.push(box(0.43, 0.012, 0.05, 0xe9dcb8, [lx - 0.1 + dx, y + 0.13, z1 + 1.12], [0, r, 0]));
  }

  // ------ côté parcs : une seule fenêtre fleurie, et des bottes de paille contre le mur
  farmWindow(parts, windows, x1 + 0.022, 1.18, cz + 0.45, 0.62, 0.6, true);
  parts.push(box(0.15, 0.1, 0.72, 0x2f6f4e, [x1 + 0.11, 0.79, cz + 0.45]));
  for (let k = 0; k < 6; k++) parts.push(ico(0.06, 0, k % 2 ? 0x6ea84f : [0xe85d75, 0xf5c542, 0xfaf6ee][(k >> 1) % 3], [x1 + 0.12, 0.88, cz + 0.45 - 0.3 + k * 0.12]));
  const bale = (y: number, z: number) => parts.push(box(0.34, 0.27, 0.56, C.straw, [x1 + 0.24, y, z]), box(0.346, 0.275, 0.025, 0xc9a648, [x1 + 0.24, y, z - 0.13]), box(0.346, 0.275, 0.025, 0xc9a648, [x1 + 0.24, y, z + 0.13]));
  bale(0.2, z0 + 0.42);
  if (level >= 2) bale(0.2, z0 + 1.0), bale(0.475, z0 + 0.7);

  // ------ le toit brisé, en rangs de bardeaux, ses rives peintes
  const zFront = z1 + 0.32;
  const zBack = z0 - 0.12;
  const RW = zFront - zBack;
  const rz = (zFront + zBack) / 2;
  const pan = (ax: number, ay: number, bx: number, by: number, n: number) => {
    // du bas (a) vers le haut (b), à droite ; l'autre côté est son reflet
    const len = Math.hypot(ax - bx, ay - by);
    const ux = (ax - bx) / len;
    const uy = (ay - by) / len;
    const th = Math.atan2(uy, ux);
    const at = (s: number, lift: number): [number, number] => [bx + ux * s - uy * lift, by + uy * s + ux * lift];
    for (const s of [1, -1]) {
      const r: V3 = [0, 0, s * th];
      const put = (w: number, h: number, dz: number, c: number, u: number, lift: number, z = rz) => {
        const [x, y] = at(u, lift);
        parts.push(box(w, h, dz, c, [cx + s * x, y, z], r));
      };
      put(len, 0.05, RW, ROOF_B, len / 2, 0.025);
      for (let k = 0; k < n; k++) {
        put(len / n + 0.01, 0.024, RW + 0.01, k % 2 ? ROOF_B : ROOF_A, ((k + 0.5) / n) * len, 0.062);
        put(0.024, 0.03, RW + 0.012, shade(ROOF_B, 0.8), ((k + 1) / n) * len - 0.012, 0.078);
      }
      for (const z of [zFront + 0.02, zBack - 0.02]) put(len + 0.05, 0.15, 0.05, CREAM, len / 2, 0.03, z);
    }
  };
  const low = 0.24;
  const lk = (half - kx) / (ky - y1);
  pan(half + low * lk, y1 - low, kx, ky, 6);
  const uk = kx / (ridge - ky);
  pan(kx + 0.07 * uk, ky - 0.07, 0, ridge, 6);
  parts.push(box(0.2, 0.08, RW + 0.05, 0x4f423a, [cx, ridge + 0.075, rz]));

  // ------ le grenier à foin : fermé au début, puis ouvert sur la paille, sous la potence et sa poulie
  const signH = [0.52, 0.54, 0.58, 0.62, 0.66][i];
  const signY = y1 + 0.16 + signH / 2;
  const ly0 = signY + signH / 2 + 0.16;
  const lh = Math.min(0.78, ridge - ly0 - 0.32);
  const lw = 0.86;
  const lz = z1 + 0.03;
  for (const s of [-1, 1]) parts.push(box(0.08, lh + 0.14, 0.05, CREAM, [cx + s * (lw / 2 + 0.03), ly0 + lh / 2, lz + 0.015]));
  for (const s of [-1, 1]) parts.push(box(lw + 0.14, 0.08, 0.05, CREAM, [cx, ly0 + lh / 2 + s * (lh / 2 + 0.03), lz + 0.015]));
  if (level === 1) {
    parts.push(box(lw, lh, 0.03, RED[0], [cx, ly0 + lh / 2, lz]));
    for (const s of [-1, 1]) parts.push(box(Math.hypot(lw, lh), 0.07, 0.02, CREAM, [cx, ly0 + lh / 2, lz + 0.022 + s * 0.002], [0, 0, s * Math.atan2(lh, lw)]));
  } else {
    parts.push(box(lw, lh, 0.02, 0x3a2a20, [cx, ly0 + lh / 2, lz]));
    // la paille déborde
    for (const [dx, dy, r] of [
      [-0.26, 0.1, 0.2],
      [0.02, 0.13, 0.25],
      [0.27, 0.09, 0.19],
      [-0.12, 0.27, 0.17],
      [0.15, 0.26, 0.16],
    ])
      parts.push(ico(r, 1, dx > 0 ? STRAW : 0xd9b655, [cx + dx, ly0 + dy, lz + 0.03], [1, 0.72, 0.55]));
    for (const [dx, a] of [
      [-0.3, 0.5],
      [-0.05, -0.2],
      [0.2, 0.3],
      [0.34, -0.5],
    ])
      parts.push(box(0.02, 0.2, 0.02, 0xf0d98a, [cx + dx, ly0 + 0.06, lz + 0.15], [0.3, 0, a]));
    // (les deux volets, rabattus sur le pignon)
    const vw = Math.min(0.4, roofX(ly0 + lh) - lw / 2 - 0.2);
    if (vw > 0.2)
      for (const s of [-1, 1]) parts.push(box(vw, lh, 0.03, level >= 3 ? 0x97382e : RED[0], [cx + s * (lw / 2 + 0.09 + vw / 2), ly0 + lh / 2, lz + 0.02]), box(Math.hypot(vw, lh) - 0.06, 0.05, 0.02, CREAM, [cx + s * (lw / 2 + 0.09 + vw / 2), ly0 + lh / 2, lz + 0.042], [0, 0, s * Math.atan2(lh, vw)]));
    // (la potence et sa poulie, crochet remonté : rien ne pend devant l'enseigne)
    const by = ly0 + lh + 0.17;
    parts.push(box(0.1, 0.1, 0.56, TIMBER, [cx, by, z1 + 0.26]), cyl(0.07, 0.07, 0.035, 12, IRON, [cx, by - 0.11, z1 + 0.44], [0, 0, Math.PI / 2]), cyl(0.01, 0.01, 0.12, 5, 0xd8c6a0, [cx, by - 0.2, z1 + 0.5]), box(0.03, 0.05, 0.03, IRON, [cx, by - 0.28, z1 + 0.5]));
  }

  // ------ deux lanternes d'écurie de part et d'autre de l'ouverture (allumées le soir)
  if (level >= 2)
    for (const s of [-1, 1]) {
      const x = cx + s * (awLen / 2 + 0.16);
      parts.push(box(0.03, 0.03, 0.2, IRON, [x, y1 - 0.1, z1 + 0.12]), box(0.13, 0.025, 0.13, IRON, [x, y1 - 0.13, z1 + 0.22]), box(0.13, 0.025, 0.13, IRON, [x, y1 - 0.35, z1 + 0.22]));
      const m = glassPane(0.1, 0.18, [x, y1 - 0.24, z1 + 0.22], 0, 0.1);
      windows.push(m);
    }

  // ------ le lanternon à persiennes et sa girouette, à l'arrière du faîtage
  if (level >= 4) {
    const k = level === 5 ? 1.12 : 1;
    const lzc = z0 + 0.36;
    const yb = ridge - 0.12;
    parts.push(box(0.72 * k, 0.72 * k, 0.72 * k, RED[1], [cx, yb + 0.36 * k, lzc]));
    for (const v of [0.24, 0.36, 0.48, 0.6]) parts.push(box(0.74 * k, 0.05, 0.74 * k, CREAM, [cx, yb + v * k, lzc]));
    for (const u of [-1, 1]) for (const o of [-1, 1]) parts.push(box(0.09, 0.74 * k, 0.09, CREAM, [cx + u * 0.36 * k, yb + 0.37 * k, lzc + o * 0.36 * k]));
    parts.push(cone(0.68 * k, 0.5 * k, 4, ROOF_A, [cx, yb + 0.98 * k, lzc], [0, Math.PI / 4, 0]));
    weathervane(parts, cx, yb + 1.2 * k, lzc, 1.15);
  }

  // ------ le nid de paille du faîtage : la grande poule vient s'y asseoir (voir petShopModel)
  const hen = [2.3, 2.6, 2.95, 3.3, 3.7][i];
  const r = hen * 0.215;
  // (posé tout entier sur le toit, sans déborder du pignon)
  const nz = z1 + 0.2 - r;
  const ny = ridge + 0.1;
  parts.push(cyl(r * 0.98, r * 0.8, 0.5, 18, 0xc9a648, [cx, ny - 0.18, nz]));
  for (let k = 0; k < 18; k++) {
    const a = (k / 18) * Math.PI * 2;
    parts.push(ico(r * 0.26, 1, k % 3 ? STRAW : 0xd2ad4e, [cx + Math.cos(a) * r * 0.92, ny + 0.03 + rnd(k) * 0.05, nz + Math.sin(a) * r * 0.92], [1.15, 0.72, 1.15], [0, -a, 0]));
    const b = a + rnd(k + 40) * 0.4;
    parts.push(box(r * 0.62, 0.02, 0.02, k % 2 ? 0xf0d98a : 0xb8923c, [cx + Math.cos(b) * r * 1.04, ny + 0.02 + rnd(k + 9) * 0.1, nz + Math.sin(b) * r * 1.04], [0, -b + 1.2 + rnd(k + 3) * 0.7, (rnd(k + 6) - 0.5) * 0.7]));
  }
  return {
    sign: { x: cx, y: signY, z: z1 + 0.06, w: Math.min(2 * roofX(signY + signH / 2) - 0.72, [3.5, 3.8, 4.1, 4.4, 4.7][i]), h: signH },
    nest: { x: cx, y: ny + 0.06, z: nz, r, hen },
  };
}

// ============================================================== COMPOST ====
/** Rayon de la butte de compost (mètres) ; sa hauteur vaut 1 avant mise à l'échelle par le rendu. */
const HEAP_R = 0.74;
/** Profil de la butte : bombée au sommet, évasée au pied. */
const heapY = (r: number) => Math.pow(Math.max(0, 1 - (r / HEAP_R) ** 2), 0.62);

/**
 * Le tas de compost : une vraie butte de terre bosselée (terreau sombre, plaques de paille et de
 * feuilles décomposées), couverte de feuilles mortes, de branchages, d'épluchures et de vers.
 * Tout repose sur la surface de la butte, à des hauteurs différentes : rien n'est coplanaire.
 */
export function compostHeap() {
  const base = new THREE.SphereGeometry(1, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2);
  const g = base.toNonIndexed();
  base.dispose();
  const pos = g.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const a = Math.atan2(v.z, v.x);
    const r0 = Math.hypot(v.x, v.z);
    // bosses : quelques ondulations irrégulières autour et sur le dessus
    const bump = 1 + 0.07 * Math.sin(a * 3 + 1.3) + 0.05 * Math.sin(a * 7 + r0 * 5) + 0.04 * Math.cos(a * 5 - 0.7);
    const r = r0 * HEAP_R * bump;
    pos.setXYZ(i, Math.cos(a) * r, heapY(r0 * HEAP_R) * (1 + 0.08 * Math.sin(a * 4 + r0 * 6)), Math.sin(a) * r);
  }
  g.computeVertexNormals();
  // couleurs par facette : terreau, terre plus claire, paille et feuilles décomposées
  const col = new Float32Array(pos.count * 3);
  const tones = [0x4a3422, 0x553c27, 0x3f2c1c, 0x6b4f30, 0x7a6236];
  const c = new THREE.Color();
  for (let f = 0; f < pos.count; f += 3) {
    const k = Math.floor(rnd(f * 0.37 + 11) * 10);
    c.set(tones[k < 4 ? 0 : k < 6 ? 1 : k < 8 ? 2 : k < 9 ? 3 : 4]);
    for (let j = 0; j < 3; j++) c.toArray(col, (f + j) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  const p: Parts = [g];
  /** Point de la surface (rayon r, angle a) légèrement au-dessus de la butte. */
  const on = (r: number, a: number, lift = 0.035): V3 => [Math.cos(a) * r, heapY(r) + lift, Math.sin(a) * r];
  /** Inclinaison qui couche un objet sur la pente de la butte. */
  const tilt = (r: number, a: number): V3 => {
    const slope = Math.atan2(heapY(Math.max(0, r - 0.05)) - heapY(r + 0.05), 0.1);
    return [Math.sin(a) * slope * 0.8, -a, -Math.cos(a) * slope * 0.8];
  };
  // feuilles mortes et vertes
  const LEAVES = [0xc98a3a, 0xb5652e, 0x9c7a3a, 0x7fb35a, 0x8a5a30, 0xd9a14a];
  for (let i = 0; i < 26; i++) {
    const r = rnd(i * 3 + 1) * HEAP_R * 0.92;
    const a = rnd(i * 3 + 2) * Math.PI * 2;
    const [tx, , tz] = tilt(r, a);
    p.push(sph(0.06 + rnd(i) * 0.03, 6, 3, LEAVES[i % LEAVES.length], on(r, a, 0.03 + (i % 3) * 0.012), [1, 0.18, 0.55], [tx, rnd(i * 7) * 6, tz]));
  }
  // branchages : brindilles couchées sur la butte, quelques-unes fourchues
  for (let i = 0; i < 9; i++) {
    const r = 0.12 + rnd(i * 5 + 40) * HEAP_R * 0.7;
    const a = rnd(i * 5 + 41) * Math.PI * 2;
    const len = 0.28 + rnd(i * 5 + 42) * 0.26;
    const [x, y, z] = on(r, a, 0.05);
    const ry = rnd(i * 5 + 43) * Math.PI;
    const [tx, , tz] = tilt(r, a);
    p.push(cyl(0.014, 0.02, len, 5, i % 2 ? 0x6b4a2f : 0x8a6a4a, [x, y, z], [tx, ry, Math.PI / 2 + tz]));
    if (i % 3 === 0) p.push(cyl(0.008, 0.012, len * 0.45, 4, 0x6b4a2f, [x + Math.cos(ry) * len * 0.18, y + 0.03, z - Math.sin(ry) * len * 0.18], [0.5, ry + 0.6, Math.PI / 2]));
  }
  // épluchures, trognon, coquilles d'œufs, brins de paille
  const PEEL = [0xe39b3a, 0x8cc063, 0xd9534f, 0xf3e3b0];
  for (let i = 0; i < 9; i++) {
    const r = rnd(i * 7 + 70) * HEAP_R * 0.75;
    const a = rnd(i * 7 + 71) * Math.PI * 2;
    const [tx, , tz] = tilt(r, a);
    if (i % 3 === 2) p.push(sph(0.04, 7, 4, 0xf6efe2, on(r, a, 0.04), [1, 0.55, 1], [tx, 0, tz]));
    else p.push(box(0.12, 0.03, 0.06, PEEL[i % PEEL.length], on(r, a, 0.04), [tx, rnd(i) * 6, tz]));
  }
  for (let i = 0; i < 14; i++) {
    const r = rnd(i * 11 + 90) * HEAP_R * 0.9;
    const a = rnd(i * 11 + 91) * Math.PI * 2;
    const [tx, , tz] = tilt(r, a);
    p.push(box(0.16, 0.012, 0.014, i % 2 ? 0xe9cf7a : 0xd9b85a, on(r, a, 0.03), [tx, rnd(i * 3) * 6, tz]));
  }
  // vers de terre qui sortent du terreau
  for (let i = 0; i < 4; i++) {
    const r = 0.15 + rnd(i * 13 + 120) * 0.4;
    const a = rnd(i * 13 + 121) * Math.PI * 2;
    const [x, y, z] = on(r, a, 0.02);
    p.push(cyl(0.02, 0.016, 0.12, 6, 0xc9737a, [x, y + 0.03, z], [0.5, a, 0.6]));
    p.push(sph(0.02, 6, 4, 0xd88a90, [x + 0.03, y + 0.075, z], [1, 1, 1]));
  }
  return merge(p);
}

/** Niveau 1 — tas de compost entre trois palettes, fourche, arrosoir. */
export function compostPallets(parts: Parts) {
  parts.push(box(1.84, 0.03, 1.84, 0x6b5236, [1, 0.015, 1]));
  // quelques mottes de terre tombées devant le tas
  for (let i = 0; i < 5; i++) parts.push(ico(0.05 + rnd(i + 3) * 0.04, 0, 0x4a3422, [0.4 + rnd(i) * 1.2, 0.05, 1.7 + rnd(i + 9) * 0.15], [1, 0.7, 1]));
  // une palette : planches horizontales à claire-voie sur trois montants
  const PAL = 0xc9a26c;
  const palletZ = (z: number) => {
    for (const x of [0.16, 1.0, 1.84]) parts.push(box(0.09, 0.56, 0.09, 0xa8825a, [x, 0.28, z]));
    for (let y = 0.08; y < 0.56; y += 0.13) parts.push(box(1.78, 0.085, 0.03, PAL, [1, y, z + 0.06]));
  };
  const palletX = (x: number, s: number) => {
    for (const z of [0.2, 1.0, 1.8]) parts.push(box(0.09, 0.56, 0.09, 0xa8825a, [x, 0.28, z]));
    for (let y = 0.08; y < 0.56; y += 0.13) parts.push(box(0.03, 0.085, 1.7, PAL, [x + s * 0.06, y, 1.0]));
  };
  palletZ(0.14);
  palletX(0.14, -1);
  palletX(1.86, 1);
  // planche basse à l'avant, fourche appuyée, arrosoir
  parts.push(box(1.6, 0.1, 0.04, PAL, [1, 0.06, 1.84]));
  parts.push(cyl(0.016, 0.016, 1.0, 6, C.wood, [1.97, 0.5, 1.45], [0.25, 0, -0.22]));
  parts.push(box(0.05, 0.03, 0.16, GALVA_DARK, [2.07, 0.04, 1.58]));
  for (const dx of [-0.05, 0, 0.05]) parts.push(box(0.012, 0.012, 0.2, GALVA_DARK, [2.07 + dx, 0.03, 1.68]));
  parts.push(cyl(0.09, 0.1, 0.18, 10, 0x5aa36b, [0.18, 0.12, 1.95]));
  parts.push(cyl(0.018, 0.024, 0.2, 6, 0x5aa36b, [0.32, 0.18, 1.95], [0, 0, -1.0]));
  parts.push(box(0.025, 0.1, 0.12, 0x4a8a58, [0.18, 0.26, 1.95]));
}

/** Niveau 2 — composteur en bois à lattes, couvercle relevé, trappe de récolte, seau d'épluchures. */
export function compostBin(parts: Parts) {
  const WOOD = 0x8a6a4a;
  const LATH = 0xb08458;
  parts.push(box(1.84, 0.03, 1.84, 0x6b5236, [1, 0.015, 1]));
  for (const [x, z] of [
    [0.14, 0.14],
    [1.86, 0.14],
    [0.14, 1.86],
    [1.86, 1.86],
  ])
    parts.push(box(0.1, 0.7, 0.1, WOOD, [x, 0.35, z]));
  for (let y = 0.08; y < 0.66; y += 0.11) {
    parts.push(box(1.66, 0.08, 0.035, LATH, [1, y, 0.12]));
    parts.push(box(0.035, 0.08, 1.66, LATH, [0.12, y, 1]));
    parts.push(box(0.035, 0.08, 1.66, LATH, [1.88, y, 1]));
    // façade : planches amovibles, sauf la trappe de récolte en bas
    if (y > 0.2) parts.push(box(1.66, 0.08, 0.035, LATH, [1, y, 1.88]));
  }
  parts.push(box(0.5, 0.17, 0.03, WOOD, [1, 0.12, 1.92]));
  parts.push(box(0.1, 0.03, 0.04, IRON, [1, 0.17, 1.945]));
  // terreau mûr qui s'échappe de la trappe, grouillant de vers
  parts.push(sph(0.3, 12, 6, 0x3f2c1c, [1, 0.03, 1.98], [1, 0.4, 0.62]));
  for (const [x, a] of [
    [0.9, 0.4],
    [1.12, 1.9],
  ])
    parts.push(cyl(0.018, 0.018, 0.14, 5, 0xc9737a, [x, 0.07, 2.02], [0, a, 1.5]));
  // couvercle relevé contre le fond, pentures
  parts.push(box(1.8, 0.05, 0.92, WOOD, [1, 0.98, 0.0], [-1.25, 0, 0]));
  for (const x of [0.4, 1.0, 1.6]) parts.push(box(0.06, 0.06, 0.88, 0x6b4f37, [x, 0.99, 0.03], [-1.25, 0, 0]));
  for (const x of [0.5, 1.5]) parts.push(box(0.1, 0.03, 0.06, IRON, [x, 0.7, 0.12]));
  // seau d'épluchures à côté
  parts.push(cyl(0.12, 0.1, 0.2, 12, 0xe0e4e8, [1.92, 0.1, 2.0]));
  for (const [x, z, c] of [
    [1.88, 1.97, 0xe39b3a],
    [1.96, 2.03, 0x8cc063],
    [1.93, 1.95, 0xd9534f],
  ] as const)
    parts.push(box(0.08, 0.03, 0.05, c, [x, 0.21, z], [0, x * 7, 0]));
}

// ============================================================= POUSSINIÈRE ====
/** Mangeoire à poussins : assiette rouge à fentes sous une petite trémie transparente. */
function chickFeeder(parts: Parts, x: number, z: number, r: number) {
  parts.push(cyl(r, r + 0.02, 0.05, 14, 0xc8433a, [x, 0.05, z]));
  parts.push(cyl(r - 0.03, r - 0.03, 0.012, 14, 0xd9b35a, [x, 0.078, z]));
  for (let k = 0; k < 6; k++) parts.push(box(0.012, 0.03, r * 0.9, 0xa8352d, [x, 0.09, z], [0, (k / 6) * Math.PI, 0]));
  parts.push(cyl(r * 0.5, r * 0.62, 0.17, 12, 0xeadfc0, [x, 0.17, z]));
  parts.push(cyl(r * 0.54, r * 0.54, 0.025, 12, 0xc8433a, [x, 0.265, z]));
}

/** Abreuvoir à poussins : coupelle bleue et bonbonne retournée. */
function chickDrinker(parts: Parts, x: number, z: number, r: number) {
  parts.push(cyl(r, r + 0.02, 0.045, 14, 0x2f7fc1, [x, 0.045, z]));
  parts.push(cyl(r - 0.025, r - 0.025, 0.01, 14, 0x9fd4f5, [x, 0.07, z]));
  parts.push(cyl(r * 0.5, r * 0.56, 0.2, 12, 0xcfe6f5, [x, 0.17, z]));
  parts.push(sph(r * 0.5, 10, 6, 0xcfe6f5, [x, 0.27, z], [1, 0.55, 1]));
  parts.push(cyl(r * 0.2, r * 0.2, 0.03, 8, 0x2f7fc1, [x, 0.32, z]));
}

/** Cabane des poussins : une poussinière en miniature, tuiles rouges et porte ronde vers le parc. */
function chickHut(parts: Parts, x: number, z: number, k: number) {
  const s: Parts = [];
  s.push(box(0.56, 0.04, 0.46, C.woodDark, [0, 0.02, 0]));
  s.push(box(0.5, 0.28, 0.4, HONEY, [0, 0.17, 0]));
  boardsZ(s, -0.25, 0.25, 0.04, 0.31, 0.2, HONEY, HONEY_DARK, 0.084);
  boardsX(s, -0.2, 0.2, 0.04, 0.31, 0.25, HONEY, HONEY_DARK, 0.1);
  for (const sx of [-0.25, 0.25]) s.push(box(0.03, 0.27, 0.03, SHOP_GREEN, [sx, 0.175, 0.215]));
  // porte ronde : fond sombre et encadrement vert
  s.push(cyl(0.125, 0.125, 0.012, 16, SHOP_GREEN, [0, 0.17, 0.226], [Math.PI / 2, 0, 0]));
  s.push(box(0.25, 0.14, 0.012, SHOP_GREEN, [0, 0.11, 0.226]));
  s.push(cyl(0.098, 0.098, 0.014, 16, 0x3b2a20, [0, 0.17, 0.23], [Math.PI / 2, 0, 0]));
  s.push(box(0.196, 0.13, 0.014, 0x3b2a20, [0, 0.105, 0.23]));
  gableRoof(s, { cx: 0, cz: 0, y: 0.31, w: 0.5, d: 0.4, h: 0.19, over: 0.07, side: 0.07, a: TILE, b: TILE_DARK, n: 3, ridge: TILE_RIDGE, rive: SHOP_GREEN, gable: HONEY });
  for (const g of s) g.scale(k, k, k);
  place(parts, s, x, 0, z);
}

/** Trois rondins debout, de plus en plus hauts : on y grimpe. */
function stepLogs(parts: Parts, x: number, z: number) {
  for (const [dx, dz, r, h] of [
    [-0.13, 0.1, 0.12, 0.11],
    [0.13, 0.12, 0.125, 0.2],
    [0.02, -0.13, 0.135, 0.31],
  ]) {
    parts.push(cyl(r, r * 1.05, h, 12, 0x8b6240, [x + dx, h / 2, z + dz]));
    parts.push(cyl(r * 0.88, r * 0.88, 0.01, 12, 0xe3c08d, [x + dx, h + 0.004, z + dz]));
    parts.push(cyl(r * 0.45, r * 0.45, 0.006, 10, 0xcfa570, [x + dx, h + 0.011, z + dz]));
  }
}

/** Ballot de paille ficelé, posé sur sa litière. */
function strawBale(parts: Parts, x: number, z: number, ry = 0, y = 0, k = 1) {
  const s: Parts = [];
  s.push(box(0.54, 0.28, 0.34, C.straw, [0, 0.14, 0]));
  for (let i = 0; i < 9; i++) s.push(box(0.12, 0.012, 0.02, i % 2 ? 0xd8b85a : 0xf4de90, [-0.2 + rnd(i) * 0.4, 0.284, -0.12 + rnd(i + 9) * 0.24], [0, rnd(i + 30) * 3, 0]));
  for (const tx of [-0.14, 0.14]) s.push(box(0.016, 0.29, 0.352, 0xb5542f, [tx, 0.14, 0]));
  for (const g of s) g.scale(k, k, k);
  place(parts, s, x, y, z, ry);
}

/** Médaillon de la poussinière : un poussin jaune, de profil, sur fond crème cerclé de vert. */
function chickMedal(parts: Parts, x: number, y: number, z: number, r: number) {
  const flat: V3 = [Math.PI / 2, 0, 0];
  parts.push(cyl(r, r, 0.03, 24, SHOP_GREEN, [x, y, z], flat));
  parts.push(cyl(r * 0.84, r * 0.84, 0.012, 24, SHOP_CREAM, [x, y, z + 0.018], flat));
  const Y = 0xf7c93f;
  parts.push(sph(r * 0.4, 12, 8, Y, [x - r * 0.1, y - r * 0.16, z + 0.024], [1.1, 0.9, 0.16]));
  parts.push(sph(r * 0.27, 12, 8, Y, [x + r * 0.2, y + r * 0.27, z + 0.028], [1, 1, 0.2]));
  parts.push(sph(r * 0.2, 9, 6, 0xe5ad2a, [x - r * 0.18, y - r * 0.14, z + 0.036], [1.2, 0.72, 0.12]));
  parts.push(cone(r * 0.09, r * 0.2, 4, 0xf08a3a, [x + r * 0.54, y + r * 0.26, z + 0.03], [0, 0, -Math.PI / 2]));
  parts.push(sph(r * 0.045, 6, 5, 0x2b2b31, [x + r * 0.27, y + r * 0.34, z + 0.036], [1, 1, 0.4]));
  for (const k of [-0.18, 0.04]) parts.push(box(r * 0.05, r * 0.2, 0.006, 0xf08a3a, [x + r * k, y - r * 0.58, z + 0.028]));
}

/** Enseigne de bois : trois poussins jaunes sur fond crème, bordure verte. */
function chickSign(parts: Parts, x: number, y: number, z: number) {
  parts.push(box(0.5, 0.2, 0.025, SHOP_GREEN, [x, y, z]));
  parts.push(box(0.46, 0.16, 0.012, SHOP_CREAM, [x, y, z + 0.016]));
  for (const k of [-0.13, 0, 0.13]) {
    parts.push(sph(0.042, 7, 5, 0xf5c542, [x + k, y - 0.012, z + 0.026], [1, 0.95, 0.3]));
    parts.push(sph(0.026, 6, 4, 0xf5c542, [x + k + 0.03, y + 0.034, z + 0.026], [1, 1, 0.3]));
    parts.push(box(0.016, 0.01, 0.006, 0xf08a3a, [x + k + 0.058, y + 0.034, z + 0.034]));
  }
}

/** Grande fenêtre de la pièce chaude : cadre vert, lampe chauffante et litière de paille derrière les carreaux. */
function broodWindow(parts: Parts, windows: THREE.Mesh[], x: number, y: number, z: number, w: number, h: number) {
  parts.push(box(w + 0.05, h + 0.05, 0.02, 0x23262d, [x, y, z + 0.012]));
  windows.push(glassPane(w, h, [x, y, z + 0.028], 0, 0.012));
  // la paille au bas du carreau, la lampe rouge suspendue
  parts.push(box(w, 0.07, 0.014, C.straw, [x, y - h / 2 + 0.035, z + 0.036]));
  for (let i = 0; i < Math.round(w / 0.07); i++) parts.push(box(0.05, 0.022, 0.012, i % 2 ? 0xd8b85a : 0xf4de90, [x - w / 2 + 0.045 + i * 0.07, y - h / 2 + 0.075, z + 0.038], [0, 0, (rnd(i + x * 5) - 0.5) * 1.2]));
  for (const lx of w > 0.7 ? [x - w / 4, x + w / 4] : [x]) {
    parts.push(box(0.008, h * 0.34, 0.006, IRON, [lx, y + h * 0.33, z + 0.038]));
    parts.push(cone(0.075, 0.08, 12, 0xc8433a, [lx, y + h * 0.13, z + 0.044]));
    parts.push(sph(0.034, 8, 6, 0xffc766, [lx, y + h * 0.13 - 0.045, z + 0.046], [1, 0.8, 0.5]));
  }
  // cadre, petits-bois et appui
  parts.push(box(w + 0.13, 0.05, 0.05, SHOP_GREEN, [x, y + h / 2 + 0.025, z + 0.045]));
  parts.push(box(w + 0.19, 0.05, 0.1, SHOP_GREEN, [x, y - h / 2 - 0.025, z + 0.06]));
  for (const s2 of [-1, 1]) parts.push(box(0.05, h + 0.08, 0.05, SHOP_GREEN, [x + s2 * (w / 2 + 0.025), y, z + 0.045]));
  parts.push(box(0.03, h, 0.024, SHOP_GREEN, [x, y, z + 0.066]));
}

/** Pignon en façade, en surplomb au-dessus de la trappe : son petit toit vient mourir dans le grand. */
function frontGable(parts: Parts, x: number, w: number, y: number, h: number, zf: number, zBack: number) {
  const sub: Parts = [];
  gableRoof(sub, { cx: 0, cz: 0, y, w: zf - zBack, d: w, h, over: 0.13, side: 0.05, a: TILE, b: TILE_DARK, n: 4, ridge: TILE_RIDGE, rive: SHOP_GREEN, gable: HONEY });
  place(parts, sub, x, 0, (zf + zBack) / 2, Math.PI / 2);
  boardsZ(parts, x - w / 2 + 0.03, x + w / 2 - 0.03, y - 0.02, (bx) => y + h * (1 - Math.abs(bx - x) / (w / 2)) - 0.02, zf - 0.006, HONEY, HONEY_DARK, 0.13);
}

/** Clôture du parc : piquets crème sur deux lisses (le treillis fin, derrière, est dans models.ts). */
function pickets(parts: Parts, ax: number, az: number, bx: number, bz: number) {
  const len = Math.hypot(bx - ax, bz - az);
  if (len < 0.05) return;
  const alongX = Math.abs(bx - ax) > Math.abs(bz - az);
  const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
  for (const y of [0.13, 0.37]) parts.push(box(alongX ? len : 0.028, 0.045, alongX ? 0.028 : len, shade(SHOP_CREAM, 0.9), [mx, y, mz]));
  // piquets du côté du public (+x, +z), pointe taillée
  const n = Math.max(1, Math.round(len / 0.15));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const x = ax + (bx - ax) * t + (alongX ? 0 : 0.023);
    const z = az + (bz - az) * t + (alongX ? 0.023 : 0);
    parts.push(box(alongX ? 0.06 : 0.018, 0.43, alongX ? 0.018 : 0.06, SHOP_CREAM, [x, 0.245, z]));
    parts.push(box(alongX ? 0.0425 : 0.018, 0.0425, alongX ? 0.018 : 0.0425, SHOP_CREAM, [x, 0.46, z], alongX ? [0, 0, Math.PI / 4] : [Math.PI / 4, 0, 0]));
  }
}
function fencePost(parts: Parts, x: number, z: number, h = 0.56) {
  parts.push(box(0.085, h, 0.085, SHOP_CREAM, [x, h / 2, z]));
  parts.push(box(0.11, 0.025, 0.11, SHOP_GREEN, [x, h + 0.01, z]));
  parts.push(cone(0.07, 0.06, 4, SHOP_GREEN, [x, h + 0.05, z], [0, Math.PI / 4, 0]));
}

/** Dalle ronde sous une mangeoire ou un abreuvoir. */
function roundSlab(parts: Parts, x: number, z: number, r: number) {
  parts.push(cyl(r, r, 0.03, 24, 0xc4b79d, [x, 0.021, z]));
  parts.push(cyl(r - 0.035, r - 0.035, 0.03, 24, 0xd9cdb4, [x, 0.025, z]));
}

/**
 * La poussinière (façade et parc vers +z), de la même famille que l'étal et les poulaillers : planches
 * couleur miel sur moellons, boiseries vertes, tuiles rouges. Au milieu de la façade, un pignon au
 * poussin au-dessus de la petite trappe et de son auvent rayé ; de chaque côté, les grandes fenêtres de
 * la pièce chaude, avec leurs lampes rouges. Devant, le parc clos de piquets, son portillon sous une
 * arche, ses mangeoires sur leurs dalles et de quoi jouer. Niveau 2 : la même en plus grand, avec un
 * lanternon, une girouette, quatre fenêtres, un bac à sable et un perchoir. Les repères (trappe, parc,
 * mangeoires, jeux, portillon) viennent de nurseryPlan : la simulation s'en sert aussi.
 */
export function nurseryHouse(parts: Parts, windows: THREE.Mesh[], level: number) {
  const plan = nurseryPlan(level);
  const big = level >= 2;
  const { house: h, park, doorX, props, terrace } = plan;
  const cz = (h.z0 + h.z1) / 2;
  const cx = (h.x0 + h.x1) / 2;
  const d = h.z1 - h.z0;
  const fz0 = h.z1 + 0.05;
  const fz1 = plan.gate[1];
  const fx0 = park.x0 - 0.2;
  const fx1 = park.x1 + 0.2;

  // les murs et le grand toit
  const H = big ? 1.56 : 1.36;
  const plinth = big ? 0.26 : 0.22;
  const rise = big ? 1.12 : 0.88;
  shopWalls(parts, h.x0, h.x1, h.z0, h.z1, H, plinth);
  const roof = gableRoof(parts, { cx, cz, y: H, w: h.x1 - h.x0, d, h: rise, over: 0.2, side: 0.17, a: TILE, b: TILE_DARK, n: big ? 9 : 7, ridge: TILE_RIDGE, rive: SHOP_GREEN, gable: HONEY });
  // pignon de la trappe : médaillon au poussin, auvent rayé, lanternes
  const gw = big ? 1.7 : 1.5;
  const gh = big ? 0.88 : 0.68;
  const back = cz + (d / 2) * (1 - (gh + 0.12) / rise) + 0.08;
  // (il avance juste au-delà de l'égout : rien ne passe devant le médaillon)
  const gz = h.z1 + 0.25;
  frontGable(parts, doorX, gw, H, gh, gz, back);
  chickMedal(parts, doorX, H + gh * 0.36, gz + 0.03, big ? 0.27 : 0.22);
  parts.push(box(gw + 0.08, 0.1, 0.07, SHOP_GREEN, [doorX, H - 0.03, gz]));
  for (const s2 of [-1, 1]) {
    const bx = doorX + s2 * (gw / 2 - 0.05);
    parts.push(box(0.06, 0.06, 0.26, SHOP_GREEN, [bx, H - 0.1, h.z1 + 0.13]));
    parts.push(box(0.05, 0.05, 0.36, SHOP_GREEN, [bx, H - 0.24, h.z1 + 0.13], [-0.8, 0, 0]));
  }
  henDoor(parts, doorX, 0.06, 0.54, 0.44, h.z1 + 0.05, SHOP_GREEN);
  ramp(parts, doorX, 0.07, h.z1 + 0.01, h.z1 + 0.32, 0.44, HONEY, C.woodDark);
  const ay = big ? 1.08 : 0.98;
  stripes(parts, doorX - 0.5, doorX + 0.5, ay, h.z1 + 0.03, 0.4, 0.5, 0.15);
  for (const s2 of [-1, 1]) lantern(parts, windows, doorX + s2 * 0.62, ay - 0.06, h.z1 + 0.01);
  // les grandes fenêtres de la pièce chaude, une ou deux de chaque côté
  const wy = big ? 0.86 : 0.76;
  const ww = big ? 0.6 : 0.7;
  const wh = big ? 0.56 : 0.5;
  for (const wx of big ? [h.x0 + 0.52, h.x0 + 1.34, h.x1 - 1.34, h.x1 - 0.52] : [h.x0 + 0.6, h.x1 - 0.6]) broodWindow(parts, windows, wx, wy, h.z1, ww, wh);
  const sy = big ? 1.06 : 0.98;
  const [sw, sh] = big ? [0.52, 0.5] : [0.4, 0.42];
  sideWindow(parts, windows, h.x1, sy, cz, sw, sh);
  // l'arrière et l'autre pignon, aussi soignés que la façade : on les voit dès qu'on tourne le bâtiment
  shopWallsBack(parts, h.x0, h.x1, h.z0, h.z1, H, plinth);
  sideWindowTurned(parts, windows, h.x0, sy, cz, sw, sh, Math.PI);
  for (const wx of big ? [h.x0 + 1.4, h.x1 - 1.4] : [cx]) sideWindowTurned(parts, windows, wx, sy, h.z0, sw, sh, Math.PI / 2);
  // gouttière et descente
  const [ey, ez] = roof.at(1, roof.len, 0);
  for (const [a, b] of [
    [h.x0 - 0.12, doorX - gw / 2 - 0.14],
    [doorX + gw / 2 + 0.14, h.x1 + 0.12],
  ])
    parts.push(box(b - a, 0.05, 0.07, 0xc9ccd1, [(a + b) / 2, ey - 0.045, ez - 0.015]));
  parts.push(cyl(0.022, 0.022, ey - 0.1, 8, 0xc9ccd1, [h.x1 + 0.09, (ey + 0.05) / 2, h.z1 + 0.08]));
  // cheminée de pierre du poêle (le conduit descend jusque sous les tuiles du pan arrière)
  const px = h.x1 - (big ? 1.0 : 0.72);
  parts.push(box(0.3, 0.96, 0.3, 0xc9b9a0, [px, roof.ridgeY - 0.12, cz - 0.24]));
  parts.push(box(0.36, 0.05, 0.36, STONE_DARK, [px, roof.ridgeY + 0.38, cz - 0.24]));
  parts.push(cyl(0.055, 0.055, 0.13, 8, 0xa86b4a, [px, roof.ridgeY + 0.46, cz - 0.24]));
  if (big) {
    // lanternon d'aération sur le faîtage, coiffé de tuiles, et la girouette
    const ly = roof.ridgeY - 0.12;
    parts.push(box(0.72, 0.44, 0.5, HONEY, [doorX, ly + 0.22, cz]));
    for (const s2 of [-1, 1]) parts.push(box(0.06, 0.46, 0.06, SHOP_GREEN, [doorX + s2 * 0.35, ly + 0.22, cz + 0.25]));
    for (let k = 0; k < 4; k++) parts.push(box(0.62, 0.02, 0.05, SHOP_CREAM, [doorX, ly + 0.14 + k * 0.08, cz + 0.26], [0.6, 0, 0]));
    for (let k = 0; k < 4; k++) parts.push(box(0.05, 0.02, 0.4, SHOP_CREAM, [doorX + 0.37, ly + 0.14 + k * 0.08, cz], [0, 0, -0.6]));
    const top = gableRoof(parts, { cx: doorX, cz, y: ly + 0.44, w: 0.72, d: 0.5, h: 0.24, over: 0.09, side: 0.09, a: TILE, b: TILE_DARK, n: 3, ridge: TILE_RIDGE, rive: SHOP_GREEN, gable: HONEY });
    weathervane(parts, doorX, top.ridgeY - 0.02, cz, 0.8);
  }

  // dallage devant la trappe et sous les couveuses
  paving(parts, terrace.x0 + 0.04, terrace.x1 - 0.04, h.z1, terrace.z1 - 0.06, 0.04);
  for (const q of plan.seats) {
    const along = q.rot % 2 === 1;
    const pw = (along ? 1.14 : 2.14) * q.k;
    const pd = (along ? 2.14 : 1.14) * q.k;
    paving(parts, q.x - pw / 2, q.x + pw / 2, q.z - pd / 2, q.z + pd / 2, 0.06);
  }
  // abords, de l'autre côté du bâtiment : paille, sacs de grain, bûches du poêle
  const hx = big ? 1.42 : 0.82;
  const sz = big ? 0.36 : 0.78;
  strawBale(parts, hx, sz);
  strawBale(parts, hx + 0.02, sz, 0.3, 0.29, 0.92);
  const [bagX, bagZ] = big ? [0.3, 0.3] : [0.86, 1.34];
  for (let k = 0; k < 2; k++) {
    parts.push(sph(0.2, 10, 7, k ? 0xe9dfc8 : 0xf0e6cf, [bagX, 0.09 + k * 0.15, bagZ], [0.8, 0.48, 1.15], [0, k * 0.4, 0]));
    parts.push(box(0.12, 0.004, 0.12, SHOP_GREEN_LIGHT, [bagX, 0.187 + k * 0.15, bagZ], [0, k * 0.4, 0]));
  }
  const [logX, logZ] = big ? [1.45, 0.82] : [0.86, 1.86];
  for (let k = 0; k < 6; k++) parts.push(cyl(0.055, 0.055, 0.42, 9, k % 2 ? 0x8b6240 : 0x7a5436, [logX + (k % 3) * 0.12 - 0.12, 0.07 + Math.floor(k / 3) * 0.1, logZ], [Math.PI / 2, 0, 0]));

  // la clôture : piquets crème, poteaux à chapeau vert, ouverture au portillon
  const [gx] = plan.gate;
  const half = 0.42;
  const run = (ax: number, az: number, bx: number, bz: number) => {
    const L = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.round(L / 1.6));
    for (let i = 0; i < n; i++) {
      const [x0, z0, x1, z1] = [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, ax + ((bx - ax) * (i + 1)) / n, az + ((bz - az) * (i + 1)) / n];
      const kx = ((bx - ax) / L) * 0.05;
      const kz = ((bz - az) / L) * 0.05;
      pickets(parts, x0 + kx, z0 + kz, x1 - kx, z1 - kz);
      if (i) fencePost(parts, x0, z0);
    }
  };
  run(fx0, fz1, gx - half, fz1);
  run(gx + half, fz1, fx1, fz1);
  run(fx0, fz0, fx0, fz1);
  run(fx1, fz0, fx1, fz1);
  run(fx0, fz0, h.x0, fz0);
  run(h.x1, fz0, fx1, fz0);
  for (const [x, z] of [
    [fx0, fz0],
    [fx1, fz0],
    [fx0, fz1],
    [fx1, fz1],
  ])
    fencePost(parts, x, z);
  // l'arche du portillon et son enseigne
  for (const s2 of [-1, 1]) {
    parts.push(box(0.09, 1.16, 0.09, SHOP_CREAM, [gx + s2 * half, 0.58, fz1]));
    parts.push(box(0.035, 0.035, 0.24, SHOP_CREAM, [gx + s2 * (half - 0.1), 1.06, fz1], [0, Math.PI / 2, 0]));
    parts.push(box(0.05, 0.035, 0.26, SHOP_GREEN, [gx + s2 * 0.3, 1.215, fz1]));
  }
  parts.push(box(half * 2 + 0.3, 0.06, 0.1, SHOP_GREEN, [gx, 1.18, fz1]));
  parts.push(box(0.05, 0.035, 0.26, SHOP_GREEN, [gx, 1.215, fz1]));
  for (const s2 of [-1, 1]) parts.push(box(0.008, 0.07, 0.008, IRON, [gx + s2 * 0.16, 1.13, fz1]));
  chickSign(parts, gx, 1.0, fz1);
  // un rosier grimpe sur chaque montant et retombe sur la traverse
  for (const s2 of [-1, 1])
    for (let i = 0; i < 26; i++) {
      const up = i < 18;
      const q = rnd(i * 3 + s2);
      const x = gx + s2 * (up ? half + (q - 0.35) * 0.13 : half + 0.1 - (i - 18) * 0.05);
      const y = up ? 0.06 + i * 0.064 : 1.24 + q * 0.05;
      const z = fz1 + 0.055 + rnd(i + 50) * 0.03;
      parts.push(ico(0.042 + rnd(i + 7) * 0.022, 0, [0x7fb35a, 0x6ea84f, 0x8cc065][i % 3], [x, y, z], undefined, [i, i * 2, 0]));
      if (i % 3 === 1) parts.push(ico(0.032, 0, i % 2 ? 0xf2a7b5 : 0xe85d75, [x + 0.012, y + 0.02, z + 0.04], undefined, [i, 0, i]));
    }

  // l'intérieur du parc : à manger, à boire, de quoi s'amuser
  for (const [x, z, r] of [...plan.feeders, ...plan.drinkers]) roundSlab(parts, x, z, r + 0.27);
  for (const [x, z, r] of plan.feeders) chickFeeder(parts, x, z, r);
  for (const [x, z, r] of plan.drinkers) chickDrinker(parts, x, z, r);
  chickHut(parts, props.hut[0], props.hut[1], props.hut[2] / 0.36);
  stepLogs(parts, props.logs[0], props.logs[1]);
  parts.push(cyl(props.straw[2] - 0.06, props.straw[2], 0.05, 14, C.straw, [props.straw[0], 0.025, props.straw[1]]));
  strawBale(parts, props.straw[0], props.straw[1], 0.35, 0.03, 0.94);
  if (props.sand) {
    // bac à sable rond cerclé de rondins, pour les bains de poussière
    const [x, z, r] = props.sand;
    parts.push(cyl(r - 0.05, r - 0.05, 0.1, 20, 0xe7d3a2, [x, 0.05, z]));
    const n = 22;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const hh = 0.13 + rnd(i) * 0.05;
      parts.push(cyl(0.058, 0.058, hh, 8, i % 2 ? 0x9a6f45 : 0x8b6240, [x + Math.cos(a) * (r - 0.05), hh / 2, z + Math.sin(a) * (r - 0.05)]));
      parts.push(cyl(0.046, 0.046, 0.006, 8, 0xe3c08d, [x + Math.cos(a) * (r - 0.05), hh + 0.002, z + Math.sin(a) * (r - 0.05)]));
    }
    parts.push(sph(0.1, 10, 6, 0xeddcb0, [x - 0.08, 0.1, z + 0.05], [1.4, 0.4, 1]));
    parts.push(sph(0.07, 9, 6, 0xeddcb0, [x + 0.14, 0.1, z - 0.1], [1.2, 0.4, 1.1]));
  }
  if (props.perch) {
    // perchoir de branches, à trois barreaux
    const [x, z] = props.perch;
    for (const s2 of [-1, 1]) parts.push(cyl(0.022, 0.026, 0.52, 7, 0x7a5436, [x + s2 * 0.2, 0.2, z], [-0.72, 0, 0]));
    for (let k = 0; k < 3; k++) parts.push(cyl(0.018, 0.018, 0.52, 7, 0xa87b4d, [x, 0.08 + k * 0.13, z + 0.16 - k * 0.115], [0, 0, Math.PI / 2]));
    for (const s2 of [-1, 1]) parts.push(cyl(0.02, 0.02, 0.4, 7, 0x7a5436, [x + s2 * 0.2, 0.2, z - 0.16], [0, 0, 0]));
  }
  if (big) {
    // un jeune pommier derrière la clôture, pour l'ombre
    const [tx, tz] = [0.72, 0.66];
    parts.push(cyl(0.05, 0.07, 0.95, 8, C.trunk, [tx, 0.46, tz]));
    parts.push(ico(0.48, 1, 0x8cc46e, [tx, 1.2, tz]));
    parts.push(ico(0.32, 1, 0x9ccf7e, [tx + 0.26, 1.44, tz + 0.14]));
    parts.push(ico(0.3, 1, 0x7fb35a, [tx - 0.26, 1.34, tz + 0.1]));
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      parts.push(sph(0.036, 7, 5, 0xd9483b, [tx + Math.cos(a) * 0.44, 1.02 + (i % 4) * 0.13, tz + Math.sin(a) * 0.42]));
    }
  }
}

// ==================================================== MAGASIN DE LA FERME ====
const SHOP_GREEN = 0x2f5d46;
const SHOP_GREEN_LIGHT = 0x3f7a5c;
const CARTON = 0xcbb389;

/** Vitrine de façade : cadre vert, vitre qui s'allume le soir, étagères de boîtes d'œufs et de paniers. */
function shopWindow(parts: Parts, windows: THREE.Mesh[], x: number, y: number, z: number, w: number, h: number) {
  parts.push(box(w + 0.05, h + 0.05, 0.02, 0x23262d, [x, y, z + 0.012]));
  windows.push(glassPane(w, h, [x, y, z + 0.028], 0, 0.012));
  // étagères : la marchandise se voit depuis la rue
  const shelves = h > 0.8 ? [y - h / 2 + 0.07, y + 0.03] : [y - h / 2 + 0.07];
  let k = 0;
  for (const sy of shelves) {
    parts.push(box(w - 0.05, 0.022, 0.07, 0x8b6240, [x, sy, z + 0.055]));
    for (let px = x - w / 2 + 0.14; px < x + w / 2 - 0.08; px += 0.3) {
      const r = rnd(k++ + x * 10);
      if (r < 0.55) {
        // boîte de six œufs, couvercle ouvert
        parts.push(box(0.23, 0.05, 0.07, CARTON, [px, sy + 0.035, z + 0.06]));
        for (let e = 0; e < 3; e++) parts.push(sph(0.024, 6, 4, e === 1 && r < 0.3 ? 0xd9a873 : 0xf6efe2, [px - 0.06 + e * 0.06, sy + 0.07, z + 0.066], [1, 1.25, 1]));
      } else if (r < 0.8) {
        // panier d'osier garni
        parts.push(cyl(0.085, 0.065, 0.07, 9, 0xb98a50, [px, sy + 0.046, z + 0.06]));
        for (let e = 0; e < 3; e++) parts.push(sph(0.024, 6, 4, 0xf6efe2, [px - 0.04 + e * 0.04, sy + 0.09, z + 0.06], [1, 1.25, 1]));
      } else {
        // pot de confiture à couvercle
        parts.push(cyl(0.04, 0.04, 0.09, 8, r < 0.9 ? 0xc0392b : 0xe6a23c, [px, sy + 0.055, z + 0.06]));
        parts.push(cyl(0.043, 0.043, 0.018, 8, 0xf3eee4, [px, sy + 0.108, z + 0.06]));
      }
    }
  }
  // cadre et petits-bois devant la vitrine
  parts.push(box(w + 0.14, 0.05, 0.05, SHOP_GREEN, [x, y + h / 2 + 0.025, z + 0.045]));
  parts.push(box(w + 0.2, 0.06, 0.1, SHOP_GREEN, [x, y - h / 2 - 0.03, z + 0.06]));
  for (const s2 of [-1, 1]) parts.push(box(0.05, h + 0.08, 0.05, SHOP_GREEN, [x + s2 * (w / 2 + 0.025), y, z + 0.045]));
  const bars = Math.max(1, Math.round(w / 0.75) - 1);
  for (let i = 1; i <= bars; i++) parts.push(box(0.022, h, 0.02, SHOP_GREEN, [x - w / 2 + (w * i) / (bars + 1), y, z + 0.1]));
}

/**
 * Le dernier niveau de l'étal : un vrai magasin de ferme, large de 8 m, sur sa terrasse de pierre.
 * Planches couleur miel sur soubassement de moellons, boiseries vertes, vitrines garnies, porte vitrée
 * sous auvent, toit de tuiles et lucarne à pignon, et devant la façade le long comptoir où les
 * vendeurs servent les clients, côte à côte. Repères : l'origine du modèle est celle de l'étal,
 * le comptoir et la rangée des vendeurs sont calés sur standLayout(6).
 */
export function farmShop(parts: Parts, windows: THREE.Mesh[]) {
  const x0 = -1.3;
  const x1 = 6.9;
  const zb = -0.1;
  const zf = 2.4;
  const cx = (x0 + x1) / 2;
  const cz = (zb + zf) / 2;
  const y1 = 2.3;
  const plinth = 0.36;
  // terrasse de pierre et ses joints
  parts.push(box(x1 - x0 + 0.5, 0.09, 4.0, 0xd9cdb4, [cx, 0.045, 1.85]));
  for (let x = x0 - 0.1; x < x1 + 0.2; x += 0.62) parts.push(box(0.02, 0.006, 4.0, 0xc4b79d, [x, 0.092, 1.85]));
  for (let z = -0.1; z < 3.85; z += 0.62) parts.push(box(x1 - x0 + 0.5, 0.006, 0.02, 0xc4b79d, [cx, 0.092, z]));
  // les murs de la boutique, plus hauts et plus longs
  shopWalls(parts, x0, x1, zb, zf, y1, plinth);
  // vitrines et petite fenêtre de façade
  const wy = 1.02;
  shopWindow(parts, windows, 0.2, wy, zf, 2.3, 1.1);
  shopWindow(parts, windows, 2.8, wy, zf, 2.3, 1.1);
  shopWindow(parts, windows, 4.6, wy, zf, 0.76, 1.1);
  // porte vitrée, imposte, marche et auvent
  const dx = 5.8;
  shopDoor(parts, windows, dx, zf, 0.09);
  // bandeau de boiserie au-dessus du store
  parts.push(box(5.9, 0.42, 0.05, SHOP_GREEN, [1.75, 2.02, zf + 0.025]));
  // store à rayures vertes et crème au-dessus des vitrines, volant festonné
  stripes(parts, -1.15, 4.95, 1.79, zf + 0.02, 0.6, 0.33, 0.27);
  // côté est : fenêtre à petits carreaux et volets, jardinière, caisses
  farmWindow(parts, windows, x1 + 0.052, 1.1, cz, 0.74, 0.74, true);
  for (const s2 of [-1, 1]) parts.push(box(0.03, 0.82, 0.32, SHOP_GREEN, [x1 + 0.07, 1.1, cz + s2 * 0.58]));
  parts.push(box(0.2, 0.14, 0.9, C.woodDark, [x1 + 0.13, 0.62, cz]));
  for (let i = 0; i < 7; i++) parts.push(ico(0.08, 0, i % 2 ? 0x7fb35a : 0x6ea84f, [x1 + 0.16, 0.74, cz - 0.36 + i * 0.12]));
  for (let i = 0; i < 7; i++) parts.push(ico(0.04, 0, GERANIUMS[i % 4], [x1 + 0.22, 0.8, cz - 0.36 + i * 0.12]));
  // toit de tuiles, lucarne à pignon, cheminée, girouette
  const roof = gableRoof(parts, { cx, cz, y: y1, w: x1 - x0, d: zf - zb, h: 1.15, over: 0.24, side: 0.2, a: 0xc96a4a, b: 0xb85c3f, n: 9, ridge: 0x8f4a33, rive: SHOP_GREEN, gable: HONEY });
  const lx = 1.75;
  const [ly, lz] = roof.at(1, roof.len * 0.55, 0);
  parts.push(box(1.05, 0.72, 0.9, HONEY, [lx, ly + 0.24, lz - 0.28]));
  parts.push(prism(1.25, 0.46, 1.08, 0xb85c3f, [lx, ly + 0.6, lz - 0.28], Math.PI / 2));
  windows.push(glassPane(0.52, 0.42, [lx, ly + 0.28, lz + 0.18], 0, 0.012));
  parts.push(box(0.64, 0.05, 0.05, SHOP_GREEN, [lx, ly + 0.52, lz + 0.2]));
  parts.push(box(0.68, 0.05, 0.08, SHOP_GREEN, [lx, ly + 0.05, lz + 0.21]));
  for (const s2 of [-1, 1]) parts.push(box(0.05, 0.46, 0.05, SHOP_GREEN, [lx + s2 * 0.3, ly + 0.28, lz + 0.2]));
  parts.push(box(0.02, 0.42, 0.02, SHOP_GREEN, [lx, ly + 0.28, lz + 0.205]));
  parts.push(box(0.4, 0.8, 0.4, 0xc9b9a0, [5.6, roof.ridgeY + 0.18, cz - 0.3]));
  parts.push(box(0.46, 0.06, 0.46, STONE_DARK, [5.6, roof.ridgeY + 0.6, cz - 0.3]));
  parts.push(cyl(0.07, 0.07, 0.16, 8, 0xa86b4a, [5.6, roof.ridgeY + 0.7, cz - 0.3]));
  weathervane(parts, -0.2, roof.ridgeY - 0.02, cz, 1.1);
  // grande enseigne dressée au bord du toit, bien visible de la rue (le nom de la ferme est peint
  // dessus, dans models.ts) : cadre vert, filet d'or, deux jambes de force
  parts.push(box(4.7, 0.62, 0.05, SHOP_GREEN, [1.75, 2.62, zf + 0.5]));
  parts.push(box(4.82, 0.04, 0.08, 0xd9b35a, [1.75, 2.95, zf + 0.5]));
  parts.push(box(4.82, 0.04, 0.08, 0xd9b35a, [1.75, 2.29, zf + 0.5]));
  for (const x of [-0.3, 3.8]) parts.push(box(0.05, 0.05, 0.9, IRON, [x, 2.72, zf + 0.1], [0.32, 0, 0]));
  // gouttière et lanternes
  const [ey, ez] = roof.at(1, roof.len, 0);
  parts.push(box(x1 - x0 + 0.34, 0.06, 0.08, 0xc9ccd1, [cx, ey - 0.05, ez - 0.02]));
  parts.push(cyl(0.028, 0.028, ey - 0.12, 8, 0xc9ccd1, [x1 + 0.1, (ey + 0.06) / 2, zf + 0.1]));
  lantern(parts, windows, 5.05, 1.5, zf + 0.01);
  lantern(parts, windows, 6.55, 1.5, zf + 0.01);

  // le long comptoir de la boutique, encore allongé : un étalage par guichet, balance et caisse
  const cZ = 3.25;
  counter(parts, 0.4, 5.2, 3.04, 3.46, 0.82, SHOP_GREEN);
  for (const [x, seed] of [
    [0.98, 2],
    [2.62, 17],
    [4.24, 31],
  ]) {
    eggTray(parts, x, 0.85, cZ, 0.46, 0.32, 0.22, seed);
    basket(parts, x + 0.48, 0.85, cZ + 0.02, 0.13, seed);
    priceTag(parts, x + 0.25, 0.84, cZ + 0.17);
  }
  carton(parts, 0.56 + 1.4, 0.85, cZ + 0.02, 6);
  scales(parts, 3.62, 0.85, cZ);
  cartonPile(parts, 5.0, 0.85, cZ, 3);
  // ardoises des prix accrochées au comptoir
  for (const x of [1.15, 4.45]) {
    parts.push(box(0.46, 0.34, 0.02, C.woodDark, [x, 0.46, 3.478]));
    parts.push(box(0.4, 0.28, 0.012, SLATE, [x, 0.46, 3.488]));
    for (let k = 0; k < 3; k++) parts.push(box(0.28 - k * 0.04, 0.012, 0.004, SHOP_CREAM, [x - k * 0.02, 0.54 - k * 0.07, 3.496]));
  }
  stallSign(parts, 2.8, 0.46, 3.48, 1);
  // de chaque côté de la terrasse : caisses d'œufs, ardoise sur pied, buis en pot
  woodCrates(parts, -0.72, 2.98, 0.09, 0.15);
  chalkboard(parts, -0.95, 3.66, 0.3, 1.05);
  for (const px of [5.1, 6.5]) pottedBush(parts, px, zf + 0.34, 0.09, 1.12);
}

// ================================================================= ÉTAL ====
// Une seule famille, du tréteau de marché au magasin : bois couleur miel, toile rayée vert et crème,
// tuiles rouges dès le niveau 2, et toujours les mêmes caisses d'œufs, paniers et ardoise. Chaque
// étape garde ce qu'il y avait et ajoute quelque chose. Repères : l'origine est celle de l'étal, les
// comptoirs, les vendeurs et la vitrine de l'œuf d'or suivent standLayout(niveau).
const SHOP_CREAM = 0xf6f1e4;
const HONEY = 0xd9a765;
const HONEY_DARK = 0xcb9553;
const TILE = 0xc96a4a;
const TILE_DARK = 0xb85c3f;
const TILE_RIDGE = 0x8f4a33;
const SLATE = 0x37443b;
const EGG_PALE = 0xf6efe2;
const EGG_ROUX = 0xd9a873;

/** Pose un sous-ensemble dessiné autour de l'origine (utile pour les objets posés de biais). */
function place(parts: Parts, sub: Parts, x: number, y: number, z: number, ry = 0, rx = 0) {
  for (const g of sub) {
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    parts.push(g.translate(x, y, z));
  }
}

/** Toile rayée en pente (bord haut en z0, y), volant festonné en bas. */
function stripes(parts: Parts, x0: number, x1: number, y: number, z0: number, depth: number, tilt: number, step = 0.24, side: 1 | -1 = 1) {
  const n = Math.max(3, Math.round((x1 - x0) / step) | 1);
  const w = (x1 - x0) / n;
  const ym = y - (Math.sin(tilt) * depth) / 2;
  const zm = z0 + (side * Math.cos(tilt) * depth) / 2;
  const yb = y - Math.sin(tilt) * depth;
  const zb = z0 + side * Math.cos(tilt) * depth;
  for (let i = 0; i < n; i++) {
    const x = x0 + w * (i + 0.5);
    const c = i % 2 ? SHOP_CREAM : SHOP_GREEN_LIGHT;
    parts.push(box(w + 0.002, 0.022, depth, c, [x, ym, zm], [side * tilt, 0, 0]));
    parts.push(box(w + 0.002, 0.07, 0.014, c, [x, yb - 0.03, zb]));
    parts.push(cyl(w / 2, w / 2, 0.013, 10, c, [x, yb - 0.065, zb], [Math.PI / 2, 0, 0], [1, 1, 0.55]));
  }
}

/** Petits œufs rangés, blancs et roux. */
function eggsOn(parts: Parts, x: number, y: number, z: number, cols: number, rows: number, dx: number, dz: number, seed = 0) {
  for (let r = 0; r < rows; r++)
    for (let i = 0; i < cols; i++) parts.push(sph(0.027, 7, 5, rnd(seed + r * 9 + i) < 0.55 ? EGG_ROUX : EGG_PALE, [x + (i - (cols - 1) / 2) * dx, y, z + (r - (rows - 1) / 2) * dz], [1, 1.25, 1]));
}

/** Caisse de lattes garnie de paille et d'œufs, inclinée vers le client. */
function eggTray(parts: Parts, x: number, y: number, z: number, w = 0.44, d = 0.3, tilt = 0.24, seed = 0) {
  const s: Parts = [];
  s.push(box(w, 0.02, d, C.woodDark, [0, 0.01, 0]));
  for (const k of [-1, 1]) {
    for (const yy of [0.03, 0.072]) s.push(box(w, 0.034, 0.016, C.woodLight, [0, yy, (k * d) / 2]));
    s.push(box(0.016, 0.09, d, C.woodLight, [(k * w) / 2, 0.05, 0]));
  }
  s.push(box(w - 0.03, 0.04, d - 0.03, C.straw, [0, 0.045, 0]));
  eggsOn(s, 0, 0.085, 0, Math.floor((w - 0.06) / 0.068), Math.floor((d - 0.05) / 0.08), 0.068, 0.08, seed);
  place(parts, s, x, y + (Math.sin(tilt) * d) / 2, z, 0, tilt);
  if (tilt) parts.push(box(w * 0.8, Math.sin(tilt) * d * 0.9, 0.03, C.woodDark, [x, y + (Math.sin(tilt) * d) / 2, z - d * 0.4]));
}

/** Panier d'osier à anse, plein d'œufs. */
function basket(parts: Parts, x: number, y: number, z: number, r = 0.13, seed = 0) {
  parts.push(cyl(r, r * 0.76, r * 0.9, 12, 0xb98a50, [x, y + r * 0.45, z]));
  parts.push(cyl(r * 1.08, r * 1.08, 0.022, 12, 0x9a6f3c, [x, y + r * 0.9, z]));
  parts.push(cyl(r * 0.9, r * 0.9, 0.012, 12, C.straw, [x, y + r * 0.94, z]));
  parts.push(finalizeExport(new THREE.TorusGeometry(r * 0.95, 0.011, 5, 12, Math.PI), 0x9a6f3c, [x, y + r * 0.9, z]));
  for (let e = 0; e < 7; e++) {
    const a = e * 1.05;
    const q = e ? r * 0.55 : 0;
    parts.push(sph(0.029, 7, 5, rnd(seed + e) < 0.5 ? EGG_ROUX : EGG_PALE, [x + Math.cos(a) * q, y + r * 0.94 + (e ? 0.025 : 0.055), z + Math.sin(a) * q], [1, 1.2, 1]));
  }
}

/** Boîte de carton ouverte, dix œufs. */
function carton(parts: Parts, x: number, y: number, z: number, seed = 0) {
  parts.push(box(0.36, 0.045, 0.16, CARTON, [x, y + 0.022, z]));
  parts.push(box(0.36, 0.14, 0.014, shade(CARTON, 1.08), [x, y + 0.1, z - 0.095], [-0.3, 0, 0]));
  eggsOn(parts, x, y + 0.058, z, 5, 2, 0.066, 0.07, seed);
}
/** Boîtes fermées empilées. */
function cartonPile(parts: Parts, x: number, y: number, z: number, n: number) {
  for (let i = 0; i < n; i++) {
    parts.push(box(0.34, 0.066, 0.16, i % 2 ? CARTON : shade(CARTON, 0.93), [x + (rnd(i + x * 7) - 0.5) * 0.02, y + 0.035 + i * 0.07, z]));
    parts.push(box(0.12, 0.05, 0.004, SHOP_CREAM, [x, y + 0.036 + i * 0.07, z + 0.083]));
  }
}
/** Petite étiquette de prix, ardoise plantée sur un pique. */
function priceTag(parts: Parts, x: number, y: number, z: number) {
  parts.push(cyl(0.006, 0.006, 0.14, 5, C.woodDark, [x, y + 0.07, z]));
  parts.push(box(0.13, 0.085, 0.012, C.woodDark, [x, y + 0.17, z]));
  parts.push(box(0.11, 0.066, 0.006, SLATE, [x, y + 0.17, z + 0.008]));
  parts.push(box(0.06, 0.01, 0.003, SHOP_CREAM, [x, y + 0.18, z + 0.012]));
  parts.push(box(0.04, 0.01, 0.003, SHOP_CREAM, [x, y + 0.158, z + 0.012]));
}

/** Balance de marchand à plateau et cadran. */
function scales(parts: Parts, x: number, y: number, z: number) {
  parts.push(box(0.2, 0.06, 0.17, SHOP_GREEN, [x, y + 0.03, z]));
  parts.push(cyl(0.02, 0.02, 0.08, 6, IRON, [x, y + 0.09, z]));
  parts.push(cyl(0.11, 0.08, 0.025, 14, 0xd8dcdf, [x, y + 0.135, z]));
  parts.push(cyl(0.05, 0.05, 0.012, 12, SHOP_CREAM, [x, y + 0.045, z + 0.088], [Math.PI / 2, 0, 0]));
  parts.push(box(0.005, 0.035, 0.004, 0xc0392b, [x, y + 0.055, z + 0.096], [0, 0, -0.5]));
}

/** Ardoise sur pied : un œuf dessiné à la craie et trois lignes de prix. */
function chalkboard(parts: Parts, x: number, z: number, ry = 0.3, s = 1) {
  const lean = -0.17;
  const front: Parts = [];
  front.push(box(0.46 * s, 0.68 * s, 0.028, C.woodDark, [0, 0.34 * s, 0]));
  front.push(box(0.38 * s, 0.52 * s, 0.01, SLATE, [0, 0.38 * s, 0.016]));
  front.push(sph(0.055 * s, 8, 6, SHOP_CREAM, [0, 0.54 * s, 0.022], [0.85, 1.15, 0.08]));
  for (let k = 0; k < 3; k++) front.push(box((0.26 - k * 0.05) * s, 0.013, 0.004, SHOP_CREAM, [0, (0.41 - k * 0.075) * s, 0.023]));
  for (const g of front) g.rotateX(lean);
  const back = box(0.44 * s, 0.68 * s, 0.022, shade(C.woodDark, 0.85), [0, 0.34 * s, 0]);
  back.rotateX(-lean).translate(0, 0, -0.24 * s);
  place(parts, [...front, back], x, 0.02, z, ry);
}

/** Bidon à lait garni de fleurs des champs. */
function milkCan(parts: Parts, x: number, z: number, y = 0.03, seed = 0) {
  parts.push(cyl(0.1, 0.11, 0.24, 12, 0xaeb7bd, [x, y + 0.12, z]));
  parts.push(cyl(0.065, 0.1, 0.07, 12, 0xbfc7cc, [x, y + 0.275, z]));
  parts.push(cyl(0.075, 0.07, 0.05, 12, 0xaeb7bd, [x, y + 0.33, z]));
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const q = 0.03 + (i % 3) * 0.035;
    const h = 0.12 + rnd(i + seed) * 0.12;
    const fx = x + Math.cos(a) * q;
    const fz = z + Math.sin(a) * q;
    parts.push(cyl(0.005, 0.005, h, 4, 0x6ea84f, [fx, y + 0.35 + h / 2, fz]));
    parts.push(ico(0.03, 0, [0xf2c94c, 0xffffff, 0xe85d75, 0x8fb0e8][(i + seed) % 4], [fx, y + 0.36 + h, fz]));
  }
}

/** Petit buis en pot de terre. */
function pottedBush(parts: Parts, x: number, z: number, y = 0.03, s = 1) {
  parts.push(cyl(0.15 * s, 0.11 * s, 0.22 * s, 12, 0xb0653f, [x, y + 0.11 * s, z]));
  parts.push(cyl(0.165 * s, 0.165 * s, 0.035 * s, 12, 0xbd7049, [x, y + 0.215 * s, z]));
  parts.push(ico(0.2 * s, 1, 0x7fb35a, [x, y + 0.38 * s, z]));
  parts.push(ico(0.13 * s, 1, 0x8cc065, [x + 0.05 * s, y + 0.5 * s, z + 0.04 * s]));
}

/** Caisses de bois empilées au pied de l'étal. */
function woodCrates(parts: Parts, x: number, z: number, y = 0.03, ry = 0) {
  const crate = (oy: number, r: number, full: boolean, seed: number) => {
    const s: Parts = [];
    s.push(box(0.42, 0.24, 0.3, shade(C.woodDark, 0.72), [0, 0.12, 0]));
    for (const yy of [0.045, 0.12, 0.195]) {
      for (const k of [-1, 1]) s.push(box(0.46, 0.055, 0.016, C.woodLight, [0, yy, k * 0.158]));
      for (const k of [-1, 1]) s.push(box(0.016, 0.055, 0.3, C.woodLight, [k * 0.222, yy, 0]));
    }
    if (full) {
      s.push(box(0.4, 0.03, 0.28, C.straw, [0, 0.235, 0]));
      eggsOn(s, 0, 0.265, 0, 5, 3, 0.075, 0.085, seed);
    }
    place(parts, s, x, y + oy, z, r);
  };
  crate(0, ry, false, 1);
  crate(0.25, ry + 0.16, true, 4);
}

/** Comptoir de planches : façade, plateau vert à partir de la grande échoppe. */
function counter(parts: Parts, x0: number, x1: number, z0: number, z1: number, h: number, top: number) {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  parts.push(box(x1 - x0 - 0.04, h - 0.03, z1 - z0 - 0.04, shade(C.woodDark, 0.72), [cx, (h - 0.03) / 2 + 0.02, cz]));
  boardsZ(parts, x0, x1, 0.05, h - 0.03, z1 - 0.022, HONEY, HONEY_DARK, 0.19);
  boardsX(parts, z0, z1, 0.05, h - 0.03, x1 - 0.022, HONEY, HONEY_DARK, 0.19);
  parts.push(box(x1 - x0 + 0.02, 0.07, 0.02, C.woodDark, [cx, 0.09, z1 + 0.008]));
  parts.push(box(x1 - x0 + 0.1, 0.055, z1 - z0 + 0.08, top, [cx, h, cz]));
}

/** Dallage de pierre sous l'étal, joints clairs. */
function paving(parts: Parts, x0: number, x1: number, z0: number, z1: number, h = 0.03) {
  parts.push(box(x1 - x0, h, z1 - z0, 0xd9cdb4, [(x0 + x1) / 2, h / 2, (z0 + z1) / 2]));
  for (let x = x0 + 0.5; x < x1 - 0.1; x += 0.5) parts.push(box(0.016, 0.004, z1 - z0, 0xc4b79d, [x, h + 0.001, (z0 + z1) / 2]));
  for (let z = z0 + 0.5; z < z1 - 0.1; z += 0.5) parts.push(box(x1 - x0, 0.004, 0.016, 0xc4b79d, [(x0 + x1) / 2, h + 0.001, z]));
}

/** Étagère garnie contre le mur du fond : boîtes, paniers et confitures. */
function stockShelf(parts: Parts, x0: number, x1: number, y: number, z: number, seed = 0) {
  parts.push(box(x1 - x0, 0.03, 0.2, C.woodDark, [(x0 + x1) / 2, y, z]));
  let k = seed;
  for (let x = x0 + 0.2; x < x1 - 0.12; x += 0.4) {
    const r = rnd(k++);
    if (r < 0.45) cartonPile(parts, x, y + 0.015, z, r < 0.2 ? 3 : 2);
    else if (r < 0.75) basket(parts, x, y + 0.015, z, 0.09, k);
    else
      for (let j = -1; j <= 1; j++) {
        parts.push(cyl(0.04, 0.04, 0.1, 9, [0xc0392b, 0xe6a23c, 0x8e3b5a][(j + 1 + k) % 3], [x + j * 0.1, y + 0.065, z]));
        parts.push(cyl(0.043, 0.043, 0.02, 9, SHOP_CREAM, [x + j * 0.1, y + 0.125, z]));
      }
  }
}

/** Planche d'enseigne aux trois œufs, bordée de vert. */
function stallSign(parts: Parts, x: number, y: number, z: number, w = 0.9) {
  parts.push(box(w, 0.26, 0.03, SHOP_GREEN, [x, y, z]));
  parts.push(box(w - 0.06, 0.2, 0.012, SHOP_CREAM, [x, y, z + 0.018]));
  for (const [dx, c] of [
    [-0.13, EGG_ROUX],
    [0, 0xf1dfc0],
    [0.13, EGG_ROUX],
  ] as const)
    parts.push(sph(0.055, 9, 7, c, [x + dx, y - 0.005, z + 0.024], [0.85, 1.2, 0.3]));
  for (const s of [-1, 1]) parts.push(box(w * 0.2, 0.02, 0.006, SHOP_GREEN, [x + s * w * 0.34, y, z + 0.026]));
}

/** Niveau 1 : une table de marché en planches sous une toile rayée à deux pans, quatre perches. */
export function stallMarket(parts: Parts) {
  const [x0, x1, zb, zf] = [-0.1, 2.1, 0.24, 0.92];
  // quatre perches, traverses et tendeurs
  for (const x of [x0 - 0.03, x1 + 0.03])
    for (const z of [zb - 0.08, zf + 0.02]) {
      parts.push(box(0.055, 1.62, 0.055, C.woodDark, [x, 0.81, z]));
      parts.push(box(0.1, 0.04, 0.1, STONE_DARK, [x, 0.02, z]));
    }
  for (const z of [zb - 0.08, zf + 0.02]) parts.push(box(x1 - x0 + 0.1, 0.045, 0.045, C.woodDark, [1, 1.6, z]));
  for (const x of [x0 - 0.03, x1 + 0.03]) parts.push(box(0.045, 0.045, zf - zb + 0.1, C.woodDark, [x, 1.6, (zb + zf) / 2]));
  // toile à deux pans : faîtage le long de x
  const cz = (zb + zf) / 2 - 0.08;
  const depth = 0.56;
  const tilt = 0.52;
  stripes(parts, x0 - 0.14, x1 + 0.14, 1.91, cz, depth, tilt, 0.22, 1);
  stripes(parts, x0 - 0.14, x1 + 0.14, 1.91, cz, depth, tilt, 0.22, -1);
  parts.push(cyl(0.022, 0.022, x1 - x0 + 0.34, 7, SHOP_GREEN, [1, 1.92, cz], [0, 0, Math.PI / 2]));
  for (const s of [-1, 1]) parts.push(sph(0.034, 7, 5, C.woodDark, [1 + s * ((x1 - x0) / 2 + 0.18), 1.92, cz]));
  // table : tréteaux de planches, plateau et nappe de lin qui dépasse
  counter(parts, x0 + 0.06, x1 - 0.06, zb + 0.06, zf - 0.06, 0.68, C.woodLight);
  // la marchandise
  eggTray(parts, 0.3, 0.71, 0.63, 0.46, 0.38, 0.32, 2);
  eggTray(parts, 0.86, 0.71, 0.63, 0.46, 0.38, 0.32, 11);
  basket(parts, 1.34, 0.71, 0.66, 0.14, 3);
  cartonPile(parts, 1.77, 0.71, 0.62, 3);
  priceTag(parts, 0.58, 0.7, 0.84);
  // l'enseigne aux œufs, clouée au comptoir
  stallSign(parts, 1, 0.4, zf - 0.03, 0.86);
  chalkboard(parts, -0.62, 0.36);
}

/** Niveau 2 : la même table sous un vrai toit de tuiles, un fond de planches et son étagère. */
export function stallRoofed(parts: Parts, windows: THREE.Mesh[]) {
  const [x0, x1, zb, zf] = [-0.36, 2.36, 0.14, 1.1];
  const w = x1 - x0;
  paving(parts, x0 - 0.14, x1 + 0.14, 0.0, 1.24);
  // poteaux de charpente, sablières et aisseliers
  for (const x of [x0 + 0.05, x1 - 0.05])
    for (const z of [zb + 0.05, zf - 0.05]) {
      parts.push(box(0.09, 1.66, 0.09, C.woodDark, [x, 0.86, z]));
      parts.push(box(0.14, 0.08, 0.14, STONE_DARK, [x, 0.05, z]));
    }
  for (const z of [zb + 0.05, zf - 0.05]) parts.push(box(w, 0.09, 0.08, C.woodDark, [1, 1.66, z]));
  for (const [x, s] of [
    [x0 + 0.05, 1],
    [x1 - 0.05, -1],
  ] as const)
    parts.push(box(0.05, 0.38, 0.05, C.woodDark, [x + s * 0.13, 1.49, zf - 0.05], [0, 0, -s * 0.78]));
  // fond de planches et petits côtés
  parts.push(box(w - 0.1, 1.56, 0.04, shade(C.woodDark, 0.75), [1, 0.84, zb + 0.03]));
  boardsZ(parts, x0 + 0.09, x1 - 0.09, 0.06, 1.62, zb + 0.05, HONEY, HONEY_DARK, 0.2);
  boardsX(parts, zb + 0.09, zf - 0.1, 0.06, 0.66, x1 - 0.06, HONEY, HONEY_DARK, 0.18);
  parts.push(box(0.05, 0.05, zf - zb - 0.18, C.woodDark, [x1 - 0.05, 0.68, (zb + zf) / 2]));
  stockShelf(parts, x0 + 0.18, x1 - 0.18, 0.98, zb + 0.18, 5);
  // toit à deux pans de tuiles, et le store rayé devant
  gableRoof(parts, { cx: 1, cz: (zb + zf) / 2, y: 1.7, w, d: zf - zb, h: 0.5, over: 0.1, side: 0.13, a: TILE, b: TILE_DARK, n: 5, ridge: TILE_RIDGE, rive: SHOP_GREEN, gable: HONEY });
  stripes(parts, x0 + 0.02, x1 - 0.02, 1.6, zf + 0.0, 0.3, 0.5, 0.22);
  // comptoir et marchandise
  counter(parts, x0 + 0.12, x1 - 0.12, zf - 0.46, zf + 0.02, 0.72, C.woodLight);
  eggTray(parts, 0.06, 0.75, 0.9, 0.46, 0.38, 0.32, 2);
  eggTray(parts, 0.62, 0.75, 0.9, 0.46, 0.38, 0.32, 11);
  basket(parts, 1.12, 0.75, 0.93, 0.14, 3);
  basket(parts, 1.46, 0.75, 0.93, 0.12, 8);
  cartonPile(parts, 1.94, 0.75, 0.92, 3);
  priceTag(parts, 0.34, 0.74, 1.08);
  // la même enseigne sur le comptoir, la lanterne sur le poteau
  stallSign(parts, 1, 0.42, zf + 0.05, 0.9);
  lantern(parts, windows, x1 - 0.05, 1.22, zf);
  chalkboard(parts, x0 + 0.02, 1.56, 0.22);
  milkCan(parts, x1 + 0.02 + 0.2, 0.3, 0.03, 2);
}

/** Niveau 3 : une échoppe fermée sur trois côtés, soubassement de pierre et grande ouverture sur la rue. */
export function stallCabin(parts: Parts, windows: THREE.Mesh[]) {
  const [x0, x1, zb, zf] = [-0.52, 2.52, 0.1, 1.06];
  const w = x1 - x0;
  const H = 1.74;
  paving(parts, x0 - 0.14, x1 + 0.14, 0, 1.52);
  hutBody(parts, x0, x1, zb, zf, H, 0.24, [[x0 + 0.24, x1 - 0.24]]);
  stockShelf(parts, x0 + 0.24, x1 - 0.24, 1.22, zb + 0.22, 5);
  stockShelf(parts, x0 + 0.24, x1 - 0.24, 0.92, zb + 0.22, 14);
  gableRoof(parts, { cx: 1, cz: (zb + zf) / 2, y: H, w, d: zf - zb, h: 0.62, over: 0.16, side: 0.16, a: TILE, b: TILE_DARK, n: 6, ridge: TILE_RIDGE, rive: SHOP_GREEN, gable: HONEY });
  stripes(parts, x0 + 0.08, x1 - 0.08, 1.58, zf + 0.02, 0.4, 0.42, 0.22);
  counter(parts, x0 + 0.14, x1 - 0.14, zf - 0.06, 1.38, 0.76, C.woodLight);
  eggTray(parts, -0.06, 0.79, 1.18, 0.48, 0.36, 0.32, 2);
  eggTray(parts, 0.5, 0.79, 1.18, 0.48, 0.36, 0.32, 11);
  basket(parts, 1.0, 0.79, 1.22, 0.14, 3);
  basket(parts, 1.33, 0.79, 1.22, 0.12, 8);
  scales(parts, 1.68, 0.79, 1.18);
  cartonPile(parts, 2.1, 0.79, 1.18, 3);
  priceTag(parts, 0.22, 0.78, 1.36);
  stallSign(parts, 1, 0.45, 1.41, 1);
  // côté : fenêtre à volets verts, lanterne
  sideWindow(parts, windows, x1, 1.06, (zb + zf) / 2, 0.34, 0.4);
  lantern(parts, windows, x0 + 0.12, 1.2, zf);
  lantern(parts, windows, x1 - 0.12, 1.2, zf);
  chalkboard(parts, x0 + 0.02, 1.8, 0.22);
  milkCan(parts, x1 + 0.3, 0.26, 0.03, 2);
}

/** Murs de planches sur soubassement, avec de grandes ouvertures en façade (ouvertures : [x0, x1]). */
function hutBody(parts: Parts, x0: number, x1: number, zb: number, zf: number, H: number, plinth: number, holes: Array<[number, number]>) {
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  const cz = (zb + zf) / 2;
  const dark = shade(C.woodDark, 0.62);
  const sill = 0.72;
  const top = H - 0.18;
  // fond, côtés : âme sombre et planches (dehors comme dedans)
  parts.push(box(w, H, 0.06, dark, [cx, H / 2, zb + 0.03]));
  boardsZ(parts, x0 + 0.06, x1 - 0.06, 0.05, H, zb + 0.06, HONEY, HONEY_DARK, 0.2);
  for (const x of [x0 + 0.03, x1 - 0.05]) parts.push(box(0.06, H, zf - zb, dark, [x, H / 2, cz]));
  boardsX(parts, zb, zf, plinth, H, x1 - 0.022, HONEY, HONEY_DARK, 0.16);
  // façade : sous l'ouverture, entre les ouvertures et au-dessus
  parts.push(box(w, sill, 0.05, dark, [cx, sill / 2, zf - 0.045]));
  parts.push(box(w, H - top, 0.05, C.woodDark, [cx, (H + top) / 2, zf - 0.03]));
  let from = x0;
  for (const [a, b] of [...holes, [x1, x1] as [number, number]]) {
    if (a - from > 0.02) {
      parts.push(box(a - from, H, 0.05, dark, [(a + from) / 2, H / 2, zf - 0.045]));
      boardsZ(parts, from, a, plinth, H, zf - 0.022, HONEY, HONEY_DARK, 0.16);
    }
    from = b;
  }
  // encadrement vert des ouvertures et des angles
  for (const [a, b] of holes) {
    for (const x of [a, b]) parts.push(box(0.07, top - sill, 0.07, SHOP_GREEN, [x, (top + sill) / 2, zf]));
    parts.push(box(b - a + 0.14, 0.07, 0.07, SHOP_GREEN, [(a + b) / 2, top, zf]));
  }
  for (const [x, z] of [
    [x0, zf],
    [x1, zf],
    [x1, zb],
  ])
    parts.push(box(0.09, H - plinth, 0.09, SHOP_GREEN, [x, (H + plinth) / 2, z]));
  // plancher et soubassement de moellons
  parts.push(box(w - 0.1, 0.06, zf - zb - 0.1, C.woodDark, [cx, 0.05, cz]));
  parts.push(box(0.07, plinth, zf - zb + 0.06, STONE, [x1 - 0.01, plinth / 2, cz]));
  parts.push(box(w + 0.06, plinth, 0.07, STONE, [cx, plinth / 2, zf - 0.01]));
  stones(parts, x0 - 0.02, x1 + 0.025, zb, zf + 0.025, plinth);
}

/** Petite fenêtre du côté, volets verts et jardinière fleurie. */
function sideWindow(parts: Parts, windows: THREE.Mesh[], x: number, y: number, z: number, w: number, h: number) {
  farmWindow(parts, windows, x - 0.02, y, z, w, h, true);
  for (const s of [-1, 1]) {
    const sz = z + s * (w / 2 + 0.05 + w * 0.26);
    parts.push(box(0.03, h + 0.06, w * 0.5, SHOP_GREEN, [x + 0.02, y, sz]));
    for (const yy of [-0.3, 0.3]) parts.push(box(0.014, 0.03, w * 0.44, SHOP_GREEN_LIGHT, [x + 0.04, y + yy * h, sz]));
  }
  parts.push(box(0.16, 0.11, w + 0.2, C.woodDark, [x + 0.09, y - h / 2 - 0.13, z]));
  for (let i = 0; i < 6; i++) {
    const fz = z - w / 2 - 0.02 + (i * (w + 0.04)) / 5;
    parts.push(ico(0.06, 0, i % 2 ? 0x7fb35a : 0x6ea84f, [x + 0.1, y - h / 2 - 0.05, fz]));
    parts.push(ico(0.034, 0, GERANIUMS[i % 4], [x + 0.14, y - h / 2 + 0.0, fz + 0.01]));
  }
}

/** La même fenêtre fleurie sur un mur tourné de `ry` (π : côté -x, π/2 : arrière). */
function sideWindowTurned(parts: Parts, windows: THREE.Mesh[], x: number, y: number, z: number, w: number, h: number, ry: number) {
  const sub: Parts = [];
  const panes: THREE.Mesh[] = [];
  sideWindow(sub, panes, 0, y, 0, w, h);
  place(parts, sub, x, 0, z, ry);
  for (const m of panes) {
    m.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), ry).add(new THREE.Vector3(x, 0, z));
    m.rotation.y += ry;
    windows.push(m);
  }
}

/** Niveau 4 : l'échoppe allongée, deux guichets sous le même auvent, le nom de la ferme sur le toit. */
export function stallLong(parts: Parts, windows: THREE.Mesh[]) {
  const [x0, x1, zb, zf] = [-1.14, 3.14, 0.04, 1.36];
  const w = x1 - x0;
  const cz = (zb + zf) / 2;
  const H = 1.82;
  paving(parts, x0 - 0.16, x1 + 0.16, -0.06, 1.88);
  hutBody(parts, x0, x1, zb, zf, H, 0.3, [
    [x0 + 0.24, 0.88],
    [1.12, x1 - 0.24],
  ]);
  for (const [a, b, s] of [
    [x0 + 0.26, 0.86, 5],
    [1.14, x1 - 0.26, 21],
  ]) {
    stockShelf(parts, a, b, 1.26, zb + 0.22, s);
    stockShelf(parts, a, b, 0.94, zb + 0.22, s + 9);
  }
  const roof = gableRoof(parts, { cx: 1, cz, y: H, w, d: zf - zb, h: 0.8, over: 0.18, side: 0.18, a: TILE, b: TILE_DARK, n: 7, ridge: TILE_RIDGE, rive: SHOP_GREEN, gable: HONEY });
  stripes(parts, x0 + 0.06, x1 - 0.06, 1.65, zf + 0.02, 0.42, 0.42, 0.23);
  // un comptoir par guichet
  counter(parts, x0 + 0.12, 0.9, zf - 0.06, 1.72, 0.78, SHOP_GREEN);
  counter(parts, 1.1, x1 - 0.12, zf - 0.06, 1.72, 0.78, SHOP_GREEN);
  for (const [o, s] of [
    [-0.7, 2],
    [1.44, 17],
  ]) {
    eggTray(parts, o, 0.81, 1.52, 0.46, 0.34, 0.3, s);
    basket(parts, o + 0.48, 0.81, 1.54, 0.13, s);
    priceTag(parts, o + 0.26, 0.8, 1.69);
  }
  carton(parts, 0.42, 0.81, 1.54, 6);
  scales(parts, 2.3, 0.81, 1.52);
  cartonPile(parts, 2.72, 0.81, 1.52, 3);
  // jambes de force de l'enseigne (le nom de la ferme est peint dans models.ts)
  signBoard(parts, 1, 2.2, zf + 0.34, 2.9, 0.42);
  sideWindow(parts, windows, x1, 1.12, cz, 0.42, 0.44);
  lantern(parts, windows, x0 + 0.12, 1.3, zf);
  lantern(parts, windows, 1, 1.3, zf);
  lantern(parts, windows, x1 - 0.12, 1.3, zf);
  weathervane(parts, x0 + 0.35, roof.ridgeY - 0.02, cz, 0.9);
  chalkboard(parts, x0 + 0.02, 2.14, 0.22);
  woodCrates(parts, x1 + 0.42, 0.3, 0, 0.12);
}

/** Panneau de l'enseigne au nom de la ferme : fond vert, filets d'or, jambes de force vers le toit. */
function signBoard(parts: Parts, x: number, y: number, z: number, w: number, h: number) {
  parts.push(box(w, h, 0.05, SHOP_GREEN, [x, y, z]));
  for (const s of [-1, 1]) parts.push(box(w + 0.1, 0.035, 0.08, 0xd9b35a, [x, y + (s * h) / 2 + s * 0.015, z]));
  for (const s of [-1, 1]) parts.push(box(0.045, 0.045, 0.6, IRON, [x + s * w * 0.4, y + 0.02, z - 0.28], [0.1, 0, 0]));
}

/** Niveau 5 : la boutique, on entre : porte vitrée, vitrines garnies, comptoir sur sa terrasse. */
export function stallShop(parts: Parts, windows: THREE.Mesh[]) {
  const [x0, x1, zb, zf] = [-1.3, 4.7, -0.1, 2];
  const w = x1 - x0;
  const cx = (x0 + x1) / 2;
  const cz = (zb + zf) / 2;
  const H = 2.02;
  paving(parts, x0 - 0.2, x1 + 0.2, -0.2, 3.5, 0.07);
  shopWalls(parts, x0, x1, zb, zf, H, 0.32);
  shopWindow(parts, windows, 0.02, 0.98, zf, 2.1, 0.96);
  shopWindow(parts, windows, 2.26, 0.98, zf, 1.7, 0.96);
  shopDoor(parts, windows, 3.95, zf, 0.07);
  parts.push(box(4.9, 0.12, 0.05, SHOP_GREEN, [1.16, 1.68, zf + 0.025]));
  stripes(parts, x0 + 0.14, 3.24, 1.64, zf + 0.04, 0.58, 0.34, 0.24);
  const roof = gableRoof(parts, { cx, cz, y: H, w, d: zf - zb, h: 1.0, over: 0.22, side: 0.2, a: TILE, b: TILE_DARK, n: 8, ridge: TILE_RIDGE, rive: SHOP_GREEN, gable: HONEY });
  signBoard(parts, 1.1, 2.24, zf + 0.44, 3.72, 0.5);
  const [ey, ez] = roof.at(1, roof.len, 0);
  parts.push(box(w + 0.34, 0.055, 0.075, 0xc9ccd1, [cx, ey - 0.05, ez - 0.02]));
  parts.push(cyl(0.026, 0.026, ey - 0.12, 8, 0xc9ccd1, [x1 + 0.1, (ey + 0.06) / 2, zf + 0.09]));
  weathervane(parts, x0 + 0.6, roof.ridgeY - 0.02, cz, 1);
  parts.push(box(0.34, 0.62, 0.34, 0xc9b9a0, [3.7, roof.ridgeY + 0.12, cz - 0.28]));
  parts.push(box(0.4, 0.055, 0.4, STONE_DARK, [3.7, roof.ridgeY + 0.45, cz - 0.28]));
  sideWindow(parts, windows, x1, 1.12, cz, 0.62, 0.6);
  lantern(parts, windows, 3.36, 1.42, zf + 0.01);
  lantern(parts, windows, 4.54, 1.42, zf + 0.01);
  // le comptoir de vente, dehors, devant les vitrines
  counter(parts, -0.3, 3.1, 2.65, 3.07, 0.8, SHOP_GREEN);
  eggTray(parts, 0.04, 0.83, 2.86, 0.46, 0.32, 0.22, 2);
  basket(parts, 0.5, 0.83, 2.88, 0.13, 3);
  carton(parts, 0.95, 0.83, 2.9, 6);
  scales(parts, 1.4, 0.83, 2.84);
  eggTray(parts, 1.88, 0.83, 2.86, 0.46, 0.32, 0.22, 17);
  basket(parts, 2.32, 0.83, 2.88, 0.12, 9);
  cartonPile(parts, 2.74, 0.83, 2.86, 3);
  priceTag(parts, 0.3, 0.82, 3.04);
  priceTag(parts, 2.12, 0.82, 3.04);
  chalkboard(parts, -1.12, 2.3, 0.3, 1.05);
  pottedBush(parts, 3.34, zf + 0.26, 0.07);
  pottedBush(parts, 4.6, zf + 0.26, 0.07);
}

/** Murs du magasin : planches miel sur moellons, angles verts. */
function shopWalls(parts: Parts, x0: number, x1: number, zb: number, zf: number, H: number, plinth: number) {
  const cx = (x0 + x1) / 2;
  const cz = (zb + zf) / 2;
  parts.push(box(x1 - x0 - 0.05, H, zf - zb - 0.05, shade(C.woodDark, 0.62), [cx, H / 2, cz]));
  boardsZ(parts, x0, x1, plinth, H, zf - 0.022, HONEY, HONEY_DARK, 0.19);
  boardsX(parts, zb, zf, plinth, H, x1 - 0.022, HONEY, HONEY_DARK, 0.19);
  parts.push(box(x1 - x0 + 0.04, plinth, zf - zb + 0.04, STONE, [cx, plinth / 2, cz]));
  stones(parts, x0 - 0.02, x1 + 0.02, zb, zf + 0.02, plinth);
  for (const [x, z] of [
    [x0, zf],
    [x1, zf],
    [x1, zb],
  ])
    parts.push(box(0.1, H, 0.1, SHOP_GREEN, [x, H / 2, z]));
}

/** Les deux autres côtés de ces murs (l'arrière et le côté -x), pour un bâtiment qu'on peut tourner. */
function shopWallsBack(parts: Parts, x0: number, x1: number, zb: number, zf: number, H: number, plinth: number) {
  const sub: Parts = [];
  const hw = (x1 - x0) / 2;
  const hd = (zf - zb) / 2;
  boardsZ(sub, -hw, hw, plinth, H, hd - 0.022, HONEY, HONEY_DARK, 0.19);
  boardsX(sub, -hd, hd, plinth, H, hw - 0.022, HONEY, HONEY_DARK, 0.19);
  stones(sub, -hw - 0.02, hw + 0.02, -hd, hd + 0.02, plinth);
  sub.push(box(0.1, H, 0.1, SHOP_GREEN, [hw, H / 2, hd]));
  place(parts, sub, (x0 + x1) / 2, 0, (zb + zf) / 2, Math.PI);
}

/** Porte vitrée verte du magasin, imposte, seuil de pierre et petit auvent. */
function shopDoor(parts: Parts, windows: THREE.Mesh[], dx: number, zf: number, ground: number) {
  parts.push(box(1.06, 1.62, 0.03, SHOP_GREEN, [dx, 0.85, zf + 0.018]));
  windows.push(glassPane(0.66, 0.9, [dx, 0.98, zf + 0.04], 0, 0.012));
  windows.push(glassPane(0.86, 0.18, [dx, 1.56, zf + 0.04], 0, 0.012));
  parts.push(box(0.05, 0.96, 0.02, SHOP_GREEN_LIGHT, [dx, 0.98, zf + 0.05]));
  parts.push(box(0.05, 0.05, 0.05, 0xd9b35a, [dx + 0.3, 0.86, zf + 0.06]));
  parts.push(box(1.2, 0.05, 0.42, 0xbfb29a, [dx, ground + 0.025, zf + 0.21]));
  parts.push(box(1.32, 0.04, 0.6, SHOP_GREEN, [dx, 1.92, zf + 0.26], [0.22, 0, 0]));
  for (const s2 of [-1, 1]) parts.push(box(0.03, 0.03, 0.44, IRON, [dx + s2 * 0.56, 1.8, zf + 0.2], [-0.5, 0, 0]));
}

// ======================================================== HÔTEL DE VILLE ====
/** Tronc de pyramide à base rectangulaire : les deux pentes d'un toit à la Mansart. */
function frustum(w0: number, d0: number, w1: number, d1: number, h: number, color: number, p: V3) {
  const g = new THREE.BoxGeometry(1, h, 1);
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const top = a.getY(i) > 0;
    a.setXYZ(i, a.getX(i) * (top ? w1 : w0), a.getY(i), a.getZ(i) * (top ? d1 : d0));
  }
  const out = finalizeExport(g, color, p);
  out.computeVertexNormals();
  return out;
}

/** Plaque gravée au fronton. */
function hallPlaque(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = Math.round((1024 * h) / w);
  const g = c.getContext('2d')!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const draw = () => {
    g.fillStyle = '#20364d';
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = '#e3b23c';
    g.lineWidth = 7;
    g.strokeRect(10, 10, c.width - 20, c.height - 20);
    g.fillStyle = '#f7e6b2';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = "700 88px Georgia, 'Times New Roman', serif";
    g.fillText('HÔTEL DE VILLE', c.width / 2, c.height / 2 + 5, c.width - 70);
    tex.needsUpdate = true;
  };
  draw();
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: tex }));
}

/** Drapeau tricolore qui flotte au vent : on déforme ses sommets à chaque image. */
function hallFlag(w: number, h: number) {
  const n = 15;
  const geo = new THREE.PlaneGeometry(w, h, n, 4).toNonIndexed();
  geo.translate(w / 2, 0, 0);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const stripes = [new THREE.Color(0x24439c), new THREE.Color(0xf7f7f2), new THREE.Color(0xd9303a)];
  for (let i = 0; i < pos.count; i += 3) {
    const mid = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const col = stripes[Math.min(2, Math.floor((mid / w) * 3))];
    for (let k = 0; k < 3; k++) col.toArray(colors, (i + k) * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const base = Float32Array.from(pos.array as Float32Array);
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  m.castShadow = true;
  return {
    mesh: m,
    wave(t: number) {
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        const k = x / w;
        pos.setXYZ(i, x * (1 - 0.03 * Math.sin(t * 2.1)), base[i * 3 + 1] + Math.sin(x * 4.2 - t * 3.1) * 0.035 * k, Math.sin(x * 6.5 - t * 5.2) * 0.075 * k + Math.sin(x * 2.4 - t * 1.9) * 0.05 * k);
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    },
  };
}

export interface TownHall {
  group: THREE.Group;
  /** Heure de jeu (0 à 24) et temps qui passe : l'horloge donne l'heure de la ferme, le drapeau flotte. */
  tick(hours: number, time: number): void;
}

/**
 * Hôtel de ville à la française, où logent les salariés de la ferme : rez-de-chaussée en pierre de
 * taille, étage enduit aux chaînages clairs, hautes fenêtres à volets et jardinières, toit à la
 * Mansart en ardoise et ses lucarnes, pavillon central à fronton, perron, colonnes et balcon de fer
 * forgé, beffroi à horloge, cloche dorée et drapeau. Origine : milieu de la façade, au sol.
 */
export function townHall(): TownHall {
  const parts: Parts = [];
  const windows: THREE.Mesh[] = [];
  const group = new THREE.Group();

  const CREAM = 0xf3e7cf;
  const ASHLAR = 0xdfd3bb;
  const ASHLAR_J = 0xc9bca3;
  const TUFFEAU = 0xfaf3e4;
  const PLINTH = 0xa99d8a;
  const SLATE = 0x56636f;
  const SLATE_D = 0x47535f;
  const ZINC = 0xa4afb9;
  const SHUTTER = 0x4f7f9c;
  const GOLD = 0xe3b23c;
  const DOOR = 0x23435a;
  const HEDGE = 0x5a8a45;

  const W = 4.5; // demi-largeur
  const D = 4.3; // profondeur
  const PW = 1.65; // demi-largeur du pavillon central
  const PZ = 0.42; // saillie du pavillon
  const H1 = 1.75; // haut du rez-de-chaussée
  const H2 = 3.25; // haut de l'étage
  const PH = 3.6; // haut du pavillon
  const cz = -D / 2;
  const pcz = (PZ - D) / 2;
  const pd = D + PZ;

  /** Un volume à deux niveaux : soubassement, pierre de taille à joints creux, bandeau, corniche. */
  const shell = (w: number, d: number, z: number, top: number) => {
    parts.push(box(w, top, d, CREAM, [0, top / 2, z]));
    parts.push(box(w + 0.12, 0.24, d + 0.12, PLINTH, [0, 0.12, z]));
    parts.push(box(w + 0.04, H1 - 0.24, d + 0.04, ASHLAR, [0, 0.24 + (H1 - 0.24) / 2, z]));
    for (let y = 0.44; y < H1 - 0.08; y += 0.22) parts.push(box(w + 0.06, 0.016, d + 0.06, ASHLAR_J, [0, y, z]));
    parts.push(box(w + 0.14, 0.09, d + 0.14, TUFFEAU, [0, H1 + 0.02, z]));
    parts.push(box(w + 0.16, 0.09, d + 0.16, TUFFEAU, [0, top - 0.02, z]));
    parts.push(box(w + 0.32, 0.07, d + 0.32, TUFFEAU, [0, top + 0.06, z]));
  };
  shell(W * 2, D, cz, H2);
  shell(PW * 2, pd, pcz, PH);

  // chaînages d'angle de l'étage, en harpe sur la façade et le côté
  let i = 0;
  for (let y = H1 + 0.16; y < H2 - 0.1; y += 0.2, i++) {
    const s = i % 2 ? 0.12 : 0.18;
    for (const sx of [-1, 1]) parts.push(box(s, 0.16, 0.03, TUFFEAU, [sx * (W - s / 2), y, 0.015]));
    parts.push(box(0.03, 0.16, s, TUFFEAU, [W + 0.015, y, -s / 2]));
    parts.push(box(0.03, 0.16, s, TUFFEAU, [W + 0.015, y, -D + s / 2]));
  }
  // pilastres du pavillon
  for (const sx of [-1, 1]) parts.push(box(0.16, PH - H1 - 0.1, 0.05, TUFFEAU, [sx * (PW - 0.08), (PH + H1) / 2, PZ + 0.025]));

  // ------------------------------------------------------------- Fenêtres ----
  const archWindow = (x: number, z: number, w: number, h: number) => {
    const y = 0.26 + 0.1 + h / 2;
    parts.push(cyl(w / 2 + 0.07, w / 2 + 0.07, 0.03, 14, TUFFEAU, [x, y + h / 2, z + 0.012], [Math.PI / 2, 0, 0]));
    const fan = new THREE.Mesh(new THREE.CircleGeometry(w / 2 - 0.01, 12, 0, Math.PI), GLOW);
    fan.position.set(x, y + h / 2 + 0.01, z + 0.03);
    windows.push(fan);
    parts.push(box(0.09, 0.13, 0.05, TUFFEAU, [x, y + h / 2 + w / 2 + 0.05, z + 0.03]));
    windowZ(parts, windows, x, y, z, w, h, TUFFEAU);
  };
  for (const sx of [-1, 1]) {
    for (const x of [2.15, 3.03, 3.91]) {
      archWindow(sx * x, 0, 0.4, 0.84);
      windowZ(parts, windows, sx * x, H1 + 0.72, 0, 0.32, 0.98, TUFFEAU, { shutters: SHUTTER, flowers: true });
    }
    archWindow(sx * 1.2, PZ, 0.38, 0.84);
    windowZ(parts, windows, sx * 1.16, H1 + 0.72, PZ, 0.38, 0.98, TUFFEAU);
    // fronton triangulaire au-dessus des fenêtres du pavillon
    parts.push(prism(0.08, 0.13, 0.62, TUFFEAU, [sx * 1.16, H1 + 1.27, PZ + 0.04], Math.PI / 2));
  }
  // côté tourné vers la caméra
  for (const z of [-0.8, -2.15, -3.5]) {
    windowX(parts, windows, W, 0.86, z, 0.42, 0.86, TUFFEAU);
    windowX(parts, windows, W, H1 + 0.72, z, 0.4, 0.98, TUFFEAU);
  }

  // ---------------------------------------------------- Porte, perron, balcon ----
  [
    [2.5, 0.7, 0.03],
    [2.2, 0.48, 0.09],
    [1.9, 0.26, 0.15],
  ].forEach(([w, d, y]) => parts.push(box(w, 0.06, d, 0xcfc5b2, [0, y, PZ + d / 2])));
  const doorW = 0.96;
  const doorH = 1.22;
  const sill = 0.18;
  parts.push(cyl(0.56, 0.56, 0.05, 18, TUFFEAU, [0, sill + doorH, PZ + 0.02], [Math.PI / 2, 0, 0]));
  parts.push(box(doorW + 0.22, doorH + 0.06, 0.06, TUFFEAU, [0, sill + (doorH + 0.06) / 2, PZ + 0.024]));
  for (const s of [-1, 1]) {
    parts.push(box(doorW / 2 - 0.012, doorH, 0.03, DOOR, [(s * doorW) / 4, sill + doorH / 2, PZ + 0.058]));
    for (const y of [0.34, 0.86]) parts.push(box(doorW / 2 - 0.13, 0.38, 0.012, shade(DOOR, 1.35), [(s * doorW) / 4, sill + y, PZ + 0.078]));
    parts.push(ico(0.024, 0, GOLD, [s * 0.05, sill + 0.6, PZ + 0.085]));
  }
  const fan = new THREE.Mesh(new THREE.CircleGeometry(0.47, 16, 0, Math.PI), GLOW);
  fan.position.set(0, sill + doorH + 0.02, PZ + 0.052);
  windows.push(fan);
  for (let k = -1; k <= 1; k++) parts.push(box(0.018, 0.46, 0.012, TUFFEAU, [k * 0.2, sill + doorH + 0.24, PZ + 0.058], [0, 0, -k * 0.5]));
  parts.push(box(0.13, 0.17, 0.08, TUFFEAU, [0, sill + doorH + 0.5, PZ + 0.05]));
  // colonnes de part et d'autre de la porte
  for (const s of [-1, 1]) {
    const cx = s * 0.74;
    parts.push(box(0.24, 0.1, 0.24, TUFFEAU, [cx, sill + 0.05, PZ + 0.2]));
    parts.push(cyl(0.07, 0.085, H1 - sill - 0.2, 10, TUFFEAU, [cx, (H1 + sill) / 2, PZ + 0.2]));
    parts.push(box(0.22, 0.09, 0.22, TUFFEAU, [cx, H1 - 0.1, PZ + 0.2]));
  }
  // balcon en fer forgé, sur les colonnes
  const by = H1 + 0.04;
  parts.push(box(1.9, 0.09, 0.6, TUFFEAU, [0, by, PZ + 0.28]));
  for (let x = -0.9; x <= 0.901; x += 0.1) parts.push(box(0.016, 0.38, 0.016, IRON, [x, by + 0.23, PZ + 0.55]));
  for (let z = 0.08; z < 0.54; z += 0.1) for (const s of [-1, 1]) parts.push(box(0.016, 0.38, 0.016, IRON, [s * 0.9, by + 0.23, PZ + z]));
  parts.push(box(1.86, 0.03, 0.03, IRON, [0, by + 0.42, PZ + 0.55]));
  for (const s of [-1, 1]) parts.push(box(0.03, 0.03, 0.5, IRON, [s * 0.9, by + 0.42, PZ + 0.3]));
  parts.push(box(1.84, 0.02, 0.02, GOLD, [0, by + 0.09, PZ + 0.55]));
  // porte-fenêtre du balcon
  windowZ(parts, windows, 0, H1 + 0.68, PZ, 0.56, 1.1, TUFFEAU);
  parts.push(prism(0.08, 0.15, 0.82, TUFFEAU, [0, H1 + 1.28, PZ + 0.04], Math.PI / 2));

  // plaque gravée, sous le fronton
  parts.push(box(2.54, 0.36, 0.04, TUFFEAU, [0, H1 + 1.62, PZ + 0.02]));
  const plaque = hallPlaque(2.42, 0.28);
  plaque.position.set(0, H1 + 1.62, PZ + 0.045);
  group.add(plaque);

  // ----------------------------------------------------------------- Toits ----
  const r0 = H2 + 0.1;
  parts.push(frustum(W * 2 + 0.22, D + 0.22, W * 2 - 0.9, D - 0.95, 1.0, SLATE, [0, r0 + 0.5, cz]));
  parts.push(frustum(W * 2 - 0.9, D - 0.95, W * 2 - 2.6, 1.1, 0.4, SLATE_D, [0, r0 + 1.2, cz]));
  for (const t of [0.2, 0.4, 0.6, 0.8]) parts.push(box(W * 2 + 0.22 - 1.12 * t + 0.01, 0.014, D + 0.22 - 1.17 * t + 0.01, SLATE_D, [0, r0 + t, cz]));
  parts.push(box(W * 2 - 0.86, 0.045, D - 0.91, ZINC, [0, r0 + 1.0, cz]));
  parts.push(box(W * 2 - 2.56, 0.04, 1.14, SLATE_D, [0, r0 + 1.42, cz]));
  parts.push(box(W * 2 - 2.5, 0.03, 0.06, ZINC, [0, r0 + 1.45, cz]));
  // crête de fer forgé et épis dorés sur le faîtage
  for (let x = -W + 1.4; x <= W - 1.399; x += 0.34) parts.push(box(0.018, 0.12, 0.018, IRON, [x, r0 + 1.5, cz]));
  parts.push(box(W * 2 - 2.8, 0.018, 0.018, IRON, [0, r0 + 1.55, cz]));
  for (const s of [-1, 1]) {
    parts.push(cyl(0.012, 0.022, 0.36, 6, IRON, [s * (W - 1.35), r0 + 1.6, cz]));
    parts.push(ico(0.042, 0, GOLD, [s * (W - 1.35), r0 + 1.8, cz]));
  }
  // lucarnes de la façade et du côté
  const dormerZ = (x: number) => {
    parts.push(box(0.52, 0.56, 0.52, CREAM, [x, r0 + 0.38, -0.26]));
    parts.push(prism(0.68, 0.22, 0.68, SLATE, [x, r0 + 0.66, -0.3], Math.PI / 2));
    parts.push(prism(0.04, 0.17, 0.56, TUFFEAU, [x, r0 + 0.66, 0.01], Math.PI / 2));
    windowZ(parts, windows, x, r0 + 0.37, 0, 0.26, 0.36, TUFFEAU);
  };
  for (const x of [2.59, 3.47]) for (const s of [-1, 1]) dormerZ(s * x);
  for (const z of [-1.35, -2.95]) {
    parts.push(box(0.52, 0.56, 0.52, CREAM, [W - 0.26, r0 + 0.38, z]));
    parts.push(prism(0.68, 0.22, 0.68, SLATE, [W - 0.3, r0 + 0.66, z]));
    windowX(parts, windows, W, r0 + 0.37, z, 0.26, 0.36, TUFFEAU);
  }

  // pavillon : toit à deux pans et fronton sculpté, médaillon doré
  parts.push(prism(pd - 0.1, 0.62, PW * 2 + 0.14, SLATE, [0, PH + 0.09, pcz], Math.PI / 2));
  parts.push(prism(0.16, 0.7, PW * 2 + 0.42, TUFFEAU, [0, PH + 0.08, PZ + 0.02], Math.PI / 2));
  parts.push(prism(0.04, 0.48, PW * 2 - 0.3, 0xe9dcc2, [0, PH + 0.16, PZ + 0.1], Math.PI / 2));
  parts.push(cyl(0.15, 0.15, 0.03, 18, GOLD, [0, PH + 0.34, PZ + 0.12], [Math.PI / 2, 0, 0]));
  parts.push(cyl(0.1, 0.1, 0.03, 18, 0xf6e5a8, [0, PH + 0.34, PZ + 0.13], [Math.PI / 2, 0, 0]));

  // --------------------------------------------------------------- Beffroi ----
  const tz = -1.75;
  const TS = 1.5; // côté de la tour
  const T0 = 3.5;
  const T1 = 6.28; // haut de l'étage de l'horloge : le cadran passe bien au-dessus du toit
  const half = TS / 2;
  parts.push(box(TS, T1 - T0, TS, CREAM, [0, (T0 + T1) / 2, tz]));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(0.18, T1 - T0, 0.18, TUFFEAU, [sx * (half - 0.05), (T0 + T1) / 2, tz + sz * (half - 0.05)]));
  parts.push(box(TS + 0.2, 0.08, TS + 0.2, TUFFEAU, [0, T1, tz]));
  parts.push(box(TS + 0.36, 0.06, TS + 0.36, TUFFEAU, [0, T1 + 0.07, tz]));
  // l'horloge, sur les quatre faces : un vrai cadran en relief, dans son encadrement de pierre
  const dialY = 5.5;
  // un cordon de pierre sépare le pied de la tour de l'étage de l'horloge
  parts.push(box(TS + 0.12, 0.09, TS + 0.12, TUFFEAU, [0, 4.78, tz]));
  const R = 0.44;
  const face = half;
  const dialMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const dials: THREE.BufferGeometry[] = [];
  const hands: Array<[THREE.Object3D, THREE.Object3D]> = [];
  /** Une aiguille en fer de lance, de la base à la pointe (axe y). */
  const handShape = (w: number, len: number) => {
    const sh = new THREE.Shape();
    sh.moveTo(-w * 0.32, -len * 0.14);
    sh.lineTo(w * 0.32, -len * 0.14);
    sh.lineTo(w * 0.3, len * 0.66);
    sh.lineTo(w * 0.72, len * 0.76);
    sh.lineTo(0, len);
    sh.lineTo(-w * 0.72, len * 0.76);
    sh.lineTo(-w * 0.3, len * 0.66);
    sh.closePath();
    return finalizeExport(new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: false }), 0x20242c, [0, 0, 0]);
  };
  const clockFace = (ry: number) => {
    const local: Parts = [];
    // la pierre qui s'avance sur le mur, puis la moulure qui l'entoure
    local.push(cyl(R + 0.15, R + 0.17, 0.12, 36, TUFFEAU, [0, 0, 0.06], [Math.PI / 2, 0, 0]));
    local.push(finalizeExport(new THREE.TorusGeometry(R + 0.135, 0.028, 8, 40), ASHLAR, [0, 0, 0.115]));
    // la lunette dorée, bien ronde et bombée
    local.push(finalizeExport(new THREE.TorusGeometry(R + 0.025, 0.036, 10, 44), GOLD, [0, 0, 0.135]));
    // les chiffres : un trait fort aux quarts, un plus fin aux heures
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const big = k % 3 === 0;
      const len = big ? 0.095 : 0.06;
      const r = R - 0.045 - len / 2;
      local.push(box(big ? 0.032 : 0.017, len, 0.008, 0x22262e, [Math.sin(a) * r, Math.cos(a) * r, 0.158], [0, 0, -a]));
    }
    // la minuterie
    local.push(finalizeExport(new THREE.TorusGeometry(R - 0.03, 0.0035, 4, 44), 0x22262e, [0, 0, 0.155]));
    parts.push(merge(local).rotateY(ry).translate(Math.sin(ry) * face, dialY, tz + Math.cos(ry) * face));
    // le cadran, légèrement bombé comme un verre de montre
    const dome = new THREE.SphereGeometry(1, 28, 8, 0, Math.PI * 2, 0, 0.5);
    dome.rotateX(Math.PI / 2);
    dome.translate(0, 0, -Math.cos(0.5));
    dome.scale(R / Math.sin(0.5), R / Math.sin(0.5), 0.26);
    dome.translate(0, 0, 0.135);
    dials.push(finalizeExport(dome, 0xfff9e8, [0, 0, 0]).rotateY(ry).translate(Math.sin(ry) * face, dialY, tz + Math.cos(ry) * face));
    // les aiguilles, au-dessus du verre, et leur axe doré
    const p = new THREE.Group();
    p.position.set(Math.sin(ry) * (face + 0.168), dialY, tz + Math.cos(ry) * (face + 0.168));
    p.rotation.y = ry;
    const hour = new THREE.Mesh(merge([handShape(0.05, 0.25)]), MAT_HANDS);
    const minute = new THREE.Mesh(merge([handShape(0.034, 0.37)]), MAT_HANDS);
    minute.position.z = 0.012;
    const cap = new THREE.Mesh(merge([cyl(0.028, 0.028, 0.03, 12, GOLD, [0, 0, 0.018], [Math.PI / 2, 0, 0])]), MAT_HANDS);
    p.add(hour, minute, cap);
    group.add(p);
    hands.push([hour, minute]);
  };
  for (const ry of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) clockFace(ry);
  group.add(new THREE.Mesh(merge(dials), dialMat));

  // étage de la cloche, ajouré : quatre piliers, une cloche dorée
  const B0 = T1 + 0.1;
  const B1 = B0 + 0.66;
  parts.push(box(1.16, 0.05, 1.16, TUFFEAU, [0, B0 + 0.02, tz]));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(0.15, B1 - B0, 0.15, TUFFEAU, [sx * 0.46, (B0 + B1) / 2, tz + sz * 0.46]));
  parts.push(box(1.2, 0.07, 1.2, TUFFEAU, [0, B1, tz]));
  parts.push(box(0.05, 0.05, 0.86, TIMBER, [0, B1 - 0.09, tz]));
  parts.push(cone(0.17, 0.26, 10, GOLD, [0, B1 - 0.26, tz]));
  parts.push(ico(0.05, 0, GOLD, [0, B1 - 0.13, tz]));
  parts.push(ico(0.035, 0, 0x8a6a1c, [0, B1 - 0.4, tz]));
  // dôme d'ardoise à côtes de zinc, lanternon, épi doré
  const dome = new THREE.SphereGeometry(0.6, 16, 7, 0, Math.PI * 2, 0, Math.PI / 2);
  parts.push(finalizeExport(dome, SLATE, [0, B1 + 0.03, tz], [0, 0, 0], [1, 1.05, 1]));
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    for (let t = 0.12; t < 1.45; t += 0.22) {
      parts.push(box(0.022, 0.13, 0.022, ZINC, [Math.sin(a) * Math.cos(t) * 0.605, B1 + 0.03 + Math.sin(t) * 0.63, tz + Math.cos(a) * Math.cos(t) * 0.605], [Math.cos(a) * -(t - 0.1), 0, Math.sin(a) * (t - 0.1)]));
    }
  }
  const L0 = B1 + 0.62;
  parts.push(cyl(0.12, 0.15, 0.22, 8, TUFFEAU, [0, L0 + 0.11, tz]));
  parts.push(cyl(0.16, 0.16, 0.03, 8, TUFFEAU, [0, L0 + 0.23, tz]));
  parts.push(cone(0.15, 0.2, 8, SLATE, [0, L0 + 0.34, tz]));
  parts.push(ico(0.045, 1, GOLD, [0, L0 + 0.46, tz]));
  // mât et drapeau
  const M1 = L0 + 1.32;
  parts.push(cyl(0.012, 0.02, M1 - L0 - 0.46, 6, IRON, [0, (M1 + L0 + 0.46) / 2, tz]));
  parts.push(ico(0.03, 0, GOLD, [0, M1 + 0.02, tz]));
  const flag = hallFlag(0.92, 0.58);
  flag.mesh.position.set(0, M1 - 0.32, tz);
  group.add(flag.mesh);

  // -------------------------------------------------- Parvis, massifs, lampadaires ----
  // massifs de buis fleuris au pied de la façade
  let seed = 3;
  for (const s of [-1, 1]) {
    const cx = s * (PW + 0.1 + 1.33);
    parts.push(box(2.66, 0.2, 0.42, HEDGE, [cx, 0.14, 0.27]));
    parts.push(box(2.72, 0.1, 0.48, 0xd8ccb4, [cx, 0.09, 0.27]));
    for (let k = 0; k < 16; k++) {
      const fx = cx - 1.24 + (k * 2.48) / 15;
      parts.push(ico(0.05, 0, GERANIUMS[seed++ % GERANIUMS.length], [fx, 0.27, 0.2 + rnd(seed) * 0.15]));
    }
    // buis taillé en boule dans son pot
    const bx = s * 1.55;
    const bz = 0.82;
    parts.push(cyl(0.15, 0.11, 0.22, 10, 0xc99a74, [bx, 0.13, bz]));
    parts.push(cyl(0.025, 0.03, 0.36, 6, TIMBER, [bx, 0.42, bz]));
    parts.push(ico(0.23, 1, HEDGE, [bx, 0.68, bz]));
    // lampadaire de ville
    const lx = s * 1.45;
    const lz = 1.55;
    parts.push(cyl(0.05, 0.08, 0.14, 8, IRON, [lx, 0.11, lz]));
    parts.push(cyl(0.022, 0.03, 1.28, 8, IRON, [lx, 0.8, lz]));
    parts.push(box(0.16, 0.02, 0.16, IRON, [lx, 1.44, lz]));
    parts.push(cone(0.13, 0.11, 4, IRON, [lx, 1.67, lz], [0, Math.PI / 4, 0]));
    parts.push(ico(0.02, 0, GOLD, [lx, 1.74, lz]));
    for (const a of [-1, 1]) for (const b of [-1, 1]) parts.push(box(0.012, 0.17, 0.012, IRON, [lx + a * 0.065, 1.53, lz + b * 0.065]));
    windows.push(glassPane(0.11, 0.16, [lx, 1.53, lz], 0, 0.11));
  }
  // allée de dalles jusqu'au chemin
  for (let z = PZ + 0.74, r = 0; z < 3.1; z += 0.34, r++) {
    for (let k = -1; k <= 1; k++) {
      const off = r % 2 ? 0.16 : 0;
      parts.push(box(0.6, 0.02, 0.3, (k + r) % 2 ? 0xd9ccb2 : 0xcbbda2, [k * 0.64 + off - 0.08, 0.054, z]));
    }
  }

  group.add(mesh(merge(parts)));
  // toutes les vitres en un seul maillage : elles s'allument ensemble le soir
  const glass = windows.map((m) => {
    m.updateMatrix();
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry;
    g.deleteAttribute('uv');
    g.applyMatrix4(m.matrix);
    return g;
  });
  group.add(new THREE.Mesh(merge(glass), GLOW));

  let lastFlag = -1;
  return {
    group,
    tick(hours, time) {
      for (const [hour, minute] of hands) {
        hour.rotation.z = -((hours % 12) / 12) * Math.PI * 2;
        minute.rotation.z = -(hours % 1) * Math.PI * 2;
      }
      if (time - lastFlag > 0.04) {
        lastFlag = time;
        flag.wave(time);
      }
    },
  };
}

const MAT_HANDS = new THREE.MeshLambertMaterial({ vertexColors: true });
