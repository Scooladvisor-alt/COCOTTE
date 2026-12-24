// Le camion du couvoir : un porteur à grande cabine, ses casiers de poules sous un toit, et à l'arrière
// un groupe d'aspiration d'où part un gros tuyau articulé. En route, le tuyau est replié en deux sur le
// toit. Garé, il se lève, pivote vers la ferme, se déplie par-dessus la place et la clôture, et sa bouche
// descend dans le pré : les poules y filent une à une (on les voit passer dans les parties transparentes).
//
// Repère du camion : l'avant vers +x, y vers le haut ; garé, son +z regarde la ferme.
import * as THREE from 'three';
import { DELIVERY } from '../config/balance';
import { BREEDS, isGoose } from '../config/breeds';
import type { BreedId, Delivery } from '../sim/types';
import { MAT, box, cone, cyl, merge, mesh, sph } from './geo';
import { textPanel } from './models';
import { CHROME, DARK, RUBBER, STEEL, archBand, cabin, profile, rearEnd, wheel } from './truckParts';

const BLUE = 0x2f6bff;
const BLUE_DARK = 0x2450c4;
const WHITE = 0xf6f4ee;
const ALU = 0xc9ccd0;
const TRAY = 0xecb84e;
const TRAY_DARK = 0xcf962f;
const GROUND = 0.1;

const W = 1.42;
const TX = -DELIVERY.turret;
/** Hauteur où pivote le tuyau, juste au-dessus du toit. */
const PIVOT = 2.66;
/** Rayon du tuyau, écart entre ses deux moitiés repliées côte à côte. */
const R = 0.34;
const SIDE = 0.37;
/** Longueur des tronçons rigides. */
const L = 4.05;
const A0 = 0.45;

// ------------------------------------------------------------------ Le camion ----
const COLS = 5;
const ROWS = 3;
const CW = 0.64;
const CH = 0.42;
const CX = -1.36;
const CY = 0.74;

