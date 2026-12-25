// Les blasons de ferme : quatre écussons en relief, chacun sa forme, son décor et son héros. Les animaux
// sont ceux du jeu (la même poule, le même coq, le même renard), photographiés comme le reste des images.
import * as THREE from 'three';
import type { CrestId } from '../config/crests';
import { cone, cyl, finalizeExport, merge, mesh, sph, type V3 } from './geo';
import { HEN_MAT } from './models';
import { bare } from './pageThumbs';
import { createPredatorView } from './predatorModels';
import { henModel, snapshot } from './thumbs';

type P2 = [number, number];
type Parts = THREE.BufferGeometry[];

const GOLD = 0xf2b93b;
const GOLD_LIGHT = 0xffdc7a;

// ------------------------------------------------------------------ Les formes ----
/** Le contour de chaque écu, à droite de haut en bas ; la gauche est son reflet. */
const OUTLINES: Record<CrestId, (s: THREE.Shape, k: number) => void> = {
  // l'écu français, au chef droit
  poule: (s, k) => {
    s.moveTo(-0.62 * k, 0.68 * k);
    s.lineTo(0.62 * k, 0.68 * k);
    s.lineTo(0.62 * k, -0.02 * k);
    s.bezierCurveTo(0.62 * k, -0.46 * k, 0.3 * k, -0.62 * k, 0, -0.8 * k);
    s.bezierCurveTo(-0.3 * k, -0.62 * k, -0.62 * k, -0.46 * k, -0.62 * k, -0.02 * k);
  },
  // l'écu en goutte, tout rond en haut
  oeuf: (s, k) => {
    s.moveTo(0, 0.72 * k);
    s.bezierCurveTo(0.38 * k, 0.72 * k, 0.68 * k, 0.46 * k, 0.68 * k, 0.1 * k);
    s.bezierCurveTo(0.68 * k, -0.34 * k, 0.3 * k, -0.56 * k, 0, -0.8 * k);
    s.bezierCurveTo(-0.3 * k, -0.56 * k, -0.68 * k, -0.34 * k, -0.68 * k, 0.1 * k);
    s.bezierCurveTo(-0.68 * k, 0.46 * k, -0.38 * k, 0.72 * k, 0, 0.72 * k);
  },
  // l'écu suisse, au bord échancré
  coq: (s, k) => {
    s.moveTo(-0.66 * k, 0.72 * k);
    s.quadraticCurveTo(-0.3 * k, 0.56 * k, 0, 0.74 * k);
    s.quadraticCurveTo(0.3 * k, 0.56 * k, 0.66 * k, 0.72 * k);
    s.lineTo(0.66 * k, -0.04 * k);
    s.bezierCurveTo(0.64 * k, -0.5 * k, 0.26 * k, -0.64 * k, 0, -0.82 * k);
    s.bezierCurveTo(-0.26 * k, -0.64 * k, -0.64 * k, -0.5 * k, -0.66 * k, -0.04 * k);
    s.lineTo(-0.66 * k, 0.72 * k);
  },
  // l'écu de tournoi, aux coins coupés
  renard: (s, k) => {
    s.moveTo(-0.4 * k, 0.74 * k);
    s.lineTo(0.4 * k, 0.74 * k);
    s.lineTo(0.66 * k, 0.48 * k);
    s.lineTo(0.66 * k, -0.2 * k);
    s.lineTo(0, -0.8 * k);
    s.lineTo(-0.66 * k, -0.2 * k);
    s.lineTo(-0.66 * k, 0.48 * k);
    s.closePath();
  },
};
const outline = (id: CrestId, k: number) => {
  const s = new THREE.Shape();
  OUTLINES[id](s, k);
  return s;
};
const FIELD = 0.885;
const Z = 0.035;

const slab = (shape: THREE.Shape, depth: number, color: number, z: number, bevel = 0) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 24 });
  return finalizeExport(g, color, [0, 0, z]);
};

