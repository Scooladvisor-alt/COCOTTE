import { CrestPicker, crestOf } from './FarmLogo';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { toastLife } from '../game';
import { buildingThumb } from '../render/thumbs';
import { TIME, LEVEL_GATES, levelAt } from '../config/balance';
import { BUILDINGS } from '../config/buildings';
import { sound } from '../audio/sound';
import { deleteSave, deserialize, hasSave, keepPrevious, saveGame } from '../save/save';
import { fmtClock } from '../sim/core';
import { fmtMoney, fmtSigned } from '../sim/economy';
import { unlocksAt } from '../sim/progression';
import { newFarm } from '../sim/starter';
import { NAME_RE, OnlineError, clearIdentity, identity, loginFarm, preferOnline, pushFarm } from '../online/farms';
import { OnlineForm, takeOnline, type FormDone } from './Online';
import { installMode, onInstallChange, promptInstall } from '../pwa/install';
import type { GameState } from '../sim/types';
import { Btn, Icon, useGame } from './common';
import { PREDATOR_INFO, livePredators } from '../sim/predators';
import { BREEDING } from '../config/balance';

/** Bandeau d'alerte pendant une attaque : quoi, où, et qui le traque. */
export function PredatorAlert() {
  const game = useGame();
  const s = game.state;
  const live = livePredators(s);
  if (!live.length) return null;
  // une meute de loups : une alerte à part, qui compte les loups encore là
  const pack = live.filter((x) => x.species === 'wolf');
  if (pack.length) {
    const hunting = pack.filter((x) => x.state !== 'flee' && x.state !== 'leave' && x.state !== 'carry');
    const armed = s.workers.filter((w) => w.job?.kind === 'hunt').length;
    const grabbed = pack.filter((x) => x.state === 'grab').length;
    return (
      <div class={`pred-alert card ${grabbed ? 'urgent' : ''}`}>
        <span class="pa-ic">
          <Icon name="target" size={20} />
        </span>
        <div class="pa-txt">
          <b>{hunting.length ? `Une meute de ${hunting.length} loup${hunting.length > 1 ? 's' : ''} attaque la ferme !` : 'La meute bat en retraite'}</b>
          <span>
            Cliquez sur les loups pour tirer (5 balles chacun){armed ? ` · ${armed} tireur${armed > 1 ? 's' : ''} en action` : ' · aucun commis armé : embauchez des commis !'}
          </span>
        </div>
      </div>
    );
  }
  const p = live[0];
  const info = PREDATOR_INFO[p.species];
  const hunters = s.workers.filter((w) => w.job?.kind === 'hunt' && w.job.targetId === p.id).map((w) => w.name);
  const caught = p.state === 'grab' ? s.hens.find((h) => h.id === p.targetHen) : undefined;
  const title =
    p.state === 'carry'
      ? `${info.female ? 'La buse' : 'Le renard'} s’enfuit avec sa proie !`
      : p.state === 'flee'
        ? `${info.female ? 'La buse blessée' : 'Le renard blessé'} détale !`
        : p.state === 'leave'
          ? `${info.female ? 'La buse' : 'Le renard'} renonce et s’en va`
          : caught
            ? `${caught.name} est ${info.female ? 'dans les serres de la buse' : 'dans la gueule du renard'} !`
            : p.species === 'fox'
              ? p.state === 'raid'
                ? 'Le renard se glisse dans un poulailler ouvert !'
                : p.state === 'prowl'
                  ? 'Le renard gratte à la trappe du poulailler…'
                  : 'Un renard rôde près des poules !'
              : p.state === 'dive'
                ? 'La buse pique sur une poule !'
                : 'Une buse tournoie au-dessus de la ferme !';
  const hint = caught
    ? 'Tirez vite pour la sauver !'
    : p.species === 'fox'
      ? `Cliquez dessus pour tirer · ${p.hp > 1 ? '2 balles pour l’abattre' : 'encore 1 balle'}`
      : 'Cliquez dessus pour tirer · 1 balle suffit';
  return (
    <div class={`pred-alert card ${caught ? 'urgent' : ''}`}>
      <span class="pa-ic">
        <Icon name="target" size={20} />
      </span>
      <div class="pa-txt">
        <b>{title}</b>
        <span>{hint}</span>
        {hunters.length > 0 && <small>{hunters.join(' et ')} {hunters.length > 1 ? 'le traquent' : 'le traque'}, fusil en main</small>}
      </div>
      <button class="btn primary" onClick={() => game.aimAtPredator()}>
        Viser
      </button>
    </div>
  );
}

