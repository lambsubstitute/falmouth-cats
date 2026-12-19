// The ground as a grid: what each half-metre square is (sea, land, beach, road...),
// how high it is, and whether you can walk there. No three.js, so tests can use it.
import { project, smooth } from './geom.js';

export const T = { SEA: 0, LAND: 1, BEACH: 2, PARK: 3, PIER: 4, ROAD: 5, PATH: 6, POND: 7 };
const WALK = new Set([T.LAND, T.BEACH, T.PARK, T.PIER, T.ROAD, T.PATH]);
export const RES = 0.5;
export const WATER_Y = -0.45;
export const PIER_Y = 0.35;

// Pendennis headland is a hill with the castle on top.
export const HILL = { x: 232, z: 92, rx: 72, rz: 58, h: 9 };
export const hill = (x, z) => HILL.h * Math.exp(-(((x - HILL.x) / HILL.rx) ** 2 + ((z - HILL.z) / HILL.rz) ** 2));

export function buildTerrain(MAP, extra = {}) {
  const [x0, z0, x1, z1] = MAP.rect;
  const W = Math.ceil((x1 - x0) / RES), H = Math.ceil((z1 - z0) / RES);
  const N = W * H;
  const type = new Uint8Array(N);       // T.*
  const blocked = new Uint8Array(N);    // 1 = something solid stands here, 2 = only something low (a fence or wall the camera can see over)
  const solidH = new Uint8Array(N);     // how tall the solid thing on a cell is, in metres (for the camera)
  const g = { x0, z0, x1, z1, W, H, type, blocked, solidH };
  const cx = (i) => x0 + (i + 0.5) * RES, cz = (j) => z0 + (j + 0.5) * RES;
  g.cx = cx; g.cz = cz;
  const idx = (x, z) => {
    const i = Math.floor((x - x0) / RES), j = Math.floor((z - z0) / RES);
    return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i;
  };
  g.idx = idx;

  // Fill a polygon, scanline by scanline. fn(k) decides what each cell becomes.
  function fillPoly(poly, fn) {
    let zmin = Infinity, zmax = -Infinity;
    for (const p of poly) { zmin = Math.min(zmin, p[1]); zmax = Math.max(zmax, p[1]); }
    const j0 = Math.max(0, Math.floor((zmin - z0) / RES)), j1 = Math.min(H - 1, Math.ceil((zmax - z0) / RES));
    const xs = [];
    for (let j = j0; j <= j1; j++) {
      const z = cz(j);
      xs.length = 0;
      for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) {
        const [xa, za] = poly[a], [xb, zb] = poly[b];
        if ((za > z) !== (zb > z)) xs.push(xa + ((z - za) / (zb - za)) * (xb - xa));
      }
      xs.sort((p, q) => p - q);
      for (let n = 0; n + 1 < xs.length; n += 2) {
        const i0 = Math.max(0, Math.ceil((xs[n] - x0) / RES - 0.5)), i1 = Math.min(W - 1, Math.floor((xs[n + 1] - x0) / RES - 0.5));
        for (let i = i0; i <= i1; i++) fn(j * W + i);
      }
    }
  }
  // Paint a thick line through points.
  function stroke(pts, width, fn) {
    const r = width / 2;
    for (let s = 1; s < pts.length; s++) {
      const a = pts[s - 1], b = pts[s];
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - r - x0) / RES)), i1 = Math.min(W - 1, Math.ceil((Math.max(a[0], b[0]) + r - x0) / RES));
      const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - r - z0) / RES)), j1 = Math.min(H - 1, Math.ceil((Math.max(a[1], b[1]) + r - z0) / RES));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (project([cx(i), cz(j)], a, b).d <= r) fn(j * W + i);
      }
    }
  }
  function circle(x, z, r, fn) {
    const i0 = Math.max(0, Math.floor((x - r - x0) / RES)), i1 = Math.min(W - 1, Math.ceil((x + r - x0) / RES));
    const j0 = Math.max(0, Math.floor((z - r - z0) / RES)), j1 = Math.min(H - 1, Math.ceil((z + r - z0) / RES));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if ((cx(i) - x) ** 2 + (cz(j) - z) ** 2 <= r * r) fn(j * W + i);
    }
  }
  g.fillPoly = fillPoly; g.stroke = stroke; g.circle = circle;

  const isLand = (k) => type[k] !== T.SEA;
  fillPoly(MAP.land, (k) => { type[k] = T.LAND; });
  for (const b of MAP.beaches) fillPoly(b.poly, (k) => { type[k] = T.BEACH; });
  // A road that overhangs the shore stands on a bit of made ground, not in the sea.
  const made = new Uint8Array(N);
  for (const r of MAP.roads) stroke(r.n.map((i) => MAP.nodes[i]), r.w + 2.6, (k) => { if (type[k] === T.SEA) { type[k] = T.LAND; made[k] = 1; } });
  for (const p of MAP.parks) fillPoly(p.poly, (k) => { if (type[k] === T.LAND) type[k] = T.PARK; });
  const roadW = (r) => r.w;
  for (const r of MAP.roads) stroke(r.n.map((i) => MAP.nodes[i]), roadW(r), (k) => { if (isLand(k) && type[k] !== T.BEACH) type[k] = T.ROAD; });
  for (const p of extra.paths || []) stroke(p.pts, p.w || 2.6, (k) => { if (type[k] === T.LAND || type[k] === T.PARK) type[k] = T.PATH; });
  // Piers last: over the sea they are decks.
  for (const p of MAP.piers) {
    if (p.closed) fillPoly(p.pts, (k) => { type[k] = T.PIER; });
    else stroke(p.pts, 2.6, (k) => { if (!isLand(k) || type[k] === T.LAND) type[k] = T.PIER; });
  }
  for (const p of extra.piers || []) stroke(p.pts, p.w || 3, (k) => { type[k] = T.PIER; });
  if (extra.pond) {
    const { x, z, rx, rz } = extra.pond;
    fillPoly(Array.from({ length: 40 }, (_, n) => [x + Math.cos(n / 40 * 6.283) * rx, z + Math.sin(n / 40 * 6.283) * rz]), (k) => { type[k] = T.POND; });
  }

  // ---------- distances: how far each land cell is from the sea, and back ----------
  const seaLike = (k) => type[k] === T.SEA || (type[k] === T.PIER && g.seaUnder[k]);
  g.seaUnder = new Uint8Array(N);
  // Which pier cells stand over water: the land polygon says.
  const landPoly = new Uint8Array(N);
  fillPoly(MAP.land, (k) => { landPoly[k] = 1; });
  for (const b of MAP.beaches) fillPoly(b.poly, (k) => { landPoly[k] = 1; });
  for (let k = 0; k < N; k++) if (made[k]) landPoly[k] = 1;
  g.onLand = landPoly;
  for (let k = 0; k < N; k++) if (type[k] === T.PIER && !landPoly[k]) g.seaUnder[k] = 1;
  const dSea = chamfer(W, H, (k) => seaLike(k));          // metres from the nearest sea
  const dLand = chamfer(W, H, (k) => landPoly[k] === 1);  // metres from the nearest land
  const dBeach = chamfer(W, H, (k) => type[k] === T.BEACH);
  g.dSea = dSea; g.dLand = dLand; g.dBeach = dBeach;

  // ---------- heights ----------
  const h = new Float32Array(N);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i, x = cx(i), z = cz(j), t = type[k];
    if (landPoly[k]) {
      const top = hill(x, z);
      if (t === T.BEACH) h[k] = -0.7 + 0.7 * smooth(0, 4, dSea[k]) + top * smooth(4, 30, dSea[k]);
      else if (t === T.POND) h[k] = -0.9;
      else h[k] = top + 0.25 * smooth(0, 3, dSea[k]);
    } else {
      // Under the sea: a gentle slope off the beaches, a drop below the cliffs.
      const nearBeach = dBeach[k] < 30;
      h[k] = nearBeach ? Math.max(-4, -0.7 - dBeach[k] * 0.09) : -2.6 - Math.min(2, dLand[k] * 0.4);
    }
  }
  g.h = h;

  // Map edges on land: a hedge you can't walk through.
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    if (i < 4 || j < 4 || i >= W - 4 || j >= H - 4) blocked[j * W + i] = 1;
  }
  if (extra.blockPolys) for (const p of extra.blockPolys) fillPoly(p, (k) => { if (type[k] !== T.ROAD) blocked[k] = 1; });

  // ---------- lookups ----------
  // Bilinear height of the ground surface (the sea floor out at sea).
  g.groundAt = (x, z) => {
    const fx = (x - x0) / RES - 0.5, fz = (z - z0) / RES - 0.5;
    const i = Math.max(0, Math.min(W - 2, Math.floor(fx))), j = Math.max(0, Math.min(H - 2, Math.floor(fz)));
    const u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fz - j)), k = j * W + i;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + W] * (1 - u) + h[k + W + 1] * u) * v;
  };
  g.typeAt = (x, z) => { const k = idx(x, z); return k < 0 ? T.SEA : type[k]; };
  // Where feet stand: on a pier deck, or the ground.
  g.heightAt = (x, z) => {
    const k = idx(x, z);
    if (k >= 0 && type[k] === T.PIER) return Math.max(PIER_Y, g.groundAt(x, z));
    return Math.max(g.groundAt(x, z), WATER_Y - 0.3);
  };
  g.walkable = (x, z) => {
    const k = idx(x, z);
    if (k < 0 || blocked[k] || !WALK.has(type[k])) return false;
    return type[k] === T.PIER || h[k] > WATER_Y + 0.06;
  };
  // Walkable with a little room around (for spawning things).
  g.roomy = (x, z, r = 0.6) => g.walkable(x, z) && g.walkable(x + r, z) && g.walkable(x - r, z) && g.walkable(x, z + r) && g.walkable(x, z - r);
  // Straight line clear to walk?
  g.clearLine = (ax, az, bx, bz, step = 0.4) => {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / step));
    for (let s = 0; s <= n; s++) if (!g.walkable(ax + (bx - ax) * s / n, az + (bz - az) * s / n)) return false;
    return true;
  };
  // Mark something solid. Shapes: {poly}, {circle: [x, z, r]}, {rect: [x, z, w, d, rot]}.
  // low: true for things under head height, so the camera doesn't treat them as walls.
  // h: height in metres for the camera to rise over (default: tall, 13 m).
  g.block = (s) => {
    const tall = s.h || 13;
    const set = s.low ? (k) => { if (!blocked[k]) blocked[k] = 2; } : (k) => { blocked[k] = 1; solidH[k] = Math.max(solidH[k], tall); };
    if (s.poly) fillPoly(s.poly, set);
    else if (s.circle) circle(...s.circle, set);
    else if (s.rect) fillPoly(rectPoly(...s.rect), set);
    else if (s.line) stroke(s.line, s.w || 0.6, set);
  };
  g.isBlockedArea = (poly) => {
    let hit = false;
    fillPoly(poly, (k) => { if (blocked[k]) hit = true; });
    return hit;
  };
  return g;
}

