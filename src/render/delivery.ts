// Les camions : celui du couvoir, qui livre les poules commandées, et celui des revendeurs, qui vient
// en chercher. Ils roulent dans la circulation comme les autres véhicules (render/street.ts : derrière
// la voiture qui les précède, ils freinent, s'arrêtent au passage piéton). Le camion du couvoir se gare
// le long du trottoir, feux de détresse allumés (un convoi, jusqu'à trois camions, l'un derrière
// l'autre ; les voitures le doublent quand la voie d'en face est libre), puis lève son grand tuyau qui
// enjambe la place et la clôture : les poules y sont aspirées et propulsées dans le pré, où la
// simulation les prend en charge (horaire dans sim/deliveries.ts). Le tuyau replié, il repart.
import * as THREE from 'three';
import { BIRD_ORDERS, DELIVERY } from '../config/balance';
import { alongPath, birdSeed, deliverySkin, landing, leaveAt, parkX, pipeOut, rampProgress, routeTime, suckAt } from '../sim/deliveries';
import type { Street } from './street';
import type { BreedId, Delivery, GameState } from '../sim/types';
import { C, box, cyl, merge, mesh } from './geo';
import { HatcheryTruck } from './hatcheryTruck';
import { textPanel } from './models';
import { DARK, RUBBER, STEEL, archBand, cabin, profile, rearEnd, wheel } from './truckParts';
import { ENTRY, BACKUP, EXIT, EXIT_WAIT, YARD_GATE } from './truckRoad';
import { gameSpeed } from '../sim/boost';

/**
 * Le camion des revendeurs : une caisse fermée, on ne voit rien de ce qu'elle contient. À l'arrière, un
 * rideau qui se relève sur un intérieur sombre, et un hayon à plancher qui s'abaisse en rampe.
 */
