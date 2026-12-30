import { canReviewConsent, reviewConsent } from '../ads';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ShowPanel } from './Show';
import { BankPanel } from './Bank';
import { music } from '../audio/music';
import { LEGAL, LEVELS, LEVEL_GATES, levelAt } from '../config/balance';
import { MISSIONS, type MissionDef } from '../config/missions';
import { cupThumb, flagThumb, gearsThumb, missionScene, starThumb } from '../render/pageThumbs';
import { deleteSave, saveGame } from '../save/save';
import { currentDay } from '../sim/core';
import { farmLevel } from '../sim/economy';
import { unlocksAt } from '../sim/progression';
import { SHOW_TIERS, showCountdown } from '../sim/show';
import { newFarm } from '../sim/starter';
import { Bar, Btn, Icon, useGame } from './common';
import { MarketPanel } from './Market';
import { ShopPanel } from './Shop';
import { HenListPanel } from './HenList';
import { TeamPanel } from './Team';
import { OnlineSettings, RankingPanel } from './Online';
import { CrestPicker } from './FarmLogo';
import { WarCard, WarPanel } from './War';
import { Page, Slider, euros, int } from './Page';
import { placeText } from '../online/lands';
import { identity, pushFarm } from '../online/farms';

/** La page ouverte depuis le menu : elle prolonge le tableau de bord. */
export function PanelHost() {
  const game = useGame();
  const p = game.panel;
  if (!p) return null;
  // un clic à côté, sur la ferme, referme la page
  const aside = (e: PointerEvent) => e.target === e.currentTarget && game.openPanel(null);
  return (
    <div class="page-wrap" onPointerDown={aside}>
      {p === 'shop' && <ShopPanel />}
      {p === 'market' && <MarketPanel />}
      {p === 'finance' && <BankPanel />}
      {p === 'missions' && <MissionsPanel />}
      {p === 'settings' && <SettingsPanel />}
      {p === 'hens' && <HenListPanel />}
      {p === 'team' && <TeamPanel />}
      {p === 'ranking' && <RankingPanel />}
      {p === 'war' && <WarPanel />}
    </div>
  );
}

// ------------------------------------------------------------- Missions ----
const MISSION_TABS = [
  { id: 'missions', label: 'Missions', pic: flagThumb },
  { id: 'show', label: 'Concours agricole', pic: cupThumb },
  { id: 'levels', label: 'Niveaux & déblocages', pic: starThumb },
];

function MissionsPanel() {
  const game = useGame();
  const s = game.state;
  // l'onglet vit dans game.panelTab : la ligne du concours, dans le tableau de bord, peut y basculer
  const tab = game.panelTab === 'show' || game.panelTab === 'levels' ? game.panelTab : 'missions';
  const setTab = (t: string) => {
    game.panelTab = t;
    game.changed();
  };
  const lvl = farmLevel(s);
  const done = s.missionsDone.filter((id) => MISSIONS.some((m) => m.id === id)).length;
  const show = showCountdown(s);
  const sub =
    tab === 'missions'
      ? `${done} / ${MISSIONS.length} missions accomplies`
      : tab === 'show'
        ? show.hoursLeft < 1
          ? `${SHOW_TIERS[s.show.tier].name} : c’est maintenant`
          : `Prochain concours : ${show.day === currentDay(s) ? 'aujourd’hui' : `jour ${show.day}`}`
        : `Niveau ${lvl}, ${int(s.xp)} XP`;
  return (
    <Page id="missions" title="Missions & progression" sub={sub} art={{ id: 'missions', of: missionScene }} tabs={MISSION_TABS} tab={tab} onTab={setTab}>
      {tab === 'show' && <ShowPanel />}
      {tab === 'missions' && <MissionList />}
      {tab === 'levels' && <LevelList />}
    </Page>
  );
}

/** La prime d'une mission : de l'argent, de l'expérience. */
const Reward = ({ m }: { m: MissionDef }) => (
  <div class="m-reward">
    {m.money > 0 && <span>{euros(m.money)}</span>}
    <small>{m.xp} XP</small>
  </div>
);

