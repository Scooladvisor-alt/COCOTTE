// Publicités récompensées (Google AdSense, « Ad Placement API » des jeux H5). Le joueur choisit de
// regarder une publicité, et ne reçoit sa récompense que s'il l'a vue jusqu'au bout. Aucune publicité
// ne se lance d'elle-même.
// Déroulé, celui que demande Google : à l'ouverture de la fiche, on demande à Google s'il a une
// publicité à montrer (`requestAd`) ; s'il en a une, le bouton s'allume (`onReady`) et c'est le clic du
// joueur qui la lance (`show`). Rien à montrer, script bloqué, pas de réseau : `onNone`.
// Le jeu charge lui-même le script de Google, seulement s'il a des publicités récompensées à proposer :
// les annonces de l'accueil (index.html) ne viennent donc jamais par-dessus la ferme. En développement,
// Google sert de fausses publicités de test.

/**
 * L'accès aux « annonces pour jeux H5 » est-il ouvert sur le compte AdSense ? Il se demande à part, une
 * fois le site validé (https://adsense.google.com/start/h5-game-ads-apply/), et Google n'autorise les
 * publicités récompensées qu'aux comptes qui l'ont reçu. Tant que la réponse n'est pas arrivée, le jeu en
 * ligne ne montre aucun bouton et n'appelle pas l'API. Réponse positive : passer à `true`, et vérifier dans
 * AdSense que les annonces automatiques ne s'affichent pas sur le jeu (le script y sera de nouveau chargé).
 */
const H5_ADS_GRANTED = false;

/** Publicités récompensées proposées dans le jeu (toujours en développement, avec les fausses publicités de Google). */
export const REWARDED_ADS = H5_ADS_GRANTED || import.meta.env.DEV;

interface PlacementInfo {
  breakStatus: string;
}
interface AdBreakOptions {
  type: 'reward';
  name: string;
  beforeAd: () => void;
  afterAd: () => void;
  beforeReward: (showAdFn: () => void) => void;
  adDismissed: () => void;
  adViewed: () => void;
  adBreakDone: (info: PlacementInfo) => void;
}
interface AdConfigOptions {
  preloadAdBreaks?: 'on' | 'auto';
  sound?: 'on' | 'off';
}
interface ConsentApi {
  callbackQueue?: { push(item: Record<string, () => void> | (() => void)): number };
  showRevocationMessage?: () => void;
}

declare global {
  interface Window {
    adsbygoogle?: { push(o: object): number };
    googlefc?: ConsentApi;
  }
}

/** File d'attente de Google : lue par son script dès qu'il est là (les deux fonctions de l'API ne font que ça). */
const push = (o: AdBreakOptions | AdConfigOptions) => (window.adsbygoogle ??= [] as unknown[] as { push(o: object): number }).push(o);

const SCRIPT = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-7899071085197143';
function loadScript() {
  if (document.querySelector(`script[src="${SCRIPT}"]`)) return;
  const s = document.createElement('script');
  s.async = true;
  s.crossOrigin = 'anonymous';
  if (import.meta.env.DEV) s.dataset.adbreakTest = 'on';
  s.src = SCRIPT;
  document.head.append(s);
}

let soundTold: boolean | null = null;
/** Au lancement du jeu : une publicité est préparée d'avance, pour qu'elle soit prête quand le joueur la demande. */
export function loadAds(withSound: boolean) {
  if (!REWARDED_ADS || soundTold !== null) return;
  soundTold = withSound;
  loadScript();
  push({ preloadAdBreaks: 'on', sound: withSound ? 'on' : 'off' });
}
/** Le son du jeu a été coupé ou remis : Google choisit ses publicités en conséquence. */
export function tellAdSound(withSound: boolean) {
  if (!REWARDED_ADS || soundTold === null || soundTold === withSound) return;
  soundTold = withSound;
  push({ sound: withSound ? 'on' : 'off' });
}

