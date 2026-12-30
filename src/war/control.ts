// Cocotte War, côté jeu : relie le salon, la partie en cours, le champ de bataille en 3D et les gestes du
// joueur. Pendant une bataille, la ferme est à l'arrêt : on la retrouve exactement comme on l'a laissée.
import type { Game } from '../game';
import type { WarScene } from '../render/warScene';
import { music } from '../audio/music';
import { sound } from '../audio/sound';
import { deserialize } from '../save/save';
import { fetchFarm, identity, loadBoard } from '../online/farms';
import { buyArsenal } from '../sim/warfare';
import type { Match } from './match';
import { MIN_BIRDS, POWERS, WAR, cleanRoster, rosterOf, type ArsenalId, type Roster, type WarMode } from './rules';
import { pulse } from './pulse';
import { CODE_RE, WarSession, type Challenge, type Outcome } from './session';

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const CLOUD_MS = 1000;
/** Un même joueur ne nous appelle pas plus souvent que ça, et jamais deux appels coup sur coup (ms). */
const CALL_AGAIN_MS = 5 * 60_000;
const CALL_GAP_MS = 60_000;
/** Onglet passé derrière : on reste encore un moment dans le salon, au cas où le joueur revient. */
const AWAY_MS = 45_000;
/** Le terrain n'est toujours pas prêt après ce temps (ms) : la bataille commence quand même. */
const SLOW_MS = 8_000;

export class WarControl {
  session: WarSession;
  scene: WarScene | null = null;
  /** À qui s'adressent les ordres : tout le monde, les volailles, l'équipe. */
  group: 0 | 1 | 2 = 0;
  /** Coup spécial dont on doit montrer la cible. */
  aim: number | null = null;
  /** Dernière consigne donnée (pour l'afficher). */
  stance: 'attack' | 'defend' | 'hold' = 'attack';
  /** Résultat affiché, une fois la fête finie sur le terrain. */
  shown: Outcome | null = null;
  /** Le code d'un ami, arrivé par un lien d'invitation. */
  invite: string | null = null;
  private overT = 0;
  private wall = 0;
  private sent = POWERS.map(() => -99);
  private calls = new Map<string, number>();
  private lastCall = 0;
  private busy = false;

  constructor(private game: Game) {
    this.session = new WarSession({
      farm: () => game.mine,
      called: (c) => this.called(c),
      begin: (m) => void this.begin(m),
      changed: () => game.changed(),
      rival: (me) => this.rival(me),
      say: (text, tone) => game.toast(text, tone, 'war'),
    });
    const code = new URLSearchParams(location.search).get('guerre')?.toUpperCase() ?? '';
    if (CODE_RE.test(code)) this.invite = code;
    window.setInterval(() => this.watch(), 1000);
    document.addEventListener('visibilitychange', () => this.watch());
    window.addEventListener('pagehide', () => this.session.match?.leave());
  }

  /** On est sur le champ de bataille. */
  get active() {
    return this.scene !== null;
  }
  get match(): Match | null {
    return this.session.match;
  }
  /** Ferme inscrite, partie lancée : on peut jouer avec les autres. */
  get member() {
    return this.game.started && (identity() !== null || !this.game.persist);
  }

  /** Dans le salon seulement quand c'est utile : jeu à l'écran, et défis acceptés (ou page ouverte). */
  private away = 0;
  private watch() {
    const g = this.game;
    if (!document.hidden) this.away = 0;
    else if (!this.away) this.away = Date.now();
    const here = !this.away || Date.now() - this.away < AWAY_MS;
    const wanted = this.member && !g.visiting && (here || this.session.phase !== 'idle') && (g.state.settings.warCalls || g.panel === 'war' || this.session.phase !== 'idle');
    this.session.listen(wanted);
    if (this.session.phase === 'idle') {
      this.hush?.();
      this.hush = null;
    } else this.hush ??= pulse(400, () => this.keep());
    if (this.invite && this.member && g.cloud === 'off' && !g.visiting && !g.choosing) {
      const code = this.invite;
      this.invite = null;
      const url = new URL(location.href);
      url.searchParams.delete('guerre');
      history.replaceState(null, '', url);
      this.session.accept(code);
      if (this.session.phase === 'joining') this.show();
    }
  }

  private hush: (() => void) | null = null;
  /**
   * Onglet caché ou fenêtre recouverte : le navigateur n'affiche plus rien, mais l'adversaire, lui, joue
   * toujours. (Tant que le terrain se prépare, on lui laisse quelques secondes avant de commencer sans lui.)
   */
  private keep() {
    this.session.wake();
    if (this.match && this.wall && performance.now() - this.wall > (this.scene ? 300 : document.hidden ? 1000 : SLOW_MS)) this.pump();
  }

