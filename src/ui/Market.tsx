import { useState } from 'preact/hooks';
import { BIRD_ORDERS, EGG_ORDER, EGG_TYPES, GRADES, MARKET, RARE, TIME, UNLOCKS } from '../config/balance';
import { BREEDS } from '../config/breeds';
import { currentDay } from '../sim/core';
import { farmLevel, fmtMoney, today } from '../sim/economy';
import { oldestLot } from '../sim/eggs';
import {
  acceptContract,
  buyProbability,
  cancelContract,
  cancelOrder,
  canDeliver,
  customersPerDay,
  dailyProduction,
  declineContract,
  declineOrder,
  deliverContractNow,
  estimatedDemand,
  lostToday,
  maxContracts,
  maxOrders,
  palletsLeft,
  palletsPerDay,
  queueLength,
  refPrice,
  sellPallet,
  sellWholesale,
  setPrice,
  standCounters,
  wholesaleQuote,
  goldBuyChance,
  goldDemand,
  goldPrice,
  sellGoldEggs,
  sellLegendEggs,
  setGoldMarkup,
  GOLD_MARKUP,
} from '../sim/market';
import { eggRefNow, goldCollectorValue, goldEggValue, goldEurPerGram, monthLabel, phoenixEggValue, realMarkets } from '../sim/realMarkets';
import { MARKETS } from '../config/balance';
import { lvl, stand, storedCount } from '../sim/queries';
import { BUILDINGS } from '../config/buildings';
import * as A from '../sim/actions';
import type { Shipment } from '../game';
import type { EggType, GameState, Order } from '../sim/types';
import { Btn, Icon, n1, useGame } from './common';
import { HistoryChart } from './Charts';
import { OrderShipping, StockEggs } from './Shipping';
import { DealersTab, ParcelLocked, PetShopTab, ShopLocked } from './PetShop';
import { birdOrdersOpen, truckParcelOwned } from '../sim/petshop';
import { birdPortrait, coinsThumb, contractThumb, eggPairThumb, eggPortrait, gearsThumb, palletThumb, parcelBoxThumb, saleScene, standThumb, starThumb, truckThumb } from '../render/pageThumbs';
import { buildingThumb } from '../render/thumbs';
import { Fig, Figs, Page, Pic, Slider, euros, int, type PageTab } from './Page';

function visibleTypes(s: GameState): EggType[] {
  const set = new Set<EggType>();
  for (const h of s.hens) set.add(BREEDS[h.breed].egg);
  for (const l of s.lots) set.add(l.type);
  if (set.size === 0) set.add('roux');
  return EGG_ORDER.filter((t) => set.has(t));
}