export function bigTruckModel() {
  const g = new THREE.Group();
  g.name = 'dealerTruck';
  const R = 0.27;
  const W = 1.28;
  const front = 2.02;
  const COL = 0x2f6f4e;
  const BODY = 0xf3efe6;
  const ALU = 0xc9cbc8;
  const parts: THREE.BufferGeometry[] = [
    ...cabin({ x0: 1.42, x1: 2.62, W, floor: 0.33, top: 1.76, wx: front, r: R, col: COL, trim: BODY, fairing: BODY }),
    // châssis : deux longerons et leurs traverses, le dessous de la caisse
    box(4.3, 0.13, 0.1, STEEL, [-0.4, 0.46, 0.4]),
    box(4.3, 0.13, 0.1, STEEL, [-0.4, 0.46, -0.4]),
    box(4.04, 0.07, W + 0.02, DARK, [-0.65, 0.58, 0]),
    // réservoir, boîte à outils, bonbonnes d'air, entre les essieux
    cyl(0.15, 0.15, 0.82, 14, 0xbfc4ca, [0.72, 0.36, 0.5], [0, 0, Math.PI / 2]),
    box(0.03, 0.31, 0.03, DARK, [0.48, 0.38, 0.45]),
    box(0.03, 0.31, 0.03, DARK, [0.96, 0.38, 0.45]),
    box(0.72, 0.28, 0.3, 0x3a3d43, [0.72, 0.38, -0.5]),
    cyl(0.08, 0.08, 0.5, 10, STEEL, [-0.38, 0.38, 0.46], [0, 0, Math.PI / 2]),
    cyl(0.08, 0.08, 0.5, 10, STEEL, [-0.38, 0.38, -0.46], [0, 0, Math.PI / 2]),
    // les roues : une à l'avant, deux essieux jumelés à l'arrière
    ...wheel(front, W / 2 - 0.1, R, 0.19),
    ...wheel(front, -W / 2 + 0.1, R, 0.19),
    ...wheel(-1.32, W / 2 - 0.1, R, 0.26),
    ...wheel(-1.32, -W / 2 + 0.1, R, 0.26),
    ...wheel(-1.96, W / 2 - 0.1, R, 0.26),
    ...wheel(-1.96, -W / 2 + 0.1, R, 0.26),
    ...rearEnd(-2.72, W, 0.4),
    // la caisse, entièrement fermée, avec ses baguettes d'aluminium
    box(4.0, 1.4, 1.34, BODY, [-0.65, 1.31, 0]),
    box(4.04, 0.05, 1.38, ALU, [-0.65, 2.03, 0]),
    box(4.04, 0.06, 1.38, ALU, [-0.65, 0.61, 0]),
    box(4.02, 0.24, 1.36, COL, [-0.65, 0.76, 0]),
    box(4.02, 0.05, 1.36, COL, [-0.65, 1.94, 0]),
    box(0.12, 1.42, 1.3, DARK, [1.38, 1.31, 0]),
  ];
  // les garde-boue arrière et les bavettes
  for (const side of [-1, 1]) {
    const z = side * (W / 2 - 0.1);
    parts.push(profile(archBand(-1.32, R, R + 0.05, R + 0.1), 0.3, DARK).translate(0, 0, z), profile(archBand(-1.96, R, R + 0.05, R + 0.1), 0.3, DARK).translate(0, 0, z));
    parts.push(box(0.012, 0.22, 0.26, RUBBER, [-2.3, 0.2, z]));
    // le garde-corps entre les essieux, comme sur les vrais camions
    for (const y of [0.32, 0.46]) parts.push(box(1.12, 0.03, 0.02, ALU, [0.1, y, side * 0.67]));
    for (const x of [-0.42, 0.62]) parts.push(box(0.03, 0.2, 0.02, STEEL, [x, 0.39, side * 0.66]));
    // les feux de gabarit, en bas de caisse
    for (let x = -2.3; x < 1.2; x += 0.86) parts.push(box(0.07, 0.03, 0.012, 0xf0a33a, [x, 0.67, side * 0.684]));
  }
  // nervures de la caisse, fentes d'aération tout en haut
  for (let x = -2.45; x < 1.3; x += 0.48) for (const z of [-0.675, 0.675]) parts.push(box(0.03, 1.42, 0.012, 0xe2dccd, [x, 1.31, z]));
  for (let x = -2.2; x < 1.2; x += 0.32) for (const z of [-0.678, 0.678]) parts.push(box(0.2, 0.035, 0.012, 0x6d6a62, [x, 1.8, z]));
  // l'arrière : cadre et intérieur sombre
  parts.push(box(0.03, 1.2, 1.14, 0x17140f, [-2.66, 1.3, 0]));
  parts.push(box(0.05, 1.42, 0.09, ALU, [-2.67, 1.31, 0.625]), box(0.05, 1.42, 0.09, ALU, [-2.67, 1.31, -0.625]), box(0.05, 0.1, 1.34, ALU, [-2.67, 1.96, 0]));
  const body = mesh(merge(parts));
  g.add(body);
  // l'enseigne peinte sur les flancs de la caisse
  for (const z of [0.684, -0.684]) {
    const sign = textPanel('VOLAILLES VIVANTES', 2.6, 0.42, BODY, '#2f6f4e');
    sign.position.set(-0.65, 1.34, z);
    if (z < 0) sign.rotation.y = Math.PI;
    g.add(sign);
  }
  // le rideau : il remonte sous le toit (pivot en haut)
  const door = new THREE.Group();
  door.position.set(-2.69, 1.91, 0);
  const slats: THREE.BufferGeometry[] = [box(0.03, 1.2, 1.14, 0xe7e1d2, [0, -0.6, 0])];
  for (let k = 1; k < 8; k++) slats.push(box(0.035, 0.014, 1.14, 0xbdb7a8, [0, -k * 0.15, 0]));
  door.add(mesh(merge(slats)));
  g.add(door);
  // le hayon : il pivote sur le plancher de la caisse et se pose au sol
  const L = 1.25;
  const gate = new THREE.Group();
  gate.position.set(-2.72, 0.6, 0);
  const ramp: THREE.BufferGeometry[] = [box(0.05, L, 1.12, 0x8a6a48, [0, L / 2, 0])];
  for (let k = 0; k < 7; k++) ramp.push(box(0.03, 0.03, 1.08, 0xc9a26b, [0.035, 0.1 + k * 0.17, 0]));
  for (const z of [-0.56, 0.56]) ramp.push(box(0.14, L, 0.035, 0x55585f, [0.06, L / 2, z]));
  gate.add(mesh(merge(ramp)));
  g.add(gate);
  const blinkMat = new THREE.MeshBasicMaterial({ color: 0xf0a33a });
  const blink = new THREE.Group();
  for (const [x, y, z] of [
    [2.65, 0.53, 0.61],
    [2.65, 0.53, -0.61],
    [-2.76, 0.49, 0.44],
    [-2.76, 0.49, -0.44],
  ])
    blink.add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.07), blinkMat).translateX(x).translateY(y).translateZ(z));
  g.add(blink);
  return { g, blink, gate, door };
}

