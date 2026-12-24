// Volailles : poules, coqs, poussins et jeunes, modelés en volumes lisses et doux.
// Chaque oiseau est sculpté (corps d'un seul tenant, poitrine bombée, dos qui remonte vers la
// queue), puis habillé de vraies plumes en ruban (queue en éventail, rémiges, faucilles du coq,
// lancettes du camail et de la selle). Les couleurs sont peintes sommet par sommet : plastron,
// camail, peau rouge de la face, petites marbrures du plumage et ombre douce sous le ventre.
// Mêmes pivots d'animation que l'ancien modèle : corps, cou, ailes, pattes.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BREEDS, skinLook, type HenLook, LEGEND_SKIN } from '../config/breeds';
import type { BreedId } from '../sim/types';

export interface HenGeo {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  wingL: THREE.BufferGeometry;
  wingR: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  /** Yeux (repère du cou), à part pour pouvoir cligner : on les écrase verticalement autour de eyeAt. */
  eyes: THREE.BufferGeometry;
  /** Hauteur et profondeur du centre des yeux (repère du cou). */
  eyeAt: [number, number];
}

export type HenKind = 'hen' | 'rooster';

/** Stade de croissance : 0..6 jeune (voir growthStage), 7 adulte. */
export const ADULT_STAGE = 7;

/** Pivots (repère de la racine, sol = 0) */
export const HEN_PIVOT = {
  body: 0.16,
  neck: [0, 0.335, 0.115] as const,
  wing: [0.122, 0.315, 0.05] as const,
  hip: [0.062, 0.165, 0.0] as const,
};

// ------------------------------------------------------------- Matériau ----
/** Lueur de contour (lumière rasante sur le plumage), réglée selon l'heure par le rendu. */
export const HEN_RIM = { value: 0.16 };
/** Ombrage lisse (et non à facettes) : le plumage paraît doux et rond. */
export const HEN_MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
HEN_MAT.onBeforeCompile = (sh) => {
  sh.uniforms.uRim = HEN_RIM;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRim;').replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
      vec3 rimV = isOrthographic ? vec3( 0.0, 0.0, 1.0 ) : normalize( vViewPosition );
      float rimK = pow( 1.0 - saturate( dot( normal, rimV ) ), 2.6 );
      totalEmissiveRadiance += diffuseColor.rgb * rimK * uRim;`,
  );
};

/**
 * Plumes d'or de la poule aux œufs d'or : surface brillante (reflets spéculaires dorés qui glissent
 * avec la lumière), légère lueur propre et liseré lumineux plus fort que celui des autres volailles.
 */
export const GOLD_HEN_MAT = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0xfff0a8, shininess: 70, emissive: 0x4a3300 });
GOLD_HEN_MAT.onBeforeCompile = (sh) => {
  sh.uniforms.uRim = HEN_RIM;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRim;').replace(
    '#include <emissivemap_fragment>',
    `#include <emissivemap_fragment>
      vec3 rimV = isOrthographic ? vec3( 0.0, 0.0, 1.0 ) : normalize( vViewPosition );
      float rimK = pow( 1.0 - saturate( dot( normal, rimV ) ), 2.2 );
      totalEmissiveRadiance += vec3( 1.0, 0.82, 0.35 ) * rimK * ( 0.35 + uRim );`,
  );
};

/** Horloge des reflets de la poule légendaire (réglée à chaque image par le rendu). */
export const LEGEND_TIME = { value: 0 };
/**
 * Plumage de la poule légendaire : nacré comme celui d'un paon, un reflet vert et rose glisse doucement sur
 * le contour de la poule, sans jamais changer ses couleurs. De jour comme de nuit, elle se détache du pré.
 */
export const LEGEND_HEN_MAT = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x4a4048, shininess: 26, emissive: 0x000000 });
LEGEND_HEN_MAT.onBeforeCompile = (sh) => {
  sh.uniforms.uRim = HEN_RIM;
  sh.uniforms.uShine = LEGEND_TIME;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vShine;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n      vShine = position;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uRim;\nuniform float uShine;\nvarying vec3 vShine;')
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      vec3 rimV = isOrthographic ? vec3( 0.0, 0.0, 1.0 ) : normalize( vViewPosition );
      float rimK = pow( 1.0 - saturate( dot( normal, rimV ) ), 2.2 );
      float shift = sin( vShine.y * 7.0 + vShine.z * 6.0 + vShine.x * 5.0 + uShine * 0.9 ) * 0.5 + 0.5;
      totalEmissiveRadiance += mix( vec3( 0.1, 0.8, 0.5 ), vec3( 1.0, 0.3, 0.62 ), shift ) * rimK * ( 0.1 + uRim * 0.6 );`,
    );
};

// ------------------------------------------------------------- Outils ----
type V3 = [number, number, number];
type Paint = number | ((p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color) => void);

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** Transition douce de a vers b (fonctionne aussi si a > b). */
const ss = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const TMP = new THREE.Color();
const TMP2 = new THREE.Color();
const mixIn = (c: THREE.Color, hex: number, t: number) => (t > 0 ? c.lerp(TMP.setHex(hex), Math.min(1, t)) : c);
const mixHex = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
const lum = (hex: number) => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }).l;

function hash(x: number, y: number, z: number) {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}
/** Bruit de valeur 3D lissé (0..1). */
function noise(x: number, y: number, z: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const h = (a: number, b: number, c: number) => hash(ix + a, iy + b, iz + c);
  return l(l(l(h(0, 0, 0), h(1, 0, 0), ux), l(h(0, 1, 0), h(1, 1, 0), ux), uy), l(l(h(0, 0, 1), h(1, 0, 1), ux), l(h(0, 1, 1), h(1, 1, 1), ux), uy), uz);
}

/** Marbrures du plumage : légères variations de clarté, comme des plumes qui se chevauchent. */
function mottle(c: THREE.Color, p: THREE.Vector3, amt: number, freq: number) {
  const k = 1 + (noise(p.x * freq, p.y * freq, p.z * freq) - 0.5) * amt;
  c.multiplyScalar(k);
}
/** Ombre douce : les faces tournées vers le sol s'assombrissent. */
function occlude(c: THREE.Color, n: THREE.Vector3, amt = 0.3) {
  c.multiplyScalar(1 - amt * (1 - ss(-0.85, 0.35, n.y)));
}

/** Géométrie lisse : sommets soudés, déformation libre, normales moyennées. */
function sculpt(base: THREE.BufferGeometry, shape?: (v: THREE.Vector3) => void) {
  base.deleteAttribute('uv');
  base.deleteAttribute('normal');
  const g = mergeVertices(base, 1e-4);
  base.dispose();
  if (shape) {
    const pos = g.attributes.position as THREE.BufferAttribute;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      shape(v);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

function place(g: THREE.BufferGeometry, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: V3 = [1, 1, 1]) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(r[0], r[1], r[2])), new THREE.Vector3(...s));
  g.applyMatrix4(m);
  return g;
}

function paint(g: THREE.BufferGeometry, c: Paint) {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const arr = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const col = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    if (typeof c === 'number') col.setHex(c);
    else {
      p.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nor, i);
      col.setRGB(1, 1, 1);
      c(p, n, col);
    }
    arr[i * 3] = col.r;
    arr[i * 3 + 1] = col.g;
    arr[i * 3 + 2] = col.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** Ellipsoïde lisse peint (volume simple : cuisse, oreillon, œil…). */
function blob(r: V3, p: V3, color: Paint, seg = 12, shape?: (v: THREE.Vector3) => void, rot?: V3) {
  const g = sculpt(new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.7))), (v) => {
    shape?.(v);
    v.set(v.x * r[0], v.y * r[1], v.z * r[2]);
  });
  return paint(place(g, p, rot), color);
}

/** Volume duveteux (soie, poussin) : sphère bosselée par un bruit. */
function fluff(r: V3, p: V3, color: Paint, amt = 0.14, seed = 0, seg = 18) {
  return blob(r, p, color, seg, (v) => {
    const k = 1 + (noise(v.x * 2.6 + seed, v.y * 2.6, v.z * 2.6) - 0.5) * amt * 2 + (noise(v.x * 6 + seed, v.y * 6, v.z * 6) - 0.5) * amt;
    v.multiplyScalar(k);
  });
}

/** Forme d'une plume : base étroite (le calamus), large au milieu, pointe arrondie. */
const featherW = (t: number) => (0.38 + 0.62 * ss(0, 0.32, t)) * (t > 0.78 ? Math.sqrt(Math.max(0, 1 - ((t - 0.78) / 0.22) ** 2)) : 1);
/** Plume effilée en pointe (lancettes du camail et de la selle, faucilles). */
const lancetW = (t: number) => (0.55 + 0.45 * ss(0, 0.2, t)) * (1 - ss(0.45, 1, t) * 0.92);

/**
 * Plume en ruban le long d'une courbe : deux faces, une nervure centrale bombée.
 * side : direction de l'épaisseur de la plume (sa normale, à peu près).
 */
