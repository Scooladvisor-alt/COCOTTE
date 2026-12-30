// Cocotte War : le champ de bataille. Les deux fermes telles qu'elles sont (mêmes poules, mêmes
// bâtiments, mêmes salariés), côte à côte. Chaque joueur voit la sienne à gauche, dans son sens habituel :
// chez celui qui a relevé le défi, l'image est retournée. Rien ici ne décide de la bataille (voir war/sim.ts).
import * as THREE from 'three';
import { isBiome } from '../config/buildings';
import { BREEDS, GOLD_SKIN, LEGEND_SKIN } from '../config/breeds';
import { ROLES } from '../config/staff';
import { WAR, WAR_BUILDINGS, WAR_ROLES, breedOf, skinOfRow, type Roster, type Side } from '../war/rules';
import { doorOf, layout, nextWave, type Fort, type Ground, type Unit, type War, type WarEvent } from '../war/sim';
import type { Match } from '../war/match';
import type { BreedId } from '../sim/types';
import { sound } from '../audio/sound';
import { CAM_DIR, GRASS_TOP, GROUND_BASE, colDirt, colLush, colWild, colWild2, turnOffset } from './farmRenderer';
import { wireTexture } from './fences';
import { Particles, Shots } from './fx';
import { GRASS_MAT, GRASS_PRESS_N, GRASS_WIND, GLOW, MAT, SNOW_UNIFORM, box, ico, merge } from './geo';
import {
  ADULT_STAGE,
  EGG_ROT_MAT,
  GOLD_HEN_MAT,
  HEN_PIVOT,
  HEN_RIM,
  HenBatch,
  LEGEND_HEN_MAT,
  LEGEND_TIME,
  buildingModel,
  createHenView,
  createWorkerView,
  eggGeometry,
  farmLawnGeometry,
  flowerGeometry,
  grassPatchGeometry,
  henGeometry,
  henGeometryMid,
  type BuildingView,
  type HenKind,
  type HenView,
  type WorkerView,
} from './models';
import { SHADOW_RADIUS, contactShadows, plant, setNatureSeason, setVegetationZoom, speciesGeometry, type Plant, type Species } from './nature';
import { createPredatorView, type PredatorView } from './predatorModels';

/** Mon camp en bleu, l'adversaire en rouge : partout (repères au sol, barres, tableau de bord). */
export const TEAM = [0x2f6bff, 0xe5383b] as const;

const FULL_MAX = 200;
const LAWN = 0.42;
/** Sommet des brins : les repères de couleur se posent là, visibles en entier. */
const TIP = GRASS_TOP + 0.02 + LAWN * 0.13;
const VIEW_MIN = 6;
const tmp = new THREE.Object3D();
const col = new THREE.Color();
const v3 = new THREE.Vector3();
const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -GRASS_TOP);
const clamp = THREE.MathUtils.clamp;
const hash = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

interface Move {
  px: number;
  pz: number;
  cx: number;
  cz: number;
  yaw: number;
  walk: number;
  /** Secondes depuis son dernier coup. */
  since: number;
  cd: number;
}
interface BirdV extends Move {
  u: Unit;
  hv: HenView;
  key: string;
  grow: number;
  lookT: number;
  look: number;
}
interface ManV extends Move {
  u: Unit;
  v: WorkerView;
}
interface FoxV extends Move {
  u: Unit;
  v: PredatorView;
}
interface Down {
  hv: HenView;
  key: string;
  x: number;
  z: number;
  yaw: number;
  t: number;
  side: 1 | -1;
}
interface FortV {
  f: Fort;
  holder: THREE.Group;
  model: BuildingView;
  hp: number;
  hurt: number;
  /** Écroulement en cours (0 à 1), -1 s'il est debout. */
  fall: number;
  tilt: number;
  h: number;
}
interface Panel {
  x: number;
  z: number;
  /** Orientation du panneau, et délai avant sa chute. */
  ry: number;
  wait: number;
  way: 1 | -1;
}

