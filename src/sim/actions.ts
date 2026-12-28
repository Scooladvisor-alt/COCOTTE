// Toutes les commandes du joueur. Chaque action valide ses préconditions AVANT de
// modifier l'état : une action refusée ne laisse aucune trace (ni argent, ni objet).
import { AD_REWARD, AUTO_DOOR, BIRD_ORDERS, BREEDING, CLEARING, COSTS, DELIVERY, GRAIN_BINS, GRID_W, GRID_Z0, GRID_Z1, HEN_PACKS, GRAIN_SACKS, GRASS, HEALTH, PARCELS, REPUTATION, WATER_PACKS, WATER_TANKS, WORLD, clamp, notaryFee, parcelCost, parcelPrice, sackPrice, waterPrice } from '../config/balance';
import { grainCapacity, takeGrain, takeWater, waterCapacity } from './stocks';
import { BREEDS, ROOSTER_TITLES, isGoose } from '../config/breeds';
import { BUILDINGS, PET_POS, sizeOf, standLayout } from '../config/buildings';
import { buildingCenter, emit, invalidateLayout, isOwnedCell, isShelter, isWalkable, lineClear, canStand, nearestWalkable, newId, notify, parcelCoords, pick, rand, birdOf, houseOf } from './core';
import { arriveAt, birdSeed, deliverySkin, landing, parkWave, pipeSpot, scheduleTruck, syncWaveLeave } from './deliveries';
import { addXp, breedUnlocked, earn, farmLevel, fmtMoney, levelReached, maxParcelsOf, spend } from './economy';
import { canPlace, cleaningCost, countOfType } from './buildings';
import { grantTurbo } from './boost';
import { collectEggs, collectNest, isTreasure } from './eggs';
import { reseedParcel } from './grass';
import { adoptChicks, createHen, henValue, recallHen, releaseChicks, resetHenAfterLayout } from './hens';
import { addToStorage } from './eggs';
import { freeSeats, hostedIncubators, nurseryPlan, nurseryWithSeat, seatIncubators } from './nursery';
import { autoEnclose } from './fences';
import { knackerParked } from './knacker';
import { keepAtFarm, petKeep, petKeepGeese } from './petshop';
import { adultCount, buildingsOf, coopFor, coopOccupancy, getBuilding, getHen, landCapacity, lvl, shelterType, storageFree } from './queries';
import { makeBuilding } from './state';
import { wildPlants } from './wild';
import type { ActionResult, AdReward, BreedId, Building, BuildingType, GameState, Hen } from './types';

const fail = (reason: string): ActionResult => ({ ok: false, reason });
const OK: ActionResult = { ok: true };

// ------------------------------------------------------------- Poules ----
export function checkBuyHen(s: GameState, breed: BreedId): ActionResult {
  const def = BREEDS[breed];
  if (!def) return fail('Race inconnue');
  if (!breedUnlocked(s, breed)) return fail(`Débloquée au niveau ${def.reqLevel}`);
  if (adultCount(s) + pendingHens(s) >= landCapacity(s)) return fail('Terrain plein : achetez une parcelle');
  if (coopRoom(s, breed) <= 0 || !coopFor(s, breed)) {
    if (isGoose(breed)) return fail(s.buildings.some((b) => b.type === 'goosehouse') ? 'Abri à oies plein : agrandissez-le ou construisez-en un autre' : 'Construisez d’abord un abri à oies');
    return fail(def.reqCoop > 1 ? `Il faut une place dans un poulailler niv. ${def.reqCoop}+` : 'Poulailler plein : améliorez-le ou construisez-en un');
  }
  if (s.money < def.price) return fail('Fonds insuffisants');
  return OK;
}

export function buyHen(s: GameState, breed: BreedId): ActionResult {
  const chk = checkBuyHen(s, breed);
  if (!chk.ok) return chk;
  const def = BREEDS[breed];
  const coop = coopFor(s, breed)!;
  if (!spend(s, def.price, 'poules', `Achat ${def.name}`)) return fail('Fonds insuffisants');
  const h = createHen(s, breed, coop, s.stats.hensBought === 0);
  s.hens.push(h);
  keepAtFarm(s, h);
  s.stats.hensBought++;
  s.stats.boughtBreeds[breed] = (s.stats.boughtBreeds[breed] ?? 0) + 1;
  emit(s, { kind: 'henArrived', henId: h.id });
  emit(s, { kind: 'purchase', amount: def.price, label: def.name });
  return OK;
}

// ------------------------------------------------------- Lots de poules ----
/** Poules commandées en lot, pas encore entrées dans la ferme. */
export function pendingHens(s: GameState) {
  return s.deliveries.reduce((a, d) => a + d.count - (d.out ?? 0), 0);
}
/** Places libres dans les poulaillers qui acceptent la race (moins les poules attendues). */
export function coopRoom(s: GameState, breed: BreedId) {
  let free = 0;
  const need = isGoose(breed) ? 1 : BREEDS[breed].reqCoop;
  for (const c of s.buildings) if (c.type === shelterType(breed) && c.level >= need) free += Math.max(0, lvl(c).capacity - coopOccupancy(s, c.id));
  return free - pendingHens(s);
}
/** Prix d'un lot : chaque poule revient moins cher. */
export function henPackPrice(breed: BreedId, count: number) {
  const pack = HEN_PACKS.find((p) => p.count === count);
  return Math.round((BREEDS[breed].price * count * (1 - (pack?.discount ?? 0))) / 10) * 10;
}

/** Vérifie une commande de `trucks` camions portant chacun un lot de `count` poules. */
export function checkBuyHenPack(s: GameState, breed: BreedId, count: number, trucks = 1): ActionResult {
  const def = BREEDS[breed];
  if (!def || !HEN_PACKS.some((p) => p.count === count)) return fail('Lot inconnu');
  if (!breedUnlocked(s, breed)) return fail(`Débloquée au niveau ${def.reqLevel}`);
  if (trucks < 1 || trucks > DELIVERY.slots) return fail('Trop de camions');
  const total = count * trucks;
  const land = landCapacity(s) - adultCount(s) - pendingHens(s);
  if (land < total) return fail(land > 0 ? `Terrain : place pour ${land} poule${land > 1 ? 's' : ''} seulement` : 'Terrain plein : achetez une parcelle');
  const room = coopRoom(s, breed);
  if (room < total) {
    if (isGoose(breed)) return fail(!s.buildings.some((b) => b.type === 'goosehouse') ? 'Construisez d’abord un abri à oies' : room > 0 ? `Abris à oies : place pour ${room} oie${room > 1 ? 's' : ''} seulement` : 'Abris à oies pleins');
    return fail(room > 0 ? `Poulaillers : place pour ${room} poule${room > 1 ? 's' : ''} seulement` : def.reqCoop > 1 ? `Il faut des places dans un poulailler niv. ${def.reqCoop}+` : 'Poulaillers pleins');
  }
  if (s.money < henPackPrice(breed, count) * trucks) return fail('Fonds insuffisants');
  return OK;
}