function ribbon(pts: V3[], width: (t: number) => number, side: V3, color: (t: number, across: number, c: THREE.Color) => void, rows = 8, fold = 0.2) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const S = new THREE.Vector3(...side).normalize();
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const P = new THREE.Vector3();
  const T = new THREE.Vector3();
  const W = new THREE.Vector3();
  const N = new THREE.Vector3();
  const c = new THREE.Color();
  const thick = 0.0016;
  for (const face of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows;
      curve.getPointAt(t, P);
      curve.getTangentAt(t, T);
      W.crossVectors(T, S);
      if (W.lengthSq() < 1e-8) W.set(0, 0, 1);
      W.normalize();
      N.crossVectors(W, T).normalize();
      const w = width(t);
      for (const j of [-1, 0, 1]) {
        const off = face * (thick + (j === 0 ? fold * w : 0));
        pos.push(P.x + W.x * j * w + N.x * off, P.y + W.y * j * w + N.y * off, P.z + W.z * j * w + N.z * off);
        c.setRGB(1, 1, 1);
        color(t, j, c);
        if (face < 0) c.multiplyScalar(0.82);
        col.push(c.r, c.g, c.b);
      }
    }
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < 2; j++) {
        const a = base + i * 3 + j;
        const b = a + 1;
        const cc = a + 3;
        const d = a + 4;
        if (face > 0) idx.push(a, b, cc, b, d, cc);
        else idx.push(a, cc, b, b, cc, d);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Dégradé simple d'une plume : de la base à la pointe, nervure un peu plus claire. */
const grad = (a: number, b: number, rib = 1.06) => (t: number, j: number, c: THREE.Color) => {
  c.setHex(a);
  mixIn(c, b, ss(0.2, 1, t));
  if (j === 0) c.multiplyScalar(rib);
};

function merge(parts: THREE.BufferGeometry[]) {
  for (const p of parts) {
    if (!p.index) p.setIndex([...Array(p.attributes.position.count).keys()]);
    for (const k of Object.keys(p.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'color') p.deleteAttribute(k);
  }
  const g = mergeGeometries(parts, false)!;
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

// ------------------------------------------------------------- Couleurs ----
/** Duvet des poussins selon la race (le Marans naît sombre, l'Araucana rayé comme un tamia). */
const DOWN: Record<BreedId, { top: number; belly: number; stripe?: number }> = {
  rousse: { top: 0xefc04f, belly: 0xf9e3a0 },
  counu: { top: 0xf1cb62, belly: 0xfbe8ac },
  leghorn: { top: 0xf7e070, belly: 0xfbf0b8 },
  sussex: { top: 0xf6e49a, belly: 0xfbf3d0 },
  soie: { top: 0xfaf0c8, belly: 0xfdf8e6 },
  araucana: { top: 0xcfa766, belly: 0xf1deb2, stripe: 0x6e4b2a },
  marans: { top: 0x3b3431, belly: 0xe8d7a8 },
  oie: { top: 0xd9cb63, belly: 0xefe6a6, stripe: 0x9a9054 },
};

/** Iris : orangé chez la plupart, rouge-brun chez la Marans, noir chez la soie. */
const IRIS: Record<BreedId, number> = { rousse: 0xe2902a, counu: 0xd9862a, leghorn: 0xe39a33, sussex: 0xd98a2b, soie: 0x1d1a1c, araucana: 0xd4932f, marans: 0xb4502a, oie: 0x2c2420 };

const CLAW = 0x5e4d3a;

function juvenileLook(L: HenLook, breed: BreedId, down: number): HenLook {
  if (down <= 0) return L;
  const D = L.down ?? DOWN[breed].top;
  const d = (c: number, k = 1) => mixHex(c, D, Math.min(1, down * k));
  return { ...L, body: d(L.body), breast: d(L.breast, 1.1), hackle: d(L.hackle), cape: d(L.cape), tail: d(L.tail, 0.6), tail2: d(L.tail2, 0.6), wing: d(L.wing, 0.7), primaries: d(L.primaries, 0.4), lobes: L.face ? L.lobes : mixHex(L.lobes, 0xf4c2b0, 0.5) };
}

/** Pointe des lancettes : éclaircie (or pâle), ou reflet vert pour un plumage tout noir. */
const lancetTip = (L: HenLook, c: number) => (L.face ? mixHex(c, 0x2f6a54, 0.4) : mixHex(c, 0xfff0c8, 0.24));

/** Taille relative de la crête, de la queue et des faucilles chez le jeune (stades 3 à 6). */
const JUVENILE: Record<number, { down: number; comb: number; tail: number; sickle: number }> = {
  3: { down: 0.55, comb: 0.25, tail: 0.3, sickle: 0.15 },
  4: { down: 0.3, comb: 0.45, tail: 0.5, sickle: 0.35 },
  5: { down: 0.12, comb: 0.65, tail: 0.7, sickle: 0.6 },
  6: { down: 0.03, comb: 0.85, tail: 0.88, sickle: 0.82 },
};
type Juv = (typeof JUVENILE)[number];

// =============================================================== CORPS ====
/** Silhouette du corps : point de la sphère unité (direction) → surface du corps (repère de la poule). */
function bodyMap(v: THREE.Vector3, rooster: boolean) {
  const x0 = v.x;
  const y0 = v.y;
  const z0 = v.z;
  const back = Math.max(0, -z0);
  const front = Math.max(0, z0);
  let x = x0 * 0.15;
  let y = y0 * 0.138;
  let z = z0 * 0.205;
  // dos qui remonte vers la queue (la selle)
  y += back * back * (0.07 + Math.max(0, y0) * 0.06);
  // l'arrière s'affine ; le dos se resserre vers le haut
  x *= 1 - back * back * 0.42 - Math.max(0, y0) * 0.16;
  // poitrine profonde et bombée (plus fière chez le coq)
  if (y0 < 0.5) z += front * front * (rooster ? 0.038 : 0.03) * (0.5 - y0);
  // épaules qui montent vers le cou
  const sh = ss(0.25, 0.95, z0) * ss(0.0, 0.85, y0);
  y += sh * (rooster ? 0.045 : 0.035);
  z -= sh * 0.012;
  // ventre un peu plus plat
  if (y0 < -0.2) y += (-0.2 - y0) * 0.025;
  // arrière duveteux sous la queue, fondu dans la silhouette (pas de boule rapportée)
  const rearLow = ss(0.15, 0.75, back) * ss(0.35, -0.45, y0);
  z -= rearLow * 0.022;
  y -= rearLow * 0.008;
  return v.set(x, y + 0.268, z - 0.025);
}

/** Couleur du plumage du corps en un point (repère de la poule). */
function bodyColor(L: HenLook, breed: BreedId, saddle: number, p: THREE.Vector3, c: THREE.Color) {
  c.setHex(L.body);
  // plastron
  mixIn(c, L.breast, ss(0.0, 0.15, p.z) * ss(0.37, 0.25, p.y));
  // haut de la poitrine sombre, dans le prolongement du cou
  if (L.chest) mixIn(c, L.chest, ss(0.06, 0.17, p.z) * ss(0.25, 0.34, p.y) * 0.9);
  // épaules (base du camail)
  mixIn(c, L.cape, ss(0.02, 0.13, p.z) * ss(0.33, 0.41, p.y) * 0.9);
  // ventre et bas des flancs plus clairs
  if (L.fluff) mixIn(c, L.fluff, ss(0.22, 0.14, p.y) * 0.6);
  // selle du coq : lancettes de la couleur du camail sur les reins
  if (saddle > 0 && breed !== 'sussex') mixIn(c, L.hackle, ss(-0.04, -0.15, p.z) * ss(0.33, 0.43, p.y) * 0.85 * saddle);
  // le Sussex a la base de la queue et les couvertures noires
  if (breed === 'sussex') mixIn(c, L.tail, ss(-0.17, -0.22, p.z) * ss(0.33, 0.4, p.y) * 0.8);
  return c;
}

function bodyShell(L: HenLook, breed: BreedId, rooster: boolean, J: Juv): THREE.BufferGeometry {
  const saddle = rooster ? J.sickle : 0;
  const g = sculpt(new THREE.SphereGeometry(1, 26, 18), (v) => bodyMap(v, rooster));
  return paint(g, (p, n, c) => {
    bodyColor(L, breed, saddle, p, c);
    mottle(c, p, 0.09, 48);
    occlude(c, n, 0.3);
  });
}

/**
 * Plumes de couverture en relief (races « écaillées ») : des rangées de petites plumes posées
 * sur le dos, les épaules et le haut des flancs, qui se chevauchent vers l'arrière ; chacune
 * a la couleur du plumage à sa base et un bord clair à sa pointe.
 */
function bodyScales(L: HenLook, breed: BreedId, rooster: boolean, J: Juv): THREE.BufferGeometry[] {
  if (!L.scales) return [];
  const parts: THREE.BufferGeometry[] = [];
  const saddle = rooster ? J.sickle : 0;
  const d = new THREE.Vector3();
  const P = new THREE.Vector3();
  const Q = new THREE.Vector3();
  const A = new THREE.Vector3();
  const B = new THREE.Vector3();
  const N = new THREE.Vector3();
  const center = new THREE.Vector3(0, 0.27, -0.03);
  const base = new THREE.Color();
  const rows = 9;
  for (let r = 0; r < rows; r++) {
    const z0 = 0.36 - r * 0.14;
    const ring = Math.sqrt(Math.max(0, 1 - z0 * z0));
    const n = Math.max(4, Math.round(8 * ring));
    for (let k = 0; k < n; k++) {
      // de l'épaule gauche à l'épaule droite en passant par le dos ; rangées décalées, un peu de désordre
      const jit = (hash(r, k, 1) - 0.5) * 0.18;
      const th = -1.2 + ((k + (r % 2 ? 0.5 : 0) + jit) / (n - 0.5)) * 2.4;
      const zz = z0 + (hash(r, k, 2) - 0.5) * 0.05;
      d.set(Math.sin(th) * ring, Math.cos(th) * ring, zz).normalize();
      if (d.y < 0.08) continue;
      bodyMap(P.copy(d), rooster);
      // normale de la surface (différences finies)
      bodyMap(A.copy(d).add(new THREE.Vector3(0.02, 0, 0)).normalize(), rooster);
      bodyMap(B.copy(d).add(new THREE.Vector3(0, 0, 0.02)).normalize(), rooster);
      N.crossVectors(A.sub(P), B.sub(P)).normalize();
      if (N.dot(Q.copy(P).sub(center)) < 0) N.negate();
      // la plume suit le corps vers l'arrière et un peu vers le bas
      const reach = 0.22 + hash(r, k, 4) * 0.06;
      bodyMap(Q.copy(d).add(new THREE.Vector3((hash(r, k, 5) - 0.5) * 0.06, -0.05 * Math.sign(d.y), -reach)).normalize(), rooster);
      const len = P.distanceTo(Q);
      const lift = 0.004 + len * 0.1;
      const p0: V3 = [P.x + N.x * 0.002, P.y + N.y * 0.002, P.z + N.z * 0.002];
      const p2: V3 = [Q.x + N.x * lift, Q.y + N.y * lift, Q.z + N.z * lift];
      const p1: V3 = [(p0[0] + p2[0]) / 2 + N.x * 0.005, (p0[1] + p2[1]) / 2 + N.y * 0.005, (p0[2] + p2[2]) / 2 + N.z * 0.005];
      bodyColor(L, breed, saddle, P, base);
      const shade = 0.9 + hash(r, k, 3) * 0.18;
      const root = base.clone().multiplyScalar(shade);
      const tip = root.clone().lerp(new THREE.Color(L.scales), 0.55);
      const w = 0.022 + ring * 0.012;
      parts.push(
        ribbon([p0, p1, p2], (t) => w * featherW(t), [N.x, N.y, N.z], (t, j, c) => {
          c.copy(root).lerp(tip, ss(0.55, 1, t));
          if (j === 0) c.multiplyScalar(1.04);
        }, 3, 0.1),
      );
    }
  }
  return parts;
}

/** Volumes du bas du corps : cuisses emplumées et duvet sous la queue. */
function bodyFluffs(L: HenLook): THREE.BufferGeometry[] {
  const col: Paint = (p, n, c) => {
    c.setHex(L.breast);
    mixIn(c, L.body, 0.35);
    // ventre chamois : le haut des cuisses garde la teinte du corps, le bas pâlit
    if (L.fluff) mixIn(c, L.fluff, 0.25 + ss(0.2, 0.1, p.y) * 0.4);
    mottle(c, p, 0.1, 60);
    occlude(c, n, 0.32);
  };
  return [
    blob([0.06, 0.078, 0.07], [0.066, 0.172, 0.004], col, 11),
    blob([0.06, 0.078, 0.07], [-0.066, 0.172, 0.004], col, 11),
  ];
}

/** Queue de poule : couvertures en dôme puis deux rangées de plumes en éventail (forme de tente). */
function henTail(L: HenLook, J: Juv): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(
    blob([0.056, 0.046, 0.08], [0, 0.346, -0.162], (p, n, c) => {
      c.setHex(L.body);
      mixIn(c, L.tail, ss(-0.17, -0.24, p.z) * 0.6);
      mottle(c, p, 0.1, 50);
      occlude(c, n, 0.25);
    }, 14),
  );
  // pointes plus sombres, ou bordées de clair chez les races écaillées
  const tip = L.scales ? L.tail2 : mixHex(L.tail, 0x000000, 0.25);
  const up = 1 - (L.tailUp ?? 0) * 0.45;
  // queue compacte en coin : les plumes se chevauchent, du dessus (droites) vers l'arrière
  for (const side of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const lean = (0.36 + k * 0.12) * up;
      const spread = 0.06 + k * 0.035;
      const len = (0.19 - k * 0.01) * J.tail;
      const b: V3 = [side * (0.008 + k * 0.002), 0.37 - k * 0.008, -0.19 + k * 0.006];
      const dir = new THREE.Vector3(side * Math.sin(spread) * 0.5, Math.cos(lean), -Math.sin(lean));
      const m: V3 = [b[0] + dir.x * len * 0.5, b[1] + dir.y * len * 0.5, b[2] + dir.z * len * 0.5 - 0.008];
      const e: V3 = [b[0] + dir.x * len, b[1] + dir.y * len - 0.008, b[2] + dir.z * len - 0.024];
      const base = k % 2 ? L.tail2 : L.tail;
      parts.push(ribbon([b, m, e], (t) => 0.038 * featherW(t), [1, 0, side * 0.15], grad(base, k % 2 ? L.tail2 : tip), 7, 0.16));
    }
  }
  return parts;
}

/** Faucille de coq : longue plume qui monte, s'arrondit vers l'arrière puis retombe. */
function sicklePts(b: V3, len: number, side: number, sweep: number): V3[] {
  const pts: V3[] = [[...b]];
  const p = new THREE.Vector3(...b);
  const n = 7;
  for (let i = 1; i <= n; i++) {
    const a = -0.25 + (i / n) * sweep;
    p.x += side * 0.012;
    p.y += Math.cos(a) * (len / n);
    p.z -= Math.sin(a) * (len / n);
    pts.push([p.x, p.y, p.z]);
  }
  return pts;
}

function roosterTail(L: HenLook, breed: BreedId, J: Juv): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  // selle et couvertures : couleur du camail (blanches chez le Sussex herminé)
  const saddleCol = breed === 'sussex' ? L.body : L.hackle;
  const light = lum(L.tail) > 0.55;
  // queue noire à reflets verts (ou blanche chez les races claires)
  const main = light ? L.tail : 0x18211d;
  const sheen = light ? mixHex(L.tail, 0xffffff, 0.4) : 0x2f6a54;
  const sickleCol = (t: number, j: number, c: THREE.Color) => {
    c.setHex(main);
    mixIn(c, sheen, Math.sin(t * Math.PI) * 0.45 * (j === 0 ? 1.2 : 0.8));
  };
  parts.push(
    blob([0.062, 0.05, 0.085], [0, 0.35, -0.165], (p, n, c) => {
      c.setHex(saddleCol);
      mixIn(c, main, ss(-0.17, -0.25, p.z) * 0.85);
      mottle(c, p, 0.1, 50);
      occlude(c, n, 0.25);
    }, 14),
  );
  const s = J.sickle;
  // grandes faucilles
  for (const side of [-1, 1]) parts.push(ribbon(sicklePts([side * 0.01, 0.38, -0.2], 0.5 * s, side, 2.7), (t) => 0.034 * lancetW(t) * (0.6 + 0.4 * s), [1, 0, 0], sickleCol, 14, 0.12));
  if (s > 0.3) {
    // petites faucilles et couvertures de queue, en gradins
    for (const [x, len, sw] of [
      [0.022, 0.38, 2.4],
      [-0.022, 0.37, 2.35],
      [0.034, 0.3, 2.2],
      [-0.034, 0.29, 2.15],
      [0.04, 0.23, 2.0],
      [-0.04, 0.22, 1.95],
    ] as const)
      parts.push(ribbon(sicklePts([x, 0.37, -0.19], len * s, Math.sign(x), sw), (t) => 0.026 * lancetW(t), [1, 0, 0], sickleCol, 10, 0.12));
  }
  // rectrices droites sous les faucilles
  for (const side of [-1, 1])
    for (let k = 0; k < 3; k++) {
      const lean = 0.55 + k * 0.2;
      const len = 0.17 * Math.max(0.5, J.tail);
      const b: V3 = [side * 0.012, 0.365, -0.19];
      const e: V3 = [b[0] + side * 0.03, b[1] + Math.cos(lean) * len, b[2] - Math.sin(lean) * len];
      parts.push(ribbon([b, [(b[0] + e[0]) / 2, (b[1] + e[1]) / 2, (b[2] + e[2]) / 2 - 0.005], e], (t) => 0.024 * featherW(t), [1, 0, 0], grad(main, main), 6));
    }
  // lancettes de la selle : retombent sur les flancs, au-dessus des ailes
  if (s > 0.3)
    for (const side of [-1, 1])
      for (let k = 0; k < 4; k++) {
        const z = -0.07 - k * 0.028;
        const len = (0.11 + k * 0.012) * s;
        const b: V3 = [side * 0.05, 0.395 - k * 0.004, z];
        const m: V3 = [side * 0.095, 0.37 - len * 0.35, z - 0.03];
        const e: V3 = [side * 0.118, 0.37 - len * 0.85, z - 0.045];
        parts.push(ribbon([b, m, e], (t) => 0.021 * lancetW(t), [side, 0.2, 0], grad(saddleCol, lancetTip(L, saddleCol)), 7, 0.15));
      }
  return parts;
}

