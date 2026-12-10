import * as THREE from 'three';

/* =========================================================
   Meet Me in the Hills — 3D edition
   ========================================================= */

const $ = id => document.getElementById(id);
const canvas = $('view');
const PI = Math.PI;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = k => { k = clamp(k); return k * k * (3 - 2 * k); };
const easeInOut = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
const angleLerp = (a, b, k) => { let d = ((b - a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; return a + d * k; };
const isPhone = matchMedia('(pointer: coarse)').matches;

/* ---------- renderer ---------- */
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, isPhone ? 1.75 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(52, 1, .1, 1600);
const outdoor = new THREE.Group();
const indoor = new THREE.Group();
scene.add(outdoor, indoor);

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = camera.aspect < .8 ? 62 : 52;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
visualViewport?.addEventListener('resize', resize);
resize();

/* ---------- helpers ---------- */
const matCache = new Map();
function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: .8, ...o }));
  return matCache.get(key);
}
function mesh(geo, material, parent, x = 0, y = 0, z = 0, shadow = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = shadow; m.receiveShadow = true;
  parent?.add(m);
  return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
function rand(seed) { const v = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); }
const glowTex = canvasTex(128, 128, (g, w) => {
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, '#ffffffff'); r.addColorStop(.35, '#ffffff88'); r.addColorStop(1, '#ffffff00');
  g.fillStyle = r; g.fillRect(0, 0, w, w);
});

/* ---------- time / tweens ---------- */
let now = performance.now();
const jobs = new Set();
function tween(ms, fn, ease = easeInOut) {
  return new Promise(res => { const j = { t0: now, ms, fn, ease, res }; jobs.add(j); fn(ease(0)); });
}
const wait = ms => tween(ms, () => {}, k => k);
function runJobs() {
  for (const j of [...jobs]) {
    const k = clamp((now - j.t0) / j.ms);
    j.fn(j.ease(k));
    if (k >= 1) { jobs.delete(j); j.res(); }
  }
}

/* ---------- UI ---------- */
const ui = {
  dialogue: $('dialogue'), speaker: $('speaker'), line: $('line'), goal: $('goal'),
  action: $('action'), controls: $('controls'), location: $('location'), skip: $('skip'), fade: $('fade')
};
let typing = null;
function say(who, text, hold) {
  return new Promise(res => {
    clearInterval(typing?.timer);
    ui.dialogue.hidden = false;
    ui.speaker.textContent = who;
    ui.line.textContent = '';
    let i = 0;
    const chars = Array.from(text);
    const done = () => {
      clearInterval(typing.timer); ui.line.textContent = text;
      setTimeout(res, hold ?? Math.max(1400, text.length * 45));
    };
    typing = { timer: setInterval(() => { ui.line.textContent = chars.slice(0, ++i).join(''); if (i >= chars.length) done(); }, 28) };
  });
}
const hush = () => { clearInterval(typing?.timer); ui.dialogue.hidden = true; };
ui.goal.addEventListener('click', () => { if (ui.goal.classList.contains('tap')) ui.action.click(); });
const goal = t => { ui.goal.hidden = !t; ui.goal.textContent = t || ''; };
const place = t => { ui.location.textContent = t; };
async function fadeOut() { ui.fade.classList.add('on'); await wait(650); }
async function fadeIn() { ui.fade.classList.remove('on'); await wait(400); }

/* ---------- audio ---------- */
let ac;
function audioCtx() {
  if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (A) ac = new A(); }
  if (ac?.state === 'suspended') ac.resume().catch(() => {});
  return ac;
}
function tone(freq, start, dur, type = 'sine', vol = .15) {
  const a = audioCtx(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime + start;
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + dur + .05);
}
const sfx = {
  bell() { tone(784, 0, 1.2, 'sine', .22); tone(1568, 0, .6, 'sine', .05); tone(622, .55, 1.6, 'sine', .22); tone(1244, .55, .7, 'sine', .05); },
  click() { tone(180, 0, .08, 'square', .06); tone(90, .03, .1, 'square', .05); },
  thud() { tone(70, 0, .25, 'sine', .3); tone(110, 0, .12, 'triangle', .1); },
  chime() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * .11, .5, 'sine', .1)); },
  woof() { tone(260, 0, .12, 'sawtooth', .07); tone(200, .14, .14, 'sawtooth', .07); },
  creak() { const a = audioCtx(); if (!a) return; const o = a.createOscillator(), g = a.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(140, a.currentTime); o.frequency.linearRampToValueAtTime(95, a.currentTime + 1.4); g.gain.setValueAtTime(.0001, a.currentTime); g.gain.linearRampToValueAtTime(.018, a.currentTime + .2); g.gain.linearRampToValueAtTime(.0001, a.currentTime + 1.5); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 1.6); }
};
const engine = {
  on() {
    const a = audioCtx(); if (!a || this.o) return;
    this.o = a.createOscillator(); this.o2 = a.createOscillator();
    this.f = a.createBiquadFilter(); this.g = a.createGain();
    this.o.type = 'sawtooth'; this.o2.type = 'square'; this.f.type = 'lowpass'; this.f.frequency.value = 320;
    this.g.gain.value = 0;
    this.o.connect(this.f); this.o2.connect(this.f); this.f.connect(this.g).connect(a.destination);
    this.o.start(); this.o2.start();
    this.g.gain.linearRampToValueAtTime(.05, a.currentTime + .6);
  },
  set(speed) { if (!this.o) return; const f = 38 + speed * 3.2; this.o.frequency.value = f; this.o2.frequency.value = f * .5; this.f.frequency.value = 260 + speed * 18; },
  off() { if (!this.o) return; const a = ac; this.g.gain.linearRampToValueAtTime(0, a.currentTime + .5); const o = this.o, o2 = this.o2; setTimeout(() => { o.stop(); o2.stop(); }, 700); this.o = null; }
};

const song = new Audio('assets/media/listening.mp3');
song.preload = 'auto';
let analyser, freqData, songGain;
function routeSong() {
  if (analyser || !ac || ac.state !== 'running') return;
  try {
    const src = ac.createMediaElementSource(song);
    analyser = ac.createAnalyser(); analyser.fftSize = 256;
    freqData = new Uint8Array(analyser.frequencyBinCount);
    songGain = ac.createGain();
    src.connect(analyser); analyser.connect(songGain); songGain.connect(ac.destination);
  } catch { analyser = null; }
}
function songVolume(v) { song.volume = clamp(v); if (songGain) songGain.gain.value = clamp(v); }
function musicLevel(t) {
  if (analyser && !song.paused) {
    analyser.getByteFrequencyData(freqData);
    let bass = 0, mid = 0;
    for (let i = 1; i < 8; i++) bass += freqData[i];
    for (let i = 10; i < 40; i++) mid += freqData[i];
    return { bass: bass / (7 * 255), mid: mid / (30 * 255) };
  }
  const beat = Math.pow(Math.max(0, Math.sin(t * .0068)), 6);
  return { bass: song.paused ? 0 : .35 + beat * .5, mid: .4 + .2 * Math.sin(t * .002) };
}

