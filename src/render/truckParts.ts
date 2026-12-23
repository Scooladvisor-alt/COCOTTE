// Pièces communes aux camions (couvoir et revendeurs) : cabine, roues, feux, garde-boue.
import * as THREE from 'three';
import { box, cyl, finalizeExport } from './geo';

export const GLASS = 0x8fb6cc;
export const RUBBER = 0x24252a;
export const STEEL = 0x55585f;
export const DARK = 0x33363c;
export const CHROME = 0xd5d9de;

/** Volume tiré d'un profil de côté (x, y), sur toute la largeur W. */
export function profile(points: Array<[number, number]>, W: number, color: number) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) shape.lineTo(x, y);
  const g = new THREE.ExtrudeGeometry(shape, { depth: W, bevelEnabled: false });
  g.translate(0, 0, -W / 2);
  return finalizeExport(g, color, [0, 0, 0]);
}

/** Le dessous d'une carrosserie, découpé en voûte autour d'une roue (de l'avant vers l'arrière du véhicule). */
function archEdge(wx: number, wy: number, r: number, floor: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const start = Math.acos(Math.min(1, (floor - wy) / r));
  for (let k = 0; k <= 10; k++) {
    const a = start * (1 - (2 * k) / 10);
    out.push([wx + Math.sin(a) * r, wy + Math.cos(a) * r]);
  }
  return out;
}

/** Une roue complète, sur le côté `side` : pneu, jante, moyeu et ses écrous. */
export function wheel(x: number, z: number, r: number, w: number) {
  const parts = [cyl(r, r, w, 18, RUBBER, [x, r, z], [Math.PI / 2, 0, 0])];
  const out = z + (Math.sign(z) * w) / 2;
  parts.push(cyl(r * 0.62, r * 0.62, 0.012, 16, 0xbfc4ca, [x, r, out], [Math.PI / 2, 0, 0]));
  parts.push(cyl(r * 0.46, r * 0.46, 0.014, 14, 0x8e939b, [x, r, out + Math.sign(z) * 0.003], [Math.PI / 2, 0, 0]));
  parts.push(cyl(r * 0.2, r * 0.2, 0.03, 10, DARK, [x, r, out + Math.sign(z) * 0.01], [Math.PI / 2, 0, 0]));
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    parts.push(box(0.016, 0.016, 0.02, CHROME, [x + Math.cos(a) * r * 0.33, r + Math.sin(a) * r * 0.33, out + Math.sign(z) * 0.008]));
  }
  return parts;
}