// ================================================================ AILE ====
function wingGeo(L: HenLook, side: 1 | -1, fluffyBird: boolean): THREE.BufferGeometry {
  if (fluffyBird) {
    return merge([
      fluff([0.036, 0.075, 0.12], [side * 0.02, -0.05, -0.07], (p, n, c) => {
        c.setHex(L.wing);
        mottle(c, p, 0.1, 70);
        occlude(c, n, 0.25);
      }, 0.16, side * 3),
    ]);
  }
  const parts: THREE.BufferGeometry[] = [];
  const wing = sculpt(new THREE.SphereGeometry(1, 18, 12), (v) => {
    const back = Math.max(0, -v.z);
    let x = v.x * 0.034;
    let y = v.y * 0.074;
    const z = v.z * 0.138;
    y *= 1 - back * 0.38;
    y -= back * back * 0.02;
    x *= 1 - back * 0.3;
    v.set(x + side * 0.01, y - 0.048, z - 0.072);
  });
  parts.push(
    paint(wing, (p, n, c) => {
      c.setHex(L.wing);
      // couvertures sur le haut, rémiges vers le bas et l'arrière
      const low = ss(-0.05, -0.1, p.y) * 0.55 + ss(-0.11, -0.2, p.z) * 0.8;
      mixIn(c, L.primaries, low);
      // rangées de plumes qui se chevauchent
      const band = (p.z * 1.0 - p.y * 0.9) * 28;
      const f = band - Math.floor(band);
      if (p.y < -0.035) c.multiplyScalar(f < 0.28 ? 0.86 : 1);
      mottle(c, p, 0.08, 60);
      occlude(c, n, 0.25);
    }),
  );
  // couvertures en relief (races écaillées) : trois rangées de petites plumes bordées de clair,
  // puis les longues rémiges secondaires qui forment le bas de l'aile
  if (L.scales) {
    const tipC = new THREE.Color(L.wing).lerp(new THREE.Color(L.scales), 0.65);
    for (let r = 0; r < 4; r++) {
      const n = r < 3 ? 4 : 5;
      const len = r < 3 ? 0.034 : 0.07;
      for (let k = 0; k < n; k++) {
        const z = -0.005 - k * (r < 3 ? 0.032 : 0.03) - r * 0.012;
        const y = -0.012 - r * 0.022;
        const x = side * (0.03 - r * 0.002 - Math.max(0, -z - 0.1) * 0.12);
        const b: V3 = [x, y, z];
        const e: V3 = [x + side * 0.004, y - 0.008 - (r === 3 ? 0.012 : 0), z - len];
        const m: V3 = [(b[0] + e[0]) / 2 + side * 0.003, (b[1] + e[1]) / 2, (b[2] + e[2]) / 2];
        const root = new THREE.Color(L.wing).multiplyScalar(0.92 + hash(r, k, side) * 0.14);
        parts.push(
          ribbon([b, m, e], (t) => (r < 3 ? 0.016 : 0.014) * featherW(t), [side, 0.25, 0], (t, j, c) => {
            c.copy(root).lerp(r === 3 ? new THREE.Color(L.primaries) : tipC, ss(0.4, 1, t));
            if (j === 0) c.multiplyScalar(1.05);
          }, 3, 0.12),
        );
      }
    }
  }
  // rémiges primaires : pointes visibles à l'arrière, sous la queue
  for (let k = 0; k < 4; k++) {
    const y = -0.07 + k * 0.007;
    const b: V3 = [side * 0.024, y, -0.12 + k * 0.01];
    const e: V3 = [side * (0.021 - k * 0.002), y - 0.012 + k * 0.004, -0.225 + k * 0.012];
    parts.push(ribbon([b, [(b[0] + e[0]) / 2, (b[1] + e[1]) / 2 - 0.004, (b[2] + e[2]) / 2], e], (t) => 0.017 * featherW(t), [side, 0.15, 0], grad(L.primaries, mixHex(L.primaries, 0x000000, 0.2)), 6, 0.12));
  }
  return merge(parts);
}

