// Images 3D des pages (Vente, Poules, Équipe, Banque…) : ce qui se dresse sur la colline de l'en-tête et
// les vignettes des onglets. Mêmes matières et même éclairage que les photos de la boutique.
import * as THREE from 'three';
import { BLACK_SKIN, GOLD_SKIN, LEGEND_SKIN } from '../config/breeds';
import { ROLES } from '../config/staff';
import { growthStage } from '../sim/breeding';
import type { BirdLook, BreedId, EggType, Hen, PredatorSpecies, SeasonId, WorkerRole } from '../sim/types';
import { bigTruckModel } from './delivery';
import { knackerTruckModel } from './knacker';
import { eggCrate } from './farmBuildings';
import { C, box, cone, cyl, finalizeExport, merge, mesh, sph, type V3 } from './geo';
import { EGG_MAT, GOLD_EGG_MAT, PHOENIX_EGG_MAT, buildingModel, createWorkerView, eggGeometry } from './models';
import { createPredatorView } from './predatorModels';
import { henModel, snapshot } from './thumbs';
import { boarModel, deerModel } from './wildlife';

const GOLD = 0xf6c14b;
const GOLD_DARK = 0xd99b1f;
const GOLD_LIGHT = 0xffe08a;

type Parts = THREE.BufferGeometry[];

/** Une forme découpée dans une plaque, aux arêtes adoucies (cœur, étoile, engrenage…), face vers +z. */
function plate(shape: THREE.Shape, depth: number, color: number, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], bevel = 0.03) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 14 });
  g.translate(0, 0, -depth / 2);
  return finalizeExport(g, color, p, r);
}

function starShape(R: number, r: number, n = 5) {
  const s = new THREE.Shape();
  for (let k = 0; k < n * 2; k++) {
    const a = Math.PI / 2 + (k * Math.PI) / n;
    const d = k % 2 ? r : R;
    if (k === 0) s.moveTo(Math.cos(a) * d, Math.sin(a) * d);
    else s.lineTo(Math.cos(a) * d, Math.sin(a) * d);
  }
  s.closePath();
  return s;
}

function heartShape(k: number) {
  const s = new THREE.Shape();
  s.moveTo(0, -0.95 * k);
  s.bezierCurveTo(-0.55 * k, -0.45 * k, -1.05 * k, -0.05 * k, -1.05 * k, 0.4 * k);
  s.bezierCurveTo(-1.05 * k, 0.78 * k, -0.78 * k, 0.95 * k, -0.52 * k, 0.95 * k);
  s.bezierCurveTo(-0.25 * k, 0.95 * k, -0.08 * k, 0.78 * k, 0, 0.55 * k);
  s.bezierCurveTo(0.08 * k, 0.78 * k, 0.25 * k, 0.95 * k, 0.52 * k, 0.95 * k);
  s.bezierCurveTo(0.78 * k, 0.95 * k, 1.05 * k, 0.78 * k, 1.05 * k, 0.4 * k);
  s.bezierCurveTo(1.05 * k, -0.05 * k, 0.55 * k, -0.45 * k, 0, -0.95 * k);
  return s;
}

function gearShape(R: number, teeth: number, hole: number) {
  const s = new THREE.Shape();
  const t = R * 0.24;
  const step = (Math.PI * 2) / teeth;
  for (let k = 0; k < teeth; k++) {
    const a = k * step;
    const pts: Array<[number, number]> = [
      [a - step * 0.3, R - t],
      [a - step * 0.19, R],
      [a + step * 0.19, R],
      [a + step * 0.3, R - t],
    ];
    pts.forEach(([b, d], i) => (k === 0 && i === 0 ? s.moveTo(Math.cos(b) * d, Math.sin(b) * d) : s.lineTo(Math.cos(b) * d, Math.sin(b) * d)));
  }
  s.closePath();
  const h = new THREE.Path();
  h.absarc(0, 0, hole, 0, Math.PI * 2, true);
  s.holes.push(h);
  return s;
}

/** Une pile de pièces d'or (chaque pièce a sa tranche et son creux). */
function coins(n: number, x: number, z: number, r = 0.2): Parts {
  const out: Parts = [];
  const h = r * 0.27;
  for (let i = 0; i < n; i++) {
    const ox = x + Math.sin(i * 2.4 + n) * r * 0.07;
    const oz = z + Math.cos(i * 1.7 + n) * r * 0.07;
    out.push(cyl(r, r, h * 0.84, 22, GOLD, [ox, h * (i + 0.5), oz]), cyl(r * 0.94, r * 0.94, h, 22, GOLD_DARK, [ox, h * (i + 0.5), oz]));
  }
  const top = h * n;
  const ox = x + Math.sin((n - 1) * 2.4 + n) * r * 0.07;
  const oz = z + Math.cos((n - 1) * 1.7 + n) * r * 0.07;
  out.push(cyl(r * 0.94, r * 0.94, 0.006, 22, GOLD, [ox, top + 0.002, oz]), cyl(r * 0.7, r * 0.7, 0.012, 22, GOLD_LIGHT, [ox, top + 0.004, oz]));
  return out;
}