/** La mission en cours en grand, puis celles qui suivent, puis celles qu'on a accomplies (la dernière d'abord). */
function MissionList() {
  const game = useGame();
  const s = game.state;
  const at = s.missionIndex;
  const now = MISSIONS[at];
  const isDone = (m: MissionDef) => s.missionsDone.includes(m.id);
  const rows = MISSIONS.map((m, i) => ({ m, i }));
  const next = rows.filter(({ i }) => i > at && i <= at + 3);
  const past = rows.filter(({ i }) => i < at).reverse();
  const row = ({ m, i }: { m: MissionDef; i: number }) => (
    <div key={m.id} class={`mission ${isDone(m) ? 'done' : 'next'}`}>
      <div class="m-dot">{isDone(m) ? <Icon name="check" size={15} /> : i + 1}</div>
      <div class="m-body">
        <b>{m.title}</b>
        <span>{m.desc}</span>
      </div>
      <Reward m={m} />
    </div>
  );
  const p = now?.progress(s);
  return (
    <div class="missions">
      {now && p ? (
        <div class={`mission-now ${isDone(now) ? 'done' : ''}`} key={now.id}>
          <div class="m-dot">{at + 1}</div>
          <div class="m-body">
            <b>{now.title}</b>
            <span>{now.desc}</span>
            <div class="m-prog">
              <Bar value={p.cur} max={p.target} tone="blue" />
              <em>
                {int(p.cur)} / {int(p.target)}
              </em>
            </div>
            {now.hint && <small>{now.hint}</small>}
          </div>
          <Reward m={now} />
        </div>
      ) : (
        <p class="hint">Toutes les missions sont accomplies : la ferme est à vous, continuez à la faire grandir.</p>
      )}
      {next.length > 0 && <h5>Ensuite</h5>}
      {next.map(row)}
      {past.length > 0 && <h5>Accomplies</h5>}
      {past.map(row)}
    </div>
  );
}

