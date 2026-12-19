// Builds Falmouth in 3D from the rules-side world: ground, sea, roads, houses,
// trees, Christmas lights and the far shores. Landmarks come from landmarks.js.
import * as THREE from 'three';
import { mat, canvasTex, texMat } from './kit.js';
import { Merger, VC, U, SNOW, SNOWY } from './merge.js';
import { T, RES, WATER_Y, PIER_Y } from './terrain.js';
import { along, pathLength, rng, inPoly, smooth } from './geom.js';
import { PATHS, LIGHT_STREETS, SHOP_STREETS, DOCKS } from './sights.js';
import { buildLandmarks } from './landmarks.js';
import { SHOP_NAMES, SEAFRONT } from './town.js';
import { dark } from './figure.js';
import { makeBoat } from './boats.js';
import { countryside, fingerArm } from './country.js';

const C = {
  grass: '#93cd6c', park: '#74bf5c', sand: '#f1dc9e', wetsand: '#d9c08a', rock: '#8f8a80', concrete: '#b9b7ae', paving: '#d6cdbb', quay: '#bdb5a8',
  seabed: '#c9b27a', deep: '#3f7fa6', pave: '#dcd5c8', tarmac: '#60656e', cobble: '#a8a398', path: '#e6d3a3', line: '#f4f1e8', kerb: '#a19c92', yellow: '#f2c230',
};
// Flat strips on the ground (pavements, paths, tarmac, road lines, pier decks).
// They overlap each other at almost the same height, so instead of fighting over
// the depth buffer (flicker as the camera moves) each layer skips depth writes
// and draws in a fixed order on top of the one below.
const flatMat = mat('#ffffff', { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8, depthWrite: false });
function layer(M, order) {
  const m = M.mesh(flatMat, false);
  m.renderOrder = order;
  return m;
}

// Chunks of merged geometry, so the camera can skip what is off screen.
class Chunks {
  constructor(size = 110) { this.size = size; this.map = new Map(); }
  at(x, z) {
    const k = `${Math.floor(x / this.size)},${Math.floor(z / this.size)}`;
    if (!this.map.has(k)) { const m = new Merger(); m.snowOn = SNOWY; this.map.set(k, m); }
    return this.map.get(k);
  }
  addTo(scene, material = VC, shadow = true) {
    const out = [];
    for (const [k, m] of this.map) {
      if (m.empty) continue;
      const mesh = m.mesh(material, shadow), [i, j] = k.split(',').map(Number);
      mesh.userData.cx = (i + 0.5) * this.size; mesh.userData.cz = (j + 0.5) * this.size;
      scene.add(mesh); out.push(mesh);
    }
    return out;
  }
}
// Small things (window boxes, gutters, benches...) only draw near the player, so the
// whole town stays cheap on a phone. Returns an updater that shows the chunks in range.
function nearOnly(meshes, range) {
  for (const m of meshes) { m.castShadow = false; m.visible = false; }
  return (dt, t, focus) => {
    if (!focus) return;
    for (const m of meshes) m.visible = (m.userData.cx - focus.x) ** 2 + (m.userData.cz - focus.z) ** 2 < range * range;
  };
}

// Height a flat strip should sit at: the walking surface (quays included), and
// the highest of it within a metre, so a strip never dips under a quay edge.
function topAt(g, x, z) {
  let y = g.heightAt(x, z);
  for (const [ox, oz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) y = Math.max(y, g.heightAt(x + ox, z + oz));
  return y;
}
// A flat strip along points, draped on the ground, into a merger as triangles.
function ribbon(M, g, pts, width, lift, color, { pier = false, step = 2 } = {}) {
  const L = pathLength(pts);
  if (L < 0.1) return;
  const n = Math.max(1, Math.ceil(L / step)), half = width / 2;
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * L;
    // direction: average around the point, so corners get a mitred join
    const a = along(pts, Math.max(0, s - 0.6)), b = along(pts, Math.min(L, s + 0.6)), p = along(pts, s);
    let dx = b.x - a.x, dz = b.z - a.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const lx = p.x - dz * half, lz = p.z + dx * half, rx = p.x + dz * half, rz = p.z - dx * half;
    const y = (x, z) => (pier ? PIER_Y : topAt(g, x, z)) + lift;
    rows.push([lx, y(lx, lz), lz, rx, y(rx, rz), rz]);
  }
  const col = new THREE.Color(color);
  for (let i = 1; i < rows.length; i++) {
    const [a0, a1, a2, b0, b1, b2] = rows[i - 1], [c0, c1, c2, d0, d1, d2] = rows[i];
    M.pos.push(a0, a1, a2, c0, c1, c2, b0, b1, b2, b0, b1, b2, c0, c1, c2, d0, d1, d2);
    for (let k = 0; k < 6; k++) { M.nor.push(0, 1, 0); M.col.push(col.r, col.g, col.b); }
  }
}
// A flat disc on the ground (road junctions).
function disc(M, g, x, z, r, lift, color, seg = 14) {
  const col = new THREE.Color(color), y = topAt(g, x, z) + lift;
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
    M.pos.push(x, y, z, x + Math.cos(b) * r, y, z + Math.sin(b) * r, x + Math.cos(a) * r, y, z + Math.sin(a) * r);
    for (let k = 0; k < 3; k++) { M.nor.push(0, 1, 0); M.col.push(col.r, col.g, col.b); }
  }
}

