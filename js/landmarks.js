// Falmouth's sights in cartoon 3D: the Cat Rescue HQ, the museum and its tower,
// Pendennis Castle, the Falmouth Hotel, the Moor's Christmas tree, boats, ships
// and cranes. Positions come from solids.js, so they match what is solid.
import * as THREE from 'three';
import { mat, glow, canvasTex, texMat, FONT } from './kit.js';
import { Merger, VC } from './merge.js';
import { LM, castleWallPieces, GATES } from './solids.js';
import { POND, DOCKS } from './sights.js';
import { T, PIER_Y, WATER_Y } from './terrain.js';
import { rng, inPoly } from './geom.js';

const GRANITE = '#b4ad9f', GRANITE_D = '#9a9284', SLATE = '#535c68', WHITE = '#fbf8f0';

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
  const M = new Merger();
  const flags = [], bobbers = [], spinners = [];
  const gy = (x, z) => g.groundAt(x, z);
  const add = (...o) => scene.add(...o);
  const pole = (x, z, y, h, kind) => {
    M.cyl(0.07, 0.09, h, '#e9e9ee', x, y, z, 6);
    const f = flag(kind); f.position.set(x, y + h - 0.7, z); add(f); flags.push(f);
  };

  // ---------- Cat Rescue HQ and its pen ----------
  {
    const o = LM.hq, y = gy(o.x, o.z) - 0.3;
    M.push(o.x, y, o.z, o.rot);
    M.box(o.w, 3.6, o.d, '#e0a15e');                          // wooden hut
    for (let i = 0; i < 9; i++) M.box(0.08, 3.4, o.d + 0.05, '#c98446', -o.w / 2 + 0.5 + i * 0.9, 0.2, 0);
    M.box(o.w + 0.3, 0.5, o.d + 0.3, '#8c6a4a');
    M.gable(o.w + 1.2, 2.2, o.d + 1.6, '#d8403f', 0, 3.6, 0);
    M.box(1.8, 2.5, 0.2, '#5b3a26', 0, 0.3, o.d / 2);           // door
    M.box(2.2, 0.06, 1.2, '#7ac1e8', 0, 0.3, o.d / 2 + 0.8);     // welcome mat
    for (const x of [-2.7, 2.7]) { M.box(1.4, 1.2, 0.15, '#ffffff', x, 1.6, o.d / 2); M.box(1.2, 1.0, 0.2, '#9fd2ef', x, 1.7, o.d / 2); }
    // a cat sitting on the roof ridge
    M.sph(0.45, '#f08a2e', 1.8, 6.1, 0, 1, 0.8, 0.9); M.sph(0.32, '#f08a2e', 1.8, 6.8, 0.25);
    M.cone(0.12, 0.25, '#f08a2e', 1.65, 7.0, 0.25, 4); M.cone(0.12, 0.25, '#f08a2e', 1.95, 7.0, 0.25, 4);
    M.pop();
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

  // ---------- National Maritime Museum and its lookout tower ----------
  {
    const o = LM.museum, y = gy(o.x, o.z) - 0.3;
    M.push(o.x, y, o.z, o.rot);
    M.box(o.w, 7.5, o.d, '#9aa79c');
    for (let i = 0; i < 22; i++) M.box(0.12, 7.2, o.d + 0.06, '#7f8d84', -o.w / 2 + 0.5 + i * 1.0, 0.2, 0);
    M.box(o.w - 7, 4.5, 0.2, '#a9d6ee', 2.5, 0.4, o.d / 2);      // glass front
    M.gable(o.w / 2 + 0.6, 3.5, o.d + 0.8, SLATE, -o.w / 4, 7.5, 0);
    M.gable(o.w / 2 + 0.6, 3.5, o.d + 0.8, SLATE, o.w / 4, 7.5, 0);
    // the tower at the west end
    const tx = -o.w / 2 + 2.5;
    M.box(5, 19, 5, '#8c998f', tx, 0, 0);
    for (let i = 0; i < 5; i++) M.box(0.14, 18.5, 5.05, '#77857b', tx - 2 + i, 0.3, 0);
    M.box(5.4, 3, 5.4, '#a9d6ee', tx, 19, 0);
    M.box(6, 0.4, 6, '#59646e', tx, 22, 0);
    M.pop();
    add(frame(o, y, sign('National Maritime Museum', { w: 9, h: 1.1, bg: '#1d3f5e', sub: 'Cornwall' }), 2.5, 5.4, o.d / 2 + 0.12));
    const c = Math.cos(o.rot), s = Math.sin(o.rot);
    pole(o.x + tx * c, o.z - tx * s, y + 22.4, 4, 'piran');
  }

  // ---------- Killigrew Monument: a granite pyramid ----------
  {
    const { x, z } = LM.killigrew, y = gy(x, z);
    M.box(4.6, 0.5, 4.6, GRANITE_D, x, y - 0.2, z);
    M.box(3.8, 0.8, 3.8, GRANITE, x, y + 0.3, z);
    M.add(new THREE.ConeGeometry(2.6, 8, 4).rotateY(Math.PI / 4).translate(0, 4, 0).toNonIndexed(), GRANITE, x, y + 1.1, z);
  }

  // ---------- the King's Pipe on Custom House Quay ----------
  {
    const { x, z } = LM.kingsPipe, y = PIER_Y;
    M.box(2.6, 2.4, 2.6, '#a5523b', x, y, z);
    M.box(2.9, 0.3, 2.9, '#8a4330', x, y + 2.4, z);
    M.add(new THREE.CylinderGeometry(0.75, 1.0, 5.5, 8).translate(0, 2.75, 0).toNonIndexed(), '#b05a40', x, y + 2.7, z);
    M.cyl(1.0, 0.85, 0.5, '#8a4330', x, y + 8.2, z, 8);
    M.box(0.9, 1.3, 0.1, '#2b1d18', x, y, z + 1.32);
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
    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.75), glow('#ffe14d'));
    star.position.set(x, y + 12.3, z); star.scale.set(1, 1.3, 0.4); add(star); spinners.push(star);
    for (const [dx, dz, c, s] of [[2, 1.4, '#e8436f', 0.9], [-1.6, 2.1, '#3fa7e0', 0.7], [1.1, -2.2, '#ffd23f', 0.8], [-2.2, -1, '#5fe36b', 0.6]]) {
      M.box(s, s * 0.8, s, c, x + dx, y, z + dz); M.box(s + 0.04, s * 0.8 + 0.02, 0.15, '#ffffff', x + dx, y, z + dz);
    }
    const o = LM.gallery, gy0 = gy(o.x, o.z) - 0.3;
    M.push(o.x, gy0, o.z, o.rot);
    M.box(o.w, 8.5, o.d, GRANITE);
    M.box(o.w + 0.4, 0.6, o.d + 0.4, GRANITE_D, 0, 8.5, 0);
    M.gable(o.w * 0.5, 2, 0.6, GRANITE_D, 0, 9.1, o.d / 2 - 0.3);
    for (let i = 0; i < 4; i++) for (let f = 0; f < 2; f++) { M.box(1.2, 2, 0.15, '#3c5f86', -o.w / 2 + 1.6 + i * 2.25, 1.2 + f * 3.6, o.d / 2); M.cyl(0.6, 0.6, 0.15, '#3c5f86', -o.w / 2 + 1.6 + i * 2.25, 3.2 + f * 3.6, o.d / 2, 10); }
    M.pop();
    add(frame(o, gy0, sign('Falmouth Art Gallery', { w: 6.5, h: 0.9, bg: '#5a4632' }), 0, 7.4, o.d / 2 + 0.12));
  }

  // ---------- The Falmouth Hotel ----------
  {
    const o = LM.hotel, y = gy(o.x, o.z) - 0.4;
    M.push(o.x, y, o.z, o.rot);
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
    M.box(5, 0.5, 2.6, '#ffffff', 0, 3.2, o.d / 2 + 1.2);
    for (const sx of [-2.2, 2.2]) M.cyl(0.2, 0.2, 3.2, '#ffffff', sx, 0, o.d / 2 + 2.3, 10);
    M.box(2, 2.6, 0.2, '#5b3a26', 0, 0, o.d / 2 + 0.05);
    M.pop();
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
    M.box(2.2, 3.2, 0.4, '#4a3a2c', x, y + 3.2, z + 6.45);           // door, up a stair
    M.box(2.6, 0.4, 3.6, GRANITE_D, x, y + 3.0, z + 8.2);
    pole(x + 2, z - 1.5, y + 13.5, 5, 'piran');
    // cannons on the platform
    for (const a of [0.4, 1.4, 2.4, 3.6, 4.8, 5.6]) {
      const cx = x + Math.cos(a) * 8.4, cz = z + Math.sin(a) * 8.4, cy = y + 3.4;
      M.box(1.0, 0.45, 1.4, '#6b4a30', cx, cy, cz, Math.PI / 2 - a);
      M.add(new THREE.CylinderGeometry(0.22, 0.3, 2.2, 10).rotateX(Math.PI / 2).toNonIndexed(), '#2d2f36', cx + Math.cos(a) * 0.5, cy + 0.75, cz + Math.sin(a) * 0.5, [0, Math.PI / 2 - a, 0]);
    }
    // the curtain wall and its gatehouses
    for (const s of castleWallPieces()) {
      const yy = gy(s.x, s.z) - 0.6;
      M.box(2.0, 3.8, s.len, '#a59e90', s.x, yy, s.z, s.rot);
      M.box(2.3, 0.35, s.len, '#8f887b', s.x, yy + 3.8, s.z, s.rot);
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
    // Little Dennis, down on the point
    const d = LM.dennis, dy = gy(d.x, d.z) - 0.4;
    M.cyl(3.3, 3.6, 2.8, GRANITE_D, d.x, dy, d.z, 16);
    for (let i = 0; i < 16; i++) if (i % 2 && i !== 7) { const a = i / 16 * 6.283; M.box(1.0, 0.7, 0.7, GRANITE_D, d.x + Math.cos(a) * 3.1, dy + 2.8, d.z + Math.sin(a) * 3.1, -a); }
  }

  // ---------- Princess Pavilion and the bandstand ----------
  {
    const o = LM.pavilion, y = gy(o.x, o.z) - 0.3;
    M.push(o.x, y, o.z, o.rot);
    M.box(o.w, 5.2, o.d, WHITE);
    M.box(o.w - 1.5, 3.6, 0.2, '#a9d6ee', 0, 0.6, o.d / 2);
    for (let i = 0; i < 7; i++) M.box(0.16, 3.6, 0.3, WHITE, -o.w / 2 + 1 + i * ((o.w - 2) / 6), 0.6, o.d / 2 + 0.05);
    M.box(o.w + 0.4, 0.4, o.d + 0.4, '#e5ded0', 0, 5.2, 0);
    M.dome(2.6, '#5fb59a', 0, 5.6, 0, 0.9, 16);
    M.cyl(0.25, 0.25, 1.2, '#5fb59a', 0, 7.8, 0, 8);
    for (const sx of [-1, 1]) M.dome(1.4, '#5fb59a', sx * (o.w / 2 - 1.4), 5.6, 0, 0.8, 12);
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
    M.box(o.w, 3.2, o.d, '#d6c3a0', 0, 0.4, -0.5);
    M.box(o.w - 0.6, 2.2, 0.15, '#a9d6ee', 0, 0.9, o.d / 2 - 0.45);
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
    // sheds and stacks of containers
    for (let i = 0; i < landSpots.length; i += 4) {
      const [x, z] = landSpots[i], y = gy(x, z) - 0.2;
      if (i % 8 === 0) { M.box(14, 7, 9, '#c9d2d8', x, y, z); M.add(new THREE.CylinderGeometry(4.6, 4.6, 14, 12, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).toNonIndexed(), '#8fa3b5', x, y + 7, z, [0, Math.PI / 2, 0], [1, 0.45, 1]); }
      else for (let n = 0; n < 6; n++) M.box(6, 2.5, 2.4, ['#c0392b', '#2f7fd6', '#16a37f', '#f0a21c', '#7a5ec9'][(i + n) % 5], x + (n % 3) * 0.2, y + Math.floor(n / 3) * 2.5, z + (n % 3) * 2.6 - 2.6);
    }
    // cranes along the waterside
    const crane = (x, z, a) => {
      const y = gy(x, z);
      M.push(x, y, z, a);
      for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) M.box(0.5, 18, 0.5, '#f2c230', px, 0, pz);
      for (let h = 3; h < 18; h += 4) { M.box(4.5, 0.35, 0.35, '#f2c230', 0, h, -2); M.box(4.5, 0.35, 0.35, '#f2c230', 0, h, 2); }
      M.box(5, 3, 5, '#2f4f6f', 0, 18, 0);
      M.box(1.2, 1.2, 26, '#f2c230', 0, 20.5, 6);
      M.rod([0, 21.7, 18], [0, 10, 18], 0.06, '#333');
      M.pop();
    };
    const waterside = landSpots.filter(([x, z]) => g.dSea[g.idx(x, z)] < 16);
    for (let i = 0; i < waterside.length && i < 40; i += 6) {
      const [x, z] = waterside[i];
      crane(x, z, R() * 6.28);
    }
    // ships at the quays
    for (let i = 0; i < seaSpots.length && i < 60; i += 9) {
      const [x, z] = seaSpots[i];
      const sh = new Merger(), L = 34 + R() * 18, hull = ['#2b3a55', '#8a2f2f', '#1f5d4a', '#3a3a46'][i % 4];
      sh.box(7.5, 4, L, hull, 0, -2, 0); sh.box(7.6, 0.5, L, '#c0392b', 0, -2.2, 0); sh.cone(3.75, 6, hull, 0, -2, L / 2 + 0.01, 4);
      sh.box(6.5, 6, 6, '#f3f1ea', 0, 2, -L / 2 + 5); sh.box(7, 0.6, 7, '#f3f1ea', 0, 8, -L / 2 + 5); sh.cyl(1, 1.2, 3.5, '#d64545', 0, 8.6, -L / 2 + 4, 10);
      for (let n = 0; n < 3; n++) sh.box(6, 2.5, 5, ['#c0392b', '#2f7fd6', '#f0a21c'][n], 0, 2, -L / 2 + 13 + n * 6);
      const m = sh.mesh(); m.position.set(x, WATER_Y, z); m.rotation.y = R() * 6.28; add(m);
      bobbers.push({ m, a: R() * 6, y: WATER_Y, k: 0.25 });
    }
  }

  // ---------- boats in the harbour and the bay ----------
  {
    const R = rng(44);
    const boats = [];
    const tryBoat = (x0, x1, z0, z1, n, minLand) => {
      for (let tries = 0; tries < n * 30 && n > 0; tries++) {
        const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0), k = g.idx(x, z);
        if (k < 0 || g.type[k] !== T.SEA || g.dLand[k] < minLand || inPoly(x, z, DOCKS)) continue;
        if (boats.some(([bx, bz]) => Math.hypot(bx - x, bz - z) < 9)) continue;
        boats.push([x, z]); n--;
      }
    };
    tryBoat(-240, 10, -250, -60, 26, 6);
    tryBoat(-300, 300, 120, 320, 12, 14);
    boats.forEach(([x, z], i) => {
      const b = new Merger(), kind = i % 3, hull = ['#ffffff', '#2f7fd6', '#d64545', '#16a37f', '#f2c230'][i % 5];
      if (kind === 0) {             // yacht
        b.box(2.2, 1.0, 7, hull, 0, -0.5, 0); b.cone(1.1, 2, hull, 0, -0.5, 3.5, 4);
        b.box(1.4, 0.8, 2.5, '#f3f1ea', 0, 0.5, -0.5); b.cyl(0.07, 0.07, 9, '#dddddd', 0, 0.5, 0.8, 6);
        b.add(new THREE.ConeGeometry(1.5, 7, 3).toNonIndexed(), '#fffdf6', 0, 4.6, 0.1, null, [0.25, 1, 1.5]);
      } else if (kind === 1) {      // fishing boat
        b.box(2.6, 1.3, 7.5, hull, 0, -0.6, 0); b.cone(1.3, 2.3, hull, 0, -0.6, 3.75, 4);
        b.box(1.8, 1.8, 2, '#f3f1ea', 0, 0.7, -1.3); b.box(2.1, 0.2, 2.3, '#2b2b33', 0, 2.5, -1.3);
        b.cyl(0.06, 0.06, 4, '#dddddd', 0, 0.7, 1.6, 6); b.rod([0, 4.2, 1.6], [0, 1, 3.5], 0.04, '#666');
      } else {                      // dinghy / rowing boat
        b.box(1.5, 0.6, 3.5, hull, 0, -0.3, 0); b.box(1.3, 0.1, 0.3, '#8a6a4a', 0, 0.2, 0);
      }
      const m = b.mesh(); m.position.set(x, WATER_Y, z); m.rotation.y = R() * 6.28; add(m);
      bobbers.push({ m, a: R() * 6, y: WATER_Y, k: 1 });
    });
    // the St Mawes ferry at the end of the pier
    const f = new Merger();
    f.box(4, 1.6, 12, '#ffffff', 0, -0.8, 0); f.box(4.1, 0.4, 12, '#1f5d8a', 0, -0.2, 0); f.cone(2, 3, '#ffffff', 0, -0.8, 6, 4);
    f.box(3.4, 2.2, 6, '#f3f1ea', 0, 0.8, -1); f.box(3.6, 0.2, 6.4, '#1f5d8a', 0, 3, -1);
    for (let i = 0; i < 5; i++) f.box(0.1, 1, 6, '#9fd2ef', -1.72, 1.4, -1);
    const ferry = f.mesh(); ferry.position.set(-158, WATER_Y, -199); ferry.rotation.y = -1.07; add(ferry);
    bobbers.push({ m: ferry, a: 1, y: WATER_Y, k: 0.6 });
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

  return {
    pen: LM.pen,
    update(dt, t) {
      for (const f of flags) f.userData.wave(t + f.position.x);
      for (const s of spinners) s.rotation.y = t * 0.8;
      for (const b of bobbers) {
        if (b.swan !== undefined) {
          const a = t * 0.08 + b.swan * 1.57, x = POND.x + Math.cos(a) * POND.rx * 0.55, z = POND.z + Math.sin(a) * POND.rz * 0.5;
          b.m.position.set(x, b.y + Math.sin(t * 1.3 + b.swan) * 0.03, z);
          b.m.rotation.y = Math.atan2(-Math.sin(a) * POND.rx, Math.cos(a) * POND.rz);
          continue;
        }
        b.m.position.y = b.y + Math.sin(t * 1.1 + b.a) * 0.12 * b.k;
        b.m.rotation.z = Math.sin(t * 0.9 + b.a) * 0.04 * b.k;
        b.m.rotation.x = Math.sin(t * 0.7 + b.a * 2) * 0.03 * b.k;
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