/**
 * Commande un ou plusieurs lots : un camion par lot. Les camions commandés ensemble (ou peu
 * avant l'arrivée du convoi) arrivent en convoi et se garent l'un derrière l'autre.
 */
export function buyHenPack(s: GameState, breed: BreedId, count: number, trucks = 1): ActionResult {
  const chk = checkBuyHenPack(s, breed, count, trucks);
  if (!chk.ok) return chk;
  const def = BREEDS[breed];
  const price = henPackPrice(breed, count) * trucks;
  if (!spend(s, price, 'poules', trucks > 1 ? `${trucks} lots de ${count} ${def.name}` : `Lot de ${count} ${def.name}`)) return fail('Fonds insuffisants');
  for (let k = 0; k < trucks; k++) {
    const at = scheduleTruck(s);
    s.deliveries.push({ id: newId(s), breed, count, out: 0, ...at });
    parkWave(s, at.wave ?? 0);
    syncWaveLeave(s, at.wave ?? 0);
  }
  emit(s, { kind: 'purchase', amount: price, label: `Lot de ${count} ${def.name}` });
  notify(
    s,
    trucks > 1
      ? `Commande passée : ${trucks} camions du couvoir déposent vos ${count * trucks} ${def.name} dans le pré d’ici peu.`
      : `Commande passée : le camion du couvoir dépose vos ${count} ${def.name} dans le pré d’ici peu.`,
    'good',
    'truck',
  );
  return OK;
}

/**
 * Déchargement : une fois le camion garé et son tuyau posé dans le pré, chaque poule en sort à son tour
 * (sim/deliveries.ts) et s'éloigne ; le lot est soldé quand la dernière est dans l'herbe.
 */
export function updateDeliveries(s: GameState, dt: number) {
  if (!s.deliveries.length) return;
  for (const d of [...s.deliveries]) {
    if (s.clock.t < d.eta) continue;
    let out = d.out ?? 0;
    let lost = false;
    // coincé dans la circulation (ou l'équarrisseur occupe encore la place) : pas de tuyau avant qu'il soit garé
    const queued = knackerParked(s);
    if ((d.late || queued) && !out && s.clock.t < d.eta + dt * 1.5 && (d.held ?? 0) < DELIVERY.maxLate) {
      if (!queued) d.held = (d.held ?? 0) + dt;
      d.eta = s.clock.t + dt * 0.5;
      syncWaveLeave(s, d.wave ?? 0);
      continue;
    }
    // la place a pu être prise depuis (un bâtiment posé là) : le tuyau se décale
    if (!d.to || !canStand(s, d.to[0], d.to[1], 0.3)) d.to = pipeSpot(s, d);
    while (out < d.count && s.clock.t >= arriveAt(d, out)) {
      const coop = coopFor(s, d.breed) ?? s.buildings.find((b) => b.type === shelterType(d.breed)) ?? s.buildings.find((b) => b.type === 'coop');
      if (!coop) {
        // plus aucun abri à la ferme : ce qui reste du lot est remboursé
        const back = Math.round((henPackPrice(d.breed, d.count) * (d.count - out)) / d.count);
        earn(s, back, 'reventes', `Remboursement : ${d.count - out} ${BREEDS[d.breed].name}`);
        notify(s, `Plus aucun poulailler pour accueillir vos ${BREEDS[d.breed].name} : le couvoir les reprend et vous rembourse ${fmtMoney(back)}.`, 'warn', 'truck');
        lost = true;
        out = d.count;
        break;
      }
      const [x, z] = landing(s, d, out);
      const h = createHen(s, d.breed, coop, s.stats.hensBought === 0, { at: [x, z], skin: deliverySkin(d, out) });
      // elle s'écarte de la bouche du tuyau pour laisser la place à la suivante
      const a = Math.atan2(x - d.to[0], z - d.to[1]) + (rand(s) - 0.5) * 0.8;
      const far = 1.2 + rand(s) * 1.8;
      h.heading = a;
      h.tx = x + Math.sin(a) * far;
      h.tz = z + Math.cos(a) * far;
      if (lineClear(s, x, z, h.tx, h.tz)) {
        h.act = 'walk';
        h.actT = 8;
      }
      s.hens.push(h);
      // (elle est pour la ferme : le vendeur de poules ne la remet pas en vente)
      if (keepAtFarm(s, h)) d.raised = true;
      s.stats.hensBought++;
      s.stats.boughtBreeds[d.breed] = (s.stats.boughtBreeds[d.breed] ?? 0) + 1;
      emit(s, { kind: 'henArrived', henId: h.id, from: birdSeed(d, out) });
      out++;
    }
    d.out = out;
    if (out >= d.count) {
      s.deliveries.splice(s.deliveries.indexOf(d), 1);
      if (!lost) notify(s, `Livraison : vos ${d.count} ${BREEDS[d.breed].name} sont dans le pré.${d.raised ? ` Le vendeur garde désormais ${isGoose(d.breed) ? `${petKeepGeese(s)} oies` : `${petKeep(s)} poules`} à la ferme.` : ''}`, 'good', { bird: { breed: d.breed } });
    }
  }
}

export const roosterPrice = (breed: BreedId) => Math.round((BREEDS[breed].price * BREEDING.roosterPriceMult) / 10) * 10;

export function checkBuyRooster(s: GameState, breed: BreedId): ActionResult {
  const chk = checkBuyHen(s, breed);
  if (!chk.ok && chk.reason !== 'Fonds insuffisants') return chk;
  if (s.money < roosterPrice(breed)) return fail('Fonds insuffisants');
  return OK;
}

/** Coq : il ne pond pas, mais féconde les œufs d'une dizaine de poules (couveuse → poussins). */
export function buyRooster(s: GameState, breed: BreedId): ActionResult {
  const chk = checkBuyRooster(s, breed);
  if (!chk.ok) return chk;
  const price = roosterPrice(breed);
  const coop = coopFor(s, breed)!;
  if (!spend(s, price, 'poules', `Achat ${ROOSTER_TITLES[breed].toLowerCase()}`)) return fail('Fonds insuffisants');
  const h = createHen(s, breed, coop, false, { rooster: true });
  s.hens.push(h);
  keepAtFarm(s, h);
  s.stats.roostersBought++;
  emit(s, { kind: 'henArrived', henId: h.id });
  emit(s, { kind: 'purchase', amount: price, label: ROOSTER_TITLES[breed] });
  return OK;
}

export function sellHen(s: GameState, henId: number): ActionResult {
  const h = getHen(s, henId);
  if (!h) return fail('Poule introuvable');
  const value = henValue(h);
  s.hens.splice(s.hens.indexOf(h), 1);
  earn(s, value, 'reventes', `Revente de ${h.name}`);
  s.stats.hensSold++;
  emit(s, { kind: 'henGone', henId, reason: 'sold' });
  emit(s, { kind: 'money', amount: value, x: h.x, z: h.z });
  return OK;
}

