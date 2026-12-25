// Le menu de droite : une image du jeu par page, comme sur les onglets et le tableau de bord, puis les
// outils de vue (zoom, retour à la ferme). Le visiteur d'une autre ferme n'y trouve que le classement.
import { UNLOCKS } from '../config/balance';
import { cupThumb, duoThumb, pennantThumb, piggyThumb, salesThumb, shopfrontThumb } from '../render/pageThumbs';
import { farmLevel } from '../sim/economy';
import { Icon, useGame } from './common';
import { BirdPic, Pic, mainBreed } from './Page';

type Section = 'shop' | 'market' | 'hens' | 'team' | 'finance' | 'missions' | 'ranking';

const PICS: Record<Exclude<Section, 'hens'>, () => string> = {
  shop: shopfrontThumb,
  market: salesThumb,
  team: duoThumb,
  finance: piggyThumb,
  missions: pennantThumb,
  ranking: cupThumb,
};

function Entry({ id, label, badge, tut }: { id: Section; label: string; badge?: number; tut?: string }) {
  const game = useGame();
  const on = game.panel === id;
  return (
    <button class={`dk-item dk-${id} ${on ? 'on' : ''}`} data-tut={tut} title={label} aria-current={on ? 'page' : undefined} onClick={() => game.openPanel(id)}>
      <span class="dk-pic">{id === 'hens' ? <BirdPic h={{ breed: mainBreed(game.state) }} /> : <Pic id={`dock:${id}`} of={PICS[id]} />}</span>
      <span class="dk-lab">{label}</span>
      {!!badge && <i class="badge">{badge}</i>}
    </button>
  );
}

/** Un appui sur un bouton de zoom (en altitude, chaque appui compte davantage). */
const STEP = Math.log(1.32);

/** Zoom, de la ferme jusqu'à l'espace, et retour à la ferme : de simples gestes sur la vue, plus discrets que les pages. */
function ViewTools() {
  const game = useGame();
  const R = game.renderer;
  return (
    <div class="dk-tools">
      <button class="dk-zoom" title="Zoom avant" aria-label="Zoom avant" onClick={() => R.zoomBy(STEP)}>
        <Icon name="zoomin" size={17} />
      </button>
      <button class="dk-zoom" title="Zoom arrière" aria-label="Zoom arrière" onClick={() => R.zoomBy(-STEP)}>
        <Icon name="zoomout" size={17} />
      </button>
      <button title="Recentrer sur la ferme" aria-label="Recentrer sur la ferme" onClick={() => game.goHome()}>
        <Icon name="home" size={17} />
      </button>
    </div>
  );
}

export function Dock() {
  const s = useGame().state;
  const orders = s.orders.filter((o) => o.status === 'offer').length + s.contracts.filter((c) => c.status === 'offer').length + s.birdOrders.filter((o) => o.status === 'offer').length;
  const watch = s.hens.filter((h) => h.sick || h.health < 40 || h.satiety < 30 || h.hydration < 30).length;
  return (
    <nav class="dock card" aria-label="Pages de la ferme">
      <Entry id="shop" label="Boutique" tut="shop" />
      <Entry id="market" label="Vente" badge={farmLevel(s) >= UNLOCKS.orders ? orders : 0} tut="market" />
      <Entry id="hens" label="Poules" badge={watch} />
      <Entry id="team" label="Équipe" />
      <Entry id="finance" label="Banque" />
      <Entry id="missions" label="Missions" />
      <Entry id="ranking" label="Classement" />
      <ViewTools />
    </nav>
  );
}

/** Le menu réduit du visiteur. */
export const VisitDock = () => (
  <nav class="dock card visit-dock" aria-label="Pages">
    <Entry id="ranking" label="Classement" />
    <ViewTools />
  </nav>
);
