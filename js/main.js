// The Falmouth Cat Rescue: walk round Falmouth, lead stray cats home to the
// Cat Rescue HQ, swap between the family, and fill the cat album.
import * as THREE from 'three';
import { mat } from './kit.js';
import { WATER_Y } from './terrain.js';
import { setupWorld } from './setup.js';
import { buildWorld } from './world.js';
import { makeRescue, freshStats, RULES } from './rescue.js';
import { makePerson } from './people.js';
import { makeCat } from './catmodel.js';
import { FAMILY } from './family.js';
import { DOGS, dogAt } from './dogs.js';
import { makeDog } from './dogmodel.js';
import { KINDS, KIND } from './cats-data.js';
import { HQ, START, SIGHTS, PATHS, POND, DOCKS } from './sights.js';
import { LM } from './solids.js';
import { ENDING, HINTS } from './content.js';
import { T } from './terrain.js';
import { makeSound } from './sound.js';
import { makeNetGame } from './netgame.js';
import { TOWN_URL, CODE, PHONE, TEST_COPY, connectTown, rememberCode } from './town-link.js';

const $ = (id) => document.getElementById(id);
const TOTAL_KINDS = KINDS.length;

// ---------- save ----------
const SAVE_KEY = 'falmouthCats.v1';
let save = { stats: freshStats(), me: 0, muted: false };
try {
  const s = JSON.parse(localStorage.getItem(SAVE_KEY));
  if (s && s.stats) save = { ...save, ...s, stats: { ...freshStats(), ...s.stats } };
} catch { /* private mode or blocked storage: play without saving */ }
function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* storage full or blocked */ } }

// ---------- renderer and scene ----------
const canvas = $('game');
const COARSE = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9dcff');
scene.fog = new THREE.Fog('#dff2ff', 220, 950);
const camera = new THREE.PerspectiveCamera(58, 1, 0.5, 2200);

const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
  uniforms: { horizon: { value: scene.fog.color }, mid: { value: new THREE.Color('#a9dcff') }, top: { value: new THREE.Color('#6cc0f7') } },
  vertexShader: `varying vec3 vDir;
    void main() { vDir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = 0.0; }`,
  fragmentShader: `uniform vec3 horizon, mid, top; varying vec3 vDir;
    void main() { float h = normalize(vDir).y; vec3 c = mix(horizon, mid, smoothstep(0.0, 0.25, h));
      gl_FragColor = vec4(mix(c, top, smoothstep(0.25, 0.9, h)), 1.0);
      #include <colorspace_fragment>
    }`,
}));
sky.frustumCulled = false; sky.renderOrder = -1000;
scene.add(sky);

// Shadows fade out at the edge of the shadow area, and faces turned from the sun skip them.
function patchChunk(name, from, to) {
  const src = THREE.ShaderChunk[name];
  if (src.includes(from)) THREE.ShaderChunk[name] = src.replace(from, to);
}
patchChunk('shadowmap_pars_fragment', 'return shadow;', `vec2 edge = abs(shadowCoord.xy - 0.5);
  return mix(shadow, 1.0, smoothstep(0.42, 0.495, max(edge.x, edge.y)));`);
// Ground under the water skips shadows too: seen through the sea they shimmered as the
// shadow area followed the player. The flat sea surface takes them instead.
const VERT_GUARD = '#if ( defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 || NUM_POINT_LIGHT_SHADOWS > 0 ) ) || ( NUM_SPOT_LIGHT_COORDS > 0 )';
THREE.ShaderChunk.shadowmap_pars_vertex = `${VERT_GUARD}\nvarying float vWorldY;\n#endif\n` + THREE.ShaderChunk.shadowmap_pars_vertex;
patchChunk('shadowmap_vertex', 'vec4 shadowWorldPosition;', 'vec4 shadowWorldPosition;\n\tvWorldY = worldPosition.y;');
THREE.ShaderChunk.shadowmap_pars_fragment = '#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0\nvarying float vWorldY;\n#endif\n' + THREE.ShaderChunk.shadowmap_pars_fragment;
patchChunk('lights_fragment_begin',
  'getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] )',
  'mix( 1.0, getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ), smoothstep( 0.0, 0.12, dot( geometryNormal, directLight.direction ) ) * step( ' + (WATER_Y - 0.15).toFixed(2) + ', vWorldY ) )');

scene.add(new THREE.HemisphereLight('#eef8ff', '#d9c9a2', 1.7));
const sun = new THREE.DirectionalLight('#fff1d6', 2.3);
sun.castShadow = true;
const SHADOW_SIZE = Math.min(COARSE ? 2048 : 4096, renderer.capabilities.maxTextureSize);
const SHADOW_HALF = COARSE ? 50 : 70;
sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 260 });
sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.06;
scene.add(sun, sun.target);
const SUN_DIR = new THREE.Vector3(30, 75, 40).normalize();
const SUN_X = new THREE.Vector3(0, 1, 0).cross(SUN_DIR).normalize();
const SUN_Y = new THREE.Vector3().crossVectors(SUN_DIR, SUN_X);
const SHADOW_TEXEL = (SHADOW_HALF * 2) / SHADOW_SIZE;
const snapTo = (v, step) => Math.round(v / step) * step;
function aimSun(p) {
  const u = snapTo(p.dot(SUN_X), SHADOW_TEXEL), v = snapTo(p.dot(SUN_Y), SHADOW_TEXEL), w = snapTo(p.dot(SUN_DIR), 1);
  sun.target.position.set(0, 0, 0).addScaledVector(SUN_X, u).addScaledVector(SUN_Y, v).addScaledVector(SUN_DIR, w);
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR, 130);
}

// clouds
const cloudMat = mat('#ffffff', { fog: false });
for (let i = 0; i < 30; i++) {
  const g = new THREE.Group(), a = (i / 30) * Math.PI * 2, r = 380 + (i % 5) * 90;
  g.position.set(Math.cos(a) * r, 130 + (i % 4) * 20, Math.sin(a) * r);
  for (let k = 0; k < 4; k++) { const m = new THREE.Mesh(new THREE.SphereGeometry(12 + (k % 2) * 6, 12, 8), cloudMat); m.position.set(k * 14 - 21, (k % 2) * 5, (k % 3) * 5); g.add(m); }
  g.scale.y = 0.6; scene.add(g);
}

// light snow around the camera
const SNOW_N = COARSE ? 500 : 1100, SNOW_BOX = 70;
const snowPos = new Float32Array(SNOW_N * 3);
for (let i = 0; i < SNOW_N; i++) { snowPos[i * 3] = (Math.random() - 0.5) * SNOW_BOX; snowPos[i * 3 + 1] = Math.random() * 30; snowPos[i * 3 + 2] = (Math.random() - 0.5) * SNOW_BOX; }
const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 0.3, transparent: true, opacity: 0.9, depthWrite: false, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })() }));
snow.frustumCulled = false;
scene.add(snow);

// ---------- sound ----------
const sound = makeSound(() => save.muted);
const { meow, chime, fanfare } = sound;
// never play on behind another tab or a locked phone
document.addEventListener('visibilitychange', () => { if (document.hidden) sound.hush(); if (rescue?.town) rescue.hide(document.hidden); });
const stepFrom = { x: 0, z: 0 };
function hear(dt) {
  const me = rescue.me, g = W.terrain, k = g.idx(me.x, me.z), type = k < 0 ? T.LAND : g.type[k];
  let moved = Math.hypot(me.x - stepFrom.x, me.z - stepFrom.z);
  stepFrom.x = me.x; stepFrom.z = me.z;
  if (moved > 2) moved = 0;                         // swapped to someone else across town
  const ground = type === T.BEACH ? 'sand' : type === T.PIER ? 'wood' : (type === T.LAND || type === T.PARK) && !g.pavedAt(me.x, me.z) ? 'snow' : 'road';
  sound.update(dt, {
    sea: k < 0 ? 99 : g.dSea[k], beach: k < 0 ? 99 : g.dBeach[k], tree: Math.hypot(me.x - LM.tree.x, me.z - LM.tree.z),
    moved: moved < 0.002 ? 0 : moved, running: (me.speedNow || 0) > 8.5, ground,
  });
}

