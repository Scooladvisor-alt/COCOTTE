// Cocotte War : le salon des défis, et la partie en cours. Un joueur lance un défi depuis ses Réglages et
// continue de s'occuper de sa ferme ; les autres joueurs connectés le voient passer et peuvent le relever.
// Dès que l'un d'eux accepte, chacun envoie son armée à l'autre et la bataille commence.
import { liveUrl } from '../online/farms';
import { recordWar, type WarGain } from '../sim/warfare';
import type { GameState } from '../sim/types';
import { DELAY, Match, type Post } from './match';
import { Wire, type Pipe } from './net';
import { WAR_VERSION, cleanName, cleanRoster, evenOut, power, rosterOf, unfit, type Roster, type Side, type WarMode } from './rules';
import { sparring } from './sparring';

export interface Challenge {
  id: string;
  /** Numéro local (pour le bouton d'une notification). */
  n: number;
  name: string;
  level: number;
  hens: number;
  logo: string;
  power: number;
  trophies: number;
  mode: WarMode;
  seen: number;
}

export interface WarHost {
  /** Notre ferme (jamais celle qu'on visite). */
  farm(): GameState;
  /** Un défi vient d'arriver dans le salon. */
  called(c: Challenge): void;
  /** La bataille commence : place au terrain. */
  begin(m: Match): void;
  changed(): void;
  /** Va chercher la ferme d'un autre joueur pour l'entraînement (null : personne, ou pas de réseau). */
  rival(me: Roster): Promise<Roster | null>;
  say(text: string, tone: 'info' | 'good' | 'warn'): void;
}

export interface Outcome {
  won: boolean;
  /** Notre connexion a lâché : la partie ne compte pas. */
  void: boolean;
  gain: WarGain | null;
}

type Phase = 'idle' | 'waiting' | 'joining' | 'training' | 'fight';

const DEV = import.meta.env?.DEV === true;
/** (les essais de développement ont leur propre salon : ils ne dérangent jamais les vrais joueurs) */
const HALL = DEV ? 'cocotte-guerre-essai' : 'cocotte-guerre';
const roomOf = (id: string) => `${HALL}-${id}`;
const SAY_AGAIN_MS = 25_000;
const STALE_MS = 62_000;
const JOIN_TRY_MS = 1800;
const JOIN_LIMIT_MS = 12_000;
/** Un défi sans réponse se retire de lui-même. */
export const OPEN_LIMIT_MS = 15 * 60_000;
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_RE = /^[A-HJ-NP-Z2-9]{5}$/;

