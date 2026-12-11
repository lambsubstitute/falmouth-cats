// Where the houses go: terraces along each street, facing it, painted in
// seaside colours, kept off the roads, beaches, gardens and sights. No three.js.
import { T, rectPoly } from './terrain.js';
import { rng, along, pathLength } from './geom.js';
import { SHOP_STREETS } from './sights.js';

export const PAINT = ['#fbf6ea', '#f6e7c1', '#cfe5ec', '#f4d3d3', '#d7e8c8', '#fff3b0', '#e8d6f0', '#f3c9a7', '#ffffff', '#bfd8f2', '#f6e0e8', '#e2efe4'];
export const SHOPFRONT = ['#2f5d8a', '#b8323b', '#2e7d5b', '#6b3f86', '#d98b1c', '#1f6f78', '#8a2f4a', '#3a3a46'];
export const ROOFS = ['#4f5866', '#58606c', '#6b5f58', '#4a4f5c'];
// The high street, from photos: Georgian fronts in pale blue, cream, white, lemon
// and lilac, some grey granite and the odd red brick, over dark painted shopfronts.
export const GEORGIAN = ['#cfe0ea', '#f3e6c4', '#f7f5ef', '#f4e7a1', '#ddd3e8', '#bdb7ac', '#e9eef2', '#f0dccb', '#cfe0ea', '#f7f5ef', '#a8604a'];
export const FASCIA = ['#1f4d3a', '#1f5f66', '#22324f', '#5c2333', '#1e1e24', '#2f5d8a', '#6b3f86', '#2e6b5b'];
// The seafront hotels and villas along Cliff Road and Castle Drive: white and cream.
export const SEAFRONT = new Set(['Cliff Road', 'Castle Drive', 'Queen Mary Road', 'Gyllyngvase Road']);
const SEAWHITE = ['#ffffff', '#f7f5ef', '#f3ead2', '#eef2f4', '#f6efe0'];
export const SHOP_NAMES = ['Pasties', 'Books', 'Gifts', 'Café', 'Fudge', 'Surf Shop', 'Gallery', 'Deli', 'Toys', 'Bakery', 'Fish & Chips', 'Ice Cream', 'Florist', 'Sweets', 'Chandlery', 'Bike Hire'];

export function placeHouses(MAP, g, reserved, seed = 7) {
  const rand = rng(seed);
  const houses = [];
  const nearReserved = (x, z, pad) => reserved.some(([rx, rz, r]) => (x - rx) ** 2 + (z - rz) ** 2 < (r + pad) ** 2);
  function fits(poly) {
    let ok = true;
    g.fillPoly(poly, (k) => {
      if (!ok) return;
      if (g.blocked[k] || g.type[k] !== T.LAND || g.dSea[k] < 2) ok = false;
    });
    return ok;
  }
  function tryHouse(cx, cz, w, d, rot, street, shop, row = 0) {
    if (nearReserved(cx, cz, Math.max(w, d) / 2)) return false;
    const poly = rectPoly(cx, cz, w + 0.6, d + 0.6, rot);
    if (!fits(poly)) return false;
    g.block({ poly: rectPoly(cx, cz, w, d, rot) });
    const sea = SEAFRONT.has(street);
    const floors = shop ? 3 - (rand() < 0.25) : sea ? 3 + (rand() < 0.4) : 2 + (rand() < 0.3);
    houses.push({
      x: cx, z: cz, w, d, rot, floors, h: floors * 2.9 + 0.4,
      color: ((p) => p[Math.floor(rand() * p.length)])(SHOP_STREETS.has(street) ? GEORGIAN : sea ? SEAWHITE : PAINT), roof: ROOFS[Math.floor(rand() * ROOFS.length)],
      trim: rand() < 0.3 ? '#2f4f6f' : '#ffffff', door: SHOPFRONT[Math.floor(rand() * SHOPFRONT.length)],
      shop: shop ? FASCIA[Math.floor(rand() * FASCIA.length)] : null, sign: Math.floor(rand() * SHOP_NAMES.length), awning: rand() < 0.3,
      street, chimney: rand() < 0.6 || shop, seed: rand(), row,
    });
    return true;
  }

  for (const r of MAP.roads) {
    const shop = SHOP_STREETS.has(r.name);
    const pts = r.n.map((i) => MAP.nodes[i]), L = pathLength(pts);
    for (const side of [-1, 1]) for (const row of [0, 1]) {
      if (row === 1 && (shop || rand() < 0.3)) continue;
      let p = 2;
      while (p < L - 4) {
        const sea = SEAFRONT.has(r.name);
        const w = shop ? 6 + rand() * 2.5 : sea ? 9 + rand() * 4 : 6.5 + rand() * 3.5, d = sea ? 9 + rand() * 2 : 7 + rand() * 3;
        if (p + w > L - 2) break;
        // the street's direction under the middle of the house
        const m = along(pts, p + w / 2), ml = Math.hypot(m.dx, m.dz) || 1;
        const ux = m.dx / ml, uz = m.dz / ml, nx = -uz * side, nz = ux * side;   // n: away from the road
        const off = r.w / 2 + (shop ? 1.6 : 2.4) + d / 2 + (row ? 10 + rand() * 3 : 0);
        if (tryHouse(m.x + nx * off, m.z + nz * off, w, d, Math.atan2(-nx, -nz), r.name, shop && row === 0, row)) p += w + (rand() < 0.75 ? 0.05 : 1 + rand() * 2);
        else p += 1.2;
      }
    }
  }
  return houses;
}