/** « 2 coqs et 1 jars » : un jars n'est pas un coq. */
export function maleWords(list: Hen[]) {
  const jars = list.filter((h) => isGoose(h.breed)).length;
  const coqs = list.length - jars;
  return [coqs ? `${coqs} coq${coqs > 1 ? 's' : ''}` : '', jars ? `${jars} jars` : ''].filter(Boolean).join(' et ');
}

/**
 * Coqs en trop : on garde le meilleur reproducteur (le plus beau, le plus pondeur, le plus robuste
 * et en bonne santé) — un coq pour les poules et un jars pour les oies — et on vend les autres.
 * Les coqs entièrement noirs, rarissimes, ne partent jamais d'office.
 */
export function extraRoosters(s: GameState) {
  const adults = s.hens.filter((h) => h.rooster && !h.young);
  const score = (h: (typeof adults)[number]) => {
    const g = h.genes ?? { p: 2, r: 2, b: 2 };
    return g.p + g.r + g.b + h.health / 100 + (h.sick ? -5 : 0);
  };
  const out: typeof adults = [];
  for (const goose of [false, true]) {
    const group = adults.filter((h) => isGoose(h.breed) === goose).sort((a, b) => score(b) - score(a));
    // le gardien : le meilleur coq ordinaire (s'il n'y a que des coqs noirs, l'un d'eux reste)
    const keeper = group.find((h) => !h.black) ?? group[0];
    for (const h of group) if (h !== keeper && !h.black) out.push(h);
  }
  return out;
}

export function sellExtraRoosters(s: GameState): ActionResult {
  const extra = extraRoosters(s);
  if (!extra.length) return fail('Pas de coq ni de jars en trop : rien à vendre');
  let total = 0;
  for (const h of extra) {
    total += henValue(h);
    sellHen(s, h.id);
  }
  notify(s, `${maleWords(extra)} vendu${extra.length > 1 ? 's' : ''} pour ${fmtMoney(total)} : vous gardez votre meilleur reproducteur.`, 'good', birdOf(extra[0]));
  return OK;
}

/**
 * Les oies dorment dans leur abri, pas avec les poules : celles qui logeaient encore au poulailler
 * (anciennes parties, ou avant le premier abri) y déménagent dès qu'il y a de la place.
 */
export function rehouseGeese(s: GameState) {
  for (const h of s.hens) {
    if (!isGoose(h.breed) || h.nursery) continue;
    const cur = getBuilding(s, h.coopId);
    if (cur?.type === 'goosehouse') continue;
    const home = coopFor(s, h.breed);
    if (!home) continue;
    h.coopId = home.id;
    if (h.act === 'sleep' && cur) {
      h.act = 'idle';
      h.actT = 0;
    }
  }
}

/** Vieille poule confiée à une association ou à un particulier : elle coulera une retraite paisible. */
export function rehomeHen(s: GameState, henId: number): ActionResult {
  const h = getHen(s, henId);
  if (!h) return fail('Poule introuvable');
  if (h.young) return fail('Un poussin reste à la ferme');
  s.hens.splice(s.hens.indexOf(h), 1);
  s.stats.hensRehomed++;
  s.reputation = Math.min(100, s.reputation + REPUTATION.rehomed);
  emit(s, { kind: 'henGone', henId, reason: 'sold' });
  notify(s, `${h.name} part couler une retraite paisible ${pick(s, ADOPTERS)}.`, 'good', birdOf(h));
  return OK;
}
const ADOPTERS = ['chez une famille du village', 'dans un refuge de l’association « Poules heureuses »', 'chez une institutrice qui a un grand jardin', 'chez des particuliers qui voulaient des poules', 'dans la ferme pédagogique voisine'];

export function healHen(s: GameState, henId: number): ActionResult {
  const h = getHen(s, henId);
  if (!h) return fail('Poule introuvable');
  if (h.health >= 95 && !h.sick) return fail('Elle est en pleine santé');
  if (!spend(s, HEALTH.vetCost, 'soins', `Vétérinaire pour ${h.name}`)) return fail('Fonds insuffisants');
  h.health = Math.min(100, h.health + HEALTH.vetHeal);
  h.sick = false;
  return OK;
}

export function renameHen(s: GameState, henId: number, name: string): ActionResult {
  const h = getHen(s, henId);
  const clean = name.trim().slice(0, 18);
  if (!h || !clean) return fail('Nom invalide');
  h.name = clean;
  return OK;
}

// ------------------------------------------------------------ Ressources ----
export function buyGrain(s: GameState, sackId: string): ActionResult {
  const sack = GRAIN_SACKS.find((g) => g.id === sackId);
  if (!sack) return fail('Produit inconnu');
  if (!levelReached(s, sack.reqLevel)) return fail(`Disponible au niveau ${sack.reqLevel}`);
  const cap = grainCapacity(s);
  if (s.grain + sack.rations > cap + 0.01) return fail(`Réserve pleine (${Math.floor(s.grain)}/${cap}) : agrandissez-la`);
  const price = sackPrice(sack, s.market.grainIndex);
  if (!spend(s, price, 'grain', `${sack.name} de grain`)) return fail('Fonds insuffisants');
  s.grain += sack.rations;
  s.stats.grainBought += sack.rations;
  emit(s, { kind: 'purchase', amount: price, label: sack.name });
  return OK;
}

export function refillFeeder(s: GameState, id: number): ActionResult {
  const b = getBuilding(s, id);
  if (!b || b.type !== 'feeder') return fail('Mangeoire introuvable');
  const missing = lvl(b).capacity - b.stock;
  if (missing < 0.5) return fail('Déjà pleine');
  if (s.grain <= 0) return fail('Plus de grain en réserve : achetez-en');
  b.stock += takeGrain(s, missing);
  s.stats.feederFills++;
  return OK;
}

export function refillDrinker(s: GameState, id: number): ActionResult {
  const b = getBuilding(s, id);
  if (!b || b.type !== 'drinker') return fail('Abreuvoir introuvable');
  const missing = lvl(b).capacity - b.stock;
  if (missing < 0.3) return fail('Déjà plein');
  if (s.water < 0.3) return fail('Cuve d’eau vide : achetez de l’eau');
  b.stock += takeWater(s, missing);
  return OK;
}

// ----------------------------------------------------------------- Eau ----
/** Achète de l'eau livrée dans la cuve (tarif dégressif). */
export function buyWater(s: GameState, liters: number, label = 'Eau'): ActionResult {
  const room = waterCapacity(s) - s.water;
  liters = Math.floor(Math.min(liters, room));
  if (liters < 1) return fail('Cuve pleine');
  const price = waterPrice(liters);
  if (!spend(s, price, 'eau', `${label} (${liters} L)`)) return fail('Fonds insuffisants');
  s.water += liters;
  emit(s, { kind: 'purchase', amount: price, label });
  return OK;
}

