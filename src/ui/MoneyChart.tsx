// Le graphique de la Banque, en deux étages qui partagent les mêmes jours et chacun sa propre échelle :
// en haut ce qui est gagné (vers le haut) et dépensé (vers le bas), en dessous l'argent en caisse.
// On touche ou on survole un jour : ses chiffres s'écrivent au-dessus.
import { useState } from 'preact/hooks';
import { fmtMoney, fmtSigned } from '../sim/economy';
import type { DayBalance } from '../sim/accounts';
import { niceStep, useWidth } from './Charts';
import { airy } from './Page';

export const GAIN = '#2f9e62';
export const COST = '#e0632f';
const CASH = '#1f2430';
const DEBT = '#e5484d';

const PAD = { l: 58, r: 12 };
const BARS_H = 156;
const CASH_H = 128;
const DAYS_H = 22;

/** Une somme courte, pour une graduation. */
const short = (cents: number) => {
  const v = Math.abs(cents) / 100;
  const [n, unit] = v >= 1e6 ? [v / 1e6, ' M€'] : v >= 1e4 ? [v / 1e3, ' k€'] : [v, ' €'];
  return `${cents < 0 ? '−' : ''}${n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}${unit}`;
};
const ticksOf = (lo: number, hi: number, parts = 1) => {
  const step = Math.max(100, niceStep((hi - lo) * parts));
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1; v += step) out.push(v);
  return out;
};

export function MoneyChart({ slices, today }: { slices: DayBalance[]; today: number }) {
  const [box, W] = useWidth(640);
  const [picked, setPicked] = useState<number | null>(null);
  const n = slices.length;
  const at = picked === null ? n - 1 : Math.min(picked, n - 1);
  const day = slices[at];
  const slot = (W - PAD.l - PAD.r) / n;
  const x = (i: number) => PAD.l + slot * (i + 0.5);
  const bw = Math.max(3, Math.min(26, slot * 0.62));

  // étage du haut : une seule échelle, de part et d'autre de zéro
  const up = Math.max(100, ...slices.map((d) => d.income));
  const down = Math.max(100, ...slices.map((d) => d.expense));
  const k = (BARS_H - 16) / (up + down);
  const zero = 8 + up * k;
  // une barre part de zéro, seul son bout est arrondi
  const bar = (i: number, v: number, way: 1 | -1) => {
    const h = v * k;
    if (h < 0.5) return '';
    const r = Math.min(4, h, bw / 2);
    const [l, e] = [x(i) - bw / 2, zero + way * h];
    return `M${l},${zero}V${e - way * r}Q${l},${e} ${l + r},${e}H${l + bw - r}Q${l + bw},${e} ${l + bw},${e - way * r}V${zero}Z`;
  };

  // étage du bas : la caisse, et la dette quand il y en a une
  const owes = slices.some((d) => d.debt > 0);
  const lows = slices.flatMap((d) => (owes ? [d.cash, d.debt] : [d.cash]));
  const lo = Math.min(0, ...lows);
  const hi = Math.max(100, ...lows);
  const y = (v: number) => 10 + (1 - (v - lo) / (hi - lo)) * (CASH_H - 18);
  const line = (f: (d: DayBalance) => number) => slices.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(f(d)).toFixed(1)}`).join('');

  const pick = (e: PointerEvent) => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect();
    setPicked(Math.max(0, Math.min(n - 1, Math.floor((((e.clientX - r.left) / r.width) * W - PAD.l) / slot))));
  };
  const touch = {
    onPointerMove: pick,
    onPointerDown: pick,
    // (au doigt, le jour touché reste affiché)
    onPointerLeave: (e: PointerEvent) => e.pointerType === 'mouse' && setPicked(null),
  };
  const every = Math.max(1, Math.ceil(46 / slot));
  const mark = (h: number) => <rect x={PAD.l + slot * at} y={0} width={slot} height={h} rx={Math.min(8, slot / 2)} class="mc-day" />;
  const net = day.income - day.expense;

  return (
    <div class="mc">
      <div class="mc-read" aria-live="off">
        <b>{day.day === today ? 'Aujourd’hui' : `Jour ${day.day}`}</b>
        <span>
          Gagné <em class="pos">{fmtMoney(day.income)}</em>
        </span>
        <span>
          Dépensé <em class="neg">{fmtMoney(day.expense)}</em>
        </span>
        <span>
          Résultat <em class={net < 0 ? 'neg' : 'pos'}>{airy(fmtSigned(net))}</em>
        </span>
        <span>
          En caisse <em>{fmtMoney(day.cash)}</em>
        </span>
        {owes && (
          <span>
            Dette <em>{fmtMoney(day.debt)}</em>
          </span>
        )}
      </div>

      <div class="mc-name">
        <b>Gagné et dépensé</b>
        <span>
          <i style={{ background: GAIN }} /> Gagné
        </span>
        <span>
          <i style={{ background: COST }} /> Dépensé
        </span>
      </div>
      <svg
        ref={box}
        viewBox={`0 0 ${W} ${BARS_H}`}
        style={{ height: `${BARS_H}px` }}
        tabIndex={0}
        role="img"
        aria-label="Argent gagné et dépensé, jour par jour. Flèches gauche et droite pour changer de jour."
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          setPicked(Math.max(0, Math.min(n - 1, at + (e.key === 'ArrowLeft' ? -1 : 1))));
        }}
        {...touch}
      >
        {mark(BARS_H)}
        {ticksOf(-down, up, 1).map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={zero - v * k} y2={zero - v * k} class={v === 0 ? 'mc-zero' : 'mc-grid'} />
            <text x={PAD.l - 8} y={zero - v * k + 4} text-anchor="end">
              {short(Math.abs(v))}
            </text>
          </g>
        ))}
        {slices.map((d, i) => (
          <g key={d.day}>
            <path d={bar(i, d.income, -1)} fill={GAIN} />
            <path d={bar(i, d.expense, 1)} fill={COST} />
          </g>
        ))}
      </svg>

      <div class="mc-name">
        <b>Argent en caisse</b>
        {owes && (
          <>
            <span>
              <i class="line" style={{ background: CASH }} /> En caisse
            </span>
            <span>
              <i class="dash" /> Dette
            </span>
          </>
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${CASH_H + DAYS_H}`} style={{ height: `${CASH_H + DAYS_H}px` }} role="img" aria-label="Argent en caisse à la fin de chaque jour" {...touch}>
        {mark(CASH_H)}
        {ticksOf(lo, hi).map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} class={v === 0 ? 'mc-zero' : 'mc-grid'} />
            <text x={PAD.l - 8} y={y(v) + 4} text-anchor="end">
              {short(v)}
            </text>
          </g>
        ))}
        {n > 1 && <path d={`${line((d) => d.cash)}L${x(n - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill={CASH} opacity="0.07" />}
        {owes && <path d={line((d) => d.debt)} fill="none" stroke={DEBT} stroke-width="2" stroke-dasharray="5 4" stroke-linejoin="round" />}
        <path d={line((d) => d.cash)} fill="none" stroke={CASH} stroke-width="2.2" stroke-linejoin="round" />
        {owes && <circle cx={x(at)} cy={y(day.debt)} r="4" fill={DEBT} stroke="#fff" stroke-width="2" />}
        <circle cx={x(at)} cy={y(day.cash)} r="5" fill={CASH} stroke="#fff" stroke-width="2" />
        {slices.map((d, i) =>
          (n - 1 - i) % every === 0 ? (
            <text key={d.day} x={x(i)} y={CASH_H + 16} text-anchor="middle">
              J{d.day}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}
