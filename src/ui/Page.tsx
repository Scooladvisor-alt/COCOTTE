// La coquille commune à toutes les pages du menu (Vente, Poules, Équipe, Banque, Missions, Classement,
// Réglages) : une feuille blanche collée au tableau de bord, sur toute la hauteur de l'écran, sous le même
// ciel que lui. La boutique garde sa propre fenêtre.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { currentHour, isNightHour } from '../sim/core';
import { fmtMoney } from '../sim/economy';
import { season } from '../sim/seasons';
import type { GameState } from '../sim/types';
import { birdPortrait, lookOf, type BirdLook } from '../render/pageThumbs';
import { Icon, useGame } from './common';

/** Dans la police ronde des gros chiffres, l'espace fine des milliers se voit à peine : une espace normale la remplace. */
export const airy = (text: string) => text.replace(/\u202f/g, '\u00a0');
export const int = (v: number) => airy(Math.floor(v).toLocaleString('fr-FR'));
export const rate = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: v < 10 ? 1 : 0 });
/** Une somme, telle qu'elle s'écrit dans la police des gros chiffres. */
export const euros = (cents: number) => airy(fmtMoney(cents));

/** L'élément le plus fréquent d'une liste (la race du troupeau, la couleur des œufs). */
export function mostCommon<T extends string>(list: T[], fallback: T): T {
  const n = new Map<T, number>();
  for (const x of list) n.set(x, (n.get(x) ?? 0) + 1);
  let best = fallback;
  for (const [k, v] of n) if (v > (n.get(best) ?? 0)) best = k;
  return best;
}
/** La race la plus nombreuse de la ferme : c'est elle qu'on voit sur la bannière. */
export const mainBreed = (s: GameState) => mostCommon(s.hens.filter((h) => !h.young && !h.rooster).map((h) => h.breed), 'rousse');