/** Découpe un message en titre + détail (« Mission accomplie : Votre première poule »). */
function splitToast(text: string): [string, string] {
  const colon = text.indexOf(' : ');
  if (colon > 0 && colon < 60) return [text.slice(0, colon), text.slice(colon + 3)];
  const dot = text.search(/[.!?](\s|$)/);
  if (dot > 0 && dot < text.length - 2) return [text.slice(0, dot + 1), text.slice(dot + 2)];
  return [text, ''];
}

/**
 * Une seule notification à l'écran, au même endroit (en haut, entre le panneau de gauche et
 * l'horloge), dans le style de l'horloge. La plus récente passe devant ; quand elle s'en va,
 * celle d'en dessous réapparaît si elle est encore d'actualité. Un clic la ferme.
 */
export function Toasts() {
  const game = useGame();
  const all = game.toasts;
  const t = all[all.length - 1];
  if (!t) return <div class="toasts" />;
  const behind = all.length - 1;
  const left = toastLife(t) - (performance.now() - t.born);
  const [title, detail] = splitToast(t.text);
  return (
    <div class="toasts">
      {behind > 0 && <div class="toast-under card" />}
      <div key={t.id} class={`toast card ${t.tone} ${left < 400 ? 'out' : ''}`} title={`${t.text}\n(cliquer pour fermer)`} onClick={() => game.dismissToast(t.id)}>
        <span class="toast-ic">
          <Icon name={t.tone === 'good' ? 'check' : t.tone === 'info' ? 'info' : 'alert'} size={17} />
        </span>
        <div class="toast-txt">
          <b>{title}</b>
          {detail && <span>{detail}</span>}
        </div>
        {t.action && (
          <button
            class="btn primary small toast-act"
            onClick={(e) => {
              e.stopPropagation();
              game.runToastAction(t);
            }}
          >
            {t.action.label}
          </button>
        )}
        {(t.count > 1 || behind > 0) && (
          <div class="toast-side">
            {t.count > 1 && <em class="toast-n">×{t.count}</em>}
            {behind > 0 && <small>+{behind}</small>}
          </div>
        )}
      </div>
    </div>
  );
}

interface Step {
  done: (s: GameState) => boolean;
  title: string;
  text: string;
  target: (open: string | null) => string | null;
}

const STEPS: Step[] = [
  {
    done: (s) => s.stats.hensBought > 0,
    title: 'Bienvenue à la ferme !',
    text: `Votre terrain clôturé est prêt. Cocotte, ses trois poussins et un coq vous attendent, avec une poussinière et sa couveuse : les œufs fécondés par le coq y partent tout seuls et éclosent en ${BREEDING.incubationDays} jours. Achetez une autre poule dans la boutique pour lancer la production.`,
    target: (p) => (p === 'shop' ? 'buy-rousse' : 'shop'),
  },
  {
    done: (s) => s.stats.eggsLaid > 0,
    title: 'Une nouvelle pensionnaire',
    text: 'Elle picore l’herbe, boit à l’abreuvoir et mange le grain de la mangeoire. Bien nourrie, elle pond : patience, son premier œuf ne va pas tarder !',
    target: () => null,
  },
  {
    done: (s) => s.stats.eggsCollected > 0,
    title: 'Le premier œuf !',
    text: 'Cliquez sur le pondoir (ou sur l’œuf s’il est au sol) pour le ramasser et le ranger dans votre stockage. Le bouton « Ramasser » du tableau de bord ramasse tout d’un coup.',
    target: () => 'collect',
  },
  {
    done: (s) => s.stats.priceSet,
    title: 'Fixez votre prix',
    text: 'Ouvrez la Vente et réglez le prix de vos œufs. Plus il est bas, plus ils partent vite ; plus il est haut, plus vous gagnez par œuf… si les clients acceptent.',
    target: (p) => (p === 'market' ? 'prices' : 'market'),
  },
  {
    done: (s) => s.stats.customersServed > 0,
    title: 'Place aux clients',
    text: `Les villageois passent à l’étal de ${TIME.SHOP_OPEN} h à ${TIME.SHOP_CLOSE} h. Pendant ce temps, gardez un œil sur le grain, l’eau et la propreté du poulailler.`,
    target: () => null,
  },
];