// Trees: in the parks and gardens, palms along the seafront, and dotted in the
// green spaces between streets. Each trunk is a small solid circle.
export function placeTrees(MAP, g, reserved, seed = 11) {
  const rand = rng(seed);
  const trees = [];
  const nearReserved = (x, z) => reserved.some(([rx, rz, r]) => (x - rx) ** 2 + (z - rz) ** 2 < (r * 0.8) ** 2);
  const clearOf = (x, z, r, ok) => {
    for (let a = 0; a < 8; a++) if (!ok(g.typeAt(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r))) return false;
    return ok(g.typeAt(x, z));
  };
  const free = (x, z) => { const k = g.idx(x, z); return k >= 0 && !g.blocked[k]; };
  const plant = (x, z, kind, s) => { trees.push({ x, z, kind, s, rot: rand() * 6.28, tint: rand() }); g.block({ circle: [x, z, kind === 'palm' ? 0.35 : 0.6] }); };
  const palmy = new Set(['Queen Mary Garden', 'Fox Rosehill Garden', 'Gyllyngdune Gardens']);
  for (const p of MAP.parks) {
    const xs = p.poly.map((q) => q[0]), zs = p.poly.map((q) => q[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 6) for (let z = Math.min(...zs); z < Math.max(...zs); z += 6) {
      const px = x + rand() * 4, pz = z + rand() * 4;
      if (!free(px, pz) || nearReserved(px, pz) || !clearOf(px, pz, 2, (t) => t === T.PARK) || rand() < 0.35) continue;
      const r0 = rand();
      plant(px, pz, palmy.has(p.name) ? (r0 < 0.45 ? 'palm' : r0 < 0.75 ? 'monterey' : 'round') : r0 < 0.3 ? 'pine' : 'round', 0.8 + rand() * 0.6);
    }
  }
  // seafront palms
  for (const r of MAP.roads) {
    if (!['Cliff Road', 'Queen Mary Road', 'Gyllyngvase Road', 'Castle Drive', 'Melvill Road'].includes(r.name)) continue;
    const pts = r.n.map((i) => MAP.nodes[i]), L = pathLength(pts);
    for (let s = 6; s < L; s += 13) for (const side of [-1, 1]) {
      const m = along(pts, s), ml = Math.hypot(m.dx, m.dz) || 1, off = r.w / 2 + 1.4;
      const x = m.x - (m.dz / ml) * side * off, z = m.z + (m.dx / ml) * side * off;
      if (free(x, z) && !nearReserved(x, z) && clearOf(x, z, 0.8, (t) => t === T.LAND || t === T.PARK)) plant(x, z, r.name === 'Castle Drive' ? 'pine' : 'palm', 0.9 + rand() * 0.3);
    }
  }
  // green spaces between the streets
  for (let x = g.x0 + 6; x < g.x1 - 6; x += 7) for (let z = g.z0 + 6; z < g.z1 - 6; z += 7) {
    const px = x + rand() * 5, pz = z + rand() * 5;
    if (rand() < 0.45 || !free(px, pz) || nearReserved(px, pz)) continue;
    const k = g.idx(px, pz);
    if (g.dSea[k] < 4 || !clearOf(px, pz, 2.5, (t) => t === T.LAND)) continue;
    plant(px, pz, rand() < 0.25 ? 'pine' : rand() < 0.2 ? 'palm' : 'round', 0.7 + rand() * 0.7);
  }
  return trees;
}

const segDist = (x, z, pts) => {
  let m = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
    m = Math.min(m, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return m;
};

// The seafront, from photos: a low granite wall on the sea side of Cliff Road and
// Castle Drive, old lamp posts, wooden shelters, and beach huts under the cliff at
// Castle Beach. Gaps are left wherever a road or footpath goes through.
export function seafront(MAP, g, paths, seed = 19) {
  const rand = rng(seed);
  const walls = [], lamps = [], shelters = [], huts = [], benches = [], scopes = [];
  const lines = [...paths.map((p) => ({ pts: p.pts, r: 3.5 })), ...MAP.roads.map((r) => ({ name: r.name, pts: r.n.map((i) => MAP.nodes[i]), r: r.w / 2 + 2 }))];
  const near = (x, z, own) => lines.some((l) => l.name !== own && segDist(x, z, l.pts) < l.r);
  const roomy = (x, z, r, ok) => { for (let a = 0; a < 10; a++) for (const rr of [0, r * 0.5, r]) { const k = g.idx(x + Math.cos(a * 0.63) * rr, z + Math.sin(a * 0.63) * rr); if (k < 0 || g.blocked[k] || !ok(g.type[k])) return false; } return true; };
  const green = (t) => t === T.LAND || t === T.PARK;
  for (const r of MAP.roads) {
    if (r.name !== 'Cliff Road' && r.name !== 'Castle Drive') continue;
    const pts = r.n.map((i) => MAP.nodes[i]), L = pathLength(pts);
    for (let s = 1; s < L - 1; s += 2) {
      const a = along(pts, s), al = Math.hypot(a.dx, a.dz) || 1, nx = -a.dz / al, nz = a.dx / al;
      const kA = g.idx(a.x + nx * 10, a.z + nz * 10), kB = g.idx(a.x - nx * 10, a.z - nz * 10);
      const side = (kA < 0 ? Infinity : g.dSea[kA]) < (kB < 0 ? Infinity : g.dSea[kB]) ? 1 : -1;
      const off = r.w / 2 + 0.9, x = a.x + nx * off * side, z = a.z + nz * off * side, k = g.idx(x, z);
      if (k < 0 || g.dSea[k] > 16) continue;
      const rot = Math.atan2(a.dx, a.dz);
      if (green(g.type[k]) && !g.blocked[k] && !near(x, z, r.name)) walls.push({ x, z, rot, len: 2.05 });
      const step = Math.round(s);
      if (step % 22 === 1) { const lx = a.x - nx * (r.w / 2 + 0.7) * side, lz = a.z - nz * (r.w / 2 + 0.7) * side; lamps.push({ x: lx, z: lz }); }
      // benches and a coin telescope on the sea side of the wall, looking out to sea
      if (step % 26 === 13 || step % 90 === 59) {
        const bx = a.x + nx * (off + 1.5) * side, bz = a.z + nz * (off + 1.5) * side;
        if (roomy(bx, bz, 1.1, green) && !near(bx, bz, r.name) && ![...benches, ...scopes].some((o) => Math.hypot(o.x - bx, o.z - bz) < 6))
          (step % 90 === 59 ? scopes : benches).push({ x: bx, z: bz, rot: Math.atan2(nx * side, nz * side) });
      }
      if (step % 64 === 33) {
        const sx = a.x + nx * (off + 3) * side, sz = a.z + nz * (off + 3) * side;
        if (roomy(sx, sz, 2.2, green) && !near(sx, sz, r.name)) shelters.push({ x: sx, z: sz, rot: rot + (side > 0 ? Math.PI / 2 : -Math.PI / 2) });
      }
    }
  }
  // beach huts along the back of Castle Beach, facing the sea
  const beach = MAP.beaches.find((b) => b.name === 'Castle Beach');
  if (beach) {
    const xs = beach.poly.map((p) => p[0]), zs = beach.poly.map((p) => p[1]);
    for (let x = Math.min(...xs); x < Math.max(...xs) && huts.length < 9; x += 0.5) for (let z = Math.min(...zs); z < Math.max(...zs); z += 0.5) {
      const k = g.idx(x, z);
      if (k < 0 || g.type[k] !== T.BEACH || g.dSea[k] < 3) continue;
      if (![[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]].some(([dx, dz]) => green(g.typeAt(x + dx, z + dz)))) continue;
      if (huts.some((h) => Math.hypot(h.x - x, h.z - z) < 2.4) || near(x, z) || !roomy(x, z, 0.9, (t) => t === T.BEACH || green(t))) continue;
      const gx = g.dSea[g.idx(x + 1, z)] - g.dSea[g.idx(x - 1, z)], gz = g.dSea[g.idx(x, z + 1)] - g.dSea[g.idx(x, z - 1)];
      huts.push({ x, z, w: 1.6, d: 1.6, rot: Math.atan2(-gx, -gz), c: Math.floor(rand() * 5) });
      break;
    }
  }
  for (const w of walls) g.block({ rect: [w.x, w.z, 0.6, w.len, w.rot], low: true });
  for (const s of shelters) g.block({ circle: [s.x, s.z, 1.9], h: 4 });
  for (const h of huts) g.block({ rect: [h.x, h.z, h.w, h.d, h.rot], h: 3 });
  for (const b of benches) g.block({ rect: [b.x, b.z, 1.8, 0.7, b.rot], low: true });
  for (const o of scopes) g.block({ circle: [o.x, o.z, 0.4], h: 1.5 });
  return { walls, lamps, shelters, huts, benches, scopes };
}

// Park furniture: a gravel path looping round inside each park, benches beside it,
// lamp posts, hydrangeas along the edges, tree ferns in the exotic gardens, winter
// flower beds, a duck pond in the big parks, and a name board by the way in.
// Placed before the trees and blocked, so trees and walkers keep clear.
export function parkThings(MAP, g, seed = 31) {
  const rand = rng(seed);
  const out = { loops: [], benches: [], lamps: [], bushes: [], ferns: [], beds: [], ponds: [], signs: [] };
  const isPark = (x, z) => g.typeAt(x, z) === T.PARK;
  const free = (x, z) => { const k = g.idx(x, z); return k >= 0 && !g.blocked[k]; };
  const roomy = (x, z, r) => { for (let a = 0; a < 10; a++) for (const rr of [0, r * 0.5, r]) { const px = x + Math.cos(a * 0.63) * rr, pz = z + Math.sin(a * 0.63) * rr; if (!isPark(px, pz) || !free(px, pz)) return false; } return true; };
  const taken = [];
  const clear = (x, z, r) => !taken.some(([tx, tz, tr]) => Math.hypot(tx - x, tz - z) < tr + r);
  const take = (x, z, r) => taken.push([x, z, r]);
  const chaikin = (pts) => { const o = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } return o; };
  for (const p of MAP.parks) {
    const poly = p.poly.slice(0, -1), cx = poly.reduce((s, q) => s + q[0], 0) / poly.length, cz = poly.reduce((s, q) => s + q[1], 0) / poly.length;
    let area = 0;
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; area += a[0] * b[1] - b[0] * a[1]; }
    area = Math.abs(area) / 2;
    const exotic = p.name === 'Fox Rosehill Garden' || p.name === 'Gyllyngdune Gardens';
    // the loop path, pulled in from the edge and smoothed
    const loop = chaikin(chaikin(poly.map(([x, z]) => [cx + (x - cx) * 0.62, cz + (z - cz) * 0.62])));
    loop.push(loop[0]);
    out.loops.push({ name: p.name, pts: loop });
    const L = pathLength(loop);
    if (area > 800) {
      // the roomiest open lawn nearest the middle, clear of the path
      const xs = poly.map((q) => q[0]), zs = poly.map((q) => q[1]);
      let pond = null, pd = Infinity;
      for (let x = Math.min(...xs); x < Math.max(...xs); x += 2) for (let z = Math.min(...zs); z < Math.max(...zs); z += 2) {
        const d = Math.hypot(x - cx, z - cz);
        if (d < pd && segDist(x, z, loop) > 5.5 && roomy(x, z, 4.4)) { pond = { x, z, r: 3.2 }; pd = d; }
      }
      if (pond) { out.ponds.push(pond); take(pond.x, pond.z, 4.4); }
    }
    for (let s = 5; s < L; s += 13) {
      const a = along(loop, s), al = Math.hypot(a.dx, a.dz) || 1;
      let nx = a.dz / al, nz = -a.dx / al;
      if ((a.x - cx) * nx + (a.z - cz) * nz < 0) { nx = -nx; nz = -nz; }        // pointing away from the middle
      const bx = a.x + nx * 1.7, bz = a.z + nz * 1.7;
      if (roomy(bx, bz, 1.0) && clear(bx, bz, 1.2)) { out.benches.push({ x: bx, z: bz, rot: Math.atan2(-nx, -nz), robin: rand() < 0.35 }); take(bx, bz, 1.2); }
      const lx = a.x - nx * 1.4, lz = a.z - nz * 1.4;
      if (Math.round(s / 13) % 2 === 0 && roomy(lx, lz, 0.4) && clear(lx, lz, 0.6)) { out.lamps.push({ x: lx, z: lz }); take(lx, lz, 0.6); }
    }
    // hydrangeas (and tree ferns in the exotic gardens) along the inside of the edge
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let d = 2; d < len - 1; d += exotic ? 4 : 5.5) {
        const t = d / len, x0 = a[0] + (b[0] - a[0]) * t, z0 = a[1] + (b[1] - a[1]) * t;
        const k = 2.6 / Math.max(1, Math.hypot(cx - x0, cz - z0)), x = x0 + (cx - x0) * k, z = z0 + (cz - z0) * k;
        if (!roomy(x, z, 0.9) || !clear(x, z, 1)) continue;
        if (exotic && rand() < 0.45) out.ferns.push({ x, z, s: 0.8 + rand() * 0.6, rot: rand() * 6.28 });
        else out.bushes.push({ x, z, s: 0.8 + rand() * 0.5, c: Math.floor(rand() * 3) });
        take(x, z, 1);
      }
    }
    // winter flower beds on the lawns between the path and the middle
    for (let n = 0, tries = 0; tries < 60 && n < (area > 800 ? 3 : 1); tries++) {
      const a = along(loop, rand() * L), k = 0.25 + rand() * 0.3, x = a.x + (cx - a.x) * k, z = a.z + (cz - a.z) * k;
      if (!roomy(x, z, 2.2) || !clear(x, z, 2.4)) continue;
      out.beds.push({ x, z, rot: rand() * 3.14 }); take(x, z, 2.4); n++;
    }
    // a duck pond in the middle of the big parks

    // name board just inside, at the corner nearest a road
    let best = null;
    const edgePts = [];
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let d = 0; d < len; d += 3) edgePts.push([a[0] + (b[0] - a[0]) * d / len, a[1] + (b[1] - a[1]) * d / len]); }
    for (const [x, z] of edgePts) for (let a = 0; a < 8; a++) {
      const k = g.idx(x + Math.cos(a * 0.785) * 5, z + Math.sin(a * 0.785) * 5);
      if (k >= 0 && (g.type[k] === T.ROAD || g.type[k] === T.PATH)) {
        const sx = x + (cx - x) * (2.5 / Math.hypot(cx - x, cz - z)), sz = z + (cz - z) * (2.5 / Math.hypot(cx - x, cz - z));
        if (!best && roomy(sx, sz, 0.6) && clear(sx, sz, 1)) best = { x: sx, z: sz, rot: Math.atan2(x - cx, z - cz), name: p.name.replace(/Garden$/, 'Gardens') };
      }
    }
    if (best) { out.signs.push(best); take(best.x, best.z, 1); }
  }
  for (const b of out.benches) g.block({ rect: [b.x, b.z, 1.8, 0.7, b.rot], low: true });
  for (const o of out.lamps) g.block({ circle: [o.x, o.z, 0.2] });
  for (const o of out.bushes) g.block({ circle: [o.x, o.z, 0.8 * o.s], low: true });
  for (const o of out.ferns) g.block({ circle: [o.x, o.z, 0.3] });
  for (const o of out.beds) g.block({ rect: [o.x, o.z, 4, 2.4, o.rot], low: true });
  for (const o of out.ponds) g.block({ circle: [o.x, o.z, o.r + 0.4], low: true });
  for (const o of out.signs) g.block({ rect: [o.x, o.z, 1.8, 0.3, o.rot] });
  return out;
}

