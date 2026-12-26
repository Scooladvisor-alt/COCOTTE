// L'épingle de la ferme : dès qu'on prend de la hauteur, elle dit où est la ferme, jusque dans l'espace.
// Un clic, et la vue redescend jusqu'à elle. Le moteur de rendu la déplace à chaque image.
import { useEffect, useRef } from 'preact/hooks';
import { useGame } from './common';
import { FarmLogo } from './FarmLogo';

export function FarmPin() {
  const game = useGame();
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    game.renderer.pin = el.current;
    return () => {
      game.renderer.pin = null;
    };
  }, []);
  const name = game.visiting?.name ?? game.state.farmName;
  return (
    <div ref={el} class="farm-pin">
      <button title="Revenir à la ferme" onClick={() => game.goHome()}>
        <FarmLogo id={game.state.logo} size={38} />
        <span>
          <b>{name}</b>
          {game.state.place && <small>{game.state.place.name}</small>}
        </span>
      </button>
    </div>
  );
}