  /** Quelqu'un lance un défi : on prévient, sans insister. */
  private called(c: Challenge) {
    const g = this.game;
    const now = Date.now();
    if (!g.state.settings.warCalls || g.visiting || this.session.phase !== 'idle' || g.panel === 'war' || document.hidden) return;
    if (c.name === g.state.farmName || typeof this.session.army() === 'string') return;
    if (now - this.lastCall < CALL_GAP_MS || now - (this.calls.get(c.name) ?? 0) < CALL_AGAIN_MS) return;
    this.lastCall = now;
    this.calls.set(c.name, now);
    sound.play('crow');
    g.toast(`${c.name} vous défie à Cocotte War, avec ${c.hens} volailles.`, 'warn', 'war', { kind: 'joinWar', id: c.n, label: 'Relever le défi' });
  }
  answer(n: number) {
    const c = this.session.list.find((x) => x.n === n);
    if (!c) return this.game.toast('Ce défi n’est plus ouvert.', 'info', 'war');
    this.session.accept(c.id);
    if (this.session.phase === 'joining') this.show();
  }
  /** Ouvre la page des défis (openPanel, lui, la refermerait si elle l'était déjà). */
  private show() {
    if (this.game.panel !== 'war') this.game.openPanel('war');
  }

  challenge(mode: WarMode, hidden: boolean) {
    sound.unlock();
    this.session.challenge(mode, hidden);
    if (this.session.phase === 'waiting') sound.play('crow');
  }
  train() {
    sound.unlock();
    void this.session.train();
  }
  buy(id: ArsenalId) {
    this.game.act(() => buyArsenal(this.game.state, id), 'build');
    this.game.save();
  }

  /** L'entraînement oppose à la ferme d'un autre joueur, si possible de taille voisine. */
  private async rival(me: Roster): Promise<Roster | null> {
    const rows = await loadBoard('level', 60);
    const near = rows
      .filter((r) => r.name !== this.game.mine.farmName && r.hens >= MIN_BIRDS)
      .map((r) => ({ r, d: Math.abs(Math.log((r.hens + 1) / (me.birds.length + 1))) + Math.random() * 0.6 }))
      .sort((a, b) => a.d - b.d);
    for (const { r } of near.slice(0, 3)) {
      const row = await fetchFarm(r.name).catch(() => null);
      const s = row ? deserialize(row.save) : null;
      const army = s ? cleanRoster(JSON.parse(JSON.stringify({ ...rosterOf(s), name: r.name }))) : null;
      if (army) return army;
    }
    return null;
  }

  // ------------------------------------------------------------ La bataille ----
  private async begin(m: Match) {
    const g = this.game;
    sound.play('crow');
    this.hail();
    this.wall = performance.now();
    this.group = 0;
    this.aim = null;
    this.stance = 'attack';
    this.shown = null;
    this.overT = 0;
    this.sent = POWERS.map(() => -99);
    // (un autre passage de nuages est peut-être en cours)
    while (g.cloud !== 'off') await sleep(60);
    if (this.match !== m) return;
    g.panel = null;
    g.cancelPlacing();
    g.select(null);
    g.save();
    g.setCloud('in');
    const [{ WarScene }] = await Promise.all([import('../render/warScene'), sleep(CLOUD_MS)]);
    if (this.match !== m) return g.clearCloud();
    this.scene?.dispose();
    const scene = new WarScene(g.renderer.renderer, m, !!g.state.settings.lowGraphics);
    await scene.build();
    if (this.match !== m) {
      scene.dispose();
      return g.clearCloud();
    }
    m.hooks = { onStep: (ev) => scene.step(ev), onJump: () => scene.jump() };
    // (la bataille a pu commencer sans attendre le terrain : on le met à jour)
    if (m.war.tick) scene.jump();
    else this.wall = performance.now();
    this.scene = scene;
    if (import.meta.env.DEV) Object.assign(window, { warScene: scene });
    g.renderer.labels.root.classList.add('off');
    g.clearCloud();
  }

  /** L'adversaire est arrivé pendant qu'on regardait ailleurs : l'onglet le dit. */
  private hail() {
    if (!document.hidden) return;
    const title = document.title;
    document.title = 'Votre adversaire est là !';
    const back = () => {
      if (document.hidden) return;
      document.title = title;
      document.removeEventListener('visibilitychange', back);
    };
    document.addEventListener('visibilitychange', back);
  }