/** La tirelire : un petit cochon de faïence, une pièce à moitié glissée dans la fente. */
function piggy(): Parts {
  const P = 0xf59bb0;
  const D = 0xe07a94;
  const out: Parts = [
    sph(0.4, 20, 14, P, [0, 0.5, 0], [1.22, 1, 1]),
    cyl(0.15, 0.17, 0.15, 16, P, [0.52, 0.5, 0], [0, 0, -Math.PI / 2]),
    cyl(0.152, 0.152, 0.02, 16, D, [0.6, 0.5, 0], [0, 0, -Math.PI / 2]),
    box(0.02, 0.055, 0.032, 0xa94e68, [0.612, 0.51, 0.052]),
    box(0.02, 0.055, 0.032, 0xa94e68, [0.612, 0.51, -0.052]),
    box(0.26, 0.012, 0.055, 0xa94e68, [-0.04, 0.9, 0]),
    // la pièce
    cyl(0.17, 0.17, 0.045, 22, GOLD, [-0.04, 0.99, 0], [Math.PI / 2, 0, 0]),
    cyl(0.12, 0.12, 0.055, 22, GOLD_LIGHT, [-0.04, 0.99, 0], [Math.PI / 2, 0, 0]),
    finalizeExport(new THREE.TorusGeometry(0.06, 0.018, 6, 14, Math.PI * 1.6), D, [-0.5, 0.56, 0], [0, 0.4, 0]),
  ];
  for (const z of [0.17, -0.17]) {
    out.push(cone(0.1, 0.17, 4, D, [0.25, 0.89, z], [z > 0 ? 0.35 : -0.35, 0.4, -0.25]));
    out.push(sph(0.034, 8, 6, 0x2b2b31, [0.43, 0.62, z * 1.02]));
    for (const x of [0.24, -0.24]) out.push(cyl(0.085, 0.095, 0.2, 12, P, [x, 0.1, z * 1.05]), cyl(0.097, 0.097, 0.035, 12, D, [x, 0.018, z * 1.05]));
  }
  return out;
}

/** La coupe du concours, sur son socle de bois. */
export function cup(k = 1): Parts {
  const out: Parts = [
    box(0.52, 0.16, 0.52, 0x7a4c2c, [0, 0.08, 0]),
    box(0.44, 0.05, 0.44, 0x93603a, [0, 0.185, 0]),
    box(0.24, 0.08, 0.01, GOLD_LIGHT, [0, 0.08, 0.262]),
    cyl(0.12, 0.17, 0.06, 20, GOLD_DARK, [0, 0.24, 0]),
    cyl(0.05, 0.09, 0.2, 16, GOLD, [0, 0.36, 0]),
    sph(0.075, 14, 10, GOLD_LIGHT, [0, 0.44, 0], [1, 0.7, 1]),
    cyl(0.2, 0.08, 0.14, 22, GOLD, [0, 0.52, 0]),
    cyl(0.3, 0.2, 0.36, 22, GOLD, [0, 0.77, 0]),
    cyl(0.325, 0.31, 0.05, 22, GOLD_LIGHT, [0, 0.96, 0]),
    cyl(0.27, 0.27, 0.01, 22, GOLD_DARK, [0, 0.986, 0]),
    plate(starShape(0.12, 0.052), 0.02, 0xfff3c4, [0, 0.77, 0.262], [-0.27, 0, 0], 0.006),
  ];
  for (const s of [1, -1]) out.push(finalizeExport(new THREE.TorusGeometry(0.14, 0.032, 8, 18, Math.PI * 1.25), GOLD_DARK, [s * 0.32, 0.77, 0], [0, 0, s > 0 ? -Math.PI * 0.72 : Math.PI * 0.47]));
  return k === 1 ? out : out.map((g) => g.scale(k, k, k));
}

/** Un fanion planté sur sa motte, qui flotte. */
export function flag(color = 0x4a80ff): Parts {
  const out: Parts = [cyl(0.025, 0.03, 1.15, 10, 0xe9e4d8, [0, 0.62, 0]), sph(0.05, 10, 8, GOLD, [0, 1.22, 0]), sph(0.2, 14, 8, 0x86c653, [0, 0.03, 0], [1.25, 0.4, 1.25])];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    out.push(box(0.68 / n + 0.004, 0.42 - u * 0.05, 0.022, i % 2 ? color : new THREE.Color(color).multiplyScalar(0.93).getHex(), [0.02 + u * 0.68, 0.96 + Math.sin(u * 4.4) * 0.03, Math.sin(u * 5.4) * 0.055], [0, -Math.cos(u * 5.4) * 0.36, 0]));
  }
  return out;
}

/** Une liasse de billets, tenue par sa bande de papier. */
function notes(n: number, x: number, z: number, ry = 0): Parts {
  const out: Parts = [];
  for (let i = 0; i < n; i++) {
    const y = 0.07 + i * 0.13;
    const r: V3 = [0, ry + Math.sin(i * 2.1) * 0.12, 0];
    out.push(box(0.78, 0.11, 0.38, 0x8ccf9a, [x, y, z], r), box(0.74, 0.118, 0.34, 0xb9e6c1, [x, y, z], r), box(0.15, 0.124, 0.39, 0xf7f3e6, [x, y, z], r));
  }
  const y = 0.07 + (n - 1) * 0.13 + 0.063;
  const r: V3 = [0, ry + Math.sin((n - 1) * 2.1) * 0.12, 0];
  out.push(cyl(0.085, 0.085, 0.006, 18, 0x4fa866, [x, y, z], r));
  return out;
}

