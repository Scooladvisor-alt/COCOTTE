// Le boost ×2 : de temps en temps, la ferme offre trois minutes à vitesse double. Le joueur le lance
// quand il veut ; le prochain est offert après une dizaine de minutes de jeu.
import { BOOST } from '../config/balance';
import { emit, randRange } from './core';
import type { GameState } from './types';

/** Un boost est-il offert, prêt à être lancé ? */
export const boostReady = (s: GameState) => s.boost.left <= 0 && s.boost.wait <= 0 && s.tutorial.done;
/** Des prédateurs sont là et le joueur veut garder la vitesse normale : le boost attend, son temps ne s'écoule pas. */
export const boostHeld = (s: GameState) => s.settings.predatorSlowdown && s.predators.length > 0;
/** Allure du temps en ce moment (0 en pause, 1 en temps normal, 2 pendant un boost). */
export const gameSpeed = (s: GameState) => s.clock.speed * (s.boost.left > 0 && !boostHeld(s) ? BOOST.speed : 1);

export function startBoost(s: GameState) {
  if (!boostReady(s)) return { ok: false, reason: 'Pas de boost disponible pour le moment.' };
  s.boost.left = BOOST.seconds;
  if (s.clock.speed === 0) s.clock.speed = 1;
  return { ok: true };
}

/**
 * Convertit un temps réel de jeu en temps simulé, et fait avancer le boost (son compte à rebours, ou
 * l'attente du prochain). Rien ne bouge en pause.
 */
export function boostTime(s: GameState, real: number) {
  if (s.clock.speed <= 0 || real <= 0) return 0;
  const b = s.boost;
  if (b.left > 0) {
    if (boostHeld(s)) return real * s.clock.speed;
    const fast = Math.min(real, b.left);
    b.left -= fast;
    if (b.left <= 1e-6) {
      b.left = 0;
      b.wait = randRange(s, BOOST.wait[0], BOOST.wait[1]);
      emit(s, { kind: 'boost', state: 'over' });
    }
    return (fast * BOOST.speed + (real - fast)) * s.clock.speed;
  }
  if (b.wait > 0 && s.tutorial.done) {
    b.wait = Math.max(0, b.wait - real);
    if (b.wait === 0) emit(s, { kind: 'boost', state: 'ready' });
  }
  return real * s.clock.speed;
}
