// Les fiches qui s'ouvrent à droite quand on clique sur la ferme : une volaille, un bâtiment, un salarié, le
// chien, un robot, une parcelle… Leur apparence commune est dans Sheet.tsx (styles : sheet.css).
import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { AUTO_DOOR, BIRD_ORDERS, BREEDING, CLEARING, COMPOST, DOG, EGG_TYPES, GRADES, GRASS, HEALTH, KNACKER, LAYING, NATURE, OLD_AGE, PARCELS, ROBOT, TIME, WATER as WATER_COST, WORKER_SKILLS, WORLD, notaryFee, parcelCost, parcelPrice } from '../config/balance';
import { BREEDS, isGoose, skinName } from '../config/breeds';
import { BUILDINGS, type BuildingLevel } from '../config/buildings';
import { ROLES, femName } from '../config/staff';
import { birdPortrait, crewScene, eggPairThumb, eggPortrait, lookOf } from '../render/pageThumbs';
import { buildingThumb, dogThumb, parcelThumb, robotThumb, sackThumb, waterThumb } from '../render/thumbs';
import * as A from '../sim/actions';
import { crowdedChicks, crowdedGoslings, dadCount, eggHatchIn, fertileStock, fertility, growthLabel, growthStage, hatchesGeese, incubatable, incubateAll, incubatingCount, isIncubator, loadIncubator, nextHatchIn, roosterCount, toggleIncubatorAuto } from '../sim/breeding';
import { cleaningCost } from '../sim/buildings';
import { parcelKeyOfCell } from '../sim/core';
import { buyDog, checkBuyDog } from '../sim/dog';
import { farmLevel, fmtMoney, maxParcelsOf } from '../sim/economy';
import { parcelGrass } from '../sim/grass';
import { actLabel, eggsPerDayOf, henStatus, henValue, productivity } from '../sim/hens';
import { customersPerDay, lostToday, queueLength, refPrice, standCounters } from '../sim/market';
import { arrival, checkCallKnacker, exposed, hoursDead, isRotten, knackerPrice } from '../sim/knacker';
import { hostedIncubators, incubatorSeat, nurseryCount, nurseryPlan, readyToLeave } from '../sim/nursery';
import { parcelPerks } from '../sim/perks';
import { birdPrice, birdWord, petRoom, petShopOf, sellable, stockBird, unstockBird } from '../sim/petshop';
import { buildingsOf, coopOccupancy, getBuilding, getHen, lvl, storageCapacity, storedCount } from '../sim/queries';
import { eggRefNow, goldEggValue, phoenixEggValue } from '../sim/realMarkets';
import { hopperCount, nextUpgradePrice, robotCapacity, sellRobot, upgradeRobot } from '../sim/robots';
import { season, seasonIndex } from '../sim/seasons';
import { SHOW_HOUR, eligible, enterShow, nextShowDay, showScore } from '../sim/show';
import type { Building, BuildingType, Carcass, EggType, Hen, Robot, Worker, WorkerSkill } from '../sim/types';
import { wildPlants } from '../sim/wild';
import { basketCount, buyWorkerSkill, endLabel, fire, startLabel } from '../sim/workers';
import { Bar, Btn, Icon, n1, useGame } from './common';
import { Pic, euros, int, mainBreed } from './Page';
import { SellerCard } from './PetShop';
import { Acts, Ask, Fact, Facts, Line, Lines, Note, Now, Offer, Part, Points, Priced, Sheet, Stock, Switch, Tag, Upgrade, Vital, Vitals, type Art, type Change } from './Sheet';
import { GeneStars } from './Show';
import { RestockToggle, workerStats, workerStatus } from './Team';

export function Inspector() {
  const game = useGame();
  const s = game.state;
  const sel = game.selection;
  if (!sel || game.placing) return null;
  let body: ComponentChildren = null;
  if (sel.kind === 'hen') {
    const h = getHen(s, sel.id);
    if (h) body = <HenSheet h={h} />;
  } else if (sel.kind === 'body') {
    const c = s.carcasses.find((x) => x.id === sel.id);
    if (c) body = <BodySheet c={c} />;
  } else if (sel.kind === 'building') {
    const b = getBuilding(s, sel.id);
    if (b) body = <BuildingSheet b={b} />;
  } else if (sel.kind === 'worker') {
    const w = s.workers.find((x) => x.id === sel.id);
    if (w) body = <WorkerSheet w={w} />;
  } else if (sel.kind === 'dog') body = s.dog ? <DogSheet /> : <HouseDogSheet />;
  else if (sel.kind === 'robot') {
    const r = s.robots.find((x) => x.id === sel.id);
    if (r) body = <RobotSheet r={r} />;
  } else if (sel.kind === 'parcel') body = s.parcels.includes(sel.key) ? <LandSheet at={sel.key} /> : <LandForSale at={sel.key} />;
  else if (sel.kind === 'petbird') {
    const h = s.petShop.birds.find((x) => x.id === sel.id);
    if (h) body = <PetBirdSheet h={h} />;
  } else if (sel.kind === 'petplot') body = petShopOf(s) ? null : <PetPlotSheet />;
  if (!body) return null;
  // (chaque élément a sa fiche à lui : une vente ou un démontage à confirmer ne passe jamais au suivant)
  const key = `${sel.kind}:${'id' in sel ? sel.id : 'key' in sel ? sel.key : ''}`;
  return (
    <section class="inspector" aria-label="Fiche de la sélection">
      <div class="in-sheet" key={key}>
        {body}
      </div>
    </section>
  );
}

// -------------------------------------------------------------------- Images ----
const birdArt = (h: Pick<Hen, 'breed' | 'rooster' | 'young' | 'skin' | 'black' | 'golden' | 'legendary'>): Art => ({ id: lookOf(h), of: () => birdPortrait(h) });
const buildingArt = (type: BuildingType, level: number): Art => ({ id: `in:${type}:${level}`, of: () => buildingThumb(type, level, true) });
const eggArt = (type: EggType): Art => ({ id: `in:egg:${type}`, of: () => eggPortrait(type) });
const EGGS: Art = { id: 'eggs', of: eggPairThumb };
const GRAIN: Art = { id: 'in:sack', of: () => sackThumb('medium', true) };
const WATER: Art = { id: 'in:tank', of: () => waterThumb('w1000', true) };
/** L'œuf que pond cette poule. */
const eggOf = (h: Hen): EggType => (h.legendary ? 'phenix' : h.golden ? 'or' : BREEDS[h.breed].egg);

const s_ = (n: number, one: string, many = `${one}s`) => `${int(n)} ${n > 1 ? many : one}`;
const pc = (v: number) => `${Math.round(v * 100)} %`;

// ------------------------------------------------------------------ Volailles ----
function ageLabel(age: number) {
  if (age < LAYING.rampDays) return 'jeune pondeuse';
  if (age <= LAYING.declineStart) return 'pleine ponte';
  if (age <= LAYING.declineEnd) return 'pond de moins en moins';
  return age < OLD_AGE.from ? 'poule âgée' : 'très vieille poule';
}

/** Coq, coquelet, poussin, poulette ; jars, oie, oison pour les oies. */
export function birdRole(h: Hen) {
  const goose = isGoose(h.breed);
  if (h.young) {
    if (growthStage(h) < 3) return goose ? 'Oison' : 'Poussin';
    if (goose) return h.rooster ? 'Jeune jars' : 'Jeune oie';
    return h.rooster ? 'Coquelet' : 'Poulette';
  }
  if (goose) return h.rooster ? 'Jars' : 'Oie';
  return h.rooster ? 'Coq' : 'Poule';
}

/** Les œufs d'une race, sauf si son trait le dit déjà (« Œufs bleus »). */
function eggsOf(breed: Hen['breed']) {
  const eggs = EGG_TYPES[BREEDS[breed].egg].many;
  return eggs === BREEDS[breed].trait.toLowerCase() ? undefined : eggs;
}
/** « Coq, Marans », « Rousse des prés, Isa Brown » : ce qu'elle est, sa race, son plumage. */
function kindOf(h: Hen) {
  const goose = isGoose(h.breed);
  const parts = [goose || h.rooster || h.young ? birdRole(h) : '', goose ? '' : BREEDS[h.breed].name, h.skin && !h.black && !h.golden && !h.legendary ? skinName(h.breed, h.skin)?.replace(/^Rousse /, '') : ''];
  return parts.filter(Boolean).join(', ');
}

/** Ce qui la rend unique. */
function Rare({ h }: { h: Hen }) {
  if (h.legendary) return <Note tone="gold">Poule légendaire : elle est immortelle et pond un œuf légendaire tous les 4 jours.</Note>;
  if (h.golden) return <Note tone="gold">Poule aux œufs d’or : elle pond un œuf d’or tous les 2 jours.</Note>;
  if (h.black) return <Note tone="gold">{h.rooster ? 'Un coq entièrement noir' : 'Une poule entièrement noire'} : rarissime.</Note>;
  return null;
}

