// Cocotte War : la page des défis (lancer, relever, s'entraîner, s'armer), le tableau de combat affiché
// par-dessus le champ de bataille, et l'écran du résultat.
import { useEffect, useState } from 'preact/hooks';
import { fmtMoney } from '../sim/economy';
import { RANKS, WAR_PRIZE, arsenalLevel, rankOf } from '../sim/warfare';
import { ARSENAL, ARSENAL_MAX, POWERS, WAR, WAR_BUILDINGS, arsenalPrice, isCoop, power, type Roster, type Side, type WarMode } from '../war/rules';
import { nextWave, strength } from '../war/sim';
import { CODE_RE, type Challenge } from '../war/session';
import { coinsThumb, cupThumb } from '../render/pageThumbs';
import { ARSENAL_ART, POWER_ART, clashThumb, defeatScene, gunnerThumb, victoryScene } from '../render/warThumbs';
import { Btn, useGame } from './common';
import { FarmLogo } from './FarmLogo';
import { Fig, Figs, Land, Page, Pic, euros, int, mainBreed } from './Page';

const TABS = [
  { id: 'fight', label: 'Combattre', pic: clashThumb },
  { id: 'arsenal', label: 'Arsenal', pic: ARSENAL_ART.armour },
  { id: 'record', label: 'Palmarès', pic: cupThumb },
];
const MODES: Array<{ id: WarMode; name: string; text: string }> = [
  { id: 'farm', name: 'Toute la ferme', text: 'Chacun vient avec toutes ses poules, toute son équipe et son arsenal.' },
  { id: 'even', name: 'À armes égales', text: 'Autant de poules et de salariés de chaque côté, sans arsenal. Idéal entre une petite et une grande ferme.' },
];
const s = (n: number, one: string, many = `${one}s`) => `${int(n)} ${n > 1 ? many : one}`;

