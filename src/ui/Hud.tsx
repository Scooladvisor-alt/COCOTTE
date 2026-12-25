import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { BOOST, GRAIN_SACKS, TIME, UNLOCKS, sackPrice, waterPrice } from '../config/balance';
import { BREEDS } from '../config/breeds';
import { ROLES } from '../config/staff';
import { sound } from '../audio/sound';
import { music } from '../audio/music';
import { eggThumb, henThumb, sackThumb, waterThumb } from '../render/thumbs';
import * as A from '../sim/actions';
import { dailyDue, totalDebt } from '../sim/bank';
import { boostHeld, chosenSpeed } from '../sim/boost';
import { crewOf, currentDay, currentHour, fmtClock, isNightHour } from '../sim/core';
import { farmLevel, fmtMoney, fmtSigned, levelDef, levelReached, nextLevelDef, sumExpense, sumIncome, today } from '../sim/economy';
import { farmGrass } from '../sim/grass';
import { adultCount, avgOf, buildingsOf, coopCapacity, flockCapacity, landCapacity, lvl, storageCapacity, storedCount } from '../sim/queries';
import { season, seasonDay } from '../sim/seasons';
import { canSkipNight } from '../sim/simulation';
import { grainCapacity, grainDays, grainPerDay, waterCapacity, waterDays, waterPerDay } from '../sim/stocks';
import { startLabel } from '../sim/workers';
import { Bar, Icon, WorkerFace, pct, useGame } from './common';
import { FarmLogo } from './FarmLogo';
import { Pic, airy, int, mainBreed, rate, useRoll, skyOf } from './Page';
import { ShowLine } from './Show';
import { workerStatus } from './Team';

/**
 * Le tableau de bord de la ferme : une colonne collée au bord gauche, sur toute la hauteur de l'écran.
 * De haut en bas : la ferme et son niveau, l'argent, le troupeau, les réserves, l'équipe, le concours,
 * puis le journal, qui occupe la place restante (plus l'écran est haut, plus il montre de lignes).
 */
export function LeftPanel() {
  const game = useGame();
  const s = game.state;
  // replié par défaut sur téléphone (en hauteur comme à l'horizontale)
  const [open, setOpen] = useState(() => typeof window === 'undefined' || (window.innerWidth > 820 && window.innerHeight > 540));
  const stock = storedCount(s);
  const waiting = s.worldEggs.length;
  const money = useRoll(s.money);
  const collect = () => game.act(() => A.collectAll(s), 'pop');
  return (
    <aside class={`left-panel ${open ? '' : 'collapsed'}`}>
      <FarmHead open={open} onToggle={() => setOpen(!open)} />
      {!open && (
        <div class="fp-mini" onClick={() => setOpen(true)}>
          <b class={s.money < 0 ? 'neg' : ''}>{airy(fmtMoney(money))}</b>
          <span>
            Poules {int(adultCount(s))}/{int(flockCapacity(s))}
          </span>
          <span>Œufs {int(stock)}</span>
          <span class={s.hens.length ? dayTone(grainDays(s)) : ''}>Grain {int(s.grain)}</span>
          <span class={s.hens.length ? dayTone(waterDays(s)) : ''}>Eau {int(s.water)} L</span>
          {waiting > 0 && (
            <button class="fp-act collect" onClick={(e) => (e.stopPropagation(), collect())}>
              Ramasser <i>{int(waiting)}</i>
            </button>
          )}
        </div>
      )}
      {open && (
        <div class="fp-body">
          <Cash money={money} />
          <Flock stock={stock} />
          <div class="fp-acts">
            <button class="fp-act collect" data-tut="collect" disabled={!waiting} onClick={collect} title="Ramasser tous les œufs (R)">
              <Icon name="basket" size={18} />
              <span>Ramasser</span>
              <i>{int(waiting)}</i>
            </button>
            <RefillButton />
          </div>
          <section class="fp-sec">
            <h3>
              Réserves <small>Autonomie</small>
            </h3>
            <div class="fp-stocks">
              <StockCard kind="grain" />
              <StockCard kind="water" />
            </div>
          </section>
          {s.workers.length > 0 && <Staff />}
          <ShowLine />
          <Journal />
        </div>
      )}
    </aside>
  );
}

/**
 * L'en-tête : le nom de la ferme dans le ciel du moment (jour, nuit, saison) et l'expérience en chemin,
 * que la poule de la ferme parcourt d'un niveau à l'autre.
 */
