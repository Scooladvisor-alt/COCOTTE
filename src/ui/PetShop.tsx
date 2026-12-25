// La vente de poules pondeuses (poules et oies en vente, au prix qu'on veut) et les commandes des revendeurs.
import { useState } from 'preact/hooks';
import { BIRD_ORDERS, BREEDING, HOUR, PETSHOP, TIME } from '../config/balance';
import { BREEDS, BREED_ORDER, isGoose } from '../config/breeds';
import { BUILDINGS, PET_POS } from '../config/buildings';
import * as A from '../sim/actions';
import { currentDay } from '../sim/core';
import { fmtMoney, today } from '../sim/economy';
import {
  acceptBirdOrder,
  birdPrice,
  buyPetAuto,
  sellerAutoOn,
  setPetPriority,
  togglePetAuto,
  birdWord,
  flockBlack,
  orderWord,
  putBlackOnSale,
  stockBlack,
  takeBlackBack,
  callTruck,
  cancelBirdOrder,
  cancelTruckCall,
  checkCallTruck,
  declineBirdOrder,
  flockOf,
  loadersAtTruck,
  orderLabel,
  orderStock,
  petBuyChance,
  petCustomersPerDay,
  petPrice,
  petRoom,
  petShopOf,
  priceBounds,
  setPetPrice,
  stockOf,
  stockBirds,
  suggestedPrice,
  firePetSeller,
  hirePetSeller,
  petKeep,
  petKeepGeese,
  setPetKeep,
  setPetKeepGeese,
  togglePetRestock,
  unstockBirds,
} from '../sim/petshop';
import { lvl } from '../sim/queries';
import { hasRole } from '../sim/workers';
import type { BreedId, BirdOrder } from '../sim/types';
import { buildingThumb } from '../render/thumbs';
import { birdPortrait, coinsThumb } from '../render/pageThumbs';
import { Btn, Icon, useGame } from './common';
import { BirdPic, Fig, Figs, Slider, euros, int } from './Page';

function speedOf(p: number) {
  if (p >= 0.75) return { t: 'part très vite', c: 'good' };
  if (p >= 0.5) return { t: 'part vite', c: 'good' };
  if (p >= 0.28) return { t: 'part normalement', c: 'neutral' };
  if (p >= 0.1) return { t: 'part lentement', c: 'warn' };
  return { t: 'trop cher : presque personne n’achète', c: 'bad' };
}

/** Il manque la parcelle du bout du chemin de terre. */
export function ParcelLocked({ what }: { what: string }) {
  const game = useGame();
  const key = BIRD_ORDERS.parcel;
  return (
    <div class="locked-box">
      <div class="big">
        <Icon name="map" size={30} />
      </div>
      <b>Achetez la parcelle {BIRD_ORDERS.parcelName}, tout en bas à droite</b>
      <p>{what} C’est là qu’arrive le chemin de terre : sans elle, pas de vente de poules.</p>
      <Btn
        kind="primary"
        onClick={() => {
          game.openPanel(null);
          game.select({ kind: 'parcel', key });
          game.renderer.focusOn(70, 20);
        }}
      >
        Voir la parcelle {BIRD_ORDERS.parcelName}
      </Btn>
    </div>
  );
}

/** Les revendeurs n'achètent que ce qui est en vente : il faut d'abord la boutique. */
export function ShopLocked() {
  return (
    <div class="locked-box">
      <div class="big">
        <Icon name="lock" size={30} />
      </div>
      <b>Construisez d’abord la vente de poules pondeuses</b>
      <p>Le camion des revendeurs ne prend que les volailles qui y sont en vente. Cliquez sur l’emplacement à droite du parking.</p>
    </div>
  );
}

function OpenCard() {
  const game = useGame();
  const L = BUILDINGS.petshop.levels[0];
  return (
    <div class="pet-open">
      <img src={buildingThumb('petshop', 1)} alt="" />
      <div>
        <h4>Pas encore de vente de poules pondeuses</h4>
        <p>{BUILDINGS.petshop.description}</p>
        <ul class="effects">
          <li>
            <b>Vous fixez les prix</b> : environ la moitié du prix d’achat par défaut, plus ou moins à votre guise
          </li>
          <li>
            <b>{L.capacity} volailles</b> pour commencer, dans de vrais parcs en herbe ; jusqu’à {BUILDINGS.petshop.levels[4].capacity} au dernier niveau
          </li>
        </ul>
        <Btn
          kind="primary"
          onClick={() => {
            game.openPanel(null);
            game.select({ kind: 'petplot' });
            game.renderer.focusOn(PET_POS.x + 6, PET_POS.z + 3);
          }}
        >
          <Icon name="hammer" size={15} /> Voir l’emplacement, à droite du parking
        </Btn>
      </div>
    </div>
  );
}

