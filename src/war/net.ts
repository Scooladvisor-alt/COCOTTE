// Cocotte War : le fil entre les joueurs. Ce sont les canaux en direct de Supabase (Realtime Broadcast),
// parlés directement par WebSocket : les messages passent d'un joueur à l'autre en quelques centièmes de
// seconde, sans rien enregistrer nulle part. Un seul fil sert au salon des défis et à la partie en cours.
export type Listener = (event: string, payload: unknown) => void;

/** Ce qu'il faut d'un WebSocket (les tests en branchent un faux). */
export interface Pipe {
  readyState: number;
  onopen: ((e?: unknown) => void) | null;
  onmessage: ((e: { data: unknown }) => void) | null;
  onclose: ((e?: unknown) => void) | null;
  onerror: ((e?: unknown) => void) | null;
  send(text: string): void;
  close(): void;
}

interface Topic {
  on: Listener;
  /** Le canal est rejoint : les messages passent. */
  ready: boolean;
  onState?: (ready: boolean) => void;
  ref: string;
}

const HEARTBEAT_MS = 25_000;
/** Messages préparés pendant une coupure : on n'en garde que quelques-uns, les vieux n'ont plus de sens. */
const BACKLOG = 12;

export class Wire {
  private pipe: Pipe | null = null;
  private topics = new Map<string, Topic>();
  private ref = 1;
  private beat: ReturnType<typeof setInterval> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private tries = 0;
  private pendingBeat = false;
  private beatAt = 0;
  private retryAt = 0;
  private backlog: Array<{ name: string; event: string; payload: unknown }> = [];
  /** Le fil est coupé depuis (horloge réelle, ms) ; 0 s'il marche. */
  downSince = 0;

  constructor(
    private url: string,
    private make: (url: string) => Pipe = (u) => new WebSocket(u) as unknown as Pipe,
  ) {}

  get online() {
    return this.pipe?.readyState === 1;
  }
  ready(name: string) {
    return this.online && !!this.topics.get(name)?.ready;
  }

  join(name: string, on: Listener, onState?: (ready: boolean) => void) {
    const t: Topic = { on, onState, ready: false, ref: String(this.ref++) };
    this.topics.set(name, t);
    if (this.online) this.hello(name, t);
    else this.open();
  }

  leave(name: string) {
    const t = this.topics.get(name);
    if (!t) return;
    this.topics.delete(name);
    this.backlog = this.backlog.filter((b) => b.name !== name);
    if (this.online) this.write({ topic: `realtime:${name}`, event: 'phx_leave', payload: {}, ref: String(this.ref++), join_ref: t.ref });
    if (!this.topics.size) this.close();
  }

  send(name: string, event: string, payload: unknown) {
    if (!this.ready(name)) {
      this.backlog.push({ name, event, payload });
      if (this.backlog.length > BACKLOG) this.backlog.shift();
      return;
    }
    this.write({ topic: `realtime:${name}`, event: 'broadcast', payload: { type: 'broadcast', event, payload }, ref: null });
  }

  close() {
    this.topics.clear();
    this.backlog = [];
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    this.drop();
  }

  // ---------------------------------------------------------------------
  private write(m: unknown) {
    try {
      this.pipe?.send(JSON.stringify(m));
    } catch {
      /* le fil vient de se couper : onclose s'en charge */
    }
  }

  private hello(name: string, t: Topic) {
    this.write({ topic: `realtime:${name}`, event: 'phx_join', payload: { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, postgres_changes: [], private: false } }, ref: t.ref, join_ref: t.ref });
  }

  private open() {
    if (this.pipe || !this.topics.size) return;
    let p: Pipe;
    try {
      p = this.make(this.url);
    } catch {
      return this.again();
    }
    this.pipe = p;
    p.onopen = () => {
      if (this.pipe !== p) return;
      this.tries = 0;
      this.downSince = 0;
      this.pendingBeat = false;
      for (const [name, t] of this.topics) this.hello(name, t);
      this.beatAt = Date.now();
      this.beat = setInterval(() => this.thump(p), HEARTBEAT_MS);
    };
    p.onmessage = (e) => this.pipe === p && this.read(e.data);
    p.onclose = () => this.cut(p);
    p.onerror = () => this.cut(p);
  }

  private thump(p: Pipe) {
    this.beatAt = Date.now();
    // (pas de réponse au battement précédent : le fil est mort sans le dire)
    if (this.pendingBeat) return this.cut(p);
    this.pendingBeat = true;
    this.write({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: 'hb' });
  }
  /** Onglet endormi : on fait ce que les minuteries n'ont pas fait à l'heure. */
  wake() {
    const now = Date.now();
    if (this.pipe && this.beat && now - this.beatAt > HEARTBEAT_MS + 1500) this.thump(this.pipe);
    else if (this.retry && now > this.retryAt + 1500) {
      clearTimeout(this.retry);
      this.retry = null;
      this.open();
    }
  }

  private cut(p: Pipe) {
    if (this.pipe !== p) return;
    this.drop();
    if (this.topics.size) this.again();
  }

  private drop() {
    if (this.beat) clearInterval(this.beat);
    this.beat = null;
    const p = this.pipe;
    this.pipe = null;
    if (p) {
      p.onopen = p.onmessage = p.onclose = p.onerror = null;
      try {
        p.close();
      } catch {
        /* déjà fermé */
      }
    }
    for (const t of this.topics.values())
      if (t.ready) {
        t.ready = false;
        t.onState?.(false);
      }
  }

  private again() {
    if (!this.downSince) this.downSince = Date.now();
    if (this.retry) return;
    const wait = Math.min(20_000, 600 * 1.9 ** this.tries++);
    this.retryAt = Date.now() + wait;
    this.retry = setTimeout(() => {
      this.retry = null;
      this.open();
    }, wait);
  }

  private read(data: unknown) {
    if (typeof data !== 'string' || data.length > 600_000) return;
    let m: { topic?: string; event?: string; ref?: string | null; payload?: Record<string, unknown> };
    try {
      m = JSON.parse(data) as typeof m;
    } catch {
      return;
    }
    if (m.topic === 'phoenix') {
      this.pendingBeat = false;
      return;
    }
    const name = typeof m.topic === 'string' ? m.topic.replace(/^realtime:/, '') : '';
    const t = this.topics.get(name);
    if (!t) return;
    if (m.event === 'phx_reply' && m.ref === t.ref && !t.ready) {
      if (m.payload?.status !== 'ok') return;
      t.ready = true;
      t.onState?.(true);
      const mine = this.backlog.filter((b) => b.name === name);
      this.backlog = this.backlog.filter((b) => b.name !== name);
      for (const b of mine) this.send(b.name, b.event, b.payload);
    } else if (m.event === 'broadcast' && typeof m.payload?.event === 'string') t.on(m.payload.event, m.payload.payload);
    else if ((m.event === 'phx_error' || m.event === 'phx_close') && t.ready) {
      // le serveur a fermé ce canal : on le redemande
      t.ready = false;
      t.onState?.(false);
      t.ref = String(this.ref++);
      setTimeout(() => this.topics.get(name) === t && this.online && this.hello(name, t), 1500);
    }
  }
}
