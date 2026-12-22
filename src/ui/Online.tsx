// Interface du registre en ligne : nom de ferme unique, classement, visites.
import { useEffect, useState } from 'preact/hooks';
import { deserialize, keepPrevious, loadPrevious, saveGame, swapPrevious } from '../save/save';
import { newFarm } from '../sim/starter';
import { NAME_RE, OnlineError, PIN_RE, SECRET_MIN, claimFarm, farmAvailable, farmStats, identity, lastPushOk, loadBoard, loginFarm, preferOnline, pushFarm, sendGreeting, setIdentity, type BoardRow, type BoardSort } from '../online/farms';
import { ROLES, ROLE_ORDER } from '../config/staff';
import { currentDay } from '../sim/core';
import { adultCount } from '../sim/queries';
import { farmLevel, fmtMoney, fmtSigned, levelDef, nextLevelDef, sumExpense, sumIncome, today } from '../sim/economy';
import { season } from '../sim/seasons';
import type { GameState } from '../sim/types';
import { Btn, Icon, Tabs, useGame } from './common';

/** « farm » : créer sa ferme, ou s'y reconnecter si le nom est le sien ; « restore » : se reconnecter seulement. */
export type FormMode = 'farm' | 'restore';

export interface FormDone {
  name: string;
  /** true : nom libre, la ferme vient d'être créée ; false : connexion à une ferme existante. */
  created: boolean;
  /** Sauvegarde en ligne de la ferme retrouvée (absente si elle n'a jamais été envoyée). */
  state?: GameState;
}

/** Message clair pour chaque refus du serveur. */
function loginError(msg: string, restore: boolean) {
  if (msg === 'unknown') return 'Aucune ferme à ce nom. Vérifiez l’orthographe.';
  if (msg === 'denied') return restore ? 'Code incorrect.' : 'Ce nom de ferme existe déjà et ce code ne correspond pas. Si c’est votre ferme, vérifiez le code ; sinon, choisissez un autre nom.';
  if (msg === 'locked') return 'Trop d’essais de code : cette ferme est bloquée quelques minutes. Réessayez plus tard.';
  return '';
}

/**
 * Formulaire nom de ferme + code à 4 chiffres. Nom libre : la ferme est créée, et personne d'autre ne
 * pourra le prendre. Nom déjà pris : c'est une connexion, et seul le bon code ouvre la ferme (un
 * mauvais code bloque). « Retrouver » ne fait que la connexion (pas de création sur une faute de frappe).
 */