export class WarScene {
  scene = new THREE.Scene();
  camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 400);
  target = new THREE.Vector3();
  view = 22;
  /** La caméra suit l'action tant que le joueur ne la déplace pas lui-même. */
  auto = true;
  private g: Ground;
  private W: number;
  private H: number;
  private me: Side;
  private sun: THREE.DirectionalLight;
  private particles: Particles;
  private shots: Shots;
  private birds = new Map<number, BirdV>();
  private men = new Map<number, ManV>();
  private foxes = new Map<number, FoxV>();
  private downs: Down[] = [];
  private forts = new Map<number, FortV>();
  private batches = new Map<string, HenBatch>();
  private panels: Panel[] = [];
  private fenceMeshes: THREE.InstancedMesh[] = [];
  private fallT = -1;
  private rings: THREE.InstancedMesh;
  private bars: THREE.InstancedMesh;
  private eggs: THREE.InstancedMesh;
  private grass: Array<{ m: THREE.InstancedMesh; near: THREE.BufferGeometry; far: THREE.BufferGeometry }> = [];
  private dense = true;
  private pings: Array<{ m: THREE.Mesh; t: number }> = [];
  private time = 0;
  private shake = 0;
  private onScreen = 0;
  private full = true;
  private quiet = new Map<string, number>();
  private party = 0;
  /** Là où la dernière maison est tombée : c'est là que les gagnantes font la fête. */
  private stage: [number, number] | null = null;
  /** Dernière image dessinée (ms). */
  private seen = 0;
  private own: THREE.BufferGeometry[] = [];

  constructor(
    private gl: THREE.WebGLRenderer,
    private match: Match,
    private low: boolean,
  ) {
    const w = match.war;
    this.me = match.side;
    this.g = layout(match.field.rosters);
    this.W = w.W;
    this.H = w.H;
    this.scene.background = new THREE.Color(0xf1e9da);
    this.scene.add(new THREE.HemisphereLight(0xfff6e8, 0xc6cfa0, 1.6));
    this.sun = new THREE.DirectionalLight(0xfff2df, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(low ? 1024 : 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 140;
    this.sun.shadow.radius = 3;
    this.scene.add(this.sun, this.sun.target);
    this.particles = new Particles(this.scene);
    this.shots = new Shots(this.scene);

    const ring = new THREE.RingGeometry(0.2, 0.27, 22).rotateX(-Math.PI / 2);
    this.rings = this.lot(ring, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false }), 700);
    this.rings.renderOrder = 2;
    this.bars = this.lot(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }), 1800);
    this.bars.renderOrder = 30;
    this.eggs = this.lot(eggGeometry('blanc'), EGG_ROT_MAT, 160);
    this.eggs.castShadow = true;

    // on arrive au-dessus de sa propre ferme
    const mine = this.troop(this.me);
    this.target.set(mine[0], 0, mine[1]);
  }

  private lot(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, col.set(0xffffff));
    m.count = 0;
    this.scene.add(m);
    return m;
  }

  private get war(): War {
    return this.match.war;
  }
  /** Du terrain à l'image : retournée chez celui qui joue à droite. */
  private vx(x: number) {
    return this.me === 1 ? this.W - x : x;
  }
  private roster(side: Side): Roster {
    return this.match.field.rosters[side];
  }
  /** Le cœur d'une ferme : au milieu de ses poulaillers. */
  private home(side: Side): [number, number] {
    let x = 0;
    let z = 0;
    let n = 0;
    for (const f of this.war.forts) {
      if (f.side !== side || !f.coop) continue;
      x += this.vx(f.x + f.w / 2);
      z += f.z + f.d / 2;
      n++;
    }
    return n ? [x / n, z / n] : [this.W / 2, this.H / 2];
  }

  // ------------------------------------------------------------- Le décor ----
  /** Construit tout le terrain, par petits morceaux (les nuages couvrent l'écran pendant ce temps). */
  async build() {
    // une belle journée, sans neige ni feuilles mortes : on doit tout voir
    setNatureSeason(0, 0, 0, new THREE.Color(0x9fcd62), 0, 0);
    SNOW_UNIFORM.value = 0;
    HEN_RIM.value = 0.16;
    GRASS_PRESS_N.value = 0;
    GLOW.color.setRGB(0.75, 0.89, 1);
    this.buildGround();
    await breathe();
    this.buildAround();
    this.buildFences();
    await breathe();
    let n = 0;
    for (const f of this.war.forts) {
      this.addFort(f);
      if (++n % 12 === 0) await breathe();
    }
    // les volailles des deux camps, prêtes avant le premier coup de bec
    const keys = new Set<string>();
    for (const side of [0, 1] as const) this.roster(side).birds.forEach((_, i) => keys.add(this.keyOf(side, i)));
    for (const k of keys) {
      this.batch(k, false);
      if (!this.low) this.batch(k, true);
      await breathe();
    }
    this.sync(true);
    this.place();
    this.gl.compile(this.scene, this.camera);
  }

  private buildGround() {
    const { W, H } = this;
    const far = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: GROUND_BASE }));
    far.position.set(W / 2, 0.03, H / 2);
    far.receiveShadow = true;
    this.scene.add(far);
    const owner = (x: number, z: number): -1 | Side => {
      if (x < 0 || z < 0 || x >= W || z >= H) return -1;
      const k = z * W + (this.me === 1 ? W - 1 - x : x);
      return this.g.owned[0].has(k) ? 0 : this.g.owned[1].has(k) ? 1 : -1;
    };
    // (le chemin entre les deux fermes : c'est là que tout commence)
    const e0 = this.me === 1 ? W - this.g.edge[1] : this.g.edge[0];
    const lane = (x: number) => 1 - clamp(Math.abs(x - (e0 + WAR.LANE / 2)) / 1.9, 0, 1);
    const tint = (x: number, z: number, out: THREE.Color) => {
      if (owner(x, z) >= 0) out.copy(colLush);
      else {
        out.copy((Math.floor(x / 9) + Math.floor(z / 9)) % 2 ? colWild : colWild2);
        const k = lane(x + 0.5);
        if (k > 0) out.lerp(colDirt, Math.min(1, k * 1.6) * 0.85);
        // vers le bord, le terrain se fond dans la campagne
        const edge = Math.min(x, z, W - 1 - x, H - 1 - z);
        if (edge < 2) out.lerp(GROUND_BASE, edge < 0 ? 1 : 0.7 - edge * 0.3);
      }
      return out.offsetHSL(0, 0, (hash(x * 57 + z * 131) - 0.5) * 0.05);
    };
    const pos: number[] = [];
    const cols: number[] = [];
    const c = new THREE.Color();
    for (let j = 0; j <= H; j++)
      for (let i = 0; i <= W; i++) {
        let r = 0;
        let gg = 0;
        let b = 0;
        let up = false;
        for (const [x, z] of [[i, j], [i - 1, j], [i, j - 1], [i - 1, j - 1]]) {
          tint(x, z, c);
          r += c.r / 4;
          gg += c.g / 4;
          b += c.b / 4;
          up ||= owner(x, z) >= 0;
        }
        // (tout le terrain est au même niveau : personne ne flotte ni ne s'enfonce en changeant de ferme)
        const rim = i === 0 || j === 0 || i === W || j === H;
        pos.push(i, rim && !up ? 0.03 : GRASS_TOP, j);
        cols.push(r, gg, b);
      }
    const idx: number[] = [];
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const a = j * (W + 1) + i;
        idx.push(a, a + W + 1, a + 1, a + 1, a + W + 1, a + W + 2);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const land = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
    land.receiveShadow = true;
    this.scene.add(land);

    // l'herbe : tondue dans les fermes, plus folle ailleurs, rase sur le chemin et devant les portes
    const bare = new Set<number>();
    for (const f of this.war.forts) {
      const type = WAR_BUILDINGS[f.type];
      const soft = isBiome(type) || type === 'tree' || type === 'bush' || type === 'scarecrow' || type === 'flowerbed';
      if (!soft)
        for (let j = 0; j < f.d; j++) for (let i = 0; i < f.w; i++) bare.add((f.z + j) * W + Math.floor(this.vx(f.x + i + 0.5)));
      if (f.coop) {
        const [dx, dz] = doorOf(f);
        for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) bare.add((Math.floor(dz) + b) * W + Math.floor(this.vx(dx)) + a);
      }
    }
    const lawn = [farmLawnGeometry(!this.low), farmLawnGeometry(false)];
    const lawn2 = [farmLawnGeometry(!this.low, 11), farmLawnGeometry(false, 11)];
    const wild = [grassPatchGeometry(true, 2, !this.low), grassPatchGeometry(true, 2, false)];
    const flower = flowerGeometry();
    this.own.push(...lawn, ...lawn2, ...wild, flower, geo);
    const S = 20;
    for (let bz = 0; bz < H; bz += S)
      for (let bx = 0; bx < W; bx += S) {
        const lots: THREE.Matrix4[][] = [[], [], [], []];
        for (let z = bz; z < Math.min(H, bz + S); z++)
          for (let x = bx; x < Math.min(W, bx + S); x++) {
            const k = z * W + x;
            if (bare.has(k)) continue;
            const mine = owner(x, z) >= 0;
            const h = mine ? LAWN + hash(k) * 0.08 : (0.5 + hash(k * 31) * 0.35) * (1 - lane(x + 0.5) * 1.5);
            if (h < 0.12) continue;
            tmp.position.set(x + 0.5 + (hash(k * 7) - 0.5) * 0.12, GRASS_TOP, z + 0.5 + (hash(k * 11) - 0.5) * 0.12);
            tmp.rotation.set(0, Math.floor(hash(k) * 4) * (Math.PI / 2) + (hash(k * 13) - 0.5) * 0.5, 0);
            tmp.scale.set(1, h, 1);
            tmp.updateMatrix();
            lots[mine ? (hash(k * 97) < 0.5 ? 0 : 1) : 2].push(tmp.matrix.clone());
            if (hash(k * 47) < 0.05) {
              tmp.position.set(x + 0.1 + hash(k * 53) * 0.8, GRASS_TOP, z + 0.1 + hash(k * 59) * 0.8);
              tmp.scale.setScalar(0.75 + hash(k * 61) * 0.4);
              tmp.updateMatrix();
              lots[3].push(tmp.matrix.clone());
            }
          }
        lots.forEach((list, n) => {
          if (!list.length) return;
          const [near, away] = n === 0 ? lawn : n === 1 ? lawn2 : n === 2 ? wild : [flower, flower];
          const m = new THREE.InstancedMesh(near, GRASS_MAT, list.length);
          list.forEach((mat, i) => m.setMatrixAt(i, mat));
          m.receiveShadow = true;
          m.boundingSphere = new THREE.Sphere(new THREE.Vector3(bx + S / 2, 0.2, bz + S / 2), S * 0.75);
          this.scene.add(m);
          this.grass.push({ m, near, far: away });
        });
      }
  }

  /** Autour du champ de bataille : des arbres et des haies, jamais sur le terrain. */
  private buildAround() {
    const { W, H } = this;
    const species: Species[] = ['oak', 'lime', 'birch', 'pine'];
    const lists: Plant[][] = [[], [], [], []];
    const bushes: Plant[] = [];
    const shade: Array<[number, number, number]> = [];
    const n = Math.round((W + H) * 1.7);
    for (let i = 0; i < n; i++) {
      const a = hash(i * 3.1) * 2 * (W + H);
      const off = 2.2 + hash(i * 5.7) ** 1.6 * 34;
      const [x, z] = a < W ? [a, -off] : a < W + H ? [W + off, a - W] : a < 2 * W + H ? [a - W - H, H + off] : [-off, a - 2 * W - H];
      const sc = 0.92 + hash(i * 9.3) * 0.5;
      if (hash(i * 13) < 0.3) {
        bushes.push([x, z, hash(i) * 6, sc * 0.9]);
        shade.push([x, z, SHADOW_RADIUS.bush * sc]);
      } else {
        const sp = Math.floor(hash(i * 7.7) * 4) % 4;
        lists[sp].push([x, z, hash(i) * 6, sc]);
        shade.push([x, z, SHADOW_RADIUS[species[sp]] * sc]);
      }
    }
    lists.forEach((l, i) => l.length && plant(this.scene, speciesGeometry(species[i]), null, l, { cast: true, spread: 0.11 }));
    if (bushes.length) plant(this.scene, speciesGeometry('bush'), null, bushes, { spread: 0.12 });
    this.scene.add(contactShadows(shade));
  }

  /** Les grillages des deux fermes : tout le tour de chaque terrain. */
  private buildFences() {
    const { W, H } = this;
    for (const side of [0, 1] as const) {
      const own = this.g.owned[side];
      const has = (x: number, z: number) => x >= 0 && z >= 0 && x < W && z < H && own.has(z * W + (this.me === 1 ? W - 1 - x : x));
      const mid = W / 2;
      for (let z = 0; z < H; z++)
        for (let x = 0; x < W; x++) {
          if (!has(x, z)) continue;
          const add = (px: number, pz: number, ry: number, way: 1 | -1) => this.panels.push({ x: px, z: pz, ry, way, wait: Math.min(0.5, Math.abs(Math.abs(px - mid) - WAR.LANE / 2) * 0.03) + hash(px * 7 + pz * 3) * 0.12 });
          if (!has(x - 1, z)) add(x, z + 0.5, Math.PI / 2, -1);
          if (!has(x + 1, z)) add(x + 1, z + 0.5, Math.PI / 2, 1);
          if (!has(x, z - 1)) add(x + 0.5, z, 0, -1);
          if (!has(x, z + 1)) add(x + 0.5, z + 1, 0, 1);
        }
    }
    const wire = new THREE.PlaneGeometry(0.98, 0.5).translate(0, 0.27, 0);
    const mat = new THREE.MeshLambertMaterial({ map: wireTexture(false), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide });
    const post = merge([box(1, 0.025, 0.025, 0xb9bdb5, [0, 0.54, 0]), box(0.075, 0.64, 0.075, 0xb38a5c, [-0.5, 0.32, 0]), box(0.085, 0.03, 0.085, 0x9a7449, [-0.5, 0.64, 0]), box(0.075, 0.64, 0.075, 0xb38a5c, [0.5, 0.32, 0]), box(0.085, 0.03, 0.085, 0x9a7449, [0.5, 0.64, 0])]);
    for (const [geo, m] of [[wire, mat], [post, MAT]] as const) {
      const im = new THREE.InstancedMesh(geo, m, this.panels.length);
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
      this.fenceMeshes.push(im);
      this.scene.add(im);
    }
    this.poseFences(0);
  }

  /** Les panneaux basculent vers l'extérieur, s'aplatissent dans l'herbe puis disparaissent dessous. */
  private poseFences(t: number) {
    this.panels.forEach((p, i) => {
      const k = clamp((t - p.wait) / 0.55, 0, 1);
      const sink = clamp((t - p.wait - 0.9) / 0.5, 0, 1);
      tmp.position.set(p.x, GRASS_TOP - 0.02 - sink * 0.16, p.z);
      tmp.rotation.set(0, p.ry, 0);
      tmp.scale.set(1, 1, 1);
      const bounce = k >= 1 ? Math.max(0, 0.08 - (t - p.wait - 0.55) * 0.4) : 0;
      const a = (k * k * (Math.PI / 2 - 0.03) - bounce) * p.way;
      // (autour du pied du panneau, quelle que soit son orientation)
      tmp.rotateX(a);
      tmp.updateMatrix();
      for (const m of this.fenceMeshes) m.setMatrixAt(i, tmp.matrix);
    });
    for (const m of this.fenceMeshes) m.instanceMatrix.needsUpdate = true;
  }

  private addFort(f: Fort) {
    const type = WAR_BUILDINGS[f.type];
    const model = buildingModel(type, f.level);
    const rot = this.me === 1 && f.rot % 2 ? 4 - f.rot : f.rot;
    const x = this.me === 1 ? this.W - f.x - f.w : f.x;
    const [ox, oz] = turnOffset(type, f.level, rot);
    const holder = new THREE.Group();
    holder.position.set(x + f.w / 2, GRASS_TOP - 0.02, f.z + f.d / 2);
    model.group.position.set(ox - f.w / 2, 0, oz - f.d / 2);
    model.group.rotation.y = (rot * Math.PI) / 2;
    model.setSign?.(this.roster(f.side).name);
    if (model.autoKit) model.autoKit.visible = false;
    if (model.fill) {
      if (model.fillMode === 'scale') model.fill.scale.y = 0.7 * (model.fillHeight ?? 0.1);
      else if (model.fillMode === 'heap') model.fill.scale.set(1, model.fillHeight ?? 0.5, 1);
      else model.fill.position.y = (model.fillBase ?? 0) + 0.7 * (model.fillHeight ?? 0.1);
    }
    if (model.door) model.door.visible = false;
    holder.add(model.group);
    this.scene.add(holder);
    const h = new THREE.Box3().setFromObject(holder).max.y;
    const v: FortV = { f, holder, model, hp: f.hp, hurt: 9, fall: -1, tilt: hash(f.id) < 0.5 ? 1 : -1, h };
    if (f.max > 0 && f.hp <= 0) this.ruin(v);
    this.forts.set(f.id, v);
  }

  /** Ce qu'il reste d'un bâtiment : des planches et de la paille, à plat dans l'herbe. */
  private ruin(v: FortV) {
    v.fall = 2;
    v.holder.clear();
    const { w, d } = v.f;
    const parts: THREE.BufferGeometry[] = [];
    const wood = [0xb38a5c, 0x9a7449, 0xc49a68, 0x7d5c3a, v.f.coop ? 0xa8483a : 0x8a7a62];
    const n = Math.round(6 + w * d * 1.1);
    for (let i = 0; i < n; i++) {
      const r = (k: number) => hash(v.f.id * 13.7 + i * 3.3 + k * 17.1);
      parts.push(box(0.35 + r(1) * 0.8, 0.035, 0.09 + r(2) * 0.08, wood[Math.floor(r(3) * wood.length)], [(r(4) - 0.5) * w * 0.8, 0.035 + (i % 3) * 0.022, (r(5) - 0.5) * d * 0.8], [0, r(6) * Math.PI, (r(7) - 0.5) * 0.08]));
      if (i % 3 === 0) parts.push(ico(0.12 + r(8) * 0.1, 0, 0xdcbf72, [(r(9) - 0.5) * w * 0.75, 0.02, (r(10) - 0.5) * d * 0.75], [1.6, 0.25, 1.3]));
    }
    const m = new THREE.Mesh(merge(parts), MAT);
    m.receiveShadow = true;
    v.holder.rotation.set(0, 0, 0);
    v.holder.scale.set(1, 1, 1);
    v.holder.position.y = GRASS_TOP;
    v.holder.add(m);
  }

  // ------------------------------------------------------------ Les troupes ----
  private keyOf(side: Side, src: number) {
    const b = this.roster(side).birds[src];
    const base = b[2] & 1 ? `${breedOf(b)}:rooster` : breedOf(b);
    const skin = skinOfRow(b);
    return skin ? `${base}#${skin}` : base;
  }
  private batch(key: string, full: boolean) {
    const id = full ? `${key}|full` : key;
    let b = this.batches.get(id);
    if (!b) {
      const [head, s] = key.split('#');
      const [breed, kind] = head.split(':') as [BreedId, HenKind?];
      const skin = Number(s ?? 0);
      const shiny = skin === GOLD_SKIN || skin === LEGEND_SKIN;
      b = new HenBatch((full || shiny ? henGeometry : henGeometryMid)(breed, kind ?? 'hen', ADULT_STAGE, skin), full ? 16 : 32, skin === LEGEND_SKIN ? LEGEND_HEN_MAT : skin === GOLD_SKIN ? GOLD_HEN_MAT : undefined);
      this.batches.set(id, b);
      this.scene.add(...b.meshes());
    }
    return b;
  }

  private moveOf(u: Unit): Move {
    const x = this.vx(u.x);
    return { px: x, pz: u.z, cx: x, cz: u.z, yaw: Math.atan2(this.vx(u.fx) - x, u.fz - u.z), walk: hash(u.id) * 6, since: 9, cd: u.cd };
  }

  /** Après chaque pas de la bataille : où chacun était, où il est. */
  private sync(jump = false) {
    const seen = new Set<number>();
    for (const u of this.war.units) {
      seen.add(u.id);
      let m: Move | undefined;
      if (u.k === 'b') {
        let v = this.birds.get(u.id);
        if (!v) {
          const row = this.roster(u.side).birds[u.src];
          const hv = createHenView(breedOf(row), row[0]);
          hv.root.rotation.order = 'YXZ';
          v = { ...this.moveOf(u), u, hv, key: this.keyOf(u.side, u.src), grow: jump ? 1 : 0.3, lookT: 0, look: 0 };
          this.birds.set(u.id, v);
        }
        v.u = u;
        m = v;
      } else if (u.k === 'f') {
        let v = this.foxes.get(u.id);
        if (!v) {
          const p = createPredatorView('fox');
          v = { ...this.moveOf(u), u, v: p };
          this.scene.add(p.root);
          this.foxes.set(u.id, v);
        }
        v.u = u;
        m = v;
      } else {
        let v = this.men.get(u.id);
        if (!v) {
          const [role, look, fem] = this.roster(u.side).men[u.src];
          const r = WAR_ROLES[role];
          const w = createWorkerView(r, ROLES[r].outfit, look, fem === 1);
          v = { ...this.moveOf(u), u, v: w };
          this.scene.add(w.root);
          this.men.set(u.id, v);
        }
        v.u = u;
        m = v;
      }
      m.px = m.cx;
      m.pz = m.cz;
      m.cx = this.vx(u.x);
      m.cz = u.z;
      if (jump || Math.abs(m.cx - m.px) + Math.abs(m.cz - m.pz) > 1.5) {
        m.px = m.cx;
        m.pz = m.cz;
      }
      if (u.cd > m.cd) m.since = 0;
      m.cd = u.cd;
    }
    for (const id of this.birds.keys()) if (!seen.has(id)) this.birds.delete(id);
    for (const [id, v] of this.men)
      if (!seen.has(id)) {
        this.scene.remove(v.v.root);
        this.men.delete(id);
      }
    for (const [id, v] of this.foxes)
      if (!seen.has(id)) {
        this.scene.remove(v.v.root);
        this.foxes.delete(id);
      }
  }

  /** L'état vient d'être repris de l'autre joueur : tout se remet en place. */
  jump() {
    // (on arrive en pleine bataille : les grillages sont déjà par terre)
    if (this.fallT < 0 && this.war.tick > WAR.COUNTDOWN + WAR.FALL) {
      this.fallT = 3;
      for (const m of this.fenceMeshes) m.visible = false;
    }
    for (const f of this.war.forts) {
      const v = this.forts.get(f.id);
      if (!v) continue;
      v.f = f;
      if (f.max > 0 && f.hp <= 0 && v.fall < 0) v.fall = 0;
    }
    this.sync(true);
  }

  /** Bruit à l'écran, sans cacophonie : pas plus d'un toutes les `gap` secondes par sorte. */
  private noise(kind: Parameters<typeof sound.play>[0], gap: number, x?: number, z?: number) {
    if (x !== undefined && !this.inView(x, z!)) return;
    if (this.time - (this.quiet.get(kind) ?? -9) < gap) return;
    this.quiet.set(kind, this.time);
    sound.play(kind);
  }
  private inView(x: number, z: number) {
    v3.set(x, 0, z).project(this.camera);
    return Math.abs(v3.x) < 1.1 && Math.abs(v3.y) < 1.1;
  }

  step(events: WarEvent[]) {
    // (image à l'arrêt, fenêtre recouverte : on ne garde que ce qui reste à voir, pas une minute de coups de feu)
    if (performance.now() - this.seen > 500) events = events.filter((e) => e.k === 'raze' || e.k === 'fall' || e.k === 'over');
    // (les volailles assommées tombent là où on les voyait)
    for (const e of events)
      if (e.k === 'ko' && e.u.k === 'b') {
        const v = this.birds.get(e.u.id);
        if (!v) continue;
        this.downs.push({ hv: v.hv, key: v.key, x: v.cx, z: v.cz, yaw: v.yaw, t: 0, side: e.u.id % 2 ? 1 : -1 });
        if (this.downs.length > 90) this.downs.shift();
      }
    this.sync();
    for (const e of events) {
      switch (e.k) {
        case 'fall':
          this.fallT = 0;
          this.noise('shot', 0);
          this.noise('alarm', 0);
          this.shake = 0.25;
          for (const p of this.panels) if (hash(p.x * 3 + p.z) < 0.4) this.particles.burst(p.x, 0.2, p.z, 0xcdb98e, 2, { speed: 0.7, up: 0.7, size: 0.8, life: 0.7 });
          break;
        case 'shot': {
          const m = this.men.get(e.id);
          const x1 = this.vx(e.x1);
          const at = m ? m.v.muzzle.getWorldPosition(v3).clone() : new THREE.Vector3(this.vx(e.x), 0.8, e.z);
          this.shots.flash(at.x, at.y, at.z, 0xfff1a8, 1);
          this.shots.tracer(at.x, at.y, at.z, x1, 0.35, e.z1);
          // du gros sel : un petit nuage blanc à l'arrivée
          this.particles.burst(x1, 0.35, e.z1, 0xf7f4ec, 5, { speed: 0.9, up: 0.9, size: 0.6, life: 0.5 });
          this.noise(this.view < 16 ? 'shot' : 'shotFar', 0.16, at.x, at.z);
          break;
        }
        case 'hit':
          if (Math.random() < 0.22) this.particles.burst(this.vx(e.x), 0.36, e.z, 0xf6f1e7, 1, { speed: 0.8, up: 1, gravity: 1.3, size: 0.7, life: 1 });
          if (Math.random() < 0.2) this.noise('cluck', 0.22, this.vx(e.x), e.z);
          break;
        case 'ko': {
          const x = this.vx(e.u.x);
          const tint = e.u.k === 'b' ? BREEDS[breedOf(this.roster(e.u.side).birds[e.u.src])].look.body : 0xe8dcc0;
          this.particles.burst(x, 0.4, e.u.z, tint, e.u.k === 'b' ? 8 : 16, { speed: 1.1, up: 1.4, gravity: 1.3, size: 0.8, life: 1.2 });
          if (e.u.k === 'f') this.noise('yelp', 0.5, x, e.u.z);
          else this.noise('squawk', 0.3, x, e.u.z);
          break;
        }
        case 'out':
          this.particles.burst(this.vx(e.u.x), 0.25, e.u.z, 0xcdb98e, 14, { speed: 1.2, up: 1, life: 0.8 });
          break;
        case 'splat': {
          const x = this.vx(e.x);
          this.particles.burst(x, 0.2, e.z, 0xf2c530, 7, { speed: 1.5, up: 1.4, size: 0.85, life: 0.6 });
          this.particles.burst(x, 0.2, e.z, 0xf6f3ea, 6, { speed: 1.6, up: 1.6, size: 0.7, life: 0.6 });
          this.shots.shockwave(x, e.z, 0xfff0b0, 1.1);
          this.noise('puff', 0.09, x, e.z);
          break;
        }
        case 'raze': {
          const v = this.forts.get(e.fort.id);
          if (v && v.fall < 0) v.fall = 0;
          if (v?.f.coop) {
            this.stage = [v.holder.position.x, v.holder.position.z];
            this.shake = 0.45;
            this.noise('shot', 0.1);
          }
          this.noise('build', 0.2, v?.holder.position.x, v?.holder.position.z);
          // celles qui s'y abritaient s'égaillent dans un nuage de plumes
          if (v) this.particles.burst(v.holder.position.x, 0.8, v.holder.position.z, 0xf6f1e7, v.f.coop ? 40 : 6, { speed: 2.4, up: 2.6, gravity: 1.4, life: 1.6 });
          break;
        }
        case 'power':
          this.power(e.side, e.p, this.vx(e.x), e.z);
          break;
        case 'sudden':
          this.noise('alarm', 0);
          break;
        case 'over':
          this.party = 6;
          this.stage = this.crowd(e.won);
          this.noise('crow', 0);
          break;
      }
    }
  }

  private power(side: Side, p: number, x: number, z: number) {
    const mine = side === this.me;
    if (p === 0) {
      this.ping(x, z, mine ? TEAM[0] : TEAM[1], 3.4);
      this.noise('screech', 0.2);
    } else if (p === 1) {
      this.noise('crow', 0.2);
      for (const v of this.birds.values()) if (v.u.side === side) this.particles.burst(v.cx, 0.4, v.cz, 0xffd45e, 2, { speed: 0.5, up: 1.6, gravity: 0.6, size: 0.8, life: 1 });
      const [hx, hz] = this.home(side);
      this.shots.shockwave(hx, hz, 0xffd45e, 3);
    } else if (p === 2) {
      this.noise('grain', 0.2);
      for (const v of [...this.birds.values(), ...this.men.values()]) if (v.u.side === side) this.particles.burst(v.cx, 0.7, v.cz, 0xe2b752, 3, { speed: 0.35, up: 0.5, gravity: 3, size: 0.55, life: 0.6 });
    } else {
      this.ping(x, z, mine ? TEAM[0] : TEAM[1], 2);
      this.noise('yelp', 0.2);
      this.particles.burst(x, 0.2, z, 0xcdb98e, 18, { speed: 1.6, up: 1.2, life: 0.8 });
    }
  }

  /** Repère animé là où l'on vient de donner un ordre. */
  ping(x: number, z: number, color: number, r = 1.2) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false }));
    m.position.set(x, TIP + 0.02, z);
    m.scale.setScalar(r);
    m.renderOrder = 7;
    m.userData.r = r;
    this.scene.add(m);
    this.pings.push({ m, t: 0 });
  }

  // ---------------------------------------------------------------- L'image ----
  frame(dt: number) {
    this.seen = performance.now();
    this.time += dt;
    GRASS_WIND.value = this.time;
    LEGEND_TIME.value = this.time;
    if (this.fallT >= 0 && this.fallT < 3) {
      this.fallT += dt;
      this.poseFences(this.fallT);
      if (this.fallT >= 3) for (const m of this.fenceMeshes) m.visible = false;
    }
    this.glide(dt);
    this.place();
    const over = this.match.over;
    const a = over ? 1 : this.match.alpha;
    this.full = this.full ? this.onScreen <= FULL_MAX : this.onScreen < FULL_MAX * 0.75;
    let seen = 0;
    let rings = 0;
    let bars = 0;
    const far = clamp((this.view - 20) / 26, 0, 1);
    const ring = (x: number, z: number, side: Side, r: number) => {
      if (rings >= 700) return;
      tmp.position.set(x, TIP, z);
      tmp.rotation.set(0, 0, 0);
      tmp.scale.setScalar(r * (1 + far * 0.7));
      tmp.updateMatrix();
      this.rings.setMatrixAt(rings, tmp.matrix);
      this.rings.setColorAt(rings++, col.set(TEAM[side === this.me ? 0 : 1]));
    };
    const bar = (x: number, y: number, z: number, k: number, side: Side, w: number, h: number, tint: number = TEAM[side === this.me ? 0 : 1]) => {
      if (bars + 2 > 1800) return;
      const draw = (kw: number, kh: number, off: number, c: number) => {
        tmp.quaternion.copy(this.camera.quaternion);
        v3.set(1, 0, 0).applyQuaternion(tmp.quaternion);
        tmp.position.set(x + v3.x * off, y, z + v3.z * off);
        tmp.scale.set(kw, kh, 1);
        tmp.updateMatrix();
        this.bars.setMatrixAt(bars, tmp.matrix);
        this.bars.setColorAt(bars++, col.set(c));
      };
      const e = h * 0.28;
      draw(w + e * 2, h + e * 2, 0, 0x22301c);
      if (k > 0) draw(w * k, h, (-w * (1 - k)) / 2, tint);
    };

    for (const b of this.batches.values()) b.begin();
    const unit = 1 + far * 0.8;
    for (const v of this.birds.values()) {
      const x = v.px + (v.cx - v.px) * a;
      const z = v.pz + (v.cz - v.pz) * a;
      this.poseBird(v, x, z, dt);
      if (!this.inView(x, z)) continue;
      seen++;
      this.batch(v.key, this.full && !this.low).push(v.hv);
      ring(x, z, v.u.side, v.u.r / 0.21);
      // (les bobos ne se montrent pas : dans la mêlée, trop de barres cacheraient les poules)
      if (v.u.hp < v.u.max * 0.7 && !over) bar(x, 0.92 * Math.max(1, v.u.r / 0.23), z, v.u.hp / v.u.max, v.u.side, 0.34 * unit, 0.04 * unit);
    }
    this.layDown(dt);
    for (const b of this.batches.values()) b.end();
    this.onScreen = seen;
    for (const v of this.men.values()) {
      const x = v.px + (v.cx - v.px) * a;
      const z = v.pz + (v.cz - v.pz) * a;
      this.poseMan(v, x, z, dt);
      ring(x, z, v.u.side, 1.5);
      if (!over) bar(x, 1.85, z, v.u.hp / v.u.max, v.u.side, 0.62 * unit, 0.07 * unit);
    }
    for (const v of this.foxes.values()) {
      const x = v.px + (v.cx - v.px) * a;
      const z = v.pz + (v.cz - v.pz) * a;
      this.poseFox(v, x, z, dt);
      ring(x, z, v.u.side, 1.7);
      if (!over) bar(x, 0.95, z, v.u.hp / v.u.max, v.u.side, 0.62 * unit, 0.07 * unit);
    }
    // la barre dorée des poulaillers : elle est pleine quand les volailles assommées ressortent
    const waves = ([0, 1] as const).map((i) => nextWave(this.match.war, i));
    for (const v of this.forts.values()) {
      this.poseFort(v, dt);
      const { f } = v;
      if (f.max > 0 && f.hp > 0 && (f.coop || f.hp < f.max) && !over) bar(v.holder.position.x, v.h + (f.coop ? 0.45 : 0.25), v.holder.position.z, f.hp / f.max, f.side, f.coop ? 2.2 : 0.8 * unit, f.coop ? 0.17 : 0.07 * unit);
      const wave = waves[f.side];
      if (f.coop && f.hp > 0 && !over && (wave.birds || f.bench.length)) bar(v.holder.position.x, v.h + 0.14, v.holder.position.z, wave.birds ? wave.k : 1, f.side, 2.2, 0.11, 0xf2b632);
    }
    this.flyEggs(a);
    for (const [m, n] of [[this.rings, rings], [this.bars, bars]] as const) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    this.pings = this.pings.filter((p) => {
      p.t += dt;
      const k = p.t / 0.9;
      const mat = p.m.material as THREE.MeshBasicMaterial;
      if (k >= 1) {
        this.scene.remove(p.m);
        p.m.geometry.dispose();
        mat.dispose();
        return false;
      }
      p.m.scale.setScalar(p.m.userData.r * (1.35 - 0.5 * k));
      mat.opacity = 1 - k * k;
      return true;
    });
    if (over && this.party > 0) {
      // plumes et confettis au-dessus de la ferme gagnante
      this.party -= dt;
      if (Math.random() < dt * 9) {
        const [x, z] = this.stage ?? this.troop(over.won);
        this.particles.burst(x + (Math.random() - 0.5) * 9, 2.5, z + (Math.random() - 0.5) * 9, [0xffd45e, 0x2f6bff, 0xe5383b, 0x4fbf6b, 0xffffff][Math.floor(Math.random() * 5)], 12, { speed: 2, up: 2.4, gravity: 1.8, life: 2 });
      }
    }
    this.particles.update(dt);
    this.shots.update(dt);
    this.gl.shadowMap.autoUpdate = true;
    this.gl.render(this.scene, this.camera);
  }

  private turn(m: Move, dt: number, u: Unit, x: number, z: number, spd: number) {
    let to = m.yaw;
    if (u.act === 2 || u.act === 4 || spd < 0.15) {
      const dx = this.vx(u.fx) - x;
      const dz = u.fz - z;
      if (dx * dx + dz * dz > 0.02) to = Math.atan2(dx, dz);
    } else to = Math.atan2(m.cx - m.px, m.cz - m.pz);
    let d = to - m.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    m.yaw += d * Math.min(1, dt * 10);
  }

  private poseBird(v: BirdV, x: number, z: number, dt: number) {
    const { u, hv } = v;
    const over = this.match.over;
    const t = this.time + hv.phase;
    const spd = over ? 0 : Math.hypot(v.cx - v.px, v.cz - v.pz) * WAR.HZ;
    this.turn(v, dt, u, x, z, spd);
    v.since += dt;
    v.grow = Math.min(1, v.grow + dt * 3);
    v.lookT -= dt;
    if (v.lookT <= 0) {
      v.lookT = 0.35 + Math.random() * 0.9;
      v.look = (Math.random() - 0.5) * 1.5;
    }
    const legend = v.key.endsWith(`#${LEGEND_SKIN}`);
    const male = v.key.includes(':rooster');
    hv.root.position.set(x, GRASS_TOP, z);
    hv.root.rotation.set(0, v.yaw, 0);
    hv.root.scale.setScalar(hv.size * (legend ? 1.6 : 1) * (male ? 1.17 : 1) * v.grow);
    let headX = 0;
    let headY = v.look;
    let bodyX = 0;
    let bodyY = 0;
    let bodyZ = 0;
    let wing = 0;
    let leg = 0;
    let legs: [number, number] | null = null;
    let sit = 0;
    let fluff = 1;
    let fwd = 0;
    if (over) {
      if (over.won === u.side) {
        // les gagnantes battent des ailes et sautillent
        const hop = Math.max(0, Math.sin(t * 8));
        bodyY = hop * 0.12;
        wing = 0.6 + Math.sin(t * 24) * 0.5;
        headX = -0.35;
        bodyX = -0.15;
      } else {
        sit = 1;
        headX = 0.5;
        headY = 0;
      }
    } else if (u.act === 2) {
      const hop = Math.max(0, Math.sin(t * 7 + hv.phase));
      bodyY = hop * 0.11;
      wing = 0.35 + Math.sin(t * 22) * (hop > 0.2 ? 0.45 : 0.12);
      bodyX = 0.2 - hop * 0.3;
      // le coup de bec part avec le coup porté
      headX = 0.2 + Math.max(0, 1 - v.since / 0.22) * 0.75;
      headY = 0;
      legs = hop > 0.3 ? [-0.9 * hop, -0.7 * hop] : [0, 0];
      fluff = 1.13;
    } else if (spd > 0.15) {
      v.walk += Math.min(3.4, spd) * dt * 8.5;
      leg = Math.sin(v.walk) * 0.72;
      bodyY = Math.abs(Math.cos(v.walk)) * 0.02;
      bodyZ = Math.sin(v.walk) * 0.05;
      const saw = (v.walk / Math.PI) % 1;
      fwd = 0.03 - saw * 0.055;
      headX = -0.1;
      headY = 0;
      bodyX = 0.1;
      wing = u.act === 3 ? 0.45 + Math.sin(t * 26) * 0.3 : 0.2 + Math.sin(t * 20) * 0.09;
      if (u.act === 3) headX = -0.3;
    } else if (this.war.tick < WAR.COUNTDOWN) {
      // face au grillage, elles s'échauffent : le cou tendu, les plumes gonflées
      fluff = 1.05 + 0.05 * Math.max(0, Math.sin(t * 1.7));
      headX = -0.12 + 0.12 * Math.sin(t * 2.6);
      headY = v.look * 0.4;
      const k = Math.sin(t * 9);
      if (Math.sin(t * 0.9) > 0.55) legs = [-Math.max(0, k) * 0.8, -Math.max(0, -k) * 0.8];
    }
    const k = Math.min(1, dt * 16);
    const kh = Math.min(1, dt * 22);
    const bp = hv.bodyPivot;
    bp.position.y += (HEN_PIVOT.body + bodyY - sit * 0.1 - bp.position.y) * k;
    bp.rotation.x += (bodyX - bp.rotation.x) * k;
    bp.rotation.z += (bodyZ - bp.rotation.z) * k;
    bp.scale.setScalar(fluff);
    const hp = hv.headPivot;
    hp.rotation.x += (headX - hp.rotation.x) * kh;
    hp.rotation.y += (headY - hp.rotation.y) * kh;
    hp.position.z += (HEN_PIVOT.neck[2] + fwd - hp.position.z) * kh;
    hv.wingL.rotation.z += (-wing - hv.wingL.rotation.z) * kh;
    hv.wingR.rotation.z += (wing - hv.wingR.rotation.z) * kh;
    hv.legL.rotation.x = legs ? legs[0] : leg;
    hv.legR.rotation.x = legs ? legs[1] : -leg;
    hv.legL.scale.y = hv.legR.scale.y = Math.max(0.01, 1 - sit * 0.95);
    hv.eyeOpen = Math.sin(t * 1.3 + u.id) > 0.985 ? 0.1 : 1;
  }

  /** Les volailles assommées : elles roulent sur le flanc, voient des étoiles, puis filent se remettre. */
  private layDown(dt: number) {
    this.downs = this.downs.filter((d) => {
      const before = d.t;
      d.t += dt;
      const { hv } = d;
      if (d.t > 1.9) {
        this.particles.burst(d.x, 0.25, d.z, 0xf6f1e7, 6, { speed: 0.8, up: 1, gravity: 1.2, size: 0.8, life: 0.9 });
        return false;
      }
      if (!this.inView(d.x, d.z)) return true;
      const e0 = Math.min(1, d.t / 0.45);
      const e = e0 * e0 * (3 - 2 * e0);
      const roll = d.side * e * (Math.PI / 2 - 0.12);
      const size = hv.root.scale.x;
      const off = (HEN_PIVOT.body + 0.09) * size * Math.sin(roll);
      hv.root.rotation.set(0, d.yaw, roll);
      hv.root.position.set(d.x + off * Math.cos(d.yaw), GRASS_TOP + Math.abs(Math.sin(roll)) * 0.12 * size, d.z - off * Math.sin(d.yaw));
      hv.bodyPivot.position.y = HEN_PIVOT.body;
      hv.bodyPivot.rotation.set(0, 0, 0);
      hv.bodyPivot.scale.setScalar(1);
      hv.headPivot.rotation.set(1.05 * e, 0, d.side * 0.32 * e);
      hv.headPivot.position.z = HEN_PIVOT.neck[2];
      hv.wingL.rotation.set(0, 0, d.side > 0 ? 0 : -0.12 * e);
      hv.wingR.rotation.set(0, 0, d.side > 0 ? 0.12 * e : 0);
      hv.legL.rotation.x = -0.5 * e;
      hv.legR.rotation.x = -0.15 * e;
      hv.legL.scale.y = hv.legR.scale.y = 1;
      hv.eyeOpen = 1 - 0.94 * e;
      this.batch(d.key, this.full && !this.low).push(hv);
      if (Math.floor(d.t * 4) !== Math.floor(before * 4) && d.t > 0.4) this.particles.burst(d.x, 0.42, d.z, 0xffd45e, 1, { speed: 0.35, up: 0.7, gravity: 0.5, size: 0.7, life: 0.7 });
      return true;
    });
  }

  private poseMan(m: ManV, x: number, z: number, dt: number) {
    const { u, v } = m;
    const over = this.match.over;
    const spd = over ? 0 : Math.hypot(m.cx - m.px, m.cz - m.pz) * WAR.HZ;
    this.turn(m, dt, u, x, z, spd);
    m.since += dt;
    const t = this.time + v.phase;
    let legA = 0;
    let armL = 0;
    let armR = 0;
    let armRz = 0;
    let armLz = 0;
    let torsoX = 0;
    let headY = 0;
    let crouch = 0;
    let y = GRASS_TOP;
    for (const o of Object.values(v.tools)) o.visible = false;
    v.glow.visible = false;
    if (u.k === 'r') v.tools.rifle.visible = true;
    else if (u.k === 'e') v.tools.basket.visible = false;
    else v.tools.kit.visible = u.act === 4 && !over;
    if (over) {
      if (over.won === u.side) {
        armL = -2.7 + Math.sin(t * 9) * 0.25;
        armR = -2.7 - Math.sin(t * 9) * 0.25;
        y += Math.max(0, Math.sin(t * 7)) * 0.1;
        v.tools.rifle.visible = false;
      } else {
        crouch = 1;
        torsoX = 0.5;
        armL = armR = -0.4;
        v.tools.rifle.visible = false;
      }
    } else if (spd > 0.2) {
      m.walk += spd * dt * 5.2;
      legA = Math.sin(m.walk) * 0.7;
      y += Math.abs(Math.cos(m.walk)) * 0.03;
      if (u.k === 'r') {
        armR = -0.8;
        armL = -0.95;
        armLz = -0.3;
        torsoX = 0.18;
      } else {
        armL = -legA * 0.9;
        armR = legA * 0.9;
        torsoX = 0.12;
      }
    } else if (u.k === 'r') {
      // il épaule, un genou à terre si la cible est loin
      const d = Math.hypot(u.fx - u.x, u.fz - u.z);
      crouch = u.act === 4 && d > 5 ? 1 : 0;
      armR = -Math.PI / 2 + 0.08;
      armL = -Math.PI / 2 + 0.2;
      armRz = 0.12;
      armLz = -0.42;
      torsoX = crouch ? 0.12 : 0.04;
      if (m.since < 0.25) {
        const k = 1 - m.since / 0.25;
        armR += 0.4 * k;
        armL += 0.3 * k;
        torsoX -= 0.12 * k;
      }
    } else if (u.k === 'e') {
      // le bras part en arrière puis lance l'œuf
      const k = m.since < 0.3 ? 1 - m.since / 0.3 : 0;
      armR = u.act === 4 ? -2.6 + k * 1.9 : -0.2;
      torsoX = k * 0.25;
      headY = u.act === 4 ? 0 : Math.sin(t * 0.8) * 0.4;
    } else if (u.act === 4) {
      crouch = 1;
      torsoX = 0.45;
      armL = -1 + Math.sin(t * 5) * 0.2;
      armR = -0.9 - Math.sin(t * 5) * 0.2;
      if (Math.random() < dt * 4) this.particles.burst(this.vx(u.fx), 0.6, u.fz, 0x6fd08a, 1, { speed: 0.3, up: 0.8, gravity: 0, size: 0.8, life: 0.8 });
    } else headY = Math.sin(t * 0.7) * 0.4;
    const k = Math.min(1, dt * 12);
    v.root.position.set(x, y - crouch * 0.18, z);
    v.root.rotation.y = m.yaw;
    v.legL.rotation.x = legA - crouch * 1.1;
    v.legR.rotation.x = -legA - crouch * 0.5;
    v.torso.rotation.x += (torsoX - v.torso.rotation.x) * k;
    v.armL.rotation.x += (armL - v.armL.rotation.x) * k;
    v.armR.rotation.x += (armR - v.armR.rotation.x) * k;
    v.armR.rotation.z += (armRz - v.armR.rotation.z) * k;
    v.armL.rotation.z += (armLz - v.armL.rotation.z) * k;
    v.head.rotation.y += (headY - v.head.rotation.y) * k;
  }

  private poseFox(m: FoxV, x: number, z: number, dt: number) {
    const { u, v } = m;
    const spd = Math.hypot(m.cx - m.px, m.cz - m.pz) * WAR.HZ;
    this.turn(m, dt, u, x, z, spd);
    m.since += dt;
    m.walk += Math.max(spd * 3.6, u.act === 2 ? 5 : 0) * dt;
    const gait = Math.min(1, spd / 2);
    const a = Math.sin(m.walk) * 0.95 * gait;
    const b = Math.sin(m.walk + Math.PI) * 0.95 * gait;
    v.root.position.set(x, GRASS_TOP, z);
    v.root.rotation.y = m.yaw;
    v.body.position.y = 0.3 + Math.abs(Math.sin(m.walk)) * 0.05 * gait;
    v.legs[0].rotation.x = v.legs[1].rotation.x = a;
    v.legs[2].rotation.x = v.legs[3].rotation.x = b;
    v.head.rotation.x = m.since < 0.25 ? 0.7 * (1 - m.since / 0.25) : 0.1;
    v.tail.rotation.y = Math.sin(this.time * 6) * 0.3;
    v.ring.visible = false;
  }

  private poseFort(v: FortV, dt: number) {
    const { f, holder } = v;
    if (v.fall < 0) v.model.tick?.(this.time, dt);
    v.hurt += dt;
    if (f.hp < v.hp - 0.5) {
      v.hurt = 0;
      if (Math.random() < 0.25) {
        const x = holder.position.x + (Math.random() - 0.5) * f.w;
        const z = holder.position.z + (Math.random() - 0.5) * f.d;
        this.particles.burst(x, 0.4 + Math.random() * v.h * 0.4, z, 0xb38a5c, 2, { speed: 1.1, up: 1.1, size: 0.9, life: 0.7 });
      }
    }
    v.hp = f.hp;
    if (v.fall < 0) {
      // il tremble sous les coups, et penche un peu quand il n'en peut plus
      const k = Math.max(0, 1 - v.hurt / 0.2);
      const weak = f.max > 0 ? clamp(1 - f.hp / f.max / 0.35, 0, 1) : 0;
      holder.rotation.z = Math.sin(this.time * 47 + f.id) * 0.006 * k + weak * 0.025 * v.tilt;
      return;
    }
    if (v.fall >= 2) return;
    if (v.fall < 1) {
      v.fall = Math.min(1, v.fall + dt / 0.85);
      const e = v.fall * v.fall;
      holder.rotation.z = v.tilt * e * 0.3;
      holder.rotation.x = e * 0.12;
      holder.scale.y = Math.max(0.03, 1 - e);
      if (Math.random() < dt * 30) this.particles.burst(holder.position.x + (Math.random() - 0.5) * f.w, 0.3, holder.position.z + (Math.random() - 0.5) * f.d, 0xd9cba8, 6, { speed: 1.4, up: 1.3, size: 1.5, life: 0.9, gravity: 1.5 });
      if (v.fall >= 1) this.ruin(v);
    }
  }

  private flyEggs(a: number) {
    const t = this.war.tick - 1 + a;
    let n = 0;
    for (const l of this.war.lobs) {
      if (t < l.t0 || n >= 160) continue;
      const k = clamp((t - l.t0) / Math.max(1, l.t1 - l.t0), 0, 1);
      const x = this.vx(l.x0 + (l.x1 - l.x0) * k);
      const z = l.z0 + (l.z1 - l.z0) * k;
      const y = l.sky ? 8 * (1 - k * k) + 0.15 : 1.1 * (1 - k) + 0.15 + Math.sin(k * Math.PI) * 1.4;
      tmp.position.set(x, y, z);
      tmp.rotation.set(this.time * 9 + l.id, 0, this.time * 5);
      tmp.scale.setScalar(l.sky ? 2.6 : 1.7);
      tmp.updateMatrix();
      this.eggs.setMatrixAt(n++, tmp.matrix);
    }
    this.eggs.count = n;
    this.eggs.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- Caméra ----
  /** Suit l'action : d'abord notre ferme, puis le chemin, puis là où l'on se bat. */
  private glide(dt: number) {
    if (!this.auto) return;
    const w = this.war;
    let x = 0;
    let z = 0;
    let n = 0;
    let spread = 0;
    if (this.match.over) {
      [x, z] = this.stage ?? this.troop(this.match.over.won);
      n = 1;
      spread = 5;
    } else if (w.tick < WAR.COUNTDOWN * 0.3) {
      [x, z] = this.troop(this.me);
      n = 1;
      spread = 6;
    } else if (w.tick < WAR.COUNTDOWN + 25) {
      // les deux premières lignes, face à face
      for (const v of this.birds.values()) {
        x += v.cx;
        z += v.cz;
        n++;
      }
      spread = 7.5;
    } else {
      for (const pass of [true, false]) {
        for (const v of [...this.birds.values(), ...this.men.values()]) {
          if (pass && v.u.act !== 2 && v.u.act !== 4) continue;
          x += v.cx;
          z += v.cz;
          n++;
        }
        if (n > 2) break;
        x = z = n = 0;
      }
      for (const v of this.birds.values()) if (n) spread += Math.hypot(v.cx - x / n, v.cz - z / n);
      spread = this.birds.size ? spread / this.birds.size : 6;
    }
    if (!n) return;
    const k = 1 - Math.exp(-dt * 1.3);
    this.target.x += (x / n - this.target.x) * k;
    this.target.z += (z / n - this.target.z) * k;
    // (écran plus haut que large : on recule, pour voir autant de terrain d'un bord à l'autre)
    const tall = clamp(1.2 / this.aspect, 1, 1.7);
    const want = clamp(spread * 2.3, 13, 30) * tall;
    this.view += (want - this.view) * (1 - Math.exp(-dt * 0.9));
  }

  /** Le milieu des volailles d'un camp (de sa ferme, s'il n'en a plus dehors). */
  private troop(side: Side): [number, number] {
    const own = this.war.units.filter((u) => u.side === side && u.k === 'b');
    if (!own.length) return this.home(side);
    const mid = (f: (u: (typeof own)[number]) => number) => own.reduce((n, u) => n + f(u), 0) / own.length;
    return [this.vx(mid((u) => u.x)), mid((u) => u.z)];
  }
  /** Le plus gros groupe d'un camp, au plus près de la dernière maison tombée. */
  private crowd(side: Side): [number, number] {
    const [ax, az] = this.stage ?? this.home(side);
    let best: [number, number] = [ax, az];
    let top = -1e9;
    const all = [...this.birds.values(), ...this.men.values()].filter((v) => v.u.side === side);
    for (const v of all) {
      let near = 0;
      for (const o of all) if (Math.hypot(o.cx - v.cx, o.cz - v.cz) < 6) near++;
      const score = near - Math.hypot(v.cx - ax, v.cz - az) * 0.4;
      if (score > top) {
        top = score;
        best = [v.cx, v.cz];
      }
    }
    return best;
  }
  private get aspect() {
    const el = this.gl.domElement;
    return el.clientWidth / Math.max(1, el.clientHeight) || 1.6;
  }
  private place() {
    const aspect = this.aspect;
    this.target.x = clamp(this.target.x, -3, this.W + 3);
    this.target.z = clamp(this.target.z, -3, this.H + 3);
    this.view = clamp(this.view, VIEW_MIN, this.viewMax);
    const hh = this.view / 2;
    const cam = this.camera;
    cam.top = hh;
    cam.bottom = -hh;
    cam.left = -hh * aspect;
    cam.right = hh * aspect;
    cam.position.copy(this.target).addScaledVector(CAM_DIR, 120);
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - 0.016);
      const s = this.shake * this.view * 0.012;
      cam.position.x += (Math.random() - 0.5) * s;
      cam.position.y += (Math.random() - 0.5) * s;
    }
    cam.lookAt(v3.copy(cam.position).addScaledVector(CAM_DIR, -120));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    const span = clamp(Math.max(cam.right, cam.top) * 1.5, 4, 34);
    const sc = this.sun.shadow.camera;
    this.sun.position.copy(this.target).add(v3.set(-0.35, 1.7, 0.6).normalize().multiplyScalar(60));
    this.sun.target.position.copy(this.target);
    if (Math.abs(sc.right - span) > 0.05) {
      sc.left = sc.bottom = -span;
      sc.right = sc.top = span;
      sc.updateProjectionMatrix();
      this.sun.shadow.normalBias = 0.004 + span * 0.0007;
    }
    // (de loin, l'herbe se simplifie : l'œil n'y voit rien, la machine respire)
    const dense = this.view < 24 && !this.low;
    if (dense !== this.dense) {
      this.dense = dense;
      for (const g of this.grass) g.m.geometry = dense ? g.near : g.far;
    }
    setVegetationZoom(22 / this.view);
  }
  private get viewMax() {
    return clamp(((this.W + this.H) * 0.78) / Math.max(0.8, this.aspect), 24, 90);
  }

  groundAt(cx: number, cy: number): [number, number] | null {
    const r = this.gl.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), this.camera);
    const p = ray.ray.intersectPlane(plane, v3);
    return p ? [p.x, p.z] : null;
  }
  /** Du point touché à l'écran au point du terrain (en dixièmes de case, pour un ordre). */
  spot(cx: number, cy: number): { x: number; z: number; order: [number, number] } | null {
    const p = this.groundAt(cx, cy);
    if (!p) return null;
    const x = clamp(p[0], 0.5, this.W - 0.5);
    const z = clamp(p[1], 0.5, this.H - 0.5);
    return { x, z, order: [Math.round(this.vx(x) * 10), Math.round(z * 10)] };
  }
  dragBy(x0: number, y0: number, x1: number, y1: number) {
    const a = this.groundAt(x0, y0);
    const b = this.groundAt(x1, y1);
    if (!a || !b) return;
    this.auto = false;
    this.target.x += a[0] - b[0];
    this.target.z += a[1] - b[1];
    this.place();
  }
  zoomBy(k: number, x?: number, y?: number) {
    this.auto = false;
    const before = x === undefined ? null : this.groundAt(x, y!);
    this.view = clamp(this.view * Math.exp(-k), VIEW_MIN, this.viewMax);
    this.place();
    const after = before && this.groundAt(x!, y!);
    if (before && after) {
      this.target.x += before[0] - after[0];
      this.target.z += before[1] - after[1];
      this.place();
    }
  }

  dispose() {
    for (const b of this.batches.values()) for (const m of b.meshes()) m.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    for (const g of this.own) g.dispose();
    this.sun.shadow.map?.dispose();
    this.scene.clear();
  }
}