/** L'écu : un cadre épais et poli, le champ en creux. */
function shield(id: CrestId, rim: number, field: number): Parts {
  const ring = outline(id, 1);
  ring.holes.push(new THREE.Path(outline(id, FIELD).getPoints(24).reverse()));
  return [slab(ring, 0.1, rim, -0.04, 0.045), slab(outline(id, 0.93), 0.05, field, Z - 0.05)];
}

/** Une forme posée à plat sur le champ, coupée net sous le cadre. */
function inlay(id: CrestId, pts: P2[], color: number, z: number, depth = 0.012): THREE.BufferGeometry | null {
  // (la découpe veut un contour convexe : on oublie l'échancrure du haut de l'écu suisse)
  const all = outline(id, FIELD + 0.025).getPoints(24);
  const edge = id === 'coq' ? all.filter((p) => p.y < 0.2 || Math.abs(p.x) > 0.59).map((p) => (p.y > 0.2 ? new THREE.Vector2(p.x, 0.56) : p)) : all;
  let area = 0;
  edge.forEach((a, i) => {
    const b = edge[(i + 1) % edge.length];
    area += a.x * b.y - b.x * a.y;
  });
  const dir = Math.sign(area);
  let out = pts;
  for (let i = 0; i < edge.length && out.length; i++) {
    const a = edge[i];
    const b = edge[(i + 1) % edge.length];
    if (Math.hypot(b.x - a.x, b.y - a.y) < 1e-6) continue;
    const side = (p: P2) => dir * ((b.x - a.x) * (p[1] - a.y) - (b.y - a.y) * (p[0] - a.x));
    const next: P2[] = [];
    out.forEach((p, k) => {
      const q = out[(k + 1) % out.length];
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) next.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        next.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    });
    out = next;
  }
  if (out.length < 3) return null;
  return slab(new THREE.Shape(out.map(([x, y]) => new THREE.Vector2(x, y))), depth, color, z);
}
const disc = (x: number, y: number, r: number, n = 48): P2[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r]);
/** Des rayons qui partent d'un point. */
const rays = (id: CrestId, x: number, y: number, n: number, share: number, color: number, z: number) =>
  Array.from({ length: n }, (_, i) => {
    const a = Math.PI / 2 + (i / n) * Math.PI * 2;
    const h = (Math.PI / n) * share;
    return inlay(id, [[x, y], [x + Math.cos(a - h) * 3, y + Math.sin(a - h) * 3], [x + Math.cos(a + h) * 3, y + Math.sin(a + h) * 3]], color, z);
  }).filter((g): g is THREE.BufferGeometry => !!g);
/** Une colline : tout ce qui est sous une ligne courbe. */
const hill = (id: CrestId, y: number, rise: number, color: number, z: number, lean = 0) => {
  const top: P2[] = Array.from({ length: 21 }, (_, i) => {
    const u = i / 10 - 1;
    return [u, y + rise * (1 - u * u) + lean * u];
  });
  return inlay(id, [[-1, -1], ...top, [1, -1]], color, z, 0.03);
};
const keep = (list: Array<THREE.BufferGeometry | null>) => list.filter((g): g is THREE.BufferGeometry => !!g);

const place = (o: THREE.Object3D, p: V3, k: number, ry = 0) => {
  o.position.set(...p);
  o.scale.multiplyScalar(k);
  o.rotation.y = ry;
  return o;
};