const random32 = () => (Math.random() * 0xffffffff) >>> 0;
const code = () => Array.from({ length: 5 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
const day = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export class WarSession {
  phase: Phase = 'idle';
  challenges = new Map<string, Challenge>();
  /** Notre défi en attente. */
  open: { id: string; mode: WarMode; since: number; said: number; hidden: boolean } | null = null;
  joining: { id: string; name: string | null; since: number; said: number } | null = null;
  match: Match | null = null;
  rosters: [Roster, Roster] | null = null;
  outcome: Outcome | null = null;
  /** L'adversaire est joué par l'ordinateur. */
  training = false;
  /** Revanche demandée : par nous, par l'autre. */
  again = { me: false, foe: false };
  /** Le salon est joint : on voit les défis des autres. */
  live = false;
  private wire: Wire;
  private hall = false;
  private room: string | null = null;
  private key = code() + code();
  private guest: string | null = null;
  private dealt: unknown = null;
  private count = 1;
  private timer: ReturnType<typeof setInterval>;

  constructor(
    private host: WarHost,
    make?: (url: string) => Pipe,
    url = liveUrl(),
  ) {
    this.wire = new Wire(url, make);
    this.timer = setInterval(() => this.beat(), 1000);
  }

  dispose() {
    clearInterval(this.timer);
    this.wire.close();
  }

  get list() {
    return [...this.challenges.values()].sort((a, b) => a.n - b.n);
  }
  get side(): Side {
    return this.match?.side ?? 0;
  }
  get foe(): Roster | null {
    return this.rosters?.[this.side === 0 ? 1 : 0] ?? null;
  }
  get offline() {
    return !this.wire.online;
  }

  // -------------------------------------------------------------- Le salon ----
  /** Entre dans le salon (ou en sort). On n'y entre qu'avec une ferme inscrite, l'onglet sous les yeux. */
  listen(on: boolean) {
    if (on === this.hall) return;
    this.hall = on;
    if (on) {
      this.wire.join(
        HALL,
        (e, p) => this.heard(e, p),
        (ready) => {
          this.live = ready;
          if (ready) {
            this.wire.send(HALL, 'who', {});
            if (this.open) this.announce();
          }
          this.host.changed();
        },
      );
    } else {
      this.wire.leave(HALL);
      this.live = false;
      this.challenges.clear();
    }
  }

  private heard(event: string, raw: unknown) {
    if (event === 'who') {
      if (this.open && !this.open.hidden && this.phase === 'waiting') this.announce();
      return;
    }
    if (!raw || typeof raw !== 'object') return;
    const m = raw as Record<string, unknown>;
    const id = typeof m.id === 'string' && CODE_RE.test(m.id) ? m.id : null;
    if (!id) return;
    if (event === 'shut') {
      if (this.challenges.delete(id)) this.host.changed();
      return;
    }
    if (event !== 'open' || m.v !== WAR_VERSION) return;
    const name = cleanName(m.name);
    if (!name) return;
    const n = (v: unknown, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(0, Math.round(v))) : 0);
    const known = this.challenges.get(id);
    if (!known && this.challenges.size >= 30) return;
    const c: Challenge = { id, n: known?.n ?? this.count++, name, level: n(m.level, 999), hens: n(m.hens, 99_999), logo: typeof m.logo === 'string' ? m.logo.slice(0, 12) : '', power: n(m.power, 1e7), trophies: n(m.trophies, 1e6), mode: m.mode === 'even' ? 'even' : 'farm', seen: Date.now() };
    this.challenges.set(id, c);
    if (!known) this.host.called(c);
    this.host.changed();
  }

  private announce() {
    const o = this.open;
    if (!o) return;
    o.said = Date.now();
    if (o.hidden) return;
    const s = this.host.farm();
    const r = rosterOf(s);
    this.wire.send(HALL, 'open', { v: WAR_VERSION, id: o.id, name: r.name, level: r.level, hens: r.birds.length, logo: r.logo, power: power(r), trophies: s.war.trophies, mode: o.mode });
  }

  // ------------------------------------------------------- Lancer, relever ----
  /** Notre armée, relue exactement comme l'autre joueur la relira ; ou la raison pour laquelle on ne peut pas se battre. */
  army(): Roster | string {
    const raw = rosterOf(this.host.farm());
    return unfit(raw) ?? cleanRoster(JSON.parse(JSON.stringify(raw))) ?? 'Votre ferme ne peut pas partir au combat pour le moment.';
  }

  /** Lance un défi. `hidden` : seulement pour l'ami à qui on donne le code. */
  challenge(mode: WarMode, hidden: boolean) {
    if (this.phase !== 'idle') return;
    const me = this.army();
    if (typeof me === 'string') return this.host.say(me, 'warn');
    const id = code();
    this.open = { id, mode, since: Date.now(), said: 0, hidden };
    this.phase = 'waiting';
    this.guest = null;
    this.dealt = null;
    this.enter(id);
    this.announce();
    this.host.changed();
  }

  /** Retire notre défi, ou renonce à rejoindre celui d'un autre. */
  cancel() {
    if (this.phase !== 'waiting' && this.phase !== 'joining') return;
    if (this.open && !this.open.hidden) this.wire.send(HALL, 'shut', { id: this.open.id });
    this.exit();
    this.open = null;
    this.joining = null;
    this.phase = 'idle';
    this.host.changed();
  }

  /** Relève un défi (depuis la liste, une notification, un code ou un lien). */
  accept(id: string) {
    if (this.phase === 'waiting') this.cancel();
    if (this.phase !== 'idle') return;
    const me = this.army();
    if (typeof me === 'string') return this.host.say(me, 'warn');
    if (!CODE_RE.test(id)) return this.host.say('Ce code de défi n’est pas valable : il compte cinq lettres ou chiffres.', 'warn');
    this.joining = { id, name: this.challenges.get(id)?.name ?? null, since: Date.now(), said: 0 };
    this.phase = 'joining';
    this.enter(id);
    this.knock();
    this.host.changed();
  }

  private knock() {
    const j = this.joining;
    const me = this.army();
    if (!j || typeof me === 'string') return;
    j.said = Date.now();
    this.wire.send(roomOf(j.id), 'join', { v: WAR_VERSION, key: this.key, r: me });
  }

  private enter(id: string) {
    this.exit();
    this.room = roomOf(id);
    this.wire.join(this.room, (e, p) => this.inRoom(e, p));
  }
  private exit() {
    if (this.room) this.wire.leave(this.room);
    this.room = null;
  }
  private tell(event: string, payload: unknown) {
    if (this.room) this.wire.send(this.room, event, payload);
  }

  private inRoom(event: string, raw: unknown) {
    if (!raw || typeof raw !== 'object') return;
    const m = raw as Record<string, unknown>;
    if (event === 'join' && this.open) return this.visitor(m);
    if (this.phase === 'joining' && m.to === this.key) {
      if (event === 'no') {
        const why = m.why === 'version' ? 'Vos deux jeux n’ont pas la même version : rechargez la page des deux côtés.' : 'Ce défi vient d’être relevé par quelqu’un d’autre.';
        this.cancel();
        return this.host.say(why, 'warn');
      }
      if (event === 'deal') return this.dealtIn(m);
    }
    if (event === 'deal' && m.to === this.key && this.again.me) return this.dealtIn(m);
    if (event === 'again' && m.key !== this.key) {
      // (il redemande alors que la revanche a commencé ici : notre envoi s'était perdu)
      if (!this.outcome) return void (this.dealt && this.match && this.match.turn <= DELAY && this.tell('deal', this.dealt));
      this.again.foe = true;
      this.host.changed();
      return this.rematch();
    }
    this.match?.hear(event, raw);
  }

  /** Quelqu'un frappe à la porte de notre défi. */
  private visitor(m: Record<string, unknown>) {
    const key = typeof m.key === 'string' && /^[A-Z2-9]{10}$/.test(m.key) ? m.key : null;
    if (!key) return;
    if (m.v !== WAR_VERSION) return this.tell('no', { to: key, why: 'version' });
    // (le même joueur redemande : notre réponse s'était perdue)
    if (this.guest === key && this.dealt) return this.tell('deal', this.dealt);
    if (this.guest || this.phase !== 'waiting') return this.tell('no', { to: key, why: 'busy' });
    const his = cleanRoster(m.r);
    const mine = this.army();
    if (!his) return this.tell('no', { to: key, why: 'busy' });
    if (typeof mine === 'string') {
      this.tell('no', { to: key, why: 'busy' });
      this.cancel();
      return this.host.say(mine, 'warn');
    }
    this.guest = key;
    if (!this.open!.hidden) this.wire.send(HALL, 'shut', { id: this.open!.id });
    this.deal(mine, his, this.open!.mode);
  }

  private deal(mine: Roster, his: Roster, mode: WarMode) {
    const seed = random32() | 0;
    this.dealt = { to: this.guest, v: WAR_VERSION, r: mine, h: his, seed, mode };
    this.tell('deal', this.dealt);
    this.start([mine, his], seed, mode, 0, true);
  }

  private dealtIn(m: Record<string, unknown>) {
    const his = cleanRoster(m.r);
    const mine = cleanRoster(m.h);
    if (!his || !mine || typeof m.seed !== 'number' || !Number.isInteger(m.seed)) return;
    this.start([his, mine], m.seed | 0, m.mode === 'even' ? 'even' : 'farm', 1, true);
  }

  /** Une partie contre l'ordinateur, tout de suite. */
  async train() {
    if (this.phase === 'waiting') this.cancel();
    if (this.phase !== 'idle') return;
    const me = this.army();
    if (typeof me === 'string') return this.host.say(me, 'warn');
    this.phase = 'training';
    this.host.changed();
    const base = await this.host.rival(me).catch(() => null);
    if ((this.phase as Phase) !== 'training') return;
    this.start([me, sparring(me, base)], random32() | 0, 'farm', 0, false);
  }

  private start(rosters: [Roster, Roster], seed: number, mode: WarMode, side: Side, online: boolean) {
    this.rosters = mode === 'even' ? evenOut(rosters[0], rosters[1]) : rosters;
    const post: Post | null = online ? { send: (e, p) => this.tell(e, p), up: () => !!this.room && this.wire.ready(this.room) } : null;
    this.training = !online;
    this.outcome = null;
    this.again = { me: false, foe: false };
    this.joining = null;
    this.phase = 'fight';
    const trophies = this.host.farm().war.trophies;
    this.match = new Match(this.rosters, seed, mode, side, post, Math.min(0.85, 0.4 + trophies / 2500));
    this.host.begin(this.match);
    this.host.changed();
  }

  // ---------------------------------------------------------------- La fin ----
  /** Inscrit le résultat à notre palmarès (une seule fois par bataille). */
  settle(): Outcome | null {
    const m = this.match;
    if (!m || this.outcome) return this.outcome;
    if (m.lost) this.outcome = { won: false, void: true, gain: null };
    else if (m.over) {
      const won = m.over.won === m.side;
      const s = this.host.farm();
      const foe = this.foe?.name ?? 'une ferme';
      // (contre sa propre ferme, ouverte sur un autre appareil : c'est pour rire)
      const self = !this.training && foe === s.farmName;
      this.outcome = { won, void: false, gain: self ? null : recordWar(s, foe, won, this.training, day(), Date.now()) };
    }
    return this.outcome;
  }

  /** Demande la revanche : elle part dès que les deux joueurs l'ont demandée. */
  askAgain() {
    if (!this.outcome || this.again.me) return;
    if (this.training) {
      const r = this.rosters!;
      const me = this.army();
      if (typeof me === 'string') return this.host.say(me, 'warn');
      return this.start([me, r[1]], random32() | 0, 'farm', 0, false);
    }
    this.again.me = true;
    this.tell('again', { key: this.key });
    this.host.changed();
    this.rematch();
  }
  private rematch() {
    if (!this.again.me || !this.again.foe || this.side !== 0 || !this.rosters || !this.match) return;
    const mine = this.army();
    if (typeof mine === 'string') return;
    // (l'adversaire vient avec la même armée ; à armes égales, on repart des deux armées déjà taillées)
    this.deal(this.match.mode === 'even' ? this.rosters[0] : mine, this.rosters[1], this.match.mode);
  }

  /** Quitte le champ de bataille et rentre à la ferme. */
  close() {
    this.match = null;
    this.rosters = null;
    this.outcome = null;
    this.open = null;
    this.joining = null;
    this.guest = null;
    this.dealt = null;
    this.exit();
    this.phase = 'idle';
    this.host.changed();
  }

  // -------------------------------------------------------- Chaque seconde ----
  private beatAt = 0;
  /** Onglet endormi par le navigateur : on rattrape ce qui aurait dû être fait. */
  wake() {
    if (Date.now() - this.beatAt > 1400) this.beat();
    this.wire.wake();
  }
  private beat() {
    const now = Date.now();
    this.beatAt = now;
    let news = false;
    for (const c of this.challenges.values())
      if (now - c.seen > STALE_MS) {
        this.challenges.delete(c.id);
        news = true;
      }
    if (this.phase === 'waiting' && this.open) {
      if (now - this.open.since > OPEN_LIMIT_MS) {
        this.cancel();
        this.host.say('Personne n’a relevé votre défi cette fois-ci : il est retiré.', 'info');
      } else if (now - this.open.said > SAY_AGAIN_MS) this.announce();
    }
    if (this.phase === 'joining' && this.joining) {
      if (now - this.joining.since > JOIN_LIMIT_MS) {
        const gone = this.joining.id;
        this.cancel();
        this.challenges.delete(gone);
        this.host.say(this.wire.online ? 'Ce défi n’est plus ouvert : son auteur est parti.' : 'Connexion impossible : vérifiez votre réseau.', 'warn');
        news = true;
      } else if (now - this.joining.said > JOIN_TRY_MS) this.knock();
    }
    if (this.again.me && this.outcome && !this.training) this.tell('again', { key: this.key });
    if (news) this.host.changed();
  }
}