function HenSheet({ h }: { h: Hen }) {
  const game = useGame();
  const s = game.state;
  const st = henStatus(h);
  const [confirm, setConfirm] = useState(false);
  const goose = isGoose(h.breed);
  const coop = getBuilding(s, h.coopId);
  const ill = h.sick || h.health < HEALTH.warnAt;
  const layer = !h.rooster && !h.young;
  const dads = dadCount(s, goose);
  const heal = (
    <Btn kind={ill ? 'primary' : 'soft'} block={ill} onClick={() => game.act(() => A.healHen(s, h.id), 'buy')}>
      <Icon name="heart" size={16} /> Soigner · {fmtMoney(HEALTH.vetCost)}
    </Btn>
  );
  const shop = petShopOf(s) && sellable(h);
  const price = shop ? birdPrice(s, h) : 0;
  return (
    <Sheet
      title={h.name}
      sub={kindOf(h)}
      art={birdArt(h)}
      small={!!h.young && growthStage(h) < 3}
      rename={(name) => game.act(() => A.renameHen(s, h.id, name))}
      tags={
        <>
          <Tag tone={st.tone}>{st.label}</Tag>
          {goose && growthStage(h) >= 3 && <span class={`sex-chip ${h.rooster ? 'male' : 'female'}`}>{h.rooster ? '♂ Mâle' : '♀ Femelle'}</span>}
        </>
      }
      foot={
        confirm ? (
          <Ask text={`Vendre ${h.name} pour ${fmtMoney(henValue(h))} ?`} yes="Vendre" onYes={() => game.act(() => A.sellHen(s, h.id), 'coin')} onNo={() => setConfirm(false)} />
        ) : (
          <>
            {shop && (
              <Btn kind="soft" disabled={petRoom(s) <= 0} title={petRoom(s) <= 0 ? 'Les parcs sont pleins' : h.black ? 'Il attendra dans son parc le camion d’un revendeur' : 'Elle attendra un client à la vente de poules pondeuses'} onClick={() => game.act(() => stockBird(s, h.id), 'pop')}>
                <Priced what="Mettre en vente" price={fmtMoney(price)} />
              </Btn>
            )}
            <Btn kind="ghost" title="Revente directe à prix cassé : la vente de poules pondeuses rapporte bien plus" onClick={() => setConfirm(true)}>
              <Priced what={shop ? 'Revente directe' : 'Vendre'} price={fmtMoney(henValue(h))} />
            </Btn>
          </>
        )
      }
    >
      <Now>{actLabel(h)}</Now>
      <Rare h={h} />
      {/* une poule qui va mal : la soigner est la première chose à faire, le bouton passe tout en haut */}
      {ill && heal}
      <Vitals>
        <Vital glyph="health" label="Santé" value={h.health} />
        <Vital glyph="heart" label="Bien-être" value={h.wellbeing} title="Confort du poulailler, propreté, herbe, espace" />
        <Vital glyph="grain" label="Satiété" value={h.satiety} title="L’inverse de la faim : à 100 %, elle est repue" />
        <Vital glyph="drop" label="Hydratation" value={h.hydration} title="L’inverse de la soif : à 100 %, elle est désaltérée" />
        <Vital glyph="worm" label="Protéines" value={h.protein ?? 0} title="Vers et insectes du compost : bien-être, ponte et qualité des œufs" />
        {h.young ? (
          <Vital glyph="sprout" label="Croissance" value={(1 - h.young / BREEDING.growthDays) * 100} tone="blue" />
        ) : h.rooster ? (
          <Vital glyph="egg" label="Fécondité" value={fertility(s, goose) * 100} tone="blue" title="La part des œufs fécondés à la ferme" />
        ) : (
          <Vital glyph="egg" label="Prochain œuf" value={Math.min(1, h.layProgress) * 100} tone="blue" />
        )}
      </Vitals>
      {!!h.young && <Note>{growthLabel(h)}.</Note>}
      <Part title="Qualités" aside={!h.young && <span title="Note estimée au concours agricole">Concours : {showScore(h)} pts</span>}>
        <GeneStars h={h} />
        <Note>{goose ? (h.rooster ? 'Il les transmet à ses oisons.' : 'Elle les transmet à ses oisons, avec le jars.') : h.rooster ? 'Il les transmet à ses poussins.' : 'Elle les transmet à ses poussins, avec le coq.'}</Note>
      </Part>
      <Part>
        <Facts>
          <Fact label="Âge" value={`${int(h.age)} j`} sub={h.young ? (h.rooster ? 'né à la ferme' : 'née à la ferme') : h.rooster ? 'reproducteur' : ageLabel(h.age)} />
          {h.young ? (
            <Fact label="Adulte dans" value={`${Math.ceil(h.young)} j`} sub={h.rooster ? (goose ? 'deviendra un jars' : 'deviendra un coq') : 'puis elle pondra'} />
          ) : h.rooster ? (
            <Fact label={goose ? 'Jars à la ferme' : 'Coqs à la ferme'} value={dads} sub={`un pour ${BREEDING.hensPerRooster} ${goose ? 'oies' : 'poules'} environ`} />
          ) : (
            <Fact label="Productivité" value={pc(productivity(h))} sub={`environ ${n1(eggsPerDayOf(h))} œufs / jour`} />
          )}
          {layer ? <Fact label="Œufs pondus" value={int(h.eggsLaid)} sub={EGG_TYPES[eggOf(h)].many} /> : <Fact label="Race" value={BREEDS[h.breed].trait} sub={eggsOf(h.breed)} />}
          <Fact label="Valeur" value={euros(henValue(h))} sub={coop ? lvl(coop).name : 'sans abri'} />
        </Facts>
      </Part>
      {!h.rooster && <EggValue h={h} />}
      <Acts>
        {!h.young &&
          (s.show.entryId === h.id ? (
            <Note tone="good">{h.rooster ? 'Inscrit' : 'Inscrite'} au concours du jour {nextShowDay(s)}.</Note>
          ) : (
            <Btn kind="soft" disabled={!eligible(h)} title={eligible(h) ? `Prochain concours : jour ${nextShowDay(s)}, ${SHOW_HOUR} h` : 'Elle doit être en bonne santé'} onClick={() => game.act(() => enterShow(s, h.id), 'buy')}>
              <Icon name="trophy" size={16} /> Inscrire au concours
            </Btn>
          ))}
        {!ill && h.health < 95 && heal}
        {!h.young && h.age >= LAYING.declineStart && (
          <Btn kind="soft" title="Elle pond moins : une association ou des particuliers seront heureux de l’accueillir" onClick={() => game.act(() => A.rehomeHen(s, h.id), 'pop')}>
            Confier à une association
          </Btn>
        )}
      </Acts>
    </Sheet>
  );
}

/** Ce que valent ses œufs : valeur de l'œuf (indexée sur l'inflation réelle) et marché du jour. */
function EggValue({ h }: { h: Hen }) {
  const s = useGame().state;
  const type = eggOf(h);
  const rare = h.legendary ? { label: 'chez le collectionneur', cents: phoenixEggValue() } : h.golden ? { label: '60 g d’or, au cours du jour', cents: goldEggValue() } : null;
  return (
    <div class={`in-egg egg-${type}`}>
      <Pic id={`in:egg:${type}`} of={() => eggPortrait(type)} />
      {rare ? (
        <div>
          <span>Un de ses œufs</span>
          <b>{euros(rare.cents)}</b>
          <small>{rare.label}</small>
        </div>
      ) : (
        <>
          <div>
            <span>Un œuf vaut</span>
            <b>{euros(eggRefNow(type))}</b>
          </div>
          <div>
            <span>Marché du jour</span>
            <b>{euros(refPrice(s, type))}</b>
          </div>
        </>
      )}
    </div>
  );
}

/** « 5 h », « 2 jours » : depuis quand. */
const since = (h: number) => (h < 1 ? 'À l’instant' : h < 48 ? `${Math.floor(h)} h` : `${Math.floor(h / 24)} jours`);

