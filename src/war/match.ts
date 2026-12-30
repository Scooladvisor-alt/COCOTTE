// Cocotte War : une partie. Chaque joueur fait tourner la même bataille ; on ne s'envoie que les ordres,
// par tours d'une demi-seconde. Un ordre donné maintenant s'applique deux tours plus tard, chez les deux
// joueurs au même instant : personne n'a d'avance, et la bataille ne peut pas raconter deux histoires.
import { Bot } from './bot';
import { WAR, type Roster, type Side, type WarMode } from './rules';
import { checksum, cleanOrder, createWar, packWar, quit, stepWar, unpackWar, type Field, type Order, type WarEvent } from './sim';

/** Pas de simulation par tour, et tours entre un ordre et son effet. */
export const TURN = 5;
export const DELAY = 2;
const STEP = 1 / WAR.HZ;
/** Plus aucune nouvelle de l'adversaire pendant ce temps (s) : il a quitté la partie. */
export const FORFEIT_S = 25;
/** Tours d'ordres gardés, pour pouvoir rejouer après une remise d'accord. */
const KEEP = 80;
/** Ordres acceptés par tour : au-delà, ce n'est plus un joueur. */
const MAX_ORDERS = 6;
const CHECK_EVERY = 6;

export interface Post {
  send(event: string, payload: unknown): void;
  /** Notre propre connexion fonctionne-t-elle ? */
  up(): boolean;
}

export interface MatchHooks {
  onStep?(events: WarEvent[]): void;
  /** L'état a été repris de l'autre joueur : tout redessiner. */
  onJump?(): void;
  onOver?(): void;
}

export class Match {
  field: Field;
  /** Tour en cours. */
  turn = 0;
  /** Avance dans le pas en cours (0 à 1), pour un mouvement fluide entre deux pas. */
  alpha = 0;
  /** On attend les ordres de l'autre joueur depuis (s). */
  stalled = 0;
  /** L'adversaire est parti ; nous avons perdu la connexion. */
  left = false;
  lost = false;
  private acc = 0;
  private queue: Order[] = [];
  private mine = new Map<number, Order[]>();
  private theirs = new Map<number, Order[]>();
  /** Dernier tour reçu sans trou, et dernier tour qu'il dit avoir reçu de nous. */
  private got = DELAY - 1;
  private acked = DELAY - 1;
  private sums = new Map<number, number>();
  private quiet = 0;
  private resend = 0;
  private wantSync = 0;
  private syncAt = -1;
  private told = false;
  private bot: Bot | null = null;
  hooks: MatchHooks = {};

  constructor(
    rosters: [Roster, Roster],
    private seed: number,
    public mode: WarMode,
    public side: Side,
    private post: Post | null,
    botSkill = 0.6,
  ) {
    this.field = { war: createWar(rosters, seed, mode), rosters };
    if (!post) this.bot = new Bot(side === 0 ? 1 : 0, botSkill);
    for (let t = 0; t < DELAY; t++) {
      this.mine.set(t, []);
      this.theirs.set(t, []);
    }
  }

  get war() {
    return this.field.war;
  }
  get over() {
    return this.war.over;
  }

  order(o: Order) {
    const c = cleanOrder(o);
    if (c && !this.over && this.queue.length < MAX_ORDERS) this.queue.push(c);
  }

  /** Fait avancer la bataille du temps réel écoulé (secondes). */
  advance(dt: number) {
    if (this.lost) return;
    dt = Math.min(dt, 3);
    if (this.over) return this.after(dt);
    this.quiet += dt;
    this.resend += dt;
    // un joueur en retard (onglet ralenti) rattrape doucement son adversaire
    const lead = this.post ? this.got - this.turn : DELAY;
    this.acc += dt * (lead > DELAY + 1 ? 1.5 : lead > DELAY ? 1.08 : 1);
    while (this.acc >= STEP && !this.over) {
      if (this.war.tick % TURN === 0 && !this.begin()) {
        // (ses ordres ne sont pas encore là : on patiente, sans accumuler de retard à rattraper d'un coup)
        this.acc = Math.min(this.acc, STEP);
        break;
      }
      this.acc -= STEP;
      const first = this.war.tick % TURN === 0;
      const a = first ? this.mine.get(this.turn)! : [];
      const b = first ? this.theirs.get(this.turn)! : [];
      const ev = stepWar(this.field, this.side === 0 ? [a, b] : [b, a]);
      if (this.war.tick % TURN === 0) this.turn++;
      this.hooks.onStep?.(ev);
    }
    const waiting = !this.over && this.acc >= STEP;
    this.stalled = waiting ? this.stalled + dt : 0;
    this.alpha = Math.min(1, this.acc / STEP);
    if (this.over) {
      this.finish();
      return;
    }
    if (this.post) {
      if (this.resend > (waiting ? 0.7 : 1.6)) this.tell();
      if (this.quiet > FORFEIT_S) this.missing();
    }
  }