export function buyWaterPack(s: GameState, id: string): ActionResult {
  const pack = WATER_PACKS.find((p) => p.id === id);
  if (!pack) return fail('Produit inconnu');
  if (!levelReached(s, pack.reqLevel)) return fail(`Disponible au niveau ${pack.reqLevel}`);
  if (s.water + pack.liters > waterCapacity(s) + 0.01) return fail(`Pas assez de place dans la cuve (${Math.floor(s.water)}/${waterCapacity(s)} L)`);
  return buyWater(s, pack.liters, pack.name);
}

/** Remplit la cuve à ras bord. */
export function fillTank(s: GameState): ActionResult {
  return buyWater(s, waterCapacity(s) - s.water, 'Remplissage de la cuve');
}

export function upgradeGrainBin(s: GameState): ActionResult {
  const next = GRAIN_BINS[s.grainBin];
  if (!next) return fail('Capacité maximale atteinte');
  if (!levelReached(s, next.reqLevel)) return fail(`Niveau de ferme ${next.reqLevel} requis`);
  if (!spend(s, next.cost, 'constructions', next.name)) return fail('Fonds insuffisants');
  s.grainBin++;
  emit(s, { kind: 'purchase', amount: next.cost, label: next.name });
  return OK;
}

export function upgradeWaterTank(s: GameState): ActionResult {
  const next = WATER_TANKS[s.waterTank];
  if (!next) return fail('Capacité maximale atteinte');
  if (!levelReached(s, next.reqLevel)) return fail(`Niveau de ferme ${next.reqLevel} requis`);
  if (!spend(s, next.cost, 'constructions', next.name)) return fail('Fonds insuffisants');
  s.waterTank++;
  emit(s, { kind: 'purchase', amount: next.cost, label: next.name });
  return OK;
}

export function refillAll(s: GameState): ActionResult {
  let any = false;
  for (const b of s.buildings) {
    if (b.type === 'feeder' && lvl(b).capacity - b.stock >= 0.5 && s.grain > 0) any = refillFeeder(s, b.id).ok || any;
    if (b.type === 'drinker' && lvl(b).capacity - b.stock >= 0.3 && s.water >= 0.3) any = refillDrinker(s, b.id).ok || any;
  }
  return any ? OK : fail('Rien à remplir');
}

export function cleanCoop(s: GameState, id: number): ActionResult {
  const b = getBuilding(s, id);
  if (!b || !isShelter(b)) return fail('Poulailler introuvable');
  if (b.cleanliness > 92) return fail('Déjà propre');
  if (!spend(s, cleaningCost(b), 'litiere', `Litière ${lvl(b).name}`)) return fail('Fonds insuffisants');
  b.cleanliness = 100;
  s.stats.coopsCleaned++;
  return OK;
}

/** Le joueur ferme (ou rouvre) lui-même la trappe : à l'abri du renard pour la nuit. */
export function toggleCoopDoor(s: GameState, id: number): ActionResult {
  const b = getBuilding(s, id);
  if (!b || !isShelter(b)) return fail('Poulailler introuvable');
  b.closed = !b.closed;
  if (b.closed) {
    const outside = s.hens.filter((h) => h.coopId === b.id && h.act !== 'sleep' && h.act !== 'enter').length;
    if (outside > 0) notify(s, `${outside} poule${outside > 1 ? 's sont' : ' est'} encore dehors : elle${outside > 1 ? 's' : ''} ne pourr${outside > 1 ? 'ont' : 'a'} plus rentrer.`, 'warn', houseOf(b));
  }
  return OK;
}

/** Pose une trappe automatique (50 €) : elle s'ouvre au lever du jour et se ferme la nuit, volailles rentrées. */
export function buyAutoDoor(s: GameState, id: number): ActionResult {
  const b = getBuilding(s, id);
  if (!b || !isShelter(b)) return fail('Poulailler introuvable');
  if (b.autoDoor) return fail('Trappe automatique déjà posée');
  if (!spend(s, AUTO_DOOR.cost, 'constructions', 'Trappe automatique')) return fail('Fonds insuffisants');
  b.autoDoor = true;
  b.invested += AUTO_DOOR.cost;
  emit(s, { kind: 'upgrade', buildingId: b.id });
  notify(s, `Trappe automatique posée : elle s’ouvrira au lever du jour et se fermera la nuit, ${b.type === 'goosehouse' ? 'oies' : 'poules'} rentrées.`, 'good', houseOf(b));
  return OK;
}

/** Rattraper une poule qui s'enfuit (clic sur elle). */
export function recallStray(s: GameState, henId: number): ActionResult {
  const h = getHen(s, henId);
  if (!h || !recallHen(s, h)) return fail('Elle n’est pas en train de s’enfuir');
  notify(s, `${h.name} est rattrapée ! Posez du grillage pour qu’elle ne reparte pas.`, 'good', birdOf(h));
  return OK;
}

// ---------------------------------------------------------------- Œufs ----
export function collectFromNest(s: GameState, id: number): ActionResult {
  const b = getBuilding(s, id);
  if (!b || b.type !== 'nest') return fail('Pondoir introuvable');
  if (b.eggIds.length === 0) return fail('Aucun œuf à ramasser');
  if (storageFree(s) <= 0 && !b.eggIds.some((id) => isTreasure(s.worldEggs.find((e) => e.id === id)?.type ?? 'roux'))) return fail('Stockage plein : vendez des œufs ou agrandissez-le');
  const n = collectNest(s, b);
  return n > 0 ? OK : fail('Stockage plein');
}

export function collectGroundEgg(s: GameState, eggId: number): ActionResult {
  const e = s.worldEggs.find((x) => x.id === eggId);
  if (!e) return fail('Œuf déjà ramassé');
  if (storageFree(s) <= 0 && !isTreasure(e.type)) return fail('Stockage plein');
  return collectEggs(s, [e]) > 0 ? OK : fail('Stockage plein');
}

export function collectAll(s: GameState): ActionResult {
  if (s.worldEggs.length === 0) return fail('Aucun œuf à ramasser');
  if (storageFree(s) <= 0 && !s.worldEggs.some((e) => isTreasure(e.type))) return fail('Stockage plein');
  const n = collectEggs(s, [...s.worldEggs]);
  return n > 0 ? OK : fail('Stockage plein');
}

// ----------------------------------------------------------- Bâtiments ----
/** Nombre maximal d'un bâtiment : aucune limite, sauf pour les installations uniques (réserve, étal). */
export function maxCount(_s: GameState, type: BuildingType) {
  return BUILDINGS[type].unique ? 1 : Infinity;
}

