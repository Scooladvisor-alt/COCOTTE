// Point d'entrée : tout petit. L'accueil (index.html) est déjà affiché et lisible ; le jeu (three.js,
// modèles, simulation) n'est chargé qu'au clic sur « Jouer », ou tout de suite pour l'application
// installée et les liens ?jouer. Si la 3D ou le chargement échoue, un message clair remplace
// l'écran de chargement, avec « Réessayer » et « Retour à l'accueil » : la sauvegarde n'est jamais touchée.
import './pwa/install';
import type { BootIntent } from './bootTypes';

const root = document.documentElement;
const INTENTS: BootIntent[] = ['new', 'continue', 'menu', 'restore'];
let started = false;
let slowTimer = 0;

/** Une partie existe déjà sur cet appareil (sauvegarde ou ferme inscrite en ligne). */
function hasLocalFarm() {
  try {
    const ls = window.localStorage;
    return !!(ls.getItem('cocotte-co.save') || ls.getItem('cocotte-co.save.backup') || ls.getItem('cocotte.online'));
  } catch {
    return false;
  }
}

function intentFrom(value: string | null): BootIntent {
  // « Créer ma ferme » alors qu'une ferme existe déjà ici : on la reprend (jamais d'effacement par un lien)
  if (value === 'new' && hasLocalFarm()) return 'continue';
  if (value && (INTENTS as string[]).includes(value)) return value as BootIntent;
  return hasLocalFarm() ? 'continue' : 'new';
}

const bootEl = () => document.getElementById('boot');

/** Écran de chargement (l'œuf qui se balance). */
function showLoading() {
  const boot = bootEl();
  if (!boot) return;
  boot.classList.remove('failed', 'done');
  boot.innerHTML = '<div class="boot-box"><i class="boot-egg" aria-hidden="true"></i><b class="boot-title">Cocotte</b><small class="boot-msg">La ferme se réveille…</small></div>';
}

type Failure = 'webgl' | 'network' | 'init' | 'slow';

const MESSAGES: Record<Failure, [string, string]> = {
  webgl: [
    'La 3D n’a pas pu démarrer sur ce navigateur',
    'Cocotte affiche sa ferme en 3D grâce à WebGL, qui semble désactivé ou indisponible ici. Activez l’accélération matérielle dans les réglages du navigateur, fermez les autres onglets en 3D, ou essayez avec un autre navigateur à jour. Votre ferme enregistrée sur cet appareil n’est pas touchée.',
  ],
  network: [
    'Le jeu n’a pas pu se charger',
    'Une partie des fichiers du jeu n’est pas arrivée : la connexion a peut-être été coupée. Vérifiez votre réseau, puis réessayez. Votre ferme enregistrée sur cet appareil n’est pas touchée.',
  ],
  init: [
    'Le jeu n’a pas pu démarrer',
    'Une erreur inattendue a interrompu le démarrage. Réessayez ; si cela se reproduit, écrivez-nous depuis les mentions légales en indiquant votre navigateur. Votre ferme enregistrée sur cet appareil n’est pas touchée.',
  ],
  slow: ['Le chargement prend du temps', 'La connexion semble lente. Vous pouvez patienter encore un peu, réessayer, ou revenir à l’accueil.'],
};

/** Remplace l'écran de chargement par un message et deux boutons. */
function showFailure(kind: Failure, intent: BootIntent, detail = '') {
  const boot = bootEl();
  if (!boot) return;
  window.clearTimeout(slowTimer);
  root.classList.add('jeu');
  boot.classList.remove('done');
  boot.classList.toggle('failed', kind !== 'slow');
  const [title, text] = MESSAGES[kind];
  const box = document.createElement('div');
  box.className = 'boot-box';
  box.setAttribute('role', 'alert');
  const egg = document.createElement('i');
  egg.className = 'boot-egg';
  egg.setAttribute('aria-hidden', 'true');
  const b = document.createElement('b');
  b.className = 'boot-title';
  b.textContent = title;
  const p = document.createElement('small');
  p.className = 'boot-msg';
  p.textContent = text;
  const actions = document.createElement('div');
  actions.className = 'boot-actions';
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'primary';
  retry.textContent = 'Réessayer';
  retry.addEventListener('click', () => retryBoot(intent));
  const home = document.createElement('button');
  home.type = 'button';
  home.textContent = 'Retour à l’accueil';
  home.addEventListener('click', backHome);
  actions.append(retry, home);
  box.append(egg, b, p, actions);
  if (detail) {
    const d = document.createElement('small');
    d.className = 'boot-detail';
    d.textContent = detail;
    box.append(d);
  }
  boot.replaceChildren(box);
  retry.focus();
}