/** Un nombre qui défile jusqu'à sa nouvelle valeur (l'argent qui rentre se voit rentrer). */
export function useRoll(value: number) {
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

/** Le ciel et le pré du moment : la couleur de la saison, et la nuit. */
export const skyOf = (s: GameState) => `sky ${season(s).id} ${isNightHour(currentHour(s)) ? 'night' : ''}`;
/** Les deux collines au pied d'un en-tête. */
export const Land = () => (
  <svg class="fp-land" viewBox="0 0 900 84" preserveAspectRatio="none" aria-hidden="true">
    <path class="far" d="M0 12C70 4 150 26 270 27s210-19 340-15 190 20 290 6v66H0Z" />
    <path class="near" d="M0 36c80-5 170 14 300 13s220-13 340-9 180 11 260 0v44H0Z" />
  </svg>
);

/** Les photos déjà montrées : elles reviennent aussitôt, sans clignoter, quand on repasse sur une page. */
const shown = new Map<string, string>();
/** Photo d'un modèle 3D du jeu, prise juste après l'affichage pour ne pas retarder l'écran. */
export function Pic({ of, id }: { of: () => string; id: string }) {
  const [, draw] = useState(0);
  const src = shown.get(id);
  useEffect(() => {
    if (shown.has(id)) return;
    const t = setTimeout(() => {
      shown.set(id, of());
      draw((n) => n + 1);
    }, 60);
    return () => clearTimeout(t);
  }, [id]);
  return src ? <img src={src} alt="" draggable={false} /> : <span class="fp-nopic" />;
}

/** La photo d'une volaille, devant sa fiche ou sa commande. */
export const BirdPic = ({ h }: { h: BirdLook }) => <Pic id={lookOf(h)} of={() => birdPortrait(h)} />;

export interface PageTab {
  id: string;
  label: string;
  /** L'image 3D de l'onglet. */
  pic: () => string;
  locked?: boolean;
  /** Ce qui réclame l'attention (pastille rouge), ou un simple nombre (pastille bleue). */
  badge?: number;
  count?: number;
}

interface PageProps {
  id: string;
  title: string;
  /** Une ligne utile sous le titre : où en est la ferme sur ce sujet. */
  sub?: ComponentChildren;
  /** Ce qui se dresse sur la colline de l'en-tête. */
  art?: { id: string; of: () => string };
  tabs?: PageTab[];
  tab?: string;
  onTab?: (id: string) => void;
  children: ComponentChildren;
}

export function Page({ id, title, sub, art, tabs, tab, onTab, children }: PageProps) {
  const game = useGame();
  const s = game.state;
  const money = useRoll(s.money);
  const nav = useRef<HTMLElement>(null);
  // (sur téléphone, la barre d'onglets défile : celui qu'on regarde reste à l'écran)
  useEffect(() => {
    const bar = nav.current;
    const on = bar?.querySelector<HTMLElement>('.on');
    if (bar && on) bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
  }, [tab]);
  return (
    <section class={`page page-${id} ${tabs ? 'tabbed' : ''}`} aria-label={title}>
      <header class={`fp-head pg-head ${skyOf(s)}`}>
        <Land />
        <div class="pg-title">
          <h2>{title}</h2>
          {sub && <p>{sub}</p>}
        </div>
        {art && (
          <div class="pg-art" aria-hidden="true">
            <Pic id={art.id} of={art.of} />
          </div>
        )}
        <span class={`pg-money ${s.money < 0 ? 'neg' : ''}`} title="Trésorerie">
          {euros(money)}
        </span>
        <button class="pg-close" aria-label="Fermer" title="Fermer (Échap)" onClick={() => game.openPanel(null)}>
          <Icon name="close" size={18} />
        </button>
        {tabs && (
          <nav class="pg-tabs" ref={nav}>
            {tabs.map((t) => (
              <button key={t.id} class={`pg-tab ${tab === t.id ? 'on' : ''} ${t.locked ? 'locked' : ''}`} aria-current={tab === t.id ? 'page' : undefined} onClick={() => onTab?.(t.id)}>
                <span class="pg-tabpic">
                  <Pic id={`tab:${t.id}`} of={t.pic} />
                  {t.locked && (
                    <i class="pg-lock">
                      <Icon name="lock" size={11} />
                    </i>
                  )}
                </span>
                <span class="pg-tablab">{t.label}</span>
                {!!t.badge && <i class="badge">{t.badge}</i>}
                {!!t.count && <i class="badge calm">{t.count}</i>}
              </button>
            ))}
          </nav>
        )}
      </header>
      <div class="panel-body" key={tab}>
        {children}
      </div>
    </section>
  );
}

/** Un chiffre important : son image, ce que c'est, sa valeur. */
export function Fig({ pic, icon, label, value, sub, tone, title }: { pic?: { id: string; of: () => string }; icon?: string; label: string; value: ComponentChildren; sub?: ComponentChildren; tone?: string; title?: string }) {
  return (
    <div class={`pg-fig ${tone ?? ''}`} title={title}>
      {(pic || icon) && <span class={`pg-figpic of-${pic?.id.split(':')[0] ?? 'ic'}`}>{pic ? <Pic id={pic.id} of={pic.of} /> : <Icon name={icon!} size={21} />}</span>}
      <div>
        <span>{label}</span>
        <b>{value}</b>
        {sub && <small>{sub}</small>}
      </div>
    </div>
  );
}
export const Figs = ({ children }: { children: ComponentChildren }) => <div class="pg-figs">{children}</div>;

/** Un curseur bien large : la partie parcourue se remplit, la poignée se prend facilement. */
export function Slider({ value, min, max, step, onInput, label, disabled, mark }: { value: number; min: number; max: number; step: number; onInput: (v: number) => void; label: string; disabled?: boolean; mark?: number }) {
  const at = (v: number) => Math.max(0, Math.min(1, (v - min) / Math.max(1e-9, max - min)));
  return (
    <span class="pg-slider" style={{ '--fill': at(value).toFixed(4), ...(mark === undefined ? {} : { '--mark': at(mark).toFixed(4) }) }}>
      {mark !== undefined && <i class="pg-mark" />}
      <input type="range" min={min} max={max} step={step} value={value} disabled={disabled} aria-label={label} onInput={(e) => onInput(Number((e.target as HTMLInputElement).value))} />
    </span>
  );
}
