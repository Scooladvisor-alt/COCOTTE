// « Où installer votre ferme ? » : après le nom et le blason, on arrive au-dessus de la Terre. Le joueur
// clique où il veut, cherche une ville, ou demande un endroit près de chez lui. En France, la vue plonge
// jusqu'aux vraies photos aériennes et entoure les vrais champs dégagés ; ailleurs, elle descend sur la
// Terre dessinée du jeu. « Installer ma ferme ici », et la ferme en 3D apparaît sous nos yeux.
import { useEffect, useRef, useState } from 'preact/hooks';
import { sound } from '../audio/sound';
import { SPOTS, type Spot } from '../config/places';
import { knownFarmMap } from '../online/farms';
import { communeAt, farmPlace, fieldAt, fieldText, fieldsNear, knownTowns, nearestTown, ofPlace, roughPosition, searchTowns, townOf, type Field, type Geo, type Town } from '../online/lands';
import { PLANET, kmBetween } from '../render/space';
import { AerialMap, zoomFor } from './AerialMap';
import { Btn, Icon, useGame } from './common';
import { FarmLogo } from './FarmLogo';
import { FarmMap } from './FarmMap';
import './places.css';

/** Hauteur de vue (en cases) : la France dans l'écran, le passage aux photos, et un endroit ailleurs dans le monde. */
const FRANCE = { lat: 46.6, lon: 2.4, view: 6400 };
const HANDOVER = 2300;
const ABROAD = 1900;
/** Un clic sur la Terre près d'une frontière ou d'une grande ville : jusqu'où chercher un champ (km). */
const REACH = 42;

type Stage = 'earth' | 'looking' | 'field' | 'abroad' | 'leaving';

/** Hauteur de vue sous laquelle le nom d'un lieu s'affiche sur la Terre. */
const seenBelow = (s: Spot) => (s.region ? (s.lat > 40 ? 13_500 : 46_000) : s.rank === 1 ? 1e9 : s.rank === 2 ? 34_000 : s.country === 'France' ? 4400 : 9500);
/** Les noms les plus importants d'abord : les autres s'effacent quand la place manque. */
const LABELS = [...SPOTS].sort((a, b) => Number(b.rank === 1) - Number(a.rank === 1) || Number(!!b.region) - Number(!!a.region) || a.rank - b.rank);

export function PlacePicker() {
  const game = useGame();
  const [open, setOpen] = useState(false);
  // (l'écran reste le temps que la photo s'efface devant la ferme)
  const on = !!game.choosing;
  useEffect(() => {
    if (on) setOpen(true);
  }, [on]);
  return on || open ? <Chooser onGone={() => setOpen(false)} /> : null;
}

