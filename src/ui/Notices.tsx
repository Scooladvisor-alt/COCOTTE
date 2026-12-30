// Tout ce que le jeu annonce de lui-même, dans le style du tableau de bord et des pages : une carte
// blanche et, sous le ciel du moment, la photo 3D de ce dont elle parle (la vraie poule, le vrai
// salarié, le renard qui attaque…). Messages, attaque en cours et découvert se rangent dans une seule
// colonne, à une place fixe ; le bonjour d'un voisin et les grandes nouvelles ont leur propre fenêtre.
import type { ComponentChildren } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { femName } from '../config/staff';
import { toastLife, type Toast } from '../game';
import { PREDATOR_INFO, livePredators } from '../sim/predators';
import type { Subject } from '../sim/types';
import {
  birdPortrait,
  boarPortrait,
  boostThumb,
  coinsThumb,
  contractThumb,
  cupThumb,
  deerPortrait,
  eggPairThumb,
  eggPortrait,
  flagThumb,
  investThumb,
  knackerThumb,
  ledgerThumb,
  lookOf,
  notesThumb,
  parcelBoxThumb,
  piggyThumb,
  predatorPortrait,
  seasonThumb,
  signThumb,
  starThumb,
  truckThumb,
  waverPortrait,
} from '../render/pageThumbs';
import { buildingThumb, dogThumb, parcelThumb, robotThumb, sackThumb, waterThumb, workerThumb } from '../render/thumbs';
import { clashThumb } from '../render/warThumbs';
import { Btn, Icon, useGame } from './common';
import { Land, Pic, airy, skyOf } from './Page';
import { glue, readNotice } from './notice';

/** Une photo et sa façon de se tenir : debout sur la colline, en buste, ou dans le ciel. */
export interface Picture {
  id: string;
  of: () => string;
  pose?: 'bust' | 'up';
}

const THINGS: Record<Extract<Subject, string>, Picture> = {
  order: { id: 'nt:order', of: parcelBoxThumb },
  eggs: { id: 'nt:eggs', of: eggPairThumb },
  truck: { id: 'nt:truck', of: truckThumb },
  knacker: { id: 'nt:knacker', of: knackerThumb },
  parcel: { id: 'nt:parcel', of: () => parcelThumb(true) },
  contract: { id: 'nt:contract', of: contractThumb },
  grain: { id: 'nt:grain', of: () => sackThumb('medium', true) },
  water: { id: 'nt:water', of: () => waterThumb('fill', true) },
  money: { id: 'nt:money', of: coinsThumb },
  loan: { id: 'nt:loan', of: notesThumb },
  bank: { id: 'nt:bank', of: piggyThumb },
  invest: { id: 'nt:invest', of: investThumb },
  ledger: { id: 'nt:ledger', of: ledgerThumb },
  robot: { id: 'nt:robot', of: () => robotThumb(true) },
  dog: { id: 'nt:dog', of: () => dogThumb(true) },
  cup: { id: 'nt:cup', of: cupThumb },
  mission: { id: 'nt:mission', of: flagThumb },
  level: { id: 'nt:level', of: starThumb, pose: 'up' },
  boost: { id: 'nt:boost', of: boostThumb },
  boar: { id: 'nt:boar', of: boarPortrait },
  deer: { id: 'nt:deer', of: deerPortrait },
  greet: { id: 'nt:greet', of: waverPortrait },
  war: { id: 'nt:war', of: clashThumb },
};

/** La photo d'un sujet ; sans sujet, un panneau planté dans le pré. */
export function pictureOf(about: Subject | undefined, tone: Toast['tone'] = 'info'): Picture {
  if (!about) {
    const kind = tone === 'good' || tone === 'info' ? tone : 'warn';
    return { id: `nt:sign:${kind}`, of: () => signThumb(kind) };
  }
  if (typeof about === 'string') return THINGS[about];
  if ('bird' in about) return { id: lookOf(about.bird), of: () => birdPortrait(about.bird) };
  if ('worker' in about) {
    const { role, look, name } = about.worker;
    const fem = femName(name);
    return { id: `nt:worker:${role}:${look}:${fem}`, of: () => workerThumb(role, look, fem), pose: 'bust' };
  }
  if ('egg' in about) return { id: `egg:${about.egg}`, of: () => eggPortrait(about.egg) };
  if ('predator' in about) return { id: `nt:predator:${about.predator}`, of: () => predatorPortrait(about.predator), pose: about.predator === 'hawk' ? 'up' : undefined };
  if ('season' in about) return { id: `nt:season:${about.season}`, of: () => seasonThumb(about.season), pose: about.season === 'ete' ? 'up' : undefined };
  // (la vente de poules s'étire avec ses parcs : on cadre la boutique)
  return { id: `nt:building:${about.building}:${about.level}`, of: () => buildingThumb(about.building, about.level, about.building !== 'petshop') };
}