// Phones take several seconds over this, so it stops for breath between sections: `rest`
// is called with how much is done (0 to 1) and lets the loading screen redraw.
export async function buildWorld(scene, W, rest = async () => {}) {
  const { MAP, terrain: g, houses, trees } = W;
  const updaters = [];

  // ---------- ground ----------
  {
    const step = 4, nx = Math.floor((g.W - 1) / step) + 1, nz = Math.floor((g.H - 1) / step) + 1;
    const pos = new Float32Array(nx * nz * 3), colr = new Float32Array(nx * nz * 3);
    const c = new THREE.Color(), tmp = new THREE.Color();
    const cols = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, new THREE.Color(v)]));
    // the town centre is paved: either side of the shopping streets, and the Moor
    const paved = new Float32Array(nx * nz), sp = step * RES, x0 = g.cx(0), z0 = g.cz(0);
    const pave = (x, z, r) => {
      for (let j = Math.max(0, Math.floor((z - r - z0) / sp)); j <= Math.min(nz - 1, Math.ceil((z + r - z0) / sp)); j++)
        for (let i = Math.max(0, Math.floor((x - r - x0) / sp)); i <= Math.min(nx - 1, Math.ceil((x + r - x0) / sp)); i++)
          paved[j * nx + i] = Math.max(paved[j * nx + i], 1 - smooth(r - 2.2, r, Math.hypot(x0 + i * sp - x, z0 + j * sp - z)));
    };
    for (const r of MAP.roads) if (SHOP_STREETS.has(r.name)) {
      const pts = r.n.map((i) => MAP.nodes[i]), L = pathLength(pts);
      for (let s2 = 0; s2 <= L; s2 += 1.5) { const a = along(pts, s2); pave(a.x, a.z, r.w / 2 + 7); }
    }
    pave(-213, -160, 24);
    // is this spot paved? (footsteps sound different)
    g.pavedAt = (x, z) => paved[Math.max(0, Math.min(nz - 1, Math.round((z - z0) / sp))) * nx + Math.max(0, Math.min(nx - 1, Math.round((x - x0) / sp)))] > 0.5;
    // bare ground under the trees, where the snow hasn't reached
    const under = new Float32Array(nx * nz);
    for (const t of trees) if (t.kind !== 'palm') {
      const ci = (t.x - x0) / sp, cj = (t.z - z0) / sp, r = (t.kind === 'monterey' ? 3 : 2.2) * t.s;
      for (let j = Math.max(0, Math.floor(cj - 2)); j <= Math.min(nz - 1, cj + 3); j++) for (let i = Math.max(0, Math.floor(ci - 2)); i <= Math.min(nx - 1, ci + 3); i++)
        under[j * nx + i] = Math.max(under[j * nx + i], 1 - smooth(r * 0.5, r * 1.3, Math.hypot(i - ci, j - cj) * sp));
    }
    // Which side of the shore a grid corner is on, and how far from it (land is positive).
    const shore = (k) => g.dSea[k] - g.dLand[k];
    const cliffy = (t) => t !== T.BEACH && t !== T.POND;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const gi = i * step, gj = j * step, k = gj * g.W + gi, v = j * nx + i;
      const y = g.h[k];
      const t = g.type[k], onLand = g.onLand[k] === 1;
      let px = g.cx(gi), pz = g.cz(gj);
      // Corners next to the shore slide onto it, so the coast follows the map's line
      // instead of going in two-metre steps.
      let rim = false;
      if (cliffy(t) && gi >= step && gj >= step && gi + step < g.W && gj + step < g.H) {
        // (the last two are the corners the triangles' long edges join it to)
        for (const n of [k - step, k + step, k - step * g.W, k + step * g.W, k - step * g.W + step, k + step * g.W - step]) if ((g.onLand[n] === 1) !== onLand && cliffy(g.type[n])) rim = true;
        if (rim) {
          const s = shore(k), dx = shore(k + 2) - shore(k - 2), dz = shore(k + 2 * g.W) - shore(k - 2 * g.W), l = Math.hypot(dx, dz);
          const go = onLand ? s - 0.3 : Math.max(0, s + 0.5);
          if (l > 0.3 && Math.abs(go) < 3.2) { px -= dx / l * go; pz -= dz / l * go; }
        }
      }
      pos[v * 3] = px; pos[v * 3 + 1] = y; pos[v * 3 + 2] = pz;
      // steepness from the neighbours: cliffs are rock
      let steep = 0;
      for (const [a, b] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const ii = Math.min(g.W - 1, Math.max(0, gi + a)), jj = Math.min(g.H - 1, Math.max(0, gj + b)), kk = jj * g.W + ii;
        if (g.onLand[kk] === g.onLand[k]) steep = Math.max(steep, Math.abs(g.h[kk] - y) / (step * RES));
      }
      // how thick the snow lies here: drifts, thin patches, and none on the trodden or steep bits
      const nse = Math.sin(px * 0.21 + pz * 0.13) + Math.sin(px * 0.09 - pz * 0.17 + 1.7) + 0.7 * Math.sin(px * 0.47 + 2 * Math.sin(pz * 0.31));
      const lie = (0.95 - 0.55 * smooth(1.35, 2.3, nse)) * (1 - 0.72 * under[v]);
      const snowy = (k2) => c.lerp(tmp.copy(SNOW).offsetHSL(0, 0, nse * 0.008), k2);
      if (t === T.SEA || (t === T.PIER && g.seaUnder[k])) {
        c.copy(cols.seabed).lerp(cols.deep, Math.min(1, Math.max(0, (-y - 0.8) / 2.6)));
      } else if (t === T.BEACH) {
        c.copy(cols.sand).lerp(cols.wetsand, Math.max(0, Math.min(1, (0.1 - y) / 0.6)));
      } else if (t === T.PARK) { c.copy(cols.park); snowy(lie); }
      else if (t === T.PIER) c.copy(cols.quay);
      else if (t === T.POND) c.copy(cols.seabed);
      else if (inPoly(g.cx(gi), g.cz(gj), DOCKS) && g.dSea[k] < 70) { c.copy(cols.concrete); snowy(0.3 * smooth(-0.6, 1.4, nse)); }
      else { c.copy(cols.grass); snowy(lie); if (paved[v]) c.lerp(cols.paving, paved[v] * (1 - 0.2 * smooth(0.6, 2, nse))); }
      if (steep > 0.6 && t !== T.PIER) c.lerp(cols.rock, Math.min(1, (steep - 0.6) * 1.2));
      if (rim) c.lerp(cols.rock, onLand ? 0.75 : 0.9);
      // a little variety so big lawns don't look flat
      const n = (Math.sin(gi * 0.13 + gj * 0.07) + Math.sin(gi * 0.05 - gj * 0.11)) * 0.01;
      tmp.copy(c).offsetHSL(0, 0, n);
      colr[v * 3] = tmp.r; colr[v * 3 + 1] = tmp.g; colr[v * 3 + 2] = tmp.b;
    }
    const idx = [];
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, cc = a + nx, d = cc + 1;
      idx.push(a, cc, b, b, cc, d);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colr, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    // cut into tiles that share the vertices, so off-screen ground is skipped
    const T_N = 40;
    for (let j0 = 0; j0 < nz - 1; j0 += T_N) for (let i0 = 0; i0 < nx - 1; i0 += T_N) {
      const sub = [];
      let lo = Infinity, hi = -Infinity;
      for (let j = j0; j < Math.min(nz - 1, j0 + T_N); j++) for (let i = i0; i < Math.min(nx - 1, i0 + T_N); i++) {
        const a = j * nx + i, b = a + 1, cc = a + nx, d = cc + 1;
        sub.push(a, cc, b, b, cc, d);
        lo = Math.min(lo, pos[a * 3 + 1]); hi = Math.max(hi, pos[a * 3 + 1]);
      }
      const tg = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'color']) tg.setAttribute(k, geo.attributes[k]);
      tg.setIndex(sub);
      const a0 = j0 * nx + i0, a1 = Math.min(nz - 1, j0 + T_N) * nx + Math.min(nx - 1, i0 + T_N);
      const cx = (pos[a0 * 3] + pos[a1 * 3]) / 2, cz = (pos[a0 * 3 + 2] + pos[a1 * 3 + 2]) / 2;
      const r = Math.hypot(pos[a1 * 3] - pos[a0 * 3], pos[a1 * 3 + 2] - pos[a0 * 3 + 2], hi - lo) / 2 + 1;
      tg.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, (lo + hi) / 2, cz), r);
      const ground = new THREE.Mesh(tg, VC);
      ground.receiveShadow = true;
      scene.add(ground);
    }
    // the sea floor beyond the map edges
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(5000, 5000), mat(C.deep));
    skirt.rotation.x = -Math.PI / 2; skirt.position.y = -4.6;
    scene.add(skirt);
  }

  await rest(0.2);
  // ---------- sea ----------
  const waterTex = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(160,215,245,0.9)'; c.lineWidth = 3; c.lineCap = 'round';
    for (let i = 0; i < 10; i++) for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      const yy = (i * 37) % h + oy, xx = (i * 53) % w + ox;
      c.beginPath(); c.moveTo(xx, yy); c.quadraticCurveTo(xx + 10, yy - 6, xx + 22, yy); c.stroke();
    }
  }, 300, 300);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), texMat(waterTex, { color: '#4fb0e6', transparent: true, opacity: 0.8, depthWrite: false }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = WATER_Y; sea.renderOrder = 1; sea.receiveShadow = true;
  scene.add(sea);
  updaters.push((dt, t) => { waterTex.offset.set(t * 0.004, t * 0.0025); });

  // ---------- roads, pavements and paths ----------
  {
    const pave = new Merger(), paths = new Merger(), tar = new Merger(), marks = new Merger(), kerb = new Merger();
    const furn = new Chunks(50), R = rng(23);
    const nodeW = new Map(), nodeTar = new Set();
    for (const r of MAP.roads) {
      const pts = r.n.map((i) => MAP.nodes[i]);
      const cobbled = SHOP_STREETS.has(r.name) && r.w < 8;
      ribbon(pave, g, pts, r.w + 1.2, 0.05, C.pave);
      ribbon(kerb, g, pts, r.w - 1.2, 0.065, C.kerb);
      ribbon(tar, g, pts, r.w - 1.6, 0.08, cobbled ? C.cobble : C.tarmac);
      streetThings(furn, g, r, pts, cobbled, marks, R);
      for (const i of [r.n[0], r.n[r.n.length - 1]]) nodeW.set(i, Math.max(nodeW.get(i) || 0, r.w));
      for (const i of r.n.slice(1, -1)) nodeW.set(i, Math.max(nodeW.get(i) || 0, r.w));
      if (!cobbled) for (const i of r.n) nodeTar.add(i);
      if (r.w >= 7 && !cobbled) {
        // dashed centre line
        const L = pathLength(pts);
        for (let s = 2; s + 1.6 < L; s += 4.5) {
          const a = along(pts, s), b = along(pts, s + 1.6);
          ribbon(marks, g, [[a.x, a.z], [b.x, b.z]], 0.18, 0.1, C.line, { step: 4 });
        }
      }
    }
    for (const [i, w] of nodeW) {
      const [x, z] = MAP.nodes[i];
      disc(pave, g, x, z, w / 2 + 0.6, 0.05, C.pave);
      disc(kerb, g, x, z, w / 2 - 0.6, 0.065, C.kerb);
      disc(tar, g, x, z, w / 2 - 0.8, 0.08, nodeTar.has(i) ? C.tarmac : C.cobble);
    }
    for (const p of PATHS) if (!p.pier) ribbon(paths, g, p.pts, 2.6, 0.06, C.path);
    scene.add(layer(pave, 1), layer(paths, 2), layer(kerb, 2), layer(tar, 3), layer(marks, 4));
    updaters.push(nearOnly(furn.addTo(scene), 100));
  }

  await rest(0.3);
  // ---------- piers, quays and pontoons ----------
  {
    const M = new Merger(160), deck = new Merger(), R2 = rng(71), berthed = new Merger(160);
    const shapeOf = (pts) => { const s = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z))); return s; };
    for (const p of MAP.piers) {
      if (p.closed) {
        const geo = new THREE.ExtrudeGeometry(shapeOf(p.pts), { depth: PIER_Y + 3.5, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -3.5, 0).toNonIndexed();
        M.add(geo, C.quay);
        // bollards round the edge
        for (let i = 0; i < p.pts.length - 1; i += 2) M.cyl(0.18, 0.22, 0.6, '#3a3d44', p.pts[i][0], PIER_Y, p.pts[i][1], 8);
        // weed and wet stone along the waterline, iron ladders, life rings and fishing gear
        for (let i = 0; i < p.pts.length - 1; i++) {
          const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1], len = Math.hypot(bx - ax, bz - az);
          if (len < 1) continue;
          const ry = Math.atan2(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2, ux = (bx - ax) / len, uz = (bz - az) / len;
          // outward normal (try both sides, keep the one over water)
          let nx = uz, nz = -ux;
          const kk = g.idx(mx + nx * 2, mz + nz * 2);
          if (kk < 0 || g.type[kk] !== T.SEA) { nx = -nx; nz = -nz; }
          M.box(0.12, 0.7, len, '#2f4a2a', mx + nx * 0.04, WATER_Y - 0.2, mz + nz * 0.04, ry);
          M.box(0.1, 0.25, len, '#55543f', mx + nx * 0.03, WATER_Y + 0.5, mz + nz * 0.03, ry);
          M.box(0.08, 0.06, len, '#d8d4c8', mx, PIER_Y, mz, ry);                     // white edge line
          for (let d = 5; d < len - 3; d += 14) {
            const x = ax + ux * d, z = az + uz * d;
            if (i % 2 === 0) {
              // ladder down the wall
              for (const o of [-0.3, 0.3]) M.box(0.06, PIER_Y - WATER_Y + 1.2, 0.06, '#2b2e33', x + uz * o + nx * 0.08, WATER_Y - 0.7, z - ux * o + nz * 0.08);
              for (let r = WATER_Y - 0.4; r < PIER_Y; r += 0.3) M.box(0.04, 0.04, 0.6, '#2b2e33', x + nx * 0.1, r, z + nz * 0.1, ry);
            } else {
              // life ring on a post
              M.box(0.12, 1.3, 0.12, '#1f4f8a', x - nx * 0.8, PIER_Y, z - nz * 0.8);
              M.add(U.torus(0.3), '#ff7a2e', x - nx * 0.8 + nx * 0.1, PIER_Y + 1.0, z - nz * 0.8 + nz * 0.1, [0, ry + Math.PI / 2, 0], [0.32, 0.32, 0.32]);
            }
            // lobster pots and fish crates stacked further in
            const cx = x - nx * 2.2, cz = z - nz * 2.2;
            if ((i + Math.floor(d)) % 3 === 0) {
              for (let q = 0; q < 3; q++) M.box(0.8, 0.5, 0.6, ['#2f7fd6', '#e8a33b', '#16a37f'][q], cx + ux * q * 0.85, PIER_Y, cz + uz * q * 0.85, ry);
              M.box(0.8, 0.5, 0.6, '#2f7fd6', cx + ux * 0.4, PIER_Y + 0.5, cz + uz * 0.4, ry);
            } else if ((i + Math.floor(d)) % 3 === 1) {
              for (let q = 0; q < 2; q++) { M.box(0.9, 0.55, 0.7, '#3f4a3a', cx + ux * q, PIER_Y, cz + uz * q, ry); M.box(0.92, 0.04, 0.72, '#e8a33b', cx + ux * q, PIER_Y + 0.55, cz + uz * q, ry); }
            }
          }
        }
        // navigation light at the far end: green on the pier, red on the quays
        {
          let far = p.pts[0], best = -1;
          for (const q of p.pts) { const k2 = g.idx(q[0], q[1]); const dl = k2 >= 0 ? g.dLand[k2] : 0; if (dl > best) { best = dl; far = q; } }
          const col = p.name.includes('Prince') ? '#1fae5a' : '#d63a3a';
          M.cyl(0.25, 0.3, 3.2, col, far[0], PIER_Y, far[1], 10);
          M.cyl(0.35, 0.35, 0.12, '#2b2e33', far[0], PIER_Y + 3.2, far[1], 10);
          M.sph(0.22, '#fff6c8', far[0], PIER_Y + 3.45, far[1], 1, 1.2, 1, 10, 8);
        }
      } else {
        // a floating pontoon: deck boards on grey floats, tall piles holding it in place,
        // finger berths off one side with boats tied up alongside
        const L = pathLength(p.pts), FY = WATER_Y + 0.32;
        for (let s = 0; s < L; s += 2) {
          const a = along(p.pts, s), b = along(p.pts, Math.min(L, s + 2)), len = Math.hypot(b.x - a.x, b.z - a.z);
          if (len < 0.2) continue;
          const ry = Math.atan2(b.x - a.x, b.z - a.z), mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
          M.box(2.6, 0.38, len - 0.06, '#9aa0a6', mx, FY - 0.4, mz, ry);       // floats
          M.box(2.7, 0.1, len - 0.1, '#a77b52', mx, FY, mz, ry);                // deck boards
          M.box(0.12, 0.14, len, '#7a5638', mx + Math.cos(ry) * 1.35, FY + 0.05, mz - Math.sin(ry) * 1.35, ry);
          M.box(0.12, 0.14, len, '#7a5638', mx - Math.cos(ry) * 1.35, FY + 0.05, mz + Math.sin(ry) * 1.35, ry);
        }
        for (let s = 1; s < L; s += 7) {
          const a = along(p.pts, s), dl = Math.hypot(a.dx, a.dz) || 1, nx = a.dz / dl, nz = -a.dx / dl;
          const side = (Math.floor(s / 7) % 2) ? 1 : -1;
          // a pile with a white cap
          M.cyl(0.22, 0.22, 5.2, '#5b4a3a', a.x + nx * 1.7 * side, -3, a.z + nz * 1.7 * side, 8);
          M.cyl(0.25, 0.25, 0.2, '#f4f1e8', a.x + nx * 1.7 * side, 2.2, a.z + nz * 1.7 * side, 8);
          // cleats
          M.box(0.5, 0.1, 0.14, '#33363c', a.x + nx * 1.15, FY + 0.12, a.z + nz * 1.15, Math.atan2(a.dx, a.dz));
          M.box(0.5, 0.1, 0.14, '#33363c', a.x - nx * 1.15, FY + 0.12, a.z - nz * 1.15, Math.atan2(a.dx, a.dz));
        }
        for (let s = 4; s < L - 3; s += 9) {
          // finger berth sticking out sideways
          const a = along(p.pts, s), dl = Math.hypot(a.dx, a.dz) || 1, nx = a.dz / dl, nz = -a.dx / dl, side = 1;
          const fx = a.x + nx * 4 * side, fz = a.z + nz * 4 * side;
          const k = g.idx(fx, fz);
          if (k < 0 || g.type[k] !== T.SEA) continue;
          const ry = Math.atan2(nx, nz);
          M.box(1.2, 0.36, 5.4, '#9aa0a6', fx, FY - 0.4, fz, ry);
          M.box(1.3, 0.1, 5.4, '#a77b52', fx, FY, fz, ry);
          // and boats either side of it
          for (const sd of [-1, 1]) {
            const out = 2.6, bx = fx + (a.dx / dl) * 3.2 * sd + nx * out, bz = fz + (a.dz / dl) * 3.2 * sd + nz * out, kb = g.idx(bx, bz);
            if (kb < 0 || g.type[kb] !== T.SEA || R2() < 0.25) continue;
            const kind = ['yacht', 'launch', 'yacht', 'launch', 'yacht', 'dinghy'][Math.floor(R2() * 6)];
            berthed.merge(makeBoat(kind, ['#ffffff', '#1f3f66', '#f4f1e8', '#d64545', '#2f7fd6', '#16a37f'][Math.floor(R2() * 6)], R2()), bx, WATER_Y, bz, ry + (R2() < 0.5 ? 0 : Math.PI));
          }
        }
      }
    }
    for (const p of PATHS) if (p.pier) {
      // where a pier path crosses open water, give it a wooden walkway too
      const L = pathLength(p.pts);
      for (let s = 0; s < L; s += 1.5) {
        const a = along(p.pts, s);
        const k = g.idx(a.x, a.z);
        if (k >= 0 && g.seaUnder[k]) { const b = along(p.pts, Math.min(L, s + 1.6)); ribbon(deck, g, [[a.x, a.z], [b.x, b.z]], 3, 0.005, '#b0875c', { pier: true, step: 2 }); }
      }
    }
    deck.add(new THREE.BoxGeometry(0.01, 0.01, 0.01).toNonIndexed(), '#000000');
    scene.add(M.mesh(), layer(deck, 1), berthed.mesh());
  }

  await rest(0.4);
  // ---------- houses ----------
  {
    const ch = new Chunks(), near = new Chunks(50), signs = [];
    const R = rng(5);
    for (const h of houses) {
      const M = ch.at(h.x, h.z), D = near.at(h.x, h.z);
      // sit on the lowest corner, and run the walls down out of sight
      const c = Math.cos(h.rot), s = Math.sin(h.rot);
      let base = Infinity;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = h.x + (a * h.w / 2) * c + (b * h.d / 2) * s, z = h.z - (a * h.w / 2) * s + (b * h.d / 2) * c;
        base = Math.min(base, g.groundAt(x, z));
      }
      M.push(h.x, base, h.z, h.rot); D.push(h.x, base, h.z, h.rot);
      house(M, h, R, D);
      M.pop(); D.pop();
      if (h.shop) signs.push({ h, base });
    }
    ch.addTo(scene);
    updaters.push(nearOnly(near.addTo(scene), 95));
    scene.add(shopSigns(signs));
  }

  await rest(0.7);
  // ---------- parked cars ----------
  {
    const ch = new Chunks(50);
    const PAINT = ['#d64545', '#2f7fd6', '#f4f1e8', '#2b2e33', '#16a37f', '#f0c22c', '#9aa0a6', '#7a5ec9'];
    for (const c of W.cars) {
      const M = ch.at(c.x, c.z), y = g.groundAt(c.x, c.z) - 0.05, col = PAINT[c.c], tall = c.seed > 0.7;
      M.push(c.x, y, c.z, c.rot);
      M.box(1.75, 0.65, 4.0, col, 0, 0.3, 0);                                   // body
      M.add(U.box(), col, 0, 0.95, -0.25, null, [1.55, tall ? 0.75 : 0.6, tall ? 2.6 : 2.1]);   // cabin
      M.add(U.box(), '#2b3440', 0, 1.0, -0.25, null, [1.58, tall ? 0.55 : 0.42, tall ? 2.45 : 1.95]);   // windows all round
      M.box(1.5, 0.08, tall ? 2.5 : 2.0, '#ffffff', 0, tall ? 1.7 : 1.55, -0.25);  // snow on the roof
      for (const [sx, sz] of [[-0.82, 1.3], [0.82, 1.3], [-0.82, -1.3], [0.82, -1.3]]) M.add(U.cyl(10), '#1a1a1e', sx, 0.32, sz, [0, 0, Math.PI / 2], [0.32, 0.22, 0.32]);
      for (const sx of [-0.6, 0.6]) { M.box(0.32, 0.18, 0.05, '#fff6c8', sx, 0.62, 2.0); M.box(0.3, 0.16, 0.05, '#d6283c', sx, 0.62, -2.0); }
      M.box(0.6, 0.14, 0.05, '#f4f1e8', 0, 0.42, 2.01); M.box(0.6, 0.14, 0.05, '#f2c230', 0, 0.42, -2.01);   // number plates
      M.box(1.7, 0.1, 0.12, '#3a3d44', 0, 0.3, 2.02); M.box(1.7, 0.1, 0.12, '#3a3d44', 0, 0.3, -2.02);   // bumpers
      M.pop();
    }
    updaters.push(nearOnly(ch.addTo(scene), 140));
  }


  scene.add(...treeMeshes(g, trees));

  // ---------- hedge round the map edge ----------
  {
    const M = new Merger(); M.snowOn = SNOWY;
    const edge = (x, z) => g.typeAt(x, z) !== T.SEA && g.typeAt(x, z) !== T.BEACH;
    const run = (x0, z0, x1, z1) => {
      const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 3);
      for (let i = 0; i < n; i++) {
        const x = x0 + (x1 - x0) * (i + 0.5) / n, z = z0 + (z1 - z0) * (i + 0.5) / n;
        if (!edge(x, z) || g.typeAt(x, z) === T.ROAD) continue;
        M.box(Math.abs(x1 - x0) > 1 ? 3.2 : 2.4, 2.2 + Math.sin(i * 1.7) * 0.3, Math.abs(x1 - x0) > 1 ? 2.4 : 3.2, i % 2 ? '#4f9a45' : '#57a64c', x, g.groundAt(x, z) - 0.3, z);
      }
    };
    run(g.x0 + 1.5, g.z0 + 1.5, g.x1 - 1.5, g.z0 + 1.5);
    run(g.x0 + 1.5, g.z1 - 1.5, g.x1 - 1.5, g.z1 - 1.5);
    run(g.x0 + 1.5, g.z0 + 1.5, g.x0 + 1.5, g.z1 - 1.5);
    run(g.x1 - 1.5, g.z0 + 1.5, g.x1 - 1.5, g.z1 - 1.5);
    scene.add(M.mesh());
  }

  await rest(0.75);
  // ---------- far shores: Flushing across the harbour, the Roseland across the bay ----------
  scene.add(farShores());

  // ---------- countryside beyond the western edge; roads out of town shut by snow ----------
  for (const e of countryside(scene, MAP, g, updaters)) {
    const M = new Merger(), [dx, dz] = e.dir, px = -dz, pz = dx, a = Math.atan2(dx, dz);
    const bx = e.x - dx * 3, bz = e.z - dz * 3, y = g.groundAt(bx, bz);
    // a drift of snow across the road with a barrier and a sign in front of it
    for (let k = -3; k <= 3; k++) M.sph(1.6, '#ffffff', bx + px * k * e.w / 6 + dx * 1.2, y - 0.4, bz + pz * k * e.w / 6 + dz * 1.2, 1, 0.8 + (k & 1) * 0.25, 1, 10, 6);
    M.box(e.w, 0.25, 0.12, '#f4f1e8', bx, y + 1.15, bz, a + Math.PI / 2);
    for (let k = -2; k <= 2; k++) M.box(e.w / 5 * 0.5, 0.26, 0.13, '#d6283c', bx + px * k * e.w / 5, y + 1.15, bz + pz * k * e.w / 5, a + Math.PI / 2);
    for (const sx of [-1, 1]) M.box(0.12, 1.15, 0.12, '#f4f1e8', bx + px * sx * e.w * 0.45, y, bz + pz * sx * e.w * 0.45);
    M.cyl(0.07, 0.07, 1.6, '#f4f1e8', bx + px * (e.w / 2 + 0.6), y, bz + pz * (e.w / 2 + 0.6), 6);
    scene.add(M.mesh());
    const sign = fingerArm('Road closed: snow!');
    sign.scale.set(1.3, 1.6, 1);
    sign.position.set(bx - dx * 0.1, y + 1.7, bz - dz * 0.1); sign.rotation.y = a + Math.PI;
    scene.add(sign);
    // a fingerpost to the places down the road
    const fx = bx + px * (e.w / 2 + 0.6), fz = bz + pz * (e.w / 2 + 0.6);
    e.places.forEach((t, i) => {
      const arm = fingerArm(t); arm.position.set(fx + dx * 0.05, y + 2.0 - i * 0.32, fz + dz * 0.05);
      arm.rotation.y = a + (i ? 0.5 : -0.5) + Math.PI / 2; arm.translateX(0.7); scene.add(arm);
    });
  }

  // ---------- Christmas lights over the shopping streets ----------
  updaters.push(christmasLights(scene, MAP, g));

  await rest(0.8);
  // ---------- landmarks ----------
  const lm = buildLandmarks(scene, W);
  updaters.push(lm.update);

  return {
    ...lm,
    update(dt, t, focus) { for (const u of updaters) u(dt, t, focus); },
  };
}

