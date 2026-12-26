// La boutique : la même page que les autres, un onglet par rayon. Chaque article tient sur une carte
// basse : sa photo (le vrai modèle 3D du jeu), l'essentiel, son prix et un seul bouton.
import { REWARDED_ADS } from '../ads';
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { AD_REWARD, BREEDING, COMPOST, COSTS, DELIVERY, DOG, EGG_TYPES, GRAIN_BINS, GRAIN_SACKS, HEN_PACKS, NATURE, PARCELS, ROBOT, UNLOCKS, WATER, WATER_PACKS, WATER_TANKS, WORLD, notaryFee, parcelCost, sackPrice, waterPrice, type StoreLevel } from '../config/balance';
import { grainBinDef, grainPerDay, waterPerDay, waterTankDef } from '../sim/stocks';
import { BREEDS, BREED_ORDER, ROOSTER_TITLES, isGoose } from '../config/breeds';
import { BUILDINGS, BUILD_ORDER, DECO_ORDER } from '../config/buildings';
import * as A from '../sim/actions';
import { parcelCenter } from '../sim/core';
import { countOfType } from '../sim/buildings';
import { refPrice } from '../sim/market';
import { breedLockedAt, buyLevel, farmLevel, fmtMoney, levelReached, lockedAt, maxParcelsOf } from '../sim/economy';
import { adultCount, buildingsOf, coopCapacity, flockCapacity, landCapacity } from '../sim/queries';
import { fertility } from '../sim/breeding';
import { buyRobot, checkBuyRobot } from '../sim/robots';
import { buyDog, checkBuyDog } from '../sim/dog';
import { birdPortrait, coinsThumb, duoThumb, eggPortrait, flockScene, ledgerThumb, lookOf, shopfrontThumb, truckThumb } from '../render/pageThumbs';
import { buildingThumb, dogThumb, parcelThumb, robotThumb, sackThumb, waterThumb } from '../render/thumbs';
import type { BreedId, BuildingType, GameState } from '../sim/types';
import { Btn, Icon, useGame } from './common';
import { Fig, Figs, Page, Pic, euros, int, rate, type PageTab } from './Page';
import { TeamBody } from './Team';
import { BreedStars } from './Show';

type Cat = 'hens' | 'buildings' | 'deco' | 'gear' | 'grain' | 'land' | 'staff';
const CATS: Array<PageTab & { id: Cat }> = [
  { id: 'hens', label: 'Poules', pic: () => birdPortrait({ breed: 'rousse' }) },
  { id: 'buildings', label: 'Bâtiments', pic: () => buildingThumb('coop', 1, true) },
  { id: 'deco', label: 'Déco', pic: () => buildingThumb('flowerbed', 1, true) },
  { id: 'gear', label: 'Équipement', pic: () => robotThumb(true) },
  { id: 'grain', label: 'Grain et eau', pic: () => sackThumb('small', true) },
  { id: 'land', label: 'Terrain', pic: () => parcelThumb(true) },
  { id: 'staff', label: 'Personnel', pic: duoThumb },
];

/** Places encore libres pour des poules, celles qui sont en route comprises. */
const freePlaces = (s: GameState) => Math.max(0, flockCapacity(s) - adultCount(s) - A.pendingHens(s));
const several = (n: number, one: string, many = `${one}s`) => `${int(n)} ${n > 1 ? many : one}`;

export function ShopPanel() {
  const game = useGame();
  const s = game.state;
  // l'onglet vit dans game.panelTab : un raccourci (« Voir les poulaillers », la réserve de grain…) y mène
  const tab = CATS.find((c) => c.id === game.panelTab)?.id ?? 'hens';
  const free = freePlaces(s);
  const sub: Record<Cat, string> = {
    hens: free ? `Il vous reste ${several(free, 'place')} pour de nouvelles poules` : 'Plus une place libre pour l’instant',
    buildings: 'Choisissez, puis cliquez sur votre terrain',
    deco: 'Jolie, et vraiment utile aux poules',
    gear: 'Des aides qui travaillent jour et nuit',
    grain: 'De quoi remplir mangeoires et abreuvoirs',
    land: 'De la place, de l’herbe et plus de poules',
    staff: 'Ils s’occupent de la ferme avec vous',
  };
  return (
    <Page
      id="shop"
      title="Boutique"
      sub={sub[tab]}
      art={{ id: 'shopfront', of: shopfrontThumb }}
      tabs={CATS}
      tab={tab}
      onTab={(t) => {
        game.panelTab = t;
        game.changed();
      }}
    >
      {tab === 'hens' && <HensTab />}
      {tab === 'buildings' && <BuildTab />}
      {tab === 'deco' && <BuildTab deco />}
      {tab === 'gear' && <GearTab />}
      {tab === 'grain' && <GrainTab />}
      {tab === 'land' && <LandTab />}
      {tab === 'staff' && <TeamBody />}
    </Page>
  );
}

