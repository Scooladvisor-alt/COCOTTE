import { useEffect, useRef, useState } from 'preact/hooks';
import { BOOST, GRAIN_SACKS, TIME, UNLOCKS, sackPrice, waterPrice } from '../config/balance';
import { BREEDS } from '../config/breeds';
import { ROLES } from '../config/staff';
import { sound } from '../audio/sound';
import { music } from '../audio/music';
import { eggThumb, henThumb, sackThumb, waterThumb } from '../render/thumbs';
import * as A from '../sim/actions';
import { boostHeld, chosenSpeed } from '../sim/boost';
import { currentDay, currentHour, fmtClock, isNightHour } from '../sim/core';
import { farmLevel, fmtMoney, fmtSigned, levelDef, levelReached, nextLevelDef, sumExpense, sumIncome, today } from '../sim/economy';
import { adultCount, avgOf, coopCapacity, flockCapacity, landCapacity, lvl, storageCapacity, storedCount } from '../sim/queries';
import { season, seasonDay } from '../sim/seasons';
import { showCountdown } from '../sim/show';
import { canSkipNight } from '../sim/simulation';
import { grainCapacity, grainDays, waterCapacity, waterDays } from '../sim/stocks';
import { startLabel } from '../sim/workers';
import { Bar, Icon, WorkerFace, useGame } from './common';
import { FarmLogo, crestOf } from './FarmLogo';
import { ShowLine } from './Show';
import { workerStatus } from './Team';

/** Un nombre qui défile jusqu'à sa nouvelle valeur (l'argent qui rentre se voit rentrer). */
function useRoll(value: number) {
  const [shown, setShown] = useState(value);
  const at = useRef(value);
  useEffect(() => {
    const from = at.current;
    const set = (v: number) => {
      at.current = v;
      setShown(v);
    };
    if (from === value) return;
    if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return set(value);
    const t0 = performance.now();
    let raf = requestAnimationFrame(function step(t) {
      const u = Math.min(1, Math.max(0, (t - t0) / 450));
      set(u < 1 ? Math.round(from + (value - from) * (1 - (1 - u) ** 3)) : value);
      if (u < 1) raf = requestAnimationFrame(step);
    });
    // (si l'onglet passe derrière pendant le défilement, le bon montant s'affiche quand même)
    const end = setTimeout(() => set(value), 700);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(end);
    };
  }, [value]);
  return shown;
}

/** Photo d'un modèle 3D du jeu, prise juste après l'affichage du panneau pour ne pas retarder l'arrivée à la ferme. */
function Pic({ of, id }: { of: () => string; id: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSrc(of()), 60);
    return () => clearTimeout(t);
  }, [id]);
  return src ? <img src={src} alt="" draggable={false} /> : <span class="fp-nopic" />;
}

/** Un montant sans centimes inutiles : on les laisse tomber quand ils valent zéro, ou dès que la somme est grosse. */
const shortMoney = (cents: number, fmt = fmtMoney) => (Math.abs(cents) >= 100000 ? fmt(Math.trunc(cents / 100) * 100) : fmt(cents)).replace(',00', '');
const int = (v: number) => Math.floor(v).toLocaleString('fr-FR');

/** L'élément le plus fréquent d'une liste (la race du troupeau, la couleur des œufs). */
function mostCommon<T extends string>(list: T[], fallback: T): T {
  const n = new Map<T, number>();
  for (const x of list) n.set(x, (n.get(x) ?? 0) + 1);
  let best = fallback;
  for (const [k, v] of n) if (v > (n.get(best) ?? 0)) best = k;
  return best;
}

/**
 * La bannière de la ferme, collée dans le coin gauche : l'auvent de l'étal aux couleurs du blason,
 * le niveau dans son œuf, l'argent, le troupeau, les deux gestes du quotidien et les réserves.
 * Le détail (journal, prêts, réputation, herbe, jeunes et coqs) vit dans les panneaux concernés.
 */