function Chooser({ onGone }: { onGone: () => void }) {
  const game = useGame();
  const R = game.renderer;
  const [stage, setStage] = useState<Stage>('earth');
  const [photo, setPhoto] = useState(false);
  const [note, setNote] = useState('');
  const [asked, setAsked] = useState('');
  const [fields, setFields] = useState<Field[]>([]);
  const [pick, setPick] = useState<Field | null>(null);
  const [name, setName] = useState<{ name: string; area: string } | null>(null);
  const [far, setFar] = useState('');
  const [found, setFound] = useState(false);
  /** Trouvé par « Près de chez moi » : on rappelle ce que les autres en verront. */
  const [mine, setMine] = useState(false);
  const why = useRef(game.choosing?.why ?? 'move');
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const map = useRef<AerialMap | null>(null);
  /** L'endroit retenu (sur la photo ou sur la Terre dessinée). */
  const spot = useRef<Geo | null>(null);
  /** Une nouvelle demande annule la précédente. */
  const turn = useRef(0);
  const net = useRef<AbortController | null>(null);
  const seen = useRef(new Set<string>());

  const begin = () => {
    net.current?.abort();
    net.current = new AbortController();
    return { id: ++turn.current, signal: net.current.signal };
  };
  const stale = (id: number) => id !== turn.current;
  /** Ce que cachent la recherche (en haut) et la fiche de l'endroit (en bas), une fois le champ trouvé. */
  const hidden = () => {
    const short = window.innerHeight <= 540;
    return { top: short ? 76 : 176, bottom: short ? 92 : window.innerWidth < 560 ? 290 : 205 };
  };
  /** De combien remonter le champ à l'écran, pour qu'il soit au milieu de ce qu'on voit (l'étiquette dépasse au-dessus). */
  const lift = () => (hidden().bottom - hidden().top) / 2 - 22;

  // ---------------------------------------------------------------- Images ----
  const paint = (dt: number) => {
    const m = map.current;
    if (photoOn.current) {
      m?.frame(dt);
      // (une fois la photo bien là, inutile de dessiner encore la Terre derrière elle)
      photoFor.current += dt;
    } else photoFor.current = 0;
    if (game.chooser) game.chooser.covered = photoFor.current > 0.8;
    const p = pin.current;
    const at = spot.current;
    if (p) {
      const q = !at ? null : photoOn.current ? { ...m!.project(at), seen: true } : R.geoToScreen(at.lat, at.lon);
      p.classList.toggle('on', !!q?.seen);
      if (q) p.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px)`;
    }
    if (!photoOn.current) placeLabels();
  };
  const photoOn = useRef(false);
  const photoFor = useRef(0);

  const widths = useRef<number[]>([]);
  const placeLabels = () => {
    const box = labels.current;
    if (!box) return;
    const kids = box.children as HTMLCollectionOf<HTMLElement>;
    if (!widths.current.length) widths.current = [...kids].map((k) => k.offsetWidth);
    const view = R.viewSize;
    const [W, H] = [window.innerWidth, window.innerHeight];
    const taken: Array<[number, number, number, number]> = [];
    LABELS.forEach((s, i) => {
      const el = kids[i];
      let show = view < seenBelow(s) && !spot.current;
      if (show) {
        const p = R.geoToScreen(s.lat, s.lon);
        show = !!p?.seen && p.x > 0 && p.x < W && p.y > 0 && p.y < H;
        if (p && show) {
          const w = widths.current[i] / 2 + 5;
          show = !taken.some(([x, y, hw, hh]) => Math.abs(x - p.x) < hw + w && Math.abs(y - p.y) < hh + 13);
          if (show) {
            taken.push([p.x, p.y, w, 13]);
            el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`;
          }
        }
      }
      el.classList.toggle('on', show);
    });
  };

  useEffect(() => {
    const m = (map.current = new AerialMap(canvas.current!));
    const size = () => m.resize();
    window.addEventListener('resize', size);
    // l'arrivée : la Terre entière, puis elle tourne et s'approche de la France
    R.settle(FRANCE.lat, FRANCE.lon);
    void R.travel(18, -32, 1e9, 0.01).then(() => window.setTimeout(() => !turn.current && void R.travel(FRANCE.lat, FRANCE.lon, FRANCE.view, 3.4), 700));
    return () => {
      window.removeEventListener('resize', size);
      net.current?.abort();
      m.dispose();
      R.onDeep = null;
    };
  }, []);

  // (ces fonctions lisent l'état du moment : elles sont rebranchées à chaque affichage)
  useEffect(() => {
    if (stage === 'leaving') return;
    game.chooser = {
      frame: paint,
      click: (x, y) => {
        const at = R.geoAt(x, y);
        if (at) void choose(at);
      },
      covered: game.chooser?.covered ?? false,
    };
    R.onDeep = (x, y) => {
      const at = R.geoAt(x, y);
      if (at && stage !== 'looking') void choose(at);
    };
    const m = map.current!;
    m.onPick = (at) => {
      const f = fieldAt(fields, at);
      if (f) take(f);
      else void choose(at, undefined, true);
    };
    m.onLeave = () => backToEarth();
  });

  useEffect(() => {
    map.current?.setFields(fields, pick?.id ?? '');
  }, [fields, pick]);

  // ------------------------------------------------------------- Le choix ----
  /** Le joueur montre un endroit : on y va, et on y cherche un champ. */
  const choose = async (at: Geo, town?: Town, near = false, mine = false) => {
    const { id, signal } = begin();
    sound.play('click');
    setNote('');
    setAsked(town ? (town.region ?? `près ${ofPlace(town.name)}`) : '');
    setFar('');
    setName(null);
    setStage('looking');
    setFound(false);
    setMine(mine);
    if (!near) {
      spot.current = null;
      setPick(null);
      setFields([]);
      setPhoto((photoOn.current = false));
    }
    try {
      let goal = at;
      let commune = town?.abroad ? null : await communeAt(at, signal).catch(() => undefined);
      if (stale(id)) return;
      if (!commune && !town) {
        // (les côtes de la Terre dessinée ne sont pas au kilomètre près : un clic au bord de l'eau vise la terre)
        const land = dryLand(at);
        if (!land) return stop(near ? 'Pas de champ par ici : cliquez ailleurs sur la photo.' : 'C’est l’océan, les poules n’y seraient pas à l’aise. Cliquez sur la terre ferme.', near);
        goal = land;
        if (commune === null && goal !== at) commune = await communeAt(goal, signal).catch(() => undefined);
        if (stale(id)) return;
      }
      if (!commune) return await abroad(goal, id, town);
      if (!near) void R.travel(goal.lat, goal.lon, HANDOVER);
      const list = await fieldsNear(goal, REACH, signal).catch(() => null);
      if (stale(id)) return;
      if (list === null) return await abroad(goal, id, town, commune);
      if (!list.length) return stop(`Pas de champ dégagé autour de ${town?.name ?? commune.name}. Essayez un peu plus loin.`, near);
      seen.current = new Set();
      const label = town?.name ?? commune.name;
      const km = kmBetween(goal, list[0]);
      setFar(km > 3 && !town?.region ? `à ${Math.round(km)} km ${ofPlace(label)}` : '');
      await dive(list, goal, id, near);
    } catch {
      if (!stale(id)) stop('La recherche n’a pas abouti. Réessayez, ou choisissez un autre endroit.', near);
    }
  };

  /** Rien à cet endroit : on le dit, et le joueur choisit ailleurs. */
  const stop = (text: string, near: boolean) => {
    setNote(text);
    sound.play('error');
    setStage(near && spot.current ? 'field' : 'earth');
  };

  /** De la Terre dessinée aux photos aériennes, jusqu'au champ. */
  const dive = async (list: Field[], from: Geo, id: number, near: boolean) => {
    const m = map.current!;
    const best = list[0];
    if (!near) {
      m.resize();
      m.jumpTo(from, zoomFor(from.lat, ((HANDOVER / PLANET.R) * 6_371_000) / window.innerHeight));
      m.prepare(best, zoomOf(best), lift(), true);
      setFound(true);
      // les photos ont le temps d'arriver pendant que la vue se rapproche
      const since = performance.now();
      while (!stale(id) && (R.viewSize > HANDOVER * 1.06 || !m.ready) && performance.now() - since < 6500) await new Promise((r) => setTimeout(r, 60));
      if (stale(id)) return;
      if (m.broken || !m.ready) return await abroad(best, id, undefined, (await communeAt(best).catch(() => null)) ?? undefined);
    }
    setFields(list);
    m.live = false;
    setPhoto((photoOn.current = true));
    spot.current = best;
    setPick(best);
    void nameOf(best, id);
    if (near) m.prepare(best, zoomOf(best), lift(), false);
    else await new Promise((r) => setTimeout(r, 350));
    await m.flyTo(best, zoomOf(best), lift(), near ? 1.1 : 3.4);
    if (stale(id)) return;
    seen.current.add(best.id);
    m.live = true;
    sound.play('pop');
    setStage('field');
  };

  /** Le champ entier tient au milieu de l'écran, avec le paysage autour. */
  const zoomOf = (f: Field) => {
    const span = Math.max(420, Math.sqrt(f.hectares * 10_000) * 1.25);
    const room = Math.min(window.innerWidth * 0.8, Math.max(190, window.innerHeight - hidden().top - hidden().bottom));
    return Math.max(13.4, Math.min(16.6, zoomFor(f.lat, span / (room * 0.92))));
  };

  const nameOf = async (at: Geo, id: number) => {
    const c = await communeAt(at).catch(() => null);
    if (!stale(id)) setName(c ?? nearestTown(at));
  };

  /** Hors de France (ou sans réseau) : la Terre dessinée du jeu, sur une plaine dégagée. */
  const abroad = async (at: Geo, id: number, town?: Town, known?: { name: string; area: string }) => {
    // (une ville : la plaine d'à côté, pas la place de la mairie)
    const home = plain(at, town && !town.region ? 0.18 : 0) ?? at;
    if (Math.abs(home.lat) > 70) return stop('Trop froid par ici pour des poules : choisissez un endroit plus doux.', false);
    setPhoto((photoOn.current = false));
    R.settle(home.lat, home.lon);
    spot.current = home;
    const near = nearestTown(home);
    setName(known ?? (town && !town.region && kmBetween(town, home) < 60 ? { name: `Près ${ofPlace(town.name)}`, area: town.detail } : near));
    await R.travel(home.lat, home.lon, ABROAD);
    if (stale(id)) return;
    sound.play('pop');
    setStage('abroad');
  };

  /** La terre ferme la plus proche d'un clic au bord de l'eau. */
  const dryLand = (at: Geo) => around(at, 1.4, (g) => g.land > 0.55);
  /** Une plaine : loin de l'eau, sans montagne ni désert. */
  const plain = (at: Geo, from: number) => around(at, 3, (g, p) => g.land > 0.9 && g.hill < 0.34 && g.dry < 0.5 && [[0.5, 0], [-0.5, 0], [0, 0.6], [0, -0.6]].every(([a, o]) => (R.landAt(p.lat + a, p.lon + o)?.land ?? 1) > 0.5), from);
  const around = (at: Geo, reach: number, ok: (g: { land: number; hill: number; dry: number }, p: Geo) => boolean, from = 0): Geo | null => {
    for (let r = from; r <= reach; r += 0.12)
      for (let i = 0, n = r ? Math.ceil(r * 40) : 1; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const p = r ? { lat: at.lat + Math.sin(a) * r, lon: at.lon + (Math.cos(a) * r) / Math.max(0.3, Math.cos((at.lat * Math.PI) / 180)) } : at;
        const g = R.landAt(p.lat, p.lon);
        if (g && ok(g, p)) return p;
      }
    return null;
  };

  /** Un champ entouré sur la photo. */
  const take = (f: Field) => {
    const { id } = begin();
    sound.play('click');
    setNote('');
    setFar('');
    setName(null);
    setPick(f);
    spot.current = f;
    seen.current.add(f.id);
    void nameOf(f, id);
    const m = map.current!;
    m.prepare(f, zoomOf(f), lift(), false);
    void m.flyTo(f, zoomOf(f), lift(), 1.1);
    setStage('field');
  };
  const another = () => {
    const apart = (f: Field) => !seen.current.has(f.id) && (!pick || kmBetween(f, pick) > 0.35);
    let next = fields.find(apart);
    if (!next) {
      seen.current = new Set(pick ? [pick.id] : []);
      next = fields.find(apart) ?? fields.find((f) => f.id !== pick?.id);
    }
    if (next) take(next);
  };

  const backToEarth = () => {
    begin();
    const at = spot.current ?? FRANCE;
    spot.current = null;
    map.current!.live = false;
    setPhoto((photoOn.current = false));
    setPick(null);
    setFields([]);
    setNote('');
    setStage('earth');
    void R.travel(at.lat, at.lon, FRANCE.view, 1.6);
  };

  const nearMe = async () => {
    setNote('');
    try {
      const at = await roughPosition();
      await choose(at, undefined, false, true);
    } catch (e) {
      setNote((e as Error).message === 'refus' ? 'Votre navigateur n’a pas donné votre position. Cherchez plutôt votre ville ci-dessus.' : 'Position introuvable. Cherchez plutôt votre ville ci-dessus.');
    }
  };

  const settle = () => {
    const at = spot.current;
    if (!at || !name) return;
    begin();
    setStage('leaving');
    game.placeFarm(farmPlace(at, name.name, name.area));
    sound.play('level');
    window.setTimeout(onGone, photo ? 1000 : 300);
  };
  const later = () => {
    begin();
    setStage('leaving');
    game.placeFarm(null);
    window.setTimeout(onGone, 300);
  };

  const chosen = stage === 'field' || stage === 'abroad';
  return (
    <div class={`places ${stage} ${photo ? 'photo' : ''}`}>
      {/* (les fermes des autres joueurs, sous la photo) */}
      <FarmMap quiet />
      <canvas ref={canvas} class="pl-photo" />
      <div ref={labels} class={`pl-labels ${stage === 'earth' ? '' : 'off'}`}>
        {LABELS.map((s) => (
          <button key={`${s.name}${s.country}`} type="button" tabIndex={-1} class={s.region ? 'region' : ''} onClick={() => void choose(s, townOf(s))}>
            {s.name}
          </button>
        ))}
      </div>
      <div ref={pin} class="farm-pin pl-pin">
        <span>
          <FarmLogo id={game.state.logo} size={44} />
          <b>{game.state.farmName}</b>
        </span>
      </div>

      <header class="pl-top">
        <h2>Où installer votre ferme ?</h2>
        <Search onPick={(t) => void choose(t, t)} onNearMe={() => void nearMe()} />
      </header>

      <div ref={card} class="pl-card" role="status">
        {stage === 'earth' && (
          <>
            <p class={note ? 'pl-note' : ''}>
              {note || (why.current === 'back' ? 'Votre ferme a maintenant sa place sur la Terre : cliquez où vous la voulez. Le reste ne change pas.' : 'Cliquez sur la Terre, là où vous voulez votre ferme.')}
              {!note && knownFarmMap().length > 0 && (
                <small class="pl-others">
                  <i /> Les fermes des autres joueurs
                </small>
              )}
            </p>
            {/* (une ferme qu'on retrouve sans endroit : on le choisit avant de reprendre la partie) */}
            {why.current !== 'back' && (
              <Btn kind="ghost" onClick={later}>
                {why.current === 'new' ? 'Choisir plus tard' : 'Annuler'}
              </Btn>
            )}
          </>
        )}
        {stage === 'looking' && (
          <p class="pl-wait">
            <i />
            {found ? 'Champ trouvé, on descend !' : asked ? `On cherche un champ dégagé ${asked}…` : 'On cherche un champ dégagé…'}
          </p>
        )}
        {(chosen || stage === 'leaving') && (
          <>
            <div class="pl-text">
              <div class="pl-found">
                <b>{name?.name ?? '…'}</b>
                <small>{name?.area}</small>
              </div>
              <p>
                {pick && photo ? fieldText(pick) : 'Une plaine dégagée, avec de la place tout autour'}
                {far ? `, ${far}` : ''}.
              </p>
              {mine && !note && <small class="pl-mine">Votre position est arrondie à quelques kilomètres. Les autres éleveurs verront le nom de la commune.</small>}
              {note && <p class="pl-note">{note}</p>}
            </div>
            <div class="pl-acts">
              <Btn kind="primary" disabled={!name || stage === 'leaving'} onClick={settle}>
                Installer ma ferme ici
              </Btn>
              {stage === 'field' && fields.length > 1 && (
                <Btn kind="soft" onClick={another}>
                  Un autre champ
                </Btn>
              )}
              <Btn kind="ghost" onClick={backToEarth}>
                Revoir la Terre
              </Btn>
            </div>
          </>
        )}
      </div>

      {photo && <small class="pl-credit">Photos aériennes et champs : IGN</small>}
    </div>
  );
}