/** Un registre relié, un crayon posé dessus. */
function ledger(): Parts {
  return [
    box(0.62, 0.05, 0.8, 0x2f6bff, [0, 0.025, 0]),
    box(0.58, 0.13, 0.75, 0xf7f3e6, [0.01, 0.11, 0]),
    box(0.62, 0.05, 0.8, 0x2f6bff, [0, 0.19, 0]),
    box(0.05, 0.215, 0.8, 0x1f4fd0, [-0.3, 0.107, 0]),
    box(0.34, 0.01, 0.2, 0xf7f3e6, [0.03, 0.217, -0.16]),
    box(0.24, 0.012, 0.028, 0x9fb6ee, [0.03, 0.219, -0.19]),
    box(0.17, 0.012, 0.028, 0x9fb6ee, [-0.005, 0.219, -0.13]),
    box(0.06, 0.012, 0.16, 0xe5484d, [0.2, 0.19, 0.45], [0.35, 0, 0]),
    cyl(0.035, 0.035, 0.5, 6, GOLD, [0.04, 0.25, 0.16], [Math.PI / 2, 0, 0.9]),
    cyl(0.036, 0.036, 0.06, 6, 0xf09aa8, [-0.175, 0.25, 0.338], [Math.PI / 2, 0, 0.9]),
  ];
}

/** Un contrat signé : la feuille, son sceau de cire et la plume. */
function contract(): Parts {
  const out: Parts = [box(0.72, 0.02, 0.96, 0xc9a26b, [0, 0.01, 0]), box(0.64, 0.02, 0.86, 0xfffdf6, [0, 0.03, 0.02])];
  for (let i = 0; i < 5; i++) out.push(box(i === 0 ? 0.3 : 0.46 - (i % 2) * 0.08, 0.008, i === 0 ? 0.05 : 0.026, i === 0 ? 0x4d5b78 : 0xb9c1d2, [i === 0 ? -0.1 : -0.03 - (i % 2) * 0.04, 0.043, -0.29 + i * 0.105]));
  out.push(box(0.26, 0.05, 0.08, 0x8e939b, [0, 0.05, -0.46]), box(0.12, 0.04, 0.05, 0xc9ccd1, [0, 0.09, -0.46]));
  out.push(cyl(0.1, 0.11, 0.035, 16, 0xd8433f, [0.17, 0.055, 0.31]), cyl(0.066, 0.066, 0.045, 5, 0xf07a70, [0.17, 0.057, 0.31]));
  out.push(cyl(0.022, 0.022, 0.5, 8, 0x2f6bff, [-0.12, 0.09, 0.26], [Math.PI / 2, 0, -1.05]), cyl(0.0, 0.022, 0.07, 8, 0x2b2b31, [0.127, 0.09, 0.402], [Math.PI / 2, 0, -1.05]));
  return out;
}

/** Le colis d'une commande : un carton ouvert, ses œufs dans la paille. */
function parcelOfEggs(): Parts {
  const K = 0xd2a469;
  const D = 0xb98a50;
  const out: Parts = [
    box(0.86, 0.42, 0.04, K, [0, 0.21, 0.29]),
    box(0.86, 0.42, 0.04, D, [0, 0.21, -0.29]),
    box(0.04, 0.42, 0.62, K, [0.41, 0.21, 0]),
    box(0.04, 0.42, 0.62, D, [-0.41, 0.21, 0]),
    box(0.78, 0.3, 0.54, C.straw, [0, 0.17, 0]),
    // les rabats, ouverts
    box(0.86, 0.02, 0.24, 0xddb27a, [0, 0.4, 0.4], [0.5, 0, 0]),
    box(0.86, 0.02, 0.24, K, [0, 0.46, -0.4], [-0.7, 0, 0]),
    // l'étiquette
    box(0.3, 0.2, 0.012, 0xfffdf6, [-0.14, 0.2, 0.314]),
    box(0.22, 0.03, 0.014, 0x2f6bff, [-0.14, 0.25, 0.316]),
    box(0.16, 0.02, 0.014, 0xb9c1d2, [-0.17, 0.19, 0.316]),
  ];
  const tint = [0xf6efe2, 0xd9a873, 0xf6efe2, 0xe9c9a0, 0xf6efe2, 0xd9a873];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) out.push(sph(0.115, 14, 10, tint[i * 2 + j], [-0.25 + i * 0.25, 0.4, -0.12 + j * 0.24], [1, 1.25, 1]));
  return out;
}

/** La palette de la coopérative : des cageots d'œufs bien empilés. */
function pallet(): THREE.Object3D {
  const g = new THREE.Group();
  const parts: Parts = [];
  for (const z of [-0.24, 0, 0.24]) parts.push(box(0.76, 0.06, 0.08, C.woodDark, [0, 0.03, z]));
  for (let i = 0; i < 5; i++) parts.push(box(0.12, 0.03, 0.6, C.wood, [-0.31 + i * 0.155, 0.075, 0]));
  g.add(mesh(merge(parts)));
  const crate = eggCrate();
  const put = (x: number, y: number, z: number) => {
    const m = mesh(crate);
    m.position.set(x, 0.09 + y * 0.17, z);
    g.add(m);
  };
  for (const y of [0, 1, 2]) for (const x of [-0.17, 0.17]) for (const z of [-0.13, 0.13]) if (y < 2 || x < 0) put(x, y, z);
  return g;
}

/** Deux engrenages qui se mènent. */
function gears(): Parts {
  return [
    plate(gearShape(0.5, 10, 0.17), 0.12, 0xa3b3d2, [0, 0.52, 0]),
    plate(gearShape(0.31, 8, 0.1), 0.12, 0xffd35c, [0.62, 0.92, 0], [0, 0, 0.36]),
  ];
}

