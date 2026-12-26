// La planète vue du ciel, puis de l'espace. Un seul dessin plein écran prend le relais autour de la
// campagne en 3D : champs, bois, villages, routes et rivières du coin, puis la France avec ses côtes et
// ses fleuves, puis la Terre avec ses nuages, son atmosphère, la nuit et les villes allumées, la Lune et
// les étoiles. Tout est calculé à la taille de l'écran : net à toutes les hauteurs.
import * as THREE from 'three';
import { GRID_Z0, GRID_Z1, GRID_W, WORLD } from '../config/balance';
import { NEAR_MAP, nearMap, worldMap } from './earthMap';
import { GROUND_SEASON, SEASON } from './nature';
import { EARTH_AXES, EARTH_FIX, PLANET, stage, type SpaceView } from './space';

/** Bruit qui se répète sans raccord : trois mélanges doux (dont un en crêtes) et un plus fin. */
function noiseTexture(size: number) {
  const data = new Uint8Array(size * size * 4);
  const lattice = (cells: number, seed: number) => {
    const v = new Float32Array(cells * cells);
    for (let i = 0; i < v.length; i++) {
      const x = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453;
      v[i] = x - Math.floor(x);
    }
    return v;
  };
  const mix: Array<{ from: number; octaves: number; seed: number; ridge?: boolean }> = [
    { from: 8, octaves: 4, seed: 1 },
    { from: 8, octaves: 4, seed: 7 },
    { from: 8, octaves: 4, seed: 13, ridge: true },
    { from: 32, octaves: 2, seed: 21 },
  ];
  mix.forEach(({ from, octaves, seed, ridge }, ch) => {
    const out = new Float32Array(size * size);
    for (let o = 0; o < octaves; o++) {
      const cells = from << o;
      const amp = 0.52 ** o;
      const v = lattice(cells, seed + o);
      const k = cells / size;
      for (let y = 0; y < size; y++) {
        const fy = y * k;
        const y0 = Math.floor(fy);
        const ty = (fy - y0) * (fy - y0) * (3 - 2 * (fy - y0));
        const r0 = y0 * cells;
        const r1 = ((y0 + 1) % cells) * cells;
        for (let x = 0; x < size; x++) {
          const fx = x * k;
          const x0 = Math.floor(fx);
          const tx = (fx - x0) * (fx - x0) * (3 - 2 * (fx - x0));
          const x1 = (x0 + 1) % cells;
          const a = v[r0 + x0] + (v[r0 + x1] - v[r0 + x0]) * tx;
          const b = v[r1 + x0] + (v[r1 + x1] - v[r1 + x0]) * tx;
          const n = a + (b - a) * ty;
          out[y * size + x] += (ridge ? 1 - Math.abs(n * 2 - 1) : n) * amp;
        }
      }
    }
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < out.length; i++) {
      if (out[i] < lo) lo = out[i];
      if (out[i] > hi) hi = out[i];
    }
    for (let i = 0; i < out.length; i++) data[i * 4 + ch] = ((out[i] - lo) / (hi - lo)) * 255;
  });
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Côté d'une maille du réseau de routes, et nombre de mailles avant qu'il ne se répète. */
const MESH = 560;
const MESHES = 14;
/** Coin du réseau : la ferme tombe au milieu de la première maille. */
const ROADS = new THREE.Vector3(40 - MESH / 2, -MESH / 2, MESH * MESHES);

/**
 * Le réseau des routes et des villages autour de la ferme : une toile lâche de bourgs reliés entre eux, où
 * la route du jeu tient sa place. Deux cartes : la première dit en chaque point la distance à la route la
 * plus proche et le pas qui y mène (c'est lui qui garde la route nette entre deux points de la carte), la
 * seconde, bien plus petite, le chemin jusqu'au village le plus proche et sa taille.
 */
