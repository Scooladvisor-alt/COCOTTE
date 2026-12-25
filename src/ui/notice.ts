// Lecture d'un message du jeu : son titre, son détail et la somme qu'il rapporte, pour que la
// notification les présente à part. (Aucun affichage ici : voir Notices.tsx.)
import type { Hen, Subject } from '../sim/types';

export interface Notice {
  title: string;
  /** Le reste du message, sous le titre (vide si le titre dit tout). */
  detail: string;
  /** Somme gagnée, sortie de la phrase : « +12,50 € », « +90 € ». */
  gain?: string;
  /** D'où elle vient, quand le message le précise : « Prime ». */
  gainFrom?: string;
}

/** « +1 250,00 € » (les espaces des sommes sont insécables, fines ou non). */
const SUM = '(\\+\\d[\\d\\s]*(?:,\\d+)?\\s€)';
const BOUNTY = new RegExp(` Prime : ${SUM}\\.$`);
/** À la fin de la phrase : « …, +12,50 €. », « … : +40,00 € ! » */
const AT_END = new RegExp(`(?:,| :) ${SUM}(?: !|\\.)?$`);
/** Au milieu, entre parenthèses : « … (+90,00 €) … » */
const INSIDE = new RegExp(` \\(${SUM}\\)`);

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** La ponctuation double et les guillemets ne passent jamais seuls à la ligne. */
export const glue = (t: string) => t.replace(/ ([:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');

export function readNotice(text: string): Notice {
  let rest = text.trim();
  let gain: string | undefined;
  let gainFrom: string | undefined;
  for (const re of [BOUNTY, AT_END, INSIDE]) {
    const m = re.exec(rest);
    if (!m) continue;
    gain = m[1].replace(/,00(?=\s€)/, '');
    if (re === BOUNTY) gainFrom = 'Prime';
    rest = rest.slice(0, m.index) + rest.slice(m.index + m[0].length);
    break;
  }
  const [title, detail] = split(rest);
  return { title: glue(title), detail: glue(capital(detail)), ...(gain ? { gain } : {}), ...(gainFrom ? { gainFrom } : {}) };
}

/** Le titre s'arrête à la première phrase, aux deux-points ou à la parenthèse finale. */
function split(text: string): [string, string] {
  const dot = text.search(/[.!?]\s/);
  const colon = text.indexOf(' : ');
  if (colon > 0 && colon < 72 && (dot < 0 || colon < dot)) return [text.slice(0, colon), text.slice(colon + 3)];
  if (dot > 0) return [text.slice(0, text[dot] === '.' ? dot : dot + 1), text.slice(dot + 2)];
  const aside = /^(.+?) \(([^()]+)\)\.?$/.exec(text);
  if (aside) return [aside[1], aside[2]];
  return [text.replace(/([^.])\.$/, '$1'), ''];
}

/**
 * La poule dont parle une alerte (malade, en mauvaise santé, restée dehors, qui s'éloigne) : un clic y mène.
 * Rien pour une bonne nouvelle, ni pour une poule qui n'est plus là.
 */
export function henOfNotice(t: { tone: string; about?: Subject }, hens: Hen[]): Hen | undefined {
  if ((t.tone !== 'bad' && t.tone !== 'warn') || !t.about || typeof t.about === 'string' || !('bird' in t.about)) return undefined;
  const { id } = t.about;
  return id === undefined ? undefined : hens.find((h) => h.id === id);
}