/** Une volaille morte : de quoi, ce que risquent les autres, et l'équarrisseur à appeler. */
function BodySheet({ c }: { c: Carcass }) {
  const game = useGame();
  const s = game.state;
  const rotten = isRotten(s, c);
  const near = exposed(s, c).length;
  const n = s.carcasses.length;
  const K = s.knacker;
  const chk = checkCallKnacker(s);
  const left = Math.max(1, Math.ceil(KNACKER.freshHours - hoursDead(s, c)));
  return (
    <Sheet
      title={c.name}
      sub={kindOf(c as Carcass & Hen)}
      art={birdArt(c)}
      small={!!c.young && growthStage(c as Carcass & Hen) < 3}
      gone
      tags={<Tag tone={rotten ? 'bad' : 'warn'}>{rotten ? 'Se décompose' : 'À faire enlever'}</Tag>}
      foot={
        K ? undefined : (
          <Btn kind="primary" disabled={!chk.ok} title={chk.reason} onClick={() => game.callKnacker()}>
            Appeler l’équarrisseur · {euros(knackerPrice(s))}
          </Btn>
        )
      }
    >
      <Facts>
        <Fact label={c.rooster ? 'Mort' : 'Morte'} value={c.cause} />
        <Fact label="Depuis" value={since(hoursDead(s, c))} />
        <Fact label="Volailles à proximité" value={int(near)} sub={`à moins de ${KNACKER.reach} m`} />
        <Fact label="Corps à enlever" value={int(n)} sub="dans toute la ferme" />
      </Facts>
      {K ? (
        <Note tone="good">L’équarrisseur est prévenu : {arrival(s, K)}. Il emporte tous les corps d’un coup.</Note>
      ) : rotten ? (
        <Note tone="warn">Le corps répand des bactéries : les volailles qui passent à côté risquent de tomber malades, chaque jour davantage.</Note>
      ) : (
        <Note>Aucun danger pendant encore {left} h. Ensuite, le corps répandra des bactéries et les volailles proches risqueront de tomber malades.</Note>
      )}
      {!K && (
        <Lines>
          <Line label="Déplacement du camion">{euros(KNACKER.travel)}</Line>
          <Line label={`Corps emportés, ${n} × ${euros(KNACKER.perBird)}`}>{euros(n * KNACKER.perBird)}</Line>
        </Lines>
      )}
      <Switch
        on={s.settings.autoKnacker}
        set={(on) => {
          s.settings.autoKnacker = on;
          game.changed();
        }}
        title="L’appeler automatiquement"
        text="Il est prévenu dès qu’une volaille meurt, et son passage est payé tout de suite."
      />
    </Sheet>
  );
}

/** Une volaille dans son parc, à la vente de poules pondeuses. */
function PetBirdSheet({ h }: { h: Hen }) {
  const game = useGame();
  const s = game.state;
  const who = `${h.rooster ? 'Ce' : 'Cette'} ${birdWord(isGoose(h.breed), 1, !!h.rooster)}`;
  return (
    <Sheet
      title={h.name}
      sub={kindOf(h)}
      art={birdArt(h)}
      tags={<Tag tone="good">{h.ship ? 'Part en camion' : 'À vendre'}</Tag>}
      foot={
        <Btn
          kind="primary"
          disabled={!!h.ship}
          onClick={() => {
            if (game.act(() => unstockBird(s, h.id), 'pop')) game.select(null);
          }}
        >
          <Icon name="home" size={16} /> Reprendre à la ferme
        </Btn>
      }
    >
      <div class="in-price">
        <span>{h.black ? 'Valeur, pour un revendeur' : 'Prix en boutique'}</span>
        <b>{euros(birdPrice(s, h))}</b>
      </div>
      {h.genes && (
        <Part title="Qualités">
          <GeneStars h={h} />
        </Part>
      )}
      <Note>
        {h.ship
          ? `${who} part avec le camion du revendeur.`
          : h.black
            ? `${h.rooster ? 'Ce coq noir' : 'Cette poule noire'} attend le camion d’un revendeur, le seul à payer ce qu’${h.rooster ? 'il' : 'elle'} vaut. Vous pouvez encore changer d’avis.`
            : `${who} attend un client dans son parc. Vous pouvez encore changer d’avis.`}
      </Note>
      <Acts>
        <Btn kind="soft" onClick={() => game.openPanel('market', 'pets')}>
          Gérer les prix
        </Btn>
      </Acts>
    </Sheet>
  );
}

// --------------------------------------------------------- Chien, robot, salariés ----
const DOG_ART: Art = { id: 'in:dog', of: () => dogThumb(true) };

/** Le chien de la maison, pas encore adopté comme chien de garde. */
function HouseDogSheet() {
  const game = useGame();
  const s = game.state;
  const chk = checkBuyDog(s);
  return (
    <Sheet
      title="Le chien de la maison"
      sub="Somnole devant le perron"
      art={DOG_ART}
      foot={
        <Btn kind="primary" disabled={!chk.ok} title={chk.reason} onClick={() => game.act(() => buyDog(s), 'buy')}>
          {chk.ok || chk.reason === 'Fonds insuffisants' ? `Adopter · ${fmtMoney(DOG.price)}` : chk.reason}
        </Btn>
      }
    >
      <p class="in-text">Adoptez-le comme chien de garde : il fera sa ronde autour de l’enclos et chassera les renards et les buses avant qu’ils n’approchent des poules.</p>
      <Points>
        <li>Renards et buses ne s’approchent presque plus</li>
        <li>S’il en surgit un, il fonce en aboyant et le fait détaler</li>
      </Points>
      <Lines>
        <Line label="Croquettes">{fmtMoney(DOG.upkeepPerDay)} / jour</Line>
      </Lines>
      {!chk.ok && chk.reason === 'Fonds insuffisants' && <Note tone="warn">Il vous manque {fmtMoney(DOG.price - s.money)}.</Note>}
    </Sheet>
  );
}

function DogSheet() {
  const s = useGame().state;
  const d = s.dog!;
  const what = d.act === 'chase' ? 'Fonce sur le prédateur en aboyant !' : d.act === 'sleep' ? 'Dort devant sa niche' : d.act === 'sit' ? 'Assis, il surveille les abords' : 'Fait sa ronde autour de l’enclos';
  return (
    <Sheet title={d.name} sub="Chien de garde" art={DOG_ART} tags={<Tag tone="good">Depuis le jour {d.boughtDay}</Tag>}>
      <Now>{what}</Now>
      <Points>
        <li>Renards et buses ne s’approchent presque plus de la ferme</li>
        <li>Il fait sa ronde autour de l’enclos, toujours à l’extérieur</li>
        <li>S’il en surgit un, il fonce en aboyant et le fait détaler (il lâche sa proie)</li>
      </Points>
      <Lines>
        <Line label="Croquettes">{fmtMoney(DOG.upkeepPerDay)} / jour</Line>
      </Lines>
    </Sheet>
  );
}

const ROBOT_TASKS: Record<Robot['task'], string> = {
  idle: 'En attente',
  egg: 'Va ramasser un œuf au sol',
  nest: 'Vide un pondoir',
  unload: 'Décharge au stockage',
  dock: 'Retour à la borne',
};

function RobotSheet({ r }: { r: Robot }) {
  const game = useGame();
  const s = game.state;
  const [confirm, setConfirm] = useState(false);
  const n = hopperCount(r);
  const cap = robotCapacity(r);
  const up = nextUpgradePrice(r);
  const charging = r.task === 'dock' && !r.path.length;
  const refund = Math.round(ROBOT.price * ROBOT.resale);
  const art: Art = { id: 'in:robot', of: () => robotThumb(true) };
  return (
    <Sheet
      title="Robot ramasseur"
      sub={r.level === 3 ? 'Il avale les œufs au vol' : r.level === 2 ? 'Modèle rapide' : 'Premier modèle'}
      art={art}
      level={[r.level ?? 1, 3]}
      foot={
        confirm ? (
          <Ask text={`Revendre ce robot pour ${fmtMoney(refund)} ?`} yes="Revendre" onYes={() => game.act(() => sellRobot(s, r.id), 'coin')} onNo={() => setConfirm(false)} />
        ) : (
          <Btn kind="ghost" onClick={() => setConfirm(true)}>
            Revendre · {fmtMoney(refund)}
          </Btn>
        )
      }
    >
      <Now>{charging ? (r.battery >= 99 ? 'Sur sa borne, prêt à repartir' : 'En charge sur sa borne') : ROBOT_TASKS[r.task]}</Now>
      <Stock pic={EGGS} tint="eggs" label="Bac" value={n} of={cap} unit="œufs" ratio={n / Math.max(1, cap)} />
      <Vitals>
        <Vital glyph="battery" label="Batterie" value={r.battery} />
      </Vitals>
      <Lines>
        <Line label={`Ramassés depuis le jour ${r.boughtDay}`}>{s_(r.total, 'œuf')}</Line>
        <Line label="Électricité">{fmtMoney(ROBOT.upkeepPerDay)} / jour</Line>
      </Lines>
      {up !== null && (
        <Upgrade
          level={r.level === 2 ? 3 : 2}
          name={r.level === 2 ? 'Il avale les œufs au vol' : 'Modèle rapide'}
          art={art}
          changes={[{ what: 'Bac', from: `${cap}`, to: `${r.level === 2 ? ROBOT.capacity3 : ROBOT.capacity2} œufs` }]}
          perks={[
            r.level === 2
              ? 'Il fonce à travers les œufs et en avale plusieurs à la fois, sans presque jamais s’arrêter. Encore plus rapide.'
              : 'Il file droit vers les œufs en virant sans s’arrêter, roule presque deux fois plus vite et avale les œufs deux fois plus vite.',
          ]}
          label={`Améliorer · ${fmtMoney(up)}`}
          disabled={s.money < up}
          missing={s.money < up ? `Il vous manque ${fmtMoney(up - s.money)}` : undefined}
          onClick={() => game.act(() => upgradeRobot(s, r.id), 'build')}
        />
      )}
      <Note>Il ramasse d’abord les œufs pondus au sol, avant qu’ils ne pourrissent, puis vide les pondoirs et décharge au stockage. Il reste à l’intérieur des clôtures, ne touche jamais une poule et retourne se recharger seul.</Note>
    </Sheet>
  );
}