// A line beside a road: the points moved sideways by off (+ is the left side).
function offsetLine(pts, off) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    return [p[0] - dz / l * off, p[1] + dx / l * off];
  });
}
const SHOPPY = new Set([...SHOP_STREETS, 'Killigrew Street']);
// Things along a road: double yellow lines and zebra crossings painted on it, and on the
// pavements lamp posts, benches, bins, planters, post boxes and bike racks.
function streetThings(F, g, r, pts, cobbled, marks, R) {
  const L = pathLength(pts), shop = SHOPPY.has(r.name), sea = SEAFRONT.has(r.name);
  if (L < 8) return;
  const edge = (r.w - 1.6) / 2;
  // double yellow lines along the kerbs of the town streets
  // (they stop short of the junctions at each end)
  if (!cobbled && (shop || r.w >= 7) && !sea && L > r.w * 2 + 4) {
    const mid = [];
    for (let s = r.w; s <= L - r.w; s += 2) { const a = along(pts, s); mid.push([a.x, a.z]); }
    for (const sd of [-1, 1]) for (const o of [0.25, 0.45]) ribbon(marks, g, offsetLine(mid, sd * (edge - o)), 0.1, 0.1, C.yellow, { step: 3 });
  }
  // a zebra crossing half way along the bigger roads, with flashing beacons
  if (r.w >= 7 && !cobbled && L > 50) {
    const m = along(pts, L / 2), ml = Math.hypot(m.dx, m.dz) || 1, ux = m.dx / ml, uz = m.dz / ml;
    for (let k = -3; k <= 3; k++) {
      const cx = m.x - uz * k * (edge * 2 / 7.5), cz = m.z + ux * k * (edge * 2 / 7.5);
      ribbon(marks, g, [[cx - ux * 1.3, cz - uz * 1.3], [cx + ux * 1.3, cz + uz * 1.3]], edge * 2 / 15, 0.1, C.line, { step: 3 });
    }
    for (const sd of [-1, 1]) {
      const bx = m.x - uz * sd * (edge + 0.5) + ux * 1.6, bz = m.z + ux * sd * (edge + 0.5) + uz * 1.6, by = g.heightAt(bx, bz), M = F.at(bx, bz);
      for (let k = 0; k < 6; k++) M.cyl(0.06, 0.06, 0.45, k % 2 ? '#1e1e24' : '#f4f1e8', bx, by + k * 0.45, bz, 6);
      M.sph(0.22, '#ff9a1f', bx, by + 2.85, bz, 1, 1, 1, 10, 8);
    }
  }
  // the pavement, a little in from the kerb on each side
  const spot = (s, sd) => {
    const a = along(pts, s), l = Math.hypot(a.dx, a.dz) || 1, ux = a.dx / l, uz = a.dz / l, o = edge + 0.75;
    const x = a.x - uz * sd * o, z = a.z + ux * sd * o;
    if (g.typeAt(x, z) === T.SEA) return null;
    const k = g.idx(x, z);
    if (k < 0 || g.blocked[k] === 1) return null;
    return { x, z, y: g.heightAt(x, z), ry: Math.atan2(ux, uz) + (sd > 0 ? Math.PI / 2 : -Math.PI / 2) };
  };
  // lamp posts down every street that isn't on the seafront (that has its own)
  if (!sea) for (let s = 6 + R() * 10, sd = 1; s < L - 4; s += 32, sd = -sd) {
    const p = spot(s, sd); if (!p) continue;
    const M = F.at(p.x, p.z);
    M.push(p.x, p.y, p.z, p.ry);
    M.cyl(0.1, 0.14, 4.2, '#1f2a33', 0, 0, 0, 6); M.box(0.08, 0.08, 0.7, '#1f2a33', 0, 4.1, -0.3);
    M.box(0.32, 0.18, 0.4, '#1f2a33', 0, 3.95, -0.6); M.box(0.26, 0.06, 0.32, '#fff1b8', 0, 3.92, -0.6);
    M.pop();
  }
  if (!shop) return;
  // shopping streets: something every dozen metres, alternating sides
  const kinds = ['bench', 'bin', 'planter', 'bench', 'bin', 'post', 'bikes', 'planter'];
  for (let s = 5 + R() * 6, n = 0; s < L - 3; s += 11 + R() * 5, n++) {
    const p = spot(s, n % 2 ? 1 : -1); if (!p) continue;
    const M = F.at(p.x, p.z), kind = kinds[Math.floor(R() * kinds.length)];
    M.push(p.x, p.y, p.z, p.ry);
    if (kind === 'bench') {
      M.box(1.6, 0.08, 0.45, '#8a5a34', 0, 0.42, 0); M.box(1.6, 0.4, 0.06, '#8a5a34', 0, 0.55, -0.22);
      for (const sx of [-0.7, 0.7]) M.box(0.08, 0.5, 0.45, '#1f2a33', sx, 0, 0);
    } else if (kind === 'bin') {
      M.cyl(0.26, 0.22, 0.9, '#1f4d3a', 0, 0, 0, 10); M.cyl(0.28, 0.28, 0.1, '#e2b23c', 0, 0.9, 0, 10);
    } else if (kind === 'planter') {
      M.box(1.1, 0.55, 0.6, '#5a6a72', 0, 0, 0); M.box(1.0, 0.2, 0.5, '#3f8f3a', 0, 0.55, 0);
      for (let k = 0; k < 6; k++) M.sph(0.11, FLOWERS[(k + n) % FLOWERS.length], -0.38 + (k % 3) * 0.38, 0.75, (k < 3 ? -0.12 : 0.12), 1, 1, 1, 6, 4);
    } else if (kind === 'post') {
      // a red pillar box
      M.cyl(0.25, 0.25, 1.3, '#c8202e', 0, 0, 0, 12); M.dome(0.27, '#c8202e', 0, 1.3, 0, 0.6, 12);
      M.box(0.3, 0.05, 0.05, '#1e1e24', 0, 1.05, 0.25); M.cyl(0.28, 0.3, 0.1, '#1e1e24', 0, 0, 0, 12);
    } else {
      for (const sx of [-0.5, 0, 0.5]) M.add(U.torus(0.1), '#9aa3ab', sx, 0.4, 0, [0, Math.PI / 2, 0], [0.4, 0.4, 0.4]);
      M.add(U.torus(0.12), '#1e1e24', 0.25, 0.35, 0.05, [0, Math.PI / 2, 0], [0.33, 0.33, 0.33]);    // a bike leant on it
      M.add(U.torus(0.12), '#1e1e24', 0.25, 0.35, 0.75, [0, Math.PI / 2, 0], [0.33, 0.33, 0.33]);
      M.box(0.05, 0.05, 0.75, '#2f7fd6', 0.25, 0.5, 0.4);
    }
    M.pop();
  }
}

