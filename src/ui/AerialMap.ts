// La France vue d'avion : les photos aériennes de l'IGN (carreaux de 256 points, gratuits et sans clé),
// dessinées sur une seule toile qu'on déplace et qu'on zoome d'un geste, avec les champs entourés. Elle prend
// la suite de la Terre dessinée (render/planet.ts) quand on choisit où poser sa ferme (voir PlacePicker).
import type { Field, Geo } from '../online/lands';

const LAYER = 'ORTHOIMAGERY.ORTHOPHOTOS';
const tileUrl = (z: number, x: number, y: number) =>
  `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${LAYER}&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}`;
const TILE = 256;
const MIN_Z = 5.6;
const MAX_Z = 18;
/** Les photos ne vont pas plus fin. */
const MAX_LEVEL = 19;
/** Carreaux gardés en mémoire, et demandés à la fois. */
const KEEP = 420;
const AT_ONCE = 24;

/** Longitude et latitude vers la carte plate (de 0 à 1), et retour. */
export const flat = (g: Geo) => {
  const s = Math.sin((g.lat * Math.PI) / 180);
  return { x: g.lon / 360 + 0.5, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) };
};
export const round = (x: number, y: number): Geo => ({ lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI, lon: (x - 0.5) * 360 });
/** Zoom de la carte où un point de l'écran vaut tant de mètres. */
export const zoomFor = (lat: number, metersPerPx: number) => Math.log2((156543.034 * Math.cos((lat * Math.PI) / 180)) / metersPerPx);

interface Tile {
  img: HTMLImageElement;
  state: 'load' | 'ok' | 'bad';
  born: number;
  used: number;
}
interface View {
  x: number;
  y: number;
  z: number;
}

