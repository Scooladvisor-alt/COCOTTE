// L'équarrisseur : son camion à caisse fermée se gare devant la ferme (il roule dans la circulation, comme ceux
// du couvoir), l'homme en combinaison blanche descend, prend sa caisse à l'arrière, passe le portail à pied et
// ramasse les corps. La simulation (sim/knacker.ts) décide où il est et ce qu'il fait ; ici, on le montre.
import * as THREE from 'three';
import { KNACKER, clamp } from '../config/balance';
import { inGrid, parcelKeyOfCell } from '../sim/core';
import { gameSpeed } from '../sim/boost';
import { REAR } from '../sim/knacker';
import { vaultOf } from '../sim/vault';
import type { GameState } from '../sim/types';
import type { Street } from './street';
import { box, cyl, merge, mesh } from './geo';
import { createWorkerView, textPanel, type WorkerView } from './models';
import { DARK, RUBBER, STEEL, archBand, cabin, profile, rearEnd, wheel } from './truckParts';

const GRASS_TOP = 0.1;

/** Le camion : cabine bleu pétrole, caisse en inox entièrement fermée, une porte qui se lève à l'arrière. */
export function knackerTruckModel() {
  const g = new THREE.Group();
  g.name = 'knackerTruck';
  const R = 0.27;
  const W = 1.24;
  const front = 2.02;
  const back = -1.42;
  const COL = 0x2c5a70;
  const INOX = 0xc3cace;
  const RIB = 0xa6afb4;
  const X0 = -2.3;
  const X1 = 1.3;
  const L = X1 - X0;
  const mid = (X0 + X1) / 2;
  const parts: THREE.BufferGeometry[] = [
    ...cabin({ x0: 1.42, x1: 2.62, W, floor: 0.33, top: 1.72, wx: front, r: R, col: COL, trim: 0xf2f4f3 }),
    // châssis, sous la caisse
    box(L + 0.5, 0.13, 0.1, STEEL, [mid + 0.2, 0.46, 0.38]),
    box(L + 0.5, 0.13, 0.1, STEEL, [mid + 0.2, 0.46, -0.38]),
    box(L + 0.02, 0.07, W + 0.02, DARK, [mid, 0.58, 0]),
    // réservoir d'eau claire (il lave sa caisse) et coffre à outils
    cyl(0.14, 0.14, 0.7, 14, 0xe6ebee, [0.5, 0.37, 0.48], [0, 0, Math.PI / 2]),
    box(0.03, 0.29, 0.03, DARK, [0.28, 0.39, 0.44]),
    box(0.03, 0.29, 0.03, DARK, [0.72, 0.39, 0.44]),
    box(0.7, 0.28, 0.28, 0x3a3d43, [0.5, 0.38, -0.48]),
    ...wheel(front, W / 2 - 0.1, R, 0.19),
    ...wheel(front, -W / 2 + 0.1, R, 0.19),
    ...wheel(back, W / 2 - 0.1, R, 0.26),
    ...wheel(back, -W / 2 + 0.1, R, 0.26),
    ...rearEnd(X0 - 0.03, W, 0.4),
    // la caisse étanche : cuve en inox, toit plat, bas de caisse à la couleur de la cabine
    box(L, 1.18, W + 0.04, INOX, [mid, 1.2, 0]),
    box(L + 0.04, 0.06, W + 0.08, 0xe9edee, [mid, 1.81, 0]),
    box(L + 0.03, 0.14, W + 0.06, COL, [mid, 0.68, 0]),
    box(0.1, 1.2, W, DARK, [X1 + 0.05, 1.2, 0]),
    // deux trappes d'aération sur le toit
    box(0.42, 0.06, 0.42, RIB, [mid + 0.75, 1.86, 0]),
    box(0.42, 0.06, 0.42, RIB, [mid - 0.75, 1.86, 0]),
    // le gyrophare, au-dessus de la cabine
    cyl(0.05, 0.06, 0.03, 12, DARK, [1.72, 1.735, 0]),
  ];
  for (const side of [-1, 1]) {
    const z = side * (W / 2 - 0.1);
    parts.push(profile(archBand(back, R, R + 0.05, R + 0.1), 0.3, DARK).translate(0, 0, z), box(0.012, 0.22, 0.26, RUBBER, [back - 0.38, 0.2, z]));
    // le garde-corps entre les roues, les feux de gabarit, les nervures de l'inox
    for (const y of [0.32, 0.46]) parts.push(box(1.5, 0.03, 0.02, INOX, [0.05, y, side * 0.65]));
    for (const x of [-0.6, 0.72]) parts.push(box(0.03, 0.2, 0.02, STEEL, [x, 0.39, side * 0.64]));
    for (let x = X0 + 0.3; x < X1; x += 0.8) parts.push(box(0.07, 0.03, 0.012, 0xf0a33a, [x, 0.64, side * (W / 2 + 0.034)]));
    for (let x = X0 + 0.12; x < X1; x += 0.24) parts.push(box(0.024, 1.0, 0.014, RIB, [x, 1.27, side * (W / 2 + 0.022)]));
  }
  // l'ouverture arrière : cadre et intérieur sombre
  const w = W - 0.12;
  parts.push(box(0.02, 0.98, w, 0x15171a, [X0 - 0.005, 1.24, 0]));
  parts.push(box(0.05, 1.12, 0.06, INOX, [X0 - 0.015, 1.22, W / 2 - 0.02]), box(0.05, 1.12, 0.06, INOX, [X0 - 0.015, 1.22, -W / 2 + 0.02]), box(0.05, 0.08, W, INOX, [X0 - 0.015, 0.7, 0]));
  g.add(mesh(merge(parts)));
  for (const z of [W / 2 + 0.032, -W / 2 - 0.032]) {
    const sign = textPanel('ÉQUARRISSAGE', 2.3, 0.42, 0xf2f4f3, '#2c5a70');
    sign.position.set(mid, 1.26, z);
    if (z < 0) sign.rotation.y = Math.PI;
    g.add(sign);
  }
  // la porte : elle se lève d'un bloc (charnière en haut)
  const door = new THREE.Group();
  door.position.set(X0 - 0.035, 1.76, 0);
  door.add(mesh(merge([box(0.035, 1.02, w + 0.02, 0xd3d9dc, [0, -0.52, 0]), box(0.02, 0.05, w - 0.1, RIB, [-0.022, -0.3, 0]), box(0.02, 0.05, w - 0.1, RIB, [-0.022, -0.62, 0]), box(0.03, 0.04, 0.3, DARK, [-0.035, -0.94, 0])])));
  g.add(door);
  const blinkMat = new THREE.MeshBasicMaterial({ color: 0xf0a33a });
  const blink = new THREE.Group();
  for (const [x, y, z] of [
    [2.65, 0.53, 0.59],
    [2.65, 0.53, -0.59],
    [X0 - 0.07, 0.49, 0.42],
    [X0 - 0.07, 0.49, -0.42],
  ])
    blink.add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.07), blinkMat).translateX(x).translateY(y).translateZ(z));
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.08, 12), blinkMat);
  lamp.position.set(1.72, 1.79, 0);
  blink.add(lamp);
  g.add(blink);
  return { g, blink, door };
}