// One terraced house, front facing +z, in local space with y = 0 at its base.
// M gets the building, seen from afar; D gets the small things, drawn only up close.
const FLOWERS = ['#e0405a', '#ff8fb1', '#ffd23f', '#f6f2ea', '#b05fd0', '#ff7a3c'];
const geoCache = {};
// Christmas and trade touches on a shopfront (its own frame, front at +z = z):
// a hanging bracket sign, a garland with lights along the fascia, snow sprayed in
// the window corners, and something out on the pavement that says what it sells.
function shopExtras(D, h, w, z, R) {
  const name = SHOP_NAMES[h.sign], gx = w / 2 - 0.35;
  // bracket sign sticking out from the wall
  D.box(0.06, 0.06, 1.0, '#1e1e24', gx, 3.55, z + 0.5);
  D.box(0.04, 0.5, 0.04, '#1e1e24', gx, 3.1, z + 0.12);
  D.rod([gx, 3.15, z + 0.1], [gx, 3.55, z + 0.6], 0.02, '#1e1e24');
  D.box(0.06, 0.6, 0.7, '#f4f1e8', gx, 2.85, z + 0.62);
  D.box(0.08, 0.5, 0.6, h.shop, gx, 2.9, z + 0.62);
  // garland along the bottom of the fascia, with coloured lights
  for (let k = 0; k <= 10; k++) {
    const x = -w / 2 + 0.3 + k * (w - 0.6) / 10, sag = Math.sin((k % 5) / 5 * Math.PI) * 0.12;
    D.sph(0.11, '#2e6b3a', x, 2.45 - sag, z + 0.24, 1.3, 0.8, 0.8, 6, 4);
    D.sph(0.05, ['#ff3b4f', '#ffd23f', '#3fd2ff', '#ffffff'][k % 4], x, 2.36 - sag, z + 0.32, 1, 1, 1, 5, 3);
  }
  // snow sprayed in the lower corners of the window
  for (const [cx, sx] of [[-0.4 - (w - 1.8) / 2, 1], [-0.4 + (w - 1.8) / 2, -1]]) for (let k = 0; k < 4; k++) D.sph(0.1 + k * 0.03, '#ffffff', cx + sx * (0.08 + k * 0.13), 0.55 + (3 - k) * 0.03, z + 0.13, 1.3, 0.7, 0.3, 6, 3);
  // and out on the pavement
  const px = -w / 2 + 1.0, pz = z + 0.75;
  const FL = ['#ff3b4f', '#ffd23f', '#ff8fd0', '#ffffff', '#8a5ad6'];
  switch (name) {
    case 'Florist':
      for (let k = 0; k < 3; k++) { D.cyl(0.18, 0.15, 0.4, '#5f7d8a', px + k * 0.45, 0, pz, 8); for (let f = 0; f < 6; f++) D.sph(0.08, FL[(k + f) % 5], px + k * 0.45 + Math.cos(f) * 0.1, 0.55 + (f % 2) * 0.1, pz + Math.sin(f) * 0.1, 1, 1, 1, 5, 3); }
      for (let k = 0; k < 2; k++) D.cone(0.3, 1.1, '#2f6b3a', px + 1.6 + k * 0.6, 0, pz, 7);       // little Christmas trees for sale
      break;
    case 'Books':
      D.box(1.2, 0.7, 0.5, '#7a5536', px + 0.4, 0, pz);
      for (let k = 0; k < 9; k++) D.box(0.1, 0.32, 0.36, ['#c0392b', '#2f7fd6', '#16a37f', '#f0a21c', '#7a5ec9'][k % 5], px - 0.1 + k * 0.12, 0.7, pz);
      break;
    case 'Surf Shop':
      for (let k = 0; k < 3; k++) D.add(U.sph(10, 6), ['#ff6f3c', '#3fd2ff', '#ffe14d'][k], px + k * 0.55, 1.0, z + 0.25, [-0.15, 0, 0], [0.25, 1.0, 0.05]);
      break;
    case 'Bike Hire':
      for (let k = 0; k < 2; k++) {
        const bx = px + k * 0.9, c = k ? '#2f7fd6' : '#d64545';
        for (const wz of [-0.45, 0.45]) D.add(U.torus(0.12), '#1e1e24', bx, 0.32, pz + wz, [0, Math.PI / 2, 0], [0.3, 0.3, 0.3]);
        D.rod([bx, 0.32, pz - 0.45], [bx, 0.75, pz + 0.1], 0.03, c); D.rod([bx, 0.75, pz + 0.1], [bx, 0.32, pz + 0.45], 0.03, c);
        D.rod([bx, 0.75, pz + 0.1], [bx, 0.95, pz + 0.35], 0.03, c); D.box(0.4, 0.04, 0.04, '#1e1e24', bx, 0.95, pz + 0.35);
      }
      break;
    case 'Ice Cream':
      D.cyl(0.04, 0.04, 0.8, '#1e1e24', px, 0, pz, 5);
      D.add(U.cone(8), '#d9a35e', px, 1.4, pz, [Math.PI, 0, 0], [0.22, 0.6, 0.22]);
      D.sph(0.26, '#ff8fd0', px, 1.48, pz); D.sph(0.2, '#fff4d6', px, 1.7, pz);
      break;
    case 'Café':
      for (let k = 0; k < 2; k++) {
        const tx = px + k * 1.6;
        D.cyl(0.04, 0.06, 0.7, '#1e1e24', tx, 0, pz + 0.2, 5); D.cyl(0.35, 0.35, 0.04, '#f4f1e8', tx, 0.7, pz + 0.2, 10);
        D.cyl(0.05, 0.05, 0.1, '#ffffff', tx + 0.1, 0.74, pz + 0.2, 6);
        for (const sx of [-0.5, 0.5]) { D.box(0.32, 0.04, 0.32, '#3a8a5a', tx + sx, 0.42, pz + 0.2); D.box(0.32, 0.4, 0.04, '#3a8a5a', tx + sx, 0.42, pz + 0.2 + Math.sign(sx) * 0); }
      }
      break;
    case 'Toys':
      // a teddy bear in the window
      D.sph(0.16, '#a0703a', -0.4, 0.75, z + 0.18); D.sph(0.12, '#a0703a', -0.4, 1.0, z + 0.18);
      for (const sx of [-1, 1]) D.sph(0.045, '#a0703a', -0.4 + sx * 0.09, 1.1, z + 0.18);
      break;
    case 'Sweets':
      D.cyl(0.03, 0.03, 1.0, '#ffffff', px, 0, pz, 5);
      D.cyl(0.3, 0.3, 0.06, '#ff8fd0', px, 1.0, pz, 12); D.cyl(0.18, 0.18, 0.07, '#ffffff', px, 1.0, pz, 12); D.cyl(0.08, 0.08, 0.08, '#3fd2ff', px, 1.0, pz, 10);
      break;
    case 'Chandlery':
      D.add(U.torus(0.3), '#c9a46a', px, 0.12, pz, [Math.PI / 2, 0, 0], [0.3, 0.3, 0.3]);
      D.box(0.08, 0.9, 0.08, '#2b2e33', px + 0.9, 0, pz); D.box(0.6, 0.08, 0.08, '#2b2e33', px + 0.9, 0.75, pz);
      D.add(U.torus(0.15), '#2b2e33', px + 0.9, 0.12, pz, [0, 0, Math.PI / 2], [0.3, 0.3, 0.3]);
      break;
    case 'Gallery':
      D.rod([px, 0, pz], [px + 0.1, 1.4, pz - 0.15], 0.03, '#a0703a'); D.rod([px + 0.6, 0, pz], [px + 0.5, 1.4, pz - 0.15], 0.03, '#a0703a');
      D.box(0.7, 0.55, 0.04, '#f4f1e8', px + 0.3, 0.8, pz - 0.08); D.box(0.6, 0.2, 0.05, '#3fa7e0', px + 0.3, 0.85, pz - 0.07); D.box(0.6, 0.15, 0.05, '#f1dc9e', px + 0.3, 0.85, pz - 0.06);
      break;
    case 'Fish & Chips':
      D.box(0.8, 0.35, 0.04, '#3fa7e0', gx, 2.25, z + 0.62); D.cone(0.15, 0.2, '#3fa7e0', gx, 2.3, z + 0.62 + 0.45, 3);
      break;
    default:
      for (let k = 0; k < 2; k++) D.box(0.6, 0.35, 0.45, '#b0875c', px + k * 0.7, 0, pz);                       // crates of goods
      for (let k = 0; k < 6; k++) D.sph(0.09, FL[(k + h.sign) % 5], px + (k % 3) * 0.2 + Math.floor(k / 3) * 0.7 - 0.2, 0.42, pz, 1, 1, 1, 5, 3);
  }
}