function WorkerSheet({ w }: { w: Worker }) {
  const game = useGame();
  const s = game.state;
  const def = ROLES[w.role];
  const st = workerStatus(w);
  const [confirm, setConfirm] = useState(false);
  const carried = basketCount(w);
  const fem = femName(w.name);
  return (
    <Sheet
      title={w.name}
      sub={def.title}
      art={{ id: `in:worker:${w.role}:${w.look}:${fem}`, of: () => crewScene([{ role: w.role, look: w.look, fem }]) }}
      tall
      tags={<Tag>{fmtMoney(def.wage)} / jour</Tag>}
      foot={
        confirm ? (
          <Ask text={`Licencier ${w.name} ?`} yes="Licencier" onYes={() => game.act(() => fire(s, w.id))} onNo={() => setConfirm(false)} />
        ) : (
          <>
            <Btn kind="soft" onClick={() => game.openPanel('team')}>
              Toute l’équipe
            </Btn>
            <Btn kind="ghost" onClick={() => setConfirm(true)}>
              Licencier
            </Btn>
          </>
        )
      }
    >
      <Now>{st.label}</Now>
      <Lines>
        {carried > 0 && <Line label="Dans son panier">{s_(carried, 'œuf')}</Line>}
        <Line label="Aujourd’hui">{workerStats(w, 'today') || '—'}</Line>
        <Line label={`Depuis le jour ${w.hiredDay}`}>{workerStats(w, 'total') || '—'}</Line>
        <Line label="Horaires">
          {startLabel(w.role)} – {endLabel(w.role)}
        </Line>
      </Lines>
      <Part title="Ce que ça change">
        <Points>
          {def.boosts.map((b) => (
            <li key={b}>{b}</li>
          ))}
        </Points>
        <Note>{w.role === 'farmhand' ? 'Il ouvre les trappes à l’aube et ne rentre qu’après avoir enfermé les poules.' : 'Le soir, retour à la maison.'}</Note>
      </Part>
      {w.role === 'farmhand' && <RestockToggle />}
      {w.role === 'farmhand' && <WorkerSkills w={w} />}
    </Sheet>
  );
}

/** Les droits qu'on peut acheter pour un commis : une fois pour toutes, il s'en occupe ensuite tout seul. */
function WorkerSkills({ w }: { w: Worker }) {
  const game = useGame();
  const s = game.state;
  return (
    <Part title="Options">
      {(Object.keys(WORKER_SKILLS) as WorkerSkill[]).map((k) => {
        const d = WORKER_SKILLS[k];
        const has = !!w.skills?.includes(k);
        return (
          <Offer key={k} title={d.name} text={d.desc} tone={has ? 'got' : ''}>
            {has ? (
              <Tag tone="good">Acquise</Tag>
            ) : (
              <Btn kind="primary" small disabled={s.money < d.price} title={s.money < d.price ? 'Fonds insuffisants' : undefined} onClick={() => game.act(() => buyWorkerSkill(s, w.id, k), 'coin')}>
                {fmtMoney(d.price)}
              </Btn>
            )}
          </Offer>
        );
      })}
    </Part>
  );
}

// ------------------------------------------------------------------- Bâtiments ----
/** Ce qui change d'un niveau au suivant. */
function changesOf(type: BuildingType, cur: BuildingLevel, next: BuildingLevel): Change[] {
  const out: Change[] = [];
  const add = (what: string, from: string | number | undefined, to: string | number) => out.push({ what, from: from === undefined ? undefined : String(from), to: String(to) });
  const cap = (unit: string, what = 'Capacité') => add(what, int(cur.capacity), `${int(next.capacity)} ${unit}`);
  if (type === 'coop' || type === 'goosehouse') {
    cap(type === 'goosehouse' ? 'oies' : 'poules');
    add('Confort', pc(cur.comfort ?? 0), pc(next.comfort ?? 0));
  }
  if (type === 'nest') {
    cap('œufs');
    add('Qualité des œufs', `+${pc(cur.quality ?? 0)}`, `+${pc(next.quality ?? 0)}`);
  }
  if (type === 'feeder') {
    cap('rations');
    add('Gaspillage', pc(cur.waste ?? 0), pc(next.waste ?? 0));
    add('Places', cur.slots, `${next.slots}`);
  }
  if (type === 'drinker') {
    cap('L');
    add('Places', cur.slots, `${next.slots}`);
  }
  if (type === 'storage') {
    cap('œufs');
    add('Vieillissement', `×${n1(cur.decay ?? 1)}`, `×${n1(next.decay ?? 1)}`);
  }
  if (type === 'dustbath') {
    add('Bien-être', `+${cur.wellbeing}`, `+${next.wellbeing}`);
    add('Places', cur.slots, `${next.slots}`);
  }
  if (type === 'pond') {
    cap('L', 'Réserve');
    add('Pluie', `+${cur.regen}`, `+${next.regen} L / jour`);
    add('Bien-être', `+${cur.wellbeing}`, `+${next.wellbeing}`);
  }
  if (type === 'incubator' || type === 'gooseincubator') {
    cap('œufs');
    add('Éclosions', `+${pc(cur.quality ?? 0)}`, `+${pc(next.quality ?? 0)}`);
  }
  if (type === 'petshop') {
    cap('volailles', 'Parcs');
    add('Clients', n1(cur.flow ?? 0), `${n1(next.flow ?? 0)} / h`);
  }
  if (type === 'nursery') {
    add('Couveuses', 1, '2 emplacements');
    cap('poussins');
    add('Croissance', `+${pc((cur.growth ?? 1) - 1)}`, `+${pc((next.growth ?? 1) - 1)}`);
  }
  if (type === 'compost') {
    cap('portions');
    add('Production', `+${cur.regen}`, `+${next.regen} / jour`);
  }
  if (type === 'stand') {
    add('Clients', n1(cur.flow ?? 0), `${n1(next.flow ?? 0)} / h`);
    add('Paniers', `×${n1(cur.qtyMult ?? 1)}`, `×${n1(next.qtyMult ?? 1)}`);
    if ((next.counters ?? 1) > (cur.counters ?? 1)) add('Guichets', cur.counters ?? 1, `${next.counters}`);
  }
  const at = (L: BuildingLevel) => [L.w ?? BUILDINGS[type].w, L.d ?? BUILDINGS[type].d];
  const [w0, d0] = at(cur);
  const [w1, d1] = at(next);
  if (w1 !== w0 || d1 !== d0) add('Taille', `${w0} × ${d0}`, `${w1} × ${d1} cases`);
  if (cur.upkeep || next.upkeep) add('Entretien', fmtMoney(cur.upkeep), `${fmtMoney(next.upkeep)} / j`);
  return out;
}
const grows = (type: BuildingType, cur: BuildingLevel, next: BuildingLevel) => (next.w ?? BUILDINGS[type].w) !== (cur.w ?? BUILDINGS[type].w) || (next.d ?? BUILDINGS[type].d) !== (cur.d ?? BUILDINGS[type].d);
/** Ils tiennent au ras du sol : leur photo reste petite sur la colline. */
const LOW: BuildingType[] = ['bush', 'dustbath', 'flowerbed', 'pond'];

function BuildingSheet({ b }: { b: Building }) {
  const game = useGame();
  const s = game.state;
  const def = BUILDINGS[b.type];
  const L = lvl(b);
  const next = def.levels[b.level];
  const top = def.levels.length;
  const up = A.checkUpgrade(s, b.id);
  const poor = up.reason === 'Fonds insuffisants';
  return (
    <Sheet
      title={L.name}
      sub={L.name.toLowerCase().includes(def.name.toLowerCase()) ? undefined : def.name}
      art={buildingArt(b.type, b.level)}
      tall={b.type === 'scarecrow'}
      small={LOW.includes(b.type) || (b.level === 1 && (b.type === 'drinker' || b.type === 'feeder'))}
      level={[b.level, top]}
      tags={L.upkeep > 0 && <Tag title="Prélevé chaque nuit">Entretien {fmtMoney(L.upkeep)} / jour</Tag>}
      foot={<Tools b={b} />}
    >
      <BuildingBody b={b} />
      {next && (
        <Upgrade
          level={b.level + 1}
          name={next.name}
          art={buildingArt(b.type, b.level + 1)}
          changes={changesOf(b.type, L, next)}
          perks={[...(next.perk ? [`${next.perk}.`] : []), ...(grows(b.type, L, next) ? ['S’il manque de la place, il se décale tout seul.'] : [])]}
          label={up.ok || poor ? `Améliorer · ${fmtMoney(next.cost)}` : (up.reason ?? 'Améliorer')}
          disabled={!up.ok}
          title={up.reason}
          missing={!up.ok && poor ? `Il vous manque ${fmtMoney(next.cost - s.money)}` : undefined}
          onClick={() => game.act(() => A.upgrade(s, b.id), 'build')}
        />
      )}
      <Part>
        {L.upkeep > 0 && top > 1 && (
          <Line label="Entretien" tone="upkeep">
            {fmtMoney(L.upkeep)} / jour
          </Line>
        )}
        <Note>{def.description}</Note>
      </Part>
    </Sheet>
  );
}