function* roadMap(size: number): Generator<void, { roads: THREE.DataTexture; towns: THREE.DataTexture }> {
  const rnd = (i: number, k: number, n: number) => {
    const x = Math.sin(i * 127.1 + k * 311.7 + n * 74.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const wrap = (i: number) => ((i % MESHES) + MESHES) % MESHES;
  type Town = { x: number; z: number; r: number };
  // (à la place de la ferme, pas de village : la route du jeu y passe déjà, d'un bout à l'autre)
  const WEST: Town = { x: -182, z: WORLD.ROAD_Z, r: 0 };
  const EAST: Town = { x: 262, z: WORLD.ROAD_Z, r: 0 };
  const town = (i: number, k: number): Town => {
    const a = wrap(i);
    const b = wrap(k);
    const ox = (i - a) * MESH;
    const oz = (k - b) * MESH;
    if (!a && !b) return { x: WEST.x + ox, z: WEST.z + oz, r: 0 };
    return { x: a * MESH + 40 + (rnd(a, b, 1) - 0.5) * 250 + ox, z: b * MESH + (rnd(a, b, 2) - 0.5) * 250 + oz, r: 46 + 70 * rnd(a, b, 3) };
  };
  const small = MESHES * 16;
  const data = new Uint16Array(size * size * 4);
  const spots = new Uint16Array(small * small * 4);
  const half = THREE.DataUtils.toHalfFloat;
  const span = MESH * MESHES;
  let lastI = NaN;
  let lastK = NaN;
  let roads: number[] = [];
  let towns: Town[] = [];
  const visit = (px: number, pz: number) => {
    const i0 = Math.round((px - 40) / MESH);
    const k0 = Math.round(pz / MESH);
    if (i0 !== lastI || k0 !== lastK) {
      lastI = i0;
      lastK = k0;
      roads = [];
      towns = [];
      for (let i = i0 - 1; i <= i0 + 1; i++)
        for (let k = k0 - 1; k <= k0 + 1; k++) {
          const c = town(i, k);
          const home = !wrap(i) && !wrap(k);
          const from = home ? { x: c.x + EAST.x - WEST.x, z: c.z } : c;
          if (home) roads.push(c.x, c.z, from.x, from.z);
          else towns.push(c);
          const e = town(i + 1, k);
          const s = town(i, k + 1);
          roads.push(from.x, from.z, e.x, e.z);
          if (home || rnd(wrap(i), wrap(k), 4) < 0.72) roads.push(c.x, c.z, s.x, s.z);
        }
    }
  };
  for (let y = 0; y < small; y++)
    for (let x = 0; x < small; x++) {
      const px = ROADS.x + ((x + 0.5) / small) * span;
      const pz = ROADS.y + ((y + 0.5) / small) * span;
      visit(px, pz);
      let near = towns[0];
      let dn = 1e12;
      for (const c of towns) {
        const e = (c.x - px) ** 2 + (c.z - pz) ** 2;
        if (e < dn) {
          dn = e;
          near = c;
        }
      }
      const o = (y * small + x) * 4;
      spots[o] = half(near.x - px);
      spots[o + 1] = half(near.z - pz);
      spots[o + 2] = half(near.r);
    }
  yield;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const px = ROADS.x + ((x + 0.5) / size) * span;
      const pz = ROADS.y + ((y + 0.5) / size) * span;
      visit(px, pz);
      let d = 1e9;
      let sx = 0;
      let sz = 0;
      for (let j = 0; j < roads.length; j += 4) {
        const ax = roads[j];
        const az = roads[j + 1];
        const bx = roads[j + 2] - ax;
        const bz = roads[j + 3] - az;
        const t = Math.max(0, Math.min(1, ((px - ax) * bx + (pz - az) * bz) / (bx * bx + bz * bz)));
        const ex = px - ax - bx * t;
        const ez = pz - az - bz * t;
        const e = ex * ex + ez * ez;
        if (e < d) {
          d = e;
          sx = ex;
          sz = ez;
        }
      }
      const o = (y * size + x) * 4;
      data[o] = half(Math.sqrt(d));
      data[o + 1] = half(sx);
      data[o + 2] = half(sz);
    }
    if (y % 24 === 23) yield;
  }
  const map = (d: Uint16Array, n: number) => {
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  return { roads: map(data, size), towns: map(spots, small) };
}

const FRAG = /* glsl */ `
varying vec2 vP;
uniform sampler2D uWorld, uNear, uNoise, uRoads, uTowns;
uniform vec3 uRoadBox;
uniform vec4 uNearBox;
uniform vec3 uN, uAt, uRight, uUp, uDir, uPole, uNoon, uEast, uSun;
uniform vec2 uHalf, uShift, uAnchor, uDrift;
uniform float uR, uPx, uView, uLon0, uLand;
uniform mat3 uFix;
uniform vec3 uFlat, uTint, uCrop[6];
uniform float uFar, uHole, uClouds, uClear, uTime, uAmt, uSnow, uMelt;
uniform vec4 uRect;
uniform vec3 uMoon;

const float PI = 3.14159265;
vec3 rgb(float r, float g, float b) { vec3 c = vec3(r, g, b) / 255.0; return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); }
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec3 gN;
vec4 tri(vec3 q) {
  vec3 a = pow(abs(gN), vec3(5.0));
  a /= a.x + a.y + a.z;
  return texture2D(uNoise, q.yz) * a.x + texture2D(uNoise, q.zx + 0.37) * a.y + texture2D(uNoise, q.xy + 0.71) * a.z;
}
float seg(vec2 p, vec2 a, vec2 b) { vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0.0, 1.0)); }

/** Hauteur du relief (0 à 1 et un peu plus) : la chaîne, creusée de vallées. */
float peak(vec3 q, float hill) { return hill * (0.3 + 0.7 * tri(q * 11.0).b + 0.3 * tri(q * 23.0 + 0.2).b * (1.0 - smoothstep(5.0, 14.0, uPx))); }

// ------------------------------------------------------------ Les couleurs ----
vec3 seasoned(vec3 c) { return mix(c, uTint * (c.g / 0.42), uAmt); }
vec3 crop(float h) {
  if (h < 0.28) return uCrop[0];
  if (h < 0.38) return uCrop[1];
  if (h < 0.47) return uCrop[2];
  if (h < 0.66) return uCrop[3];
  if (h < 0.86) return uCrop[4];
  return uCrop[5];
}

float gWood = 0.0;

/** Un village : ses toits dans leurs jardins, serrés autour de la place. */
vec4 village(vec2 p, float r) {
  float d = length(p);
  if (d > r) return vec4(0.0);
  vec2 g = p / 9.0;
  vec2 id = floor(g) + floor(r * 7.0);
  vec2 j = h22(id);
  float there = step(h21(id * 1.7 + 5.0), 1.15 - 0.85 * d / r);
  vec2 f = (fract(g) - 0.5 - (j - 0.5) * 0.3) * 9.0;
  if (j.x > 0.5) f = f.yx;
  vec2 half2 = vec2(2.5 + j.y * 0.9, 1.65 + j.x * 0.4);
  float m = there * (1.0 - smoothstep(-0.5, 0.5, max(abs(f.x) - half2.x, abs(f.y) - half2.y) / max(uPx, 0.12)));
  vec3 roof = mix(rgb(182.0, 90.0, 66.0), rgb(150.0, 98.0, 74.0), step(0.55, j.y));
  roof = mix(roof, rgb(120.0, 126.0, 138.0), step(0.86, j.x));
  roof *= f.y > 0.0 ? 1.06 : 0.86;
  float shade = there * (1.0 - smoothstep(-0.6, 1.2, max(abs(f.x + 0.8) - half2.x, abs(f.y - 0.8) - half2.y)));
  // de loin, les maisons se fondent en une tache claire
  float fade = smoothstep(1.1, 3.0, uPx);
  vec3 col = mix(roof, rgb(203.0, 178.0, 150.0), fade);
  float a = mix(max(m, shade * 0.35), (1.0 - smoothstep(0.3, 1.0, d / r)) * 0.75, fade);
  return vec4(mix(col * 0.35, col, max(m, fade)), a);
}

/** Le pays autour de la ferme : bois, champs, villages, routes et rivière, du plus fin au plus large. */
vec3 land(vec2 w, vec3 green, float woods, float out0) {
  vec4 wob = texture2D(uNoise, w / 1300.0);
  float away = smoothstep(0.0, 700.0, out0);
  vec2 ww = w + (wob.rg - 0.5) * 46.0 * away;
  vec3 col = green;

  // les bois : un grain de cimes vu de près
  float nf = wob.g * 0.42 + texture2D(uNoise, w / 5200.0 + 0.3).r * 0.58;
  float wood = smoothstep(0.545, 0.565, nf + woods + (texture2D(uNoise, w / 210.0).a - 0.5) * 0.035);
  vec3 leaf = seasoned(rgb(96.0, 142.0, 70.0));

  // les champs : une mosaïque aux mesures de celle de la campagne en 3D
  float fine = 1.0 - smoothstep(1.5, 4.6, uPx);
  if (fine > 0.0) {
    vec2 g = (ww - uRect.xy) / vec2(19.0, 15.0);
    vec2 id = floor(g);
    vec2 f = fract(g) * vec2(19.0, 15.0);
    float e = min(min(f.x, 19.0 - f.x), min(f.y, 15.0 - f.y));
    float h = h21(id + 3.1);
    float aa = max(uPx, 0.15);
    float k = h < 0.6 ? smoothstep(0.75 - aa, 0.75 + aa, e) : 0.0;
    vec3 c = crop(h / 0.6);
    // les rangs, tant qu'ils se voient
    c *= 1.0 + 0.07 * sin((h21(id + 9.0) < 0.5 ? f.x : f.y) * 5.2) * (1.0 - smoothstep(0.18, 0.5, uPx));
    vec3 field = mix(green * (0.95 + 0.1 * h21(id + 5.0)), c, k * 0.94);
    // une haie sur un côté
    float hedge = step(h21(id + 17.0), 0.42) * (1.0 - smoothstep(0.55, 0.55 + aa, abs(f.y - 14.6 + sin(f.x * 2.1) * 0.12)));
    field = mix(field, leaf * 0.86, hedge);
    col = mix(col, field, fine);
  }
  // plus haut, les champs se lisent par paquets, puis par terroirs
  float mid = smoothstep(1.3, 4.0, uPx) * (1.0 - smoothstep(16.0, 60.0, uPx));
  if (mid > 0.0) {
    vec2 g = ww / vec2(118.0, 92.0);
    g.x += h11(floor(g.y)) * 0.8;
    vec2 id = floor(g);
    vec2 f = abs(fract(g) - 0.5);
    float h = h21(id + 31.0);
    vec3 c = h < 0.45 ? mix(green, crop(h / 0.45), 0.6) : green * (0.86 + 0.28 * h21(id + 2.0));
    c = mix(c, leaf, 0.35 * smoothstep(0.462, 0.485, max(f.x, f.y)));
    col = mix(col, c, mid * 0.8);
  }
  float wide = smoothstep(9.0, 30.0, uPx) * (1.0 - smoothstep(70.0, 200.0, uPx));
  if (wide > 0.0) {
    vec2 g = (w + (wob.rg - 0.5) * 500.0) / vec2(720.0, 560.0);
    g.x += h11(floor(g.y) + 4.0) * 0.8;
    float h = h21(floor(g) + 57.0);
    vec3 c = h < 0.3 ? mix(green, uCrop[0], 0.32) : green * (0.86 + 0.24 * h);
    col = mix(col, c, wide * 0.7);
  }

  // les cimes
  float crowns = 1.0 - smoothstep(0.7, 2.6, uPx);
  if (wood > 0.0) {
    vec3 t = leaf;
    if (crowns > 0.0) {
      vec2 g = w / 4.6;
      vec2 id = floor(g);
      vec2 j = h22(id);
      vec2 f = fract(g) - 0.5 - (j - 0.5) * 0.34;
      float d = length(f);
      float lit = 0.5 - dot(f, vec2(0.55, 0.55)) * 1.1;
      vec3 crown = leaf * (0.72 + 0.62 * lit) * (0.88 + 0.26 * j.x);
      t = mix(leaf, mix(leaf * 0.52, crown, 1.0 - smoothstep(0.4, 0.5, d)), crowns);
    }
    col = mix(col, t, wood);
    gWood = wood;
  }

  // villages et routes : la toile préparée à l'avance (voir roadMap)
  float near = 1.0 - smoothstep(5.0, 13.0, uPx);
  if (near > 0.0) {
    vec2 q = w + (wob.gr - 0.5) * 170.0 * away;
    vec2 tile = (q - uRoadBox.xy) / uRoadBox.z;
    vec3 step0 = texture2D(uRoads, tile).rgb;
    vec3 town = texture2D(uTowns, tile).rgb;
    float road = step0.r > 16.0 ? step0.r : length(step0.gb);
    vec4 houses = village(town.xy, town.z);
    float width = max(1.7, uPx * 0.75);
    float line = 1.0 - smoothstep(width - uPx * 0.6, width + uPx * 0.6, road);
    vec3 way = mix(rgb(176.0, 168.0, 160.0), rgb(214.0, 200.0, 170.0), smoothstep(0.0, 420.0, out0));
    col = mix(col, way, line * near * 0.94);
    col = mix(col, houses.rgb, houses.a * near);

    // la rivière de la ferme continue sa route, du nord au sud
    float rz = w.y;
    float bend = smoothstep(150.0, 900.0, abs(rz));
    float rx = -41.0 + 5.5 * sin(rz * 0.031 + 0.6) + 2.4 * sin(rz * 0.083 + 2.1) + bend * (95.0 * sin(rz * 0.0041 + 1.0) - 150.0 * sin(rz * 0.0013));
    float rw = max(1.3 + bend * 2.4, uPx * 0.8);
    float rd = abs(w.x - rx) * 0.93;
    col = mix(col, rgb(196.0, 186.0, 140.0), (1.0 - smoothstep(rw + 0.7, rw + 1.5 + uPx, rd)) * near * 0.8);
    col = mix(col, mix(rgb(99.0, 175.0, 210.0), rgb(189.0, 219.0, 240.0), uMelt), (1.0 - smoothstep(rw - uPx * 0.5, rw + uPx * 0.5, rd)) * near);
  }
  return col;
}

// -------------------------------------------------------------- Les nuages ----
float puffs(vec2 w, vec3 n) {
  float global = smoothstep(9000.0, 30000.0, uView);
  float a = 0.0;
  if (global < 1.0) {
    vec2 q = w + uDrift + vec2(uTime * 7.0, uTime * 2.4);
    a += (1.0 - global) * (texture2D(uNoise, q / 5200.0).r * 0.62 + texture2D(uNoise, q / 1500.0 + 0.2).g * 0.38);
  }
  if (global > 0.0) {
    vec3 q = uFix * n + vec3(uTime * 0.0011, 0.0, uTime * 0.0006);
    vec4 big = tri(q * 0.42);
    a += global * (tri(q * vec3(0.5, 0.5, 0.5) + (big.rgb - 0.5) * 0.2).g * 0.66 + tri(q * 2.1 + big.r * 0.12).r * 0.34);
  }
  // une éclaircie au-dessus de la ferme
  float r = length(w - uAnchor) / (0.2 * uView);
  return a - 0.3 * exp(-r * r) * (1.0 - smoothstep(20000.0, 90000.0, uView) * 0.75);
}

void main() {
  vec2 p = vP * uHalf + uShift;
  vec3 O = uRight * p.x + uUp * p.y;
  vec3 away = uN * uR + O;
  away -= uDir * dot(away, uDir);
  float dist = length(away);
  float edge = 1.0 - smoothstep(uR - uPx, uR + uPx * 0.5, dist);
  float b = uR * dot(uN, uDir);
  float c = dot(O, O) + 2.0 * uR * dot(uN, O);
  float s = -c / (b + sqrt(max(b * b - c, 0.0)));
  vec3 X = O + uDir * s;
  vec3 F = X + uAt;
  vec3 n = normalize(uN + X / uR);
  // (les dessins tiennent au globe, pas à la ferme : ils ne bougent pas quand on la pose ailleurs)
  vec3 e = uFix * n;
  gN = e;
  vec2 w = F.xz + uAnchor;

  // le trou par lequel on voit la vraie campagne, aux bords irréguliers
  float in0 = min(min(w.x - uRect.x, uRect.z - w.x), min(w.y - uRect.y, uRect.w - w.y));
  float hole = 0.0;
  if (uHole > 0.0) {
    hole = uHole * smoothstep(0.0, 34.0, in0 - 6.0 - 26.0 * texture2D(uNoise, w / 260.0).r);
    if (hole > 0.995 && uClouds <= 0.0) discard;
  }

  vec3 surf = vec3(0.0);
  float sun = dot(n, uSun);
  float day = smoothstep(-0.12, 0.2, sun);
  if (edge > 0.0) {
    float lat = asin(clamp(dot(n, uPole), -1.0, 1.0)) * 180.0 / PI;
    float lon = uLon0 + atan(dot(n, uEast), dot(n, uNoon)) * 180.0 / PI;
    lon = lon > 180.0 ? lon - 360.0 : lon < -180.0 ? lon + 360.0 : lon;
    vec4 t1 = tri(e * 1.3);
    vec4 t2 = tri(e * 7.0);
    // les côtes prennent leurs dentelures
    vec2 inBox = min(vec2(lon, lat) - uNearBox.xy, uNearBox.zw - vec2(lon, lat));
    float eu = smoothstep(0.4, 2.6, min(inBox.x, inBox.y));
    vec4 t3 = tri(e * 31.0);
    vec2 jag = (t2.rg - 0.5) * mix(1.5, 0.34, eu) + (t3.rg - 0.5) * mix(0.5, 0.2, eu);
    vec2 ll = vec2(lon + jag.x / max(0.3, cos(lat * PI / 180.0)), lat + jag.y);
    vec4 m = texture2D(uWorld, vec2((ll.x + 180.0) / 360.0, (ll.y + 90.0) / 180.0));
    float river = 0.0;
    if (eu > 0.0) {
      vec4 q = texture2D(uNear, (ll - uNearBox.xy) / (uNearBox.zw - uNearBox.xy));
      river = q.b * eu * step(0.5, q.r);
      m = vec4(mix(m.rg, q.rg, eu), q.r > 0.5 ? m.b * step(0.5, m.r) : mix(m.b, q.b, eu), mix(m.a, q.a, eu));
    }
    // autour de la ferme, c'est toujours la campagne : ni mer (au bord d'une côte), ni montagne, ni désert
    float reach = length(max(abs(w - 0.5 * (uRect.xy + uRect.zw)) - 0.5 * (uRect.zw - uRect.xy), 0.0));
    float here = uLand * step(0.3, n.y);
    float own = here * (1.0 - smoothstep(90.0, 620.0, reach));
    float shore = min(reach + (t2.r - 0.5) * 520.0 + (t2.b - 0.5) * 200.0 + (t3.g - 0.5) * 260.0 - 210.0, reach - 60.0);
    m.r = max(m.r, here * (1.0 - smoothstep(-90.0, 90.0, shore)));
    m.g *= 1.0 - own;
    float k = max(fwidth(m.r) * 0.75, 0.03);
    float ground = smoothstep(0.5 - k, 0.5 + k, m.r);
    float alat = abs(lat);

    // ---- la mer : profonde au large, turquoise sur les hauts-fonds
    float shelf = max(smoothstep(0.02, 0.5, m.b), here * (1.0 - smoothstep(0.0, 620.0, shore)) * 0.9) * (1.0 - ground);
    vec3 sea = mix(rgb(38.0, 104.0, 172.0), rgb(58.0, 134.0, 196.0), t1.r * 0.9 + t2.a * 0.2);
    sea = mix(sea, rgb(108.0, 190.0, 214.0), smoothstep(0.1, 0.85, shelf + (t2.g - 0.5) * 0.3));
    sea = mix(sea, rgb(172.0, 224.0, 222.0), smoothstep(0.34, 0.5, m.r));
    float ice = smoothstep(77.0, 81.0, lat + (t2.r - 0.5) * 9.0) + smoothstep(67.0, 70.0, -lat + (t2.g - 0.5) * 9.0);
    sea = mix(sea, rgb(232.0, 242.0, 248.0), clamp(ice, 0.0, 1.0));

    // ---- la terre
    vec3 col = vec3(0.0);
    if (ground > 0.0) {
      float na = texture2D(uNoise, w / 180.0).r;
      float nb = texture2D(uNoise, w / 1900.0 + 0.4).g;
      float big = mix(nb, t2.g, smoothstep(6000.0, 40000.0, uView));
      vec3 green = mix(rgb(147.0, 191.0, 95.0), rgb(130.0, 176.0, 83.0), clamp(mix(na, big, 0.5) * 1.3 - 0.1, 0.0, 1.0));
      green = mix(green, rgb(169.0, 199.0, 108.0), max(0.0, big - 0.5) * 0.9);
      green = seasoned(green);
      float out0 = max(0.0, -in0);
      float detail = 1.0 - smoothstep(120.0, 260.0, uPx);
      float hill = m.g;
      col = green;
      float homeland = detail * smoothstep(0.3, 0.62, n.y);
      if (homeland > 0.0) col = mix(col, land(w, green, hill * 0.22 - m.b * 0.06, out0), homeland);
      // forêts à l'échelle du pays
      vec3 leaf = seasoned(rgb(92.0, 140.0, 72.0));
      col = mix(col, leaf, smoothstep(0.5, 0.64, t2.r * 0.6 + big * 0.4 + hill * 0.25) * smoothstep(40.0, 140.0, uPx) * 0.75);

      // les climats du globe (ils s'installent en s'éloignant de la ferme)
      vec3 mild = col;
      float wob = (t1.g - 0.5) * 16.0 + (t2.g - 0.5) * 8.0;
      float a = alat + wob;
      float jungle = (1.0 - smoothstep(9.0, 17.0, a)) * (1.0 - 0.8 * m.b);
      col = mix(col, mix(rgb(76.0, 146.0, 74.0), rgb(104.0, 170.0, 82.0), t2.r), jungle);
      float savanna = smoothstep(8.0, 14.0, a) * (1.0 - smoothstep(22.0, 32.0, a));
      col = mix(col, mix(rgb(190.0, 190.0, 98.0), rgb(152.0, 178.0, 86.0), t2.g), savanna * 0.8);
      float taiga = smoothstep(51.0, 58.0, a) * (1.0 - 0.75 * eu);
      col = mix(col, mix(rgb(84.0, 134.0, 82.0), rgb(110.0, 156.0, 92.0), t2.r), taiga * 0.85);
      col = mix(col, rgb(176.0, 186.0, 140.0), smoothstep(65.0, 71.0, a) * 0.85);
      float dry = smoothstep(0.24, 0.62, m.b + (t2.r - 0.5) * 0.34);
      vec3 sand = mix(rgb(236.0, 210.0, 152.0), rgb(222.0, 184.0, 124.0), smoothstep(0.35, 0.75, t2.g * 0.7 + t1.b * 0.3));
      col = mix(col, sand, dry * (1.0 - taiga * 0.5));

      col = mix(col, mild, own);

      // le relief : crêtes éclairées du nord-ouest, neiges au sommet
      if (hill > 0.01) {
        float height = peak(e, hill);
        float high = smoothstep(5.0, 16.0, uPx);
        // (la pente se lit entre deux points voisins, dans le sens de la lumière)
        float step1 = max(uPx * 1.6, 60.0) / uR;
        float slope = height - peak(uFix * normalize(n + (uUp - uRight) * 0.7 * step1), hill);
        float rocky = smoothstep(0.34, 0.8, height);
        col = mix(col, leaf * 0.94, smoothstep(0.1, 0.3, height) * 0.5 * (1.0 - dry));
        col = mix(col, mix(rgb(158.0, 152.0, 122.0), rgb(178.0, 164.0, 144.0), t2.g), rocky * 0.9);
        float line = height + 0.004 * max(0.0, alat - 34.0) + uMelt * 0.14 * step(0.0, lat);
        col = mix(col, rgb(244.0, 248.0, 252.0), smoothstep(0.72, 0.98, line) * 0.95);
        col *= 1.0 + clamp(slope * (0.9 + 60.0 / uPx), -0.3, 0.26) * high;
      }
      // les fleuves
      if (river > 0.0) {
        float rk = smoothstep(0.24, 0.52, river) * smoothstep(5.0, 12.0, uPx) * (1.0 - smoothstep(70.0, 150.0, uPx) * 0.6);
        col = mix(col, rgb(92.0, 168.0, 208.0), rk);
      }
      // les grandes villes
      col = mix(col, rgb(206.0, 190.0, 172.0), smoothstep(0.42, 0.8, m.a + (t2.a - 0.5) * 0.25) * eu * smoothstep(5.0, 14.0, uPx) * 0.7);
      // neige de l'hiver au nord, glaces du Groenland et de l'Antarctique
      float afar = smoothstep(5000.0, 16000.0, uView);
      float cold = uSnow * mix(1.0 - 0.5 * gWood * homeland, 1.5 * smoothstep(45.0, 58.0, lat + wob * 0.6), afar);
      col = mix(col, rgb(240.0, 244.0, 250.0), min(cold, 0.94));
      vec2 gr = (vec2(lon, lat) - vec2(-41.0, 73.5)) / vec2(19.0, 12.5);
      float cap = max(smoothstep(62.0, 66.0, -lat), 1.0 - smoothstep(0.62, 0.95, length(gr) + (t2.r - 0.5) * 0.2));
      cap = max(cap, smoothstep(76.0, 80.0, lat + (t2.g - 0.5) * 6.0));
      col = mix(col, mix(rgb(246.0, 250.0, 253.0), rgb(218.0, 233.0, 244.0), t2.r), cap);
      // un liseré de plage
      col = mix(col, rgb(236.0, 220.0, 176.0), (1.0 - smoothstep(0.5, 0.66, m.r)) * 0.7 * (1.0 - cap));
    }
    surf = mix(sea, col, ground);

    // ---- les nuages et leur ombre
    vec3 light = mix(vec3(0.085, 0.12, 0.25), vec3(1.0, 0.985, 0.94) * (0.66 + 0.42 * max(sun, 0.0)), day);
    light = mix(light, light * vec3(1.16, 0.86, 0.66), day * (1.0 - smoothstep(0.02, 0.3, sun)) * 0.7);
    light = mix(uFlat, light, uFar);
    if (uClouds > 0.0) {
      vec2 off = vec2(-0.022, 0.03) * min(uView, 26000.0);
      vec3 offN = vec3(off.x, 0.0, off.y) / uR;
      float d = puffs(w, n);
      // (en montant, ils grossissent au lieu d'apparaître comme un voile)
      float base = 0.555 + 0.2 * (1.0 - uClouds) + uClear;
      float cover = smoothstep(base, base + 0.115, d);
      float shadow = smoothstep(base, base + 0.14, puffs(w - off, normalize(n - offN)));
      surf *= 1.0 - 0.26 * shadow * (1.0 - cover);
      float top = clamp((d - puffs(w - off * 0.4, normalize(n - offN * 0.4))) * 5.0, -0.5, 0.5);
      surf *= light;
      vec3 white = vec3(1.0) * (0.96 + 0.12 * smoothstep(0.6, 0.85, d) + 0.24 * top);
      white = mix(white, white * vec3(0.86, 0.92, 1.0), 0.5 - top);
      surf = mix(surf, white * mix(vec3(0.16, 0.2, 0.34), light * 1.02, max(day, 1.0 - uFar)), cover * 0.93);
      hole *= 1.0 - cover * 0.93;
      // la nuit, les villes brillent entre les nuages
      float lit = ground * (1.0 - day) * uFar * (1.0 - cover * 0.85);
      if (lit > 0.0) {
        float spark = smoothstep(0.5, 0.95, tri(e * 21.0).a * 0.6 + tri(e * 56.0).a * 0.55);
        surf += vec3(1.0, 0.68, 0.27) * lit * (pow(m.a, 1.25) * (0.35 + 1.5 * spark) * 1.5 + 0.12 * spark * smoothstep(0.04, 0.3, m.a));
      }
    } else surf *= light;

    // ---- l'air : un voile bleu, plus dense vers le bord du globe
    float rim = pow(1.0 - clamp(dot(n, uDir), 0.0, 1.0), 2.6);
    surf = mix(surf, vec3(0.36, 0.62, 1.0) * (0.1 + 0.95 * day), clamp(rim * 0.95, 0.0, 0.85) * uFar);
    surf = mix(surf, vec3(0.55, 0.75, 0.95) * light, 0.1 * uClouds * (1.0 - uFar));
  }

  vec3 col = surf;
  if (edge < 1.0) {
    // ---- l'espace : étoiles, Lune, et le halo de l'atmosphère
    vec2 q = p / uView;
    vec3 sky = mix(vec3(0.0035, 0.0065, 0.022), vec3(0.010, 0.016, 0.05), 0.5 + 0.5 * q.y);
    vec2 turn = vec2(atan(uN.x, uN.z) * 0.35, asin(clamp(dot(uN, uPole), -1.0, 1.0)) * 0.35);
    vec2 field = q + turn;
    float milky = texture2D(uNoise, field * 0.24).r * texture2D(uNoise, field * 0.6 + 0.3).g;
    sky += vec3(0.02, 0.024, 0.06) * smoothstep(0.24, 0.5, milky);
    for (int i = 0; i < 2; i++) {
      float g = i == 0 ? 17.0 : 41.0;
      vec2 u = field * g;
      vec2 id = floor(u);
      vec2 j = h22(id + float(i) * 37.0);
      float mag = h21(id + 11.0 + float(i));
      float r = length(fract(u) - 0.2 - j * 0.6) * uView / g / uPx;
      float size = i == 0 ? 1.0 + 1.1 * step(0.86, mag) : 0.75;
      float glow = 0.75 + 0.25 * sin(uTime * (0.6 + mag * 1.6) + mag * 40.0);
      sky += mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.9, 0.74), j.x) * exp(-r * r / (size * size)) * step(0.52, mag) * glow * (i == 0 ? 1.0 : 0.5);
    }
    vec2 mo = (p - uMoon.xy) / uMoon.z;
    float md = length(mo);
    float mk = 1.0 - smoothstep(1.0 - 1.5 * uPx / uMoon.z, 1.0 + 0.5 * uPx / uMoon.z, md);
    if (mk > 0.0) {
      vec3 mn = uRight * mo.x + uUp * mo.y + uDir * sqrt(max(0.0, 1.0 - md * md));
      vec4 spots = texture2D(uNoise, mo * 0.13 + 0.2);
      vec3 rock = mix(rgb(214.0, 212.0, 206.0), rgb(158.0, 160.0, 168.0), smoothstep(0.5, 0.72, spots.r));
      vec2 cr = mo * 3.4;
      vec2 cid = floor(cr);
      vec2 cj = h22(cid + 5.0);
      float cd = length(fract(cr) - 0.3 - cj * 0.4) / (0.12 + 0.2 * cj.y);
      rock *= 1.0 - 0.16 * (1.0 - smoothstep(0.75, 0.95, cd)) + 0.1 * smoothstep(0.85, 1.0, cd) * (1.0 - smoothstep(1.0, 1.25, cd));
      sky = mix(sky, rock * (0.05 + 1.0 * smoothstep(-0.05, 0.6, dot(mn, uSun))), mk);
    }
    float h = (dist - uR) / uR;
    vec3 rimN = away / max(dist, 1.0);
    float litRim = smoothstep(-0.45, 0.45, dot(rimN, uSun));
    float halo = exp(-max(h, 0.0) * 26.0) * 0.8 + exp(-max(h, 0.0) * 7.0) * 0.16;
    sky += vec3(0.24, 0.52, 1.0) * halo * (0.1 + 0.9 * litRim);
    col = mix(sky, surf, edge);
  }
  // (un grain invisible casse les paliers dans les dégradés sombres)
  col += (h21(gl_FragCoord.xy) - 0.5) * 0.0016;
  gl_FragColor = vec4(max(col, 0.0), 1.0 - hole);
  #include <colorspace_fragment>
}
`;

const VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Les cultures vues du ciel, à chaque saison (printemps, été, automne, hiver). */
const CROPS = [
  [0x7fae4a, 0xe3c566, 0xc9ad78, 0xb7a67e], // blé
  [0xead63c, 0x8bb055, 0xb5a76a, 0x93a566], // colza
  [0x9db07a, 0xa08ad8, 0x9c9a78, 0x8f917c], // lavande
  [0x79a64f, 0x6b9c47, 0x86994f, 0x8a9468], // vigne et potagers
  [0xb08c62, 0xb08c62, 0xa98560, 0x9c8064], // labours
  [0xb9c468, 0xd6c878, 0xcbb87c, 0xb3ad80], // foins
].map((year) => year.map((c) => new THREE.Color(c)));

/** La campagne en 3D : la planète s'ouvre à cet endroit. */
const RECT = new THREE.Vector4(-170, GRID_Z0 - 150, GRID_W + 170, GRID_Z1 + 150);
const v3 = () => new THREE.Vector3();

export interface PlanetFrame {
  view: SpaceView;
  /** Demi-largeur et demi-hauteur visibles, et décalage du cadre (cases). */
  halfW: number;
  halfH: number;
  shift: number;
  /** Taille d'un point de l'écran (cases). */
  px: number;
  /** Lumière du sol de la ferme en ce moment (déjà divisée par π). */
  ground: THREE.Color;
  sun: { x: number; y: number; z: number };
  time: number;
  /** Le joueur cherche un endroit : moins de nuages devant les terres. */
  clear: boolean;
  /** Décalage des nuages : ils restent en place quand le point d'ancrage change. */
  drift: { x: number; y: number };
}

export class Planet {
  private scene = new THREE.Scene();
  private camera = new THREE.Camera();
  private mat: THREE.ShaderMaterial | null = null;
  private work: Generator<void, void> | null;
  /** Tout est peint et compilé : on peut prendre de la hauteur. */
  ready = false;

  constructor(private renderer: THREE.WebGLRenderer, low: boolean) {
    this.work = this.build(low);
  }

  /** Avance la préparation pendant `budget` millisecondes au plus. */
  prepare(budget: number) {
    const end = performance.now() + budget;
    while (this.work && performance.now() < end) if (this.work.next().done) this.work = null;
  }

  private *build(low: boolean): Generator<void, void> {
    const noise = noiseTexture(low ? 256 : 512);
    yield;
    const ways = yield* roadMap(low ? 512 : 768);
    const near = yield* nearMap(low);
    const world = yield* worldMap(low);
    this.assemble(world, near, noise, ways);
  }

  /** Ce qu'il y a à un endroit du globe : terre ou mer, montagne, désert (de 0 à 1) ; rien tant que rien n'est peint. */
  groundAt(lat: number, lon: number): { land: number; hill: number; dry: number } | null {
    if (!this.world || !this.near) return null;
    const read = (t: THREE.DataTexture, u: number, v: number) => {
      const { data, width: w, height: h } = t.image as unknown as { data: Uint8Array; width: number; height: number };
      const o = (Math.min(h - 1, Math.max(0, Math.floor(v * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(u * w)))) * 4;
      return [data[o] / 255, data[o + 1] / 255, data[o + 2] / 255];
    };
    const w = read(this.world, (lon + 180) / 360, (lat + 90) / 180);
    const { lon0, lon1, lat0, lat1 } = NEAR_MAP;
    const fine = lon > lon0 + 2 && lon < lon1 - 2 && lat > lat0 + 2 && lat < lat1 - 2;
    const m = fine ? read(this.near, (lon - lon0) / (lon1 - lon0), (lat - lat0) / (lat1 - lat0)) : w;
    return { land: m[0], hill: m[1], dry: w[0] > 0.5 ? w[2] : 0 };
  }
  private world: THREE.DataTexture | null = null;
  private near: THREE.DataTexture | null = null;

  private assemble(world: THREE.DataTexture, near: THREE.DataTexture, noise: THREE.Texture, ways: { roads: THREE.Texture; towns: THREE.Texture }) {
    this.world = world;
    this.near = near;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uWorld: { value: world },
        uNear: { value: near },
        uNoise: { value: noise },
        uRoads: { value: ways.roads },
        uTowns: { value: ways.towns },
        uRoadBox: { value: ROADS },
        uNearBox: { value: new THREE.Vector4(NEAR_MAP.lon0, NEAR_MAP.lat0, NEAR_MAP.lon1, NEAR_MAP.lat1) },
        uN: { value: v3() },
        uAt: { value: v3() },
        uRight: { value: v3() },
        uUp: { value: v3() },
        uDir: { value: v3() },
        uPole: { value: v3().copy(EARTH_AXES.pole as THREE.Vector3) },
        uNoon: { value: v3().copy(EARTH_AXES.noon as THREE.Vector3) },
        uEast: { value: v3().copy(EARTH_AXES.east as THREE.Vector3) },
        uSun: { value: v3() },
        uHalf: { value: new THREE.Vector2() },
        uShift: { value: new THREE.Vector2() },
        uAnchor: { value: new THREE.Vector2(PLANET.x, PLANET.z) },
        uR: { value: PLANET.R },
        uPx: { value: 1 },
        uView: { value: 1 },
        uLon0: { value: PLANET.lon },
        uLand: { value: 1 },
        uFix: { value: new THREE.Matrix3() },
        uFlat: { value: new THREE.Color() },
        uTint: { value: new THREE.Color() },
        uCrop: { value: CROPS.map(() => new THREE.Color()) },
        uFar: { value: 0 },
        uHole: { value: 0 },
        uClouds: { value: 0 },
        uClear: { value: 0 },
        uDrift: { value: new THREE.Vector2() },
        uTime: { value: 0 },
        uAmt: { value: 0 },
        uSnow: { value: 0 },
        uMelt: { value: 0 },
        uRect: { value: RECT },
        uMoon: { value: v3() },
      },
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const quad = new THREE.Mesh(g, this.mat);
    quad.frustumCulled = false;
    this.scene.add(quad);
    void this.renderer.compileAsync(this.scene, this.camera).then(() => (this.ready = true));
  }

  /** Dessine la planète par-dessus l'image de la ferme (qui reste visible au centre, tant qu'elle est là). */
  render(f: PlanetFrame, farm: number) {
    if (!this.mat || !this.ready) return;
    const u = this.mat.uniforms;
    const { view, up0, at, right, up, dir } = f.view;
    u.uN.value.copy(up0);
    u.uAt.value.copy(at);
    u.uRight.value.copy(right);
    u.uUp.value.copy(up);
    u.uDir.value.copy(dir);
    u.uSun.value.copy(f.sun);
    u.uPole.value.copy(EARTH_AXES.pole);
    u.uNoon.value.copy(EARTH_AXES.noon);
    u.uLon0.value = PLANET.lon;
    (u.uFix.value as THREE.Matrix3).set(...(EARTH_FIX as Parameters<THREE.Matrix3['set']>));
    u.uLand.value = 1 - stage(view, 2600, 9000);
    u.uHalf.value.set(f.halfW, f.halfH);
    u.uShift.value.set(f.shift, 0);
    u.uPx.value = f.px;
    u.uView.value = view;
    u.uFlat.value.copy(f.ground);
    u.uTint.value.copy(GROUND_SEASON.uTint.value);
    u.uAmt.value = GROUND_SEASON.uAmt.value;
    u.uSnow.value = GROUND_SEASON.uGSnow.value;
    u.uMelt.value = Math.min(1, GROUND_SEASON.uGSnow.value * 1.6);
    const w = [SEASON.spring, SEASON.summer, SEASON.autumn, SEASON.winter];
    CROPS.forEach((year, i) => {
      const c = (u.uCrop.value as THREE.Color[])[i].setRGB(0, 0, 0);
      year.forEach((s, k) => {
        c.r += s.r * w[k];
        c.g += s.g * w[k];
        c.b += s.b * w[k];
      });
    });
    u.uFar.value = stage(view, 2500, 26000);
    u.uHole.value = farm;
    u.uClouds.value = stage(view, 900, 3400);
    u.uClear.value = f.clear ? 0.06 : 0;
    u.uDrift.value.copy(f.drift);
    u.uTime.value = f.time;
    // la Lune, en haut à droite du globe
    const r = PLANET.R;
    u.uMoon.value.set(Math.min(1.28 * r, f.halfW * 0.62 + f.shift), 0.98 * r, 0.13 * r);
    const auto = this.renderer.autoClear;
    this.renderer.autoClear = false;
    this.renderer.render(this.scene, this.camera);
    this.renderer.autoClear = auto;
  }
}