const awningGeo = () => geoCache.awning || (geoCache.awning = new THREE.CylinderGeometry(1, 1, 1, 3, 1, false, 0, Math.PI / 2).rotateZ(Math.PI / 2).toNonIndexed());
const wreathGeo = () => geoCache.wreath || (geoCache.wreath = new THREE.TorusGeometry(0.26, 0.08, 6, 12).toNonIndexed());
// a half disc, round side up, flat side at y = 0, depth along z
const fanGeo = () => geoCache.fan || (geoCache.fan = new THREE.CylinderGeometry(1, 1, 1, 12, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).toNonIndexed());
function house(M, h, R, D) {
  const { w, d } = h, wallH = h.h + 1.2, y0 = -1.2;
  const sea = SEAFRONT.has(h.street), grand = !!h.shop || sea || h.seed > 0.82;   // Georgian and Victorian fronts get stone dressings
  const stone = h.color === '#f7f5ef' || h.color === '#ffffff' ? '#d9d3c6' : '#f4f0e6';
  M.box(w, wallH, d, h.color, 0, y0, 0);
  M.box(w + 0.12, 0.5, d + 0.12, '#8c8578', 0, y0, 0);                  // plinth
  M.box(w + 0.2, 0.18, d + 0.2, h.trim === '#ffffff' ? '#e9e4da' : h.trim, 0, h.h - 0.18, 0); // eaves band
  const rh = Math.min(3.2, d * 0.38);
  M.gable(w + 0.5, rh, d + 0.7, h.roof, 0, h.h, 0);
  D.box(w + 0.5, 0.14, 0.22, dark(h.roof, 0.25), 0, h.h + rh - 0.06, 0);          // ridge tiles
  // snow on the roof, slipped back from the eaves by a different amount on each house
  const lie = 0.72 + (h.seed * 7.3 % 1) * 0.22, ice = '#' + SNOW.getHexString();
  M.gable(w + 0.2, rh * lie, (d + 0.7) * lie, ice, 0, h.h + rh * (1 - lie) + 0.1, 0);
  for (const side of [1, -1]) D.box(w + 0.5, 0.14, 0.16, '#3a3d44', 0, h.h - 0.08, side * (d / 2 + 0.3));   // gutters
  D.box(0.1, h.h, 0.1, '#3a3d44', (h.seed < 0.5 ? 1 : -1) * (w / 2 - 0.12), 0, d / 2 + 0.1);                 // downpipe
  if (h.chimney) {
    const cx = (h.seed < 0.5 ? -1 : 1) * (w / 2 - 0.7);
    M.box(0.8, rh + 1, 0.9, '#a7614c', cx, h.h + rh * 0.3, 0);
    D.box(0.95, 0.12, 1.05, '#8c4f3d', cx, h.h + rh * 1.3 - 0.1, 0);            // chimney cap
    M.cyl(0.13, 0.13, 0.35, '#b56a4f', cx - 0.15, h.h + rh * 1.3, 0, 6);
    M.cyl(0.13, 0.13, 0.35, '#b56a4f', cx + 0.15, h.h + rh * 1.3, 0, 6);
  }
  // a dormer in the roof of some of the bigger houses
  if ((sea && h.seed > 0.35) || (!h.shop && h.seed > 0.9)) {
    const dz = d / 2 - 0.2 - rh * 0.45;
    M.box(1.6, 1.3, 1.6, h.color, 0, h.h + rh * 0.12, dz);
    M.gable(1.9, 0.7, 1.9, h.roof, 0, h.h + rh * 0.12 + 1.3, dz);
    M.gable(1.7, 0.6, 1.62, ice, 0, h.h + rh * 0.12 + 1.46, dz);
    M.box(1.0, 0.85, 0.1, h.trim, 0, h.h + rh * 0.12 + 0.25, dz + 0.8);
    M.box(0.8, 0.7, 0.12, '#3c5f86', 0, h.h + rh * 0.12 + 0.32, dz + 0.81);
  }
  // corner quoins
  if (grand) for (const sx of [-1, 1]) for (let y = 0.2, i = 0; y < h.h - 0.6; y += 0.55, i++) D.box(i % 2 ? 0.5 : 0.32, 0.42, 0.06, stone, sx * (w / 2 - (i % 2 ? 0.25 : 0.16)), y, d / 2 + 0.03);
  const glass = '#3c5f86', frame = h.trim;
  const cols = Math.max(2, Math.round(w / 2.6)), gap = w / cols;
  const doorCol = Math.floor(cols / 2);
  // Victorian bay windows on many of the homes, and running up two floors on the seafront villas
  const bayCol = !h.shop && (sea ? h.seed < 0.7 : h.seed > 0.15 && h.seed < 0.6) && cols > 2 ? (h.seed < 0.4 ? 0 : cols - 1) : -1;
  if (bayCol >= 0) {
    const x = -w / 2 + gap * (bayCol + 0.5), bw = Math.min(gap - 0.2, 2.4), floorsUp = sea ? Math.min(2, h.floors) : 1, bh = floorsUp * 2.9 - 0.2, z = d / 2;
    M.box(bw, bh, 0.75, h.color, x, 0, z + 0.37);
    M.box(bw + 0.25, 0.22, 0.95, '#e8e2d6', x, bh, z + 0.4);                      // bay roof
    for (let f = 0; f < floorsUp; f++) {
      const y = 0.85 + f * 2.9;
      M.box(bw - 0.5, 1.5, 0.1, frame, x, y, z + 0.76);
      M.box(bw - 0.7, 1.3, 0.12, glass, x, y + 0.1, z + 0.77);
      for (const sx of [-1, 1]) M.box(0.1, 1.3, 0.45, glass, x + sx * (bw / 2 + 0.01), y + 0.1, z + 0.37);
      D.box(0.06, 1.3, 0.14, frame, x, y + 0.1, z + 0.79);
      D.box(bw - 0.3, 0.12, 0.25, '#e8e2d6', x, y - 0.06, z + 0.8);
    }
  }
  for (const side of [1, -1]) {
    const z = side * (d / 2 + 0.04);
    for (let f = 0; f < h.floors; f++) {
      const y = 0.9 + f * 2.9;
      if (f === 0 && side === 1 && h.shop) {
        // shopfront: a big window, an awning and a sign
        M.box(w - 0.4, 2.5, 0.16, h.shop, 0, 0, z);
        M.box(w - 1.8, 1.6, 0.2, '#9fd2ef', -0.4, 0.5, z);
        M.box(1.0, 2.1, 0.22, '#3a2a22', w / 2 - 1.0, 0, z);
        D.box(0.6, 1.0, 0.24, '#9fd2ef', w / 2 - 1.0, 0.9, z);                     // glass in the shop door
        M.box(w - 0.2, 0.6, 0.3, h.shop, 0, 2.5, z + side * 0.05);              // painted fascia for the sign
        M.box(w - 0.1, 0.1, 0.4, '#e9e4da', 0, 3.1, z + side * 0.05);            // cornice
        for (const px of [-w / 2 + 0.25, w / 2 - 0.25]) M.box(0.3, 2.5, 0.26, h.shop, px, 0, z);   // pilasters
        for (let k = 1; k < 4; k++) M.box(0.06, 1.6, 0.24, h.shop, -0.4 - (w - 1.8) / 2 + k * (w - 1.8) / 4, 0.5, z);
        // the window display: a shelf of goods in the shop's colours
        D.box(w - 1.9, 0.08, 0.3, '#e9e4da', -0.4, 0.5, z + 0.12);
        for (let k = 0; k < 6; k++) D.box(0.32, 0.22 + ((k * 7 + h.sign) % 3) * 0.12, 0.2, FLOWERS[(k + h.sign) % FLOWERS.length], -0.4 - (w - 2.4) / 2 + k * (w - 2.4) / 5, 0.58, z + 0.14);
        if (h.awning) {
          // a striped awning in the shop's colour
          M.add(awningGeo(), R() < 0.5 ? '#ffffff' : '#f3e3a8', 0, 1.55, z + 0.1, [0, 0, 0], [w - 0.6, 0.9, 0.9]);
          const sw = (w - 0.6) / 9;
          for (let k = 0; k < 9; k += 2) D.add(awningGeo(), h.shop, -(w - 0.6) / 2 + sw * (k + 0.5), 1.55, z + 0.1, [0, 0, 0], [sw, 0.92, 0.92]);
        }
        shopExtras(D, h, w, z, R);
        // hanging baskets either side of the sign
        if (h.seed > 0.4) for (const sx of [-1, 1]) {
          const bx = sx * (w / 2 - 0.5);
          D.box(0.05, 0.05, 0.55, '#1e1e24', bx, 3.35, z + 0.27);
          D.sph(0.28, '#3f8f3a', bx, 2.95, z + 0.5, 1, 0.75, 1, 8, 6);
          for (let k = 0; k < 5; k++) D.sph(0.09, FLOWERS[(k + h.sign) % FLOWERS.length], bx + Math.cos(k * 1.3) * 0.22, 2.97 + (k % 2) * 0.1, z + 0.5 + Math.sin(k * 1.3) * 0.22, 1, 1, 1, 6, 4);
        }
        // an A-board out on the pavement
        if (h.seed < 0.35) for (const s2 of [-1, 1]) {
          D.add(U.box(), '#1e1e24', w / 2 - 2.2, 0, z + 0.95 + s2 * 0.18, [s2 * 0.25, 0, 0], [0.62, 0.9, 0.05]);
          D.add(U.box(), '#f4f1e8', w / 2 - 2.2, 0.25, z + 0.95 + s2 * 0.21, [s2 * 0.25, 0, 0], [0.48, 0.45, 0.04]);
        }
        continue;
      }
      for (let i = 0; i < cols; i++) {
        const x = -w / 2 + gap * (i + 0.5);
        if (f === 0 && side === 1 && i === doorCol) {
          M.box(1.05, 2.15, 0.14, h.door, x, 0, z);                       // door
          M.box(1.4, 0.12, 0.3, frame, x, 2.15, z);
          // fanlight over the door: glass in a painted frame with glazing bars fanning out
          D.add(fanGeo(), frame, x, 2.27, z + 0.03, null, [0.6, 0.5, 0.12]);
          D.add(fanGeo(), '#bfe2f2', x, 2.3, z + 0.06, null, [0.48, 0.4, 0.12]);
          for (let k = 1; k < 4; k++) { const a = k / 4 * Math.PI; D.rod([x, 2.3, z + 0.13], [x + Math.cos(a) * 0.46, 2.3 + Math.sin(a) * 0.38, z + 0.13], 0.018, frame); }
          D.box(1.6, 0.16, 0.6, '#b7b0a3', x, 0, z + 0.3);                          // doorstep
          D.sph(0.05, '#e2b23c', x + 0.35, 1.05, z + 0.1, 1, 1, 1, 6, 4);           // door knob
          D.box(0.3, 0.06, 0.04, '#e2b23c', x, 1.45, z + 0.09);                     // letterbox
          if (h.seed > 0.55) M.add(wreathGeo(), '#2e7d3a', x, 1.55, z + side * 0.1);
          if (h.seed > 0.55) for (let k = 0; k < 3; k++) D.sph(0.05, '#d8303c', x - 0.15 + k * 0.15, 1.38 + (k % 2) * 0.05, z + 0.2, 1, 1, 1, 6, 4);   // berries on the wreath
          continue;
        }
        if (f < (sea ? 2 : 1) && side === 1 && i === bayCol) continue;
        M.box(1.05, 1.45, 0.12, frame, x, y, z);
        M.box(0.82, 1.22, 0.16, glass, x, y + 0.11, z);
        if (side === 1) { M.box(0.05, 1.22, 0.18, frame, x, y + 0.11, z); M.box(0.82, 0.06, 0.18, frame, x, y + 0.7, z); }   // sash bars
        M.box(1.2, 0.12, 0.22, '#e8e2d6', x, y - 0.05, z);                // sill
        if (side !== 1) continue;
        // stone lintels with a keystone over the grander windows
        if (grand) { D.box(1.3, 0.2, 0.12, stone, x, y + 1.47, z + 0.04); D.box(0.22, 0.3, 0.16, stone, x, y + 1.43, z + 0.05); }
        // window boxes full of flowers
        if (!h.shop && (h.seed * 7 + i + f) % 3 < 1.1 && f < 2) {
          D.box(1.0, 0.24, 0.3, f ? '#ffffff' : '#6b4a30', x, y - 0.32, z + 0.17);
          for (let k = 0; k < 4; k++) D.sph(0.1, FLOWERS[(k + i + Math.floor(h.seed * 10)) % FLOWERS.length], x - 0.36 + k * 0.24, y - 0.05, z + 0.2, 1, 0.9, 1, 6, 4);
        }
      }
      // a stone band between the floors
      if (grand && side === 1 && f > 0) D.box(w + 0.04, 0.16, 0.1, stone, 0, f * 2.9 + 0.2, z + 0.02);
    }
  }
  if (!h.shop) homeFront(D, h, -w / 2 + gap * (doorCol + 0.5), gap, R);
}