function FarmHead({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const game = useGame();
  const s = game.state;
  const lv = levelDef(s);
  const next = nextLevelDef(s);
  const done = next ? Math.max(0, Math.min(1, (s.xp - lv.xp) / (next.xp - lv.xp))) : 1;
  const breed = mainBreed(s);
  const label = open ? 'Réduire le tableau de bord' : 'Ouvrir le tableau de bord';
  // les pages du menu s'ouvrent à côté : leur en-tête prend la même hauteur, le ciel et la colline se prolongent
  const head = useRef<HTMLElement>(null);
  useEffect(() => {
    const root = document.documentElement.style;
    if (!open || !head.current) return;
    const seen = new ResizeObserver(() => head.current && root.setProperty('--fp-head-h', `${head.current.offsetHeight}px`));
    seen.observe(head.current);
    return () => {
      seen.disconnect();
      root.removeProperty('--fp-head-h');
    };
  }, [open]);
  return (
    <header ref={head} class={`fp-head ${skyOf(s)}`} onClick={onToggle} title={label}>
      <svg class="fp-land" viewBox="0 0 304 84" preserveAspectRatio="none" aria-hidden="true">
        <path class="far" d="M0 34C46 12 92 10 142 24s108 14 162-12v72H0Z" />
        <path class="near" d="M0 46c58-16 104-10 158-2s104 4 146-8v48H0Z" />
      </svg>
      <div class="fp-id">
        <FarmLogo id={s.logo} size={44} />
        <div class="fp-name">
          <b>{s.farmName}</b>
          <span>{lv.title}</span>
        </div>
        <button class="fp-toggle" aria-expanded={open} aria-label={label}>
          <Icon name={open ? 'chevronUp' : 'chevronDown'} size={17} />
        </button>
      </div>
      <div class="fp-way" title={next ? `Niveau ${lv.level} : encore ${int(next.xp - s.xp)} XP avant le niveau ${next.level}` : `Niveau ${lv.level}, le plus haut`}>
        <span class="fp-lvl" key={lv.level}>
          {lv.level}
        </span>
        <div class="fp-path" style={{ '--xp': done.toFixed(4) }}>
          <i />
          <span class="fp-walker">
            <Pic id={breed} of={() => henThumb(breed)} />
          </span>
        </div>
        {next && <span class="fp-lvl next">{next.level}</span>}
      </div>
      <div class="fp-under">
        <span>
          {next ? `${int(s.xp - lv.xp)} / ${int(next.xp - lv.xp)} XP` : 'Niveau maximum atteint'}
          {next && <i> vers le niveau {next.level}</i>}
        </span>
        <span class="fp-rep" title="Réputation : attire les clients et augmente leur budget">
          ★ {Math.round(s.reputation)}
        </span>
      </div>
    </header>
  );
}

/** L'argent de la ferme, le résultat du jour et les prêts en cours ; un clic ouvre la banque. */
function Cash({ money }: { money: number }) {
  const game = useGame();
  const s = game.state;
  const d = today(s);
  const net = sumIncome(d) - sumExpense(d);
  return (
    <button class="fp-cash" title="Ouvrir la banque : comptes et prêts" onClick={() => game.openPanel('finance')}>
      <span class="fp-lab">Trésorerie</span>
      <span class={`fp-net ${net >= 0 ? 'up' : 'down'}`}>
        {fmtSigned(net)} <small>aujourd’hui</small>
      </span>
      <b class={`fp-money ${money < 0 ? 'neg' : ''}`}>{airy(fmtMoney(money))}</b>
      {s.loans.length > 0 && (
        <span class="fp-debt">
          <span>Prêts : reste {fmtMoney(totalDebt(s))}</span>
          <span>{fmtMoney(dailyDue(s))} / nuit</span>
        </span>
      )}
    </button>
  );
}

/** Une ligne du troupeau : l'image, le nom, la valeur et sa jauge (`wide` : valeur trop longue pour garder le nom sur un écran très bas). */
function Gauge(props: { pic: ComponentChildren; label: ComponentChildren; value: ComponentChildren; ratio: number; tone: 'blue' | 'auto' | 'bad' | 'warn'; title: string; small?: boolean; wide?: boolean; onClick: () => void }) {
  return (
    <button class={`fp-gauge ${props.small ? 'small' : ''} ${props.wide ? 'wide' : ''}`} title={props.title} onClick={props.onClick}>
      <span class="fp-pic">{props.pic}</span>
      <span class="fp-lab">{props.label}</span>
      <b>{props.value}</b>
      <Bar value={props.ratio} max={1} tone={props.tone} />
    </button>
  );
}

function Flock({ stock }: { stock: number }) {
  const game = useGame();
  const s = game.state;
  const cap = storageCapacity(s);
  const hens = adultCount(s);
  const places = flockCapacity(s);
  const wellbeing = s.hens.length ? avgOf(s.hens, (h) => h.wellbeing) / 100 : 0;
  const grass = Math.max(0, Math.min(1, farmGrass(s)));
  const breed = mainBreed(s);
  const egg = BREEDS[breed].egg;
  return (
    <section class="fp-flock">
      <Gauge
        pic={<Pic id={breed} of={() => henThumb(breed)} />}
        label="Poules"
        wide={`${hens}${places}`.length > 5}
        value={
          <>
            {int(hens)} <small>/ {int(places)}</small>
          </>
        }
        ratio={hens / Math.max(1, places)}
        tone="blue"
        title={`Poulaillers : ${coopCapacity(s)} places · Terrain : ${landCapacity(s)} poules (les poussins ne prennent pas de place)`}
        onClick={() => game.openPanel('hens')}
      />
      <Gauge
        pic={<Pic id={egg} of={() => eggThumb(egg)} />}
        label={
          <>
            Œufs<span class="fp-long"> stockés</span>
          </>
        }
        wide={`${stock}${cap}`.length > 6}
        value={
          <>
            {int(stock)} <small>/ {int(cap)}</small>
          </>
        }
        ratio={stock / Math.max(1, cap)}
        tone={stock >= cap ? 'bad' : 'warn'}
        title={stock >= cap ? 'Le stockage est plein : vendez des œufs ou agrandissez-le' : 'Les œufs rangés au stockage, prêts à être vendus'}
        onClick={() => game.openPanel('market')}
      />
      <div class="fp-duo">
        <Gauge
          small
          pic={
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 20.6C5.4 16 2.6 12.6 2.6 8.9A4.9 4.9 0 0 1 12 6.8a4.9 4.9 0 0 1 9.4 2.1c0 3.7-2.8 7.1-9.4 11.7Z" fill="#f2566c" />
              <path d="M6 8.8A2.7 2.7 0 0 1 8.5 6.4" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" opacity=".8" />
            </svg>
          }
          label="Bien-être"
          value={pct(wellbeing)}
          ratio={wellbeing}
          tone="auto"
          title="Le bien-être du troupeau : des poules heureuses pondent mieux"
          onClick={() => game.openPanel('hens')}
        />
        <Gauge
          small
          pic={
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M11 21C10.6 14 8.6 9.6 4.4 6.4 5.6 11 6 16 7.4 21Z" fill="#4c9a35" />
              <path d="M13 21c.2-7 2.4-11.6 6.8-14.4C18.4 11 18 16 16.6 21Z" fill="#4c9a35" />
              <path d="M9.4 21C9 13.6 10 7.6 12.4 2.8c2 5 2.6 11 2.2 18.2Z" fill="#74c24a" />
            </svg>
          }
          label="Herbe"
          value={pct(grass)}
          ratio={grass}
          tone="auto"
          title="L’herbe des prés : elle nourrit les poules et repousse toute seule"
          onClick={() => game.openPanel('hens')}
        />
      </div>
    </section>
  );
}

/** Remplir d'un geste toutes les mangeoires et tous les abreuvoirs ; en couleur dès que l'un d'eux se vide. */
function RefillButton() {
  const game = useGame();
  const s = game.state;
  const low = s.buildings.some((b) => (b.type === 'feeder' || b.type === 'drinker') && !lvl(b).auto && b.stock < lvl(b).capacity * 0.6);
  return (
    <button class={`fp-act refill ${low ? 'hot' : ''}`} onClick={() => game.act(() => A.refillAll(s), 'water')} title="Remplir mangeoires et abreuvoirs">
      <Icon name="drop" size={17} />
      <span>Tout remplir</span>
    </button>
  );
}

const dayTone = (d: number) => (d < 1 ? 'bad' : d < 2.5 ? 'warn' : 'good');

/**
 * Réserve et distribution regroupées : la réserve de grain alimente les mangeoires,
 * la cuve alimente les abreuvoirs. Autonomie, consommation et achat rapide au même endroit.
 */
function StockCard({ kind }: { kind: 'grain' | 'water' }) {
  const game = useGame();
  const s = game.state;
  const grain = kind === 'grain';
  const cap = grain ? grainCapacity(s) : waterCapacity(s);
  const have = grain ? s.grain : s.water;
  const days = grain ? grainDays(s) : waterDays(s);
  const perDay = grain ? grainPerDay(s) : waterPerDay(s);
  const auto = grain ? s.settings.autoGrain : s.settings.autoWater;
  const dist = buildingsOf(s, grain ? 'feeder' : 'drinker');
  const fill = dist.length ? avgOf(dist, (b) => b.stock / lvl(b).capacity) : 0;
  let label = grain ? 'Plein' : 'Pleine';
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
      price = fmtMoney(sackPrice(sack, s.market.grainIndex));
      title = `Acheter un ${sack.name.toLowerCase()} (${sack.rations} rations)`;
      buy = () => game.act(() => A.buyGrain(s, sack.id), 'grain');
    }
  } else {
    const missing = Math.floor(cap - s.water);
    if (missing >= 1) {
      label = 'Remplir';
      price = fmtMoney(waterPrice(missing));
      title = `Remplir la cuve (${missing} L)`;
      buy = () => game.act(() => A.fillTank(s), 'water');
    }
  }
  return (
    <div class={`fp-stock ${kind} ${s.hens.length ? dayTone(days) : ''}`} onClick={() => game.openPanel('shop', 'grain')} title={grain ? 'Réserve de grain — cliquer pour gérer' : 'Cuve d’eau — cliquer pour gérer'}>
      <div class="fp-st-top">
        <Pic id={kind} of={() => (grain ? sackThumb('medium') : waterThumb('fill'))} />
        <div>
          <b>
            {grain ? 'Grain' : 'Eau'}
            {auto && <i title="Achat automatique">AUTO</i>}
          </b>
          <span class="fp-days">{daysLabel(days)}</span>
        </div>
      </div>
      <Bar value={have} max={Math.max(1, cap)} tone="blue" />
      <div class="fp-st-line">
        <strong>{int(have)}</strong>
        <small>
          / {int(cap)}
          {grain ? '' : ' L'}
        </small>
        <small title="Consommation par jour">−{rate(perDay)}/j</small>
      </div>
      <div class="fp-dist" title={grain ? `Mangeoires remplies à ${pct(fill)}` : `Abreuvoirs remplis à ${pct(fill)}`}>
        <span>{grain ? 'Mangeoires' : 'Abreuvoirs'}</span>
        <Bar value={fill} max={1} tone="auto" thin />
      </div>
      <button
        class="fp-buy"
        disabled={!buy}
        title={title}
        onClick={(e) => {
          e.stopPropagation();
          buy?.();
        }}
      >
        <b>{label}</b>
        {price && <small>{price}</small>}
      </button>
    </div>
  );
}