/** Le grand portail à deux battants, au bout du chemin de terre (il s'ouvre vers la parcelle). */
function yardGate(scene: THREE.Object3D) {
  const leaf = () => {
    const W = 0.92;
    const parts: THREE.BufferGeometry[] = [];
    for (const y of [0.16, 0.5, 0.92]) parts.push(box(W, 0.07, 0.05, C.woodDark, [W / 2, y, 0]));
    for (const x of [0.03, W - 0.03]) parts.push(box(0.07, 0.86, 0.06, C.woodDark, [x, 0.54, 0]));
    for (let k = 0; k < 5; k++) parts.push(box(0.1, 0.78, 0.03, C.wood, [0.12 + k * 0.17, 0.54, 0]));
    const diag = Math.hypot(W, 0.76);
    parts.push(box(diag, 0.06, 0.04, C.woodDark, [W / 2, 0.54, 0.03], [0, 0, Math.atan2(0.76, W)]));
    for (const y of [0.2, 0.86]) parts.push(box(0.26, 0.03, 0.07, 0x3a3d43, [0.13, y, 0.012]));
    return mesh(merge(parts));
  };
  const X = YARD_GATE.x;
  const Z0 = YARD_GATE.z - 1;
  const Z1 = YARD_GATE.z + 1;
  const posts: THREE.BufferGeometry[] = [];
  for (const z of [Z0 - 0.04, Z1 + 0.04]) posts.push(box(0.2, 1.22, 0.2, C.woodDark, [X, 0.71, z]), box(0.26, 0.05, 0.26, 0x8e939b, [X, 1.34, z]));
  const fixed = mesh(merge(posts));
  const a = leaf();
  const b = leaf();
  a.position.set(X, 0.1, Z0 + 0.05);
  b.position.set(X, 0.1, Z1 - 0.05);
  scene.add(fixed, a, b);
  const set = (open: number) => {
    a.rotation.y = -Math.PI / 2 - (open * Math.PI) / 2;
    b.rotation.y = Math.PI / 2 + (open * Math.PI) / 2;
  };
  set(0);
  return set;
}

/**
 * Une volaille en chemin, hors de la simulation : qui descend d'un camion du couvoir, ou qui monte dans
 * celui du revendeur. Le rendu la dessine exactement comme les poules de la ferme.
 */
export interface BirdOnTheWay {
  rooster?: boolean;
  black?: boolean;
  seed: number;
  breed: BreedId;
  skin: number;
  x: number;
  z: number;
  /** Direction de marche. */
  dx: number;
  dz: number;
  /** Hauteur au-dessus du sol, et pente sur laquelle elle marche. */
  lift: number;
  slope: number;
  /** Depuis combien de temps elle marche (secondes). */
  age: number;
  /** Dans le tuyau du couvoir (pattes repliées), ou en vol à la sortie (ailes battantes) : elle ne marche pas. */
  pose?: 'rest' | 'flap';
}

export interface DeliveryTruck {
  update(s: GameState): void;
  /** Les volailles qui marchent entre un camion et la ferme, à cet instant. */
  birds(s: GameState, draw: (b: BirdOnTheWay) => void): void;
}

/**
 * Le camion entre dans la circulation assez tôt pour être garé à l'heure prévue par la simulation ;
 * ensuite c'est la rue qui le conduit (il reste derrière la voiture qui le précède, freine, se gare,
 * puis se réinsère dans le trafic quand il repart).
 */
