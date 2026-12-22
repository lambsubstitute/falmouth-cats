// The dogs. They're friendly, but cats bolt when one gets close. Where a dog is depends
// only on the time, so every phone and the server agree without sending a thing.
import { DOGS } from './dogs-data.js';
export { DOGS };

const SPEED = 2.2, SNIFF = 3;      // metres a second; seconds spent sniffing at each end

// Where dog i is at time t (seconds).
export function dogAt(i, t) {
  const { a, b } = DOGS[i], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), walk = L / SPEED, lap = 2 * (walk + SNIFF);
  let s = (((t + i * 17) % lap) + lap) % lap;
  const back = s >= walk + SNIFF;
  if (back) s -= walk + SNIFF;
  const moving = s < walk, k = Math.min(1, s / walk), f = back ? 1 - k : k, way = back ? -1 : 1;
  return { x: a[0] + dx * f, z: a[1] + dz * f, h: Math.atan2(dx * way, dz * way), moving: moving ? SPEED : 0 };
}

// The dog near enough to (x, z) to frighten cats, or -1.
export function dogNear(x, z, t, r) {
  for (let i = 0; i < DOGS.length; i++) { const d = dogAt(i, t); if (Math.hypot(d.x - x, d.z - z) < r) return i; }
  return -1;
}

// Where n frightened cats run to: close by, but not underfoot. taken: spots with a cat already.
export function boltTo(i, x, z, n, taken = []) {
  const free = DOGS[i].runs.map(([px, pz]) => ({ x: px, z: pz, d: Math.hypot(px - x, pz - z) }))
    .filter((p) => p.d > 3.5 && !taken.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < 1.5)).sort((p, q) => p.d - q.d);
  const out = [];
  // spread them round about rather than all to one side
  for (const gap of [4, 2, 0]) for (const p of free) {
    if (out.length >= n) return out;
    if (!out.includes(p) && out.every((q) => Math.hypot(q.x - p.x, q.z - p.z) >= gap)) out.push(p);
  }
  return out;
}
