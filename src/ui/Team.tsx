import { useState } from 'preact/hooks';
import { ROLES, ROLE_ORDER, STAFF, femName } from '../config/staff';
import { fmtMoney } from '../sim/economy';
import { JOB_LABELS, basketCount, checkHire, dailyWages, fire, hire, startLabel, workersOf } from '../sim/workers';
import type { GameState, Worker } from '../sim/types';
import type { Game } from '../game';
import { WorkerFace, Btn, Chip, Stat, useGame } from './common';
import type { WorkerRole } from '../sim/types';
import { coinsThumb, crewScene, eggPairThumb, heartThumb } from '../render/pageThumbs';
import { Fig, Figs, Page, int } from './Page';

/** Visage montré sur l'annonce de recrutement de chaque métier. */
const RECRUIT_LOOK: Record<WorkerRole, number> = { farmhand: 13, seller: 40, caretaker: 7, gardener: 21 };

export function workerStatus(w: Worker) {
  if (!w.onSite) return { label: `À la maison · revient à ${startLabel(w.role)}`, tone: 'neutral' };
  if (!w.job) return { label: 'Choisit sa prochaine tâche', tone: 'neutral' };
  const base = JOB_LABELS[w.job.kind];
  if (w.job.kind === 'commuteIn' || w.job.kind === 'commuteOut') return { label: base, tone: 'neutral' };
  if (w.job.kind === 'hunt') return { label: w.job.phase === 'work' ? 'En joue : il tire sur le prédateur !' : 'Court vers le prédateur, fusil en main', tone: 'bad' };
  return { label: w.job.phase === 'walk' && w.job.kind !== 'wander' ? `En route : ${base.toLowerCase()}` : base, tone: w.job.kind === 'wander' ? 'neutral' : 'good' };
}

/** « 1 soin », « 3 soins ». */
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;

export function workerStats(w: Worker, which: 'today' | 'total') {
  const t = w[which];
  const parts: string[] = [];
  if (w.role === 'farmhand') {
    parts.push(count(t.eggs, 'œuf ramassé', 'œufs ramassés'));
    if (t.refills) parts.push(count(t.refills, 'remplissage'));
    if (t.cleans) parts.push(count(t.cleans, 'nettoyage'));
  }
  if (w.role === 'caretaker') parts.push(count(t.heals, 'soin'));
  if (w.role === 'gardener') parts.push(count(t.waterings, 'arrosage'));
  if (w.role === 'seller') parts.push('Comptoir de l’étal');
  if (t.kills) parts.push(count(t.kills, 'prédateur abattu', 'prédateurs abattus'));
  return parts.join(' · ');
}

/** Le travail du jour, toute l'équipe confondue. */
const teamToday = (s: GameState) =>
  s.workers.reduce(
    (a, w) => ({ eggs: a.eggs + w.today.eggs, refills: a.refills + w.today.refills, heals: a.heals + w.today.heals, waterings: a.waterings + w.today.waterings }),
    { eggs: 0, refills: 0, heals: 0, waterings: 0 },
  );

/** Un clic sur « Voir » : la page se referme, la vue suit le salarié. */
function watch(game: Game, w: Worker) {
  game.select({ kind: 'worker', id: w.id });
  game.follow = true;
  game.renderer.setZoom(Math.max(game.renderer.zoom, 2));
  game.openPanel(null);
}

