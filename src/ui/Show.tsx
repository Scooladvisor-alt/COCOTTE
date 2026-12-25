// Concours agricole et qualités héréditaires : étoiles des volailles, page du concours (catégorie,
// prochaine date, candidates, palmarès) et fenêtre du podium après chaque concours.
import { BREEDS } from '../config/breeds';
import { GENE_INFO, GENE_KEYS, genesOf } from '../sim/genetics';
import { SHOW_HOUR, SHOW_TIERS, enterShow, showCandidates, showCountdown, trophyCount } from '../sim/show';
import { cupThumb } from '../render/pageThumbs';
import type { BreedId, Hen } from '../sim/types';
import { Btn, Icon, useGame } from './common';
import { Announce } from './Notices';
import { BirdPic, Pic, euros } from './Page';

/** Les trois qualités d'une volaille, en étoiles. */
export function GeneStars({ h, compact = false }: { h: Pick<Hen, 'genes'>; compact?: boolean }) {
  const g = genesOf(h);
  return (
    <div class={`genes ${compact ? 'compact' : ''}`}>
      {GENE_KEYS.map((k) => (
        <div key={k} class={`gene g${g[k]}`} title={`${GENE_INFO[k].label} : ${g[k]}/5 — ${GENE_INFO[k].help}`}>
          <span>{compact ? GENE_INFO[k].short : GENE_INFO[k].label}</span>
          <b>
            {'★'.repeat(g[k])}
            <i>{'★'.repeat(5 - g[k])}</i>
          </b>
        </div>
      ))}
    </div>
  );
}

const STAR = 'M8 .9l2.2 4.5 4.9.7-3.55 3.45.85 4.9L8 12.15 3.6 14.45l.85-4.9L.9 6.1l4.9-.7z';
/**
 * Étoiles d'une race à l'achat, sur cinq : les dorées sont sûres, les pâles possibles (chaque animal est
 * tiré au hasard), les creuses ne viennent que de l'élevage.
 */
export function BreedStars({ breed }: { breed: BreedId }) {
  const R = BREEDS[breed].genes;
  return (
    <div class="sh-stars">
      {GENE_KEYS.map((k) => {
        const [lo, hi] = R[k];
        const label = GENE_INFO[k].label;
        return (
          <div key={k} role="img" aria-label={`${label} : ${lo === hi ? lo : `${lo} à ${hi}`} étoile${hi > 1 ? 's' : ''} sur 5`} title={`${label} : ${lo === hi ? lo : `${lo} à ${hi}`} étoile${hi > 1 ? 's' : ''} à l’achat, jusqu’à 5 par l’élevage`}>
            <span>{label}</span>
            <svg viewBox="0 0 88 16" aria-hidden="true">
              {[0, 1, 2, 3, 4].map((i) => (
                <path key={i} d={STAR} transform={`translate(${i * 18} 0)`} class={i < lo ? 'sure' : i < hi ? 'maybe' : ''} />
              ))}
            </svg>
          </div>
        );
      })}
    </div>
  );
}

const placeLabel = (p: number) => (p === 1 ? '1re' : `${p}e`);
/** Médaille dessinée (or, argent, bronze) ; au-delà du podium, un simple rang. */
export const medal = (p: number) => <span class={`medal m${Math.min(p, 4)}`}>{p}</span>;

/** Ligne du panneau de gauche : prochain concours (un clic ouvre la page du concours). */
export function ShowLine() {
  const game = useGame();
  const s = game.state;
  if (!s.hens.some((h) => !h.young)) return null;
  const c = showCountdown(s);
  const tier = SHOW_TIERS[s.show.tier];
  const when = c.hoursLeft < 1 ? 'en cours' : c.hoursLeft < 24 ? `dans ${Math.ceil(c.hoursLeft)} h` : `dans ${c.daysLeft} j`;
  const entry = s.hens.find((h) => h.id === s.show.entryId);
  return (
    <button class={`show-line ${c.hoursLeft < 24 ? 'soon' : ''}`} onClick={() => game.openPanel('missions', 'show')} title="Ouvrir la page du concours">
      <span class="sl-ic">
        <Icon name="trophy" size={17} />
      </span>
      <span class="sl-txt">
        <b>{tier.name}</b>
        <small>
          {when} · {entry ? `${entry.name} inscrite` : 'personne d’inscrit'}
        </small>
      </span>
    </button>
  );
}