/** Combien de volailles le vendeur laisse à la ferme. */
function KeepField({ label, value, set }: { label: string; value: number; set: (n: number) => void }) {
  // (le temps de la saisie, le champ garde ce qu'on tape, même vide : la partie continue de tourner derrière)
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label class="seller-keep">
      <span>{label}</span>
      <input
        type="number"
        min={0}
        step={1}
        inputMode="numeric"
        value={draft ?? value}
        onFocus={(e) => {
          setDraft(String(value));
          (e.target as HTMLInputElement).select();
        }}
        onBlur={() => setDraft(null)}
        onInput={(e) => {
          const text = (e.target as HTMLInputElement).value;
          setDraft(text);
          const v = Number(text);
          if (text !== '' && Number.isFinite(v)) set(v);
        }}
      />
    </label>
  );
}

/** Le vendeur : un salaire par jour, davantage de clients, et il garnit les parcs si on le lui demande. */
export function SellerCard() {
  const game = useGame();
  const s = game.state;
  const P = s.petShop;
  const auto = sellerAutoOn(s);
  return (
    <div class="seller">
      <div class="seller-top">
        <span>
          <b>Vendeur</b>
          <small>{P.seller ? `${fmtMoney(PETSHOP.sellerWage)} par jour : il sert les clients au comptoir` : `Sans lui, la boutique reste fermée et rien ne se vend · ${fmtMoney(PETSHOP.sellerWage)} par jour`}</small>
        </span>
        {P.seller ? (
          <Btn kind="ghost" small onClick={() => game.act(() => firePetSeller(s))}>
            Le renvoyer
          </Btn>
        ) : (
          <Btn kind="primary" small onClick={() => game.act(() => hirePetSeller(s), 'build')}>
            Embaucher
          </Btn>
        )}
      </div>
      {P.seller && (
        <>
          {!auto && (
            <label class="toggle restock">
              <input type="checkbox" checked={!!P.restock} onChange={() => (togglePetRestock(s), game.changed())} />
              <span>
                <b>Il remet des volailles à vendre</b>
                <small>Toujours les moins performantes, jamais une volaille rare (reproductrice {PETSHOP.rareStars} étoiles ou plus, poule d’or, légendaire).</small>
              </span>
            </label>
          )}
          {(P.restock || auto) && <TargetPick auto={auto} />}
          {(P.restock || auto) && (
            <>
              <KeepField label="Poules à garder au minimum à la ferme" value={petKeep(s)} set={(n) => setPetKeep(s, n)} />
              {s.hens.some((h) => isGoose(h.breed)) && <KeepField label="Oies à garder au minimum à la ferme" value={petKeepGeese(s)} set={(n) => setPetKeepGeese(s, n)} />}
              <small class="hint">Les volailles que vous achetez sont pour la ferme : il n’y touche pas, et ce nombre augmente avec elles.</small>
            </>
          )}
          {P.autoBought ? (
            <label class="toggle restock">
              <input type="checkbox" checked={!!P.autoOn} onChange={() => (togglePetAuto(s), game.changed())} />
              <span>
                <b>Commandes automatiques</b>
                <small>Il met en vente la race choisie (sans choix : toutes celles dont vous avez trop), accepte les commandes et appelle les camions tout seul. Il passe en revue ses parcs toutes les dix minutes.</small>
              </span>
            </label>
          ) : (
            <div class="seller-auto">
              <span>
                <b>Commandes automatiques</b>
                <small>Il met en vente la race que vous choisissez, accepte les commandes de cette race et appelle les camions tout seul.</small>
              </span>
              <Btn kind="primary" small disabled={s.money < PETSHOP.autoPrice} title={s.money < PETSHOP.autoPrice ? 'Fonds insuffisants' : undefined} onClick={() => game.act(() => buyPetAuto(s), 'build')}>
                Acheter · {fmtMoney(PETSHOP.autoPrice)}
              </Btn>
            </div>
          )}
          {auto && !P.priority && <small class="hint">Aucune race choisie : il vend le surplus de toutes vos races.</small>}
          {auto && !hasRole(s, 'farmhand') && <small class="hint warn">Il met en vente, mais il lui faut un commis de ferme pour charger les camions.</small>}
        </>
      )}
    </div>
  );
}