// ----------------------------------------------------------------- Les héros ----
/** La Reine : une poule blanche couronnée, sur un champ rouge rayonnant. */
function queen() {
  const id = 'poule';
  const g = new THREE.Group();
  g.add(mesh(merge([...shield(id, GOLD, 0xbf1a2b), ...rays(id, 0, -0.05, 12, 0.92, 0xdd3441, Z), ...keep([hill(id, -0.56, 0.12, 0xffd05c, Z + 0.01), hill(id, -0.64, 0.12, 0xe9a836, Z + 0.03)])])));
  const hen = henModel('leghorn');
  // la couronne : un bandeau, son velours, cinq pointes perlées ; elle ceint la tête, la crête au milieu
  const crown: Parts = [cyl(0.066, 0.06, 0.036, 28, GOLD, [0, 0, 0]), cyl(0.069, 0.069, 0.01, 28, GOLD_LIGHT, [0, -0.014, 0]), sph(0.06, 18, 10, 0xb3202e, [0, 0.014, 0], [1, 0.42, 1])];
  for (let i = 0; i < 7; i++) {
    const a = ((i + 0.5) / 7) * Math.PI * 2;
    crown.push(cone(0.024, 0.062, 4, GOLD, [Math.sin(a) * 0.061, 0.044, Math.cos(a) * 0.061]), sph(0.0125, 10, 8, i % 2 ? 0xfff6de : 0x4aa3f0, [Math.sin(a) * 0.063, 0.08, Math.cos(a) * 0.063]));
  }
  const cr = new THREE.Mesh(merge(crown), HEN_MAT);
  cr.position.set(0, 0.522, 0.158);
  cr.rotation.x = -0.1;
  cr.scale.setScalar(1.12);
  hen.add(cr);
  g.add(place(hen, [-0.05, -0.6, 0.42], 2.2, 0.72));
  return g;
}

/** L'Œuf volant : un œuf d'or qui déploie ses ailes dans le ciel. */
function wingedEgg() {
  const id = 'oeuf';
  const g = new THREE.Group();
  const clouds: Parts = [];
  for (const [x, y, r] of [
    [-0.3, -0.36, 0.13],
    [-0.14, -0.42, 0.16],
    [0.06, -0.46, 0.17],
    [0.24, -0.38, 0.14],
    [0, -0.6, 0.12],
  ])
    clouds.push(sph(r, 18, 12, 0xffffff, [x, y, Z + 0.02], [1, 0.8, 0.4]));
  g.add(mesh(merge([...shield(id, 0xf7f9fd, 0x3a92f2), ...rays(id, 0, 0, 10, 0.8, 0x62aef8, Z)])));
  g.add(new THREE.Mesh(merge(clouds), HEN_MAT));
  const pts = Array.from({ length: 29 }, (_, i) => {
    const a = (i / 28) * Math.PI;
    return new THREE.Vector2(Math.max(0, Math.sin(a) * (0.235 + 0.035 * Math.cos(a))), -Math.cos(a) * 0.32);
  });
  const egg = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), new THREE.MeshPhongMaterial({ color: 0xffbf2e, specular: 0xfff3c0, shininess: 55, emissive: 0x5a3600 }));
  egg.position.set(0, 0.02, 0.32);
  egg.rotation.z = -0.1;
  g.add(egg);
  // une aile : trois rangs de plumes en éventail, les plus longues derrière
  const wing: Parts = [];
  const row = (n: number, len: number, a0: number, a1: number, z: number, wide: number, c0: number, c1: number) => {
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const a = a0 + (a1 - a0) * u;
      const L = len * (1 - u * 0.42);
      wing.push(sph(1, 14, 10, i % 2 ? c1 : c0, [Math.cos(a) * L * 0.5, Math.sin(a) * L * 0.5, z - i * 0.008], [L * 0.54, wide, 0.028], [0, 0, a]));
    }
  };
  row(7, 0.78, 1.0, -0.72, 0, 0.075, 0xffffff, 0xdfe9f7);
  row(6, 0.52, 0.94, -0.62, 0.05, 0.066, 0xf3f7fd, 0xffffff);
  row(4, 0.3, 0.84, -0.5, 0.1, 0.06, 0xffffff, 0xe8eff9);
  const geo = merge(wing);
  for (const s of [1, -1]) {
    const w = new THREE.Mesh(s > 0 ? geo : geo.clone().rotateY(Math.PI), HEN_MAT);
    w.position.set(s * 0.17, 0.08, 0.26);
    g.add(w);
  }
  return g;
}

