// La fiche de ce qu'on vient de cliquer (une poule, un bâtiment, un salarié, une parcelle…) : une feuille
// blanche sous le même ciel que le tableau de bord et les pages, l'élément lui-même debout sur la colline.
// Ici, ce que toutes les fiches ont en commun ; ce que chacune raconte est dans Inspector.tsx.
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Bar, Btn, Icon, useGame } from './common';
import { Glyph, type GlyphName } from './Glyph';
import { Land, Pic, skyOf } from './Page';
import './sheet.css';

export interface Art {
  id: string;
  of: () => string;
}

interface SheetProps {
  title: string;
  sub?: ComponentChildren;
  /** La photo 3D qui se dresse sur la colline ; `small` : un poussin, une plante basse ; `tall` : quelqu'un debout. */
  art: Art;
  small?: boolean;
  tall?: boolean;
  /** Une volaille morte : son portrait pâlit. */
  gone?: boolean;
  /** Niveau actuel et niveau le plus haut : le même chemin que celui de la ferme. */
  level?: [now: number, max: number];
  /** Les pastilles posées dans le pré. */
  tags?: ComponentChildren;
  /** Le nom se change d'un clic. */
  rename?: (name: string) => void;
  /** Les gestes toujours à portée, tout en bas. */
  foot?: ComponentChildren;
  children: ComponentChildren;
}

export function Sheet({ title, sub, art, small, tall, gone, level, tags, rename, foot, children }: SheetProps) {
  const game = useGame();
  const [now, max] = level ?? [1, 1];
  return (
    <>
      <header class={`fp-head in-head ${skyOf(game.state)}`}>
        <Land />
        <div class={`in-art ${small ? 'small' : tall ? 'tall' : ''} ${gone ? 'gone' : ''}`} aria-hidden="true">
          <Pic id={art.id} of={art.of} />
        </div>
        <div class="in-title">
          {rename ? <Name name={title} set={rename} /> : <h2>{title}</h2>}
          {sub && <p>{sub}</p>}
        </div>
        <button class="pg-close in-close" aria-label="Fermer" title="Fermer (Échap)" onClick={() => game.select(null)}>
          <Icon name="close" size={17} />
        </button>
        <div class="in-land">
          {max > 1 && now < max && (
            <div class="in-way" title={`Niveau ${now} sur ${max}`}>
              <span class="fp-lvl" key={now}>
                {now}
              </span>
              <div class="fp-path" style={{ '--xp': ((now - 1) / (max - 1)).toFixed(3) }}>
                <i />
              </div>
              <span class="fp-lvl next">{max}</span>
            </div>
          )}
          {max > 1 && now >= max && (
            <div class="in-top">
              <span class="fp-lvl">{now}</span>
              Niveau maximum
            </div>
          )}
          {tags && <div class="in-tags">{tags}</div>}
        </div>
      </header>
      <div class="in-body">{children}</div>
      {foot && <footer class="in-foot">{foot}</footer>}
    </>
  );
}

/** Le nom d'une volaille : un crayon pour le changer. (Le temps de la saisie, la case garde ce qu'on tape.) */
function Name({ name, set }: { name: string; set: (name: string) => void }) {
  const [typed, setTyped] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const editing = typed !== null;
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);
  if (!editing)
    return (
      <h2>
        {name}
        <button class="in-pen" aria-label={`Renommer ${name}`} title="Changer son nom" onClick={() => setTyped(name)}>
          <Icon name="pen" size={15} />
        </button>
      </h2>
    );
  return (
    <input
      ref={input}
      class="in-name"
      type="text"
      value={typed}
      maxLength={18}
      aria-label="Son nom"
      onInput={(e) => setTyped((e.target as HTMLInputElement).value)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setTyped(null);
        else if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
      }}
      onBlur={() => {
        if (typed.trim()) set(typed);
        setTyped(null);
      }}
    />
  );
}

/** Une pastille posée dans le pré : la couleur dit si tout va bien. */
export const Tag = ({ tone = '', title, children }: { tone?: string; title?: string; children: ComponentChildren }) => (
  <span class={`in-tag ${tone}`} title={title}>
    {children}
  </span>
);

/** Ce qu'il est en train de faire, et le bouton pour le suivre du regard. */
export function Now({ children }: { children: ComponentChildren }) {
  const game = useGame();
  return (
    <div class="in-now">
      <span>{children}</span>
      <button
        class={game.follow ? 'on' : ''}
        aria-pressed={game.follow}
        title="La caméra suit la sélection"
        onClick={() => {
          game.follow = !game.follow;
          game.changed();
        }}
      >
        <Icon name="follow" size={15} /> {game.follow ? 'Suivi' : 'Suivre'}
      </button>
    </div>
  );
}

/** Les petites jauges, deux par ligne. */
export const Vitals = ({ children }: { children: ComponentChildren }) => <div class="in-vitals">{children}</div>;
export function Vital({ glyph, label, value, tone = 'auto', title }: { glyph: GlyphName; label: string; value: number; tone?: 'auto' | 'blue'; title?: string }) {
  return (
    <div class="in-vital" title={title}>
      <Glyph name={glyph} />
      <span>{label}</span>
      <b>{Math.round(value)} %</b>
      <Bar value={value} tone={tone} />
    </div>
  );
}

