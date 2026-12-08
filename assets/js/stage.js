// Scroll-driven 3D stage: washer (blender/washer.py → washer.glb) assembles, explodes into labelled parts, reassembles.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

// explode direction per part (three.js axes: x right, y up, z towards viewer) + stagger delay
// clean layered explode (three.js axes: x right, y up, z towards viewer): [dx, dy, dz, start, end]
// shell first (top, sides, back), then the front peels off layer by layer, drive parts slide back. Nothing crosses anything.
const EXPLODE = {
  top: [0, 1.0, 0, 0, .3], side_left: [-.95, 0, 0, .05, .35], side_right: [.95, 0, 0, .05, .35], back: [0, 0, -1.6, .1, .4],
  control_panel: [0, .62, .35, .12, .42], display: [0, .62, .35, .12, .42], knob: [0, .62, .35, .12, .42], drawer: [0, .62, .35, .12, .42],
  control_board: [0, 1.05, -.1, .18, .48],
  door: [0, 0, 1.95, .2, .55], door_glass: [0, 0, 1.95, .2, .55], door_bowl: [0, 0, 1.95, .2, .55],
  front_panel: [0, 0, 1.25, .3, .62], brand_bar: [0, 0, 1.25, .3, .62], kickplate: [0, -.08, 1.25, .3, .62],
  door_seal: [0, 0, .78, .45, .75], drum: [0, 0, .42, .55, .85], tub_back: [0, 0, -.45, .5, .8],
  bearing: [0, 0, -.85, .55, .85], pulley: [0, 0, -1.05, .58, .88], belt: [0, 0, -1.08, .6, .9], motor: [0, -.18, -1.05, .6, .9],
  damper_left: [-.35, -.25, 0, .5, .85], damper_right: [.35, -.25, 0, .5, .85],
  spring_left: [-.25, .45, 0, .5, .85], spring_right: [.25, .45, 0, .5, .85],
  drain_pump: [-.55, -.15, .15, .55, .9], drain_hose: [-.55, -.15, .15, .55, .9], feet: [0, -.18, 0, .3, .55],
};
const XR_TINT = new THREE.Color(0x7a1424);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

