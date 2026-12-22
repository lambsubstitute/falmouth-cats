// Works out where the dogs walk: straight strolls in open ground, always with room to
// go round, mostly off the paths everyone uses, plus places close by for frightened cats to run to. Run after changing the
// map or anything solid: npm run spots
import { writeFileSync } from 'node:fs';
import { setupWorld } from '../js/setup.js';
import { HQ, START } from '../js/sights.js';
import { KINDS } from '../js/cats-data.js';
import { project, rng } from '../js/geom.js';

// Where each dog likes to be: [name, breed, x, z, how far from there it may go]
const DOGS = [
  ['Rolo', 'labrador', -140, 162, 34],        // Gylly
  ['Pepper', 'dalmatian', 66, 52, 40],        // Castle Beach
  ['Tugboat', 'bulldog', -181, 48, 34],       // Fox Rosehill Gardens
  ['Doris', 'corgi', -213, -160, 34],         // The Moor
  ['Scamp', 'terrier', -296, 250, 40],        // Swanpool
  ['Waffles', 'labrador', 229, 89, 45],       // Pendennis Castle
  ['Olive', 'terrier', -66, 100, 34],         // Princess Pavilion
];
const { terrain: g, nav } = setupWorld(), rand = rng(7), out = [];
const special = KINDS.filter((k) => k.spot).map((k) => k.spot);
const far = (x, z, [a, b], d) => Math.hypot(x - a, z - b) > d;
const onPath = (x, z) => nav.edges.some(([a, b]) => project([x, z], nav.nodes[a], nav.nodes[b]).d < 3.2);
const MIX = [0.3, 0.5];   // share of the walk on paths people use: too little and nobody meets a dog
const SIDE = 4.5;   // clear ground wanted beside a dog, so you can always walk round it

for (const [name, breed, cx, cz, reach] of DOGS) {
  let best = null;
  for (let n = 0; n < 40000; n++) {
    const pt = () => { const a = rand() * 6.283, r = reach * Math.sqrt(rand()); return [cx + Math.cos(a) * r, cz + Math.sin(a) * r]; };
    const [a, b] = [pt(), pt()], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 16 || L > 34 || (best && L <= best.L)) continue;
    const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
    let left = true, right = true, ok = true, busy = 0, steps = 0;
    for (let s = 0; s <= L && ok && (left || right); s += 0.8) {
      const x = a[0] + dx * s, z = a[1] + dz * s;
      ok = g.roomy(x, z, 0.8) && far(x, z, HQ.door, 40) && far(x, z, [START.x, START.z], 40) && special.every((p) => far(x, z, p, 7));
      const side = (k) => g.roomy(x - dz * SIDE * k, z + dx * SIDE * k, 0.5) && g.clearLine(x, z, x - dz * SIDE * k, z + dx * SIDE * k);
      left &&= side(1); right &&= side(-1);
      steps++; if (onPath(x, z)) busy++;
    }
    if (!ok || !(left || right) || busy < steps * MIX[0] || busy > steps * MIX[1] || !nav.anchor(...a, g.clearLine)) continue;
    best = { a, b, L, dx, dz, busy: busy / steps };
  }
  if (!best) { console.log('no room for', name); continue; }
  // Bolt-holes: walkable, seen from the walk, off the walk itself, spaced out.
  const runs = [];
  for (let n = 0; n < 6000 && runs.length < 40; n++) {
    const s = rand() * best.L, a = rand() * 6.283, r = 4 + rand() * 6;
    const ox = best.a[0] + best.dx * s, oz = best.a[1] + best.dz * s, x = +(ox + Math.cos(a) * r).toFixed(1), z = +(oz + Math.sin(a) * r).toFixed(1);
    if (!g.roomy(x, z, 0.5) || !g.clearLine(ox, oz, x, z) || !nav.anchor(x, z, g.clearLine)) continue;
    if (runs.some(([p, q]) => Math.hypot(p - x, q - z) < 2)) continue;
    runs.push([x, z]);
  }
  out.push({ name, breed, a: best.a.map((v) => +v.toFixed(1)), b: best.b.map((v) => +v.toFixed(1)), runs });
  console.log(name.padEnd(8), `${best.L.toFixed(0)} m walk at`, out.at(-1).a, `${runs.length} bolt-holes, ${Math.round(best.busy * 100)}% on paths`);
}
writeFileSync(new URL('../js/dogs-data.js', import.meta.url),
  `// Made by tools/build_dogs.mjs (npm run spots). Each dog strolls from a to b and back;\n// runs: places nearby for frightened cats to bolt to.\nexport const DOGS = [\n${out.map((d) => '  ' + JSON.stringify(d)).join(',\n')},\n];\n`);
