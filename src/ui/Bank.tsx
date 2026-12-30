// La Banque : les comptes de la ferme (solde, résultat, évolution de la trésorerie et de la dette,
// revenus et dépenses, journal) et le prêt express (curseur, durée, taux du moment, échéance).
import { useState } from 'preact/hooks';
import { BANK, creditLimit, dailyDue, isPaused, pauseCost, pauseLoan, quoteLoan, quoteRepay, repayLoan, repayPart, takeLoan, totalDebt, type Duration } from '../sim/bank';
import { balanceOf, type Period } from '../sim/accounts';
import { currentDay } from '../sim/core';
import { EXPENSE_LABELS, FINANCING_IN, FINANCING_OUT, INCOME_LABELS, OPERATING, fmtMoney, fmtSigned, sumExpense, sumIncome, today } from '../sim/economy';
import { realMarkets } from '../sim/realMarkets';
import { dailyCharges } from '../sim/simulation';
import type { ExpenseCat, IncomeCat, Loan } from '../sim/types';
import { bankScene, coinsThumb, investThumb, ledgerThumb, notesThumb } from '../render/pageThumbs';
import { Bar, Btn, Chip, Icon, NumField, Stat, useGame } from './common';
import { InvestDesk, InvestFigs } from './Invest';
import { MoneyChart } from './MoneyChart';
import { Fig, Figs, Page, Slider, airy, euros, int } from './Page';