/** Le Réveille-matin : un coq qui chante devant le soleil levant. */
function rooster() {
  const id = 'coq';
  const g = new THREE.Group();
  g.add(
    mesh(
      merge([
        ...shield(id, 0xf0913c, 0x14708a),
        ...rays(id, 0, -0.06, 16, 0.92, 0x2391ab, Z),
        ...keep([inlay(id, disc(0, -0.06, 0.5), 0xffa53d, Z + 0.012), inlay(id, disc(0, -0.06, 0.41), 0xffd95e, Z + 0.024), hill(id, -0.54, 0.13, 0x7cc653, Z + 0.035, -0.04), hill(id, -0.64, 0.1, 0x5fa83f, Z + 0.06, 0.05)]),
      ]),
    ),
  );
  const cock = henModel('rousse', 'rooster');
  // (il lève la tête pour chanter : la tête et ses yeux pivotent au cou)
  for (const i of [1, 2]) cock.children[i].rotation.x = -0.42;
  g.add(place(cock, [0.05, -0.56, 0.42], 1.86, 0.98));
  return g;
}

/** Le Renard repenti : au clair de lune, il ne vole plus les œufs, il les garde. */
function fox() {
  const id = 'renard';
  const FUR = 0xd9702c;
  const FUR_DARK = 0xb85a22;
  const WHITE = 0xf7f0e4;
  const SOCK = 0x3a2a24;
  const g = new THREE.Group();
  const pines: Array<THREE.BufferGeometry | null> = [];
  for (const [x, y, k] of [
    [-0.45, -0.24, 1],
    [0.45, -0.24, 1],
    [-0.26, -0.28, 0.78],
    [0.27, -0.28, 0.78],
  ])
    for (const [dy, w, h] of [
      [0, 0.17, 0.24],
      [0.15, 0.135, 0.21],
      [0.29, 0.095, 0.18],
    ])
      pines.push(inlay(id, [[x - w * k, y + dy * k], [x + w * k, y + dy * k], [x, y + (dy + h) * k]], 0x1c5a3c, Z + 0.024));
  g.add(mesh(merge([...shield(id, 0xe0b36c, 0x276a49), ...keep([inlay(id, disc(0, 0.2, 0.44), 0x3f9163, Z), inlay(id, disc(0, 0.2, 0.36), 0xfff3c4, Z + 0.012), ...pines, hill(id, -0.4, 0.12, 0x57ab66, Z + 0.036)])])));
  const f = createPredatorView('fox');
  const head = f.head;
  bare(f.root);
  head.removeFromParent();
  head.rotation.set(0.12, 0.3, -0.06);
  g.add(place(head, [0, 0.16, 0.42], 2.15, 0.3));
  head.rotation.x = 0.1;
  // assis de face : poitrail blanc, pattes noires autour de l'œuf, la queue ramenée devant lui
  g.add(
    new THREE.Mesh(
      merge([
        sph(0.25, 20, 16, FUR, [0, -0.24, 0.26], [1, 1.25, 0.8]),
        sph(0.17, 18, 14, WHITE, [0.02, -0.12, 0.36], [0.95, 1.2, 0.75]),
        sph(0.09, 14, 10, FUR_DARK, [-0.2, -0.36, 0.4], [0.85, 1.35, 0.9], [0, 0, 0.35]),
        sph(0.09, 14, 10, FUR_DARK, [0.2, -0.36, 0.4], [0.85, 1.35, 0.9], [0, 0, -0.35]),
        sph(0.065, 14, 10, SOCK, [-0.13, -0.46, 0.53], [1.25, 0.8, 1]),
        sph(0.065, 14, 10, SOCK, [0.13, -0.46, 0.53], [1.25, 0.8, 1]),
        sph(0.12, 18, 12, FUR, [0.36, -0.36, 0.3], [0.9, 1.75, 0.8], [0, 0, -0.35]),
        sph(0.1, 18, 12, WHITE, [0.46, -0.14, 0.32], [0.85, 1.25, 0.8], [0, 0, -0.25]),
        sph(0.125, 22, 16, 0xf6e3cb, [0, -0.38, 0.5], [0.86, 1.16, 0.86]),
      ]),
      HEN_MAT,
    ),
  );
  return g;
}

const MAKE: Record<CrestId, () => THREE.Object3D> = { poule: queen, oeuf: wingedEgg, coq: rooster, renard: fox };
/** L'image du blason, cadrée au plus juste. */
export const crestThumb = (id: CrestId) => snapshot(`crest:${id}`, MAKE[id], { yaw: 0.2, elev: 0.1, tight: true });
