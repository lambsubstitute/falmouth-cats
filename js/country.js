// The countryside beyond the edge of the map, inland to the west and north-west:
// rolling Cornish farmland in a patchwork of fields with hedgerows, farms, a church
// tower, a wind turbine, sheep and cows, and the roads carrying on out of town.
// None of it can be walked on: it is scenery seen over the edge hedge.
import * as THREE from 'three';
import { Merger, VC, U, SNOW, SNOWY } from './merge.js';
import { T, WATER_Y } from './terrain.js';
import { rng } from './geom.js';
import { canvasTex, texMat } from './kit.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };

export function countryside(scene, MAP, g, updaters) {
  const X0 = g.x0, Z0 = g.z0, Z1 = g.z1;
  // How far outside the map a point is (0 inside), and how far inland from the sea.
  const outside = (x, z) => Math.max(X0 - x, x < -240 ? Z0 - z : -1, x < -300 ? z - Z1 : -1, 0);
  const southCoast = (x) => Z1 + 25 + (X0 - x) * 0.45;            // the shore of the bay curving away south-west
  const northCoast = (z) => -240 - (Z0 - z) * 0.55;              // the Penryn river's west bank
  const inland = (x, z) => {
    let d = southCoast(x) - z;
    if (z < Z0 && x > X0 - 200) d = Math.min(d, northCoast(z) - x);
    return d;
  };
  const hills = (x, z) => 6 + 9 * Math.sin(x * 0.011 + 1.3) * Math.sin(z * 0.009 + 0.4) + 5 * Math.sin(x * 0.023 - z * 0.017) + 3 * Math.sin(z * 0.041 + x * 0.007);
  const H = (x, z) => {
    const o = outside(x, z), land = hills(x, z) * smooth(0, 160, o) + 0.2 * smooth(0, 6, o);
    return THREE.MathUtils.lerp(WATER_Y - 2.5, land, smooth(-4, 22, inland(x, z)));
  };
  const inRegion = (x, z) => outside(x, z) > 0.5;

  // ---------- the ground: flat-coloured quads, each field its own colour ----------
  const ANG = 0.35, ca = Math.cos(ANG), sa = Math.sin(ANG), FW = 52, FD = 40;
  const fieldOf = (x, z) => {
    const u = x * ca - z * sa, v = x * sa + z * ca, row = Math.floor(v / FD);
    return [Math.floor((u + hash(row, 7) * FW) / FW), row];
  };
  const FIELD = ['#8cc66a', '#7fbf5e', '#9ccf72', '#86c264', '#a88a64', '#d8c98e', '#6fae55', '#93c86c'];
  const fieldCol = (f) => FIELD[Math.floor(hash(f[0], f[1]) * FIELD.length)];
  {
    const pos = [], col = [], c = new THREE.Color(), S = 8;
    const quad = (x, z) => {
      const ys = [[0, 0], [S, 0], [0, S], [S, S]].map(([a, b]) => H(x + a, z + b));
      const mid = inland(x + S / 2, z + S / 2), o = outside(x + S / 2, z + S / 2);
      if (o <= 0) return;
      if (mid < 6) c.set(mid < 0 ? '#c9b27a' : '#ecd9a0');           // sand down at the shore
      else { const fc = fieldCol(fieldOf(x + S / 2, z + S / 2)); c.set(fc).lerp(SNOW, fc === '#a88a64' ? 0.5 : fc === '#d8c98e' ? 0.6 : 0.82 + (hash(x, z) - 0.5) * 0.12); }
      const P = [[x, ys[0], z], [x, ys[2], z + S], [x + S, ys[1], z], [x + S, ys[1], z], [x, ys[2], z + S], [x + S, ys[3], z + S]];
      for (const p of P) { pos.push(...p); col.push(c.r, c.g, c.b); }
    };
    for (let x = X0 - 640; x < -230; x += S) for (let z = Z0 - 420; z < Z1 + 420; z += S) quad(x, z);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.computeVertexNormals();
    // cut into tiles so the renderer can skip what's off screen
    const n = pos.length / 9, tiles = new Map();
    for (let t = 0; t < n; t++) {
      const k = Math.floor(pos[t * 9] / 160) + ',' + Math.floor(pos[t * 9 + 2] / 160);
      if (!tiles.has(k)) tiles.set(k, []);
      tiles.get(k).push(t);
    }
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, C = geo.attributes.color.array;
    for (const list of tiles.values()) {
      const tp = new Float32Array(list.length * 9), tn = new Float32Array(list.length * 9), tc = new Float32Array(list.length * 9);
      list.forEach((t, i) => { tp.set(P.subarray(t * 9, t * 9 + 9), i * 9); tn.set(N.subarray(t * 9, t * 9 + 9), i * 9); tc.set(C.subarray(t * 9, t * 9 + 9), i * 9); });
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setAttribute('normal', new THREE.BufferAttribute(tn, 3)); tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
      tg.computeBoundingSphere();
      const m = new THREE.Mesh(tg, VC); m.receiveShadow = true; scene.add(m);
    }
  }

  const M = new Merger(160), R = rng(808); M.snowOn = SNOWY;
  const okSpot = (x, z, pad = 0) => inRegion(x, z) && outside(x, z) > pad && inland(x, z) > 10;
  // ---------- hedgerows round the fields, with trees growing out of them ----------
  for (let row = -40; row < 40; row++) for (let s = -900; s < 900; s += 6) {
    // along each row line (constant v), and across at each field end
    const v = row * FD, u = s;
    const x = u * ca + v * sa, z = -u * sa + v * ca;
    if (okSpot(x, z, 3)) {
      M.box(6.3, 1.5, 1.5, (row + Math.floor(s / 6)) % 2 ? '#3f7a35' : '#467f3a', x, H(x, z) - 0.3, z, -ANG + Math.PI / 2);
      if (R() < 0.045) { const y = H(x, z); M.cyl(0.25, 0.35, 3.2, '#6b4a35', x, y, z, 6); M.sph(2.8, '#4f8f45', x, y + 4.4, z, 1, 0.85, 1, 8, 6); }
    }
  }
  for (let row = -40; row < 40; row++) for (let col = -24; col < 24; col++) {
    const v0 = row * FD, uEdge = col * FW - hash(row, 7) * FW;
    for (let t = 3; t < FD; t += 6) {
      const u = uEdge, v = v0 + t, x = u * ca + v * sa, z = -u * sa + v * ca;
      if (okSpot(x, z, 3)) M.box(1.5, 1.5, 6.3, '#437c37', x, H(x, z) - 0.3, z, -ANG + Math.PI / 2);
    }
  }
  // ---------- farms: farmhouse, barns, a silo, a tractor ----------
  const FARMS = [[-460, -70], [-540, 170], [-450, 400], [-620, -290], [-330, -430], [-720, 40], [-410, 230]];
  for (const [fx, fz] of FARMS) {
    if (!okSpot(fx, fz, 20)) continue;
    const y = H(fx, fz) - 0.3, ry = hash(fx, fz) * 6;
    M.push(fx, y, fz, ry);
    M.box(12, 0.3, 14, '#a59e90', 0, -0.1, 0);                                   // yard
    M.box(8, 5.4, 6, '#f4f1e8', -4, 0, -3); M.gable(8.4, 2.6, 6.6, '#535c68', -4, 5.4, -3);
    M.box(0.9, 2.4, 1, '#a7614c', -6.5, 6.5, -3);
    for (let k = 0; k < 3; k++) M.box(1, 1.2, 0.1, '#2b3440', -6.5 + k * 2.2, 3, 0.02);
    M.box(1.1, 2.1, 0.1, '#2f6b3a', -1.8, 0, 0.02);
    M.box(10, 5, 8, hash(fz, fx) < 0.5 ? '#9a3a30' : '#7d8a96', 6, 0, 3);           // barn
    M.add(new THREE.CylinderGeometry(4.2, 4.2, 10, 10, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).toNonIndexed(), '#6f7a84', 6, 5, 3, [0, Math.PI / 2, 0], [1, 0.5, 1]);
    M.cyl(1.8, 1.8, 11, '#c9d2d8', 12.5, 0, -4, 12); M.dome(1.8, '#9aa6ae', 12.5, 11, -4);   // silo
    // a tractor in the yard
    M.box(1.6, 1.1, 2.6, '#2f8a3a', 0, 0.5, 5); M.box(1.4, 1.3, 1.2, '#2f8a3a', 0, 1.6, 4.4);
    for (const sx of [-0.9, 0.9]) { M.add(U.cyl(10), '#1a1a1e', sx, 0.75, 4.3, [0, 0, Math.PI / 2], [0.75, 0.4, 0.75]); M.add(U.cyl(10), '#1a1a1e', sx, 0.45, 6.0, [0, 0, Math.PI / 2], [0.45, 0.3, 0.45]); }
    M.pop();
    // hay bales in the next field
    for (let k = 0; k < 5; k++) { const bx = fx + 22 + k * 4, bz = fz - 10 + (k % 2) * 3; if (okSpot(bx, bz)) M.add(U.cyl(10), '#d8b45e', bx, H(bx, bz) + 0.7, bz, [0, 0, Math.PI / 2], [0.75, 1.3, 0.75]); }
  }
  // ---------- a church tower on the hill, and a wind turbine ----------
  {
    const cx = -560, cz = -130, y = H(cx, cz) - 0.5;
    M.box(5, 16, 5, '#9a9284', cx, y, cz);
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) M.box(0.8, 2, 0.8, '#9a9284', cx + a * 2.1, y + 16, cz + b * 2.1);
    M.box(12, 6, 7, '#a59e90', cx + 8, y, cz); M.gable(12.4, 3, 7.4, '#535c68', cx + 8, y + 6, cz);
  }
  const tx = -660, tz = 270, ty = H(tx, tz);
  M.cyl(0.9, 1.5, 42, '#f4f6f8', tx, ty, tz, 10);
  M.box(2, 2, 5, '#f4f6f8', tx, ty + 42, tz);
  const blades = new Merger();
  blades.sph(0.9, '#f4f6f8', 0, 0, 0, 1, 1, 1.3, 8, 6);
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; blades.add(U.box(), '#f4f6f8', 0, 0, 0, [0, 0, a], [1.4, 20, 0.3]); }
  const rotor = blades.mesh(); rotor.position.set(tx, ty + 43, tz + 2.8); scene.add(rotor);
  updaters.push((dt) => { rotor.rotation.z += dt * 0.9; });
  // ---------- sheep and cows in the pasture ----------
  const pasture = (x, z) => { const c = fieldCol(fieldOf(x, z)); return c !== '#a88a64' && c !== '#d8c98e'; };
  for (let n = 0, t = 0; t < 4000 && n < 40; t++) {
    const x = X0 - 40 - R() * 560, z = Z0 - 300 + R() * (Z1 - Z0 + 600);
    if (!okSpot(x, z, 30) || !pasture(x, z)) continue;
    const cows = n % 4 === 0;
    for (let k = 0; k < (cows ? 4 : 7); k++) {
      const ax = x + (R() - 0.5) * 18, az = z + (R() - 0.5) * 14, y = H(ax, az), ry = R() * 6.28, c = Math.cos(ry), s = Math.sin(ry);
      if (cows) {
        M.box(1.0, 1.0, 2.0, k % 2 ? '#1e1e24' : '#f4f1e8', ax, y + 0.7, az, ry);
        M.box(0.5, 0.5, 0.6, '#1e1e24', ax + s * 1.2, y + 1.3, az + c * 1.2, ry);
        for (const [lx, lz] of [[-0.35, -0.7], [0.35, -0.7], [-0.35, 0.7], [0.35, 0.7]]) M.box(0.18, 0.7, 0.18, '#1e1e24', ax + c * lx + s * lz, y, az - s * lx + c * lz, ry);
      } else {
        M.sph(0.55, '#f4f1ea', ax, y + 0.75, az, 1, 0.8, 1.35, 8, 6);
        M.sph(0.22, '#2a2a2e', ax + s * 0.75, y + 0.95, az + c * 0.75, 1, 1.1, 1.3, 6, 4);
        for (const [lx, lz] of [[-0.2, -0.35], [0.2, -0.35], [-0.2, 0.35], [0.2, 0.35]]) M.box(0.08, 0.45, 0.08, '#2a2a2e', ax + c * lx + s * lz, y, az - s * lx + c * lz, ry);
      }
    }
    n++;
  }
  // ---------- roads carrying on out of town, with a fingerpost ----------
  const exits = [];
  for (const r of MAP.roads) for (const end of [r.n[0], r.n[r.n.length - 1]]) {
    const [x, z] = MAP.nodes[end];
    let dir = null;
    if (x - X0 < 8) dir = [-1, 0];
    else if (z - Z0 < 8 && x < -240) dir = [0, -1];
    else if (Z1 - z < 8 && x < -300) dir = [0, 1];
    if (dir && !exits.some((e) => Math.hypot(e.x - x, e.z - z) < 20)) exits.push({ x, z, dir, w: r.w });
  }
  const PLACES = [['Truro 11', 'Penryn 2'], ['Helston 13', 'Mawnan 4'], ['Penryn 2', 'Mylor 5'], ['Constantine 6', 'Helford 8']];
  exits.forEach((e, i) => {
    let x = e.x, z = e.z, a = Math.atan2(e.dir[0], e.dir[1]);
    for (let s = 0; s < 520; s += 5) {
      a += Math.sin(s * 0.013 + i) * 0.02;
      const nx = x + Math.sin(a) * 5, nz = z + Math.cos(a) * 5;
      if (outside(nx, nz) > 1 && inland(nx, nz) > 4) {
        M.box(e.w, 0.2, 5.3, '#60656e', (x + nx) / 2, H((x + nx) / 2, (z + nz) / 2) - 0.05, (z + nz) / 2, a);
        if ((s / 5) % 3 === 0) M.box(0.15, 0.21, 1.6, '#f4f1e8', (x + nx) / 2, H((x + nx) / 2, (z + nz) / 2) - 0.04, (z + nz) / 2, a);
      }
      x = nx; z = nz;
    }
    e.places = PLACES[i % PLACES.length];
  });
  scene.add(M.mesh(VC, false));
  return exits.map((e) => ({ ...e }));
}

// A fingerpost arm with a place name on it.
export function fingerArm(text) {
  const tex = canvasTex(256, 48, (c, w, h) => {
    c.fillStyle = '#f4f1e8'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#1e1e24'; c.font = `800 30px 'Baloo 2', 'Trebuchet MS', sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, w / 2, h / 2 + 2);
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.repeat.set(1, 1);
  return new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.26), texMat(tex, { side: THREE.DoubleSide }));
}