/** Portraits de l'équipe : chacun reste visible, même à la maison ou caché par un bâtiment. */
function Staff() {
  const game = useGame();
  const s = game.state;
  const onSite = s.workers.filter((w) => w.onSite).length;
  return (
    <section class="fp-sec fp-team">
      <h3>
        Équipe{' '}
        <small>
          {onSite}/{s.workers.length} sur place
        </small>
      </h3>
      <div class={`fp-staff ${s.workers.length > 5 ? 'many' : ''}`}>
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
                if (!w.onSite) return game.toast(`${w.name} est à la maison : retour à ${startLabel(w.role)}.`, 'info', crewOf(w));
                game.select({ kind: 'worker', id: w.id });
                game.follow = true;
                game.renderer.setZoom(Math.max(game.renderer.zoom, 2.2));
              }}
            >
              <span class="ava-ic" style={{ background: '#' + def.outfit.shirt.toString(16).padStart(6, '0') }}>
                <WorkerFace role={w.role} look={w.look} name={w.name} size={16} />
                <i class="dot" />
              </span>
              <small>{w.name}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/** Les dernières opérations : autant de lignes entières que la hauteur de l'écran en laisse voir. */
function Journal() {
  const game = useGame();
  const log = game.state.finance.log;
  return (
    <section class="fp-sec fp-journal">
      <h3>
        Journal{' '}
        <button class="fp-link" onClick={() => game.openPanel('finance')}>
          Banque
        </button>
      </h3>
      {log.length === 0 ? (
        <div class="jl muted">Aucune opération pour l’instant</div>
      ) : (
        <div class="fp-log">
          {log.slice(0, 24).map((l, i) => (
            <div class="jl" key={i}>
              <span class="jd">J{l.day}</span>
              <span class="jt">{l.label}</span>
              <span class={l.amount >= 0 ? 'pos' : 'neg'}>{fmtSigned(l.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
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
  if (!Number.isFinite(d)) return '—';
  if (d >= 30) return '30 j +';
  if (d < 1) return `${Math.max(1, Math.round(d * 24))} h`;
  return `${d.toLocaleString('fr-FR', { maximumFractionDigits: d < 10 ? 1 : 0 })} j`;
}
