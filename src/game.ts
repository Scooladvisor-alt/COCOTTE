// Contrôleur : boucle de jeu, entrées, évènements → effets, sauvegarde automatique.
import { AD_REWARD, AUTOSAVE_SECONDS, BOOST, EGG_TYPES, FRESHNESS, LEVELS, PREDATORS, TIME, TURBO } from './config/balance';
import { BREEDS } from './config/breeds';
import { BUILDINGS, COOP_SCALE, STORAGE_SCALE, sizeOf, standLayout } from './config/buildings';
import { sound } from './audio/sound';
import { music } from './audio/music';
import { FarmRenderer, type PickResult } from './render/farmRenderer';
import { DEFAULT_SPOT, FARM_ZOOM } from './render/space';
import { Vector3 as THREE_V } from 'three';
import { deserialize, saveGame } from './save/save';
import { fetchFarm, pushFarm, readGreetings } from './online/farms';
import { nurseryCount } from './sim/nursery';
import * as A from './sim/actions';
import { canPlace } from './sim/buildings';
import { buildingCenter, drainEvents, fmtClock, isNightHour, currentHour, parcelCenter } from './sim/core';
import { fmtMoney } from './sim/economy';
import { henStatus } from './sim/hens';
import { announceLevel } from './sim/progression';
import { ROLES } from './config/staff';
import { JOB_LABELS } from './sim/workers';
import { PREDATOR_INFO, livePredators, setPredatorsQuiet, shootPredator } from './sim/predators';
import { getBuilding, lvl, storageCapacity, storedCount } from './sim/queries';
import { acceptOrder, canDeliver, deliverOrder } from './sim/market';
import { cruiseSpeed } from './sim/boost';
import { createShowcase } from './sim/showcase';
import { fertileStock, hatchesGeese, isIncubator } from './sim/breeding';
import { isTreasure } from './sim/eggs';
import { callKnacker, isRotten } from './sim/knacker';
import { REWARDED_ADS, loadAds, requestAd, tellAdSound, watchConsent, type AdRequest } from './ads';
import { startMarketWatch } from './markets';
import { WarControl } from './war/control';
import { henOfNotice } from './ui/notice';
import type { BootIntent } from './bootTypes';
import { advance, advanceRealtime, beginNight, type NightRun, type OfflineSummary } from './sim/simulation';
import type { ActionResult, AdReward, BuildingType, EggType, FarmPlace, GameEvent, GameState, NotifyAction, ShowResult, Subject } from './sim/types';

export type Selection =
  | { kind: 'hen'; id: number }
  | { kind: 'body'; id: number }
  | { kind: 'robot'; id: number }
  | { kind: 'dog' }
  | { kind: 'worker'; id: number }
  | { kind: 'building'; id: number }
  | { kind: 'parcel'; key: string }
  | { kind: 'petbird'; id: number }
  | { kind: 'petplot' }
  | null;
export type Panel = null | 'shop' | 'market' | 'finance' | 'missions' | 'settings' | 'hens' | 'team' | 'ranking' | 'war';

/** Durée de la traversée de la nuit (ms). */
export const NIGHT_MS = 1000;

/** Une commande livrée sous nos yeux : la boîte se remplit, se ferme et part en camionnette. */
export interface Shipment {
  id: number;
  client: string;
  type: EggType;
  qty: number;
  amount: number;
  /** Où se trouvait sa fiche : parmi les offres (tout juste acceptée) ou les commandes en cours. */
  from: 'offer' | 'active';
  born: number;
}
/** Durée de la scène, moment où l'argent tombe, et petits bruits des œufs déposés (ms) ; voir OrderShipping. */
export const SHIP_MS = 4300;
const SHIP_PAID_MS = 3200;
const SHIP_POPS = [380, 620, 860, 1100, 1340, 1880];

export interface Toast {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'warn' | 'bad';
  /** Ce dont parle le message : sa photo s'affiche sur la notification. */
  about?: Subject;
  born: number;
  /** Même message reçu plusieurs fois : affiché une seule fois avec « ×N ». */
  count: number;
  /** Bouton d'action (ex. : « Livrer » une commande dont le stock est prêt). */
  action?: NotifyAction;
}

/** Durée d'affichage selon l'importance (ms) : les bonnes nouvelles passent vite, les alertes restent. */
export const TOAST_LIFE: Record<Toast['tone'], number> = { info: 3800, good: 4200, warn: 6000, bad: 7500 };
/** Une notification qui propose une action reste plus longtemps (le temps de cliquer). */
export const toastLife = (t: Pick<Toast, 'tone' | 'action'>) => TOAST_LIFE[t.tone] * (t.action ? 2.6 : 1);


const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
/** Durée d'une traversée des nuages (ms). */
export const CLOUD_MS = 1000;
/** On regarde toutes les trois minutes si un coucou est arrivé (et à chaque retour à sa ferme). */
const GREET_EVERY_MS = 180_000;

export class Game {
  state: GameState;
  renderer: FarmRenderer;
  selection: Selection = null;
  panel: Panel = null;
  panelTab: string | null = null;
  /** Placement en cours : type, bâtiment déplacé, orientation (en quarts de tour, 0 à 3). */
  placing: { type: BuildingType; moveId?: number; rot: number } | null = null;
  /** Dernière position du pointeur pendant le placement (pour redessiner le fantôme après un pivot). */
  private ghostAt: [number, number] | null = null;
  ghost: { x: number; z: number; ok: boolean; reason?: string } | null = null;
  toasts: Toast[] = [];
  levelUp: number | null = null;
  /** Résultat du dernier concours agricole (fenêtre du podium). */
  showResult: ShowResult | null = null;
  offline: OfflineSummary | null = null;
  /** « Passer la nuit » est en train de se jouer (le jeu ne tourne pas de lui-même). */
  skipping = false;
  started = false;
  /** Ce que le joueur a choisi sur l'accueil (lu une fois par l'écran titre). */
  intent: BootIntent = 'menu';
  marketWatch = 0;
  /** Visite d'une autre ferme (lecture seule) ; la nôtre attend à côté, intacte. */
  visiting: { name: string; level: number; hens: number } | null = null;
  /** Fermes qui nous ont passé le coucou, en attendant qu'on les remercie. */
  greetings: Array<{ name: string; count: number; at: string }> = [];
  private home: GameState | null = null;
  /** Notre ferme, qu'on soit chez soi ou en visite. */
  get mine() {
    return this.home ?? this.state;
  }
  /** Nuages de transition entre deux fermes : ils couvrent l'écran ('in'), puis se dégagent ('out'). */
  cloud: 'off' | 'in' | 'out' = 'off';
  /** Changement de ferme en cours (voir switchFarm) : aucune sauvegarde pendant le passage. */
  private swapping = false;
  private listeners = new Set<() => void>();
  private toastId = 1;
  private last = performance.now();
  private uiTimer = 0;
  private saveTimer = 0;
  private hover: PickResult | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private down: { x: number; y: number; moved: boolean; button: number } | null = null;
  private pinchDist = 0;
  private raf = 0;
  lastSaveOk = true;
  /** La caméra suit la sélection (poule ou salarié). */
  follow = false;
  /** false en mode démonstration (?nosave) : aucune écriture de sauvegarde. */
  persist = true;
  /** Dernier instant (horloge réelle) où la simulation a été avancée. */
  private wall = performance.now();
  /** Cocotte War : le salon des défis et la bataille en cours. */
  war: WarControl;