/** Déplacer, pivoter, démonter : toujours en bas de la fiche d'un bâtiment. */
function Tools({ b }: { b: Building }) {
  const game = useGame();
  const s = game.state;
  const def = BUILDINGS[b.type];
  const [confirm, setConfirm] = useState(false);
  const clear = A.clearingCost(b);
  const back = A.demolishRefund(s, b.id);
  const dem = A.checkDemolish(s, b.id);
  if (confirm)
    return (
      <Ask
        text={clear ? `L’enlever coûte ${fmtMoney(clear)}.` : back > 0 ? `Le démonter vous rend ${fmtMoney(back)}.` : 'Le démonter ne rapporte rien.'}
        yes={clear ? 'Enlever' : 'Démonter'}
        onYes={() => game.act(() => A.demolish(s, b.id), 'build')}
        onNo={() => setConfirm(false)}
      />
    );
  if (!def.movable && def.unique) return null;
  return (
    <div class="in-tools">
      {def.movable && (
        <button onClick={() => game.startPlacing(b.type, b.id)}>
          <Icon name="move" size={18} /> Déplacer
        </button>
      )}
      {A.canRotate(b) && (
        <button onClick={() => game.act(() => A.rotate(s, b.id), 'build')} title="Pivoter d’un quart de tour (touche R ; 4 appuis : un tour complet)">
          <Icon name="rotate" size={18} /> Pivoter <kbd>R</kbd>
        </button>
      )}
      {!def.unique && (
        <button disabled={!dem.ok} title={dem.reason ?? (clear ? `L’enlever coûte ${fmtMoney(clear)}` : back > 0 ? `Le démonter rend ${fmtMoney(back)}` : undefined)} onClick={() => setConfirm(true)}>
          <Icon name="bin" size={18} /> {clear ? 'Enlever' : 'Démonter'}
          {(clear || back) > 0 && <small>{clear ? fmtMoney(clear) : `+${fmtMoney(back)}`}</small>}
        </button>
      )}
    </div>
  );
}

/** Ce qu'il y a à savoir et à faire, selon le bâtiment. */
function BuildingBody({ b }: { b: Building }) {
  if (isIncubator(b)) return <IncubatorBody b={b} />;
  switch (b.type) {
    case 'coop':
    case 'goosehouse':
      return <CoopBody b={b} />;
    case 'nursery':
      return <NurseryBody b={b} />;
    case 'nest':
      return <NestBody b={b} />;
    case 'feeder':
    case 'drinker':
      return <TroughBody b={b} />;
    case 'storage':
      return <StorageBody />;
    case 'stand':
      return <StandBody />;
    case 'petshop':
      return <PetShopBody b={b} />;
    case 'compost':
      return <CompostBody b={b} />;
    case 'pond':
      return <PondBody b={b} />;
    default:
      return <Benefits b={b} />;
  }
}

function CoopBody({ b }: { b: Building }) {
  const game = useGame();
  const s = game.state;
  const L = lvl(b);
  const goose = b.type === 'goosehouse';
  const birds = goose ? 'oies' : 'poules';
  const n = coopOccupancy(s, b.id);
  const home = s.hens.filter((h) => h.coopId === b.id && h.act === 'sleep').length;
  const breed = goose ? 'oie' : mainBreed(s);
  return (
    <>
      <Stock pic={{ id: `bird:${breed}`, of: () => birdPortrait({ breed }) }} label={goose ? 'Oies' : 'Poules'} value={int(n)} of={int(L.capacity)} ratio={n / Math.max(1, L.capacity)} />
      <Vitals>
        <Vital glyph="clean" label="Propreté" value={b.cleanliness} />
        <Vital glyph="cosy" label="Confort" value={(L.comfort ?? 0) * 100} tone="blue" />
      </Vitals>
      <Acts>
        <Btn kind={b.cleanliness < 50 ? 'primary' : 'soft'} disabled={b.cleanliness > 92} title={b.cleanliness > 92 ? 'Il est déjà propre' : undefined} onClick={() => game.act(() => A.cleanCoop(s, b.id), 'build')}>
          <Icon name="broom" size={16} /> {b.cleanliness > 92 ? 'Déjà propre' : `Nettoyer · ${fmtMoney(cleaningCost(b))}`}
        </Btn>
        <Btn kind="ghost" onClick={() => game.act(() => A.toggleCoopDoor(s, b.id))} title="La nuit, une trappe fermée protège les poules endormies du renard">
          <Icon name={b.closed ? 'unlock' : 'lock'} size={16} /> {b.closed ? 'Ouvrir la trappe' : 'Fermer la trappe'}
        </Btn>
      </Acts>
      <Lines>
        <Line label={b.autoDoor ? 'Trappe automatique' : 'Trappe'}>{b.closed ? 'fermée' : 'ouverte'}</Line>
        <Line label="À l’abri en ce moment">
          {int(home)} {birds}
        </Line>
      </Lines>
      {b.autoDoor ? (
        <Note tone="good">La trappe s’ouvre seule au lever du jour et se ferme la nuit, dès que toutes les {birds} sont rentrées.</Note>
      ) : (
        <Offer title="Trappe automatique" text={`Elle s’ouvre au lever du jour et se ferme la nuit, ${birds} rentrées : à l’abri du renard sans y penser.`}>
          <Btn kind="primary" small disabled={s.money < AUTO_DOOR.cost} onClick={() => game.act(() => A.buyAutoDoor(s, b.id), 'build')}>
            Poser · {fmtMoney(AUTO_DOOR.cost)}
          </Btn>
        </Offer>
      )}
    </>
  );
}

function NestBody({ b }: { b: Building }) {
  const game = useGame();
  const s = game.state;
  const L = lvl(b);
  const n = b.eggIds.length;
  const full = n >= L.capacity;
  return (
    <>
      <Stock pic={EGGS} tint="eggs" label="Œufs au nid" value={n} of={L.capacity} ratio={n / Math.max(1, L.capacity)} tone={full ? 'bad' : 'warn'} />
      {full && <Note tone="warn">Pondoir plein : les poules pondent au sol !</Note>}
      <Btn kind="primary" block disabled={!n} onClick={() => game.act(() => A.collectFromNest(s, b.id), 'pop')} tut="nest">
        <Icon name="basket" size={17} /> {n ? `Ramasser ${s_(n, 'œuf')}` : 'Rien à ramasser'}
      </Btn>
      {L.autoCollect && <Note tone="good">Chaque heure, les œufs roulent tout seuls jusqu’au stockage.</Note>}
    </>
  );
}

/** Mangeoire ou abreuvoir : ce qu'il contient, ce que la réserve peut encore donner. */
function TroughBody({ b }: { b: Building }) {
  const game = useGame();
  const s = game.state;
  const L = lvl(b);
  const grain = b.type === 'feeder';
  const ratio = b.stock / Math.max(1, L.capacity);
  const left = grain ? s.grain : s.water;
  return (
    <>
      <Stock pic={grain ? GRAIN : WATER} tint={grain ? 'eggs' : 'water'} label={grain ? 'Grain' : 'Eau'} value={n1(b.stock)} of={L.capacity} unit={grain ? 'rations' : 'L'} ratio={ratio} tone="auto" />
      <Acts>
        {!L.auto && (
          <Btn kind={ratio < 0.4 ? 'primary' : 'soft'} onClick={() => game.act(() => (grain ? A.refillFeeder(s, b.id) : A.refillDrinker(s, b.id)), grain ? 'grain' : 'water')} tut={grain ? 'feeder' : undefined}>
            <Icon name={grain ? 'wheat' : 'drop'} size={16} /> Remplir
          </Btn>
        )}
        <Btn kind="ghost" onClick={() => game.openPanel('shop', 'grain')}>
          {grain ? 'Acheter du grain' : 'Acheter de l’eau'}
        </Btn>
      </Acts>
      <Lines>
        <Line label={grain ? 'Réserve de grain' : 'Cuve d’eau'} tone={left < 1 ? 'bad' : ''}>
          {int(left)} {grain ? 'rations' : 'L'}
        </Line>
        <Line label="Places">{L.slots}</Line>
        {grain && <Line label="Gaspillage">{pc(L.waste ?? 0)}</Line>}
        <Line label="Remplissage">{L.auto ? 'tout seul' : 'à la main'}</Line>
        {!grain && <Line label="Prix de l’eau">≈ {fmtMoney(WATER_COST.pricePerLiter(1))} / L</Line>}
      </Lines>
    </>
  );
}