/** Le lien à envoyer à un ami : il ouvre le jeu et relève le défi tout seul. */
function inviteLink(code: string) {
  const url = new URL(location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('guerre', code);
  return url.toString();
}

export function WarPanel() {
  const game = useGame();
  const tab = game.panelTab === 'arsenal' || game.panelTab === 'record' ? game.panelTab : 'fight';
  const r = rankOf(game.state.war.trophies);
  return (
    <Page
      id="war"
      title="Cocotte War"
      sub={`${r.name}, ${s(game.state.war.trophies, 'trophée')}`}
      art={{ id: 'war:clash', of: clashThumb }}
      tabs={TABS}
      tab={tab}
      onTab={(id) => {
        game.panelTab = id;
        game.changed();
      }}
    >
      {tab === 'fight' ? <Fight /> : tab === 'arsenal' ? <Arsenal /> : <Record />}
    </Page>
  );
}

function Fight() {
  const game = useGame();
  const w = game.war.session;
  const [mode, setMode] = useState<WarMode>('farm');
  const [typed, setTyped] = useState('');
  const army = w.army();
  const ready = typeof army !== 'string';
  const st = game.state.settings;
  return (
    <>
      {ready ? (
        <Figs>
          <Fig pic={{ id: 'war:crow', of: POWER_ART.crow }} label="Volailles" value={int(army.birds.length)} />
          <Fig pic={{ id: 'war:gunner', of: gunnerThumb }} label="Équipe" value={int(army.men.length)} />
          <Fig pic={{ id: 'war:walls', of: ARSENAL_ART.walls }} label="Poulaillers à défendre" value={int(army.buildings.filter((b) => isCoop(WAR_BUILDINGS[b[0]])).length)} />
          <Fig pic={{ id: 'war:clash', of: clashThumb }} label="Force de combat" value={int(power(army))} />
        </Figs>
      ) : (
        <p class="hint warn">{army}</p>
      )}

      {w.phase === 'waiting' && w.open ? (
        <Waiting id={w.open.id} hidden={w.open.hidden} />
      ) : w.phase === 'joining' || w.phase === 'training' ? (
        <div class="wr-wait">
          <b>{w.phase === 'training' ? 'On cherche une ferme de votre taille…' : `On rejoint ${w.joining?.name ?? 'votre adversaire'}…`}</b>
          <p>La bataille commence dans un instant.</p>
          {w.phase === 'joining' && (
            <Btn kind="ghost" onClick={() => w.cancel()}>
              Annuler
            </Btn>
          )}
        </div>
      ) : (
        <section class="wr-launch">
          <h5>Lancer une bataille</h5>
          <div class="wr-modes" role="radiogroup" aria-label="Règles de la bataille">
            {MODES.map((m) => (
              <button key={m.id} type="button" role="radio" aria-checked={mode === m.id} class={mode === m.id ? 'on' : ''} onClick={() => setMode(m.id)}>
                <b>{m.name}</b>
                <span>{m.text}</span>
              </button>
            ))}
          </div>
          <div class="wr-go">
            <Btn kind="primary" disabled={!ready} onClick={() => game.war.challenge(mode, false)}>
              Défier les joueurs en ligne
            </Btn>
            <Btn kind="soft" disabled={!ready} onClick={() => game.war.challenge(mode, true)}>
              Inviter un ami
            </Btn>
            <Btn kind="soft" disabled={!ready} onClick={() => game.war.train()}>
              S’entraîner contre l’ordinateur
            </Btn>
          </div>
        </section>
      )}

      {w.phase === 'idle' && (
        <section>
          <h5>Défis ouverts</h5>
          {w.list.length ? (
            <ul class="wr-list">
              {w.list.map((c) => (
                <Row key={c.id} c={c} disabled={!ready} />
              ))}
            </ul>
          ) : (
            <p class="hint">{w.live ? 'Personne n’attend d’adversaire en ce moment. Lancez votre défi : les joueurs connectés seront prévenus.' : 'Connexion au salon des défis…'}</p>
          )}
          <form
            class="wr-code"
            onSubmit={(e) => {
              e.preventDefault();
              w.accept(typed.trim().toUpperCase());
            }}
          >
            <label for="wr-code">Un ami vous a donné un code ?</label>
            <input id="wr-code" type="text" value={typed} maxLength={5} autocomplete="off" spellcheck={false} placeholder="ABC23" onInput={(e) => setTyped((e.target as HTMLInputElement).value.toUpperCase())} />
            <Btn kind="soft" type="submit" disabled={!ready || !CODE_RE.test(typed.trim())} onClick={() => undefined}>
              Rejoindre
            </Btn>
          </form>
        </section>
      )}

      <section>
        <h5>Comment ça se passe</h5>
        <p class="hint">
          Les deux fermes sont côte à côte, puis les grillages tombent. Vos poules et votre équipe se battent toutes seules, vous donnez les ordres : attaquer, défendre, ou tenir l’endroit que
          vous touchez. La ferme dont tous les poulaillers sont détruits a perdu.
        </p>
        <p class="hint">
          <b>Votre vraie ferme ne risque rien :</b> elle s’arrête pendant la bataille et vous la retrouvez intacte, avec toutes ses poules.
        </p>
        <label class="toggle">
          <input
            type="checkbox"
            checked={st.warCalls}
            onChange={(e) => {
              st.warCalls = (e.target as HTMLInputElement).checked;
              game.changed();
              game.save();
            }}
          />
          Me prévenir quand un joueur lance un défi
        </label>
      </section>
    </>
  );
}

function Row({ c, disabled }: { c: Challenge; disabled: boolean }) {
  const game = useGame();
  return (
    <li>
      <FarmLogo id={c.logo} size={46} />
      <div>
        <b>{c.name}</b>
        <small>
          {s(c.hens, 'volaille')}, {rankOf(c.trophies).name}. {c.mode === 'even' ? 'À armes égales' : 'Toute la ferme'}
        </small>
      </div>
      <Btn kind="primary" disabled={disabled} onClick={() => game.war.session.accept(c.id)}>
        Relever
      </Btn>
    </li>
  );
}

function Waiting({ id, hidden }: { id: string; hidden: boolean }) {
  const game = useGame();
  const [copied, setCopied] = useState(false);
  const copy = () =>
    void navigator.clipboard
      ?.writeText(inviteLink(id))
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  return (
    <div class="wr-wait">
      <b>{hidden ? 'Votre invitation est prête' : 'Votre défi est lancé'}</b>
      <p>
        {hidden ? 'Envoyez ce code ou le lien à votre ami.' : 'Les joueurs connectés le voient. Vous pouvez aussi donner ce code à un ami.'} Fermez la page et occupez-vous de la ferme si vous
        voulez : la bataille commencera dès que quelqu’un arrive.
      </p>
      <span class="wr-bigcode" aria-label={`Code ${id.split('').join(' ')}`}>
        {id}
      </span>
      <div class="wr-go">
        <Btn kind="primary" onClick={copy}>
          {copied ? 'Lien copié' : 'Copier le lien d’invitation'}
        </Btn>
        <Btn kind="ghost" onClick={() => game.war.session.cancel()}>
          Retirer le défi
        </Btn>
      </div>
    </div>
  );
}

function Arsenal() {
  const game = useGame();
  return (
    <>
      <p class="hint">Ces préparatifs servent dans toutes vos batailles « Toute la ferme ». Ils sont acquis pour de bon.</p>
      <ul class="wr-arms">
        {ARSENAL.map((a) => {
          const lvl = arsenalLevel(game.state, a.id);
          const max = lvl >= ARSENAL_MAX;
          const cost = arsenalPrice(lvl);
          const pct = (n: number) => `+${Math.round(n * a.per * 100)} %`;
          return (
            <li key={a.id}>
              <span class="wr-pic">
                <Pic id={`war:${a.id}`} of={ARSENAL_ART[a.id]} />
              </span>
              <div>
                <b>{a.name}</b>
                <small>{a.effect}</small>
                <span class="wr-steps" role="img" aria-label={`Niveau ${lvl} sur ${ARSENAL_MAX}`}>
                  {Array.from({ length: ARSENAL_MAX }, (_, i) => (
                    <i key={i} class={i < lvl ? 'on' : ''} />
                  ))}
                </span>
                <em>
                  {lvl ? `Niveau ${lvl} : ${pct(lvl)}` : 'Pas encore équipé'}
                  {max ? '' : `, puis ${pct(lvl + 1)}`}
                </em>
              </div>
              <Btn kind={max ? 'ghost' : 'primary'} disabled={max || game.state.money < cost} onClick={() => game.war.buy(a.id)}>
                {max ? 'Niveau maximum' : `Améliorer, ${euros(cost)}`}
              </Btn>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Record() {
  const game = useGame();
  const w = game.state.war;
  const r = rankOf(w.trophies);
  const prize = WAR_PRIZE.money + WAR_PRIZE.perRank * r.index;
  return (
    <>
      <Figs>
        <Fig pic={{ id: 'tab:record', of: cupThumb }} label="Trophées" value={int(w.trophies)} sub={r.next ? `${int(r.next.at - w.trophies)} avant ${r.next.name}` : 'Rang le plus haut'} />
        <Fig pic={{ id: 'war:crow', of: POWER_ART.crow }} label="Victoires" value={int(w.won)} sub={w.streak > 1 ? `${w.streak} d’affilée` : undefined} />
        <Fig pic={{ id: 'war:eggs', of: POWER_ART.eggs }} label="Défaites" value={int(w.lost)} />
      </Figs>
      <section>
        <h5>Les rangs</h5>
        <p class="hint">
          Une victoire contre un joueur rapporte {WAR_PRIZE.win} trophées, plus {fmtMoney(prize)} à votre rang ; une défaite en retire {WAR_PRIZE.lose}. Contre l’ordinateur : {WAR_PRIZE.botWin}{' '}
          trophées et {fmtMoney(prize * WAR_PRIZE.bot)}, sans rien perdre. Les {WAR_PRIZE.paidPerDay} premières victoires de la journée sont payées.
        </p>
        <ol class="wr-ranks">
          {RANKS.map((x, i) => (
            <li key={x.name} class={i === r.index ? 'now' : i < r.index ? 'past' : ''}>
              <b>{x.name}</b>
              <span>{s(x.at, 'trophée')}</span>
              <span>{fmtMoney(WAR_PRIZE.money + WAR_PRIZE.perRank * i)} par victoire</span>
            </li>
          ))}
        </ol>
      </section>
      <section>
        <h5>Vos dernières batailles</h5>
        {w.log.length ? (
          <ul class="wr-log">
            {w.log.map((l) => (
              <li key={l.at}>
                <b class={l.won ? 'won' : 'lost'}>{l.won ? 'Victoire' : 'Défaite'}</b>
                <span>
                  {l.foe}
                  {l.bot ? ', jouée par l’ordinateur' : ''}
                </span>
                <small>{new Date(l.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</small>
              </li>
            ))}
          </ul>
        ) : (
          <p class="hint">Aucune bataille pour l’instant. Un entraînement contre l’ordinateur est parfait pour commencer.</p>
        )}
      </section>
    </>
  );
}

/** La carte de Cocotte War, en tête des Réglages. */
export function WarCard() {
  const game = useGame();
  const n = game.war.session.list.length;
  return (
    <div class="wr-card">
      <span class="wr-pic">
        <Pic id="war:clash" of={clashThumb} />
      </span>
      <div>
        <b>Cocotte War</b>
        <span>{n ? `${s(n, 'joueur')} ${n > 1 ? 'attendent' : 'attend'} un adversaire en ce moment.` : 'Votre ferme contre celle d’un autre joueur. Les grillages tombent, une seule gagne.'}</span>
      </div>
      <Btn kind="primary" onClick={() => game.openPanel('war')}>
        Lancer une partie
      </Btn>
    </div>
  );
}

/** Un défi est lancé et l'on est retourné à sa ferme : on garde l'œil dessus. */
export function WarWaiting() {
  const game = useGame();
  const w = game.war.session;
  if (w.phase !== 'waiting' || game.panel) return null;
  return (
    <div class="wr-pill card">
      <b>Défi lancé, on attend un adversaire</b>
      <button onClick={() => game.openPanel('war')}>Voir</button>
      <button onClick={() => w.cancel()}>Retirer</button>
    </div>
  );
}

// -------------------------------------------------------------- Le combat ----
function Camp({ r, side, mine }: { r: Roster; side: Side; mine: boolean }) {
  const m = useGame().war.match!;
  const f = strength(m.war, side);
  return (
    <div class={`wb-camp ${mine ? 'mine' : 'foe'}`}>
      <FarmLogo id={r.logo} size={40} />
      <div>
        <b class="wb-name">{r.name}</b>
        <span class="wb-bar" role="img" aria-label={`Poulaillers : ${Math.round(f.walls * 100)} %`}>
          <i style={{ width: `${(f.walls * 100).toFixed(1)}%` }} />
        </span>
        <span class="wb-nums">
          <span>{s(f.coops, 'poulailler')}</span>
          <span>{int(f.field)} au combat</span>
          {f.men > 0 && <span class="wb-men">{s(f.men, 'salarié')}</span>}
        </span>
        <Wave side={side} />
      </div>
    </div>
  );
}

/** La prochaine sortie : une barre dorée qui se remplit, puis la porte du poulailler s'ouvre. */
function Wave({ side }: { side: Side }) {
  const m = useGame().war.match!;
  const w = nextWave(m.war, side);
  const n = m.over ? 0 : w.birds || w.ready;
  return (
    <span class={`wb-wave ${n ? '' : 'none'}`}>
      <span class="wb-wbar" aria-hidden="true">
        <i style={{ width: `${((w.birds ? w.k : 1) * 100).toFixed(1)}%` }} />
      </span>
      <em>
        {w.birds ? (
          <>
            {int(w.birds)} <span class="wide">{w.birds > 1 ? 'poules sortent' : 'poule sort'}</span> dans {w.secs} s
          </>
        ) : (
          <>
            {int(w.ready)} <span class="wide">{w.ready > 1 ? 'poules prêtes' : 'poule prête'}</span> à sortir
          </>
        )}
      </em>
    </span>
  );
}

export function WarHud() {
  const game = useGame();
  const c = game.war;
  const m = c.match;
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(t);
  }, [sure]);
  if (!m || !c.scene) return null;
  const w = m.war;
  const me = m.side;
  const foe: Side = me === 0 ? 1 : 0;
  const start = WAR.COUNTDOWN / WAR.HZ;
  const t = w.tick / WAR.HZ;
  const left = Math.max(0, (WAR.COUNTDOWN + WAR.FALL + WAR.END - w.tick) / WAR.HZ);
  const sudden = w.tick > WAR.COUNTDOWN + WAR.FALL + WAR.SUDDEN;
  const secs = Math.min(WAR.END / WAR.HZ, Math.ceil(left));
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const energy = w.camps[me].energy;
  const fighting = !m.over && !m.lost;
  const groups: Array<[0 | 1 | 2, string]> = [
    [0, 'Tout le monde'],
    [1, 'Les poules'],
    [2, 'L’équipe'],
  ];
  return (
    <div class="wb">
      <div class="wb-top">
        <Camp r={m.field.rosters[me]} side={me} mine />
        <div class={`wb-clock ${sudden ? 'sudden' : ''}`}>
          <b>{clock}</b>
          {sudden && fighting && <span>Mort subite</span>}
        </div>
        <Camp r={m.field.rosters[foe]} side={foe} mine={false} />
      </div>

      <div class="wb-side">
        {fighting && (
          <button class={`wb-quit ${sure ? 'sure' : ''}`} onClick={() => (sure ? void c.leave() : setSure(true))}>
            {sure ? 'Oui, abandonner' : 'Abandonner'}
          </button>
        )}
        {!c.scene.auto && fighting && (
          <button
            onClick={() => {
              c.scene!.auto = true;
              game.changed();
            }}
          >
            Suivre l’action
          </button>
        )}
      </div>

      {t < start && (
        <div class="wb-count" key={Math.ceil(start - t)}>
          <span>Les grillages tombent dans</span>
          <b>{Math.ceil(start - t)}</b>
        </div>
      )}
      {m.stalled > 1.5 && fighting && (
        <div class="wb-stall">
          <b>On attend l’adversaire</b>
          <span>Sa connexion est lente. Sans réponse, la victoire est pour vous.</span>
        </div>
      )}

      {fighting && (
        <div class="wb-dock">
          <div class="wb-orders">
            <div class="wb-groups" role="radiogroup" aria-label="À qui donner l’ordre">
              {groups.map(([id, label]) => (
                <button key={id} role="radio" aria-checked={c.group === id} class={c.group === id ? 'on' : ''} onClick={() => c.pick(id)}>
                  {label}
                </button>
              ))}
            </div>
            <div class="wb-acts">
              <button class={`atk ${c.stance === 'attack' ? 'on' : ''}`} onClick={() => c.attack()}>
                À l’attaque
              </button>
              <button class={`def ${c.stance === 'defend' ? 'on' : ''}`} onClick={() => c.defend()}>
                En défense
              </button>
            </div>
          </div>
          <div class="wb-powers">
            <div class="wb-slots">
              {POWERS.map((p, i) => {
                const st = c.state(i);
                return (
                  <button key={p.id} class={`${st.ready ? 'ready' : ''} ${c.aim === i ? 'aim' : ''}`} disabled={!st.ready} title={p.effect} onClick={() => c.power(i)}>
                    <i style={{ height: `${(st.k * 100).toFixed(0)}%` }} />
                    <span class="wb-pic">
                      <Pic id={`war:${p.id}`} of={POWER_ART[p.id]} />
                    </span>
                    <b>{p.name}</b>
                  </button>
                );
              })}
            </div>
            <span class="wb-energy" role="img" aria-label={`Énergie : ${Math.floor(energy)} sur 100`}>
              <i style={{ width: `${energy.toFixed(1)}%` }} />
            </span>
          </div>
          <p class="wb-tip">{c.aim !== null ? `${POWERS[c.aim].name} : touchez l’endroit à viser` : c.stance === 'hold' ? 'Vos troupes tiennent l’endroit choisi' : 'Touchez le terrain pour y envoyer vos troupes'}</p>
        </div>
      )}
      {c.shown && <Result />}
    </div>
  );
}

const WHY: Record<string, [string, string]> = {
  coops: ['Tous les poulaillers adverses sont détruits.', 'Tous vos poulaillers sont détruits.'],
  birds: ['L’adversaire n’a plus personne sur le terrain.', 'Vous n’avez plus personne sur le terrain.'],
  time: ['Le temps est écoulé, et votre ferme est la moins abîmée.', 'Le temps est écoulé, et votre ferme est la plus abîmée.'],
  quit: ['L’adversaire a quitté la bataille.', 'Vous avez quitté la bataille.'],
};

/** « 3 min 12 » */
const lasted = (secs: number) => (secs >= 60 ? `${Math.floor(secs / 60)} min ${String(Math.floor(secs % 60)).padStart(2, '0')}` : `${Math.floor(secs)} s`);

function Result() {
  const game = useGame();
  const c = game.war;
  const m = c.match!;
  const o = c.shown!;
  const w = c.session;
  const g = o.gain;
  const me = m.side;
  const foe: Side = me === 0 ? 1 : 0;
  const [mine, theirs] = [m.war.camps[me], m.war.camps[foe]];
  const coops = [strength(m.war, me).coops, strength(m.war, foe).coops];
  const breed = mainBreed(game.state);
  const kind = o.void ? 'void' : o.won ? 'won' : 'lost';
  const line = (label: string, a: number, b: number) => (
    <div>
      <b class={a > b ? 'best' : ''}>{int(a)}</b>
      <span>{label}</span>
      <b class={b > a ? 'best' : ''}>{int(b)}</b>
    </div>
  );
  // le rang, de ce qu'il était avant la bataille à ce qu'il est devenu
  const now = game.state.war.trophies;
  const rank = rankOf(now);
  const top = rank.next?.at ?? now;
  const share = (t: number) => (rank.next ? Math.max(0, Math.min(1, (t - rank.at) / (top - rank.at))) : 1);
  return (
    <div class="wb-end">
      <div class={`wb-card ${kind}`} role="dialog" aria-label="Fin de la bataille">
        <header class={`sky ${o.won ? 'ete' : 'automne'}`}>
          <Land />
          <div>
            <h3>{o.void ? 'Connexion perdue' : o.won ? 'Victoire !' : 'Défaite'}</h3>
            <p>{o.void ? 'La bataille n’a pas pu se terminer : elle ne compte pas.' : WHY[m.over!.by][o.won ? 0 : 1]}</p>
          </div>
          <div class="wb-art" aria-hidden="true">
            <Pic id={`war:end:${o.won}:${breed}`} of={() => (o.won ? victoryScene(breed) : defeatScene(breed))} />
          </div>
        </header>
        <div class="wb-body">
          {!o.void && (
            <div class="wb-duel">
              <div class="who">
                <span>
                  <FarmLogo id={m.field.rosters[me].logo} size={30} />
                  <b>{m.field.rosters[me].name}</b>
                </span>
                <small>{lasted(Math.max(0, m.over!.tick - WAR.COUNTDOWN) / WAR.HZ)}</small>
                <span>
                  <b>{m.field.rosters[foe].name}</b>
                  <FarmLogo id={m.field.rosters[foe].logo} size={30} />
                </span>
              </div>
              {line('Poulaillers debout', coops[0], coops[1])}
              {line('Adversaires assommés', mine.kos, theirs.kos)}
              {line('Bâtiments détruits', mine.razed, theirs.razed)}
            </div>
          )}
          {g && (
            <div class="wb-prize">
              {(g.trophies !== 0 || g.money > 0) && <div class="wb-gains">
                {g.trophies !== 0 && (
                  <span>
                    <Pic id="tab:record" of={cupThumb} />
                    <b class={g.trophies < 0 ? 'neg' : ''}>{g.trophies > 0 ? `+${g.trophies}` : `−${-g.trophies}`}</b> trophée{Math.abs(g.trophies) > 1 ? 's' : ''}
                  </span>
                )}
                {g.money > 0 && (
                  <span>
                    <Pic id="coins" of={coinsThumb} />
                    <b>+{euros(g.money)}</b> de prime
                  </span>
                )}
              </div>}
              <div class={`wb-rank ${g.rank ? 'new' : ''}`}>
                <b>{g.rank ? `Nouveau rang : ${g.rank}` : rank.name}</b>
                <span>{rank.next ? `encore ${int(top - now)} trophées avant ${rank.next.name}` : 'le plus haut rang'}</span>
                <i class="bar">
                  <i style={{ '--from': share(now - g.trophies), '--to': share(now) } as never} />
                </i>
              </div>
              {g.spent && <p class="wb-note">Vos primes du jour sont déjà gagnées : cette victoire rapporte des trophées.</p>}
            </div>
          )}
          <p class="wb-note home">Vos poules vous attendent à la ferme, en pleine forme.</p>
          <div class="wr-go">
            {!o.void && !m.left && (
              <Btn kind="primary" disabled={w.again.me} onClick={() => w.askAgain()}>
                {w.again.me ? 'On attend sa réponse…' : w.again.foe ? 'Accepter la revanche' : 'Revanche'}
              </Btn>
            )}
            <Btn kind={o.void || m.left ? 'primary' : 'soft'} onClick={() => void c.leave()}>
              Rentrer à la ferme
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}
