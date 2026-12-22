// Animations de l'accueil (GSAP + ScrollTrigger). La page est complète et lisible sans elles : ce module
// est chargé après coup par main.ts, et rien ne bouge si le visiteur a demandé moins d'animations.
// Le fil : une journée à la ferme. L'œuf du titre se balance au lever du soleil, éclot en ferme quand
// on fait défiler, la journée passe moment par moment, et la page finit sous les étoiles.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => Array.from(root.querySelectorAll<T>(sel));

/** Forme de l'œuf (position et rayons en pixels, dans le repère du grand visuel), sans ses animations. */
function eggShape(hero: HTMLElement, egg: HTMLElement) {
  const box = egg.offsetParent as HTMLElement | null;
  const l = egg.offsetLeft + (box && box !== hero ? box.offsetLeft : 0);
  const t = egg.offsetTop + (box && box !== hero ? box.offsetTop : 0);
  const w = egg.offsetWidth;
  const h = egg.offsetHeight;
  const r = hero.offsetWidth - l - w;
  const b = hero.offsetHeight - t - h;
  const rx = w / 2;
  const top = h * 0.6;
  const bot = h * 0.4;
  return { clip: `inset(${t}px ${r}px ${b}px ${l}px round ${rx}px ${rx}px ${rx}px ${rx}px / ${top}px ${top}px ${bot}px ${bot}px)` };
}
const FULL = 'inset(0px 0px 0px 0px round 0px 0px 0px 0px / 0px 0px 0px 0px)';