  /** Début d'un tour : on engage nos ordres pour plus tard. Faux si ceux de l'autre manquent encore. */
  private begin(): boolean {
    const t = this.turn;
    if (!this.mine.has(t + DELAY)) {
      this.mine.set(t + DELAY, this.queue);
      this.queue = [];
      if (this.bot) this.theirs.set(t + DELAY, this.bot.think(this.war));
      if (this.post && t % CHECK_EVERY === 0) this.sums.set(t, checksum(this.war));
      if (this.post && this.wantSync && this.side === 0 && t > this.syncAt + 8) this.giveState(t);
      this.tell();
      for (const m of [this.mine, this.theirs, this.sums]) m.delete(t - KEEP);
    }
    return this.theirs.has(t);
  }

  /** Envoie nos ordres : tous ceux que l'autre n'a pas encore dit avoir reçus (un message perdu ne bloque rien). */
  private tell() {
    if (!this.post) return;
    this.resend = 0;
    const o: Array<[number, Order[]]> = [];
    for (let t = Math.max(this.acked + 1, this.turn + DELAY - 40); this.mine.has(t); t++) o.push([t, this.mine.get(t)!]);
    let c: [number, number] | undefined;
    for (const [t, v] of this.sums) c = [t, v];
    this.post.send('turn', { g: this.seed, s: this.side, a: this.got, o, c });
  }

  /** Un message de l'autre joueur. */
  hear(event: string, raw: unknown) {
    if (!raw || typeof raw !== 'object' || this.lost) return;
    const m = raw as Record<string, unknown>;
    // (`g` : cette partie-ci, pas celle d'avant la revanche)
    if (m.g !== this.seed || m.s !== (this.side === 0 ? 1 : 0)) return;
    this.quiet = 0;
    if (event === 'gone') {
      if (!this.over) this.walkover();
      return;
    }
    if (event === 'sync' && this.side === 1) return this.takeState(m);
    if (event !== 'turn') return;
    if (typeof m.a === 'number' && Number.isInteger(m.a) && m.a > this.acked && m.a < this.turn + DELAY + 1) this.acked = m.a;
    if (Array.isArray(m.o))
      for (const row of m.o.slice(0, 60) as unknown[]) {
        if (!Array.isArray(row) || !Number.isInteger(row[0]) || !Array.isArray(row[1])) continue;
        const t = row[0] as number;
        // (un tour déjà reçu ne change plus : on ne réécrit pas l'histoire)
        if (t <= this.got || t > this.turn + 60 || this.theirs.has(t)) continue;
        this.theirs.set(t, (row[1] as unknown[]).slice(0, MAX_ORDERS).map(cleanOrder).filter((x): x is Order => x !== null));
      }
    while (this.theirs.has(this.got + 1)) this.got++;
    if (Array.isArray(m.c) && this.side === 0) {
      const mineSum = this.sums.get(m.c[0] as number);
      // les deux batailles se sont écartées : celle de l'hôte fait foi, il renvoie tout l'état
      if (mineSum !== undefined && mineSum !== m.c[1] && (m.c[0] as number) > this.syncAt) this.wantSync = 1;
    }
  }

  private giveState(t: number) {
    this.wantSync = 0;
    this.syncAt = t;
    this.post!.send('sync', { g: this.seed, s: this.side, t, w: packWar(this.war) });
  }

  private takeState(m: Record<string, unknown>) {
    const t = m.t;
    if (typeof t !== 'number' || !Number.isInteger(t) || typeof m.w !== 'string' || this.over) return;
    const w = unpackWar(m.w, this.war);
    if (!w || w.tick !== t * TURN || t < this.turn - KEEP + DELAY + 1) return;
    // on repart de là, et on rejoue les tours déjà joués
    const until = Math.max(this.turn, t);
    this.field.war = w;
    this.turn = t;
    this.sums.clear();
    while (this.turn < until && !this.war.over) {
      const a = this.theirs.get(this.turn);
      const b = this.mine.get(this.turn);
      if (!a || !b) break;
      for (let i = 0; i < TURN; i++) stepWar(this.field, i ? [[], []] : [a, b]);
      this.turn++;
    }
    this.acc = 0;
    this.hooks.onJump?.();
  }

  /** Plus de nouvelles depuis trop longtemps : qui est parti ? */
  private missing() {
    if (this.post!.up()) this.walkover();
    else {
      this.lost = true;
      this.hooks.onOver?.();
    }
  }

  private walkover() {
    this.left = true;
    quit(this.war, this.side === 0 ? 1 : 0);
    this.finish();
  }

  /** Abandonner. */
  leave() {
    if (this.over) return;
    this.post?.send('gone', { g: this.seed, s: this.side });
    quit(this.war, this.side);
    this.finish();
  }

  private finish() {
    if (this.told) return;
    this.told = true;
    this.resend = 0;
    this.quiet = 0;
    this.tell();
    this.hooks.onOver?.();
  }

  /** Bataille finie : l'autre a peut-être encore besoin de nos derniers ordres pour la finir aussi. */
  private after(dt: number) {
    this.alpha = 1;
    if (!this.post || this.quiet > 8) return;
    this.quiet += dt;
    this.resend += dt;
    if (this.resend > 0.8 && this.acked < this.turn) this.tell();
  }
}