/* ---------- input ---------- */
const input = { x: 0, y: 0, keys: new Set(), stick: { id: null, x: 0, y: 0 } };
const keyDir = { ArrowUp: [0, -1], KeyW: [0, -1], ArrowDown: [0, 1], KeyS: [0, 1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
const stickEl = $('stick');
function stickMove(e) {
  if (e.pointerId !== input.stick.id) return;
  const r = stickEl.getBoundingClientRect();
  let dx = (e.clientX - r.left - r.width / 2) / (r.width * .38);
  let dy = (e.clientY - r.top - r.height / 2) / (r.height * .38);
  const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
  input.stick.x = dx; input.stick.y = dy;
  stickEl.style.setProperty('--x', dx * 36 + 'px'); stickEl.style.setProperty('--y', dy * 36 + 'px');
}
function stickEnd(e) {
  if (e.pointerId !== input.stick.id) return;
  input.stick = { id: null, x: 0, y: 0 };
  stickEl.style.setProperty('--x', '0px'); stickEl.style.setProperty('--y', '0px');
}
stickEl.addEventListener('pointerdown', e => { e.preventDefault(); input.stick.id = e.pointerId; stickEl.setPointerCapture(e.pointerId); stickMove(e); });
stickEl.addEventListener('pointermove', stickMove);
['pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => stickEl.addEventListener(t, stickEnd));
addEventListener('keydown', e => {
  if (keyDir[e.code]) { input.keys.add(e.code); e.preventDefault(); }
  if (['Space', 'Enter', 'KeyE'].includes(e.code) && !ui.action.hidden) { e.preventDefault(); ui.action.click(); }
});
addEventListener('keyup', e => input.keys.delete(e.code));
addEventListener('blur', () => input.keys.clear());
function readInput() {
  let x = input.stick.x, y = input.stick.y;
  for (const k of input.keys) { x += keyDir[k][0]; y += keyDir[k][1]; }
  const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  input.x = Math.abs(x) < .12 ? 0 : x; input.y = Math.abs(y) < .12 ? 0 : y;
}

/* =========================================================
   CHARACTERS
   ========================================================= */
function limb(parent, r, len, material, x = 0, y = 0, z = 0) {
  const joint = new THREE.Group(); joint.position.set(x, y, z); parent.add(joint);
  const m = mesh(new THREE.CapsuleGeometry(r, len, 4, 10), material, joint, 0, -len / 2 - r * .3, 0);
  const end = new THREE.Group(); end.position.y = -len - r * .6; joint.add(end);
  return { joint, end, mesh: m };
}

function makeHuman(o) {
  const root = new THREE.Group();
  const skin = mat(o.skin, { roughness: .6 }), top = mat(o.top, { roughness: .85 }), bottom = mat(o.bottom), shoe = mat(o.shoes, { roughness: .5 }), hair = mat(o.hair, { roughness: .55 });
  const body = new THREE.Group(); body.scale.setScalar(o.scale || 1); root.add(body);
  const pelvis = new THREE.Group(); pelvis.position.y = .93; body.add(pelvis);
  mesh(new THREE.CapsuleGeometry(.115, .06, 4, 10), bottom, pelvis).rotation.z = PI / 2;
  const legs = [1, -1].map(s => {
    const thigh = limb(pelvis, .075, .36, bottom, .095 * s, -.02, 0);
    const shin = limb(thigh.end, .058, .36, bottom);
    const foot = mesh(box(.1, .07, .24), shoe, shin.end, 0, -.02, .05);
    return { hip: thigh.joint, knee: shin.joint, foot };
  });
  const spine = new THREE.Group(); spine.position.y = .06; pelvis.add(spine);
  const torso = mesh(new THREE.CapsuleGeometry(.15, .26, 4, 12), top, spine, 0, .22, 0);
  torso.scale.set(1.12, 1, .72);
  if (o.hem) {
    const t = mesh(new THREE.CylinderGeometry(.165, .19, .2, 16, 1, true), mat(o.top, { roughness: .85, side: THREE.DoubleSide }), spine, 0, .0, 0);
    t.scale.z = .78;
  }
  const chest = new THREE.Group(); chest.position.y = .42; spine.add(chest);
  if (o.hood) {
    const hood = mesh(new THREE.TorusGeometry(.105, .045, 8, 18), top, chest, 0, 0, 0);
    hood.rotation.x = 1.2;
    hood.position.set(0, .06, -.07);
  }
  const arms = [1, -1].map(s => {
    const upper = limb(chest, .052, .23, o.sleeves === 'short' ? skin : top, .21 * s, 0, 0);
    if (o.sleeves === 'short') mesh(new THREE.CapsuleGeometry(.062, .08, 4, 10), top, upper.joint, 0, -.06, 0);
    const fore = limb(upper.end, .045, .21, skin);
    mesh(new THREE.SphereGeometry(.05, 10, 8), skin, fore.end, 0, .01, 0);
    const hand = new THREE.Group(); hand.position.y = -.02; fore.end.add(hand);
    if (o.watch && s === 1) {
      mesh(new THREE.CylinderGeometry(.05, .05, .035, 14), mat('#151515', { roughness: .3, metalness: .5 }), fore.joint, 0, -.2, 0, false);
      mesh(new THREE.CylinderGeometry(.03, .03, .012, 14), mat('#2a2a2a', { metalness: .8, roughness: .2 }), fore.joint, 0, -.2, .045, false).rotation.x = PI / 2;
    }
    upper.joint.rotation.z = .08 * s;
    return { shoulder: upper.joint, elbow: fore.joint, hand };
  });
  mesh(new THREE.CylinderGeometry(.045, .055, .1, 10), skin, chest, 0, .08, 0);
  const head = new THREE.Group(); head.position.y = .19; chest.add(head);
  const skull = mesh(new THREE.SphereGeometry(.115, 20, 16), skin, head, 0, .04, 0);
  skull.scale.set(...(o.face || [.9, 1.05, .95]));
  let eyes = [];
  if (o.photo) {
    const tex = new THREE.TextureLoader().load(o.photo); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const fm = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: .7, depthWrite: false });
    const f = mesh(new THREE.SphereGeometry(.1185, 32, 24, PI / 2 - 1.05, 2.1, PI * .1, PI * .8), fm, head, 0, .035, .003, false);
    f.scale.copy(skull.scale); f.renderOrder = 2;
  } else {
  mesh(new THREE.SphereGeometry(.018, 8, 6), skin, head, 0, .03, .11);
  eyes = [1, -1].map(s => mesh(new THREE.SphereGeometry(.014, 8, 6), mat('#1a1210', { roughness: .2 }), head, .038 * s, .06, .098, false));
  [1, -1].forEach(s => mesh(box(.04, .008, .01), hair, head, .04 * s, .09, .1, false));
  if (o.smile) {
    const sm = mesh(new THREE.TorusGeometry(.03, .007, 6, 14, PI), mat('#8c3a3a'), head, 0, -.005, .104, false); sm.rotation.z = PI;
    mesh(box(.045, .012, .006), mat('#fbf6ee'), head, 0, -.02, .106, false);
  } else mesh(box(.04, .008, .01), mat('#7c3e3a'), head, 0, -.015, .104, false);
  if (o.beard) {
    const b = mesh(new THREE.SphereGeometry(.121, 18, 12, 0, PI * 2, PI * .66, PI * .34), hair, head, 0, .04, .004);
    b.scale.set(.93, 1.08, .99);
    mesh(box(.07, .014, .014), hair, head, 0, .0, .112, false);
    mesh(box(.035, .008, .01), mat('#6e3a33'), head, 0, -.018, .122, false);
  }
  }
  const cap = mesh(new THREE.SphereGeometry(.125, 20, 12, 0, PI * 2, 0, PI * (o.photo ? .2 : .55)), hair, head, 0, .05, -.012);
  cap.scale.set(.95, 1.05, 1.02);
  if (o.photo) {
    // hair around the sides and back, leaving the face open
    const wrap = mesh(new THREE.SphereGeometry(.125, 20, 12, PI / 2 + 1.0, PI * 2 - 2.0, 0, PI * .6), hair, head, 0, .05, -.012);
    wrap.scale.set(.95, 1.05, 1.02);
  }
  if (o.longHair) {
    // long, straight, middle-parted, with lighter golden-brown ends
    const tips = mat(o.hairTips || o.hair, { roughness: .55 });
    const back = mesh(new THREE.CapsuleGeometry(.09, .3, 4, 12), hair, head, 0, -.12, -.075);
    back.scale.set(1.35, 1, .5);
    const backTip = mesh(new THREE.CapsuleGeometry(.085, .16, 4, 12), tips, head, 0, -.4, -.08);
    backTip.scale.set(1.3, 1, .45);
    [1, -1].forEach(s => {
      const strand = mesh(new THREE.CapsuleGeometry(.032, .2, 4, 8), hair, head, .095 * s, -.06, .035); strand.rotation.z = .08 * s;
      const tip = mesh(new THREE.CapsuleGeometry(.03, .14, 4, 8), tips, head, .108 * s, -.27, .045); tip.rotation.z = .1 * s;
    });
    mesh(box(.006, .004, .1), skin, head, 0, .165, .02, false);
  } else if (o.curly) {
    for (let i = 0; i < 26; i++) {
      const th = rand(i * 3.7) * PI * 2, ph = rand(i * 9.1) * 1.05;
      const r = .128 + rand(i) * .012;
      const z = Math.cos(th) * Math.sin(ph) * r;
      mesh(new THREE.SphereGeometry(.036 + rand(i * 5) * .014, 8, 6), hair, head, Math.sin(th) * Math.sin(ph) * r * .95, .06 + Math.cos(ph) * r, z < -.02 ? z : z * .55 - .005);
    }
    for (let i = 0; i < 5; i++) mesh(new THREE.SphereGeometry(.03, 8, 6), hair, head, -.06 + i * .03, .14 - Math.abs(i - 2) * .008, .085 + rand(i) * .01, false);
  } else {
    mesh(box(.2, .05, .06), hair, head, 0, .12, .05).rotation.x = -.3;
  }
  const a = {
    root, body, pelvis, spine, chest, head, legs, arms, eyes,
    heading: 0, targetHeading: 0, walk: 0, phase: 0, sit: 0, seatY: .45,
    lean: 0, offer: 0, behind: 0, reach: 0, hold: 0, cup: 0, sip: 0, bow: 0, look: 0,
    goal: null, follow: null, outdoors: true, blink: 2
  };
  root.traverse(m => { if (m.isMesh) m.castShadow = true; });
  return a;
}

function poseHuman(a, dt, t) {
  const w = a.walk, s = a.sit, ph = a.phase, sw = Math.sin(ph), cw = Math.cos(ph);
  const [L, R] = a.legs, [AL, AR] = a.arms;
  const breathe = Math.sin(t * .0017) * .012;
  L.hip.rotation.x = lerp(-sw * .48 * w, -1.36, s);
  R.hip.rotation.x = lerp(sw * .48 * w, -1.36, s);
  L.hip.rotation.z = lerp(0, .07, s); R.hip.rotation.z = lerp(0, -.07, s);
  L.knee.rotation.x = lerp((.06 + Math.max(0, cw) * .85) * w, 1.42, s);
  R.knee.rotation.x = lerp((.06 + Math.max(0, -cw) * .85) * w, 1.42, s);
  L.foot.rotation.x = R.foot.rotation.x = lerp(0, .05, s);
  const bob = (1 - Math.abs(sw)) * .03 * w;
  a.pelvis.position.y = lerp(.93 + bob - .02 * w, a.seatY / (a.body.scale.y) + .06, s);
  a.pelvis.rotation.y = sw * .08 * w;
  a.spine.rotation.x = lerp(.04 * w, -.06, s) + a.lean + a.bow * .32 + breathe;
  a.chest.rotation.y = -sw * .1 * w;
  a.head.rotation.y = a.look;
  a.head.rotation.x = -a.bow * .15 + (a.sip > 0 ? -a.sip * .25 : 0);
  // arms base
  let ls = lerp(sw * .42 * w, -.4, s), rs = lerp(-sw * .42 * w, -.4, s);
  let le = lerp(-.18 - .25 * w, -.95, s), re = le;
  // left arm: cup
  if (a.cup) { ls = lerp(ls, -.35 - a.sip * .5, a.cup); le = lerp(le, -1.75 - a.sip * .4, a.cup); }
  // right arm overlays
  if (a.behind) { rs = lerp(rs, .5, a.behind); re = lerp(re, -1.5, a.behind); }
  if (a.offer) { rs = lerp(rs, -1.2, a.offer); re = lerp(re, -.3, a.offer); }
  if (a.reach) { rs = lerp(rs, -1.05, a.reach); re = lerp(re, -.45, a.reach); }
  if (a.hold) { rs = lerp(rs, -.45, a.hold); re = lerp(re, -1.55, a.hold); }
  AL.shoulder.rotation.x = ls; AR.shoulder.rotation.x = rs;
  AL.elbow.rotation.x = le; AR.elbow.rotation.x = re;
  AR.shoulder.rotation.z = -.08 - a.behind * .15 + a.offer * .1;
  AL.shoulder.rotation.z = .08 + (a.cup ? .05 : 0);
  // blink
  a.blink -= dt;
  const closed = a.blink < .12;
  if (a.blink < 0) a.blink = 2 + Math.random() * 3;
  a.eyes.forEach(e => { e.scale.y = closed ? .15 : 1; });
  a.root.rotation.y = a.heading;
}

function makeDog() {
  const root = new THREE.Group();
  const fur = mat('#e8c48e', { roughness: 1 }), dark = mat('#151010', { roughness: .3 }), white = mat('#f4e4c6', { roughness: 1 });
  const body = new THREE.Group(); body.scale.setScalar(.82); root.add(body);
  const torso = mesh(new THREE.CapsuleGeometry(.15, .3, 4, 12), fur, body, 0, .38, 0); torso.rotation.x = PI / 2;
  mesh(new THREE.SphereGeometry(.1, 10, 8), white, body, 0, .34, .17).scale.set(1, .9, .8);
  const head = new THREE.Group(); head.position.set(0, .52, .27); body.add(head);
  mesh(new THREE.SphereGeometry(.135, 16, 14), fur, head).scale.set(1, .95, 1);
  mesh(new THREE.SphereGeometry(.12, 12, 10), fur, body, 0, .43, .12).scale.set(1.15, 1, 1);
  const ptex = new THREE.TextureLoader().load('assets/faces/pixel.png'); ptex.colorSpace = THREE.SRGBColorSpace;
  const pf = mesh(new THREE.SphereGeometry(.14, 28, 20, PI / 2 - 1.0, 2.0, PI * .12, PI * .76), new THREE.MeshStandardMaterial({ map: ptex, transparent: true, roughness: .9, depthWrite: false }), head, 0, 0, .004, false);
  pf.scale.set(1, .95, 1); pf.renderOrder = 2;
  void dark; void white;
  [1, -1].forEach(s => {
    const ear = mesh(new THREE.SphereGeometry(.055, 10, 8), mat('#cf9a5a', { roughness: 1 }), head, .115 * s, -.02, -.01);
    ear.scale.set(.45, 1.25, .9); ear.rotation.z = .25 * s;
  });
  const tail = new THREE.Group(); tail.position.set(0, .45, -.25); body.add(tail);
  mesh(new THREE.CapsuleGeometry(.025, .2, 4, 6), fur, tail, 0, .1, 0);
  tail.rotation.x = -.7;
  const legs = [[.08, .17], [-.08, .17], [.08, -.17], [-.08, -.17]].map(([x, z]) => limb(body, .035, .2, fur, x, .3, z).joint);
  root.traverse(m => { if (m.isMesh) m.castShadow = true; });
  return { root, body, head, tail, legs, heading: 0, targetHeading: 0, walk: 0, phase: 0, sit: 0, goal: null, follow: null, outdoors: true, dog: true, bark: 0 };
}
function poseDog(d, dt, t) {
  const w = d.walk, sw = Math.sin(d.phase * 1.6);
  d.legs[0].rotation.x = sw * .6 * w; d.legs[3].rotation.x = sw * .6 * w;
  d.legs[1].rotation.x = -sw * .6 * w; d.legs[2].rotation.x = -sw * .6 * w;
  d.legs[2].rotation.x += d.sit * -1.3; d.legs[3].rotation.x += d.sit * -1.3;
  d.body.rotation.x = -d.sit * .35;
  d.body.position.y = -d.sit * .08 + Math.abs(sw) * .02 * w;
  d.tail.rotation.z = Math.sin(t * .02) * (.4 + .3 * (1 - w));
  d.head.rotation.x = d.sit * .3 + Math.sin(t * .003) * .05 - d.bark * .3;
  d.root.rotation.y = d.heading;
}

function makeRose() {
  const g = new THREE.Group();
  const stem = mat('#2f6b2a');
  mesh(new THREE.CylinderGeometry(.006, .007, .4, 6), stem, g, 0, .12, 0);
  [-1, 1].forEach((s, i) => { const leaf = mesh(new THREE.SphereGeometry(.025, 8, 6), mat('#3f8a35'), g, .022 * s, .06 + i * .08, 0); leaf.scale.set(1.6, .4, .8); leaf.rotation.z = .6 * s; });
  const bloom = new THREE.Group(); bloom.position.y = .34; g.add(bloom);
  const red = mat('#b3122e', { roughness: .45 }), deep = mat('#7d0b20', { roughness: .45 });
  mesh(new THREE.ConeGeometry(.022, .03, 6), mat('#3f8a35'), bloom, 0, -.02, 0).rotation.x = PI;
  for (let i = 0; i < 9; i++) {
    const p = mesh(new THREE.SphereGeometry(.028 - i * .0015, 10, 8), i % 2 ? deep : red, bloom, Math.cos(i * 2.4) * .014, .012 + i * .003, Math.sin(i * 2.4) * .014);
    p.scale.set(1, 1.2, .55); p.rotation.y = i * 2.4; p.rotation.x = .3;
  }
  return g;
}

/* =========================================================
   CAR
   ========================================================= */
function makeCar() {
  const car = new THREE.Group();
  const paint = mat('#9e1f2b', { metalness: .55, roughness: .32 });
  const glass = new THREE.MeshStandardMaterial({ color: '#1d2a33', metalness: .3, roughness: .08, transparent: true, opacity: .55 });
  const trim = mat('#1b1b1e', { roughness: .5 });
  const chrome = mat('#cfd3d6', { metalness: .9, roughness: .2 });
  const extrude = (pts, depth, material, xCenter) => {
    const s = new THREE.Shape(); pts.forEach(([z, y], i) => i ? s.lineTo(z, y) : s.moveTo(z, y));
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: .05, bevelSize: .05, bevelSegments: 3 });
    g.translate(0, 0, -depth / 2); g.rotateY(-PI / 2);
    const m = mesh(g, material, car, xCenter, 0, 0); return m;
  };
  extrude([[-2.05, .32], [-2.1, .62], [-2.0, .95], [-1.2, 1.02], [1.1, 1.02], [1.75, .9], [2.12, .72], [2.1, .38], [1.95, .3]], 1.66, paint, 0);
  extrude([[-1.55, 1.0], [-1.25, 1.38], [-.95, 1.44], [.45, 1.44], [.75, 1.38], [1.15, 1.0]], 1.5, glass, 0);
  mesh(box(1.42, .06, 1.35), paint, car, 0, 1.47, -.25);
  [[-.73], [.73]].forEach(([x]) => { mesh(box(.06, .45, .08), paint, car, x, 1.22, .5).rotation.x = -.5; mesh(box(.06, .4, .07), paint, car, x, 1.22, -.42); });
  mesh(box(1.7, .16, .12), trim, car, 0, .38, 2.12);
  mesh(box(1.7, .16, .12), trim, car, 0, .38, -2.1);
  mesh(box(.9, .14, .04), chrome, car, 0, .62, 2.17);
  const lights = {};
  [1, -1].forEach(s => {
    mesh(box(.36, .12, .05), new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#fff1c8', emissiveIntensity: 2 }), car, .62 * s, .7, 2.13, false);
    lights[s] = mesh(box(.34, .1, .05), new THREE.MeshStandardMaterial({ color: '#600', emissive: '#ff2020', emissiveIntensity: .6 }), car, .64 * s, .74, -2.12, false);
  });
  const wheels = [];
  [[.8, 1.32], [-.8, 1.32], [.8, -1.3], [-.8, -1.3]].forEach(([x, z], i) => {
    const hub = new THREE.Group(); hub.position.set(x, .35, z); car.add(hub);
    const spin = new THREE.Group(); hub.add(spin);
    mesh(new THREE.CylinderGeometry(.35, .35, .24, 22), mat('#141414', { roughness: .9 }), spin).rotation.z = PI / 2;
    mesh(new THREE.CylinderGeometry(.21, .21, .25, 12), chrome, spin).rotation.z = PI / 2;
    wheels.push({ hub, spin, front: i < 2 });
  });
  // interior (seats + wheel) visible through glass; driver on the right (-X)
  const seatMat = mat('#3b2b24');
  [-.38, .38].forEach(x => { mesh(box(.5, .14, .5), seatMat, car, x, .5, -.15); mesh(box(.5, .62, .14), seatMat, car, x, .85, -.42).rotation.x = -.15; });
  mesh(box(1.5, .2, .4), trim, car, 0, .95, .78);
  const sw = mesh(new THREE.TorusGeometry(.17, .025, 8, 20), trim, car, -.38, 1.0, .5); sw.rotation.x = -.5;
  // driver door (right side) with hinge at the front edge
  const opening = mesh(new THREE.PlaneGeometry(1.05, .62), mat('#120d0b'), car, -.885, .7, .2, false);
  opening.rotation.y = -PI / 2;
  const door = new THREE.Group(); door.position.set(-.9, 0, .75); car.add(door);
  mesh(box(.07, .66, 1.1), paint, door, -.01, .68, -.55);
  const dw = mesh(box(.04, .4, .95), glass, door, .01, 1.2, -.52, false); dw.rotation.x = .04;
  mesh(box(.04, .04, .16), chrome, door, -.06, .86, -.85);
  car.userData = { door, wheels, brake: lights };
  return car;
}

/* =========================================================
   OUTDOOR WORLD
   ========================================================= */
