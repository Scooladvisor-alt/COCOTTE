// Les fermes sur la Terre, dès qu'on prend de la hauteur : la sienne porte son blason et son nom, celles des
// autres joueurs ne sont que de petits points, pour qu'on voie bien la Terre. En s'approchant, les points
// deviennent des blasons avec leur nom. Un clic sur un point : quelle ferme c'est, et le bouton pour la visiter.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { crestOf } from '../config/crests';
import { identity, knownFarmMap, refreshFarmMap, type MapFarm } from '../online/farms';
import { farmLevel } from '../sim/economy';
import { adultCount } from '../sim/queries';
import { Btn, useGame } from './common';
import { FarmLogo } from './FarmLogo';
import { groupFarms, type FarmGroup } from './farmGroups';
import './farmMap.css';

/** Hauteur de vue (en cases) sous laquelle les points deviennent des blasons avec leur nom : un pays dans l'écran. */
const CLOSE = 15000;
/** Et sous laquelle l'épingle de la ferme dit aussi sa commune : une région dans l'écran. */
const NEAR = 4200;
/** Rien ne se cache sous l'épingle de la ferme où l'on est : ses voisines s'écartent d'autant (en points). */
const ROOM = 12;
/** Écart sous lequel deux points n'en font qu'un (en points). */
const APART = 22;

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
const birds = (n: number) => `${n.toLocaleString('fr-FR')} volaille${n > 1 ? 's' : ''}`;

/** Ce que le tableau de bord, la barre du haut et le menu laissent libre à l'écran. */
function freeArea() {
  const [W, H] = [window.innerWidth, window.innerHeight];
  const box = (sel: string) => document.querySelector(sel)?.getBoundingClientRect();
  const dash = box('.left-panel:not(.collapsed)');
  const dock = box('.dock');
  const side = !!dock && dock.height > dock.width;
  return {
    // (sur un téléphone debout, le tableau de bord ouvert couvre tout : on ne le compte pas)
    left: dash && dash.right < W * 0.6 ? dash.right : 0,
    right: side ? dock.left : W,
    top: Math.max(0, ...['.top-right', '.visit-bar', '.left-panel.collapsed'].map((s) => box(s)?.bottom ?? 0)),
    bottom: dock && !side ? dock.top : H,
  };
}