// ---------- the world ----------
let W, world, rescue, people = [], trails = [];
const catViews = new Map();   // cat id -> { model, x, z, h, speed }
const penCats = [];            // cats at home in the pen
const running = [];            // cats walking from the door into the pen

// ---------- input ----------
const keys = new Set();
let state = 'title'; // title | play | modal | gone (this tab has lost its place in the shared town)
let yaw = 0.6, pitch = 0.42, camDist = 10;
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (state === 'play') {
    if (e.code === 'KeyM') openMap();
    if (e.code === 'KeyB' || e.code === 'Tab') { e.preventDefault(); openAlbum(); }
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
    if (n >= 0) switchTo(n);
    if (e.code === 'KeyG') giveCats();
  } else if (state === 'modal' && e.code === 'Escape') closeModals();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const look = { id: null, lx: 0, ly: 0 };
canvas.addEventListener('pointerdown', (e) => {
  if (state !== 'play') return;
  canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.45 && joy.id === null) {
    joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.x = joy.y = 0;
    const base = $('joy'); base.style.display = 'block'; base.style.left = e.clientX + 'px'; base.style.top = e.clientY + 'px';
    $('knob').style.transform = 'translate(-50%,-50%)';
  } else if (look.id === null) { look.id = e.pointerId; look.lx = e.clientX; look.ly = e.clientY; }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === joy.id) {
    let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy;
    const m = Math.hypot(dx, dy), R = 55;
    if (m > R) { dx *= R / m; dy *= R / m; }
    joy.x = dx / R; joy.y = dy / R;
    $('knob').style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  } else if (e.pointerId === look.id) {
    const k = e.pointerType === 'touch' ? 0.008 : 0.005;
    yaw -= (e.clientX - look.lx) * k;
    pitch = THREE.MathUtils.clamp(pitch + (e.clientY - look.ly) * k * 0.6, 0.08, 1.15);
    look.lx = e.clientX; look.ly = e.clientY;
  }
});
const endPointer = (e) => {
  if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; $('joy').style.display = 'none'; }
  if (e.pointerId === look.id) look.id = null;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (e) => { camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.012, 5, 24); }, { passive: true });

// ---------- HUD ----------
const kindsFound = () => KINDS.filter((k) => rescue.stats.kinds[k.id]).length;
function updateCounter() {
  $('count').textContent = rescue.stats.total;
  $('kinds').textContent = `${kindsFound()} / ${TOTAL_KINDS}`;
}
function toast(html, colour) {
  const el = document.createElement('div');
  el.className = 'toast'; el.innerHTML = html;
  if (colour) el.style.setProperty('--c', colour);
  $('toasts').appendChild(el);
  while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
  setTimeout(() => el.remove(), 4200);
}
let bannerTimer = 0, curSight = null;
function showBanner(name, sub, ms = 3000) {
  $('banner-name').textContent = name; $('banner-sub').textContent = sub;
  $('banner').classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => $('banner').classList.remove('show'), ms);
}
function familyButtons(row, onPick) {
  row.innerHTML = '';
  FAMILY.forEach((f, i) => {
    const b = document.createElement('button');
    b.className = 'who'; b.style.setProperty('--c', f.colour);
    b.innerHTML = `<img class="face" alt="" src="${faces[i].src}"><span class="nm">${f.name}</span><span class="n"></span><span class="key">${i + 1}</span><span class="tot"></span>`;
    b.onclick = () => onPick(i);
    row.appendChild(b);
  });
}
function markMe() {
  for (const row of [$('family'), $('pickrow')]) [...row.children].forEach((b, i) => b.classList.toggle('me', i === rescue.player));
}
// On each face: cats following them now, and their running total.
function updateBadges() {
  for (const row of [$('family'), $('pickrow')]) [...row.children].forEach((b, i) => {
    const c = rescue.carriers[i], n = c.carried.length, el = b.querySelector('.n'), total = rescue.stats.by[c.id] || 0;
    el.textContent = n; el.classList.toggle('on', n > 0);
    b.querySelector('.tot').textContent = total;
    b.setAttribute('aria-label', `${c.name}, ${total} cat${total === 1 ? '' : 's'} rescued`);
    if (rescue.town) { b.classList.toggle('out', state !== 'title' && c.status === 'out' && i !== rescue.player); b.classList.toggle('busy', state === 'title' && c.status === 'in'); }
  });
}
const nameOf = (i) => FAMILY[i].name;
function switchTo(i) {
  if (!rescue) return;
  if (rescue.town && state !== 'title') { i === rescue.player ? changeMe() : whereIs(i); return; }
  if (i === rescue.player) return;
  rescue.setPlayer(i);
  save.me = i; persist();
  markMe();
  flyT = 1.0;
  const me = rescue.me;
  showBanner(`You're ${me.name}`, me.carried.length ? `Leading ${me.carried.length} cat${me.carried.length > 1 ? 's' : ''}` : 'Off to find some cats!', 1800);
}