const SUN_DIR = new THREE.Vector3(-.55, .28, .78).normalize();
const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { sun: { value: SUN_DIR } },
  vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec3 v; uniform vec3 sun;
    void main(){ float h = v.y;
      vec3 top = vec3(.20,.27,.45), mid = vec3(.92,.62,.50), hor = vec3(1.,.78,.56), gnd = vec3(.48,.46,.44);
      vec3 c = mix(hor, mid, smoothstep(.0,.12,h)); c = mix(c, top, smoothstep(.12,.6,h)); c = mix(c, gnd, smoothstep(0.,-.08,h));
      float s = max(dot(v, sun), 0.);
      c += vec3(1.,.72,.42)*pow(s,6.)*.45 + vec3(1.,.9,.7)*pow(s,350.)*3.;
      gl_FragColor = vec4(c,1.); }`
}));
outdoor.add(sky);
const sunLight = new THREE.DirectionalLight('#ffd2a1', 2.6);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(isPhone ? 1024 : 2048, isPhone ? 1024 : 2048);
Object.assign(sunLight.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 160 });
sunLight.shadow.bias = -.0004; sunLight.shadow.normalBias = .03;
const hemi = new THREE.HemisphereLight('#ffd9b8', '#3d4a35', 1.1);
outdoor.add(sunLight, sunLight.target, hemi);
const outdoorFog = new THREE.Fog('#f3c296', 70, 680);

// road curve (finishes heading +Z at the cottage)
const roadPts = [[0, 0, -20], [0, 0, 0], [0, 0, 30], [18, 1.5, 80], [-12, 4, 140], [-38, 7, 200], [-6, 10, 260], [26, 12.5, 320], [10, 14, 375], [0, 15, 410], [0, 15, 440], [0, 15, 452]];
const road = new THREE.CatmullRomCurve3(roadPts.map(([x, y, z]) => new THREE.Vector3(x, y, z)), false, 'centripetal');
const ROAD_LEN = road.getLength();
const PARK_S = ROAD_LEN - 12;
const samples = Array.from({ length: 320 }, (_, i) => road.getPointAt(i / 319));
const HOME = road.getPointAt(PARK_S / ROAD_LEN).clone();
const START = road.getPointAt(20 / ROAD_LEN).clone();

function noiseHill(x, z) {
  return 9 + 8 * Math.sin(x * .021 + 1) * Math.cos(z * .017) + 4.5 * Math.sin(x * .052 + z * .033) + 2.2 * Math.sin(z * .09 - x * .041) + Math.max(0, Math.hypot(x, z - 225) - 230) * .35;
}
function groundY(x, z) {
  let best = 1e12, by = 0;
  for (const s of samples) { const d = (x - s.x) ** 2 + (z - s.z) ** 2; if (d < best) { best = d; by = s.y; } }
  const d = Math.sqrt(best);
  const dh = Math.hypot(x - HOME.x + 2, z - HOME.z - 10);
  const ds = Math.hypot(x - START.x, z - START.z);
  let m = smooth((d - 9) / 38) * smooth((dh - 22) / 28) * smooth((ds - 12) / 20);
  if (dh < 30) by = lerp(HOME.y, by, smooth((dh - 14) / 16));
  return by + Math.max(0, noiseHill(x, z)) * m - .06;
}

function buildTerrain() {
  const size = 900, seg = isPhone ? 130 : 170;
  const g = new THREE.PlaneGeometry(size, size, seg, seg); g.rotateX(-PI / 2); g.translate(0, 0, 225);
  const pos = g.attributes.position, col = [];
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = groundY(x, z);
    pos.setY(i, y);
    const n = rand(Math.floor(x / 3) * 7 + Math.floor(z / 3) * 13);
    c.setHSL(.22 + n * .05, .38 + n * .1, .2 + n * .05 + clamp((y - 10) / 80) * .08);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95 }), outdoor, 0, 0, 0, false);
  m.receiveShadow = true;
}

function ribbon(width, yOff, material, vScale) {
  const N = 420, P = [], UV = [], I = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, p = road.getPointAt(u), t = road.getTangentAt(u);
    const n = new THREE.Vector3(t.z, 0, -t.x).normalize();
    [1, -1].forEach(s => { P.push(p.x + n.x * width / 2 * s, p.y + yOff, p.z + n.z * width / 2 * s); UV.push(s > 0 ? 0 : 1, u * ROAD_LEN / vScale); });
    if (i < N) { const a = i * 2; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  g.setIndex(I); g.computeVertexNormals();
  const m = mesh(g, material, outdoor, 0, 0, 0, false); m.receiveShadow = true;
}
function buildRoad() {
  const asphalt = canvasTex(128, 512, (g, w, h) => {
    g.fillStyle = '#3d4044'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${rand(i) > .5 ? 255 : 0},${rand(i) > .5 ? 255 : 0},${rand(i) > .5 ? 255 : 0},.06)`; g.fillRect(rand(i * 3) * w, rand(i * 7) * h, 2, 2); }
    g.fillStyle = '#e8e2d0'; g.fillRect(5, 0, 4, h); g.fillRect(w - 9, 0, 4, h);
    g.fillStyle = '#f0c95a'; g.fillRect(w / 2 - 3, 0, 6, h * .45);
  });
  asphalt.wrapT = THREE.RepeatWrapping;
  ribbon(10, .0, mat('#8a7a5c', { roughness: 1 }), 10);
  ribbon(7, .04, new THREE.MeshStandardMaterial({ map: asphalt, roughness: .9 }), 12);
}

function buildTrees() {
  const trunkG = new THREE.CylinderGeometry(.12, .2, 1, 6); trunkG.translate(0, .5, 0);
  const coneG = new THREE.ConeGeometry(1, 1, 8); coneG.translate(0, .5, 0);
  const N = isPhone ? 650 : 1000;
  const trunks = new THREE.InstancedMesh(trunkG, mat('#4a3a2a'), N);
  const cones = new THREE.InstancedMesh(coneG, mat('#ffffff', { roughness: .9 }), N * 3);
  const o = new THREE.Object3D(), c = new THREE.Color();
  let n = 0, tries = 0;
  while (n < N && tries++ < 20000) {
    const x = (rand(tries * 3.1) - .5) * 600, z = rand(tries * 5.7) * 640 - 90;
    let best = 1e9; for (const s of samples) best = Math.min(best, (x - s.x) ** 2 + (z - s.z) ** 2);
    const d = Math.sqrt(best);
    if (d < 8.5 || Math.hypot(x - HOME.x + 2, z - HOME.z - 10) < 24 || (d > 60 && rand(tries) < .55)) continue;
    const y = groundY(x, z), h = 6 + rand(tries * 9.3) * 9;
    o.position.set(x, y - .2, z); o.rotation.set(0, rand(tries) * 6, 0); o.scale.set(1, h * .32, 1); o.updateMatrix();
    trunks.setMatrixAt(n, o.matrix);
    for (let k = 0; k < 3; k++) {
      const r = h * (.27 - k * .06);
      o.position.set(x, y + h * (.18 + k * .22), z); o.scale.set(r, h * .42, r); o.updateMatrix();
      cones.setMatrixAt(n * 3 + k, o.matrix);
      c.setHSL(.3 + rand(tries + k) * .06, .35, .16 + rand(tries * 2) * .07 + k * .02);
      cones.setColorAt(n * 3 + k, c);
    }
    n++;
  }
  trunks.count = n; cones.count = n * 3;
  trunks.castShadow = cones.castShadow = true; cones.receiveShadow = true;
  outdoor.add(trunks, cones);
  // distant mountains
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * PI * 2, r = 420 + rand(i) * 120, h = 90 + rand(i * 2) * 140;
    const m = mesh(new THREE.ConeGeometry(h * 1.3, h, 7), mat(i % 2 ? '#6f7c8c' : '#7e8794', { flatShading: true }), outdoor, Math.cos(a) * r, h / 2 - 5, 225 + Math.sin(a) * r, false);
    m.rotation.y = rand(i * 5) * 3;
  }
}

/* cottage, in world coords relative to HOME (car parks at HOME, facing +Z) */
const homeG = new THREE.Group(); homeG.position.copy(HOME); outdoor.add(homeG);
const house = {};
function buildCottage() {
  const H = homeG;
  const plaster = mat('#ead7b6'), wood = mat('#6a4632'), stone = mat('#7c766c'), roofM = mat('#5a3328', { roughness: .7 });
  const X0 = -8, X1 = 2, Z0 = 9.5, Z1 = 16.5, WH = 3.2, DX = -3, DW = 1.1, DH = 2.25;
  // walls with a real doorway
  mesh(box(DX - DW / 2 - X0, WH, .22), plaster, H, (X0 + DX - DW / 2) / 2, WH / 2, Z0 + .11);
  mesh(box(X1 - (DX + DW / 2), WH, .22), plaster, H, (X1 + DX + DW / 2) / 2, WH / 2, Z0 + .11);
  mesh(box(DW, WH - DH, .22), plaster, H, DX, (WH + DH) / 2, Z0 + .11);
  mesh(box(X1 - X0, WH, .22), plaster, H, (X0 + X1) / 2, WH / 2, Z1 - .11);
  [X0, X1].forEach(x => mesh(box(.22, WH, Z1 - Z0), plaster, H, x + (x === X0 ? .11 : -.11), WH / 2, (Z0 + Z1) / 2));
  mesh(box(X1 - X0 + .1, .45, Z1 - Z0 + .1), stone, H, (X0 + X1) / 2, .2, (Z0 + Z1) / 2);
  mesh(box(X1 - X0, .1, Z1 - Z0), mat('#3a2a20'), H, (X0 + X1) / 2, WH, (Z0 + Z1) / 2);
  // timber trims
  [X0 + .05, X1 - .05].forEach(x => mesh(box(.16, WH, .26), wood, H, x, WH / 2, Z0 + .1));
  mesh(box(X1 - X0 + .2, .16, .28), wood, H, (X0 + X1) / 2, WH - .05, Z0 + .1);
  // roof
  const run = (Z1 - Z0) / 2 + .6, rise = 2, len = Math.hypot(run, rise), ang = Math.atan2(rise, run);
  [-1, 1].forEach(s => { const r = mesh(box(X1 - X0 + 1.2, .2, len), roofM, H, (X0 + X1) / 2, WH + rise / 2, (Z0 + Z1) / 2 + s * run / 2); r.rotation.x = s * ang; });
  const tri = new THREE.Shape(); tri.moveTo(-(Z1 - Z0) / 2, 0); tri.lineTo((Z1 - Z0) / 2, 0); tri.lineTo(0, rise); tri.closePath();
  [X0, X1].forEach(x => { const gm = mesh(new THREE.ShapeGeometry(tri), mat('#ead7b6', { side: THREE.DoubleSide }), H, x, WH, (Z0 + Z1) / 2); gm.rotation.y = PI / 2; });
  mesh(box(.7, 2.4, .7), stone, H, -6.3, WH + 1.6, 14);
  // windows
  [-6, .2].forEach(x => {
    mesh(box(1.3, 1.25, .1), wood, H, x, 1.75, Z0 - .02);
    mesh(box(1.1, 1.05, .06), new THREE.MeshStandardMaterial({ color: '#ffcf87', emissive: '#ffb45c', emissiveIntensity: 1.3 }), H, x, 1.75, Z0 - .06, false);
    mesh(box(.06, 1.05, .08), wood, H, x, 1.75, Z0 - .09); mesh(box(1.1, .06, .08), wood, H, x, 1.75, Z0 - .09);
    mesh(box(1.5, .12, .3), wood, H, x, 1.12, Z0 - .15);
    for (let i = 0; i < 5; i++) mesh(new THREE.SphereGeometry(.09, 8, 6), mat(['#e0506b', '#f2c14e', '#f08fb0'][i % 3]), H, x - .55 + i * .27, 1.25, Z0 - .2);
  });
  // hallway behind the doorway, warmly lit
  const hall = mat('#d9b98c');
  mesh(box(1.4, .05, 3), mat('#8a5a3a'), H, DX, .02, Z0 + 1.6);
  [-1, 1].forEach(s => mesh(box(.08, DH + .1, 3), hall, H, DX + s * .62, (DH + .1) / 2, Z0 + 1.6));
  mesh(box(1.4, .08, 3), hall, H, DX, DH + .1, Z0 + 1.6);
  mesh(box(1.4, DH + .1, .08), hall, H, DX, (DH + .1) / 2, Z0 + 3.05);
  mesh(box(.5, .4, .04), mat('#3b5c7a'), H, DX, 1.5, Z0 + 3.0);
  const hallLamp = new THREE.PointLight('#ffbb77', 5, 6, 2); hallLamp.position.set(DX, 2, Z0 + 2.2); H.add(hallLamp);
  // door, hinged on the viewer's left (+X)
  mesh(box(DW + .3, DH + .18, .14), wood, H, DX, (DH + .18) / 2, Z0 - .03);
  const door = new THREE.Group(); door.position.set(DX - DW / 2, 0, Z0 - .08); H.add(door);
  const green = mat('#2f5c49', { roughness: .55 });
  mesh(box(DW - .04, DH - .04, .07), green, door, DW / 2, DH / 2, 0);
  [.62, 1.55].forEach(y => mesh(box(DW - .32, .7, .03), mat('#3b6e58'), door, DW / 2, y, -.04));
  mesh(new THREE.SphereGeometry(.045, 10, 8), mat('#e2b55a', { metalness: .8, roughness: .25 }), door, DW - .14, 1.05, -.06);
  house.door = door;
  // steps and landing
  mesh(box(2.4, .16, 1.3), stone, H, DX, .08, Z0 - .7);
  mesh(box(2.0, .16, .5), stone, H, DX, .0, Z0 - 1.55);
  // lamp + bell
  mesh(box(.16, .26, .16), mat('#2a2420'), H, DX + .95, 2.15, Z0 - .12);
  mesh(box(.11, .18, .11), new THREE.MeshStandardMaterial({ color: '#ffe1a8', emissive: '#ffc070', emissiveIntensity: 2.5 }), H, DX + .95, 2.15, Z0 - .2, false);
  const porch = new THREE.PointLight('#ffc27a', 7, 9, 2); porch.position.set(DX + .95, 2.1, Z0 - .6); H.add(porch);
  mesh(box(.1, .16, .03), mat('#3a2e26'), H, DX + .82, 1.3, Z0 - .02);
  house.bell = mesh(new THREE.CylinderGeometry(.025, .025, .02, 10), new THREE.MeshStandardMaterial({ color: '#ffd27a', emissive: '#ffb030', emissiveIntensity: .8 }), H, DX + .82, 1.3, Z0 - .04, false);
  house.bell.rotation.x = PI / 2;
  // path and garden
  for (let i = 0; i < 9; i++) {
    const k = i / 8, x = lerp(-1.6, DX, k), z = lerp(1.0, Z0 - 2.1, k);
    mesh(new THREE.CylinderGeometry(.36, .38, .06, 10), stone, H, x + Math.sin(i * 2) * .15, .03, z, false);
  }
  for (let i = 0; i < 26; i++) {
    const side = i % 2 ? 1 : -1, x = side > 0 ? 3 + rand(i) * 4 : -9 - rand(i) * 4, z = 4 + rand(i * 3) * 14;
    const b = mesh(new THREE.SphereGeometry(.4 + rand(i * 7) * .45, 10, 8), mat(i % 3 ? '#3f6b35' : '#4f7d3c'), H, x, .25, z);
    b.scale.y = .75;
    if (i % 2) mesh(new THREE.SphereGeometry(.07, 6, 5), mat(['#f06b8a', '#ffd166', '#ffffff'][i % 3]), H, x + .1, .62, z + .15, false);
  }
  mesh(box(4.2, .03, 7), mat('#7d7262', { roughness: 1 }), H, 0, .0, 0, false);
  // string of fairy lights across the porch
  for (let i = 0; i < 14; i++) {
    const x = lerp(X0 + .3, X1 - .3, i / 13), y = WH - .25 - Math.sin(i / 13 * PI) * .25;
    mesh(new THREE.SphereGeometry(.045, 6, 5), new THREE.MeshStandardMaterial({ color: '#fff1c2', emissive: '#ffd27a', emissiveIntensity: 3 }), H, x, y, Z0 - .25, false);
  }
}

/* =========================================================
   INTERIOR ROOMS
   ========================================================= */
const woodTex = canvasTex(512, 512, (g, w, h) => {
  for (let i = 0; i < 8; i++) {
    const shade = 120 + rand(i) * 40;
    g.fillStyle = `rgb(${shade + 40},${shade - 5},${shade - 50})`; g.fillRect(0, i * 64, w, 64);
    for (let k = 0; k < 40; k++) { g.fillStyle = 'rgba(60,30,10,.12)'; g.fillRect(0, i * 64 + rand(i * 50 + k) * 64, w, 1); }
    g.fillStyle = 'rgba(40,20,10,.5)'; g.fillRect(0, i * 64, w, 2); g.fillRect(((i * 197) % 400) + 50, i * 64, 2, 64);
  }
}, [3, 3]);

