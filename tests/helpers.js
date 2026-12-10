// One shared world for all tests: building it takes a few hundred milliseconds.
import { setupWorld } from '../js/setup.js';

let world = null;
export function getWorld() {
  if (!world) world = setupWorld();
  return world;
}

// Every 0.5 m step along a polyline.
export function* walkLine(pts, step = 0.5) {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
    const L = Math.hypot(bx - ax, bz - az);
    for (let s = 0; s <= L; s += step) yield [ax + ((bx - ax) * s) / L, az + ((bz - az) * s) / L];
  }
}