/** Sa caisse : un bac fermé d'un couvercle, avec deux poignées. */
function crateModel() {
  return mesh(
    merge([
      box(0.36, 0.2, 0.24, 0x5e8297, [0, 0.1, 0]),
      box(0.33, 0.02, 0.21, 0x4c6d80, [0, 0.01, 0]),
      box(0.39, 0.035, 0.27, 0x39566a, [0, 0.215, 0]),
      box(0.12, 0.025, 0.03, 0x39566a, [0, 0.24, 0]),
      box(0.03, 0.05, 0.12, 0x39566a, [0.195, 0.14, 0]),
      box(0.03, 0.05, 0.12, 0x39566a, [-0.195, 0.14, 0]),
      box(0.14, 0.08, 0.006, 0xf2f4f3, [0, 0.11, 0.122]),
    ]),
  );
}

type Truck = ReturnType<typeof knackerTruckModel>;

export function buildKnacker(street: Street, people: THREE.Object3D) {
  const trucks = new Map<number, { truck?: Truck; called: boolean; released: boolean; resumed: boolean; open: number }>();
  let man: (WorkerView & { walk: number; held: THREE.Object3D; down: THREE.Object3D }) | null = null;
  // (la circulation s'arrête plus loin derrière lui : l'homme charge à l'arrière, sur la chaussée)
  const LEN = KNACKER.len + 2.4;

  const syncMan = (s: GameState, dt: number, time: number) => {
    const m = s.knacker?.man;
    if (!m) {
      if (man) people.remove(man.root);
      man = null;
      return;
    }
    if (!man) {
      const v = createWorkerView('knacker', { shirt: 0xf4f6f6, pants: 0xf4f6f6, hat: 0xf4f6f6 }, 23, false);
      const held = crateModel();
      held.position.set(0, -0.02, 0.27);
      v.torso.add(held);
      const down = crateModel();
      down.position.set(0.36, 0, 0.12);
      down.rotation.y = 0.3;
      v.root.add(down);
      man = { ...v, walk: 0, held, down };
      man.root.position.set(m.x, 0.065, m.z);
      man.root.rotation.y = m.heading;
      people.add(man.root);
    }
    const v = man;
    const k = 1 - Math.exp(-dt * 16);
    const p = v.root.position;
    const [ox, oz] = [p.x, p.z];
    p.x += (m.x - ox) * k;
    p.z += (m.z - oz) * k;
    const spd = Math.hypot(p.x - ox, p.z - oz) / Math.max(dt, 1e-3);
    let dh = m.heading - v.root.rotation.y;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    v.root.rotation.y += dh * Math.min(1, dt * 10);
    const [cx, cz] = [Math.floor(p.x), Math.floor(p.z)];
    let y = inGrid(cx, cz) && s.parcels.includes(parcelKeyOfCell(cx, cz)) ? GRASS_TOP : 0.065;
    // la caisse : prise dans le camion, posée à côté de lui pendant qu'il ramasse, rechargée à la fin
    const inHands = (m.act === 'gear' && m.t > KNACKER.load * 0.55) || m.act === 'go' || m.act === 'back' || (m.act === 'load' && m.t < KNACKER.load * 0.5);
    v.held.visible = inHands;
    v.down.visible = m.act === 'pick';
    let legA = 0;
    let arm = inHands ? -0.95 : 0;
    let torso = inHands ? 0.04 : 0;
    let crouch = 0;
    if (spd > 0.12) {
      v.walk += spd * dt * 6.5;
      legA = Math.sin(v.walk) * 0.6;
      if (!inHands) arm = 0;
      y += Math.abs(Math.cos(v.walk)) * 0.025;
    } else if (m.act === 'pick') {
      // il s'accroupit, prend le corps à deux mains, le dépose dans la caisse
      crouch = 1;
      torso = 0.55;
      arm = -1.05 + Math.sin(m.t * 5) * 0.16;
      v.head.rotation.y = 0;
    } else if (m.act === 'gear' || m.act === 'load') arm = -1.35;
    v.legL.rotation.x = legA - crouch * 1.1;
    v.legR.rotation.x = -legA - crouch * 0.5;
    p.y = y - crouch * 0.18;
    v.down.position.y = crouch * 0.18;
    const vw = vaultOf(m);
    if (vw) {
      p.y += Math.sin(Math.PI * Math.min(1, vw.t / vw.dur));
      v.legL.rotation.x = -1;
      v.legR.rotation.x = -0.45;
    }
    const kk = Math.min(1, dt * 12);
    v.torso.rotation.x += (torso - v.torso.rotation.x) * kk;
    v.armL.rotation.x += ((inHands || arm ? arm : -legA * 0.8) - v.armL.rotation.x) * kk;
    v.armR.rotation.x += ((inHands || arm ? arm : legA * 0.8) - v.armR.rotation.x) * kk;
    v.head.rotation.y += ((spd > 0.12 || m.act === 'pick' ? 0 : Math.sin(time * 0.9) * 0.3) - v.head.rotation.y) * kk;
  };

  return {
    man: () => man,
    update(s: GameState, dt: number, time: number) {
      const K = s.knacker;
      const t = s.clock.t;
      const spd = gameSpeed(s);
      if (K && !trucks.has(K.id)) trucks.set(K.id, { called: false, released: false, resumed: t > K.eta, open: 0 });
      for (const [id, tr] of trucks) {
        const live = K?.id === id && (K.leave === undefined || t < K.leave) ? K : null;
        if (!tr.called) {
          if (!live) {
            trucks.delete(id);
            continue;
          }
          if (spd > 0 || tr.resumed) {
            const remain = tr.resumed ? 0 : ((live.eta - t) * Math.min(2, spd)) / spd;
            if ((remain - 1) * 4.6 <= 75) {
              tr.truck ??= knackerTruckModel();
              tr.called = tr.resumed ? street.parkDelivery(id, tr.truck.g, LEN, KNACKER.stopX) : street.callDelivery(id, tr.truck.g, LEN, KNACKER.stopX, clamp((remain - 1) * 4.6, 30, 75));
            }
          }
        }
        const st = tr.called ? street.delivery(id) : null;
        if (live) live.late = !st?.parked && !tr.resumed;
        if (tr.called && !st) {
          trucks.delete(id);
          continue;
        }
        if (tr.called && !live && !tr.released) {
          street.releaseDelivery(id);
          tr.released = true;
        }
        if (!tr.truck || !st) continue;
        tr.truck.blink.visible = st.parked && Math.floor(performance.now() / 420) % 2 === 0;
        // la porte arrière se lève quand il arrive derrière, et se referme quand il s'éloigne
        const m = live?.man;
        const want = m && (m.act === 'gear' || m.act === 'load' || (m.act === 'back' && Math.hypot(m.x - REAR[0], m.z - REAR[1]) < 2.2)) ? 1 : 0;
        tr.open += clamp(want - tr.open, -dt * 2.2, dt * 2.2);
        const e = tr.open * tr.open * (3 - 2 * tr.open);
        tr.truck.door.rotation.z = -e * 1.8;
      }
      syncMan(s, dt, time);
    },
  };
}
export type KnackerLayer = ReturnType<typeof buildKnacker>;
