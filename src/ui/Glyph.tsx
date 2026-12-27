// Les petits dessins en couleur devant une jauge : le cœur du bien-être, l'herbe, la goutte d'eau…
import type { ComponentChildren } from 'preact';

export type GlyphName = 'heart' | 'grass' | 'health' | 'grain' | 'drop' | 'worm' | 'egg' | 'sprout' | 'clean' | 'battery' | 'cosy';

const ART: Record<GlyphName, ComponentChildren> = {
  heart: (
    <>
      <path d="M12 20.6C5.4 16 2.6 12.6 2.6 8.9A4.9 4.9 0 0 1 12 6.8a4.9 4.9 0 0 1 9.4 2.1c0 3.7-2.8 7.1-9.4 11.7Z" fill="#f2566c" />
      <path d="M6 8.8A2.7 2.7 0 0 1 8.5 6.4" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" opacity=".8" />
    </>
  ),
  grass: (
    <>
      <path d="M11 21C10.6 14 8.6 9.6 4.4 6.4 5.6 11 6 16 7.4 21Z" fill="#4c9a35" />
      <path d="M13 21c.2-7 2.4-11.6 6.8-14.4C18.4 11 18 16 16.6 21Z" fill="#4c9a35" />
      <path d="M9.4 21C9 13.6 10 7.6 12.4 2.8c2 5 2.6 11 2.2 18.2Z" fill="#74c24a" />
    </>
  ),
  health: (
    <>
      <rect x="2.8" y="2.8" width="18.4" height="18.4" rx="5.6" fill="#3bab63" />
      <path d="M12 7.4v9.2M7.4 12h9.2" stroke="#fff" stroke-width="3" stroke-linecap="round" />
    </>
  ),
  grain: (
    <>
      <path d="M12 21.4V8" stroke="#b9801d" stroke-width="1.8" stroke-linecap="round" />
      <path d="M12 9.4C9.6 7.6 9.6 4.4 12 1.8c2.4 2.6 2.4 5.8 0 7.6Z" fill="#f0b93f" />
      <path d="M11.4 13.4C8 13.4 6 11.2 5.8 7.6c3.6.2 5.6 2.2 5.6 5.8ZM12.6 13.4c3.4 0 5.4-2.2 5.6-5.8-3.6.2-5.6 2.2-5.6 5.8Z" fill="#e5a22c" />
      <path d="M11.4 18.6c-3.4 0-5.4-2.2-5.6-5.8 3.6.2 5.6 2.2 5.6 5.8ZM12.6 18.6c3.4 0 5.4-2.2 5.6-5.8-3.6.2-5.6 2.2-5.6 5.8Z" fill="#d08f1e" />
    </>
  ),
  drop: (
    <>
      <path d="M12 2.2c3.6 4.4 6.9 8 6.9 12.2a6.9 6.9 0 0 1-13.8 0C5.1 10.2 8.4 6.6 12 2.2Z" fill="#3f9ee6" />
      <path d="M8.3 14.6a3.7 3.7 0 0 0 2.6 3.5" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" opacity=".8" />
    </>
  ),
  worm: (
    <>
      <path d="M3.6 17.4C5 9.8 8.8 9 10.6 13.2s4.8 4.6 6.2-.4c.7-2.6 1.5-4.2 3.2-5.2" fill="none" stroke="#e2806f" stroke-width="4.6" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M6.9 10.2l2.2 2.7M12.7 14l-1.2 3.2" stroke="#c2604f" stroke-width="1.3" stroke-linecap="round" />
    </>
  ),
  egg: (
    <>
      <path d="M12 2.4c3.9 0 7 5.8 7 11a7 7 0 0 1-14 0c0-5.2 3.1-11 7-11Z" fill="#dda26c" />
      <path d="M8 13.2c0-2.7 1.1-5.3 2.6-6.7" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" opacity=".7" />
    </>
  ),
  sprout: (
    <>
      <path d="M12 21.2v-9" stroke="#4c9a35" stroke-width="2.4" stroke-linecap="round" />
      <path d="M12 12.6C5.8 12.8 2.8 9.6 2.8 4.4c5.8 0 9.2 2.6 9.2 8.2Z" fill="#74c24a" />
      <path d="M12 15c0-5 3-7.6 9.2-7.6 0 5-3 7.8-9.2 7.6Z" fill="#4c9a35" />
    </>
  ),
  clean: (
    <>
      <path d="M10 3.2c.9 4.7 2.6 6.4 7.3 7.3-4.7.9-6.4 2.6-7.3 7.3-.9-4.7-2.6-6.4-7.3-7.3 4.7-.9 6.4-2.6 7.3-7.3Z" fill="#48a7e3" />
      <path d="M18 14c.4 2.3 1.3 3.2 3.6 3.6-2.3.4-3.2 1.3-3.6 3.6-.4-2.3-1.3-3.2-3.6-3.6 2.3-.4 3.2-1.3 3.6-3.6Z" fill="#8fcdf2" />
    </>
  ),
  battery: (
    <>
      <rect x="2" y="6.2" width="17.6" height="11.6" rx="3.6" fill="#3bab63" />
      <path d="M21.8 10.2v3.6" stroke="#3bab63" stroke-width="2.2" stroke-linecap="round" />
      <path d="M11.8 7.8l-3.2 4.6h3.8l-1.8 3.8" fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
    </>
  ),
  cosy: (
    <>
      <path d="M2.6 12.2 12 3.8l9.4 8.4-1.8 1.8v5.2a1.8 1.8 0 0 1-1.8 1.8H6.2a1.8 1.8 0 0 1-1.8-1.8V14Z" fill="#c98a55" />
      <path d="M12 18.4c-2.7-1.7-3.9-3-3.9-4.6a2 2 0 0 1 3.9-.7 2 2 0 0 1 3.9.7c0 1.6-1.2 2.9-3.9 4.6Z" fill="#fff" />
    </>
  ),
};

export const Glyph = ({ name }: { name: GlyphName }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    {ART[name]}
  </svg>
);