let bodyGeo: THREE.BufferGeometry | undefined;
function truckBody() {
  if (bodyGeo) return bodyGeo;
  const FW = 2.66;
  const WR = 0.3;
  const parts: THREE.BufferGeometry[] = [
    ...cabin({ x0: 2.0, x1: 3.26, W: 1.38, floor: 0.36, top: 2.02, wx: FW, r: WR, col: WHITE, trim: BLUE, fairing: BLUE }),
    // châssis : longerons, traverses, plancher
    box(5.2, 0.13, 0.1, STEEL, [-0.62, 0.5, 0.42]),
    box(5.2, 0.13, 0.1, STEEL, [-0.62, 0.5, -0.42]),
    box(5.18, 0.08, W, DARK, [-0.65, 0.63, 0]),
    // roues : une à l'avant, deux essieux jumelés à l'arrière
    ...wheel(FW, 0.6, WR, 0.2),
    ...wheel(FW, -0.6, WR, 0.2),
  ];
  for (const x of [-1.06, -1.78]) for (const s of [-1, 1]) parts.push(...wheel(x, s * 0.57, WR, 0.27), profile(archBand(x, WR, WR + 0.04, WR + 0.08), 0.29, DARK).translate(0, 0, s * 0.57));
  for (const s of [-1, 1]) {
    // bavettes, garde-corps latéral, feux de gabarit
    parts.push(box(0.012, 0.24, 0.27, RUBBER, [-2.16, 0.24, s * 0.57]));
    for (const y of [0.32, 0.47]) parts.push(box(1.7, 0.035, 0.02, ALU, [0.32, y, s * 0.7]));
    for (const x of [-0.42, 0.32, 1.08]) parts.push(box(0.035, 0.24, 0.02, STEEL, [x, 0.42, s * 0.69]));
    for (let x = -0.4; x < 1.9; x += 0.75) parts.push(box(0.07, 0.03, 0.012, 0xf0a33a, [x, 0.63, s * 0.715]));
  }
  // réservoir d'un côté, coffre de l'autre, entre les essieux
  parts.push(cyl(0.16, 0.16, 0.95, 14, 0xbfc4ca, [0.95, 0.38, -0.46], [0, 0, Math.PI / 2]), box(0.03, 0.33, 0.03, DARK, [0.62, 0.38, -0.61]), box(0.03, 0.33, 0.03, DARK, [1.28, 0.38, -0.61]));
  parts.push(box(1.0, 0.3, 0.3, 0x3a3d43, [0.85, 0.4, 0.5]), cyl(0.08, 0.08, 0.5, 10, STEEL, [-0.12, 0.4, 0.5], [0, 0, Math.PI / 2]));

  // ---- les casiers : des montants d'acier, cinq colonnes de trois tiroirs de chaque côté
  const x1 = CX + COLS * CW;
  const top = CY + ROWS * CH;
  const mid = (CX + x1) / 2;
  parts.push(box(x1 - CX, top - CY, 0.94, 0x57493b, [mid, (CY + top) / 2, 0]), box(x1 - CX + 0.1, 0.07, W + 0.02, ALU, [mid, CY - 0.04, 0]));
  for (const x of [CX - 0.03, x1 + 0.03]) parts.push(box(0.06, top - CY + 0.28, W, WHITE, [x, (CY + top) / 2 + 0.12, 0]));
  for (const s of [-1, 1]) {
    for (let c = 1; c < COLS; c++) parts.push(box(0.05, top - CY, 0.06, ALU, [CX + c * CW, (CY + top) / 2, s * (W / 2 - 0.03)]));
    for (let r = 0; r < ROWS; r++) {
      const y = CY + r * CH;
      for (let c = 0; c < COLS; c++) {
        const x = CX + (c + 0.5) * CW;
        const z = s * (W / 2 - 0.03);
        // le bac et son rebord, la glissière, les barreaux
        parts.push(box(CW - 0.06, 0.035, 0.22, TRAY_DARK, [x, y + 0.03, s * (W / 2 - 0.12)]), box(CW - 0.06, 0.085, 0.035, TRAY, [x, y + 0.055, z]), box(CW - 0.06, 0.03, 0.035, TRAY, [x, y + CH - 0.02, z]));
        parts.push(box(0.16, 0.025, 0.012, TRAY_DARK, [x, y + 0.058, z + s * 0.02]));
        for (let k = -1.5; k <= 1.5; k++) parts.push(box(0.013, CH - 0.12, 0.013, 0xb7bcc3, [x + k * 0.135, y + CH / 2 + 0.03, z]));
      }
    }
    // le bandeau de l'enseigne
    parts.push(box(x1 - CX + 0.06, 0.24, 0.04, BLUE, [mid, top + 0.13, s * (W / 2 - 0.01)]));
  }
  // le toit et ses nervures, les deux berceaux où repose le tuyau replié
  parts.push(box(x1 - CX + 0.16, 0.06, W + 0.06, WHITE, [mid, top + 0.27, 0]));
  for (let x = CX + 0.2; x < x1; x += 0.5) parts.push(box(0.05, 0.02, W, 0xe2ded3, [x, top + 0.305, 0]));
  const roof = top + 0.3;
  for (const x of [-0.75, 1.05]) {
    parts.push(box(0.12, PIVOT - R - roof - 0.01, 1.44, STEEL, [x, (PIVOT - R + roof) / 2, 0]));
    for (const z of [-1, 0, 1]) parts.push(box(0.12, 0.17, 0.05, STEEL, [x, PIVOT - R + 0.05, z * (z ? 0.745 : 1)]));
  }

  // ---- le groupe d'aspiration, à l'arrière : la turbine, l'armoire de commande, la bouche du tuyau
  const ux0 = -3.24;
  const ux1 = CX - 0.08;
  const uc = (ux0 + ux1) / 2;
  parts.push(box(ux1 - ux0, 0.92, W - 0.06, BLUE, [uc, 1.13, 0]), box(ux1 - ux0 + 0.04, 0.05, W, WHITE, [uc, 1.61, 0]), box(ux1 - ux0 + 0.02, 0.1, W - 0.03, WHITE, [uc, 0.73, 0]));
  for (const s of [-1, 1]) {
    const z = s * (W / 2 - 0.03);
    // le caisson rond de la turbine et sa grille
    parts.push(cyl(0.36, 0.36, 0.06, 22, ALU, [TX + 0.42, 1.16, z + s * 0.02], [Math.PI / 2, 0, 0]), cyl(0.3, 0.3, 0.064, 20, 0x23262c, [TX + 0.42, 1.16, z + s * 0.021], [Math.PI / 2, 0, 0]));
    // l'armoire : porte, poignée, cadran, voyants
    parts.push(box(0.5, 0.7, 0.02, 0xe9ebee, [TX - 0.46, 1.16, z + s * 0.006]), box(0.03, 0.16, 0.03, DARK, [TX - 0.27, 1.12, z + s * 0.02]));
    parts.push(cyl(0.075, 0.075, 0.02, 12, DARK, [TX - 0.56, 1.36, z + s * 0.02], [Math.PI / 2, 0, 0]), cyl(0.058, 0.058, 0.022, 12, 0xfdfbf4, [TX - 0.56, 1.36, z + s * 0.022], [Math.PI / 2, 0, 0]));
    parts.push(box(0.04, 0.04, 0.02, 0x4fbf62, [TX - 0.4, 1.4, z + s * 0.02]), box(0.04, 0.04, 0.02, 0xe04a3a, [TX - 0.4, 1.32, z + s * 0.02]));
    for (let k = 0; k < 4; k++) parts.push(box(0.4, 0.018, 0.012, 0xc4c8ce, [TX - 0.46, 0.92 + k * 0.05, z + s * 0.018]));
  }
  // le filtre (un petit cyclone d'acier) derrière la tourelle
  parts.push(cyl(0.17, 0.17, 0.34, 14, ALU, [-3.0, 1.95, 0.36]), cyl(0.17, 0.08, 0.16, 14, ALU, [-3.0, 1.7, 0.36]), cyl(0.19, 0.19, 0.03, 14, STEEL, [-3.0, 2.13, 0.36]), cyl(0.05, 0.05, 0.14, 8, STEEL, [-3.0, 2.2, 0.36]));
  // l'arrière : panneau à chevrons, échelle, feux
  parts.push(box(0.02, 0.26, W - 0.1, WHITE, [ux0 - 0.01, 0.86, 0]));
  for (let k = -3; k <= 3; k++) parts.push(box(0.012, 0.26, 0.09, 0xd8402f, [ux0 - 0.022, 0.86, k * 0.19], [0.55, 0, 0]));
  for (const z of [-0.18, 0.12]) parts.push(box(0.03, 0.9, 0.03, CHROME, [ux0 - 0.06, 1.2, z - 0.25]));
  for (let k = 0; k < 4; k++) parts.push(box(0.03, 0.025, 0.3, CHROME, [ux0 - 0.06, 0.95 + k * 0.19, -0.28]));
  parts.push(...rearEnd(ux0 - 0.02, W, 0.44));
  // gyrophares : leur socle
  for (const [x, y] of [[2.42, 2.03], [-3.0, 1.63]] as const) parts.push(cyl(0.07, 0.08, 0.04, 10, DARK, [x, y + 0.02, -0.5]));
  bodyGeo = merge(parts);
  return bodyGeo;
}