// A little Christmas market of wooden chalets round the tree on the Moor, each
// facing the tree. Placed on open ground (not road), clear of everything, and blocked.
export const STALLS = ['Mulled Apple', 'Hot Chocolate', 'Pasties', 'Fudge', 'Wreaths', 'Gifts', 'Roast Chestnuts', 'Crafts'];
export function marketStalls(g, tree, seed = 41) {
  const rand = rng(seed), out = [];
  const ok = (x, z) => { const k = g.idx(x, z); return k >= 0 && !g.blocked[k] && (g.type[k] === T.LAND || g.type[k] === T.PATH || g.type[k] === T.PARK); };
  const roomy = (x, z, rot) => {
    const c = Math.cos(rot), s = Math.sin(rot);
    for (let a = -1.6; a <= 1.6; a += 0.8) for (let b = -1.4; b <= 2.4; b += 0.8) if (!ok(x + a * c + b * s, z - a * s + b * c)) return false;
    return true;
  };
  for (let r = 8; r < 26 && out.length < STALLS.length; r += 2.5) for (let a = 0; a < 48 && out.length < STALLS.length; a++) {
    const ang = a / 48 * 6.283 + rand() * 0.05, x = tree.x + Math.cos(ang) * r, z = tree.z + Math.sin(ang) * r;
    const rot = Math.atan2(tree.x - x, tree.z - z);                       // front (+z) towards the tree
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 5.2) || !roomy(x, z, rot)) continue;
    out.push({ x, z, rot, name: STALLS[out.length], w: 3, d: 2.4 });
  }
  for (const o of out) g.block({ rect: [o.x, o.z, o.w, o.d, o.rot], h: 3 });
  return out;
}