/** Une photo cadrée au plus juste. */
const shot = (key: string, build: () => THREE.Object3D, yaw = 0.6, elev = 0.34) => snapshot(`page:${key}`, build, { yaw, elev, tight: true });
const solid = (parts: Parts) => mesh(merge(parts));

// ------------------------------------------------------------ onglets et chiffres ----
export const coinsThumb = () => shot('coins', () => solid([...coins(5, 0, 0), ...coins(3, 0.4, 0.14), ...coins(2, 0.12, 0.42)]), 0.6, 0.5);
/** Des piles de plus en plus hautes, un œuf posé sur la dernière : le placement. */
export const investThumb = () =>
  shot(
    'invest',
    () => solid([...coins(2, -0.46, 0.1), ...coins(5, 0, 0), ...coins(9, 0.46, -0.1), sph(0.17, 20, 16, 0xfff6e6, [0.46, 0.7, -0.1], [1, 1.3, 1]), sph(0.06, 10, 8, 0xffffff, [0.4, 0.78, 0.03], [1, 1.2, 0.5])]),
    0.25,
    0.3,
  );
export const notesThumb = () => shot('notes', () => solid(notes(3, 0, 0)), 0.5, 0.55);
export const ledgerThumb = () => shot('ledger', () => solid(ledger()), 0.55, 0.75);
export const contractThumb = () => shot('contract', () => solid(contract()), 0.35, 0.95);
export const parcelBoxThumb = () => shot('order', () => solid(parcelOfEggs()), 0.5, 0.5);
export const palletThumb = () => shot('pallet', pallet, 0.7, 0.42);
export const gearsThumb = () => shot('gears', () => solid(gears()), 0.3, 0.2);
export const cupThumb = () => shot('cup', () => solid(cup()), 0.35, 0.26);
export const flagThumb = () => shot('flag', () => solid(flag()), 0.25, 0.2);
export const starThumb = () => shot('star', () => solid([plate(starShape(0.5, 0.235), 0.14, 0xffd968, [0, 0, 0], [0, 0, 0], 0.06)]), 0.35, 0.18);
export const heartThumb = () => shot('heart', () => solid([plate(heartShape(0.42), 0.14, 0xff6a6e, [0, 0, 0], [0, 0, 0], 0.07)]), 0.35, 0.18);
export const piggyThumb = () => shot('piggy', () => solid(piggy()), 0.95, 0.24);
export const truckThumb = () => shot('truck', () => bigTruckModel().g, 0.75, 0.3);
export const knackerThumb = () => shot('knacker', () => knackerTruckModel().g, 0.75, 0.3);
export const standThumb = () =>
  shot(
    'stand',
    () => {
      const v = buildingModel('stand', 1);
      if (v.thumbOnly) v.thumbOnly.visible = true;
      return v.group;
    },
    0.6,
    0.36,
  );

export type { BirdLook };
export const skinOf = (h: BirdLook) => (h.legendary ? LEGEND_SKIN : h.golden ? GOLD_SKIN : h.black ? BLACK_SKIN : (h.skin ?? 0));
/** Deux volailles de même allure partagent la même photo. */
export const lookOf = (h: BirdLook) => `bird:${h.breed}:${h.rooster ? 'm' : 'f'}:${growthStage(h as Hen)}:${skinOf(h)}`;
/** Une volaille cadrée au plus près. */
export const birdPortrait = (h: BirdLook) => shot(lookOf(h), () => henModel(h.breed, h.rooster ? 'rooster' : 'hen', growthStage(h as Hen), skinOf(h)), 0.62, 0.26);
/** Un œuf cadré au plus près : devant sa carte de prix, sa commande ou son contrat. */
export const eggPortrait = (type: EggType) =>
  shot(
    `egg:${type}`,
    () => {
      const m = new THREE.Mesh(eggGeometry(type), type === 'or' ? GOLD_EGG_MAT : type === 'phenix' ? PHOENIX_EGG_MAT : EGG_MAT);
      m.rotation.set(0.35, 0, 0.25);
      return m;
    },
    0.45,
    0.35,
  );
export const eggPairThumb = () =>
  shot(
    'eggpair',
    () => {
      const g = new THREE.Group();
      const a = new THREE.Mesh(eggGeometry('roux'), EGG_MAT);
      const b = new THREE.Mesh(eggGeometry('blanc'), EGG_MAT);
      const s = new THREE.Box3().setFromObject(a).getSize(new THREE.Vector3());
      a.rotation.z = 0.12;
      b.position.set(s.x * 0.86, -s.y * 0.06, s.z * 0.5);
      b.rotation.z = -0.3;
      g.add(a, b);
      return g;
    },
    0.4,
    0.25,
  );

// --------------------------------------------------------- en-têtes : sur la colline ----
/** L'étal du joueur, à son niveau, ses cageots d'œufs à côté. */
export const saleScene = (level: number) =>
  shot(
    `sale:${level}`,
    () => {
      const g = new THREE.Group();
      const v = buildingModel('stand', Math.max(1, level));
      if (v.thumbOnly) v.thumbOnly.visible = true;
      g.add(v.group);
      const b = new THREE.Box3().setFromObject(v.group);
      const crate = eggCrate().scale(1.7, 1.7, 1.7);
      const put = (x: number, y: number, z: number, r: number) => {
        const m = mesh(crate);
        m.position.set(b.max.x + x, y * 0.29, b.max.z + z);
        m.rotation.y = r;
        g.add(m);
      };
      put(0.42, 0, -0.1, 0.1);
      put(0.44, 1, -0.12, -0.12);
      put(0.98, 0, 0.0, 0.3);
      return g;
    },
    0.42,
    0.3,
  );