export function Tutorial() {
  const game = useGame();
  const s = game.state;
  const idx = STEPS.findIndex((st) => !st.done(s));
  const target = idx >= 0 && !s.tutorial.done ? STEPS[idx].target(game.panel) : null;
  useEffect(() => {
    document.querySelectorAll('.tut-glow').forEach((e) => e.classList.remove('tut-glow'));
    if (target) document.querySelectorAll(`[data-tut="${target}"]`).forEach((e) => e.classList.add('tut-glow'));
  });
  if (s.tutorial.done || !game.started || game.placing) return null;
  // sur petit écran, l'inspecteur ouvert a la priorité sur la bulle d'aide
  if (game.selection && typeof window !== 'undefined' && window.innerWidth <= 820) return null;
  if (idx < 0) {
    return (
      <div class="coach card done">
        <b>Bravo, la ferme tourne !</b>
        <p>Suivez les missions (bouton Missions à droite) : elles vous guident pas à pas vers une grande exploitation. Réinvestissez vos bénéfices, mais gardez de la trésorerie pour les charges.</p>
        <Btn
          kind="primary"
          onClick={() => {
            s.tutorial.done = true;
            game.changed();
          }}
        >
          C’est parti !
        </Btn>
      </div>
    );
  }
  const st = STEPS[idx];
  return (
    <div class="coach card">
      <div class="coach-step">
        Étape {idx + 1}/{STEPS.length}
      </div>
      <b>{st.title}</b>
      <p>{st.text}</p>
      <div class="coach-actions">
        <button
          class="link"
          onClick={() => {
            s.tutorial.done = true;
            game.changed();
          }}
        >
          Passer le tutoriel
        </button>
        {idx === 0 && (
          <Btn kind="primary" small onClick={() => game.openPanel('shop', 'hens')}>
            Ouvrir la boutique
          </Btn>
        )}
        {idx === 3 && (
          <Btn kind="primary" small onClick={() => game.openPanel('market', 'stand')}>
            Ouvrir la vente
          </Btn>
        )}
      </div>
    </div>
  );
}

export function PlacementBar() {
  const game = useGame();
  if (!game.placing) return null;
  const def = BUILDINGS[game.placing.type];
  const moving = game.placing.moveId !== undefined;
  return (
    <div class="placement card">
      <img class="pi" src={buildingThumb(game.placing.type, 1)} alt="" />
      <div>
        <b>
          {moving ? 'Déplacer' : 'Construire'} : {def.name}
          {!moving && ` · ${fmtMoney(def.levels[0].cost)}`}
        </b>
        <small class={game.ghost && !game.ghost.ok ? 'neg' : ''}>{game.ghost ? (game.ghost.ok ? 'Emplacement valide : cliquez pour confirmer' : game.ghost.reason) : 'Survolez votre terrain'}</small>
      </div>
      <Btn kind="ghost" small onClick={() => game.rotatePlacing()} title="Pivoter d’un quart de tour (touche R)">
        <Icon name="rotate" size={15} /> <span class="rot-label">Pivoter</span>
      </Btn>
      <Btn kind="ghost" small onClick={() => game.cancelPlacing()}>
        Annuler
      </Btn>
    </div>
  );
}

