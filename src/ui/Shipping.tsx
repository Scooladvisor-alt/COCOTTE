// La commande qui part : les œufs se rangent un à un dans leur boîte, le couvercle se ferme, la
// camionnette l'emporte et l'argent tombe. On voit que le stock était là et que tout est réglé.
import { useEffect, useState } from 'preact/hooks';
import { EGG_TYPES } from '../config/balance';
import type { Shipment } from '../game';
import { fmtMoney } from '../sim/economy';
import type { EggType } from '../sim/types';
import { EggDot, Icon } from './common';

const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
const PER_ROW = 10;
/** Remplissage de la boîte : début et durée (ms). Le reste de la scène est réglé dans styles.css (.ship). */
const FILL_FROM = 260;
const FILL_MS = 1250;

/** Compteur d'œufs rangés, de 0 à n, au rythme où la boîte se remplit. */
function useFilled(n: number, born: number) {
  const at = () => Math.max(0, Math.min(1, (performance.now() - born - FILL_FROM) / FILL_MS));
  const [k, setK] = useState(at);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const v = at();
      setK(v);
      if (v < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [born]);
  return Math.round(n * k);
}

/** La boîte de carton : trois rangées d'alvéoles, chacune masque le bas des œufs qu'elle porte. */
function Tray({ type, n, delay }: { type: EggType; n: number; delay: number }) {
  const rows = Math.max(1, Math.ceil(n / PER_ROW));
  const c = hex(EGG_TYPES[type].color);
  const top = 30 - rows * 5;
  return (
    <svg class="ship-tray" viewBox="0 0 132 72" aria-hidden="true">
      <path d={`M6 ${top + 8}h120l4 44a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6z`} fill="#a98f63" />
      {Array.from({ length: rows }, (_, r) => {
        const y = top + 12 + r * 12;
        const count = r === rows - 1 ? n - r * PER_ROW : PER_ROW;
        return (
          <g key={r}>
            {Array.from({ length: count }, (_, i) => (
              <g key={i} class="ship-egg" style={{ animationDelay: `${delay + ((r * PER_ROW + i) / n) * (FILL_MS - 180)}ms` }}>
                <ellipse cx={14 + i * 11.6} cy={y} rx="4.9" ry="6.5" fill={c} stroke="rgba(70, 48, 20, 0.28)" stroke-width="0.7" />
                <ellipse cx={12.6 + i * 11.6} cy={y - 2.2} rx="1.3" ry="2" fill="#fff" opacity="0.6" />
              </g>
            ))}
            <path d={`M5 ${y + 3}${'q5.8 5.6 11.6 0'.repeat(PER_ROW)}h6V${y + 15}H5z`} transform="translate(2.4 0)" fill={r === rows - 1 ? '#cbb389' : '#bda477'} />
          </g>
        );
      })}
      <path d={`M3.4 ${top + 14 + rows * 12}h125.2L130 60a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6z`} fill="#cbb389" />
      <g class="ship-lid">
        <path d={`M8 ${top - 2}h116a5 5 0 0 1 5 5l1 ${56 - top}H2l1-${56 - top}a5 5 0 0 1 5-5z`} fill="#d8c49c" stroke="#b79c6c" stroke-width="0.8" />
        <rect x="38" y="22" width="56" height="30" rx="4" fill="#fffaf0" />
        <path d="M66 27c4 0 7 6 7 10.6a7 7 0 0 1-14 0C59 33 62 27 66 27z" fill={c} stroke="rgba(70, 48, 20, 0.35)" stroke-width="0.8" />
      </g>
    </svg>
  );
}

/** La camionnette de la ferme, aux couleurs du magasin, vue de côté. */
function Van() {
  return (
    <svg class="ship-van" viewBox="0 0 128 72" aria-hidden="true">
      <path d="M4 14a6 6 0 0 1 6-6h72v48H4z" fill="#f6f1e4" />
      <path d="M82 18h20a8 8 0 0 1 6.8 3.8L119 38a10 10 0 0 1 5 8.6V52a4 4 0 0 1-4 4H82z" fill="#2f5d46" />
      <path d="M4 40h78v16H8a4 4 0 0 1-4-4z" fill="#2f5d46" />
      <path d="M89 24h12a4 4 0 0 1 3.4 1.9L112 38H89z" fill="#cfe6f2" />
      <path d="M43 13c5 0 8.6 7 8.6 12.4a8.6 8.6 0 0 1-17.2 0C34.4 20 38 13 43 13z" fill="#e2b04a" />
      <rect x="120" y="44" width="5" height="6" rx="1.5" fill="#ffd977" />
      <rect x="0" y="50" width="6" height="5" rx="1.5" fill="#c0573f" />
      {[26, 100].map((x) => (
        <g key={x} class="ship-wheel" style={{ transformOrigin: `${x}px 57px` }}>
          <circle cx={x} cy="57" r="10.5" fill="#2b2b31" />
          <circle cx={x} cy="57" r="5" fill="#d8dcdf" />
          <path d={`M${x - 4.5} 57h9M${x} 52.5v9`} stroke="#8e939b" stroke-width="1.6" />
        </g>
      ))}
    </svg>
  );
}

export function OrderShipping({ sh }: { sh: Shipment }) {
  const n = useFilled(sh.qty, sh.born);
  // reprise en cours de route (onglet quitté puis rouvert) : les animations reprennent là où elles en sont
  const late = -Math.round(performance.now() - sh.born);
  const [start] = useState(late);
  return (
    <div class="order ship" style={{ '--t0': `${start}ms` }} role="status">
      <div class="o-main">
        <b>{sh.client}</b>
        <span>
          <EggDot type={sh.type} /> <em class="ship-n">{n}</em> / {sh.qty} {EGG_TYPES[sh.type].short.toLowerCase()}
        </span>
        <small class="ship-steps">
          <i>Les œufs sont en stock</i>
          <i>En route chez le client</i>
          <i>
            <Icon name="check" size={13} /> Commande livrée
          </i>
        </small>
      </div>
      <div class="ship-stage">
        <div class="ship-box">
          <Tray type={sh.type} n={Math.min(30, sh.qty)} delay={start + FILL_FROM} />
        </div>
        <Van />
      </div>
      <b class="ship-pay">+{fmtMoney(sh.amount)}</b>
    </div>
  );
}

/** Où en est le stock d'une commande : dix œufs qui se colorent à mesure qu'il se remplit. */
export function StockEggs({ type, have, qty }: { type: EggType; have: number; qty: number }) {
  const ready = have >= qty;
  const full = ready ? 10 : Math.min(9, Math.floor((have / Math.max(1, qty)) * 10));
  return (
    <small class={`stock-eggs ${ready ? 'ready' : ''}`}>
      <span aria-hidden="true">
        {Array.from({ length: 10 }, (_, i) => (
          <i key={i} class={i < full ? 'in' : ''} style={i < full ? { background: hex(EGG_TYPES[type].color) } : undefined} />
        ))}
      </span>
      {ready ? (
        <>
          <Icon name="check" size={13} /> Stock prêt
        </>
      ) : (
        `${have} / ${qty} en stock`
      )}
    </small>
  );
}