// ================================================================ TÊTE ====
/** Crête simple dentelée (découpée puis épaissie), dans le plan y-z, base à l'origine. */
function singleComb(color: number, spikes = 5) {
  const s = new THREE.Shape();
  const U = spikes === 5 ? [0.044, 0.021, -0.002, -0.025, -0.046] : [0.046, 0.026, 0.006, -0.014, -0.033, -0.051];
  const H = spikes === 5 ? [0.034, 0.048, 0.054, 0.048, 0.036] : [0.03, 0.044, 0.052, 0.052, 0.044, 0.034];
  s.moveTo(0.05, 0);
  s.quadraticCurveTo(0.064, 0.008, 0.058, 0.021);
  for (let i = 0; i < U.length; i++) {
    s.quadraticCurveTo(U[i] + 0.009, H[i] * 0.86, U[i], H[i]);
    s.quadraticCurveTo(U[i] - 0.006, H[i] * 0.78, U[i] - 0.0115, 0.024);
  }
  s.quadraticCurveTo(-0.074, 0.032, -0.064, 0.012);
  s.lineTo(-0.045, 0);
  s.lineTo(0.05, 0);
  const ex = new THREE.ExtrudeGeometry(s, { depth: 0.011, bevelEnabled: true, bevelThickness: 0.0045, bevelSize: 0.0035, bevelSegments: 2, curveSegments: 3 });
  ex.translate(0, 0, -0.0055);
  ex.rotateY(-Math.PI / 2);
  const g = sculpt(ex);
  return paint(g, (p, _n, c) => {
    c.setHex(color);
    c.multiplyScalar(0.8 + 0.25 * ss(0.0, 0.05, p.y));
    mottle(c, p, 0.08, 160);
  });
}

const EYE_AT: [number, number] = [0.162, 0.089];
/** Sans plumes, le cou paraît long et fin : il tient la tête bien plus haut (mètres). */
export const BARE_NECK = 0.06;

/** La peau du cou nu : un rouge franc, qui tranche sur tous les plumages. */
function bareSkin(L: HenLook, combCol: number) {
  const skin = L.face ?? mixHex(combCol, 0xf2726a, 0.3);
  return (p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color) => {
    c.setHex(skin);
    mottle(c, p, 0.16, 190);
    occlude(c, n, 0.28);
  };
}

/**
 * Le bas du cou nu, posé sur le corps : la peau descend sur le jabot et le haut des épaules, puis les
 * plumes du corps commencent d'un coup, couchées tout autour. Aucune plume au-dessus de cette ligne.
 */
