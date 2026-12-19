// Falmouth's sights in cartoon 3D: the Cat Rescue HQ, the museum and its tower,
// Pendennis Castle, the Falmouth Hotel, the Moor's Christmas tree, boats, ships
// and cranes. Positions come from solids.js, so they match what is solid.
import * as THREE from 'three';
import { mat, glow, canvasTex, texMat, FONT } from './kit.js';
import { Merger, VC, U, SNOWY } from './merge.js';
import { LM, castleWallPieces, GATES } from './solids.js';
import { POND, DOCKS, PATHS } from './sights.js';
import { T, PIER_Y, WATER_Y } from './terrain.js';
import { rng, inPoly, along, pathLength } from './geom.js';
import { makeBoat, wake } from './boats.js';

const GRANITE = '#b4ad9f', GRANITE_D = '#9a9284', SLATE = '#535c68', WHITE = '#fbf8f0';
const SHADES = ['#aaa395', '#bdb6a8', '#a59e90', '#b9b2a4'];   // weathered granite, a shade either side of the walls
const GLASS = '#3c5f86';

// A prism: an outline in (z, y) pushed along x, 1 long and centred, for odd roofs.
const prismCache = new Map();
function prism(pts) {
  const key = JSON.stringify(pts);
  if (!prismCache.has(key)) {
    const sh = new THREE.Shape(); pts.forEach(([u, v], i) => (i ? sh.lineTo(u, v) : sh.moveTo(u, v)));
    prismCache.set(key, new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(0.5, 0, 0).toNonIndexed());
  }
  return prismCache.get(key);
}
// A round-topped window or doorway on a wall facing +z: w wide, h tall in all.
let halfDisc = null;
function arch(M, w, h, c, x, y, z) {
  halfDisc ||= new THREE.CylinderGeometry(1, 1, 1, 14, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).toNonIndexed();
  M.box(w, h - w / 2, 0.12, c, x, y, z);
  M.add(halfDisc, c, x, y + h - w / 2, z, null, [w / 2, w / 2, 0.12]);
}
// A square-section shape, tapering: half-widths b0 at the bottom, b1 at the top.
const sq = (b1, b0, h) => new THREE.CylinderGeometry(b1 * Math.SQRT2, b0 * Math.SQRT2, h, 4).rotateY(Math.PI / 4).translate(0, h / 2, 0).toNonIndexed();
// A low hipped roof: a square frustum, scaled to fit.
const HIP = sq(0.3, 0.5, 1);

// A painted sign: a flat board with text, as its own small mesh.
function sign(text, { w = 6, h = 1.2, bg = '#24496b', fg = '#ffffff', font = 64, sub = null } = {}) {
  const px = 128, W = Math.round(w / h * px);
  const tex = canvasTex(W, px, (c) => {
    c.fillStyle = bg; c.beginPath(); c.roundRect(0, 0, W, px, px * 0.18); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 5; c.beginPath(); c.roundRect(6, 6, W - 12, px - 12, px * 0.14); c.stroke();
    c.fillStyle = fg; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `800 ${sub ? font * 0.8 : font}px ${FONT}`;
    c.fillText(text, W / 2, sub ? px * 0.38 : px * 0.54, W - 24);
    if (sub) { c.font = `700 ${font * 0.42}px ${FONT}`; c.fillText(sub, W / 2, px * 0.76, W - 24); }
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.repeat.set(1, 1);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), texMat(tex));
  return m;
}
// Place something in a landmark's own frame (front = +z, y = 0 at its base).
function frame(o, y, obj, lx = 0, ly = 0, lz = 0, ry = 0) {
  const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0);
  obj.position.set(o.x + lx * c + lz * s, y + ly, o.z - lx * s + lz * c);
  obj.rotation.y = (o.rot || 0) + ry;
  return obj;
}

// A flag that waves: St Piran's (Cornwall's) by default.
function flag(kind = 'piran') {
  const tex = canvasTex(96, 64, (c, w, h) => {
    if (kind === 'piran') { c.fillStyle = '#111'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.fillRect(w * 0.4, 0, w * 0.16, h); c.fillRect(0, h * 0.4, w, h * 0.2); }
    else if (kind === 'cat') {
      c.fillStyle = '#ff6fa8'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff';
      c.beginPath(); c.arc(w / 2, h * 0.58, h * 0.22, 0, 7); c.fill();
      c.beginPath(); c.moveTo(w / 2 - h * 0.2, h * 0.5); c.lineTo(w / 2 - h * 0.16, h * 0.2); c.lineTo(w / 2 - h * 0.02, h * 0.4); c.fill();
      c.beginPath(); c.moveTo(w / 2 + h * 0.2, h * 0.5); c.lineTo(w / 2 + h * 0.16, h * 0.2); c.lineTo(w / 2 + h * 0.02, h * 0.4); c.fill();
    } else { c.fillStyle = kind; c.fillRect(0, 0, w, h); }
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.repeat.set(1, 1);
  const g = new THREE.PlaneGeometry(1.8, 1.2, 8, 1).translate(0.9, 0, 0);
  const m = new THREE.Mesh(g, texMat(tex, { side: THREE.DoubleSide }));
  const base = g.attributes.position.array.slice();
  m.userData.wave = (t) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = base[i * 3]; p.setZ(i, Math.sin(x * 2.2 - t * 5) * 0.12 * x); }
    p.needsUpdate = true;
  };
  return m;
}