// ---------- the map ----------
let mapBase = null, mapScale = 1;
function buildMapBase() {
  const [x0, z0, x1, z1] = W.MAP.rect, Wd = 1400, k = Wd / (x1 - x0), Hd = Math.round((z1 - z0) * k);
  mapScale = k;
  const c = document.createElement('canvas'); c.width = Wd; c.height = Hd;
  const g = c.getContext('2d'), P = (p) => [(p[0] - x0) * k, (p[1] - z0) * k];
  g.fillStyle = '#4a9ad6'; g.fillRect(0, 0, Wd, Hd);
  const poly = (pts, fill) => { g.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fillStyle = fill; g.fill(); };
  poly(W.MAP.land, '#9fd07a');
  for (const b of W.MAP.beaches) poly(b.poly, '#f3dd9b');
  for (const p of W.MAP.parks) poly(p.poly, '#6fbf5a');
  g.save(); g.beginPath(); W.MAP.land.forEach((p, i) => { const [x, y] = P(p); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.clip();
  poly(DOCKS, 'rgba(120,130,140,0.35)'); g.restore();
  g.beginPath(); g.ellipse((POND.x - x0) * k, (POND.z - z0) * k, POND.rx * k, POND.rz * k, 0, 0, 7); g.fillStyle = '#5fb7d9'; g.fill();
  g.lineCap = g.lineJoin = 'round';
  for (const p of W.MAP.piers) { g.beginPath(); p.pts.forEach((q, i) => { const [x, y] = P(q); i ? g.lineTo(x, y) : g.moveTo(x, y); }); if (p.closed) { g.fillStyle = '#c7bfb2'; g.fill(); } else { g.strokeStyle = '#b08a60'; g.lineWidth = 2.6 * k; g.stroke(); } }
  for (const p of PATHS) { g.beginPath(); p.pts.forEach((q, i) => { const [x, y] = P(q); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.strokeStyle = p.pier ? '#b08a60' : '#ead7a8'; g.lineWidth = 2.6 * k; g.setLineDash(p.pier ? [] : [6, 4]); g.stroke(); g.setLineDash([]); }
  for (const r of W.MAP.roads) { g.beginPath(); r.n.forEach((n, i) => { const [x, y] = P(W.MAP.nodes[n]); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.strokeStyle = '#ffffff'; g.lineWidth = r.w * k * 0.9; g.stroke(); }
  g.fillStyle = 'rgba(120,95,80,0.55)';
  for (const h of W.houses) { g.save(); g.translate((h.x - x0) * k, (h.z - z0) * k); g.rotate(-h.rot); g.fillRect(-h.w * k / 2, -h.d * k / 2, h.w * k, h.d * k); g.restore(); }
  mapBase = c;
}
function drawMap(cv, big) {
  const dpr = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  const bw = Math.round(w * dpr), bh = Math.round(h * dpr);
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
  const c = cv.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  const [x0, z0, x1, z1] = W.MAP.rect, me = rescue.me;
  // big: the whole map; mini: 230 m round the player
  const s = big ? Math.min(w / (x1 - x0), h / (z1 - z0)) : w / 230;
  const ox = big ? (w - (x1 - x0) * s) / 2 - x0 * s : w / 2 - me.x * s, oz = big ? (h - (z1 - z0) * s) / 2 - z0 * s : h / 2 - me.z * s;
  const X = (x) => ox + x * s, Z = (z) => oz + z * s;
  c.save(); c.beginPath(); c.roundRect(0, 0, w, h, big ? 18 : 14); c.clip();
  c.fillStyle = '#4a9ad6'; c.fillRect(0, 0, w, h);
  // the countryside off the western edge, so it doesn't look like open sea
  c.fillStyle = '#9fd07a'; c.beginPath();
  COUNTRY(x0, z0, z1).forEach(([x, z], i) => (i ? c.lineTo(X(x), Z(z)) : c.moveTo(X(x), Z(z))));
  c.closePath(); c.fill();
  c.drawImage(mapBase, X(x0), Z(z0), (x1 - x0) * s, (z1 - z0) * s);
  if (big) {
    c.font = `800 ${Math.max(11, s * 9)}px 'Baloo 2', sans-serif`; c.textAlign = 'center'; c.fillStyle = '#2b2140';
    // labels that would overlap one already drawn are left off (small phone screens)
    const placed = [];
    for (const st of SIGHTS) {
      const tw = c.measureText(st.name).width, bx = Math.min(w - tw - 12, Math.max(4, X(st.x) - tw / 2 - 4)), by = Z(st.z) - 22, bw = tw + 8, bh = 18;
      if (placed.some(([x, y, w2, h2]) => bx < x + w2 && x < bx + bw && by < y + h2 && y < by + bh)) continue;
      placed.push([bx, by, bw, bh]);
      c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillRect(bx, by, bw, bh); c.fillStyle = '#2b2140'; c.fillText(st.name, bx + bw / 2, Z(st.z) - 8);
    }
  }
  // cats waiting
  for (const cat of rescue.cats) if (cat.state === 'free') {
    c.fillStyle = cat.special ? '#ffd23f' : '#ff4f8b'; c.strokeStyle = '#fff'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(X(cat.x), Z(cat.z), cat.special ? 4.5 : 3, 0, 7); c.fill(); c.stroke();
  }
  // dogs: a brown paw print
  DOGS.forEach((d, i) => {
    const p = dogAt(i, rescue.dogTime), px = X(p.x), pz = Z(p.z);
    c.fillStyle = '#8a5a34'; c.strokeStyle = '#fff'; c.lineWidth = 1.5;
    c.beginPath(); c.arc(px, pz, 6.5, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#fff'; c.beginPath(); c.ellipse(px, pz + 1.4, 2.4, 1.9, 0, 0, 7); c.fill();
    for (const [ox, oy] of [[-2.7, -1], [-0.95, -2.7], [0.95, -2.7], [2.7, -1]]) { c.beginPath(); c.arc(px + ox, pz + oy, 0.95, 0, 7); c.fill(); }
  });
  // HQ
  const hx = X(HQ.x), hz = Z(HQ.z);
  c.fillStyle = '#e8436f'; c.strokeStyle = '#fff'; c.lineWidth = 2;
  c.beginPath(); c.roundRect(hx - 9, hz - 9, 18, 18, 5); c.fill(); c.stroke();
  c.fillStyle = '#fff'; c.font = "800 11px 'Baloo 2', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('HQ', hx, hz + 1);
  // family
  rescue.carriers.forEach((p, i) => {
    if (i === rescue.player || p.status === 'out') return;
    c.fillStyle = p.colour; c.strokeStyle = '#fff'; c.lineWidth = 2;
    const r = big ? 11 : 8, px = X(p.x), pz = Z(p.z);
    c.beginPath(); c.arc(px, pz, r + 1.5, 0, 7); c.fill();
    c.save(); c.beginPath(); c.arc(px, pz, r, 0, 7); c.clip(); c.drawImage(faces[i], px - r, pz - r, r * 2, r * 2); c.restore();
    c.beginPath(); c.arc(px, pz, r + 1.5, 0, 7); c.stroke();
  });
  c.save(); c.translate(X(me.x), Z(me.z)); c.rotate(-me.heading + Math.PI);
  c.fillStyle = me.colour; c.strokeStyle = '#fff'; c.lineWidth = 2;
  const k = big ? 1.4 : 1.1;
  c.beginPath(); c.moveTo(0, -9 * k); c.lineTo(7 * k, 7 * k); c.lineTo(0, 3 * k); c.lineTo(-7 * k, 7 * k); c.closePath(); c.fill(); c.stroke();
  c.restore();
  c.restore();
}

// The coast either side of the country scenery (same lines as country.js).
const COUNTRY = (x0, z0, z1) => [[-240, z0 + 1], [-460, z0 - 399], [x0 - 900, z0 - 399], [x0 - 900, z1 + 430], [x0, z1 + 25], [-300, z1], [x0 + 1, z1 - 1], [x0 + 1, z0 + 1]];

// ---------- album ----------
const thumbs = {};
let thumbRig = null;
function thumbRigReady() {
  if (!thumbRig) {
    const s = new THREE.Scene();
    s.add(new THREE.HemisphereLight('#ffffff', '#c9b9a0', 2.2));
    const d = new THREE.DirectionalLight('#ffffff', 1.6); d.position.set(2, 3, 4); s.add(d);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
    const rt = new THREE.WebGLRenderTarget(256, 256, { samples: 4 });
    rt.isXRRenderTarget = true; rt.texture.colorSpace = THREE.SRGBColorSpace; rt.texture.internalFormat = 'RGBA8';
    thumbRig = { s, cam, rt, px: new Uint8Array(256 * 256 * 4) };
  }
  return thumbRig;
}
// Draw one model on its own to a small picture. at: [camera height, distance, height looked at]
function snap(root, [camY, camZ, lookY], back) {
  const { s, cam, rt, px } = thumbRigReady();
  s.add(root);
  cam.position.set(0, camY, camZ); cam.lookAt(0, lookY, 0);
  renderer.setRenderTarget(rt); renderer.setClearColor(back, 1); renderer.clear(); renderer.render(s, cam);
  renderer.readRenderTargetPixels(rt, 0, 0, 256, 256, px);
  renderer.setRenderTarget(null);
  s.remove(root);
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const img = new ImageData(256, 256);
  for (let y = 0; y < 256; y++) img.data.set(px.subarray((255 - y) * 1024, (256 - y) * 1024), y * 1024);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
  cv.getContext('2d').putImageData(img, 0, 0);
  return cv.toDataURL('image/png');
}
function thumb(kindId) {
  if (thumbs[kindId]) return thumbs[kindId];
  const cat = makeCat(kindId, 0.1), sz = KIND[kindId].size || 1;
  cat.update(1, 0, false);
  cat.root.rotation.y = 0.55;
  return (thumbs[kindId] = snap(cat.root, [0.95 * sz, 2.6 * sz, 0.55 * sz], '#d6eeff'));
}
// Everyone's portrait, for the buttons and the map.
const faces = [];
function makeFace(f) {
  const p = makePerson(f.id), head = p.tag.position.y * 0.62;   // just below the chin of this person
  p.tag.visible = false; p.update(0.01, 0);
  p.root.rotation.y = 0.18;
  const img = new Image(); img.src = snap(p.root, [head + 0.12, 2.15, head], new THREE.Color(f.colour).lerp(new THREE.Color('#ffffff'), 0.55));
  faces.push(img);
}
const SIGHT_NAME = Object.fromEntries(SIGHTS.map((s) => [s.id, s.name]));
function openAlbum() {
  const grid = $('albumgrid'); grid.innerHTML = '';
  for (const k of KINDS) {
    const got = rescue.stats.kinds[k.id], card = document.createElement('div');
    const tag = `<span class="tag ${k.rarity}">${k.rarity === 'santa' ? 'Christmas' : k.rarity}</span>`;
    if (got) {
      card.className = 'card';
      card.innerHTML = `<img alt="${k.name}" src="${thumb(k.id)}"><div class="nm">${k.name}</div><div class="meta">${tag} × ${got.n}</div><div class="meta">${k.blurb}</div><div class="meta">First found by <b>${FAMILY.find((f) => f.id === got.first)?.name || ''}</b></div>`;
    } else {
      card.className = 'card empty';
      const where = k.sight ? `Somewhere near ${SIGHT_NAME[k.sight]}` : HINTS[k.rarity];
      card.innerHTML = `<div class="q">?</div><div class="nm">${k.rarity === 'special' ? '???' : k.name}</div><div class="meta">${tag}</div><div class="meta">${where}</div>`;
    }
    grid.appendChild(card);
  }
  $('albumtitle').textContent = `The Cat Album · ${kindsFound()} of ${TOTAL_KINDS} kinds`;
  $('scores').innerHTML = `<span class="score" style="--c:#2b2140">${rescue.stats.total} cats rescued</span>` +
    FAMILY.map((f) => `<span class="score" style="--c:${f.colour}">${f.name} ${rescue.stats.by[f.id] || 0}</span>`).join('');
  openModal('albummodal');
}
function openModal(id) { closeModals(true); $(id).classList.add('show'); state = 'modal'; }
function closeModals(silent) {
  for (const m of document.querySelectorAll('.modal')) m.classList.remove('show');
  if (!silent && state === 'modal') state = 'play';
}
function endingSeen() { return rescue.town ? save.townEnding : rescue.stats.endingSeen; }
function sawEnding() { if (rescue.town) save.townEnding = true; else rescue.stats.endingSeen = true; persist(); }
function openMap() { openModal('mapmodal'); requestAnimationFrame(() => drawMap($('bigmap'), true)); }
function showEnding() {
  if (state === 'title' || state === 'gone') return;
  sawEnding();
  $('end-title').textContent = ENDING.title; $('end-body').textContent = ENDING.body; $('end-sign').textContent = ENDING.signoff;
  fanfare();
  openModal('ending');
}
$('btn-map').onclick = openMap;
$('btn-album').onclick = openAlbum;
$('btn-sound').onclick = () => { save.muted = !save.muted; persist(); $('btn-sound').textContent = save.muted ? 'Sound off' : 'Sound on'; if (save.muted) sound.hush(); else chime(); };
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => closeModals();
$('btn-reset').onclick = () => {
  if (!confirm('Start over? This empties the album and the rescue count for everyone.')) return;
  save.stats = freshStats(); persist();
  location.reload();
};

// ---------- cats in the world ----------
function catView(cat) {
  let v = catViews.get(cat.id);
  if (!v) {
    const model = makeCat(cat.kind, cat.seed);
    model.root.position.set(cat.x, W.terrain.heightAt(cat.x, cat.z), cat.z);
    model.root.rotation.y = cat.heading;
    scene.add(model.root);
    v = { model, x: cat.x, z: cat.z, h: cat.heading, speed: 0 };
    catViews.set(cat.id, v);
  }
  return v;
}
function addPenCat(kind, x, z) {
  const p = LM.pen, model = makeCat(kind, Math.random());
  const pc = { model, x: x ?? p.x + (Math.random() - 0.5) * (p.w - 2), z: z ?? p.z + (Math.random() - 0.5) * (p.d - 2), tx: 0, tz: 0, wait: Math.random() * 3, h: Math.random() * 6 };
  pc.tx = pc.x; pc.tz = pc.z;
  model.root.position.set(pc.x, W.terrain.heightAt(pc.x, pc.z), pc.z);
  scene.add(model.root);
  penCats.push(pc);
  while (penCats.length > 26) { const old = penCats.shift(); scene.remove(old.model.root); }
}
// The pen starts with the cats already rescued.
function fillPen() {
  for (const k of Object.entries(rescue.stats.kinds).flatMap(([k, v]) => Array(Math.min(4, v.n)).fill(k)).slice(-26)) addPenCat(k);
}
// A trail of points behind each family member, for their cats to follow.
function trailPoint(trail, dist) {
  let left = dist;
  for (let i = trail.length - 1; i > 0; i--) {
    const a = trail[i], b = trail[i - 1], L = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (left <= L) { const k = left / L; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }
    left -= L;
  }
  return trail[0];
}

function handleEvents() {
  for (const e of rescue.events.splice(0)) {
    if (e.type === 'spawn') catView(e.cat);
    else if (e.type === 'pickup') {
      if (e.who === rescue.player) {
        meow(0.9 + Math.random() * 0.4);
        const k = KIND[e.cat.kind];
        if (e.cat.special) toast(`You found <b>${e.cat.name}</b>, the ${k.name}!`, '#e0a400');
        else toast(`<b>${e.cat.name}</b> the ${k.name} is following you`, rescue.me.colour);
      } else if (rescue.town && e.cat.special) toast(`<b>${nameOf(e.who)}</b> found ${e.cat.name}, the ${KIND[e.cat.kind].name}!`, FAMILY[e.who].colour);
    } else if (e.type === 'joined') toast(`<b>${nameOf(e.who)}</b> has joined the rescue`, FAMILY[e.who].colour);
    else if (e.type === 'left') toast(`<b>${nameOf(e.who)}</b> has gone for a rest`, FAMILY[e.who].colour);
    else if (e.type === 'dropped') toast(`<b>${nameOf(e.who)}</b> has lost the connection`, FAMILY[e.who].colour);
    else if (e.type === 'back') toast(`<b>${nameOf(e.who)}</b> is back`, FAMILY[e.who].colour);
    else if (e.type === 'scatter') {
      const mine = e.who === rescue.player, dog = DOGS[e.dog].name, n = e.cats.length;
      if (mine) { barkAt(e.dog); setTimeout(() => meow(1.5), 350); }
      if (n) toast(mine ? `<b>${dog}</b> scared your cat${n > 1 ? 's' : ''}! Quick, round ${n > 1 ? 'them' : 'it'} up` : `<b>${dog}</b> scattered ${nameOf(e.who)}'s cats`, mine ? '#8a5a34' : FAMILY[e.who].colour);
    } else if (e.type === 'steal') {
      const cat = `<b>${e.cat.name}</b>`;
      if (e.to === rescue.player) { meow(1.2); toast(`You pinched ${cat} from ${nameOf(e.from)}! Now get to the HQ`, FAMILY[e.to].colour); }
      else if (e.from === rescue.player) { meow(0.8); toast(`<b>${nameOf(e.to)}</b> pinched ${cat} from you! You can chase in ${RULES.safe} seconds`, FAMILY[e.to].colour); }
      else toast(`<b>${nameOf(e.to)}</b> pinched ${cat} from ${nameOf(e.from)}`, FAMILY[e.to].colour);
    } else if (e.type === 'handoff' && rescue.town) {
      const cats = `${e.n} cat${e.n > 1 ? 's' : ''}`;
      if (e.from === rescue.player) { chime(); toast(`You gave ${cats} to <b>${nameOf(e.to)}</b>`, FAMILY[e.to].colour); }
      else if (e.to === rescue.player) { chime(); toast(`<b>${nameOf(e.from)}</b> gave you ${cats}`, FAMILY[e.from].colour); }
    } else if (e.type === 'handoff') {
      chime();
      toast(`<b>${nameOf(e.to)}</b> is taking your ${e.n} cat${e.n > 1 ? 's' : ''} to the HQ`, FAMILY[e.to].colour);
    } else if (e.type === 'deliver') {
      for (const cat of e.cats) {
        const v = catViews.get(cat.id);
        if (v) { catViews.delete(cat.id); running.push({ v, kind: cat.kind, t: 0, fx: v.x, fz: v.z, tx: LM.pen.x + (Math.random() - 0.5) * 5, tz: LM.pen.z + (Math.random() - 0.5) * 4 }); }
      }
      if (e.who === rescue.player || e.cats.length >= 3 || (rescue.town && e.cats.length)) toast(`<b>${nameOf(e.who)}</b> brought ${e.cats.length} cat${e.cats.length > 1 ? 's' : ''} home`, FAMILY[e.who].colour);
      if (e.who === rescue.player) chime();
      for (const id of e.newKinds) { toast(`New in the album: <b>${KIND[id].name}</b>!`, '#e0a400'); fanfare(); }
      updateCounter(); updateBadges(); persist();
    } else if (e.type === 'album') {
      if (!endingSeen()) setTimeout(showEnding, 1200);
    }
  }
}

// ---------- the dogs ----------
const dogViews = [], told = new Set();          // told: tips already given this visit
const barkAt = (i) => { dogViews[i]?.model.bark(); sound.bark({ labrador: 0.8, bulldog: 0.7, dalmatian: 1, corgi: 1.25, terrier: 1.5 }[DOGS[i].breed]); };
function tip(id, text, colour) { if (!told.has(id)) { told.add(id); toast(text, colour); } }
function moveDogs(dt, me) {
  const g = W.terrain, wary = state === 'play' && me.carried.length > 0 && !rescue.calm;
  DOGS.forEach((d, i) => {
    const at = dogAt(i, rescue.dogTime), v = dogViews[i], away = Math.hypot(at.x - me.x, at.z - me.z);
    v.model.root.visible = away < 130;
    if (!v.model.root.visible) return;
    let turn = at.h - v.h; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); v.h += turn * (1 - Math.exp(-dt * 6));
    v.model.root.position.set(at.x, g.heightAt(at.x, at.z), at.z); v.model.root.rotation.y = v.h;
    // it has seen your cats: it looks at you and barks, so you get fair warning
    const seen = wary && away < 12;
    let look = null;
    if (seen) { look = Math.atan2(me.x - at.x, me.z - at.z) - v.h; look = Math.atan2(Math.sin(look), Math.cos(look)); }
    v.model.update(dt, at.moving, look);
    v.wait -= dt;
    if (seen && v.wait <= 0) { v.wait = 2.2; barkAt(i); tip('dog', `Mind <b>${d.name}</b>! Cats run off if a dog gets too close`, '#8a5a34'); }
  });
}
// A ring round the feet of anyone who can't be pinched from just now.
const safeRings = FAMILY.map((f) => {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.75, 0.95, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: f.colour, transparent: true, opacity: 0.85, depthWrite: false }));
  m.visible = false; scene.add(m); return m;
});
function drawRings() {
  rescue.carriers.forEach((c, i) => {
    const r = safeRings[i];
    r.visible = state !== 'title' && c.status !== 'out' && rescue.isSafe(i);
    if (r.visible) { r.position.set(c.x, W.terrain.heightAt(c.x, c.z) + 0.08, c.z); r.scale.setScalar(1 + Math.sin(t * 7) * 0.08); }
  });
}

// ---------- the title: the family and a few cats lined up outside the HQ ----------
const titleCats = [], titleLook = new THREE.Vector3();
const TITLE = { x: HQ.door[0] - 1, z: HQ.door[1] - 2.6 };
function poseTitle(dt) {
  const g = W.terrain;
  if (!titleCats.length) for (const [kind, dx] of [['ginger', -1.5], ['tuxedo', 0.1], ['calico', 1.6]]) {
    const model = makeCat(KIND[kind] ? kind : KINDS[titleCats.length].id, 0.3 + titleCats.length * 0.2);
    const x = TITLE.x + dx, z = TITLE.z - 1.5;
    model.root.position.set(x, g.heightAt(x, z), z); model.root.rotation.y = Math.PI;
    scene.add(model.root); titleCats.push(model);
  }
  for (const c of titleCats) c.update(dt, 0, false);
  people.forEach((p, i) => {
    const x = TITLE.x - (i - 2) * 1.5, z = TITLE.z - (i === rescue.player ? 0.7 : 0);
    p.tx = (p.tx ?? x) + (x - (p.tx ?? x)) * (1 - Math.exp(-dt * 8));
    p.tz = (p.tz ?? z) + (z - (p.tz ?? z)) * (1 - Math.exp(-dt * 8));
    p.model.root.position.set(p.tx, g.heightAt(p.tx, p.tz), p.tz);
    p.model.root.rotation.y = Math.PI; p.model.root.visible = true; p.model.tag.visible = false;
  });
}
function aimTitle() {
  // frame the row of five whatever the screen shape, with a slow sway
  const half = Math.tan((camera.fov / 2) * Math.PI / 180), d = Math.max(9, 4.6 / (half * camera.aspect) + 1.5);
  const y = W.terrain.heightAt(TITLE.x, TITLE.z), a = Math.sin(t * 0.25) * 0.14;
  titleLook.set(TITLE.x, y + 1.2, TITLE.z);
  camSmooth.set(TITLE.x + Math.sin(a) * d, y + 1.2 + d * 0.16, TITLE.z - Math.cos(a) * d);
}

// ---------- start ----------
$('btn-start').onclick = () => {
  sound.wake();                                 // needs a tap, so before any waiting
  if (!rescue.town) { begin(); return; }
  $('btn-start').disabled = true; $('btn-start').textContent = 'Joining…';
  rescue.join();
};
// at: where you left off in the shared town, if you were only gone a moment
function begin(at = null) {
  $('title').classList.add('hide');
  document.body.classList.remove('title');
  state = 'play';
  for (const c of titleCats) scene.remove(c.root);
  // carry on from where the title left everyone, seen from the same side
  rescue.carriers.forEach((c, i) => {
    const p = people[i];
    if (rescue.town ? i === rescue.player && !at : W.terrain.roomy(p.tx, p.tz, 0.4)) { c.x = p.tx; c.z = p.tz; c.heading = Math.PI; p.h = Math.PI; }
  });
  flyT = at ? 0 : 1.2;
  if (COARSE) document.body.classList.add('touch');
  const me = rescue.me;
  yaw = Math.PI; pitch = 0.3;
  markMe(); updateBadges(); updateCounter();
  showBanner(`You're ${me.name}`, 'Find the cats and bring them to the HQ!', 3200);
  setTimeout(() => $('hint').classList.add('fade'), 15000);
  if (rescue.town && rescue.albumDone() && !endingSeen()) setTimeout(() => { if (state === 'play') showEnding(); }, 2500);
}

// ---------- the shared town ----------
let waited = 0;                                  // seconds on the title without a line to the town
function startTown() {
  document.body.classList.add('town');
  if (TEST_COPY) document.body.classList.add('testcopy');
  const homes = FAMILY.map((_, i) => ({ x: TITLE.x - (i - 2) * 1.5, z: TITLE.z }));
  rescue = makeNetGame({
    connect: connectTown, key: PHONE, hq: HQ, homes,
    onHello() { rememberCode(); if (!penCats.length) fillPen(); updateCounter(); updateBadges(); titleLine(); },
    onLink(link) {
      if (link === 'refused' && state === 'title') { $('townline').textContent = "This family link isn't right, so this is the one-player game."; goSolo(); return; }
      if (link === 'refused') { gone('This family link has stopped working', 'The family code has been changed. Ask for the new link.', 'Back to the start'); return; }
      if (link === 'old') { gone('The game has been updated', 'Refresh to get the new version. Nothing is lost.', 'Refresh'); return; }
      titleLine();
    },
    onJoin: begin,
    onTaken(i) {
      titleLine();
      ask(`Someone is playing ${nameOf(i)}`, `If that's you on another phone or computer, you can carry on here instead.`, 'Carry on here', () => { $('btn-start').disabled = true; rescue.join(true); }, 'Pick someone else');
    },
    onKicked(i) { gone(`${nameOf(i)} is playing somewhere else`, `${nameOf(i)} is now being played on another phone or computer.`, 'Back to the start'); },
  });
  rescue.open();
  setInterval(() => { if (rescue.town) rescue.beat(); }, 1000);
}
// The line about the shared town on the title screen, and whether you can start.
function titleLine() {
  if (state !== 'title' || !rescue.town) return;
  const open = rescue.link === 'open', inNow = rescue.carriers.filter((c) => c.status === 'in').map((c) => c.name);
  const names = inNow.length > 1 ? `${inNow.slice(0, -1).join(', ')} and ${inNow.at(-1)} are` : `${inNow[0]} is`;
  const line = open ? (inNow.length ? `${names} out looking for cats now` : "Nobody's out just now. The cats are waiting!")
    : waited > 6 ? "Can't reach the shared town. Still trying…" : 'Finding the shared town…';
  if ($('townline').textContent !== line) $('townline').textContent = line;
  $('btn-solo').hidden = open || waited <= 6;
  if (document.querySelector('#ask.show')) return;
  $('btn-start').disabled = !open;
  $('btn-start').textContent = !open ? 'One moment…' : rescue.stats.total ? 'Back to Falmouth' : 'Start the rescue';
}
// Playing, but cut off: say so plainly, as nothing you do counts until the line is back.
let cutFor = 0;                                  // seconds without a line to the town while playing
function lineCheck(dt) {
  const playing = rescue.town && (state === 'play' || state === 'modal');
  if (playing && rescue.link !== 'open') cutFor += dt;
  else { if (playing && cutFor > 1.5) toast("You're back in the town", '#2f9e5b'); cutFor = 0; }
  const show = cutFor > 1.5;                     // a blink of the line isn't worth a fright
  if ($('cutoff').classList.contains('show') !== show) $('cutoff').classList.toggle('show', show);
  if (show) $('cutoff-more').textContent = cutFor > 20 ? 'Still trying. Check your signal or Wi-Fi.' : "Getting you back in. Cats won't count until then.";
}
$('btn-retry').onclick = () => rescue.retry?.();
// Play the one-player game, with its own save, when the town can't be reached.
function goSolo() {
  const me = rescue.player;
  rescue.stop();
  document.body.classList.remove('town', 'testcopy');
  rescue = makeRescue({ terrain: W.terrain, nav: W.nav, hq: HQ, start: START, stats: save.stats });
  rescue.setPlayer(me);
  for (const v of catViews.values()) scene.remove(v.model.root);
  catViews.clear();
  for (const c of penCats.splice(0)) scene.remove(c.model.root);
  fillPen(); markMe(); updateCounter(); updateBadges();
  for (const b of document.querySelectorAll('.who')) b.classList.remove('busy', 'out');
  $('btn-solo').hidden = true; $('btn-start').disabled = false;
  $('btn-start').textContent = save.stats.total ? 'Back to Falmouth' : 'Start the rescue';
}
$('btn-solo').onclick = () => { $('townline').textContent = 'Playing on your own. These cats are only on this phone.'; goSolo(); };
function ask(title, body, yes, onYes, no) {
  $('ask-title').textContent = title; $('ask-body').textContent = body; $('ask-yes').textContent = yes;
  $('ask-no').hidden = !no; $('ask-no').textContent = no || '';
  const back = state, shut = () => { $('ask').classList.remove('show'); if (state === 'modal') state = back; };
  $('ask-yes').onclick = () => { shut(); onYes(); };
  $('ask-no').onclick = () => { shut(); titleLine(); };
  if (state === 'play') state = 'modal';
  $('ask').classList.add('show');
}
function gone(title, body, button) {
  closeModals(true);
  state = 'gone';
  rescue.stop();
  ask(title, body, button, () => location.reload());
}
function changeMe() {
  const n = rescue.me.carried.length;
  ask('Change who you are?', n ? `${rescue.me.name}'s cats will wait where you are now.` : `${rescue.me.name} will go back to the HQ.`, 'Change', () => { state = 'gone'; rescue.leave(); setTimeout(() => location.reload(), 250); }, `Stay as ${rescue.me.name}`);
}
function whereIs(i) {
  const c = rescue.carriers[i];
  if (c.status === 'lost') { toast(`<b>${c.name}</b> has lost the connection`, c.colour); return; }
  if (c.status !== 'in') { toast(`<b>${c.name}</b> isn't playing just now`, c.colour); return; }
  const near = SIGHTS.reduce((a, b) => (Math.hypot(b.x - c.x, b.z - c.z) < Math.hypot(a.x - c.x, a.z - c.z) ? b : a));
  toast(`<b>${c.name}</b> is near ${near.name}`, c.colour);
}
function giveCats() { const to = rescue.town && rescue.nearest(); if (to) rescue.give(to.i); }
$('btn-give').onclick = giveCats;

// ---------- resize and quality ----------
let needsResize = false, baseRatio = 1, quality = 1;
function resize() {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  baseRatio = Math.min(window.devicePixelRatio || 1, COARSE ? 2.5 : 2, Math.sqrt((COARSE ? 3.2e6 : 6e6) / Math.max(1, w * h)));
  renderer.setPixelRatio(baseRatio * quality);
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', () => { needsResize = true; });
const adapt = { time: 0, frames: 0, slow: 0, locked: false, before: 0, settle: 3 };
function adaptQuality(rawDt) {
  if (adapt.locked || state !== 'play' || document.hidden) return;
  if (rawDt > 0.25) { adapt.time = adapt.frames = adapt.slow = 0; return; }
  if (adapt.settle > 0) { adapt.settle -= rawDt; return; }
  adapt.time += rawDt; adapt.frames++;
  if (adapt.time < 2) return;
  const fps = adapt.frames / adapt.time;
  adapt.time = adapt.frames = 0;
  if (adapt.before) { const helped = fps > adapt.before * 1.12; adapt.before = 0; if (!helped) { setQuality(quality / 0.8); adapt.locked = true; return; } }
  adapt.slow = fps < 40 ? adapt.slow + 1 : 0;
  if (adapt.slow < 3) return;
  adapt.slow = 0;
  if (baseRatio * quality * 0.8 < 0.75) { adapt.locked = true; return; }
  adapt.before = fps;
  setQuality(quality * 0.8);
}
function setQuality(q) { quality = q > 0.99 ? 1 : q; adapt.settle = 1; needsResize = true; }

// ---------- the loop ----------
let lastNow = 0, t = 0, mapTimer = 0, flyT = 0;
let camD = camDist, camLift = 0;
const camSmooth = new THREE.Vector3(), camWant = new THREE.Vector3(), tmp = new THREE.Vector3();
const walk = (x, z) => {
  const g = W.terrain;
  return g.walkable(x, z) && g.walkable(x + 0.3, z) && g.walkable(x - 0.3, z) && g.walkable(x, z + 0.3) && g.walkable(x, z - 0.3);
};
// How far back the camera can sit before a building is in the way.
function clearDistance(px, py, pz, dx, dy, dz, max) {
  const g = W.terrain;
  // a thick ray: also checks 0.8 m either side, so corners and overhanging eaves count
  const hl = Math.hypot(dx, dz) || 1, sx = (-dz / hl) * 0.8, sz = (dx / hl) * 0.8;
  for (let k = 1; k <= max; k += 0.5) {
    const x = px + dx * k, y = py + dy * k, z = pz + dz * k;
    for (const s of [0, 1, -1]) {
      const i = g.idx(x + sx * s, z + sz * s);
      if (i >= 0 && g.blocked[i] === 1 && g.type[i] !== T.PARK && y < g.h[i] + (g.solidH[i] || 13) + 0.5) return Math.max(1.2, k - 0.8);
    }
  }
  return max;
}

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = Math.max(0, (now - lastNow) / 1000);
  lastNow = now;
  const dt = Math.min(rawDt, 0.05);
  t += dt;
  adaptQuality(rawDt);
  if (needsResize) { needsResize = false; resize(); }
  world.update(dt, t, rescue.me);

  const me = rescue.me, g = W.terrain;
  // ---- the player ----
  let speed = 0;
  if (state === 'play') {
    let f = 0, r = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) r -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) r += 1;
    if (keys.has('KeyQ')) yaw += dt * 2;
    if (keys.has('KeyE')) yaw -= dt * 2;
    f -= joy.y; r += joy.x;
    const len = Math.hypot(f, r);
    if (len > 1) { f /= len; r /= len; }
    const runK = keys.has('ShiftLeft') || keys.has('ShiftRight') || Math.hypot(joy.x, joy.y) > 0.92;
    const target = len > 0.05 ? (runK ? 11 : 7) * Math.min(1, len) : 0;
    me.speedNow = (me.speedNow || 0) + (target - (me.speedNow || 0)) * (1 - Math.exp(-dt * 10));
    if (len > 0.05) {
      const sy = Math.sin(yaw), cy = Math.cos(yaw);
      const mx = -sy * f + cy * r, mz = -cy * f - sy * r, ml = Math.hypot(mx, mz) || 1;
      const step = me.speedNow * dt, ox = me.x, oz = me.z;
      const nx = me.x + (mx / ml) * step, nz = me.z + (mz / ml) * step;
      if (walk(nx, nz)) { me.x = nx; me.z = nz; } else if (walk(nx, me.z)) me.x = nx; else if (walk(me.x, nz)) me.z = nz;
      speed = Math.hypot(me.x - ox, me.z - oz) / Math.max(dt, 1e-6);
      const want = Math.atan2(mx, mz);
      let d = want - me.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
      me.heading += d * (1 - Math.exp(-dt * 12));
      if (f > 0.2 && look.id === null) { let dy = Math.atan2(-mx, -mz) - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); yaw += dy * dt * 1.1; }
    } else me.speedNow *= 0.8;
    me.moving = speed;
  }
  if (rescue.town) rescue.update(dt, state === 'play');
  else if (state === 'play') rescue.update(dt);
  if (state === 'play') hear(dt);
  handleEvents();

  // ---- family figures ----
  rescue.carriers.forEach((c, i) => {
    const p = people[i];
    if (!p.shown) { p.shown = true; p.h = c.heading; }
    let d = c.heading - p.h; d = Math.atan2(Math.sin(d), Math.cos(d));
    p.h += d * (1 - Math.exp(-dt * 10));
    p.model.root.position.set(c.x, g.heightAt(c.x, c.z), c.z);
    p.model.root.rotation.y = p.h;
    p.model.update(dt, c.moving || 0);
    p.model.tag.visible = i !== rescue.player;
    // keep name tags a steady size on screen: they shrink when someone walks right up to the camera
    if (!p.tagBase) p.tagBase = p.model.tag.scale.clone();
    const toCam = camera.position.distanceTo(p.model.root.position);
    p.model.tag.scale.copy(p.tagBase).multiplyScalar(Math.min(1, Math.max(0.25, toCam / 14)));
    // when a wall pushes the camera right up behind you, hide your own figure so it can't fill the screen
    p.model.root.visible = i !== rescue.player || toCam > 3.2;
    const tr = trails[i];
    if (tr.length && Math.hypot(tr[tr.length - 1][0] - c.x, tr[tr.length - 1][1] - c.z) > 12) tr.length = 0;   // jumped across town
    const last = tr[tr.length - 1];
    if (!last || Math.hypot(last[0] - c.x, last[1] - c.z) > 0.3) { tr.push([c.x, c.z]); if (tr.length > 120) tr.shift(); }
    // their cats follow in a line
    c.carried.forEach((cat, n) => {
      const v = catView(cat), [tx, tz] = trailPoint(tr, 1.2 + n * 1.05);
      const dx = tx - v.x, dz = tz - v.z, L = Math.hypot(dx, dz);
      const step = Math.min(L, Math.max(L * (1 - Math.exp(-dt * 6)), 0));
      if (L > 0.01) { v.x += dx / L * step; v.z += dz / L * step; }
      if (L > 0.05) { let dh = Math.atan2(dx, dz) - v.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); v.h += dh * (1 - Math.exp(-dt * 8)); }
      v.speed = step / Math.max(dt, 1e-6);
      v.model.root.position.set(v.x, g.heightAt(v.x, v.z), v.z);
      v.model.root.rotation.y = v.h;
      v.model.update(dt, v.speed, false);
    });
  });
  if (state === 'title') poseTitle(dt);
  moveDogs(dt, me); drawRings();
  // waiting cats: idle animation, and turn to look at anyone near
  for (const cat of rescue.cats) if (cat.state === 'free') {
    const v = catView(cat);
    // put down, or frightened off: run to where it's waiting now
    const rx = cat.x - v.x, rz = cat.z - v.z, far = Math.hypot(rx, rz), run = far > 25 ? far : Math.min(far, 11 * dt);
    if (far > 0) {
      v.x += rx / far * run; v.z += rz / far * run;
      if (far > 0.1) v.h = Math.atan2(rx, rz);
      v.model.root.position.set(v.x, g.heightAt(v.x, v.z), v.z); v.model.root.rotation.y = v.h;
    }
    v.model.update(dt, far > 0.1 ? 9 : 0, true);
    if (Math.hypot(cat.x - me.x, cat.z - me.z) < 6) {
      let dh = Math.atan2(me.x - cat.x, me.z - cat.z) - v.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      v.h += dh * (1 - Math.exp(-dt * 3)); v.model.root.rotation.y = v.h;
    }
  }
  // cats that are home: remove their old models
  for (const [id, v] of catViews) if (!rescue.cats.some((c) => c.id === id)) { scene.remove(v.model.root); catViews.delete(id); }
  // cats trotting into the pen
  for (let i = running.length - 1; i >= 0; i--) {
    const r = running[i];
    r.t += dt / 1.1;
    const k = Math.min(1, r.t), x = r.fx + (r.tx - r.fx) * k, z = r.fz + (r.tz - r.fz) * k;
    r.v.model.root.position.set(x, g.heightAt(x, z) + Math.sin(k * Math.PI) * 1.2, z);
    r.v.model.root.rotation.y = Math.atan2(r.tx - r.fx, r.tz - r.fz);
    r.v.model.update(dt, 5, false);
    if (k >= 1) { scene.remove(r.v.model.root); addPenCat(r.kind, x, z); running.splice(i, 1); }
  }
  // pen cats potter about
  const pen = LM.pen;
  for (const pc of penCats) {
    pc.wait -= dt;
    if (pc.wait <= 0) { pc.tx = pen.x + (Math.random() - 0.5) * (pen.w - 1.6); pc.tz = pen.z + (Math.random() - 0.5) * (pen.d - 1.6); pc.wait = 3 + Math.random() * 6; }
    const dx = pc.tx - pc.x, dz = pc.tz - pc.z, L = Math.hypot(dx, dz), sp = L > 0.1 ? 1.2 : 0;
    if (sp) { pc.x += dx / L * sp * dt; pc.z += dz / L * sp * dt; pc.h = Math.atan2(dx, dz); }
    pc.model.root.position.set(pc.x, g.heightAt(pc.x, pc.z), pc.z);
    pc.model.root.rotation.y = pc.h;
    pc.model.update(dt, sp, false);
  }

  // ---- camera ----
  const py = g.heightAt(me.x, me.z) + 1.7, want = state === 'title' ? 22 : camDist;
  // A wall right behind? First tilt up a little to look over low things (huts, shelters);
  // if that isn't enough, swing round along the wall so you can still see yourself.
  const ray = (yw, pt) => { const cp = Math.cos(pt); return [Math.sin(yw) * cp, Math.sin(pt), Math.cos(yw) * cp]; };
  const enough = Math.min(want, 5);
  let lift = pitch, clear = 0, dx, dy, dz;
  for (;;) {
    [dx, dy, dz] = ray(yaw, lift);
    clear = clearDistance(me.x, py, me.z, dx, dy, dz, want);
    if (clear >= enough || lift >= 0.9) break;
    lift = Math.min(0.9, lift + 0.1);
  }
  if (clear < enough && state !== 'title') {
    for (const off of [0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.25, -1.25, 1.6, -1.6]) {
      const [ax, ay, az] = ray(yaw + off, pitch);
      // aim a little past the first clear direction, so the camera doesn't graze the corner and its eaves
      if (clearDistance(me.x, py, me.z, ax, ay, az, want) >= enough) { yaw += (off + Math.sign(off) * 0.35) * (1 - Math.exp(-dt * 4)); lift = pitch; break; }
    }
  }
  camLift += (lift - camLift) * (1 - Math.exp(-dt * 6));
  [dx, dy, dz] = ray(yaw, Math.max(pitch, camLift));
  clear = clearDistance(me.x, py, me.z, dx, dy, dz, want);
  camD += (clear - camD) * (1 - Math.exp(-dt * (clear < camD ? 12 : 3)));
  camWant.set(me.x + dx * camD, py + dy * camD, me.z + dz * camD);
  flyT = Math.max(0, flyT - dt);
  if (camSmooth.lengthSq() === 0 || (flyT === 0 && camSmooth.distanceToSquared(camWant) > 900)) camSmooth.copy(camWant);
  camSmooth.lerp(camWant, 1 - Math.exp(-dt * (flyT > 0 ? 4 : 10)));
  if (state === 'title') aimTitle();
  camera.position.copy(camSmooth);
  tmp.set(me.x, py - 0.2, me.z);
  if (state === 'title') camera.lookAt(titleLook); else camera.lookAt(tmp);
  aimSun(tmp);
  snow.position.set(camera.position.x, camera.position.y - 12, camera.position.z);
  const sp3 = snowGeo.attributes.position.array;
  for (let i = 0; i < SNOW_N; i++) {
    sp3[i * 3 + 1] -= dt * (1.2 + (i % 5) * 0.2);
    sp3[i * 3] += Math.sin(t * 0.7 + i) * dt * 0.3;
    if (sp3[i * 3 + 1] < 0) sp3[i * 3 + 1] += 30;
  }
  snowGeo.attributes.position.needsUpdate = true;
  renderer.render(scene, camera);

  // ---- HUD ----
  lineCheck(rawDt);
  if (state === 'title' && rescue.town) {
    waited = rescue.link === 'open' ? 0 : waited + rawDt;
    mapTimer -= dt;
    if (mapTimer <= 0) { mapTimer = 0.3; if ($('btn-start').textContent !== 'Joining…' || rescue.link !== 'open') titleLine(); updateBadges(); updateCounter(); }
  }
  if (state === 'play') {
    // which sight are we at?
    const here = SIGHTS.find((s) => Math.hypot(s.x - me.x, s.z - me.z) < s.r);
    if (here && here !== curSight) showBanner(here.name, here.sub);
    curSight = here || (curSight && Math.hypot(curSight.x - me.x, curSight.z - me.z) < curSight.r + 6 ? curSight : null);
    const n = me.carried.length, show = n > 0;
    $('hqarrow').classList.toggle('show', show);
    $('hint').style.visibility = show ? 'hidden' : '';
    if (show) {
      const hx = HQ.door[0] - me.x, hz = HQ.door[1] - me.z;
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
      $('arr').style.transform = `rotate(${Math.atan2(hx * rx + hz * rz, hx * fx + hz * fz)}rad)`;
      const full = n >= RULES.playerCap ? ' (full up!)' : '';
      $('hqtext').textContent = `${n} cat${n > 1 ? 's' : ''}${full} · HQ ${Math.round(Math.hypot(hx, hz))} m · or ${rescue.town ? 'give them to someone' : 'hand them to the family'}`;
    }
    mapTimer -= dt;
    if (mapTimer <= 0) {
      mapTimer = 0.2; drawMap($('minimap'), false); updateBadges();
      const to = rescue.town ? rescue.nearest() : null;
      $('btn-give').classList.toggle('show', !!to);
      const mark = rescue.town && !rescue.isSafe(rescue.player) && rescue.carriers.find((o) => o !== me && o.status === 'in' && o.carried.length && !rescue.isSafe(o.i) && Math.hypot(o.x - me.x, o.z - me.z) < 9);
      if (mark) tip('steal', `Walk into <b>${mark.name}</b> to pinch a cat!`, mark.colour);
      if (to) $('btn-give').textContent = `Give ${n} cat${n > 1 ? 's' : ''} to ${to.name}`;
    }
  }
}

