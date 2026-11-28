// Le jeu lui-même. main.ts ne fait que l'appeler : l'écran de chargement (index.html) s'affiche ainsi
// tout de suite, sans attendre ce code ni les feuilles de style.
// polices hébergées avec le jeu (aucun appel à des serveurs tiers), en alphabet latin seulement
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-500.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-900.css';
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import './ui/styles.css';
import { h, render } from 'preact';
import { Game } from './game';
import { loadGame } from './save/save';
import { newFarm } from './sim/starter';
import { App } from './ui/App';
import { loadCachedMarkets } from './markets';

// derniers cours de l'or et de l'Euribor gardés sur l'appareil (mis à jour dès que le jeu démarre)
loadCachedMarkets();

// ?nosave : partie de démonstration qui ne lit ni n'écrit la sauvegarde du navigateur
const noSave = new URLSearchParams(location.search).has('nosave');
const loaded = noSave ? null : loadGame();
const state = loaded?.state ?? newFarm();
const world = document.getElementById('world')!;
const game = new Game(world, state);
game.persist = !noSave;
if (loaded?.source === 'backup') game.toast('Sauvegarde principale illisible : la copie de secours a été restaurée.', 'warn', '💾');

render(h(App, { game }), document.getElementById('ui')!);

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
