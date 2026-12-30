// Images 3D de Cocotte War : les deux coqs face à face, les préparatifs de l'arsenal et les coups spéciaux.
import * as THREE from 'three';
import { ROLES } from '../config/staff';
import type { ArsenalId, PowerId } from '../war/rules';
import { box, cone, cyl, merge, mesh, sph } from './geo';
import { ADULT_STAGE, EGG_ROT_MAT, HEN_MAT, HenBatch, createHenView, createWorkerView, eggGeometry, henGeometry, type HenKind } from './models';
import { bare, cup, flag, predatorPortrait } from './pageThumbs';
import { sackThumb, snapshot } from './thumbs';
import type { BreedId } from '../sim/types';

const shot = (key: string, build: () => THREE.Object3D, yaw = 0.6, elev = 0.3) => snapshot(`war:${key}`, build, { yaw, elev, tight: true });

/** Une volaille dans la pose voulue. */
function bird(breed: BreedId, kind: HenKind, pose: (v: ReturnType<typeof createHenView>) => void) {
  const v = createHenView(breed, 7);
  v.eyeOpen = 1;
  pose(v);
  const b = new HenBatch(henGeometry(breed, kind, ADULT_STAGE), 1);
  b.begin();
  b.push(v);
  b.end();
  // (la photo se cadre sur de vrais morceaux : chaque instance devient un objet)
  const g = new THREE.Group();
  for (const m of b.meshes())
    for (let i = 0; i < m.count; i++) {
      const part = new THREE.Mesh(m.geometry, HEN_MAT);
      m.getMatrixAt(i, part.matrix);
      part.matrix.decompose(part.position, part.quaternion, part.scale);
      g.add(part);
    }
  return g;
}
const charge = (v: ReturnType<typeof createHenView>) => {
  v.bodyPivot.rotation.x = -0.28;
  v.headPivot.rotation.x = 0.3;
  v.wingL.rotation.z = -1.15;
  v.wingR.rotation.z = 1.15;
  v.legL.rotation.x = -0.8;
  v.legR.rotation.x = 0.25;
};

/** Deux coqs qui se sautent dessus. */
export const clashThumb = () =>
  shot(
    'clash',
    () => {
      const g = new THREE.Group();
      const a = bird('rousse', 'rooster', charge);
      const b = bird('sussex', 'rooster', charge);
      a.position.set(-0.21, 0.07, 0);
      a.rotation.y = Math.PI / 2 - 0.35;
      b.position.set(0.21, 0, 0);
      b.rotation.y = -Math.PI / 2 + 0.35;
      g.add(a, b);
      return g;
    },
    0,
    0.16,
  );

/** La victoire : le coq de la ferme chante sur sa caisse, la coupe à côté de lui. */
export const victoryScene = (breed: BreedId) =>
  shot(
    `victory:${breed}`,
    () => {
      const g = new THREE.Group();
      const cock = bird(breed, 'rooster', (v) => {
        v.bodyPivot.rotation.x = -0.3;
        v.headPivot.rotation.x = -0.5;
        v.wingL.rotation.z = -0.95;
        v.wingR.rotation.z = 0.95;
      });
      cock.position.set(-0.16, 0.2, 0);
      cock.rotation.y = 0.5;
      const prize = mesh(merge(cup(0.42)));
      prize.position.set(0.3, 0, 0.12);
      g.add(mesh(merge([box(0.46, 0.18, 0.4, 0xc08a52, [-0.16, 0.1, 0]), box(0.5, 0.03, 0.44, 0xd9a86c, [-0.16, 0.195, 0]), box(0.47, 0.03, 0.41, 0x8f6236, [-0.16, 0.1, 0])])), cock, prize);
      return g;
    },
    0.2,
    0.14,
  );
/** La défaite : la poule de la ferme, tête basse, son casque par terre et un drapeau blanc. */
export const defeatScene = (breed: BreedId) =>
  shot(
    `defeat:${breed}`,
    () => {
      const g = new THREE.Group();
      const hen = bird(breed, 'hen', (v) => {
        v.headPivot.rotation.x = 0.55;
        v.bodyPivot.rotation.x = 0.08;
      });
      hen.rotation.y = 0.6;
      const white = mesh(merge(flag(0xffffff).map((p) => p.scale(0.52, 0.52, 0.52))));
      white.position.set(-0.3, 0, -0.1);
      const hat = helmet();
      hat.scale.setScalar(0.24);
      hat.position.set(0.32, 0.05, 0.14);
      hat.rotation.set(0.25, 0.4, -0.75);
      g.add(white, hen, hat);
      return g;
    },
    0.15,
    0.14,
  );