/** La vignette : le ciel et les collines du moment, la photo posée dessus. */
function Scene({ pic, children }: { pic: Picture; children?: ComponentChildren }) {
  const game = useGame();
  return (
    <div class={`nt-scene ${skyOf(game.state)} ${pic.pose ?? ''}`} aria-hidden="true">
      <div class="nt-view">
        <svg class="fp-land" viewBox="0 0 84 34" preserveAspectRatio="none">
          <path class="far" d="M0 9C13 2 25 1 40 6s28 5 44-1v29H0Z" />
          <path class="near" d="M0 19c16-6 31-6 47-2s26 3 37-1v18H0Z" />
        </svg>
        <Pic id={pic.id} of={pic.of} />
      </div>
      {children}
    </div>
  );
}

/** Le dernier message arrivé ; ceux d'avant attendent derrière. */
function Message({ t, behind }: { t: Toast; behind: number }) {
  const game = useGame();
  const { title, detail, gain, gainFrom } = readNotice(t.text);
  const hen = game.henOf(t);
  const left = toastLife(t) - (performance.now() - t.born);
  const text = useRef<HTMLParagraphElement>(null);
  const [whole, setWhole] = useState(false);
  // un texte coupé (la pastille d'une ligne des téléphones) : un premier appui la déplie, le suivant la ferme
  const press = () => {
    if (hen) return game.seeHen(hen.id);
    const p = text.current;
    if (whole || !p || (p.scrollWidth <= p.clientWidth + 1 && p.scrollHeight <= p.clientHeight + 2)) return game.dismissToast(t.id);
    setWhole(true);
    game.holdToast(t.id);
  };
  return (
    <div class={`nt-card ${t.tone} ${left < 400 ? 'out' : ''} ${whole ? 'whole' : ''}`} title={`${t.text}\n(${hen ? `cliquer pour voir ${hen.name}` : 'cliquer pour fermer'})`} onClick={press}>
      <Scene pic={pictureOf(t.about, t.tone)}>
        <i class="nt-tone">
          <Icon name={t.tone === 'good' ? 'check' : t.tone === 'info' ? 'info' : 'alert'} size={13} />
        </i>
        {t.count > 1 && <em class="nt-times">×{t.count}</em>}
      </Scene>
      <p class="nt-text" ref={text}>
        <b>{title}</b>
        {detail && (
          <>
            <br />
            <span>{detail}</span>
          </>
        )}
      </p>
      {gain && (
        <span class="nt-gain">
          <b>{airy(gain)}</b>
          {gainFrom && <small>{gainFrom}</small>}
        </span>
      )}
      {t.action && (
        <Btn kind="primary" small onClick={() => game.runToastAction(t)}>
          {t.action.label}
        </Btn>
      )}
      {hen && !t.action && (
        <Btn kind="primary" small onClick={() => game.seeHen(hen.id)}>
          Voir
        </Btn>
      )}
      <button
        class="nt-close"
        aria-label="Fermer la notification"
        onClick={(e) => {
          e.stopPropagation();
          game.dismissToast(t.id);
        }}
      >
        <Icon name="close" size={13} />
      </button>
      {behind > 0 && (
        <small class="nt-more" title={behind > 1 ? `${behind} autres messages en attente` : 'Un autre message en attente'}>
          +{behind}
        </small>
      )}
    </div>
  );
}