const rooms = [];
function makeRoom(o) {
  const g = new THREE.Group(); g.visible = false; indoor.add(g);
  const W = o.w || 10, D = o.d || 8, Ht = 3.2;
  const floor = mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshStandardMaterial({ map: woodTex, roughness: .6, color: o.floor || '#ffffff' }), g, 0, 0, 0, false);
  floor.rotation.x = -PI / 2;
  const wallM = mat(o.wall || '#e9dcc6', { roughness: .95 });
  mesh(box(W, Ht, .2), wallM, g, 0, Ht / 2, -D / 2 - .1);
  [-1, 1].forEach(s => mesh(box(.2, Ht, D), wallM, g, s * (W / 2 + .1), Ht / 2, 0));
  mesh(box(W, .14, .04), mat('#f4ece0'), g, 0, .07, -D / 2 + .02, false);
  [-1, 1].forEach(s => mesh(box(.04, .14, D), mat('#f4ece0'), g, s * (W / 2 - .02), .07, 0, false));
  const ambient = new THREE.HemisphereLight('#fff0dc', '#4a3a2c', .9);
  const lamp = new THREE.SpotLight('#ffd9a8', 60, 18, 1.15, .6, 1.6);
  lamp.position.set(0, Ht - .1, .5); lamp.target.position.set(0, 0, -.3);
  lamp.castShadow = true; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -.0006;
  const fill = new THREE.DirectionalLight('#ffe6cc', 1.1); fill.position.set(0, 2.5, 9); fill.target.position.set(0, 1, 0);
  g.add(ambient, lamp, lamp.target, fill, fill.target);
  // pendant
  mesh(new THREE.CylinderGeometry(.01, .01, .6), mat('#222'), g, 0, Ht - .3, .5, false);
  mesh(new THREE.ConeGeometry(.28, .25, 20, 1, true), mat('#d9a35a', { side: THREE.DoubleSide, metalness: .4 }), g, 0, Ht - .65, .5, false);
  mesh(new THREE.SphereGeometry(.08, 10, 8), new THREE.MeshStandardMaterial({ emissive: '#ffd9a0', emissiveIntensity: 3, color: '#fff' }), g, 0, Ht - .72, .5, false);
  // next door on the back wall
  const dx = W / 2 - 1.3;
  mesh(box(1.25, 2.35, .1), mat('#5e3f2c'), g, dx, 1.17, -D / 2 + .02);
  const doorPivot = new THREE.Group(); doorPivot.position.set(dx + .5, 0, -D / 2 + .1); g.add(doorPivot);
  mesh(box(1.0, 2.2, .06), mat(o.door || '#7b5a44'), doorPivot, -.5, 1.1, 0);
  mesh(new THREE.SphereGeometry(.04, 8, 6), mat('#e2b55a', { metalness: .8, roughness: .3 }), doorPivot, -.88, 1.05, .05);
  const doorGlow = mesh(new THREE.PlaneGeometry(1.6, 2.7), new THREE.MeshBasicMaterial({ map: glowTex, color: o.accent || '#ffc47f', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), g, dx, 1.2, -D / 2 + .16, false);
  const sign = canvasTex(512, 96, (c, w, h) => { c.fillStyle = '#2b1d14'; c.fillRect(0, 0, w, h); c.fillStyle = '#f5d39a'; c.font = 'italic 46px Georgia'; c.textAlign = 'center'; c.fillText(o.title, w / 2, 62); });
  mesh(new THREE.PlaneGeometry(2.2, .42), new THREE.MeshBasicMaterial({ map: sign }), g, -W / 2 + 1.6, 2.75, -D / 2 + .02, false);
  const room = { g, W, D, ambient, lamp, fill, fillBase: 1.1, doorPivot, doorGlow, doorAt: new THREE.Vector3(dx, 0, -D / 2 + .7), obstacles: [], baseAmbient: .9, baseLamp: 60 };
  rooms.push(room);
  return room;
}
function chair(g, x, z, h, color = '#6b4a35', arm = false) {
  const c = new THREE.Group(); c.position.set(x, 0, z); c.rotation.y = h; g.add(c);
  const m = mat(color, { roughness: .7 });
  if (arm) {
    mesh(box(.85, .36, .8), m, c, 0, .18, 0);
    mesh(box(.75, .12, .7), mat('#d8c3a5'), c, 0, .41, .03);
    mesh(box(.85, .55, .2), m, c, 0, .7, -.32);
    [-1, 1].forEach(s => mesh(box(.14, .3, .8), m, c, s * .38, .55, 0));
  } else {
    mesh(box(.48, .06, .48), m, c, 0, .38, 0);
    mesh(box(.48, .55, .05), m, c, 0, .68, -.22);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => mesh(box(.05, .38, .05), m, c, a * .2, .19, b * .2));
  }
  return c;
}
function plant(g, x, z, s = 1) {
  mesh(new THREE.CylinderGeometry(.2 * s, .15 * s, .4 * s, 12), mat('#b4673e'), g, x, .2 * s, z);
  for (let i = 0; i < 7; i++) { const l = mesh(new THREE.SphereGeometry(.2 * s, 8, 6), mat('#3f7a3a'), g, x + Math.cos(i) * .15 * s, (.55 + rand(i) * .4) * s, z + Math.sin(i * 1.7) * .15 * s); l.scale.set(.7, 1.3, .7); }
}
function rug(g, x, z, w, d, c1, c2) {
  const t = canvasTex(256, 256, (c, W, H) => { c.fillStyle = c1; c.fillRect(0, 0, W, H); c.strokeStyle = c2; c.lineWidth = 10; c.strokeRect(14, 14, W - 28, H - 28); c.lineWidth = 3; c.strokeRect(32, 32, W - 64, H - 64); });
  const r = mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: t, roughness: 1 }), g, x, .01, z, false); r.rotation.x = -PI / 2;
}