  private pump() {
    const now = performance.now();
    const dt = (now - this.wall) / 1000;
    this.wall = now;
    this.match?.advance(dt);
    return dt;
  }

  private uiT = 0;
  frame() {
    const m = this.match;
    if (!this.scene || !m) return;
    // (le vrai temps écoulé, même si l'appareil saute des images : les gestes suivent la bataille)
    const dt = Math.min(0.5, this.pump());
    this.scene.frame(dt);
    music.setNight(false);
    if ((m.over || m.lost) && !this.shown) {
      this.overT += dt;
      if (this.overT > (m.lost ? 0.2 : 2.8)) {
        this.shown = this.session.settle();
        if (this.shown?.won) sound.play('level');
        // (la prime est à nous, même si l'on ferme l'onglet sur le résultat)
        this.game.save();
        this.game.changed();
      }
    }
    this.uiT += dt;
    if (this.uiT > 0.15) {
      this.uiT = 0;
      this.game.changed();
    }
  }

  /** Retour à la ferme (en pleine bataille : c'est un abandon). */
  async leave() {
    const g = this.game;
    if (this.busy || g.cloud !== 'off') return;
    this.busy = true;
    if (this.match && !this.match.over && !this.match.lost) {
      this.match.leave();
      this.session.settle();
      g.save();
    }
    g.setCloud('in');
    await sleep(CLOUD_MS);
    this.scene?.dispose();
    this.scene = null;
    this.shown = null;
    this.session.close();
    g.wakeFarm();
    g.clearCloud();
    this.busy = false;
  }

  // -------------------------------------------------------------- Les ordres ----
  private get fighting() {
    return !!this.match && !this.match.over && !this.match.lost && !!this.scene;
  }
  pick(group: 0 | 1 | 2) {
    this.group = group;
    sound.play('click');
    this.game.changed();
  }
  attack() {
    if (!this.fighting) return;
    this.match!.order([0, this.group]);
    this.stance = 'attack';
    sound.play('crow');
    this.game.changed();
  }
  defend() {
    if (!this.fighting) return;
    this.match!.order([2, this.group]);
    this.stance = 'defend';
    sound.play('click');
    this.game.changed();
  }
  /** Où en est un coup spécial : prêt, ou la part de chemin déjà faite. */
  state(i: number): { ready: boolean; k: number } {
    const m = this.match;
    if (!m) return { ready: false, k: 0 };
    const c = m.war.camps[m.side];
    const p = POWERS[i];
    const t = m.war.tick;
    // (l'ordre met un instant à partir : le bouton se vide tout de suite)
    if (t - this.sent[i] < 14 && t >= this.sent[i]) return { ready: false, k: 0 };
    const cool = c.wait[i] > t ? 1 - (c.wait[i] - t) / p.wait : 1;
    const k = Math.min(cool, c.energy / p.cost);
    return { ready: k >= 1 && t >= WAR.COUNTDOWN + WAR.FALL && !m.over, k: Math.min(1, Math.max(0, k)) };
  }
  power(i: number) {
    if (!this.fighting || !this.state(i).ready) return;
    if (POWERS[i].aim) this.aim = this.aim === i ? null : i;
    else {
      this.match!.order([3, i, 0, 0]);
      this.sent[i] = this.match!.war.tick;
    }
    sound.play('click');
    this.game.changed();
  }
  /** Le joueur touche le terrain : il vise un coup spécial, ou envoie ses troupes à cet endroit. */
  tap(x: number, y: number) {
    if (!this.fighting) return;
    const at = this.scene!.spot(x, y);
    if (!at) return;
    if (this.aim !== null) {
      const i = this.aim;
      this.aim = null;
      if (!this.state(i).ready) return this.game.changed();
      this.match!.order([3, i, ...at.order]);
      this.sent[i] = this.match!.war.tick;
      this.scene!.ping(at.x, at.z, 0xffd45e, i === 0 ? 3.4 : 1.8);
    } else {
      this.match!.order([1, this.group, ...at.order]);
      this.stance = 'hold';
      this.scene!.ping(at.x, at.z, 0xffffff, 1.3);
    }
    sound.play('pop');
    this.game.changed();
  }
  key(k: string) {
    const n = Number(k);
    if (n >= 1 && n <= POWERS.length) this.power(n - 1);
    else if (k === 'a') this.attack();
    else if (k === 'd') this.defend();
    else if (k === ' ') this.scene!.auto = true;
    else if (k === 'escape') this.aim = null;
    else return false;
    this.game.changed();
    return true;
  }
}