/** Une tête de poule qui passe entre les barreaux, tournée vers +z. */
const busts = new Map<BreedId, THREE.BufferGeometry>();
function bust(breed: BreedId) {
  let g = busts.get(breed);
  if (!g) {
    const k = BREEDS[breed].look;
    const tall = isGoose(breed) || k.nakedNeck ? 0.05 : 0;
    const neck = k.nakedNeck ? 0xd84a3e : k.hackle;
    g = merge([
      sph(0.125, 9, 7, k.breast, [0, 0.11, -0.01], [1.1, 0.95, 0.85]),
      cyl(k.nakedNeck ? 0.034 : 0.045, k.nakedNeck ? 0.062 : 0.085, 0.12 + tall, 8, neck, [0, 0.19 + tall / 2, 0.035]),
      sph(0.058, 8, 6, neck, [0, 0.255 + tall, 0.05]),
      cone(0.018, 0.035, 6, k.beak, [0, 0.25 + tall, 0.112], [Math.PI / 2, 0, 0]),
      ...(isGoose(breed) ? [] : [box(0.014, 0.035, 0.06, k.comb, [0, 0.315 + tall, 0.05]), box(0.02, 0.03, 0.012, k.comb, [0, 0.215 + tall, 0.098])]),
      ...[-1, 1].map((s) => sph(0.01, 5, 4, 0x17140f, [s * 0.05, 0.265 + tall, 0.075])),
    ]);
    busts.set(breed, g);
  }
  return g;
}

// ------------------------------------------------------------------ Le tuyau ----
const CLEAR = new THREE.MeshLambertMaterial({ color: 0xdcf0fb, transparent: true, opacity: 0.27, depthWrite: false });

/** La gaine souple se voit aussi de l'intérieur, par le bout des parties transparentes. */
const HOSE = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });

const rigid = new Map<number, { frame: THREE.BufferGeometry; clear: THREE.BufferGeometry }>();
/** Un tronçon rigide de rayon r, le long de +x : tube transparent, cerclages et baguettes d'acier. */
function section(r: number) {
  let s = rigid.get(r);
  if (!s) {
    const parts: THREE.BufferGeometry[] = [];
    const ring = (x: number, w: number, over: number, color: number) => {
      const g = new THREE.CylinderGeometry(r + over, r + over, w, 18, 1, true).rotateZ(Math.PI / 2).translate(x, 0, 0);
      const lips = [-1, 1].map((e) => new THREE.RingGeometry(r - 0.012, r + over, 18, 1).rotateY((e * Math.PI) / 2).translate(x + (e * w) / 2, 0, 0));
      for (const q of [g, ...lips]) parts.push(paint(q, color));
    };
    ring(0.09, 0.18, 0.045, BLUE);
    ring(L - 0.09, 0.18, 0.045, BLUE);
    for (let k = 1; k < 6; k++) ring((L * k) / 6, 0.05, 0.022, ALU);
    for (let k = 0; k < 4; k++) {
      const a = Math.PI / 4 + (k * Math.PI) / 2;
      parts.push(box(L, 0.024, 0.024, ALU, [L / 2, Math.cos(a) * (r + 0.008), Math.sin(a) * (r + 0.008)], [a, 0, 0]));
    }
    s = { frame: merge(parts), clear: new THREE.CylinderGeometry(r, r, L - 0.2, 18, 1, true).rotateZ(Math.PI / 2).translate(L / 2, 0, 0) };
    rigid.set(r, s);
  }
  return s;
}
/** Même format que les autres pièces (sans index, une couleur par sommet), pour pouvoir les fusionner. */
function paint(src: THREE.BufferGeometry, color: number) {
  const g = src.index ? src.toNonIndexed() : src;
  g.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** Une portion souple : une courbe entre deux bouts, gainée d'un tuyau annelé. */
class Flex {
  readonly mesh: THREE.Mesh;
  private pos: Float32Array;
  private nor: Float32Array;
  readonly p = [v3(), v3(), v3(), v3()];
  length = 1;
  constructor(
    private rings: number,
    private sides = 16,
  ) {
    const n = rings * sides;
    this.pos = new Float32Array(n * 3);
    this.nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const a = new THREE.Color(BLUE);
    const b = new THREE.Color(BLUE_DARK);
    for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) col.set(i % 2 ? [a.r, a.g, a.b] : [b.r, b.g, b.b], (i * sides + k) * 3);
    const idx: number[] = [];
    for (let i = 0; i + 1 < rings; i++)
      for (let k = 0; k < sides; k++) {
        const p = i * sides + k;
        const q = i * sides + ((k + 1) % sides);
        idx.push(p, q, p + sides, q, q + sides, p + sides);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = mesh(g, true, true, HOSE);
    this.mesh.frustumCulled = false;
  }
  /** Du point a (direction u) au point b (direction w) ; h0 et h1 : raideur de chaque bout. */
  set(a: THREE.Vector3, u: THREE.Vector3, b: THREE.Vector3, w: THREE.Vector3, h0: number, h1: number) {
    this.p[0].copy(a);
    this.p[1].copy(a).addScaledVector(u, h0);
    this.p[2].copy(b).addScaledVector(w, -h1);
    this.p[3].copy(b);
    this.length = 0;
    const q = v3();
    const last = a.clone();
    for (let i = 1; i <= 12; i++) {
      this.at(i / 12, q);
      this.length += q.distanceTo(last);
      last.copy(q);
    }
  }
  at(t: number, out: THREE.Vector3) {
    const m = 1 - t;
    const [a, b, c, d] = this.p;
    return out.set(0, 0, 0).addScaledVector(a, m * m * m).addScaledVector(b, 3 * m * m * t).addScaledVector(c, 3 * m * t * t).addScaledVector(d, t * t * t);
  }
  dir(t: number, out: THREE.Vector3) {
    const m = 1 - t;
    const [a, b, c, d] = this.p;
    out.set(0, 0, 0).addScaledVector(a, -3 * m * m).addScaledVector(b, 3 * m * m - 6 * m * t).addScaledVector(c, 6 * m * t - 3 * t * t).addScaledVector(d, 3 * t * t);
    return out.normalize();
  }
  /** Redessine la gaine, renflée là où passe une poule (positions 0..1). */
  draw(ref: THREE.Vector3, r0: number, r1: number, bumps: number[]) {
    const P = v3();
    const T = v3();
    const N = ref.clone();
    const B = v3();
    for (let i = 0; i < this.rings; i++) {
      const t = i / (this.rings - 1);
      this.at(t, P);
      this.dir(t, T);
      N.addScaledVector(T, -N.dot(T)).normalize();
      B.crossVectors(T, N);
      let r = (r0 + (r1 - r0) * t) * (i % 2 ? 1.03 : 0.93);
      for (const b of bumps) r += 0.085 * Math.exp(-(((t - b) * this.length) ** 2) / 0.05);
      for (let k = 0; k < this.sides; k++) {
        const a = (k / this.sides) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const o = (i * this.sides + k) * 3;
        const nx = N.x * c + B.x * s;
        const ny = N.y * c + B.y * s;
        const nz = N.z * c + B.z * s;
        this.nor[o] = nx;
        this.nor[o + 1] = ny;
        this.nor[o + 2] = nz;
        this.pos[o] = P.x + nx * r;
        this.pos[o + 1] = P.y + ny * r;
        this.pos[o + 2] = P.z + nz * r;
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
    this.mesh.geometry.attributes.normal.needsUpdate = true;
  }
}

const ease = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const UP = v3(0, 1, 0);

export interface PipeBird {
  x: number;
  z: number;
  dx: number;
  dz: number;
  lift: number;
  slope: number;
  pose: 'rest' | 'flap';
}

export class HatcheryTruck {
  readonly g = new THREE.Group();
  readonly blink = new THREE.Group();
  private hens: THREE.InstancedMesh;
  private henSpots: THREE.Matrix4[] = [];
  private rotors: THREE.Object3D[] = [];
  private turret: THREE.Mesh;
  private flex = [new Flex(19), new Flex(23), new Flex(47)];
  private rods: THREE.Group[] = [];
  private mouth: THREE.Mesh;
  private ram: THREE.Mesh;
  private rod: THREE.Mesh;
  private jacks: THREE.Mesh;
  /** Point de chute visé (repère du camion), qui glisse si la bouche doit se déplacer. */
  private aim = v3();
  private aimed = false;
  private drawn = -1;
  private spin = 0;
  // la chaîne : tronçon 1 (E0 → E1), tronçon 2 (F0 → F1), puis la bouche M
  private E0 = v3();
  private E1 = v3();
  private F0 = v3();
  private F1 = v3();
  private M = v3();
  private d1 = v3(1, 0, 0);
  private d2 = v3(-1, 0, 0);
  private dM = v3(-1, 0, 0);

  constructor(private breed: BreedId) {
    this.g.add(mesh(truckBody()));
    const x1 = CX + COLS * CW;
    for (const s of [-1, 1]) {
      const sign = textPanel('COUVOIR  LIVRAISON DE POULES', 2.9, 0.19, BLUE, '#ffffff');
      sign.position.set((CX + x1) / 2, CY + ROWS * CH + 0.13, s * (W / 2 + 0.014));
      if (s < 0) sign.rotation.y = Math.PI;
      this.g.add(sign);
      // l'hélice de la turbine, derrière sa grille
      const rotor = new THREE.Group();
      const blades: THREE.BufferGeometry[] = [cyl(0.06, 0.06, 0.03, 10, CHROME, [0, 0, 0], [Math.PI / 2, 0, 0])];
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        blades.push(box(0.2, 0.075, 0.012, 0x9aa1ab, [Math.cos(a) * 0.16, Math.sin(a) * 0.16, 0], [0, 0, a]));
      }
      rotor.add(mesh(merge(blades), false, false));
      rotor.position.set(TX + 0.42, 1.16, s * (W / 2 + 0.036));
      this.rotors.push(rotor);
      this.g.add(rotor);
      const bars: THREE.BufferGeometry[] = [];
      for (let k = -2; k <= 2; k++) bars.push(box(0.016, 2 * Math.sqrt(0.32 ** 2 - (k * 0.11) ** 2), 0.014, ALU, [TX + 0.42 + k * 0.11, 1.16, s * (W / 2 + 0.062)]));
      this.g.add(mesh(merge(bars), false, false));
    }
    // les poules dans leurs casiers, de l'avant vers l'arrière : ceux du fond se vident les premiers
    for (let i = COLS * ROWS - 1; i >= 0; i--)
      for (const s of [-1, 1]) {
        const c = Math.floor(i / ROWS);
        const r = i % ROWS;
        const m = new THREE.Matrix4().makeRotationY((s > 0 ? 0 : Math.PI) + Math.sin(i * 7.3 + s) * 0.5);
        m.setPosition(CX + (c + 0.5) * CW + Math.sin(i * 3.1 + s) * 0.14, CY + r * CH + 0.04, s * (W / 2 - 0.145));
        this.henSpots.push(m);
      }
    this.hens = new THREE.InstancedMesh(bust(breed), MAT, this.henSpots.length);
    this.henSpots.forEach((m, i) => this.hens.setMatrixAt(i, m));
    this.g.add(this.hens);

    // la tourelle, le vérin, les béquilles
    this.turret = mesh(merge([cyl(0.47, 0.5, 0.1, 20, STEEL, [0, 0, 0]), cyl(0.42, 0.42, 0.1, 20, DARK, [0, 0.09, 0]), box(0.16, 0.3, 0.2, STEEL, [0.46, 0.18, 0])]));
    this.turret.position.set(TX, 1.69, 0);
    this.ram = mesh(cyl(0.07, 0.07, 1, 10, DARK, [0.5, 0, 0], [0, 0, Math.PI / 2]));
    this.rod = mesh(cyl(0.042, 0.042, 1, 10, CHROME, [0.5, 0, 0], [0, 0, Math.PI / 2]));
    const legs: THREE.BufferGeometry[] = [];
    for (const x of [-2.55, 1.72]) for (const s of [-1, 1]) legs.push(cyl(0.045, 0.045, 0.44, 8, CHROME, [x, 0.24, s * 0.62]), cyl(0.11, 0.13, 0.04, 10, DARK, [x, 0.02, s * 0.62]));
    this.jacks = mesh(merge(legs));
    const cases: THREE.BufferGeometry[] = [];
    for (const x of [-2.55, 1.72]) for (const s of [-1, 1]) cases.push(box(0.13, 0.28, 0.13, 0xf0c33a, [x, 0.5, s * 0.62]));
    this.g.add(this.turret, this.ram, this.rod, this.jacks, mesh(merge(cases)));

    // les tronçons : un pour monter, trois qui coulissent l'un dans l'autre pour enjamber la place
    for (const r of [R, R, R - 0.03, R - 0.06]) {
      const s = section(r);
      const grp = new THREE.Group();
      const clear = new THREE.Mesh(s.clear, CLEAR);
      clear.renderOrder = 3;
      grp.add(mesh(s.frame), clear);
      this.rods.push(grp);
      this.g.add(grp);
    }
    // la bouche : une collerette évasée
    const lip = new THREE.CylinderGeometry(R + 0.02, R + 0.09, 0.16, 18, 1, true).rotateZ(Math.PI / 2);
    const inside = new THREE.CylinderGeometry(R - 0.02, R + 0.07, 0.16, 18, 1, true).scale(-1, 1, 1).rotateZ(Math.PI / 2);
    this.mouth = mesh(merge([paint(lip, ALU), paint(inside, 0x2a2d33), paint(new THREE.CylinderGeometry(R + 0.05, R + 0.05, 0.07, 18).rotateZ(Math.PI / 2).translate(-0.11, 0, 0), BLUE)]));
    this.g.add(...this.flex.map((f) => f.mesh), this.mouth);

    const amber = new THREE.MeshBasicMaterial({ color: 0xffa726 });
    const lamp = (x: number, y: number, z: number) => this.blink.add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.07), amber).translateX(x).translateY(y).translateZ(z));
    for (const s of [-1, 1]) {
      lamp(3.29, 0.56, s * 0.66);
      lamp(-3.3, 0.53, s * 0.51);
    }
    for (const [x, y] of [[2.42, 2.11], [-3.0, 1.71]] as const) this.blink.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 10), amber).translateX(x).translateY(y).translateZ(-0.5));
    this.g.add(this.blink);
    this.pose(0, v3(0, 0, 1), 0);
  }

  dispose() {
    for (const f of this.flex) f.mesh.geometry.dispose();
    for (const m of [this.turret, this.ram, this.rod, this.jacks, this.mouth]) m.geometry.dispose();
    this.hens.dispose();
  }

  /** Une image : `out` de 0 (tuyau replié) à 1 (posé dans le pré). */
  update(out: number, d: Delivery, t: number, dt: number) {
    const first = d.eta + DELIVERY.deploy + 0.2;
    const gone = Math.max(0, Math.min(d.count, Math.ceil((t - first) / DELIVERY.henGap)));
    this.hens.count = Math.round(Math.min(this.henSpots.length, d.count * 2) * (1 - gone / d.count));
    // la turbine tourne tant que le tuyau est sorti
    this.spin += (((out > 0.5 ? 22 : 0) - this.spin) * Math.min(1, dt * 1.6)) || 0;
    if (this.spin > 0.05) for (const r of this.rotors) r.rotation.z += this.spin * dt;
    if (!out && !this.drawn) return;
    this.g.updateMatrixWorld();
    if (d.to) {
      const goal = this.g.worldToLocal(v3(d.to[0], GROUND, d.to[1]));
      if (!this.aimed || out < 0.05) this.aim.copy(goal);
      else this.aim.lerp(goal, Math.min(1, dt * 2.5));
      this.aimed = true;
    }
    // les poules en route : la gaine se renfle à leur passage, le bout du tuyau tressaute
    const inside: number[] = [];
    for (let i = Math.max(0, gone - 8); i < gone; i++) {
      const q = (t - first - i * DELIVERY.henGap) / DELIVERY.fly;
      if (q >= 0 && q <= 1) inside.push(q);
    }
    this.pose(out, this.aim, inside.length ? t : 0, inside);
    this.drawn = out;
  }

  /** Place toute la chaîne pour un déploiement donné. */
  private pose(out: number, aim: THREE.Vector3, shake: number, inside: number[] = []) {
    const lift = ease(0, 0.4, out);
    const turn = ease(0.2, 0.6, out);
    const swing = ease(0.32, 0.82, out);
    const slide = ease(0.5, 0.88, out);
    const drop = ease(0.74, 1, out);
    const apart = 1 - ease(0.3, 0.66, out);

    // la cible : la bouche au-dessus de l'herbe, tournée vers le large du pré
    const flat = Math.atan2(aim.z, aim.x - TX);
    const yaw = flat * turn;
    const H = v3(Math.cos(yaw), 0, Math.sin(yaw));
    const N = v3().crossVectors(H, UP);
    const reach = Math.hypot(aim.x - TX, aim.z);
    const mouthY = aim.y + 1.05;
    const a1 = 0.92 * lift;
    const C = 0.5;
    // coude du haut une fois levé, puis pente du tronçon 2 jusqu'au-dessus du point de chute
    const kx = Math.cos(0.92) * (A0 + L + C);
    const ky = PIVOT + Math.sin(0.92) * (A0 + L + C);
    const ex = reach - 1.3;
    const ey = mouthY + 2.2;
    const far = Math.hypot(ex - kx, ey - ky);
    const a2 = mix(Math.PI + a1, Math.atan2(ey - ky, ex - kx), swing);
    const len2 = mix(L, Math.max(L, far - C), slide);
    const along = (v: THREE.Vector3, a: number) => v.set(0, 0, 0).addScaledVector(H, Math.cos(a)).addScaledVector(UP, Math.sin(a));
    along(this.d1, a1);
    along(this.d2, a2);
    const pivot = v3(TX, PIVOT, 0);
    this.E0.copy(pivot).addScaledVector(this.d1, A0).addScaledVector(N, -SIDE * apart);
    this.E1.copy(this.E0).addScaledVector(this.d1, L);
    this.F0.copy(this.E1).addScaledVector(this.d1, C).addScaledVector(N, 2 * SIDE * apart).addScaledVector(this.d2, C);
    this.F1.copy(this.F0).addScaledVector(this.d2, len2);
    const end = v3(TX, 0, 0).addScaledVector(H, reach).setY(mouthY);
    if (shake) end.add(v3(Math.sin(shake * 21) * 0.018, Math.sin(shake * 17) * 0.022, Math.cos(shake * 23) * 0.018));
    this.M.copy(this.F1).addScaledVector(this.d2, 0.55).lerp(end, drop);
    along(this.dM, mix(a2, -1.2, drop)).normalize();

    // les trois portions souples
    const base = v3(TX, 1.78, 0);
    this.flex[0].set(base, UP, this.E0, this.d1, 0.55, 0.3);
    const h = mix(0.3, 0.49, apart);
    this.flex[1].set(this.E1, this.d1, this.F0, this.d2, h, h);
    const gap = this.F1.distanceTo(this.M);
    this.flex[2].set(this.F1, this.d2, this.M, this.dM, Math.min(1.2, gap * 0.46), Math.min(0.75, gap * 0.4));

    // les tronçons rigides (le deuxième coulisse en trois morceaux)
    const m = new THREE.Matrix4();
    const Y = v3();
    const place = (o: THREE.Object3D, at: THREE.Vector3, dir: THREE.Vector3) => {
      Y.crossVectors(N, dir).normalize();
      o.position.copy(at);
      o.quaternion.setFromRotationMatrix(m.makeBasis(dir, Y, v3().crossVectors(dir, Y)));
    };
    place(this.rods[0], this.E0, this.d1);
    for (let k = 0; k < 3; k++) place(this.rods[k + 1], this.F0.clone().addScaledVector(this.d2, ((len2 - L) * k) / 2), this.d2);
    place(this.mouth, this.M, this.dM);

    // le vérin pousse le premier tronçon
    const foot = pivot.clone().addScaledVector(H, 0.46).setY(PIVOT - 0.66).addScaledVector(N, -SIDE * apart);
    const push = this.E0.clone().addScaledVector(this.d1, 1.0).addScaledVector(v3().crossVectors(N, this.d1), -R - 0.02);
    const span = foot.distanceTo(push);
    const dir = push.clone().sub(foot).normalize();
    place(this.ram, foot, dir);
    place(this.rod, foot, dir);
    this.ram.scale.x = Math.min(0.72, span * 0.9);
    this.rod.scale.x = span;
    this.turret.rotation.y = -yaw;
    this.jacks.position.y = 0.24 * (1 - ease(0, 0.16, out));

    const bumps: number[][] = [[], [], []];
    for (const q of inside) {
      const s = this.locate(q);
      if (s.part % 2 === 0) bumps[s.part / 2].push(s.t);
    }
    this.flex[0].draw(N, R * 0.98, R * 0.98, bumps[0]);
    this.flex[1].draw(N, R * 0.98, R * 0.98, bumps[1]);
    this.flex[2].draw(N, R * 0.9, R, bumps[2]);
  }

  /** Où en est une poule partie depuis la fraction q du trajet : portion (0..4) et avancée dans celle-ci. */
  private locate(q: number) {
    const parts = [this.flex[0].length, L, this.flex[1].length, this.F0.distanceTo(this.F1), this.flex[2].length];
    let rest = q ** 1.25 * parts.reduce((a, b) => a + b, 0);
    for (let k = 0; k < 5; k++) {
      if (rest <= parts[k] || k === 4) return { part: k, t: Math.min(1, rest / parts[k]) };
      rest -= parts[k];
    }
    return { part: 4, t: 1 };
  }

  /** La poule dans le tuyau (null : dans une portion souple, où on ne la voit pas). */
  inPipe(q: number): PipeBird | null {
    const { part, t } = this.locate(q);
    if (part % 2 === 0) return null;
    const p = part === 1 ? this.E0.clone().lerp(this.E1, t) : this.F0.clone().lerp(this.F1, t);
    return this.bird(p, part === 1 ? this.d1 : this.d2, 'rest');
  }
  /** Elle jaillit de la bouche, dans l'axe du tuyau, puis se pose dans l'herbe au point prévu par la simulation. */
  outOfPipe(q: number, to: [number, number]): PipeBird {
    const [tucked, standing] = this.middle();
    const from = this.g.localToWorld(this.M.clone());
    const f = this.dM.clone().transformDirection(this.g.matrixWorld);
    const via = from.clone().addScaledVector(f, 0.6);
    const end = v3(to[0], GROUND + standing, to[1]);
    const at = v3().addScaledVector(from, (1 - q) ** 2).addScaledVector(via, 2 * q * (1 - q)).addScaledVector(end, q * q);
    const go = via.clone().sub(from).multiplyScalar(1 - q).addScaledVector(end.sub(via), q);
    // elle garde ailes et pattes serrées jusqu'à être tout entière dehors
    return this.lay(at, go, q < 0.4 ? 'rest' : 'flap', mix(tucked, standing, q), 1 - q * q);
  }
  /** Hauteur du milieu du corps au-dessus des pattes : repliée dans le tuyau, puis debout. */
  private middle(): [number, number] {
    const k = BREEDS[this.breed].scale;
    return isGoose(this.breed) ? [0.15 * k, 0.25 * k] : [0.19 * k, 0.27 * k];
  }
  /** Du repère du camion au monde : la poule est centrée dans le tuyau, couchée dans le sens de la marche. */
  private bird(p: THREE.Vector3, dir: THREE.Vector3, pose: PipeBird['pose']): PipeBird {
    return this.lay(this.g.localToWorld(p), dir.clone().transformDirection(this.g.matrixWorld), pose, this.middle()[0], 1);
  }
  /** (l'oiseau est repéré par ses pattes : on le descend de la hauteur c de son milieu, `tip` : part de la pente suivie) */
  private lay(w: THREE.Vector3, f: THREE.Vector3, pose: PipeBird['pose'], c: number, tip: number): PipeBird {
    const flat = Math.hypot(f.x, f.z) || 1;
    const slope = Math.atan2(f.y, flat) * tip;
    const dx = f.x / flat;
    const dz = f.z / flat;
    return { x: w.x + dx * Math.sin(slope) * c, z: w.z + dz * Math.sin(slope) * c, dx, dz, lift: w.y - Math.cos(slope) * c - GROUND, slope, pose };
  }
}