let R1, R2, R3, R4, R5;
const props = {};
function buildRooms() {
  /* 1. Coffee by the window */
  R1 = makeRoom({ title: 'Coffee by the Window', wall: '#efe0c8', accent: '#f7bd75' });
  const view = canvasTex(1024, 512, (c, w, h) => {
    const s = c.createLinearGradient(0, 0, 0, h); s.addColorStop(0, '#4a5d8c'); s.addColorStop(.45, '#f0a070'); s.addColorStop(.7, '#ffd29a'); c.fillStyle = s; c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff1c8'; c.beginPath(); c.arc(700, 300, 40, 0, 7); c.fill();
    [['#7d6f86', 300], ['#5b6a72', 360], ['#3d5a4c', 410], ['#2a4537', 450]].forEach(([col, base], k) => {
      c.fillStyle = col; c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w; x += 16) c.lineTo(x, base - 50 * Math.sin(x * .006 + k * 2) - 30 * Math.sin(x * .017 + k));
      c.lineTo(w, h); c.fill();
    });
    for (let i = 0; i < 60; i++) { const x = rand(i) * w, y = 440 + rand(i * 2) * 50; c.fillStyle = '#1d3328'; c.beginPath(); c.moveTo(x, y - 40); c.lineTo(x - 10, y); c.lineTo(x + 10, y); c.fill(); }
  });
  mesh(box(4.4, 2.2, .12), mat('#5b3d2a'), R1.g, -2.2, 1.65, -3.95);
  mesh(new THREE.PlaneGeometry(4.1, 1.95), new THREE.MeshBasicMaterial({ map: view }), R1.g, -2.2, 1.65, -3.88, false);
  [-2.2].forEach(x => { mesh(box(.07, 1.95, .06), mat('#5b3d2a'), R1.g, x, 1.65, -3.86); });
  mesh(box(4.4, .1, .4), mat('#5b3d2a'), R1.g, -2.2, .52, -3.8);
  const sunIn = new THREE.SpotLight('#ffb070', 40, 14, .7, .7, 1.5); sunIn.position.set(-2.2, 2.4, -3.6); sunIn.target.position.set(-2.2, 0, -1.5); R1.g.add(sunIn, sunIn.target);
  const T = { x: -2.2, z: -1.9 };
  mesh(new THREE.CylinderGeometry(.5, .5, .05, 24), mat('#7a5236', { roughness: .4 }), R1.g, T.x, .75, T.z);
  mesh(new THREE.CylinderGeometry(.06, .06, .72, 10), mat('#3a2a20'), R1.g, T.x, .37, T.z);
  mesh(new THREE.CylinderGeometry(.3, .3, .03, 16), mat('#3a2a20'), R1.g, T.x, .015, T.z);
  chair(R1.g, T.x - .8, T.z - 1.0, 0, '#5c6b45', true); chair(R1.g, T.x + .8, T.z - 1.0, 0, '#5c6b45', true);
  props.cups = [-1, 1].map(s => {
    const cup = new THREE.Group(); cup.position.set(T.x + .3 * s, .78, T.z - .1); R1.g.add(cup);
    mesh(new THREE.CylinderGeometry(.045, .038, .09, 14), mat('#f4efe6', { roughness: .3 }), cup, 0, .045, 0);
    mesh(new THREE.CylinderGeometry(.04, .04, .005, 14), mat('#5a3519'), cup, 0, .086, 0, false);
    const h = mesh(new THREE.TorusGeometry(.025, .007, 6, 10), mat('#f4efe6'), cup, .05 * s, .05, 0, false); h.rotation.y = PI / 2;
    const steam = []; for (let i = 0; i < 3; i++) steam.push(mesh(new THREE.PlaneGeometry(.08, .16), new THREE.MeshBasicMaterial({ map: glowTex, color: '#ffffff', transparent: true, opacity: .25, depthWrite: false }), cup, 0, .15, 0, false));
    cup.userData = { home: cup.position.clone(), steam };
    return cup;
  });
  R1.seats = { guest: { x: T.x - .8, z: T.z - 1.0, y: .51, h: 0 }, host: { x: T.x + .8, z: T.z - 1.0, y: .51, h: 0 } };
  R1.table = T;
  R1.obstacles.push({ x: T.x, z: T.z, r: .6 }, { x: T.x - .8, z: T.z - 1.0, r: .45 }, { x: T.x + .8, z: T.z - 1.0, r: .45 });
  plant(R1.g, 4.2, -3.4, 1.4); plant(R1.g, -4.5, 3, 1.1);
  rug(R1.g, -2.2, -2.4, 3, 2.2, '#7c3a2e', '#e3b56b');
  mesh(box(1.6, .9, .45), mat('#6b4a35'), R1.g, 3.6, .45, 1.2).rotation.y = -PI / 2;
  R1.obstacles.push({ x: 4.2, z: -3.4, r: .45 }, { x: 4.6, z: 1.2, r: .5 });

  /* 2. Listening room */
  R2 = makeRoom({ title: 'A Song for You', wall: '#2f3346', accent: '#ad8bff', floor: '#b8a38a' });
  R2.baseAmbient = .8; R2.baseLamp = 70; R2.spriteMin = .55; R2.ambient.intensity = .8; R2.lamp.intensity = 70;
  const spk = new THREE.Group(); spk.position.set(-4.1, 0, -3.2); spk.rotation.y = .5; R2.g.add(spk);
  mesh(box(.55, 1.15, .45), mat('#191a1f', { roughness: .4 }), spk, 0, .58, 0);
  [.85, .42].forEach((y, i) => { mesh(new THREE.CylinderGeometry(.17 - i * .04, .17 - i * .04, .03, 24), mat('#2c2d33', { roughness: .9 }), spk, 0, y, .23).rotation.x = PI / 2; });
  props.speakerLed = mesh(new THREE.SphereGeometry(.025, 8, 6), new THREE.MeshStandardMaterial({ color: '#331111', emissive: '#ff2040', emissiveIntensity: .3 }), spk, .18, 1.07, .23, false);
  props.speakerCones = spk;
  chair(R2.g, -.7, -.9, 0, '#7a2e3a', true); chair(R2.g, .7, -.9, 0, '#7a2e3a', true);
  R2.seats = { guest: { x: -.7, z: -.9, y: .51, h: 0 }, host: { x: .7, z: -.9, y: .51, h: 0 } };
  R2.obstacles.push({ x: -.7, z: -.9, r: .5 }, { x: .7, z: -.9, r: .5 }, { x: -4.1, z: -3.2, r: .45 });
  rug(R2.g, 0, -.6, 3.4, 2.6, '#2a2440', '#ad8bff');
  plant(R2.g, 4.3, 3, 1.1);
  // wall light show
  const wash = [];
  const colors = ['#ff3d7f', '#7c4dff', '#00d1ff', '#ffb000', '#3dff9a'];
  for (let i = 0; i < 7; i++) {
    const p = mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map: glowTex, color: colors[i % 5], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), R2.g, -3 + i, 1.6, -3.97, false);
    wash.push(p);
  }
  const sideWash = [-1, 1].map((s, i) => { const p = mesh(new THREE.PlaneGeometry(4, 3), new THREE.MeshBasicMaterial({ map: glowTex, color: colors[i + 1], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }), R2.g, s * 4.97, 1.6, -1.5, false); p.rotation.y = -s * PI / 2; return p; });
  const strip = mesh(box(9.8, .04, .04), new THREE.MeshStandardMaterial({ color: '#111', emissive: '#ff3d7f', emissiveIntensity: 0 }), R2.g, 0, 3.1, -3.95, false);
  const spots = [0, 1, 2].map(i => { const s = new THREE.SpotLight(colors[i], 0, 14, .5, .6, 1.2); s.position.set(-3 + i * 3, .2, 1.5); s.target.position.set(-3 + i * 3, 2, -4); R2.g.add(s, s.target); return s; });
  props.show = { wash, sideWash, strip, spots, level: 0 };

  /* 3. The little cinema */
  R3 = makeRoom({ title: 'The Little Cinema', wall: '#3a2f2c', accent: '#66d9ff', floor: '#a08670' }); R3.spriteMin = .12;
  mesh(box(3.3, 1.95, .1), mat('#0b0b0d', { roughness: .3 }), R3.g, 0, 1.6, -3.93);
  props.tvScreen = mesh(new THREE.PlaneGeometry(3.1, 1.75), new THREE.MeshStandardMaterial({ color: '#05070a', emissive: '#66d9ff', emissiveIntensity: 0 }), R3.g, 0, 1.6, -3.87, false);
  mesh(box(3.6, .5, .5), mat('#2a1f1a'), R3.g, 0, .25, -3.65);
  const sofa = new THREE.Group(); sofa.position.set(0, 0, 1.0); sofa.rotation.y = PI; R3.g.add(sofa);
  const sm = mat('#38536b', { roughness: .9 });
  mesh(box(2.2, .36, .9), sm, sofa, 0, .18, 0); mesh(box(2.0, .12, .75), mat('#4c6c88'), sofa, 0, .41, .05);
  mesh(box(2.2, .6, .22), sm, sofa, 0, .7, -.36); [-1, 1].forEach(s => mesh(box(.2, .35, .9), sm, sofa, s * 1.0, .55, 0));
  R3.seats = { guest: { x: -.45, z: 1.0, y: .51, h: PI }, host: { x: .45, z: 1.0, y: .51, h: PI } };
  R3.obstacles.push({ x: -.6, z: 1.0, r: .55 }, { x: .6, z: 1.0, r: .55 }, { x: 0, z: -3.6, r: .5 });
  rug(R3.g, 0, -1.2, 3.6, 2.4, '#1f3140', '#66d9ff');
  mesh(new THREE.CylinderGeometry(.3, .3, .4, 16), mat('#2a1f1a'), R3.g, 1.7, .2, 1.0);
  const popcorn = mesh(new THREE.CylinderGeometry(.12, .09, .22, 12), mat('#d63a3a'), R3.g, 1.7, .52, 1.0);
  for (let i = 0; i < 8; i++) mesh(new THREE.SphereGeometry(.035, 6, 5), mat('#fff3d0'), R3.g, 1.7 + Math.cos(i) * .06, .66, 1.0 + Math.sin(i * 2) * .06, false);
  void popcorn;

  /* 4. Gallery */
  R4 = makeRoom({ title: 'Dagini’s Gallery', wall: '#f1ebe1', accent: '#ff9db7', w: 12, d: 9 });
  R4.frames = [];
  const slots = [[-4.6, -4.4, 0], [-2.3, -4.4, 0], [0, -4.4, 0], [2.3, -4.4, 0],
    [-5.9, -2.6, PI / 2], [-5.9, -.2, PI / 2], [-5.9, 2.2, PI / 2], [5.9, -2.6, -PI / 2], [5.9, -.2, -PI / 2], [5.9, 2.2, -PI / 2]];
  slots.forEach(([x, z, r], i) => {
    const f = new THREE.Group(); f.position.set(x, 1.65, z); f.rotation.y = r; R4.g.add(f);
    const frame = mesh(box(1.0, 1.4, .06), mat('#2b2018', { roughness: .4 }), f, 0, 0, .03);
    const pic = mesh(new THREE.PlaneGeometry(.84, 1.2), new THREE.MeshStandardMaterial({ color: '#ddd', roughness: .5 }), f, 0, 0, .065, false);
    const glow = mesh(new THREE.PlaneGeometry(1.6, 2), new THREE.MeshBasicMaterial({ map: glowTex, color: '#ffd9a8', transparent: true, opacity: .0, blending: THREE.AdditiveBlending, depthWrite: false }), f, 0, 0, .02, false);
    const at = new THREE.Vector3(x, 0, z).add(new THREE.Vector3(Math.sin(r), 0, Math.cos(r)).multiplyScalar(1.3));
    R4.frames.push({ f, frame, pic, glow, at, seen: false, src: `assets/gallery-sm/${String(i + 1).padStart(2, '0')}.jpg` });
    new THREE.TextureLoader().load(R4.frames[i].src, t => {
      t.colorSpace = THREE.SRGBColorSpace; pic.material.map = t; pic.material.color.set('#fff'); pic.material.needsUpdate = true;
      const a = t.image.width / t.image.height; pic.scale.set(Math.min(1, a / .7), Math.min(1, .7 / a), 1);
    });
  });
  R4.lamp.angle = 1.3; R4.lamp.intensity = 75;
  plant(R4.g, -5.3, 3.8, 1.2); plant(R4.g, 5.3, 3.8, 1.2);
  mesh(box(2.2, .45, .6), mat('#6b4a35'), R4.g, 0, .22, .6);
  R4.obstacles.push({ x: -.6, z: .6, r: .45 }, { x: .6, z: .6, r: .45 });

  /* 5. A note for you */
  R5 = makeRoom({ title: 'A Note for You', wall: '#4a2f36', accent: '#ffc66f', floor: '#9c7a62' });
  R5.baseAmbient = .25; R5.fillBase = .35; R5.spriteMin = .8; R5.baseLamp = 12; R5.ambient.intensity = .25; R5.lamp.intensity = 12;
  mesh(new THREE.CylinderGeometry(.6, .6, .05, 24), mat('#5a3a28', { roughness: .4 }), R5.g, 0, .75, -1);
  mesh(new THREE.CylinderGeometry(.07, .07, .72, 10), mat('#2a1d16'), R5.g, 0, .37, -1);
  const letter = mesh(box(.32, .01, .22), new THREE.MeshStandardMaterial({ color: '#fbf2df', emissive: '#ffe6b0', emissiveIntensity: .25 }), R5.g, 0, .785, -.9, false);
  letter.rotation.y = .2;
  mesh(box(.06, .012, .06), mat('#a3122a'), R5.g, .02, .792, -.9, false);
  const vase = mesh(new THREE.CylinderGeometry(.05, .07, .22, 12), mat('#d9e4ea', { roughness: .1, metalness: .1 }), R5.g, -.32, .87, -1.2);
  void vase;
  for (let i = 0; i < 3; i++) { const r = makeRose(); r.position.set(-.32 + (i - 1) * .02, .9, -1.2); r.rotation.z = (i - 1) * .25; R5.g.add(r); }
  props.candles = [];
  [[.3, -1.25], [.4, -.8], [-.4, -.7], [2.5, -3.6], [-2.5, -3.6], [3.8, 2.5], [-3.8, 2.5]].forEach(([x, z], i) => {
    const y = i < 3 ? .78 : 0, h = i < 3 ? .12 : .4;
    mesh(new THREE.CylinderGeometry(.035 * (i < 3 ? 1 : 1.8), .035 * (i < 3 ? 1 : 1.8), h, 10), mat('#f6ecd8'), R5.g, x, y + h / 2, z);
    const flame = mesh(new THREE.SphereGeometry(.018, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd27a' }), R5.g, x, y + h + .03, z, false); flame.scale.y = 1.8;
    const fl = mesh(new THREE.PlaneGeometry(.35, .35), new THREE.MeshBasicMaterial({ map: glowTex, color: '#ffb347', transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false }), R5.g, x, y + h + .04, z, false);
    const light = i % 2 === 0 ? new THREE.PointLight('#ffa64d', 2.2, 5, 2) : null;
    if (light) { light.position.set(x, y + h + .15, z); R5.g.add(light); }
    props.candles.push({ flame, fl, light });
  });
  for (let i = 0; i < 30; i++) { const p = mesh(new THREE.SphereGeometry(.03, 6, 4), mat('#a3122a'), R5.g, (rand(i) - .5) * 4, .01, -1 + (rand(i * 3) - .5) * 3, false); p.scale.set(1, .2, .7); }
  R5.obstacles.push({ x: 0, z: -1, r: .75 });
  R5.letterAt = new THREE.Vector3(0, 0, .1);
}

/* =========================================================
   WORLD SETUP
   ========================================================= */
const car = makeCar(); outdoor.add(car);
// Dagini: orange tee, long straight dark-brown hair with golden ends, round smiling face
const dagini = makeHuman({ photo: 'assets/faces/dagini.png', skin: '#c98c66', top: '#d8701c', bottom: '#46557a', shoes: '#f1ece4', hair: '#2b1a12', hairTips: '#a8743f', scale: .93, longHair: true, hem: true, sleeves: 'short', face: [.95, 1.0, .95], smile: true });
// Saro: light-blue knit hoodie, curly black hair, beard and moustache, black watch
const saro = makeHuman({ photo: 'assets/faces/saro.png', skin: '#a8714f', top: '#b4c6e0', bottom: '#4f5d78', shoes: '#2a2522', hair: '#120d0a', scale: 1.04, curly: true, hood: true, hem: true, watch: true, face: [.88, 1.08, .95] });
const pixel = makeDog();
const rose = makeRose();
const actors = [dagini, saro, pixel];
actors.forEach(a => scene.add(a.root));
dagini.name = 'dagini'; saro.name = 'saro'; pixel.name = 'pixel';

/* Painted characters (Codex art) shown as camera-facing cut-outs in the 3D world */
const SPRITE_H = {
  'dagini-stand': 1.6, 'dagini-walk1': 1.56, 'dagini-walk2': 1.56, 'dagini-reach': 1.6, 'dagini-sit': 1.22, 'dagini-crouch': 1.42,
  'saro-stand': 1.76, 'saro-walk1': 1.72, 'saro-walk2': 1.72, 'saro-offer': 1.76, 'saro-sit': 1.28, 'saro-crouch': 1.45,
  'pixel-sit': .5, 'pixel-run': .34
};
// which way each pose looks on the sheet: 1 = right, -1 = left, 0 = front
const SPRITE_FACE = { walk1: 1, walk2: 1, run: 1, offer: 1, reach: -1 };
const SPR = {};
Object.keys(SPRITE_H).forEach(n => { const t = new THREE.TextureLoader().load(`assets/sprites/${n}.png`); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; SPR[n] = t; });
const spriteGeo = new THREE.PlaneGeometry(1, 1); spriteGeo.translate(0, .5, 0);
const blobGeo = new THREE.PlaneGeometry(1, 1); blobGeo.rotateX(-PI / 2);
let roseHolder = null;
actors.forEach(a => {
  a.body.visible = false;
  const g = new THREE.Group(); scene.add(g);
  const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: .04, side: THREE.DoubleSide, depthWrite: false });
  const m = new THREE.Mesh(spriteGeo, mat); g.add(m); m.renderOrder = 3;
  const shMat = new THREE.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .28, alphaTest: .08, depthWrite: false, side: THREE.DoubleSide });
  const shGeo = new THREE.PlaneGeometry(1, 1); shGeo.translate(0, .5, 0); shGeo.rotateX(-PI / 2);
  const shadow = new THREE.Mesh(shGeo, shMat); scene.add(shadow);
  const mat2 = mat.clone();
  const m2 = new THREE.Mesh(spriteGeo, mat2); g.add(m2); m2.renderOrder = 2; m2.visible = false;
  const blob = new THREE.Mesh(blobGeo, new THREE.MeshBasicMaterial({ map: glowTex, color: '#000', transparent: true, opacity: .45, depthWrite: false }));
  blob.position.y = .02; scene.add(blob);
  a.sprite = { g, m, mat, m2, mat2, blob, shadow, shMat, cur: '', fade: 1, fadeMs: 200, flipV: 1 };
});
const _wp = new THREE.Vector3();
function updateSprite(a, dt = .016) {
  const S = a.sprite;
  const show = a.root.visible && !a.inCar && (where === 'outdoor' ? outdoor.visible : true);
  S.g.visible = S.blob.visible = S.shadow.visible = show;
  if (!show) return;
  a.root.getWorldPosition(_wp);
  S.g.position.copy(_wp);
  let f;
  if (a.dog) f = a.walk > .25 ? 'pixel-run' : 'pixel-sit';
  else {
    const n = a.name;
    if (a.sit > .65) f = n + '-sit';
    else if (a.sit > .06) f = n + '-crouch';
    else if (n === 'saro' && a.offer > .45) f = 'saro-offer';
    else if (n === 'dagini' && a.reach > .35) f = 'dagini-reach';
    else if (a.walk > .3) f = n + (Math.sin(a.phase) > 0 ? '-walk1' : '-walk2');
    else f = n + '-stand';
  }
  const tex = SPR[f];
  if (S.cur !== f && tex.image) {
    // cross-fade from the previous pose: quick between steps, slower when sitting / standing
    if (S.mat.map) {
      S.mat2.map = S.mat.map; S.mat2.needsUpdate = true; S.m2.scale.copy(S.m.scale); S.m2.position.copy(S.m.position);
      S.m2.visible = true; S.fade = 0;
      const stepping = /walk|run/.test(f) && /walk|run/.test(S.cur);
      S.fadeMs = stepping ? 110 : 260;
    }
    S.mat.map = tex; S.mat.needsUpdate = true; S.cur = f;
  }
  const img = S.mat.map?.image; if (!img) return;
  S.fade = Math.min(1, S.fade + dt * 1000 / S.fadeMs);
  S.mat.opacity = smooth(S.fade); S.mat2.opacity = 1 - smooth(S.fade);
  if (S.fade >= 1) S.m2.visible = false;
  const H = SPRITE_H[S.cur], asp = img.width / img.height;
  // mirror side-on poses so they face the way the character is heading
  const e = camera.matrixWorld.elements, side = Math.sin(a.heading) * e[0] + Math.cos(a.heading) * e[2];
  const native = SPRITE_FACE[S.cur.split('-')[1]] || 0;
  const flip = native && Math.sign(side || 1) !== native ? -1 : 1;
  if (Math.abs(side) > .25 || !native) S.flipT = flip;
  S.flipV += ((S.flipT ?? flip) - S.flipV) * Math.min(1, dt * 12);   // turns smoothly instead of snapping
  const fv = Math.sign(S.flipV) * Math.max(.15, Math.abs(S.flipV));
  S.m.scale.set(H * asp * fv, H, 1);
  // a soft rise-and-fall with each step, and a tiny lean into the walk
  const moving = /walk|run/.test(S.cur);
  const bob = moving ? Math.abs(Math.sin(a.phase * 2)) * (a.dog ? .03 : .022) : Math.sin(now * .0016 + a.phase) * .004;
  S.m.position.y = bob; S.m.rotation.z = moving ? -fv * .025 + Math.sin(a.phase * 2) * .012 : 0;
  S.g.rotation.y = Math.atan2(camera.position.x - _wp.x, camera.position.z - _wp.z);
  S.m.position.z = a.sit > .06 ? .3 * Math.min(1, a.sit * 2) : 0;
  if (a.sit > .06 && a.sit < .65) S.m.position.y -= Math.sin((a.sit - .06) / .59 * PI) * .04;
  const lvl = where === 'indoor' && room ? Math.max(room.spriteMin ?? .35, clamp(room.ambient.intensity / room.baseAmbient)) : 1;
  if (where === 'outdoor') S.mat.color.setRGB(1, .93, .84); else S.mat.color.setScalar(lvl);
  S.mat2.color.copy(S.mat.color);
  S.blob.position.set(_wp.x, _wp.y + .02, _wp.z);
  // silhouette shadow stretched along the ground, away from the sun / room lamp
  if (S.shMat.map !== S.mat.map) { S.shMat.map = S.mat.map; S.shMat.needsUpdate = true; }
  let away, len, op;
  if (where === 'outdoor') { away = Math.atan2(-SUN_DIR.x, -SUN_DIR.z); len = 1.6; op = .3; }
  else { const lp = room.lamp.position; away = Math.atan2(_wp.x - lp.x, _wp.z - lp.z); len = .75; op = .22 * clamp(room.lamp.intensity / room.baseLamp); }
  S.shadow.position.set(_wp.x, _wp.y + .025, _wp.z);
  S.shadow.rotation.y = away;
  S.shadow.scale.set(H * asp * Math.abs(fv), 1, -H * len);
  S.shMat.opacity = op * (a.sit > .5 ? .6 : 1);
  const bw = a.dog ? .55 : .75; S.blob.scale.set(bw, 1, bw * .6);
  // the rose rides in the holder's hand
  if (roseHolder === a) {
    if (rose.parent !== S.g) S.g.add(rose);
    const W = H * asp;
    if (S.cur === 'saro-offer') { rose.position.set(.44 * W * flip, .6 * H, .06); rose.rotation.set(0, 0, -1.25 * flip); }
    else if (S.cur === 'dagini-reach') { rose.position.set(-.45 * W * flip, .6 * H, .06); rose.rotation.set(0, 0, 1.25 * flip); }
    else if (S.cur.endsWith('-sit')) { rose.position.set(.06, .33 * H, .36); rose.rotation.set(0, 0, .5); }
    else { rose.position.set(.08, .4 * H, .1); rose.rotation.set(0, 0, .55); }
  }
}

const marker = mesh(new THREE.RingGeometry(.45, .62, 40), new THREE.MeshBasicMaterial({ color: '#ffc47f', transparent: true, opacity: .8, depthWrite: false, side: THREE.DoubleSide }), scene, 0, 0, 0, false);
marker.rotation.x = -PI / 2;
const markerGlow = mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshBasicMaterial({ map: glowTex, color: '#ffc47f', transparent: true, opacity: .5, blending: THREE.AdditiveBlending, depthWrite: false }), marker, 0, 0, -.01, false);
void markerGlow;
marker.visible = false;
function showMarker(v, color = '#ffc47f') {
  if (!v) { marker.visible = false; return; }
  marker.visible = true; marker.position.set(v.x, (v.y || 0) + .03, v.z);
  marker.material.color.set(color); marker.children[0].material.color.set(color);
}