export function LevelUpModal() {
  const game = useGame();
  const lvl = game.levelUp;
  if (lvl === null) return null;
  const def = levelAt(lvl);
  const list = unlocksAt(lvl);
  return (
    <div class="modal-wrap">
      <div class="modal card levelup">
        <div class="burst">
          <Icon name="star" size={34} />
        </div>
        <h2>Niveau {lvl} !</h2>
        <p class="sub">{def.title}</p>
        <ul class="unlocks">
          {LEVEL_GATES && (
            <li>
              Jusqu’à <b>{def.maxParcels}</b> parcelle{def.maxParcels > 1 ? 's' : ''} et <b>{def.maxCoops}</b> poulailler{def.maxCoops > 1 ? 's' : ''}
            </li>
          )}
          {list.map((u) => (
            <li key={u}>{u}</li>
          ))}
        </ul>
        <Btn
          kind="primary"
          block
          onClick={() => {
            game.levelUp = null;
            game.changed();
          }}
        >
          Continuer
        </Btn>
      </div>
    </div>
  );
}

export function OfflineModal() {
  const game = useGame();
  const o = game.offline;
  if (!o) return null;
  const hours = (o.seconds / TIME.DAY) * 24;
  return (
    <div class="modal-wrap">
      <div class="modal card">
        <h2>Pendant votre absence…</h2>
        <p class="sub">
          {hours >= 24 ? `${(hours / 24).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} jour(s)` : `${Math.round(hours)} heure(s)`} de jeu se sont écoulées
          {o.seconds >= TIME.OFFLINE_MAX_DAYS * TIME.DAY ? ' (plafond atteint)' : ''}.
        </p>
        <ul class="unlocks">
          <li>
            <b>{o.eggsLaid}</b> œufs pondus
          </li>
          <li>
            <b>{o.eggsSold}</b> œufs vendus
          </li>
          <li>
            Trésorerie : <b class={o.money >= 0 ? 'pos' : 'neg'}>{fmtSigned(o.money)}</b>
          </li>
          {o.hensLost > 0 && (
            <li class="neg">
              {o.hensLost} poule{o.hensLost > 1 ? 's' : ''} perdue{o.hensLost > 1 ? 's' : ''}
            </li>
          )}
        </ul>
        <Btn
          kind="primary"
          block
          onClick={() => {
            game.offline = null;
            game.changed();
          }}
        >
          Retour à la ferme
        </Btn>
      </div>
    </div>
  );
}

/**
 * Écran d'entrée du jeu. Tout le monde a une ferme inscrite : un nom unique et un code à 4 chiffres,
 * sauvegardée ici et en ligne (classement, visites, autres appareils). Cas : déjà inscrit ici (on entre
 * directement, avec la version la plus avancée), ferme de l'appareil jamais inscrite (on l'inscrit),
 * nouveau joueur (il nomme sa ferme, ou se reconnecte à la sienne avec son code), ferme à retrouver.
 * Aucune ferme n'est jamais effacée sans être mise de côté (Réglages › Sauvegarde).
 */