/** Recharge la page directement sur le jeu : tout repart de zéro (modules, contexte 3D), la sauvegarde reste. */
function retryBoot(intent: BootIntent) {
  const url = new URL(location.href);
  url.searchParams.set('jouer', intent);
  location.replace(url.toString());
}

/** Revient à l'accueil sans rien effacer (fonctionne aussi après un échec, et hors ligne). */
function backHome() {
  window.clearTimeout(slowTimer);
  root.classList.remove('jeu');
  showLoading();
  const url = new URL(location.href);
  if (url.searchParams.has('jouer')) {
    url.searchParams.delete('jouer');
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }
  document.getElementById('play')?.focus();
}

function classify(err: unknown): Failure {
  const kind = (err as { kind?: string } | null)?.kind;
  if (kind === 'webgl' || kind === 'init') return kind;
  const msg = String((err as Error | null)?.message ?? err);
  if (/webgl/i.test(msg)) return 'webgl';
  if (/dynamically imported module|Importing a module script failed|error loading|Failed to fetch|NetworkError|Load failed|ChunkLoadError/i.test(msg)) return 'network';
  return 'init';
}

// Animations de l'accueil : chargées à part, seulement quand l'accueil est affiché
let stopLanding: (() => void) | null = null;
if (!root.classList.contains('jeu')) {
  import('./landing')
    .then((m) => {
      if (!started) stopLanding = m.startLanding();
    })
    .catch(() => root.classList.remove('anim'));
}

/** Lance le jeu (une seule fois par page). */
function play(intent: BootIntent) {
  if (started) return;
  started = true;
  stopLanding?.();
  stopLanding = null;
  root.classList.remove('anim', 'anim-on');
  window.scrollTo(0, 0);
  root.classList.add('jeu');
  showLoading();
  slowTimer = window.setTimeout(() => showFailure('slow', intent), 25000);
  import('./boot')
    .then((m) => m.boot(intent))
    .then(() => {
      window.clearTimeout(slowTimer);
      // l'adresse redevient celle de l'accueil (un rechargement ramène à l'accueil, la partie est sauvegardée)
      const url = new URL(location.href);
      if (url.searchParams.has('jouer')) {
        url.searchParams.delete('jouer');
        history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
    })
    .catch((err: unknown) => {
      started = false;
      console.error('[Cocotte] démarrage impossible :', err);
      const kind = classify(err);
      showFailure(kind, intent, kind === 'init' ? String((err as Error | null)?.message ?? err).slice(0, 160) : '');
    });
}

// Les liens « Jouer » de l'accueil lancent le jeu sur place (sans recharger la page).
for (const el of document.querySelectorAll<HTMLAnchorElement>('[data-play], #play-other')) {
  el.addEventListener('click', (e) => {
    const href = (e.currentTarget as HTMLAnchorElement).getAttribute('href') ?? '';
    const value = new URL(href, location.href).searchParams.get('jouer');
    e.preventDefault();
    play(intentFrom(value));
  });
}

// Lancement direct : application installée, lien ?jouer, partie de démonstration ?nosave
if (root.classList.contains('jeu')) {
  const q = new URLSearchParams(location.search);
  // (sans précision : on reprend sa ferme, ou on en crée une, comme avec le bouton de l'accueil)
  play(intentFrom(q.get('jouer')));
}

// Application installable : le service worker garde le jeu en cache pour qu'il s'ouvre vite et sans
// connexion. Seulement en production (en développement, il servirait d'anciens fichiers). On l'installe
// une fois la page chargée, pour ne pas lui disputer le réseau au premier chargement.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    setTimeout(() => {
      navigator.serviceWorker
        .register('./sw.js')
        .then((reg) => {
          // à chaque retour dans l'application, on regarde si une nouvelle version a été déployée
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') void reg.update().catch(() => undefined);
          });
        })
        .catch(() => undefined);
    }, 4000);
  });
}