// The front of a home: a garden wall, railings or hedge along the pavement with a
// gap at the gate, a path to the door, bins and pots, and Christmas decorations.
function homeFront(D, h, doorX, gap, R) {
  const { w, d } = h, z = d / 2, gz = z + (h.row ? 1.6 : 1.7), s = h.seed;
  if (!h.row) {
    const kind = Math.floor(s * 97) % 4;                       // wall, railings, hedge, picket fence
    const segs = [[-w / 2, doorX - 0.6], [doorX + 0.6, w / 2]];
    for (const [a, b] of segs) {
      const L = b - a, mx = (a + b) / 2;
      if (L < 0.2) continue;
      if (kind === 0) { D.box(L, 0.55, 0.3, '#b8a58a', mx, 0, gz); D.box(L + 0.04, 0.08, 0.36, '#d6cdb8', mx, 0.55, gz); }
      else if (kind === 1) {
        D.box(L, 0.35, 0.28, '#b8a58a', mx, 0, gz);
        D.box(L, 0.05, 0.05, '#1e1e24', mx, 0.95, gz);
        for (let x = a + 0.1; x < b; x += 0.18) D.box(0.03, 0.62, 0.03, '#1e1e24', x, 0.35, gz);
      } else if (kind === 2) D.box(L, 0.95, 0.6, '#3f7a35', mx, 0, gz);
      else {
        for (let x = a + 0.08; x < b; x += 0.16) D.box(0.08, 0.7, 0.03, '#f4f1e8', x, 0, gz);
        D.box(L, 0.06, 0.03, '#f4f1e8', mx, 0.45, gz - 0.03);
      }
    }
    // gate posts and a gate, swung open
    for (const sx of [-0.6, 0.6]) D.box(0.22, 0.9, 0.22, kind === 2 ? '#3f7a35' : '#b8a58a', doorX + sx, 0, gz);
    D.add(U.box(), kind === 3 ? '#f4f1e8' : '#1e1e24', doorX - 0.5, 0.1, gz - 0.45, [0, 1.3, 0], [1.0, 0.65, 0.04]);
    // path up to the door
    for (let t = 0.3; t < gz - z; t += 0.5) D.box(0.9, 0.04, 0.42, (Math.round(t * 2) % 2) ? '#c9c1b2' : '#bdb4a3', doorX, -0.02, z + t);
  }
  // wheelie bins, pots either side of the door
  const bx = (s < 0.5 ? 1 : -1) * (w / 2 - 0.55);
  if (Math.abs(bx - doorX) > 1.3) for (let k = 0; k < 2; k++) {
    const c = ['#2f6b3a', '#2b2e33', '#2f7fd6'][(k + Math.floor(s * 10)) % 3], x = bx - Math.sign(bx) * k * 0.7;
    D.box(0.58, 1.0, 0.7, c, x, 0, z + 0.55); D.box(0.62, 0.06, 0.76, c, x, 1.0, z + 0.53);
    for (const sx of [-0.25, 0.25]) D.cyl(0.1, 0.1, 0.06, '#1a1a1e', x + sx, 0.06, z + 0.2, 8);
  }
  if (s > 0.3) for (const sx of [-0.85, 0.85]) { D.cyl(0.22, 0.17, 0.42, '#a0634a', doorX + sx, 0, z + 0.35, 8); D.sph(0.3, '#3f7a35', doorX + sx, 0.62, z + 0.35, 1, 1.2, 1, 8, 6); }
  // Christmas: icicle lights along the eaves, lights round the door, a tree in the
  // window, and in some gardens a snowman or a light-up reindeer
  if (s > 0.25 && s < 0.7) {
    for (let x = -w / 2 + 0.15; x < w / 2; x += 0.3) {
      const drop = 0.12 + ((x * 13.7) % 1 + 1) % 1 * 0.3;
      D.box(0.025, drop, 0.025, '#ffffff', x, h.h - 0.2 - drop, z + 0.14);
      D.sph(0.04, '#ffffff', x, h.h - 0.22 - drop, z + 0.14, 1, 1, 1, 5, 3);
    }
  }
  if (s > 0.6) for (let k = 0; k < 14; k++) {
    const t = k / 13, px = doorX + (t < 0.33 ? -0.7 : t > 0.66 ? 0.7 : -0.7 + (t - 0.33) / 0.33 * 1.4), py = t < 0.33 ? t / 0.33 * 2.6 : t > 0.66 ? (1 - t) / 0.34 * 2.6 : 2.75;
    D.sph(0.06, ['#ff3b4f', '#ffd23f', '#3fd2ff', '#5fe36b'][k % 4], px, py, z + 0.12, 1, 1, 1, 5, 3);
  }
  if (Math.floor(s * 31) % 3 === 0) {
    const tx = doorX + (doorX > 0 ? -gap : gap);
    if (Math.abs(tx) < w / 2 - 0.4) { D.cone(0.38, 1.0, '#2f6b3a', tx, 0.9, z + 0.1, 8); for (let k = 0; k < 5; k++) D.sph(0.05, ['#ff3b4f', '#ffd23f', '#ffffff'][k % 3], tx + Math.cos(k * 2.3) * 0.2, 1.05 + k * 0.13, z + 0.22, 1, 1, 1, 5, 3); D.sph(0.06, '#ffd23f', tx, 1.92, z + 0.12, 1, 1, 1, 5, 3); }
  }
  if (!h.row && Math.abs(bx - doorX) > 1.3) {
    const gx2 = -bx * 0.6;
    if (Math.floor(s * 53) % 5 === 0) {
      // a snowman with a hat, scarf and carrot nose
      D.sph(0.42, '#ffffff', gx2, 0.35, z + 1.0); D.sph(0.3, '#ffffff', gx2, 0.95, z + 1.0); D.sph(0.22, '#ffffff', gx2, 1.38, z + 1.0);
      D.cyl(0.16, 0.16, 0.28, '#1e1e24', gx2, 1.55, z + 1.0, 8); D.cyl(0.24, 0.24, 0.03, '#1e1e24', gx2, 1.55, z + 1.0, 8);
      D.cyl(0.24, 0.26, 0.1, '#d6283c', gx2, 1.15, z + 1.0, 8);
      D.add(U.cone(6), '#f08a2e', gx2, 1.38, z + 1.2, [Math.PI / 2, 0, 0], [0.04, 0.18, 0.04]);
      for (const sx of [-0.07, 0.07]) D.sph(0.025, '#1e1e24', gx2 + sx, 1.45, z + 1.2, 1, 1, 1, 5, 3);
    } else if (Math.floor(s * 53) % 5 === 1) {
      // a light-up wire reindeer
      const c = '#f4f1e8', x0 = gx2, z0 = z + 0.95;
      D.rod([x0 - 0.35, 0.55, z0], [x0 + 0.35, 0.6, z0], 0.05, c);
      for (const [lx, lz] of [[-0.3, -0.1], [-0.3, 0.1], [0.3, -0.1], [0.3, 0.1]]) D.rod([x0 + lx, 0, z0 + lz], [x0 + lx * 0.9, 0.55, z0], 0.03, c);
      D.rod([x0 + 0.35, 0.6, z0], [x0 + 0.5, 0.95, z0], 0.04, c); D.sph(0.09, c, x0 + 0.55, 1.0, z0, 1.4, 1, 1, 6, 4);
      D.sph(0.04, '#ff3b4f', x0 + 0.68, 0.98, z0, 1, 1, 1, 5, 3);
      for (const sz of [-0.07, 0.07]) { D.rod([x0 + 0.5, 1.05, z0 + sz], [x0 + 0.45, 1.3, z0 + sz * 2.5], 0.02, c); D.rod([x0 + 0.47, 1.2, z0 + sz * 1.8], [x0 + 0.6, 1.3, z0 + sz * 2], 0.02, c); }
    }
  }
}