export function TitleScreen() {
  const game = useGame();
  const s = game.state;
  const [confirm, setConfirm] = useState(false);
  const [step, setStep] = useState<'home' | 'farm' | 'restore'>('home');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [installHelp, setInstallHelp] = useState(false);
  const [logo, setLogo] = useState<string>(crestOf(s.logo).id);
  const intentDone = useRef(false);
  // partie de démonstration (?nosave) : ni inscription ni sauvegarde
  const id = game.persist ? identity() : null;
  const local = game.persist && hasSave();
  // le choix fait sur l'accueil (index.html) s'applique tout de suite, avant le premier affichage
  useLayoutEffect(() => {
    if (intentDone.current || game.started) return;
    intentDone.current = true;
    const intent = game.intent;
    game.intent = 'menu';
    if (!game.persist) {
      if (intent === 'new' || intent === 'continue') begin();
      return;
    }
    // la ferme a été préparée pendant le chargement (boot.ts) : on y entre directement
    if (intent === 'continue' && local && id) resumeLocal();
    else if (intent === 'continue' && id) void cont();
    // ferme de l'appareil pas encore inscrite, ou nouveau joueur : il nomme sa ferme d'abord
    else if (intent === 'continue' && local) setStep('farm');
    else if (intent === 'new' && !local && !id) setStep('farm');
    else if (intent === 'restore') setStep('restore');
  }, []);
  if (game.started) return null;

  const begin = (name?: string) => {
    sound.unlock();
    // l'ancienne ferme de l'appareil est mise de côté (récupérable), pas perdue
    if (game.persist) deleteSave();
    const fresh = newFarm();
    if (name) fresh.farmName = name;
    fresh.logo = logo;
    game.replaceState(fresh);
    game.start();
    game.save();
    if (game.persist && identity()) void pushFarm(game.state, true);
  };
  /** Reprend une ferme arrivée du serveur ; celle de l'appareil est mise de côté. */
  const resumeOnline = (state: GameState, name: string) => {
    sound.unlock();
    state.farmName = name;
    if (game.persist) {
      keepPrevious();
      saveGame(state);
    }
    game.replaceState(state);
    game.start();
  };
  const resumeLocal = () => {
    sound.unlock();
    game.start();
  };
  /** La ferme de l'appareil prend le nom inscrit (et son blason) et part en ligne. */
  const adoptLocal = (name: string) => {
    s.farmName = name;
    if (!s.logo) s.logo = logo;
    resumeLocal();
    game.save();
    void pushFarm(s, true);
  };

  /** Nom et code validés (ferme créée ou reconnectée). */
  const onFarm = (r: FormDone) => {
    setNote('');
    if (!local) return r.state ? resumeOnline(r.state, r.name) : begin(r.name);
    if (r.created) {
      // ferme de l'appareil jamais inscrite : elle prend ce nom ; « Nouvelle partie » : on repart de zéro
      return confirm ? begin(r.name) : adoptLocal(r.name);
    }
    if (takeOnline(r, s)) return resumeOnline(r.state, r.name);
    adoptLocal(r.name);
  };

  const play = () => {
    sound.unlock();
    if (!game.persist) return begin();
    setStep('farm');
  };
  const startNew = () => {
    sound.unlock();
    if (!confirm) return setConfirm(true);
    // déjà inscrit : la nouvelle ferme garde son nom (et remplacera l'ancienne en ligne)
    if (id) return begin(id.name);
    setStep('farm');
  };
  const cont = async () => {
    sound.unlock();
    setNote('');
    if (!id) return setStep('farm');
    setBusy(true);
    try {
      const { save } = await loginFarm(id.name, id.secret, 7000);
      const online = save ? deserialize(save) : null;
      if (online && preferOnline(online, local ? s : null)) resumeOnline(online, id.name);
      else if (local) resumeLocal();
      else begin(id.name); // inscrite mais jamais sauvegardée : elle commence ici
    } catch (e) {
      const msg = e instanceof OnlineError ? e.message : '';
      if (msg === 'unknown' || msg === 'denied') {
        // la ferme n'existe plus en ligne, ou le code a changé : il faut se reconnecter
        clearIdentity();
        setNote(msg === 'unknown' ? 'Cette ferme n’existe plus en ligne : inscrivez-la de nouveau.' : 'Le code enregistré ici est refusé : entrez le bon code.');
        setStep(msg === 'denied' ? 'restore' : 'farm');
      } else if (local) resumeLocal(); // pas de réseau (ou ferme bloquée un moment) : on joue, elle repartira en ligne
      else setNote(msg === 'locked' ? 'Trop d’essais de code sur cette ferme : réessayez dans quelques minutes.' : 'Pas de connexion : impossible de charger votre ferme. Vérifiez votre réseau et réessayez.');
    } finally {
      setBusy(false);
    }
  };
  const toSite = () => location.assign('/');

  if (step !== 'home') {
    const joining = step === 'farm' && local && !confirm;
    const title = step === 'restore' ? 'Retrouver ma ferme' : joining ? 'Inscrivez votre ferme' : 'Votre ferme';
    const lead =
      step === 'restore'
        ? `Entrez le nom de votre ferme et son code.${local ? ' Si c’est une autre ferme que celle de cet appareil, celle-ci sera mise de côté, récupérable dans les Réglages.' : ''}`
        : joining
          ? 'Avant de continuer, donnez un nom à votre ferme et choisissez un code à 4 chiffres : elle sera sauvegardée en ligne, au classement, et les autres éleveurs pourront la visiter. Rien n’est perdu, vous reprenez là où vous en étiez.'
          : 'Donnez un nom à votre ferme et choisissez un code à 4 chiffres. Le nom est unique : votre ferme apparaît au classement et les autres éleveurs peuvent venir la visiter.';
    return (
      <div class="landing">
        <div class="ld-veil" />
        <main class="ld-hero ld-form">
          <h1 class="ld-title small">{title}</h1>
          <p class="ld-lead">{lead}</p>
          {note && <p class="ofarm-err">{note}</p>}
          {step === 'farm' && !joining && (
            <div class="crest-block">
              <p class="crest-label">Votre blason</p>
              <CrestPicker value={logo} onPick={setLogo} />
            </div>
          )}
          <OnlineForm
            mode={step === 'restore' ? 'restore' : 'farm'}
            submitLabel={step === 'restore' ? undefined : joining ? 'Inscrire et continuer' : 'Entrer dans ma ferme'}
            initialName={joining && NAME_RE.test(s.farmName) ? s.farmName : ''}
            onDone={onFarm}
            onOffline={
              step === 'farm'
                ? (name) => {
                    // pas de réseau : on joue tout de suite ; l'inscription sera redemandée au prochain lancement
                    if (joining) return resumeLocal();
                    begin(NAME_RE.test(name) ? name : undefined);
                  }
                : undefined
            }
            onCancel={() => {
              setNote('');
              if (confirm) {
                setConfirm(false);
                return setStep('home');
              }
              toSite();
            }}
            cancelLabel={confirm ? 'Annuler' : 'Retour à l’accueil'}
          />
        </main>
      </div>
    );
  }
  return (
    <div class="landing">
      <div class="ld-veil" />
      <main class="ld-hero">
        <span class="ld-kicker">
          <i class="ld-egg" /> Un petit jeu de ferme
        </span>
        <h1 class="ld-title">Cocotte</h1>
        <p class="ld-lead">Élevez vos poules, ramassez leurs œufs et faites de votre ferme la plus belle du village. Couveuses, robots, commis, renards et loups : à vous de jouer !</p>
        {note && <p class="ofarm-err">{note}</p>}
        <div class="ld-actions ld-stack">
          {local || id ? (
            <>
              <button class="ld-play ld-big" disabled={busy} onClick={() => void cont()}>
                {busy ? 'Un instant…' : 'Continuer ma ferme'}
                <small>Reprendre là où vous l’aviez laissée</small>
              </button>
              {local && (
                <button class={`ld-ghost ld-big ${confirm ? 'danger' : ''}`} onClick={startNew}>
                  {confirm ? 'Oui, tout effacer et recommencer' : 'Nouvelle partie'}
                  <small>{confirm ? 'Votre ferme actuelle sera perdue' : 'Recommencer une ferme de zéro'}</small>
                </button>
              )}
              {confirm && (
                <button class="ld-link" onClick={() => setConfirm(false)}>
                  Annuler
                </button>
              )}
            </>
          ) : (
            <>
              <button class="ld-play ld-big" onClick={play}>
                Créer ma ferme
                <small>Nouvelle partie, gratuite</small>
              </button>
              {game.persist && (
                <button class="ld-ghost ld-big" onClick={() => setStep('restore')}>
                  J’ai déjà une ferme
                  <small>La retrouver avec son nom et son code</small>
                </button>
              )}
            </>
          )}
          {(local || id) && game.persist && (
            <button class="ld-link" onClick={() => setStep('restore')}>
              Retrouver une autre ferme en ligne
            </button>
          )}
        </div>
        <InstallButton onHelp={() => setInstallHelp(true)} />
        <small class="ld-note">Gratuit · dans le navigateur · sauvegarde automatique</small>
      </main>
      {installHelp && <InstallHelp onClose={() => setInstallHelp(false)} />}
      <footer class="ld-feats">
        <a href="/mentions-legales.html" target="_blank" rel="noopener">
          Mentions légales
        </a>
        <i />
        <a href="/cgu.html" target="_blank" rel="noopener">
          Conditions d’utilisation
        </a>
        <i />
        <a href="/confidentialite.html" target="_blank" rel="noopener">
          Confidentialité
        </a>
      </footer>
    </div>
  );
}