export async function start(stage, onProgress = () => {}) {
  const canvas = stage.querySelector('[data-washer]');
  const pin = stage.querySelector('.stage-pin');
  const layers = { hero: stage.querySelector('[data-phase=hero]'), explain: stage.querySelector('[data-phase=explain]'), done: stage.querySelector('[data-phase=done]') };
  const labels = [...stage.querySelectorAll('.lbl')];
  const steps = [...stage.querySelectorAll('[data-step]')];
  const bar = stage.querySelector('[data-bar]');

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));   // full quality on every device (2x is the visible limit)
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0e0f11);
  scene.fog = new THREE.Fog(0x0e0f11, 9, 22);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = .75;

  const camera = new THREE.PerspectiveCamera(30, 1, .1, 60);
  const key = new THREE.DirectionalLight(0xffffff, 1.7); key.position.set(-4, 6, 5); scene.add(key);
  const fill = new THREE.DirectionalLight(0xdfe6ee, .45); fill.position.set(5, 1, 4); scene.add(fill);
  const rim = new THREE.PointLight(0xc43b50, 26, 12); rim.position.set(2.6, 1.4, -2); scene.add(rim);   // behind only: edge light, no front glare
  const sweep = new THREE.SpotLight(0xffffff, 0, 14, .22, .6, 1); sweep.position.set(0, 3.5, 4.5); scene.add(sweep, sweep.target);

  // workshop floor: soft burgundy pool, contact shadow, faint grid
  const radial = (inner, outer) => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128); gr.addColorStop(0, inner); gr.addColorStop(1, outer);
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const FLOOR = -.84;
  {   // glossy workshop floor (mirror, dimmed)
    const mirror = new Reflector(new THREE.PlaneGeometry(30, 30), { textureWidth: Math.min(innerWidth, 1600) * (innerWidth < 860 ? .4 : .75), textureHeight: Math.min(innerHeight, 1000) * (innerWidth < 860 ? .4 : .75), color: 0x55585e });
    mirror.rotation.x = -Math.PI / 2; mirror.position.y = FLOOR - .004; scene.add(mirror);
    const dim = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ color: 0x0e0f11, transparent: true, opacity: .93, depthWrite: false }));
    dim.rotation.x = -Math.PI / 2; dim.position.y = FLOOR - .003; scene.add(dim);
  }
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: radial('rgba(140,35,51,.28)', 'rgba(140,35,51,0)'), transparent: true, depthWrite: false }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = FLOOR - .001; scene.add(pool);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,.85)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = FLOOR + .001; scene.add(shadow);
  const grid = new THREE.GridHelper(30, 60, 0x3a1219, 0x1d1f23); grid.position.y = FLOOR - .002;
  grid.material.transparent = true; grid.material.opacity = .55; scene.add(grid);

  // drifting glow dust
  const DUST = 220, dpos = new Float32Array(DUST * 3), dspd = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) { dpos[i * 3] = (Math.random() - .5) * 6; dpos[i * 3 + 1] = Math.random() * 3.6 - .9; dpos[i * 3 + 2] = (Math.random() - .5) * 4; dspd[i] = .05 + Math.random() * .14; }
  const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const starTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,236,238,1)'); gr.addColorStop(.18, 'rgba(235,90,108,.95)'); gr.addColorStop(.5, 'rgba(176,33,58,.35)'); gr.addColorStop(1, 'rgba(140,35,51,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();   // bright core → deep red edge
  const dust = new THREE.Points(dgeo, new THREE.PointsMaterial({ size: .045, map: starTex, transparent: true, opacity: .95, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  scene.add(dust);

  // diagnostic scan: a thin laser contour hugging the cabinet + a soft glow sleeve above it (nothing sticks out)
  const CW = 1.24, CD = 1.25, RED = 0xb0213a;
  const lineMat = new THREE.MeshBasicMaterial({ color: RED, transparent: true, depthWrite: false, toneMapped: false });
  const scanner = new THREE.Group();
  for (const [w, d, x, z] of [[CW, .008, 0, CD / 2], [CW, .008, 0, -CD / 2], [.008, CD, CW / 2, 0], [.008, CD, -CW / 2, 0]]) {
    const seg = new THREE.Mesh(new THREE.BoxGeometry(w, .006, d), lineMat); seg.position.set(x, 0, z); scanner.add(seg);
  }
  const sleeveTex = (() => { const c = document.createElement('canvas'); c.width = 4; c.height = 128; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 128, 0, 0);
    gr.addColorStop(0, 'rgba(176,33,58,.55)'); gr.addColorStop(.25, 'rgba(140,35,51,.18)'); gr.addColorStop(1, 'rgba(140,35,51,0)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; return tx; })();
  const sleeveMat = new THREE.MeshBasicMaterial({ map: sleeveTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const SH = .22;
  for (const [w, x, z, ry] of [[CW, 0, CD / 2, 0], [CW, 0, -CD / 2, 0], [CD, CW / 2, 0, Math.PI / 2], [CD, -CW / 2, 0, Math.PI / 2]]) {
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(w, SH), sleeveMat); pl.position.set(x, -SH / 2, z); pl.rotation.x = Math.PI; pl.rotation.y = ry; scanner.add(pl);
  }
  scene.add(scanner);

  // washer
  const gltf = await new GLTFLoader().loadAsync(new URL('../models/washer.glb', import.meta.url).href, (e) => { if (e.total) onProgress(.9 * e.loaded / e.total); });
  const washer = new THREE.Group(); washer.add(gltf.scene); scene.add(washer);
  const parts = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material, n = m.name;
    if (n === 'Glass') { Object.assign(m, { transparent: true, opacity: .28, depthWrite: false, roughness: .05, side: THREE.DoubleSide, envMapIntensity: .45 }); m.color.set(0x1a1d22); }
    if (n === 'Drum') Object.assign(m, { alphaTest: .5, side: THREE.DoubleSide, transparent: false });
    if (n === 'Burgundy') { m.color.set(0xd9dee5); m.emissive = new THREE.Color(0xdfe4ea); m.emissiveIntensity = 1.6; m.metalness = .6; m.roughness = .25; }   // display + bar: silver glow, like the chrome ring
    if (n === 'Stainless' || n === 'Chrome' || n === 'Alu') m.envMapIntensity = 1.3;
    if (n === 'Gloss') { m.envMapIntensity = 1.6; }
  });
  gltf.scene.children.forEach((o) => {
    const ex = EXPLODE[o.name] || [0, 0, 0, 0, 1];
    const box = new THREE.Box3().setFromObject(o);
    parts.push({ o, name: o.name, base: o.position.clone(), q0: o.quaternion.clone(), dir: new THREE.Vector3(ex[0], ex[1], ex[2]), t0: ex[3], t1: ex[4], centre: box.getCenter(new THREE.Vector3()).sub(o.position) });
  });
  const byName = Object.fromEntries(parts.map((p) => [p.name, p]));
  // burgundy glow inside the drum, seen through the door glass
  const core = new THREE.PointLight(0xc43b50, 3, 1.6); byName.drum?.o.add(core);

  // X-ray scan: the steel shell is cut away below the laser, internals glow as deep-red outlines
  renderer.localClippingEnabled = true;
  const inner = new Set();
  const SHELL = new Set(['top', 'side_left', 'side_right', 'back', 'front_panel', 'brand_bar', 'kickplate', 'control_panel', 'display', 'knob', 'drawer', 'door', 'door_glass', 'door_bowl']);
  const cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), 10);     // keeps y >= scanY (shell above the laser)
  const below = new THREE.Plane(new THREE.Vector3(0, -1, 0), 10);  // keeps y <= scanY (outlines in the revealed part)
  const xrayMat = new THREE.LineBasicMaterial({ color: 0xd0263f, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, clippingPlanes: [below] });
  for (const pt of parts) {
    const meshes = []; pt.o.traverse((m) => { if (m.isMesh) meshes.push(m); });
    for (const m of meshes) {
      if (SHELL.has(pt.name)) { m.material = m.material.clone(); m.material.clippingPlanes = [cut]; m.material.side = THREE.DoubleSide; }
      else { const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 28), xrayMat); e.renderOrder = 3; m.add(e); inner.add(m.material); }
    }
  }
  for (const m of inner) { m.userData.em0 = m.emissive.clone(); m.userData.ei0 = m.emissiveIntensity; m.userData.c0 = m.color.clone(); }

  // post-processing bloom
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .32, .5, .9); composer.addPass(bloom);
  const PHONE = innerWidth < 860 || matchMedia('(pointer: coarse)').matches;
  const BLOOM_RES = PHONE ? .5 : 1;   // glow is a soft blur: half resolution on phones looks identical, costs ~4x less

  composer.addPass(new OutputPass());

  let W = 1, H = 1, mobile = false, stTop = 0, stH = 1;
  const sizes = new Map();   // label sizes, measured once per resize (no per-frame layout reads)
  const T = { hero: 0, explain: 0, done: 0 }, HDR = 70;   // phone: top edge (px) of each text block
  const measure = () => { const pt = pin.getBoundingClientRect().top; for (const k in T) { const el = layers[k], vis = el.style.visibility; el.style.visibility = 'hidden'; T[k] = el.getBoundingClientRect().top - pt - (parseFloat(el.style.translate?.split(' ')[1]) || 0); el.style.visibility = vis; } };
  const resize = () => {
    W = pin.clientWidth; H = pin.clientHeight; mobile = W < 860; measure();
    renderer.setSize(W, H, false); composer.setSize(W, H); bloom.setSize(W * BLOOM_RES, H * BLOOM_RES);
    stTop = stage.offsetTop; stH = stage.offsetHeight; sizes.clear();
    camera.aspect = W / H; camera.fov = mobile ? 40 : 30; camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(pin); resize();

  let mx = 0, my = 0;
  addEventListener('pointermove', (e) => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(stage);

  const clock = new THREE.Clock();
  const qSpin = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1), v = new THREE.Vector3();
  let sp = 0, spin = 0, intro = 0;
  const setLayer = (el, o, y = 0) => {   // write styles only when they change
    const k = `${o.toFixed(3)}|${y.toFixed(1)}`; if (el._k === k) return; el._k = k;
    el.style.opacity = o; el.style.visibility = o < .01 ? 'hidden' : 'visible'; el.style.translate = `0 ${y.toFixed(1)}px`;
  };

  let started = false;
  function loop() {
    requestAnimationFrame(loop);
    if (!visible || document.hidden) return;
    const dt = Math.min(clock.getDelta(), .05), t = clock.elapsedTime;
    intro = Math.min(1, intro + dt / 1.6);
    const p = clamp((scrollY - stTop) / (stH - innerHeight));
    sp = lerp(sp, p, 1 - Math.pow(.02, dt));   // soft inertia: catches up in ~0.3s, never jumps

    // phases
    const out = smooth(.03, .13, sp);                        // hero text leaves
    const ex = smooth(.12, .4, sp) * (1 - smooth(.66, .82, sp)); // explode, hold, reassemble
    const exE = ex * ex * (3 - 2 * ex);
    const doneIn = smooth(.78, .88, sp);
    const fin = smooth(.76, .95, sp);

    setLayer(layers.hero, (1 - out) * intro, -out * 40);
    setLayer(layers.explain, smooth(.14, .24, sp) * (1 - smooth(.7, .78, sp)), (1 - smooth(.14, .24, sp)) * 30 - smooth(.7, .78, sp) * 30);
    setLayer(layers.done, doneIn, (1 - doneIn) * 30);
    bar.style.transform = `scaleX(${sp})`;
    const stepI = sp < .14 ? 0 : sp < .76 ? 1 : 2;
    steps.forEach((s, i) => s.classList.toggle('on', i === stepI));

    // washer placement: right of copy on desktop, above copy on mobile
    // keep the washer at a fixed share of the visible width, so it clears the copy on every screen size
    const distNow = lerp(mobile ? (W < 440 ? 13.4 : 12.4) : 6.6, mobile ? 11.6 : 10.4, exE);
    const halfW = distNow * Math.tan(camera.fov * Math.PI / 360) * camera.aspect;
    const sideX = mobile ? .5 * smooth(.1, .3, sp) * (1 - smooth(.7, .88, sp)) : halfW * (lerp(.44, .5, smooth(.1, .3, sp)) - smooth(.7, .88, sp) * .06);
    washer.position.set(lerp(mobile ? 0 : halfW * 1.3, sideX, 1 - Math.pow(1 - intro, 3)), 0, 0);
    // 3/4 view → turns to a side angle while opening so the layers read as a stack → back towards the front when fixed
    const baseRot = -.55 - .38 * smooth(.12, .4, sp) - .06 * smooth(.4, .66, sp) + .46 * smooth(.66, .82, sp) + .25 * fin + (1 - intro) * -1.4;
    const k = 1 - Math.pow(.05, dt);
    washer.rotation.y = lerp(washer.rotation.y, baseRot + mx * (.22 - exE * .14) + Math.sin(t * .4) * .03, k);
    washer.rotation.x = lerp(washer.rotation.x, .06 + my * .06, k);

    if (mobile) {
      // fit the washer into the free space between the header and the current text block
      const topPx = lerp(lerp(T.hero, T.explain, smooth(.08, .2, sp)), T.done, smooth(.74, .82, sp));
      const avail = Math.max(140, topPx - HDR - 12), tanH = Math.tan(camera.fov * Math.PI / 360);
      const size = lerp(2.05, 3.7, exE);
      const d = clamp(size * H / (avail * 2 * tanH), 5.5, 18);
      const ndc = 1 - 2 * (HDR + 6 + avail / 2) / H, ly = -ndc * d * tanH + exE * .25;
      camera.position.set(0, ly + .45, d); camera.lookAt(0, ly, 0);
    } else {
      const dist = lerp(6.6, 10.4, exE);
      camera.position.set(0, lerp(.55, 1.2, exE), dist);
      camera.lookAt(0, lerp(0, .2, exE), 0);
    }

    // parts
    spin += dt * (1.2 + exE * 2.5);
    for (const pt of parts) {
      const e = smooth(pt.t0, pt.t1, ex);   // staged: each part has its own window, eased
      pt.o.position.copy(pt.base).addScaledVector(pt.dir, e * (mobile ? .72 : 1));
      if (pt.name === 'drum' || pt.name === 'pulley') { qSpin.setFromAxisAngle(zAxis, spin); pt.o.quaternion.copy(qSpin).multiply(pt.q0); }
    }

    // scanner: sweeps in hero phase, flashes while reassembling
    const scanA = (1 - out) * intro + smooth(.72, .8, sp) * (1 - smooth(.86, .92, sp));
    // X-ray cycle: laser rises cutting the shell away (2.4s) → holds in full X-ray (0.9s) → falls rebuilding it (2.4s) → rests (1s)
    const CYC = 6.7, tc = t % CYC;
    const lv = tc < 2.4 ? smooth(0, 2.4, tc) : tc < 3.3 ? 1 : tc < 5.7 ? 1 - smooth(3.3, 5.7, tc) : 0;
    const on = scanA * (1 - smooth(0, .03, exE));                  // only while the machine is assembled
    const yBot = washer.position.y - .86, yTop = washer.position.y + .92;
    const scanY = lerp(yBot, lerp(yBot, yTop, lv), on);
    cut.constant = -scanY; below.constant = scanY;
    xrayMat.opacity = on * .9 * smooth(0, .04, lv);
    const lineOn = on * smooth(0, .03, lv) * (1 - smooth(.95, 1, lv));
    scanner.visible = lineOn > .01;
    scanner.position.set(washer.position.x, scanY, 0);
    scanner.rotation.y = washer.rotation.y;
    lineMat.opacity = lineOn; sleeveMat.opacity = lineOn * .8;
    // holographic tint on the exposed internals
    const xr = on * smooth(0, .25, lv);
    if (Math.abs(xr - (xrayMat.userData.xr ?? -1)) > .002) {
      xrayMat.userData.xr = xr;
      for (const m of inner) { if (m.name === 'Burgundy' || m.name === 'Gold') continue; m.emissive.copy(m.userData.em0).lerp(XR_TINT, xr); m.emissiveIntensity = lerp(m.userData.ei0 || 0, .7, xr); m.color.copy(m.userData.c0).multiplyScalar(1 - .82 * xr); }
    }
    rim.position.x = washer.position.x + 2.6 * Math.cos(t * .45); rim.position.z = -2 + .8 * Math.sin(t * .45);
    // light sweep across the steel every few seconds
    const sw = (t % 6) / 6; sweep.intensity = 60 * Math.sin(Math.PI * clamp(sw * 2.2)) ** 2;
    sweep.position.x = washer.position.x + lerp(-3, 3, clamp(sw * 2.2)); sweep.target.position.set(washer.position.x, 0, 0);
    core.intensity = 2.4 + Math.sin(t * 2.2) * .8 + exE * 2;
    // dust drifts up and wraps
    for (let i = 0; i < DUST; i++) { let y = dpos[i * 3 + 1] + dspd[i] * dt; if (y > 2.7) y = -.9; dpos[i * 3 + 1] = y; dpos[i * 3] += Math.sin(t * .3 + i) * .0008; }
    dgeo.attributes.position.needsUpdate = true; dust.position.x = washer.position.x * .6;
    pool.position.x = shadow.position.x = washer.position.x;
    shadow.material.opacity = 1 - exE * .6;

    washer.updateMatrixWorld();
    // labels follow parts on screen
    const la = smooth(.32, .42, sp) * (1 - smooth(.62, .68, sp));
    const cx = new THREE.Vector3().setFromMatrixPosition(washer.matrixWorld).project(camera).x;
    // place labels at their parts, then push apart any that overlap on the same side
    const placed = [];
    for (const el of labels) {
      const pt = byName[el.dataset.part]; if (!pt) continue;
      if (la < .001) { if (el._vis !== 0) { el.style.opacity = 0; el._vis = 0; } continue; }
      let sz = sizes.get(el); if (!sz) { sz = [el.offsetWidth, el.offsetHeight]; sizes.set(el, sz); } if (!sz[0]) continue;
      v.copy(pt.centre).add(pt.o.position).applyMatrix4(gltf.scene.matrixWorld).project(camera);
      const left = v.x < cx, w = sz[0], h = sz[1];
      const x = (v.x * .5 + .5) * W, y = (-v.y * .5 + .5) * H;
      placed.push({ el, left, w, h, x: Math.min(W - w - 6, Math.max(6, left ? x - w + 5 : x - 5)), y: y - h / 2, y0: y - h / 2 });
    }
    for (const side of [true, false]) {
      const col = placed.filter((q) => q.left === side).sort((a, b) => a.y - b.y);
      for (let i = 1; i < col.length; i++) { const min = col[i - 1].y + col[i - 1].h + 6; if (col[i].y < min) col[i].y = min; }
    }
    for (const q of placed) {
      q.el.classList.toggle('left', q.left);
      q.el.style.setProperty('--dy', `${(q.y0 - q.y).toFixed(1)}px`);
      q.el.style.transform = `translate3d(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px, 0)`;
      q.el.style.opacity = la; q.el._vis = 1;
    }
    composer.render();
  }

  // warm up: compile every shader and render a few frames before revealing, so nothing pops or stutters
  onProgress(.93);
  await renderer.compileAsync(scene, camera);
  for (let i = 0; i < 3; i++) { composer.render(); await new Promise(requestAnimationFrame); }
  onProgress(1);
  return () => { clock.getDelta(); intro = 0; started = true; loop(); };
}