export interface Sitter {
  breed: BreedId;
  skin?: number;
  rooster?: boolean;
}
/** L'écart entre deux volailles posées côte à côte. */
const STEP = 0.56;
/** Quelques volailles de la ferme, côte à côte. */
export const flockScene = (birds: Sitter[]) =>
  shot(
    `flock:${birds.map((b) => `${b.breed}${b.skin ?? 0}${b.rooster ? 'r' : ''}`).join(',')}`,
    () => {
      const g = new THREE.Group();
      const turn = [0.5, -0.35, 0.75, -0.7, 0.2];
      const back = [0, -0.16, 0.05, -0.12, 0.04];
      birds.forEach((b, i) => {
        const m = henModel(b.breed, b.rooster ? 'rooster' : 'hen', undefined, b.skin ?? 0);
        m.rotation.y = turn[i % 5];
        m.position.set(i * STEP, 0, back[i % 5]);
        g.add(m);
      });
      return g;
    },
    0.25,
    0.22,
  );

/** Un salarié en pied, les bras le long du corps, l'outil de son métier à la main. */
function standing(role: WorkerRole, look: number, fem?: boolean) {
  const v = createWorkerView(role, ROLES[role].outfit, look, fem);
  v.root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m && m.depthFunc === THREE.GreaterDepth) o.visible = false;
  });
  const tool = ({ farmhand: 'bucket', seller: 'basket', caretaker: 'kit', gardener: 'can' } as const)[role];
  v.tools[tool].visible = true;
  v.armL.rotation.z = 0.08;
  v.armR.rotation.z = -0.08;
  return v.root;
}
/** L'équipe de la ferme, alignée. */
export const crewScene = (crew: Array<{ role: WorkerRole; look: number; fem?: boolean }>) =>
  shot(
    `crew:${crew.map((w) => `${w.role}${w.look}${w.fem}`).join(',')}`,
    () => {
      const g = new THREE.Group();
      crew.forEach((w, i) => {
        const m = standing(w.role, w.look, w.fem);
        m.position.set(i * 0.56, 0, i % 2 ? -0.2 : 0);
        m.rotation.y = 0.3 - i * 0.12;
        g.add(m);
      });
      return g;
    },
    0.18,
    0.12,
  );

export const bankScene = () => shot('bank', () => solid([...piggy(), ...coins(7, -0.86, 0.12, 0.17), ...coins(4, -0.62, 0.46, 0.17), ...coins(2, 0.92, 0.36, 0.17), ...coins(1, -0.24, 0.6, 0.17)]), 0.3, 0.24);

export const missionScene = () =>
  shot('missions', () => solid([...cup(1.05), ...flag().map((g) => g.scale(1.25, 1.25, 1.25).translate(0.66, 0, -0.1))]), 0.12, 0.18);

/** Le podium des éleveurs, trois poules dessus. */
export const podiumScene = (breeds: [BreedId, BreedId, BreedId]) =>
  shot(
    `podium:${breeds.join(',')}`,
    () => {
      const g = new THREE.Group();
      const W = 0.56;
      const parts: Parts = [];
      const steps: Array<[number, number, number, number]> = [
        [0, 0.52, 0xf6c14b, 0xffe08a],
        [-W, 0.34, 0xc3ccd6, 0xe4e9ee],
        [W, 0.22, 0xd39a6a, 0xe9bd96],
      ];
      steps.forEach(([x, h, face, top], i) => {
        parts.push(box(W - 0.02, h, 0.56, 0xfdfaf3, [x, h / 2, 0]), box(W, 0.045, 0.6, top, [x, h + 0.02, 0]), cyl(0.09, 0.09, 0.02, 18, face, [x, h * 0.55, 0.285], [Math.PI / 2, 0, 0]));
        const hen = henModel(breeds[i]);
        const size = new THREE.Box3().setFromObject(hen).getSize(new THREE.Vector3());
        hen.scale.multiplyScalar(0.6 / size.y);
        hen.position.set(x, h + 0.043, 0);
        hen.rotation.y = [0.35, 0.8, -0.35][i];
        g.add(hen);
      });
      g.add(mesh(merge(parts)));
      return g;
    },
    0.16,
    0.18,
  );