/* ---------- world switching ---------- */
let where = 'outdoor', room = null;
function setOutdoor() {
  where = 'outdoor'; outdoor.visible = true; indoor.visible = false;
  scene.fog = outdoorFog; scene.background = new THREE.Color('#f3c296');
  actors.forEach(a => { a.outdoors = true; });
}
function setRoom(r) {
  where = 'indoor'; outdoor.visible = false; indoor.visible = true;
  rooms.forEach(x => { x.g.visible = x === r; });
  room = r; scene.fog = null; scene.background = new THREE.Color('#0d0b0a');
  actors.forEach(a => { a.outdoors = false; a.root.position.y = 0; });
}

/* ---------- actor movement ---------- */
function moveTo(a, x, z, speed = 1.3) {
  return new Promise(res => { a.goal = { x, z, speed, res }; });
}
function face(a, h) { a.targetHeading = h; return wait(450); }
async function sitOn(a, seat, speed = 1.1) {
  const fx = seat.x + Math.sin(seat.h) * .5, fz = seat.z + Math.cos(seat.h) * .5;
  await moveTo(a, fx, fz, speed);
  a.targetHeading = seat.h; await wait(480);
  a.seatY = seat.y;
  const sx = a.root.position.x, sz = a.root.position.z;
  await tween(1100, k => {
    a.sit = k; a.lean = Math.sin(k * PI) * .38;
    a.root.position.x = lerp(sx, seat.x, k); a.root.position.z = lerp(sz, seat.z, k);
  });
  a.lean = 0;
}
async function standUp(a, seat) {
  const fx = seat.x + Math.sin(seat.h) * .5, fz = seat.z + Math.cos(seat.h) * .5;
  await tween(1000, k => {
    a.sit = 1 - k; a.lean = Math.sin(k * PI) * .4;
    a.root.position.x = lerp(seat.x, fx, k); a.root.position.z = lerp(seat.z, fz, k);
  });
  a.lean = 0; a.sit = 0;
}
function dogSit(on) { return tween(500, k => { pixel.sit = on ? k : 1 - k; }); }

function stepActor(a, dt) {
  const p = a.root.position;
  let moved = 0;
  if (a.goal) {
    const g = a.goal, dx = g.x - p.x, dz = g.z - p.z, d = Math.hypot(dx, dz);
    if (d < .03) { a.goal = null; g.res(); }
    else {
      const step = Math.min(d, g.speed * dt * clamp(.4 + d * 1.5, .4, 1));
      p.x += dx / d * step; p.z += dz / d * step; moved = step;
      a.targetHeading = Math.atan2(dx, dz);
    }
  } else if (a.follow && !state.locked) {
    const f = a.follow.root.position, h = a.follow.heading;
    const tx = f.x + Math.sin(h + a.followAngle) * a.followDist, tz = f.z + Math.cos(h + a.followAngle) * a.followDist;
    const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d > .35) {
      const step = Math.min(d - .3, dt * clamp(d * 1.6, 0, a.dog ? 3 : 2.2));
      p.x += dx / d * step; p.z += dz / d * step; moved = step;
      a.targetHeading = Math.atan2(dx, dz);
    } else if (a.follow) a.targetHeading = angleLerp(a.targetHeading, Math.atan2(f.x - p.x, f.z - p.z), dt * 2);
    if (where === 'indoor') confine(a);
  }
  if (a.manualMove) { moved = a.manualMove; a.manualMove = 0; }
  a.heading = angleLerp(a.heading, a.targetHeading, 1 - Math.exp(-dt * 9));
  const speed = moved / Math.max(dt, 1e-3);
  a.walk += (clamp(speed / 1.25) - a.walk) * (1 - Math.exp(-dt * 10));
  a.phase += moved * (2 * PI / (a.dog ? .9 : 1.35));
  if (a.outdoors && a.root.parent === scene && !a.noGround) p.y = groundY(p.x, p.z) + (a === dagini && onLanding(p) ? .16 : 0);
}
function onLanding(p) { const lx = p.x - HOME.x, lz = p.z - HOME.z; return lx > -4.2 && lx < -1.8 && lz > 8.15 && lz < 9.4; }
function confine(a) {
  if (!room) return;
  const p = a.root.position, mx = room.W / 2 - .35, mz = room.D / 2 - .35;
  p.x = clamp(p.x, -mx, mx); p.z = clamp(p.z, -mz, mz + 1.2);
  for (const o of room.obstacles) {
    const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), r = o.r + .25;
    if (d < r && d > 1e-4) { p.x = o.x + dx / d * r; p.z = o.z + dz / d * r; }
  }
}

/* ---------- player walking ---------- */
const state = { mode: 'title', locked: true, items: [], camYaw: 0, drive: null };
function walkPlayer(dt) {
  if (state.locked || state.mode !== 'walk') return;
  const yaw = state.camYaw;
  // camera-relative: up on the stick walks away from the camera, right goes screen-right
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
  const vx = fx * -input.y + rx * input.x;
  const vz = fz * -input.y + rz * input.x;
  const m = Math.hypot(vx, vz);
  if (m < .01) return;
  const speed = 1.65 * Math.min(1, m);
  const p = dagini.root.position, bx = p.x, bz = p.z;
  p.x += vx / m * speed * dt; p.z += vz / m * speed * dt;
  if (where === 'indoor') confine(dagini); else confineOutdoor(p);
  dagini.manualMove = Math.hypot(p.x - bx, p.z - bz);
  dagini.targetHeading = Math.atan2(vx, vz);
}
function confineOutdoor(p) {
  // keep out of the car body and the house; stay near the drive
  const c = car.position, ch = car.rotation.y;
  const lx = Math.cos(ch) * (p.x - c.x) - Math.sin(ch) * (p.z - c.z), lz = Math.sin(ch) * (p.x - c.x) + Math.cos(ch) * (p.z - c.z);
  if (Math.abs(lx) < 1.15 && Math.abs(lz) < 2.35) {
    const px = 1.15 - Math.abs(lx), pz = 2.35 - Math.abs(lz);
    let nx = lx, nz = lz;
    if (px < pz) nx = Math.sign(lx || 1) * 1.15; else nz = Math.sign(lz || 1) * 2.35;
    p.x = c.x + Math.cos(ch) * nx + Math.sin(ch) * nz; p.z = c.z - Math.sin(ch) * nx + Math.cos(ch) * nz;
  }
  const hx = p.x - HOME.x, hz = p.z - HOME.z;
  if (hx > -8.3 && hx < 2.3 && hz > 9.2 && hz < 16.8) p.z = HOME.z + 9.2;
  const anchor = state.area || c;
  const dx = p.x - anchor.x, dz = p.z - anchor.z, d = Math.hypot(dx, dz), R = state.areaR || 14;
  if (d > R) { p.x = anchor.x + dx / d * R; p.z = anchor.z + dz / d * R; }
}

/* ---------- camera ---------- */
const rig = { mode: 'fixed', pos: new THREE.Vector3(0, 30, -40), look: new THREE.Vector3(0, 0, 0), rate: 2.5, curLook: new THREE.Vector3() };
function cine(pos, look, rate = 2) { rig.mode = 'fixed'; rig.pos.copy(pos); rig.look.copy(look); rig.rate = rate; }
function updateCamera(dt, t) {
  const portrait = camera.aspect < .8;
  if (rig.mode === 'follow') {
    const p = dagini.root.position, d = portrait ? 7.2 : 5.6, h = portrait ? 3.6 : 2.9;
    rig.pos.set(p.x - Math.sin(state.camYaw) * d, p.y + h, p.z - Math.cos(state.camYaw) * d);
    rig.look.set(p.x + Math.sin(state.camYaw) * 1.5, p.y + 1.1, p.z + Math.cos(state.camYaw) * 1.5);
    rig.rate = 4;
  } else if (rig.mode === 'chase') {
    const p = car.position, h = car.rotation.y, d = portrait ? 9.5 : 7.5;
    rig.pos.set(p.x - Math.sin(h) * d, p.y + (portrait ? 3.6 : 2.9), p.z - Math.cos(h) * d);
    rig.look.set(p.x + Math.sin(h) * 5, p.y + 1.1, p.z + Math.cos(h) * 5);
    rig.rate = 6;
  } else if (rig.mode === 'room') {
    const p = dagini.root.position, k = portrait ? 1.55 : 1;
    rig.pos.set(p.x * (portrait ? .75 : .45), 4.6 * k * .9 + .4, p.z * .35 + 6.3 * k);
    rig.look.set(p.x * (portrait ? .85 : .55), .9, p.z * .5 - .8);
    rig.rate = 3;
  } else if (rig.mode === 'orbit') {
    const a = t * .00005;
    rig.pos.set(HOME.x + Math.sin(a) * 60 - 30, HOME.y + 22, HOME.z - 70 + Math.cos(a) * 20);
    rig.look.set(HOME.x - 3, HOME.y + 3, HOME.z + 10);
    rig.rate = 1;
  }
  const k = 1 - Math.exp(-dt * rig.rate);
  camera.position.lerp(rig.pos, k);
  rig.curLook.lerp(rig.look, k);
  camera.lookAt(rig.curLook);
  // shadows follow the action
  const focus = rig.mode === 'chase' ? car.position : dagini.root.position;
  sunLight.position.copy(focus).addScaledVector(SUN_DIR, 70);
  sunLight.target.position.copy(focus);
}
function snapCamera() { camera.position.copy(rig.pos); rig.curLook.copy(rig.look); camera.lookAt(rig.look); }

/* ---------- interactions ---------- */
let currentItem = null;
function setItems(list) { state.items = list; }
function updateAction() {
  let found = null;
  if (!state.locked) {
    const p = dagini.root.position;
    for (const it of state.items) {
      if (it.enabled && !it.enabled()) continue;
      const at = typeof it.at === 'function' ? it.at() : it.at;
      if (it.anywhere || Math.hypot(at.x - p.x, at.z - p.z) < (it.r || 1.3)) { found = it; break; }
    }
  }
  if (found !== currentItem) {
    currentItem = found;
    ui.action.hidden = !found;
    if (found) ui.action.textContent = found.label;
    ui.goal.classList.toggle('tap', !!found?.anywhere);
  }
}
ui.action.addEventListener('click', () => {
  const it = currentItem; if (!it || state.locked) return;
  audioCtx();
  currentItem = null; ui.action.hidden = true;
  it.run();
});
function lock(v) { state.locked = v; if (v) { ui.action.hidden = true; currentItem = null; } }

/* =========================================================
   STORY
   ========================================================= */
function attachTo(parent, obj) { parent.attach(obj); }
function carLocal(x, z) { const v = new THREE.Vector3(x, 0, z); return v.applyMatrix4(car.matrixWorld); }

async function chapterCar() {
  setOutdoor(); place('Pine Valley Road');
  car.position.copy(START); car.rotation.set(0, Math.atan2(road.getTangentAt(20 / ROAD_LEN).x, road.getTangentAt(20 / ROAD_LEN).z), 0);
  car.updateMatrixWorld();
  const sp = carLocal(-3.2, -2.6);
  dagini.root.position.set(sp.x, 0, sp.z); dagini.heading = dagini.targetHeading = car.rotation.y + PI * .3;
  saro.root.visible = false; pixel.root.visible = false;
  state.camYaw = car.rotation.y + .9; state.area = car.position; state.areaR = 10;
  rig.mode = 'follow'; updateCamera(1, 0); snapCamera();
  ui.controls.hidden = false; state.mode = 'walk'; lock(false);
  goal('Walk to the driver’s door (right side of the car)');
  say('A note on the car', 'Dagini, take the car and follow the road up into the hills. Don’t stop until you see a little cottage with a green door.');
  const doorSpot = () => carLocal(-1.3, -.62);
  setItems([{ at: doorSpot, r: 1.4, label: 'Open the door', run: getInCar }]);
  state.markerFn = doorSpot;
}

async function getInCar() {
  lock(true); goal(''); state.markerFn = null; showMarker(null); hush();
  const door = car.userData.door, h = car.rotation.y;
  const p0 = carLocal(-1.3, -.62), p1 = carLocal(-1.32, 0);
  cine(carLocal(-5.2, -2.6).setY(car.position.y + 2.2), carLocal(-.7, 0).setY(car.position.y + 1.0), 2.2);
  await moveTo(dagini, p0.x, p0.z, 1.1);
  await face(dagini, h + PI * .35);
  await tween(500, k => { dagini.reach = k * .75; });
  sfx.click();
  await tween(1100, k => { door.rotation.y = k * 1.15; dagini.reach = .75 * (1 - k); });
  // step into the opening, turn her back to the seat, lower in, swing legs round
  await moveTo(dagini, p1.x, p1.z, .8);
  await face(dagini, h - PI / 2);
  dagini.noGround = true;
  attachTo(car, dagini.root);
  dagini.heading = dagini.targetHeading = -PI / 2;
  dagini.seatY = .6;
  const L = dagini.root.position.clone();
  await tween(1100, k => { dagini.sit = k; dagini.inCar = k > .55; dagini.lean = Math.sin(k * PI) * .35; dagini.root.position.x = lerp(L.x, -.7, k); dagini.root.position.z = lerp(L.z, -.12, k); dagini.root.position.y = 0; });
  dagini.lean = 0;
  const h0 = -PI / 2;
  await tween(900, k => { dagini.root.position.x = lerp(-.7, -.38, k); dagini.heading = dagini.targetHeading = angleLerp(h0, 0, k); });
  await tween(900, k => { door.rotation.y = 1.15 * (1 - k); });
  sfx.thud();
  cine(carLocal(-2.6, 2.2).setY(car.position.y + 1.6), carLocal(-.4, 0).setY(car.position.y + 1.1), 2);
  goal('Start the engine');
  state.items = [{ at: () => dagini.root.getWorldPosition(new THREE.Vector3()), anywhere: true, label: 'Start the engine', run: startDrive }];
  lock(false); state.mode = 'seated';
}

async function startDrive() {
  lock(true); goal('');
  engine.on(); sfx.click();
  await wait(700);
  state.drive = { s: 20, speed: 0, lat: 0, steer: 0 };
  state.mode = 'drive'; rig.mode = 'chase';
  $('telemetry').hidden = false;
  goal('Stick up to drive · left / right to steer · down to brake');
  say('Dagini', 'Okay… up into the hills. Let’s see where this road goes.');
}

function updateDrive(dt) {
  const D = state.drive;
  const ending = D.s > PARK_S - 40;
  const gas = clamp(-input.y), brake = clamp(input.y);
  if (!ending) {
    D.speed += (gas * 7.5 - brake * 14 - .6 - D.speed * .04) * dt;
    D.speed = clamp(D.speed, 0, 24);
    D.steer += (input.x - D.steer) * (1 - Math.exp(-dt * 5));
    D.lat = clamp(D.lat - D.steer * D.speed * dt * .18, -2.3, 2.3);
  } else {
    const left = Math.max(0, PARK_S - D.s);
    D.speed = Math.min(D.speed + 4 * dt, Math.sqrt(2 * 2.6 * left) + .02, 22);
    D.lat += (0 - D.lat) * (1 - Math.exp(-dt * 1.5)); D.steer *= .9;
    if (!D.told) { D.told = true; goal('Almost there: the car parks itself in the driveway'); say('Dagini', 'A cottage with a green door… this must be it.'); }
  }
  D.s = Math.min(PARK_S, D.s + D.speed * dt);
  const u = D.s / ROAD_LEN, p = road.getPointAt(u), t = road.getTangentAt(u);
  const n = new THREE.Vector3(t.z, 0, -t.x).normalize();
  car.position.set(p.x + n.x * D.lat, p.y + .02, p.z + n.z * D.lat);
  const yaw = Math.atan2(t.x, t.z) - D.steer * .06 * clamp(D.speed / 8);
  car.rotation.set(0, yaw, 0); car.rotateX(-Math.asin(clamp(t.y, -1, 1)));
  car.userData.wheels.forEach(w => { w.spin.rotation.x += D.speed * dt / .35; if (w.front) w.hub.rotation.y = -D.steer * .4; });
  const braking = brake > .1 || ending;
  car.userData.brake[1].material.emissiveIntensity = car.userData.brake[-1].material.emissiveIntensity = braking ? 3 : .6;
  engine.set(D.speed);
  $('speed').textContent = Math.round(D.speed * 3.6);
  $('trip').style.width = (D.s / PARK_S * 100) + '%';
  $('left').textContent = ((PARK_S - D.s) / 1000).toFixed(2) + ' km to the cottage';
  if (ending && D.s >= PARK_S - .05 && !D.parked) { D.parked = true; parked(); }
}