/** Le choix de ce que le vendeur met en vente : chaque race de poules, d'oies, de coqs ou de jars. */
function TargetPick({ auto }: { auto: boolean }) {
  const game = useGame();
  const s = game.state;
  const P = s.petShop;
  const groups: Array<[string, boolean, boolean]> = [
    ['Poules', false, false],
    ['Oies', true, false],
    ['Coqs', false, true],
    ['Jars', true, true],
  ];
  return (
    <label class="seller-keep">
      <span>{auto ? 'Race à vendre' : 'À vendre en priorité'}</span>
      <select
        value={P.priority ? `${P.priority.breed}|${P.priority.male ? 1 : 0}` : ''}
        onChange={(e) => {
          const [breed, male] = (e.target as HTMLSelectElement).value.split('|');
          setPetPriority(s, breed ? { breed: breed as BreedId, male: male === '1' } : null);
          game.changed();
        }}
      >
        <option value="">{auto ? 'Choisir…' : 'Aucune en particulier'}</option>
        {groups.map(([label, goose, male]) => (
          <optgroup key={label} label={label}>
            {BREED_ORDER.filter((b) => isGoose(b) === goose).map((b) => (
              <option key={b} value={`${b}|${male ? 1 : 0}`}>
                {goose ? label : BREEDS[b].name} ({flockOf(s, b, male).length})
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

function BirdRow({ breed, male = false }: { breed: BreedId; male?: boolean }) {
  const game = useGame();
  const s = game.state;
  const def = BREEDS[breed];
  const goose = isGoose(breed);
  const price = petPrice(s, breed, male);
  const [lo, hi] = priceBounds(breed, male);
  const chance = petBuyChance(s, breed, price, male);
  const sp = speedOf(chance);
  const flock = flockOf(s, breed, male).length;
  const stock = stockOf(s, breed, male).length;
  const room = petRoom(s);
  const word = birdWord(goose, 1, male);
  // un coq ou un jars s'achète plus cher qu'une femelle
  const buy = def.price * (male ? BREEDING.roosterPriceMult : 1);
  const set = (v: number) => {
    setPetPrice(s, breed, v, male);
    game.changed();
  };
  const put = (n: number) => game.act(() => stockBirds(s, breed, n, male), 'pop');
  const presets: Array<[string, number]> = [
    ['Écouler', Math.round((buy * 0.35) / 10) * 10],
    ['Conseillé', suggestedPrice(breed, male)],
    ['Cher', Math.round((buy * 0.75) / 10) * 10],
  ];
  return (
    <div class="pcard2">
      <span class="pc-photo bird">
        <BirdPic h={{ breed, rooster: male }} />
      </span>
      <div class="pc-main">
        <div class="pc-top">
          <b>{def.name}</b>
          <small>
            {flock} à la ferme · <b>{stock}</b> en vente
          </small>
        </div>
        <div class="pc-slider">
          <button class="step" onClick={() => set(price - 50)} title="−0,50 €">
            −
          </button>
          <Slider label={`Prix : ${def.name}`} min={lo} max={hi} step={10} value={price} onInput={set} mark={suggestedPrice(breed, male)} />
          <button class="step" onClick={() => set(price + 50)} title="+0,50 €">
            +
          </button>
        </div>
        <div class={`pc-accept ${sp.c}`}>
          <span class="acc">
            <i style={{ width: `${Math.round(Math.min(1, chance) * 100)}%` }} />
          </span>
          <em>
            {Math.round(Math.min(1, chance) * 100)} % des clients acceptent · {sp.t}
          </em>
        </div>
        <div class="row-btns pet-moves">
          {[1, 5, 20].map((n) => (
            <Btn key={n} kind="soft" small disabled={!flock || !room} onClick={() => put(n)}>
              + {n}
            </Btn>
          ))}
          <Btn kind="ghost" small disabled={!stock} title={`Reprendre ${male ? 'un' : 'une'} ${word} à la ferme`} onClick={() => game.act(() => unstockBirds(s, breed, 1, male), 'pop')}>
            Reprendre
          </Btn>
        </div>
      </div>
      <div class="pc-price">
        <b>{euros(price)}</b>
        <small>par {word}</small>
        <span class="mkt">Achat {fmtMoney(buy)}</span>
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

/** Les volailles noires (coqs et poules) : pas de prix à régler ni de client au comptoir, ils partent par lots avec les revendeurs. */
function BlackRow() {
  const game = useGame();
  const s = game.state;
  const flock = flockBlack(s);
  const stock = stockBlack(s);
  const sample = flock[0] ?? stock[0];
  if (!sample) return null;
  const all = [...flock, ...stock];
  const value = all.reduce((a, h) => a + birdPrice(s, h), 0) / all.length;
  return (
    <div class="pcard2">
      <span class="pc-photo bird">
        <BirdPic h={sample} />
      </span>
      <div class="pc-main">
        <div class="pc-top">
          <b>Volailles noires</b>
          <small>
            {flock.length} à la ferme · <b>{stock.length}</b> en vente
          </small>
        </div>
        <p class="hint">Trop rares pour le comptoir : les revendeurs les prennent par petits lots, à leur vraie valeur (voir l’onglet des commandes).</p>
        <div class="row-btns pet-moves">
          {[1, 5].map((n) => (
            <Btn key={n} kind="soft" small disabled={!flock.length || !petRoom(s)} onClick={() => game.act(() => putBlackOnSale(s, n), 'pop')}>
              + {n}
            </Btn>
          ))}
          <Btn kind="ghost" small disabled={!stock.length} title="Reprendre une volaille noire à la ferme" onClick={() => game.act(() => takeBlackBack(s, 1), 'pop')}>
            Reprendre
          </Btn>
        </div>
      </div>
      <div class="pc-price">
        <b>≈ {euros(value)}</b>
        <small>par volaille noire</small>
      </div>
    </div>
  );
}

export function PetShopTab() {
  const game = useGame();
  const s = game.state;
  const shop = petShopOf(s);
  if (!shop) return <OpenCard />;
  const L = lvl(shop);
  const next = BUILDINGS.petshop.levels[shop.level];
  const up = A.checkUpgrade(s, shop.id);
  const hens = BREED_ORDER.filter((b) => !isGoose(b) && (flockOf(s, b).length > 0 || stockOf(s, b).length > 0));
  const geese = BREED_ORDER.filter((b) => isGoose(b) && (flockOf(s, b).length > 0 || stockOf(s, b).length > 0));
  const males = (goose: boolean) => BREED_ORDER.filter((b) => isGoose(b) === goose && (flockOf(s, b, true).length > 0 || stockOf(s, b, true).length > 0));
  const coqs = males(false);
  const jars = males(true);
  const sold = s.petShop.soldDay === currentDay(s) ? s.petShop.soldToday ?? 0 : 0;
  const cashed = today(s).income.animalerie ?? 0;
  return (
    <>
      <Figs>
        <Fig pic={{ id: 'shop', of: () => buildingThumb('petshop', 1) }} label="En vente" value={`${s.petShop.birds.length} / ${L.capacity}`} />
        <Fig pic={{ id: 'bird:rousse', of: () => birdPortrait({ breed: 'rousse' }) }} label="Vendues aujourd’hui" value={int(sold)} />
        <Fig pic={{ id: 'coins', of: coinsThumb }} label="Recettes du jour" value={euros(cashed)} />
        <Fig icon="team" label="Clients par jour" value={`≈ ${int(Math.round(petCustomersPerDay(s)))}`} />
      </Figs>
      <p class="hint">
        {s.petShop.seller ? `Ouverte de ${TIME.SHOP_OPEN} h à ${TIME.SHOP_CLOSE} h.` : 'Fermée tant que vous n’avez pas de vendeur.'} Les clients viennent avec leur carton et repartent avec {Math.min(...PETSHOP.wantChoices)} à {Math.max(...PETSHOP.wantChoices)} volailles. Cliquez sur une volaille dans son parc pour la reprendre à la ferme. Les coqs et les jars aussi ont leurs clients ; les jeunes, la poule d’or et la légendaire ne se vendent pas ici.
      </p>
      <SellerCard />
      <section class="stand-card">
        <img src={buildingThumb('petshop', shop.level)} alt="" />
        <div class="sc-main">
          <div class="sc-head">
            <b>{L.name}</b>
            <span class="pill">
              Niveau {shop.level}/{BUILDINGS.petshop.levels.length}
            </span>
          </div>
          <span>
            {L.capacity} volailles en vente au plus · entretien {fmtMoney(L.upkeep)} / jour
          </span>
          {next ? (
            next.perk && (
              <ul>
                <li>{next.perk}</li>
              </ul>
            )
          ) : (
            <small class="muted">Votre vente de poules est au plus haut niveau.</small>
          )}
        </div>
        {next && (
          <div class="sc-act">
            <small>{next.name}</small>
            <Btn kind="primary" disabled={!up.ok} title={up.reason} onClick={() => game.act(() => A.upgrade(s, shop.id), 'build')}>
              {up.ok || up.reason === 'Fonds insuffisants' ? `Améliorer · ${fmtMoney(next.cost)}` : up.reason}
            </Btn>
            {!up.ok && up.reason === 'Fonds insuffisants' && <small class="muted">Il manque {fmtMoney(next.cost - s.money)}</small>}
          </div>
        )}
      </section>
      <h5>Poules pondeuses</h5>
      {hens.length === 0 && <p class="empty">Aucune poule adulte à vendre pour le moment.</p>}
      {hens.map((b) => (
        <BirdRow key={b} breed={b} />
      ))}
      {geese.length > 0 && (
        <>
          <h5>Oies</h5>
          {geese.map((b) => (
            <BirdRow key={b} breed={b} />
          ))}
        </>
      )}
      {(coqs.length > 0 || flockBlack(s).length > 0 || stockBlack(s).length > 0) && (
        <>
          <h5>Coqs</h5>
          {coqs.map((b) => (
            <BirdRow key={b} breed={b} male />
          ))}
          <BlackRow />
        </>
      )}
      {jars.length > 0 && (
        <>
          <h5>Jars</h5>
          {jars.map((b) => (
            <BirdRow key={b} breed={b} male />
          ))}
        </>
      )}
    </>
  );
}

function LoadCard({ o }: { o: BirdOrder }) {
  const s = useGame().state;
  const L = s.birdLoad;
  if (!L || L.orderId !== o.id) return null;
  const left = L.eta - s.clock.t;
  const helpers = loadersAtTruck(s);
  const status =
    L.leave !== undefined
      ? 'Chargement terminé : le camion repart.'
      : left <= 0 && L.late
        ? 'Le camion arrive : il prend le chemin dès que la voie est libre.'
      : left > 0
        ? !L.called
          ? `Le camion passera vers ${Math.floor((L.eta % TIME.DAY) / HOUR)} h : les ${orderWord({ ...o, count: 2 })} iront à la trappe de leur parc à temps.`
          : `Le camion arrive dans ${Math.ceil((left / TIME.DAY) * 24 * 10) / 10} h. Les ${orderWord({ ...o, count: 2 })} attendent à la trappe de leur parc.`
        : helpers
          ? `Chargement : ${L.loaded} / ${o.count} · ${helpers} commis poussent les volailles`
          : hasRole(s, 'farmhand')
            ? 'Le camion attend un commis pour charger…'
            : 'Le camion attend : il faut un commis de ferme.';
  return (
    <small class="pet-load">
      <i style={{ width: `${Math.round((L.loaded / Math.max(1, o.count)) * 100)}%` }} />
      <span>
        <Icon name="truck" size={15} /> {status}
      </span>
    </small>
  );
}

/** La volaille demandée, en photo devant la commande. */
const OrderPic = ({ o }: { o: BirdOrder }) => (
  <span class="o-pic">
    <BirdPic h={{ breed: o.breed ?? (o.goose ? BREED_ORDER.find(isGoose)! : 'rousse'), rooster: o.male, black: o.black }} />
  </span>
);

export function DealersTab() {
  const game = useGame();
  const s = game.state;
  const day = currentDay(s);
  const active = s.birdOrders.filter((o) => o.status !== 'offer');
  const offers = s.birdOrders.filter((o) => o.status === 'offer');
  const commis = hasRole(s, 'farmhand');
  return (
    <>
      <p class="hint">
        Des revendeurs et des associations cherchent des poules, des oies, et très souvent des coqs et des jars, pour des particuliers. Les coqs et poules entièrement noirs partent par petits lots, à leur vraie valeur. Une fois la commande acceptée, mettez les volailles dans les parcs de la vente de poules, puis appelez leur camion : seules celles-là partent, les moins bonnes d’abord. Il quitte la route par le chemin de terre, entre par le grand portail de la parcelle {BIRD_ORDERS.parcelName}, et les commis de ferme guident les volailles jusqu’à sa rampe. Vous êtes payé quand il repart.
      </p>
      {!commis && (
        <div class="notice">
          <span>
            Il faut au moins un <b>commis de ferme</b> pour pousser les volailles dans le camion.
          </span>
          <Btn kind="soft" small onClick={() => game.openPanel('team')}>
            Voir l’équipe
          </Btn>
        </div>
      )}
      <h5>En cours ({active.length})</h5>
      {active.length === 0 && <p class="empty">Aucune commande en cours.</p>}
      {active.map((o) => {
        const chk = checkCallTruck(s, o);
        const have = orderStock(s, o);
        return (
          <div class="order" key={o.id}>
            <OrderPic o={o} />
            <div class="o-main">
              <b>{o.client}</b>
              <span>
                {orderLabel(o)} à {fmtMoney(o.unitPrice)} pièce
              </span>
              {o.status === 'loading' ? (
                <LoadCard o={o} />
              ) : o.status === 'queued' ? (
                <small class="pet-load">
                  <span>
                    <Icon name="truck" size={15} /> {s.birdQueue[0] === o.id ? 'Ce camion passe dès que le précédent aura quitté le chemin.' : `Ce camion attend son tour (${s.birdQueue.indexOf(o.id) + 1}ᵉ de la file).`}
                  </span>
                </small>
              ) : (
                <small class={o.deadlineDay - day <= 0 ? 'neg' : ''}>
                  Avant la fin du jour {o.deadlineDay} · {have} / {o.count} {orderWord({ ...o, count: 2 })} en vente
                </small>
              )}
            </div>
            <div class="o-side">
              <b>{euros(o.count * o.unitPrice)}</b>
              {o.status === 'queued' && (
                <Btn kind="ghost" small onClick={() => game.act(() => cancelTruckCall(s, o.id))}>
                  Ne plus attendre
                </Btn>
              )}
              {o.status === 'active' && (
                <div class="row-btns">
                  <Btn kind="ghost" small onClick={() => game.act(() => cancelBirdOrder(s, o.id))}>
                    Annuler
                  </Btn>
                  <Btn kind="primary" small disabled={!chk.ok} title={chk.reason} onClick={() => game.act(() => callTruck(s, o.id), 'build')}>
                    Appeler le camion
                  </Btn>
                </div>
              )}
              {o.status === 'active' && !chk.ok && chk.reason && <small class="hint warn">{chk.reason}</small>}
            </div>
          </div>
        );
      })}
      <h5>Offres ({offers.length})</h5>
      {offers.length === 0 && <p class="empty">Pas de nouvelle offre. Il en arrive certains matins.</p>}
      {offers.map((o) => (
        <div class="order offer" key={o.id}>
          <OrderPic o={o} />
          <div class="o-main">
            <b>{o.client}</b>
            <span>
              {orderLabel(o)} à {fmtMoney(o.unitPrice)} pièce
            </span>
            <small>
              Délai : jour {o.deadlineDay} · offre valable jusqu’au jour {o.offerUntilDay} · {orderStock(s, o)} en vente
            </small>
          </div>
          <div class="o-side">
            <b>{euros(o.count * o.unitPrice)}</b>
            <div class="row-btns">
              <Btn kind="ghost" small onClick={() => game.act(() => declineBirdOrder(s, o.id))}>
                Refuser
              </Btn>
              <Btn kind="primary" small onClick={() => game.act(() => acceptBirdOrder(s, o.id))}>
                Accepter
              </Btn>
            </div>
          </div>
        </div>
      ))}
    </>
  );
}