/** Une grande jauge : l'image, ce que c'est, combien il y en a sur combien. */
export function Stock({ pic, label, value, of, unit, ratio, tone = 'blue', tint = '', sub }: { pic: Art; label: string; value: ComponentChildren; of?: ComponentChildren; unit?: string; ratio: number; tone?: 'auto' | 'blue' | 'bad' | 'warn'; tint?: string; sub?: ComponentChildren }) {
  return (
    <div class="in-stock">
      <span class={`in-pic ${tint}`}>
        <Pic id={pic.id} of={pic.of} />
      </span>
      <span class="in-lab">{label}</span>
      <b>
        {value}
        {(of !== undefined || unit) && (
          <small>
            {of !== undefined && ` / ${of}`}
            {unit && ` ${unit}`}
          </small>
        )}
      </b>
      <Bar value={ratio} max={1} tone={tone} />
      {sub && <small class="in-under">{sub}</small>}
    </div>
  );
}

/** Une partie de la fiche, sous son titre. */
export const Part = ({ title, aside, children }: { title?: string; aside?: ComponentChildren; children: ComponentChildren }) => (
  <section class="in-part">
    {title && (
      <h3>
        {title}
        {aside && <small>{aside}</small>}
      </h3>
    )}
    {children}
  </section>
);

/** Des chiffres, deux par ligne. */
export const Facts = ({ children }: { children: ComponentChildren }) => <div class="in-facts">{children}</div>;
export const Fact = ({ label, value, sub, title }: { label: string; value: ComponentChildren; sub?: ComponentChildren; title?: string }) => (
  <div title={title}>
    <span>{label}</span>
    <b>{value}</b>
    {sub && <small>{sub}</small>}
  </div>
);

/** Une ligne : ce que c'est à gauche, sa valeur à droite. */
export const Line = ({ label, tone = '', children }: { label: ComponentChildren; tone?: string; children: ComponentChildren }) => (
  <div class={`in-line ${tone}`}>
    <span>{label}</span>
    <b>{children}</b>
  </div>
);
export const Lines = ({ children }: { children: ComponentChildren }) => <div class="in-lines">{children}</div>;

/** Ce que ça apporte, point par point. */
export const Points = ({ children }: { children: ComponentChildren }) => <ul class="in-points">{children}</ul>;

/** Une remarque ; en couleur quand il faut s'en occuper. */
export const Note = ({ tone = '', children }: { tone?: '' | 'warn' | 'good' | 'gold'; children: ComponentChildren }) => <p class={`in-note ${tone}`}>{children}</p>;

/** Les gestes possibles : ils se partagent la largeur. */
export const Acts = ({ children }: { children: ComponentChildren }) => <div class="in-acts">{children}</div>;

/** Un geste et son prix, l'un sous l'autre. */
export const Priced = ({ what, price }: { what: string; price: string }) => (
  <span class="in-two">
    {what}
    <b>{price}</b>
  </span>
);

/** Quelque chose à ajouter : son nom, ce que ça fait, et le bouton pour l'acheter. */
export const Offer = ({ title, text, tone = '', children }: { title: string; text: string; tone?: string; children: ComponentChildren }) => (
  <div class={`in-offer ${tone}`}>
    <b>{title}</b>
    {children}
    <small>{text}</small>
  </div>
);

/** Un réglage, avec son interrupteur. */
export const Switch = ({ on, set, title, text }: { on: boolean; set: (on: boolean) => void; title: string; text: string }) => (
  <label class="toggle restock">
    <input type="checkbox" checked={on} onChange={(e) => set((e.target as HTMLInputElement).checked)} />
    <span>
      <b>{title}</b>
      <small>{text}</small>
    </span>
  </label>
);

/** Un geste sans retour : la fiche demande confirmation à la place des boutons du bas. */
export const Ask = ({ text, yes, onYes, onNo }: { text: string; yes: string; onYes: () => void; onNo: () => void }) => (
  <div class="in-ask">
    <p>{text}</p>
    <Btn kind="danger" onClick={onYes}>
      {yes}
    </Btn>
    <Btn kind="ghost" onClick={onNo}>
      Annuler
    </Btn>
  </div>
);

/** Une chose qui change avec l'amélioration : d'où l'on part, où l'on arrive. */
export interface Change {
  what: string;
  from?: string;
  to: string;
}

/** Le niveau suivant : à quoi il ressemble, ce qui change, et le gros bouton. */
export function Upgrade({ level, name, art, changes, perks = [], label, disabled, title, missing, onClick }: { level: number; name: string; art: Art; changes: Change[]; perks?: string[]; label: string; disabled: boolean; title?: string; missing?: string; onClick: () => void }) {
  return (
    <section class="in-up">
      <header>
        <div>
          <small>Niveau {level}</small>
          <h3>{name}</h3>
        </div>
        <Pic id={art.id} of={art.of} />
      </header>
      <dl>
        {changes.map((c) => (
          <div key={c.what}>
            <dt>{c.what}</dt>
            <dd>
              {c.from !== undefined && (
                <>
                  <span>{c.from}</span>
                  <Icon name="arrow" size={13} />
                </>
              )}
              <b>{c.to}</b>
            </dd>
          </div>
        ))}
      </dl>
      {perks.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <Btn kind="primary" block disabled={disabled} title={title} onClick={onClick}>
        {label}
      </Btn>
      {missing && <small class="in-miss">{missing}</small>}
    </section>
  );
}