// ------------------------------------------------------------------ menu de droite ----
/** La devanture de la boutique : store rayé, vitrine garnie, porte entrouverte sur la lumière. */
function shopfront(): Parts {
  const BLUE = 0x2f6bff;
  const NAVY = 0x1f4fd0;
  const CREAM = 0xfffaf0;
  const WOOD = 0xe0b070;
  const out: Parts = [
    box(1.3, 0.07, 0.78, 0xd8cdb8, [0, 0.035, 0.03]),
    box(1.16, 0.86, 0.56, WOOD, [0, 0.5, -0.04]),
    // le fronton et son enseigne
    box(1.24, 0.07, 0.64, NAVY, [0, 0.96, -0.04]),
    box(0.74, 0.25, 0.09, NAVY, [0, 1.1, 0.2]),
    box(0.67, 0.18, 0.1, CREAM, [0, 1.1, 0.205]),
    // la porte
    box(0.36, 0.62, 0.03, NAVY, [0.34, 0.38, 0.245]),
    box(0.26, 0.5, 0.035, 0xffe9a8, [0.34, 0.39, 0.25]),
    sph(0.028, 10, 8, GOLD, [0.22, 0.37, 0.28]),
    // la vitrine
    box(0.6, 0.46, 0.03, CREAM, [-0.2, 0.42, 0.245]),
    box(0.52, 0.38, 0.035, 0xbfe3ff, [-0.2, 0.42, 0.25]),
    box(0.66, 0.05, 0.13, CREAM, [-0.2, 0.18, 0.3]),
    // ce qu'elle présente : un œuf, un sac de grain, une caisse
    sph(0.075, 14, 10, 0xe9b98a, [-0.36, 0.3, 0.29], [1, 1.28, 0.7]),
    box(0.13, 0.17, 0.05, 0xf2c14e, [-0.19, 0.3, 0.29]),
    box(0.14, 0.12, 0.05, 0xc98a4b, [-0.02, 0.27, 0.29]),
  ];
  // l'œuf de l'enseigne
  out.push(sph(0.062, 14, 10, 0xf0a94e, [0, 1.1, 0.25], [1, 1.25, 0.5]));
  // le store : des lés bleus et crème, qui finissent en festons
  const n = 7;
  const w = 1.26 / n;
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? CREAM : BLUE;
    const x = -0.63 + (i + 0.5) * w;
    out.push(box(w + 0.002, 0.035, 0.44, c, [x, 0.82, 0.41], [0.5, 0, 0]));
    out.push(cyl(w / 2, w / 2, 0.03, 16, c, [x, 0.715, 0.6], [Math.PI / 2, 0, 0]));
  }
  return out;
}

/** La vente : une boîte d'œufs bien garnie, et la pièce qu'elle rapporte. */
function eggsForCash(): Parts {
  const PULP = 0x7fa9c9;
  const LIP = 0x9cc0da;
  const out: Parts = [box(1.02, 0.2, 0.62, PULP, [0, 0.12, 0]), box(1.1, 0.05, 0.7, LIP, [0, 0.235, 0]), box(0.94, 0.04, 0.54, 0x5f8bad, [0, 0.245, 0])];
  // les alvéoles, qui bombent sous la boîte
  for (let i = 0; i < 3; i++) for (const z of [-0.16, 0.16]) out.push(cyl(0.165, 0.12, 0.23, 14, PULP, [-0.33 + i * 0.33, 0.115, z * 1.06]));
  const tint = [0xfaf3e6, 0xd89a63, 0xf0cfa6, 0xd89a63, 0xfaf3e6, 0xd89a63];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) out.push(sph(0.158, 18, 14, tint[i * 2 + j], [-0.33 + i * 0.33, 0.37, -0.155 + j * 0.31], [1, 1.28, 1]));
  // la pièce, debout devant la boîte
  const at = (z: number): V3 => [0.36, 0.27, 0.56 + z];
  const face: V3 = [Math.PI / 2, 0, 0];
  out.push(cyl(0.27, 0.27, 0.06, 30, GOLD_DARK, at(0), face), cyl(0.25, 0.25, 0.066, 30, GOLD, at(0), face), cyl(0.195, 0.195, 0.074, 30, GOLD_LIGHT, at(0), face));
  out.push(plate(starShape(0.125, 0.057), 0.014, GOLD_DARK, at(0.04), [0, 0, 0], 0.004));
  return out;
}

/** Les missions : un grand fanion étoilé qui flotte sur sa butte. */
function pennant(): Parts {
  const W = 0.86;
  const H = 0.56;
  const wave = (u: number) => Math.sin(u * 5.2 + 0.5) * 0.06 * Math.min(1, u * 3);
  const cloth = new THREE.BoxGeometry(W, H, 0.03, 28, 1, 1);
  const pos = cloth.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / W + 0.5;
    pos.setZ(i, pos.getZ(i) + wave(u));
    pos.setY(i, pos.getY(i) * (1 - u * 0.1) + Math.sin(u * 4.6) * 0.025);
  }
  cloth.computeVertexNormals();
  return [
    sph(0.3, 20, 10, 0x86c653, [0, 0.02, 0], [1.3, 0.42, 1.1]),
    cyl(0.038, 0.045, 1.24, 14, 0xf3eee2, [0, 0.66, 0]),
    sph(0.075, 14, 10, GOLD, [0, 1.31, 0]),
    finalizeExport(cloth, 0x4a80ff, [W / 2 + 0.03, 0.95, 0]),
    plate(starShape(0.17, 0.076), 0.02, 0xffe08a, [W * 0.48, 0.965, 0.052], [0, 0.32, 0], 0.006),
  ];
}

export const shopfrontThumb = () => shot('shopfront', () => solid(shopfront()), 0.42, 0.24);
export const salesThumb = () => shot('sales', () => solid(eggsForCash()), 0.32, 0.4);
export const pennantThumb = () => shot('pennant', () => solid(pennant()), 0.2, 0.16);
/** Deux salariés en buste, l'un derrière l'autre. */
export const duoThumb = () =>
  snapshot(
    'page:duo',
    () => {
      const g = new THREE.Group();
      const add = (role: WorkerRole, look: number, fem: boolean, x: number, z: number, ry: number) => {
        const v = createWorkerView(role, ROLES[role].outfit, look, fem);
        v.armL.rotation.z = 0.06;
        v.armR.rotation.z = -0.06;
        v.root.position.set(x, 0, z);
        v.root.rotation.y = ry;
        g.add(bare(v.root));
      };
      add('seller', 3, true, 0.145, -0.14, -0.12);
      add('farmhand', 1, false, -0.075, 0.08, 0.3);
      return g;
    },
    { yaw: 0, elev: 0.1, frame: { y: 0.945, r: 0.255 } },
  );