export function MarketPanel() {
  const game = useGame();
  const s = game.state;
  const lvl = farmLevel(s);
  const tab = game.panelTab ?? 'stand';
  const offers = s.orders.filter((o) => o.status === 'offer').length;
  const coffers = s.contracts.filter((c) => c.status === 'offer').length;
  const birdOffers = s.birdOrders.filter((o) => o.status === 'offer').length;
  const petOpen = s.buildings.some((b) => b.type === 'petshop') || (lvl >= BIRD_ORDERS.reqLevel && truckParcelOwned(s));
  const waiting = s.orders.filter((o) => o.status === 'active').length;
  const signed = s.contracts.filter((c) => c.status === 'active').length;
  const several = (n: number, one: string, many = `${one}s`) => `${int(n)} ${n > 1 ? many : one}`;
  const sub: Record<string, string> = {
    stand: `Étal ouvert de ${TIME.SHOP_OPEN} h à ${TIME.SHOP_CLOSE} h`,
    coop: 'Vente immédiate, à prix de gros',
    orders: `${several(waiting, 'commande')} en attente, ${several(offers, 'offre')}`,
    contracts: `${several(signed, 'contrat actif', 'contrats actifs')}, ${several(coffers, 'proposition')}`,
    auto: 'Le surplus part tout seul à la coopérative',
    pets: 'Vos volailles en trop, vendues aux clients',
    dealers: `${several(birdOffers, 'offre')} de revendeurs`,
  };
  const level = stand(s)?.level ?? 1;
  const tabs: PageTab[] = [
    { id: 'stand', label: 'Étal (vente directe)', pic: standThumb },
    { id: 'coop', label: 'Coopérative', pic: palletThumb, locked: lvl < UNLOCKS.wholesale },
    { id: 'orders', label: 'Commandes', pic: parcelBoxThumb, locked: lvl < UNLOCKS.orders, badge: offers },
    { id: 'contracts', label: 'Contrats', pic: contractThumb, locked: lvl < UNLOCKS.contracts, badge: coffers },
    { id: 'auto', label: 'Automatisation', pic: gearsThumb, locked: lvl < UNLOCKS.autoWholesale },
    { id: 'pets', label: 'Poules pondeuses', pic: () => birdPortrait({ breed: 'rousse' }), locked: !petOpen },
    { id: 'dealers', label: 'Revendeurs', pic: truckThumb, locked: !birdOrdersOpen(s), badge: birdOffers },
  ];
  return (
    <Page
      id="market"
      title="Ventes"
      sub={tabs.find((t) => t.id === tab)?.locked ? 'Pas encore débloqué' : sub[tab]}
      art={{ id: `sale:${level}`, of: () => saleScene(level) }}
      tabs={tabs}
      tab={tab}
      onTab={(t) => {
        game.panelTab = t;
        game.changed();
      }}
    >
      {tab === 'stand' && <StandTab />}
      {tab === 'coop' && (lvl >= UNLOCKS.wholesale ? <CoopTab /> : <Locked level={UNLOCKS.wholesale} what="La coopérative rachète vos œufs instantanément, à prix de gros." />)}
      {tab === 'orders' && (lvl >= UNLOCKS.orders ? <OrdersTab /> : <Locked level={UNLOCKS.orders} what="Des commerçants passent des commandes ponctuelles bien payées." />)}
      {tab === 'contracts' && (lvl >= UNLOCKS.contracts ? <ContractsTab /> : <Locked level={UNLOCKS.contracts} what="Des contrats de livraison quotidienne assurent un revenu régulier." />)}
      {tab === 'auto' && (lvl >= UNLOCKS.autoWholesale ? <AutoTab /> : <Locked level={UNLOCKS.autoWholesale} what="Vendez automatiquement le surplus au-delà d’un seuil de stock." />)}
      {tab === 'pets' && (petOpen ? <PetShopTab /> : lvl < BIRD_ORDERS.reqLevel ? <Locked level={BIRD_ORDERS.reqLevel} what="Construisez une vente de poules pondeuses à droite du parking pour vendre vos poules et vos oies en trop." /> : <ParcelLocked what="La vente de poules pondeuses se construit une fois cette parcelle achetée." />)}
      {tab === 'dealers' && (birdOrdersOpen(s) ? <DealersTab /> : lvl < BIRD_ORDERS.reqLevel ? <Locked level={BIRD_ORDERS.reqLevel} what="Des revendeurs et des associations vous commandent des poules et des oies : un camion vient les chercher." /> : !truckParcelOwned(s) ? <ParcelLocked what="Le camion des revendeurs n’entre que par le chemin de terre qui mène à cette parcelle." /> : <ShopLocked />)}
    </Page>
  );
}

function Locked({ level, what }: { level: number; what: string }) {
  return (
    <div class="locked-box">
      <div class="big">
        <Icon name="lock" size={30} />
      </div>
      <b>Débloqué au niveau {level}</b>
      <p>{what}</p>
    </div>
  );
}

function speedLabel(p: number) {
  if (p >= 0.75) return { t: 'Très rapide', c: 'good' };
  if (p >= 0.5) return { t: 'Rapide', c: 'good' };
  if (p >= 0.28) return { t: 'Normale', c: 'neutral' };
  if (p >= 0.1) return { t: 'Lente', c: 'warn' };
  return { t: 'Très lente', c: 'bad' };
}

function StandTab() {
  const game = useGame();
  const s = game.state;
  const types = visibleTypes(s);
  const stock = storedCount(s);
  const cashed = today(s).income.etal ?? 0;
  const queue = queueLength(s);
  const counters = standCounters(s);
  const lost = lostToday(s);
  const gold = s.goldEggs ?? 0;
  return (
    <>
      <Figs>
        <Fig pic={{ id: 'eggs', of: eggPairThumb }} label="En stock" value={`${int(stock)} œuf${stock >= 2 ? 's' : ''}`} />
        <Fig icon="team" label="Clients attendus" value={`≈ ${int(Math.round(customersPerDay(s)))} / jour`} />
        <Fig icon="basket" label="File d’attente" value={`${queue} en attente`} sub={`${counters} guichet${counters > 1 ? 's' : ''}`} />
        <Fig pic={{ id: 'coins', of: coinsThumb }} label="Encaissé aujourd’hui" value={euros(cashed)} />
        <Fig pic={{ id: 'star', of: starThumb }} label="Réputation" value={Math.round(s.reputation)} />
      </Figs>
      {lost > 0 && (
        <p class="hint warn">
          {lost} client{lost > 1 ? 's sont repartis' : ' est reparti'} sans rien acheter aujourd’hui, lassé{lost > 1 ? 's' : ''} d’attendre. Un vendeur à l’étal ouvre un guichet de plus et sert plus vite ; la Boutique de la ferme a deux guichets.
        </p>
      )}
      <div class="price-list" data-tut="prices">
        {((s.legendEggs ?? 0) > 0 || s.hens.some((h) => h.legendary)) && <LegendEggCard />}
        {(gold > 0 || s.hens.some((h) => h.golden)) && <GoldPriceCard />}
        {types.map((t) => (
          <PriceCard key={t} type={t} />
        ))}
      </div>
      <StandCard />
      <MarketChart types={types} />
      <PriceGuide />
    </>
  );
}

