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
  function tryHouse(cx, cz, w, d, rot, street, shop) {
    if (nearReserved(cx, cz, Math.max(w, d) / 2)) return false;
    const poly = rectPoly(cx, cz, w + 0.6, d + 0.6, rot);
    if (!fits(poly)) return false;
    g.block({ poly: rectPoly(cx, cz, w, d, rot) });
    const floors = shop ? 3 - (rand() < 0.25) : 2 + (rand() < 0.3);
    houses.push({
      x: cx, z: cz, w, d, rot, floors, h: floors * 2.9 + 0.4,
      color: (SHOP_STREETS.has(street) ? GEORGIAN : PAINT)[Math.floor(rand() * (SHOP_STREETS.has(street) ? GEORGIAN : PAINT).length)], roof: ROOFS[Math.floor(rand() * ROOFS.length)],
      trim: rand() < 0.3 ? '#2f4f6f' : '#ffffff', door: SHOPFRONT[Math.floor(rand() * SHOPFRONT.length)],
      shop: shop ? FASCIA[Math.floor(rand() * FASCIA.length)] : null, sign: Math.floor(rand() * SHOP_NAMES.length), awning: rand() < 0.3,
      street, chimney: rand() < 0.6 || shop, seed: rand(),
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
        const w = shop ? 6 + rand() * 2.5 : 6.5 + rand() * 3.5, d = 7 + rand() * 3;
        if (p + w > L - 2) break;
        // the street's direction under the middle of the house
        const m = along(pts, p + w / 2), ml = Math.hypot(m.dx, m.dz) || 1;
        const ux = m.dx / ml, uz = m.dz / ml, nx = -uz * side, nz = ux * side;   // n: away from the road
        const off = r.w / 2 + (shop ? 1.6 : 2.4) + d / 2 + (row ? 10 + rand() * 3 : 0);
        if (tryHouse(m.x + nx * off, m.z + nz * off, w, d, Math.atan2(-nx, -nz), r.name, shop && row === 0)) p += w + (rand() < 0.75 ? 0.05 : 1 + rand() * 2);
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
      plant(px, pz, palmy.has(p.name) && rand() < 0.6 ? 'palm' : rand() < 0.3 ? 'pine' : 'round', 0.8 + rand() * 0.6);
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