/** Un renvoi vers un autre rayon, avec la raison d'y aller. */
function Hint({ to, cta, children }: { to: Cat; cta: string; children: ComponentChildren }) {
  const game = useGame();
  return (
    <div class="sh-hint">
      <span>{children}</span>
      <Btn
        small
        onClick={() => {
          game.panelTab = to;
          game.changed();
        }}
      >
        {cta}
      </Btn>
    </div>
  );
}

// ------------------------------------------------- Publicité récompensée ----
/** 1 000 € offerts contre une publicité regardée jusqu'au bout (au plus une toutes les deux minutes). */
function AdOffer() {
  const game = useGame();
  const wait = A.adCooldownLeft(game.state);
  return (
    <div class="sh-ad">
      <span class="sh-adpic">
        <Pic id="nt:money" of={coinsThumb} />
      </span>
      <div>
        <b>{fmtMoney(AD_REWARD.amount)} pour votre ferme</b>
        <small>Contre une publicité regardée jusqu’au bout.</small>
      </div>
      <Btn kind="primary" disabled={wait > 0} onClick={() => game.offerAd('money')}>
        {wait > 0 ? `Dans ${Math.ceil(wait / 1000)} s` : 'Voir l’offre'}
      </Btn>
    </div>
  );
}

// ---------------------------------------------------------- Fiche article ----
interface ItemProps {
  pic: { id: string; of: () => string };
  /** Une petite photo posée au pied de la grande (l'œuf de la race). */
  extra?: { id: string; of: () => string; title: string };
  title: string;
  /** Ce qu'on en a déjà (« 2 à la ferme »). */
  owned?: string;
  text?: string;
  facts?: Array<[string, ComponentChildren]>;
  children?: ComponentChildren;
  price?: number;
  cta: string;
  ok: boolean;
  /** Pourquoi on ne peut pas l'acheter (le manque d'argent se lit déjà au prix, en rouge). */
  why?: string;
  /** Niveau de la ferme qu'il faut atteindre. */
  locked?: number;
  /** Une fiche de volaille : le prix et le bouton à droite des étoiles. */
  bird?: boolean;
  tut?: string;
  hint?: string;
  onBuy: () => void;
}