  constructor(container: HTMLElement, state: GameState) {
    this.state = state;
    this.renderer = new FarmRenderer(container);
    this.war = new WarControl(this);
    this.renderer.onWildlife = (text, who) => this.toast(text, 'info', who);
    sound.enabled = state.settings.sound;
    music.enabled = state.settings.music;
    music.setVolume(state.settings.musicVolume);
    this.renderer.labels.onClick = (key) => this.onLabelClick(key);
    this.bindInput(this.renderer.renderer.domElement);
    window.addEventListener('resize', () => this.renderer.resize());
    // Onglet caché, application en arrière-plan ou fermée : la ferme s'arrête net, et reprend
    // exactement là où on l'a laissée (aucun temps n'est rattrapé).
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        // personne pour défendre la ferme à l'écran : pas d'attaque tant que l'onglet est caché
        setPredatorsQuiet(this.state, true);
        this.save();
        // l'application passe en arrière-plan : la ferme part en ligne tout de suite
        if (this.started && this.persist && !this.visiting && !this.swapping) void pushFarm(this.state, true);
      } else {
        setPredatorsQuiet(this.state, false);
        this.last = performance.now();
        this.wall = this.last;
        this.changed();
      }
    });
    window.addEventListener('beforeunload', () => this.save());
    // (sur iPhone, une application fermée depuis le sélecteur n'envoie souvent que pagehide)
    window.addEventListener('pagehide', () => this.save());
    this.standOnEarth();
    this.goHome();
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  // ------------------------------------------------------------ Abonnés ----
  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  /** Compte les annonces : un écran qui s'abonne après coup sait qu'il en a manqué une (useGame). */
  news = 0;
  changed() {
    this.news++;
    tellAdSound(this.state.settings.sound);
    for (const l of this.listeners) l();
  }

  replaceState(s: GameState) {
    this.state = s;
    this.selection = null;
    this.placing = null;
    this.renderer.showGhost(null, 1, 0, 0, false);
    this.standOnEarth();
    sound.enabled = s.settings.sound;
    music.setVolume(s.settings.musicVolume);
    music.setEnabled(s.settings.music);
    this.changed();
  }

  // ------------------------------------------------- L'endroit de la ferme sur la Terre ----
  /**
   * Le joueur choisit où se trouve sa ferme (voir PlacePicker). `new` : elle vient d'être créée ; `back` : il
   * revient dans une ferme qui n'a pas encore d'endroit, il le choisit avant de jouer ; `move` : depuis les Réglages.
   */
  choosing: { why: 'new' | 'back' | 'move' } | null = null;
  /** L'écran du choix, prévenu à chaque image et à chaque clic sur la Terre. */
  chooser: { frame(dt: number): void; click(x: number, y: number): void; covered: boolean } | null = null;
  /** La Terre se peint déjà pendant qu'on remplit le formulaire de la nouvelle ferme. */
  warmEarth = false;

  /** La ferme ouverte est à sa place sur la Terre. */
  private standOnEarth() {
    const { lat, lon } = this.state.place ?? DEFAULT_SPOT;
    this.renderer.settle(lat, lon);
  }

  /** Un joueur retrouve sa ferme : si elle n'a pas encore d'endroit sur la Terre, il le choisit d'abord. */
  enter() {
    if (this.state.place) this.start();
    else void this.choosePlace('back');
  }

  /** Les nuages passent, et l'on se retrouve au-dessus de la Terre pour choisir où poser la ferme. */
  async choosePlace(why: 'new' | 'back' | 'move') {
    if (this.choosing || this.visiting || this.cloud !== 'off') return;
    this.panel = null;
    this.placing = null;
    this.select(null);
    this.setCloud('in');
    const R = this.renderer;
    this.warmEarth = true;
    const since = performance.now();
    await sleep(CLOUD_MS);
    // (appareil lent : les nuages restent le temps que la Terre soit peinte)
    while (!R.planetReady && performance.now() - since < 20_000) await sleep(80);
    this.choosing = { why };
    if (!R.planetReady) {
      // pas de Terre à montrer sur cet appareil : la partie commence sans attendre
      this.placeFarm(null);
      return this.clearCloud();
    }
    if (this.showcase) {
      this.showcase = null;
      R.resetWorld();
    }
    R.setExplore(true);
    this.changed();
    this.clearCloud();
  }

  /** L'endroit est choisi (ou remis à plus tard) : la vue descend sur la ferme. */
  placeFarm(place: FarmPlace | null) {
    if (!this.choosing) return;
    // (hors des Réglages, la partie n'a pas encore commencé : elle commence une fois la ferme posée)
    const fresh = this.choosing.why !== 'move';
    if (place) this.state.place = place;
    this.choosing = null;
    this.chooser = null;
    this.warmEarth = false;
    this.renderer.setExplore(false);
    this.standOnEarth();
    this.wall = this.last = performance.now();
    this.goHome(true);
    if (fresh) this.start();
    this.renderer.arrive();
    if (place || fresh) {
      this.save();
      if (this.persist) void pushFarm(this.state, true);
    }
    this.changed();
  }

  /** Une image au-dessus de la Terre : la partie attend. */
  private choosingFrame(dt: number) {
    this.wall = performance.now();
    this.renderer.wantInset = 0;
    this.renderer.update(this.state, dt);
    this.chooser?.frame(dt);
    if (!this.chooser?.covered) this.renderer.render(dt);
  }

  /** Nuit en train de passer : son calcul, l'heure réelle de départ, et la vue qui la montre. */
  private night: { run: NightRun; born: number } | null = null;
  /** Écran de la nuit (voir NightFall) : mis à jour à chaque image. */
  nightView: { show(p: number, clock: string): void } | null = null;

  /**
   * « Passer la nuit » : la lune traverse le ciel en une seconde au-dessus de la ferme, dont la
   * lumière suit l'heure qui défile, et le jour se lève à 6 h 30 avec un petit résumé. La nuit est
   * calculée par tranches, au fil des images (mêmes règles que le jeu).
   */
  skipNight() {
    if (!this.started || this.night || this.skipping) return;
    const run = beginNight(this.state);
    if (!run) return;
    this.night = { run, born: performance.now() };
    this.skipping = true;
    this.select(null);
    this.changed();
  }

  /** Une image de la nuit : on calcule jusqu'à l'heure que l'animation a atteinte, sans jamais bloquer l'écran. */
  private nightFrame() {
    const n = this.night!;
    const now = performance.now();
    const goal = Math.min(1, (now - n.born) / NIGHT_MS);
    let over = false;
    while (!over && (goal >= 1 || n.run.progress() < goal)) {
      over = n.run.advance(4);
      if (performance.now() - now > 22) break;
    }
    // seuls les messages utiles remontent (pas les effets visuels de toute une nuit)
    for (const e of drainEvents(this.state)) if (e.kind === 'notify' || e.kind === 'levelUp' || e.kind === 'mission' || e.kind === 'orderDelivered') this.onEvent(e);
    this.nightView?.show(n.run.progress(), fmtClock(this.state.clock.t));
    if (!over) return;
    const sum = n.run.summary();
    this.night = null;
    this.skipping = false;
    const parts = [`${sum.eggsLaid || 'aucun'} œuf${sum.eggsLaid > 1 ? 's' : ''} pondu${sum.eggsLaid > 1 ? 's' : ''}`];
    if (sum.hatched) parts.push(`${sum.hatched} poussin${sum.hatched > 1 ? 's' : ''} né${sum.hatched > 1 ? 's' : ''}`);
    if (sum.hensLost) parts.push(`${sum.hensLost} poule${sum.hensLost > 1 ? 's' : ''} perdue${sum.hensLost > 1 ? 's' : ''}`);
    this.toast(`Bonjour ! La nuit est passée : ${parts.join(', ')}.`, sum.hensLost ? 'warn' : 'good', { bird: { breed: 'rousse', rooster: true } });
    this.save();
    this.changed();
  }

  /** Commandes qui partent sous les yeux du joueur (scène de livraison de l'onglet Commandes). */
  shipments: Shipment[] = [];

  /** Accepte une commande ; si le stock est là, elle part aussitôt (même quand le jeu est en pause). */
  takeOrder(id: number) {
    const o = this.state.orders.find((x) => x.id === id);
    if (!o || !this.act(() => acceptOrder(this.state, id))) return;
    if (canDeliver(this.state, o)) this.ship(id, true);
  }

  /** Livre une commande en cours. */
  ship(id: number, offer = false) {
    this.shipFrom = offer ? 'offer' : 'active';
    this.act(() => deliverOrder(this.state, id), 'click');
  }
  private shipFrom: Shipment['from'] | null = null;

  private orderDelivered(e: Extract<GameEvent, { kind: 'orderDelivered' }>) {
    const from = this.shipFrom ?? 'active';
    this.shipFrom = null;
    // l'onglet Commandes est sous les yeux : on y voit partir la commande ; sinon, une notification
    if (this.panel === 'market' && this.panelTab === 'orders' && !this.visiting && !this.night) {
      const sh: Shipment = { id: e.id, client: e.client, type: e.type, qty: e.qty, amount: e.amount, from, born: performance.now() };
      this.shipments = [...this.shipments.filter((x) => x.id !== e.id), sh];
      for (const t of SHIP_POPS) window.setTimeout(() => sound.play('pop'), t);
      window.setTimeout(() => sound.play('coin'), SHIP_PAID_MS);
      window.setTimeout(() => {
        this.shipments = this.shipments.filter((x) => x !== sh);
        this.changed();
      }, SHIP_MS);
      this.changed();
    } else this.toast(`Commande ${e.client} livrée : ${e.qty} ${EGG_TYPES[e.type].many}, +${fmtMoney(e.amount)}.`, 'good', 'order');
  }

  /** Page d'accueil : la ferme vitrine vit derrière le titre, la caméra dérive lentement au-dessus. */
  private showcase: GameState | null = null;
  private landingT = 0;
  private landingFrame(dt: number) {
    const R = this.renderer;
    if (!this.showcase) {
      this.showcase = createShowcase();
      R.resetWorld();
      this.landingT = 0;
    }
    const s = this.showcase;
    advance(s, dt);
    drainEvents(s);
    R.selectedHen = R.selectedPetBird = R.selectedBuilding = R.selectedWorker = R.selectedRobot = -1;
    R.selectedDog = false;
    R.hoverParcel = '';
    this.landingT += dt;
    const t = this.landingT;
    R.zoom = (window.innerWidth > 820 || window.innerWidth > window.innerHeight ? 1.8 : 1.4) + Math.sin(t * 0.07) * 0.12;
    // la ferme se place à côté du titre (à droite sur grand écran, en haut sur téléphone)
    const q = R.camera.quaternion;
    const right = new THREE_V(1, 0, 0).applyQuaternion(q).setY(0).normalize();
    const down = new THREE_V(0, -1, 0).applyQuaternion(q).setY(0).normalize();
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const halfH = R.viewHeight / 2 / R.zoom;
    const wide = window.innerWidth > 820 || window.innerWidth > window.innerHeight;
    const cx = 15 + Math.sin(t * 0.05) * 1.8;
    const cz = 25.2 + Math.sin(t * 0.037 + 1) * 1.3;
    const off = wide ? -halfH * aspect * 0.36 : 0;
    const offV = wide ? 0 : halfH * 0.42;
    R.target.set(cx + right.x * off + down.x * offV, 0, cz + right.z * off + down.z * offV);
    R.updateCamera();
    R.update(s, dt);
    R.render(dt);
  }

  /**
   * Recentre la vue sur la ferme. Sur un téléphone à l'horizontale, l'écran est bas : on recule un
   * peu et on vise plus haut, pour voir les bâtiments plutôt que la route. Sur grand écran, la ferme
   * se place au milieu de ce que le tableau de bord (à gauche) et le menu (à droite) laissent voir.
   */
  goHome(resetZoom = false) {
    const short = window.innerHeight <= 540 && window.innerWidth > window.innerHeight;
    const R = this.renderer;
    const near = short ? 1.15 : 1.35;
    // (parti dans le ciel ou dans l'espace : on revient en vol, sinon la vue se recentre d'un coup)
    const high = !resetZoom && R.zoom < FARM_ZOOM;
    if (resetZoom) R.setZoom(near, true);
    R.focusOn(short ? 13 : 15, short ? 23 : 25.5);
    if (window.innerWidth > 820 && !short) {
      const shift = ((100 / window.innerHeight) * (R.viewHeight / (high ? near : R.zoom))) / Math.SQRT2;
      R.focusOn(R.target.x - shift, R.target.z + shift);
    }
    if (high) R.fly(near);
  }

  start() {
    if (this.showcase) {
      // fin de l'accueil : place à la vraie ferme
      this.showcase = null;
      this.renderer.resetWorld();
      this.goHome(true);
    }
    this.started = true;
    loadAds(this.state.settings.sound);
    watchConsent(() => this.changed());
    // vrais cours de l'or et de l'Euribor (le jeu tourne aussi sans réseau, sur les derniers connus)
    if (!this.marketWatch) this.marketWatch = startMarketWatch(() => this.changed());
    // demande au navigateur de ne pas effacer la sauvegarde pour faire de la place
    if (this.persist) void navigator.storage?.persist?.().catch(() => false);
    sound.unlock();
    music.enabled = this.state.settings.music;
    music.setVolume(this.state.settings.musicVolume);
    music.start();
    // (pas de rattrapage hors ligne : la ferme reprend exactement là où on l'avait laissée)
    this.changed();
    if (this.persist) {
      void this.checkGreetings();
      window.setInterval(() => void this.checkGreetings(), GREET_EVERY_MS);
    }
  }

  /** Temps passé depuis le début de la partie (secondes réelles). */
  private playT = 0;

  /** Va voir si d'autres fermes nous ont passé le coucou (silencieux si le réseau ou le serveur manque). */
  async checkGreetings() {
    if (!this.started || !this.persist || this.visiting || this.showcase || document.hidden) return;
    let rows;
    try {
      rows = await readGreetings();
    } catch {
      return;
    }
    if (!rows.length) return;
    for (const r of rows) {
      const known = this.greetings.find((g) => g.name === r.from_name);
      if (known) {
        known.count++;
        if (r.sent_at > known.at) known.at = r.sent_at;
      } else this.greetings.push({ name: r.from_name, count: 1, at: r.sent_at });
    }
    if (!this.visiting) sound.play('pop');
    this.changed();
  }

  // ------------------------------------------------------------- Boucle ----
  private frame(now: number) {
    this.raf = requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.choosing) return this.choosingFrame(dt);
    if (this.warmEarth) this.renderer.preparePlanet(this.cloud === 'off' ? 6 : 24);
    if (!this.started) return this.landingFrame(dt);
    if (this.war.active) return this.war.frame();
    const modal = this.levelUp !== null || this.offline !== null || this.showResult !== null || this.ad !== null;
    if (this.started && !modal && !this.skipping) {
      // images au compte-gouttes (fenêtre recouverte, onglet ralenti par le navigateur) :
      // on rattrape tout le temps réel écoulé au lieu de le perdre
      // (au plus deux secondes : une longue absence ne se rattrape pas, le jeu était à l'arrêt)
      const gap = (performance.now() - this.wall) / 1000;
      if (gap > 0.3) advanceRealtime(this.state, Math.min(gap, 2));
      else advance(this.state, dt);
    }
    // la Terre se peint en coulisses, quelques millisecondes par image, une fois la partie lancée
    this.playT += dt;
    if (this.playT > 4) this.renderer.preparePlanet();
    this.renderer.grounded = this.placing !== null;
    if (this.night) this.nightFrame();
    this.wall = performance.now();
    for (const e of drainEvents(this.state)) this.onEvent(e);
    // (graphismes allégés seulement si le joueur le demande : jamais d'office, même sur téléphone)
    this.renderer.setLowGraphics(!!this.state.settings.lowGraphics);
    this.renderer.selectedHen = this.selection?.kind === 'hen' ? this.selection.id : -1;
    this.renderer.selectedBody = this.selection?.kind === 'body' ? this.selection.id : -1;
    this.renderer.selectedPetBird = this.selection?.kind === 'petbird' ? this.selection.id : -1;
    this.renderer.selectedBuilding = this.selection?.kind === 'building' ? this.selection.id : -1;
    this.renderer.selectedWorker = this.selection?.kind === 'worker' ? this.selection.id : -1;
    this.renderer.selectedRobot = this.selection?.kind === 'robot' ? this.selection.id : -1;
    this.renderer.selectedDog = this.selection?.kind === 'dog';
    this.renderer.hoverParcel = this.selection?.kind === 'parcel' ? this.selection.key : this.hover?.kind === 'parcel' && !this.state.parcels.includes(this.hover.key) ? this.hover.key : '';
    this.renderer.update(this.state, dt);
    music.setNight(this.isNight());
    this.ambience(dt);
    this.updateLabels();
    this.renderer.render(dt);

    // validation de la sélection (poule vendue/morte, bâtiment démoli)
    if (this.selection?.kind === 'hen' || this.selection?.kind === 'body') {
      const { id } = this.selection;
      // (elle vient de mourir sous nos yeux : sa fiche dit de quoi, et propose l'équarrisseur)
      if (this.selection.kind === 'body' || !this.state.hens.some((h) => h.id === id)) this.selection = this.state.carcasses.some((c) => c.id === id) ? { kind: 'body', id } : null;
    }
    if (this.selection?.kind === 'building' && !getBuilding(this.state, this.selection.id)) this.selection = null;
    if (this.selection?.kind === 'worker') {
      const id = this.selection.id;
      const w = this.state.workers.find((x) => x.id === id);
      if (!w) this.selection = null;
    }
    // caméra qui suit la poule ou le salarié sélectionné
    if (this.follow && this.selection) {
      const p =
        this.selection.kind === 'hen'
          ? this.renderer.henPosition(this.selection.id)
          : this.selection.kind === 'worker'
            ? this.renderer.workerPosition(this.selection.id)
            : this.selection.kind === 'dog'
              ? this.renderer.dogRoot()?.position ?? null
              : this.selection.kind === 'robot'
                ? this.renderer.robotRoot(this.selection.id)?.position ?? null
                : null;
      if (p) {
        this.renderer.target.x += (p.x - this.renderer.target.x) * Math.min(1, dt * 4);
        this.renderer.target.z += (p.z - this.renderer.target.z) * Math.min(1, dt * 4);
        this.renderer.updateCamera();
      }
    } else if (this.follow && !this.selection) this.follow = false;

    this.toasts = this.toasts.filter((t) => now - t.born < toastLife(t));
    this.uiTimer += dt;
    if (this.uiTimer > 0.2) {
      this.uiTimer = 0;
      this.renderer.wantInset = freeMiddle();
      this.changed();
    }
    this.saveTimer += dt;
    if (this.started && this.saveTimer > AUTOSAVE_SECONDS) {
      this.saveTimer = 0;
      this.save();
    }
  }

  save() {
    if (!this.started || !this.persist || this.visiting || this.swapping) return false;
    this.lastSaveOk = saveGame(this.state);
    // le registre en ligne (classement et visites) : en tâche de fond, sans gêner le jeu
    if (this.lastSaveOk) void pushFarm(this.state);
    return this.lastSaveOk;
  }

  // ------------------------------------------------------------- Visites ----
  /** Va voir la ferme d'un autre joueur : même vue que la nôtre, mais rien ne se touche. */
  async visitFarm(name: string): Promise<boolean> {
    if (this.cloud !== 'off') return false;
    this.panel = null;
    this.setCloud('in');
    try {
      // les nuages ont le temps de couvrir l'écran pendant que la ferme se télécharge
      const [row] = await Promise.all([fetchFarm(name), sleep(CLOUD_MS)]);
      const visited = row ? deserialize(row.save) : null;
      if (!row || !visited) {
        this.toast('Cette ferme n’est pas visitable pour le moment.', 'warn');
        this.clearCloud();
        return false;
      }
      // la visite ne change rien : ni prédateurs, ni son ou musique de l'autre joueur
      visited.settings.predators = false;
      visited.settings.sound = this.state.settings.sound;
      visited.settings.music = this.state.settings.music;
      visited.settings.musicVolume = this.state.settings.musicVolume;
      visited.clock.speed = 1;
      visited.tutorial.done = true;
      visited.boost = { left: 0, wait: Infinity, on: false };
      visited.turbo = { left: 0, on: false };
      // (une ancienne partie vient d'être remise à jour : ses messages ne regardent pas le visiteur)
      drainEvents(visited);
      if (!this.visiting) {
        this.save();
        this.home = this.state;
      }
      this.visiting = { name: row.name, level: row.level, hens: row.hens };
      this.select(null);
      this.panel = null;
      this.placing = null;
      this.renderer.resetWorld();
      this.replaceState(visited);
      this.goHome(true);
      this.clearCloud();
      return true;
    } catch {
      this.toast('Impossible de joindre le serveur. Vérifiez votre connexion.', 'warn');
      this.clearCloud();
      return false;
    }
  }

  /**
   * Change de ferme (connexion à une autre ferme depuis les Réglages) : les nuages passent, et la
   * ferme ouverte devient celle de l'appareil. L'appelant a déjà mis l'ancienne de côté et enregistré
   * la nouvelle.
   */
  async switchFarm(next: GameState): Promise<boolean> {
    if (this.visiting || this.cloud !== 'off') return false;
    // le nom en ligne est déjà celui de la nouvelle ferme : pendant le passage, l'ancienne n'est
    // plus ni enregistrée ni envoyée (elle ne doit pas écraser la nouvelle)
    this.swapping = true;
    this.panel = null;
    this.setCloud('in');
    await sleep(CLOUD_MS);
    this.select(null);
    this.placing = null;
    this.renderer.resetWorld();
    this.replaceState(next);
    this.swapping = false;
    this.save();
    this.goHome(true);
    this.wall = performance.now();
    this.last = performance.now();
    this.clearCloud();
    this.toast(`Ferme ouverte : ${next.farmName}.`, 'good');
    void this.checkGreetings();
    return true;
  }

  setCloud(c: 'off' | 'in' | 'out') {
    this.cloud = c;
    this.changed();
  }
  /** Les nuages se dégagent et laissent voir la nouvelle ferme. */
  clearCloud() {
    this.setCloud('out');
    window.setTimeout(() => this.cloud === 'out' && this.setCloud('off'), CLOUD_MS);
  }

  /** Après une bataille : la ferme se redessine et reprend là où elle s'était arrêtée. */
  wakeFarm() {
    this.renderer.wake();
    this.wall = this.last = performance.now();
    this.changed();
  }

  /** Retour à notre ferme, exactement comme on l'a laissée. */
  async leaveVisit() {
    if (!this.visiting || !this.home || this.cloud !== 'off') return;
    this.setCloud('in');
    await sleep(CLOUD_MS);
    if (!this.visiting || !this.home) return this.clearCloud();
    const home = this.home;
    this.home = null;
    this.visiting = null;
    this.select(null);
    this.panel = null;
    this.renderer.resetWorld();
    this.replaceState(home);
    this.goHome(true);
    this.wall = performance.now();
    this.last = performance.now();
    this.clearCloud();
    void this.checkGreetings();
  }

  toast(text: string, tone: Toast['tone'] = 'info', about?: Subject, action?: NotifyAction) {
    const now = performance.now();
    const dup = this.toasts.find((t) => t.text === text);
    if (dup) {
      // déjà affiché : on le remonte avec un compteur plutôt que de l'empiler
      dup.born = now;
      dup.count++;
      dup.about = about;
      this.toasts = [...this.toasts.filter((t) => t !== dup), dup];
      this.changed();
      return;
    }
    // (le prix de l'équarrisseur suit le nombre de corps : tous les messages qui le proposent disent le même)
    if (action?.kind === 'callKnacker') for (const t of this.toasts) if (t.action?.kind === action.kind) t.action = action;
    this.toasts.push({ id: this.toastId++, text, tone, about, born: now, count: 1, action });
    // au-delà de 6 en attente, on oublie d'abord les plus anciennes informations (les alertes restent)
    while (this.toasts.length > 6) {
      const i = this.toasts.findIndex((t) => t.tone === 'info' || t.tone === 'good');
      this.toasts.splice(i >= 0 ? i : 0, 1);
    }
    this.changed();
  }

  /** Bouton d'une notification : livre la commande prête, puis ferme la notification. */
  runToastAction(t: Toast) {
    if (t.action?.kind === 'deliverOrder') {
      const id = t.action.id;
      this.act(() => deliverOrder(this.state, id), 'coin');
    } else if (t.action?.kind === 'startBoost') this.setSpeed(BOOST.speed);
    else if (t.action?.kind === 'callKnacker') this.callKnacker();
    else if (t.action?.kind === 'joinWar') this.war.answer(t.action.id);
    this.dismissToast(t.id);
  }

  /** Fait venir l'équarrisseur : les messages qui le proposaient n'ont plus lieu d'être. */
  callKnacker() {
    if (this.act(() => callKnacker(this.state), 'buy')) this.toasts = this.toasts.filter((t) => t.action?.kind !== 'callKnacker');
  }

  dismissToast(id: number) {
    this.toasts = this.toasts.filter((t) => t.id !== id);
    this.changed();
  }

  /** Le joueur l'a dépliée pour la lire : elle reste encore tout son temps. */
  holdToast(id: number) {
    const t = this.toasts.find((x) => x.id === id);
    if (t) t.born = performance.now();
    this.changed();
  }

  /** Exécute une action joueur et donne un retour immédiat. */
  act(fn: () => ActionResult, okSound: Parameters<typeof sound.play>[0] = 'click'): boolean {
    sound.unlock();
    // en visite, on regarde sans toucher
    if (this.visiting) return false;
    const r = fn();
    if (!r.ok) {
      if (r.reason) this.toast(r.reason, 'warn', r.reason.startsWith('Fonds insuffisants') ? 'money' : undefined);
      sound.play('error');
    } else sound.play(okSound);
    this.changed();
    return r.ok;
  }

  // ----------------------------------------------------------- Évènements ----
  private onEvent(e: GameEvent) {
    const R = this.renderer;
    switch (e.kind) {
      case 'eggLaid':
        R.particles.burst(e.x, e.ground ? 0.2 : 0.55, e.z, 0xfff1b8, 6, { speed: 0.5, up: 1.6, size: 0.6 });
        sound.play('egg');
        break;
      case 'eggsCollected':
        R.labels.float(e.x, 0.9, e.z, `+${e.count} œuf${e.count > 1 ? 's' : ''}`, 'egg');
        sound.play('pop');
        break;
      case 'sale': {
        const lbl = e.channel === 'etal' || e.channel === 'animalerie' ? '' : e.channel === 'cooperative' ? ' coop.' : e.channel === 'commandes' ? ' commande' : ' contrat';
        R.labels.float(e.x, 1.7, e.z, `+${fmtMoney(e.amount)}${lbl}`, 'money');
        R.particles.burst(e.x, 1.2, e.z, 0xf5c542, 6, { speed: 0.6, up: 1.8, size: 0.8 });
        // (une commande qu'on regarde partir : l'argent tombe à la fin de la scène)
        if (e.channel !== 'commandes' || !this.shipments.length) sound.play('coin');
        break;
      }
      case 'orderDelivered':
        this.orderDelivered(e);
        break;
      case 'boost':
        if (e.state === 'ready') {
          this.toast('Trois minutes en vitesse ×2 offertes ! Utilisez-les quand vous voulez, en une ou plusieurs fois.', 'good', 'boost', { kind: 'startBoost', id: 0, label: 'Lancer' });
          sound.play('level');
        } else this.toast('Votre temps ×2 est écoulé, retour à la vitesse normale. Le prochain sera offert dans une dizaine de minutes.', 'info', 'boost');
        break;
      case 'turboOver':
        this.toast('Vos cinq minutes en ×3 sont écoulées, retour à la vitesse normale.', 'info', 'boost');
        break;
      case 'money':
        R.labels.float(e.x, 1, e.z, `+${fmtMoney(e.amount)}`, 'money');
        sound.play('coin');
        break;
      case 'purchase':
        sound.play('buy');
        break;
      case 'build':
      case 'upgrade':
        sound.play('build');
        break;
      case 'demolish':
        R.particles.burst(e.x, 0.4, e.z, 0xcdb48a, 26, { speed: 2, up: 2 });
        sound.play('build');
        break;
      case 'parcel':
        sound.play('level');
        break;
      case 'henArrived': {
        const h = this.state.hens.find((x) => x.id === e.henId);
        if (h && e.from !== undefined) {
          // sortie du tuyau du couvoir : la même poule se pose, quelques plumes volent
          R.adoptBird(e.from, h);
          R.particles.burst(h.x, 0.35, h.z, BREEDS[h.breed].look.body, 5, { speed: 0.9, up: 1.1, gravity: 1.1, size: 0.8, life: 1.2 });
          sound.play('puff');
        } else if (h) R.particles.burst(h.x, 0.5, h.z, 0xffffff, 10, { speed: 0.8, up: 1.5, gravity: 1.5 });
        sound.play('cluck');
        break;
      }
      case 'cluck':
        sound.play('cluck');
        break;
      case 'workerArrived': {
        const w = this.state.workers.find((x) => x.id === e.workerId);
        R.particles.burst(e.x, 0.6, e.z, 0xffffff, 16, { speed: 1.2, up: 1.8, gravity: 2 });
        if (w) R.labels.float(e.x, 1.6, e.z, `${w.name} arrive`, 'egg');
        sound.play('buy');
        break;
      }
      case 'showResult':
        this.showResult = e.result;
        sound.play(e.result.place <= 3 ? 'level' : 'coin');
        break;
      case 'levelUp':
        this.levelUp = e.level;
        announceLevel(this.state, e.level);
        sound.play('level');
        break;
      case 'mission':
        this.toast(`Mission accomplie : ${e.title}${e.money ? `, +${fmtMoney(e.money)}` : ''}.`, 'good', 'mission');
        sound.play('level');
        break;
      case 'notify':
        this.toast(e.text, e.tone, e.about, e.action);
        break;
      case 'predatorSpawn': {
        sound.play(e.species === 'hawk' ? 'screech' : 'alarm');
        if (e.species !== 'hawk') sound.play('squawk');
        // le joueur doit pouvoir réagir : on repasse en vitesse normale
        if (this.state.settings.predatorSlowdown && cruiseSpeed(this.state) > 1 && !this.visiting)
          this.toast(`Attaque ! Le temps repasse en vitesse normale, votre ×${cruiseSpeed(this.state)} attend la fin de l’attaque.`, 'warn', 'boost');
        break;
      }
      case 'shot': {
        if (e.by < 0) {
          // tir « divin » du joueur : un trait de lumière tombe du ciel sur la cible
          R.shots.tracer(e.x1 + 0.6, e.y1 + 7, e.z1 + 0.6, e.x1, e.y1, e.z1, 0xfff6c9);
          R.shots.flash(e.x1, e.y1, e.z1, 0xfff1a8, 2.2, 0.16);
          R.shots.shockwave(e.x1, e.z1, 0xffffff, 1.4);
          R.shake(0.22);
          sound.play('shot');
        } else {
          const m = R.muzzleOf(e.by);
          const x0 = m?.x ?? e.x0;
          const y0 = m?.y ?? e.y0;
          const z0 = m?.z ?? e.z0;
          R.shots.flash(x0, y0, z0, 0xffd27a, 0.9, 0.09);
          R.shots.tracer(x0, y0, z0, e.x1, e.y1, e.z1);
          R.particles.burst(x0, y0, z0, 0xd9d4cc, 4, { speed: 0.35, up: 0.5, gravity: -0.4, size: 0.9, life: 0.9 });
          if (!e.hit) R.particles.burst(e.x1, Math.max(0.15, e.y1), e.z1, e.y1 > 1 ? 0xe8e4dc : 0xc8ab7a, 6, { speed: 0.7, up: 1.3, size: 0.7 });
          sound.play('shotFar');
        }
        break;
      }
      case 'predatorHit': {
        const fur = e.species === 'fox' ? 0xd7692a : e.species === 'wolf' ? 0x8d8f94 : 0x7d5534;
        R.particles.burst(e.x, e.y + 0.1, e.z, fur, e.killed ? 22 : 12, { speed: 1.4, up: 1.6, size: 0.9, life: 1.1 });
        R.particles.burst(e.x, e.y + 0.1, e.z, 0xffffff, 6, { speed: 1, up: 2, size: 0.6 });
        sound.play(e.species === 'hawk' ? 'screech' : 'yelp');
        if (e.killed) R.labels.float(e.x, e.y + 1, e.z, `${PREDATOR_INFO[e.species].name} abattu${PREDATOR_INFO[e.species].female ? 'e' : ''} !`, 'money');
        else R.labels.float(e.x, e.y + 0.9, e.z, 'Touché !', 'egg');
        break;
      }
      case 'henTaken': {
        R.particles.burst(e.x, 0.4, e.z, 0xf6f1e7, 20, { speed: 1.3, up: 1.8, gravity: 1, size: 1, life: 1.6 });
        sound.play('squawk');
        break;
      }
      case 'fence':
        break;
      case 'dogBark':
        if (this.renderer.onScreen(new THREE_V(e.x, 0.3, e.z))) sound.play('bark');
        break;
      case 'hatch':
        R.particles.burst(e.x, 0.75, e.z, 0xf6d548, 22, { speed: 1.1, up: 1.6, gravity: 1.5, life: 1.3 });
        R.particles.burst(e.x, 0.75, e.z, 0xf3ece0, 10, { speed: 0.7, up: 1.2, gravity: 2.5, size: 0.7 });
        R.labels.float(e.x, 1.3, e.z, `${e.count} poussin${e.count > 1 ? 's' : ''} !`, 'egg');
        sound.play('peep');
        break;
      case 'incubated':
        // l'œuf fécondé rejoint la couveuse : on le voit arriver
        R.labels.float(e.x, 1.25, e.z, `+${e.count} œuf${e.count > 1 ? 's' : ''} en couveuse`, 'egg');
        R.particles.burst(e.x, 0.75, e.z, 0xffd28a, 6, { speed: 0.4, up: 0.8, gravity: 1, size: 0.5, life: 0.9 });
        sound.play('pop');
        break;
      case 'crow':
        if (this.renderer.onScreen(new THREE_V(e.x, 0.3, e.z)) || Math.random() < 0.5) sound.play('crow');
        break;
      case 'grownUp': {
        const h = this.state.hens.find((x) => x.id === e.henId);
        if (h) R.particles.burst(h.x, 0.5, h.z, 0xfff1b8, 12, { speed: 0.8, up: 1.4, gravity: 1.5 });
        break;
      }
      case 'phoenix':
        // gerbe d'éclats vert, rose et rouge : la poule légendaire pond, ou se relève
        for (const col of [0x4fd68f, 0xff7ab8, 0xff3d5a]) R.particles.burst(e.x, 0.3, e.z, col, e.big ? 26 : 8, { speed: e.big ? 1.5 : 0.7, up: e.big ? 2.8 : 1.6, gravity: 1.2, life: e.big ? 1.8 : 1.1 });
        if (e.big) {
          R.labels.float(e.x, 1.4, e.z, 'Elle se relève !', 'egg');
          sound.play('crow');
        }
        break;
      case 'eggRotten':
        R.particles.burst(e.x, 0.2, e.z, 0x8f9a5c, 10, { speed: 0.4, up: 0.8, gravity: 0.6, size: 0.7, life: 1.4 });
        break;
      case 'henRescued':
        R.labels.float(e.x, 1, e.z, 'Sauvée !', 'money');
        R.particles.burst(e.x, 0.4, e.z, 0xf6f1e7, 10, { speed: 1, up: 1.6, gravity: 1, life: 1.2 });
        break;
      case 'customerMood': {
        // réaction brève du client, sans bulle permanente
        if (e.mood !== 'expensive' && e.mood !== 'empty' && e.mood !== 'impatient') break;
        const c = this.state.customers.find((x) => x.id === e.customerId);
        if (c) R.labels.float(c.x, 1.55, c.z, e.mood === 'expensive' ? 'Trop cher !' : e.mood === 'impatient' ? 'Trop d’attente !' : 'Rupture !', e.mood === 'empty' ? 'bad' : 'warn');
        break;
      }
      case 'henGone': {
        // mise en vente : elle quitte le pré, et on dit pourquoi (elle n'a pas disparu)
        const b = e.reason === 'moved' ? this.state.petShop.birds.find((x) => x.id === e.henId) : undefined;
        if (b) R.labels.float(b.x, 0.9, b.z, 'En vente', 'egg');
        break;
      }
      case 'newDay':
        break;
    }
  }

  // ----------------------------------------------------------- Étiquettes ----
  private updateLabels() {
    const L = this.renderer.labels;
    const s = this.state;
    L.begin();
    // Par défaut, aucun texte au-dessus des éléments : la sélection (surbrillance + fiche)
    // donne les informations. Les anciennes étiquettes restent disponibles en option.
    if (!s.settings.labels) {
      // seule exception : un petit écriteau discret quand il y a quelque chose à faire
      this.todoSigns();
      L.end();
      return;
    }
    const show = true;
    const z = this.renderer.zoom;
    const gauge = (r: number) => {
      const v = Math.max(0, Math.min(1, r));
      const tone = v < 0.25 ? 'bad' : v < 0.5 ? 'warn' : 'good';
      return `<span class="lg ${tone}"><i style="width:${Math.round(v * 100)}%"></i></span><em>${Math.round(v * 100)} %</em>`;
    };
    for (const b of s.buildings) {
      if (this.placing?.moveId === b.id) continue;
      const def = BUILDINGS[b.type];
      const c = b.type === 'stand' ? standLayout(b.level).center : buildingCenter(b);
      const L1 = lvl(b);
      let info = '';
      let cls = '';
      const height = b.type === 'goosehouse' ? 2.2 + b.level * 0.25 : b.type === 'coop' ? (2.3 + b.level * 0.15) * COOP_SCALE : b.type === 'storage' ? 1.9 * STORAGE_SCALE : b.type === 'stand' ? standLayout(b.level).height : b.type === 'nursery' ? 2.3 + b.level * 0.35 : b.type === 'petshop' ? 3.2 : b.type === 'feeder' && b.level === 3 ? 2.2 : 1.1;
      if (b.type === 'nest') {
        if (b.eggIds.length > 0) {
          info = `<em>${b.eggIds.length} œuf${b.eggIds.length > 1 ? 's' : ''}</em>`;
          cls = 'action';
        } else if (!show || z < 1) continue;
        else info = `<em>vide</em>`;
      } else if (!show) continue;
      else if (b.type === 'coop' || b.type === 'goosehouse') {
        const occ = s.hens.filter((h) => h.coopId === b.id).length;
        info = `<em>${occ}/${L1.capacity}</em>`;
        if (b.closed) info += '<em>fermé</em>';
        if (b.cleanliness < 35) (cls = 'alert'), (info += '<em>sale</em>');
      } else if (b.type === 'nursery') {
        info = `<em>${nurseryCount(s, b)}/${L1.capacity} poussins</em>`;
      } else if (b.type === 'feeder' || b.type === 'drinker') {
        const r = b.stock / L1.capacity;
        info = gauge(r);
        if (r < 0.15) cls = 'alert';
      } else if (b.type === 'storage') {
        const n = storedCount(s);
        info = gauge(n / Math.max(1, storageCapacity(s))).replace(/<em>.*<\/em>/, `<em>${n}/${storageCapacity(s)}</em>`);
        if (n >= storageCapacity(s)) cls = 'alert';
      } else if (b.type === 'stand') {
        const open = currentHour(s) >= TIME.SHOP_OPEN && currentHour(s) < TIME.SHOP_CLOSE;
        info = `<em>${open ? fmtMoney(s.prices.roux) : 'fermé'}</em>`;
      } else if (b.type === 'dustbath') {
        if (z < 1.2) continue;
      }
      if (z < 0.95 && !cls) continue; // vue éloignée : seulement les alertes et actions
      const name = b.type === 'storage' ? 'Stockage' : b.type === 'stand' ? 'Étal' : def.name;
      L.set(`b${b.id}`, c.x, height, c.z, `<b>${name}</b>${info}`, cls);
    }
    // parcelles à vendre
    if (!this.placing) {
      for (const key of candidateParcels(s)) {
        const [c, r] = key.split(',').map(Number);
        const chk = A.checkBuyParcel(s, key);
        const price = A.parcelCost(s.parcels.length);
        const locked = chk.reason?.startsWith('Niveau');
        const need = LEVELS.find((l) => l.maxParcels > s.parcels.length)?.level ?? 10;
        const [px, pz] = parcelCenter(c, r);
        L.set(`p${key}`, px, 1.15, pz, locked ? `<b>À vendre</b><em>niveau ${need}</em>` : `<b>À vendre</b><em>${fmtMoney(price)}</em>`, locked ? 'locked' : 'sale');
      }
    }
    // poules en difficulté / sélectionnée
    const selHen = this.selection?.kind === 'hen' ? this.selection.id : -1;
    for (const h of s.hens) {
      const pos = this.renderer.henPosition(h.id);
      if (!pos) continue;
      const st = henStatus(h);
      if (h.id === selHen) L.set(`h${h.id}`, pos.x, pos.y + 0.75, pos.z, `<b>${h.name}</b><em class="${st.tone}">${st.label}</em>`, 'hen');
      else if (FarmRenderer.needsLabel(h)) L.set(`h${h.id}`, pos.x, pos.y + 0.7, pos.z, h.hydration < 30 ? 'Soif' : h.satiety < 30 ? 'Faim' : 'Santé', 'need');
      else if (h.act === 'sleep') continue;
    }
    // salariés : nom et tâche en cours, si sélectionné, survolé ou en pleine chasse
    const selWorker = this.selection?.kind === 'worker' ? this.selection.id : -1;
    const hoverWorker = this.hover?.kind === 'worker' ? this.hover.id : -1;
    for (const w of s.workers) {
      const hunting = w.job?.kind === 'hunt';
      if (!w.onSite || (w.id !== selWorker && w.id !== hoverWorker && !hunting)) continue;
      const pos = this.renderer.workerPosition(w.id);
      if (!pos) continue;
      let task = w.job ? JOB_LABELS[w.job.kind] : ROLES[w.role].title;
      if (hunting) {
        const prey = s.predators.find((p) => p.id === w.job!.targetId);
        task = prey ? `Traque ${PREDATOR_INFO[prey.species].the}` : task;
      }
      L.set(`w${w.id}`, pos.x, 1.35, pos.z, `<b>${w.name}</b><em>${task}</em>`, w.id === selWorker ? 'hen' : hunting ? 'worker hunt' : 'worker');
    }
    // prédateurs : nom et points de vie, l'étiquette se clique aussi pour tirer
    for (const p of s.predators) {
      if (p.state === 'dead') continue;
      const pos = this.renderer.predatorPosition(p.id);
      if (!pos) continue;
      const info = PREDATOR_INFO[p.species];
      const max = p.species === 'wolf' ? PREDATORS.wolf.hp : p.species === 'fox' ? 2 : 1;
      const pips = Array.from({ length: max }, (_, i) => `<i class="${i < p.hp ? 'on' : ''}"></i>`).join('');
      const what = p.state === 'carry' ? 'emporte sa proie' : p.state === 'flee' ? 'blessé, il fuit' : p.state === 'leave' ? 's’en va' : 'cliquez pour tirer';
      L.set(`x${p.id}`, pos.x, pos.y + (p.species === 'wolf' ? 1.35 : p.species === 'fox' ? 1.0 : 0.6), pos.z, `<b>${info.name}</b><span class="pips">${pips}</span><em>${what}</em>`, 'predator');
    }
    // humeur des clients
    for (const c of s.customers) {
      // dans la file, celui qui commence à trouver le temps long le fait savoir
      if (c.state === 'queue' && (c.counter ?? -1) < 0 && (c.wait ?? 0) > (c.patience ?? 12) * 0.55) {
        L.set(`c${c.id}`, c.x, 1.45, c.z, '…', 'mood waiting');
        continue;
      }
      if (c.mood === 'none' || (c.state === 'leaving' && c.t > 1.6)) continue;
      const txt = c.mood === 'happy' ? `+${c.bought} œuf${c.bought > 1 ? 's' : ''}` : c.mood === 'expensive' ? 'Trop cher !' : c.mood === 'impatient' ? 'Trop d’attente !' : 'Rupture !';
      L.set(`c${c.id}`, c.x, 1.45, c.z, txt, `mood ${c.mood}`);
    }
    // œufs au sol : signalés quand le zoom est faible
    if (z < 1.2) {
      for (const e of s.worldEggs) if (e.where === 'ground') L.set(`e${e.id}`, e.x, 0.5, e.z, '', 'egg-dot');
    }
    L.end();
  }

  /**
   * Ambiance de basse-cour mêlée à la musique : de temps en temps, des poules caquètent
   * doucement (plus souvent quand le troupeau est grand), à gauche ou à droite.
   */
  private ambT = 3;
  private ambience(dt: number) {
    const s = this.state;
    if (!this.started || s.clock.speed === 0 || !s.settings.sound || this.renderer.aloft) return;
    this.ambT -= dt;
    if (this.ambT > 0) return;
    const awake = s.hens.filter((h) => h.act !== 'sleep').length;
    if (awake === 0) {
      this.ambT = 4;
      return;
    }
    // des poussins dans la basse-cour : leurs « piou piou » se mêlent aux caquètements
    const chicks = s.hens.filter((h) => h.young && h.act !== 'sleep').length;
    if (chicks && Math.random() < Math.min(0.5, 0.15 + chicks * 0.04)) sound.play('peep');
    else sound.play(Math.random() < 0.72 ? 'murmur' : 'cluck');
    this.ambT = (2.5 + Math.random() * 5) / Math.sqrt(Math.min(awake, 30) / 3 + 0.6);
  }

  /** Écriteaux « à faire » : mangeoire ou abreuvoir à remplir, poulailler sale, pondoir ou stockage plein. */
  private todoSigns() {
    const L = this.renderer.labels;
    const s = this.state;
    const sel = this.selection?.kind === 'building' ? this.selection.id : -1;
    for (const b of s.buildings) {
      if (b.id === sel || this.placing?.moveId === b.id) continue;
      const L1 = lvl(b);
      let text = '';
      let urgent = false;
      if (b.type === 'feeder' || b.type === 'drinker') {
        const r = b.stock / Math.max(1, L1.capacity);
        if (r >= 0.2) continue;
        urgent = r < 0.03;
        // un équipement automatique vide signifie que la réserve elle-même est à sec
        if (L1.auto) text = b.type === 'feeder' ? 'Plus de grain' : 'Plus d’eau';
        else text = urgent ? 'Vide · à remplir' : 'À remplir';
      } else if ((b.type === 'coop' || b.type === 'goosehouse') && b.cleanliness < 35) {
        text = 'À nettoyer';
        urgent = b.cleanliness < 20;
      } else if (b.type === 'nest' && b.eggIds.length >= L1.capacity) text = 'Plein · à ramasser';
      else if (isIncubator(b) && !b.hatch?.length && b.auto === false && fertileStock(s, hatchesGeese(b)) > 0) {
        // couveuse en mode manuel : des œufs attendent qu'on les y place (ce qu'elle couve se lit en cliquant dessus)
        const stock = fertileStock(s, hatchesGeese(b));
        const c = buildingCenter(b);
        L.set(`b${b.id}`, c.x, 1.25, c.z, `<i></i>${stock} œuf${stock > 1 ? 's' : ''} à placer`, 'todo');
        continue;
      }
      else if (b.type === 'storage' && storedCount(s) >= storageCapacity(s)) text = 'Stockage plein';
      else continue;
      const c = buildingCenter(b);
      const y = b.type === 'goosehouse' ? 2.1 + b.level * 0.25 : b.type === 'coop' ? (2.3 + b.level * 0.15) * COOP_SCALE : b.type === 'storage' ? 1.9 * STORAGE_SCALE : b.type === 'feeder' && b.level === 3 ? 2.2 : 1.05;
      L.set(`b${b.id}`, c.x, y, c.z, `<i></i>${text}`, `todo ${urgent ? 'urgent' : ''}`);
    }
    // les corps à faire enlever : un panneau par endroit, tant que l'équarrisseur n'est pas prévenu
    const signs: Array<[number, number]> = [];
    if (!s.knacker)
      for (const c of [...s.carcasses].sort((a, b) => a.t - b.t)) {
        if (signs.length >= 6) break;
        if ((this.selection?.kind === 'body' && this.selection.id === c.id) || signs.some(([x, z]) => Math.hypot(x - c.x, z - c.z) < 3)) continue;
        signs.push([c.x, c.z]);
        const rotten = isRotten(s, c);
        L.set(`k${c.id}`, c.x, 0.55, c.z, `<i></i>${rotten ? 'Bactéries · à enlever' : 'À faire enlever'}`, `todo ${rotten ? 'urgent' : ''}`);
      }
    // œufs pondus au sol qui vont bientôt pourrir
    for (const e of s.worldEggs) {
      if (e.where !== 'ground' || isTreasure(e.type) || s.clock.t - e.laidAt < FRESHNESS.groundWarnDays * TIME.DAY) continue;
      L.set(`e${e.id}`, e.x, 0.42, e.z, '<i title="Cet œuf va pourrir : cliquez pour le ramasser"></i>', 'egg-warn');
    }
  }

  private onLabelClick(key: string) {
    if (this.visiting) return;
    if (key.startsWith('b')) {
      const id = Number(key.slice(1));
      const b = getBuilding(this.state, id);
      if (b) this.clickBuilding(b.id);
    } else if (key.startsWith('p')) {
      this.select({ kind: 'parcel', key: key.slice(1) });
    } else if (key.startsWith('w')) {
      this.select({ kind: 'worker', id: Number(key.slice(1)) });
    } else if (key.startsWith('h')) {
      this.select({ kind: 'hen', id: Number(key.slice(1)) });
    } else if (key.startsWith('k')) {
      this.select({ kind: 'body', id: Number(key.slice(1)) });
    } else if (key.startsWith('e')) {
      this.act(() => A.collectGroundEgg(this.state, Number(key.slice(1))), 'pop');
    } else if (key.startsWith('x')) {
      this.shoot(Number(key.slice(1)));
    }
  }

  /** Tir du joueur sur un prédateur. */
  shoot(id: number) {
    sound.unlock();
    const r = shootPredator(this.state, id);
    if (!r.ok) sound.play('error');
    this.changed();
  }

  /** Ferme les pages ouvertes et centre la caméra sur le prédateur le plus menaçant. */
  aimAtPredator() {
    const p = livePredators(this.state)[0];
    if (!p) return;
    this.panel = null;
    this.panelTab = null;
    this.selection = null;
    this.follow = false;
    this.renderer.setZoom(Math.max(this.renderer.zoom, 1.7));
    this.renderer.focusOn(p.x, p.z + (p.species === 'hawk' ? -p.y * 0.4 : 0));
    sound.play('click');
    this.changed();
  }

  /** Amène la vue sur un point de la ferme, d'assez près pour le voir (en vol si l'on est dans le ciel). */
  look(x: number, z: number, zoom = 0) {
    const R = this.renderer;
    R.focusOn(x, z);
    R.setZoom(Math.max(R.zoom, zoom, FARM_ZOOM));
  }

  /** La volaille dont parle un message, si elle demande qu'on s'occupe d'elle et qu'elle est toujours là. */
  henOf(t: Pick<Toast, 'tone' | 'about'>) {
    return this.visiting ? undefined : henOfNotice(t, this.state.hens);
  }

  /** Un clic sur ce message : la page ouverte se ferme, la vue rejoint la poule et sa fiche s'ouvre, prête à la soigner. */
  seeHen(id: number) {
    const h = this.state.hens.find((x) => x.id === id);
    if (!h) return;
    if (this.placing) this.cancelPlacing();
    this.panel = null;
    this.panelTab = null;
    // (rentrée au poulailler ou à la poussinière, elle ne se voit pas : on va devant sa maison)
    const home = getBuilding(this.state, h.coopId ?? -1);
    const p = this.renderer.henPosition(id) ?? (home && buildingCenter(home)) ?? h;
    this.look(p.x, p.z, 2.4);
    this.select({ kind: 'hen', id });
    this.follow = true;
    this.toasts = this.toasts.filter((t) => this.henOf(t)?.id !== id);
    this.changed();
  }

  /** Rejoint le corps d'une volaille morte et ouvre sa fiche. */
  seeBody(id: number) {
    const c = this.state.carcasses.find((x) => x.id === id);
    if (!c) return;
    if (this.placing) this.cancelPlacing();
    this.panel = null;
    this.panelTab = null;
    this.look(c.x, c.z, 2.4);
    this.select({ kind: 'body', id });
  }

  // ------------------------------------------------------------ Sélection ----
  select(sel: Selection) {
    if (!sel || sel.kind !== this.selection?.kind || (sel as { id?: number }).id !== (this.selection as { id?: number }).id) this.follow = false;
    this.selection = sel;
    if (sel) sound.play('click');
    this.changed();
  }

  openPanel(p: Panel, tab: string | null = null) {
    sound.unlock();
    this.panel = this.panel === p && !tab ? null : p;
    this.panelTab = tab;
    if (p) sound.play('click');
    this.changed();
  }

  clickBuilding(id: number) {
    const b = getBuilding(this.state, id);
    if (!b) return;
    if (b.type === 'nest' && b.eggIds.length > 0) this.act(() => A.collectFromNest(this.state, b.id), 'pop');
    if (b.type === 'stand') {
      // l'étal ouvre directement la page de vente : prix des œufs et amélioration de l'étal
      this.select(null);
      this.openPanel('market', 'stand');
      return;
    }
    this.select({ kind: 'building', id });
  }

  startPlacing(type: BuildingType, moveId?: number) {
    const rot = moveId !== undefined ? getBuilding(this.state, moveId)?.rot ?? 0 : 0;
    this.placing = { type, moveId, rot };
    if (this.renderer.zoom < FARM_ZOOM) this.goHome();
    this.panel = null;
    this.ghost = null;
    this.ghostAt = null;
    if (moveId !== undefined) this.renderer.hideBuilding(moveId, true);
    this.toast(moveId !== undefined ? 'Choisissez le nouvel emplacement (R pour pivoter, Échap pour annuler)' : 'Cliquez sur votre terrain pour construire (R pour pivoter, Échap pour annuler)', 'info', { building: type, level: (moveId !== undefined && getBuilding(this.state, moveId)?.level) || 1 });
    this.changed();
  }

  /** Pendant le placement : tourne le bâtiment d'un quart de tour (sud → est → nord → ouest). */
  rotatePlacing() {
    if (!this.placing) return;
    this.placing.rot = (this.placing.rot + 1) % 4;
    if (this.ghostAt) this.updateGhost(...this.ghostAt);
    this.changed();
  }

  cancelPlacing() {
    if (this.placing?.moveId !== undefined) this.renderer.hideBuilding(this.placing.moveId, false);
    this.placing = null;
    this.ghost = null;
    this.renderer.showGhost(null, 1, 0, 0, false);
    this.changed();
  }

  private updateGhost(clientX: number, clientY: number) {
    if (!this.placing) return;
    this.ghostAt = [clientX, clientY];
    const g = this.renderer.groundAt(clientX, clientY);
    if (!g) return;
    const { rot } = this.placing;
    const level = this.placing.moveId !== undefined ? getBuilding(this.state, this.placing.moveId)?.level ?? 1 : 1;
    const def = sizeOf(this.placing.type, level, rot);
    const x = Math.round(g.x - def.w / 2);
    const z = Math.round(g.z - def.d / 2);
    const chk = canPlace(this.state, this.placing.type, x, z, this.placing.moveId ?? -1, level, rot);
    this.ghost = { x, z, ok: chk.ok, reason: chk.reason };
    this.renderer.showGhost(this.placing.type, level, x, z, chk.ok, rot);
  }

  private confirmPlacing() {
    if (!this.placing || !this.ghost) return;
    const { type, moveId, rot } = this.placing;
    const { x, z } = this.ghost;
    const ok =
      moveId !== undefined
        ? this.act(() => A.move(this.state, moveId, x, z, rot), 'build')
        : this.act(() => A.build(this.state, type, x, z, rot), 'build');
    if (ok) {
      const id = moveId ?? this.state.buildings[this.state.buildings.length - 1].id;
      this.cancelPlacing();
      this.select({ kind: 'building', id });
    }
  }

  private onClick(clientX: number, clientY: number) {
    sound.unlock();
    if (this.choosing) return this.chooser?.click(clientX, clientY);
    if (this.visiting) return;
    if (this.placing) {
      this.updateGhost(clientX, clientY);
      this.confirmPlacing();
      return;
    }
    const p = this.renderer.pick(clientX, clientY);
    // l'hôtel de ville : c'est là qu'on gère son équipe
    if ((!p || p.kind === 'ground' || p.kind === 'parcel') && this.renderer.pickTownHall(clientX, clientY)) {
      sound.play('click');
      return this.openPanel('team');
    }
    if (!p) return this.select(null);
    switch (p.kind) {
      case 'predator':
        this.shoot(p.id);
        break;
      case 'robot':
        this.select({ kind: 'robot', id: p.id });
        break;
      case 'dog':
        this.select({ kind: 'dog' });
        sound.play('bark');
        break;
      case 'egg':
        this.act(() => A.collectGroundEgg(this.state, p.id), 'pop');
        break;
      case 'hen': {
        const hen = this.state.hens.find((h) => h.id === p.id);
        if (hen?.act === 'stray') this.act(() => A.recallStray(this.state, p.id), 'cluck');
        this.select({ kind: 'hen', id: p.id });
        sound.play('cluck');
        break;
      }
      case 'body':
        this.select({ kind: 'body', id: p.id });
        break;
      case 'worker':
        this.select({ kind: 'worker', id: p.id });
        break;
      case 'building':
        this.clickBuilding(p.id);
        break;
      case 'petbird':
        this.select({ kind: 'petbird', id: p.id });
        sound.play('cluck');
        break;
      case 'petplot':
        this.select({ kind: 'petplot' });
        break;
      case 'parcel':
        this.select({ kind: 'parcel', key: p.key });
        break;
      default:
        this.select(null);
    }
  }

  // --------------------------------------------------------------- Entrées ----
  private bindInput(el: HTMLCanvasElement) {
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        this.down = null;
      } else {
        this.down = { x: e.clientX, y: e.clientY, moved: false, button: e.button };
      }
    });
    el.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (prev && this.pointers.size === 2) {
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const [a, b] = [...this.pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchDist > 0) {
          if (this.war.scene) this.war.scene.zoomBy(Math.log(d / this.pinchDist), (a.x + b.x) / 2, (a.y + b.y) / 2);
          else this.renderer.pinchBy(d / this.pinchDist);
        }
        this.pinchDist = d;
        return;
      }
      if (prev && this.down) {
        if (Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y) > 6) this.down.moved = true;
        if (this.down.moved) {
          this.follow = false;
          (this.war.scene ?? this.renderer).dragBy(prev.x, prev.y, e.clientX, e.clientY);
        }
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (this.war.active) el.style.cursor = this.down?.moved ? 'grabbing' : 'crosshair';
      else if (this.choosing) el.style.cursor = this.down?.moved ? 'grabbing' : 'pointer';
      else if (this.placing) this.updateGhost(e.clientX, e.clientY);
      else if (!this.down) {
        this.hover = this.renderer.pick(e.clientX, e.clientY);
        const h = this.hover;
        el.style.cursor =
          h?.kind === 'predator'
            ? 'crosshair'
            : h && (h.kind === 'hen' || h.kind === 'body' || h.kind === 'worker' || h.kind === 'robot' || h.kind === 'dog' || h.kind === 'egg' || h.kind === 'building' || h.kind === 'petbird' || h.kind === 'petplot' || (h.kind === 'parcel' && !this.state.parcels.includes(h.key)))
              ? 'pointer'
              : 'grab';
      }
    });
    const up = (e: PointerEvent) => {
      const wasDown = this.down;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchDist = 0;
      if (wasDown && !wasDown.moved && e.type === 'pointerup') {
        if (this.war.active) this.war.tap(e.clientX, e.clientY);
        else if (wasDown.button === 2 && this.placing) this.cancelPlacing();
        else if (wasDown.button === 0) this.onClick(e.clientX, e.clientY);
      }
      this.down = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        (this.war.scene ?? this.renderer).zoomBy(-e.deltaY * 0.0015, e.clientX, e.clientY);
      },
      { passive: false },
    );
    window.addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      // (Cmd+R, Ctrl+B… appartiennent au navigateur)
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!this.started || this.choosing) return;
      if (this.war.active) {
        if (this.war.key(e.key.toLowerCase())) e.preventDefault();
        return;
      }
      if ((this.visiting || this.ad) && e.key !== 'Escape') return;
      if (e.key === 'Escape') {
        if (this.ad) this.closeAd();
        else if (this.placing) this.cancelPlacing();
        else if (this.panel) this.openPanel(null);
        else this.select(null);
      } else if (e.key === ' ') {
        e.preventDefault();
        // (reprendre après une pause : à la vitesse d'avant)
        this.setSpeed(this.state.clock.speed ? 0 : cruiseSpeed(this.state));
      } else if (e.key === '1') this.setSpeed(1);
      else if (e.key === '2') this.setSpeed(BOOST.speed);
      else if (e.key === '3') this.setSpeed(TURBO.speed);
      else if (e.key.toLowerCase() === 'b') this.openPanel('shop');
      else if (e.key.toLowerCase() === 'v') this.openPanel('market');
      else if (e.key.toLowerCase() === 'r') {
        // R pivote ce qu'on place ou ce qu'on a sélectionné ; sinon, elle ramasse les œufs
        const id = !this.panel && this.selection?.kind === 'building' ? this.selection.id : -1;
        const b = getBuilding(this.state, id);
        if (this.placing) this.rotatePlacing();
        else if (b && A.canRotate(b)) {
          if (!e.repeat) this.act(() => A.rotate(this.state, id), 'build');
        } else this.act(() => A.collectAll(this.state), 'pop');
      }
      else if (e.key.toLowerCase() === 'n') this.skipNight();
    });
  }

  /**
   * Fiche « regarder une publicité » ouverte : la récompense proposée, et où en est la publicité
   * (on la demande à Google, elle attend le clic du joueur, elle se joue, ou il n'y en a pas).
   */
  ad: { reward: AdReward; phase: 'wait' | 'ready' | 'playing' | 'none' } | null = null;
  private adRequest: AdRequest | null = null;

  /** Propose une publicité contre cinq minutes en ×3 ou 1 000 € : le joueur décide sur la fiche. */
  offerAd(reward: AdReward) {
    if (!REWARDED_ADS || this.ad || this.visiting) return;
    const wait = A.adCooldownLeft(this.state);
    if (wait > 0) return this.toast(`Prochaine publicité possible dans ${Math.ceil(wait / 1000)} secondes.`, 'info', reward === 'turbo' ? 'boost' : 'money');
    const ad = (this.ad = { reward, phase: 'wait' as NonNullable<Game['ad']>['phase'] });
    this.adRequest = requestAd(reward === 'turbo' ? 'vitesse-x3' : 'boutique-1000', {
      onReady: () => {
        ad.phase = 'ready';
        this.changed();
      },
      onNone: () => {
        ad.phase = 'none';
        this.changed();
      },
      // pendant la publicité : la ferme s'arrête (voir frame) et se tait
      onStart: () => {
        ad.phase = 'playing';
        music.setEnabled(false);
        sound.enabled = false;
        this.changed();
      },
      onReward: () => {
        const r = A.rewardAd(this.state, reward);
        // (gagné : enregistré tout de suite, même si l'onglet se ferme sur la publicité)
        if (r.ok) this.save();
      },
      onEnd: (viewed) => {
        this.ad = this.adRequest = null;
        this.wall = this.last = performance.now();
        music.setEnabled(this.state.settings.music);
        sound.enabled = this.state.settings.sound;
        if (!viewed) this.toast('Publicité refermée avant la fin : pas de récompense cette fois.', 'info', reward === 'turbo' ? 'boost' : 'money');
        else if (reward === 'turbo') {
          sound.play('level');
          this.toast('C’est parti pour cinq minutes en ×3 ! Le temps ne s’use que quand le ×3 est allumé.', 'good', 'boost');
        } else {
          sound.play('coin');
          this.toast(`+${fmtMoney(AD_REWARD.amount)} dans la caisse de la ferme.`, 'good', 'money');
        }
        this.changed();
      },
    });
    this.changed();
  }

  /** Clic sur « Regarder la publicité ». */
  playAd() {
    this.adRequest?.show();
  }

  /** « Non merci » : la fiche se referme, rien n'est lancé. */
  closeAd() {
    if (!this.ad || this.ad.phase === 'playing') return;
    this.adRequest?.cancel();
    this.ad = this.adRequest = null;
    this.changed();
  }

  setSpeed(v: number) {
    sound.unlock();
    const s = this.state;
    // plus de temps ×2 : on dit quand le prochain arrive
    if (v === BOOST.speed && s.boost.left <= 0) {
      const min = Math.max(1, Math.ceil(s.boost.wait / 60));
      this.toast(s.tutorial.done ? `Plus de temps ×2 pour le moment. Le prochain sera offert dans ${min} minute${min > 1 ? 's' : ''} de jeu.` : 'Le temps ×2 vous sera offert après la prise en main.', 'info', 'boost');
      return;
    }
    // plus de temps ×3 : une publicité en offre cinq minutes, si le joueur le veut
    if (v === TURBO.speed && s.turbo.left <= 0) return this.offerAd('turbo');
    A.setSpeed(s, v);
    // (l'annonce qui proposait le ×2 n'a plus lieu d'être)
    if (v === BOOST.speed) this.toasts = this.toasts.filter((t) => t.action?.kind !== 'startBoost');
    sound.play('click');
    this.changed();
  }

  isNight() {
    return isNightHour(currentHour(this.state));
  }

  eggName(t: keyof typeof EGG_TYPES) {
    return EGG_TYPES[t].name;
  }

  dispose() {
    cancelAnimationFrame(this.raf);
  }
}


/** Écart (en points) entre le milieu de l'écran et celui de ce que le tableau de bord et le menu laissent voir. */
function freeMiddle() {
  const W = window.innerWidth;
  const left = document.querySelector('.left-panel:not(.collapsed)')?.getBoundingClientRect().right ?? 0;
  const dock = document.querySelector('.dock')?.getBoundingClientRect();
  const right = dock && dock.height > dock.width ? dock.left : W;
  // (sur un téléphone debout, le tableau de bord ouvert couvre tout : rien à recentrer)
  return left > W * 0.6 ? 0 : (left + right - W) / 2;
}

function candidateParcels(s: GameState) {
  const set = new Set<string>();
  for (const p of s.parcels) for (const n of A.parcelNeighbours(p)) if (!s.parcels.includes(n)) set.add(n);
  return [...set];
}