function StandBody() {
  const game = useGame();
  const s = game.state;
  const lost = lostToday(s);
  return (
    <>
      <Facts>
        <Fact label="Clients attendus" value={Math.round(customersPerDay(s))} sub="par jour" />
        <Fact label="File d’attente" value={queueLength(s)} sub={s_(standCounters(s), 'guichet')} />
        <Fact label="Réputation" value={`★ ${Math.round(s.reputation)}`} sub="sur 100" />
        <Fact label="Partis sans acheter" value={lost ? <span class="neg">{lost}</span> : 0} sub="aujourd’hui" />
      </Facts>
      <Btn kind="primary" block onClick={() => game.openPanel('market')} tut="stand">
        <Icon name="sell" size={16} /> Gérer les prix et les ventes
      </Btn>
    </>
  );
}

function PetShopBody({ b }: { b: Building }) {
  const game = useGame();
  const s = game.state;
  const L = lvl(b);
  const birds = s.petShop.birds;
  const geese = birds.filter((x) => isGoose(x.breed)).length;
  const breed = mainBreed(s);
  return (
    <>
      <Stock pic={{ id: `bird:${breed}`, of: () => birdPortrait({ breed }) }} label="En vente" value={int(birds.length)} of={int(L.capacity)} ratio={birds.length / Math.max(1, L.capacity)} sub={geese ? `${s_(birds.length - geese, 'poule')} et ${s_(geese, 'oie')}` : undefined} />
      <Btn kind="primary" block onClick={() => game.openPanel('market', 'pets')}>
        <Icon name="sell" size={16} /> Gérer les ventes et les prix
      </Btn>
      <SellerCard />
    </>
  );
}

function CompostBody({ b }: { b: Building }) {
  const L = lvl(b);
  return (
    <>
      <Stock pic={buildingArt('compost', b.level)} tint="eggs" label="Vers et insectes" value={int(b.stock)} of={L.capacity} unit="portions" ratio={b.stock / Math.max(1, L.capacity)} tone="auto" />
      <Lines>
        <Line label="Production">+{L.regen} portions / jour</Line>
      </Lines>
      <Part title="Pour les poules qui s’y régalent" aside="environ 2 jours">
        <Points>
          <li>
            <b>Ponte +{pc(COMPOST.laying)}</b> et œufs plus riches
          </li>
          <li>
            <b>Grain −{pc(COMPOST.grainSaving)}</b> : les vers remplacent une partie de la ration
          </li>
          <li>
            <b>Bien-être +{COMPOST.wellbeing}</b>
          </li>
        </Points>
      </Part>
    </>
  );
}

function PondBody({ b }: { b: Building }) {
  const s = useGame().state;
  const L = lvl(b);
  return (
    <>
      <Stock pic={WATER} tint="water" label="Eau de pluie" value={n1(b.stock)} of={L.capacity} unit="L" ratio={b.stock / Math.max(1, L.capacity)} />
      <Lines>
        <Line label={`Pluie (${season(s).name.toLowerCase()})`}>+{Math.round((L.regen ?? 0) * NATURE.rainBySeason[seasonIndex(s)])} L / jour</Line>
      </Lines>
      <Points>
        <li>
          <b>Eau gratuite</b> : les poules qui y boivent n’entament pas la cuve
        </li>
        <li>
          <b>Soif −{pc(NATURE.pondThirst[b.level] ?? 0)}</b> et <b>bien-être +{L.wellbeing}</b> sur la parcelle
        </li>
      </Points>
    </>
  );
}

/** Arbres, bains, fleurs, épouvantail… : ce qu'ils apportent à la parcelle. */
function Benefits({ b }: { b: Building }) {
  const L = lvl(b);
  if (b.type === 'tree')
    return (
      <Points>
        <li>
          <b>Bien-être +{L.wellbeing}</b> par arbre sur la parcelle (jusqu’à +{NATURE.shadeMax})
        </li>
        <li>
          <b>Soif −{pc(NATURE.treeThirst)}</b> par arbre, davantage en été (jusqu’à −{pc(NATURE.treeThirstMax)})
        </li>
        <li>
          <b>Abri contre les buses</b> : une poule sous ses branches ne peut pas être attrapée, et elles y courent quand une buse pique
        </li>
      </Points>
    );
  if (b.type === 'dustbath')
    return (
      <Points>
        <li>
          <b>Bien-être +{L.wellbeing}</b> pour les poules de la parcelle
        </li>
        <li>
          <b>Maladies −{pc(1 - (NATURE.dustSick[b.level] ?? 1))}</b> : les poules du poulailler voisin se débarrassent des parasites
        </li>
      </Points>
    );
  if (!L.perk) return null;
  return (
    <Points>
      <li>{L.perk}</li>
    </Points>
  );
}

// -------------------------------------------------- Poussinière, couveuse, stockage ----
/** Jour et heure de jeu d'un instant (ex. « jour 47, 14 h »). */
function whenLabel(t: number) {
  t = Math.max(0, t);
  const day = Math.floor(t / TIME.DAY) + 1;
  const h = Math.floor(((t % TIME.DAY) / TIME.DAY) * 24);
  return `jour ${day}, ${h} h`;
}

/** Des œufs ou des poussins qui avancent ensemble : l'image, combien, où ils en sont. */
function Batch({ pic, title, sub, ratio, left, onClick }: { pic: Art; title: string; sub?: string; ratio: number; left: string; onClick?: () => void }) {
  const inside = (
    <>
      <span class="in-pic">
        <Pic id={pic.id} of={pic.of} />
      </span>
      <b>{title}</b>
      <em>{left}</em>
      <Bar value={ratio} max={1} tone="blue" />
      {sub && <small>{sub}</small>}
    </>
  );
  return onClick ? (
    <button type="button" class="in-batch" onClick={onClick}>
      {inside}
    </button>
  ) : (
    <div class="in-batch">{inside}</div>
  );
}

/** Les poussins de la poussinière : qui y grandit, et quand ils rejoindront le troupeau ; puis ses couveuses. */
function NurseryBody({ b }: { b: Building }) {
  const game = useGame();
  const s = game.state;
  const L = lvl(b);
  const chicks = s.hens.filter((h) => h.nursery && h.coopId === b.id);
  const speed = L.growth ?? 1;
  // jours (de jeu) avant la sortie, regroupés : ceux qui sont nés ensemble sortiront ensemble
  const rows = new Map<number, Hen[]>();
  for (const h of chicks) {
    const left = readyToLeave(h) ? 0 : Math.ceil(((h.young ?? 0) - BREEDING.nurseryLeaveDays) / speed);
    rows.set(left, [...(rows.get(left) ?? []), h]);
  }
  const sorted = [...rows.entries()].sort((a, c) => a[0] - c[0]);
  const total = (BREEDING.growthDays - BREEDING.nurseryLeaveDays) / speed;
  const n = nurseryCount(s, b);
  return (
    <>
      <Stock pic={birdArt({ breed: mainBreed(s), young: BREEDING.growthDays })} tint="eggs" label="Poussins" value={int(n)} of={int(L.capacity)} ratio={n / Math.max(1, L.capacity)} tone={n > L.capacity ? 'bad' : 'blue'} />
      <Lines>
        <Line label="Croissance">+{pc(speed - 1)}</Line>
      </Lines>
      {(s.grain <= 0 || s.water <= 0) && <Note tone="warn">{s.grain <= 0 ? 'Plus de grain en réserve' : 'Plus d’eau en réserve'} : les poussins ont besoin de la réserve de la ferme.</Note>}
      {sorted.length > 0 ? (
        <Part title="Qui grandit ici">
          {sorted.map(([left, list]) => (
            <Batch key={left} pic={birdArt(list[0])} title={s_(list.length, 'poussin')} ratio={1 - left / total} left={left <= 0 ? 'Sortie imminente' : `Sortie dans ${left} j`} />
          ))}
        </Part>
      ) : (
        <Note>Aucun poussin pour l’instant. Ceux qui éclosent dans ses couveuses naissent ici directement.</Note>
      )}
      <Seats b={b} />
      <Switch
        on={!!b.letOut}
        set={(on) => game.act(() => A.setNurseryLetOut(s, b.id, on))}
        title="Laisser sortir l’excédent"
        text={b.letOut ? 'Quand elle est pleine, les plus grands poussins en trop rejoignent les poules : les autres ne se marchent plus dessus.' : `Au-delà de ${L.capacity} poussins, les plus grands sortiraient rejoindre les poules au lieu de rester entassés (bien-être et santé en baisse).`}
      />
      <Note>À l’abri du grillage : ni poules, ni prédateurs. Grain et eau sont pris dans la réserve. Quand il leur reste {BREEDING.nurseryLeaveDays} jours avant de pondre, les poussins sortent seuls rejoindre le troupeau.</Note>
    </>
  );
}