/** Lance les animations ; renvoie de quoi tout arrêter (au lancement du jeu). */
export function startLanding(): () => void {
  const root = document.documentElement;
  const site = $('.site');
  if (!site) return () => undefined;
  const mm = gsap.matchMedia();

  mm.add('(prefers-reduced-motion: no-preference)', () => {
    root.classList.add('anim-on');
    const hero = $('.hero')!;
    const egg = $('.egg')!;
    const reveal = $('.reveal')!;
    const revealImg = $('img', reveal)!;
    const heroIn = $('.hero-in')!;
    let shape = eggShape(hero, egg);

    // --- l'aube : le soleil se lève, les lettres tombent, l'œuf apparaît ---------------------------
    gsap.set(egg, { transformOrigin: '50% 62%' });
    const intro = gsap.timeline({ defaults: { ease: 'power3.out' } });
    intro
      .fromTo('.sunrise', { yPercent: 18, scale: 0.7, opacity: 0 }, { yPercent: 0, scale: 1, opacity: 1, duration: 1.6, ease: 'power2.out' }, 0)
      .fromTo(egg, { scale: 0.2, opacity: 0 }, { scale: 1, opacity: 1, duration: 1.1, ease: 'elastic.out(1, 0.6)' }, 0.15)
      .fromTo(
        '.hero-title .ch',
        { yPercent: -130, opacity: 0, rotation: () => gsap.utils.random(-28, 28) },
        { yPercent: 0, opacity: 1, rotation: 0, duration: 0.9, ease: 'back.out(2.4)', stagger: 0.055 },
        0.2,
      );

    // l'œuf est sur le point d'éclore : il tressaille de temps en temps
    const wobble = gsap.timeline({ repeat: -1, repeatDelay: 2.6, delay: 2 });
    wobble.to(egg, { keyframes: { rotation: [0, -4, 3.5, -2.5, 1.5, 0] }, duration: 0.7, ease: 'sine.inOut' });

    // --- l'éclosion : en défilant, l'œuf s'ouvre sur toute la ferme --------------------------------
    const hatch = gsap.timeline({
      scrollTrigger: {
        trigger: hero,
        start: 'top top',
        end: '+=120%',
        pin: true,
        scrub: 0.6,
        invalidateOnRefresh: true,
        onRefreshInit: () => {
          shape = eggShape(hero, egg);
        },
        onUpdate: (st) => {
          if (st.progress > 0.002) {
            if (!wobble.paused()) {
              wobble.pause();
              gsap.to(egg, { rotation: 0, duration: 0.2, overwrite: 'auto' });
            }
          } else if (wobble.paused()) wobble.resume();
        },
      },
    });
    hatch
      .fromTo(reveal, { clipPath: () => shape.clip }, { clipPath: FULL, ease: 'power2.inOut', duration: 1 }, 0)
      // dans l'œuf, le coq laisse place à toute la ferme
      .fromTo(reveal, { autoAlpha: 0 }, { autoAlpha: 1, ease: 'none', duration: 0.18 }, 0)
      .fromTo(revealImg, { scale: 1.2 }, { scale: 1, ease: 'none', duration: 1.25 }, 0)
      .to(heroIn, { y: -80, autoAlpha: 0, ease: 'power1.in', duration: 0.42 }, 0)
      .to('.sunrise', { yPercent: -30, opacity: 0, ease: 'none', duration: 0.6 }, 0)
      .fromTo('.reveal-cap', { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.25 }, 0.92)
      .to({}, { duration: 0.25 });

    // --- les repères : les œufs tombent dans le nid, les chiffres se comptent ----------------------
    const eggs = $$('.egg-row li');
    gsap.set(eggs, { y: -160, rotation: () => gsap.utils.random(-30, 30), opacity: 0 });
    ScrollTrigger.create({
      trigger: '.egg-row',
      start: 'top 78%',
      once: true,
      onEnter: () => {
        gsap.to(eggs, { y: 0, rotation: 0, opacity: 1, duration: 0.9, ease: 'back.out(1.9)', stagger: 0.12 });
        gsap.to(eggs, { keyframes: { rotation: [0, -6, 5, -3, 0] }, duration: 0.6, delay: 1.2, stagger: 0.12, ease: 'sine.inOut' });
        for (const b of $$('.egg-row b')) {
          const target = Number(b.dataset.count);
          const suffix = b.dataset.suffix ?? '';
          const n = { v: 0 };
          gsap.to(n, { v: target, duration: 1.4, delay: 0.25, ease: 'power2.out', onUpdate: () => (b.textContent = `${Math.round(n.v)}${suffix}`) });
        }
      },
    });

    // --- les premiers pas : le chemin se trace, chaque étape s'allume -----------------------------
    gsap.fromTo('.steps-line', { scaleY: 0 }, { scaleY: 1, ease: 'none', scrollTrigger: { trigger: '.steps-body', start: 'top 70%', end: 'bottom 60%', scrub: 0.5 } });
    for (const li of $$('.steps li')) {
      gsap.fromTo($('.num', li), { scale: 0.4, opacity: 0.3 }, { scale: 1, opacity: 1, duration: 0.55, ease: 'back.out(3)', scrollTrigger: { trigger: li, start: 'top 68%', toggleActions: 'play none none reverse' } });
    }

    // --- la ferme a un nom : on la voit s'inscrire -------------------------------------------------
    const typed = $('.nc-typed')!;
    const full = typed.textContent ?? '';
    const dots = $$('.nc-pin i');
    gsap.set(dots, { scale: 0 });
    gsap.set('.nc-ok', { scale: 0.6, opacity: 0 });
    typed.textContent = '';
    const caret = gsap.to('.nc-caret', { opacity: 1, duration: 0.45, repeat: -1, yoyo: true, ease: 'steps(1)', paused: true });
    ScrollTrigger.create({
      trigger: '.named-card',
      start: 'top 75%',
      once: true,
      onEnter: () => {
        caret.play();
        const n = { c: 0 };
        const tl = gsap.timeline();
        tl.to(n, { c: full.length, duration: 1.3, ease: 'none', onUpdate: () => (typed.textContent = full.slice(0, Math.round(n.c))) })
          .add(() => {
            caret.pause();
            gsap.set('.nc-caret', { opacity: 0 });
          })
          .to(dots, { scale: 1, duration: 0.35, ease: 'back.out(3)', stagger: 0.16 }, '+=0.15')
          .to('.nc-ok', { scale: 1, opacity: 1, duration: 0.5, ease: 'elastic.out(1, 0.5)' }, '+=0.15');
      },
    });
    gsap.fromTo('.named-card', { y: 70, rotation: -7 }, { y: -40, rotation: -2, ease: 'none', scrollTrigger: { trigger: '.named', start: 'top bottom', end: 'bottom top', scrub: true } });
    // le soleil se couche pendant qu'on lit
    gsap.fromTo('.sunset', { yPercent: -30 }, { yPercent: 10, ease: 'none', scrollTrigger: { trigger: '.named', start: 'top bottom', end: 'bottom top', scrub: true } });

    // --- la nuit : la lune monte, le dernier appel ------------------------------------------------
    gsap.fromTo('.moon', { yPercent: 160, opacity: 0 }, { yPercent: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: '.final', start: 'top 80%', end: 'center center', scrub: true } });
    gsap.fromTo(['.final h2', '.final p', '.final .btn-yolk'], { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.12, ease: 'power3.out', scrollTrigger: { trigger: '.final h2', start: 'top 85%', toggleActions: 'play none none reverse' } });

    return () => {
      root.classList.remove('anim-on');
    };
  });

  // --- la journée : grand écran, les moments défilent à l'horizontale, le ciel s'éclaircit ----------
  mm.add('(min-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
    const day = $('.day')!;
    const pin = $('.day-pin')!;
    const track = $('.day-track')!;
    const bar = $('.day-bar i')!;
    const distance = () => Math.max(0, track.scrollWidth - window.innerWidth);
    const sky = gsap.utils.interpolate(['#ffe8d1', '#fff1d9', '#e6f3ff', '#cfe9ff']) as (p: number) => string;
    gsap.set(day, { backgroundImage: 'none' });
    const move = gsap.to(track, {
      x: () => -distance(),
      ease: 'none',
      scrollTrigger: {
        trigger: pin,
        start: 'top top',
        end: () => `+=${distance()}`,
        pin: true,
        scrub: 0.8,
        invalidateOnRefresh: true,
        onUpdate: (st) => {
          gsap.set(bar, { scaleX: st.progress });
          day.style.backgroundColor = sky(st.progress);
        },
        onRefresh: (st) => {
          day.style.backgroundColor = sky(st.progress);
        },
      },
    });
    // dans chaque image, la ferme glisse un peu moins vite que la page : de la profondeur
    for (const m of $$('.moment')) {
      gsap.fromTo($('img', m), { xPercent: 7, scale: 1.18 }, { xPercent: -7, ease: 'none', scrollTrigger: { trigger: m, containerAnimation: move, start: 'left right', end: 'right left', scrub: true } });
      gsap.fromTo($('.moment-txt', m), { x: 60, opacity: 0.2 }, { x: 0, opacity: 1, ease: 'power2.out', scrollTrigger: { trigger: m, containerAnimation: move, start: 'left 85%', end: 'left 45%', scrub: true } });
    }
    return () => {
      day.style.backgroundColor = '';
    };
  });

  // --- téléphone et tablette : chaque image s'ouvre quand elle arrive -------------------------------
  mm.add('(max-width: 899px) and (prefers-reduced-motion: no-preference)', () => {
    for (const fig of $$('.moment figure')) {
      gsap.fromTo(
        fig,
        { clipPath: 'inset(10% 14% 10% 14% round 120px)' },
        { clipPath: 'inset(0% 0% 0% 0% round 28px)', ease: 'power2.out', scrollTrigger: { trigger: fig, start: 'top 92%', end: 'top 45%', scrub: 0.5 } },
      );
      gsap.fromTo($('img', fig), { scale: 1.25 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: fig, start: 'top bottom', end: 'bottom top', scrub: true } });
    }
  });

  // les polices et les images changent les hauteurs : on recalcule une fois tout chargé
  void document.fonts?.ready.then(() => ScrollTrigger.refresh());
  window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true });

  return () => {
    mm.revert();
    for (const st of ScrollTrigger.getAll()) st.kill();
    gsap.globalTimeline.clear();
  };
}