export class AerialMap {
  view: View = { x: 0.5, y: 0.5, z: 6 };
  /** Clic sur la photo ; retour à la Terre quand on s'éloigne trop. */
  onPick: (at: Geo) => void = () => undefined;
  onLeave: () => void = () => undefined;
  private g: CanvasRenderingContext2D;
  private tiles = new Map<string, Tile>();
  private queue: Array<[number, number, number]> = [];
  private loading = 0;
  private trip: { from: View; to: View; t: number; dur: number; done: () => void } | null = null;
  private shapes: Array<{ id: string; rings: Array<Array<{ x: number; y: number }>> }> = [];
  private chosen = '';
  private hover = '';
  private pointers = new Map<number, { x: number; y: number }>();
  private moved = false;
  private spread = 0;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private dirty = true;
  /** Le joueur peut toucher la carte (pas pendant qu'elle plonge). */
  live = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.g = canvas.getContext('2d', { alpha: false })!;
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.up);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    this.resize();
  }

  /** Les carreaux qui n'ont pas fini d'arriver sont abandonnés. */
  dispose() {
    this.queue = [];
    for (const t of this.tiles.values()) if (t.state === 'load') t.img.src = '';
    this.tiles.clear();
  }

  resize() {
    this.w = Math.max(1, this.canvas.clientWidth);
    this.h = Math.max(1, this.canvas.clientHeight);
    // (au plus quatre millions de points : au-delà, les grands écrans peinent sans que l'œil y gagne)
    this.dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1, Math.sqrt(4e6 / (this.w * this.h))));
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
    this.dirty = true;
  }

  setFields(fields: Field[], chosen: string) {
    if (this.shapes.length !== fields.length || this.shapes.some((s, i) => s.id !== fields[i].id))
      this.shapes = fields.map((f) => ({ id: f.id, rings: f.rings.map((r) => r.map(([lon, lat]) => flat({ lat, lon }))) }));
    this.chosen = chosen;
    this.dirty = true;
  }

  private get scale() {
    return TILE * 2 ** this.view.z;
  }
  /** Où un endroit se trouve à l'écran. */
  project(g: Geo) {
    const p = flat(g);
    return { x: this.w / 2 + (p.x - this.view.x) * this.scale, y: this.h / 2 + (p.y - this.view.y) * this.scale };
  }
  private unproject(x: number, y: number): Geo {
    return round(this.view.x + (x - this.w / 2) / this.scale, this.view.y + (y - this.h / 2) / this.scale);
  }

  /** La vue centrée sur un endroit, décalée de `lift` points vers le haut (la fiche du bas en cache une partie). */
  private viewOf(at: Geo, z: number, lift: number): View {
    const p = flat(at);
    return { x: p.x, y: p.y + lift / (TILE * 2 ** z), z };
  }

  jumpTo(at: Geo, z: number) {
    this.trip?.done();
    this.trip = null;
    this.view = this.viewOf(at, z, 0);
    this.dirty = true;
  }

  /** Finesse des photos à cette hauteur. Pendant une plongée, un niveau sur deux suffit : ils arrivent plus vite. */
  private level(z: number, end?: number): number {
    const fine = z + Math.log2(this.dpr) * 0.7;
    if (end === undefined) return Math.max(4, Math.min(MAX_LEVEL, Math.round(fine)));
    let l = this.level(end);
    while (l - 1 > fine && l - 2 >= 4) l -= 2;
    return l;
  }

  /**
   * Demande d'avance les photos de l'arrivée, de la plus large à la plus fine. Pour une plongée, les niveaux
   * que l'on ne fait que traverser se contentent de quelques grands carreaux : l'arrivée est nette plus tôt.
   */
  prepare(at: Geo, z: number, lift: number, dive: boolean) {
    const end = this.viewOf(at, z, lift);
    const fine = this.level(z);
    this.queue = [];
    if (dive)
      for (let l = fine - 2 * Math.floor((fine - this.level(this.view.z) + 1) / 2), first = true; l < fine; l += 2, first = false) {
        this.ask({ ...end, z: Math.max(this.view.z, l + 0.7) }, l);
        if (first) this.wide = this.queue.map((q) => q.join('/'));
      }
    else this.ask({ ...end, z }, fine - 4);
    this.ask({ ...end, z }, fine - 2);
    this.ask({ ...end, z }, fine);
    this.pump();
  }
  /** La vue la plus large est là : la plongée peut commencer, le reste arrive en route. */
  get ready() {
    return !!this.wide && this.wide.every((key) => (this.tiles.get(key)?.state ?? 'load') !== 'load');
  }
  /** Aucune photo n'est arrivée (service en panne, réseau coupé). */
  get broken() {
    return !!this.wide?.length && this.wide.every((key) => this.tiles.get(key)?.state === 'bad');
  }
  private wide: string[] | null = null;

  flyTo(at: Geo, z: number, lift: number, dur: number): Promise<void> {
    this.trip?.done();
    const to = this.viewOf(at, z, lift);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.view = to;
      this.dirty = true;
      return Promise.resolve();
    }
    return new Promise((done) => {
      this.trip = { from: { ...this.view }, to, t: 0, dur, done };
    });
  }

  frame(dt: number) {
    const f = this.trip;
    if (f) {
      f.t = Math.min(1, f.t + dt / f.dur);
      const k = f.t < 0.5 ? 2 * f.t * f.t : 1 - 2 * (1 - f.t) * (1 - f.t);
      const dz = f.to.z - f.from.z;
      const z = f.from.z + dz * k;
      // (le but reste fixe à l'écran : on tombe droit dessus ; à hauteur égale, on glisse)
      const s = Math.abs(dz) < 0.6 ? k : (2 ** -f.from.z - 2 ** -z) / (2 ** -f.from.z - 2 ** -f.to.z);
      this.view = { x: f.from.x + (f.to.x - f.from.x) * s, y: f.from.y + (f.to.y - f.from.y) * s, z };
      this.dirty = true;
      if (f.t >= 1) {
        this.view = { ...f.to };
        this.trip = null;
        f.done();
      }
    }
    if (this.dirty) this.draw();
  }

  // ------------------------------------------------------------------ Photos ----
  private ask(v: View, l: number) {
    const n = 2 ** l;
    const half = TILE * 2 ** v.z;
    const x0 = Math.floor((v.x - this.w / 2 / half) * n);
    const x1 = Math.floor((v.x + this.w / 2 / half) * n);
    const y0 = Math.floor((v.y - this.h / 2 / half) * n);
    const y1 = Math.floor((v.y + this.h / 2 / half) * n);
    const list: Array<[number, number, number]> = [];
    for (let y = Math.max(0, y0); y <= Math.min(n - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(n - 1, x1); x++) if (!this.tiles.has(`${l}/${x}/${y}`)) list.push([l, x, y]);
    // (le milieu de l'écran d'abord)
    const [cx, cy] = [v.x * n - 0.5, v.y * n - 0.5];
    list.sort((a, b) => Math.hypot(a[1] - cx, a[2] - cy) - Math.hypot(b[1] - cx, b[2] - cy));
    const known = new Set(this.queue.map((q) => q.join('/')));
    this.queue.push(...list.filter((q) => !known.has(q.join('/'))));
  }

  private pump() {
    while (this.loading < AT_ONCE && this.queue.length) {
      const [l, x, y] = this.queue.shift()!;
      const key = `${l}/${x}/${y}`;
      if (this.tiles.has(key)) continue;
      const img = new Image();
      const t: Tile = { img, state: 'load', born: 0, used: performance.now() };
      this.tiles.set(key, t);
      this.loading++;
      const end = (state: 'ok' | 'bad') => {
        t.state = state;
        t.born = performance.now();
        this.loading--;
        this.dirty = true;
        this.pump();
      };
      img.referrerPolicy = 'no-referrer';
      img.decoding = 'async';
      img.fetchPriority = 'high';
      img.onload = () => end('ok');
      img.onerror = () => end('bad');
      img.src = tileUrl(l, x, y);
    }
    if (this.tiles.size > KEEP) {
      const old = [...this.tiles].filter(([, t]) => t.state !== 'load').sort((a, b) => a[1].used - b[1].used);
      for (const [key] of old.slice(0, this.tiles.size - KEEP)) this.tiles.delete(key);
    }
  }

  private draw() {
    this.dirty = false;
    const { g, view, w, h, dpr } = this;
    const now = performance.now();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#2f4a37';
    g.fillRect(0, 0, w, h);
    // (en mouvement, le lissage simple suffit : la plongée reste fluide)
    g.imageSmoothingQuality = this.trip || this.pointers.size ? 'low' : 'medium';
    const l = this.level(view.z, this.trip ? this.trip.to.z : undefined);
    if (!this.trip && this.live) {
      // (on ne demande plus que ce qui se voit)
      this.queue = [];
      this.ask(view, l);
      this.pump();
    }
    const n = 2 ** l;
    const size = this.scale / n;
    const ox = w / 2 - view.x * this.scale;
    const oy = h / 2 - view.y * this.scale;
    const x0 = Math.max(0, Math.floor(-ox / size));
    const x1 = Math.min(n - 1, Math.floor((w - ox) / size));
    const y0 = Math.max(0, Math.floor(-oy / size));
    const y1 = Math.min(n - 1, Math.floor((h - oy) / size));
    const snap = (v: number) => Math.round(v * dpr) / dpr;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const dx = snap(ox + x * size);
        const dy = snap(oy + y * size);
        const dw = snap(ox + (x + 1) * size) - dx;
        const dh = snap(oy + (y + 1) * size) - dy;
        const own = this.tiles.get(`${l}/${x}/${y}`);
        const age = own?.state === 'ok' ? (now - own.born) / 220 : 0;
        if (age < 1) {
          // en attendant la photo : la même vue de plus haut, agrandie
          for (let up = 1; up <= 9 && l - up >= 4; up++) {
            const t = this.tiles.get(`${l - up}/${x >> up}/${y >> up}`);
            if (t?.state !== 'ok') continue;
            const part = TILE / 2 ** up;
            t.used = now;
            g.drawImage(t.img, (x & (2 ** up - 1)) * part, (y & (2 ** up - 1)) * part, part, part, dx, dy, dw, dh);
            break;
          }
        }
        if (age > 0) {
          own!.used = now;
          g.globalAlpha = Math.min(1, age);
          g.drawImage(own!.img, dx, dy, dw, dh);
          g.globalAlpha = 1;
          if (age < 1) this.dirty = true;
        }
      }
    this.drawFields(ox, oy);
  }

  private drawFields(ox: number, oy: number) {
    const { g, view, scale } = this;
    const show = Math.max(0, Math.min(1, (view.z - 11.6) / 1.2));
    if (!show) return;
    const trace = (s: (typeof this.shapes)[number]) => {
      g.beginPath();
      for (const r of s.rings) {
        r.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](ox + p.x * scale, oy + p.y * scale));
        g.closePath();
      }
    };
    g.lineJoin = 'round';
    g.globalAlpha = show;
    for (const s of this.shapes) {
      if (s.id === this.chosen) continue;
      trace(s);
      g.fillStyle = s.id === this.hover ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.1)';
      g.fill('evenodd');
      g.lineWidth = 1.6;
      g.strokeStyle = 'rgba(255,255,255,0.8)';
      g.stroke();
    }
    const own = this.shapes.find((s) => s.id === this.chosen);
    if (own) {
      trace(own);
      g.fillStyle = 'rgba(255,205,64,0.13)';
      g.fill('evenodd');
      g.lineWidth = 7;
      g.strokeStyle = 'rgba(20,30,20,0.35)';
      g.stroke();
      g.lineWidth = 4;
      g.strokeStyle = '#ffd34d';
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ Gestes ----
  private spot(e: { clientX: number; clientY: number }) {
    const r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  private zoomBy(dz: number, x: number, y: number) {
    this.trip?.done();
    this.trip = null;
    const z = Math.max(MIN_Z, Math.min(MAX_Z, this.view.z + dz));
    const held = flat(this.unproject(x, y));
    const s = TILE * 2 ** z;
    this.view = { x: held.x - (x - this.w / 2) / s, y: held.y - (y - this.h / 2) / s, z };
    this.dirty = true;
    if (z <= MIN_Z + 0.01 && dz < 0) this.onLeave();
  }
  private down = (e: PointerEvent) => {
    if (!this.live) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, this.spot(e));
    if (this.pointers.size === 1) this.moved = false;
    else {
      const [a, b] = [...this.pointers.values()];
      this.spread = Math.hypot(a.x - b.x, a.y - b.y);
      this.moved = true;
    }
  };
  private start = { x: 0, y: 0 };
  private move = (e: PointerEvent) => {
    if (!this.live) return;
    const p = this.spot(e);
    const was = this.pointers.get(e.pointerId);
    if (!was) {
      const at = this.unproject(p.x, p.y);
      const id = this.view.z > 12 ? this.under(at) : '';
      if (id !== this.hover) {
        this.hover = id;
        this.dirty = true;
      }
      return;
    }
    if (this.pointers.size === 1 && !this.moved) {
      this.start = this.start.x || this.start.y ? this.start : was;
      if (Math.hypot(p.x - this.start.x, p.y - this.start.y) > 6) this.moved = true;
      else return;
    }
    const before = [...this.pointers.values()];
    this.pointers.set(e.pointerId, p);
    const after = [...this.pointers.values()];
    const mid = (l: Array<{ x: number; y: number }>) => ({ x: l.reduce((a, q) => a + q.x, 0) / l.length, y: l.reduce((a, q) => a + q.y, 0) / l.length });
    const [m0, m1] = [mid(before), mid(after)];
    this.trip?.done();
    this.trip = null;
    this.view = { ...this.view, x: this.view.x - (m1.x - m0.x) / this.scale, y: this.view.y - (m1.y - m0.y) / this.scale };
    this.dirty = true;
    if (after.length === 2) {
      const d = Math.hypot(after[0].x - after[1].x, after[0].y - after[1].y);
      if (this.spread > 0 && d > 0) this.zoomBy(Math.log2(d / this.spread), m1.x, m1.y);
      this.spread = d;
    }
    this.canvas.style.cursor = 'grabbing';
  };
  private up = (e: PointerEvent) => {
    const was = this.pointers.delete(e.pointerId);
    this.start = { x: 0, y: 0 };
    this.canvas.style.cursor = '';
    if (was && !this.moved && e.type === 'pointerup' && this.live) {
      const p = this.spot(e);
      this.onPick(this.unproject(p.x, p.y));
    }
  };
  private wheel = (e: WheelEvent) => {
    e.preventDefault();
    if (!this.live) return;
    const p = this.spot(e);
    this.zoomBy(Math.max(-0.6, Math.min(0.6, -e.deltaY * (e.ctrlKey ? 0.012 : 0.0032))), p.x, p.y);
  };
  private under(at: Geo) {
    const p = flat(at);
    for (const s of this.shapes) {
      let inside = false;
      for (const r of s.rings)
        for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i].y > p.y !== r[j].y > p.y && p.x < ((r[j].x - r[i].x) * (p.y - r[i].y)) / (r[j].y - r[i].y) + r[i].x) inside = !inside;
      if (inside) return s.id;
    }
    return '';
  }
}