/** Couleurs des courbes du marché (les teintes réelles des œufs blancs ou crème seraient illisibles). */
const EGG_LINE: Record<EggType, string> = { phenix: '#e8488a', roux: '#c46a32', blanc: '#7d8ea6', creme: '#d6a43a', mini: '#a985c9', bleu: '#3a9cc0', chocolat: '#6b3f24', oie: '#7f95a8', or: '#d4a017' };

/** Cours de l'œuf au fil des jours (prix de référence du marché, pour chaque type produit). */
function MarketChart({ types }: { types: EggType[] }) {
  const game = useGame();
  const s = game.state;
  // historique enregistré chaque jour, plus le cours du moment
  const hist = [...(s.market.history ?? [])];
  const now = { d: currentDay(s), p: EGG_ORDER.map((t) => refPrice(s, t)) };
  if (!hist.length || hist[hist.length - 1].d !== now.d) hist.push(now);
  else hist[hist.length - 1] = now;
  const shown = hist.slice(-28);
  const series = types.map((t) => ({ label: EGG_TYPES[t].short, color: EGG_LINE[t], values: shown.map((h) => h.p[EGG_ORDER.indexOf(t)] ?? null) }));
  return (
    <section class="chart-card">
      <div class="cc-head">
        <b>Cours de l’œuf</b>
        <small>prix du marché, {shown.length > 1 ? `${shown.length} derniers jours` : 'aujourd’hui'} · il monte doucement en automne et en hiver</small>
      </div>
      <HistoryChart days={shown.map((h) => h.d)} series={series} format={(v) => fmtMoney(Math.round(v))} />
    </section>
  );
}

/** L'étal lui-même : niveau, clientèle, et son amélioration (sur la même page que les prix). */
function StandCard() {
  const game = useGame();
  const s = game.state;
  const b = stand(s);
  if (!b) return null;
  const def = BUILDINGS.stand;
  const L = lvl(b);
  const next = def.levels[b.level];
  const up = A.checkUpgrade(s, b.id);
  const fr = (v?: number) => (v ?? 0).toLocaleString('fr-FR');
  return (
    <section class="stand-card">
      <img src={buildingThumb('stand', b.level)} alt="" />
      <div class="sc-main">
        <div class="sc-head">
          <b>{L.name}</b>
          <span class="pill">
            Niveau {b.level}/{def.levels.length}
          </span>
        </div>
        <span>
          {fr(L.flow)} client{(L.flow ?? 0) >= 2 ? 's' : ''} / heure · paniers ×{fr(L.qtyMult)} · entretien {fmtMoney(L.upkeep)} / jour
        </span>
        {next ? (
          <ul>
            <li>
              Clients {fr(L.flow)} → <b>{fr(next.flow)}</b> / heure
            </li>
            <li>
              Paniers ×{fr(L.qtyMult)} → <b>×{fr(next.qtyMult)}</b>
            </li>
            {next.perk && <li>{next.perk}</li>}
          </ul>
        ) : (
          <small class="muted">Votre étal est au plus haut niveau.</small>
        )}
      </div>
      {next && (
        <div class="sc-act">
          <small>{next.name}</small>
          <Btn kind="primary" disabled={!up.ok} title={up.reason} onClick={() => game.act(() => A.upgrade(s, b.id), 'build')}>
            {up.ok || up.reason === 'Fonds insuffisants' ? `Améliorer · ${fmtMoney(next.cost)}` : up.reason}
          </Btn>
          {!up.ok && up.reason === 'Fonds insuffisants' && <small class="muted">Il manque {fmtMoney(next.cost - s.money)}</small>}
        </div>
      )}
    </section>
  );
}

