// The living assistant: eyes follow the pointer, it can be dragged and thrown (springs, wall bounces,
// squash and stretch), does random tricks, falls asleep when ignored and remembers where it was left.
// Three layers: .chat-fab = position, .bot-move = tricks (Web Animations), .bot = squash/lean (CSS vars).
const fab = document.querySelector('[data-chat-fab]');
if (fab) live();

function live() {
  const doc = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = matchMedia('(max-width: 860px)');
  const move = fab.querySelector('.bot-move'), body = fab.querySelector('.bot'), face = fab.querySelector('.bot-face');
  const dock = document.querySelector('.cb-dock'), peek = document.querySelector('[data-chat-peek]');
  const rand = (a, b) => a + Math.random() * (b - a);
  const clampN = (v, a, b) => Math.min(Math.max(v, a), b);

  let S = fab.offsetWidth || 72;
  const st = { x: 0, y: 0, vx: 0, vy: 0, mode: 'rest', sq: 0, sqv: 0, rot: 0, rotT: 0 };
  let saved = null; try { saved = JSON.parse(sessionStorage.getItem('botPos')); } catch {}

  // ---- where it lives
  const home = () => {
    S = fab.offsetWidth || S;
    if (phone.matches && dock) { const r = dock.getBoundingClientRect(); return { x: r.left + r.width / 2 - S / 2, y: r.top + r.height / 2 - S / 2 }; }
    return { x: innerWidth - S - 30, y: innerHeight - S - 30 };
  };
  const inside = (p) => ({ x: clampN(p.x, 8, innerWidth - S - 8), y: clampN(p.y, 26, innerHeight - S - 8) });   // 26: room for the antenna
  const spot = () => saved ? inside({ x: saved.fx * innerWidth, y: saved.fy * innerHeight }) : home();
  const save = () => { saved = { fx: st.x / innerWidth, fy: st.y / innerHeight }; try { sessionStorage.setItem('botPos', JSON.stringify(saved)); } catch {} };
  const goHome = () => { saved = null; try { sessionStorage.removeItem('botPos'); } catch {} st.mode = 'home'; kick(); };
  Object.assign(st, spot());

  // ---- render + physics loop (runs only while something is moving)
  let raf = 0;
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  function render() {
    fab.classList.toggle('moving', st.mode !== 'rest');
    const side = st.x + S / 2 < innerWidth / 2 ? 'right' : 'left';
    if (fab.dataset.side !== side) fab.dataset.side = side;
    fab.style.transform = `translate3d(${st.x.toFixed(1)}px, ${st.y.toFixed(1)}px, 0)`;
    body.style.setProperty('--sx', (1 + st.sq).toFixed(3));
    body.style.setProperty('--sy', (1 - st.sq).toFixed(3));
    body.style.setProperty('--rot', `${st.rot.toFixed(2)}deg`);
    if (peek && !peek.hidden) place();
  }
  function impact(v, vertical) {   // hitting a wall: flatten against it
    if (reduce) return;
    const k = Math.min(Math.abs(v) / 45, .32);
    st.sqv += vertical ? k : -k;
  }
  let lastT = 0;
  function tick(now) {
    raf = 0;
    const f = lastT ? Math.min(3, (now - lastT) / 16.667) : 1, P = (k) => Math.pow(k, f);   // same feel at 60 Hz and 120 Hz
    lastT = now;
    let moving = st.mode === 'drag';
    if (st.mode === 'fly') {
      st.x += st.vx * f; st.y += st.vy * f; st.vx *= P(.955); st.vy *= P(.955);
      const maxX = innerWidth - S - 8, maxY = innerHeight - S - 8;
      if (st.x < 8) { st.x = 8; impact(st.vx, false); st.vx *= -.62; }
      if (st.x > maxX) { st.x = maxX; impact(st.vx, false); st.vx *= -.62; }
      if (st.y < 26) { st.y = 26; impact(st.vy, true); st.vy *= -.62; }
      if (st.y > maxY) { st.y = maxY; impact(st.vy, true); st.vy *= -.62; }
      st.rotT = clampN(st.vx * .5, -14, 14);
      if (Math.hypot(st.vx, st.vy) < .35) land(); else moving = true;
    } else if (st.mode === 'home') {
      const t = spot(), dx = t.x - st.x, dy = t.y - st.y;
      st.vx = (st.vx + dx * .07 * f) * P(.8); st.vy = (st.vy + dy * .07 * f) * P(.8);
      st.x += st.vx * f; st.y += st.vy * f; st.rotT = clampN(st.vx * .5, -10, 10);
      if (Math.abs(dx) + Math.abs(dy) < .6 && Math.hypot(st.vx, st.vy) < .3) { Object.assign(st, t); st.mode = 'rest'; st.rotT = 0; impact(10, true); }
      else moving = true;
    }
    st.sqv = (st.sqv - st.sq * .2 * f) * P(.82); st.sq += st.sqv * f;   // jelly spring
    st.rot += (st.rotT - st.rot) * (1 - P(.86));                       // lean spring
    if (Math.abs(st.sq) > .002 || Math.abs(st.sqv) > .002 || Math.abs(st.rot - st.rotT) > .05) moving = true;
    render();
    if (moving) kick(); else lastT = 0;
  }

  // ---- moods (eye shapes) and looking
  let moodT;
  const mood = (m, ms) => {
    clearTimeout(moodT);
    if (m) fab.dataset.mood = m; else delete fab.dataset.mood;
    if (m && ms) moodT = setTimeout(() => mood(''), ms);
  };
  let lookLock = false;
  const setLook = (x, y) => { face.style.setProperty('--lx', `${x.toFixed(1)}px`); face.style.setProperty('--ly', `${y.toFixed(1)}px`); };
  function lookAt(px, py) {
    const cx = st.x + S / 2, cy = st.y + S / 2, dx = px - cx, dy = py - cy, d = Math.hypot(dx, dy) || 1;
    const m = Math.min(1, d / 260) * S * .07;   // eyes move inside the face screen
    if (!lookLock) setLook(dx / d * m, dy / d * m);
    return { dx, d };
  }

  // ---- tricks (Web Animations on the .bot-move layer)
  let busy = false, cur = null, last = '';
  const play = (frames, ms, easing = 'cubic-bezier(.3,.7,.3,1)') => {
    busy = true; cur = move.animate(frames, { duration: ms, easing });
    return cur.finished.catch(() => {}).finally(() => { busy = false; cur = null; });
  };
  const stop = () => cur?.cancel();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const T = (s) => ({ transform: s });
  const tricks = {
    hop: [3, () => play([T('none'), { ...T('scale(1.16,.8)'), offset: .15 }, { ...T('translateY(-38px) scale(.88,1.14)'), offset: .42 }, { ...T('translateY(0) scale(1.2,.78)'), offset: .7 }, { ...T('scale(.95,1.06)'), offset: .85 }, T('none')], 950)],
    backflip: [1.6, () => play([T('none'), { ...T('scale(1.18,.8)'), offset: .14 }, { ...T('translateY(-58px) rotate(-180deg) scale(.95,1.05)'), offset: .5 }, { ...T('translateY(0) rotate(-360deg) scale(1.2,.78)'), offset: .82 }, T('rotate(-360deg)')], 1250)],
    bounces: [2, () => play([T('none'), { ...T('translateY(-26px) scale(.92,1.1)'), offset: .17 }, { ...T('translateY(0) scale(1.14,.86)'), offset: .33 }, { ...T('translateY(-16px)'), offset: .5 }, { ...T('translateY(0) scale(1.1,.9)'), offset: .66 }, { ...T('translateY(-7px)'), offset: .8 }, T('none')], 1300, 'ease-in-out')],
    wobble: [1.5, () => play([T('none'), T('scale(1.2,.82)'), T('scale(.86,1.16)'), T('scale(1.1,.92)'), T('scale(.95,1.05)'), T('none')], 900, 'ease-in-out')],
    spin: [1, () => play([T('none'), { ...T('scale(.9,1.1) rotate(200deg)'), offset: .5 }, T('rotate(360deg)')], 900, 'cubic-bezier(.6,0,.3,1)')],
    wink: [2, async () => { busy = true; mood('wink'); await wait(650); mood(''); busy = false; }],
    look: [2, async () => {
      busy = true; lookLock = true;
      for (const [x, y, r] of [[-1, 0, -8], [1, -.3, 8], [0, -1, 0], [0, 0, 0]]) { setLook(x * S * .07, y * S * .07); st.rotT = r; kick(); await wait(520); }
      lookLock = false; busy = false;
    }],
    duck: [1.2, async () => {
      await play([T('none'), T('translateY(30%) scale(1.2,.55)')], 380, 'ease-in');
      mood('surprised', 900);
      await play([T('translateY(30%) scale(1.2,.55)'), { ...T('translateY(-44px) scale(.85,1.2)'), offset: .45 }, { ...T('translateY(0) scale(1.15,.85)'), offset: .8 }, T('none')], 800);
    }],
    scoot: [1, () => {
      const dir = st.x + S / 2 > innerWidth / 2 ? -1 : 1, d = dir * Math.min(110, innerWidth * .2);
      return play([T('none'), { ...T(`translate(${d * .33}px,-12px) rotate(${dir * 8}deg)`), offset: .15 }, { ...T(`translate(${d * .66}px,0) rotate(${dir * -6}deg)`), offset: .3 }, { ...T(`translate(${d}px,-12px) rotate(${dir * 8}deg)`), offset: .45 },
        { ...T(`translate(${d}px,0)`), offset: .55 }, { ...T(`translate(${d * .5}px,-10px) rotate(${dir * -8}deg)`), offset: .75 }, T('none')], 2200, 'ease-in-out');
    }],
    scan: [1, async () => {
      busy = true; mood('scan');
      const beam = document.createElement('div'); beam.className = 'bot-beam'; document.body.append(beam);
      const y0 = st.y + S * .45;
      await beam.animate([{ transform: `translateY(${y0}px)`, opacity: 0 }, { opacity: 1, offset: .1 }, { opacity: 1, offset: .85 }, { transform: 'translateY(0)', opacity: 0 }], { duration: 1700, easing: 'cubic-bezier(.5,0,.5,1)' }).finished.catch(() => {});
      beam.remove(); mood('happy', 900); busy = false;
    }],
  };
  function pick() {
    const list = Object.entries(tricks).filter(([k]) => k !== last && !(k === 'scoot' && st.mode !== 'rest'));
    let r = Math.random() * list.reduce((n, [, [w]]) => n + w, 0);
    for (const [k, [w, f]] of list) { if ((r -= w) <= 0) { last = k; return f; } }
    return list[0][1][1];
  }
  let idleT;
  const free = () => !busy && st.mode === 'rest' && !fab.dataset.mood && !document.hidden && !doc.classList.contains('chat-open') && !doc.classList.contains('loading');
  function schedule() { clearTimeout(idleT); idleT = setTimeout(async () => { if (free()) await pick()(); schedule(); }, rand(4000, 9000)); }

  // ---- sleeping when ignored
  let sleepT;
  const nap = () => { if (!free()) return snooze(); mood('sleep'); lookLock = true; setLook(0, S * .05); };
  const snooze = () => { clearTimeout(sleepT); sleepT = setTimeout(nap, 25000); };
  function wake() {
    if (fab.dataset.mood === 'sleep') { lookLock = false; mood('surprised', 700); if (!reduce) tricks.hop[1](); }
    snooze();
  }

  // ---- pointer: eyes follow, lean in when close
  addEventListener('pointermove', (e) => {
    wake();
    if (st.mode !== 'rest' || busy) { lookAt(e.clientX, e.clientY); return; }
    const { dx, d } = lookAt(e.clientX, e.clientY);
    const t = d < 240 ? clampN(dx / d * 10 * (1 - d / 240) * 2, -12, 12) : 0;
    if (Math.abs(t - st.rotT) > .3) { st.rotT = t; kick(); }
  }, { passive: true });
  // scrolling: jiggle with the page, eyes glance the way it moves
  let lastY = scrollY, scrollT;
  addEventListener('scroll', () => {
    wake();
    const dy = scrollY - lastY; lastY = scrollY;
    if (reduce || st.mode !== 'rest') return;
    st.sqv += clampN(dy / 900, -.05, .05); kick();
    if (!lookLock) { setLook(0, Math.sign(dy) * S * .06); clearTimeout(scrollT); scrollT = setTimeout(() => setLook(0, 0), 400); }
  }, { passive: true });
  addEventListener('keydown', wake);
  let hopAt = 0;
  fab.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && free() && !reduce && performance.now() - hopAt > 1500) { hopAt = performance.now(); play([T('none'), { ...T('translateY(-10px) scale(.94,1.08)'), offset: .4 }, { ...T('scale(1.08,.94)'), offset: .75 }, T('none')], 420); } });

  // ---- drag and throw
  let drag = null, suppress = false;
  fab.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    drag = { id: e.pointerId, ox: e.clientX - st.x, oy: e.clientY - st.y, sx: e.clientX, sy: e.clientY, moved: false, hist: [] };
    try { fab.setPointerCapture(e.pointerId); } catch {}
  });
  fab.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved) {
      if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 6) return;
      drag.moved = true; stop(); st.mode = 'drag'; fab.classList.add('dragging'); mood('');
      if (peek?.classList.contains('on')) peek.querySelector('[data-peek-x]')?.click();
    }
    const nx = e.clientX - drag.ox, ny = e.clientY - drag.oy, dvx = nx - st.x;
    drag.hist.push({ x: nx, y: ny, t: e.timeStamp }); if (drag.hist.length > 6) drag.hist.shift();
    st.x = nx; st.y = ny;
    st.rotT = clampN(dvx * 1.2, -14, 14);                 // sways behind the hand, never tips over
    if (!reduce) st.sqv -= clampN(Math.abs(dvx) / 900, 0, .03);   // stretches while moving fast
    kick();
  });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag; drag = null;
    fab.classList.remove('dragging');
    if (!d.moved) return;                                  // a plain click: the chat opens
    suppress = true; setTimeout(() => { suppress = false; }, 350);
    const a = d.hist[0], b = d.hist[d.hist.length - 1], dt = Math.max(16, b.t - a.t);
    const held = e.timeStamp - b.t > 90;                  // paused before letting go: a drop, not a throw
    st.vx = held ? 0 : (b.x - a.x) / dt * 16; st.vy = held ? 0 : (b.y - a.y) / dt * 16;
    const speed = Math.hypot(st.vx, st.vy);
    if (reduce || speed < 3) { st.vx = st.vy = 0; land(); return; }
    st.vx = clampN(st.vx, -70, 70); st.vy = clampN(st.vy, -70, 70);
    fling = speed; st.mode = 'fly'; kick();
  };
  let fling = 0;
  fab.addEventListener('pointerup', release);
  fab.addEventListener('pointercancel', release);
  addEventListener('click', (e) => { if (suppress && fab.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } }, true);

  function land() {
    st.rotT = 0;
    const h = home();
    if (Math.hypot(st.x - h.x, st.y - h.y) < 80) goHome();   // dropped near home: snaps back into place
    else { Object.assign(st, inside(st)); st.mode = 'rest'; save(); kick(); }
    if (fling > 32 && !reduce) mood('dizzy', 1800);
    else mood('happy', 700);
    fling = 0;
  }

  // ---- greeting bubble sits beside the bot wherever it is
  function place() {
    const w = peek.offsetWidth, h = peek.offsetHeight, cx = st.x + S / 2, gap = 16;
    let left, top;
    if (innerWidth < 600) { left = cx - w / 2; top = st.y - h - gap - 12; if (top < 8) top = st.y + S + gap; }
    else { left = cx > innerWidth / 2 ? st.x - w - gap : st.x + S + gap; top = st.y + S - h; }
    peek.style.left = `${clampN(left, 8, innerWidth - w - 8)}px`;
    peek.style.top = `${clampN(top, 8, innerHeight - h - 8)}px`;
  }
  window.__bot = { place: () => peek && place(), trick: (k) => tricks[k]?.[1](), mood };

  // ---- coming back after the chat closes: a happy hop
  new MutationObserver(() => {
    const open = doc.classList.contains('chat-open');
    if (fab.dataset.open && !open && !reduce) setTimeout(() => { mood('happy', 900); tricks.hop[1](); }, 250);
    if (open) fab.dataset.open = '1'; else delete fab.dataset.open;
  }).observe(doc, { attributes: true, attributeFilter: ['class'] });

  addEventListener('resize', () => { if (st.mode === 'rest') { Object.assign(st, spot()); render(); } });
  phone.addEventListener('change', () => { Object.assign(st, spot()); render(); });

  render();
  const begin = () => { Object.assign(st, spot()); render(); snooze(); if (!reduce) schedule(); };
  doc.classList.contains('loading') ? (window.__onReveal ||= []).push(begin) : begin();
}