function bareChest(L: HenLook, breed: BreedId, rooster: boolean, J: Juv, combCol: number): THREE.BufferGeometry[] {
  const long = rooster ? 0.4 + 0.6 * J.sickle : 0;
  const axis = new THREE.Vector3(0, 0.6, 0.8);
  const up = new THREE.Vector3(0, 0.8, -0.6);
  const d = new THREE.Vector3();
  const mid = new THREE.Vector3(0, 0.27, -0.03);
  // k : 0 au centre du cou, 1 à la ligne des plumes (a = 0 vers le dos, π vers la poitrine)
  const at = (a: number, k: number, lift: number): V3 => {
    const reach = 0.5 + 0.13 * ss(0.1, -0.9, Math.cos(a));
    d.copy(axis).addScaledVector(up, Math.cos(a) * reach * k);
    d.x += Math.sin(a) * reach * 0.94 * k;
    bodyMap(d.normalize(), rooster);
    const out = d.clone().sub(mid).normalize();
    return [d.x + out.x * lift, d.y + out.y * lift, d.z + out.z * lift];
  };
  const N = 26;
  const rings = 6;
  const pos: number[] = [...at(0, 0, 0.008)];
  const idx: number[] = [];
  for (let i = 1; i <= rings; i++)
    for (let j = 0; j < N; j++) {
      pos.push(...at((j / N) * Math.PI * 2, (i / rings) * 1.08, 0.008 - (i / rings) * 0.005));
      const j1 = (j + 1) % N;
      const o = 1 + (i - 1) * N;
      if (i === 1) idx.push(0, o + j1, o + j);
      else idx.push(o - N + j, o - N + j1, o + j, o - N + j1, o + j1, o + j);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const parts = [paint(g, bareSkin(L, combCol))];
  // les premières plumes : leur base borde la peau, leur pointe se fond dans le plumage du corps
  const root = new THREE.Color();
  const tip = new THREE.Color();
  for (const [n, k0, len, w] of [
    [15, 1.14, 0.62, 0.028],
    [17, 0.96, 0.5, 0.025],
  ] as const)
    for (let k = 0; k < n; k++) {
      const a = ((k + (n === 17 ? 0.5 : 0) + (hash(k, n, 1) - 0.5) * 0.6) / n) * Math.PI * 2;
      // celles du coq descendent en lancettes sur le dos et les épaules, pas sur la poitrine
      const l = len * (0.75 + hash(k, n, 2) * 0.5) * (1 + long * 0.9 * ss(-0.4, 0.5, Math.cos(a)));
      const p0 = at(a, k0 + (hash(k, n, 3) - 0.5) * 0.1, 0.0035);
      const p1 = at(a, k0 + l * 0.45, 0.006);
      const p2 = at(a, k0 + l, 0.0005);
      const shade = 0.96 + hash(k, n, 4) * 0.1;
      bodyColor(L, breed, 0, new THREE.Vector3(...p0), root).multiplyScalar(shade);
      bodyColor(L, breed, 0, new THREE.Vector3(...p2), tip);
      if (L.scales) tip.lerp(TMP.setHex(L.scales), 0.35);
      else if (long > 0.3) tip.lerp(TMP.setHex(lancetTip(L, L.hackle)), 0.6 * ss(-0.4, 0.5, Math.cos(a)));
      // (couchées vers le bas, elles prennent moins la lumière que le dos : un peu plus claires)
      const c0 = root.clone().multiplyScalar(1.13);
      const c1 = tip.clone().multiplyScalar(1.09);
      parts.push(ribbon([p0, p1, p2], (t) => w * (long > 0.3 ? lancetW(t) : featherW(t)), [p1[0] - mid.x, p1[1] - mid.y, p1[2] - mid.z], (t, _j, c) => c.copy(c0).lerp(c1, ss(0.15, 0.9, t)), 5, 0.06));
    }
  return parts;
}

function headGeo(L: HenLook, breed: BreedId, rooster: boolean, J: Juv, stage: number, combCol: number): { head: THREE.BufferGeometry; eyes: THREE.BufferGeometry } {
  const parts: THREE.BufferGeometry[] = [];
  const eyeParts: THREE.BufferGeometry[] = [];
  const silkie = !!L.fluffy;
  const C: V3 = [0, 0.152, 0.055];
  const headFeather = breed === 'sussex' ? L.body : silkie ? L.body : L.hackle;
  const face = L.face ?? (silkie ? mixHex(L.comb, 0x2a1830, 0.2) : mixHex(L.comb, 0xf08a78, 0.22));
  const hackleLen = rooster ? 0.4 + 0.6 * J.sickle : 0.6;
  // cou nu : la peau, rouge et un peu grenue, de la face jusqu'au jabot
  const bare = !!L.nakedNeck;
  const skinCol = bareSkin(L, combCol);

  // ---- cou : tube incurvé, plumes du camail rayées ----
  const neck = sculpt(new THREE.CylinderGeometry(1, 1, 1, bare ? 16 : 14, bare ? 20 : 6, true), (v) => {
    const t = v.y + 0.5;
    if (bare) {
      // long, fin et un peu plissé ; il s'évase en bas pour se fondre dans la peau du jabot
      const r = 0.0295 + 0.034 * (1 - t) ** 4 + 0.007 * ss(0.8, 1, t) + Math.sin(t * 60 + Math.atan2(v.x, v.z)) * 0.0009;
      v.set(v.x * r * 0.94, -0.03 + t * (0.175 + BARE_NECK), 0.004 + t * 0.046 - Math.sin(t * Math.PI) * 0.015 + v.z * r);
      return;
    }
    const r = 0.058 - t * 0.02 + Math.max(0, 0.3 - t) * 0.05;
    const cz = 0.005 + t * 0.045 - Math.sin(t * Math.PI) * 0.012;
    v.set(v.x * r * 0.92, t * 0.15 - 0.005, cz + v.z * r);
  });
  const hackleCol: Paint = (p, n, c) => {
    c.setHex(L.hackle);
    const a = Math.atan2(p.x, p.z);
    const stripe = 0.5 + 0.5 * Math.sin(a * 13 + p.y * 40);
    // plumes du camail : bordure plus claire ou plus sombre selon la race
    if (breed === 'sussex') mixIn(c, L.body, stripe * 0.38 * ss(0.11, 0.04, p.y));
    else mixIn(c, L.cape, stripe * 0.3);
    // le devant du cou se fond dans le plastron (pas d'effet d'écharpe)
    const front = ss(-0.01, 0.045, p.z);
    if (breed === 'sussex') mixIn(c, L.body, Math.max(ss(0.1, 0.14, p.y), front * 0.95));
    else mixIn(c, L.chest ?? L.breast, front * ss(0.07, 0.0, p.y) * 0.75);
    mottle(c, p, 0.08, 80);
    occlude(c, n, 0.22);
  };
  parts.push(paint(neck, bare ? skinCol : hackleCol));

  // ---- camail : collerette dont le bord tombe en pointes sur les épaules ----
  // (le cou nu n'en a pas : ses premières plumes sont sur le corps, voir bareChest)
  const still = bare ? parts.splice(0) : [];
  if (!bare && !silkie) {
    const collar = sculpt(new THREE.SphereGeometry(1, 22, 9), (v) => {
      const a = Math.atan2(v.x, v.z);
      const down = Math.max(0, -v.y);
      const spikes = 0.5 + 0.5 * Math.cos(a * 11);
      // les pointes tombent sur le dos et les épaules, pas sur la poitrine
      const backK = ss(0.6, -0.4, v.z);
      let y = v.y * 0.048;
      y -= down * spikes * (0.02 + 0.04 * hackleLen) * backK;
      const r = 0.064 - Math.max(0, v.z) * 0.012;
      v.set(v.x * r, y + 0.04, v.z * r - 0.012);
    });
    parts.push(paint(collar, hackleCol));
    // lancettes du coq : longues plumes du cou qui couvrent les épaules
    if (rooster && J.sickle > 0.3) {
      for (let k = 0; k < 9; k++) {
        const a = Math.PI + (k - 4) * 0.42;
        const sx = Math.sin(a);
        const sz = Math.cos(a);
        const len = 0.1 * J.sickle;
        const b: V3 = [sx * 0.045, 0.075, sz * 0.042 + 0.012];
        const m: V3 = [sx * 0.066, 0.02, sz * 0.062];
        const e: V3 = [sx * 0.074, 0.075 - len * 1.3, sz * 0.07 - 0.016];
        parts.push(ribbon([b, m, e], (t) => 0.026 * lancetW(t), [sx, 0.1, sz], grad(L.hackle, lancetTip(L, L.hackle)), 7, 0.15));
      }
    }
  }

  // ---- tête ----
  const head = sculpt(new THREE.SphereGeometry(1, 18, 13), (v) => {
    let x = v.x * 0.05;
    let y = v.y * 0.056;
    const z = v.z * 0.066;
    if (v.z > 0) x *= 1 - v.z * 0.2;
    if (v.y > 0.3) y -= (v.y - 0.3) * 0.008;
    v.set(x + C[0], y + C[1], z + C[2]);
  });
  parts.push(
    paint(head, (p, n, c) => {
      const dx = Math.abs(p.x - C[0]);
      const dy = p.y - C[1];
      const dz = p.z - C[2];
      c.setHex(headFeather);
      mottle(c, p, 0.08, 90);
      // peau nue de la face, autour de l'œil et sous le bec
      if (bare) {
        // tout est nu, sauf une calotte de plumes derrière la crête
        skinCol(p, n, c);
        const cap = ss(0.024, 0.034, dy - dz * 0.32);
        TMP2.setHex(headFeather);
        mottle(TMP2, p, 0.08, 90);
        occlude(TMP2, n, 0.2);
        c.lerp(TMP2, cap);
        return;
      }
      const cheek = ss(-0.004, 0.026, dz) * ss(0.016, 0.038, dx) * ss(0.032, 0.006, dy);
      const throat = ss(-0.012, -0.04, dy) * ss(0.008, 0.04, dz);
      mixIn(c, face, Math.max(cheek, throat) * (silkie ? 0.7 : 0.95));
      occlude(c, n, 0.2);
    }),
  );

  // ---- yeux : iris, pupille et petit reflet, à fleur de tête (lentilles aplaties) ----
  const iris = L.iris ?? IRIS[breed];
  for (const sx of [1, -1]) {
    const E: V3 = [sx * 0.0362, EYE_AT[0], EYE_AT[1]];
    eyeParts.push(blob([0.0058, 0.0112, 0.0112], E, iris, 9, undefined, [0, -sx * 0.45, 0]));
    eyeParts.push(blob([0.0032, 0.0068, 0.0068], [E[0] + sx * 0.0036, E[1] + 0.0004, E[2] + 0.0016], 0x0d0d10, 7, undefined, [0, -sx * 0.45, 0]));
    eyeParts.push(blob([0.0018, 0.0022, 0.0022], [E[0] + sx * 0.0058, E[1] + 0.0038, E[2] + 0.0036], 0xffffff, 5));
    // oreillon
    parts.push(blob([0.004, 0.011, 0.009], [sx * 0.046, 0.128, 0.058], (_p, n, c) => {
      c.setHex(L.lobes);
      occlude(c, n, 0.2);
    }, 6));
  }

  // ---- bec : mandibule supérieure crochue et mandibule inférieure ----
  const beak = (len: number, rx: number, ry: number, hook: number, p: V3) =>
    paint(
      place(
        sculpt(new THREE.ConeGeometry(1, 1, 10, 4), (v) => {
          const t = v.y + 0.5;
          v.set(v.x * rx, v.z * ry - t * t * hook, t * len);
        }),
        p,
        [0.22, 0, 0],
      ),
      (q, n, c) => {
        c.setHex(L.beak);
        mixIn(c, 0x6b5232, ss(0.12, 0.1, q.z) * 0.25);
        occlude(c, n, 0.25);
      },
    );
  parts.push(beak(0.054, 0.0165, 0.0125, 0.018, [0, 0.146, 0.1]));
  parts.push(beak(0.036, 0.012, 0.007, 0.004, [0, 0.133, 0.1]));

  // ---- crête et barbillons ----
  const k = (rooster ? 1.6 : L.combType === 'big' ? 1.4 : 1) * J.comb;
  if (L.combType === 'single' || L.combType === 'big') {
    const big = L.combType === 'big';
    const tilt = big && !rooster && J.comb > 0.6 ? 0.5 : 0;
    parts.push(place(singleComb(combCol, rooster ? 6 : 5), [big && tilt ? 0.008 : 0, 0.196, 0.068], [0, 0, tilt], [k, k * (rooster ? 1.08 : 1), k]));
    const wk = (rooster ? 1.7 : big ? 1.3 : 1) * Math.max(0.35, J.comb);
    for (const sx of [1, -1])
      parts.push(
        blob([0.011 * wk, 0.021 * wk, 0.014 * wk], [sx * 0.0095, 0.104 - (wk - 1) * 0.016, 0.106], (_p, n, c) => {
          c.setHex(combCol);
          occlude(c, n, 0.25);
        }, 10, (v) => {
          const low = Math.max(0, -v.y);
          v.x *= 1 + low * 0.35;
          v.z *= 1 + low * 0.25;
        }),
      );
  } else if (L.combType === 'pea') {
    const kk = Math.max(0.45, k);
    parts.push(
      blob([0.012 * kk, 0.011 * kk, 0.036 * kk], [0, 0.202, 0.083], (p, n, c) => {
        c.setHex(combCol);
        c.multiplyScalar(0.85 + 0.3 * noise(p.x * 400, p.y * 400, p.z * 400));
        occlude(c, n, 0.2);
      }, 14, (v) => v.multiplyScalar(1 + (noise(v.x * 4, v.y * 4, v.z * 4) - 0.5) * 0.5)),
    );
    parts.push(blob([0.009 * kk, 0.014 * kk, 0.01 * kk], [0, 0.112, 0.105], combCol, 10));
  } else {
    // crête en noix (soie) : petite masse bosselée, sombre
    const kk = Math.max(0.45, k);
    parts.push(fluff([0.017 * kk, 0.013 * kk, 0.016 * kk], [0, 0.198, 0.1], combCol, 0.3, 7, 10));
  }
  if (L.tufts) {
    // touffes d'oreilles de l'Araucana
    for (const sx of [1, -1])
      parts.push(ribbon([[sx * 0.045, 0.126, 0.062], [sx * 0.066, 0.135, 0.04], [sx * 0.08, 0.15, 0.012]], (t) => 0.014 * featherW(t), [sx, 0.3, 0], grad(L.cape, mixHex(L.cape, 0xffffff, 0.15)), 6, 0.25));
  }
  if (silkie) {
    // huppe en pompon, barbe et favoris
    const soft: Paint = (p, n, c) => {
      c.setHex(L.body);
      mottle(c, p, 0.08, 120);
      occlude(c, n, 0.22);
    };
    parts.push(fluff([0.064, 0.056, 0.062], [0, 0.205, 0.04], soft, 0.18, 11));
    parts.push(fluff([0.044, 0.032, 0.036], [0, 0.118, 0.082], soft, 0.18, 5));
    parts.push(fluff([0.062, 0.07, 0.06], [0, 0.07, 0.01], soft, 0.16, 13));
  }
  void stage;
  let head3 = merge(parts);
  const eyes3 = merge(eyeParts);
  if (bare) {
    head3 = merge([...still, head3.translate(0, BARE_NECK, 0)]);
    eyes3.translate(0, BARE_NECK, 0);
  }
  return { head: head3, eyes: eyes3 };
}

// =============================================================== PATTE ====
function legGeo(L: HenLook, rooster: boolean, stage: number, chick = false): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const legC = chick ? 0xf0a23c : L.legs;
  const legPaint: Paint = (p, n, c) => {
    c.setHex(legC);
    // écailles du tarse
    const band = p.y * 95;
    const f = band - Math.floor(band);
    c.multiplyScalar(f < 0.25 ? 0.88 : 1);
    occlude(c, n, 0.25);
  };
  const thin = chick ? 0.82 : 1;
  // jarret
  parts.push(blob([0.016 * thin, 0.019, 0.016 * thin], [0, -0.035, 0.002], legPaint, 8));
  // tarse
  parts.push(
    paint(
      sculpt(new THREE.CylinderGeometry(1, 1, 1, 8, 8, true), (v) => {
        const t = v.y + 0.5;
        const r = (0.0112 + t * 0.003) * thin;
        v.set(v.x * r, -0.158 + t * 0.125, 0.004 + (1 - t) * 0.006 + v.z * r * 0.95);
      }),
      legPaint,
    ),
  );
  // doigts : trois devant, un derrière, avec griffes plus sombres
  const toe = (len: number, yaw: number, p: V3) =>
    paint(
      place(
        sculpt(new THREE.CylinderGeometry(1, 1, 1, 6, 4), (v) => {
          const t = v.y + 0.5;
          const r = 0.0068 * (1 - t * 0.5) * thin;
          v.set(v.x * r, v.z * r * 0.75 - t * t * 0.004, t * len);
        }),
        p,
        [0, yaw, 0],
      ),
      (q, n, c) => {
        c.setHex(legC);
        const d = Math.hypot(q.x - p[0], q.z - p[2]);
        mixIn(c, CLAW, ss(len * 0.82, len * 0.95, d) * 0.85);
        occlude(c, n, 0.25);
      },
    );
  const foot: V3 = [0, -0.158, 0.008];
  for (const [len, yaw] of [
    [0.058, -0.5],
    [0.07, 0],
    [0.058, 0.5],
  ] as const)
    parts.push(toe(len * (chick ? 0.85 : 1), yaw, foot));
  parts.push(toe(0.03, Math.PI, [0, -0.156, -0.002]));
  // ergot du coq, pointé vers l'arrière
  if (rooster && stage >= 6) {
    const sl = 0.03 * (stage >= ADULT_STAGE ? 1 : 0.5);
    parts.push(
      paint(
        place(
          sculpt(new THREE.ConeGeometry(1, 1, 8, 2), (v) => {
            const t = v.y + 0.5;
            v.set(v.x * 0.0065, v.z * 0.0065 + t * t * 0.006, -t * sl);
          }),
          [0, -0.112, -0.008],
        ),
        mixHex(legC, CLAW, 0.4),
      ),
    );
  }
  if (L.featheredLegs && !chick) {
    const f = L.featheredLegs;
    if (f === 2) {
      parts.push(fluff([0.026, 0.05, 0.026], [0.006, -0.1, 0.004], (p, n, c) => {
        c.setHex(L.body);
        mottle(c, p, 0.08, 120);
        occlude(c, n, 0.25);
      }, 0.2, 3, 12));
      parts.push(fluff([0.02, 0.012, 0.034], [0.022, -0.152, 0.022], L.body, 0.2, 9, 10));
    } else {
      // Marans : quelques plumes sur le côté du tarse
      // Marans : un fin duvet de plumes collé au côté du tarse
      for (let k = 0; k < 3; k++)
        for (const sx of [1, -1])
          parts.push(ribbon([[sx * 0.009, -0.06 - k * 0.03, 0.002], [sx * 0.015, -0.08 - k * 0.03, -0.001], [sx * 0.018, -0.095 - k * 0.03, -0.004]], (t) => 0.008 * featherW(t), [sx, 0, 0.3], grad(L.body, mixHex(L.body, 0xffffff, 0.08)), 4, 0.25));
    }
  }
  return merge(parts);
}