const pct = (r: number) => `${(r * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;

type Tab = 'accounts' | 'loan' | 'invest';

export function BankPanel() {
  const game = useGame();
  const s = game.state;
  // l'onglet vit dans game.panelTab : le lien « empruntez » des comptes peut y basculer
  const tab: Tab = game.panelTab === 'loan' || game.panelTab === 'invest' ? game.panelTab : 'accounts';
  const setTab = (t: Tab) => {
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
      sub={tab === 'loan' ? 'Des prêts de 7, 14 ou 28 jours, versés tout de suite' : tab === 'invest' ? 'Des parts de Cocotte, dont le cours monte et descend' : 'Revenus, dépenses et journal de la ferme'}
      art={{ id: 'bank', of: bankScene }}
      tabs={[
        { id: 'accounts', label: 'Mes comptes', pic: ledgerThumb },
        { id: 'loan', label: 'Emprunter', pic: notesThumb, count: s.loans.length },
        { id: 'invest', label: 'Investir', pic: investThumb },
      ]}
      tab={tab}
      onTab={(id) => setTab(id as Tab)}
    >
      {tab === 'invest' ? <InvestFigs /> : <Figs>
        <Fig pic={{ id: 'coins', of: coinsThumb }} label="Solde du compte" value={euros(s.money)} sub={s.money < 0 ? 'À découvert : agios chaque nuit' : 'Disponible'} tone={s.money < 0 ? 'neg' : ''} />
        <Fig icon="chart" label="Aujourd’hui" value={airy(fmtSigned(result))} sub="résultat du jour" tone={result >= 0 ? 'pos' : 'neg'} />
        <Fig pic={{ id: 'notes', of: notesThumb }} label="Dette" value={euros(debt)} sub={s.loans.length ? `${s.loans.length} prêt${s.loans.length > 1 ? 's' : ''} en cours` : 'aucun prêt'} tone={debt ? 'neg' : ''} />
        <Fig icon="moon" label="Cette nuit" value={`−${euros(dailyCharges(s).total)}`} sub={due ? `dont ${fmtMoney(due)} d’échéances` : 'charges de la ferme'} />
      </Figs>}
      {tab === 'accounts' ? <Accounts /> : tab === 'loan' ? <LoanDesk /> : <InvestDesk />}
    </Page>
  );
}

// ---------------------------------------------------------------- Comptes ----
const PERIODS: Array<[Period, string]> = [
  ['two', '14 jours'],
  ['month', '1 mois'],
  ['all', 'Depuis toujours'],
];
/** La période choisie reste la même quand on repasse sur la page. */
let lastPeriod: Period = 'two';

function Accounts() {
  const game = useGame();
  const s = game.state;
  const charges = dailyCharges(s);
  const [period, setPeriod] = useState<Period>(lastPeriod);
  const b = balanceOf(s, period);
  const big = (list: Array<[string, number | undefined]>) => list.filter(([, v]) => !!v).sort((x, y) => (y[1] ?? 0) - (x[1] ?? 0));
  const farmInc = big(Object.entries(b.income).filter(([k]) => !FINANCING_IN.includes(k as IncomeCat)));
  const farmExp = big(Object.entries(b.expense).filter(([k]) => !FINANCING_OUT.includes(k as ExpenseCat)));
  const opT = OPERATING.reduce((a, k) => a + (b.expense[k] ?? 0), 0);
  const invested = farmExp.some(([k]) => !OPERATING.includes(k as ExpenseCat));
  const borrowed = b.income.emprunt ?? 0;
  const repaid = b.expense.capital ?? 0;
  const placed = b.expense.placement ?? 0;
  const back = b.income.placement ?? 0;
  const net = b.gained - b.spent;
  const older = b.olderIncome > 0 || b.olderExpense > 0;
  const when = period === 'all' ? 'depuis toujours' : period === 'month' ? '30 derniers jours' : '14 derniers jours';
  return (
    <>
      <section class="bk-card">
        <div class="bk-title">
          <h5>Évolution de vos fonds</h5>
          <div class="seg">
            {PERIODS.map(([id, label]) => (
              <button
                key={id}
                class={period === id ? 'on' : ''}
                aria-pressed={period === id}
                onClick={() => {
                  lastPeriod = id;
                  setPeriod(id);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div class="bk-sum">
          <div>
            <span>Gagné</span>
            <b class="pos">{euros(b.gained)}</b>
          </div>
          <div>
            <span>Dépensé</span>
            <b class="neg">{euros(b.spent)}</b>
          </div>
          <div class="net">
            <span>Résultat (gagné moins dépensé)</span>
            <b class={net < 0 ? 'neg' : 'pos'}>{airy(fmtSigned(net))}</b>
          </div>
        </div>
        {b.slices.length > 0 ? <MoneyChart key={period} slices={b.slices} today={currentDay(s)} /> : <p class="bk-empty">Le graphique se remplit dès la première vente ou le premier achat.</p>}
        {older && <small class="muted">Les totaux comptent toute la vie de la ferme. Le détail jour par jour couvre les 40 derniers jours.</small>}
      </section>

      <div class="bk-grid">
        <section class="bk-card">
          <h5>
            Revenus <small>{when}</small>
          </h5>
          {farmInc.length === 0 && <p class="bk-empty">Aucune vente sur cette période.</p>}
          {farmInc.map(([k, v]) => (
            <div class="kv" key={k}>
              <span>{INCOME_LABELS[k as IncomeCat]}</span>
              <b class="pos">{fmtMoney(v ?? 0)}</b>
            </div>
          ))}
          {b.olderIncome > 0 && (
            <div class="kv">
              <span>Avant le jour {b.from}, sans détail</span>
              <b class="pos">{fmtMoney(b.olderIncome)}</b>
            </div>
          )}
          <div class="kv total">
            <span>Total</span>
            <b class="pos">{euros(b.gained)}</b>
          </div>
        </section>
        <section class="bk-card">
          <h5>
            Dépenses <small>{when}</small>
          </h5>
          {farmExp.length === 0 && <p class="bk-empty">Aucune dépense sur cette période.</p>}
          {farmExp.map(([k, v]) => (
            <div class="kv" key={k}>
              <span>
                {EXPENSE_LABELS[k as ExpenseCat]} {!OPERATING.includes(k as ExpenseCat) && <Chip>investissement</Chip>}
              </span>
              <b class="neg">{fmtMoney(v ?? 0)}</b>
            </div>
          ))}
          {b.olderExpense > 0 && (
            <div class="kv">
              <span>Avant le jour {b.from}, sans détail</span>
              <b class="neg">{fmtMoney(b.olderExpense)}</b>
            </div>
          )}
          {invested && !b.olderExpense && (
            <div class="kv sub">
              <span>dont fonctionnement</span>
              <b>{fmtMoney(opT)}</b>
            </div>
          )}
          <div class="kv total">
            <span>Total</span>
            <b class="neg">{euros(b.spent)}</b>
          </div>
        </section>
      </div>

      {(placed > 0 || back > 0) && (
        <section class="bk-card fin">
          <h5>
            Placements <small>{when}</small>
          </h5>
          <div class="kv">
            <span>Argent placé</span>
            <b>{fmtMoney(placed)}</b>
          </div>
          <div class="kv">
            <span>Placements récupérés</span>
            <b>{fmtMoney(back)}</b>
          </div>
          <small class="muted">Placer n’est pas dépenser : cet argent est toujours à vous. Seuls les gains, les pertes et les frais entrent dans le résultat de la ferme.</small>
        </section>
      )}

      {(borrowed > 0 || repaid > 0) && (
        <section class="bk-card fin">
          <h5>
            Financement <small>{when}</small>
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
  const [paying, setPaying] = useState<number | null>(null);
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
          Échéances prélevées chaque nuit, même à découvert. Une pause de 3 ou 7 jours est possible une fois par prêt (les intérêts courent). Remboursement anticipé sans frais, en tout ou en partie, autant de fois que vous voulez.
        </p>
      </section>

      <section class="loan-list">
        <h5>Mes prêts en cours</h5>
        {s.loans.length === 0 ? (
          <p class="hint">Aucun prêt en cours.</p>
        ) : (
          s.loans.map((l) => {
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
                <Bar value={l.principal - l.capitalLeft} max={l.principal} tone="blue" thin />
                <div class="loan-meta">
                  <span>
                    Capital restant <b>{fmtMoney(l.capitalLeft)}</b>
                  </span>
                  <span>
                    Intérêts à venir <b>{fmtMoney(l.interestLeft)}</b>
                  </span>
                  <span>
                    Échéance <b>{fmtMoney(l.daily)}</b> / nuit · {l.paid}/{l.days} payées
                  </span>
                </div>
                <div class="loan-actions">
                  <Btn small block kind={paying === l.id ? 'ghost' : 'primary'} disabled={s.money < BANK.minRepay} title={s.money < BANK.minRepay ? 'Pas assez d’argent sur le compte' : 'Choisissez le montant, autant de fois que vous voulez'} onClick={() => setPaying(paying === l.id ? null : l.id)}>
                    {paying === l.id ? 'Fermer' : 'Rembourser une partie'}
                  </Btn>
                  {paying === l.id && s.money >= BANK.minRepay && <Repay loan={l} />}
                  <Btn small block kind="soft" disabled={s.money < l.capitalLeft} title={s.money < l.capitalLeft ? `Il faut ${fmtMoney(l.capitalLeft)} sur le compte` : `Économise ${fmtMoney(l.interestLeft)} d’intérêts`} onClick={() => game.act(() => repayLoan(s, l.id), 'coin')}>
                    Tout rembourser<em>{fmtMoney(l.capitalLeft)}</em>
                  </Btn>
                  {!l.paused &&
                    BANK.pauses.map((d) => (
                      <Btn key={d} small kind="ghost" title={`Aucune échéance pendant ${d} jours ; les intérêts courent (+${fmtMoney(pauseCost(l, d))}), répartis ensuite sur les échéances restantes`} onClick={() => game.act(() => pauseLoan(s, l.id, d))}>
                        <Icon name="pauseCircle" size={14} /> Pause {d} j<em>+{fmtMoney(pauseCost(l, d))}</em>
                      </Btn>
                    ))}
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

/** Rembourser la part de capital qu'on veut : le montant, et ce que devient le prêt. */
function Repay({ loan }: { loan: Loan }) {
  const game = useGame();
  const s = game.state;
  // le plus qu'on puisse rendre : tout le capital, ou ce qu'il y a sur le compte (en euros entiers)
  const all = s.money >= loan.capitalLeft;
  const max = all ? loan.capitalLeft : Math.floor(s.money / 100) * 100;
  const [want, setWant] = useState(() => Math.max(BANK.minRepay, Math.round(loan.capitalLeft / 200) * 100));
  const amount = Math.max(Math.min(BANK.minRepay, max), Math.min(max, want));
  const q = quoteRepay(loan, amount);
  const top = Math.ceil(max / 100);
  const nudge = Math.max(1, Math.round(top / 20)) * 100;
  const part = (f: number) => Math.max(BANK.minRepay, Math.round((loan.capitalLeft * f) / 100) * 100);
  const presets: Array<[string, number]> = [
    ['Un quart', part(0.25)],
    ['La moitié', part(0.5)],
    [all ? 'Tout' : 'Maximum', max],
  ];
  return (
    <div class="repay">
      <b>Combien voulez-vous rembourser ?</b>
      <div class="rp-row">
        <button class="step" aria-label="Diminuer" disabled={amount <= BANK.minRepay} onClick={() => setWant(Math.max(BANK.minRepay, amount - nudge))}>
          −
        </button>
        <label class="rp-field">
          <NumField label="Capital à rembourser, en euros" value={amount / 100} min={1} max={top} set={(n) => setWant(n * 100)} />
          <span>€</span>
        </label>
        <button class="step" aria-label="Augmenter" disabled={amount >= max} onClick={() => setWant(Math.min(max, amount + nudge))}>
          +
        </button>
      </div>
      <Slider label="Capital à rembourser" min={1} max={Math.max(2, top)} step={1} value={Math.ceil(amount / 100)} disabled={top <= 1} onInput={(n) => setWant(n * 100)} />
      <div class="lf-presets" style={{ '--n': presets.length } as never}>
        {presets.map(([label, v]) => (
          <button key={label} class={v === amount ? 'on' : ''} disabled={v > max} onClick={() => setWant(v)}>
            {label}
          </button>
        ))}
      </div>
      <div class="rp-after">
        <div class="kv">
          <span>Capital restant</span>
          <b>{fmtMoney(q.capitalLeft)}</b>
        </div>
        <div class="kv">
          <span>Échéance par nuit</span>
          <b>
            <s>{fmtMoney(loan.daily)}</s> {q.capitalLeft ? fmtMoney(q.daily) : 'terminé'}
          </b>
        </div>
        <div class="kv">
          <span>Intérêts économisés</span>
          <b class="pos">{fmtMoney(q.saved)}</b>
        </div>
      </div>
      <Btn kind="primary" block onClick={() => game.act(() => repayPart(s, loan.id, amount), 'coin')}>
        Rembourser {fmtMoney(q.pay)}
      </Btn>
    </div>
  );
}