/**
 * L'œuf d'or exposé sur l'étal : on fixe son prix comme les autres (prix doux : il part vite ; prix
 * fort : il attend l'amateur), ou on le cède tout de suite au collectionneur, moins cher.
 */
/** Les œufs légendaires ramassés : on les voit, et le collectionneur les achète à leur prix. */
function LegendEggCard() {
  const game = useGame();
  const s = game.state;
  const n = s.legendEggs ?? 0;
  const hens = s.hens.filter((h) => h.legendary && !h.young).length;
  return (
    <div class="pcard2 gold legend">
      <EggPhoto type="phenix" />
      <div class="pc-main">
        <div class="pc-top">
          <b>Œuf légendaire</b>
          <span class="tag">Légendaire</span>
          <small>
            {n} en réserve · ne s’abîme jamais
          </small>
        </div>
        <small class="pc-foot">
          {hens ? `La poule légendaire en pond un tous les ${Math.round(1 / RARE.phoenixEggsPerDay)} jours environ.` : 'La poule légendaire n’est plus là.'} Seul le collectionneur peut se les offrir.
        </small>
        <div class="row-btns">
          <Btn small kind="primary" disabled={n <= 0} onClick={() => game.act(() => sellLegendEggs(s, 1), 'coin')}>
            Vendre un œuf · {fmtMoney(phoenixEggValue())}
          </Btn>
          {n > 1 && (
            <Btn small kind="ghost" onClick={() => game.act(() => sellLegendEggs(s), 'coin')}>
              Tout vendre · {fmtMoney(n * phoenixEggValue())}
            </Btn>
          )}
        </div>
      </div>
      <div class="pc-price">
        <b>{euros(phoenixEggValue())}</b>
        <small>par œuf</small>
        <span class="mkt">Prix du collectionneur</span>
      </div>
    </div>
  );
}