// Debug helpers for testing in the browser console.
window.__cats = {
  get rescue() { return rescue; }, get state() { return state; }, get W() { return W; }, get scene() { return scene; },
  tp(x, z) { rescue.me.x = x; rescue.me.z = z; },
  cam() { return { cam: camera.position.toArray().map((v) => +v.toFixed(2)), me: [rescue.me.x, rescue.me.z], camD, yaw, pitch }; },
  look(y, p, d) { yaw = y; if (p !== undefined) pitch = p; if (d !== undefined) camDist = d; },
  info() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles, ratio: renderer.getPixelRatio() }; },
};

// ---------- loading ----------
// A phone needs several seconds to build the town. Each step says how far it has got, then
// waits for the screen to redraw, so it never looks stuck (a hidden tab never redraws: don't wait).
const breathe = () => new Promise((done) => {
  const next = () => setTimeout(done, 0);
  if (document.hidden) next(); else { const late = setTimeout(done, 200); requestAnimationFrame(() => { clearTimeout(late); next(); }); }
});
async function loading(done) {
  const b = $('btn-start'), pc = Math.round(done * 100);
  b.textContent = `Loading Falmouth… ${pc}%`;
  b.style.setProperty('--done', pc + '%');
  await breathe();
}
const atMost = (ms, work) => Promise.race([work, new Promise((r) => setTimeout(r, ms))]);