// ================================================================ SOIE ====
function silkieBody(L: HenLook, rooster: boolean): THREE.BufferGeometry[] {
  const soft: Paint = (p, n, c) => {
    c.setHex(L.body);
    mottle(c, p, 0.1, 70);
    occlude(c, n, 0.3);
  };
  const parts = [
    fluff([0.172, 0.15, 0.205], [0, 0.265, -0.02], soft, 0.14, 1, 26),
    // coussin de la queue, plus haut chez le coq
    fluff([0.1, rooster ? 0.1 : 0.085, 0.1], [0, rooster ? 0.37 : 0.345, -0.16], soft, 0.2, 4, 16),
    fluff([0.06, 0.07, 0.066], [0.066, 0.18, 0.005], soft, 0.18, 2, 12),
    fluff([0.06, 0.07, 0.066], [-0.066, 0.18, 0.005], soft, 0.18, 6, 12),
  ];
  if (rooster) {
    // le coq soie porte une queue duveteuse, plus haute et retombante
    parts.push(fluff([0.07, 0.085, 0.06], [0, 0.45, -0.2], soft, 0.22, 9, 14));
    parts.push(fluff([0.06, 0.07, 0.055], [0, 0.42, -0.26], soft, 0.22, 12, 12));
  }
  return parts;
}

// ============================================================= POUSSIN ====
/**
 * Poussin (stades 0 à 2) : boule de duvet, grosse tête, gros yeux noirs brillants. Au fil des
 * jours, les premières plumes de la race poussent au bout des ailes, puis sur le dos et la queue.
 */
function chickGeometry(breed: BreedId, stage: number, skin = 0): HenGeo {
  const L = skinLook(breed, skin);
  const D = L.down ? { top: L.down, belly: L.downBelly ?? L.down, stripe: undefined } : DOWN[breed];
  const st = Math.max(0, Math.min(2, stage));
  const feathered = st === 0 ? 0 : st === 1 ? 0.25 : 0.55;
  const downPaint =
    (featherCol: number, featherK: number): Paint =>
    (p, n, c) => {
      c.setHex(D.top);
      // ventre et face plus clairs
      mixIn(c, D.belly, ss(0.28, 0.18, p.y) * 0.8 + ss(0.04, 0.16, p.z) * 0.4);
      // rayures du poussin Araucana
      if (D.stripe && p.y > 0.26) {
        const ax = Math.abs(p.x);
        const s = Math.max(1 - ss(0.0, 0.02, ax), 1 - ss(0, 0.012, Math.abs(ax - 0.07)));
        mixIn(c, D.stripe, s * 0.8);
      }
      mixIn(c, featherCol, featherK * ss(0.28, 0.36, p.y));
      mottle(c, p, 0.12, 70);
      occlude(c, n, 0.3);
    };
  const bodyParts = [
    fluff([0.168, 0.15, 0.175 + st * 0.016], [0, 0.27, -0.02 - st * 0.01], downPaint(L.body, feathered), 0.07, 2, 22),
    fluff([0.05, 0.055, 0.055], [0.06, 0.19, 0.0], downPaint(L.body, 0), 0.1, 5, 10),
    fluff([0.05, 0.055, 0.055], [-0.06, 0.19, 0.0], downPaint(L.body, 0), 0.1, 8, 10),
  ];
  if (st >= 1) {
    // premières plumes de queue
    const n = st === 1 ? 2 : 4;
    for (let k = 0; k < n; k++) {
      const sx = (k - (n - 1) / 2) * 0.012;
      const len = 0.04 + st * 0.025;
      bodyParts.push(ribbon([[sx, 0.33, -0.17], [sx * 1.5, 0.33 + len * 0.6, -0.17 - len * 0.6], [sx * 2, 0.33 + len * 0.9, -0.17 - len]], (t) => 0.014 * featherW(t), [1, 0, 0], grad(k % 2 ? L.tail2 : L.tail, L.tail), 5));
    }
  }
  const body = merge(bodyParts);
  body.translate(0, -HEN_PIVOT.body, 0);

  const hr = 0.108 - st * 0.01;
  // le poussin cou nu naît déjà sans duvet au cou : la tête est un peu dégagée, la peau rose se voit
  const bare = !!L.nakedNeck;
  const hy = 0.062 + st * 0.008 + (bare ? 0.05 : 0);
  const hz = 0.03 + st * 0.006;
  const headParts = [fluff([hr, hr * 0.98, hr * 1.02], [0, hy, hz], downPaint(L.hackle, feathered * 0.6), 0.06, 4, 18)];
  if (bare) {
    const pink = L.face ?? mixHex(L.comb, 0xf6a596, 0.62);
    headParts.push(
      paint(
        sculpt(new THREE.CylinderGeometry(0.047, 0.066, 0.15, 16, 5, true), (v) => v.set(v.x, v.y + 0.018, v.z + 0.018 + v.y * 0.1)),
        (p, n, c) => {
          c.setHex(pink);
          mottle(c, p, 0.12, 150);
          occlude(c, n, 0.25);
        },
      ),
    );
  }
  // gros yeux noirs brillants, posés sur la tête (à part pour cligner)
  const eyeParts: THREE.BufferGeometry[] = [];
  const eyeY = hy + 0.018;
  const eyeZ = hz + hr * 0.6;
  for (const sx of [1, -1]) {
    const E: V3 = [sx * hr * 0.66, eyeY, eyeZ];
    eyeParts.push(blob([0.011, 0.0185, 0.0175], E, 0x111114, 10, undefined, [0, -sx * 0.75, 0]));
    eyeParts.push(blob([0.0035, 0.0042, 0.0042], [E[0] + sx * 0.0085, E[1] + 0.007, E[2] + 0.007], 0xffffff, 6));
  }
  const beakCol = L.face ? L.beak : mixHex(0xe8912c, L.beak, 0.3);
  headParts.push(
    paint(
      place(
        sculpt(new THREE.ConeGeometry(1, 1, 10, 3), (v) => {
          const t = v.y + 0.5;
          v.set(v.x * 0.02, v.z * 0.016 - t * t * 0.006, t * (0.042 + st * 0.005));
        }),
        [0, hy - 0.006, hz + hr * 0.92],
        [0.15, 0, 0],
      ),
      (_q, n, c) => {
        c.setHex(beakCol);
        occlude(c, n, 0.25);
      },
    ),
  );
  // bouton de crête rosé
  if (st >= 2) headParts.push(blob([0.007, 0.008, 0.02], [0, hy + hr * 0.98, hz + 0.035], L.face ? L.comb : mixHex(L.comb, 0xf4c2b0, 0.5), 8));
  const head = merge(headParts);

  const wing = (side: 1 | -1) => {
    const parts = [
      fluff([0.034 + st * 0.004, 0.06 + st * 0.006, 0.08 + st * 0.012], [side * 0.012, -0.035, -0.04], downPaint(L.wing, feathered), 0.12, side * 2, 12),
    ];
    // rémiges : les toutes premières vraies plumes, au bout des ailes
    if (st >= 1)
      for (let k = 0; k < 2 + st; k++) {
        const y = -0.05 + k * 0.006;
        parts.push(ribbon([[side * 0.02, y, -0.08], [side * 0.022, y - 0.004, -0.1 - st * 0.012], [side * 0.02, y - 0.006, -0.12 - st * 0.025]], (t) => 0.012 * featherW(t), [side, 0.1, 0], grad(L.primaries, L.primaries), 4));
      }
    return merge(parts);
  };
  return { body, head, wingL: wing(1), wingR: wing(-1), leg: legGeo(L, false, 0, true), eyes: merge(eyeParts), eyeAt: [eyeY, eyeZ] };
}

// ===================================================== POULE LÉGENDAIRE ====
/** Une grande queue en éventail, comme une poule qui fait la roue : plumes larges, émeraude, roses et rouges. */
function legendFan(growth: number): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const g = Math.max(0.15, growth);
  const COLORS: Array<[number, number]> = [
    [0x086e48, 0x12b070],
    [0xe02a7c, 0xff6aa8],
    [0xb00f2e, 0xee2a44],
  ];
  // de l'extérieur vers le centre : celles du milieu passent devant
  for (const k of [-5, 5, -4, 4, -3, 3, -2, 2, -1, 1, 0]) {
    const a = k / 5;
    const b: V3 = [a * 0.05, 0.37 - Math.abs(a) * 0.035, -0.17];
    const at = (x: number, y: number, z: number): V3 => [b[0] + (x - b[0]) * g, b[1] + (y - b[1]) * g, b[2] + (z - b[2]) * g];
    const drop = a * a * 0.17;
    const [c0, c1] = COLORS[Math.abs(k) % 3];
    const pts: V3[] = [b, at(a * 0.11, 0.48 - drop * 0.4, -0.235), at(a * 0.22, 0.585 - drop, -0.285), at(a * 0.3, 0.655 - drop * 1.25, -0.31)];
    parts.push(ribbon(pts, (t) => 0.056 * featherW(t), [1, a * 0.5, a * 0.35], (t, j, c) => {
      c.setHex(c0);
      mixIn(c, c1, ss(0.35, 0.82, t));
      // un liseré d'or au bout de chaque plume
      mixIn(c, 0xf2c23e, ss(0.88, 0.98, t));
      if (j === 0) c.multiplyScalar(1.08);
    }, 12, 0.14));
  }
  return parts;
}

/** Une petite huppe bien fournie derrière la crête (repère du cou), rose et verte. */
function legendCrest(): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  for (let k = -3; k <= 3; k++) {
    const a = k / 3;
    const b: V3 = [a * 0.03, 0.175, 0.025 - Math.abs(a) * 0.012];
    const tip: V3 = [a * 0.105, 0.262 - Math.abs(a) * 0.04, -0.075 + Math.abs(a) * 0.01];
    const mid: V3 = [a * 0.07, 0.25 - Math.abs(a) * 0.02, -0.015];
    parts.push(ribbon([b, mid, tip], (t) => 0.021 * featherW(t), [1, 0, a * 0.3], grad(k % 2 ? 0xe02a7c : 0xc8143c, k % 2 ? 0xff6aa8 : 0x12b070), 7, 0.1));
  }
  return parts;
}

// =========================================================== ASSEMBLAGE ====
const henCache = new Map<string, HenGeo>();