/** Cabine avancée (l'avant vers +x), avec son vrai passage de roue. */
export function cabin(o: { x0: number; x1: number; W: number; floor: number; top: number; wx: number; r: number; col: number; trim: number; fairing?: number }) {
  const { x0, x1, W, floor, top, wx, r, col, trim } = o;
  const belt = floor + (top - floor) * 0.48;
  const rake = (top - belt) * 0.26;
  const arch = r + 0.055;
  const parts: THREE.BufferGeometry[] = [
    // la coque : le dessous suit la voûte de la roue, le pare-brise est incliné, le toit arrondi vers l'avant
    profile(
      [
        [x0, floor],
        ...archEdge(wx, r, arch, floor).reverse(),
        [x1, floor],
        [x1, floor + 0.12],
        [x1 + 0.015, belt - 0.05],
        [x1, belt + 0.02],
        [x1 - rake, top - 0.05],
        [x1 - rake - 0.07, top],
        [x0 + 0.04, top],
        [x0, top - 0.04],
      ],
      W,
      col,
    ),
    // l'intérieur du passage de roue, pour qu'on ne voie pas à travers
    box(arch * 2, 0.5, W - 0.44, RUBBER, [wx, floor + 0.14, 0]),
    // les vitres de côté, sur toute la largeur de la cabine
    profile(
      [
        [x0 + 0.2, belt + 0.05],
        [x1 - 0.1, belt + 0.05],
        [x1 - rake - 0.04, top - 0.13],
        [x0 + 0.2, top - 0.13],
      ],
      W + 0.012,
      GLASS,
    ),
    // le montant de la portière
    box(0.04, top - belt - 0.17, W + 0.016, col, [x0 + 0.52, belt + (top - belt - 0.08) / 2, 0]),
  ];
  // le pare-brise, posé sur la pente
  const dy = top - 0.07 - (belt + 0.02);
  const len = Math.hypot(rake, dy);
  const tilt = Math.atan2(rake, dy);
  const mid: [number, number, number] = [x1 - rake / 2 + 0.008, belt + 0.02 + dy / 2, 0];
  parts.push(box(0.018, len, W * 0.9, GLASS, mid, [0, 0, tilt]));
  for (const z of [-W * 0.18, W * 0.26]) parts.push(box(0.012, len * 0.42, 0.018, DARK, [x1 - rake * 0.16 + 0.018, belt + 0.02 + dy * 0.2, z], [0, 0, tilt + 0.5]));
  // pare-soleil, feuillure du toit
  parts.push(box(0.1, 0.03, W + 0.02, DARK, [x1 - rake - 0.02, top - 0.03, 0]));
  // la portière : son contour, sa poignée, le marchepied
  for (const side of [-1, 1]) {
    const z = side * (W / 2 + 0.004);
    const dx0 = Math.max(x0 + 0.1, wx - arch - 0.42);
    parts.push(box(0.012, top - floor - 0.12, 0.008, DARK, [x0 + 0.13, (top + floor) / 2 - 0.02, z]));
    parts.push(box(0.012, belt - floor + 0.1, 0.008, DARK, [x1 - 0.1, (belt + floor) / 2 + 0.04, z]));
    parts.push(box(0.1, 0.022, 0.018, DARK, [x0 + 0.3, belt - 0.05, z + side * 0.006]));
    parts.push(box(x1 - x0 - 0.02, 0.05, 0.012, trim, [(x0 + x1) / 2, belt - 0.12, z + side * 0.002]));
    parts.push(box(0.26, 0.035, 0.1, DARK, [dx0 + 0.13, floor - 0.02, side * (W / 2 + 0.02)]));
    // le rétroviseur, au bout de son bras
    parts.push(box(0.02, 0.02, 0.17, DARK, [x1 - 0.14, belt + 0.26, side * (W / 2 + 0.08)]));
    parts.push(box(0.03, 0.24, 0.09, RUBBER, [x1 - 0.14, belt + 0.22, side * (W / 2 + 0.17)]));
    // l'optique : le phare, le clignotant
    parts.push(box(0.02, 0.1, 0.22, 0xfff4cf, [x1 + 0.012, floor + 0.2, side * (W / 2 - 0.17)]));
    parts.push(box(0.02, 0.1, 0.06, 0xf0a33a, [x1 + 0.012, floor + 0.2, side * (W / 2 - 0.03)]));
    parts.push(box(0.03, 0.04, 0.09, 0xfff4cf, [x1 + 0.04, floor + 0.03, side * (W / 2 - 0.2)]));
    // le garde-boue au-dessus de la roue
    parts.push(box(0.012, 0.16, 0.14, RUBBER, [wx - arch, floor - 0.08, side * (W / 2 - 0.09)]));
  }
  // la calandre et ses barres, le pare-chocs et la plaque
  parts.push(box(0.02, belt - floor - 0.26, W * 0.5, DARK, [x1 + 0.012, (belt + floor + 0.11) / 2 + 0.02, 0]));
  for (let k = 0; k < 4; k++) parts.push(box(0.012, 0.018, W * 0.5, CHROME, [x1 + 0.024, floor + 0.17 + k * ((belt - floor - 0.28) / 3), 0]));
  parts.push(box(0.1, 0.13, W + 0.04, DARK, [x1 + 0.02, floor + 0.03, 0]), box(0.012, 0.055, 0.24, 0xf6f4ec, [x1 + 0.075, floor + 0.03, 0]));
  // le déflecteur sur le toit
  if (o.fairing !== undefined) parts.push(profile([[x1 - rake - 0.12, top], [x0 + 0.02, top], [x0 + 0.02, top + 0.26], [x0 + 0.34, top + 0.26]], W - 0.06, o.fairing));
  return parts;
}

/** Le feu arrière, la plaque et le pare-cycliste. */
export function rearEnd(x: number, W: number, y: number) {
  const parts: THREE.BufferGeometry[] = [box(0.06, 0.08, W - 0.02, DARK, [x, y, 0])];
  for (const side of [-1, 1]) {
    parts.push(box(0.03, 0.08, 0.1, 0xc8352d, [x - 0.025, y + 0.09, side * (W / 2 - 0.1)]), box(0.03, 0.08, 0.06, 0xf0a33a, [x - 0.025, y + 0.09, side * (W / 2 - 0.2)]), box(0.03, 0.08, 0.05, 0xf6f4ec, [x - 0.025, y + 0.09, side * (W / 2 - 0.27)]));
    parts.push(box(0.1, 0.16, 0.05, STEEL, [x + 0.04, y + 0.06, side * (W / 2 - 0.34)]));
  }
  parts.push(box(0.012, 0.055, 0.24, 0xf6f4ec, [x - 0.035, y - 0.002, 0]));
  return parts;
}

/** Bande en arc au-dessus d'une roue (le garde-boue) : de rayon r0 à r1, centrée sur la roue. */
export function archBand(wx: number, wy: number, r0: number, r1: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (let k = 0; k <= 12; k++) {
    const a = -1.45 + (k / 12) * 2.9;
    out.push([wx + Math.sin(a) * r1, wy + Math.cos(a) * r1]);
  }
  for (let k = 12; k >= 0; k--) {
    const a = -1.45 + (k / 12) * 2.9;
    out.push([wx + Math.sin(a) * r0, wy + Math.cos(a) * r0]);
  }
  return out;
}
