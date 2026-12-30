// Investir : le cours de la Cocotte (courbe, ce qui le fait bouger, actualités), l'achat et la vente de
// parts, l'achat programmé, et ce qu'il faut en retenir pour de l'argent réel.
import { useState } from 'preact/hooks';
import { HOUR } from '../config/balance';
import { fmtMoney, fmtSigned } from '../sim/economy';
import { INVEST, LESSONS, averagePrice, buyShares, dayMove, investValue, lessonNow, newsText, pct, quoteBuy, quoteBuyOne, quoteSell, sellShares, setAutoInvest, sharePrice } from '../sim/invest';
import { dailyCharges } from '../sim/simulation';
import type { GameState } from '../sim/types';
import { coinsThumb, investThumb } from '../render/pageThumbs';
import { Btn, NumField, useGame } from './common';
import { niceStep, useWidth } from './Charts';
import { Fig, Figs, Slider, airy, euros, int } from './Page';
import './invest.css';

const signed = (r: number) => `${r > 0 ? '+' : r < 0 ? '−' : ''}${pct(Math.abs(r))}`;
const tone = (v: number) => (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
const parts = (n: number) => `${int(n)} part${n > 1 ? 's' : ''}`;

export function InvestFigs() {
  const s = useGame().state;
  const v = s.invest;
  const move = dayMove(s);
  const value = investValue(s);
  const gain = value - v.cost;
  return (
    <Figs>
      <Fig pic={{ id: 'invest', of: investThumb }} label="Une part de Cocotte" value={euros(sharePrice(s))} sub={`${signed(move)} depuis hier`} />
      <Fig icon="chart" label="Mes parts" value={euros(value)} sub={v.shares ? parts(v.shares) : 'aucune part'} />
      <Fig icon="target" label="Gain ou perte en cours" value={airy(fmtSigned(gain))} sub={v.shares ? `${signed(gain / Math.max(1, v.cost))} sur le prix payé` : 'rien de placé'} tone={tone(gain)} />
      <Fig pic={{ id: 'coins', of: coinsThumb }} label="Solde du compte" value={euros(s.money)} sub="Disponible" tone={s.money < 0 ? 'neg' : ''} />
    </Figs>
  );
}

export function InvestDesk() {
  return (
    <>
      <PriceCard />
      <div class="iv-cols">
        <Trade />
        <Why />
      </div>
      <Learn />
      <p class="hint iv-note">
        La Compagnie Cocotte est une entreprise imaginaire : son cours est tiré au hasard par le jeu et ne suit aucune vraie action. Ce n’est pas un conseil en investissement. Avec du vrai argent, on peut perdre tout ou partie de ce qu’on place, et les gains sont en général imposés.
      </p>
    </>
  );
}

// ------------------------------------------------------------------ La courbe ----
type Span = 'hours' | 'month' | 'years';
const SPANS: Array<[Span, string]> = [
  ['hours', '2 jours'],
  ['month', '28 jours'],
  ['years', '112 jours'],
];
let lastSpan: Span = 'month';

interface Dot {
  p: number;
  /** Heure absolue de jeu du relevé. */
  h: number;
}
function dotsOf(s: GameState, span: Span): Dot[] {
  const v = s.invest;
  const now = Math.floor(s.clock.t / HOUR);
  if (span === 'hours') return v.hours.map((p, i) => ({ p, h: now - (v.hours.length - 1 - i) }));
  const midnight = Math.floor(now / 24) * 24;
  const list = v.days.slice(span === 'month' ? -28 : -INVEST.days);
  return [...list.map((p, i) => ({ p, h: midnight - (list.length - 1 - i) * 24 })), { p: sharePrice(s), h: now }];
}
/** « aujourd'hui à 14 h », « il y a 3 jours ». */
function ago(h: number, now: number) {
  const d = Math.floor(now / 24) - Math.floor(h / 24);
  const hour = `${((h % 24) + 24) % 24} h`;
  return d <= 0 ? `aujourd’hui à ${hour}` : d === 1 ? `hier à ${hour}` : `il y a ${d} jours`;
}

function PriceCard() {
  const s = useGame().state;
  const [span, setSpan] = useState<Span>(lastSpan);
  const dots = dotsOf(s, span);
  const all = dots[dots.length - 1].p / dots[0].p - 1;
  return (
    <section class="bk-card">
      <div class="bk-title">
        <h5>
          Le cours de la Cocotte <small class={tone(all)}>{signed(all)}</small>
        </h5>
        <div class="seg">
          {SPANS.map(([id, label]) => (
            <button
              key={id}
              class={span === id ? 'on' : ''}
              aria-pressed={span === id}
              onClick={() => {
                lastSpan = id;
                setSpan(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p class="hint">Acheter une part, c’est posséder un petit morceau de la Compagnie Cocotte, qui vend des œufs dans tout le pays. Si elle vaut plus cher demain, votre part aussi ; sinon, elle perd de sa valeur.</p>
      <PriceChart key={span} dots={dots} hourly={span === 'hours'} />
    </section>
  );
}

const PAD = { l: 62, r: 14, t: 12 };
const H = 210;
const AXIS = 22;
function PriceChart({ dots, hourly }: { dots: Dot[]; hourly: boolean }) {
  const s = useGame().state;
  const v = s.invest;
  const [box, W] = useWidth(700);
  const [picked, setPicked] = useState<number | null>(null);
  const n = dots.length;
  const at = picked === null ? n - 1 : Math.min(picked, n - 1);
  const now = dots[n - 1].h;
  const mine = averagePrice(s);
  const seen = dots.map((d) => d.p);
  // (le prix moyen payé ne s'affiche que s'il tient dans la courbe sans l'écraser)
  const span = Math.max(...seen) - Math.min(...seen);
  const near = mine > 0 && mine > Math.min(...seen) - span && mine < Math.max(...seen) + span;
  const lows = near ? [...seen, mine] : seen;
  const pad = Math.max(4, (Math.max(...lows) - Math.min(...lows)) * 0.08);
  const lo = Math.max(0, Math.min(...lows) - pad);
  const hi = Math.max(...lows) + pad;
  const x = (i: number) => PAD.l + (i / Math.max(1, n - 1)) * (W - PAD.l - PAD.r);
  const y = (p: number) => PAD.t + (1 - (p - lo) / (hi - lo)) * (H - PAD.t - 6);
  const step = Math.max(1, niceStep(hi - lo));
  const ticks: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
  const line = dots.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.p).toFixed(1)}`).join('');
  // les actualités, posées sur le relevé qui les suit
  const marks = v.news.flatMap((m) => {
    const i = dots.findIndex((d) => d.h >= m.h);
    return i > 0 ? [{ i, m }] : [];
  });
  const here = marks.filter((m) => m.i === at);
  const move = at > 0 ? dots[at].p / dots[at - 1].p - 1 : 0;
  const pick = (e: PointerEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    setPicked(Math.max(0, Math.min(n - 1, Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * (n - 1)))));
  };
  const every = Math.max(1, Math.ceil((n - 1) / Math.max(2, Math.floor((W - PAD.l) / 110))));
  const label = (d: Dot) => (d.h >= now ? 'maintenant' : hourly ? `−${now - d.h} h` : `−${Math.round((now - d.h) / 24) || 1} j`);
  return (
    <div class="mc iv-chart">
      <div class="mc-read" aria-live="off">
        <b>{at === n - 1 ? 'Maintenant' : hourly ? ago(dots[at].h, now) : `Il y a ${Math.max(1, Math.round((now - dots[at].h) / 24))} j`}</b>
        <span>
          Une part <em>{fmtMoney(dots[at].p)}</em>
        </span>
        <span>
          {hourly ? 'En une heure' : 'En un jour'} <em class={tone(move)}>{signed(move)}</em>
        </span>
        {mine > 0 && (
          <span>
            <i class="iv-dash" /> Votre prix moyen <em>{fmtMoney(Math.round(mine))}</em>
          </span>
        )}
        <span class="iv-said">{here.length ? newsText(here[0].m.id)!.title : ''}</span>
      </div>
      <svg
        ref={box}
        viewBox={`0 0 ${W} ${H + AXIS}`}
        style={{ height: `${H + AXIS}px` }}
        tabIndex={0}
        role="img"
        aria-label={`Cours de la Cocotte : ${fmtMoney(dots[0].p)} au début, ${fmtMoney(dots[n - 1].p)} maintenant. Flèches gauche et droite pour lire chaque relevé.`}
        onPointerMove={pick}
        onPointerDown={pick}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setPicked(null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          setPicked(Math.max(0, Math.min(n - 1, at + (e.key === 'ArrowLeft' ? -1 : 1))));
        }}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} class="mc-grid" />
            <text x={PAD.l - 8} y={y(t) + 4} text-anchor="end">
              {fmtMoney(t)}
            </text>
          </g>
        ))}
        <path d={`${line}L${x(n - 1)},${H}L${x(0)},${H}Z`} fill="#2f6bff" opacity="0.08" />
        {near && <line x1={PAD.l} x2={W - PAD.r} y1={y(mine)} y2={y(mine)} class="iv-mine" />}
        <path d={line} fill="none" stroke="#2f6bff" stroke-width="2.2" stroke-linejoin="round" />
        {marks.map(({ i, m }) => (
          <circle key={`${m.id}${m.h}`} cx={x(i)} cy={y(dots[i].p)} r="4.5" fill="#fff" stroke="#1f2430" stroke-width="2" />
        ))}
        <line x1={x(at)} x2={x(at)} y1={PAD.t - 6} y2={H} class="iv-at" />
        <circle cx={x(at)} cy={y(dots[at].p)} r="5" fill="#2f6bff" stroke="#fff" stroke-width="2" />
        {dots.map((d, i) =>
          (n - 1 - i) % every === 0 && (i === n - 1 || x(n - 1) - x(i) > 90) ? (
            <text key={d.h} x={x(i)} y={H + 17} text-anchor={i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle'}>
              {label(d)}
            </text>
          ) : null,
        )}
      </svg>
      <div class="mc-name">
        <span>
          <i class="iv-ring" /> Une actualité
        </span>
        <span>28 jours font une année de jeu</span>
      </div>
    </div>
  );
}

// ----------------------------------------------------------- Pourquoi ça bouge ----
function Why() {
  const s = useGame().state;
  const v = s.invest;
  const now = Math.floor(s.clock.t / HOUR);
  const rows: Array<[string, number]> = [
    ['Les actualités', v.why.news],
    ['Le prix des œufs', v.why.eggs],
    ['Le prix du grain', v.why.grain],
    ['Les autres acheteurs', v.why.crowd],
  ];
  const top = Math.max(0.01, ...rows.map(([, r]) => Math.abs(r)));
  return (
    <section class="iv-why">
      <h5>Pourquoi il bouge aujourd’hui</h5>
      <div class="iv-rows">
        {rows.map(([label, r]) => (
          <div key={label}>
            <span>{label}</span>
            <span class="iv-bar" aria-hidden="true">
              <i class={r < 0 ? 'down' : 'up'} style={{ width: `${((Math.abs(r) / top) * 50).toFixed(1)}%` }} />
            </span>
            <b class={tone(Math.round(r * 1000))}>{signed(Math.round(r * 1000) / 1000)}</b>
          </div>
        ))}
      </div>
      <h5>Dernières actualités</h5>
      {v.news.length === 0 && <p class="bk-empty">Rien de marquant pour l’instant.</p>}
      <ul class="iv-news">
        {v.news.slice(0, 4).map((n) => {
          const t = newsText(n.id)!;
          return (
            <li key={`${n.id}${n.h}`}>
              <div>
                <b>{t.title}</b>
                <em class={tone(n.move)}>{signed(n.move)}</em>
              </div>
              <p>{t.why}</p>
              <small>{ago(n.h, now)}</small>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ------------------------------------------------------------ Acheter et vendre ----
function Trade() {
  const game = useGame();
  const s = game.state;
  const v = s.invest;
  const [mode, setMode] = useState<'buy' | 'sell'>('buy');
  const selling = mode === 'sell' && v.shares > 0;
  return (
    <section class="loan-form iv-trade">
      <div class="seg iv-mode">
        <button class={selling ? '' : 'on'} aria-pressed={!selling} onClick={() => setMode('buy')}>
          Acheter
        </button>
        <button class={selling ? 'on' : ''} aria-pressed={selling} disabled={!v.shares} title={v.shares ? undefined : 'Vous n’avez encore aucune part'} onClick={() => setMode('sell')}>
          Vendre
        </button>
      </div>
      {selling ? <Sell /> : <Buy />}
      <Auto />
    </section>
  );
}

function Amount({ value, min, max, unit, label, nudge, set }: { value: number; min: number; max: number; unit: string; label: string; nudge: number; set: (n: number) => void }) {
  const put = (n: number) => set(Math.max(min, Math.min(max, n)));
  return (
    <>
      <div class="rp-row">
        <button class="step" aria-label="Diminuer" disabled={value <= min} onClick={() => put(value - nudge)}>
          −
        </button>
        <label class="rp-field">
          <NumField label={label} value={value} min={min} max={max} set={put} />
          <span>{unit}</span>
        </label>
        <button class="step" aria-label="Augmenter" disabled={value >= max} onClick={() => put(value + nudge)}>
          +
        </button>
      </div>
      <Slider label={label} min={min} max={Math.max(min + 1, max)} step={1} value={value} disabled={max <= min} onInput={put} />
    </>
  );
}
const Presets = ({ list, value, set }: { list: Array<[string, number]>; value: number; set: (n: number) => void }) => (
  <div class="lf-presets" style={{ '--n': list.length } as never}>
    {list.map(([label, n]) => (
      <button key={label} class={n === value ? 'on' : ''} onClick={() => set(n)}>
        {label}
      </button>
    ))}
  </div>
);

function Buy() {
  const game = useGame();
  const s = game.state;
  const one = Math.ceil(quoteBuyOne(s) / 100);
  const max = Math.floor(s.money / 100);
  const [want, setWant] = useState(() => Math.round(max / 10));
  if (max < one) return <p class="hint">Il vous faut au moins {fmtMoney(quoteBuyOne(s))} sur le compte pour acheter une part.</p>;
  const amount = Math.max(one, Math.min(max, want));
  const q = quoteBuy(s, amount * 100);
  const part = (f: number) => Math.max(one, Math.round(max * f));
  const nights = Math.floor((s.money - q.total) / Math.max(1, dailyCharges(s).total));
  return (
    <>
      <label class="lf-label">Combien voulez-vous placer ?</label>
      <Amount label="Somme à placer, en euros" unit="€" value={amount} min={one} max={max} nudge={Math.max(1, Math.round(max / 20))} set={setWant} />
      <Presets value={amount} set={setWant} list={[['5 %', part(0.05)], ['10 %', part(0.1)], ['25 %', part(0.25)], ['La moitié', part(0.5)]]} />
      <div class="rp-after">
        <div class="kv">
          <span>Vous achetez</span>
          <b>{parts(q.shares)}</b>
        </div>
        <div class="kv">
          <span>Frais de courtage (0,5 %)</span>
          <b>{fmtMoney(q.fee)}</b>
        </div>
        <div class="kv">
          <span>Il reste en caisse</span>
          <b class={nights < 7 ? 'neg' : ''}>{nights > 60 ? fmtMoney(s.money - q.total) : `${nights} nuit${nights > 1 ? 's' : ''} de charges`}</b>
        </div>
      </div>
      <Btn kind="primary" block disabled={q.shares < 1} onClick={() => game.act(() => buyShares(s, q.shares), 'coin')}>
        Acheter pour {fmtMoney(q.total)}
      </Btn>
      {nights < 7 && <p class="hint warn">Il vous resterait moins de sept nuits de charges : gardez une réserve avant de placer.</p>}
    </>
  );
}

function Sell() {
  const game = useGame();
  const s = game.state;
  const max = s.invest.shares;
  const [want, setWant] = useState(max);
  const n = Math.max(1, Math.min(max, want));
  const q = quoteSell(s, n);
  const part = (f: number) => Math.max(1, Math.round(max * f));
  return (
    <>
      <label class="lf-label">Combien de parts voulez-vous vendre ?</label>
      <Amount label="Parts à vendre" unit={n > 1 ? 'parts' : 'part'} value={n} min={1} max={max} nudge={Math.max(1, Math.round(max / 20))} set={setWant} />
      <Presets value={n} set={setWant} list={[['Un quart', part(0.25)], ['La moitié', part(0.5)], ['Tout', max]]} />
      <div class="rp-after">
        <div class="kv">
          <span>Prix payé pour ces parts</span>
          <b>{fmtMoney(q.basis)}</b>
        </div>
        <div class="kv">
          <span>{q.gain < 0 ? 'Perte' : 'Gain'}</span>
          <b class={tone(q.gain)}>{fmtSigned(q.gain)}</b>
        </div>
        <div class="kv">
          <span>Frais de courtage (0,5 %)</span>
          <b>{fmtMoney(q.fee)}</b>
        </div>
      </div>
      <Btn kind="primary" block onClick={() => game.act(() => sellShares(s, n), 'coin')}>
        Vendre et recevoir {fmtMoney(q.net)}
      </Btn>
    </>
  );
}

/** Une petite somme placée chaque nuit, sans y penser. */
function Auto() {
  const game = useGame();
  const s = game.state;
  const v = s.invest;
  const one = Math.ceil(quoteBuyOne(s) / 100);
  const [sum, setSum] = useState(() => (v.auto ? Math.round(v.auto / 100) : Math.min(1000, Math.round(s.money / 10_000 / 10) * 10)));
  const amount = Math.max(one, sum);
  const put = (n: number) => {
    setSum(n);
    if (v.auto) setAutoInvest(s, n * 100);
    game.changed();
  };
  return (
    <div class="iv-auto">
      <label class="toggle">
        <input type="checkbox" checked={v.auto > 0} onChange={() => game.act(() => setAutoInvest(s, v.auto ? 0 : amount * 100))} />
        <span>Acheter un peu chaque nuit</span>
      </label>
      <label class="rp-field small">
        <NumField label="Somme placée chaque nuit, en euros" value={amount} min={one} max={1_000_000} set={put} />
        <span>€ par nuit</span>
      </label>
      <small>
        {v.auto > 0 && v.skipped
          ? 'La nuit dernière, l’achat n’a pas eu lieu : il ne restait pas assez en caisse.'
          : `L’achat se fait à minuit, seulement s’il reste ensuite ${INVEST.cushion} nuits de charges en caisse.`}
      </small>
    </div>
  );
}

// ------------------------------------------------------------------ À retenir ----
function Learn() {
  const s = useGame().state;
  const now = lessonNow(s, dailyCharges(s).total);
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section class="iv-learn">
      <div class="iv-now">
        <small>À retenir en ce moment</small>
        <b>{now.title}</b>
        <p>{now.text}</p>
      </div>
      <h5>Les autres règles d’or</h5>
      <ul>
        {LESSONS.filter((l) => l.id !== now.id).map((l) => (
          <li key={l.id} class={open === l.id ? 'open' : ''}>
            <button aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}>
              {l.title}
            </button>
            {open === l.id && <p>{l.text}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