export function LeftPanel() {
  const game = useGame();
  const s = game.state;
  // replié par défaut sur téléphone (en hauteur comme à l'horizontale)
  const [open, setOpen] = useState(() => typeof window === 'undefined' || (window.innerWidth > 820 && window.innerHeight > 540));
  const lv = levelDef(s);
  const next = nextLevelDef(s);
  const xpRatio = next ? (s.xp - lv.xp) / (next.xp - lv.xp) : 1;
  const stock = storedCount(s);
  const cap = storageCapacity(s);
  const waiting = s.worldEggs.length;
  const crest = crestOf(s.logo);
  const money = useRoll(s.money);
  const collect = () => game.act(() => A.collectAll(s), 'pop');
  const [c1, c2, ink] = crest.band;
  return (
    <aside class={`left-panel ${open ? '' : 'collapsed'}`} style={{ '--band1': c1, '--band2': c2, '--band-ink': ink }}>
      <header class="fp-top" onClick={() => setOpen(!open)} title={open ? 'Réduire le tableau de bord' : 'Ouvrir le tableau de bord'}>
        <div class="fp-id">
          <FarmLogo id={s.logo} size={46} />
          <div class="fp-name">
            <b>{s.farmName}</b>
            <span>{lv.title}</span>
          </div>
          <button class="fp-toggle" aria-expanded={open} aria-label={open ? 'Réduire le tableau de bord' : 'Ouvrir le tableau de bord'}>
            <Icon name={open ? 'chevronUp' : 'chevronDown'} size={17} />
          </button>
        </div>
        <div class="fp-xp" title={next ? `Niveau ${lv.level} : encore ${int(next.xp - s.xp)} XP avant le niveau ${next.level}` : `Niveau ${lv.level}, le plus haut`}>
          <span class="fp-egg" key={lv.level}>
            {lv.level}
          </span>
          <div class="fp-xpbar">
            <i style={{ width: `${Math.round(Math.min(1, xpRatio) * 100)}%` }} />
            <small>{next ? `${int(s.xp - lv.xp)} / ${int(next.xp - lv.xp)} XP` : 'Niveau maximum'}</small>
          </div>
        </div>
      </header>
      <div class="fp-awning" />
      {!open && (
        <div class="fp-mini" onClick={() => setOpen(true)}>
          <b class={s.money < 0 ? 'neg' : ''}>{shortMoney(money)}</b>
          <span title="Poules">
            <Icon name="hen" size={14} />
            {adultCount(s)}/{flockCapacity(s)}
          </span>
          <span title="Œufs stockés">
            <Icon name="egg" size={13} />
            {int(stock)}
          </span>
          {s.hens.length > 0 && dayTone(grainDays(s)) !== 'good' && <span class={dayTone(grainDays(s))}>Grain {daysLabel(grainDays(s))}</span>}
          {s.hens.length > 0 && dayTone(waterDays(s)) !== 'good' && <span class={dayTone(waterDays(s))}>Eau {daysLabel(waterDays(s))}</span>}
          {waiting > 0 && (
            <button class="fp-btn egg" onClick={(e) => (e.stopPropagation(), collect())}>
              Ramasser <i>{waiting}</i>
            </button>
          )}
        </div>
      )}
      {open && (
        <div class="fp-body">
          <Cash money={money} />
          <Flock stock={stock} cap={cap} />
          <div class="fp-acts">
            <button class="fp-btn egg" data-tut="collect" disabled={!waiting} onClick={collect} title="Ramasser tous les œufs (R)">
              <Icon name="basket" size={19} />
              <span>Ramasser</span>
              {waiting > 0 && <i>{waiting}</i>}
            </button>
            <FeedButton />
          </div>
          <div class="fp-stocks">
            <StockRow kind="grain" />
            <StockRow kind="water" />
          </div>
          {showCountdown(s).hoursLeft < 48 && <ShowLine />}
          {s.workers.length > 0 && <Staff />}
        </div>
      )}
    </aside>
  );
}

/** L'argent de la ferme ; un clic ouvre la banque. */
function Cash({ money }: { money: number }) {
  const game = useGame();
  const d = today(game.state);
  const net = sumIncome(d) - sumExpense(d);
  return (
    <button class="fp-cash" title="Ouvrir la banque : comptes, journal et prêts" onClick={() => game.openPanel('finance')}>
      <span class="fp-coin">€</span>
      <b class={`fp-money ${money < 0 ? 'neg' : ''}`}>{shortMoney(money)}</b>
      {net !== 0 && (
        <span class={`fp-net ${net > 0 ? 'up' : 'down'}`}>
          {shortMoney(net, fmtSigned)}
          <small>aujourd’hui</small>
        </span>
      )}
    </button>
  );
}

