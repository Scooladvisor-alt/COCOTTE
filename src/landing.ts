// Animations de l'accueil (GSAP + ScrollTrigger). La page est complète et lisible sans elles : ce module
// est chargé après coup par main.ts, et rien ne bouge si le visiteur a demandé moins d'animations.
// Le fil : montrer le vrai jeu. L'œuf du titre se fend au défilement et, en s'ouvrant, laisse voir la
// ferme filmée sur toute la page ; le poussin grandit jour après jour ; les poules se posent sur le perchoir ;
// le poulailler s'agrandit ; la page finit sur la ferme la nuit.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => Array.from(root.querySelectorAll<T>(sel));

/** Centre de l'œuf, en pixels dans le repère du grand visuel (sans ses animations). */
function eggCenter(hero: HTMLElement, egg: HTMLElement) {
  let l = egg.offsetLeft;
  let t = egg.offsetTop;
  // (l'œuf est dans .hero-in : on remonte jusqu'au grand visuel)
  for (let p = egg.offsetParent as HTMLElement | null; p && p !== hero; p = p.offsetParent as HTMLElement | null) {
    l += p.offsetLeft;
    t += p.offsetTop;
  }
  return { x: l + egg.offsetWidth / 2, y: t + egg.offsetHeight / 2 };
}

/**
 * La ferme filmée tourne en boucle sans à-coup : deux copies de la même vidéo se relaient, la
 * suivante apparaît en fondu pendant la dernière seconde de l'autre.
 */
function loopFilm(a: HTMLVideoElement, b: HTMLVideoElement) {
  const FADE = 0.9;
  let cur = a;
  let next = b;
  let fading = false;
  let on = false;
  const tick = () => {
    if (!on || fading || !cur.duration || cur.currentTime < cur.duration - FADE) return;
    fading = true;
    next.currentTime = 0;
    void next.play().catch(() => undefined);
    next.style.zIndex = '1';
    cur.style.zIndex = '0';
    gsap.fromTo(next, { opacity: 0 }, {
      opacity: 1,
      duration: FADE,
      ease: 'none',
      onComplete: () => {
        cur.pause();
        gsap.set(cur, { opacity: 0 });
        [cur, next] = [next, cur];
        fading = false;
      },
    });
  };
  gsap.ticker.add(tick);
  return {
    play() {
      on = true;
      void cur.play().catch(() => undefined);
      if (fading) void next.play().catch(() => undefined);
    },
    pause() {
      on = false;
      a.pause();
      b.pause();
    },
    stop() {
      on = false;
      gsap.ticker.remove(tick);
      a.pause();
      b.pause();
    },
  };
}

/** Pas de vidéo en mode économie de données : l'image fixe de la ferme reste. */
const saveData = () => !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

/** Compte un nombre de 1 à sa valeur (espaces des milliers à la française). */
function countUp(el: HTMLElement, duration = 1.4) {
  const to = Number(el.dataset.count);
  const n = { v: 1 };
  el.textContent = '1';
  gsap.to(n, { v: to, duration, ease: 'power2.out', onUpdate: () => (el.textContent = Math.round(n.v).toLocaleString('fr-FR')) });
}