export function checkBuild(s: GameState, type: BuildingType): ActionResult {
  const def = BUILDINGS[type];
  if (!def.buildable) return fail('Non constructible');
  const L = def.levels[0];
  if (def.strictLevel ? farmLevel(s) < L.reqLevel : !levelReached(s, L.reqLevel)) return fail(`Débloqué au niveau ${L.reqLevel}`);
  if (type === 'petshop' && !s.parcels.includes(BIRD_ORDERS.parcel)) return fail(`Achetez d’abord la parcelle ${BIRD_ORDERS.parcelName}, en bas à droite : c’est là qu’arrive le chemin de terre`);
  if (countOfType(s, type) >= maxCount(s, type)) return fail(`Maximum atteint (${maxCount(s, type)})`);
  // une couveuse s'installe uniquement sur un emplacement libre d'une poussinière
  if (type === 'incubator' && !nurseryWithSeat(s)) return fail(buildingsOf(s, 'nursery').length ? 'Plus d’emplacement libre : améliorez ou construisez une poussinière' : 'Il faut d’abord une poussinière');
  if (s.money < L.cost) return fail('Fonds insuffisants');
  return OK;
}

/**
 * Poussinière : laisser sortir l'excédent (les poussins au-delà de sa capacité rejoignent les poules,
 * au lieu de rester à se marcher dessus), ou les garder tous à l'abri.
 */
export function setNurseryLetOut(s: GameState, id: number, on: boolean): ActionResult {
  const b = getBuilding(s, id);
  if (!b || b.type !== 'nursery') return fail('Poussinière introuvable');
  if (on) b.letOut = true;
  else delete b.letOut;
  return OK;
}

/** Achète une couveuse et l'installe dans une poussinière (celle demandée, ou la moins équipée). */
export function installIncubator(s: GameState, nurseryId?: number): ActionResult {
  const chk = checkBuild(s, 'incubator');
  if (!chk.ok) return chk;
  const host = nurseryId === undefined ? nurseryWithSeat(s) : getBuilding(s, nurseryId);
  if (!host || host.type !== 'nursery') return fail('Poussinière introuvable');
  if (!freeSeats(s, host)) return fail('Plus d’emplacement libre dans cette poussinière');
  const L = BUILDINGS.incubator.levels[0];
  if (!spend(s, L.cost, 'constructions', `Construction : ${L.name}`)) return fail('Fonds insuffisants');
  const b = makeBuilding(newId(s), 'incubator', host.x, host.z, s.clock.t);
  b.hostId = host.id;
  b.hatch = [];
  b.invested = L.cost;
  s.buildings.push(b);
  seatIncubators(s);
  emit(s, { kind: 'build', buildingId: b.id });
  addXp(s, 5);
  return OK;
}

/** Œufs d'une couveuse retirée : ils repartent dans une autre couveuse, sinon au stockage. */
function rescueEggs(s: GameState, inc: Building) {
  for (const e of inc.hatch ?? []) {
    const other = buildingsOf(s, 'incubator').find((c) => c !== inc && (c.hatch?.length ?? 0) < lvl(c).capacity);
    if (other) (other.hatch ?? (other.hatch = [])).push(e);
    else addToStorage(s, BREEDS[e.breed].egg, 'A', 60, 1, e.breed, e.genes);
  }
  inc.hatch = [];
}

/**
 * Anciennes parties : les couveuses posées au sol rejoignent une poussinière. S'il n'y en a aucune,
 * une poussinière est offerte (si elle tient) ; les couveuses de trop sont remboursées, leurs œufs
 * ne sont pas perdus. Sans effet sur une partie déjà à jour, à part recaler les emplacements.
 */
export function settleIncubators(s: GameState) {
  const seated = (b: Building) => b.hostId !== undefined && buildingsOf(s, 'nursery').some((n) => n.id === b.hostId && hostedIncubators(s, n).indexOf(b) < nurseryPlan(n.level).seats.length);
  const orphans = s.buildings.filter((b) => b.type === 'incubator' && !seated(b)).sort((a, b) => b.level - a.level || (b.hatch?.length ?? 0) - (a.hatch?.length ?? 0));
  if (orphans.length) {
    for (const b of orphans) delete b.hostId;
    if (!buildingsOf(s, 'nursery').length) offerNursery(s);
    let installed = 0;
    let refunded = 0;
    for (const b of orphans) {
      const host = nurseryWithSeat(s);
      if (host) {
        b.hostId = host.id;
        installed++;
        continue;
      }
      // pas la place : remboursée
      s.buildings.splice(s.buildings.indexOf(b), 1);
      rescueEggs(s, b);
      if (b.invested > 0) earn(s, b.invested, 'reventes', `Couveuse remboursée : ${lvl(b).name}`);
      refunded++;
    }
    if (installed) notify(s, `Les couveuses s’installent maintenant dans la poussinière : ${installed > 1 ? `${installed} ont trouvé leur place` : 'la vôtre a trouvé sa place'}, les poussins y naissent directement.`, 'good', { building: 'incubator', level: 1 });
    if (refunded) notify(s, `${refunded} couveuse${refunded > 1 ? 's' : ''} sans emplacement : remboursée${refunded > 1 ? 's' : ''}, œufs conservés. Une poussinière de plus ou agrandie offrira d’autres places.`, 'info', { building: 'incubator', level: 1 });
  }
  seatIncubators(s);
}

/** Pose une poussinière offerte au premier endroit libre du terrain ; vrai si elle a trouvé sa place. */
export function offerNursery(s: GameState, spots: Array<[number, number]> = [], adopt = true) {
  const ok = (x: number, z: number) => canPlace(s, 'nursery', x, z).ok;
  let at = spots.find(([x, z]) => ok(x, z));
  if (!at)
    for (let z = GRID_Z0; z < GRID_Z1 && !at; z++)
      for (let x = 0; x < GRID_W && !at; x++) if (ok(x, z)) at = [x, z];
  if (!at) return null;
  const b = makeBuilding(newId(s), 'nursery', at[0], at[1], s.clock.t);
  b.invested = 0; // offerte : pas remboursée au démontage
  s.buildings.push(b);
  invalidateLayout(s);
  if (adopt) adoptChicks(s, b);
  return b;
}

/** Construit la vente de poules pondeuses : elle a sa place à elle, le long du trottoir, à droite du parking. */
export function openPetShop(s: GameState): ActionResult {
  const chk = checkBuild(s, 'petshop');
  if (!chk.ok) return chk;
  const L = BUILDINGS.petshop.levels[0];
  if (!spend(s, L.cost, 'constructions', `Construction : ${L.name}`)) return fail('Fonds insuffisants');
  const b = makeBuilding(newId(s), 'petshop', PET_POS.x, PET_POS.z, s.clock.t);
  b.invested = L.cost;
  s.buildings.push(b);
  // la clôture s'ouvre pour ses trappes
  autoEnclose(s);
  emit(s, { kind: 'build', buildingId: b.id });
  addXp(s, 5);
  return OK;
}