/** La recherche : les lieux du jeu s'affichent tout de suite, les communes de France un instant après. */
function Search({ onPick, onNearMe }: { onPick: (t: Town) => void; onNearMe: () => void }) {
  const [text, setText] = useState('');
  const [list, setList] = useState<Town[]>([]);
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const [empty, setEmpty] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setEmpty(false);
    const known = knownTowns(text);
    setList(known);
    setAt(0);
    if (text.trim().length < 3) return;
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      searchTowns(text, ctl.signal)
        .then((l) => {
          setList(l);
          setEmpty(!l.length);
        })
        .catch(() => !ctl.signal.aborted && setEmpty(!known.length));
    }, 260);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [text]);
  const go = (t?: Town) => {
    if (!t) return;
    setOpen(false);
    setText('');
    input.current?.blur();
    onPick(t);
  };
  return (
    <form
      class="pl-search"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        go(list[at]);
      }}
    >
      <div class="pl-field">
        <Icon name="search" size={19} />
        <input
          ref={input}
          type="text"
          value={text}
          placeholder="Une ville, un village, une région…"
          aria-label="Chercher un lieu"
          autocomplete="off"
          spellcheck={false}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 160)}
          onInput={(e) => {
            setText((e.target as HTMLInputElement).value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              setAt((i) => (list.length ? (i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length : 0));
            } else if (e.key === 'Escape') input.current?.blur();
          }}
        />
        {open && (list.length > 0 || empty) && (
          <ul>
            {list.map((t, i) => (
              <li key={`${t.name}${t.detail}${t.lat}`}>
                <button type="button" class={i === at ? 'on' : ''} onPointerDown={(e) => e.preventDefault()} onClick={() => go(t)}>
                  <b>{t.name}</b>
                  <small>{t.detail}</small>
                </button>
              </li>
            ))}
            {empty && !list.length && <li class="none">Aucun lieu à ce nom. Vérifiez l’orthographe, ou cliquez sur la Terre.</li>}
          </ul>
        )}
      </div>
      <Btn kind="soft" onClick={onNearMe}>
        Près de chez moi
      </Btn>
    </form>
  );
}