export function buildLandmarks(scene, W) {
  const g = W.terrain;
  const M = new Merger(160); M.snowOn = SNOWY;
  const flags = [], bobbers = [], spinners = [], puffs = [];
  // Christmas bulbs, in two sets that take turns to glow. They share the landmark frames,
  // so push and pop them along with M (lit()).
  const bulbs = [new Merger(160), new Merger(160)], BULB = ['#ff3b4f', '#ffd23f', '#3fd2ff', '#5fe36b', '#ff8fd0', '#ffffff'];
  let nb = 0;
  const bulb = (x, y, z, r = 0.12) => bulbs[nb % 2].sph(r, BULB[nb++ % BULB.length], x, y, z, 1, 1, 1, 6, 4);
  const lit = (x, y, z, ry) => { M.push(x, y, z, ry); bulbs.forEach((b) => b.push(x, y, z, ry)); };
  const unlit = () => { M.pop(); bulbs.forEach((b) => b.pop()); };
  // a string of bulbs from a to b, on a dark wire
  const string = (a, b, n, sag = 0.15) => {
    M.rod(a, b, 0.02, '#2a2a30');
    for (let i = 0; i <= n; i++) { const t = i / n; bulb(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - Math.sin(t * Math.PI) * sag - 0.1, a[2] + (b[2] - a[2]) * t); }
  };
  const gy = (x, z) => g.groundAt(x, z);
  const add = (...o) => scene.add(...o);
  const pole = (x, z, y, h, kind) => {
    M.cyl(0.07, 0.09, h, '#e9e9ee', x, y, z, 6);
    const f = flag(kind); f.position.set(x, y + h - 0.7, z); add(f); flags.push(f);
  };

  // ---------- Cat Rescue HQ and its pen ----------
  {
    const o = LM.hq, y = gy(o.x, o.z) - 0.3;
    lit(o.x, y, o.z, o.rot);
    for (const sz of [1, -1]) string([-(o.w + 1.2) / 2, 3.55, sz * (o.d + 1.6) / 2], [(o.w + 1.2) / 2, 3.55, sz * (o.d + 1.6) / 2], 16, 0.05);
    M.add(new THREE.TorusGeometry(0.34, 0.11, 6, 14).toNonIndexed(), '#2e7d3a', 0, 2.2, o.d / 2 + 0.16);              // wreath on the door
    for (let k = 0; k < 4; k++) M.sph(0.06, '#d8303c', -0.2 + k * 0.13, 1.94 + (k % 2) * 0.05, o.d / 2 + 0.3, 1, 1, 1, 6, 4);
    M.box(0.55, 0.48, 0.06, '#3a2a1e', 0.45, 0.32, o.d / 2 + 0.11); M.box(0.45, 0.38, 0.07, '#8a6a4a', 0.45, 0.37, o.d / 2 + 0.12);   // cat flap
    for (const sx of [-1, 1]) {
      // pots of flowers either side of the door, and a lantern
      M.cyl(0.32, 0.25, 0.55, '#c0663f', sx * 1.45, 0.3, o.d / 2 + 0.55, 10);
      M.sph(0.36, '#3f8f3a', sx * 1.45, 0.98, o.d / 2 + 0.55, 1, 0.8, 1, 8, 6);
      for (let k = 0; k < 5; k++) M.sph(0.1, BULB[k], sx * 1.45 + Math.cos(k * 1.3) * 0.24, 1.12, o.d / 2 + 0.55 + Math.sin(k * 1.3) * 0.24, 1, 1, 1, 6, 4);
    }
    M.box(0.08, 0.08, 0.4, '#1e1e24', -1.15, 2.5, o.d / 2 + 0.2); M.box(0.3, 0.42, 0.3, '#1e1e24', -1.15, 2.1, o.d / 2 + 0.4); M.box(0.22, 0.3, 0.22, '#fff1b8', -1.15, 2.16, o.d / 2 + 0.4);
    // paw prints up the path to the door
    for (let k = 0; k < 6; k++) M.add(U.sph(8, 4), '#c98446', (k % 2 ? 0.25 : -0.25), 0.33, o.d / 2 + 1.6 + k * 0.55, null, [0.14, 0.02, 0.17]);
    M.box(o.w, 3.6, o.d, '#e0a15e');                          // wooden hut
    for (let i = 0; i < 9; i++) M.box(0.08, 3.4, o.d + 0.05, '#c98446', -o.w / 2 + 0.5 + i * 0.9, 0.2, 0);
    M.box(o.w + 0.3, 0.5, o.d + 0.3, '#8c6a4a');
    M.gable(o.w + 1.2, 2.2, o.d + 1.6, '#d8403f', 0, 3.6, 0);
    M.gable(o.w + 0.9, 1.1, (o.d + 1.6) / 2, '#d2deee', 0, 4.82, 0);   // snow along the ridge
    M.box(1.8, 2.5, 0.2, '#5b3a26', 0, 0.3, o.d / 2);           // door
    M.box(2.2, 0.06, 1.2, '#7ac1e8', 0, 0.3, o.d / 2 + 0.8);     // welcome mat
    for (const x of [-2.7, 2.7]) { M.box(1.4, 1.2, 0.15, '#ffffff', x, 1.6, o.d / 2); M.box(1.2, 1.0, 0.2, '#9fd2ef', x, 1.7, o.d / 2); }
    // a cat sitting on the roof ridge
    M.sph(0.45, '#f08a2e', 1.8, 6.1, 0, 1, 0.8, 0.9); M.sph(0.32, '#f08a2e', 1.8, 6.8, 0.25);
    M.cone(0.12, 0.25, '#f08a2e', 1.65, 7.0, 0.25, 4); M.cone(0.12, 0.25, '#f08a2e', 1.95, 7.0, 0.25, 4);
    unlit();
    const s = sign('CAT RESCUE HQ', { w: 6.4, h: 1.3, bg: '#e8436f', sub: 'Drop your cats off here!' });
    add(frame(o, y, s, 0, 4.6, o.d / 2 + 0.75));
    // bunting
    for (let i = 0; i < 12; i++) {
      const t = i / 11, x = -o.w / 2 - 0.4 + t * (o.w + 0.8);
      M.push(o.x, y, o.z, o.rot);
      M.add(new THREE.ConeGeometry(0.22, 0.45, 3).toNonIndexed(), ['#ff4f8b', '#ffd23f', '#3fd2ff', '#5fe36b'][i % 4], x, 3.35 - Math.sin(t * Math.PI) * 0.35, o.d / 2 + 0.6, [Math.PI, 0, 0]);
      M.pop();
    }
    pole(o.x - o.w / 2 - 1.2, o.z - o.d / 2 - 1.5, y, 6, 'cat');
    // the pen: a white picket fence, cat beds and a scratching post
    const p = LM.pen, py = gy(p.x, p.z);
    M.box(p.w, 0.04, p.d, '#cfe8b8', p.x, py + 0.02, p.z);
    for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
      const x0 = p.x + ax * p.w / 2, z0 = p.z + az * p.d / 2, x1 = p.x + bx * p.w / 2, z1 = p.z + bz * p.d / 2, L = Math.hypot(x1 - x0, z1 - z0);
      for (let s2 = 0; s2 <= L; s2 += 0.45) {
        const x = x0 + (x1 - x0) * s2 / L, z = z0 + (z1 - z0) * s2 / L;
        M.box(0.14, 1.0, 0.06, WHITE, x, py, z, Math.atan2(x1 - x0, z1 - z0) + Math.PI / 2);
        M.cone(0.1, 0.18, WHITE, x, py + 1.0, z, 4);
      }
      for (const hgt of [0.3, 0.75]) M.rod([x0, py + hgt, z0], [x1, py + hgt, z1], 0.04, WHITE);
    }
    for (const [x, z, c] of [[-2.5, -2, '#7a5ec9'], [2.3, 2, '#3fa7e0'], [-2.4, 2.2, '#e8436f']]) { M.cyl(0.75, 0.6, 0.25, c, p.x + x, py, p.z + z, 14); M.cyl(0.55, 0.55, 0.06, '#fff4e0', p.x + x, py + 0.2, p.z + z, 14); }
    M.cyl(0.18, 0.18, 1.8, '#d9b27a', p.x + 2.6, py, p.z - 2.2, 8); M.box(0.9, 0.12, 0.9, '#a07a50', p.x + 2.6, py + 1.8, p.z - 2.2);
    for (const x of [0.4, 1.1]) M.cyl(0.25, 0.2, 0.15, '#c0c6cf', p.x + x, py, p.z - 2.8, 12);
  }

  // ---------- National Maritime Museum: weathered oak, steep roofs, a round lookout tower ----------
  {
    const o = LM.museum, y = gy(o.x, o.z) - 0.3;
    const OAK = '#9d978b', OAK_D = '#878175', OAK_L = '#b0aa9d', ROOF = '#7c786f';
    M.push(o.x, y, o.z, o.rot);
    M.box(o.w, 6.8, o.d, OAK);
    for (let i = 0; i < 43; i++) M.box(0.09, 6.7, o.d + 0.06, i % 3 ? OAK_D : OAK_L, -o.w / 2 + 0.5 + i * 0.5, 0.1, 0);
    for (let i = 0; i < 23; i++) M.box(o.w + 0.06, 6.7, 0.09, i % 3 ? OAK_D : OAK_L, 0, 0.1, -o.d / 2 + 0.5 + i * 0.5);
    M.box(o.w - 8, 3.2, 0.2, '#a9d6ee', 2.5, 0.4, o.d / 2);      // glass front
    for (let i = 0; i < 8; i++) M.box(0.12, 3.2, 0.26, '#59646e', 2.5 - (o.w - 8) / 2 + i * ((o.w - 8) / 7), 0.4, o.d / 2);
    // two boat-shed roofs, each rising steeply to a ridge at the back
    M.add(prism([[o.d / 2 + 0.5, 0], [-o.d / 2 - 0.4, 0], [-o.d / 2 + 1.6, 7.5]]), ROOF, -o.w / 4, 6.8, 0, null, [o.w / 2 + 0.3, 1, 1]);
    M.add(prism([[o.d / 2 + 0.5, 0], [-o.d / 2 - 0.4, 0], [-o.d / 2 + 1.6, 5.2]]), OAK_D, o.w / 4, 6.8, 0, null, [o.w / 2 + 0.3, 1, 1]);
    // the lookout tower: a round stone shaft with a glass gallery on top
    const tx = -o.w / 2 + 2.6;
    M.cyl(2.5, 2.7, 18, '#bab3a3', tx, 0, 0, 20);
    for (const hh of [6, 12]) M.cyl(2.75, 2.75, 0.3, '#a59e8f', tx, hh, 0, 20);
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.4; M.box(0.35, 2.2, 0.2, '#3d4650', tx + Math.cos(a) * 2.62, 7 + (i % 2) * 5, Math.sin(a) * 2.62, Math.PI / 2 - a); }
    M.cyl(3.0, 2.8, 0.5, '#59646e', tx, 18, 0, 20);
    M.cyl(2.8, 2.8, 2.6, '#a9d6ee', tx, 18.5, 0, 20);
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; M.box(0.12, 2.6, 0.12, '#59646e', tx + Math.cos(a) * 2.82, 18.5, Math.sin(a) * 2.82); }
    M.cyl(3.4, 3.4, 0.45, '#59646e', tx, 21.1, 0, 20);
    M.cyl(0.9, 1.1, 1.2, '#bab3a3', tx, 21.55, 0, 12);
    M.cone(1.2, 0.8, '#59646e', tx, 22.75, 0, 12);
    // timber rails across the cladding, and a ridge on each roof
    for (const hh of [3.8, 6.6]) for (const sz of [1, -1]) M.box(o.w + 0.1, 0.18, 0.14, OAK_L, 0, hh, sz * (o.d / 2 + 0.06));
    // banners on poles along the front
    for (const [bx, c] of [[-3.5, '#1d3f5e'], [9.6, '#e0a33a'], [11.2, '#1d3f5e']]) {
      M.cyl(0.06, 0.06, 6, '#59646e', bx, 0, o.d / 2 + 1.4, 6);
      M.box(0.9, 2.4, 0.05, c, bx + 0.48, 3.2, o.d / 2 + 1.4); M.box(0.9, 0.1, 0.07, '#ffffff', bx + 0.48, 4.6, o.d / 2 + 1.4);
    }
    // a Falmouth working boat on a cradle by the door, with its red gaff sail up
    {
      const bx = o.w / 2 + 3.2, bz = o.d / 2 - 2;
      M.box(1.4, 0.6, 0.3, '#59646e', bx, 0, bz - 1.6); M.box(1.4, 0.6, 0.3, '#59646e', bx, 0, bz + 1.6);
      M.box(1.8, 1.0, 5.5, '#2f5d8a', bx, 0.6, bz); M.cone(0.9, 1.6, '#2f5d8a', bx, 0.6, bz + 2.75, 4);
      M.box(1.9, 0.12, 5.6, '#f4f1e8', bx, 1.6, bz);
      M.cyl(0.07, 0.07, 7, '#8a6a4a', bx, 1.6, bz + 0.8, 6);
      M.add(prism([[0, 0], [-3.4, 0], [-3.6, 4.2], [-0.2, 5.4]]), '#b8432f', bx, 2.4, bz + 0.75, null, [0.05, 1, 1]);
    }
    M.pop();
    add(frame(o, y, sign('National Maritime Museum', { w: 9, h: 1.1, bg: '#1d3f5e', sub: 'Cornwall' }), 2.5, 4.6, o.d / 2 + 0.14));
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    pole(o.x + tx * c, o.z - tx * s, y + 23.5, 3.5, 'piran');
  }

  // ---------- striped beach huts on Events Square ----------
  const HUT_C = ['#e8436f', '#ffd23f', '#3fa7e0', '#16a37f', '#7a5ec9'];
  const hut = (o, c) => {
    const y = gy(o.x, o.z) - 0.1;
    M.push(o.x, y, o.z, o.rot);
    M.box(o.w, 2.1, o.d, WHITE);
    for (let k = 0; k < 4; k++) { M.box(0.2, 2.1, o.d + 0.04, c, -o.w / 2 + 0.2 + k * 0.4, 0, 0); M.box(o.w + 0.04, 2.1, 0.2, c, 0, 0, -o.d / 2 + 0.2 + k * 0.4); }
    M.gable(o.d + 0.3, 0.7, o.w + 0.3, c, 0, 2.1, 0, Math.PI / 2);
    M.box(0.9, 1.7, 0.08, '#f4efe4', 0, 0.1, o.d / 2 + 0.03);
    M.pop();
  };
  LM.huts.forEach((o, i) => hut(o, HUT_C[i % 5]));

  // ---------- Killigrew Monument: a tall, slender granite pyramid among copper beeches ----------
  {
    const { x, z } = LM.killigrew, y = gy(x, z);
    M.box(4.4, 0.45, 4.4, GRANITE_D, x, y - 0.2, z);
    M.box(3.7, 0.6, 3.7, GRANITE, x, y + 0.25, z);
    const H = 11, B = 1.6, n = 8;
    for (let i = 0; i < n; i++) M.add(sq(B * (1 - (i + 1) / n), B * (1 - i / n), H / n), i % 2 ? GRANITE : '#bfb8aa', x, y + 0.85 + H * i / n, z);
    for (const [bx, bz] of LM.beeches) {
      const by = gy(bx, bz);
      M.cyl(0.3, 0.4, 2.6, '#5a4232', bx, by, bz, 8);
      for (const [dx, dy, dz, r, c] of [[0, 4.2, 0, 2.4, '#7b3b44'], [1.2, 3.6, 0.6, 1.8, '#6a3039'], [-1.1, 3.8, -0.5, 1.9, '#843f49'], [0.2, 5.4, -0.3, 1.6, '#7b3b44']]) M.sph(r, c, bx + dx, by + dy, bz + dz, 1, 0.9, 1, 10, 7);
    }
  }

  // ---------- the King's Pipe: a square brick chimney on a stone base ----------
  {
    const { x, z } = LM.kingsPipe, y = PIER_Y;
    M.box(3.0, 1.0, 3.0, '#8d877b', x, y, z);
    M.add(sq(1.1, 1.5, 0.8), '#9b9588', x, y + 1.0, z);
    const bricks = ['#a8503a', '#9a4634', '#b25c44'];
    for (let i = 0; i < 12; i++) M.add(sq(1.05 - (i + 1) * 0.022, 1.05 - i * 0.022, 0.6), bricks[i % 3], x, y + 1.8 + i * 0.6, z);
    M.box(1.9, 0.35, 1.9, '#8a4330', x, y + 9.0, z);
    M.box(1.6, 0.3, 1.6, '#9a4634', x, y + 9.35, z);
    M.box(0.7, 0.5, 0.06, '#6f6a55', x, y + 4.2, z + 0.99);          // the plaque
    // it burned smuggled tobacco, so it still puffs a little smoke
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), mat('#e9e6e0', { transparent: true, opacity: 0.6, depthWrite: false }));
      add(m); puffs.push({ m, i, x, y: y + 9.7, z });
    }
    // the octagonal shelter on the quay, with a flag on top
    const o = LM.shelter;
    M.cyl(o.r, o.r, 0.25, '#bdb5a8', o.x, y, o.z, 8);
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.39; M.cyl(0.08, 0.08, 2.4, WHITE, o.x + Math.cos(a) * (o.r - 0.2), y + 0.25, o.z + Math.sin(a) * (o.r - 0.2), 6); }
    M.cyl(o.r + 0.4, o.r + 0.4, 0.2, WHITE, o.x, y + 2.55, o.z, 8);
    M.cone(o.r + 0.4, 1.3, '#2f3f55', o.x, y + 2.75, o.z, 8);
    pole(o.x, o.z, y + 4.0, 3, 'piran');
  }

  // ---------- King Charles the Martyr: rubble stone, slate roof, a tower with a blue clock ----------
  {
    const o = LM.church, y = gy(o.x, o.z) - 0.3;
    const STONE = '#8e8475', STONE_D = '#7b7264', QUOIN = '#b3ab9c';
    M.push(o.x, y, o.z, o.rot);
    const nw = o.w - 4.2, cx = 2.1;
    M.box(nw, 6, o.d, STONE, cx, 0, 0);
    M.gable(nw + 0.4, 3.4, o.d + 0.8, SLATE, cx, 6, 0);
    for (const sz of [-1, 1]) for (let i = 0; i < 3; i++) {
      const wx = cx - nw / 2 + 1.8 + i * ((nw - 3.6) / 2), wz = sz * (o.d / 2 + 0.03);
      M.box(1.0, 2.2, 0.12, '#45556a', wx, 1.8, wz);
      M.gable(0.12, 0.7, 1.0, '#45556a', wx, 4.0, wz, Math.PI / 2);
      M.box(1.3, 0.15, 0.2, QUOIN, wx, 1.7, wz);
    }
    // buttresses between the windows, and stained glass in the windows
    for (const sz of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const bx = cx - nw / 2 + 0.6 + i * ((nw - 1.2) / 3);
        M.box(0.6, 4.2, 0.7, STONE_D, bx, 0, sz * (o.d / 2 + 0.3)); M.add(sq(0.3, 0.3, 0.6), STONE_D, bx, 4.2, sz * (o.d / 2 + 0.3), null, [1, 1, 1.15]);
      }
      for (let i = 0; i < 3; i++) {
        const wx = cx - nw / 2 + 1.8 + i * ((nw - 3.6) / 2), wz = sz * (o.d / 2 + 0.1);
        for (let k = 0; k < 6; k++) M.box(0.36, 0.5, 0.05, ['#c0392b', '#2f7fd6', '#f2c230', '#16a37f', '#7a5ec9', '#e07a3c'][(k + i) % 6], wx + (k % 2 ? 0.2 : -0.2), 2.05 + Math.floor(k / 2) * 0.62, wz);
      }
    }
    M.add(new THREE.TorusGeometry(0.3, 0.1, 6, 14).toNonIndexed(), '#2e7d3a', cx - 1, 1.6, o.d / 2 + 2.32);
    M.box(0.12, 2.8, 2.0, '#45556a', cx + nw / 2 + 0.03, 2, 0);
    M.gable(0.12, 1.0, 2.0, '#45556a', cx + nw / 2 + 0.03, 4.8, 0);
    M.box(2.4, 3, 2.2, STONE_D, cx - 1, 0, o.d / 2 + 1.1);            // porch
    M.gable(2.4, 1.2, 2.9, SLATE, cx - 1, 3, o.d / 2 + 1.1, Math.PI / 2);
    M.box(1.2, 2.1, 0.1, '#3b2a20', cx - 1, 0, o.d / 2 + 2.23);
    // the tower at the west end
    const tx = -o.w / 2 + 2.1, TH = 15;
    M.box(4.2, TH, 4.2, STONE_D, tx, 0, 0);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [a, b] of corners) M.box(0.5, TH, 0.5, QUOIN, tx + a * 1.9, 0, b * 1.9);
    for (const hh of [5.5, 10.5, TH - 0.3]) M.box(4.5, 0.3, 4.5, QUOIN, tx, hh, 0);
    for (let i = -1; i <= 1; i++) for (const sd of [-1, 1]) { M.box(0.7, 0.8, 0.4, STONE_D, tx + i * 1.4, TH, sd * 1.9); M.box(0.4, 0.8, 0.7, STONE_D, tx + sd * 1.9, TH, i * 1.4); }
    for (const [a, b] of corners) { M.box(0.5, 1.3, 0.5, QUOIN, tx + a * 1.9, TH, b * 1.9); M.cone(0.32, 1.3, QUOIN, tx + a * 1.9, TH + 1.3, b * 1.9, 4); }
    for (const sd of [-1, 1]) { M.box(0.9, 1.6, 0.12, '#2c2f36', tx, 11.6, sd * 2.13); M.box(0.12, 1.6, 0.9, '#2c2f36', tx - 2.13, 11.6, sd * 0); }
    // clock faces: blue with gold rims and hands, on three sides
    const clock = (x, z, ry) => {
      M.push(x, 8.3, z, ry);
      M.add(U.cyl(18), '#2f5f9e', 0, 0, 0, [Math.PI / 2, 0, 0], [0.85, 0.1, 0.85]);
      M.add(U.torus(0.09), '#d9b54a', 0, 0, 0.1, null, [0.85, 0.85, 0.85]);
      M.box(0.08, 0.6, 0.05, '#e8c860', 0, 0, 0.14); M.box(0.45, 0.08, 0.05, '#e8c860', 0.2, 0, 0.14);
      M.pop();
    };
    clock(tx, 2.1, 0); clock(tx, -2.1, Math.PI); clock(tx - 2.1, 0, -Math.PI / 2);
    M.pop();
  }

  // ---------- The Moor: the town Christmas tree and the art gallery ----------
  {
    const { x, z } = LM.tree, y = gy(x, z);
    M.cyl(0.35, 0.45, 2, '#6e4b30', x, y, z, 8);
    const tiers = [[4.2, 3.6, 1.2], [3.4, 3.2, 3.6], [2.6, 3, 5.8], [1.8, 2.6, 7.8], [1.0, 2.2, 9.6]];
    for (const [r, h, yy] of tiers) M.cone(r, h, '#1f6b3a', x, y + yy, z, 12);
    const R = rng(3), bc = ['#ff3b4f', '#ffd23f', '#3fa7e0', '#ffffff', '#c04fe0'];
    for (let i = 0; i < 46; i++) {
      const t = R(), yy = 1.6 + t * 9.6, r = 4.0 * (1 - t * 0.85) + 0.05, a = R() * 6.28;
      M.sph(0.22, bc[i % bc.length], x + Math.cos(a) * r, y + yy, z + Math.sin(a) * r, 1, 1, 1, 8, 6);
    }
    for (let i = 0; i < 90; i++) {
      const t = i / 90, yy = 1.5 + t * 9.8, r = 4.2 * (1 - t * 0.86) + 0.12, a = t * Math.PI * 2 * 5.5;
      bulb(x + Math.cos(a) * r, y + yy, z + Math.sin(a) * r, 0.15);
    }
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.75), glow('#ffe14d'));
    star.position.set(x, y + 12.3, z); star.scale.set(1, 1.3, 0.4); add(star); spinners.push(star);
    for (const [dx, dz, c, s] of [[2, 1.4, '#e8436f', 0.9], [-1.6, 2.1, '#3fa7e0', 0.7], [1.1, -2.2, '#ffd23f', 0.8], [-2.2, -1, '#5fe36b', 0.6]]) {
      M.box(s, s * 0.8, s, c, x + dx, y, z + dz); M.box(s + 0.04, s * 0.8 + 0.02, 0.15, '#ffffff', x + dx, y, z + dz);
    }
    // Passmore Edwards building (Art Gallery and library): granite, Dutch gables, a copper cupola
    const o = LM.gallery, gy0 = gy(o.x, o.z) - 0.3;
    M.push(o.x, gy0, o.z, o.rot);
    M.box(o.w, 7.5, o.d, GRANITE);
    M.gable(o.w + 0.3, 2.4, o.d + 0.4, SLATE, 0, 7.5, 0);
    for (const sx of [-1, 1]) {
      const gx = sx * (o.w / 2 - 1.8), fz = o.d / 2 - 0.2;
      M.box(3.6, 0.25, 0.8, GRANITE_D, gx, 7.3, fz + 0.1);
      M.box(3.4, 1.4, 0.5, GRANITE, gx, 7.5, fz);
      M.box(2.4, 1.0, 0.5, GRANITE, gx, 8.9, fz);
      M.gable(0.5, 0.8, 2.7, GRANITE_D, gx, 9.9, fz, Math.PI / 2);
      arch(M, 1.4, 3.0, GLASS, gx, 3.8, o.d / 2 + 0.03);
      arch(M, 0.8, 1.3, GLASS, gx, 7.7, o.d / 2 + 0.06);
      for (const dx of [-0.85, 0.85]) arch(M, 0.8, 2.0, GLASS, gx + dx, 0.8, o.d / 2 + 0.03);
    }
    arch(M, 1.6, 2.8, '#4a3626', 0, 0, o.d / 2 + 0.03);
    M.box(2.4, 0.3, 0.6, GRANITE_D, 0, 2.9, o.d / 2 + 0.1);
    M.cyl(0.9, 0.95, 1.3, GRANITE_D, 0, 9.3, 0, 12);
    M.dome(1.0, '#5fa89a', 0, 10.6, 0, 1.1, 12);
    M.cyl(0.06, 0.06, 0.8, '#5fa89a', 0, 11.6, 0, 6);
    M.pop();
    add(frame(o, gy0, sign('Falmouth Art Gallery', { w: 4.4, h: 0.6, bg: '#2f6f8a' }), 0, 3.35, o.d / 2 + 0.42));
  }

  // ---------- The Falmouth Hotel ----------
  {
    const o = LM.hotel, y = gy(o.x, o.z) - 0.4;
    lit(o.x, y, o.z, o.rot);
    string([-o.w / 2 + 3.3, 14.3, o.d / 2 + 0.3], [o.w / 2 - 3.3, 14.3, o.d / 2 + 0.3], 34, 0);
    string([-2.5, 3.7, o.d / 2 + 2.5], [2.5, 3.7, o.d / 2 + 2.5], 8, 0.1);
    for (const sx of [-1, 1]) string([sx * (o.w / 2 - 1.5), 17, o.d / 2 + 0.5], [sx * (o.w / 2 - 1.5), 0.6, o.d / 2 + 0.5], 22, 0);
    M.box(o.w, 14, o.d, '#f3ead2');
    M.box(o.w + 0.4, 0.5, o.d + 0.4, '#d9ceb2', 0, 14, 0);
    M.add(new THREE.CylinderGeometry(0.62, 0.85, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0).toNonIndexed(), SLATE, 0, 14.5, 0, null, [o.w * 1.05, 3, o.d * 1.15]);
    for (const sx of [-1, 1]) {
      M.box(4.5, 17, 4.5, '#f6eedb', sx * (o.w / 2 - 1.5), 0, o.d / 2 - 1.8);
      M.add(new THREE.ConeGeometry(3.6, 4.5, 4).rotateY(Math.PI / 4).translate(0, 2.25, 0).toNonIndexed(), SLATE, sx * (o.w / 2 - 1.5), 17, o.d / 2 - 1.8);
    }
    for (let f = 0; f < 4; f++) for (let i = 0; i < 10; i++) {
      const x = -o.w / 2 + 4.6 + i * ((o.w - 9.2) / 9);
      M.box(1.0, 1.7, 0.15, '#3c5f86', x, 1.6 + f * 3.1, o.d / 2);
      M.box(1.3, 0.15, 0.3, '#ffffff', x, 1.5 + f * 3.1, o.d / 2);
    }
    for (let i = 0; i < 7; i++) M.box(1.1, 1.3, 1.4, SLATE, -o.w / 2 + 5 + i * ((o.w - 10) / 6), 15.4, o.d / 2 - 0.4);
    // green iron balconies along the upper floors
    for (let f = 1; f < 4; f++) {
      M.box(o.w - 9.6, 0.12, 0.9, '#2f6b4f', 0, f * 3.1 + 0.3, o.d / 2 + 0.45);
      M.box(o.w - 9.6, 0.08, 0.06, '#2f6b4f', 0, f * 3.1 + 1.15, o.d / 2 + 0.88);
      for (let i = 0; i <= 18; i++) M.box(0.05, 0.85, 0.05, '#2f6b4f', -(o.w - 9.6) / 2 + i * ((o.w - 9.6) / 18), f * 3.1 + 0.35, o.d / 2 + 0.88);
    }
    M.box(5, 0.5, 2.6, '#ffffff', 0, 3.2, o.d / 2 + 1.2);
    for (const sx of [-2.2, 2.2]) M.cyl(0.2, 0.2, 3.2, '#ffffff', sx, 0, o.d / 2 + 2.3, 10);
    M.box(2, 2.6, 0.2, '#5b3a26', 0, 0, o.d / 2 + 0.05);
    unlit();
    add(frame(o, y, sign('The Falmouth Hotel', { w: 8, h: 1.1, bg: '#2b4a3a' }), 0, 4.2, o.d / 2 + 2.55));
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    for (const lx of [-5, 5]) pole(o.x + lx * c + (o.d / 2 + 4) * s, o.z - lx * s + (o.d / 2 + 4) * c, y + 0.3, 7, lx < 0 ? 'piran' : '#2f6fd6');
  }

  // ---------- Pendennis Castle ----------
  {
    const { x, z } = LM.keep, y = gy(x, z) - 0.3;
    M.cyl(10, 10.4, 3.4, GRANITE_D, x, y, z, 24);                   // gun platform
    for (let i = 0; i < 24; i++) if (i % 2) { const a = i / 24 * 6.283; M.box(1.4, 0.8, 0.9, GRANITE_D, x + Math.cos(a) * 9.8, y + 3.4, z + Math.sin(a) * 9.8, -a); }
    M.cyl(6.4, 6.6, 9.5, GRANITE, x, y, z, 22);                      // the round keep
    for (let i = 0; i < 20; i++) if (i % 2) { const a = i / 20 * 6.283; M.box(1.1, 0.9, 0.8, GRANITE, x + Math.cos(a) * 6.2, y + 9.5, z + Math.sin(a) * 6.2, -a); }
    M.cyl(2.6, 2.6, 4, GRANITE, x + 2, y + 9.5, z - 1.5, 14);        // stair turret
    for (let i = 0; i < 10; i++) if (i % 2) { const a = i / 10 * 6.283; M.box(0.7, 0.7, 0.6, GRANITE, x + 2 + Math.cos(a) * 2.5, y + 13.5, z - 1.5 + Math.sin(a) * 2.5, -a); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283 + 0.3; M.box(0.9, 1.4, 0.2, '#3d3833', x + Math.cos(a) * 6.55, y + 5 + (i % 2) * 2, z + Math.sin(a) * 6.55, Math.PI / 2 - a); }
    for (const hh of [2.2, 4.4, 6.6, 8.6]) M.cyl(6.66, 6.66, 0.2, GRANITE_D, x, y + hh, z, 22);   // courses of dressed stone
    M.cyl(10.45, 10.45, 0.25, GRANITE, x, y + 1.6, z, 24);
    M.box(3.2, 4.2, 0.4, GRANITE_D, x, y + 3.0, z + 6.3);            // stone door surround
    M.box(1.6, 1.3, 0.2, '#c0392b', x, y + 7.4, z + 6.62); M.box(1.3, 1.0, 0.24, '#e2b23c', x, y + 7.55, z + 6.64);   // the royal arms over the door
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283 + 0.95; M.box(0.25, 1.3, 0.2, '#3d3833', x + Math.cos(a) * 6.62, y + 3.6 + (i % 3) * 1.7, z + Math.sin(a) * 6.62, Math.PI / 2 - a); }   // arrow slits
    M.box(2.2, 3.2, 0.4, '#4a3a2c', x, y + 3.2, z + 6.45);           // door, up a stair
    M.box(2.6, 0.4, 3.6, GRANITE_D, x, y + 3.0, z + 8.2);
    pole(x + 2, z - 1.5, y + 13.5, 5, 'piran');
    // cannons on the platform
    for (const a of [0.4, 1.4, 2.4, 3.6, 4.8, 5.6]) {
      const cx = x + Math.cos(a) * 8.4, cz = z + Math.sin(a) * 8.4, cy = y + 3.4;
      M.box(1.0, 0.45, 1.4, '#6b4a30', cx, cy, cz, Math.PI / 2 - a);
      M.add(new THREE.CylinderGeometry(0.22, 0.3, 2.2, 10).rotateX(Math.PI / 2).toNonIndexed(), '#2d2f36', cx + Math.cos(a) * 0.5, cy + 0.75, cz + Math.sin(a) * 0.5, [0, Math.PI / 2 - a, 0]);
    }
    // the gatehouse block on the keep's west side, with a square turret
    {
      const gh = LM.gatehouse, yy = gy(gh.x, gh.z) - 0.3;
      M.box(gh.w, 8, gh.d, GRANITE, gh.x, yy, gh.z);
      for (let i = 0; i < 5; i++) for (const sz of [-1, 1]) M.box(0.8, 0.8, 0.5, GRANITE, gh.x - gh.w / 2 + 0.6 + i * 1.2, yy + 8, gh.z + sz * (gh.d / 2 - 0.25));
      for (let i = 0; i < 6; i++) M.box(0.5, 0.8, 0.8, GRANITE, gh.x - gh.w / 2 + 0.25, yy + 8, gh.z - gh.d / 2 + 0.7 + i * 1.3);
      for (const dz of [-2.2, 2.2]) M.box(0.1, 1.1, 0.8, '#3d3833', gh.x - gh.w / 2 - 0.03, yy + 4.6, gh.z + dz);
      for (const hh of [2.5, 5.2]) M.box(gh.w + 0.08, 0.18, gh.d + 0.08, GRANITE_D, gh.x, yy + hh, gh.z);
      for (const dz of [-3, -1, 1, 3]) M.box(0.1, 1.0, 0.22, '#3d3833', gh.x - gh.w / 2 - 0.04, yy + 6.3, gh.z + dz);
      M.box(0.2, 3.2, 2.4, GRANITE_D, gh.x - gh.w / 2 - 0.02, yy + 0.2, gh.z);           // gateway arch surround
      M.box(0.1, 2.6, 1.6, '#4a3a2c', gh.x - gh.w / 2 - 0.03, yy + 0.3, gh.z);
      const tx = gh.x - gh.w / 2 + 1, tz = gh.z + gh.d / 2 - 1;
      M.box(2, 11.5, 2, GRANITE, tx, yy, tz);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) M.box(0.6, 0.7, 0.6, GRANITE, tx + a * 0.7, yy + 11.5, tz + b * 0.7);
    }
    // the Georgian barracks: granite, two floors of sash windows, a pediment in the middle
    {
      const b = LM.barracks, yy = gy(b.x, b.z) - 0.3;
      M.push(b.x, yy, b.z, b.rot);
      M.box(b.w, 6.2, b.d, '#c2b9a6');
      M.box(b.w + 0.2, 0.3, b.d + 0.2, '#a9a090', 0, 6.2, 0);
      M.add(HIP, SLATE, 0, 6.5, 0, null, [b.w * 2.1, 2.2, b.d * 2.4]);
      M.box(4.5, 6.6, 0.4, '#cfc6b3', 0, 0, b.d / 2);
      M.gable(0.4, 1.5, 4.9, '#cfc6b3', 0, 6.6, b.d / 2, Math.PI / 2);
      for (let f = 0; f < 2; f++) for (let i = 0; i < 9; i++) {
        const x = -b.w / 2 + 1.2 + i * ((b.w - 2.4) / 8), z = b.d / 2 + (Math.abs(x) < 2.3 ? 0.22 : 0.02);
        if (f === 0 && i === 4) { M.box(1.2, 2.3, 0.12, '#3a4a5c', x, 0, z); continue; }
        M.box(0.9, 1.4, 0.12, GLASS, x, 0.9 + f * 3, z);
        M.box(1.1, 0.12, 0.2, WHITE, x, 0.85 + f * 3, z);
      }
      for (const x of [-7, 0, 7]) M.box(0.8, 1.6, 0.8, '#a9a090', x, 7.6, 0);
      M.pop();
    }
    // the curtain wall and its gatehouses
    for (const s of castleWallPieces()) {
      const yy = gy(s.x, s.z) - 0.6;
      M.box(2.0, 3.8, s.len, '#a59e90', s.x, yy, s.z, s.rot);
      M.box(2.3, 0.35, s.len, '#8f887b', s.x, yy + 3.8, s.z, s.rot);
      // battlements along the outer edge
      M.push(s.x, yy + 4.15, s.z, s.rot);
      for (let k = -s.len / 2 + 0.5; k < s.len / 2 - 0.3; k += 1.3) M.box(0.5, 0.65, 0.7, '#a59e90', 0.85, 0, k);
      M.pop();
    }
    for (const [gx, gz] of GATES) {
      const yy = gy(gx, gz) - 0.4, a = Math.atan2(gx - x, gz - z);
      for (const side of [-1, 1]) {
        const ox = gx + Math.cos(a) * 4.2 * side, oz = gz - Math.sin(a) * 4.2 * side;
        M.cyl(1.6, 1.8, 5.5, GRANITE, ox, gy(ox, oz) - 0.4, oz, 12);
        M.cone(1.9, 1.6, SLATE, ox, gy(ox, oz) + 5.1, oz, 12);
      }
      M.box(8.6, 1.2, 1.6, GRANITE, gx, yy + 4.2, gz, a + Math.PI / 2);
    }
    add(frame({ x: GATES[0][0] - 3, z: GATES[0][1] + 3.6, rot: -Math.PI / 2 }, gy(GATES[0][0], GATES[0][1]), sign('Pendennis Castle', { w: 4.5, h: 0.9, bg: '#3a4a2c' }), 0, 1.6, 0));
    // Little Dennis, down on the point: gun ports, a cannon, steps up from the rocks
    const d = LM.dennis, dy = gy(d.x, d.z) - 0.4;
    M.cyl(3.3, 3.6, 2.8, GRANITE_D, d.x, dy, d.z, 16);
    for (let i = 0; i < 16; i++) if (i % 2 && i !== 7) { const a = i / 16 * 6.283; M.box(1.0, 0.7, 0.7, GRANITE_D, d.x + Math.cos(a) * 3.1, dy + 2.8, d.z + Math.sin(a) * 3.1, -a); }
    M.cyl(3.65, 3.65, 0.2, GRANITE, d.x, dy + 1.2, d.z, 16);
    for (let i = 0; i < 5; i++) { const a = 3.6 + i * 0.6; M.box(0.9, 0.6, 0.2, '#3d3833', d.x + Math.cos(a) * 3.45, dy + 1.7, d.z + Math.sin(a) * 3.45, Math.PI / 2 - a); }
    M.add(new THREE.CylinderGeometry(0.2, 0.26, 2, 10).rotateX(Math.PI / 2).toNonIndexed(), '#2d2f36', d.x + Math.cos(4.8) * 2.4, dy + 3.1, d.z + Math.sin(4.8) * 2.4, [0, Math.PI / 2 - 4.8, 0]);
    for (let i = 0; i < 6; i++) { const a = 0.4; M.box(1.4, 0.3, 0.6, GRANITE, d.x + Math.cos(a) * (3.9 + i * 0.6), dy + 2.5 - i * 0.4, d.z + Math.sin(a) * (3.9 + i * 0.6), Math.PI / 2 - a); }
    pole(d.x, d.z, dy + 2.8, 3, 'piran');
    // weathered granite: patches of darker and paler stone on the keep, platform and walls
    {
      const R2 = rng(303), ST = SHADES;
      for (let i = 0; i < 140; i++) {
        const a = R2() * 6.283, hh = 0.4 + R2() * 8.6;
        M.box(0.7 + R2() * 0.5, 0.34, 0.04, ST[i % 4], x + Math.cos(a) * 6.61, y + hh, z + Math.sin(a) * 6.62, Math.PI / 2 - a);
      }
      for (let i = 0; i < 80; i++) {
        const a = R2() * 6.283, hh = 0.3 + R2() * 2.8;
        M.box(0.8 + R2() * 0.5, 0.34, 0.04, ST[i % 4], x + Math.cos(a) * 10.41, y + hh, z + Math.sin(a) * 10.4, Math.PI / 2 - a);
      }
      for (const sp of castleWallPieces()) {
        const yy = gy(sp.x, sp.z) - 0.6, c = Math.cos(sp.rot), sn = Math.sin(sp.rot);
        for (let i = 0; i < Math.round(sp.len / 2.5); i++) for (const side of [-1, 1]) {
          const t = (R2() - 0.5) * (sp.len - 1), hh = 0.6 + R2() * 2.8;
          M.box(0.04, 0.34, 0.7 + R2() * 0.5, ST[(i + side + 4) % 4], sp.x + sn * t + c * 1.03 * side, yy + hh, sp.z + c * t - sn * 1.03 * side, sp.rot);
        }
      }
    }
    // Tudor windows high on the keep: stone frames with a mullion
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * 6.283 + 0.2;
      if (Math.abs(((a - Math.PI / 2) + 6.283) % 6.283) < 0.5) continue;           // not over the door
      const wx = x + Math.cos(a) * 6.6, wz = z + Math.sin(a) * 6.6, ry = Math.PI / 2 - a;
      M.box(1.6, 1.3, 0.16, '#cfc8b8', wx, y + 7.2, wz, ry);
      M.box(1.3, 1.0, 0.2, '#2b3440', wx, y + 7.35, wz, ry);
      M.box(0.12, 1.0, 0.24, '#cfc8b8', wx, y + 7.35, wz, ry);
    }
    // Christmas at the castle: a wreath on the keep door, lanterns at the gate,
    // bulbs along the gatehouse battlements and a big tree in the courtyard
    M.add(U.torus(0.3), '#2f6b3a', x, y + 5.7, z + 6.7, null, [0.55, 0.55, 0.55]);
    for (const sx of [-0.18, 0.18]) M.sph(0.12, '#d6283c', x + sx, y + 5.2, z + 6.8, 1.2, 0.7, 0.5, 6, 4);
    {
      const gh = LM.gatehouse, yy = gy(gh.x, gh.z) - 0.3, fx = gh.x - gh.w / 2 - 0.25;
      for (const dz of [-1.8, 1.8]) { M.box(0.3, 0.5, 0.3, '#1a1a1e', fx, yy + 2.6, gh.z + dz); M.box(0.24, 0.36, 0.24, '#fff1b8', fx, yy + 2.67, gh.z + dz); }
      lit(0, 0, 0, 0);
      string([fx, yy + 7.9, gh.z - gh.d / 2], [fx, yy + 7.9, gh.z + gh.d / 2], 8, 0.3);
      string([fx, yy + 7.9, gh.z + gh.d / 2], [gh.x + gh.w / 2, yy + 7.9, gh.z + gh.d / 2], 6, 0.3);
      unlit();
    }
    {
      const t = LM.castleTree, ty = gy(t.x, t.z);
      M.cyl(0.25, 0.3, 1.2, '#5a4030', t.x, ty, t.z, 8);
      M.cyl(0.9, 1.0, 0.8, '#c0392b', t.x, ty - 0.2, t.z, 10);                    // tub
      for (let k = 0; k < 4; k++) M.cone(2.6 - k * 0.55, 2.4, '#2f6b3a', t.x, ty + 1.2 + k * 1.5, t.z, 10);
      lit(t.x, ty, t.z, 0);
      for (let i = 0; i < 46; i++) { const f = i / 46, a = f * 6.283 * 5, r = 2.5 * (1 - f) + 0.25; bulb(Math.cos(a) * r, 1.6 + f * 6.6, Math.sin(a) * r, 0.14); }
      unlit();
      M.sph(0.35, '#ffd23f', t.x, ty + 8.8, t.z, 1, 1, 0.45, 6, 4);
      for (let i = 0; i < 4; i++) M.box(0.6, 0.5, 0.6, ['#e8436f', '#3fa7e0', '#ffd23f', '#16a37f'][i], t.x + Math.cos(i * 1.6) * 1.6, ty, t.z + Math.sin(i * 1.6) * 1.6, i);
    }
  }

  // ---------- Princess Pavilion and the bandstand ----------
  {
    const o = LM.pavilion, y = gy(o.x, o.z) - 0.3;
    M.push(o.x, y, o.z, o.rot);
    M.box(o.w, 5.2, o.d, '#efdc9e');
    for (const sx of [-1, 1]) { arch(M, 3.8, 4.3, WHITE, sx * 3.8, 0.4, o.d / 2 + 0.02); arch(M, 3.3, 4.0, GLASS, sx * 3.8, 0.55, o.d / 2 + 0.05); M.box(0.1, 3.4, 0.16, WHITE, sx * 3.8, 0.55, o.d / 2 + 0.07); }
    M.box(1.6, 2.4, 0.12, '#2f6fd6', 0, 0, o.d / 2 + 0.03);
    M.box(o.w + 0.4, 0.4, o.d + 0.4, '#e5ded0', 0, 5.2, 0);
    M.add(HIP, SLATE, 0, 5.6, 0, null, [o.w * 1.25, 1.6, o.d * 1.6]);
    M.box(4, 1.3, 2.4, '#cfe6f2', 0, 6.9, 0);                             // the glass lantern
    M.add(sq(0, 1, 1), SLATE, 0, 8.2, 0, null, [2.2, 0.8, 1.4]);
    M.pop();
    add(frame(o, y, sign('Princess Pavilion', { w: 5.5, h: 0.8, bg: '#3f8a76' }), 0, 4.55, o.d / 2 + 0.2));
    const b = LM.bandstand, by = gy(b.x, b.z);
    M.cyl(3.4, 3.4, 0.7, '#e5ded0', b.x, by - 0.2, b.z, 8);
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + 0.39; M.cyl(0.1, 0.1, 2.8, '#2e6b56', b.x + Math.cos(a) * 3, by + 0.5, b.z + Math.sin(a) * 3, 6); }
    M.cone(3.9, 1.8, '#2e8a6c', b.x, by + 3.3, b.z, 8);
    M.cyl(3.6, 3.9, 0.3, '#ffffff', b.x, by + 3.1, b.z, 8);
  }

  // ---------- Gylly Beach café, the surf flags, and Swanpool ----------
  {
    const o = LM.cafe, y = gy(o.x, o.z) - 0.2;
    M.push(o.x, y, o.z, o.rot);
    M.box(o.w + 3, 0.4, o.d + 3.5, '#b0875c', 0, 0, 1.2);         // deck
    M.box(o.w, 3.2, o.d, WHITE, 0, 0.4, -0.5);
    M.box(o.w - 0.6, 2.5, 0.15, '#a9d6ee', 0, 0.6, o.d / 2 - 0.45);
    for (let i = 0; i < 5; i++) M.box(0.1, 2.5, 0.2, '#59646e', -o.w / 2 + 0.3 + i * ((o.w - 0.6) / 4), 0.6, o.d / 2 - 0.45);
    M.box(o.w + 1.4, 0.35, o.d + 1.6, '#4a4f5c', 0, 3.6, 0);
    for (const [x, z, c] of [[-3.5, 3.2, '#e8436f'], [-0.5, 3.6, '#3fa7e0'], [2.6, 3.2, '#ffd23f']]) { M.cyl(0.05, 0.05, 2.2, '#ffffff', x, 0.4, z, 6); M.cone(1.2, 0.6, c, x, 2.2, z, 10); M.cyl(0.4, 0.4, 0.7, '#8a6a4a', x, 0.4, z, 8); }
    // surfboards in a rack
    for (let i = 0; i < 4; i++) M.add(new THREE.CapsuleGeometry(0.28, 1.8, 4, 8).toNonIndexed(), ['#ff6f3c', '#3fd2ff', '#ffe14d', '#7a5ec9'][i], -o.w / 2 - 0.8, 1.3, -1.2 + i * 0.7, [0.1, 0, 0], [1, 1, 0.25]);
    M.pop();
    add(frame(o, y, sign('Beach Café', { w: 3.4, h: 0.7, bg: '#e07a3c' }), 0, 3.0, o.d / 2 - 0.35));
    for (const [x, z] of [[-133, 160], [-127, 154]]) { const yy = gy(x, z); M.cyl(0.05, 0.05, 2.6, '#dddddd', x, yy, z, 6); const f = flag('#ffd23f'); f.position.set(x, yy + 2.1, z); f.scale.setScalar(0.6); add(f); flags.push(f); }
    const so = LM.swanCafe, sy = gy(so.x, so.z) - 0.2;
    M.push(so.x, sy, so.z, so.rot);
    M.box(so.w, 2.8, so.d, '#5fa8d8'); for (let i = 0; i < 6; i++) M.box(0.1, 2.6, so.d + 0.05, '#ffffff', -so.w / 2 + 0.5 + i, 0.1, 0);
    M.gable(so.w + 0.6, 1.2, so.d + 0.8, '#ffffff', 0, 2.8, 0);
    M.box(2.2, 1.2, 0.15, '#2b2b33', 0, 1.0, so.d / 2);
    M.pop();
    add(frame(so, sy, sign('Swanpool', { w: 3, h: 0.6, bg: '#2f6f9a' }), 0, 2.4, so.d / 2 + 0.1));
    // the lake: water, reeds and swans
    const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 40), texMat(canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#5fb7d9'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 2; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(8 + i * 13, 10 + i * 12); c.quadraticCurveTo(14 + i * 13, 6 + i * 12, 22 + i * 13, 10 + i * 12); c.stroke(); } }, 4, 3)));
    lake.rotation.x = -Math.PI / 2; lake.scale.set(POND.rx, POND.rz, 1); lake.position.set(POND.x, -0.35, POND.z); add(lake);
    const R = rng(21);
    for (let i = 0; i < 60; i++) { const a = R() * 6.283, k = 1.02 + R() * 0.08; const x = POND.x + Math.cos(a) * POND.rx * k, z = POND.z + Math.sin(a) * POND.rz * k; M.cyl(0.04, 0.06, 1.2 + R() * 0.8, '#6f9a3c', x, gy(x, z) - 0.1, z, 4); }
    for (let i = 0; i < 4; i++) {
      const sw = new Merger();
      sw.sph(0.6, '#ffffff', 0, 0.35, 0, 1, 0.6, 1.5); sw.rod([0, 0.5, 0.6], [0, 1.4, 0.9], 0.12, '#ffffff'); sw.sph(0.22, '#ffffff', 0, 1.45, 1.0); sw.cone(0.09, 0.3, '#f08a2e', 0, 1.35, 1.25, 6);
      const m = sw.mesh(); m.rotation.order = 'YXZ';
      add(m);
      bobbers.push({ m, swan: i, a: i * 1.6, y: -0.45 });
    }
  }

  // ---------- the seafront: granite wall, lamp posts, shelters, beach huts, flower beds ----------
  {
    const F = W.front;
    for (const w of F.walls) {
      const yy = gy(w.x, w.z) - 0.4;
      M.box(0.6, 1.2, w.len, (Math.round(w.x * 3 + w.z * 7) % 3) ? '#a8a091' : '#b5ad9e', w.x, yy, w.z, w.rot);
      M.box(0.75, 0.16, w.len, '#c9c2b4', w.x, yy + 1.2, w.z, w.rot);
    }
    // railings along the top of the wall, with a darker plinth and joints in the granite
    for (const w of F.walls) {
      const yy = gy(w.x, w.z) - 0.4, c = Math.cos(w.rot), sn = Math.sin(w.rot);
      M.box(0.66, 0.3, w.len, '#8d8678', w.x, yy + 0.25, w.z, w.rot);
      M.box(0.62, 1.0, 0.05, '#8d8678', w.x + sn * w.len / 2, yy + 0.2, w.z + c * w.len / 2, w.rot);
      M.box(0.06, 0.75, 0.06, '#e8eef2', w.x, yy + 1.36, w.z);
      M.box(0.05, 0.05, w.len, '#e8eef2', w.x, yy + 2.05, w.z, w.rot);
      M.box(0.04, 0.04, w.len, '#e8eef2', w.x, yy + 1.7, w.z, w.rot);
    }
    // Christmas bulbs strung between the seafront lamp posts
    for (let i = 1; i < F.lamps.length; i++) {
      const a = F.lamps[i - 1], b = F.lamps[i], d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < 8 || d > 26) continue;
      string([a.x, gy(a.x, a.z) + 3.9, a.z], [b.x, gy(b.x, b.z) + 3.9, b.z], Math.round(d / 1.6), 0.45);
    }
    // benches looking out to sea, and a coin telescope or two
    for (const o of F.benches) {
      M.push(o.x, gy(o.x, o.z), o.z, o.rot);
      for (const sx of [-0.75, 0.75]) { M.box(0.08, 0.45, 0.5, '#2b2e33', sx, 0, 0); M.box(0.08, 0.5, 0.06, '#2b2e33', sx, 0.45, -0.24); }
      for (let i = 0; i < 3; i++) M.box(1.8, 0.05, 0.14, '#9a7552', 0, 0.45, -0.17 + i * 0.17);
      for (let i = 0; i < 2; i++) M.box(1.8, 0.12, 0.04, '#9a7552', 0, 0.62 + i * 0.2, -0.27);
      M.box(0.5, 0.1, 0.03, '#d9c27a', 0, 0.76, -0.25);                     // memorial plaque
      M.pop();
    }
    for (const o of F.scopes) {
      M.push(o.x, gy(o.x, o.z), o.z, o.rot);
      M.cyl(0.1, 0.16, 1.1, '#2f6f9a', 0, 0, 0, 8);
      M.box(0.3, 0.3, 0.3, '#2f6f9a', 0, 1.1, 0);
      M.add(U.cyl(10), '#2f6f9a', 0, 1.35, -0.25, [Math.PI / 2 - 0.15, 0, 0], [0.12, 0.7, 0.12]);
      M.add(U.cyl(10), '#1a1d22', 0, 1.25, 0.45, [Math.PI / 2 - 0.15, 0, 0], [0.13, 0.05, 0.13]);
      M.pop();
    }
    for (const l of F.lamps) {
      const yy = gy(l.x, l.z);
      M.cyl(0.08, 0.13, 3.6, '#22252b', l.x, yy, l.z, 6);
      M.add(sq(0.22, 0.14, 0.5), '#fff1b8', l.x, yy + 3.6, l.z);
      M.add(sq(0, 0.28, 0.3), '#22252b', l.x, yy + 4.1, l.z);
    }
    for (const o of F.shelters) {
      const yy = gy(o.x, o.z) - 0.1;
      M.push(o.x, yy, o.z, o.rot);
      M.box(3.2, 0.2, 2.4, '#bdb5a8');
      M.box(3.2, 2.3, 0.15, '#7a5a3e', 0, 0.2, -1.1);                     // back wall, open to the sea
      for (const sx of [-1, 1]) M.box(0.15, 2.3, 2.2, '#7a5a3e', sx * 1.5, 0.2, 0);
      for (const sx of [-1.45, 1.45]) M.box(0.14, 2.3, 0.14, '#6a4c33', sx, 0.2, 1.1);
      M.box(2.8, 0.12, 0.5, '#9a7552', 0, 0.65, -0.75);                     // bench
      M.add(HIP, '#4a4f5c', 0, 2.5, 0, null, [7.6, 1.4, 6.2]);
      M.pop();
    }
    F.huts.forEach((o) => hut(o, HUT_C[o.c]));
    // round flower beds on the lawns of Queen Mary Gardens
    const park = W.MAP.parks.find((p) => p.name === 'Queen Mary Garden');
    if (park) {
      const R = rng(9), beds = [];
      const xs = park.poly.map((p) => p[0]), zs = park.poly.map((p) => p[1]);
      for (let tries = 0; tries < 400 && beds.length < 5; tries++) {
        const x = Math.min(...xs) + R() * (Math.max(...xs) - Math.min(...xs)), z = Math.min(...zs) + R() * (Math.max(...zs) - Math.min(...zs));
        let ok = !beds.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 8);
        for (let a = 0; a < 10 && ok; a++) for (const rr of [0, 1.4, 2.8]) { const k = g.idx(x + Math.cos(a * 0.63) * rr, z + Math.sin(a * 0.63) * rr); if (k < 0 || g.blocked[k] || g.type[k] !== T.PARK) ok = false; }
        if (ok) beds.push([x, z]);
      }
      for (const [x, z] of beds) {
        const yy = gy(x, z);
        M.cyl(2.5, 2.55, 0.3, '#a0634a', x, yy - 0.05, z, 20);
        M.cyl(2.3, 2.3, 0.32, '#5a3e2c', x, yy - 0.05, z, 20);
        for (let i = 0; i < 70; i++) {
          const a = R() * 6.283, rr = Math.sqrt(R()) * 2.15, ring = rr < 0.9 ? '#ffffff' : rr < 1.6 ? '#ff6fa8' : '#e0303e';
          M.sph(0.2, ring, x + Math.cos(a) * rr, yy + 0.35, z + Math.sin(a) * rr, 1, 0.7, 1, 6, 4);
        }
        M.cyl(0.1, 0.16, 1.8, '#8a6a4a', x, yy + 0.2, z, 6);
        for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; M.rod([x, yy + 2, z], [x + Math.cos(a) * 0.9, yy + 2.5 + (i % 2) * 0.4, z + Math.sin(a) * 0.9], 0.06, '#5c9d3f'); }
      }
    }
  }

  // ---------- the Christmas market on the Moor: wooden chalets round the tree ----------
  for (const [i, o] of W.market.entries()) {
    const y = gy(o.x, o.z) - 0.05, WOOD = ['#a0703a', '#8a5a30', '#b07a44'][i % 3];
    lit(o.x, y, o.z, o.rot);
    M.box(o.w + 0.2, 0.2, o.d + 0.2, '#6b4a30', 0, 0, 0);
    // walls stop at the eaves; the ends rise to the ridge under the slope of the roof
    const SL = Math.tan(0.6), ridge = 2.62 + (o.w / 4 + 0.05) * SL, eave = ridge - (o.w / 2) * SL - 0.04;
    M.box(o.w, eave - 0.2, 0.15, WOOD, 0, 0.2, -o.d / 2 + 0.08);               // back
    for (const sz of [-1, 1]) M.gable(0.15, ridge - eave - 0.06, o.w - 0.04, WOOD, 0, eave, sz * (o.d / 2 - 0.08), Math.PI / 2);
    for (const sx of [-1, 1]) M.box(0.15, eave - 0.2, o.d, WOOD, sx * (o.w / 2 - 0.08), 0.2, 0);
    for (let k = 0; k < 4; k++) M.box(o.w + 0.02, 0.04, 0.17, '#' + new THREE.Color(WOOD).multiplyScalar(0.8).getHexString(), 0, 0.5 + k * 0.38, -o.d / 2 + 0.08);   // plank lines
    M.box(o.w - 0.2, 1.0, 0.5, WOOD, 0, 0.2, o.d / 2 - 0.3);                   // counter
    M.box(o.w - 0.1, 0.08, 0.7, '#d9c09a', 0, 1.2, o.d / 2 - 0.25);
    M.box(o.w - 0.3, 0.3, 0.06, '#e8436f', 0, eave - 0.24, o.d / 2 - 0.02);            // valance over the hatch
    // roof, with snow on it
    for (const sx of [-1, 1]) {
      M.add(U.box(), '#5a3e2c', sx * (o.w / 4 + 0.05), 2.6, 0.1, [0, 0, -sx * 0.6], [o.w / 2 + 0.6, 0.12, o.d + 0.9]);
      M.add(U.box(), '#ffffff', sx * (o.w / 4 + 0.05), 2.68, 0.1, [0, 0, -sx * 0.6], [o.w / 2 + 0.5, 0.1, o.d + 0.8]);
    }
    M.box(0.25, 0.25, o.d + 0.9, '#5a3e2c', 0, 3.25, 0.1);
    // goods on the counter
    for (let k = 0; k < 6; k++) {
      const gx = -o.w / 2 + 0.5 + k * (o.w - 1) / 5, c = ['#c0392b', '#ffd23f', '#16a37f', '#2f7fd6', '#ff8fd0', '#f4f1e8'][(k + i) % 6];
      if (o.name === 'Wreaths') M.add(U.torus(0.3), '#2e6b3a', gx, 1.55, o.d / 2 - 0.25, null, [0.18, 0.18, 0.18]);
      else if (o.name === 'Mulled Apple' || o.name === 'Hot Chocolate') M.cyl(0.07, 0.06, 0.16, k % 2 ? '#ffffff' : '#c0392b', gx, 1.28, o.d / 2 - 0.25, 8);
      else if (o.name === 'Pasties') M.sph(0.14, '#d9a35e', gx, 1.32, o.d / 2 - 0.25, 1.4, 0.6, 0.8, 8, 5);
      else M.box(0.25, 0.2 + (k % 2) * 0.1, 0.22, c, gx, 1.28, o.d / 2 - 0.25);
    }
    // lights along the front of the roof, and a lantern
    for (const sx of [-1, 1]) string([sx * (o.w / 2 + 0.2), eave - 0.06, o.d / 2 + 0.62], [0, ridge + 0.1, o.d / 2 + 0.62], 5, 0);
    M.box(0.2, 0.3, 0.2, '#1e1e24', o.w / 2 - 0.2, eave - 0.45, o.d / 2 + 0.1); M.box(0.15, 0.2, 0.15, '#fff1b8', o.w / 2 - 0.2, eave - 0.4, o.d / 2 + 0.12);
    unlit();
    add(frame(o, y, sign(o.name, { w: 2.4, h: 0.45, bg: '#7a2e2e', font: 54 }), 0, 2.62, o.d / 2 + 0.7));
  }

  // ---------- parks and gardens: paths, benches, lamps, hydrangeas, ferns, beds, ponds ----------
  {
    const P = W.parks, R = rng(57);
    // gravel loop paths with a darker edge
    for (const l of P.loops) {
      const L = pathLength(l.pts);
      for (let s = 0; s < L; s += 1.1) {
        const a = along(l.pts, s);
        if (g.typeAt(a.x, a.z) !== T.PARK) continue;
        const ry = Math.atan2(a.dx, a.dz), y = gy(a.x, a.z);
        M.box(1.9, 0.08, 1.3, '#cdbb92', a.x, y - 0.04, a.z, ry);
        M.box(1.6, 0.09, 1.3, '#e3d4ae', a.x, y - 0.03, a.z, ry);
      }
    }
    for (const o of P.benches) {
      M.push(o.x, gy(o.x, o.z), o.z, o.rot);
      for (const sx of [-0.75, 0.75]) { M.box(0.08, 0.45, 0.5, '#1f3d2b', sx, 0, 0); M.box(0.08, 0.5, 0.06, '#1f3d2b', sx, 0.45, -0.24); }
      for (let i = 0; i < 3; i++) M.box(1.8, 0.05, 0.14, '#9a7552', 0, 0.45, -0.17 + i * 0.17);
      for (let i = 0; i < 2; i++) M.box(1.8, 0.12, 0.04, '#9a7552', 0, 0.62 + i * 0.2, -0.27);
      if (o.robin) {
        // a robin perched on the back of the bench
        const rx = 0.5;
        M.sph(0.09, '#7a5a3a', rx, 1.02, -0.27, 1, 1, 1.2, 8, 6);
        M.sph(0.065, '#e5532e', rx, 1.0, -0.2, 1, 1, 0.7, 8, 6);
        M.sph(0.06, '#7a5a3a', rx, 1.12, -0.22, 1, 1, 1, 8, 6);
        M.cone(0.015, 0.05, '#2a2a2a', rx, 1.12, -0.16, 4);
        M.box(0.05, 0.02, 0.1, '#5a4030', rx, 1.02, -0.38);
      }
      M.pop();
    }
    for (const o of P.lamps) {
      const y = gy(o.x, o.z);
      M.cyl(0.16, 0.2, 0.4, '#1f3d2b', o.x, y, o.z, 8);
      M.cyl(0.06, 0.08, 2.9, '#1f3d2b', o.x, y + 0.4, o.z, 6);
      M.add(sq(0.2, 0.12, 0.45), '#fff1b8', o.x, y + 3.3, o.z);
      M.add(sq(0, 0.26, 0.28), '#1f3d2b', o.x, y + 3.75, o.z);
      // a red Christmas bow
      for (const sx of [-1, 1]) M.sph(0.1, '#d6283c', o.x + sx * 0.1, y + 2.6, o.z + 0.08, 1.2, 0.7, 0.5, 6, 4);
      M.box(0.04, 0.3, 0.02, '#d6283c', o.x, y + 2.3, o.z + 0.09);
    }
    // hydrangea bushes: blue, pink and white heads on a round green bush
    const HYD = [['#6f8fe0', '#8fa8f0'], ['#e88fc0', '#f2b0d4'], ['#f4f1ea', '#dfe8f2']];
    for (const o of P.bushes) {
      const y = gy(o.x, o.z), s2 = o.s;
      for (const [dx, dz, r] of [[0, 0, 0.75], [0.45, 0.2, 0.55], [-0.4, 0.25, 0.55], [0.1, -0.4, 0.55]]) M.sph(r * s2, '#4f8a3c', o.x + dx * s2, y + 0.5 * s2, o.z + dz * s2, 1, 0.85, 1, 8, 6);
      for (let i = 0; i < 9; i++) {
        const a = R() * 6.283, el = 0.3 + R() * 0.9;
        M.sph(0.2 * s2, HYD[o.c][i % 2], o.x + Math.cos(a) * Math.cos(el) * 0.7 * s2, y + (0.5 + Math.sin(el) * 0.6) * s2, o.z + Math.sin(a) * Math.cos(el) * 0.7 * s2, 1, 1, 1, 6, 4);
      }
    }
    // tree ferns: a shaggy trunk and a crown of arching fronds
    for (const o of P.ferns) {
      const y = gy(o.x, o.z), h = 1.6 * o.s;
      M.cyl(0.2, 0.26, h, '#5a4030', o.x, y, o.z, 7);
      for (let i = 0; i < 9; i++) {
        const a = o.rot + i / 9 * 6.283, c = Math.cos(a), sn = Math.sin(a);
        const top = [o.x, y + h, o.z], mid = [o.x + c * 0.9 * o.s, y + h + 0.45 * o.s, o.z + sn * 0.9 * o.s], tip = [o.x + c * 1.7 * o.s, y + h - 0.1, o.z + sn * 1.7 * o.s];
        M.rod(top, mid, 0.13 * o.s, '#4f9a3a'); M.rod(mid, tip, 0.1 * o.s, '#5fae46');
      }
    }
    // winter beds of cyclamen and pansies inside a low box hedge
    for (const o of P.beds) {
      M.push(o.x, gy(o.x, o.z), o.z, o.rot);
      M.box(4, 0.3, 2.4, '#3f7a35', 0, -0.05, 0);
      M.box(3.6, 0.32, 2.0, '#5a3e2c', 0, -0.05, 0);
      for (let i = 0; i < 40; i++) {
        const x = (R() - 0.5) * 3.4, z = (R() - 0.5) * 1.8, c = ['#d6283c', '#ffffff', '#e86fb0', '#8a5ad6', '#ffd23f'][(i + Math.floor(Math.abs(x) * 2)) % 5];
        M.sph(0.08, '#4f8a3c', x, 0.3, z, 1.6, 0.6, 1.6, 6, 3);
        M.sph(0.1, c, x, 0.38, z, 1, 0.6, 1, 6, 4);
      }
      M.pop();
    }
    // duck ponds: water, a stone edge, lily pads, reeds and ducks bobbing about
    for (const o of P.ponds) {
      const y = gy(o.x, o.z);
      M.cyl(o.r + 0.35, o.r + 0.4, 0.2, '#a8a091', o.x, y - 0.08, o.z, 24);
      M.cyl(o.r, o.r, 0.16, '#5fb7d9', o.x, y - 0.02, o.z, 24);
      for (let i = 0; i < 6; i++) { const a = R() * 6.283, r = R() * o.r * 0.8; M.cyl(0.3, 0.3, 0.02, '#4f9a3a', o.x + Math.cos(a) * r, y + 0.15, o.z + Math.sin(a) * r, 8); }
      for (let i = 0; i < 14; i++) { const a = R() * 1.5 + 4, x = o.x + Math.cos(a) * (o.r - 0.3), z = o.z + Math.sin(a) * (o.r - 0.3); M.cyl(0.03, 0.04, 0.9 + R() * 0.5, '#6f9a3c', x, y, z, 4); }
      for (let i = 0; i < 3; i++) {
        const d = new Merger();
        d.sph(0.22, i ? '#8a6a4a' : '#f4f1ea', 0, 0.1, 0, 1, 0.65, 1.4, 8, 6);
        d.sph(0.12, i === 1 ? '#2f7a4a' : i ? '#8a6a4a' : '#f4f1ea', 0, 0.3, 0.22, 1, 1, 1, 8, 6);
        d.add(U.cone(6), '#f0a030', 0, 0.28, 0.4, [Math.PI / 2, 0, 0], [0.05, 0.12, 0.05]);
        const m = d.mesh(); const a = i * 2.1;
        m.position.set(o.x + Math.cos(a) * o.r * 0.45, y + 0.12, o.z + Math.sin(a) * o.r * 0.45); m.rotation.y = a + 1.6;
        add(m); bobbers.push({ m, a: i * 2, y: y + 0.12, k: 0.15 });
      }
    }
    // name boards
    for (const o of P.signs) {
      const y = gy(o.x, o.z);
      M.push(o.x, y, o.z, o.rot);
      for (const sx of [-0.85, 0.85]) M.box(0.1, 1.7, 0.1, '#1f3d2b', sx, 0, 0);
      M.box(1.9, 0.08, 0.14, '#1f3d2b', 0, 1.7, 0);
      M.pop();
      add(frame(o, y, sign(o.name, { w: 1.7, h: 0.5, bg: '#1f3d2b', font: 52 }), 0, 1.35, 0.06));
      add(frame(o, y, sign(o.name, { w: 1.7, h: 0.5, bg: '#1f3d2b', font: 52 }), 0, 1.35, -0.06, Math.PI));
    }
    // fallen leaves under the broadleaf trees in the parks
    for (const tr of W.trees) {
      if (tr.kind !== 'round' || g.typeAt(tr.x, tr.z) !== T.PARK) continue;
      for (let i = 0; i < 10; i++) {
        const a = R() * 6.283, r = 0.6 + R() * 2.2, x = tr.x + Math.cos(a) * r, z = tr.z + Math.sin(a) * r;
        M.add(U.sph(5, 3), ['#d9822b', '#c4552a', '#e8b23a', '#a0602a'][i % 4], x, gy(x, z) + 0.01, z, [0, R() * 3, 0], [0.16, 0.01, 0.1]);
      }
    }
  }

  // ---------- the beaches: surf, rock pools, tideline, sandcastles, windbreaks ----------
  const foams = [];
  {
    const R = rng(88), foam = [new Merger(160), new Merger(160)];
    const dS = (x, z) => { const k = g.idx(x, z); return k < 0 ? 0 : g.dSea[k]; };
    const isB = (x, z) => g.typeAt(x, z) === T.BEACH;
    // direction up the beach, away from the sea
    const upAt = (x, z) => { const gx = dS(x + 1, z) - dS(x - 1, z), gz = dS(x, z + 1) - dS(x, z - 1), l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l]; };
    for (const b of W.MAP.beaches) {
      const xs = b.poly.map((p) => p[0]), zs = b.poly.map((p) => p[1]);
      const cells = [];
      for (let x = Math.min(...xs); x < Math.max(...xs); x += 1) for (let z = Math.min(...zs); z < Math.max(...zs); z += 1) if (isB(x, z)) cells.push([x, z, dS(x, z)]);
      if (!cells.length) continue;
      const pick = (lo, hi, n, gap, used = []) => {
        const out = [];
        for (let t = 0; t < n * 60 && out.length < n; t++) {
          const c = cells[Math.floor(R() * cells.length)];
          if (c[2] < lo || c[2] > hi || g.blocked[g.idx(c[0], c[1])]) continue;
          if ([...out, ...used].some((o) => Math.hypot(o[0] - c[0], o[1] - c[1]) < gap)) continue;
          out.push(c);
        }
        return out;
      };
      // surf: two rows of foam along the water's edge that lap in turn
      for (const [x0, z0, d] of cells) {
        if (d < 1.1 || d > 2.1) continue;
        const x = x0 + (R() - 0.5) * 0.6, z = z0 + (R() - 0.5) * 0.6, [ux, uz] = upAt(x, z), ry = Math.atan2(ux, uz);
        for (const [i, o] of [[0, -1.6], [1, -0.5]]) foam[i].add(U.sph(10, 3), '#ffffff', x + ux * o, WATER_Y + 0.03 + i * 0.01, z + uz * o, [0, ry, 0], [1.3 + R() * 0.6, 0.02, 0.35 + R() * 0.2]);
      }
      // the tideline: wet seaweed and the odd bit of driftwood
      for (const [x, z, d] of cells) {
        if (d < 4.2 || d > 5.6 || R() < 0.6) continue;
        const y = gy(x, z), [ux, uz] = upAt(x, z), ry = Math.atan2(ux, uz) + Math.PI / 2 + (R() - 0.5);
        if (R() < 0.12) M.add(U.cyl(6), '#a08664', x, y + 0.06, z, [Math.PI / 2, ry, 0], [0.07, 1.2 + R(), 0.07]);
        else for (let k = 0; k < 3; k++) M.add(U.sph(6, 3), R() < 0.5 ? '#3d5a2a' : '#5a4a2a', x + (R() - 0.5) * 0.8, y + 0.01, z + (R() - 0.5) * 0.8, [0, ry, 0], [0.35, 0.04, 0.1]);
      }
      // shells and pebbles
      for (let i = 0; i < 90; i++) {
        const c = cells[Math.floor(R() * cells.length)];
        if (c[2] < 3) continue;
        const x = c[0] + R() - 0.5, z = c[1] + R() - 0.5;
        M.sph(0.06 + R() * 0.06, ['#ffffff', '#f6c9c0', '#9a958c', '#c9b8a0', '#6f7a80'][Math.floor(R() * 5)], x, gy(x, z) + 0.02, z, 1, 0.5, 1.2, 5, 3);
      }
      // rock pools where the beach meets the cliff or the land at its ends
      const rockCells = cells.filter(([x, z, d]) => d < 9 && d > 2 && [[3, 0], [-3, 0], [0, 3], [0, -3]].some(([dx, dz]) => { const t = g.typeAt(x + dx, z + dz); return t === T.LAND || t === T.PARK; }));
      const pools = [];
      for (let t = 0; t < 200 && pools.length < 3 && rockCells.length; t++) {
        const c = rockCells[Math.floor(R() * rockCells.length)];
        if (!pools.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < 14)) pools.push(c);
      }
      for (const [px, pz] of pools) {
        const y = gy(px, pz);
        M.cyl(1.1, 1.2, 0.08, '#5fb7d9', px, y + 0.02, pz, 14);
        for (let k = 0; k < 9; k++) {
          const a = k / 9 * 6.283 + R() * 0.4, rr = 1.3 + R() * 0.5, x = px + Math.cos(a) * rr, z = pz + Math.sin(a) * rr, s2 = 0.35 + R() * 0.45;
          M.add(U.sph(7, 5), R() < 0.5 ? '#8f8a80' : '#7a756c', x, gy(x, z) + s2 * 0.2, z, [R(), R() * 3, 0], [s2 * 1.3, s2 * 0.8, s2]);
          if (R() < 0.5) M.add(U.sph(6, 3), '#3d5a2a', x, gy(x, z) + s2 * 0.75, z, null, [s2 * 0.6, s2 * 0.15, s2 * 0.5]);
        }
        // a starfish and a crab
        const sx = px + 0.3, sz = pz - 0.2;
        for (let k = 0; k < 5; k++) { const a = k / 5 * 6.283; M.rod([sx, y + 0.1, sz], [sx + Math.cos(a) * 0.22, y + 0.1, sz + Math.sin(a) * 0.22], 0.05, '#ff7a3c'); }
        const cx = px - 1.9, cz = pz + 0.6, cy = gy(cx, cz);
        M.sph(0.16, '#e0503c', cx, cy + 0.1, cz, 1.3, 0.5, 1, 8, 5);
        for (const s3 of [-1, 1]) { M.sph(0.06, '#e0503c', cx + s3 * 0.25, cy + 0.12, cz + 0.15, 1, 0.7, 1, 6, 4); M.sph(0.03, '#1a1a1a', cx + s3 * 0.06, cy + 0.2, cz + 0.12, 1, 1, 1, 5, 3); }
      }
      // sandcastles with flags, and a bucket and spade
      for (const [x, z] of pick(6, 14, 3, 8)) {
        const y = gy(x, z) - 0.05;
        M.cyl(0.55, 0.65, 0.45, '#e2c98a', x, y, z, 10);
        for (let k = 0; k < 4; k++) { const a = k / 4 * 6.283 + 0.785; M.cyl(0.18, 0.22, 0.75, '#e2c98a', x + Math.cos(a) * 0.5, y, z + Math.sin(a) * 0.5, 8); }
        M.cyl(0.22, 0.28, 0.85, '#e2c98a', x, y + 0.4, z, 8);
        M.cyl(0.015, 0.015, 0.5, '#ffffff', x, y + 1.2, z, 4);
        M.box(0.02, 0.16, 0.24, ['#e8436f', '#3fa7e0', '#ffd23f'][Math.floor(R() * 3)], x, y + 1.52, z + 0.12);
        M.add(U.cyl(10, 1.3), '#e8436f', x + 1.0, y + 0.05, z + 0.3, null, [0.18, 0.3, 0.18]);
        M.box(0.04, 0.04, 0.6, '#3fa7e0', x + 0.9, y + 0.12, z - 0.5, 0.6);
        M.box(0.16, 0.02, 0.2, '#3fa7e0', x + 1.06, y + 0.1, z - 0.73, 0.6);
      }
      // striped windbreaks
      for (const [x, z] of pick(7, 16, b.name === 'Castle Beach' ? 0 : 2, 12)) {
        const y = gy(x, z), [ux, uz] = upAt(x, z), ry = Math.atan2(ux, uz);
        M.push(x, y, z, ry);
        for (let k = 0; k < 5; k++) {
          const px = -2 + k, pz = -Math.abs(k - 2) * 0.35;
          M.cyl(0.03, 0.03, 1.2, '#8a6a4a', px, 0, pz, 5);
          if (k < 4) M.box(1, 0.9, 0.03, k % 2 ? '#ffffff' : ['#e8436f', '#3fa7e0'][b.name.length % 2], px + 0.5, 0.15, pz + (k < 2 ? -0.17 : 0.17), k < 2 ? -0.34 : 0.34);
        }
        M.box(1.5, 0.04, 0.8, '#3fa7e0', 0.2, 0.01, 0.9, 0.2);                      // towel
        M.pop();
      }
      // footprints and cat paw prints running down to the sea
      {
        const st = pick(12, 30, 1, 0)[0];
        if (st) {
          let [x, z] = st;
          for (let k = 0; k < 40; k++) {
            const [ux, uz] = upAt(x, z), y = gy(x, z);
            if (dS(x, z) < 2.5) break;
            const sd = k % 2 ? 1 : -1, ry = Math.atan2(-ux, -uz);
            M.add(U.sph(6, 3), '#d6bd85', x - uz * 0.15 * sd, y + 0.005, z + ux * 0.15 * sd, [0, ry, 0], [0.09, 0.01, 0.15]);
            if (k % 2) for (const o of [0.4, 0.55]) M.add(U.sph(5, 3), '#d6bd85', x - uz * (0.7 + (o - 0.4)), y + 0.005, z + ux * (0.7 + (o - 0.4)), null, [0.05, 0.01, 0.05]);
            x -= ux * 0.6; z -= uz * 0.6;
          }
        }
      }
      // a Christmas tree made of sand, decorated with shells, on the big beaches
      if (b.name !== 'Castle Beach') {
        const c = pick(9, 18, 1, 0)[0];
        if (c) {
          const [x, z] = c, y = gy(x, z) - 0.05;
          for (let k = 0; k < 3; k++) M.cone(0.9 - k * 0.25, 0.7, '#e2c98a', x, y + k * 0.45, z, 10);
          for (let k = 0; k < 10; k++) { const a = k * 2.4, h = R() * 1.2, r = 0.85 - h * 0.55; M.sph(0.06, ['#ffffff', '#f6c9c0', '#3fa7e0'][k % 3], x + Math.cos(a) * r, y + h + 0.1, z + Math.sin(a) * r, 1, 1, 1, 5, 3); }
          M.sph(0.14, '#ffd23f', x, y + 1.95, z, 1, 1, 0.4, 6, 4);
        }
      }
    }
    for (const [i, f] of foam.entries()) {
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false });
      const grp = f.mesh(mat, false);
      grp.traverse((o) => { o.receiveShadow = false; o.renderOrder = 2; });
      add(grp); foams.push({ m: { material: mat }, i });
    }
  }

  // ---------- Falmouth Docks: fence, cranes, sheds and ships ----------
  {
    for (let i = 0; i < DOCKS.length; i++) {
      const a = DOCKS[i], b = DOCKS[(i + 1) % DOCKS.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let s = 0; s < L; s += 2.5) {
        const x = a[0] + (b[0] - a[0]) * s / L, z = a[1] + (b[1] - a[1]) * s / L;
        const t = g.typeAt(x, z);
        if (t === T.SEA || t === T.ROAD) continue;
        const yy = gy(x, z);
        M.cyl(0.06, 0.06, 2.2, '#5a6b5a', x, yy, z, 5);
        M.box(0.04, 1.8, 2.5, '#7d9a7d', x, yy + 0.3, z, Math.atan2(b[0] - a[0], b[1] - a[1]) + Math.PI / 2 - Math.PI / 2);
      }
    }
    const inside = (x, z) => inPoly(x, z, DOCKS);
    const R = rng(77);
    const landSpots = [], seaSpots = [];
    for (let x = 18; x < 236; x += 9) for (let z = -255; z < -18; z += 9) {
      if (!inside(x, z)) continue;
      const k = g.idx(x, z);
      if (k < 0) continue;
      if (g.type[k] !== T.SEA && g.dSea[k] > 8) landSpots.push([x, z]);
      if (g.type[k] === T.SEA && g.dLand[k] > 9 && g.dLand[k] < 30) seaSpots.push([x, z]);
    }
    const dS = (x, z) => { const k = g.idx(x, z); return k < 0 ? 0 : g.dSea[k]; };
    const toSea = (x, z) => Math.atan2(-(dS(x + 2, z) - dS(x - 2, z)), -(dS(x, z + 2) - dS(x, z - 2)));
    // quay edges: a yellow safety line, bollards, and tyre fenders hanging over the side
    for (let x = 14; x < 237; x += 2) for (let z = -259; z < -17; z += 2) {
      if (!inside(x, z) || g.typeAt(x, z) === T.SEA || dS(x, z) > 2.2) continue;
      const ry = toSea(x, z), ux = Math.sin(ry), uz = Math.cos(ry), y = gy(x, z);
      M.box(0.3, 0.04, 2.1, '#f2c230', x - ux * 0.8, y, z - uz * 0.8, ry + Math.PI / 2);
      const hsh = (Math.round(x) * 7 + Math.round(z) * 13) % 9;
      if (hsh === 0) { M.cyl(0.22, 0.28, 0.55, '#1a1a1e', x - ux * 1.4, y, z - uz * 1.4, 8); M.cyl(0.3, 0.3, 0.1, '#1a1a1e', x - ux * 1.4, y + 0.55, z - uz * 1.4, 8); }
      if (hsh === 4) M.add(U.torus(0.35), '#1a1a1e', x, y - 0.5, z, [0, ry + Math.PI / 2, 0], [0.45, 0.45, 0.45]);
    }
    // sheds (ribbed cladding, roller doors, a number) and tidy stacks of containers
    const CC = ['#c0392b', '#2f7fd6', '#16a37f', '#f0a21c', '#7a5ec9', '#e8e2d4'];
    let shedNo = 1;
    for (let i = 0; i < landSpots.length; i += 4) {
      const [x, z] = landSpots[i], y = gy(x, z) - 0.2;
      if (i % 8 === 0) {
        M.box(14, 7, 9, '#c9d2d8', x, y, z);
        for (let k = -6.5; k <= 6.5; k += 1) for (const sz of [-1, 1]) M.box(0.12, 7, 0.1, '#aeb9c2', x + k, y, z + sz * 4.52);
        M.add(new THREE.CylinderGeometry(4.6, 4.6, 14, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).toNonIndexed(), '#8fa3b5', x, y + 7, z, [0, Math.PI / 2, 0], [1, 0.45, 1]);
        for (const sx of [-1, 1]) {
          M.box(0.1, 5, 4.5, '#6f7d88', x + sx * 7.02, y, z);
          for (let h = 0.4; h < 5; h += 0.5) M.box(0.12, 0.05, 4.5, '#5d6a74', x + sx * 7.05, y + h, z);
          M.box(0.1, 0.6, 2.6, '#f2c230', x + sx * 7.04, y + 5.6, z);
        }
        add(frame({ x, z, rot: Math.PI / 2 }, y, sign(String(shedNo++), { w: 1.2, h: 1.2, bg: '#24496b', font: 90 }), 0, 6.2, 7.1));
      } else {
        for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
          const tiers = 1 + ((i + r * 3 + c * 5) % 3);
          for (let t = 0; t < tiers; t++) {
            const col = CC[(i + r * 2 + c * 3 + t) % CC.length], cx = x - 3.3 + c * 2.2, cz = z - 3.2 + r * 6.4;
            M.box(2.1, 2.4, 6, col, cx, y + t * 2.45, cz);
            const dark = '#' + new THREE.Color(col).multiplyScalar(0.78).getHexString();
            for (const k of [-2, 0, 2]) M.box(2.14, 2.1, 0.08, dark, cx, y + t * 2.45 + 0.15, cz + k);
            M.box(2.0, 2.1, 0.08, dark, cx, y + t * 2.45 + 0.15, cz + 3.0);
          }
        }
      }
    }
    // cranes along the waterside, jibs out over the water, strung with Christmas lights
    const crane = (x, z, a, c) => {
      const y = gy(x, z);
      lit(x, y, z, a);
      for (const [px, pz] of [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]]) M.box(0.45, 9, 0.45, c, px, 0, pz);
      for (const hh of [3, 6, 9]) { M.box(4.9, 0.3, 0.3, c, 0, hh, -2.2); M.box(4.9, 0.3, 0.3, c, 0, hh, 2.2); M.box(0.3, 0.3, 4.9, c, -2.2, hh, 0); M.box(0.3, 0.3, 4.9, c, 2.2, hh, 0); }
      for (const [px, pz] of [[-2.2, -2.2], [2.2, 2.2]]) M.box(0.6, 0.5, 1.4, '#3a3d44', px, 0, pz);   // bogies on the rail
      M.box(3.4, 1, 3.4, '#5d6670', 0, 9.2, 0);
      M.box(2.6, 2.6, 3, '#e9e4da', 0, 10.2, -1.6);                      // cab
      M.box(2.2, 0.9, 0.05, '#26323d', 0, 11.4, -0.08);
      M.box(2.8, 1.6, 1.8, '#5d6670', 0, 10.2, -3.8);                    // counterweight
      M.box(1.2, 4, 1.2, c, 0, 10.2, 1);                                 // A-frame post
      const L = 26, ang = 0.85, top = [0, 11 + Math.sin(ang) * L, 1 + Math.cos(ang) * L];
      for (const sx of [-0.6, 0.6]) M.rod([sx, 11, 1], [sx * 0.3, top[1], top[2]], 0.16, c);
      for (let i = 0; i < 12; i++) {
        const t0 = i / 12, t1 = (i + 1) / 12, sx = i % 2 ? 0.6 : -0.6;
        M.rod([sx * (1 - 0.7 * t0), 11 + Math.sin(ang) * L * t0, 1 + Math.cos(ang) * L * t0], [-sx * (1 - 0.7 * t1), 11 + Math.sin(ang) * L * t1, 1 + Math.cos(ang) * L * t1], 0.07, c);
      }
      for (let i = 0; i <= 16; i++) { const t = i / 16; bulb(0, 11.3 + Math.sin(ang) * L * t, 1 + Math.cos(ang) * L * t, 0.16); }
      M.rod([0, 14.2, 1], top, 0.04, '#333');
      M.rod(top, [0, top[1] - 12, top[2]], 0.04, '#333');
      M.box(0.8, 0.8, 0.8, '#d6a21e', 0, top[1] - 12.8, top[2]);          // hook block
      bulb(0, top[1] + 0.3, top[2], 0.3);                                  // a star on the tip
      unlit();
    };
    const waterside = landSpots.filter(([x, z]) => g.dSea[g.idx(x, z)] < 16);
    for (let i = 0; i < waterside.length && i < 40; i += 6) {
      const [x, z] = waterside[i];
      crane(x, z, toSea(x, z) + (R() - 0.5) * 0.5, i % 12 ? '#a7aeb5' : '#c0392b');
    }
    // floodlight masts
    for (let i = 2; i < landSpots.length; i += 7) {
      const [x, z] = landSpots[i], y = gy(x, z), fx = x + 5, fz = z + 5;
      if (g.typeAt(fx, fz) === T.SEA) continue;
      M.cyl(0.18, 0.25, 14, '#8a9096', fx, y, fz, 6);
      M.box(2.4, 0.6, 0.6, '#5d6670', fx, y + 14, fz);
      for (const sx of [-0.8, 0, 0.8]) M.box(0.6, 0.4, 0.1, '#fff6c8', fx + sx, y + 14.05, fz + 0.31);
    }
    // ships alongside the quays, lying along the quay edge, and tugs nearby
    const berths = [];
    const fits = (x, z, ry, L, W) => {
      const c = Math.cos(ry), sn = Math.sin(ry);
      for (let t = -L / 2; t <= L / 2; t += 3) for (const w of [-W / 2, 0, W / 2]) {
        const px = x + sn * t + c * w, pz = z + c * t - sn * w, k = g.idx(px, pz);
        if (k < 0 || g.type[k] !== T.SEA || g.dLand[k] < 1.2) return false;
      }
      return !berths.some((b) => Math.hypot(b.x - x, b.z - z) < (b.L + L) / 2 + 3);
    };
    const quaySea = [];
    for (let x = 14; x < 237; x += 3) for (let z = -259; z < -17; z += 3) { const k = g.idx(x, z); if (k >= 0 && inside(x, z) && g.type[k] === T.SEA && g.dLand[k] > 5 && g.dLand[k] < 7) quaySea.push([x, z]); }
    for (let n = 0, t = 0; t < 400 && n < 6; t++) {
      const [x, z] = quaySea[Math.floor(R() * quaySea.length)];
      const k = g.idx(x, z), gx = g.dLand[g.idx(x + 2, z)] - g.dLand[g.idx(x - 2, z)], gz = g.dLand[g.idx(x, z + 2)] - g.dLand[g.idx(x, z - 2)];
      const ry = Math.atan2(gx, gz) + Math.PI / 2 + (R() < 0.5 ? Math.PI : 0), seed = R(), L = 40 + seed * 14;
      if (!fits(x, z, ry, L, 8)) continue;
      berths.push({ x, z, ry, L });
      const m = makeBoat('cargo', ['#2b3a55', '#8a2f2f', '#1f5d4a', '#3a3a46', '#1f3f66'][n % 5], seed).mesh();
      m.position.set(x, WATER_Y, z); m.rotation.y = ry; add(m);
      bobbers.push({ m, a: R() * 6, y: WATER_Y, k: 0.08 });
      n++;
    }
    for (let n = 0, t = 0; t < 300 && n < 4; t++) {
      const [x, z] = seaSpots[Math.floor(R() * seaSpots.length)], ry = R() * 6.28;
      if (!fits(x, z, ry, 13, 5)) continue;
      berths.push({ x, z, ry, L: 13 });
      const m = makeBoat('tug', n % 2 ? '#1a1a1e' : '#d64545').mesh();
      m.position.set(x, WATER_Y, z); m.rotation.y = ry; add(m);
      bobbers.push({ m, a: R() * 6, y: WATER_Y, k: 0.3 });
      n++;
    }
  }

  // ---------- boats in the harbour and the bay ----------
  // Moored boats swing slowly on their buoys; a few yachts sail round the bay; the
  // St Mawes ferry runs out from the pier and back.
  const sailors = [];
  {
    const R = rng(44);
    const boats = [];
    // keep clear of the pontoons and their berths
    const pont = [];
    for (const p of W.MAP.piers) if (!p.closed) { const L = pathLength(p.pts); for (let d = 0; d <= L; d += 3) { const q = along(p.pts, d); pont.push([q.x, q.z]); } }
    const tryBoat = (x0, x1, z0, z1, n, minLand) => {
      for (let tries = 0; tries < n * 30 && n > 0; tries++) {
        const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0), k = g.idx(x, z);
        if (k < 0 || g.type[k] !== T.SEA || g.dLand[k] < minLand || inPoly(x, z, DOCKS)) continue;
        if (boats.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 11)) continue;
        if (pont.some(([px, pz]) => Math.hypot(px - x, pz - z) < 16)) continue;
        boats.push([x, z]); n--;
      }
    };
    tryBoat(-240, 10, -250, -60, 30, 6);
    tryBoat(-300, 300, 120, 320, 8, 14);
    const KINDS = ['yacht', 'yacht', 'fishing', 'launch', 'yacht', 'working', 'dinghy', 'launch', 'yacht', 'fishing'];
    const HULLS = ['#ffffff', '#1f3f66', '#f4f1e8', '#2f7fd6', '#d64545', '#16a37f', '#f2c230', '#ffffff'];
    boats.forEach(([x, z], i) => {
      const kind = KINDS[i % KINDS.length], m = makeBoat(kind, kind === 'fishing' ? ['#2f5d8a', '#c0392b', '#1f5d4a'][i % 3] : HULLS[i % HULLS.length], R()).mesh();
      m.position.set(x, WATER_Y, z); m.rotation.order = 'YXZ'; m.rotation.y = R() * 6.28; add(m);
      bobbers.push({ m, a: R() * 6, y: WATER_Y, k: kind === 'dinghy' ? 1.4 : 1, swing: m.rotation.y });
      // its mooring buoy, just ahead of the bow
      if (kind !== 'dinghy') M.sph(0.4, i % 2 ? '#ff7a2e' : '#f4f1e8', x + Math.sin(m.rotation.y) * 7, WATER_Y + 0.05, z + Math.cos(m.rotation.y) * 7, 1, 0.8, 1, 8, 6);
    });
    // yachts under sail, going round the bay on long loops, heeled over a little
    for (const [cx, cz, rx, rz, sp, c] of [[60, 230, 120, 45, 0.035, '#ffffff'], [-120, 260, 90, 35, -0.03, '#1f3f66'], [180, 300, 100, 30, 0.028, '#d64545']]) {
      const m = makeBoat('sailing', c, 0.6).mesh(); m.rotation.order = 'YXZ'; add(m);
      const w = wake(9, 3.5); add(w);
      sailors.push({ m, w, cx, cz, rx, rz, sp, a: R() * 6.28, heel: 0.18 });
    }
    // the St Mawes ferry: out from the end of the pier, round in the harbour and back
    const ferry = makeBoat('ferry').mesh(); ferry.rotation.order = 'YXZ'; add(ferry);
    const fw = wake(14, 6); add(fw);
    sailors.push({ m: ferry, w: fw, route: [[-158, -199], [-120, -215], [-60, -205], [-30, -170], [-75, -150], [-130, -175]], sp: 4, d: 0, heel: 0 });
    // a Falmouth working boat out racing
    const wb = makeBoat('working').mesh(); wb.rotation.order = 'YXZ'; add(wb);
    const ww = wake(8, 3); add(ww);
    sailors.push({ m: wb, w: ww, cx: -40, cz: 180, rx: 70, rz: 30, sp: 0.045, a: 2, heel: 0.22 });
  }

  // ---------- Prince of Wales Pier: white railings, black lamp posts, ferry kiosks ----------
  {
    const pier = PATHS.find((p) => p.name === 'pier'), L = pathLength(pier.pts);
    const deckY = (x, z) => Math.max(PIER_Y, gy(x, z));
    for (let s = 3; s < L; s += 2) {
      const a = along(pier.pts, s), b = along(pier.pts, Math.min(L, s + 2)), dl = Math.hypot(a.dx, a.dz) || 1;
      const nx = -a.dz / dl, nz = a.dx / dl;
      for (const side of [-1, 1]) {
        const px = a.x + nx * 1.35 * side, pz = a.z + nz * 1.35 * side, qx = b.x + nx * 1.35 * side, qz = b.z + nz * 1.35 * side, y = deckY(px, pz);
        M.box(0.1, 1.05, 0.1, WHITE, px, y, pz);
        for (const hh of [0.5, 1.0]) M.rod([px, y + hh, pz], [qx, y + hh, qz], 0.035, WHITE);
        if ((Math.round(s) - 3) % 10 === (side > 0 ? 0 : 4)) {
          M.cyl(0.07, 0.1, 3.4, '#22252b', px, y, pz, 6);
          M.box(0.34, 0.45, 0.34, '#22252b', px, y + 3.4, pz);
          M.box(0.24, 0.32, 0.24, '#fff1b8', px, y + 3.45, pz);
          M.cone(0.3, 0.25, '#22252b', px, y + 3.85, pz, 4);
        }
      }
    }
    const { x, z } = LM.kiosks, ky = gy(x, z) - 0.05;
    [['#2f6fd6', '#ffd23f'], ['#e2563b', '#ffffff'], ['#16a37f', '#ffffff']].forEach(([c, t], i) => {
      const kx = x + (i - 1) * 1.0;
      M.cyl(0.48, 0.48, 2.2, c, kx, ky, z, 8);
      M.box(0.6, 0.7, 0.98, '#f4efe4', kx, ky + 1.0, z);
      M.cone(0.62, 0.55, t, kx, ky + 2.2, z, 8);
    });
    add(frame({ x, z: z + 0.6, rot: 0 }, ky, sign('FERRIES', { w: 2.4, h: 0.45, bg: '#2f6fd6', font: 70 }), 0, 2.95, 0));
  }

  // ---------- gulls wheeling over the harbour ----------
  const gulls = [];
  {
    const gg = new Merger();
    gg.sph(0.25, '#ffffff', 0, 0, 0, 0.8, 0.7, 1.6);
    gg.add(new THREE.BoxGeometry(1.6, 0.05, 0.45).translate(0.8, 0, 0).toNonIndexed(), '#ffffff', 0.15, 0, 0, [0, 0, 0.25]);
    gg.add(new THREE.BoxGeometry(1.6, 0.05, 0.45).translate(-0.8, 0, 0).toNonIndexed(), '#ffffff', -0.15, 0, 0, [0, 0, -0.25]);
    gg.add(new THREE.BoxGeometry(0.55, 0.06, 0.4).translate(0.275, 0, 0).toNonIndexed(), '#3a3a46', 1.4, 0.35, 0, [0, 0, 0.25]);
    gg.add(new THREE.BoxGeometry(0.55, 0.06, 0.4).translate(-0.275, 0, 0).toNonIndexed(), '#3a3a46', -1.4, 0.35, 0, [0, 0, -0.25]);
    const geo = gg.geometry();
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(geo, VC);
      add(m);
      gulls.push({ m, cx: [-120, -40, 60, 200, -200, -150, 0, 260, -60][i], cz: [-120, -70, 90, 140, -200, 170, -150, 40, 30][i], r: 18 + i * 3, h: 16 + (i % 3) * 5, a: i * 1.3, w: 0.25 + (i % 4) * 0.05 });
    }
  }

  scene.add(M.mesh());
  const bulbMats = bulbs.map((b) => { const m = new THREE.MeshBasicMaterial({ vertexColors: true }); add(b.mesh(m, false)); return m; });

  return {
    pen: LM.pen,
    update(dt, t) {
      for (const f of flags) f.userData.wave(t + f.position.x);
      for (const s of spinners) s.rotation.y = t * 0.8;
      const on = Math.floor(t * 1.5) % 2;
      bulbMats[0].color.setScalar(on ? 1 : 0.4); bulbMats[1].color.setScalar(on ? 0.4 : 1);
      for (const p of puffs) {
        const k = (t * 0.22 + p.i / 5) % 1;
        p.m.position.set(p.x + k * 2.5, p.y + k * 7, p.z + k * 0.8);
        p.m.scale.setScalar(0.5 + k * 2.2);
        p.m.material.opacity = 0.85 * (1 - k) * Math.min(1, k * 6);
      }
      for (const f of foams) f.m.material.opacity = 0.15 + 0.6 * Math.max(0, Math.sin(t * 0.8 + f.i * Math.PI));
      for (const b of bobbers) {
        if (b.swan !== undefined) {
          const a = t * 0.08 + b.swan * 1.57, x = POND.x + Math.cos(a) * POND.rx * 0.55, z = POND.z + Math.sin(a) * POND.rz * 0.5;
          b.m.position.set(x, b.y + Math.sin(t * 1.3 + b.swan) * 0.03, z);
          b.m.rotation.y = Math.atan2(-Math.sin(a) * POND.rx, Math.cos(a) * POND.rz);
          continue;
        }
        if (b.swing !== undefined) b.m.rotation.y = b.swing + Math.sin(t * 0.05 + b.a) * 0.35;      // swinging on the mooring
        b.m.position.y = b.y + Math.sin(t * 1.1 + b.a) * 0.12 * b.k;
        b.m.rotation.z = Math.sin(t * 0.9 + b.a) * 0.04 * b.k;
        b.m.rotation.x = Math.sin(t * 0.7 + b.a * 2) * 0.03 * b.k;
      }
      for (const sb of sailors) {
        let x, z, hd;
        if (sb.route) {
          // follow the route round at a steady speed, smoothing the corners
          const R2 = sb.route, segs = R2.map((p, i) => Math.hypot(R2[(i + 1) % R2.length][0] - p[0], R2[(i + 1) % R2.length][1] - p[1]));
          const total = segs.reduce((a2, b2) => a2 + b2, 0), at = (dd) => {
            dd = ((dd % total) + total) % total; let i = 0;
            while (dd > segs[i]) { dd -= segs[i]; i++; }
            const p = R2[i], q = R2[(i + 1) % R2.length], k2 = dd / segs[i];
            return [p[0] + (q[0] - p[0]) * k2, p[1] + (q[1] - p[1]) * k2];
          };
          sb.d += dt * sb.sp;
          const a2 = at(sb.d - 6), b2 = at(sb.d + 6), c2 = at(sb.d);
          x = (a2[0] + b2[0] + c2[0] * 2) / 4; z = (a2[1] + b2[1] + c2[1] * 2) / 4; hd = Math.atan2(b2[0] - a2[0], b2[1] - a2[1]);
        } else {
          sb.a += dt * sb.sp;
          x = sb.cx + Math.cos(sb.a) * sb.rx; z = sb.cz + Math.sin(sb.a) * sb.rz;
          hd = Math.atan2(-Math.sin(sb.a) * sb.rx * Math.sign(sb.sp), Math.cos(sb.a) * sb.rz * Math.sign(sb.sp));
        }
        sb.m.position.set(x, WATER_Y + Math.sin(t * 1.3 + sb.cx) * 0.08, z);
        sb.m.rotation.y = hd;
        sb.m.rotation.z = -sb.heel * Math.sign(sb.sp || 1) + Math.sin(t * 0.9) * 0.03;
        sb.m.rotation.x = Math.sin(t * 1.1) * 0.02;
        sb.w.position.set(x - Math.sin(hd) * 3, WATER_Y + 0.03, z - Math.cos(hd) * 3); sb.w.rotation.y = hd;
      }
      for (const gu of gulls) {
        const a = gu.a + t * gu.w;
        gu.m.position.set(gu.cx + Math.cos(a) * gu.r, gu.h + Math.sin(t * 0.7 + gu.a) * 1.5, gu.cz + Math.sin(a) * gu.r);
        gu.m.rotation.set(0, -a, 0.35);
        gu.m.scale.y = 1 + Math.sin(t * 5 + gu.a) * 0.6;
      }
    },
  };
}