/** L'attaque en cours : qui, où, comment riposter, et qui le traque. */
function Attack() {
  const game = useGame();
  const s = game.state;
  const live = livePredators(s);
  if (!live.length) return null;
  // une meute de loups : une alerte à part, qui compte les loups encore là
  const pack = live.filter((x) => x.species === 'wolf');
  if (pack.length) {
    const hunting = pack.filter((x) => x.state !== 'flee' && x.state !== 'leave' && x.state !== 'carry');
    const armed = s.workers.filter((w) => w.job?.kind === 'hunt').length;
    return (
      <div class={`nt-card attack ${pack.some((x) => x.state === 'grab') ? 'urgent' : ''}`} role="alert">
        <Scene pic={pictureOf({ predator: 'wolf' })} />
        <div class="nt-text">
          <b>{hunting.length ? glue(`Une meute de ${hunting.length} loup${hunting.length > 1 ? 's' : ''} attaque la ferme !`) : 'La meute bat en retraite'}</b>
          <span>{glue('Cliquez sur les loups pour tirer : 5\u00a0balles chacun')}</span>
          <small>{armed ? `${armed} tireur${armed > 1 ? 's' : ''} en action` : glue('Aucun commis armé : embauchez des commis !')}</small>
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
  const hint = caught ? 'Tirez vite pour la sauver !' : `Cliquez dessus pour tirer : ${p.species !== 'fox' ? '1\u00a0balle suffit' : p.hp > 1 ? '2\u00a0balles' : 'encore 1\u00a0balle'}`;
  return (
    <div class={`nt-card attack ${caught ? 'urgent' : ''}`} role="alert">
      <Scene pic={pictureOf({ predator: p.species })} />
      <div class="nt-text">
        <b>{glue(title)}</b>
        <span>{glue(hint)}</span>
        {hunters.length > 0 && (
          <small>
            {hunters.join(' et ')} {hunters.length > 1 ? 'le traquent' : 'le traque'}, fusil en main
          </small>
        )}
      </div>
      <Btn kind="danger" onClick={() => game.aimAtPredator()}>
        <Icon name="target" size={18} /> Viser
      </Btn>
    </div>
  );
}

/**
 * La colonne des annonces : à gauche en haut de la ferme, alignée sur l'horloge. Un seul message à la
 * fois, toujours à la même place et de la même taille : le plus récent passe devant et, quand il s'en va,
 * celui de derrière réapparaît s'il est encore d'actualité. Dessous, l'attaque en cours, puis le découvert.
 */
export function Notices() {
  const game = useGame();
  const all = game.toasts;
  const t = all[all.length - 1];
  const behind = all.length - 1;
  return (
    <div class="notices">
      <div class="nt-slot" role="status">
        {behind > 0 && <i class="nt-under" />}
        {t && <Message key={t.id} t={t} behind={behind} />}
      </div>
      {!game.visiting && <Attack />}
      {!game.visiting && game.state.money < 0 && (
        <div class="nt-card debt">
          <Scene pic={THINGS.bank} />
          <p class="nt-text">
            <b>Compte à découvert</b>
            <br />
            <span>Vendez des œufs pour éviter les agios</span>
          </p>
        </div>
      )}
    </div>
  );
}

/** « La ferme X vous passe le coucou » : à son retour, le joueur voit qui est passé et peut rendre la visite. */
export function GreetingsCard() {
  const game = useGame();
  const list = game.greetings;
  if (!list.length || game.visiting) return null;
  const shown = list.slice(0, 4);
  const more = list.length - shown.length;
  const close = () => {
    game.greetings = [];
    game.changed();
  };
  return (
    <div class="greet" role="status">
      <header class={skyOf(game.state)}>
        <Land />
        <h2>{glue(list.length > 1 ? 'Des voisins sont passés !' : 'Un voisin est passé !')}</h2>
        <div class="greet-art" aria-hidden="true">
          <Pic id={THINGS.greet.id} of={THINGS.greet.of} />
        </div>
        <button class="pg-close" onClick={close} aria-label="Fermer" title="Fermer">
          <Icon name="close" size={16} />
        </button>
      </header>
      <ul>
        {shown.map((g) => (
          <li key={g.name}>
            <span>
              <b>{g.name}</b> vous passe le coucou{g.count > 1 ? ` (${g.count} fois)` : ''}
            </span>
            <Btn
              kind="soft"
              small
              onClick={() => {
                game.greetings = game.greetings.filter((x) => x !== g);
                void game.visitFarm(g.name);
              }}
            >
              Rendre la visite
            </Btn>
          </li>
        ))}
        {more > 0 && <li class="greet-more">{more > 1 ? `et ${more} autres fermes` : 'et une autre ferme'}</li>}
      </ul>
      <Btn kind="primary" block onClick={close}>
        Merci !
      </Btn>
    </div>
  );
}

/**
 * Une grande nouvelle (niveau, concours, retour après une absence) : le ciel et les collines, ce qui
 * se dresse dessus, un titre, le contenu, un gros bouton pour reprendre.
 */
export function Announce({
  kind,
  art,
  rays,
  title,
  sub,
  action,
  waiting,
  later,
  onClose,
  children,
}: {
  kind: string;
  art: ComponentChildren;
  rays?: boolean;
  title: string;
  sub?: ComponentChildren;
  action: string;
  /** Le gros bouton patiente (éteint). */
  waiting?: boolean;
  /** Un second bouton, discret, pour refuser. */
  later?: { label: string; onClick: () => void };
  onClose: () => void;
  children?: ComponentChildren;
}) {
  const game = useGame();
  return (
    <div class="modal-wrap">
      <section class={`announce ${kind}`} role="dialog" aria-modal="true" aria-label={title}>
        <header class={skyOf(game.state)}>
          {rays && <i class="an-rays" />}
          <Land />
          <div class="an-art" aria-hidden="true">
            {art}
          </div>
        </header>
        <div class="an-body">
          <h2>{glue(title)}</h2>
          {sub && <p class="an-sub">{sub}</p>}
          {children}
        </div>
        <Btn kind="primary" block disabled={waiting} onClick={onClose}>
          {action}
        </Btn>
        {later && (
          <button type="button" class="an-later" onClick={later.onClick}>
            {later.label}
          </button>
        )}
      </section>
    </div>
  );
}
