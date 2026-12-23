// Le temps ×2 : de temps en temps, la ferme offre trois minutes à vitesse double. C'est un quota : le
// joueur passe de ×2 à la vitesse normale ou à la pause quand il veut, il ne s'use que quand il sert.
// Une fois épuisé, le suivant est offert après une dizaine de minutes de jeu.
import { BOOST } from '../config/balance';
import { emit, randRange } from './core';
import type { GameState } from './types';

/** Reste-t-il du temps ×2 à utiliser ? */
export const boostReady = (s: GameState) => s.boost.left > 0;
/** La vitesse ×2 est-elle choisie (même si la partie est en pause) ? */
export const boostOn = (s: GameState) => s.boost.on && s.boost.left > 0;
/** Des prédateurs sont là et le joueur veut garder la vitesse normale : le ×2 attend, son temps ne s'écoule pas. */
export const boostHeld = (s: GameState) => s.settings.predatorSlowdown && s.predators.length > 0;
/** Allure du temps en ce moment (0 en pause, 1 en temps normal, 2 en ×2). */
export const gameSpeed = (s: GameState) => s.clock.speed * (boostOn(s) && !boostHeld(s) ? BOOST.speed : 1);
/** Vitesse choisie par le joueur : celle du bouton allumé (0 pause, 1 normale, 2 double). */
export const chosenSpeed = (s: GameState) => (s.clock.speed === 0 ? 0 : boostOn(s) ? BOOST.speed : 1);

/**
 * Pause (0), vitesse normale (1) ou double (2). La pause garde la vitesse d'avant en mémoire ; le ×2
 * demande qu'il reste du temps offert, sinon la vitesse est normale.
 */
export function setSpeed(s: GameState, speed: number) {
  if (speed <= 0) {
    s.clock.speed = 0;
    return;
  }
  s.clock.speed = 1;
  s.boost.on = speed === BOOST.speed && s.boost.left > 0;
}

/**
 * Convertit un temps réel de jeu en temps simulé, et fait avancer le quota ×2 (ce qu'il en reste, ou
 * l'attente du prochain). Rien ne bouge en pause.
 */
export function boostTime(s: GameState, real: number) {
  if (s.clock.speed <= 0 || real <= 0) return 0;
  const b = s.boost;
  if (b.left > 0) {
    // (le temps offert attend tant qu'on ne s'en sert pas)
    if (!b.on || boostHeld(s)) return real * s.clock.speed;
    const fast = Math.min(real, b.left);
    b.left -= fast;
    if (b.left <= 1e-6) {
      b.left = 0;
      b.on = false;
      b.wait = randRange(s, BOOST.wait[0], BOOST.wait[1]);
      emit(s, { kind: 'boost', state: 'over' });
    }
    return (fast * BOOST.speed + (real - fast)) * s.clock.speed;
  }
  if (s.tutorial.done) {
    b.wait = Math.max(0, b.wait - real);
    if (b.wait === 0) {
      b.left = BOOST.seconds;
      emit(s, { kind: 'boost', state: 'ready' });
    }
  }
  return real * s.clock.speed;
}