async function parked() {
  state.mode = 'seated'; engine.off(); $('telemetry').hidden = true;
  car.userData.wheels.forEach(w => { w.hub.rotation.y = 0; });
  place('Hilltop House'); goal('');
  await wait(600);
  goal('Tap “Get out of the car” to step out');
  say('Dagini', 'The lights are on inside. I wonder who’s here…');
  state.items = [{ at: () => dagini.root.getWorldPosition(new THREE.Vector3()), anywhere: true, label: 'Get out of the car', run: getOut }];
  lock(false);
}

async function getOut() {
  lock(true); goal('');
  const door = car.userData.door, h = car.rotation.y;
  cine(carLocal(-5, 1.5).setY(car.position.y + 2), carLocal(-1, -.2).setY(car.position.y + 1), 2);
  sfx.click();
  await tween(900, k => { door.rotation.y = k * 1.15; });
  await tween(800, k => { dagini.root.position.x = lerp(-.38, -.7, k); dagini.heading = dagini.targetHeading = angleLerp(0, -PI / 2, k); });
  await tween(1000, k => { dagini.sit = 1 - k; dagini.inCar = k < .45; dagini.lean = Math.sin(k * PI) * .4; dagini.root.position.x = lerp(-.7, -1.45, k); dagini.root.position.z = lerp(-.12, .05, k); });
  dagini.lean = 0;
  scene.attach(dagini.root);
  dagini.heading = dagini.targetHeading = h - PI / 2; dagini.noGround = false;
  dagini.root.rotation.set(0, dagini.heading, 0);
  const away = carLocal(-1.9, -1.1); await moveTo(dagini, away.x, away.z, 1.0);
  await tween(900, k => { door.rotation.y = 1.15 * (1 - k); });
  sfx.thud();
  chapterPorch();
}

function chapterPorch() {
  state.mode = 'walk'; state.camYaw = Math.atan2(-.35, 1); state.area = HOME.clone().add(new THREE.Vector3(-3, 0, 5)); state.areaR = 9;
  rig.mode = 'follow';
  saro.root.visible = true; pixel.root.visible = true;
  saro.root.position.set(HOME.x - 3, HOME.y, HOME.z + 11.2); saro.heading = saro.targetHeading = PI; saro.behind = 1;
  saro.noGround = true; saro.root.position.y = HOME.y;
  roseHolder = saro; rose.visible = false; rose.scale.setScalar(.72);
  pixel.root.position.set(HOME.x - 3.4, HOME.y, HOME.z + 11.8); pixel.heading = pixel.targetHeading = PI; pixel.noGround = true;
  goal('Walk up to the green door and ring the bell');
  const bellSpot = HOME.clone().add(new THREE.Vector3(-3.1, 0, 8.4));
  state.markerFn = () => bellSpot;
  setItems([{ at: bellSpot, r: 1.1, label: 'Ring the bell', run: ringBell }]);
  lock(false);
}

async function ringBell() {
  lock(true); goal(''); state.markerFn = null; showMarker(null);
  const H = HOME, landing = H.clone().add(new THREE.Vector3(-3.05, 0, 8.55));
  await moveTo(dagini, landing.x, landing.z, 1);
  await face(dagini, .3);
  await tween(450, k => { dagini.reach = k * .75; });
  sfx.bell(); house.bell.material.emissiveIntensity = 3;
  await tween(500, k => { dagini.reach = .75 * (1 - k); });
  house.bell.material.emissiveIntensity = .8;
  // step back down onto the path to wait
  const wait1 = H.clone().add(new THREE.Vector3(-3, 0, 7.35));
  await moveTo(dagini, wait1.x, wait1.z, .7);
  await face(dagini, 0);
  // side-on cinematic shot of the doorway
  cine(H.clone().add(new THREE.Vector3(1.3, 1.65, 6.6)), H.clone().add(new THREE.Vector3(-3.2, 1.25, 8.6)), 1.4);
  await wait(1500);
  sfx.click(); await wait(300); sfx.creak();
  await tween(2000, k => { house.door.rotation.y = 1.75 * k; }, k => 1 - Math.pow(1 - k, 3));
  // Saro walks out slowly, rose hidden behind his back; Pixel trots after him
  pixel.goal = null;
  moveTo(pixel, H.x - 3.9, H.z + 7.9, 1.3).then(() => { pixel.targetHeading = PI * .8; dogSit(true); sfx.woof(); });
  await moveTo(saro, H.x - 3, H.z + 9.7, .55);
  saro.noGround = false;
  await moveTo(saro, H.x - 3, H.z + 8.3, .5);
  saro.targetHeading = PI;
  cine(H.clone().add(new THREE.Vector3(.4, 1.45, 7.6)), H.clone().add(new THREE.Vector3(-3, 1.3, 7.85)), 1.2);
  await say('Saro', 'You made it. Welcome, Dagini.', 900);
  // the reveal: a small bow while the rose comes out from behind his back
  await tween(1600, k => { rose.visible = k > .4; saro.behind = 1 - k; saro.offer = k; saro.bow = Math.sin(k * PI) * .9 + k * .25; });
  await say('Saro', 'This is for you.', 700);
  await tween(900, k => { dagini.reach = k; });
  roseHolder = dagini; await wait(350);
  await tween(900, k => { saro.offer = 1 - k; saro.bow = .25 * (1 - k); dagini.reach = 1 - k; dagini.hold = k; });
  await say('Dagini', 'It’s beautiful… thank you, Saro.', 900);
  pixel.bark = 1; sfx.woof(); setTimeout(() => { pixel.bark = 0; }, 300);
  await say('Saro', 'Come on in. Pixel has been waiting by the door all evening.', 600);
  dogSit(false);
  saro.targetHeading = 0;
  moveTo(pixel, H.x - 3, H.z + 11, 1.6);
  const enter = moveTo(saro, H.x - 3, H.z + 10.4, 1.0);
  await wait(700);
  moveTo(dagini, H.x - 3, H.z + 9.6, 1.0);
  await enter;
  await fadeOut();
  house.door.rotation.y = 0;
  enterRoom(0);
}

/* ---------- rooms ---------- */
const ROOM_NAMES = ['Coffee by the Window', 'A Song for You', 'The Little Cinema', 'Dagini’s Gallery', 'A Note for You'];
let roomIndex = -1;
async function enterRoom(i) {
  roomIndex = i;
  ui.fade.classList.add('on');
  await wait(i === 0 ? 50 : 650);
  const r = rooms[i];
  setRoom(r);
  [dagini, saro, pixel].forEach(a => { a.goal = null; a.sit = 0; a.noGround = false; scene.attach(a.root); });
  dagini.root.position.set(.3, 0, r.D / 2 - .7); dagini.heading = dagini.targetHeading = PI;
  saro.root.position.set(-1, 0, r.D / 2 - .4); saro.heading = saro.targetHeading = PI;
  pixel.root.position.set(1.4, 0, r.D / 2 - .5); pixel.heading = pixel.targetHeading = PI;
  saro.follow = dagini; saro.followAngle = PI + .9; saro.followDist = 1.3;
  pixel.follow = dagini; pixel.followAngle = PI - 1.1; pixel.followDist = 1.2;
  r.doorPivot.rotation.y = 0; r.doorGlow.material.opacity = 0; r.unlocked = false;
  place(`${ROOM_NAMES[i]} · ${i + 1}/5`);
  rig.mode = 'room'; state.mode = 'walk'; state.camYaw = PI;
  updateCamera(1, 0); snapCamera();
  await fadeIn();
  setItems([]);
  [roomCoffee, roomSong, roomCinema, roomGallery, roomNote][i]();
}
function unlockDoor(line) {
  const r = room; r.unlocked = true; sfx.chime();
  goal('The next door is open — walk through it');
  if (line) say('Saro', line);
  tween(800, k => { r.doorGlow.material.opacity = k * .8; r.doorPivot.rotation.y = k * 1.25; });
  state.markerFn = () => r.doorAt;
  setItems([{ at: r.doorAt, r: 1.1, label: 'Next room', run: () => { lock(true); state.markerFn = null; showMarker(null); hush(); goal(''); moveTo(dagini, r.doorAt.x, r.doorAt.z - 1.2, 1.2).then(() => enterRoom(roomIndex + 1)); } }]);
  lock(false);
}

function roomCoffee() {
  lock(false);
  goal('Walk to the table by the window');
  say('Saro', 'I saved you the window seat. The view is best right about now.');
  const spot = new THREE.Vector3(R1.table.x, 0, R1.table.z + 1.2);
  state.markerFn = () => spot;
  setItems([{ at: spot, r: 1.2, label: 'Sit for coffee', run: coffeeScene }]);
}
async function coffeeScene() {
  lock(true); state.markerFn = null; showMarker(null); goal(''); hush();
  saro.follow = pixel.follow = null;
  cine(new THREE.Vector3(R1.table.x, 1.35, R1.table.z + 3.4), new THREE.Vector3(R1.table.x, .95, R1.table.z - .7), 1.5);
  await Promise.all([
    (async () => { await moveTo(dagini, R1.table.x - 1.5, R1.table.z, 1.1); await sitOn(dagini, R1.seats.guest); })(),
    (async () => { await wait(300); await moveTo(saro, R1.table.x + 1.5, R1.table.z, 1.1); await sitOn(saro, R1.seats.host); })(),
    moveTo(pixel, R1.table.x, R1.table.z + .75, 1.4).then(() => { pixel.targetHeading = 0; return dogSit(true); })
  ]);
  await say('Saro', 'Careful, it’s hot. Filter coffee, just the way you like it.');
  await say('Dagini', 'Mmm… perfect. And this view is unreal.');
  await say('Saro', 'I wanted you to see the hills at sunset. Pixel insisted too.');
  pixel.bark = 1; sfx.woof(); setTimeout(() => { pixel.bark = 0; }, 300);
  await wait(1200);
  dogSit(false);
  await Promise.all([standUp(dagini, R1.seats.guest), standUp(saro, R1.seats.host)]);
  saro.follow = dagini; pixel.follow = dagini;
  rig.mode = 'room';
  unlockDoor('Come, there’s something I want you to hear.');
}

function roomSong() {
  lock(false);
  goal('Walk to the speaker and switch it on');
  say('Saro', 'Turn on the speaker, Dagini. I picked a song for us.');
  const spot = new THREE.Vector3(-3.5, 0, -2.4);
  state.markerFn = () => spot;
  setItems([{ at: spot, r: 1.1, label: 'Turn on the speaker', run: songScene }]);
}
async function songScene() {
  lock(true); state.markerFn = null; showMarker(null); goal(''); hush();
  routeSong();
  song.currentTime = 0; songVolume(1);
  await face(dagini, Math.atan2(-4.1 + 3.5, -3.2 + 2.4));
  await tween(400, k => { dagini.reach = k * .6; });
  sfx.click(); props.speakerLed.material.emissive.set('#40ff90'); props.speakerLed.material.emissiveIntensity = 3;
  await tween(400, k => { dagini.reach = .6 * (1 - k); });
  saro.follow = pixel.follow = null;
  say('Saro', 'Now come sit with me.');
  cine(new THREE.Vector3(2.5, 2.6, 4), new THREE.Vector3(0, .8, -.6), 1.6);
  await Promise.all([sitOn(dagini, R2.seats.guest), (async () => { await wait(250); await sitOn(saro, R2.seats.host); })(), moveTo(pixel, 0, -.2, 1.2).then(async () => { pixel.targetHeading = 0; await dogSit(true); })]);
  hush();
  // camera in front of the two of them, the light show on the wall behind
  cine(new THREE.Vector3(0, 1.35, 2.7), new THREE.Vector3(0, 1.15, -1.2), 1.1);
  // lights go down, wall colours come up
  await tween(1800, k => { room.ambient.intensity = lerp(R2.baseAmbient, .03, k); room.lamp.intensity = lerp(R2.baseLamp, 0, k); props.show.level = k; });
  playSong();
}
function fmt(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
function playSong() {
  let finished = false;
  const finish = async () => {
    if (finished) return; finished = true;
    song.removeEventListener('timeupdate', onTime); song.removeEventListener('ended', finish);
    ui.skip.hidden = true;
    await tween(1200, k => { songVolume(1 - k); });
    song.pause(); songVolume(1);
    await tween(1800, k => { room.ambient.intensity = lerp(.03, R2.baseAmbient, k); room.lamp.intensity = lerp(0, R2.baseLamp, k); props.show.level = 1 - k; });
    await say('Saro', 'That song always makes me think of you.');
    rig.mode = 'room';
    dogSit(false);
    await Promise.all([standUp(dagini, R2.seats.guest), standUp(saro, R2.seats.host)]);
    saro.follow = dagini; pixel.follow = dagini;
    unlockDoor('Next up: movie time.');
  };
  const onTime = () => {
    const d = song.duration;
    if (!isFinite(d)) return;
    const half = song.currentTime >= d * .5;
    goal(`♫ Now playing · ${fmt(song.currentTime)} / ${fmt(d)}${half ? ' · you can skip now' : ''}`);
    if (half && ui.skip.hidden) ui.skip.hidden = false;
  };
  song.addEventListener('timeupdate', onTime);
  song.addEventListener('ended', finish);
  ui.skip.onclick = finish;
  ui.skip.textContent = 'Skip song ⏭';
  goal('♫ Now playing…');
  song.play().catch(() => {
    goal('Tap “Play song” to start the music');
    state.items = [{ at: dagini.root.position, anywhere: true, label: '▶ Play song', run: () => { routeSong(); song.play().catch(() => {}); } }];
    lock(false);
    const off = () => { lock(true); song.removeEventListener('playing', off); };
    song.addEventListener('playing', off);
  });
}

function roomCinema() {
  lock(false);
  goal('Sit on the sofa');
  say('Saro', 'Movie time! Grab a seat on the sofa.');
  loadYouTube();
  const spot = new THREE.Vector3(0, 0, -.2);
  state.markerFn = () => spot;
  setItems([{ at: spot, r: 1.3, label: 'Sit on the sofa', run: cinemaScene }]);
}
let ytReady;
function loadYouTube() {
  if (ytReady) return ytReady;
  ytReady = new Promise((res, rej) => {
    if (window.YT?.Player) return res(window.YT);
    window.onYouTubeIframeAPIReady = () => res(window.YT);
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.onerror = rej; document.head.append(s);
    setTimeout(() => rej(new Error('timeout')), 12000);
  });
  ytReady.catch(() => {});
  return ytReady;
}
async function cinemaScene() {
  lock(true); state.markerFn = null; showMarker(null); goal(''); hush();
  saro.follow = pixel.follow = null;
  cine(new THREE.Vector3(1.8, 2.2, 4.6), new THREE.Vector3(0, .8, .8), 1.6);
  await Promise.all([sitOn(dagini, R3.seats.guest), (async () => { await wait(250); await sitOn(saro, R3.seats.host); })(), moveTo(pixel, 1.25, .2, 1.2).then(async () => { pixel.targetHeading = PI; await dogSit(true); })]);
  cine(new THREE.Vector3(0, 1.6, 2.3), new THREE.Vector3(0, 1.55, -4), 1.2);
  await tween(1500, k => { room.ambient.intensity = lerp(.9, .05, k); room.lamp.intensity = lerp(60, 0, k); props.tvScreen.material.emissiveIntensity = k * 1.2; });
  await wait(400);
  playFilm();
}
const tvCorners = [[-1.55, .875], [1.55, .875], [-1.55, -.875], [1.55, -.875]].map(([x, y]) => new THREE.Vector3(x, y, 0));
function placeTV() {
  const el = $('tv-screen'), v = new THREE.Vector3();
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const c of tvCorners) {
    v.copy(c).applyMatrix4(props.tvScreen.matrixWorld).project(camera);
    const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  Object.assign(el.style, { left: x0 + 'px', top: y0 + 'px', width: (x1 - x0) + 'px', height: (y1 - y0) + 'px' });
}
function playFilm() {
  const tv = $('tv'), status = $('tv-status'), btn = $('tv-skip'), play = $('tv-play');
  tv.hidden = false; btn.hidden = true; play.hidden = true; status.textContent = 'The film is starting on the TV…';
  let player, poll, done = false, started = false;
  const finish = async () => {
    if (done) return; done = true;
    clearInterval(poll); clearTimeout(nudge); try { player?.destroy(); } catch {}
    $('tv-player').replaceWith(Object.assign(document.createElement('div'), { id: 'tv-player' }));
    tv.hidden = true;
    await tween(1500, k => { room.ambient.intensity = lerp(.05, .9, k); room.lamp.intensity = lerp(0, 60, k); props.tvScreen.material.emissiveIntensity = 1.2 * (1 - k); });
    await say('Saro', 'Okay, one more surprise. I put something together for you.');
    rig.mode = 'room'; dogSit(false);
    await Promise.all([standUp(dagini, R3.seats.guest), standUp(saro, R3.seats.host)]);
    saro.follow = dagini; pixel.follow = dagini;
    unlockDoor();
  };
  btn.onclick = finish;
  play.onclick = () => { try { player.unMute(); player.setVolume(100); player.playVideo(); } catch {} };
  const nudge = setTimeout(() => { if (!started) { play.hidden = false; status.textContent = 'Tap “Play” to start the film.'; } }, 3000);
  const fallback = msg => { status.textContent = msg; btn.hidden = false; play.hidden = true; };
  loadYouTube().then(YT => {
    player = new YT.Player('tv-player', {
      videoId: 'vg6fuN0oO2Y', width: '100%', height: '100%',
      playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, rel: 0, playsinline: 1, modestbranding: 1, cc_load_policy: 0 },
      events: {
        onReady: e => { e.target.unMute(); e.target.setVolume(100); e.target.playVideo(); },
        onStateChange: e => {
          if (e.data === YT.PlayerState.PLAYING) { started = true; play.hidden = true; status.textContent = ''; }
          if (e.data === YT.PlayerState.ENDED) finish();
        },
        onError: () => fallback('This video can’t play here. Tap Continue.')
      }
    });
    poll = setInterval(() => {
      try { const d = player.getDuration(), c = player.getCurrentTime(); if (d > 0 && c >= d * .5 && btn.hidden) { btn.hidden = false; } } catch {}
    }, 500);
  }).catch(() => fallback('The video couldn’t load (check your connection). Tap Continue.'));
}