function Item(p: ItemProps) {
  const poor = p.why?.startsWith('Fonds insuffisants');
  return (
    <article class={`sh-item ${p.bird ? 'bird' : ''} ${p.locked ? 'locked' : ''}`} data-tut={p.tut} title={p.hint}>
      <div class="sh-pic">
        <Pic id={p.pic.id} of={p.pic.of} />
        {p.extra && (
          <i title={p.extra.title}>
            <Pic id={p.extra.id} of={p.extra.of} />
          </i>
        )}
      </div>
      <div class="sh-body">
        <h4>{p.title}</h4>
        {p.owned && <small class="sh-owned">{p.owned}</small>}
        {p.text && <p>{p.text}</p>}
        {p.children}
        {p.facts && p.facts.length > 0 && (
          <dl>
            {p.facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        {p.why && !poor && !p.locked && <small class="sh-why">{p.why}</small>}
      </div>
      <div class="sh-buy">
        {p.price !== undefined && <b class={poor && !p.locked ? 'short' : ''}>{euros(p.price)}</b>}
        <Btn kind="primary" disabled={!p.ok || !!p.locked} title={p.locked ? `Il faut atteindre le niveau ${p.locked}` : p.ok ? undefined : p.why} onClick={p.onBuy}>
          {p.locked ? (
            <>
              <Icon name="lock" size={14} /> Niveau {p.locked}
            </>
          ) : (
            p.cta
          )}
        </Btn>
      </div>
    </article>
  );
}

// ------------------------------------------------------------------ Poules ----
/** Raison courte d'un refus, quand le bandeau du haut ne la donne pas déjà. */
function short(reason?: string) {
  if (!reason || /^(Poulaillers? pleins?|Terrain plein|Terrain :|Poulaillers :)/.test(reason)) return undefined;
  if (reason.startsWith('Il faut une place') || reason.startsWith('Il faut des places')) return `Poulailler ${/niv\. \d+/.exec(reason)?.[0].replace('niv.', 'niveau') ?? 'plus grand'} exigé`;
  return reason;
}

function HensTab() {
  const game = useGame();
  const s = game.state;
  // un seul choix de quantité pour toutes les races : les cartes restent courtes
  const [count, setCount] = useState(1);
  const [trucks, setTrucks] = useState(1);
  const free = freePlaces(s);
  const inCoops = coopCapacity(s) <= landCapacity(s);
  const total = count === 1 ? 1 : count * trucks;
  const goose = s.hens.some((h) => isGoose(h.breed));
  const pct = (g: boolean) => `${Math.round(fertility(s, g) * 100)} %`;
  return (
    <>
      {REWARDED_ADS && s.tutorial.done && <AdOffer />}
      <div class="sh-order">
        <span class="sh-orderpic">
          <Pic id="nt:truck" of={truckThumb} />
        </span>
        <div class="sh-orderq">
          <b>Combien de poules ?</b>
          <small>{count === 1 ? 'Par lot, elles coûtent moins cher.' : `${several(trucks, 'camion')} de ${count} : prix réduit, livraison dans le pré.`}</small>
        </div>
        <div class="sh-picks">
          <div class="seg" role="group" aria-label="Nombre de poules">
            {[1, ...HEN_PACKS.map((p) => p.count)].map((n) => (
              <button key={n} class={count === n ? 'on' : ''} aria-pressed={count === n} onClick={() => setCount(n)}>
                {n}
              </button>
            ))}
          </div>
          {count > 1 && (
            <div class="seg sh-trucks" role="group" aria-label="Nombre de camions">
              <span>Camions</span>
              {Array.from({ length: DELIVERY.slots }, (_, i) => i + 1).map((n) => (
                <button key={n} class={trucks === n ? 'on' : ''} aria-pressed={trucks === n} onClick={() => setTrucks(n)}>
                  {n}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      {free < total && (
        <Hint to={inCoops ? 'buildings' : 'land'} cta={inCoops ? 'Voir les poulaillers' : 'Voir les parcelles'}>
          {free ? `Il reste ${several(free, 'place')} : pas assez pour ${total} poules.` : inCoops ? 'Vos poulaillers sont pleins.' : 'Votre terrain est plein.'}
        </Hint>
      )}
      {s.deliveries.length > 0 && (
        <p class="hint">
          En route : <b>{s.deliveries.map((d) => `${d.count - (d.out ?? 0)} ${BREEDS[d.breed].name}`).join(', ')}</b>. Le camion les dépose dans le pré avec son grand tuyau.
        </p>
      )}
      <div class="sh-list">
        {BREED_ORDER.map((id) => (
          <BreedItem key={id} id={id} count={count} trucks={trucks} />
        ))}
      </div>
      <h5>
        Coqs et jars
        <small>
          Œufs fécondés : {pct(false)}
          {goose && `, œufs d’oie : ${pct(true)}`}
        </small>
      </h5>
      <p class="hint">Un mâle féconde les œufs d’une dizaine de femelles. En couveuse, ces œufs donnent des poussins qui héritent des étoiles de leurs parents.</p>
      {!buildingsOf(s, 'incubator').length && (
        <Hint to="buildings" cta="Voir la couveuse">
          Sans couveuse, les œufs fécondés se vendent comme les autres.
        </Hint>
      )}
      <div class="sh-list">
        {BREED_ORDER.map((id) => (
          <RoosterItem key={id} id={id} />
        ))}
      </div>
    </>
  );
}

function BreedItem({ id, count, trucks }: { id: BreedId; count: number; trucks: number }) {
  const game = useGame();
  const s = game.state;
  const b = BREEDS[id];
  const one = count === 1;
  const chk = one ? A.checkBuyHen(s, id) : A.checkBuyHenPack(s, id, count, trucks);
  return (
    <Item
      bird
      pic={{ id: lookOf({ breed: id }), of: () => birdPortrait({ breed: id }) }}
      extra={{ id: `egg:${b.egg}`, of: () => eggPortrait(b.egg), title: `Pond des œufs ${EGG_TYPES[b.egg].many}` }}
      title={b.name}
      price={one ? b.price : A.henPackPrice(id, count) * trucks}
      cta={one ? 'Acheter' : `Acheter ${count * trucks}`}
      ok={chk.ok}
      why={chk.ok ? undefined : short(chk.reason)}
      locked={breedLockedAt(s, id)}
      onBuy={() => game.act(() => (one ? A.buyHen(s, id) : A.buyHenPack(s, id, count, trucks)), 'buy')}
      tut={id === 'rousse' ? 'buy-rousse' : undefined}
    >
      <p class="sh-egg" title={`Prix moyen de ses ${EGG_TYPES[b.egg].many} au marché aujourd’hui ; vous fixez le vôtre dans Vente.`}>
        Œuf vendu <b>≈ {euros(refPrice(s, b.egg))}</b>
      </p>
      <BreedStars breed={id} />
    </Item>
  );
}

function RoosterItem({ id }: { id: BreedId }) {
  const game = useGame();
  const s = game.state;
  const chk = A.checkBuyRooster(s, id);
  return (
    <Item
      bird
      pic={{ id: lookOf({ breed: id, rooster: true }), of: () => birdPortrait({ breed: id, rooster: true }) }}
      title={ROOSTER_TITLES[id]}
      price={A.roosterPrice(id)}
      cta="Acheter"
      ok={chk.ok}
      why={chk.ok ? undefined : short(chk.reason)}
      locked={breedLockedAt(s, id)}
      onBuy={() => game.act(() => A.buyRooster(s, id), 'buy')}
    >
      <BreedStars breed={id} />
    </Item>
  );
}

// --------------------------------------------------------------- Bâtiments ----
/** À quoi il sert, en une phrase (l'explication complète est dans sa fiche, une fois construit). */
const PITCH: Partial<Record<BuildingType, string>> = {
  coop: 'Les poules y dorment à l’abri. Sa taille limite celle du troupeau.',
  goosehouse: 'Les oies y dorment. Il en faut un avant d’en acheter.',
  nest: 'Des œufs propres, faciles à ramasser.',
  feeder: 'Distribue le grain de la réserve.',
  drinker: 'Distribue l’eau de la cuve.',
  pond: 'La pluie la remplit : de l’eau gratuite et un coin de fraîcheur.',
  tree: 'De l’ombre l’été, un abri contre les buses.',
  dustbath: 'Des poules plus heureuses, bien moins souvent malades.',
  compost: 'Plein de vers : les poules pondent plus et mangent moins de grain.',
  nursery: 'Les poussins y grandissent, loin des prédateurs.',
  incubator: 'Fait éclore les œufs fécondés. Elle s’installe dans la poussinière.',
  gooseincubator: 'Fait éclore les œufs d’oie. Les oisons sortent tout seuls.',
  flowerbed: 'Des fleurs qui apaisent les poules de la parcelle.',
  scarecrow: 'Les buses n’osent plus s’approcher.',
  garden: 'Fleurs, ruche et papillons : on parle de votre ferme.',
  meadow: 'Les poules y chassent les insectes et pondent davantage.',
  forest: 'Quatre grands arbres : de l’ombre et un refuge contre les buses.',
  fountain: 'De l’eau courante gratuite, des poules sereines et du prestige.',
};

/** Les un ou deux chiffres qui comptent. */
function keyStat(type: BuildingType): Array<[string, ComponentChildren]> {
  const L = BUILDINGS[type].levels[0];
  const less = (k: number) => `−${Math.round(k * 100)} %`;
  switch (type) {
    case 'coop':
      return [['Places', `${L.capacity} poules`]];
    case 'goosehouse':
      return [['Places', `${L.capacity} oies`]];
    case 'nest':
    case 'storage':
      return [['Contient', `${L.capacity} œufs`]];
    case 'feeder':
      return [['Contient', `${L.capacity} rations`]];
    case 'drinker':
      return [['Contient', `${L.capacity} L`]];
    case 'dustbath':
      return [
        ['Bien-être', `+${L.wellbeing}`],
        ['Maladies', less(1 - NATURE.dustSick[1])],
      ];
    case 'pond':
      return [
        ['Bien-être', `+${L.wellbeing}`],
        ['Soif', less(NATURE.pondThirst[1])],
      ];
    case 'tree':
      return [
        ['Bien-être', `+${L.wellbeing}`],
        ['Soif', less(NATURE.treeThirst)],
      ];
    case 'compost':
    case 'meadow':
      return [
        ['Ponte', `+${Math.round(COMPOST.laying * 100)} % au mieux`],
        ['Grain mangé', less(COMPOST.grainSaving)],
      ];
    case 'gooseincubator':
    case 'incubator':
      return [
        ['Contient', `${L.capacity} œufs`],
        ['Éclosion', `${BREEDING.incubationDays} jours`],
      ];
    case 'nursery':
      return [
        ['Places', `${L.capacity} poussins`],
        ['Couveuses', '1'],
      ];
    case 'fountain':
      return [['Réputation', `+${rate(NATURE.fountainPrestige)} / jour`]];
    case 'garden':
      return [
        ['Bien-être', `+${L.wellbeing}`],
        ['Réputation', `+${rate(NATURE.gardenPrestige)} / jour`],
      ];
    case 'flowerbed':
      return [['Bien-être', `+${L.wellbeing} par massif`]];
    case 'scarecrow':
      return [['Protège', `${NATURE.scarecrowRadius} cases autour`]];
    case 'forest':
      return [['Bien-être', `+${L.wellbeing}`]];
    default:
      return [];
  }
}

function BuildTab({ deco = false }: { deco?: boolean }) {
  const game = useGame();
  const s = game.state;
  return (
    <>
      {!deco && <p class="hint">Pour améliorer un bâtiment que vous avez déjà, cliquez dessus dans la ferme.</p>}
      <div class="sh-list">
        {(deco ? DECO_ORDER : BUILD_ORDER).map((type) => {
          const def = BUILDINGS[type];
          const L = def.levels[0];
          const chk = A.checkBuild(s, type);
          const n = countOfType(s, type);
          const max = A.maxCount(s, type);
          // l'abri à oies exige vraiment le niveau 10, comme les oies
          const locked = def.strictLevel ? (farmLevel(s) < L.reqLevel ? L.reqLevel : undefined) : lockedAt(s, L.reqLevel);
          const facts = [...keyStat(type)];
          if (type !== 'incubator' && def.w) facts.push(['Taille', def.w * def.d > 1 ? `${def.w} × ${def.d} cases` : '1 case']);
          if (L.upkeep) facts.push(['Entretien', `${fmtMoney(L.upkeep)} / jour`]);
          return (
            <Item
              key={type}
              pic={{ id: `shop:${type}`, of: () => buildingThumb(type, 1, true) }}
              title={def.name}
              hint={def.description}
              text={PITCH[type] ?? def.description}
              owned={Number.isFinite(max) ? `${n} sur ${max}` : n ? `${n} à la ferme` : undefined}
              facts={facts}
              price={L.cost}
              cta={type === 'incubator' ? 'Installer' : 'Construire'}
              ok={chk.ok}
              why={chk.ok ? undefined : chk.reason}
              locked={locked}
              onBuy={() => {
                if (type !== 'incubator') return game.startPlacing(type);
                if (game.act(() => A.installIncubator(s), 'build')) game.toast('Couveuse installée dans la poussinière : les poussins y naîtront directement.', 'good', { building: 'incubator', level: 1 });
              }}
            />
          );
        })}
      </div>
    </>
  );
}

// ------------------------------------------------------------- Équipement ----
function GearTab() {
  const game = useGame();
  const s = game.state;
  const robot = checkBuyRobot(s);
  const dog = checkBuyDog(s);
  return (
    <div class="sh-list">
      <Item
        pic={{ id: 'nt:dog', of: () => dogThumb(true) }}
        title="Chien de garde"
        text={s.dog ? `${s.dog.name} fait sa ronde autour de l’enclos.` : 'Il fait sa ronde autour de l’enclos et chasse renards et buses.'}
        facts={[['Croquettes', `${fmtMoney(DOG.upkeepPerDay)} / jour`]]}
        price={s.dog ? undefined : DOG.price}
        cta={s.dog ? 'Déjà adopté' : 'Adopter'}
        ok={dog.ok}
        why={s.dog || dog.ok ? undefined : dog.reason}
        locked={buyLevel(s) < DOG.reqLevel ? DOG.reqLevel : undefined}
        onBuy={() => game.act(() => buyDog(s), 'buy')}
      />
      <Item
        pic={{ id: 'nt:robot', of: () => robotThumb(true) }}
        title="Robot ramasseur"
        text="Il ramasse les œufs, vide les pondoirs et se recharge tout seul."
        owned={s.robots.length ? `${s.robots.length} en service` : undefined}
        facts={[
          ['Bac', `${ROBOT.capacity} œufs`],
          ['Électricité', `${fmtMoney(ROBOT.upkeepPerDay)} / jour`],
        ]}
        price={ROBOT.price}
        cta="Acheter"
        ok={robot.ok}
        why={robot.ok ? undefined : robot.reason}
        onBuy={() => game.act(() => buyRobot(s), 'buy')}
      />
    </div>
  );
}

// ------------------------------------------------------------- Grain & eau ----
/** Une réserve et tout ce qui la remplit : le niveau en grand, les achats, la commande automatique. */
function Reserve(p: { kind: 'grain' | 'water'; name: string; value: number; cap: number; unit: string; use: string; next?: StoreLevel; onUpgrade: () => void; children: ComponentChildren }) {
  const s = useGame().state;
  const next = p.next;
  const locked = next ? !levelReached(s, next.reqLevel) : true;
  return (
    <section class={`sh-reserve ${p.kind}`}>
      <header>
        <Pic id={p.kind === 'grain' ? 'nt:grain' : 'nt:water'} of={() => (p.kind === 'grain' ? sackThumb('medium', true) : waterThumb('fill', true))} />
        <div>
          <span>{p.name}</span>
          <b>
            {int(p.value)} <em>/ {int(p.cap)} {p.unit}</em>
          </b>
          <small>{p.use}</small>
        </div>
      </header>
      <i class="sh-level">
        <u style={{ width: `${Math.min(1, p.value / Math.max(1, p.cap)) * 100}%` }} />
      </i>
      {p.children}
      {next && (
        <div class="sh-line up">
          <div>
            <b>{next.name}</b>
            <small>
              {int(next.capacity)} {p.unit} au lieu de {int(p.cap)}
            </small>
          </div>
          <Btn small disabled={locked || s.money < next.cost} title={locked ? undefined : s.money < next.cost ? 'Fonds insuffisants' : undefined} onClick={p.onUpgrade}>
            {locked ? (
              <>
                <Icon name="lock" size={13} /> Niveau {next.reqLevel}
              </>
            ) : (
              euros(next.cost)
            )}
          </Btn>
        </div>
      )}
    </section>
  );
}

/** Un achat en une ligne : la photo, la quantité, le prix sur le bouton. */
function Line(p: { pic: { id: string; of: () => string }; name: string; sub: string; price?: number; cta?: string; ok: boolean; why?: string; locked?: number; onBuy: () => void }) {
  return (
    <div class={`sh-line ${p.locked ? 'locked' : ''}`}>
      <Pic id={p.pic.id} of={p.pic.of} />
      <div>
        <b>{p.name}</b>
        <small>{p.why && !p.locked ? p.why : p.sub}</small>
      </div>
      <Btn kind="primary" small disabled={!p.ok || !!p.locked} onClick={p.onBuy}>
        {p.locked ? (
          <>
            <Icon name="lock" size={13} /> Niveau {p.locked}
          </>
        ) : p.price !== undefined ? (
          euros(p.price)
        ) : (
          p.cta
        )}
      </Btn>
    </div>
  );
}

function GrainTab() {
  const game = useGame();
  const s = game.state;
  const lvl = buyLevel(s);
  const idx = s.market.grainIndex;
  const bin = grainBinDef(s);
  const tank = waterTankDef(s);
  const missing = Math.floor(tank.capacity - s.water);
  return (
    <>
      <div class="sh-reserves">
        <Reserve kind="grain" name={bin.name} value={s.grain} cap={bin.capacity} unit="rations" use={`${rate(grainPerDay(s))} mangées par jour`} next={GRAIN_BINS[s.grainBin]} onUpgrade={() => game.act(() => A.upgradeGrainBin(s), 'build')}>
          {GRAIN_SACKS.map((g) => {
            const price = sackPrice(g, idx);
            const noRoom = s.grain + g.rations > bin.capacity;
            return (
              <Line
                key={g.id}
                pic={{ id: `sack:${g.id}`, of: () => sackThumb(g.id as 'small' | 'medium' | 'bigbag', true) }}
                name={g.name}
                sub={`${int(g.rations)} rations`}
                price={price}
                ok={!noRoom && s.money >= price}
                why={noRoom ? 'Plus assez de place' : undefined}
                locked={lvl < g.reqLevel ? g.reqLevel : undefined}
                onBuy={() => game.act(() => A.buyGrain(s, g.id), 'grain')}
              />
            );
          })}
        </Reserve>
        <Reserve kind="water" name={tank.name} value={s.water} cap={tank.capacity} unit="L" use={`${rate(waterPerDay(s))} L bus par jour`} next={WATER_TANKS[s.waterTank]} onUpgrade={() => game.act(() => A.upgradeWaterTank(s), 'build')}>
          {WATER_PACKS.map((p) => {
            const price = waterPrice(p.liters);
            const noRoom = s.water + p.liters > tank.capacity;
            return (
              <Line
                key={p.id}
                pic={{ id: `water:${p.id}`, of: () => waterThumb(p.id as 'w50' | 'w250' | 'w1000', true) }}
                name={p.name}
                sub={`${int(p.liters)} L`}
                price={price}
                ok={!noRoom && s.money >= price}
                why={noRoom ? 'Plus assez de place' : undefined}
                locked={lvl < p.reqLevel ? p.reqLevel : undefined}
                onBuy={() => game.act(() => A.buyWaterPack(s, p.id), 'water')}
              />
            );
          })}
          <Line pic={{ id: 'nt:water', of: () => waterThumb('fill', true) }} name="Faire le plein" sub={missing >= 1 ? `${int(missing)} L, au meilleur prix` : 'La cuve est pleine'} price={missing >= 1 ? waterPrice(missing) : undefined} cta="Plein" ok={missing >= 1} onBuy={() => game.act(() => A.fillTank(s), 'water')} />
        </Reserve>
      </div>
      <p class="hint">
        Le grain est {idx > 1.03 ? 'plus cher que d’habitude' : idx < 0.97 ? 'moins cher que d’habitude' : 'à son prix habituel'} en ce moment.
      </p>
      <h5>Commandes automatiques</h5>
      <div class="sh-autos">
        <AutoRow on={s.settings.autoGrain} locked={lvl < UNLOCKS.autoGrain ? UNLOCKS.autoGrain : 0} title="Commander le grain" onToggle={(v) => (s.settings.autoGrain = v)}>
          Sous{' '}
          <input
            type="number"
            min={0}
            max={2000}
            aria-label="Seuil de rations"
            value={s.settings.autoGrainThreshold}
            onChange={(e) => {
              s.settings.autoGrainThreshold = Math.max(0, Math.min(2000, Number((e.target as HTMLInputElement).value) || 0));
              game.changed();
            }}
          />{' '}
          rations, un{' '}
          <select
            aria-label="Sac à commander"
            value={s.settings.autoGrainSack}
            onChange={(e) => {
              s.settings.autoGrainSack = (e.target as HTMLSelectElement).value;
              game.changed();
            }}
          >
            {GRAIN_SACKS.filter((g) => g.reqLevel <= lvl).map((g) => (
              <option value={g.id} key={g.id}>
                {g.name.toLowerCase()}
              </option>
            ))}
          </select>
        </AutoRow>
        <AutoRow on={s.settings.autoWater} locked={lvl < WATER.autoUnlock ? WATER.autoUnlock : 0} title="Raccorder la cuve au réseau d’eau" onToggle={(v) => (s.settings.autoWater = v)}>
          La remplir sous{' '}
          <input
            type="number"
            min={0}
            max={100}
            aria-label="Seuil de la cuve, en pour cent"
            value={s.settings.autoWaterThreshold}
            onChange={(e) => {
              s.settings.autoWaterThreshold = Math.max(0, Math.min(100, Number((e.target as HTMLInputElement).value) || 0));
              game.changed();
            }}
          />{' '}
          % de sa capacité
        </AutoRow>
      </div>
    </>
  );
}

function AutoRow(props: { on: boolean; locked: number; title: string; onToggle: (v: boolean) => void; children: ComponentChildren }) {
  const game = useGame();
  return (
    <div class={`sh-auto ${props.locked ? 'locked' : ''}`}>
      <input
        type="checkbox"
        aria-label={props.title}
        disabled={!!props.locked}
        checked={props.on}
        onChange={(e) => {
          props.onToggle((e.target as HTMLInputElement).checked);
          game.changed();
        }}
      />
      <div>
        <b>
          {props.title}
          {props.locked ? `, au niveau ${props.locked}` : ''}
        </b>
        <span>{props.children}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Terrain ----
function LandTab() {
  const game = useGame();
  const s = game.state;
  const total = parcelCost(s.parcels.length);
  return (
    <>
      <Figs>
        <Fig pic={{ id: 'nt:parcel', of: () => parcelThumb(true) }} label="Vos parcelles" value={`${s.parcels.length} / ${maxParcelsOf(s)}`} />
        <Fig pic={{ id: 'coins', of: coinsThumb }} label="La prochaine" value={euros(total)} sub={`dont ${fmtMoney(notaryFee(s.parcels.length))} de notaire`} />
        <Fig pic={{ id: 'shop:flock', of: () => flockScene([{ breed: 'rousse' }, { breed: 'leghorn' }]) }} label="Ce qu’elle apporte" value={`+${PARCELS.hensPerParcel} poules`} sub="de place sur le terrain" />
        <Fig pic={{ id: 'nt:ledger', of: ledgerThumb }} label="Taxe foncière" value={`${fmtMoney(COSTS.landTaxPerParcel)}/j`} sub="par parcelle" />
      </Figs>
      <h5>Choisissez votre prochaine parcelle</h5>
      <p class="hint">Elle doit toucher votre terrain. La clôture s’agrandit d’elle-même.</p>
      <div class="sh-plots" style={{ '--cols': WORLD.COLS } as never}>
        {Array.from({ length: WORLD.ROWS * WORLD.COLS }, (_, i) => {
          const c = i % WORLD.COLS;
          const r = Math.floor(i / WORLD.COLS);
          const key = `${c},${r}`;
          const owned = s.parcels.includes(key);
          const chk = A.checkBuyParcel(s, key);
          const adj = !owned && A.parcelNeighbours(key).some((k) => s.parcels.includes(k));
          return (
            <button
              key={key}
              class={`sh-plot ${owned ? 'owned' : chk.ok ? 'buyable' : adj ? 'adj' : ''}`}
              disabled={owned || !adj}
              title={owned ? 'Votre parcelle' : chk.ok ? `Acheter pour ${fmtMoney(total)}, frais de notaire compris` : chk.reason}
              onClick={() => {
                game.look(...parcelCenter(c, r), 0.7);
                game.select({ kind: 'parcel', key });
                game.openPanel(null);
              }}
            >
              <b>
                {String.fromCharCode(65 + c)}
                {r + 1}
              </b>
              <small>{owned ? 'à vous' : adj ? euros(total) : ''}</small>
            </button>
          );
        })}
        <div class="sh-road">Route du village</div>
      </div>
    </>
  );
}
