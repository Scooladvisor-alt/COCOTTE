// Les temps accélérés, deux quotas indépendants que le joueur dépense quand il veut :
// - le ×2 : de temps en temps, la ferme offre trois minutes à vitesse double. Une fois épuisé, le
//   suivant est offert après une dizaine de minutes de jeu ;
// - le ×3 : cinq minutes à vitesse triple, contre une publicité regardée jusqu'au bout.
// Le joueur passe de l'un à l'autre, à la vitesse normale ou à la pause quand il veut : un quota ne
// s'use que quand il sert.
import { BOOST, TURBO } from '../config/balance';
import { emit, randRange } from './core';
import type { GameState } from './types';

/** Reste-t-il du temps ×2 à utiliser ? */
export const boostReady = (s: GameState) => s.boost.left > 0;
/** La vitesse ×2 est-elle choisie (même si la partie est en pause) ? */
export const boostOn = (s: GameState) => s.boost.on && s.boost.left > 0;
/** La vitesse ×3 est-elle choisie (même si la partie est en pause) ? */
export const turboOn = (s: GameState) => s.turbo.on && s.turbo.left > 0;
/** Des prédateurs sont là et le joueur veut garder la vitesse normale : les quotas attendent, leur temps ne s'écoule pas. */
export const boostHeld = (s: GameState) => s.settings.predatorSlowdown && s.predators.length > 0;
/** Vitesse à laquelle la partie reprend après une pause : 1, 2 ou 3. */
export const cruiseSpeed = (s: GameState) => (turboOn(s) ? TURBO.speed : boostOn(s) ? BOOST.speed : 1);
/** Allure du temps en ce moment (0 en pause, 1 en temps normal, 2 en ×2, 3 en ×3). */
export const gameSpeed = (s: GameState) => s.clock.speed * (boostHeld(s) ? 1 : cruiseSpeed(s));
/** Vitesse choisie par le joueur : celle du bouton allumé (0 pause, 1 normale, 2 double, 3 triple). */
export const chosenSpeed = (s: GameState) => (s.clock.speed === 0 ? 0 : cruiseSpeed(s));

/**
 * Pause (0), vitesse normale (1), double (2) ou triple (3). La pause garde la vitesse d'avant en
 * mémoire ; le ×2 et le ×3 demandent qu'il en reste, sinon la vitesse est normale.
 */
export function setSpeed(s: GameState, speed: number) {
  if (speed <= 0) {
    s.clock.speed = 0;
    return;
  }
  s.clock.speed = 1;
  s.turbo.on = speed === TURBO.speed && s.turbo.left > 0;
  s.boost.on = speed === BOOST.speed && s.boost.left > 0;
}

/** Une publicité regardée jusqu'au bout : cinq minutes en ×3, lancées aussitôt. */
export function grantTurbo(s: GameState) {
  s.turbo.left = Math.min(TURBO.max, s.turbo.left + TURBO.seconds);
  setSpeed(s, TURBO.speed);
}

/**
 * Convertit un temps réel de jeu en temps simulé, et fait avancer les quotas (ce qu'il en reste, ou
 * l'attente du prochain ×2). Rien ne bouge en pause.
 */
export function boostTime(s: GameState, real: number) {
  if (s.clock.speed <= 0 || real <= 0) return 0;
  // (pendant une attaque, le temps accéléré attend)
  const held = boostHeld(s);
  let time = real;
  const t = s.turbo;
  if (turboOn(s) && !held) {
    const fast = Math.min(real, t.left);
    t.left -= fast;
    time += fast * (TURBO.speed - 1);
    if (t.left <= 1e-6) {
      t.left = 0;
      t.on = false;
      emit(s, { kind: 'turboOver' });
    }
  }
  const b = s.boost;
  if (b.left > 0) {
    // (le temps offert attend tant qu'on ne s'en sert pas)
    if (b.on && !held) {
      const fast = Math.min(real, b.left);
      b.left -= fast;
      time += fast * (BOOST.speed - 1);
      if (b.left <= 1e-6) {
        b.left = 0;
        b.on = false;
        b.wait = randRange(s, BOOST.wait[0], BOOST.wait[1]);
        emit(s, { kind: 'boost', state: 'over' });
      }
    }
  } else if (s.tutorial.done) {
    b.wait = Math.max(0, b.wait - real);
    if (b.wait === 0) {
      b.left = BOOST.seconds;
      emit(s, { kind: 'boost', state: 'ready' });
    }
  }
  return time * s.clock.speed;
}