function GoldPriceCard() {
  const game = useGame();
  const s = game.state;
  const gold = s.goldEggs ?? 0;
  const price = goldPrice(s);
  const ref = goldEggValue();
  const collector = goldCollectorValue();
  const markup = s.goldMarkup ?? 1;
  const mk = realMarkets();
  const chance = goldBuyChance(s, price) / RARE.goldCustomerShare;
  const sp = speedLabel(chance);
  const demand = goldDemand(s, price);
  const hens = s.hens.filter((h) => h.golden && !h.young).length;
  const set = (v: number) => {
    setGoldMarkup(s, v);
    game.changed();
  };
  const presets: Array<[string, number]> = [
    ['Écouler', 0.7],
    ['Cours', 1],
    ['Prestige', 1.6],
  ];
  return (
    <div class="pcard2 gold">
      <EggPhoto type="or" />
      <div class="pc-main">
        <div class="pc-top">
          <b>Œuf d’or</b>
          <span class="tag">Rarissime</span>
          <small>
            {gold} exposé{gold > 1 ? 's' : ''} sur l’étal · ne s’abîme jamais
          </small>
        </div>
        <div class="pc-slider">
          <button class="step" onClick={() => set(markup - 0.05)} title="−5 % du cours">
            −
          </button>
          <Slider label="Prix de l’œuf d’or" min={GOLD_MARKUP.min} max={GOLD_MARKUP.max} step={0.05} value={markup} onInput={set} mark={1} />
          <button class="step" onClick={() => set(markup + 0.05)} title="+5 % du cours">
            +
          </button>
        </div>
        <div class={`pc-accept ${sp.c}`}>
          <span class="acc">
            <i style={{ width: `${Math.round(Math.min(1, chance) * 100)}%` }} />
          </span>
          <em>
            {Math.round(Math.min(1, chance) * 100)} % des amateurs craquent · vente {sp.t.toLowerCase()}
          </em>
        </div>
        <small class="pc-foot">
          Indexé sur le vrai cours de l’or : {Math.round(mk.goldUsdOz).toLocaleString('fr-FR')} $ l’once, soit {n1(goldEurPerGram())} € le gramme · un œuf d’or contient {MARKETS.goldEggGrams} g d’or
          {mk.live ? '' : ' · cours hors ligne (dernier relevé)'}
        </small>
        <small class="pc-foot">
          Ventes ≈ {n1(demand)} / jour à ce prix · {hens ? `${hens} poule${hens > 1 ? 's' : ''} aux œufs d’or ≈ ${n1(hens * RARE.goldEggsPerDay)} œuf / jour` : 'la poule dorée est encore poussine'} · valeur exposée {fmtMoney(gold * price)}
        </small>
        <div class="row-btns">
          <Btn small kind="ghost" disabled={gold <= 0} onClick={() => game.act(() => sellGoldEggs(s), 'coin')} title="Vente immédiate et garantie, mais moins chère qu’à l’étal">
            Tout céder au collectionneur · {fmtMoney(collector)} pièce{gold > 0 ? ` (${fmtMoney(gold * collector)})` : ''}
          </Btn>
        </div>
      </div>
      <div class="pc-price">
        <b>{euros(price)}</b>
        <small>par œuf</small>
        <span class="mkt">
          Cours du jour {fmtMoney(ref)} · {Math.round(markup * 100)} %
        </span>
        <div class="seg">
          {presets.map(([label, v]) => (
            <button key={label} class={Math.abs(markup - v) < 0.001 ? 'on' : ''} onClick={() => set(v)}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Comment lire les prix : valeur de l'œuf (indexée sur l'inflation réelle), marché du jour, votre prix. */
function PriceGuide() {
  const m = realMarkets();
  const since = m.eggIndex / 100 - 1;
  const pc = (r: number) => `${r >= 0 ? '+' : '−'}${Math.abs(r * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;
  return (
    <div class="price-guide">
      <div>
        <b>Valeur de l’œuf</b>
        <p>
          Son prix de 2025, indexé sur la hausse réelle du prix des œufs en France : {pc(since)} depuis 2025, {pc(m.eggInflation)} sur un an
          (Eurostat, {monthLabel(m.pricePeriod)}{m.live ? '' : ', dernier relevé'}).
        </p>
      </div>
      <div>
        <b>Marché du jour</b>
        <p>Ce que les clients trouvent normal de payer aujourd’hui : la valeur de l’œuf, selon la saison et la tendance du moment.</p>
      </div>
      <div>
        <b>Votre prix</b>
        <p>
          Sous le marché, les œufs partent vite ; au-dessus, vous gagnez plus par œuf, si les clients suivent. Les villageois passent de {TIME.SHOP_OPEN} h à{' '}
          {TIME.SHOP_CLOSE} h.
        </p>
      </div>
    </div>
  );
}

function PriceCard({ type }: { type: EggType }) {
  const game = useGame();
  const s = game.state;
  const def = EGG_TYPES[type];
  const ref = refPrice(s, type);
  const value = eggRefNow(type);
  const price = s.prices[type];
  const lot = oldestLot(s, type);
  const p = buyProbability(s, type, price, lot?.grade ?? 'A', lot?.freshness ?? 90);
  const share = def.specialty ? p / MARKET.gourmetShare : p;
  const sp = speedLabel(share);
  const demand = estimatedDemand(s, type, price);
  const prod = dailyProduction(s, type);
  const stock = storedCount(s, type);
  const trend = s.market.trend[type] ?? 1;
  const set = (v: number) => {
    setPrice(s, type, v);
    game.changed();
  };
  const min = Math.round(value * 0.4);
  const max = Math.round(value * 2.5);
  const presets: Array<[string, number]> = [
    ['Écouler', Math.round(ref * 0.85)],
    ['Marché', ref],
    ['Premium', Math.round(ref * 1.2)],
  ];
  return (
    <div class={`pcard2 egg-${type}`}>
      <EggPhoto type={type} />
      <div class="pc-main">
        <div class="pc-top">
          <b>{def.name}</b>
          {def.specialty && <span class="tag">Gourmets</span>}
          <small>
            {stock} en stock{lot ? ` · ${GRADES[lot.grade].name} · fraîcheur ${Math.round(lot.freshness)} %` : ''}
          </small>
        </div>
        <div class="pc-slider">
          <button class="step" onClick={() => set(price - 5)} title="−0,05 €">
            −
          </button>
          <Slider label={`Prix : ${def.name}`} min={min} max={max} step={5} value={price} onInput={set} mark={ref} />
          <button class="step" onClick={() => set(price + 5)} title="+0,05 €">
            +
          </button>
        </div>
        <div class={`pc-accept ${sp.c}`}>
          <span class="acc">
            <i style={{ width: `${Math.round(Math.min(1, share) * 100)}%` }} />
          </span>
          <em>
            {Math.round(Math.min(1, share) * 100)} % des {def.specialty ? 'gourmets' : 'clients'} achètent · vente {sp.t.toLowerCase()}
          </em>
        </div>
        <small class="pc-foot">
          Demande ≈ {Math.round(demand)} / jour · votre production ≈ {n1(prod)} / jour · valeur du stock {fmtMoney(stock * price)}
        </small>
      </div>
      <div class="pc-price">
        <b>{euros(price)}</b>
        <small>votre prix, par œuf</small>
        <dl class="pc-ref">
          <div title="Prix de 2025 indexé sur la hausse réelle du prix des œufs en France">
            <dt>Valeur de l’œuf</dt>
            <dd>{fmtMoney(value)}</dd>
          </div>
          <div title="Ce que les clients trouvent normal de payer aujourd’hui (saison et tendance)">
            <dt>Marché du jour</dt>
            <dd class={trend > 1.02 ? 'up' : trend < 0.98 ? 'down' : ''}>
              {fmtMoney(ref)} {trend > 1.02 ? '▲' : trend < 0.98 ? '▼' : ''}
            </dd>
          </div>
        </dl>
        <div class="seg">
          {presets.map(([label, v]) => (
            <button key={label} class={price === v ? 'on' : ''} onClick={() => set(v)}>
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function CoopTab() {
  const game = useGame();
  const s = game.state;
  const types = EGG_ORDER.filter((t) => storedCount(s, t) > 0);
  const lvl = farmLevel(s);
  const open = lvl >= UNLOCKS.pallets;
  const left = palletsLeft(s);
  const full = EGG_ORDER.filter((t) => storedCount(s, t) >= MARKET.palletSize);
  return (
    <>
      <p class="hint">La coopérative achète immédiatement n’importe quelle quantité, mais à environ {Math.round(MARKET.wholesaleFactor * 100)} % du prix du marché (selon catégorie et fraîcheur). Pratique pour libérer du stock ou renflouer la trésorerie.</p>
      {types.length === 0 && <p class="empty">Aucun œuf en stock à vendre.</p>}
      {types.map((t) => (
        <CoopRow key={t} type={t} />
      ))}
      <div class={`auto-box ${open ? '' : 'locked'}`}>
        <div class="ab-head">
          <b>Vente en volume : palettes de {MARKET.palletSize} œufs</b>
          <small>{open ? `${left} restante${left > 1 ? 's' : ''} aujourd’hui` : `Débloqué au niveau ${UNLOCKS.pallets}`}</small>
        </div>
        <p class="hint">Centrale d’achat : {Math.round(MARKET.palletFactor * 100)} % du prix du marché, maximum {palletsPerDay(s)} palettes par jour (davantage aux niveaux supérieurs).</p>
        {full.length > 0 ? (
          <div class="actions">
            {full.map((t) => (
              <Btn key={t} kind="primary" disabled={!open || left <= 0} onClick={() => game.act(() => ({ ok: sellPallet(s, t) > 0, reason: 'Vente impossible' }), 'coin')}>
                Palette {EGG_TYPES[t].short} · {fmtMoney(wholesaleQuote(s, t, MARKET.palletSize, MARKET.palletFactor).total)}
              </Btn>
            ))}
          </div>
        ) : (
          open && <p class="hint">Il faut {MARKET.palletSize} œufs d’une même sorte en stock pour remplir une palette.</p>
        )}
      </div>
    </>
  );
}

function CoopRow({ type }: { type: EggType }) {
  const game = useGame();
  const s = game.state;
  const stock = storedCount(s, type);
  const [qty, setQty] = useState(stock);
  const q = Math.min(qty, stock);
  const quote = wholesaleQuote(s, type, q);
  return (
    <div class={`price-row egg-${type}`}>
      <EggPhoto type={type} />
      <div class="pr-head">
        <b>{EGG_TYPES[type].name}</b>
        <span class="pr-stock">{int(stock)} en stock</span>
      </div>
      <div class="pr-ctrl">
        <Slider label={`Nombre d’œufs à vendre : ${EGG_TYPES[type].name}`} min={0} max={stock} step={1} value={q} onInput={setQty} />
        <div class="pr-price">
          <b>{int(q)}</b>
          <small>œuf{q >= 2 ? 's' : ''}</small>
        </div>
        <Btn kind="primary" disabled={q <= 0} onClick={() => game.act(() => ({ ok: sellWholesale(s, type, q) > 0, reason: 'Stock insuffisant' }), 'coin')}>
          Vendre · {fmtMoney(quote.total)}
        </Btn>
      </div>
      <small class="muted">Soit {q > 0 ? fmtMoney(Math.round(quote.total / q)) : '—'} par œuf (étal : {fmtMoney(s.prices[type])})</small>
    </div>
  );
}

/** L'œuf d'une carte de prix, en grand. */
const EggPhoto = ({ type }: { type: EggType }) => (
  <span class="pc-photo">
    <Pic id={`egg:${type}`} of={() => eggPortrait(type)} />
  </span>
);

/** L'œuf demandé, en photo devant la commande. */
const EggPic = ({ type }: { type: EggType }) => (
  <span class={`o-pic egg-${type}`}>
    <Pic id={`egg:${type}`} of={() => eggPortrait(type)} />
  </span>
);

/** Bouton à deux temps : un premier clic arme, un second confirme (annulé au bout de 4 s). */
function TwoStep({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(0);
  const live = armed > 0 && performance.now() - armed < 4000;
  return (
    <Btn
      kind={live ? 'danger' : 'ghost'}
      small
      onClick={() => {
        if (live) {
          setArmed(0);
          onConfirm();
        } else {
          setArmed(performance.now());
          setTimeout(() => setArmed((a) => (a && performance.now() - a >= 3990 ? 0 : a)), 4000);
        }
      }}
    >
      {live ? confirm : label}
    </Btn>
  );
}

function OrdersTab() {
  const game = useGame();
  const s = game.state;
  const day = currentDay(s);
  // une commande qui part garde sa place dans la liste, le temps de la voir s'en aller
  const leaving = (id: number, from: Shipment['from']) => game.shipments.find((x) => x.id === id && x.from === from);
  const active = s.orders.filter((o) => o.status === 'active' || leaving(o.id, 'active'));
  const offers = s.orders.filter((o) => o.status === 'offer' || leaving(o.id, 'offer'));
  const what = (o: Order) => (
    <>
      {int(o.qty)} × {EGG_TYPES[o.type].short} ({o.minGrade === 'extra' ? 'Extra' : 'cat. A min.'}) à {fmtMoney(o.unitPrice)}
    </>
  );
  const waiting = active.filter((o) => o.status === 'active').length;
  return (
    <>
      <p class="hint">
        Les commandes paient mieux que l’étal. Si les œufs sont en stock, elles partent dès que vous acceptez ; sinon, elles se livrent d’elles-mêmes dès que le stock suffit. Annuler une commande acceptée coûte un peu de réputation, un retard davantage.
        Maximum {maxOrders(s)} commandes en attente (davantage aux niveaux supérieurs).
      </p>
      <h5>En cours ({waiting})</h5>
      {active.length === 0 && <p class="empty">Aucune commande en attente.</p>}
      {active.map((o) => {
        const sh = leaving(o.id, 'active');
        if (sh) return <OrderShipping key={o.id} sh={sh} />;
        return (
          <div class="order" key={o.id}>
            <EggPic type={o.type} />
            <div class="o-main">
              <b>{o.client}</b>
              <span>{what(o)}</span>
              <StockEggs type={o.type} have={storedCount(s, o.type, o.minGrade)} qty={o.qty} />
              <small class={o.deadlineDay - day <= 0 ? 'neg' : ''}>Partira toute seule dès que le stock suffit, avant la fin du jour {o.deadlineDay}</small>
            </div>
            <div class="o-side">
              <b>{euros(o.qty * o.unitPrice)}</b>
              <div class="row-btns">
                <TwoStep label="Annuler" confirm="Confirmer l’annulation" onConfirm={() => game.act(() => cancelOrder(s, o.id))} />
                {canDeliver(s, o) && (
                  <Btn kind="primary" small onClick={() => game.ship(o.id)}>
                    Livrer
                  </Btn>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <h5>Offres ({offers.filter((o) => o.status === 'offer').length})</h5>
      {offers.length === 0 && <p class="empty">Pas de nouvelle offre. Il en arrive chaque matin.</p>}
      {offers.map((o) => {
        const sh = leaving(o.id, 'offer');
        if (sh) return <OrderShipping key={o.id} sh={sh} />;
        const ready = canDeliver(s, o);
        return (
          <div class="order offer" key={o.id}>
            <EggPic type={o.type} />
            <div class="o-main">
              <b>{o.client}</b>
              <span>
                {what(o)} <em class="pos">+{Math.round((o.unitPrice / refPrice(s, o.type) - 1) * 100)} %</em>
              </span>
              <StockEggs type={o.type} have={storedCount(s, o.type, o.minGrade)} qty={o.qty} />
              <small>
                À livrer avant la fin du jour {o.deadlineDay} · offre valable jusqu’au jour {o.offerUntilDay}
              </small>
            </div>
            <div class="o-side">
              <b>{euros(o.qty * o.unitPrice)}</b>
              <div class="row-btns">
                <Btn kind="ghost" small onClick={() => game.act(() => declineOrder(s, o.id))}>
                  Refuser
                </Btn>
                <Btn kind="primary" small onClick={() => game.takeOrder(o.id)}>
                  {ready ? 'Accepter et livrer' : 'Accepter'}
                </Btn>
              </div>
            </div>
          </div>
        );
      })}
    </>
  );
}

function ContractsTab() {
  const game = useGame();
  const s = game.state;
  const active = s.contracts.filter((c) => c.status === 'active');
  const offers = s.contracts.filter((c) => c.status === 'offer');
  return (
    <>
      <p class="hint">
        Chaque jour, les œufs prévus partent d’eux-mêmes dès qu’ils sont en stock ; à {TIME.CONTRACT_HOUR} h, ce qui manque est compté. Œufs manquants = pénalité et perte de réputation. Un contrat peut être résilié
        contre une journée de pénalité. Contrats simultanés : {maxContracts(s)} (un de plus tous les deux niveaux après le niveau 10).
      </p>
      <h5>Actifs ({active.length})</h5>
      {active.length === 0 && <p class="empty">Aucun contrat actif.</p>}
      {active.map((c) => (
        <div class="order" key={c.id}>
          <EggPic type={c.type} />
          <div class="o-main">
            <b>{c.client}</b>
            <span>
              {int(c.qtyPerDay)} {EGG_TYPES[c.type].short}/jour à {fmtMoney(c.unitPrice)}
            </span>
            <small>
              {c.days - c.daysLeft}/{c.days} jours · {int(c.delivered)} livré{c.delivered > 1 ? 's' : ''}
              {c.missed ? ` · ${int(c.missed)} manqué${c.missed > 1 ? 's' : ''}` : ''}
            </small>
          </div>
          <div class="o-side">
            <b>{euros(c.qtyPerDay * c.unitPrice)}/j</b>
            <small class={storedCount(s, c.type) >= c.qtyPerDay ? 'pos' : 'neg'}>
              Stock {storedCount(s, c.type)}
              {c.lastDay === currentDay(s) ? ' · livré aujourd’hui' : ''}
            </small>
            <div class="row-btns">
              <TwoStep label="Résilier" confirm="Confirmer (pénalité)" onConfirm={() => game.act(() => cancelContract(s, c.id))} />
              <Btn
                kind="primary"
                small
                disabled={c.lastDay === currentDay(s) || storedCount(s, c.type) < c.qtyPerDay}
                onClick={() => game.act(() => deliverContractNow(s, c.id), 'coin')}
              >
                Livrer aujourd’hui
              </Btn>
            </div>
          </div>
        </div>
      ))}
      <h5>Propositions ({offers.length})</h5>
      {offers.length === 0 && <p class="empty">Aucune proposition pour l’instant.</p>}
      {offers.map((c) => (
        <div class="order offer" key={c.id}>
          <EggPic type={c.type} />
          <div class="o-main">
            <b>{c.client}</b>
            <span>
              {int(c.qtyPerDay)} {EGG_TYPES[c.type].short}/jour pendant {c.days} jours à {fmtMoney(c.unitPrice)}
            </span>
            <small>
              Total {fmtMoney(c.qtyPerDay * c.unitPrice * c.days)} · production actuelle ≈ {n1(dailyProduction(s, c.type))}/j
            </small>
          </div>
          <div class="o-side">
            <div class="row-btns">
              <Btn kind="ghost" small onClick={() => game.act(() => declineContract(s, c.id))}>
                Refuser
              </Btn>
              <Btn kind="primary" small onClick={() => game.act(() => acceptContract(s, c.id))}>
                Signer
              </Btn>
            </div>
          </div>
        </div>
      ))}
    </>
  );
}

function AutoTab() {
  const game = useGame();
  const s = game.state;
  return (
    <div class="auto-box">
      <label>
        <input
          type="checkbox"
          checked={s.settings.autoWholesale}
          onChange={(e) => {
            s.settings.autoWholesale = (e.target as HTMLInputElement).checked;
            game.changed();
          }}
        />
        <b>Vendre automatiquement le surplus à la coopérative</b>
      </label>
      <div class="auto-row">
        <span>Garder au maximum</span>
        <input
          type="number"
          min={0}
          max={100000}
          value={s.settings.autoWholesaleThreshold}
          onChange={(e) => {
            s.settings.autoWholesaleThreshold = Math.max(0, Number((e.target as HTMLInputElement).value) || 0);
            game.changed();
          }}
        />
        <span>œufs en stock (les plus anciens partent en premier, vérifié chaque heure).</span>
      </div>
      <p class="hint">Conseil : gardez assez d’œufs pour l’étal, vos commandes et vos contrats.</p>
    </div>
  );
}