// ------------------------------------------------------------------- notifications ----
/** Un modèle de la ferme, sans sa silhouette « rayons X » (elle ne sert qu'à le repérer derrière un mur). */
export function bare(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m && m.depthFunc === THREE.GreaterDepth) o.visible = false;
  });
  return root;
}
/** Le renard et le loup à l'arrêt, tête tournée vers nous ; la buse en vol, ailes levées. */
export const predatorPortrait = (species: PredatorSpecies) =>
  shot(
    `predator:${species}`,
    () => {
      const v = createPredatorView(species);
      if (species === 'hawk') {
        v.wings[0].rotation.z = 0.6;
        v.wings[1].rotation.z = -0.6;
        v.body.rotation.x = -0.2;
      } else {
        v.head.rotation.y = 0.35;
        v.tail.rotation.x = 0.35;
      }
      return bare(v.root);
    },
    species === 'hawk' ? 0.55 : 0.85,
    species === 'hawk' ? 0.32 : 0.2,
  );
export const boarPortrait = () => shot('boar', () => boarModel(false).root, 0.95, 0.2);
export const deerPortrait = () => shot('deer', () => deerModel(false).root, 0.95, 0.16);

/** Un voisin en visite : il lève la main pour dire bonjour. */
export const waverPortrait = () =>
  shot(
    'waver',
    () => {
      const v = createWorkerView('farmhand', ROLES.farmhand.outfit, 3);
      v.armL.rotation.z = 2.55;
      v.armR.rotation.z = -0.08;
      v.head.rotation.y = 0.1;
      return bare(v.root);
    },
    0.35,
    0.1,
  );

/** Le chronomètre du temps ×2 : boîtier doré, cadran blanc, un quart de tour déjà parcouru. */
function stopwatch(): Parts {
  const out: Parts = [
    cyl(0.5, 0.5, 0.2, 40, GOLD, [0, 0.52, 0], [Math.PI / 2, 0, 0]),
    cyl(0.43, 0.43, 0.22, 40, 0xfffdf6, [0, 0.52, 0], [Math.PI / 2, 0, 0]),
    cyl(0.07, 0.08, 0.13, 16, GOLD_DARK, [0, 1.07, 0]),
    cyl(0.12, 0.12, 0.08, 20, 0x2f6bff, [0, 1.16, 0]),
    cyl(0.05, 0.05, 0.13, 12, GOLD_DARK, [0.37, 0.93, 0], [0, 0, -0.76]),
    // le quart parcouru, en bleu
    plate(slice(0.38, Math.PI / 2, 0), 0.006, 0x8fb2ff, [0, 0.52, 0.112], [0, 0, 0], 0),
    box(0.035, 0.36, 0.014, 0xe5484d, [0, 0.68, 0.122]),
    box(0.3, 0.035, 0.014, 0x17324d, [0.13, 0.52, 0.122]),
    cyl(0.05, 0.05, 0.03, 16, 0x17324d, [0, 0.52, 0.12], [Math.PI / 2, 0, 0]),
  ];
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6;
    const big = k % 3 === 0;
    out.push(box(big ? 0.035 : 0.022, big ? 0.08 : 0.05, 0.01, 0x6b7b90, [Math.sin(a) * 0.37, 0.52 + Math.cos(a) * 0.37, 0.113], [0, 0, -a]));
  }
  return out;
}
/** Une part de disque, de l'angle `from` à l'angle `to` (radians, sens des aiguilles d'une montre). */
function slice(R: number, from: number, to: number) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.absarc(0, 0, R, from, to, true);
  s.closePath();
  return s;
}
export const boostThumb = () => shot('boost', () => solid(stopwatch()), 0.35, 0.12);