export function henGeometry(breed: BreedId, kind: HenKind = 'hen', stage = ADULT_STAGE, skin = 0): HenGeo {
  const ck = `${breed}:${kind}:${stage}:${skin}`;
  const cached = henCache.get(ck);
  if (cached) return cached;
  if (stage < 3) {
    const g = chickGeometry(breed, stage, skin);
    henCache.set(ck, g);
    return g;
  }
  if (breed === 'oie') {
    const g = gooseGeometry(skinLook(breed, skin), kind === 'rooster', stage);
    henCache.set(ck, g);
    return g;
  }
  const rooster = kind === 'rooster';
  const J = JUVENILE[stage] ?? { down: 0, comb: 1, tail: 1, sickle: 1 };
  const L = juvenileLook(skinLook(breed, skin), breed, J.down);
  // crête : petite et rose pâle chez le jeune, elle rougit en grandissant
  // (le coq noir garde une crête sombre à tout âge)
  const combCol = J.comb < 1 && !L.face ? mixHex(L.comb, 0xf2b8a4, (1 - J.comb) * 0.7) : L.comb;

  const body: THREE.BufferGeometry[] = [];
  if (L.fluffy) body.push(...silkieBody(L, rooster));
  else {
    body.push(bodyShell(L, breed, rooster, J), ...bodyFluffs(L), ...bodyScales(L, breed, rooster, J));
    if (L.rumpless) {
      // Araucana sans croupion : un dos arrondi, sans queue
      body.push(blob([0.066, 0.05, 0.07], [0, 0.322, -0.162], (p, n, c) => {
        c.setHex(L.body);
        mottle(c, p, 0.1, 50);
        occlude(c, n, 0.25);
      }, 14));
    } else if (rooster) body.push(...roosterTail(L, breed, J));
    else body.push(...henTail(L, J));
  }
  if (L.nakedNeck) body.push(...bareChest(L, breed, rooster, J, combCol));
  const legend = skin === LEGEND_SKIN;
  if (legend) body.push(...legendFan(J.tail));
  const bodyGeo = merge(body);
  bodyGeo.translate(0, -HEN_PIVOT.body, 0);
  // une poule bien en chair, large de poitrine
  if (legend) bodyGeo.scale(1.14, 1.1, 1.08);

  const g: HenGeo = {
    body: bodyGeo,
    ...(() => {
      const hg = headGeo(L, breed, rooster, J, stage, combCol);
      return { head: legend && stage >= 5 ? merge([hg.head, ...legendCrest()]) : hg.head, eyes: hg.eyes, eyeAt: L.nakedNeck ? [EYE_AT[0] + BARE_NECK, EYE_AT[1]] : EYE_AT };
    })(),
    wingL: wingGeo(L, 1, !!L.fluffy),
    wingR: wingGeo(L, -1, !!L.fluffy),
    leg: legGeo(L, rooster, stage),
  };
  henCache.set(ck, g);
  return g;
}

// ------------------------------------------------------ Niveaux de détail ----
/**
 * Allège un modèle en regroupant les sommets proches (grille de `cell` mètres). Le plumage garde ses
 * couleurs, moyennées ; les faces opposées d'une plume ne sont pas confondues.
 * `skin` : la peau rouge ne se mélange pas aux plumes voisines (cou nu : la limite reste nette de loin).
 */
