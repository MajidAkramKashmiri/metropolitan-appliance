const doc = document.documentElement;
doc.classList.remove('no-js');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(pointer: fine)').matches;
const { gsap, ScrollTrigger, SplitText, Lenis } = window;
const G = !!(gsap && ScrollTrigger) && !reduce;
if (G) gsap.registerPlugin(ScrollTrigger, ...(SplitText ? [SplitText] : []));

// smooth scroll (Lenis) driven by GSAP's ticker
if (G && Lenis) {
  const lenis = window.__lenis = new Lenis({ lerp: .085, smoothWheel: true, wheelMultiplier: .9, touchMultiplier: 1.4 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0);
  document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const el = document.querySelector(a.getAttribute('href')); if (!el) return; e.preventDefault(); lenis.scrollTo(el, { offset: -60 });
  }));
}

// header state
const hdr = document.querySelector('[data-hdr]');
const onScroll = () => hdr.classList.toggle('scrolled', scrollY > 20);
addEventListener('scroll', onScroll, { passive: true }); onScroll();

// mobile drawer
const burger = document.querySelector('[data-burger]');
const drawer = document.querySelector('[data-drawer]');
burger?.addEventListener('click', () => {
  const open = drawer.hidden;
  drawer.hidden = !open;
  burger.setAttribute('aria-expanded', String(open));
  burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  document.body.style.overflow = open ? 'hidden' : '';
  burger.querySelector('svg').innerHTML = open ? '<path d="M6 6l12 12M18 6 6 18"/>' : '<path d="M4 7h16M4 12h16M4 17h16"/>';
  if (window.__lenis) open ? window.__lenis.stop() : window.__lenis.start();
});

// generic reveal on scroll (inner pages)
const io = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
}), { rootMargin: '0px 0px -8% 0px' });
document.querySelectorAll('.reveal, .bx').forEach((el) => io.observe(el));

// spotlight cards follow the pointer
if (fine) document.addEventListener('pointermove', (e) => {
  const c = e.target.closest?.('.spot'); if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty('--mx', `${e.clientX - r.left}px`);
  c.style.setProperty('--my', `${e.clientY - r.top}px`);
}, { passive: true });