/** Le troupeau en trois images, chacune posée sur sa jauge comme sur un perchoir. */
function Flock({ stock, cap }: { stock: number; cap: number }) {
  const game = useGame();
  const s = game.state;
  const hens = adultCount(s);
  const places = flockCapacity(s);
  const wellbeing = s.hens.length ? avgOf(s.hens, (h) => h.wellbeing) / 100 : 0;
  const breed = mostCommon(s.hens.filter((h) => !h.young && !h.rooster).map((h) => h.breed), 'rousse');
  const egg = BREEDS[breed].egg;
  return (
    <div class="fp-flock">
      <button
        onClick={() => game.openPanel('hens')}
        title={`Vos poules. Poulaillers : ${coopCapacity(s)} places, terrain : ${landCapacity(s)} poules (les poussins ne prennent pas de place)`}
      >
        <Pic id={breed} of={() => henThumb(breed)} />
        <Bar value={hens} max={Math.max(1, places)} tone="blue" />
        <b>
          {int(hens)}
          <small>/{int(places)}</small>
        </b>
        <span>Poules</span>
      </button>
      <button class="eggs" onClick={() => game.openPanel('market')} title={stock >= cap ? 'Le stockage est plein : vendez des œufs ou agrandissez-le' : 'Les œufs rangés au stockage, prêts à être vendus'}>
        <Pic id={egg} of={() => eggThumb(egg)} />
        <Bar value={stock} max={Math.max(1, cap)} tone={stock >= cap ? 'bad' : 'warn'} />
        <b class={stock >= cap ? 'neg' : ''}>
          {int(stock)}
          <small>/{int(cap)}</small>
        </b>
        <span>Œufs</span>
      </button>
      <button class="love" onClick={() => game.openPanel('hens')} title="Le bien-être du troupeau : des poules heureuses pondent mieux">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 20.6C5.4 16 2.6 12.6 2.6 8.9A4.9 4.9 0 0 1 12 6.8a4.9 4.9 0 0 1 9.4 2.1c0 3.7-2.8 7.1-9.4 11.7Z" fill="#ff5d73" stroke="#d93a55" stroke-width="1.2" stroke-linejoin="round" />
          <path d="M6 8.6A2.6 2.6 0 0 1 8.4 6.4" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" opacity=".85" />
        </svg>
        <Bar value={wellbeing} max={1} tone="auto" />
        <b>
          {Math.round(wellbeing * 100)}
          <small> %</small>
        </b>
        <span>Bien-être</span>
      </button>
    </div>
  );
}

/** Remplir mangeoires et abreuvoirs d'un geste (inutile quand tout est automatique : le bouton disparaît). */
function FeedButton() {
  const game = useGame();
  const s = game.state;
  const manual = s.buildings.filter((b) => (b.type === 'feeder' || b.type === 'drinker') && !lvl(b).auto);
  if (!manual.length) return null;
  const low = manual.some((b) => b.stock < lvl(b).capacity * 0.6);
  return (
    <button class={`fp-btn feed ${low ? '' : 'calm'}`} onClick={() => game.act(() => A.refillAll(s), 'water')} title="Remplir toutes les mangeoires et tous les abreuvoirs">
      <Icon name="wheat" size={18} />
      <span>Nourrir</span>
    </button>
  );
}

const dayTone = (d: number) => (d < 1 ? 'bad' : d < 2.5 ? 'warn' : 'good');

/** Une réserve (grain ou eau) : combien il en reste, pour combien de temps, et de quoi en racheter. */
function StockRow({ kind }: { kind: 'grain' | 'water' }) {
  const game = useGame();
  const s = game.state;
  const grain = kind === 'grain';
  const cap = grain ? grainCapacity(s) : waterCapacity(s);
  const have = grain ? s.grain : s.water;
  const days = grain ? grainDays(s) : waterDays(s);
  const auto = grain ? s.settings.autoGrain : s.settings.autoWater;
  let label = 'Plein';
  let price = '';
  let title = grain ? 'La réserve de grain est pleine' : 'La cuve est pleine';
  let buy: (() => void) | null = null;
  if (grain) {
    // plus gros sac débloqué qui rentre dans la réserve et que l'on peut payer
    const room = cap - s.grain;
    const fitting = GRAIN_SACKS.filter((g) => levelReached(s, g.reqLevel) && g.rations <= room);
    const sack = [...fitting].reverse().find((g) => sackPrice(g, s.market.grainIndex) <= s.money) ?? fitting[0];
    if (sack) {
      label = `+${int(sack.rations)}`;
      price = shortMoney(sackPrice(sack, s.market.grainIndex));
      title = `Acheter un ${sack.name.toLowerCase()} (${sack.rations} rations)`;
      buy = () => game.act(() => A.buyGrain(s, sack.id), 'grain');
    }
  } else {
    const missing = Math.floor(cap - s.water);
    if (missing >= 1) {
      label = 'Remplir';
      price = shortMoney(waterPrice(missing));
      title = `Remplir la cuve (${missing} L)`;
      buy = () => game.act(() => A.fillTank(s), 'water');
    }
  }
  return (
    <div
      class={`fp-stock ${kind} ${s.hens.length ? dayTone(days) : 'good'}`}
      onClick={() => game.openPanel('shop', 'grain')}
      title={`${grain ? 'Réserve de grain' : 'Cuve d’eau'} : ${int(have)} / ${int(cap)}${grain ? ' rations' : ' L'}${auto ? ', achat automatique' : ''}. Cliquer pour gérer`}
    >
      <Pic id={kind} of={() => (grain ? sackThumb('medium') : waterThumb('fill'))} />
      <div class="fp-st">
        <div>
          <b>{grain ? 'Grain' : 'Eau'}</b>
          <span>{daysLabel(days)}</span>
        </div>
        <div class="bar">
          <i style={{ width: `${Math.min(100, (have / Math.max(1, cap)) * 100).toFixed(1)}%` }} />
        </div>
      </div>
      <button
        class="fp-btn buy"
        disabled={!buy}
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          buy?.();
        }}
      >
        <span>{label}</span>
        {price && <small>{price}</small>}
      </button>
    </div>
  );
}