/** Les niveaux de la ferme : ce que chacun débloque, et le chemin jusqu'au prochain. */
function LevelList() {
  const game = useGame();
  const s = game.state;
  const lvl = farmLevel(s);
  // la liste s'ouvre sur le niveau de la ferme, pas tout en haut
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const cur = list.current?.querySelector<HTMLElement>('.current');
    const page = cur?.closest<HTMLElement>('.panel-body');
    if (cur && page) page.scrollTop += cur.getBoundingClientRect().top - page.getBoundingClientRect().top - page.clientHeight * 0.35;
  }, []);
  return (
    <div class="levels" ref={list}>
      {Array.from({ length: Math.max(LEVELS.length, lvl) + 3 }, (_, i) => levelAt(i + 1)).map((l) => {
        const gains = unlocksAt(l.level);
        const cur = l.level === lvl;
        const next = levelAt(l.level + 1);
        return (
          <div key={l.level} class={`lvl ${l.level <= lvl ? 'done' : ''} ${cur ? 'current' : ''}`}>
            <div class="m-dot">{l.level}</div>
            <div class="m-body">
              <b>
                {l.title} <small>{int(l.xp)} XP</small>
              </b>
              {LEVEL_GATES && (
                <span>
                  {l.maxParcels} parcelle{l.maxParcels > 1 ? 's' : ''} · {l.maxCoops} poulailler{l.maxCoops > 1 ? 's' : ''}
                </span>
              )}
              {gains.length > 0 && (
                <ul class="m-unlocks">
                  {gains.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              )}
              {cur && (
                <div class="m-prog">
                  <Bar value={s.xp - l.xp} max={next.xp - l.xp} tone="blue" />
                  <em>
                    {int(s.xp - l.xp)} / {int(next.xp - l.xp)} XP
                  </em>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------- Réglages ----
function SettingsPanel() {
  const game = useGame();
  const s = game.state;
  const [confirm, setConfirm] = useState(0);
  // (le nom qu'on tape reste dans la case : la partie redessine la page pendant ce temps)
  const [typed, setTyped] = useState<string | null>(null);
  const toggle = (k: 'labels' | 'offline' | 'sound' | 'predators' | 'predatorSlowdown', label: string) => (
    <label class="toggle">
      <input
        type="checkbox"
        checked={s.settings[k]}
        onChange={(e) => {
          s.settings[k] = (e.target as HTMLInputElement).checked;
          game.changed();
        }}
      />
      {label}
    </label>
  );
  const volume = Math.round(s.settings.musicVolume * 100);
  return (
    <Page id="settings" title="Réglages" sub={identity() ? `${s.farmName}, au classement en ligne` : s.farmName} art={{ id: 'gears', of: gearsThumb }}>
      <WarCard />
      <h5>Ma ferme</h5>
      <div class="auto-row">
        <span>Nom</span>
        <input
          type="text"
          value={typed ?? s.farmName}
          maxLength={32}
          readOnly={!!identity()}
          title={identity() ? 'Le nom de la ferme est celui du classement en ligne' : undefined}
          onInput={(e) => setTyped((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          onBlur={() => {
            if (typed?.trim()) s.farmName = typed.trim().slice(0, 32);
            setTyped(null);
            game.changed();
          }}
        />
      </div>
      <div class="crest-block">
        <p class="crest-label">Choisissez votre blason</p>
        <CrestPicker
          value={s.logo}
          onPick={(id) => {
            s.logo = id;
            game.changed();
            game.save();
            if (game.persist && identity()) void pushFarm(s, true);
          }}
        />
      </div>
      <div class="place-row">
        <p>
          {s.place ? (
            <>
              Votre ferme se trouve ici : <b>{placeText(s.place)}</b>.
            </>
          ) : (
            'Votre ferme n’a pas encore choisi son endroit sur la Terre.'
          )}
        </p>
        <Btn kind="soft" onClick={() => void game.choosePlace('move')}>
          {s.place ? 'Changer d’endroit' : 'Choisir l’endroit de ma ferme'}
        </Btn>
      </div>
      <h5>Affichage & son</h5>
      {toggle('labels', 'Étiquettes au-dessus des éléments (sinon : seulement à la sélection)')}
      <label class="toggle">
        <input
          type="checkbox"
          checked={!!s.settings.lowGraphics}
          onChange={(e) => {
            s.settings.lowGraphics = (e.target as HTMLInputElement).checked;
            game.changed();
          }}
        />
        <span>Graphismes allégés (seulement si le jeu rame sur votre appareil)</span>
      </label>
      {toggle('sound', 'Effets sonores')}
      <label class="toggle">
        <input
          type="checkbox"
          checked={s.settings.music}
          onChange={(e) => {
            s.settings.music = (e.target as HTMLInputElement).checked;
            music.setEnabled(s.settings.music);
            game.changed();
          }}
        />
        Musique d’ambiance
      </label>
      <div class="auto-row">
        <span>Volume de la musique</span>
        <Slider
          label="Volume de la musique"
          min={0}
          max={100}
          step={1}
          value={volume}
          onInput={(v) => {
            s.settings.musicVolume = v / 100;
            music.setVolume(s.settings.musicVolume);
            game.changed();
          }}
        />
        <b>{volume} %</b>
      </div>
      <h5>Prédateurs</h5>
      {toggle('predators', 'Renards et buses attaquent de temps en temps')}
      <p class="hint">
        Cliquez sur un prédateur pour lui tirer dessus. Le commis et le jardinier sont armés : ils le traquent d’eux-mêmes. Le soir, des trappes fermées
        protègent les poules endormies. Aucune attaque pendant votre absence.
      </p>
      <OnlineSettings />
      {canReviewConsent() && (
        <>
          <h5>Cookies publicitaires</h5>
          <p class="hint">Vous pouvez revoir votre choix à tout moment : accepter, refuser ou choisir au détail.</p>
          <Btn kind="soft" onClick={reviewConsent}>
            Modifier mon choix
          </Btn>
        </>
      )}
      <h5>Mentions légales et confidentialité</h5>
      <details class="legal">
        <summary>Afficher</summary>
        <p>
          <b>Éditeur.</b> {LEGAL.editor} Contact : {LEGAL.contact}.
        </p>
        <p>
          <b>Hébergeur.</b> {LEGAL.host}.
        </p>
        <p>
          <b>Vos données.</b> Votre partie est enregistrée dans votre navigateur et, sous le nom de votre ferme, dans notre base de données (Supabase) où le code secret est conservé chiffré. Le nom de votre ferme et ses chiffres sont visibles des autres joueurs. Aucune adresse e-mail n’est demandée. Le jeu est financé par des publicités Google : avec votre accord, Google peut utiliser des cookies pour les adapter à vos visites.
        </p>
        <p class="legal-links">
          <a href="/mentions-legales.html" target="_blank" rel="noopener">
            Mentions légales
          </a>
          {' · '}
          <a href="/cgu.html" target="_blank" rel="noopener">
            Conditions d’utilisation
          </a>
          {' · '}
          <a href="/confidentialite.html" target="_blank" rel="noopener">
            Confidentialité
          </a>
        </p>
      </details>
      <h5>Nouvelle partie</h5>
      <p class="hint">Efface définitivement la partie en cours, sur cet appareil et en ligne. Votre nom de ferme reste à vous.</p>
      <Btn
        kind="danger"
        onClick={() => {
          if (confirm === 0) return setConfirm(1);
          if (game.persist) deleteSave();
          const fresh = newFarm();
          const id = identity();
          if (id) fresh.farmName = id.name;
          game.replaceState(fresh);
          // la nouvelle ferme est aussitôt la sauvegarde de référence, ici et en ligne
          if (game.persist && id) {
            saveGame(fresh);
            void pushFarm(fresh, true);
          }
          game.started = false;
          game.openPanel(null);
          setConfirm(0);
        }}
      >
        {confirm ? 'Confirmer : tout effacer et recommencer' : 'Recommencer une nouvelle partie'}
      </Btn>
      <h5>Commandes</h5>
      <ul class="keys">
        <li>
          <kbd>Clic</kbd> sélectionner · <kbd>Glisser</kbd> déplacer la vue · <kbd>Molette</kbd> zoom
        </li>
        <li>
          <kbd>Espace</kbd> pause · <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> vitesses · <kbd>R</kbd> ramasser tout, ou pivoter le bâtiment sélectionné · <kbd>B</kbd> boutique · <kbd>V</kbd> vente · <kbd>Échap</kbd> annuler
        </li>
      </ul>
    </Page>
  );
}