// magnetic buttons
if (fine && !reduce) document.querySelectorAll('.mag').forEach((b) => {
  b.addEventListener('pointermove', (e) => {
    const r = b.getBoundingClientRect();
    b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .18}px, ${(e.clientY - r.top - r.height / 2) * .3}px)`;
  });
  b.addEventListener('pointerleave', () => { b.style.transform = ''; });
});

// 3D tilt on service cards
if (fine && !reduce) document.querySelectorAll('[data-tilt]').forEach((c) => {
  c.addEventListener('pointermove', (e) => {
    const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
    c.style.transform = `rotateX(${-y * 10}deg) rotateY(${x * 12}deg) translateZ(0)`;
  });
  c.addEventListener('pointerleave', () => { c.style.transform = ''; });
});

if (G) {
  // headings: words rise in
  if (SplitText) document.querySelectorAll('[data-split]').forEach((h) => {
    const sp = new SplitText(h, { type: 'lines,words', linesClass: 'split-line', wordsClass: 'w' });
    // move the steel/burgundy text styles from wrappers onto each word (gradient text can't span moving children)
    sp.words.forEach((w) => { const p = w.parentElement.closest('.steel, .burg'); if (p) w.classList.add(p.classList.contains('burg') ? 'burg' : 'steel'); });
    [h, ...h.querySelectorAll('.steel, .burg')].forEach((el) => { if (!el.classList.contains('w')) el.classList.remove('steel', 'burg'); });
    const inStage = !!h.closest('[data-stage]');
    const tw = gsap.from(sp.words, { yPercent: 110, opacity: 0, rotate: 4, duration: 1, ease: 'expo.out', stagger: .05, paused: inStage,
      scrollTrigger: inStage ? undefined : { trigger: h, start: 'top 85%' } });
    if (inStage) (window.__onReveal ||= []).push(() => tw.delay(.35).play());
    // cycling last word (hero): right. → fast. → honest.
    const words = h.dataset.cycle?.split('|'), cw = h.querySelector('.w.burg');
    if (words && cw) {
      let i = 0;
      gsap.delayedCall(3.2, function next() {
        i = (i + 1) % words.length;
        gsap.timeline()
          .to(cw, { yPercent: -100, opacity: 0, filter: 'blur(6px)', duration: .45, ease: 'power3.in' })
          .call(() => { cw.textContent = words[i]; })
          .fromTo(cw, { yPercent: 100, opacity: 0, filter: 'blur(6px)' }, { yPercent: 0, opacity: 1, filter: 'blur(0px)', duration: .7, ease: 'expo.out' });
        gsap.delayedCall(3, next);
      });
    }
  });

  // service cards: flip up in sequence, icons draw themselves
  const cards = gsap.utils.toArray('.svc-card');
  cards.forEach((c) => c.querySelectorAll('.svc-ic svg *').forEach((el) => {
    const len = el.getTotalLength ? Math.ceil(el.getTotalLength()) : 100; el.style.setProperty('--len', len); el.style.strokeDashoffset = len;
  }));
  ScrollTrigger.batch(cards, {
    start: 'top 88%', once: true,
    onEnter: (b) => {
      const phone = innerWidth < 561;   // phones: light fade-slide (cards sit in a swipe row), desktop: 3D flip
      gsap.fromTo(b, phone ? { opacity: 0, x: 40 } : { opacity: 0, y: 70, rotateX: -35, transformOrigin: '50% 0%' },
        { opacity: 1, x: 0, y: 0, rotateX: 0, duration: phone ? .8 : 1.1, ease: 'expo.out', stagger: .07, clearProps: 'transform' });
      gsap.to(b.flatMap((c) => [...c.querySelectorAll('.svc-ic svg *')]), { strokeDashoffset: 0, duration: 1.4, ease: 'power2.inOut', stagger: .02, delay: .25 });
    },
  });
  gsap.set(cards, { opacity: 0 });

  // how-it-works: media parallax + progress line through the steps
  const media = document.querySelector('[data-parallax]');
  if (media) gsap.fromTo(media, { scale: .92, borderRadius: '0 64px 64px 0' }, { scale: 1, borderRadius: '0 32px 32px 0', ease: 'none', scrollTrigger: { trigger: media, start: 'top bottom', end: 'center center', scrub: true } });
  const steps = document.querySelector('[data-steps]');
  if (steps) {
    gsap.to(steps.querySelector('.steps-line b'), { scaleY: 1, ease: 'none', scrollTrigger: { trigger: steps, start: 'top 70%', end: 'bottom 60%', scrub: true } });
    gsap.from(steps.querySelectorAll('li'), { x: 60, opacity: 0, duration: 1, ease: 'expo.out', stagger: .15, scrollTrigger: { trigger: steps, start: 'top 80%' } });
  }

  // dials: arcs sweep and numbers count up
  gsap.utils.toArray('[data-dial]').forEach((d, i) => {
    const arc = d.querySelector('.arc'), C = parseFloat(arc.getAttribute('stroke-dasharray')), frac = parseFloat(d.dataset.dial);
    const num = d.querySelector('[data-count]');
    const tl = gsap.timeline({ scrollTrigger: { trigger: d, start: 'top 85%' }, delay: i * .12 });
    tl.from(d, { y: 50, opacity: 0, duration: .9, ease: 'expo.out' })
      .to(arc, { strokeDashoffset: C * (1 - frac), duration: 1.8, ease: 'power3.inOut' }, '<.1')
      .from(d.querySelectorAll('.ticks line'), { opacity: 0, duration: .02, stagger: .015 }, '<');
    if (num) { const to = parseFloat(num.dataset.count), dec = +(num.dataset.dec || 0), o = { v: 0 };
      tl.to(o, { v: to, duration: 1.8, ease: 'power3.inOut', onUpdate: () => { num.textContent = o.v.toFixed(dec); } }, '<'); }
  });

  // bento + other blocks
  ScrollTrigger.batch('.bx, .rev-card, .why', { start: 'top 88%', once: true,
    onEnter: (b) => gsap.fromTo(b, { opacity: 0, y: 60, scale: .96 }, { opacity: 1, y: 0, scale: 1, duration: 1, ease: 'expo.out', stagger: .1 }) });
  gsap.set('.bx, .rev-card', { opacity: 0 });
}

// videos: load + play only while on screen
const vio = new IntersectionObserver((es) => es.forEach((e) => {
  const v = e.target;
  if (e.isIntersecting) { if (v.preload === 'none') { v.preload = 'auto'; v.load(); } if (!reduce) v.play().catch(() => {}); }
  else v.pause();
}), { rootMargin: '200px' });
document.querySelectorAll('video[data-lazy-video]').forEach((v) => { v.removeAttribute('autoplay'); vio.observe(v); });

// 3D stage (WebGL) with a rendered-video fallback
const stage = document.querySelector('[data-stage]');
if (stage) {
  const fallback = (err) => {
    if (err) console.warn('3D stage fallback:', err);
    stage.classList.add('no3d');
    const v = stage.querySelector('.stage-fallback video'); v.preload = 'auto'; v.load(); if (!reduce) v.play().catch(() => {});
  };
  const loader = document.querySelector('[data-loader]');
  const bar = loader?.querySelector('[data-ld-bar]'), pct = loader?.querySelector('[data-ld-pct]');
  let shown = 0;
  const progress = (p) => { const v = Math.round(p * 100); if (v > shown) { shown = v; if (bar) bar.style.strokeDashoffset = 100 - v; if (pct) pct.textContent = v; } };
  const reveal = (go) => {
    if (!loader) { go?.(); (window.__onReveal || []).forEach((f) => f()); return; }
    progress(1);
    setTimeout(() => { loader.classList.add('done'); doc.classList.remove('loading'); window.__lenis?.start(); go?.(); (window.__onReveal || []).forEach((f) => f()); }, 250);
  };
  if (loader) { doc.classList.add('loading'); window.__lenis?.stop(); scrollTo(0, 0); }
  const safety = setTimeout(() => reveal(), 15000);   // never trap the visitor if something hangs
  import(`./stage.js${new URL(import.meta.url).search}`).then((m) => m.start(stage, progress)).then((go) => { clearTimeout(safety); reveal(go); })
    .catch((e) => { fallback(e); clearTimeout(safety); reveal(); });
}

// request form → prefilled text message (no data stored on the site)
const form = document.querySelector('[data-request]');
if (form) {
  const q = new URLSearchParams(location.search).get('appliance');
  if (q) { const opt = [...form.appliance.options].find((o) => q.startsWith(o.text)); if (opt) form.appliance.value = opt.value || opt.text; }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const msg = form.querySelector('.form-msg');
    let bad = null;
    for (const el of form.querySelectorAll('input, select, textarea')) {
      el.value = el.value.trim();
      const ok = el.checkValidity();
      el.setAttribute('aria-invalid', String(!ok));
      if (!ok && !bad) bad = el;
    }
    if (bad) { msg.textContent = 'Please complete the highlighted fields (ZIP is 5 digits).'; bad.focus(); return; }
    msg.textContent = '';
    const f = new FormData(form);
    const body = `Service request\nAppliance: ${f.get('appliance')}${f.get('brand') ? ` (${f.get('brand')})` : ''}\nIssue: ${f.get('issue')}\nName: ${f.get('name')}\nZIP: ${f.get('zip')}`;
    const sep = /iPhone|iPad|Mac/.test(navigator.userAgent) ? '&' : '?';
    location.href = `sms:+12018518737${sep}body=${encodeURIComponent(body)}`;
  });
}

// chat assistant: loaded on first open so it never competes with the 3D stage
const peek = document.querySelector('[data-chat-peek]');
const phone = matchMedia('(max-width: 860px)');
const fab = document.querySelector('[data-chat-fab]');
const seen = () => {
  try { sessionStorage.setItem('chatPeek', '1'); } catch {}
  doc.classList.add('chat-seen');
  if (peek?.classList.contains('on')) { peek.classList.remove('on'); setTimeout(() => { peek.hidden = true; }, 500); }
};
document.querySelectorAll('[data-chat-open]').forEach((b) => b.addEventListener('click', () => {
  seen();
  import(`./chat.js${new URL(import.meta.url).search}`).then((m) => m.open(b.closest('[data-chat-peek]') ? fab : b))
    .catch((e) => { console.warn('chat:', e); location.href = document.querySelector('.callbar a[href*="contact"]').href; });
}));
// greeting bubble: once per visit, after the page (and the 3D loader) is ready; on phones it hides itself after a few seconds
let peeked = false; try { peeked = !!sessionStorage.getItem('chatPeek'); } catch {}
if (peeked) doc.classList.add('chat-seen');
else if (peek) {
  const show = () => setTimeout(() => {
    if (doc.classList.contains('chat-seen')) return;
    peek.hidden = false; window.__bot?.place(); requestAnimationFrame(() => peek.classList.add('on'));
    setTimeout(() => { peek.classList.add('typed'); window.__bot?.place(); }, reduce ? 0 : 1400);
    if (phone.matches) setTimeout(seen, 8000);
  }, 2200);
  doc.classList.contains('loading') ? (window.__onReveal ||= []).push(show) : show();
  peek.querySelector('[data-peek-x]').addEventListener('click', seen);
}