/** Les emplacements de couveuse d'une poussinière : ce qui y est installé, et de quoi compléter. */
function Seats({ b }: { b: Building }) {
  const game = useGame();
  const s = game.state;
  const seats = nurseryPlan(b.level).seats.length;
  const incs = hostedIncubators(s, b);
  const price = BUILDINGS.incubator.levels[0].cost;
  const next = BUILDINGS.nursery.levels[b.level];
  return (
    <Part title="Couveuses" aside={`${incs.length} sur ${s_(seats, 'emplacement')}`}>
      {incs.map((inc) => {
        const L = lvl(inc);
        const n = inc.hatch?.length ?? 0;
        const left = nextHatchIn(s, inc);
        return (
          <Batch
            key={inc.id}
            pic={buildingArt('incubator', inc.level)}
            title={L.name}
            ratio={n / Math.max(1, L.capacity)}
            left={n ? `${n} / ${L.capacity} œufs` : 'Vide'}
            sub={left !== null ? `Prochaine éclosion ${left < 1 ? 'imminente' : `dans ${Math.ceil(left)} j`}` : undefined}
            onClick={() => game.select({ kind: 'building', id: inc.id })}
          />
        );
      })}
      {incs.length < seats && (
        <Offer title="Emplacement libre" text="Une couveuse posée ici : ses poussins naîtront directement dans cette poussinière.">
          <Btn kind="primary" small disabled={s.money < price} onClick={() => game.act(() => A.installIncubator(s, b.id), 'build')}>
            Installer · {fmtMoney(price)}
          </Btn>
        </Offer>
      )}
      {incs.length >= seats && next && (
        <Note>
          Tous les emplacements sont pris : {next.name.toLowerCase()} en offre {nurseryPlan(b.level + 1).seats.length}.
        </Note>
      )}
    </Part>
  );
}

function IncubatorBody({ b }: { b: Building }) {
  const game = useGame();
  const s = game.state;
  const L = lvl(b);
  const list = b.hatch ?? [];
  const goose = hatchesGeese(b);
  const stock = fertileStock(s, goose);
  const canLoad = Math.min(stock, L.capacity - list.length);
  const crowd = goose ? crowdedGoslings(s) : crowdedChicks(s);
  const dads = dadCount(s, goose);
  // œufs mis ensemble (même race, même moment) regroupés sur une ligne, les plus avancés en premier
  const rows = new Map<string, { breed: Hen['breed']; t: number; n: number }>();
  for (const e of list) {
    const k = `${e.breed}|${Math.round(e.t)}`;
    const r = rows.get(k) ?? { breed: e.breed, t: e.t, n: 0 };
    r.n++;
    rows.set(k, r);
  }
  const sorted = [...rows.values()].sort((a, c) => a.t - c.t);
  const host = incubatorSeat(s, b)?.host;
  return (
    <>
      {host && (
        <button type="button" class="in-host" onClick={() => game.select({ kind: 'building', id: host.id })}>
          <Icon name="home" size={16} />
          <span>
            Installée dans <b>{lvl(host).name}</b>
          </span>
          <Icon name="arrow" size={15} />
        </button>
      )}
      <Stock pic={EGGS} tint="eggs" label="En couvaison" value={list.length} of={L.capacity} unit="œufs" ratio={list.length / Math.max(1, L.capacity)} />
      <Btn kind={canLoad > 0 ? 'primary' : 'soft'} block disabled={canLoad <= 0} onClick={() => game.act(() => loadIncubator(s, b))} title={canLoad <= 0 ? (stock ? 'La couveuse est pleine' : 'Aucun œuf fécondé au garde-manger') : undefined}>
        {canLoad > 0 ? `Mettre ${s_(canLoad, 'œuf')} en couveuse` : stock ? 'Couveuse pleine' : 'Aucun œuf fécondé'}
      </Btn>
      {sorted.length > 0 && (
        <Part title="Éclosions">
          {sorted.map((r) => {
            const left = eggHatchIn(s, r);
            return <Batch key={`${r.breed}${r.t}`} pic={eggArt(BREEDS[r.breed].egg)} title={`${s_(r.n, 'œuf')}, ${BREEDS[r.breed].name}`} ratio={1 - left / BREEDING.incubationDays} left={left < 1 ? 'Imminente' : `${Math.ceil(left)} j`} sub={`Mis ${whenLabel(r.t)}`} />;
          })}
        </Part>
      )}
      <Lines>
        <Line label={goose ? 'Œufs d’oie fécondés en stock' : 'Œufs fécondés en stock'}>{int(stock)}</Line>
        <Line label="Fécondation" tone={dads ? '' : 'bad'}>
          {dads ? `${pc(fertility(s, goose))} des œufs, ${goose ? `${dads} jars` : s_(dads, 'coq')}` : goose ? 'aucun jars' : 'aucun coq'}
        </Line>
      </Lines>
      {!dads && <Note tone="warn">{goose ? 'Sans jars, aucun œuf d’oie n’est fécondé : achetez-en un dans la Boutique (rubrique Coqs et jars).' : 'Sans coq, aucun œuf n’est fécondé : achetez-en un dans la Boutique (rubrique Poules).'}</Note>}
      {goose && !s.buildings.some((o) => o.type === 'goosehouse') && <Note tone="warn">Il faut un abri à oies pour que les oisons aient où vivre.</Note>}
      {goose && crowd > 0 && (
        <Note tone="warn">
          Les abris à oies seront trop petits pour {s_(crowd, 'futur oison', 'futurs oisons')} : agrandissez-les bientôt.
        </Note>
      )}
      {!goose && crowd > 0 && (
        <Note tone="warn">
          La ferme est pleine : {s_(crowd, 'futur poussin', 'futurs poussins')} {crowd > 1 ? 'seront' : 'sera'} à l’étroit (bien-être en baisse). Achetez une parcelle ou agrandissez un poulailler.
        </Note>
      )}
      <Switch on={b.auto !== false} set={() => game.act(() => toggleIncubatorAuto(s, b))} title="Remplissage automatique" text="Les œufs fécondés ramassés partent directement en couveuse." />
      <Note>
        {goose
          ? `Chaque œuf éclot ${BREEDING.incubationDays} jours après sa mise en couveuse (les plus frais éclosent le mieux). L’oison sort tout seul, suit les oies et il est adulte à ${BREEDING.growthDays} jours.`
          : `Chaque œuf éclot ${BREEDING.incubationDays} jours après sa mise en couveuse (les plus frais éclosent le mieux). Les poussins naissent directement à la poussinière et pondent à ${BREEDING.growthDays} jours.`}
      </Note>
    </>
  );
}

function StorageBody() {
  const game = useGame();
  const s = game.state;
  const n = storedCount(s);
  const cap = storageCapacity(s);
  const fertile = fertileStock(s);
  const noChickInc = fertileStock(s, false) > 0 && !buildingsOf(s, 'incubator').length;
  const noGooseInc = fertileStock(s, true) > 0 && !buildingsOf(s, 'gooseincubator').length;
  const hatching = incubatingCount(s);
  const placeable = incubatable(s);
  const groups = new Map<string, { type: EggType; grade: keyof typeof GRADES; count: number; fresh: number; fertile: boolean }>();
  for (const l of s.lots) {
    const k = `${l.type}-${l.grade}-${l.fertile ? 'f' : ''}`;
    const g = groups.get(k) ?? { type: l.type, grade: l.grade, count: 0, fresh: 0, fertile: !!l.fertile };
    g.fresh = (g.fresh * g.count + l.freshness * l.count) / (g.count + l.count);
    g.count += l.count;
    groups.set(k, g);
  }
  const list = [...groups.values()].sort((a, b) => Number(a.fertile) - Number(b.fertile));
  return (
    <>
      <Stock pic={EGGS} tint="eggs" label="Œufs stockés" value={int(n)} of={int(cap)} ratio={n / Math.max(1, cap)} tone={n >= cap ? 'bad' : 'warn'} />
      <Btn kind="primary" block onClick={() => game.openPanel('market')}>
        <Icon name="sell" size={16} /> Vendre des œufs
      </Btn>
      <div class="in-facts three">
        <div>
          <span>À vendre</span>
          <b>{int(n - fertile)}</b>
          <small>ordinaires</small>
        </div>
        <div>
          <span>Fécondés</span>
          <b>{int(fertile)}</b>
          <small>{roosterCount(s) ? 'à couver' : 'il faut un coq'}</small>
        </div>
        <div>
          <span>En couveuse</span>
          <b>{int(hatching)}</b>
          <small>{hatching ? 'au chaud' : 'vide'}</small>
        </div>
      </div>
      {fertile > 0 && buildingsOf(s, 'incubator').length + buildingsOf(s, 'gooseincubator').length > 0 && (
        <>
          <Btn kind="soft" block disabled={placeable <= 0} onClick={() => game.act(() => incubateAll(s), 'pop')}>
            <Icon name="egg" size={16} /> {placeable <= 0 ? 'Mettre en couveuse' : placeable === fertile ? `Mettre ${fertile > 1 ? `les ${int(fertile)} œufs fécondés` : 'l’œuf fécondé'} en couveuse` : `Mettre ${s_(placeable, 'œuf')} sur ${int(fertile)} en couveuse`}
          </Btn>
          {placeable < fertile && !noChickInc && !noGooseInc && <Note tone="warn">{placeable ? 'Il ne reste pas assez de place dans' : 'Plus de place dans'} la couveuse : améliorez-la ou construisez-en une autre.</Note>}
        </>
      )}
      {(noChickInc || noGooseInc) && (
        <Note tone="warn">
          {noChickInc && noGooseInc
            ? 'Ces œufs peuvent éclore : installez une couveuse dans une poussinière pour les poules, et construisez une couveuse à oies.'
            : noGooseInc
              ? 'Ces œufs d’oie peuvent donner des oisons : construisez une couveuse à oies.'
              : 'Ces œufs peuvent donner des poussins : installez une couveuse dans une poussinière.'}{' '}
          <button class="link" onClick={() => game.openPanel('shop', 'buildings')}>
            Voir les couveuses
          </button>
        </Note>
      )}
      <Part title="Dans les rayons" aside={list.length > 0 && 'fraîcheur'}>
        {list.map((g) => (
          <div class="in-lot" key={`${g.type}${g.grade}${g.fertile}`}>
            <Pic id={`in:egg:${g.type}`} of={() => eggPortrait(g.type)} />
            <b>{int(g.count)}</b>
            <span>
              {EGG_TYPES[g.type].short}
              <small>
                {GRADES[g.grade].name}
                {g.fertile && ', fécondés'}
              </small>
            </span>
            <em>{Math.round(g.fresh)} %</em>
          </div>
        ))}
        {!list.length && <Note>Aucun œuf en stock.</Note>}
      </Part>
    </>
  );
}