export function rectPoly(x, z, w, d, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [x + a * c + b * s, z - a * s + b * c]);
}

// Distance in metres from each cell to the nearest cell where src(k) is true
// (two-pass chamfer, close enough to round distances).
function chamfer(W, H, src) {
  const D = new Float32Array(W * H), BIG = 1e6, A = RES, B = RES * Math.SQRT2;
  for (let k = 0; k < W * H; k++) D[k] = src(k) ? 0 : BIG;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const k = j * W + i;
    let d = D[k];
    if (i > 0) d = Math.min(d, D[k - 1] + A);
    if (j > 0) {
      d = Math.min(d, D[k - W] + A);
      if (i > 0) d = Math.min(d, D[k - W - 1] + B);
      if (i < W - 1) d = Math.min(d, D[k - W + 1] + B);
    }
    D[k] = d;
  }
  for (let j = H - 1; j >= 0; j--) for (let i = W - 1; i >= 0; i--) {
    const k = j * W + i;
    let d = D[k];
    if (i < W - 1) d = Math.min(d, D[k + 1] + A);
    if (j < H - 1) {
      d = Math.min(d, D[k + W] + A);
      if (i < W - 1) d = Math.min(d, D[k + W + 1] + B);
      if (i > 0) d = Math.min(d, D[k + W - 1] + B);
    }
    D[k] = d;
  }
  return D;
}
