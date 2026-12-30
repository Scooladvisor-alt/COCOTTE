// Le jeu lui-même. main.ts ne fait que l'appeler, au clic sur « Jouer » : l'accueil (index.html) reste
// ainsi lisible tout de suite, sans attendre ce code. Les polices sont déclarées dans landing.css.
import './ui/styles.css';
import './ui/pages.css';
import './ui/shop.css';
import './ui/notices.css';
import './ui/dock.css';
import './ui/war.css';
import { h, render } from 'preact';
import { Game } from './game';
import { deserialize, keepPrevious, loadGame, saveGame } from './save/save';
import { OnlineError, identity, loginFarm, preferOnline } from './online/farms';
import { newFarm } from './sim/starter';
import { App } from './ui/App';
import { loadCachedMarkets } from './markets';
import { BootError, type BootIntent } from './bootTypes';
import type { GameState } from './sim/types';

/** La 3D (WebGL) est-elle disponible ? Le contexte d'essai est rendu tout de suite au navigateur. */
function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}

let booted = false;

/**
 * Démarre le jeu. Lève une BootError si la 3D ne peut pas démarrer : main.ts affiche alors un message
 * et les boutons « Réessayer » / « Retour à l'accueil ». Rien n'est écrit dans la sauvegarde avant
 * que le jeu ait vraiment démarré.
 */
export async function boot(intent: BootIntent) {
  if (booted) return;
  if (!webglAvailable()) throw new BootError('webgl');

  // derniers cours de l'or et de l'Euribor gardés sur l'appareil (mis à jour dès que le jeu démarre)
  loadCachedMarkets();

  // ?nosave : partie de démonstration qui ne lit ni n'écrit la sauvegarde du navigateur
  const noSave = new URLSearchParams(location.search).has('nosave');
  const loaded = noSave ? null : loadGame();
  let saved = loaded?.state ?? null;
  // « Continuer ma ferme » : pendant l'écran de chargement, on regarde si la ferme en ligne est plus
  // récente et plus avancée (jouée sur un autre appareil), puis on entre directement dans la ferme
  if (intent === 'continue' && !noSave) {
    const id = identity();
    if (id) {
      try {
        const { save } = await loginFarm(id.name, id.secret, saved ? 3000 : 8000);
        const online = save ? deserialize(save) : null;
        if (online && preferOnline(online, saved)) {
          online.farmName = id.name;
          // la ferme de cet appareil reste récupérable (Réglages › Sauvegarde)
          if (saved) keepPrevious();
          saveGame(online);
          saved = online;
        }
      } catch (e) {
        // ferme inconnue ou code refusé (ou pas de réseau et rien sur l'appareil) : l'écran titre s'en occupe
        const msg = e instanceof OnlineError ? e.message : '';
        if (msg === 'unknown' || msg === 'denied' || !saved) intent = 'menu'; // 'locked' : on joue la ferme de l'appareil
      }
    }
    if (!saved) intent = 'menu';
  }
  const state = saved ?? newFarm();
  const world = document.getElementById('world')!;
  let game: Game;
  try {
    game = new Game(world, state);
  } catch (e) {
    // contexte 3D refusé (ou autre erreur de création de la scène) : on nettoie et on prévient
    world.replaceChildren();
    throw new BootError(/webgl|context/i.test(String((e as Error | null)?.message ?? e)) ? 'webgl' : 'init', e);
  }
  booted = true;
  game.persist = !noSave;
  game.intent = intent;
  if (loaded?.source === 'backup') game.toast('Sauvegarde principale illisible : la copie de secours a été restaurée.', 'warn', 'ledger');

  render(h(App, { game }), document.getElementById('ui')!);
  setupPage(game, state, noSave);
}

function setupPage(game: Game, state: GameState, noSave: boolean) {
  // Sur le terrain de jeu, la page ne zoome jamais : ni double appui, ni pincement (c'est le jeu qui zoome,
  // avec ses propres gestes). Ailleurs, le zoom du navigateur reste possible pour qui en a besoin
  // (accessibilité) ; le double appui y est désactivé par touch-action: manipulation (styles.css).
  const onField = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.('#world');
  for (const ev of ['gesturestart', 'gesturechange', 'gestureend'])
    document.addEventListener(ev, (e) => {
      if (onField(e)) e.preventDefault();
    }, { passive: false });
  document.addEventListener('dblclick', (e) => {
    if (onField(e)) e.preventDefault();
  }, { passive: false });

  // aperçu de développement : ?nosave&dev=jours,panneau[,onglet] → partie simulée N jours, panneau ouvert
  // (ex. ?nosave&dev=10,hens ou ?nosave&dev=8,market,stand), sans passer par l'accueil
  if (import.meta.env.DEV && noSave && new URLSearchParams(location.search).get('dev')) {
    const [days, panel, tab] = new URLSearchParams(location.search).get('dev')!.split(',');
    void Promise.all([import('./sim/simulation'), import('./sim/core'), import('./config/balance')]).then(([sim, core, bal]) => {
      state.tutorial.done = true;
      state.settings.predators = false;
      for (let t = 0; t < bal.TIME.DAY * Number(days || 0); t += bal.TIME.STEP) {
        sim.step(state, bal.TIME.STEP);
        core.drainEvents(state);
        // de quoi nourrir et abreuver le troupeau pendant la simulation
        if (state.grain < 40) state.grain = 200;
        if (state.water < 40) state.water = 300;
      }
      game.start();
      if (panel) game.openPanel(panel as never, tab ?? null);
    });
  }

  // accès console pour le débogage (développement uniquement)
  if (import.meta.env.DEV) {
    void import('./sim/simulation').then((sim) => {
      Object.assign(window, { game, sim });
    });
  }

  // la première image du jeu est là : l'écran de chargement s'efface (ou au plus tard après 4 s, si
  // l'onglet est caché et que le navigateur ne dessine rien)
  function hideBoot() {
    const boot = document.getElementById('boot');
    if (!boot || boot.classList.contains('done')) return;
    boot.classList.add('done');
    setTimeout(() => boot.remove(), 450);
  }
  requestAnimationFrame(() => requestAnimationFrame(hideBoot));
  setTimeout(hideBoot, 4000);
}