// --------------------------------------------------------------------- Terrain ----
const LAND: Art = { id: 'in:land', of: () => parcelThumb(true) };
const landName = (at: string) => {
  const [c, r] = at.split(',').map(Number);
  return `Parcelle ${String.fromCharCode(65 + c)}${r + 1}`;
};
const LAND_SIZE = `${WORLD.PARCEL} × ${WORLD.PARCEL} m`;

/** Une parcelle à soi : son herbe, qui s'y trouve, ce que ses aménagements apportent. */
function LandSheet({ at }: { at: string }) {
  const game = useGame();
  const s = game.state;
  const g = parcelGrass(s, at);
  const hens = s.hens.filter((h) => parcelKeyOfCell(Math.floor(h.x), Math.floor(h.z)) === at).length;
  const pk = parcelPerks(s, at);
  const effects: Array<[string, string]> = [];
  if (pk.wellbeing) effects.push(['Bien-être', `+${pk.wellbeing}`]);
  if (pk.sick < 1) effects.push(['Maladies', `−${pc(1 - pk.sick)}`]);
  if (pk.thirst < 1) effects.push(['Soif', `−${pc(1 - pk.thirst)}`]);
  if (pk.trees) effects.push(['Abri contre les buses', s_(pk.trees, 'arbre')]);
  return (
    <Sheet
      title={landName(at)}
      sub={LAND_SIZE}
      art={LAND}
      tags={<Tag tone="good">Votre terrain</Tag>}
      foot={
        <>
          <Btn kind={g < 0.4 ? 'primary' : 'soft'} onClick={() => game.act(() => A.reseed(s, at), 'grain')}>
            <Priced what="Ressemer l’herbe" price={fmtMoney(GRASS.reseedCost)} />
          </Btn>
          <Btn kind="ghost" onClick={() => game.openPanel('shop', 'buildings')}>
            <Icon name="hammer" size={16} /> Aménager
          </Btn>
        </>
      }
    >
      <Vitals>
        <Vital glyph="grass" label="Herbe" value={g * 100} title="Nourriture naturelle : les poules la picorent, elle repousse lentement" />
      </Vitals>
      <Facts>
        <Fact label="Ici en ce moment" value={int(hens)} sub={hens > 1 ? 'volailles' : 'volaille'} />
        <Fact label="Capacité du terrain" value={`+${PARCELS.hensPerParcel}`} sub="poules" />
      </Facts>
      {effects.length > 0 ? (
        <Part title="Grâce aux aménagements">
          <Lines>
            {effects.map(([label, v]) => (
              <Line key={label} label={label} tone="good">
                {v}
              </Line>
            ))}
          </Lines>
        </Part>
      ) : (
        <Note>Bains, mares, arbres et compost rendent les poules de la parcelle plus heureuses et productives.</Note>
      )}
    </Sheet>
  );
}

function LandForSale({ at }: { at: string }) {
  const game = useGame();
  const s = game.state;
  const [c, r] = at.split(',').map(Number);
  const chk = A.checkBuyParcel(s, at);
  const n = s.parcels.length;
  const total = parcelCost(n);
  const poor = !chk.ok && chk.reason === 'Fonds insuffisants';
  const wild = wildPlants(c, r);
  const trees = wild.filter((p) => p.kind === 'tree').length;
  return (
    <Sheet
      title={landName(at)}
      sub={LAND_SIZE}
      art={LAND}
      tags={<Tag tone="blue">À vendre</Tag>}
      foot={
        <Btn kind="primary" block disabled={!chk.ok} onClick={() => game.act(() => A.buyParcel(s, at), 'level')}>
          {chk.ok || poor ? `Acheter · ${fmtMoney(total)}` : chk.reason}
        </Btn>
      }
    >
      <Facts>
        <Fact label="Capacité du terrain" value={`+${PARCELS.hensPerParcel}`} sub="poules" />
        <Fact label="Vos parcelles" value={n} sub={`sur ${maxParcelsOf(s)} permises`} />
      </Facts>
      {at === BIRD_ORDERS.parcel && <Note tone="gold">Le chemin de terre arrive ici, au grand portail : il faut cette parcelle pour vendre vos poules pondeuses.</Note>}
      {poor && <Note tone="warn">Il vous manque {fmtMoney(total - s.money)}.</Note>}
      <Part title="Ce que vous payez">
        <Lines>
          <Line label="Terrain">{fmtMoney(parcelPrice(n))}</Line>
          <Line label={`Frais de notaire (${Math.round(PARCELS.notaryRate * 100)} %)`}>{fmtMoney(notaryFee(n))}</Line>
          <Line label="Total" tone="total">
            {euros(total)}
          </Line>
          <Line label="Puis taxe foncière">{fmtMoney(30)} / jour</Line>
        </Lines>
      </Part>
      <Part>
        <Note>
          De l’herbe fraîche et de la place pour construire. Elle garde ses {trees} arbres et ses {wild.length - trees} buissons : les arbres donnent déjà de l’ombre et un abri contre les buses. Pour construire à leur place, un arbre s’enlève pour {fmtMoney(CLEARING.tree)}, un buisson pour {fmtMoney(CLEARING.bush)}.
        </Note>
      </Part>
    </Sheet>
  );
}

/** L'emplacement à droite du parking : on y fait construire la vente de poules, au niveau 15 et une fois la parcelle D3 achetée. */
function PetPlotSheet() {
  const game = useGame();
  const s = game.state;
  const def = BUILDINGS.petshop;
  const L = def.levels[0];
  const chk = A.checkBuild(s, 'petshop');
  const land = s.parcels.includes(BIRD_ORDERS.parcel);
  return (
    <Sheet
      title={def.name}
      sub="Emplacement à construire"
      art={buildingArt('petshop', 1)}
      tags={<Tag tone={chk.ok ? 'good' : 'warn'}>{farmLevel(s) < L.reqLevel ? `Niveau ${L.reqLevel} requis` : !land ? `Parcelle ${BIRD_ORDERS.parcelName} à acheter` : 'Disponible'}</Tag>}
      foot={
        <Btn
          kind="primary"
          disabled={!chk.ok}
          title={chk.reason}
          onClick={() => {
            if (game.act(() => A.openPetShop(s), 'build')) {
              const b = petShopOf(s);
              if (b) game.select({ kind: 'building', id: b.id });
              game.toast('La vente de poules pondeuses est construite : embauchez un vendeur pour l’ouvrir, puis mettez-y des volailles.', 'good', { building: 'petshop', level: 1 });
            }
          }}
        >
          <Icon name="hammer" size={16} /> Construire · {fmtMoney(L.cost)}
        </Btn>
      }
    >
      <p class="in-text">{def.description}</p>
      <Facts>
        <Fact label="Pour commencer" value={L.capacity} sub="volailles" />
        <Fact label="Au dernier niveau" value={def.levels[def.levels.length - 1].capacity} sub="volailles" />
      </Facts>
      {!chk.ok && chk.reason && <Note tone="warn">{chk.reason}.</Note>}
      {!land && (
        <Acts>
          <Btn
            kind="soft"
            onClick={() => {
              game.select({ kind: 'parcel', key: BIRD_ORDERS.parcel });
              game.renderer.focusOn(70, 20);
            }}
          >
            Voir la parcelle {BIRD_ORDERS.parcelName}
          </Btn>
        </Acts>
      )}
    </Sheet>
  );
}