async function boot() {
  if (COARSE) document.body.classList.add('touch');
  const fonts = Promise.all([document.fonts.load("800 40px 'Baloo 2'"), document.fonts.load("700 40px Caveat")]).catch(() => { /* fonts are optional */ });
  await loading(0.05);
  W = setupWorld();
  await loading(0.2);
  await atMost(2500, fonts);                     // the shop signs are painted with them
  world = await buildWorld(scene, W, (done) => loading(0.2 + 0.4 * done));
  await loading(0.6);
  people = [];
  for (const f of FAMILY) { const model = makePerson(f.id); scene.add(model.root); people.push({ model }); }
  trails = FAMILY.map(() => []);
  DOGS.forEach((d, i) => { const model = makeDog(d.breed, d.name); scene.add(model.root); dogViews.push({ model, h: dogAt(i, 0).h, wait: 0 }); });
  buildMapBase();
  await loading(0.7);
  for (const f of FAMILY) { makeFace(f); await loading(0.7 + 0.03 * faces.length); }
  resize();
  await loading(0.88);
  // The graphics card gets its programs ready in the background; drawing first would freeze the page for it.
  try { await atMost(15000, renderer.compileAsync(scene, camera)); } catch { /* the first picture does it instead */ }
  await loading(0.97);

  // From here to the first picture nothing waits: the shared town may answer at any moment.
  const town = !!(TOWN_URL && CODE);
  if (town) startTown(); else rescue = makeRescue({ terrain: W.terrain, nav: W.nav, hq: HQ, start: START, stats: save.stats });
  rescue.setPlayer(Math.min(FAMILY.length - 1, save.me || 0));
  fillPen();
  familyButtons($('family'), switchTo);
  familyButtons($('pickrow'), (i) => { switchTo(i); });
  markMe();
  $('btn-sound').textContent = save.muted ? 'Sound off' : 'Sound on';
  updateCounter(); updateBadges();
  $('btn-start').classList.remove('loading');
  if (town) titleLine();
  else {
    $('townline').textContent = 'One-player game. To play together, open the family link.';
    $('btn-start').textContent = rescue.stats.total ? 'Back to Falmouth' : 'Start the rescue'; $('btn-start').disabled = false;
  }
  requestAnimationFrame((now) => {
    lastNow = now; frame(now);
    setTimeout(() => { document.querySelector('#title .ver').textContent += ` · ready in ${Math.round(performance.now() / 1000)} s`; }, 0);
  });
}
boot().catch((e) => { console.error(e); window.loadFailed(e.message); });