/** Page du concours (onglet du panneau Missions). */
export function ShowPanel() {
  const game = useGame();
  const s = game.state;
  const tier = SHOW_TIERS[s.show.tier];
  const c = showCountdown(s);
  const cands = showCandidates(s).slice(0, 8);
  const entry = s.hens.find((h) => h.id === s.show.entryId);
  const trophies = [...s.show.trophies].reverse();
  return (
    <div class="show-page">
      <section class="show-hero">
        <div class="sh-cup">
          <Pic id="cup" of={cupThumb} />
        </div>
        <div class="sh-main">
          <b>{tier.name}</b>
          <span>
            Jour {c.day} à {SHOW_HOUR} h · {c.hoursLeft < 24 ? `dans ${Math.max(0, Math.ceil(c.hoursLeft))} h` : `dans ${c.daysLeft} jours`}
          </span>
          <ul class="sh-prizes" aria-label="Prix">
            {[1, 0.4, 0.2].map((k, i) => (
              <li key={k}>
                {medal(i + 1)} {euros(tier.prize * k)}
              </li>
            ))}
          </ul>
          <small>Rivaux autour de {tier.rival} points</small>
        </div>
        <div class="sh-ladder" title="Gagnez pour monter de catégorie">
          {SHOW_TIERS.map((t, i) => (
            <span key={t.name} class={i < s.show.tier ? 'done' : i === s.show.tier ? 'cur' : ''}>
              {t.short}
            </span>
          ))}
        </div>
      </section>
      <p class="lead">
        Le dernier jour de chaque saison, une volaille de la ferme affronte trois éleveurs du coin. La <b>beauté</b> compte double, puis la ponte, la robustesse, la santé et la forme du jour. Gagnez pour monter de catégorie : les rivaux deviennent plus forts, il faudra sélectionner votre lignée.
      </p>
      <div class="sect-head">
        <div>
          <h3>Votre candidate</h3>
          <p>{entry ? `${entry.name} est inscrite.` : 'Personne d’inscrit : la plus belle sera présentée d’office.'}</p>
        </div>
      </div>
      {cands.length === 0 ? (
        <p class="hint warn">Aucune volaille adulte en bonne santé ne peut concourir pour l’instant.</p>
      ) : (
        <div class="cand-list">
          {cands.map(({ hen, score }, i) => {
            const on = hen.id === s.show.entryId;
            const chance = score - tier.rival;
            return (
              <div key={hen.id} class={`cand ${on ? 'on' : ''}`}>
                <span class="cand-photo">
                  <BirdPic h={hen} />
                </span>
                <div class="cand-main">
                  <b>
                    {hen.name} <small>· {BREEDS[hen.breed].name}</small>
                  </b>
                  <GeneStars h={hen} compact />
                </div>
                <div class={`cand-score ${chance >= 6 ? 'good' : chance >= -4 ? 'mid' : 'low'}`} title="Note estimée (le jour J, un peu de chance s’en mêle)">
                  <b>{score}</b>
                  <small>{chance >= 6 ? 'favorite' : chance >= -4 ? 'à sa chance' : 'outsider'}</small>
                </div>
                {on ? (
                  <span class="cand-on">
                    <Icon name="check" size={16} /> Inscrite
                  </span>
                ) : (
                  <Btn small kind={i === 0 && !entry ? 'primary' : 'soft'} onClick={() => game.act(() => enterShow(s, hen.id), 'buy')}>
                    Inscrire
                  </Btn>
                )}
              </div>
            );
          })}
        </div>
      )}
      <div class="sect-head">
        <div>
          <h3>Palmarès</h3>
          <p>
            {trophyCount(s, 1)} or · {trophyCount(s, 2)} argent · {trophyCount(s, 3)} bronze
          </p>
        </div>
      </div>
      {trophies.length === 0 ? (
        <p class="hint">Pas encore de trophée : le premier concours a lieu le jour 7.</p>
      ) : (
        <div class="trophies">
          {trophies.slice(0, 24).map((t, i) => (
            <div key={i} class={`trophy p${t.place}`} title={`${SHOW_TIERS[t.tier].name}, jour ${t.day}`}>
              <span>{medal(t.place)}</span>
              <b>{t.hen}</b>
              <small>
                {SHOW_TIERS[t.tier].short} · j{t.day}
              </small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Fenêtre du podium, juste après le concours. */
export function ShowResultModal() {
  const game = useGame();
  const r = game.showResult;
  if (!r) return null;
  const tier = SHOW_TIERS[r.tier];
  const hen = game.state.hens.find((h) => h.id === r.henId) ?? { breed: r.breed };
  return (
    <Announce
      kind="an-show"
      rays={r.place <= 3}
      art={
        <>
          <BirdPic h={hen} />
          {r.place <= 3 && <Pic id="cup" of={cupThumb} />}
        </>
      }
      title={`${r.henName} : ${placeLabel(r.place)} place`}
      sub={`${tier.name}${r.auto ? ' (présentée d’office)' : ''}`}
      action="Continuer"
      onClose={() => {
        game.showResult = null;
        game.changed();
      }}
    >
      {r.prize > 0 && <p class="an-prize">+{euros(r.prize)} de prix</p>}
      <ol class="an-rank">
        {r.ranking.map((x, i) => (
          <li key={i} class={x.mine ? 'mine' : ''}>
            {medal(i + 1)}
            <BirdPic h={x.mine ? hen : { breed: x.breed }} />
            <span>
              <b>{x.name}</b>
              <small>
                {x.farm}, {BREEDS[x.breed].name}
              </small>
            </span>
            <em>{x.score} pts</em>
          </li>
        ))}
      </ol>
      <p class="an-next">
        {r.promoted
          ? `Vous montez de catégorie : prochain rendez-vous au ${SHOW_TIERS[r.tier + 1].name} !`
          : r.place > 1
            ? 'Astuce : la beauté compte double. Faites naître des poussins de vos plus belles volailles pour gagner des étoiles.'
            : 'Vous êtes au sommet : défendez votre titre à chaque saison !'}
      </p>
    </Announce>
  );
}