function roomGallery() {
  lock(false);
  say('Saro', 'Some of my favourite moments. Take a closer look at each one.');
  const update = () => goal(`Look closer at every photo · ${R4.frames.filter(f => f.seen).length} / ${R4.frames.length}`);
  update();
  state.markerFn = () => R4.frames.find(f => !f.seen)?.at;
  setItems(R4.frames.map(f => ({ at: f.at, r: 1.05, label: f.seen ? 'Look again' : 'Look closer', run: () => openPhoto(f, update) })));
}
function openPhoto(f, update) {
  lock(true);
  $('photo-img').src = f.src.replace('gallery-sm', 'gallery');
  $('photo').hidden = false;
  $('photo-close').onclick = () => {
    $('photo').hidden = true; f.seen = true; f.glow.material.opacity = .35;
    update();
    if (R4.frames.every(x => x.seen) && !room.unlocked) unlockDoor('You saw every one. One last room, Dagini.');
    else { roomGalleryItems(update); lock(false); }
  };
}
function roomGalleryItems(update) {
  setItems(R4.frames.map(f => ({ at: f.at, r: 1.05, label: f.seen ? 'Look again' : 'Look closer', run: () => openPhoto(f, update) })));
}

function roomNote() {
  lock(false);
  goal('Walk to the table and read the letter');
  say('Saro', 'I wrote you something. Go ahead, read it.');
  state.markerFn = () => R5.letterAt;
  setItems([{ at: R5.letterAt, r: 1.1, label: 'Read the letter', run: readLetter }]);
}
async function readLetter() {
  lock(true); state.markerFn = null; showMarker(null); goal(''); hush();
  saro.follow = pixel.follow = null;
  await moveTo(dagini, 0, -.15, 1); await face(dagini, PI);
  cine(new THREE.Vector3(1.4, 1.9, 1.6), new THREE.Vector3(0, 1.0, -.7), 1.5);
  await tween(600, k => { dagini.hold = 1 - k * .3; dagini.bow = k * .4; });
  sfx.chime();
  $('poem').hidden = false;
  $('poem-close').onclick = async () => {
    $('poem').hidden = true;
    await tween(600, k => { dagini.bow = .4 * (1 - k); dagini.hold = .7 + .3 * k; });
    await moveTo(saro, .9, .1, .9);
    saro.targetHeading = -PI / 2; dagini.targetHeading = PI / 2;
    moveTo(pixel, .4, .9, 1.2).then(() => { pixel.targetHeading = PI; dogSit(true); });
    cine(new THREE.Vector3(.4, 1.55, 2.4), new THREE.Vector3(.45, 1.35, 0), 1.2);
    await wait(1500); hush();
    ui.controls.hidden = true; goal('');
    // the painted memory of the evening, then the question
    await fadeOut();
    $('memory').hidden = false; $('hud-hide')?.remove(); document.querySelector('.hud').hidden = true;
    await fadeIn();
    await wait(1500);
    await say('Saro', 'This is how I’ll remember tonight. Coffee, the hills, Pixel… and you.');
    await wait(1200);
    await say('Saro', 'There’s one more thing I want to ask you.');
    hush();
    askQuestion();
  };
}

function askQuestion() {
  const ask = $('ask'), yes = $('ask-yes'), no = $('ask-no');
  ask.hidden = false;
  // "No" never lets itself be caught
  const dodge = e => {
    e?.preventDefault?.();
    const r = no.getBoundingClientRect(), pad = 16;
    let x, y, tries = 0;
    do {
      x = pad + Math.random() * (innerWidth - r.width - pad * 2);
      y = pad + Math.random() * (innerHeight - r.height - pad * 2);
    } while (tries++ < 20 && Math.hypot(x - r.left, y - r.top) < 140);
    no.classList.add('loose');
    no.style.left = x + 'px'; no.style.top = y + 'px';
  };
  ['pointerenter', 'pointerdown', 'touchstart', 'focus', 'click'].forEach(t => no.addEventListener(t, dodge, { passive: false }));
  yes.onclick = async () => {
    ask.hidden = true; no.remove();
    audioCtx(); routeSong();
    // the painted picture stays on screen while 1:40–1:50 of the song swells up
    $('memory').hidden = false;
    song.currentTime = 100; songVolume(0);
    song.play().catch(() => {});
    await tween(10000, k => songVolume(.05 + .95 * k), k => k);
    // the original ending: fade to the hills circling around the cottage
    const fadeSong = tween(2400, k => songVolume(1 - k), k => k).then(() => { song.pause(); songVolume(1); });
    await fadeOut();
    showEnding();
    await fadeIn();
    await fadeSong;
  };
}
function showEnding() {
  $('memory').hidden = true; $('ask').hidden = true;
  ui.controls.hidden = true; goal(''); hush();
  document.querySelector('.hud').hidden = true;
  showMarker(null); rose.visible = false; roseHolder = null;
  setOutdoor(); actors.forEach(a => { a.root.visible = false; });
  rig.mode = 'orbit'; updateCamera(1, 0); snapCamera();
  $('end').hidden = false;
}
function hearts() {
  const box = $('hearts');
  box.hidden = false;
  for (let i = 0; i < 28; i++) {
    const h = document.createElement('i');
    h.textContent = '❤';
    h.style.left = Math.random() * 100 + 'vw';
    h.style.animationDelay = (Math.random() * 4) + 's';
    h.style.fontSize = (18 + Math.random() * 26) + 'px';
    box.append(h);
  }
}

/* =========================================================
   LOOP
   ========================================================= */
let last = performance.now();
function frame(t, manual) {
  if (!manual) requestAnimationFrame(frame);
  if (window.__sim && !manual) return;
  const dt = Math.min(.05, (t - last) / 1000); last = t; now = t;
  readInput();
  runJobs();
  if (state.mode === 'drive' && state.drive && !state.drive.parked) updateDrive(dt);
  walkPlayer(dt);
  for (const a of actors) { stepActor(a, dt); a.dog ? poseDog(a, dt, t) : poseHuman(a, dt, t); }
  updateAction();
  const m = state.markerFn?.();
  if (m && !state.locked) {
    const y = where === 'outdoor' ? groundY(m.x, m.z) : 0;
    showMarker({ x: m.x, y, z: m.z }, where === 'indoor' ? ['#f7bd75', '#ad8bff', '#66d9ff', '#ff9db7', '#ffc66f'][roomIndex] : '#ffc47f');
    const s = 1 + Math.sin(t * .005) * .08; marker.scale.set(s, s, s);
  } else marker.visible = false;
  // room ambience
  if (where === 'indoor') {
    room.fill.intensity = room.fillBase * clamp(room.ambient.intensity / room.baseAmbient);
    if (roomIndex === 0) props.cups.forEach(c => c.userData.steam.forEach((p, i) => { const k = ((t * .0004 + i / 3) % 1); p.position.set(Math.sin(t * .002 + i) * .02, .12 + k * .2, 0); p.material.opacity = .22 * (1 - k); p.lookAt(camera.position); }));
    if (roomIndex === 1) {
      const S = props.show, lv = S.level, m2 = musicLevel(t);
      S.wash.forEach((p, i) => {
        p.material.opacity = lv * (.25 + m2.bass * .75) * (.55 + .45 * Math.sin(t * .0011 * (1 + i * .23) + i * 2));
        p.position.x = -3 + i + Math.sin(t * .0005 * (i + 1) + i) * 1.4;
        p.position.y = 1.6 + Math.sin(t * .0007 * (i + 2)) * .6;
        p.material.color.setHSL(((t * .00004) + i / 7) % 1, .9, .55);
        const s = .8 + m2.bass * .6; p.scale.set(s, s, 1);
      });
      S.sideWash.forEach((p, i) => { p.material.opacity = lv * (.25 + m2.mid * .6); p.material.color.setHSL(((t * .00003) + .3 + i * .4) % 1, .9, .5); });
      S.strip.material.emissiveIntensity = lv * (1 + m2.bass * 3); S.strip.material.emissive.setHSL((t * .0001) % 1, 1, .5);
      S.spots.forEach((s, i) => { s.intensity = lv * (20 + m2.bass * 60); s.color.setHSL(((t * .00005) + i / 3) % 1, 1, .55); s.target.position.x = -3 + i * 3 + Math.sin(t * .0008 + i * 2) * 1.5; });
      props.speakerCones.scale.setScalar(1 + (lv ? m2.bass * .03 : 0));
    }
    if (roomIndex === 2 && props.tvScreen.material.emissiveIntensity > 0) props.tvScreen.material.emissive.setHSL(.55 + Math.sin(t * .001) * .1, .6, .5 + Math.sin(t * .003) * .1);
    if (roomIndex === 3) R4.frames.forEach(f => { if (!f.seen) f.glow.material.opacity = Math.hypot(f.at.x - dagini.root.position.x, f.at.z - dagini.root.position.z) < 1.05 ? .5 : 0; });
    if (roomIndex === 4) props.candles.forEach((c, i) => { const f = .85 + Math.sin(t * .013 + i * 3) * .08 + Math.sin(t * .031 + i) * .06; c.flame.scale.set(1, 1.8 * f, 1); c.fl.material.opacity = .5 * f; c.fl.lookAt(camera.position); if (c.light) c.light.intensity = 2.2 * f; });
  }
  updateCamera(dt, t);
  camera.updateMatrixWorld();
  actors.forEach(a => updateSprite(a, dt));
  if (!$('tv').hidden) { camera.updateMatrixWorld(); placeTV(); }
  if (where === 'outdoor') sky.position.copy(camera.position);
  if (!window.__sim) renderer.render(scene, camera);
}

/* ---------- boot ---------- */
buildTerrain(); buildRoad(); buildTrees(); buildCottage(); buildRooms();
setOutdoor();
car.position.copy(START);
car.rotation.y = Math.atan2(road.getTangentAt(20 / ROAD_LEN).x, road.getTangentAt(20 / ROAD_LEN).z);
actors.forEach(a => { a.root.visible = false; });
rig.mode = 'orbit'; updateCamera(1, 0); snapCamera();
requestAnimationFrame(frame);
renderer.compile(scene, camera);

const begin = $('begin');
begin.disabled = false; begin.textContent = 'Begin';
begin.addEventListener('click', async () => {
  audioCtx();
  try { await ac?.resume(); } catch {}
  routeSong();
  song.muted = true;
  song.play().then(() => { song.pause(); song.currentTime = 0; song.muted = false; }).catch(() => { song.muted = false; });
  await fadeOut();
  $('title').hidden = true;
  $('restart').hidden = false;
  dagini.root.visible = true;
  chapterCar();
  await fadeIn();
});
$('restart').addEventListener('click', () => location.reload());
$('again').addEventListener('click', () => location.reload());
window.__game = { state, dagini, saro, car, rig, enterRoom };
// Preview link for checking the characters: #preview
if (location.hash === '#preview') {
  $('title').hidden = true;
  actors.forEach(a => { a.root.visible = true; });
  roseHolder = dagini; rose.scale.setScalar(.72);
  enterRoom(0).then(() => {
    saro.follow = pixel.follow = null; lock(true); hush(); goal('');
    dagini.root.position.set(-.45, 0, 1.2); dagini.heading = dagini.targetHeading = 0;
    saro.root.position.set(.45, 0, 1.2); saro.heading = saro.targetHeading = 0;
    pixel.root.position.set(1.2, 0, 1.6); pixel.heading = pixel.targetHeading = -.6;
    cine(new THREE.Vector3(0, 1.45, 3.3), new THREE.Vector3(0, 1.05, 1.2), 50);
  });
}
// Preview link for the final question: #ask
if (location.hash === '#ask') { $('title').hidden = true; document.querySelector('.hud').hidden = true; $('memory').hidden = false; askQuestion(); }
if (location.hash === '#ending') { $('title').hidden = true; showEnding(); }
if (location.hash === '#memory') { $('title').hidden = true; document.querySelector('.hud').hidden = true; $('memory').hidden = false; }