/** « Installer l'application » : d'un clic sur Android ; sur iPhone, il ouvre l'aide (onHelp). */
function InstallButton({ onHelp }: { onHelp: () => void }) {
  const [, redraw] = useState(0);
  useEffect(() => onInstallChange(() => redraw((n) => n + 1)), []);
  const mode = installMode();
  if (!mode) return null;
  return (
    <button class="ld-install" onClick={() => (mode === 'prompt' ? void promptInstall() : onHelp())}>
      <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
        <path d="M12 3v11m0 0-4.5-4.5M12 14l4.5-4.5M5 16v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      Installer l’application
    </button>
  );
}

/** Sur iPhone, Safari n'installe pas depuis une page : les deux gestes à faire. */
function InstallHelp({ onClose }: { onClose: () => void }) {
  return (
    <div class="ld-install-help" onClick={onClose}>
      <div class="lih-box" onClick={(e) => e.stopPropagation()}>
        <b>Installer Cocotte sur l’iPhone</b>
        <ol>
          <li>
            Touchez le bouton <b>Partager</b> <span class="lih-share" aria-hidden="true" /> de Safari (en bas de l’écran, ou en haut sur iPad).
          </li>
          <li>
            Choisissez <b>Sur l’écran d’accueil</b>, puis <b>Ajouter</b>.
          </li>
        </ol>
        <small>Cocotte s’ouvrira ensuite comme une application, en plein écran. Votre ferme vous y attend : « J’ai déjà une ferme », avec votre nom et votre code secret.</small>
        <button class="ld-play" onClick={onClose}>
          Compris
        </button>
      </div>
    </div>
  );
}

