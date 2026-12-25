// Lecture des messages du jeu par les notifications : titre, détail, somme gagnée.
import { describe, expect, it } from 'vitest';
import { drainEvents, ofName, toName } from '../src/sim/core';
import { fmtMoney } from '../src/sim/economy';
import { step } from '../src/sim/simulation';
import { newFarm } from '../src/sim/starter';
import { henOfNotice, readNotice } from '../src/ui/notice';

describe('notifications', () => {
  it('le titre est ce qui précède les deux-points, le détail commence par une majuscule', () => {
    expect(readNotice('Trappe automatique posée : elle s’ouvrira au lever du jour.')).toEqual({ title: 'Trappe automatique posée', detail: 'Elle s’ouvrira au lever du jour.' });
  });

  it('sinon la première phrase, sans son point (mais avec son « ! »)', () => {
    expect(readNotice('Lulu est malade. Le vétérinaire peut la soigner.')).toEqual({ title: 'Lulu est malade', detail: 'Le vétérinaire peut la soigner.' });
    expect(readNotice('Nouvelle parcelle ! Capacité du terrain : 120 poules.')).toEqual({ title: 'Nouvelle parcelle\u00a0!', detail: 'Capacité du terrain\u00a0: 120 poules.' });
    expect(readNotice('Le renard a emporté Lulu !')).toEqual({ title: 'Le renard a emporté Lulu\u00a0!', detail: '' });
    expect(readNotice('Lulu a été soignée.')).toEqual({ title: 'Lulu a été soignée', detail: '' });
  });

  it('ou ce qui précède la parenthèse finale', () => {
    expect(readNotice('3 poules sont restées dehors cette nuit (Lulu, Coco, Nana).')).toEqual({ title: '3 poules sont restées dehors cette nuit', detail: 'Lulu, Coco, Nana' });
  });

  it('la somme gagnée est mise à part, sans centimes inutiles', () => {
    expect(readNotice(`Commande Boulangerie Martin livrée : 240 œufs roux, +${fmtMoney(129650)}.`)).toEqual({ title: 'Commande Boulangerie Martin livrée', detail: '240 œufs roux', gain: `+${fmtMoney(129650)}` });
    expect(readNotice(`Un client repart avec un œuf d’or : +${fmtMoney(15000)} !`)).toEqual({ title: 'Un client repart avec un œuf d’or', detail: '', gain: '+150\u00a0€' });
    expect(readNotice(`Jules a vendu 2 volailles malades (+${fmtMoney(1850)}) et en a racheté 2.`)).toEqual({ title: 'Jules a vendu 2 volailles malades et en a racheté 2', detail: '', gain: `+${fmtMoney(1850)}` });
    expect(readNotice(`Le renard est abattu ! Le troupeau est sauf. Prime : +${fmtMoney(2500)}.`)).toEqual({ title: 'Le renard est abattu\u00a0!', detail: 'Le troupeau est sauf.', gain: '+25\u00a0€', gainFrom: 'Prime' });
  });

  it('une dépense ou une pénalité reste dans la phrase', () => {
    expect(readNotice(`Robot revendu ${fmtMoney(125000)}.`).gain).toBeUndefined();
    expect(readNotice(`Contrat Primeur Bonnet : 12 œufs manquants, pénalité ${fmtMoney(3360)}`)).toEqual({ title: 'Contrat Primeur Bonnet', detail: `12 œufs manquants, pénalité ${fmtMoney(3360)}` });
  });

  it('le nom des clients s’accorde : d’Auberge…, des Amis…, aux Amis…', () => {
    expect(['Boulangerie Martin', 'Auberge des Tilleuls', 'École des Tilleuls', 'Les Amis du Poulailler'].map(ofName)).toEqual(['de Boulangerie Martin', 'd’Auberge des Tilleuls', 'd’École des Tilleuls', 'des Amis du Poulailler']);
    expect(['Boulangerie Martin', 'Les Amis du Poulailler'].map(toName)).toEqual(['à Boulangerie Martin', 'aux Amis du Poulailler']);
  });
});

describe('une alerte mène à sa poule', () => {
  /** Une ferme où une poule va mal, et l'alerte que le jeu envoie. */
  const alert = () => {
    const s = newFarm(7);
    const h = s.hens.find((x) => !x.young && !x.rooster)!;
    drainEvents(s);
    let found;
    for (let i = 0; i < 4000 && !found; i++) {
      h.health = 20;
      step(s, 0.1);
      found = drainEvents(s).find((e) => e.kind === 'notify' && e.text === `${h.name} est en mauvaise santé.`);
    }
    return { s, h, found: found as { tone: string; about?: never; text: string } };
  };

  it('« en mauvaise santé » : l’alerte sait de quelle poule elle parle', () => {
    const { s, h, found } = alert();
    expect(found.tone).toBe('bad');
    expect(henOfNotice(found, s.hens)).toBe(h);
  });

  it('plus rien à montrer si la poule est partie, ni pour une bonne nouvelle', () => {
    const { s, h, found } = alert();
    expect(henOfNotice({ ...found, tone: 'good' }, s.hens)).toBeUndefined();
    expect(henOfNotice(found, s.hens.filter((x) => x !== h))).toBeUndefined();
    expect(henOfNotice({ tone: 'bad', about: 'grain' }, s.hens)).toBeUndefined();
    expect(henOfNotice({ tone: 'warn', about: { bird: { breed: 'rousse' } } }, s.hens)).toBeUndefined();
  });
});
