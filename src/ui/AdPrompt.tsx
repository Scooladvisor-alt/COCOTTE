import { AD_REWARD, TURBO } from '../config/balance';
import { fmtMoney } from '../sim/economy';
import type { AdReward } from '../sim/types';
import { boostThumb, coinsThumb } from '../render/pageThumbs';
import { useGame } from './common';
import { Announce } from './Notices';
import { Pic } from './Page';

const OFFERS: Record<AdReward, { pic: { id: string; of: () => string }; badge?: string; title: string; text: string }> = {
  turbo: {
    pic: { id: 'nt:boost', of: boostThumb },
    badge: `×${TURBO.speed}`,
    title: `Vitesse ×${TURBO.speed} pendant ${TURBO.seconds / 60}\u00a0minutes`,
    text: 'Regardez une publicité jusqu’au bout pour l’obtenir. Le temps ne s’use que quand le ×3 est allumé : coupez-le et reprenez-le quand vous voulez.',
  },
  money: {
    pic: { id: 'nt:money', of: coinsThumb },
    title: `${fmtMoney(AD_REWARD.amount)} pour votre ferme`,
    text: 'Regardez une publicité jusqu’au bout pour les obtenir. C’est de l’argent du jeu, versé dans la caisse de la ferme.',
  },
};

/**
 * La fiche qui propose une publicité récompensée : ce qu'on gagne, ce qu'il faut faire, et deux boutons.
 * Rien ne se lance sans le clic du joueur ; la partie est en pause tant qu'elle est ouverte.
 */
export function AdPrompt() {
  const game = useGame();
  const ad = game.ad;
  if (!ad || ad.phase === 'playing') return null;
  const o = OFFERS[ad.reward];
  const none = ad.phase === 'none';
  return (
    <Announce
      kind="an-ad"
      art={
        <>
          <Pic id={o.pic.id} of={o.pic.of} />
          {o.badge && <b>{o.badge}</b>}
        </>
      }
      title={o.title}
      sub={none ? 'Google n’a aucune publicité à montrer pour le moment. Réessayez dans quelques minutes ; un bloqueur de publicités peut aussi l’empêcher.' : o.text}
      action={none ? 'Retour à la ferme' : ad.phase === 'ready' ? 'Regarder la publicité' : 'Recherche d’une publicité…'}
      waiting={ad.phase === 'wait'}
      onClose={() => (none ? game.closeAd() : game.playAd())}
      later={none ? undefined : { label: 'Non merci', onClick: () => game.closeAd() }}
    />
  );
}