/** Les visages de l'équipe : un clic suit l'employé (même caché par un bâtiment). */
function Staff() {
  const game = useGame();
  const s = game.state;
  return (
    <div class="fp-staff">
      {s.workers.map((w) => {
        const def = ROLES[w.role];
        const st = workerStatus(w);
        const commuting = w.job?.kind === 'commuteIn' || w.job?.kind === 'commuteOut';
        const state = !w.onSite ? 'home' : commuting ? 'road' : w.job?.kind === 'waitCoop' || w.job?.kind === 'closeCoop' ? 'night' : 'work';
        const selected = game.selection?.kind === 'worker' && game.selection.id === w.id;
        return (
          <button
            key={w.id}
            class={`ava ${state} ${selected ? 'sel' : ''}`}
            title={`${w.name}, ${def.title} : ${st.label}`}
            onClick={() => {
              if (!w.onSite) return game.toast(`${w.name} est à la maison : retour à ${startLabel(w.role)}.`, 'info');
              game.select({ kind: 'worker', id: w.id });
              game.follow = true;
              game.renderer.setZoom(Math.max(game.renderer.zoom, 2.2));
            }}
          >
            <span class="ava-ic" style={{ background: '#' + def.outfit.shirt.toString(16).padStart(6, '0') }}>
              <WorkerFace role={w.role} look={w.look} name={w.name} size={16} />
              <i class="dot" />
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Le bouton ×2, à la suite de pause et vitesse normale : doré tant qu'il reste du temps offert, écrit en tout petit. */
function FastButton({ on }: { on: boolean }) {
  const game = useGame();
  const s = game.state;
  const left = Math.ceil(s.boost.left);
  const held = on && boostHeld(s);
  const time = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const title = held
    ? 'Le ×2 attend que les prédateurs soient partis'
    : left > 0
      ? `Vitesse ×2 (2) : il vous reste ${time}. Le temps ne s’use que quand le ×2 est allumé.`
      : 'Vitesse ×2 (2) : plus de temps pour le moment, le prochain vous sera offert bientôt';
  return (
    <button class={`fast ${left > 0 ? 'gold' : 'empty'} ${on ? 'on' : ''} ${held ? 'held' : ''}`} title={title} onClick={() => game.setSpeed(BOOST.speed)}>
      <b>×{BOOST.speed}</b>
      {left > 0 && <small>{time}</small>}
    </button>
  );
}

export function TopRight() {
  const game = useGame();
  const s = game.state;
  const h = currentHour(s);
  const night = isNightHour(h);
  const open = h >= TIME.SHOP_OPEN && h < TIME.SHOP_CLOSE;
  const sea = season(s);
  const speeds: Array<[number, string, string]> = [
    [0, 'pause', 'Pause (Espace)'],
    [1, 'play', 'Vitesse normale (1)'],
  ];
  const speed = chosenSpeed(s);
  return (
    <div class="top-right">
      <div class="clock card" data-tut="speed">
        <div class="clock-time">
          <span class={`sunmoon ${night ? 'night' : ''}`}>
            <Icon name={night ? 'moon' : 'sun'} size={18} />
          </span>
          <div>
            <b>
              Jour {currentDay(s)}
              <em class="season-pill" title={`${sea.name} (jour ${seasonDay(s)}/7) — ${sea.intro}`}>
                <i class={`sea-dot ${sea.id}`} />
                {sea.name}
              </em>
            </b>
            <span>
              {fmtClock(s.clock.t)}
              <em class="clock-status"> · {open ? 'Étal ouvert' : night ? 'Nuit' : 'Étal fermé'}</em>
            </span>
          </div>
        </div>
        <div class="speeds">
          {speeds.map(([v, icon, title]) => (
            <button key={v} class={speed === v ? 'on' : ''} title={title} onClick={() => game.setSpeed(v)}>
              <Icon name={icon} size={15} />
            </button>
          ))}
          <FastButton on={speed === BOOST.speed} />
        </div>
        {canSkipNight(s) && (
          <button class="skip-night" title="Passer directement au matin, 6 h 30 (N)" disabled={game.skipping} onClick={() => game.skipNight()}>
            <Icon name="moon" size={14} />
            <span>Passer la nuit</span>
          </button>
        )}
      </div>
      <div class="mini-btns">
        <button
          class={`card icon-btn ${s.settings.music ? '' : 'off'}`}
          title={s.settings.music ? 'Couper la musique' : 'Activer la musique'}
          onClick={() => {
            s.settings.music = !s.settings.music;
            music.setEnabled(s.settings.music);
            game.changed();
          }}
        >
          <Icon name={s.settings.music ? 'music' : 'musicOff'} />
        </button>
        <button
          class="card icon-btn"
          title={s.settings.sound ? 'Couper le son' : 'Activer le son'}
          onClick={() => {
            s.settings.sound = !s.settings.sound;
            sound.enabled = s.settings.sound;
            sound.unlock();
            game.changed();
          }}
        >
          <Icon name={s.settings.sound ? 'sound' : 'mute'} />
        </button>
        <button
          class={`card icon-btn fs-btn ${document.fullscreenEnabled ? 'can' : ''}`}
          title="Plein écran"
          onClick={() => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else
              void document.documentElement
                .requestFullscreen({ navigationUI: 'hide' })
                .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
                .catch(() => undefined);
          }}
        >
          <Icon name="fullscreen" />
        </button>
        <button class="card icon-btn" title="Réglages" onClick={() => game.openPanel('settings')}>
          <Icon name="gear" />
        </button>
      </div>
    </div>
  );
}

export function Dock() {
  const game = useGame();
  const s = game.state;
  const lvlN = farmLevel(s);
  const orders = s.orders.filter((o) => o.status === 'offer').length + s.contracts.filter((c) => c.status === 'offer').length + s.birdOrders.filter((o) => o.status === 'offer').length;
  const watch = s.hens.filter((h) => h.sick || h.health < 40 || h.satiety < 30 || h.hydration < 30).length;
  const items: Array<{ id: 'shop' | 'market' | 'finance' | 'missions' | 'hens' | 'team' | 'ranking'; icon: string; label: string; badge?: number; tut?: string }> = [
    { id: 'shop', icon: 'shop', label: 'Boutique', tut: 'shop' },
    { id: 'market', icon: 'sell', label: 'Vente', badge: lvlN >= UNLOCKS.orders ? orders : 0, tut: 'market' },
    { id: 'hens', icon: 'hen', label: 'Poules', badge: watch },
    { id: 'team', icon: 'team', label: 'Équipe' },
    { id: 'finance', icon: 'bank', label: 'Banque' },
    { id: 'missions', icon: 'flag', label: 'Missions' },
    { id: 'ranking', icon: 'trophy', label: 'Classement' },
  ];
  return (
    <nav class="dock card">
      {items.map((it) => (
        <button key={it.id} class={game.panel === it.id ? 'on' : ''} data-tut={it.tut} title={it.label} onClick={() => game.openPanel(it.id)}>
          <Icon name={it.icon} size={20} />
          <span>{it.label}</span>
          {!!it.badge && <i class="badge">{it.badge}</i>}
        </button>
      ))}
      <div class="dock-sep" />
      <button title="Zoom avant" onClick={() => game.renderer.setZoom(game.renderer.zoom * 1.25)}>
        <Icon name="zoomin" size={18} />
      </button>
      <button title="Zoom arrière" onClick={() => game.renderer.setZoom(game.renderer.zoom / 1.25)}>
        <Icon name="zoomout" size={18} />
      </button>
      <button title="Recentrer sur la ferme" onClick={() => game.goHome()}>
        <Icon name="home" size={18} />
      </button>
    </nav>
  );
}

function daysLabel(d: number) {
  if (!Number.isFinite(d)) return '';
  if (d >= 30) return 'plus de 30 j';
  if (d < 1) return `${Math.max(1, Math.round(d * 24))} h`;
  return `${d.toLocaleString('fr-FR', { maximumFractionDigits: d < 10 ? 1 : 0 })} j`;
}