// Cars parked along the kerb of the quieter streets, clear of junctions. Blocked
// (low), and each sits wholly on the road so walkers and cats can pass beside it.
export function parkCars(MAP, g, paths = [], seed = 61) {
  const rand = rng(seed), cars = [];
  const lines = MAP.roads.map((r) => ({ name: r.name, pts: r.n.map((i) => MAP.nodes[i]), r: r.w / 2 + 7 }));
  for (const r of MAP.roads) {
    if (SHOP_STREETS.has(r.name) || r.kind === 'primary' || r.kind === 'pedestrian' || r.w < 5.5) continue;
    const pts = r.n.map((i) => MAP.nodes[i]), L = pathLength(pts);
    for (let s = 6; s < L - 6; s += 7 + rand() * 9) {
      if (rand() < 0.45) continue;
      const a = along(pts, s), al = Math.hypot(a.dx, a.dz) || 1, ux = a.dx / al, uz = a.dz / al, side = rand() < 0.5 ? 1 : -1;
      const nx = -uz * side, nz = ux * side, off = r.w / 2 - 1.15, x = a.x + nx * off, z = a.z + nz * off, rot = Math.atan2(ux, uz) + (rand() < 0.5 ? 0 : Math.PI);
      if (lines.some((l) => l !== lines[MAP.roads.indexOf(r)] && l.name !== r.name && segDist(x, z, l.pts) < l.r)) continue;
      let ok = true;
      for (const t of [-2.2, 0, 2.2]) for (const w of [-0.95, 0.95]) {
        const px = x + ux * t + nx * w, pz = z + uz * t + nz * w, k = g.idx(px, pz);
        if (k < 0 || g.blocked[k] || g.type[k] !== T.ROAD) ok = false;
      }
      if (!ok || cars.some((c) => Math.hypot(c.x - x, c.z - z) < 5) || paths.some((p) => segDist(x, z, p.pts) < 4.5)) continue;
      cars.push({ x, z, rot, c: Math.floor(rand() * 8), seed: rand() });
    }
  }
  for (const c of cars) g.block({ rect: [c.x, c.z, 1.8, 4.2, c.rot], low: true });
  return cars;
}
