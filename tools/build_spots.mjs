// Works out places a cat can wait, so the town server doesn't have to build the
// whole town to find one. Run after changing the map or anything solid: npm run spots
import { writeFileSync } from 'node:fs';
import { setupWorld } from '../js/setup.js';
import { HQ } from '../js/sights.js';
import { rng } from '../js/geom.js';

const { terrain, nav } = setupWorld(), rand = rng(2026), spots = [];
for (let tries = 0; tries < 60000 && spots.length < 900; tries++) {
  const p = nav.randomPoint(rand), side = rand() < 0.5 ? -1 : 1, off = 1.2 + rand() * 6.5;
  const x = +(p.x - p.dz * side * off).toFixed(1), z = +(p.z + p.dx * side * off).toFixed(1);
  if (!terrain.roomy(x, z, 0.5) || !terrain.clearLine(p.x, p.z, x, z)) continue;
  if (Math.hypot(x - HQ.x, z - HQ.z) < 16) continue;
  if (spots.some(([a, b]) => Math.hypot(a - x, b - z) < 4)) continue;
  spots.push([x, z]);
}
writeFileSync(new URL('../server/spots.js', import.meta.url),
  `// Made by tools/build_spots.mjs (npm run spots). Places a cat can wait: [x, z].\nexport const SPOTS = ${JSON.stringify(spots)};\n`);
console.log(`${spots.length} spots`);