export function buildDeliveryTruck(street: Street, world: THREE.Object3D): DeliveryTruck {
  interface Track {
    d: Delivery;
    truck?: HatcheryTruck;
    called: boolean;
    released: boolean;
    /** Livraison déjà commencée quand on ouvre la partie. */
    resumed: boolean;
  }
  const tracks = new Map<number, Track>();
  /** Les camions des revendeurs : celui de la commande en cours, et ceux qui repartent, chacun sa vie. */
  type Big = ReturnType<typeof bigTruckModel>;
  type Pickup = { id: number; truck?: Big; phase: 'wait' | 'road' | 'in' | 'bay' | 'back' | 'out'; s: number; open: number; held: boolean };
  const pickups: Pickup[] = [];
  const setGate = yardGate(world);
  let gate = 0;
  let last = performance.now();

  return {
    update(s) {
      const now = performance.now();
      const rdt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const t = s.clock.t;
      const spd = gameSpeed(s);
      for (const d of s.deliveries) {
        const tr = tracks.get(d.id);
        if (tr) tr.d = { ...d };
        else tracks.set(d.id, { d: { ...d }, called: false, released: false, resumed: t > d.eta });
      }
      const forget = (id: number, tr: Track) => {
        tr.truck?.dispose();
        tracks.delete(id);
      };
      for (const [id, tr] of tracks) {
        const d = tr.d;
        const live = s.deliveries.find((x) => x.id === id);
        const slot = d.slot ?? 0;
        const leave = leaveAt(d);
        if (!tr.called) {
          // trop tard pour le voir passer (jeu très accéléré, partie rechargée) : on l'oublie
          if (t > leave || !live) {
            if (t > leave) forget(id, tr);
            continue;
          }
          // le convoi garde son ordre : un camion n'entre qu'après celui qui le précède
          const before = [...tracks.values()].some((o) => o !== tr && (o.d.wave ?? 0) === (d.wave ?? 0) && (o.d.slot ?? 0) < slot && !o.called);
          // (rechargée en pleine livraison, même en pause : il est déjà là)
          if ((spd > 0 || tr.resumed) && !before) {
            // temps qu'il reste, compté au rythme de la rue (elle va au plus 2× plus vite que nature)
            const remain = tr.resumed ? 0 : ((d.eta - t) * Math.min(2, spd)) / spd;
            // (le convoi entre d'un bloc : les suivants avec le camion de tête)
            const led = [...tracks.values()].some((o) => (o.d.wave ?? 0) === (d.wave ?? 0) && (o.d.slot ?? 0) === slot - 1 && o.called && !o.released);
            if ((remain - 1) * 4.6 <= (led ? 95 : 75)) {
              const truck = tr.truck ?? new HatcheryTruck(d.breed);
              tr.truck = truck;
              // déjà en train de livrer (partie rechargée) : il est garé à sa place, sinon il arrive par la route
              const ahead = Math.max(30, Math.min(75, (remain - 1) * 4.6));
              const convoy = [...tracks.values()].filter((o) => o !== tr && !o.released && (o.d.wave ?? 0) === (d.wave ?? 0));
              const lead = convoy.find((o) => (o.d.slot ?? 0) === slot - 1);
              const room = convoy.filter((o) => (o.d.slot ?? 0) > slot && !o.called).length * (DELIVERY.len + 1.8);
              tr.called = tr.resumed ? street.parkDelivery(id, truck.g, DELIVERY.len, parkX(d)) : street.callDelivery(id, truck.g, DELIVERY.len, parkX(d), ahead, { room, after: lead?.d.id });
            }
          }
        }
        const st = tr.called ? street.delivery(id) : null;
        // la simulation attend qu'il soit garé pour sortir le tuyau
        if (live) live.late = !st?.parked && !tr.resumed;
        if (tr.called && !st) {
          // sorti de la route : livraison terminée côté rendu
          if (tr.released || t > leave) forget(id, tr);
          continue;
        }
        if (tr.called && !tr.released) street.moveStop(id, parkX(d));
        if (tr.called && !tr.released && t >= leave) {
          street.releaseDelivery(id);
          tr.released = true;
        }
        if (tr.truck && st) {
          tr.truck.blink.visible = st.parked && Math.floor(now / 420) % 2 === 0;
          tr.truck.update(st.parked && !tr.released ? pipeOut(d, t) : 0, d, t, rdt * Math.min(3, spd));
        }
      }
      // ---- le camion du revendeur : il quitte la route par la branche de terre, passe le grand portail et
      // s'arrête dans la parcelle ; une fois tout le monde à bord, il ressort à reculons, fait demi-tour
      // dans l'aire devant le portail et reprend le chemin jusqu'à la route
      const L = s.birdLoad;
      if (L && !pickups.some((p) => p.id === L.id)) {
        const P: Pickup = { id: L.id, phase: 'wait', s: 0, open: 0, held: false };
        // partie rechargée en plein chargement : il est déjà sur place
        if (t > L.eta + 1 && !pickups.length) {
          P.truck = bigTruckModel();
          world.add(P.truck.g);
          P.phase = 'bay';
          P.s = ENTRY.total;
        }
        pickups.push(P);
      }
      let gateWant = 0;
      for (const P of [...pickups]) {
        const still = !!L && L.id === P.id;
        let gone = false;
        const pace = rdt * Math.min(3, spd);
        const speed = (v: number, toEnd: number, fromStart: number) => v * pace * Math.max(0.22, Math.min(1, (Math.min(toEnd, fromStart) + 0.4) / 2));
        if (P.phase === 'wait') {
          if (!still) gone = true;
          // le chemin n'a qu'une voie : il ne prend la route qu'une fois le camion précédent reparti pour de bon
          else if (spd > 0 && !pickups.some((o) => o !== P)) {
            // il prend la route assez tôt pour arriver au portail à l'heure dite
            const remain = ((L!.eta - t - ENTRY.total / 3.2) * Math.min(2, spd)) / spd;
            if ((remain - 1) * 4.6 <= 75) {
              const truck = bigTruckModel();
              const ahead = Math.max(14, Math.min(75, (remain - 1) * 4.6));
              if (street.callDelivery(P.id, truck.g, 5.4, BIRD_ORDERS.stopX, ahead)) {
                P.truck = truck;
                P.phase = 'road';
              }
            }
          }
        } else if (P.phase === 'road') {
          const st = street.delivery(P.id);
          if (!st) gone = true;
          else if (!still) {
            street.releaseDelivery(P.id);
            gone = true;
          } else if (st.parked) {
            street.detachDelivery(P.id);
            world.add(P.truck!.g);
            P.held = true;
            P.s = 0;
            P.phase = 'in';
          }
        } else if (P.phase === 'in') {
          P.s = Math.min(ENTRY.total, P.s + speed(3.2, ENTRY.total - P.s, P.s));
          if (P.held && ENTRY.at(P.s).z < 38) {
            street.freeLane(P.id);
            P.held = false;
          }
          if (P.s >= ENTRY.total) P.phase = 'bay';
        } else if (P.phase === 'bay') {
          if (!still && P.open < 0.02) {
            P.phase = 'back';
            P.s = 0;
          }
        } else if (P.phase === 'back') {
          P.s = Math.min(BACKUP.total, P.s + speed(2.2, BACKUP.total - P.s, P.s));
          if (P.s >= BACKUP.total) {
            P.phase = 'out';
            P.s = 0;
          }
        } else if (P.phase === 'out') {
          // jusqu'au bord de la route, où il attend que les deux voies soient libres pour traverser
          if (P.s < EXIT_WAIT || P.held) {
            P.s = Math.min(EXIT.total, P.s + speed(3.2, P.held ? EXIT.total - P.s : EXIT_WAIT - P.s + 0.2, P.s));
            if (P.s >= EXIT.total) {
              street.freeLane(P.id);
              street.resumeDelivery(P.id, P.truck!.g, 5.4, EXIT.at(EXIT.total).x, 1);
              gone = true;
            }
          } else if (pace > 0 && street.laneClear(-1, BIRD_ORDERS.stopX - 10, BIRD_ORDERS.stopX + 14) && street.laneClear(1, BIRD_ORDERS.stopX - 18, BIRD_ORDERS.stopX + 8)) {
            street.holdLane(P.id, BIRD_ORDERS.stopX - 3, 5.4, -1);
            street.holdLane(P.id, BIRD_ORDERS.stopX + 1, 5.4, 1);
            P.held = true;
          }
        }
        if (gone) {
          pickups.splice(pickups.indexOf(P), 1);
          continue;
        }
        // la simulation attend qu'il soit garé pour faire monter les volailles
        if (still) L!.late = P.phase !== 'bay';
        if (P.truck) {
          const q = P.phase === 'in' || P.phase === 'bay' ? ENTRY.at(P.s) : P.phase === 'back' ? BACKUP.at(P.s) : P.phase === 'out' ? EXIT.at(P.s) : null;
          if (q) {
            // (à reculons, le camion regarde à l'opposé de sa marche)
            const heading = P.phase === 'back' ? q.heading + Math.PI : q.heading;
            // (sur le chemin, puis sur le sol de la parcelle, un peu plus haut : les roues restent toujours au-dessus)
            P.truck.g.position.set(q.x, 0.05 + 0.085 * Math.max(0, Math.min(1, (83.4 - q.x) / 2.4)), q.z);
            P.truck.g.rotation.y = heading;
            // le portail s'ouvre devant lui et se referme derrière
            const fx = Math.cos(heading) * 2.7;
            const fz = -Math.sin(heading) * 2.7;
            const ax = q.x - fx;
            const az = q.z - fz;
            const k = Math.max(0, Math.min(1, ((YARD_GATE.x - ax) * (fx * 2) + (YARD_GATE.z - az) * (fz * 2)) / (5.4 * 5.4)));
            if (P.phase !== 'bay' && Math.hypot(ax + fx * 2 * k - YARD_GATE.x, az + fz * 2 * k - YARD_GATE.z) < 3.2) gateWant = 1;
          }
          P.truck.blink.visible = (P.phase === 'road' ? !!street.delivery(P.id)?.parked : P.phase === 'bay' || P.phase === 'back') && Math.floor(now / 420) % 2 === 0;
          const open = P.phase === 'bay' && still && gate < 0.04 && (L!.leave === undefined || t < L!.leave - BIRD_ORDERS.closeUp * 0.5) ? 1 : 0;
          P.open += (open - P.open) * Math.min(1, rdt * 2.6 * Math.max(1, Math.min(3, spd)));
          if (P.open < 0.004) P.open = 0;
          P.truck.gate.rotation.z = P.open * 2.07;
          P.truck.door.scale.y = 1 - P.open * 0.92;
        }
      }
      gate += (gateWant - gate) * Math.min(1, rdt * 3.4 * Math.max(1, Math.min(3, spd)));
      if (gate < 0.004 && !gateWant) gate = 0;
      setGate(gate);
    },
    birds(s, draw) {
      const t = s.clock.t;
      // les poules du couvoir : on les voit filer dans le tuyau, puis jaillir et se poser dans l'herbe
      for (const tr of tracks.values()) {
        const d = tr.d;
        if (!tr.truck || !d.to || !tr.called || !street.delivery(d.id)?.parked) continue;
        const span = DELIVERY.fly + DELIVERY.drop;
        const first = Math.max(0, Math.floor((t - suckAt(d, 0) - span) / DELIVERY.henGap));
        for (let i = first; i < d.count; i++) {
          const q = t - suckAt(d, i);
          if (q < 0) break;
          if (q > span) continue;
          const p = q < DELIVERY.fly ? tr.truck.inPipe(q / DELIVERY.fly) : tr.truck.outOfPipe((q - DELIVERY.fly) / DELIVERY.drop, landing(s, d, i));
          if (p) draw({ seed: birdSeed(d, i), breed: d.breed, skin: deliverySkin(d, i), ...p, age: q });
        }
      }
      // celles du revendeur : elles rejoignent le pied de la rampe, grimpent et disparaissent dans le noir
      const L = s.birdLoad;
      if (!L) return;
      for (const q of L.gone) {
        const dur = routeTime(q.route);
        if (t < q.t || t > q.t + dur) continue;
        const k = (t - q.t) / dur;
        const p = alongPath(q.route, k);
        const up = rampProgress(q.route, k);
        draw({ seed: q.id, breed: q.breed, skin: q.skin ?? 0, rooster: q.rooster, black: q.black, x: p.x, z: p.z, dx: p.dx, dz: p.dz, lift: up * 0.6, slope: up > 0 && up < 1 ? 0.5 : 0, age: t - q.t });
      }
    },
  };
}