/** La page Équipe : les chiffres du jour, chaque salarié et ce qu'il est en train de faire, le recrutement. */
export function TeamPanel() {
  const game = useGame();
  const s = game.state;
  const [confirm, setConfirm] = useState(-1);
  const today = teamToday(s);
  const n = s.workers.length;
  const here = s.workers.filter((w) => w.onSite).length;
  // sur la colline : l'équipe de la ferme, ou les quatre métiers qu'on peut embaucher
  const crew = n ? s.workers.slice(0, 6).map((w) => ({ role: w.role, look: w.look, fem: femName(w.name) })) : ROLE_ORDER.map((role) => ({ role, look: RECRUIT_LOOK[role], fem: undefined }));
  return (
    <Page
      id="team"
      title="Équipe de la ferme"
      sub={n ? `${n} salarié${n > 1 ? 's' : ''}, ${here} sur place` : 'Quatre métiers pour vous aider'}
      art={{ id: `crew:${crew.map((c) => c.role + c.look).join()}`, of: () => crewScene(crew) }}
    >
      <Figs>
        <Fig icon="team" label="Salariés" value={n} sub={`${here} sur place`} />
        <Fig pic={{ id: 'coins', of: coinsThumb }} label="Salaires" value={`${fmtMoney(dailyWages(s))}/j`} sub="prélevés à minuit" />
        <Fig pic={{ id: 'eggs', of: eggPairThumb }} label="Œufs ramassés aujourd’hui" value={int(today.eggs)} sub={count(today.refills, 'remplissage')} />
        <Fig pic={{ id: 'heart', of: heartThumb }} label="Soins / arrosages" value={`${today.heals} / ${today.waterings}`} sub="aujourd’hui" />
      </Figs>
      <h5>Votre équipe</h5>
      {n === 0 && <p class="empty">Personne n’est encore embauché. Les salariés travaillent de {STAFF.startHour} h à {STAFF.endHour} h et rentrent dormir à la maison.</p>}
      <div class="team">
        {s.workers.map((w) => {
          const def = ROLES[w.role];
          const st = workerStatus(w);
          const carried = basketCount(w);
          return (
            <div class={`member ${w.onSite ? '' : 'away'}`} key={w.id}>
              <WorkerFace role={w.role} look={w.look} name={w.name} size={64} />
              <div class="m-info">
                <b>{w.name}</b>
                <small>{def.title}</small>
              </div>
              <b class="m-wage">{fmtMoney(def.wage)}/j</b>
              <p class={`m-now ${st.tone}`}>
                {st.label}
                {carried > 0 && <em>{count(carried, 'œuf')}</em>}
              </p>
              <small class="m-today">Aujourd’hui : {workerStats(w, 'today')}</small>
              <div class="row-btns">
                <Btn small kind="soft" disabled={!w.onSite} onClick={() => watch(game, w)}>
                  Voir
                </Btn>
                {confirm === w.id ? (
                  <Btn small kind="danger" onClick={() => (setConfirm(-1), game.act(() => fire(s, w.id)))}>
                    Confirmer
                  </Btn>
                ) : (
                  <Btn small kind="ghost" onClick={() => setConfirm(w.id)}>
                    Licencier
                  </Btn>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <RestockToggle />
      <h5>Recruter</h5>
      <div class="hire">
        {ROLE_ORDER.map((role) => {
          const def = ROLES[role];
          const chk = checkHire(s, role);
          const got = workersOf(s, role).length;
          return (
            <div class="hire-card" key={role}>
              <WorkerFace role={role} look={RECRUIT_LOOK[role]} size={64} />
              <div class="m-info">
                <b>{def.title}</b>
                <small>
                  {fmtMoney(def.wage)} / jour · {got} embauché{got > 1 ? 's' : ''}
                </small>
              </div>
              <ul>
                {def.boosts.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <Btn kind="primary" block disabled={!chk.ok} title={chk.reason} onClick={() => game.act(() => hire(s, role), 'buy')}>
                {chk.ok ? 'Embaucher' : chk.reason}
              </Btn>
            </div>
          );
        })}
      </div>
    </Page>
  );
}

/** Le rayon « Personnel » de la boutique. */
export function ShopStaff() {
  const game = useGame();
  const s = game.state;
  const [confirm, setConfirm] = useState(-1);
  const today = teamToday(s);
  return (
    <>
      <div class="kpis">
        <Stat label="Salariés" value={s.workers.length} sub={`${s.workers.filter((w) => w.onSite).length} sur place`} />
        <Stat label="Salaires" value={`${fmtMoney(dailyWages(s))}/j`} sub="prélevés à minuit" />
        <Stat label="Œufs ramassés aujourd’hui" value={today.eggs} sub={`${today.refills} remplissages`} />
        <Stat label="Soins / arrosages" value={`${today.heals} / ${today.waterings}`} sub="aujourd’hui" />
      </div>
      <h5>Votre équipe</h5>
      {s.workers.length === 0 && <p class="empty">Personne n’est encore embauché. Les salariés travaillent de {STAFF.startHour} h à {STAFF.endHour} h et rentrent dormir à la maison.</p>}
      <div class="team">
        {s.workers.map((w) => {
          const def = ROLES[w.role];
          const st = workerStatus(w);
          const carried = basketCount(w);
          return (
            <div class="member" key={w.id}>
              <div class="m-av" style={{ background: '#' + def.outfit.shirt.toString(16).padStart(6, '0') }}>
                <WorkerFace role={w.role} look={w.look} name={w.name} size={18} />
              </div>
              <div class="m-info">
                <b>
                  {w.name} <small>· {def.title}</small>
                </b>
                <span>
                  <Chip tone={st.tone}>{st.label}</Chip>
                  {carried > 0 && <Chip tone="blue">{carried} œuf{carried > 1 ? 's' : ''}</Chip>}
                </span>
                <small>Aujourd’hui : {workerStats(w, 'today')}</small>
              </div>
              <div class="m-side">
                <b>{fmtMoney(def.wage)}/j</b>
                <div class="row-btns">
                  <Btn
                    small
                    kind="soft"
                    disabled={!w.onSite}
                    onClick={() => watch(game, w)}
                  >
                    Voir
                  </Btn>
                  {confirm === w.id ? (
                    <Btn small kind="danger" onClick={() => (setConfirm(-1), game.act(() => fire(s, w.id)))}>
                      Confirmer
                    </Btn>
                  ) : (
                    <Btn small kind="ghost" onClick={() => setConfirm(w.id)}>
                      Licencier
                    </Btn>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <RestockToggle />
      <h5>Recruter</h5>
      <div class="cards">
        {ROLE_ORDER.map((role) => {
          const def = ROLES[role];
          const chk = checkHire(s, role);
          const locked = false;
          const n = workersOf(s, role).length;
          return (
            <div class={`pcard ${locked ? 'locked' : ''}`} key={role}>
              <div class="pcard-top">
                <div class="b-icon" style={{ background: '#' + def.outfit.shirt.toString(16).padStart(6, '0') + '33' }}>
                  <WorkerFace role={role} look={RECRUIT_LOOK[role]} size={20} />
                </div>
                <div>
                  <h4>{def.title}</h4>
                  <small class="pc-sub">
                    {fmtMoney(def.wage)} / jour · {n} embauché{n > 1 ? 's' : ''}
                  </small>
                </div>
              </div>
              <ul class="boosts compact">
                {def.boosts.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <Btn kind="primary" block disabled={!chk.ok} title={chk.reason} onClick={() => game.act(() => hire(s, role), 'buy')}>
                {locked ? `Niveau ${def.reqLevel}` : chk.ok ? 'Embaucher' : chk.reason}
              </Btn>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Autorise le commis à commander lui-même l'eau et le grain. */
export function RestockToggle() {
  const game = useGame();
  const s = game.state;
  return (
    <label class="toggle restock">
      <input
        type="checkbox"
        checked={s.settings.staffRestock}
        onChange={(e) => {
          s.settings.staffRestock = (e.target as HTMLInputElement).checked;
          game.changed();
        }}
      />
      <span>
        <b>Le commis commande l’eau et le grain</b>
        <small>Quand la cuve passe sous 25 % ou que la réserve de grain tient moins d’un jour et demi.</small>
      </span>
    </label>
  );
}