export function build(s: GameState, type: BuildingType, x: number, z: number, rot = 0): ActionResult {
  // (la couveuse n'a pas de place au sol : elle va dans la poussinière)
  if (type === 'incubator') return installIncubator(s);
  if (type === 'petshop') return openPetShop(s);
  const chk = checkBuild(s, type);
  if (!chk.ok) return chk;
  const place = canPlace(s, type, x, z, -1, 1, rot);
  if (!place.ok) return fail(place.reason ?? 'Emplacement invalide');
  const L = BUILDINGS[type].levels[0];
  if (!spend(s, L.cost, 'constructions', `Construction : ${L.name}`)) return fail('Fonds insuffisants');
  const b = makeBuilding(newId(s), type, x, z, s.clock.t);
  if (rot % 4) b.rot = rot % 4;
  b.invested = L.cost;
  if (type === 'feeder') b.stock = takeGrain(s, L.capacity);
  if (type === 'drinker') b.stock = takeWater(s, L.capacity);
  s.buildings.push(b);
  invalidateLayout(s);
  relocateGroundEggs(s);
  resetHenAfterLayout(s);
  emit(s, { kind: 'build', buildingId: b.id });
  addXp(s, 5);
  // un nouvel abri à oies : les oies qui dormaient au poulailler y emménagent
  if (type === 'goosehouse') rehouseGeese(s);
  // une poussinière : les jeunes qui couraient avec les poules s'y installent
  if (type === 'nursery') adoptChicks(s, b);
  return OK;
}

export function checkUpgrade(s: GameState, id: number): ActionResult {
  const b = getBuilding(s, id);
  if (!b) return fail('Bâtiment introuvable');
  const next = BUILDINGS[b.type].levels[b.level];
  if (!next) return fail('Niveau maximum atteint');
  if (!levelReached(s, next.reqLevel)) return fail(`Niveau de ferme ${next.reqLevel} requis`);
  if (growSpot(s, b) === null) {
    const { w, d } = sizeOf(b.type, b.level + 1, b.rot);
    return fail(`Il faut ${w} × ${d} cases libres autour`);
  }
  if (s.money < next.cost) return fail('Fonds insuffisants');
  return OK;
}

/**
 * Où poser le bâtiment amélioré quand il s'agrandit (grandes auges) : sur place si la place est
 * libre, sinon décalé de quelques cases ; null s'il n'y a pas la place. Même emprise : sur place.
 */
export function growSpot(s: GameState, b: { id: number; type: BuildingType; x: number; z: number; level: number; rot?: number }): [number, number] | null {
  const cur = sizeOf(b.type, b.level, b.rot);
  const nxt = sizeOf(b.type, b.level + 1, b.rot);
  if (cur.w === nxt.w && cur.d === nxt.d) return [b.x, b.z];
  // sur place d'abord, puis en débordant d'un côté ou de l'autre (selon x et z)
  const tries: Array<[number, number]> = [];
  for (const j of [0, -1, 1]) for (let dx = 0; dx <= nxt.w - cur.w; dx++) for (let dz = 0; dz <= nxt.d - cur.d; dz++) tries.push(nxt.w > cur.w ? [b.x - dx, b.z - dz + j] : [b.x - dx + j, b.z - dz]);
  tries.push(nxt.w > cur.w ? [b.x + 1, b.z] : [b.x, b.z + 1]);
  tries.push(nxt.w > cur.w ? [b.x - (nxt.w - cur.w) - 1, b.z] : [b.x, b.z - (nxt.d - cur.d) - 1]);
  return tries.find(([x, z]) => canPlace(s, b.type, x, z, b.id, b.level + 1, b.rot ?? 0).ok) ?? null;
}

/**
 * Très anciennes parties : le dernier niveau de pondoir passe de 2 × 1 à 3 × 1 cases. Chacun est reposé là où
 * il tient, au plus près de sa place. Si vraiment rien n'est libre, il redevient un pondoir double et
 * son amélioration est remboursée.
 */
export function refitNests(s: GameState) {
  const big = s.buildings.filter((b) => b.type === 'nest' && b.level >= 3);
  if (!big.length) return;
  const wanted = big.map((b) => b.level);
  // (le temps de chercher, chacun occupe sa place d'avant)
  for (const b of big) b.level = 2;
  let refunded = 0;
  big.forEach((b, i) => {
    invalidateLayout(s);
    const level = wanted[i];
    const c = buildingCenter(b);
    const { w, d } = sizeOf('nest', level, b.rot);
    const at: Array<[number, number, number]> = [];
    for (let z = GRID_Z0; z <= GRID_Z1 - d; z++) for (let x = 0; x <= GRID_W - w; x++) at.push([x, z, Math.hypot(x + w / 2 - c.x, z + d / 2 - c.z)]);
    at.sort((p, q) => p[2] - q[2]);
    const spot = at.find(([x, z]) => isOwnedCell(s, x, z) && isOwnedCell(s, x + w - 1, z + d - 1) && canPlace(s, 'nest', x, z, b.id, level, b.rot ?? 0).ok);
    if (spot) {
      b.level = level;
      [b.x, b.z] = spot;
      return;
    }
    const cost = BUILDINGS.nest.levels[level - 1].cost;
    b.invested = Math.max(0, b.invested - cost);
    earn(s, cost, 'reventes', `Amélioration remboursée : ${BUILDINGS.nest.levels[level - 1].name}`);
    refunded++;
  });
  invalidateLayout(s);
  for (const b of big) {
    const c = buildingCenter(b);
    for (const e of s.worldEggs) if (e.nestId === b.id) (e.x = c.x), (e.z = c.z);
    for (const h of s.hens) if (h.targetId === b.id && h.act !== 'sleep') (h.act = 'idle'), (h.actT = 0), (h.targetId = -1);
  }
  relocateGroundEggs(s);
  resetHenAfterLayout(s);
  notify(s, 'Vos pondoirs à rouleau s’allongent d’une case : six nids, et les poules y pondent plus vite.', 'good', { building: 'nest', level: Math.max(...wanted) });
  if (refunded) notify(s, `${refunded} pondoir${refunded > 1 ? 's' : ''} sans la place de s’agrandir : l’amélioration est remboursée, vous pourrez la refaire quand vous voudrez.`, 'info', { building: 'nest', level: 2 });
}