/** Lance les animations (le jeu, lui, s'ouvre dans une autre page). */
export function startLanding() {
  const root = document.documentElement;
  const site = $('.site');
  if (!site) return;
  const mm = gsap.matchMedia();
  let film: ReturnType<typeof loopFilm> | null = null;

  mm.add('(prefers-reduced-motion: no-preference)', () => {
    root.classList.add('anim-on');
    const hero = $('.hero')!;
    const egg = $('.egg')!;
    const reveal = $('.reveal')!;
    const heroText = $$('.hero-in > :not(.egg)');
    const top = $('.shell-top', egg)!;
    const bot = $('.shell-bot', egg)!;
    const crack = $('.crack', egg)!;
    const crackPath = $<SVGPathElement>('.crack path', egg)!;
    const burst = $('.burst')!;
    const [filmA, filmB] = $$<HTMLVideoElement>('.film');
    const placeBurst = () => {
      const c = eggCenter(hero, egg);
      gsap.set(burst, { left: c.x, top: c.y });
    };
    placeBurst();

    // --- le grand visuel : le soleil monte, les lettres tombent, l'œuf apparaît, puis s'anime ------
    gsap.set(egg, { transformOrigin: '50% 90%' });
    gsap.set(crackPath, { strokeDasharray: 1, strokeDashoffset: 1 }); // (longueur du tracé ramenée à 1)
    gsap.set(reveal, { autoAlpha: 0 });
    gsap.set(burst, { xPercent: -50, yPercent: -50, scale: 0, autoAlpha: 0 });
    const intro = gsap.timeline({ defaults: { ease: 'power3.out' } });
    intro
      .fromTo('.sun', { yPercent: 16, scale: 0.7, opacity: 0 }, { yPercent: 0, scale: 1, opacity: 1, duration: 1.6, ease: 'power2.out' }, 0)
      .fromTo(egg, { scale: 0.2, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, duration: 1.1, ease: 'elastic.out(1, 0.6)' }, 0.15)
      .fromTo('.hero-title .ch', { yPercent: -130, opacity: 0, rotation: () => gsap.utils.random(-28, 28) }, { yPercent: 0, opacity: 1, rotation: 0, duration: 0.9, ease: 'back.out(2.4)', stagger: 0.055 }, 0.2);

    const hasFilm = !!filmA && !!filmB && !saveData();
    if (hasFilm) {
      for (const v of [filmA, filmB]) {
        v.src = v.dataset.src ?? '';
        v.preload = 'auto';
      }
      // (le film ne tourne que quand on le voit : dès que l'œuf commence à s'ouvrir)
      film = loopFilm(filmA!, filmB!);
    }

    // l'œuf est sur le point d'éclore : il tressaille de temps en temps
    const wobble = gsap.timeline({ repeat: -1, repeatDelay: 2.6, delay: 2.2 });
    wobble.to(egg, { keyframes: { rotation: [0, -4, 3.5, -2.5, 1.5, 0] }, duration: 0.7, ease: 'sine.inOut' });

    // --- l'éclosion : en défilant, l'œuf se fend, éclate dans un éclair de lumière, et la ferme filmée
    // apparaît en plein écran (jamais d'image dans l'œuf : la ferme ne se montre qu'une fois l'œuf parti)
    let filmOn = false;
    const hatch = gsap.timeline({
      scrollTrigger: {
        trigger: hero,
        start: 'top top',
        end: '+=120%',
        pin: true,
        scrub: 0.6,
        invalidateOnRefresh: true,
        onRefreshInit: placeBurst,
        onUpdate: (st) => {
          if (st.progress > 0.002) {
            if (!wobble.paused()) wobble.pause();
            if (intro.progress() < 1) intro.progress(1);
            if (!filmOn) {
              filmOn = true;
              film?.play();
            }
          } else {
            if (wobble.paused()) wobble.resume();
            if (filmOn) {
              filmOn = false;
              film?.pause();
            }
          }
        },
      },
    });
    const OPEN = 0.24; // l'œuf s'ouvre à ce moment du défilement
    hatch
      // il tremble et la fêlure court d'un bord à l'autre
      .fromTo(egg, { rotation: 0 }, { keyframes: { rotation: [0, -5, 5, -4, 3, 0] }, ease: 'none', duration: OPEN }, 0)
      .fromTo(crack, { opacity: 0 }, { opacity: 1, duration: 0.02 }, 0.01)
      .fromTo(crackPath, { strokeDashoffset: 1 }, { strokeDashoffset: 0, ease: 'none', duration: OPEN - 0.03 }, 0.01)
      .to(crack, { opacity: 0, duration: 0.04 }, OPEN)
      // les deux moitiés s'écartent et s'envolent hors de l'écran ; la lumière jaillit de l'œuf
      .fromTo(top, { yPercent: 0, xPercent: 0, rotation: 0 }, { yPercent: -170, xPercent: -34, rotation: -40, ease: 'power1.in', duration: 0.36 }, OPEN)
      .fromTo(bot, { yPercent: 0, xPercent: 0, rotation: 0 }, { yPercent: 150, xPercent: 22, rotation: 26, ease: 'power1.in', duration: 0.36 }, OPEN)
      .to('.egg-shadow', { autoAlpha: 0, duration: 0.06 }, OPEN)
      .to(egg, { autoAlpha: 0, duration: 0.06 }, OPEN + 0.3)
      .fromTo(burst, { scale: 0, autoAlpha: 0 }, { scale: 1, autoAlpha: 1, ease: 'power2.in', duration: 0.3 }, OPEN + 0.02)
      // derrière l'éclair, la ferme filmée, en plein écran
      .fromTo(reveal, { autoAlpha: 0 }, { autoAlpha: hasFilm ? 1 : 0, duration: 0.02 }, OPEN + 0.32)
      .fromTo('.film', { scale: 1.12 }, { scale: 1, ease: 'power2.out', duration: 0.5 }, OPEN + 0.32)
      .to(burst, { autoAlpha: 0, ease: 'power1.out', duration: 0.24 }, OPEN + 0.34)
      .to(heroText, { y: -80, autoAlpha: 0, ease: 'power1.in', duration: 0.42 }, 0)
      .to('.sun', { yPercent: -30, opacity: 0, ease: 'none', duration: 0.6 }, 0)
      .fromTo('.reveal-cap', { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: hasFilm ? 1 : 0, duration: 0.2 }, 0.86)
      .to({}, { duration: 0.25 });

    // la ferme filmée s'arrête dès qu'elle est sortie de l'écran (créé après l'épinglage du grand visuel)
    ScrollTrigger.create({ trigger: '.grow', start: 'top top', onEnter: () => film?.pause(), onLeaveBack: () => film?.play() });

    // --- les poussins : un seul, qui grandit du jour 1 au jour 30 au fil du défilement ------------
    const chicks = $$('.grow-pics img');
    const growSteps = $$('.grow-steps li');
    const dayEl = $('.grow-day b')!;
    const DAYS = [1, 5, 9, 13, 18, 23, 27, 30];
    let stage = -1;
    const showStage = (i: number) => {
      if (i === stage) return;
      const up = i > stage;
      stage = i;
      chicks.forEach((img, k) => gsap.set(img, { visibility: k === i ? 'visible' : 'hidden' }));
      // à chaque stade, un petit sursaut : il vient de grandir
      if (up) gsap.fromTo(chicks[i], { scale: 0.9, y: 6 }, { scale: 1, y: 0, duration: 0.55, ease: 'back.out(3)', overwrite: true });
      growSteps.forEach((li, k) => {
        li.classList.toggle('on', k === i);
        li.classList.toggle('done', k < i);
      });
    };
    showStage(0);
    ScrollTrigger.create({
      trigger: '.grow-pin',
      start: 'top top',
      end: '+=170%',
      pin: true,
      onUpdate: (st) => {
        const day = 1 + 29 * st.progress;
        dayEl.textContent = String(Math.round(day));
        let i = 0;
        while (i < DAYS.length - 1 && day >= DAYS[i + 1] - 0.5) i++;
        showStage(i);
      },
    });
    gsap.fromTo('.grow-txt', { y: 50, opacity: 0 }, { y: 0, opacity: 1, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: '.grow', start: 'top 70%', toggleActions: 'play none none reverse' } });

    // --- les races : les poules se posent sur le perchoir, l'une après l'autre ---------------------
    const birds = $$('.bird img');
    gsap.set(birds, { y: -150, opacity: 0, rotation: () => gsap.utils.random(-16, 16) });
    ScrollTrigger.create({
      trigger: '.perch',
      start: 'top 80%',
      once: true,
      onEnter: () => {
        gsap.to(birds, { y: 0, opacity: 1, rotation: 0, duration: 0.85, ease: 'bounce.out', stagger: 0.1 });
        // en se posant, chacune fait plier la poutre d'un rien
        gsap.fromTo('.bird h3', { y: 0 }, { keyframes: { y: [0, 4, -1, 0] }, duration: 0.5, ease: 'sine.out', stagger: 0.1, delay: 0.55 });
      },
    });

    // --- les raretés : elles flottent dans la lumière, les chances se comptent ---------------------
    for (const [i, pic] of $$('.rare-pic img').entries()) {
      gsap.to(pic, { y: -12, duration: 2.4 + i * 0.4, ease: 'sine.inOut', repeat: -1, yoyo: true });
    }
    gsap.fromTo('.rare-card', { y: 70, opacity: 0 }, { y: 0, opacity: 1, duration: 1, stagger: 0.18, ease: 'power3.out', scrollTrigger: { trigger: '.rare-row', start: 'top 78%', toggleActions: 'play none none reverse' } });
    ScrollTrigger.create({ trigger: '.rare-row', start: 'top 70%', once: true, onEnter: () => $$('.odds [data-count]').forEach((el, i) => gsap.delayedCall(0.3 + i * 0.2, () => countUp(el, 1.6))) });

    // --- le poulailler : il s'agrandit, niveau après niveau --------------------------------------
    const coops = $$('.build-pics img');
    const buildSteps = $$('.build-steps li');
    let level = -1;
    const showLevel = (i: number) => {
      if (i === level) return;
      level = i;
      coops.forEach((img, k) => gsap.to(img, { opacity: k <= i ? 1 : 0, duration: 0.45, ease: 'power1.out', overwrite: true }));
      gsap.fromTo(coops[i], { scale: 1.06 }, { scale: 1, duration: 0.8, ease: 'power2.out' });
      buildSteps.forEach((li, k) => {
        li.classList.toggle('on', k === i);
        li.classList.toggle('done', k < i);
      });
    };
    showLevel(0);
    ScrollTrigger.create({
      trigger: '.build-pin',
      start: 'top top',
      end: '+=130%',
      pin: true,
      onUpdate: (st) => showLevel(Math.min(coops.length - 1, Math.floor(st.progress * coops.length * 0.999))),
    });

    // --- les saisons : chaque image s'ouvre comme un volet ---------------------------------------
    for (const fig of $$('.season-grid figure')) {
      gsap.fromTo(fig, { clipPath: 'inset(0% 100% 0% 0% round 22px)' }, { clipPath: 'inset(0% 0% 0% 0% round 22px)', ease: 'power2.out', scrollTrigger: { trigger: fig, start: 'top 88%', end: 'top 50%', scrub: 0.5 } });
      gsap.fromTo($('img', fig), { scale: 1.2 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: fig, start: 'top bottom', end: 'bottom top', scrub: true } });
    }

    // --- les prédateurs : on s'approche de la meute ----------------------------------------------
    gsap.fromTo('.danger-pic img', { scale: 1.22 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.danger-pic', start: 'top bottom', end: 'bottom 60%', scrub: true } });
    gsap.fromTo('.danger-txt > *', { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.12, ease: 'power3.out', scrollTrigger: { trigger: '.danger', start: 'top 70%', toggleActions: 'play none none reverse' } });

    // --- les concours : les marches montent une à une ---------------------------------------------
    gsap.fromTo(
      '.ladder li',
      { scaleY: 0.08, opacity: 0 },
      { scaleY: 1, opacity: 1, ease: 'power2.out', stagger: 0.18, scrollTrigger: { trigger: '.ladder', start: 'top 85%', end: 'bottom 70%', scrub: 0.6 } },
    );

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
        gsap
          .timeline()
          .to(n, { c: full.length, duration: 1.3, ease: 'none', onUpdate: () => (typed.textContent = full.slice(0, Math.round(n.c))) })
          .add(() => {
            caret.pause();
            gsap.set('.nc-caret', { opacity: 0 });
          })
          .to(dots, { scale: 1, duration: 0.35, ease: 'back.out(3)', stagger: 0.16 }, '+=0.15')
          .to('.nc-ok', { scale: 1, opacity: 1, duration: 0.5, ease: 'elastic.out(1, 0.5)' }, '+=0.15');
      },
    });
    gsap.fromTo('.named-card', { y: 70, rotation: -7 }, { y: -30, rotation: -2, ease: 'none', scrollTrigger: { trigger: '.named', start: 'top bottom', end: 'bottom top', scrub: true } });

    // --- la nuit : la lune monte sur la ferme, le dernier appel ----------------------------------
    gsap.fromTo('.final-bg', { scale: 1.15 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: '.final', start: 'top bottom', end: 'bottom bottom', scrub: true } });
    gsap.fromTo('.moon', { yPercent: 200, opacity: 0 }, { yPercent: 0, opacity: 1, ease: 'none', scrollTrigger: { trigger: '.final', start: 'top 85%', end: 'center center', scrub: true } });
    gsap.fromTo(['.final h2', '.final p', '.final .btn-yolk', '.final .btn-link'], { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.8, stagger: 0.12, ease: 'power3.out', scrollTrigger: { trigger: '.final h2', start: 'top 85%', toggleActions: 'play none none reverse' } });

    return () => {
      film?.stop();
      film = null;
      root.classList.remove('anim-on');
    };
  });

  // les polices et les images changent les hauteurs : on recalcule une fois tout chargé
  void document.fonts?.ready.then(() => ScrollTrigger.refresh());
  window.addEventListener('load', () => ScrollTrigger.refresh(), { once: true });
  // une annonce de Google s'est glissée dans la page : les animations au défilement se recalent sur sa nouvelle hauteur
  let height = 0;
  const resettle = gsap.delayedCall(0.3, () => ScrollTrigger.refresh()).pause();
  new ResizeObserver(() => {
    const h = site.scrollHeight;
    if (Math.abs(h - height) > 1 && document.querySelector('.google-auto-placed')) resettle.restart(true);
    height = h;
  }).observe(site);
}