// Shop names painted on the fascias: one atlas texture, one mesh for all of them.
function shopSigns(list) {
  const cols = 2, rows = Math.ceil(SHOP_NAMES.length / cols), CW = 512, CH = 64;
  const tex = canvasTex(CW * cols, CH * rows, (c) => {
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fbf3dc';
    c.font = `700 44px ${"'Baloo 2', Georgia, serif"}`;
    SHOP_NAMES.forEach((n, i) => c.fillText(n, (i % cols) * CW + CW / 2, Math.floor(i / cols) * CH + CH / 2 + 2, CW - 40));
  });
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.repeat.set(1, 1);
  const pos = [], uv = [], idx = [];
  for (const { h, base } of list) {
    const sw = Math.min(h.w - 1.2, 4.4), sh = sw / 8, i = h.sign;
    const u0 = (i % cols) / cols, u1 = u0 + 1 / cols, v1 = 1 - Math.floor(i / cols) / rows, v0 = v1 - 1 / rows;
    const c = Math.cos(h.rot), s = Math.sin(h.rot), lz = h.d / 2 + 0.25, y = base + 2.8;
    const P = (lx, ly) => [h.x + lx * c + lz * s, y + ly, h.z - lx * s + lz * c];
    const n = pos.length / 3;
    pos.push(...P(-sw / 2, -sh / 2), ...P(sw / 2, -sh / 2), ...P(sw / 2, sh / 2), ...P(-sw / 2, sh / 2));
    uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.3, depthWrite: false }));
}

function treeMeshes(g, trees) {
  const kinds = {
    round(M) { M.cyl(0.18, 0.26, 2.4, '#7a5536', 0, 0, 0, 7); M.sph(1.6, '#4f9e48', 0, 3.3, 0, 1, 0.9, 1, 9, 7); M.sph(1.1, '#5cae52', 0.7, 3.9, 0.3, 1, 0.9, 1, 8, 6); M.sph(1.0, '#478f41', -0.6, 3.7, -0.4, 1, 0.9, 1, 8, 6); },
    monterey(M) {
      // a Monterey pine: tall bare trunk, flat dark layered crown
      M.cyl(0.24, 0.36, 5.6, '#6b4a35', 0, 0, 0, 7);
      M.rod([0, 4.2, 0], [1.2, 5.6, 0.4], 0.14, '#6b4a35');
      M.sph(2.4, '#2f5a3a', 0, 6.3, 0, 1, 0.42, 1, 10, 6);
      M.sph(1.8, '#386845', 1.4, 5.7, 0.5, 1, 0.45, 1, 9, 6);
      M.sph(1.7, '#2a5035', -1.2, 6.8, -0.5, 1, 0.42, 1, 9, 6);
    },
    pine(M) { M.cyl(0.16, 0.22, 1.6, '#6e4b30', 0, 0, 0, 6); M.cone(1.7, 2.6, '#2f7d4a', 0, 1.2, 0, 8); M.cone(1.35, 2.2, '#358a52', 0, 2.5, 0, 8); M.cone(0.95, 1.9, '#3c9658', 0, 3.6, 0, 8); },
    palm(M) {
      // a Cornish cabbage palm: thin trunk, a spiky green tuft
      M.cyl(0.13, 0.2, 3.6, '#8a6a4a', 0, 0, 0, 6);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2, up = i % 2 ? 0.5 : 1.1;
        M.rod([0, 3.5, 0], [Math.cos(a) * 1.2, 3.5 + up, Math.sin(a) * 1.2], 0.09, i % 3 ? '#5c9d3f' : '#6fb04a');
      }
    },
  };
  const out = [];
  for (const [kind, build] of Object.entries(kinds)) {
    const list = trees.filter((t) => t.kind === kind);
    if (!list.length) continue;
    const M = new Merger(); M.snowOn = SNOWY; build(M);
    const geo = M.geometry();
    // one instanced mesh per 160 m tile, so off-screen trees are skipped
    const tiles = new Map();
    for (const t of list) { const k = Math.floor(t.x / 160) + "," + Math.floor(t.z / 160); if (!tiles.has(k)) tiles.set(k, []); tiles.get(k).push(t); }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
    for (const tl of tiles.values()) {
      const im = new THREE.InstancedMesh(geo, VC, tl.length);
      tl.forEach((t, i) => {
        p.set(t.x, g.groundAt(t.x, t.z) - 0.1, t.z); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.rot); s.setScalar(t.s);
        im.setMatrixAt(i, m4.compose(p, q, s));
        im.setColorAt(i, col.setHSL(0, 0, 0.88 + t.tint * 0.2));
      });
      im.computeBoundingSphere();
      im.castShadow = true; im.receiveShadow = true;
      out.push(im);
    }
  }
  return out;
}