export function upgrade(s: GameState, id: number): ActionResult {
  const chk = checkUpgrade(s, id);
  if (!chk.ok) return chk;
  const b = getBuilding(s, id)!;
  const next = BUILDINGS[b.type].levels[b.level];
  const spot = growSpot(s, b)!;
  if (!spend(s, next.cost, 'constructions', `Amélioration : ${next.name}`)) return fail('Fonds insuffisants');
  const grows = sizeOf(b.type, b.level + 1).w !== sizeOf(b.type, b.level).w || sizeOf(b.type, b.level + 1).d !== sizeOf(b.type, b.level).d;
  b.level++;
  if (grows) {
    // l'équipement s'allonge : nouvelle emprise, les poules qui s'en servaient recommencent
    [b.x, b.z] = spot;
    // (les œufs du pondoir suivent)
    const c = buildingCenter(b);
    for (const e of s.worldEggs) if (e.nestId === b.id) (e.x = c.x), (e.z = c.z);
    for (const h of s.hens) if (h.targetId === b.id && h.act !== 'sleep') (h.act = 'idle'), (h.actT = 0), (h.targetId = -1);
    invalidateLayout(s);
    relocateGroundEggs(s);
    resetHenAfterLayout(s, { id: b.id });
  }
  b.invested += next.cost;
  if (b.type === 'nursery') {
    adoptChicks(s, b);
    seatIncubators(s);
  }
  if (isShelter(b)) b.cleanliness = Math.max(b.cleanliness, 90);
  // l'étal s'avance sur la place : les clients qui s'y trouvaient reculent devant le nouveau comptoir
  if (b.type === 'stand') for (const c of s.customers) c.z = Math.max(c.z, standLayout(b.level).stopZ);
  // (leurs effets sur la parcelle sont gardés en mémoire jusqu'au prochain changement)
  if (b.type === 'dustbath' || b.type === 'pond') invalidateLayout(s);
  // les parcs s'allongent : leurs trappes se déplacent le long de la clôture
  if (b.type === 'petshop') autoEnclose(s);
  emit(s, { kind: 'upgrade', buildingId: b.id });
  addXp(s, 8 + b.level * 4);
  return OK;
}

export function move(s: GameState, id: number, x: number, z: number, rot?: number): ActionResult {
  const b = getBuilding(s, id);
  if (!b) return fail('Bâtiment introuvable');
  if (!BUILDINGS[b.type].movable) return fail('Ce bâtiment ne se déplace pas');
  const r = rot ?? b.rot ?? 0;
  if (b.x === x && b.z === z && r === (b.rot ?? 0)) return OK;
  const place = canPlace(s, b.type, x, z, b.id, b.level, r);
  if (!place.ok) return fail(place.reason ?? 'Emplacement invalide');
  // sans pivoter, ce qui est dedans (poules couchées, jeunes de la poussinière) suit d'autant
  const same = r % 4 === (b.rot ?? 0) % 4;
  const change = same ? { id: b.id, dx: x - b.x, dz: z - b.z } : { id: b.id };
  b.x = x;
  b.z = z;
  if (r % 4) b.rot = r % 4;
  else delete b.rot;
  // ses couveuses suivent la poussinière
  if (b.type === 'nursery') seatIncubators(s);
  // les œufs du pondoir suivent
  if (b.type === 'nest') {
    const c = buildingCenter(b);
    for (const e of s.worldEggs) if (e.nestId === b.id) (e.x = c.x), (e.z = c.z);
  }
  // les poules en train d'utiliser le bâtiment reprennent leur activité
  for (const h of s.hens) if (h.targetId === b.id && h.act !== 'sleep') (h.act = 'idle'), (h.actT = 0), (h.targetId = -1);
  invalidateLayout(s);
  relocateGroundEggs(s);
  resetHenAfterLayout(s, change);
  emit(s, { kind: 'build', buildingId: b.id });
  return OK;
}

/** Se tourne-t-il ? (tout ce qui se déplace, sauf les plantes) */
export const canRotate = (b: { type: BuildingType }) => BUILDINGS[b.type].movable && !clearingCost(b);

/**
 * Fait pivoter un bâtiment d'un quart de tour (façade au sud → à l'est → au nord → à l'ouest →
 * au sud), autour de son centre ; s'il ne tient pas tel quel, il est décalé de quelques cases au
 * plus près.
 */
export function rotate(s: GameState, id: number): ActionResult {
  const b = getBuilding(s, id);
  if (!b) return fail('Bâtiment introuvable');
  if (!BUILDINGS[b.type].movable) return fail('Ce bâtiment ne pivote pas');
  const r = ((b.rot ?? 0) + 1) % 4;
  const c = buildingCenter(b);
  const { w, d } = sizeOf(b.type, b.level, r);
  const x0 = Math.round(c.x - w / 2);
  const z0 = Math.round(c.z - d / 2);
  let best: [number, number] | null = null;
  let bd = Infinity;
  let why = '';
  for (let dz = -3; dz <= 3; dz++)
    for (let dx = -3; dx <= 3; dx++) {
      const dist = Math.hypot(dx, dz);
      if (dist >= bd) continue;
      const chk = canPlace(s, b.type, x0 + dx, z0 + dz, b.id, b.level, r);
      if (chk.ok) {
        bd = dist;
        best = [x0 + dx, z0 + dz];
      } else if (dx === 0 && dz === 0) why = chk.reason ?? '';
    }
  if (!best) return fail(`Pas la place de le tourner ici${why ? ` (${why.toLowerCase()})` : ''}`);
  return move(s, id, best[0], best[1], r);
}

export function demolishRefund(s: GameState, id: number) {
  const b = getBuilding(s, id);
  return b && !clearingCost(b) ? Math.round(b.invested * COSTS.demolishRefund) : 0;
}

/** Ce que coûte le retrait d'une plante (0 pour un bâtiment). */
export function clearingCost(b: { type: BuildingType }) {
  return b.type === 'tree' ? CLEARING.tree : b.type === 'bush' ? CLEARING.bush : 0;
}

export function checkDemolish(s: GameState, id: number): ActionResult {
  const b = getBuilding(s, id);
  if (!b) return fail('Bâtiment introuvable');
  if (clearingCost(b)) return s.money >= clearingCost(b) ? OK : fail('Fonds insuffisants');
  if (b.type === 'petshop') return s.petShop.birds.length ? fail('Reprenez ou vendez d’abord ses volailles') : OK;
  if (BUILDINGS[b.type].unique) return fail('Installation indispensable');
  if (isShelter(b)) {
    const hens = s.hens.filter((h) => h.coopId === b.id);
    if (hens.length > 0) {
      // les autres abris de la même espèce peuvent-ils accueillir ces volailles ?
      const free = new Map<number, number>();
      for (const c of s.buildings) if (c.type === b.type && c.id !== b.id) free.set(c.id, lvl(c).capacity - coopOccupancy(s, c.id));
      for (const h of hens) {
        const target = [...free.entries()].find(([cid, f]) => f > 0 && (b.type === 'goosehouse' || getBuilding(s, cid)!.level >= BREEDS[h.breed].reqCoop));
        if (!target) return fail(b.type === 'goosehouse' ? 'Relogez ou vendez d’abord ses oies' : 'Relogez ou vendez d’abord ses poules');
        free.set(target[0], target[1] - 1);
      }
    }
  }
  return OK;
}

