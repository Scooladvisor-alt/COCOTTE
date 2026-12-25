// Le blason de la ferme (config/crests.ts), en image 3D : dans le tableau de bord, sur l'épingle vue du ciel,
// et la rangée de grandes cartes où le joueur choisit le sien.
import { CRESTS, crestOf } from '../config/crests';
import { crestThumb } from '../render/crests';
import { Icon } from './common';
import { Pic } from './Page';

/** Le blason (taille au choix). */
export function FarmLogo({ id, size = 38 }: { id?: string; size?: number }) {
  const c = crestOf(id);
  return (
    <div key={c.id} class="logo" style={{ width: `${size}px`, height: `${size}px` }} title={c.name}>
      <Pic id={`crest:${c.id}`} of={() => crestThumb(c.id)} />
    </div>
  );
}

/** Le choix du blason : une grande carte par blason, son nom dessous. */
export function CrestPicker({ value, onPick }: { value?: string; onPick: (id: string) => void }) {
  const cur = crestOf(value).id;
  return (
    <div class="crest-pick" role="radiogroup" aria-label="Blason de la ferme">
      {CRESTS.map((c) => (
        <button key={c.id} type="button" role="radio" aria-label={c.name} aria-checked={c.id === cur} class={c.id === cur ? 'on' : ''} onClick={() => onPick(c.id)}>
          <span class="crest-pic">
            <Pic id={`crest:${c.id}`} of={() => crestThumb(c.id)} />
          </span>
          <b>{c.name}</b>
          {c.id === cur && (
            <i class="crest-ok">
              <Icon name="check" size={15} />
            </i>
          )}
        </button>
      ))}
    </div>
  );
}