/** Un panneau planté dans le pré, pour les messages qui ne parlent de personne : attention, ou à savoir. */
function sign(kind: 'warn' | 'info' | 'good'): Parts {
  const out: Parts = [cyl(0.045, 0.05, 0.75, 10, 0xb07a45, [0, 0.36, -0.03]), sph(0.2, 14, 8, 0x86c653, [0, 0.03, 0], [1.25, 0.4, 1.1])];
  const y = 0.94;
  if (kind === 'warn') {
    const tri = (r: number) => {
      const s = new THREE.Shape();
      for (let k = 0; k < 3; k++) {
        const a = Math.PI / 2 + (k * Math.PI * 2) / 3;
        if (k === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      s.closePath();
      return s;
    };
    out.push(plate(tri(0.46), 0.05, 0xe5484d, [0, y - 0.06, 0], [0, 0, 0], 0.05), plate(tri(0.33), 0.06, 0xffd968, [0, y - 0.06, 0.03], [0, 0, 0], 0.03));
    out.push(box(0.075, 0.24, 0.03, 0x3a2a12, [0, y - 0.02, 0.1]), cyl(0.046, 0.046, 0.03, 14, 0x3a2a12, [0, y - 0.21, 0.1], [Math.PI / 2, 0, 0]));
    return out;
  }
  const c = kind === 'good' ? 0x3fae63 : 0x3f7bff;
  out.push(cyl(0.44, 0.44, 0.08, 36, 0xffffff, [0, y, 0], [Math.PI / 2, 0, 0]), cyl(0.38, 0.38, 0.1, 36, c, [0, y, 0], [Math.PI / 2, 0, 0]));
  if (kind === 'good') out.push(box(0.09, 0.2, 0.03, 0xffffff, [-0.115, y - 0.06, 0.06], [0, 0, 0.78]), box(0.09, 0.37, 0.03, 0xffffff, [0.065, y + 0.005, 0.06], [0, 0, -0.72]));
  else out.push(box(0.1, 0.27, 0.03, 0xffffff, [0, y - 0.07, 0.06]), cyl(0.06, 0.06, 0.03, 16, 0xffffff, [0, y + 0.17, 0.06], [Math.PI / 2, 0, 0]));
  return out;
}
export const signThumb = (kind: 'warn' | 'info' | 'good') => shot(`sign:${kind}`, () => solid(sign(kind)), 0.3, 0.12);

/** Ce qui annonce chaque saison : des tulipes, un soleil, une citrouille, un bonhomme de neige. */
const SEASON_ART: Record<SeasonId, () => Parts> = {
  printemps: () => {
    const out: Parts = [];
    const tulip = (x: number, z: number, h: number, color: number, lean: number) => {
      out.push(cyl(0.022, 0.026, h, 8, 0x5fa83f, [x + lean * h * 0.5, h / 2, z], [0, 0, -lean]));
      const X = x + lean * h;
      for (let k = 0; k < 5; k++) {
        const a = (k * Math.PI * 2) / 5;
        out.push(sph(0.075, 10, 8, color, [X + Math.cos(a) * 0.05, h + 0.06, z + Math.sin(a) * 0.05], [0.8, 1.75, 0.8]));
      }
      out.push(sph(0.06, 8, 6, 0xffd968, [X, h + 0.09, z]));
      for (const s of [1, -1]) out.push(sph(0.06, 8, 6, 0x74bd4e, [x + s * 0.075, h * 0.36, z + 0.02], [0.5, 3, 0.28], [0, 0, -s * 0.42]));
    };
    tulip(0, 0.05, 0.62, 0xff6f91, 0);
    tulip(-0.26, -0.04, 0.46, 0xffc94d, -0.16);
    tulip(0.27, -0.02, 0.5, 0xb37bea, 0.16);
    return out;
  },
  ete: () => {
    const out: Parts = [sph(0.36, 26, 18, 0xffcf4a, [0, 0.62, 0]), sph(0.3, 20, 14, 0xffe08a, [0, 0.66, 0.1])];
    for (let k = 0; k < 10; k++) {
      const a = (k * Math.PI * 2) / 10;
      out.push(cone(0.085, 0.2, 10, 0xffb52e, [Math.cos(a) * 0.52, 0.62 + Math.sin(a) * 0.52, 0], [0, 0, a - Math.PI / 2]));
    }
    return out;
  },
  automne: () => {
    const out: Parts = [cyl(0.05, 0.075, 0.18, 8, 0x6f8f3a, [0.02, 0.6, 0], [0, 0, -0.18]), sph(0.07, 8, 6, 0x7fa544, [0.14, 0.55, 0.08], [1.5, 0.3, 1])];
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI * 2) / 8;
      out.push(sph(0.25, 14, 12, k % 2 ? 0xf08a2c : 0xe57a1c, [Math.cos(a) * 0.2, 0.28, Math.sin(a) * 0.2], [0.85, 1.12, 0.85]));
    }
    return out;
  },
  hiver: () => [
    sph(0.31, 22, 16, 0xfafdff, [0, 0.27, 0]),
    sph(0.23, 20, 14, 0xfafdff, [0, 0.66, 0]),
    sph(0.17, 18, 12, 0xfafdff, [0, 0.96, 0]),
    cyl(0.18, 0.18, 0.07, 18, 0xe5484d, [0, 0.83, 0]),
    box(0.075, 0.23, 0.045, 0xe5484d, [0.11, 0.72, 0.18], [-0.15, 0, 0.12]),
    cone(0.032, 0.17, 8, 0xf08a2c, [0, 0.95, 0.23], [Math.PI / 2, 0, 0]),
    sph(0.022, 8, 6, 0x2b2b31, [0.062, 1.01, 0.15]),
    sph(0.022, 8, 6, 0x2b2b31, [-0.062, 1.01, 0.15]),
    ...[0.76, 0.62].map((y) => sph(0.024, 8, 6, 0x2b2b31, [0, y, 0.225])),
    cyl(0.21, 0.21, 0.025, 20, 0x2f3a55, [0, 1.09, 0]),
    cyl(0.13, 0.14, 0.18, 18, 0x2f3a55, [0, 1.19, 0]),
    cyl(0.143, 0.146, 0.04, 18, 0xe5484d, [0, 1.13, 0]),
    ...[1, -1].map((s) => cyl(0.014, 0.02, 0.36, 6, 0x7a4c2c, [s * 0.34, 0.76, 0], [0, 0, -s * 1.05])),
  ],
};
export const seasonThumb = (id: SeasonId) => shot(`season:${id}`, () => solid(SEASON_ART[id]()), 0.35, 0.16);