export function OnlineForm({ mode, initialName = '', submitLabel, onDone, onCancel, onOffline, cancelLabel = 'Retour' }: { mode: FormMode; initialName?: string; submitLabel?: string; onDone: (r: FormDone) => void; onCancel?: () => void; onOffline?: (name: string) => void; cancelLabel?: string }) {
  const [name, setName] = useState(initialName);
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [offline, setOffline] = useState(false);
  const restore = mode === 'restore';
  const cleanName = () => name.trim().replace(/\s+/g, ' ');

  const login = async (n: string, created = false) => {
    const r = await loginFarm(n, secret);
    const state = r.save ? deserialize(r.save) : null;
    // le nom tapé peut différer par les majuscules : on garde l'orthographe de la ferme
    const exact = state && state.farmName.toLowerCase() === n.toLowerCase() ? state.farmName : r.name;
    setIdentity({ name: exact, secret });
    onDone({ name: exact, created, state: state ?? undefined });
  };

  const submit = async (e: Event) => {
    e.preventDefault();
    const n = cleanName();
    setError('');
    setOffline(false);
    if (!NAME_RE.test(n)) return setError('Le nom de la ferme doit faire 3 à 24 caractères (lettres, chiffres, espaces, - . _ ’).');
    if (restore ? secret.length < SECRET_MIN : !secret) return setError('Entrez le code de la ferme (4 chiffres).');
    setBusy(true);
    try {
      if (restore) return await login(n);
      if (await farmAvailable(n)) {
        // nouvelle ferme : le code est de 4 chiffres
        if (!PIN_RE.test(secret)) return setError('Le code doit faire exactement 4 chiffres.');
        const r = await claimFarm(n, secret);
        if (r === 'ok') {
          setIdentity({ name: n, secret });
          return onDone({ name: n, created: true });
        }
        if (r !== 'taken') return setError('Nom ou code refusé : vérifiez les caractères utilisés.');
      }
      // le nom existe : c'est peut-être le sien, le code le dira
      await login(n);
    } catch (err) {
      const msg = err instanceof OnlineError ? err.message : '';
      const known = loginError(msg, restore);
      if (known) setError(known);
      else {
        setOffline(true);
        setError(onOffline ? 'Pas de connexion au serveur : la ferme ne peut pas être inscrite pour l’instant. Réessayez, ou commencez à jouer : l’inscription vous sera redemandée au prochain lancement.' : 'Pas de connexion au serveur : impossible de continuer pour l’instant. Vérifiez votre réseau et réessayez.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form class="ofarm" onSubmit={submit}>
      <label>
        <span>Nom de votre ferme</span>
        <input type="text" value={name} maxLength={24} autoFocus={!initialName} placeholder="Ferme des Coquelicots" autocomplete="off" autocapitalize="words" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
      </label>
      <label>
        <span>{restore ? 'Code de la ferme' : 'Code à 4 chiffres'}</span>
        <input
          class="ofarm-pin"
          type="password"
          inputMode="numeric"
          pattern={restore ? undefined : '[0-9]*'}
          value={secret}
          maxLength={restore ? 64 : 4}
          autoFocus={!!initialName}
          placeholder="••••"
          autocomplete="off"
          onInput={(e) => setSecret((e.target as HTMLInputElement).value.replace(restore ? /\s/g : /\D/g, ''))}
        />
      </label>
      {!restore && <small class="ofarm-hint">Le nom et le code sont vos accès à la ferme, sur tous vos appareils : notez-les. Vous avez déjà une ferme ? Entrez son nom et son code, elle se recharge.</small>}
      {error && <p class="ofarm-err">{error}</p>}
      <div class="ofarm-actions">
        <Btn kind="primary" disabled={busy} type="submit">
          {busy ? 'Un instant…' : submitLabel ?? (restore ? 'Retrouver ma ferme' : 'Valider')}
        </Btn>
        {offline && onOffline && (
          <Btn kind="soft" onClick={() => onOffline(cleanName())}>
            Jouer hors ligne
          </Btn>
        )}
        {onCancel && (
          <Btn kind="ghost" onClick={onCancel}>
            {cancelLabel}
          </Btn>
        )}
      </div>
    </form>
  );
}

/**
 * Après connexion à une ferme existante : faut-il reprendre sa sauvegarde en ligne plutôt que la ferme
 * de cet appareil ? Oui si c'est une autre ferme (on demandait celle-là) ; si c'est la même, seulement
 * si la version en ligne est plus récente et au moins aussi avancée. La ferme écartée de l'appareil est
 * mise de côté (Réglages › Sauvegarde), jamais effacée.
 */
export function takeOnline(r: FormDone, local: GameState | null): r is FormDone & { state: GameState } {
  if (!r.state) return false;
  if (!local) return true;
  if (local.farmName.toLowerCase() !== r.name.toLowerCase()) return true;
  return preferOnline(r.state, local);
}

/** Réglages : la sauvegarde en ligne de la ferme. */
export function OnlineSettings() {
  const game = useGame();
  const id = identity();
  const [msg, setMsg] = useState('');
  const [prev, setPrev] = useState(() => (game.persist ? loadPrevious() : null));
  const [swapAsk, setSwapAsk] = useState(false);
  const [switching, setSwitching] = useState(false);
  const last = lastPushOk();

  /**
   * Avant d'ouvrir une autre ferme, celle-ci part en ligne : on la retrouvera avec son nom et son code.
   * Sans envoi réussi (ou tout récent), pas de changement : elle ne doit jamais être perdue.
   */
  const openSwitch = async () => {
    setMsg('Sauvegarde en ligne de cette ferme…');
    game.save();
    const r = await pushFarm(game.state, true);
    const ok = lastPushOk();
    if (r !== 'ok' && !(ok && Date.now() - ok < 120_000)) {
      return setMsg(
        r === 'denied'
          ? 'Code refusé par le serveur : cette ferme ne peut pas être sauvegardée en ligne, impossible d’en ouvrir une autre.'
          : 'Pas de connexion pour l’instant : impossible d’ouvrir une autre ferme. Réessayez dans un moment.',
      );
    }
    setMsg('');
    setSwitching(true);
  };
  /** Connexion réussie (le nom en ligne est déjà celui de l'autre ferme) : elle s'ouvre à la place de celle-ci. */
  const onSwitch = (r: FormDone) => {
    setSwitching(false);
    if (id && r.name.toLowerCase() === id.name.toLowerCase()) return setMsg('C’est déjà la ferme ouverte.');
    const next = r.state ?? newFarm();
    next.farmName = r.name;
    // enregistrée tout de suite sur l'appareil : elle correspond au nom désormais en mémoire
    saveGame(next);
    void game.switchFarm(next).then((done) => {
      if (done) return;
      // changement impossible (visite, transition) : on garde la ferme ouverte et son nom
      if (id) setIdentity(id);
      game.save();
      setMsg('Impossible d’ouvrir l’autre ferme pour l’instant. Réessayez dans un moment.');
    });
  };
  const ago = last ? Math.round((Date.now() - last) / 60000) : -1;
  return (
    <>
      <h5>Sauvegarde</h5>
      <p class="hint">
        {id ? (
          <>
            Ferme inscrite sous le nom <b>{id.name}</b>.{' '}
          </>
        ) : null}
        {id
          ? 'Elle se sauvegarde toute seule, dans ce navigateur et en ligne. Sur un autre appareil, entrez son nom et son code : elle se recharge. Sans le code, impossible de la récupérer : notez-le bien.'
          : 'Elle se sauvegarde toute seule dans ce navigateur. Inscrivez-la avec un nom unique et un code à 4 chiffres pour la retrouver sur un autre appareil et entrer au classement.'}
      </p>
      {!id && game.persist && (
        <OnlineForm
          mode="farm"
          submitLabel="Inscrire ma ferme"
          initialName={NAME_RE.test(game.state.farmName) ? game.state.farmName : ''}
          onDone={(r) => {
            game.save();
            if (takeOnline(r, game.state)) {
              keepPrevious();
              r.state.farmName = r.name;
              game.replaceState(r.state);
              saveGame(r.state);
              setPrev(loadPrevious());
              setMsg('Ferme en ligne reprise ✓ La ferme de cet appareil est mise de côté ci-dessous.');
            } else {
              game.state.farmName = r.name;
              game.save();
              void pushFarm(game.state, true);
              setMsg(r.created ? 'Ferme inscrite en ligne ✓' : 'Ferme reliée à son nom en ligne ✓');
            }
            game.changed();
          }}
        />
      )}
      <div class="actions">
        <Btn
          kind="soft"
          onClick={async () => {
            if (!game.persist) return setMsg('Partie de démonstration : rien n’est sauvegardé.');
            setMsg('Sauvegarde…');
            game.save();
            const r = await pushFarm(game.state, true);
            setMsg(r === 'ok' ? 'Ferme sauvegardée en ligne ✓' : r === 'denied' ? 'Code secret refusé par le serveur.' : r === 'skipped' ? 'Sauvegardée sur cet appareil ; l’envoi en ligne repart dans un instant.' : 'Pas de connexion : sauvegardée sur cet appareil, l’envoi en ligne attendra.');
          }}
        >
          Sauvegarder maintenant
        </Btn>
        <small class="muted">{msg || (ago < 0 ? 'Prochain envoi en ligne dans un instant.' : ago < 1 ? 'Dernier envoi en ligne : à l’instant.' : `Dernier envoi en ligne : il y a ${ago} min.`)}</small>
      </div>
      {id && game.persist && !game.visiting && (
        <>
          <h5>Autre ferme</h5>
          {switching ? (
            <OnlineForm mode="restore" submitLabel="Ouvrir cette ferme" onDone={onSwitch} onCancel={() => setSwitching(false)} cancelLabel="Annuler" />
          ) : (
            <>
              <p class="hint">Ouvrez une autre de vos fermes avec son nom et son code. Celle-ci est d’abord sauvegardée en ligne : vous la retrouverez de la même façon.</p>
              <div class="actions">
                <Btn kind="soft" onClick={() => void openSwitch()}>
                  Se connecter à une autre ferme
                </Btn>
              </div>
            </>
          )}
        </>
      )}
      {prev && (
        <div class="prev-farm">
          <p class="hint">
            Ferme mise de côté sur cet appareil : <b>{prev.farmName}</b>, niveau {farmLevel(prev)}, enregistrée le {new Date(prev.savedAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. Elle a été remplacée par une autre ferme (nouvelle partie, ou ferme reprise en ligne) ; vous pouvez la récupérer.
          </p>
          <div class="actions">
            <Btn
              kind={swapAsk ? 'danger' : 'soft'}
              onClick={() => {
                if (!swapAsk) return setSwapAsk(true);
                game.save();
                const back = swapPrevious(game.state);
                if (!back) return setMsg('Impossible de récupérer cette ferme.');
                const me = identity();
                if (me) back.farmName = me.name;
                game.replaceState(back);
                saveGame(back);
                if (me) void pushFarm(back, true);
                setPrev(loadPrevious());
                setSwapAsk(false);
                setMsg('Ferme récupérée ✓ La ferme d’avant est mise de côté à son tour.');
                game.changed();
              }}
            >
              {swapAsk ? 'Confirmer : échanger les deux fermes' : 'Récupérer cette ferme'}
            </Btn>
            {swapAsk && (
              <Btn kind="ghost" onClick={() => setSwapAsk(false)}>
                Annuler
              </Btn>
            )}
          </div>
        </div>
      )}
    </>
  );
}

// ------------------------------------------------------------ Classement ----
const SORTS: Array<{ id: BoardSort; label: string }> = [
  { id: 'level', label: 'Niveau' },
  { id: 'laying', label: 'Taux de ponte' },
  { id: 'wellbeing', label: 'Bien-être' },
];

const medal = (i: number) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : String(i + 1));

function metric(sort: BoardSort, r: BoardRow) {
  if (sort === 'laying') return `${Math.round(r.laying_rate * 100)} %`;
  if (sort === 'wellbeing') return `${Math.round(r.wellbeing)} %`;
  return `Niv. ${r.level}`;
}

export function RankingPanel() {
  const game = useGame();
  const [sort, setSort] = useState<BoardSort>('level');
  const [rows, setRows] = useState<BoardRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState('');
  const me = identity()?.name.toLowerCase();
  const here = game.visiting?.name.toLowerCase();

  const load = () => {
    setRows(null);
    setFailed(false);
    loadBoard(sort, 50)
      .then(setRows)
      .catch(() => setFailed(true));
  };
  useEffect(load, [sort]);

  const visit = async (name: string) => {
    setBusy(name);
    const ok = await game.visitFarm(name);
    setBusy('');
    if (ok) game.openPanel(null);
  };

  return (
    <div class="panel-body ranking">
      <Tabs tabs={SORTS} active={sort} onChange={(id) => setSort(id as BoardSort)} />
      <p class="hint">
        {sort === 'level' ? 'Les meilleurs éleveurs, par niveau.' : sort === 'laying' ? 'Taux de ponte moyen des pondeuses (fermes d’au moins 10 volailles).' : 'Bien-être moyen du troupeau (fermes d’au moins 10 volailles).'} Cliquez sur « Visiter » pour vous promener dans une ferme.
      </p>
      {failed && (
        <div class="empty">
          <p>Impossible de charger le classement : vérifiez votre connexion.</p>
          <Btn kind="soft" onClick={load}>
            Réessayer
          </Btn>
        </div>
      )}
      {!failed && !rows && <p class="empty">Chargement…</p>}
      {rows && rows.length === 0 && <p class="empty">Personne au classement pour l’instant : soyez le premier !</p>}
      {rows && rows.length > 0 && (
        <ol class="rank-list">
          {rows.map((r, i) => {
            const mine = r.name.toLowerCase() === me;
            const there = r.name.toLowerCase() === here;
            // sa propre ferme : les chiffres du moment, ceux du tableau de bord (le serveur peut avoir une minute de retard)
            const live = mine && !game.visiting;
            const birds = live ? adultCount(game.state) : r.hens;
            return (
              <li key={r.name} class={`${mine ? 'mine' : ''} ${there ? 'there' : ''}`}>
                <span class="rk">{medal(i)}</span>
                <div class="rk-name">
                  <b>{r.name}</b>
                  <small>
                    {birds.toLocaleString('fr-FR')} volaille{birds > 1 ? 's' : ''} adulte{birds > 1 ? 's' : ''} · jour {live ? currentDay(game.state) : r.game_day}
                    {mine ? ' · vous' : ''}
                  </small>
                </div>
                <span class="rk-val">{metric(sort, r)}</span>
                {mine && !game.visiting ? (
                  <span class="rk-act muted">Ma ferme</span>
                ) : there ? (
                  <span class="rk-act muted">Vous êtes ici</span>
                ) : (
                  <Btn kind="soft" small disabled={!!busy} onClick={() => visit(r.name)}>
                    {busy === r.name ? '…' : 'Visiter'}
                  </Btn>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Visite ----
/** Nuages en bordure et au centre : [haut %, largeur vw, côté, retard ms, échelle]. */
const CLOUDS: Array<[number, number, 'l' | 'r', number, number]> = [
  [-6, 70, 'l', 0, 1],
  [12, 60, 'r', 80, 0.9],
  [28, 75, 'l', 160, 1.1],
  [44, 65, 'r', 40, 1],
  [58, 80, 'l', 120, 1.05],
  [72, 62, 'r', 200, 0.95],
  [86, 70, 'l', 60, 1],
  [34, 55, 'r', 260, 0.8],
  [62, 50, 'r', 300, 0.85],
];

/** Transition entre deux fermes : des nuages traversent l'écran, la nouvelle ferme apparaît derrière. */
export function CloudVeil() {
  const game = useGame();
  return (
    <div class={`cloud-veil ${game.cloud}`} aria-hidden="true">
      <i class="cv-haze" />
      {CLOUDS.map(([top, w, side, delay, sc], i) => (
        <b key={i} class={`cloud ${side}`} style={{ top: `${top}%`, width: `${w}vw`, height: `${w * 0.42}vw`, '--d': `${delay}ms`, '--s': sc } as never} />
      ))}
    </div>
  );
}

/** Bouton du visiteur : passer le coucou à la ferme qu'on regarde. */
function CoucouButton({ name }: { name: string }) {
  const game = useGame();
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle');
  const send = async () => {
    setState('busy');
    try {
      const r = await sendGreeting(name);
      if (r === 'ok' || r === 'wait') {
        setState('sent');
        game.toast(r === 'ok' ? `Coucou passé à ${name} : la ferme le verra à son retour !` : `Vous avez déjà passé le coucou à ${name} il y a peu.`, r === 'ok' ? 'good' : 'info');
        return;
      }
      setState('idle');
      game.toast(r === 'denied' ? 'Votre code secret n’est plus reconnu : impossible de passer le coucou.' : 'Cette ferme ne peut pas recevoir de coucou.', 'warn');
    } catch (e) {
      setState('idle');
      const offline = e instanceof OnlineError && e.message === 'network';
      game.toast(offline ? 'Impossible de joindre le serveur. Vérifiez votre connexion.' : 'Le coucou n’est pas encore disponible sur le serveur.', 'warn');
    }
  };
  return (
    <Btn kind={state === 'sent' ? 'ghost' : 'soft'} small disabled={state !== 'idle'} onClick={() => void send()} title="La ferme verra votre coucou à son retour">
      {state === 'sent' ? '✓ Coucou passé' : state === 'busy' ? 'Envoi…' : 'Passer le coucou'}
    </Btn>
  );
}

/** Bandeau du mode visiteur : où l'on est, le coucou et le retour vers sa ferme. */
export function VisitBar() {
  const game = useGame();
  const v = game.visiting;
  if (!v) return null;
  const mine = identity()?.name.toLowerCase() === v.name.toLowerCase();
  return (
    <div class="visit-bar card">
      <span class="visit-tag">Mode visiteur</span>
      <div class="visit-txt">
        <b>{v.name}</b>
        <small>Vous regardez, rien ne se touche</small>
      </div>
      {!mine && <CoucouButton key={v.name} name={v.name} />}
      <Btn kind="primary" small onClick={() => void game.leaveVisit()}>
        Retour à ma ferme
      </Btn>
    </div>
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('fr-FR')} ${n > 1 ? many : one}`;

/** Petit widget du visiteur, en haut à gauche : la journée et la force de la ferme visitée. */
export function VisitStats() {
  const game = useGame();
  const s = game.state;
  // replié par défaut sur téléphone, pour laisser voir la ferme
  const [open, setOpen] = useState(() => typeof window === 'undefined' || (window.innerWidth > 820 && window.innerHeight > 540));
  const lv = levelDef(s);
  const next = nextLevelDef(s);
  const xpRatio = next ? (s.xp - lv.xp) / Math.max(1, next.xp - lv.xp) : 1;
  const d = today(s);
  const inc = sumIncome(d);
  const exp = sumExpense(d);
  const st = farmStats(s);
  const adults = s.hens.filter((h) => !h.young);
  const layers = adults.filter((h) => !h.rooster).length;
  const males = adults.length - layers;
  const young = s.hens.length - adults.length;
  const staff = ROLE_ORDER.map((r) => ({ n: s.workers.filter((w) => w.role === r).length, title: ROLES[r].title })).filter((x) => x.n > 0);
  const rare = [
    { n: s.hens.filter((h) => h.legendary).length, one: 'légendaire', many: 'légendaires' },
    { n: s.hens.filter((h) => h.golden).length, one: 'poule d’or', many: 'poules d’or' },
    { n: s.hens.filter((h) => h.black).length, one: 'volaille noire', many: 'volailles noires' },
  ].filter((x) => x.n > 0);
  return (
    <aside class={`visit-stats card ${open ? '' : 'closed'}`}>
      <button class="vs-head" onClick={() => setOpen(!open)} title={open ? 'Réduire' : 'Voir les statistiques de la ferme'}>
        <span class="vs-level">{lv.level}</span>
        <span class="vs-title">
          <b>{lv.title}</b>
          <small>
            Jour {currentDay(s).toLocaleString('fr-FR')} · {season(s).name} · ★ {Math.round(s.reputation)}
          </small>
        </span>
        <Icon name={open ? 'chevronUp' : 'chevronDown'} size={15} />
      </button>
      <div class="vs-xp">
        <i style={{ width: `${Math.round(Math.min(1, xpRatio) * 100)}%` }} />
      </div>
      {open && (
        <div class="vs-body">
          <div class="vs-money">
            <span>Trésorerie</span>
            <b class={s.money < 0 ? 'neg' : ''}>{fmtMoney(s.money)}</b>
          </div>
          <h6>Aujourd’hui</h6>
          <div class="vs-grid">
            <div>
              <span>Recettes</span>
              <b class="pos">{fmtMoney(inc)}</b>
            </div>
            <div>
              <span>Dépenses</span>
              <b>{fmtMoney(exp)}</b>
            </div>
            <div>
              <span>Bilan</span>
              <b class={inc - exp < 0 ? 'neg' : 'pos'}>{fmtSigned(inc - exp)}</b>
            </div>
            <div>
              <span>Œufs pondus</span>
              <b>{(d.eggs ?? 0).toLocaleString('fr-FR')}</b>
            </div>
          </div>
          <h6>Sa force</h6>
          <div class="vs-grid">
            <div>
              <span>Volailles adultes</span>
              <b>{adults.length.toLocaleString('fr-FR')}</b>
            </div>
            <div>
              <span>Employés</span>
              <b>{s.workers.length}</b>
            </div>
            <div>
              <span>Taux de ponte</span>
              <b>{Math.round(st.laying * 100)} %</b>
            </div>
            <div>
              <span>Bien-être</span>
              <b>{Math.round(st.wellbeing)} %</b>
            </div>
            <div>
              <span>Bâtiments</span>
              <b>{s.buildings.length}</b>
            </div>
            <div>
              <span>Parcelles</span>
              <b>{s.parcels.length}</b>
            </div>
          </div>
          <p class="vs-line">
            {plural(layers, 'pondeuse')} · {plural(males, 'mâle')}
            {young > 0 && ` · ${plural(young, 'jeune')}`}
          </p>
          {staff.length > 0 && <p class="vs-line">{staff.map((x) => `${x.n} ${x.title.toLowerCase()}`).join(' · ')}</p>}
          {rare.length > 0 && <p class="vs-line vs-rare">{rare.map((x) => (x.n > 1 ? `${x.n} ${x.many}` : `1 ${x.one}`)).join(' · ')}</p>}
          <h6>Depuis le début</h6>
          <div class="vs-grid">
            <div>
              <span>Œufs vendus</span>
              <b>{s.stats.eggsSold.toLocaleString('fr-FR')}</b>
            </div>
            <div>
              <span>Chiffre d’affaires</span>
              <b>{fmtMoney(s.stats.totalIncome)}</b>
            </div>
            <div>
              <span>Clients servis</span>
              <b>{s.stats.customersServed.toLocaleString('fr-FR')}</b>
            </div>
            <div>
              <span>Poussins nés</span>
              <b>{s.stats.chicksHatched.toLocaleString('fr-FR')}</b>
            </div>
          </div>
        </div>
      )}
    </aside>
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
    <div class="greet-card card" role="status">
      <div class="greet-head">
        <b>{list.length > 1 ? 'Des voisins sont passés !' : 'Un voisin est passé !'}</b>
        <button class="greet-x" onClick={close} aria-label="Fermer">
          <Icon name="close" size={15} />
        </button>
      </div>
      <ul>
        {shown.map((g) => (
          <li key={g.name}>
            <span class="greet-name">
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
      </ul>
      {more > 0 && <small>et {plural(more, 'autre ferme', 'autres fermes')}</small>}
      <Btn kind="primary" small block onClick={close}>
        Merci !
      </Btn>
    </div>
  );
}

/** Barre d'outils réduite du visiteur : classement, zoom, recentrage. */
export function VisitDock() {
  const game = useGame();
  return (
    <nav class="dock card visit-dock">
      <button class={game.panel === 'ranking' ? 'on' : ''} title="Classement" onClick={() => game.openPanel('ranking')}>
        <Icon name="trophy" size={20} />
        <span>Classement</span>
      </button>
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
