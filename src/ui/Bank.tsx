// La Banque : les comptes de la ferme (solde, résultat, évolution de la trésorerie et de la dette,
// revenus et dépenses, journal) et le prêt express (curseur, durée, taux du moment, échéance).
import { useState } from 'preact/hooks';
import { BANK, creditLimit, dailyDue, isPaused, pauseCost, pauseLoan, quoteLoan, repayLoan, takeLoan, totalDebt, type Duration } from '../sim/bank';
import { EXPENSE_LABELS, FINANCING_IN, FINANCING_OUT, INCOME_LABELS, OPERATING, fmtMoney, fmtSigned, sumExpense, sumIncome, today } from '../sim/economy';
import { realMarkets } from '../sim/realMarkets';
import { dailyCharges } from '../sim/simulation';
import type { DayFinance, ExpenseCat, IncomeCat } from '../sim/types';
import { bankScene, coinsThumb, ledgerThumb, notesThumb } from '../render/pageThumbs';
import { useWidth } from './Charts';
import { Bar, Btn, Chip, Icon, Stat, useGame } from './common';
import { Fig, Figs, Page, Slider, airy, euros, int } from './Page';

const pct = (r: number) => `${(r * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;

export function BankPanel() {
  const game = useGame();
  const s = game.state;
  // l'onglet vit dans game.panelTab : le lien « empruntez » des comptes peut y basculer
  const tab = game.panelTab === 'loan' ? 'loan' : 'accounts';
  const setTab = (t: 'accounts' | 'loan') => {
    game.panelTab = t;
    game.changed();
  };
  const t = today(s);
  const debt = totalDebt(s);
  const due = dailyDue(s);
  const result = sumIncome(t) - sumExpense(t);
  return (
    <Page
      id="finance"
      title="Banque"
      sub={tab === 'loan' ? 'Des prêts de 7, 14 ou 28 jours, versés tout de suite' : 'Revenus, dépenses et journal de la ferme'}
      art={{ id: 'bank', of: bankScene }}
      tabs={[
        { id: 'accounts', label: 'Mes comptes', pic: ledgerThumb },
        { id: 'loan', label: 'Emprunter', pic: notesThumb, count: s.loans.length },
      ]}
      tab={tab}
      onTab={(id) => setTab(id as 'accounts' | 'loan')}
    >
      <Figs>
        <Fig pic={{ id: 'coins', of: coinsThumb }} label="Solde du compte" value={euros(s.money)} sub={s.money < 0 ? 'À découvert : agios chaque nuit' : 'Disponible'} tone={s.money < 0 ? 'neg' : ''} />
        <Fig icon="chart" label="Aujourd’hui" value={airy(fmtSigned(result))} sub="résultat du jour" tone={result >= 0 ? 'pos' : 'neg'} />
        <Fig pic={{ id: 'notes', of: notesThumb }} label="Dette" value={euros(debt)} sub={s.loans.length ? `${s.loans.length} prêt${s.loans.length > 1 ? 's' : ''} en cours` : 'aucun prêt'} tone={debt ? 'neg' : ''} />
        <Fig icon="moon" label="Cette nuit" value={`−${euros(dailyCharges(s).total)}`} sub={due ? `dont ${fmtMoney(due)} d’échéances` : 'charges de la ferme'} />
      </Figs>
      {tab === 'accounts' ? <Accounts /> : <LoanDesk />}
    </Page>
  );
}

// ---------------------------------------------------------------- Comptes ----
function Chart({ days }: { days: DayFinance[] }) {
  const [box, W] = useWidth(560);
  const H = 180;
  const pad = 12;
  const foot = 26;
  const byDay = new Map<number, DayFinance>();
  for (const d of days) byDay.set(d.day, d);
  const data = [...byDay.values()].sort((a, b) => a.day - b.day).slice(-14);
  const maxV = Math.max(100, ...data.map((d) => Math.max(sumIncome(d), sumExpense(d))));
  const lines = data.flatMap((d) => [d.cashEnd, -(d.debtEnd ?? 0)]);
  const cMin = Math.min(0, ...lines);
  const cMax = Math.max(100, ...lines);
  const bw = (W - pad * 2) / Math.max(1, data.length);
  const y = (v: number) => H - foot - (v / maxV) * (H - foot - pad);
  const yc = (v: number) => H - foot - ((v - cMin) / (cMax - cMin || 1)) * (H - foot - pad);
  const every = bw < 27 ? 2 : 1;
  const path = (f: (d: DayFinance) => number) => data.map((d, i) => `${i ? 'L' : 'M'}${pad + bw * (i + 0.5)},${yc(f(d))}`).join(' ');
  const hasDebt = data.some((d) => (d.debtEnd ?? 0) > 0);
  return (
    <svg class="chart" ref={box} viewBox={`0 0 ${W} ${H}`}>
      <line x1={pad} x2={W - pad} y1={H - foot} y2={H - foot} stroke="var(--line)" />
      {cMin < 0 && <line x1={pad} x2={W - pad} y1={yc(0)} y2={yc(0)} stroke="#d9d3c6" stroke-dasharray="3 3" />}
      {data.map((d, i) => {
        const x = pad + bw * i;
        const inc = sumIncome(d);
        const exp = sumExpense(d);
        return (
          <g key={d.day}>
            <rect x={x + bw * 0.12} y={y(inc)} width={bw * 0.36} height={H - foot - y(inc)} rx="4" fill="#9fc0ff">
              <title>
                Jour {d.day} : revenus {fmtMoney(inc)}
              </title>
            </rect>
            <rect x={x + bw * 0.52} y={y(exp)} width={bw * 0.36} height={H - foot - y(exp)} rx="4" fill="#f2c4b2">
              <title>
                Jour {d.day} : dépenses {fmtMoney(exp)}
              </title>
            </rect>
            {(data.length - 1 - i) % every === 0 && (
              <text x={x + bw / 2} y={H - 7} text-anchor="middle" font-size="12.5" font-weight="700" fill="#6d7280">
                J{d.day}
              </text>
            )}
          </g>
        );
      })}
      <path d={path((d) => d.cashEnd)} fill="none" stroke="#1f2430" stroke-width="2.4" stroke-linejoin="round" />
      {hasDebt && <path d={path((d) => -(d.debtEnd ?? 0))} fill="none" stroke="#e5484d" stroke-width="2.2" stroke-dasharray="5 4" stroke-linejoin="round" />}
      {data.map((d, i) => (
        <circle key={i} cx={pad + bw * (i + 0.5)} cy={yc(d.cashEnd)} r="3" fill="#1f2430">
          <title>
            Fin du jour {d.day} : trésorerie {fmtMoney(d.cashEnd)}
            {d.debtEnd ? ` · dette ${fmtMoney(d.debtEnd)}` : ''}
          </title>
        </circle>
      ))}
    </svg>
  );
}

function Accounts() {
  const game = useGame();
  const s = game.state;
  const days = s.finance.days;
  const charges = dailyCharges(s);
  const last7 = days.slice(-7);
  const inc: Partial<Record<IncomeCat, number>> = {};
  const exp: Partial<Record<ExpenseCat, number>> = {};
  for (const d of last7) {
    for (const [k, v] of Object.entries(d.income)) inc[k as IncomeCat] = (inc[k as IncomeCat] ?? 0) + (v ?? 0);
    for (const [k, v] of Object.entries(d.expense)) exp[k as ExpenseCat] = (exp[k as ExpenseCat] ?? 0) + (v ?? 0);
  }
  const farmInc = Object.entries(inc).filter(([k]) => !FINANCING_IN.includes(k as IncomeCat));
  const farmExp = Object.entries(exp).filter(([k]) => !FINANCING_OUT.includes(k as ExpenseCat));
  const incT = farmInc.reduce((a, [, v]) => a + (v ?? 0), 0);
  const expT = farmExp.reduce((a, [, v]) => a + (v ?? 0), 0);
  const opT = OPERATING.reduce((a, k) => a + (exp[k] ?? 0), 0);
  const borrowed = inc.emprunt ?? 0;
  const repaid = exp.capital ?? 0;
  const chartDays = new Set(days.map((d) => d.day)).size;
  return (
    <>
      <section class="bk-card">
        <div class="bk-title">
          <h5>Les 14 derniers jours</h5>
          <div class="legend">
            <span>
              <i style={{ background: '#9fc0ff' }} /> Revenus
            </span>
            <span>
              <i style={{ background: '#f2c4b2' }} /> Dépenses
            </span>
            <span>
              <i style={{ background: '#1f2430' }} /> Trésorerie
            </span>
            {s.loans.length > 0 && (
              <span>
                <i class="dash" /> Dette
              </span>
            )}
          </div>
        </div>
        {chartDays > 1 ? <Chart days={days} /> : <p class="bk-empty">Le graphique se remplit jour après jour : revenez demain pour voir l’évolution de votre trésorerie.</p>}
      </section>

      <div class="bk-grid">
        <section class="bk-card">
          <h5>
            Revenus <small>7 derniers jours</small>
          </h5>
          {farmInc.length === 0 && <p class="bk-empty">Aucune vente cette semaine.</p>}
          {farmInc.map(([k, v]) => (
            <div class="kv" key={k}>
              <span>{INCOME_LABELS[k as IncomeCat]}</span>
              <b class="pos">{fmtMoney(v ?? 0)}</b>
            </div>
          ))}
          <div class="kv total">
            <span>Total</span>
            <b class="pos">{euros(incT)}</b>
          </div>
        </section>
        <section class="bk-card">
          <h5>
            Dépenses <small>7 derniers jours</small>
          </h5>
          {farmExp.length === 0 && <p class="bk-empty">Aucune dépense cette semaine.</p>}
          {farmExp.map(([k, v]) => (
            <div class="kv" key={k}>
              <span>
                {EXPENSE_LABELS[k as ExpenseCat]} {!OPERATING.includes(k as ExpenseCat) && <Chip>investissement</Chip>}
              </span>
              <b class="neg">{fmtMoney(v ?? 0)}</b>
            </div>
          ))}
          {opT !== expT && (
            <div class="kv sub">
              <span>dont fonctionnement</span>
              <b>{fmtMoney(opT)}</b>
            </div>
          )}
          <div class="kv total">
            <span>Total</span>
            <b class="neg">{euros(expT)}</b>
          </div>
        </section>
      </div>

      {(borrowed > 0 || repaid > 0) && (
        <section class="bk-card fin">
          <h5>
            Financement <small>7 derniers jours</small>
          </h5>
          <div class="kv">
            <span>Prêts reçus</span>
            <b class="pos">{fmtMoney(borrowed)}</b>
          </div>
          <div class="kv">
            <span>Capital remboursé</span>
            <b class="neg">{fmtMoney(repaid)}</b>
          </div>
          <small class="muted">Emprunter n’est pas gagner : ces sommes n’entrent pas dans le résultat de la ferme. Seuls les intérêts sont une charge.</small>
        </section>
      )}

      <div class="bk-grid">
        <section class="bk-card">
          <h5>Prélevé cette nuit, à minuit</h5>
          <div class="kv">
            <span>Entretien des installations</span>
            <b>{fmtMoney(charges.upkeep)}</b>
          </div>
          <div class="kv">
            <span>Taxe foncière ({s.parcels.length} parcelle{s.parcels.length > 1 ? 's' : ''})</span>
            <b>{fmtMoney(charges.land)}</b>
          </div>
          <div class="kv">
            <span>Salaires</span>
            <b>{fmtMoney(charges.wages)}</b>
          </div>
          {charges.loans > 0 && (
            <div class="kv">
              <span>Échéances de prêts</span>
              <b>{fmtMoney(charges.loans)}</b>
            </div>
          )}
          <div class="kv total">
            <span>Total</span>
            <b>{euros(charges.total)}</b>
          </div>
          {s.money < charges.total * 2 && (
            <p class="hint warn">
              Trésorerie basse : vendez des œufs, reportez vos investissements ou{' '}
              <button
                class="link"
                onClick={() => {
                  game.panelTab = 'loan';
                  game.changed();
                }}
              >
                empruntez
              </button>
              .
            </p>
          )}
        </section>
        <section class="bk-card">
          <h5>Journal</h5>
          <div class="journal full">
            {s.finance.log.length === 0 && <p class="bk-empty">Aucune opération pour l’instant.</p>}
            {s.finance.log.slice(0, 14).map((l, i) => (
              <div class="jl" key={i}>
                <span class="jd">J{l.day}</span>
                <span class="jt">{l.label}</span>
                <span class={l.amount >= 0 ? 'pos' : 'neg'}>{fmtSigned(l.amount)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div class="kpis small bk-kpis">
        <Stat label="Chiffre d’affaires cumulé" value={euros(s.stats.salesRevenue)} />
        <Stat label="Résultat cumulé" value={airy(fmtSigned(s.stats.totalIncome - s.stats.totalExpense))} />
        <Stat label="Œufs vendus" value={int(s.stats.eggsSold)} />
        <Stat label="Œufs perdus / périmés" value={`${int(s.stats.eggsLost)} / ${int(s.stats.eggsSpoiled)}`} />
      </div>
    </>
  );
}

// ------------------------------------------------------------ Prêt express ----
const DURATION_LABEL: Record<Duration, string> = { 7: '7 jours', 14: '14 jours', 28: '28 jours' };
const DURATION_SUB: Record<Duration, string> = { 7: 'une saison', 14: 'deux saisons', 28: 'une année' };

function LoanDesk() {
  const game = useGame();
  const s = game.state;
  const limit = creditLimit(s);
  const [want, setWant] = useState(() => Math.min(limit, Math.max(BANK.minLoan, Math.round((limit * 0.5) / BANK.step) * BANK.step)));
  const [days, setDays] = useState<Duration>(14);
  const amount = Math.max(BANK.minLoan, Math.min(limit, want));
  const q = quoteLoan(s, amount, days);
  const full = s.loans.length >= BANK.maxLoans;
  // pas des boutons − / + : environ un vingtième du plafond, arrondi
  const nudge = Math.max(BANK.step, Math.round(limit / 20 / BANK.step) * BANK.step);
  const presets = [BANK.minLoan, Math.round((limit * 0.25) / BANK.step) * BANK.step, Math.round((limit * 0.5) / BANK.step) * BANK.step, limit].filter((v, i, a) => v >= BANK.minLoan && a.indexOf(v) === i);
  return (
    <div class="loan-desk">
      <section class="loan-form">
        <div class="lf-head">
          <div>
            <b>Prêt express</b>
            <span>L’argent est versé tout de suite sur votre compte.</span>
          </div>
          <div class="lf-limit">
            <small>Vous pouvez emprunter jusqu’à</small>
            <b>{euros(limit)}</b>
          </div>
        </div>

        <label class="lf-label">Montant</label>
        <div class="lf-amount-row">
          <button class="step" aria-label="Diminuer le montant" disabled={amount <= BANK.minLoan} onClick={() => setWant(Math.max(BANK.minLoan, amount - nudge))}>
            −
          </button>
          <div class="lf-amount">{euros(amount)}</div>
          <button class="step" aria-label="Augmenter le montant" disabled={amount >= limit} onClick={() => setWant(Math.min(limit, amount + nudge))}>
            +
          </button>
        </div>
        <Slider label="Montant du prêt" min={BANK.minLoan} max={Math.max(limit, BANK.minLoan + 1)} step={BANK.step} value={amount} disabled={limit <= BANK.minLoan} onInput={setWant} />
        <div class="lf-presets" style={{ '--n': presets.length } as never}>
          {presets.map((v) => (
            <button key={v} class={v === amount ? 'on' : ''} onClick={() => setWant(v)}>
              {v === limit ? 'Maximum' : fmtMoney(v)}
            </button>
          ))}
        </div>

        <label class="lf-label">Durée de remboursement</label>
        <div class="lf-durations">
          {BANK.durations.map((d) => {
            const r = quoteLoan(s, amount, d);
            return (
              <button key={d} class={d === days ? 'on' : ''} onClick={() => setDays(d)}>
                <b>{DURATION_LABEL[d]}</b>
                <small>{DURATION_SUB[d]}</small>
                <em>{fmtMoney(r.daily)} / jour</em>
              </button>
            );
          })}
        </div>

        <div class="lf-rate">
          <div>
            <span>Taux annuel</span>
            <b>{pct(q.rate)}</b>
          </div>
          <ul>
            {q.parts.map((p, i) => (
              <li key={p.label}>
                {p.label} <b>{i === 0 ? pct(p.rate) : `${p.rate < 0 ? '−' : '+'}${pct(Math.abs(p.rate))}`}</b>
              </li>
            ))}
          </ul>
          <small>
            Le taux suit le vrai Euribor 1 an, publié chaque mois par la Banque centrale européenne{realMarkets().live ? '' : ' (dernier relevé, hors ligne)'}. Il est fixé à la signature. Une année de jeu = 28 jours.
          </small>
        </div>

        <div class="lf-summary">
          <div>
            <span>Vous recevez</span>
            <b class="pos">{euros(amount)}</b>
          </div>
          <div>
            <span>Échéance chaque nuit</span>
            <b>{euros(q.daily)}</b>
            <small>pendant {days} jours</small>
          </div>
          <div>
            <span>Total remboursé</span>
            <b>{euros(q.daily * days)}</b>
            <small>coût du crédit {fmtMoney(q.daily * days - amount)}</small>
          </div>
        </div>

        <Btn kind="primary" block disabled={full} onClick={() => game.act(() => takeLoan(s, amount, days), 'coin')}>
          {full ? `${BANK.maxLoans} prêts en cours : remboursez-en un d’abord` : `Emprunter ${fmtMoney(amount)}`}
        </Btn>
        <p class="lf-note">
          Échéances prélevées chaque nuit, même à découvert. Une pause de 3 ou 7 jours est possible une fois par prêt (les intérêts courent). Remboursement anticipé sans frais.
        </p>
      </section>

      <section class="loan-list">
        <h5>Mes prêts en cours</h5>
        {s.loans.length === 0 ? (
          <p class="hint">Aucun prêt en cours.</p>
        ) : (
          s.loans.map((l) => {
            const left = l.capitalLeft + l.interestLeft;
            const paused = isPaused(s, l);
            return (
              <div class={`loan ${paused ? 'paused' : ''}`} key={l.id}>
                <div class="loan-head">
                  <b>{euros(l.principal)}</b>
                  <span>
                    sur {l.days} jours · {pct(l.rate)} · signé le jour {l.day}
                  </span>
                  {paused && <Chip tone="warn">En pause jusqu’au jour {l.pausedUntil}</Chip>}
                </div>
                <Bar value={l.paid} max={l.days} tone="blue" thin />
                <div class="loan-meta">
                  <span>
                    Échéance <b>{fmtMoney(l.daily)}</b> / nuit · {l.paid}/{l.days} payées
                  </span>
                  <span>
                    Reste <b>{fmtMoney(left)}</b>
                  </span>
                </div>
                <div class="loan-actions">
                  {!l.paused &&
                    BANK.pauses.map((d) => (
                      <Btn key={d} small kind="ghost" title={`Aucune échéance pendant ${d} jours ; les intérêts courent (+${fmtMoney(pauseCost(l, d))}), répartis ensuite sur les échéances restantes`} onClick={() => game.act(() => pauseLoan(s, l.id, d))}>
                        <Icon name="pauseCircle" size={14} /> Pause {d} j<em>+{fmtMoney(pauseCost(l, d))}</em>
                      </Btn>
                    ))}
                  <Btn small kind="soft" disabled={s.money < l.capitalLeft} title={s.money < l.capitalLeft ? `Il faut ${fmtMoney(l.capitalLeft)} sur le compte` : `Économise ${fmtMoney(l.interestLeft)} d’intérêts`} onClick={() => game.act(() => repayLoan(s, l.id), 'coin')}>
                    Tout rembourser<em>{fmtMoney(l.capitalLeft)}</em>
                  </Btn>
                </div>
                {!l.paused && <small class="loan-tip">Passe difficile ? Une pause d’échéances est possible une fois par prêt.</small>}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
