import { useState } from 'preact/hooks';
import type { Game } from '../game';
import { GameCtx, useGame } from './common';
import { Dock, VisitDock } from './Dock';
import { LeftPanel, TopRight } from './Hud';
import { Inspector } from './Inspector';
import { FarmPin } from './FarmPin';
import { GreetingsCard, Notices } from './Notices';
import { AdPrompt } from './AdPrompt';
import { LevelUpModal, NightFall, OfflineModal, PlacementBar, TitleScreen, Tutorial } from './Overlays';
import { PanelHost } from './Panels';
import { ShowResultModal } from './Show';
import { CloudVeil, VisitBar, VisitStats } from './Online';

function Hud() {
  const game = useGame();
  if (!game.started) return <TitleScreen />;
  // visite d'une autre ferme : on regarde, on zoome, on se déplace, rien d'autre
  if (game.visiting)
    return (
      <>
        <FarmPin />
        <VisitBar />
        <VisitStats />
        <VisitDock />
        <PanelHost />
        <Notices />
      </>
    );
  return (
    <>
      <FarmPin />
      <LeftPanel />
      <TopRight />
      <Dock />
      <Inspector />
      <PlacementBar />
      <Tutorial />
      <PanelHost />
      <GreetingsCard />
      <Notices />
      <AdPrompt />
      <LevelUpModal />
      <OfflineModal />
      <NightFall />
      <ShowResultModal />
    </>
  );
}

/** Téléphone tenu en hauteur : le jeu se joue à l'horizontale (on peut passer outre). */
function RotateHint() {
  const [skip, setSkip] = useState(false);
  if (skip) return null;
  return (
    <div class="rotate-hint" onClick={() => setSkip(true)}>
      <div class="rh-box">
        <div class="rh-phone" />
        <b>Tournez votre téléphone</b>
        <span>Cocotte se joue à l’horizontale, comme une application. Touchez l’écran pour continuer quand même.</span>
      </div>
    </div>
  );
}

export function App({ game }: { game: Game }) {
  return (
    <GameCtx.Provider value={game}>
      <div class="hud">
        <Hud />
      </div>
      <CloudVeil />
      <RotateHint />
    </GameCtx.Provider>
  );
}