/** `quiet` : on choisit où poser sa ferme, les autres se montrent sans se laisser cliquer. */
export function FarmMap({ quiet = false }: { quiet?: boolean }) {
  const game = useGame();
  const R = game.renderer;
  const root = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [groups, setGroups] = useState<FarmGroup[]>([]);
  const [open, setOpen] = useState<FarmGroup | null>(null);
  const [busy, setBusy] = useState('');
  /** Ce qui est à l'écran, pour la mise en place à chaque image. */
  const now = useRef<{ groups: FarmGroup[]; open: FarmGroup | null; at: number; h: number; list: MapFarm[] | null }>({ groups: [], open: null, at: 0, h: 0, list: null });
  /** Tailles à l'écran, relevées à l'affichage : elles ne sont pas redemandées au navigateur à chaque image. */
  const sizes = useRef({ names: [] as number[], pinW: 26, pinH: 26, free: { left: 0, right: 0, top: 0, bottom: 0 } });

  const here = game.visiting?.name ?? (game.persist ? identity()?.name : undefined) ?? game.state.farmName;
  const state = game.state;
  const mine = game.mine;
  const myName = (game.persist ? identity()?.name : undefined) ?? mine.farmName;

  /**
   * Ce qu'on montre : les fermes des autres, sauf celle où l'on est (elle a son épingle). En visite, la
   * sienne passe en premier et garde toujours son propre point, même à côté d'une autre.
   */
  const gather = (view: number, height: number): FarmGroup[] => {
    const rest = groupFarms(knownFarmMap().filter((f) => !same(f.name, here) && !same(f.name, myName)), view, height, APART);
    if (!game.visiting || same(myName, here) || !mine.place) return rest;
    const { lat, lon } = mine.place;
    return [{ id: myName, lat, lon, farms: [{ name: myName, level: farmLevel(mine), hens: adultCount(mine), logo: mine.logo ?? null, lat, lon }] }, ...rest];
  };

  const show = (el: HTMLElement, p: { x: number; y: number; seen: boolean } | null, w: number, h: number) => {
    const on = !!p?.seen && p.x > -20 && p.x < w + 20 && p.y > -20 && p.y < h + 20;
    if (on) el.style.transform = `translate(${p!.x.toFixed(1)}px, ${p!.y.toFixed(1)}px)`;
    el.classList.toggle('on', on);
    return on;
  };

  const frame = (view: number) => {
    const box = root.current;
    if (!box) return;
    const t = now.current;
    box.classList.toggle('on', view > 0);
    if (!view) {
      if (t.open) setOpen(null);
      return;
    }
    refreshFarmMap();
    const [W, H] = [window.innerWidth, window.innerHeight];
    // (on ne refait les groupes que lorsque la hauteur a vraiment changé)
    if (t.list !== knownFarmMap() || t.h !== H || Math.abs(Math.log2(view / t.at)) > 0.22) {
      t.list = knownFarmMap();
      t.at = view;
      t.h = H;
      const next = gather(view, H);
      setGroups(next);
      // (une fiche ouverte suit son point ; s'il s'est séparé ou regroupé, elle se ferme)
      if (t.open) setOpen(next.find((g) => g.id === t.open!.id && g.farms.length === t.open!.farms.length) ?? null);
    }
    box.classList.toggle('close', view < CLOSE);
    box.classList.toggle('near', view < NEAR);
    const me = quiet ? null : R.farmToScreen();
    const pinned = !!pin.current && show(pin.current, me, W, H);
    // (l'épingle est au-dessus de l'endroit qu'elle montre, son nom à droite : voir farmMap.css)
    const { pinW, pinH, free } = sizes.current;
    const top = pinned ? me!.y - 5 - pinH : 0;
    /** Où se pose un point : à sa place, ou juste au-dessus ou au-dessous de l'épingle s'il était caché par elle. */
    const own = t.groups.find((g) => same(g.id, myName));
    const ownAt = own && R.geoToScreen(own.lat, own.lon);
    const spot = (g: FarmGroup) => {
      let p = R.geoToScreen(g.lat, g.lon);
      if (p && ownAt && g !== own) {
        const [dx, dy] = [p.x - ownAt.x, p.y - ownAt.y];
        const d = Math.hypot(dx, dy);
        if (d < APART) p = { ...p, x: ownAt.x + (d ? dx / d : 1) * APART, y: ownAt.y + (d ? dy / d : 0) * APART };
      }
      if (!p || !pinned || p.x < me!.x - 13 - ROOM || p.x > me!.x - 13 + pinW + ROOM || p.y < top - ROOM || p.y > me!.y - 3 + ROOM) return p;
      return { ...p, y: p.y < top + pinH / 2 ? top - ROOM : me!.y - 3 + ROOM };
    };
    const kids = dots.current!.children as HTMLCollectionOf<HTMLElement>;
    const n = Math.min(t.groups.length, kids.length);
    const at: Array<{ x: number; y: number; i: number }> = [];
    for (let i = 0; i < n; i++) {
      const p = spot(t.groups[i]);
      if (show(kids[i], p, W, H)) at.push({ x: p!.x, y: p!.y, i });
      else kids[i].classList.remove('named');
    }
    // les noms s'affichent tant qu'ils ne gênent personne, ceux des plus grandes fermes d'abord
    const taken: Array<[number, number, number]> = [];
    if (pinned) taken.push([me!.x - 16, me!.x - 10 + pinW, top + pinH / 2]);
    for (const p of at) {
      const right = p.x + 18 + (sizes.current.names[p.i] ?? 0);
      const named =
        !quiet &&
        view < CLOSE &&
        p.x > free.left &&
        !taken.some(([a, b, y]) => p.x - 12 < b && right > a && Math.abs(y - p.y) < 23) &&
        !at.some((q) => q !== p && q.x + 11 > p.x + 12 && q.x - 11 < right && Math.abs(q.y - p.y) < 19);
      if (named) taken.push([p.x - 12, right, p.y]);
      kids[p.i].classList.toggle('named', named);
    }
    if (t.open && card.current) {
      const p = spot(t.open);
      if (!p?.seen) return setOpen(null);
      // la fiche : au-dessus du point, sinon au-dessous, sinon à côté ; jamais sur les barres de l'écran
      const [w, h] = [card.current.offsetWidth, card.current.offsetHeight];
      const [x0, x1, y0, y1] = [free.left + 10, free.right - w - 10, free.top + 8, free.bottom - h - 10];
      let [x, y] = [p.x - w / 2, p.y - h - 18];
      if (y < y0) y = p.y + 18;
      if (y > y1) [x, y] = [p.x + 20 <= x1 ? p.x + 20 : p.x - w - 20, p.y - h / 2];
      card.current.style.transform = `translate(${Math.max(x0, Math.min(x1, x)).toFixed(1)}px, ${Math.max(y0, Math.min(y1, y)).toFixed(1)}px)`;
      card.current.classList.add('on');
    }
  };

  useLayoutEffect(() => {
    sizes.current.names = [...dots.current!.children].map((k) => (k.firstElementChild as HTMLElement).offsetWidth);
  }, [groups]);
  useLayoutEffect(() => {
    const b = pin.current?.firstElementChild as HTMLElement | undefined;
    Object.assign(sizes.current, { pinW: b?.offsetWidth ?? 26, pinH: b?.offsetHeight ?? 26, free: freeArea() });
  });
  useLayoutEffect(() => {
    now.current.groups = groups;
    now.current.open = open;
  });
  // (la fonction lit l'état du moment : elle est rebranchée à chaque affichage)
  useEffect(() => {
    R.onHigh = frame;
    return () => {
      if (R.onHigh === frame) R.onHigh = null;
    };
  });
  useEffect(() => {
    now.current.list = null;
    setOpen(null);
  }, [here]);
  // un clic à côté, ou Échap : la fiche se ferme
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (!(e.target as HTMLElement).closest?.('.fm-card, .fm-dot')) setOpen(null);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key);
    };
  }, [open]);

  const visit = async (f: MapFarm) => {
    if (same(f.name, myName)) return void game.leaveVisit();
    setBusy(f.name);
    await game.visitFarm(f.name);
    setBusy('');
  };

  return (
    <div
      ref={root}
      class={`farm-map ${quiet ? 'quiet' : ''}`}
      onWheel={(e) => {
        // (la molette continue de zoomer, même au-dessus d'un point)
        if ((e.target as HTMLElement).closest('.fm-card')) return;
        e.preventDefault();
        R.zoomBy(-e.deltaY * 0.0015, e.clientX, e.clientY);
      }}
    >
      <div ref={dots}>
        {groups.map((g) => {
          const [f] = g.farms;
          const n = g.farms.length;
          const own = same(f.name, myName);
          const name = n > 1 ? `${n} fermes` : own ? 'Ma ferme' : f.name;
          return (
            <button
              key={g.id}
              type="button"
              tabIndex={quiet ? -1 : 0}
              class={`fm-dot ${n > 1 ? 'many' : ''} ${own ? 'own' : ''} ${open?.id === g.id ? 'open' : ''}`}
              aria-label={n > 1 ? `${n} fermes ici` : `${f.name}, niveau ${f.level}`}
              onClick={() => setOpen(open?.id === g.id ? null : g)}
            >
              <b>{name}</b>
              <i>{n > 1 ? n : <FarmLogo id={crestOf(f.logo ?? undefined).id} size={17} />}</i>
            </button>
          );
        })}
      </div>
      {!quiet && (
        <div ref={pin} class="fm-pin">
          <button type="button" title={`${here}${state.place ? `, ${state.place.name}` : ''} : revenir à la ferme`} onClick={() => game.goHome()}>
            <i>
              <FarmLogo id={state.logo} size={21} />
            </i>
            <span>
              <b>{here}</b>
              {state.place && <small>{state.place.name}</small>}
            </span>
          </button>
        </div>
      )}
      {open && (
        <div ref={card} class="fm-card" role="dialog" aria-label={open.farms.length > 1 ? `${open.farms.length} fermes` : open.farms[0].name}>
          {open.farms.length > 1 && <h4>{open.farms.length} fermes par ici</h4>}
          <ul>
            {open.farms.map((f) => {
              const own = same(f.name, myName);
              return (
                <li key={f.name}>
                  <FarmLogo id={crestOf(f.logo ?? undefined).id} size={32} />
                  <span>
                    <b>{f.name}</b>
                    <small>
                      Niveau {f.level}, {birds(f.hens)}
                    </small>
                  </span>
                  <Btn kind={own ? 'primary' : 'soft'} small disabled={!!busy} onClick={() => void visit(f)}>
                    {own ? 'Rentrer' : busy === f.name ? '…' : 'Visiter'}
                  </Btn>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