export function demolish(s: GameState, id: number): ActionResult {
  const chk = checkDemolish(s, id);
  if (!chk.ok) return chk;
  const b = getBuilding(s, id)!;
  if (clearingCost(b) && !spend(s, clearingCost(b), 'entretien', b.type === 'tree' ? 'Abattage d’un arbre' : 'Arrachage d’un buisson')) return fail('Fonds insuffisants');
  if (isShelter(b)) {
    for (const h of s.hens.filter((x) => x.coopId === b.id)) {
      // celles qui dormaient dedans se réveillent sur place (elles iront se coucher dans leur nouvel abri)
      if (h.act === 'sleep') (h.act = 'idle'), (h.actT = 0), (h.targetId = -1);
      const others = s.buildings.filter((c) => c.type === b.type && c.id !== b.id && (b.type === 'goosehouse' || c.level >= BREEDS[h.breed].reqCoop));
      const target = others.find((c) => lvl(c).capacity - coopOccupancy(s, c.id) > 0);
      if (target) h.coopId = target.id;
    }
  }
  // ses poussins rejoignent la basse-cour ; ses couveuses vont dans une autre poussinière, sinon
  // elles sont démontées avec elle (remboursées comme elle, œufs conservés)
  if (b.type === 'nursery') {
    releaseChicks(s, b);
    for (const inc of hostedIncubators(s, b)) {
      delete inc.hostId;
      const other = buildingsOf(s, 'nursery').find((n) => n !== b && freeSeats(s, n) > 0);
      if (other) {
        inc.hostId = other.id;
        continue;
      }
      s.buildings.splice(s.buildings.indexOf(inc), 1);
      rescueEggs(s, inc);
      const back = Math.round(inc.invested * COSTS.demolishRefund);
      if (back > 0) earn(s, back, 'reventes', `Démontage : ${lvl(inc).name}`);
    }
  }
  if (b.type === 'incubator') rescueEggs(s, b);
  if (b.type === 'nest') {
    // les œufs restés dans le pondoir tombent au sol à côté
    for (const e of s.worldEggs) if (e.nestId === b.id) (e.where = 'ground'), (e.nestId = -1), (e.z += 1);
  }
  const refund = demolishRefund(s, b.id);
  s.buildings.splice(s.buildings.indexOf(b), 1);
  if (refund > 0) earn(s, refund, 'reventes', `Démontage : ${lvl(b).name}`);
  for (const h of s.hens) if (h.targetId === b.id) (h.act = 'idle'), (h.actT = 0), (h.targetId = -1);
  seatIncubators(s);
  invalidateLayout(s);
  relocateGroundEggs(s);
  resetHenAfterLayout(s, { id: b.id });
  const c = buildingCenter(b);
  emit(s, { kind: 'demolish', buildingId: b.id, x: c.x, z: c.z });
  return OK;
}

/** Les œufs au sol recouverts par une construction sont déplacés à côté. */
function relocateGroundEggs(s: GameState) {
  for (const e of s.worldEggs) {
    if (e.where !== 'ground' || isWalkable(s, e.x, e.z)) continue;
    const p = nearestWalkable(s, e.x, e.z);
    if (p) [e.x, e.z] = p;
  }
}

// -------------------------------------------------------------- Terrain ----
export function parcelNeighbours(key: string) {
  const [c, r] = parcelCoords(key);
  return [
    [c + 1, r],
    [c - 1, r],
    [c, r + 1],
    [c, r - 1],
  ]
    .filter(([x, y]) => x >= 0 && y >= 0 && x < WORLD.COLS && y < WORLD.ROWS)
    .map(([x, y]) => `${x},${y}`);
}

export function checkBuyParcel(s: GameState, key: string): ActionResult {
  const [c, r] = parcelCoords(key);
  if (!(c >= 0 && r >= 0 && c < WORLD.COLS && r < WORLD.ROWS)) return fail('Parcelle invalide');
  if (s.parcels.includes(key)) return fail('Déjà à vous');
  if (!parcelNeighbours(key).some((k) => s.parcels.includes(k))) return fail('Doit toucher votre terrain');
  const max = maxParcelsOf(s);
  if (s.parcels.length >= max) return fail(`Niveau de ferme insuffisant (max ${max} parcelle${max > 1 ? 's' : ''})`);
  if (s.money < parcelCost(s.parcels.length)) return fail(s.money < parcelPrice(s.parcels.length) ? 'Fonds insuffisants' : 'Fonds insuffisants pour les frais de notaire');
  return OK;
}

export function buyParcel(s: GameState, key: string): ActionResult {
  const chk = checkBuyParcel(s, key);
  if (!chk.ok) return chk;
  const owned = s.parcels.length;
  const [c, r] = parcelCoords(key);
  const name = `${String.fromCharCode(65 + c)}${r + 1}`;
  // le terrain au vendeur, les frais au notaire : deux lignes distinctes dans les comptes
  spend(s, parcelPrice(owned), 'terrain', `Parcelle ${name}`);
  spend(s, notaryFee(owned), 'notaire', `Frais de notaire, parcelle ${name}`);
  s.parcels.push(key);
  // ses arbres et ses buissons restent : ils font désormais partie de la ferme
  for (const p of wildPlants(c, r)) {
    const cx = Math.floor(p.x);
    const cz = Math.floor(p.z);
    const b = makeBuilding(newId(s), p.kind, cx, cz, s.clock.t);
    b.wild = { sp: p.sp, sc: p.sc, ox: p.x - cx, oz: p.z - cz };
    b.invested = 0;
    s.buildings.push(b);
  }
  invalidateLayout(s);
  autoEnclose(s); // la clôture s'agrandit d'elle-même autour de la nouvelle parcelle
  emit(s, { kind: 'parcel', key });
  addXp(s, 15);
  notify(s, `Nouvelle parcelle ! Capacité du terrain : ${landCapacity(s)} poules.`, 'good', 'parcel');
  if (key === BIRD_ORDERS.parcel) notify(s, 'Le chemin de terre arrive sur votre terrain : le grand portail est à vous, vous pouvez vendre vos poules au niveau 15.', 'good', 'truck');
  return OK;
}

export function reseed(s: GameState, key: string): ActionResult {
  if (!s.parcels.includes(key)) return fail('Parcelle non possédée');
  if (!spend(s, GRASS.reseedCost, 'entretien', `Ressemis parcelle ${key}`)) return fail('Fonds insuffisants');
  reseedParcel(s, key);
  return OK;
}

export { notaryFee, parcelCost, parcelPrice, PARCELS };

// ------------------------------------------------------------ Personnel ----
/** Temps (ms) avant de pouvoir regarder une autre publicité récompensée. */
export function adCooldownLeft(s: GameState, now = Date.now()) {
  // (l'horloge de l'appareil a pu être reculée : jamais plus que le délai)
  return clamp((s.lastAdAt ?? 0) + AD_REWARD.cooldownMs - now, 0, AD_REWARD.cooldownMs);
}
/** Publicité regardée jusqu'au bout : cinq minutes en ×3, ou 1 000 € dans la caisse. */
export function rewardAd(s: GameState, reward: AdReward, now = Date.now()): ActionResult {
  if (adCooldownLeft(s, now) > 0) return fail('Une seule publicité toutes les deux minutes');
  s.lastAdAt = now;
  if (reward === 'turbo') grantTurbo(s);
  else earn(s, AD_REWARD.amount, 'primes', 'Publicité regardée');
  return OK;
}

export { setSpeed } from './boost';