function decimate(src: THREE.BufferGeometry, cell: number, keepSides = true, skin = false) {
  const pos = src.attributes.position as THREE.BufferAttribute;
  const nor = src.attributes.normal as THREE.BufferAttribute;
  const col = src.attributes.color as THREE.BufferAttribute;
  const map = new Map<number, number>();
  const px: number[] = [];
  const nx: number[] = [];
  const cx: number[] = [];
  const cnt: number[] = [];
  const remap = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = nor.getX(i);
    const b = nor.getY(i);
    const c = nor.getZ(i);
    const red = skin && col.getX(i) > 0.02 && col.getX(i) > 3.2 * col.getY(i) ? 8 : 0;
    const oct = red + (keepSides ? (a > 0 ? 1 : 0) + (b > 0 ? 2 : 0) + (c > 0 ? 4 : 0) : 0);
    const key = Math.floor(x / cell + 512) + Math.floor(y / cell + 512) * 1024 + Math.floor(z / cell + 512) * 1048576 + oct * 1073741824;
    let k = map.get(key);
    if (k === undefined) {
      k = cnt.length;
      map.set(key, k);
      cnt.push(0);
      px.push(0, 0, 0);
      nx.push(0, 0, 0);
      cx.push(0, 0, 0);
    }
    px[k * 3] += x;
    px[k * 3 + 1] += y;
    px[k * 3 + 2] += z;
    nx[k * 3] += a;
    nx[k * 3 + 1] += b;
    nx[k * 3 + 2] += c;
    cx[k * 3] += col.getX(i);
    cx[k * 3 + 1] += col.getY(i);
    cx[k * 3 + 2] += col.getZ(i);
    cnt[k]++;
    remap[i] = k;
  }
  const n = cnt.length;
  const P = new Float32Array(n * 3);
  const N = new Float32Array(n * 3);
  const C = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    const w = cnt[k];
    P[k * 3] = px[k * 3] / w;
    P[k * 3 + 1] = px[k * 3 + 1] / w;
    P[k * 3 + 2] = px[k * 3 + 2] / w;
    const l = Math.hypot(nx[k * 3], nx[k * 3 + 1], nx[k * 3 + 2]) || 1;
    N[k * 3] = nx[k * 3] / l;
    N[k * 3 + 1] = nx[k * 3 + 1] / l;
    N[k * 3 + 2] = nx[k * 3 + 2] / l;
    C[k * 3] = cx[k * 3] / w;
    C[k * 3 + 1] = cx[k * 3 + 1] / w;
    C[k * 3 + 2] = cx[k * 3 + 2] / w;
  }
  const idx: number[] = [];
  const ind = src.index;
  const m = ind ? ind.count : pos.count;
  for (let i = 0; i < m; i += 3) {
    const a = remap[ind ? ind.getX(i) : i];
    const b = remap[ind ? ind.getX(i + 1) : i + 1];
    const c = remap[ind ? ind.getX(i + 2) : i + 2];
    if (a !== b && b !== c && a !== c) idx.push(a, b, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

/** Taille de la grille de simplification : de quoi garder la silhouette à la distance de jeu. */
const MID_CELL = 0.03;
const FAR_CELL = 0.075;
const midCache = new Map<string, HenGeo>();
const farCache = new Map<string, THREE.BufferGeometry>();

/** Le modèle de tous les jours : mêmes pièces articulées, une fraction des triangles. */
export function henGeometryMid(breed: BreedId, kind: HenKind = 'hen', stage = ADULT_STAGE, skin = 0): HenGeo {
  const ck = `${breed}:${kind}:${stage}:${skin}`;
  let g = midCache.get(ck);
  if (!g) {
    const f = henGeometry(breed, kind, stage, skin);
    const bare = !!BREEDS[breed].look.nakedNeck;
    g = { body: decimate(f.body, MID_CELL, true, bare), head: decimate(f.head, MID_CELL, true, bare), wingL: decimate(f.wingL, MID_CELL), wingR: decimate(f.wingR, MID_CELL), leg: decimate(f.leg, MID_CELL), eyes: decimate(f.eyes, MID_CELL * 0.4), eyeAt: f.eyeAt };
    midCache.set(ck, g);
  }
  return g;
}

/** Le modèle des vues d'ensemble : l'oiseau d'un seul tenant, sans articulations (une seule pièce à dessiner). */
export function henGeometryFar(breed: BreedId, kind: HenKind = 'hen', stage = ADULT_STAGE, skin = 0) {
  const ck = `${breed}:${kind}:${stage}:${skin}`;
  let g = farCache.get(ck);
  if (!g) {
    const f = henGeometry(breed, kind, stage, skin);
    const at = (geo: THREE.BufferGeometry, p: readonly [number, number, number]) => geo.clone().translate(p[0], p[1], p[2]);
    const whole = merge([
      at(f.body, [0, HEN_PIVOT.body, 0]),
      at(f.head, HEN_PIVOT.neck),
      at(f.wingL, HEN_PIVOT.wing),
      at(f.wingR, [-HEN_PIVOT.wing[0], HEN_PIVOT.wing[1], HEN_PIVOT.wing[2]]),
      at(f.leg, HEN_PIVOT.hip),
      at(f.leg, [-HEN_PIVOT.hip[0], HEN_PIVOT.hip[1], HEN_PIVOT.hip[2]]),
    ]);
    g = decimate(whole, FAR_CELL, false);
    whole.dispose();
    farCache.set(ck, g);
  }
  return g;
}

// ---------------------------------------------------------------- Oies ----
/** Yeux de l'oie (repère du cou) : haut sur la tête, au bout du long cou. */
const GOOSE_EYE: [number, number] = [0.282, 0.062];

/**
 * Livrée du jars : capuchon sombre sur la tête et le cou, ailes et rémiges plus marquées, bec et
 * pattes orange vif (m : 0 tout jeune, 1 adulte). L'oie garde un cou clair et uni.
 */
function ganderLook(L: HenLook, m: number): HenLook {
  const c = new THREE.Color(L.body);
  const pale = (c.r + c.g + c.b) / 3 > 0.7;
  const hood = pale ? 0x74838f : 0x2e2a28;
  return {
    ...L,
    hackle: mixHex(L.hackle, hood, m),
    cape: mixHex(L.cape, hood, m),
    wing: pale ? mixHex(L.wing, 0xc7ced4, m) : mixHex(L.wing, 0x4f4a46, m * 0.7),
    primaries: mixHex(L.primaries, pale ? 0x5f6c79 : 0x2a2725, m),
    beak: mixHex(L.beak, 0xf2641e, m * 0.6),
    legs: mixHex(L.legs, 0xf2641e, m * 0.6),
  };
}

/**
 * Oie et jars, dans le même style que les poules et sur les mêmes pivots d'animation : long corps
 * horizontal au ventre bas (fanon des Toulouse), poitrine ronde, queue courte et pointue, long cou
 * en S, tête allongée, bec plat orange à onglet clair, ailes repliées aux plumes bordées de clair,
 * pattes courtes et pieds palmés orange. Le jars se reconnaît au premier coup d'œil : bien plus
 * grand, cou sombre à collier blanc, grosse bosse rouge orangé sur le bec, queue relevée.
 */
function gooseGeometry(L0: HenLook, gander: boolean, stage: number): HenGeo {
  // le jeune jars se distingue peu à peu en grandissant
  const male = gander ? (stage >= ADULT_STAGE ? 1 : Math.max(0, (stage - 2) / 5)) : 0;
  const L = gander ? ganderLook(L0, male) : L0;
  const k = 1 + 0.2 * male;
  // les jeunes (stades 3 à 6) gardent un peu de duvet jaunâtre
  const young = stage < ADULT_STAGE ? (ADULT_STAGE - stage) / 4 : 0;
  const youngTint = (c: THREE.Color) => (young > 0 ? mixIn(c, 0xd9cb63, young * 0.45) : c);
  // corps : un seul volume sculpté, le fanon pend sous le ventre, la croupe remonte vers la queue
  const body = sculpt(new THREE.SphereGeometry(1, 28, 20), (v) => {
    const front = Math.max(0, v.z);
    const back = Math.max(0, -v.z);
    let x = v.x * 0.118 * k;
    let y = v.y * 0.098 * k;
    const z = v.z * 0.225 * k;
    // poitrine bombée, arrière effilé
    x *= 1 - back * back * 0.45;
    y *= 1 - back * back * 0.35;
    // fanon : le ventre pend, surtout vers l'arrière
    if (v.y < 0) y *= 1 + 0.38 * (1 - front) * Math.min(1, -v.y * 1.4);
    // la croupe remonte un peu ; le corps est bas sur pattes
    const lift = back * back * 0.04;
    v.set(x, y + 0.21 + lift, z - 0.03);
  });
  const bodyParts: THREE.BufferGeometry[] = [
    paint(body, (p, n, c) => {
      c.setHex(L.body);
      // poitrine plus claire, dos plus sombre, ventre et dessous blancs
      mixIn(c, L.breast, ss(0.04, 0.16, p.z) * 0.8);
      mixIn(c, L.cape, ss(0.25, 0.3, p.y) * 0.5);
      mixIn(c, L.fluff ?? 0xf2efe9, ss(0.17, 0.12, p.y) * 0.95 + ss(-0.12, -0.22, p.z) * ss(0.22, 0.16, p.y) * 0.8);
      // fines rangées de plumes sur les flancs
      const band = (p.z * 1.0 + p.y * 0.6) * 30;
      const f = band - Math.floor(band);
      if (p.y > 0.15 && p.y < 0.28) c.multiplyScalar(f < 0.22 ? 0.9 : 1);
      youngTint(c);
      mottle(c, p, 0.05, 60);
      occlude(c, n, 0.22);
    }),
    // queue courte et pointue, un peu relevée, dessous blanc
    blob([0.05 * k, 0.022, 0.06], [0, 0.262 * k, -0.25 * k], (p, n, c) => {
      c.setHex(n.y < -0.2 ? L.tail2 : L.body);
      mixIn(c, L.tail, ss(-0.27, -0.3, p.z) * 0.8);
      occlude(c, n, 0.2);
    }, 12, (v) => {
      v.x *= 1 - Math.max(0, -v.z) * 0.7;
    }, [-0.3, 0, 0]),
  ];
  if (male > 0.3) {
    // le jars porte haut une petite queue sombre, retroussée
    bodyParts.push(
      blob([0.03 * k, 0.02, 0.062 * male], [0, 0.262 * k, -0.262 * k], (_p, n, c) => {
        c.setHex(L.primaries);
        mixIn(c, L.fluff ?? 0xf2efe9, ss(-0.5, -0.9, n.y) * 0.7);
        occlude(c, n, 0.2);
      }, 10, undefined, [0.75, 0, 0]),
    );
  }
  const bodyGeo = merge(bodyParts);
  bodyGeo.translate(0, -HEN_PIVOT.body, 0);

  // cou en S (repère du cou) : épais à la base, fin sous la tête
  const neckAt = (t: number): V3 => [0, 0.27 * t, -0.01 + 0.07 * t * t - 0.035 * Math.sin(Math.PI * t)];
  const neck = sculpt(new THREE.CylinderGeometry(1, 1, 1, 14, 18, true), (v) => {
    const t = v.y + 0.5;
    const [cx, cy, cz] = neckAt(t);
    const r = (0.042 - 0.02 * t - 0.006 * Math.sin(Math.PI * t)) * k;
    v.set(cx + v.x * r, cy - 0.02, cz + v.z * r * 1.1);
  });
  const neckC = (p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color) => {
    c.setHex(L.hackle);
    // le bas du cou rejoint la poitrine ; quelques sillons de plumes
    mixIn(c, L.breast, ss(0.06, -0.01, p.y) * 0.6);
    const f = (p.y * 70) % 1;
    c.multiplyScalar(f < 0.2 ? 0.93 : 1);
    // le collier blanc du jars, bien net entre le cou sombre et la poitrine
    if (male > 0) mixIn(c, 0xf8f4ea, ss(0.035, 0.05, p.y) * ss(0.11, 0.095, p.y) * male);
    youngTint(c);
    occlude(c, n, 0.2);
  };
  const head: THREE.BufferGeometry[] = [
    paint(neck, neckC),
    // base du cou fondue dans la poitrine
    blob([0.06 * k, 0.05, 0.055 * k], [0, -0.01, -0.01], neckC, 14),
    // tête allongée
    blob([0.031 * k, 0.03 * k, 0.05], [0, 0.272, 0.046], (p, n, c) => {
      c.setHex(L.hackle);
      mixIn(c, L.cape, ss(0.28, 0.3, p.y) * 0.5);
      youngTint(c);
      occlude(c, n, 0.2);
    }, 16, (v) => {
      // front qui descend en pente douce vers le bec
      if (v.z > 0) v.y -= v.z * 0.18;
    }),
    // bec plat orange, plus large à la base
    blob([0.018 * k, 0.013, 0.048], [0, 0.258, 0.108], (_p, n, c) => {
      c.setHex(L.beak);
      occlude(c, n, 0.15);
    }, 12, (v) => {
      v.x *= 1 - Math.max(0, v.z) * 0.35;
      v.y *= 1 - Math.max(0, v.z) * 0.3;
      if (v.y < 0) v.y *= 0.65;
    }),
    // onglet (bout du bec) et commissure
    blob([0.01, 0.0075, 0.01], [0, 0.259, 0.152], 0xe8dcc0, 8),
    blob([0.019, 0.003, 0.03], [0, 0.252, 0.102], (_p, _n, c) => c.setHex(L.beak).multiplyScalar(0.72), 8),
  ];
  // narines
  for (const sx of [1, -1]) head.push(blob([0.0035, 0.0025, 0.007], [sx * 0.008, 0.265, 0.12], 0x3b2a20, 6));
  // la grosse bosse du jars, à la base du bec
  if (male > 0.2) {
    head.push(blob([0.027 * male, 0.028 * male, 0.029 * male], [0, 0.283 + 0.004 * male, 0.092], (p, n, c) => {
      c.setHex(0xe8491a);
      mixIn(c, 0xff8a3a, ss(0.285, 0.31, p.y) * 0.8);
      occlude(c, n, 0.15);
    }, 12));
  }
  const eyes: THREE.BufferGeometry[] = [];
  for (const sx of [1, -1]) {
    eyes.push(blob([0.008, 0.008, 0.007], [sx * 0.028, GOOSE_EYE[0], GOOSE_EYE[1]], L.iris ?? 0x2c2420, 8));
    eyes.push(blob([0.0028, 0.0028, 0.002], [sx * 0.033, GOOSE_EYE[0] + 0.003, GOOSE_EYE[1] + 0.004], 0xffffff, 6));
  }

  // ailes repliées le long du dos : couvertures bordées de clair, rémiges sombres qui se croisent sur la croupe
  const wing = (side: 1 | -1) => {
    // le pivot d'aile (calé sur la poule) est loin du flanc de l'oie, plus étroite en haut : on ramène
    // l'aile contre le dos, et elle suit l'affinement du corps vers la queue
    const w = sculpt(new THREE.SphereGeometry(1, 20, 12), (v) => {
      const back = Math.max(0, -v.z);
      let x = v.x * 0.022;
      let y = v.y * 0.055 * k;
      const z = v.z * 0.19 * k;
      y *= 1 - back * 0.45;
      x *= 1 - back * 0.3;
      v.set(x - side * (0.03 + back * 0.04), y - 0.055 - back * 0.012, z - 0.12);
    });
    return paint(w, (p, n, c) => {
      c.setHex(L.wing);
      mixIn(c, L.primaries, ss(-0.17, -0.27, p.z) * 0.9);
      // rangées de plumes aux bords clairs (le dessin « écaillé » des oies grises)
      const band = (p.z * 1.1 - p.y * 0.8) * 24;
      const f = band - Math.floor(band);
      if (f < 0.24 && p.z > -0.22) mixIn(c, L.scales ?? L.wing, 0.75);
      youngTint(c);
      mottle(c, p, 0.05, 60);
      occlude(c, n, 0.22);
    });
  };

  // pattes courtes, pieds palmés
  const legParts: THREE.BufferGeometry[] = [];
  const legPaint: Paint = (p, n, c) => {
    c.setHex(L.legs);
    const f = (p.y * 80) % 1;
    c.multiplyScalar(f < 0.2 ? 0.9 : 1);
    occlude(c, n, 0.2);
  };
  legParts.push(blob([0.036, 0.05, 0.04], [0, -0.02, 0.004], (_p, n, c) => {
    c.setHex(L.fluff ?? L.body);
    occlude(c, n, 0.3);
  }, 10));
  legParts.push(
    paint(
      sculpt(new THREE.CylinderGeometry(1, 1, 1, 10, 6, true), (v) => {
        const t = v.y + 0.5;
        const r = 0.02 + t * 0.006;
        v.set(v.x * r, -0.158 + t * 0.12, 0.006 + v.z * r);
      }),
      legPaint,
    ),
  );
  // palmure : trois doigts réunis par une membrane, griffes sombres
  const web = new THREE.Shape();
  web.moveTo(0, -0.012);
  web.lineTo(-0.044, 0.062);
  web.quadraticCurveTo(-0.022, 0.05, 0, 0.074);
  web.quadraticCurveTo(0.022, 0.05, 0.044, 0.062);
  web.lineTo(0, -0.012);
  const foot = new THREE.ExtrudeGeometry(web, { depth: 0.007, bevelEnabled: false, curveSegments: 6 });
  foot.rotateX(Math.PI / 2);
  foot.translate(0, -0.158, 0.004);
  legParts.push(paint(sculpt(foot), (p, n, c) => {
    c.setHex(L.legs);
    // nervures des doigts plus marquées
    const a = Math.atan2(p.x, p.z - 0.0);
    const ridge = Math.min(Math.abs(a), Math.abs(a - 0.6), Math.abs(a + 0.6));
    c.multiplyScalar(ridge < 0.06 ? 0.86 : 1.02);
    occlude(c, n, 0.15);
  }));
  for (const a of [-0.6, 0, 0.6]) legParts.push(blob([0.005, 0.004, 0.008], [Math.sin(a) * 0.072, -0.158, Math.cos(a) * 0.072 + 0.004], 0x4a3a2c, 6));

  // le jars porte la tête plus haut : cou et tête plus grands
  const tall = 1 + 0.14 * male;
  const headGeom = merge(head);
  const eyesGeom = merge(eyes);
  headGeom.scale(tall, tall, tall);
  eyesGeom.scale(tall, tall, tall);
  return {
    body: bodyGeo,
    head: headGeom,
    eyes: eyesGeom,
    eyeAt: [GOOSE_EYE[0] * tall, GOOSE_EYE[1] * tall],
    wingL: merge([wing(1)]),
    wingR: merge([wing(-1)]),
    leg: merge(legParts),
  };
}