export interface AdHandlers {
  /** Une publicité attend : le joueur peut la lancer (voir `show`). */
  onReady: () => void;
  /** Aucune publicité à montrer (ou script bloqué). */
  onNone: () => void;
  /** Elle s'affiche : jeu en pause, son coupé. */
  onStart: () => void;
  /** Regardée jusqu'au bout : la récompense. */
  onReward: () => void;
  /** Elle est refermée : le jeu reprend. */
  onEnd: (viewed: boolean) => void;
}
export interface AdRequest {
  /** Lance la publicité, au clic du joueur. */
  show: () => void;
  /** Le joueur a refermé la fiche sans la regarder. */
  cancel: () => void;
}

/** Google n'a pas encore fini de charger : ces réponses méritent d'attendre un peu. */
const NOT_YET = ['notReady', 'noAdPreloaded', 'timeout', 'other'];
const TRIES = 4;
const RETRY_MS = 1500;
/** Sans nouvelles du script au bout de ce temps, il est bloqué. */
const SILENCE_MS = 6000;

/** Demande une publicité à Google pour l'emplacement `name`. Tout le reste arrive par les fonctions de `h`. */
export function requestAd(name: string, h: AdHandlers): AdRequest {
  let phase: 'wait' | 'ready' | 'asked' | 'playing' | 'closed' = 'wait';
  let showAd: (() => void) | null = null;
  let timer = 0;
  const none = () => {
    if (phase === 'closed' || phase === 'playing') return;
    phase = 'closed';
    window.clearTimeout(timer);
    h.onNone();
  };
  const watchdog = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(none, SILENCE_MS);
  };
  const ask = (tries: number) => {
    let viewed = false;
    let ended = false;
    const end = () => {
      if (ended || phase !== 'playing') return;
      ended = true;
      phase = 'closed';
      h.onEnd(viewed);
    };
    watchdog();
    push({
      type: 'reward',
      name,
      beforeReward: (showAdFn) => {
        if (phase !== 'wait') return;
        window.clearTimeout(timer);
        phase = 'ready';
        showAd = showAdFn;
        h.onReady();
      },
      beforeAd: () => {
        window.clearTimeout(timer);
        phase = 'playing';
        h.onStart();
      },
      adDismissed: () => undefined,
      adViewed: () => {
        viewed = true;
        h.onReward();
      },
      afterAd: end,
      adBreakDone: (info) => {
        if (phase === 'playing') return end();
        if (phase === 'closed') return;
        window.clearTimeout(timer);
        if (phase === 'wait' && tries > 1 && NOT_YET.includes(info.breakStatus)) timer = window.setTimeout(() => ask(tries - 1), RETRY_MS);
        else none();
      },
    });
  };
  ask(TRIES);
  return {
    show: () => {
      if (phase !== 'ready' || !showAd) return;
      phase = 'asked';
      watchdog();
      showAd();
    },
    cancel: () => {
      if (phase === 'playing') return;
      phase = 'closed';
      window.clearTimeout(timer);
    },
  };
}

// ------------------------------------------------- Consentement européen ----
// Le message de Google (AdSense › Confidentialité et messages) demande l'accord du visiteur avant tout
// cookie publicitaire. La loi veut qu'il puisse changer d'avis : Réglages › Cookies publicitaires.
let consentReady = false;
/** Prévient quand le message de consentement existe pour ce visiteur (Europe seulement). */
export function watchConsent(onReady: () => void) {
  if (typeof window === 'undefined') return;
  const fc = (window.googlefc ??= {});
  const queue = (fc.callbackQueue ??= [] as unknown as NonNullable<ConsentApi['callbackQueue']>);
  queue.push({
    CONSENT_API_READY: () => {
      consentReady = true;
      onReady();
    },
  });
}
export const canReviewConsent = () => consentReady;
/** Rouvre le message de consentement. */
export function reviewConsent() {
  const fc = window.googlefc;
  fc?.callbackQueue?.push(() => fc.showRevocationMessage?.());
}