/** Un casque rond, sa jugulaire et la fente pour la crête. */
function helmet() {
  const steel = 0x7f8f74;
  const dark = 0x5f6d57;
  return mesh(
    merge([
      sph(0.42, 24, 14, steel, [0, 0.14, 0], [1, 0.82, 1.1]),
      cyl(0.47, 0.5, 0.07, 28, dark, [0, 0.03, 0], [0, 0, 0]),
      box(0.05, 0.05, 0.62, dark, [0, 0.47, 0]),
      box(0.05, 0.2, 0.34, 0xe5383b, [0, 0.56, 0]),
      sph(0.09, 10, 8, 0xe5383b, [0, 0.67, 0.12]),
      sph(0.09, 10, 8, 0xe5383b, [0, 0.69, 0]),
      sph(0.08, 10, 8, 0xe5383b, [0, 0.65, -0.12]),
    ]),
  );
}
/** Un poulailler derrière ses plaques et ses sacs de sable. */
function bunker() {
  const out: THREE.BufferGeometry[] = [
    box(1.1, 0.62, 0.8, 0xc2563f, [0, 0.31, 0]),
    box(0.92, 0.09, 0.98, 0x5d6470, [-0.29, 0.79, 0], [0, 0, 0.52]),
    box(0.92, 0.09, 0.98, 0x5d6470, [0.29, 0.79, 0], [0, 0, -0.52]),
    box(0.3, 0.34, 0.04, 0x3c2a20, [0, 0.2, 0.41]),
    box(0.3, 0.42, 0.05, 0x9aa3ad, [-0.38, 0.32, 0.42]),
    box(0.3, 0.42, 0.05, 0x9aa3ad, [0.38, 0.32, 0.42]),
  ];
  for (const x of [-0.38, 0.38]) for (const [a, b] of [[-0.11, 0.16], [0.11, 0.16], [-0.11, 0.48], [0.11, 0.48]]) out.push(sph(0.022, 8, 6, 0x5d6470, [x + a, b, 0.45]));
  for (let r = 0; r < 2; r++) for (let i = 0; i < 6 - r; i++) out.push(sph(0.13, 12, 8, i % 2 ? 0xd9c08a : 0xceb27a, [-0.6 + r * 0.12 + i * 0.24, 0.07 + r * 0.12, 0.66], [1.05, 0.58, 0.75]));
  return mesh(merge(out));
}
/** Une boîte de cartouches ouverte. */
function shells() {
  const out: THREE.BufferGeometry[] = [box(0.86, 0.3, 0.52, 0x4a80ff, [0, 0.15, 0]), box(0.78, 0.02, 0.44, 0x2b3c66, [0, 0.305, 0]), box(0.5, 0.14, 0.01, 0xffffff, [0, 0.15, 0.263])];
  const one = (x: number, y: number, z: number, r: [number, number, number] = [0, 0, 0]) => {
    const g = merge([cyl(0.062, 0.062, 0.26, 14, 0xe5383b, [0, 0.17, 0]), cyl(0.067, 0.067, 0.08, 14, 0xf6c14b, [0, 0.03, 0]), cyl(0.05, 0.062, 0.02, 14, 0xc92f33, [0, 0.31, 0])]);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(1, 1, 1)));
    out.push(g);
  };
  for (let i = 0; i < 5; i++) for (const z of [-0.11, 0.11]) one(-0.3 + i * 0.15, 0.22, z);
  one(0.56, 0.065, 0.3, [Math.PI / 2, 0, 0.5]);
  one(0.3, 0.065, 0.46, [Math.PI / 2, 0, -0.9]);
  return mesh(merge(out));
}
/** Un poulet d'entraînement en paille sur son piquet. */
function dummy() {
  return mesh(
    merge([
      cyl(0.045, 0.055, 0.62, 10, 0x9a7449, [0, 0.31, 0]),
      sph(0.09, 12, 8, 0x86c653, [0, 0.02, 0], [2.6, 0.5, 2.6]),
      sph(0.31, 18, 12, 0xe3bf62, [0, 0.78, 0], [1, 0.95, 1.18]),
      cyl(0.315, 0.315, 0.05, 22, 0xb5493a, [0, 0.78, 0]),
      sph(0.17, 14, 10, 0xe9c971, [0, 1.13, 0.22]),
      cone(0.055, 0.15, 8, 0xe88b2e, [0, 1.12, 0.43], [Math.PI / 2, 0, 0]),
      sph(0.028, 8, 6, 0x1f2430, [0.1, 1.17, 0.34]),
      sph(0.028, 8, 6, 0x1f2430, [-0.1, 1.17, 0.34]),
      box(0.04, 0.12, 0.2, 0xe5383b, [0, 1.31, 0.2]),
      cone(0.13, 0.34, 8, 0xd9ae4c, [0, 0.95, -0.38], [-0.9, 0, 0]),
    ]),
  );
}

export const ARSENAL_ART: Record<ArsenalId, () => string> = {
  training: () => shot('training', dummy, 0.7, 0.16),
  armour: () => shot('armour', helmet, 0.75, 0.28),
  rifles: () => shot('rifles', shells, 0.5, 0.42),
  walls: () => shot('walls', bunker, 0.55, 0.32),
  barn: () => sackThumb('bigbag', true),
};

export const POWER_ART: Record<PowerId, () => string> = {
  eggs: () =>
    shot(
      'eggs',
      () => {
        const g = new THREE.Group();
        const geo = eggGeometry('blanc');
        for (const [x, y, z, r] of [[-0.09, 0.12, 0, 0.35], [0.08, 0.16, 0.02, -0.3], [0.0, 0.02, 0.06, 0.1]]) {
          const m = new THREE.Mesh(geo, EGG_ROT_MAT);
          m.position.set(x, y, z);
          m.rotation.z = r;
          g.add(m);
        }
        return g;
      },
      0.2,
      0.2,
    ),
  crow: () =>
    shot(
      'crow',
      () =>
        bird('rousse', 'rooster', (v) => {
          v.bodyPivot.rotation.x = -0.3;
          v.headPivot.rotation.x = -0.55;
          v.wingL.rotation.z = -0.7;
          v.wingR.rotation.z = 0.7;
        }),
      0.8,
      0.14,
    ),
  grain: () => sackThumb('medium', true),
  fox: () => predatorPortrait('fox'),
};

/** Un commis qui épaule. */
export const gunnerThumb = () =>
  shot(
    'gunner',
    () => {
      const v = createWorkerView('farmhand', ROLES.farmhand.outfit, 1);
      for (const t of Object.values(v.tools)) t.visible = false;
      v.tools.rifle.visible = true;
      v.armR.rotation.set(-Math.PI / 2 + 0.08, 0, 0.12);
      v.armL.rotation.set(-Math.PI / 2 + 0.2, 0, -0.42);
      return bare(v.root);
    },
    0.7,
    0.12,
  );