/**
 * « Passer la nuit » : au-dessus de la ferme, le ciel s'assombrit, la lune passe d'un bord à l'autre
 * pendant que l'heure défile, puis le soleil se lève. La vue est mise à jour à chaque image par
 * Game.nightFrame (sans passer par Preact).
 */
export function NightFall() {
  const game = useGame();
  const root = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLElement>(null);
  const word = useRef<HTMLElement>(null);
  useEffect(() => {
    game.nightView = {
      show(p, time) {
        const el = root.current;
        if (!el) return;
        const [hh, mm] = time.split(/\D+/).map(Number);
        const h = (hh + (mm || 0) / 60 + 12) % 24; // 20 h → 8, minuit → 12, 6 h 30 → 18,5
        const ramp = (a: number, b: number) => Math.max(0, Math.min(1, (h - a) / (b - a)));
        const set = (k: string, v: number) => el.style.setProperty(k, v.toFixed(3));
        set('--p', p);
        set('--arc', Math.sin(Math.PI * p));
        set('--dusk', 1 - ramp(8.4, 10));
        set('--deep', ramp(8, 9.6) * (1 - ramp(16.4, 18.1)));
        set('--dawn', ramp(16.6, 18.3));
        if (clock.current) clock.current.textContent = time;
        if (word.current) word.current.textContent = h > 17.2 ? 'Le jour se lève' : 'La ferme dort';
      },
    };
    return () => {
      game.nightView = null;
    };
  }, [game]);
  return (
    <div ref={root} class={`nightfall ${game.skipping ? 'on' : ''}`} aria-hidden={!game.skipping}>
      <i class="nf-sky dusk" />
      <i class="nf-sky deep" />
      <i class="nf-sky dawn" />
      <i class="nf-stars" />
      <i class="nf-sun" />
      <i class="nf-moon" />
      <div class="nf-time">
        <b ref={clock}>{fmtClock(game.state.clock.t)}</b>
        <span ref={word}>La ferme dort</span>
      </div>
    </div>
  );
}