function farShores() {
  const M = new Merger();
  const hills = (pts, c, y = -1) => {
    for (const [x, z, r, h] of pts) M.sph(r, c, x, y, z, 1, h / r, 1, 14, 8);
  };
  // Flushing and Trefusis, across the harbour to the north: from photos, rows of
  // colourful terraces stepping up a green hill above a stone quay
  const north = [[-420, -420, 120, 28], [-260, -380, 110, 22], [-110, -390, 100, 18], [40, -420, 120, 26], [190, -470, 140, 30], [-560, -330, 120, 34]];
  hills(north, '#bdd0cc');
  const hillY = (x, z) => Math.max(-1, ...north.map(([hx, hz, r, h]) => { const d2 = ((x - hx) ** 2 + (z - hz) ** 2) / (r * r); return d2 < 1 ? -1 + h * Math.sqrt(1 - d2) : -1; }));
  const R = rng(9), FLUSH = ['#ffffff', '#cfe0ea', '#f4d3d3', '#f6e7a8', '#d7ecd9', '#9fb7cf', '#f7f5ef', '#e8d6f0', '#f3c9a7'];
  M.box(420, 2.2, 3, '#a39b8c', -150, -1.6, -292);                     // the quay wall along the water
  for (let row = 0; row < 6; row++) {
    const z0 = -300 - row * 13;
    let x = -360 + R() * 6;
    while (x < 70) {
      const n = 3 + Math.floor(R() * 6);                                  // a terrace of n houses
      for (let i = 0; i < n && x < 70; i++) {
        const w = 3.6 + R() * 1.2, h = 5.5 + R() * 2, z = z0 - R() * 2, y = hillY(x, z) - 0.5;
        M.box(w, h, 6, FLUSH[Math.floor(R() * FLUSH.length)], x, y, z);
        M.gable(w + 0.1, 1.8, 6.6, R() < 0.8 ? '#4f5866' : '#6b5f58', x, y + h, z); M.gable(w, 1.5, 5.5, '#d2deee', x, y + h + 0.45, z);
        for (const fy of [1.3, h - 2]) for (const fx of [-0.8, 0.8]) M.box(0.7, 1, 0.1, '#3c5f86', x + fx * (w / 3.6), y + fy, z + 3.02);
        x += w;
      }
      x += 4 + R() * 10;
    }
  }
  // the Roseland across the bay, with St Anthony lighthouse on its point
  hills([[620, -200, 160, 40], [700, 40, 170, 46], [720, 260, 140, 34], [560, -380, 160, 38], [880, 120, 200, 60]], '#c4d5d4');
  M.cyl(3, 3.4, 12, '#ffffff', 600, 4, 300, 12);
  M.cyl(3.6, 3.6, 1, '#2b2b33', 600, 16, 300, 12);
  M.cyl(2.4, 2.4, 3, '#ffe9a0', 600, 17, 300, 12);
  M.cone(3, 2.4, '#2b2b33', 600, 20, 300, 12);
  M.box(14, 7, 9, '#ffffff', 612, 4, 304);
  const m = M.mesh(VC, false);
  return m;
}

// Strings of coloured bulbs zig-zagging over the shopping streets. Returns an updater that twinkles them.
const BUNT = new THREE.ConeGeometry(0.2, 0.42, 3).rotateX(Math.PI).translate(0, -0.21, 0).scale(1, 1, 0.3).toNonIndexed();
const BUNT_C = ['#ff4f8b', '#ffd23f', '#3fd2ff', '#5fe36b', '#ffffff', '#c04fe0'];
function christmasLights(scene, MAP, g) {
  const wires = new Merger(), bulbs = [], posts = [];
  const solid = (x, z) => { const k = g.idx(x, z); return k >= 0 && g.blocked[k] === 1; };
  const ground = (x, z) => { const k = g.idx(x, z); return k >= 0 && g.type[k] !== T.SEA && g.type[k] !== T.POND; };
  // Where does a string end? Look outwards from the kerb for a building wall within a few
  // metres and tie it there; otherwise stand a post on the pavement (shared with a nearby
  // string if there is one). Over water, or with nothing to stand on, there is no string.
  const anchor = (x, z, nx, nz, h) => {
    for (let d = 0; d <= 7; d += 0.25) {
      const wx = x + nx * d, wz = z + nz * d;
      if (solid(wx, wz)) {
        const ax = wx - nx * 0.15, az = wz - nz * 0.15, y = g.groundAt(ax, az) + h;
        wires.box(0.12, 0.12, 0.12, '#2a2a30', ax, y - 0.06, az);                  // bracket on the wall
        return [ax, y, az];
      }
    }
    if (!ground(x, z) || solid(x, z)) return null;
    let p = posts.find((q) => Math.hypot(q[0] - x, q[1] - z) < 1.6);
    if (!p) { p = [x, z]; posts.push(p); }
    return [p[0], g.groundAt(p[0], p[1]) + h, p[1]];
  };
  // a string from one side of the street to the other; null if it would pass through something
  const span = (a, na, b, nb, h) => {
    const A = anchor(a[0], a[1], na[0], na[1], h), B = anchor(b[0], b[1], nb[0], nb[1], h);
    if (!A || !B) return null;
    return check(A, B);
  };
  const check = (A, B) => {
    const L = Math.hypot(B[0] - A[0], B[2] - A[2]);
    if (L < 4 || L > 26) return null;
    for (let t = 0.15; t <= 0.85; t += 0.05) if (solid(A[0] + (B[0] - A[0]) * t, A[2] + (B[2] - A[2]) * t)) return null;
    return [A, B];
  };
  for (const r of MAP.roads) {
    if (!LIGHT_STREETS.includes(r.name)) continue;
    const pts = r.n.map((i) => MAP.nodes[i]), L = pathLength(pts), half = r.w / 2 + 1.4;
    for (let s = 3; s < L - 3; s += 10) {
      const a = along(pts, s), b = along(pts, s + 3.5), al = Math.hypot(a.dx, a.dz) || 1, bl = Math.hypot(b.dx, b.dz) || 1;
      const na = [-a.dz / al, a.dx / al], nb = [b.dz / bl, -b.dx / bl];
      const lights = span([a.x + na[0] * half, a.z + na[1] * half], na, [b.x + nb[0] * half, b.z + nb[1] * half], nb, 6);
      if (lights) {
        const [A, B] = lights, pts3 = [];
        for (let i = 0; i <= 10; i++) { const t = i / 10; pts3.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - Math.sin(t * Math.PI) * 0.9, A[2] + (B[2] - A[2]) * t]); }
        for (let i = 1; i < pts3.length; i++) wires.rod(pts3[i - 1], pts3[i], 0.025, '#2a2a30');
        for (let i = 1; i < pts3.length - 1; i++) bulbs.push(pts3[i]);
      }
      // bunting on the same two anchors, a little lower
      const bunt = lights && [[lights[0][0], lights[0][1] - 0.7, lights[0][2]], [lights[1][0], lights[1][1] - 0.7, lights[1][2]]];
      if (bunt) {
        const [A, B] = bunt; let prev = null;
        for (let i = 0; i <= 12; i++) {
          const t = i / 12, p = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t - Math.sin(t * Math.PI) * 0.7, A[2] + (B[2] - A[2]) * t];
          if (prev) wires.rod(prev, p, 0.02, '#f4f1e8');
          if (i && i < 12) wires.add(BUNT, BUNT_C[i % BUNT_C.length], p[0], p[1] - 0.02, p[2], [0, Math.atan2(B[0] - A[0], B[2] - A[2]) + Math.PI / 2, 0]);
          prev = p;
        }
      }
    }
  }
  // the posts: painted green, with a little finial
  for (const [x, z] of posts) {
    const y = g.groundAt(x, z);
    wires.cyl(0.13, 0.16, 0.5, '#1f4d3a', x, y, z, 8);
    wires.cyl(0.07, 0.09, 6.2, '#1f4d3a', x, y + 0.5, z, 8);
    wires.sph(0.12, '#d6a21e', x, y + 6.75, z, 1, 1, 1, 8, 6);
  }
  if (!bulbs.length) return () => {};
  scene.add(wires.mesh(VC, false));
  const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffffff' }), bulbs.length);
  const COLS = ['#ff3b4f', '#ffd23f', '#3fd2ff', '#5fe36b', '#ff8ad8'].map((c) => new THREE.Color(c));
  const m4 = new THREE.Matrix4();
  bulbs.forEach((p, i) => { im.setMatrixAt(i, m4.makeTranslation(p[0], p[1], p[2])); im.setColorAt(i, COLS[i % COLS.length]); });
  scene.add(im);
  let acc = 0, phase = 0;
  const dim = new THREE.Color();
  return (dt) => {
    acc += dt;
    if (acc < 0.6) return;
    acc = 0; phase++;
    for (let i = 0; i < bulbs.length; i++) im.setColorAt(i, (i + phase) % 4 === 0 ? dim.copy(COLS[i % COLS.length]).multiplyScalar(0.35) : COLS[i % COLS.length]);
    im.instanceColor.needsUpdate = true;
  };
}
