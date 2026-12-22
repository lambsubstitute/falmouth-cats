// Cartoon dogs, one per breed. Same build as the cats: a few merged shapes on
// hinges, so they walk, sniff, wag and bark. Faces +z.
import * as THREE from 'three';
import { Merger, VC, U } from './merge.js';
import { pale, dark } from './figure.js';
import { canvasTex, textSprite } from './kit.js';

// len: body length, leg: leg height, fat: girth, ears: flop | prick, snout: how long
const BREEDS = {
  labrador: { base: '#e2b872', alt: '#f0d6a4', len: 0.62, leg: 0.42, fat: 0.24, ears: 'flop', snout: 0.2, tail: 0.42, collar: '#d8303c' },
  dalmatian: { base: '#f7f5f0', alt: '#26242a', len: 0.6, leg: 0.48, fat: 0.21, ears: 'flop', earCol: '#26242a', snout: 0.2, tail: 0.44, spots: true, collar: '#2f7fd6' },
  bulldog: { base: '#c98f5e', alt: '#fbf3e6', len: 0.5, leg: 0.25, fat: 0.29, ears: 'small', snout: 0.09, tail: 0.1, bib: true, jowls: true, collar: '#2b2140' },
  corgi: { base: '#dd8a3e', alt: '#fff6e8', len: 0.62, leg: 0.17, fat: 0.21, ears: 'prick', snout: 0.16, tail: 0.13, bib: true, collar: '#2e7d3a' },
  terrier: { base: '#f3eee4', alt: '#a8683a', len: 0.42, leg: 0.27, fat: 0.17, ears: 'prick', earCol: '#a8683a', snout: 0.15, tail: 0.24, patch: true, collar: '#8a4fd8' },
};
const cache = new Map();

function parts(breed) {
  if (cache.has(breed)) return cache.get(breed);
  const k = BREEDS[breed], body = new Merger(), head = new Merger(), leg = new Merger(), tail = new Merger(), ear = [new Merger(), new Merger()];
  const y = k.leg + k.fat * 0.7, L = k.len, R = k.fat, earCol = k.earCol || dark(k.base, 0.16);
  // body: chest, middle, rump
  body.sph(1, k.base, 0, y + 0.02, L * 0.32, R * 1.02, R * 1.08, R * 1.1, 16, 12);
  body.sph(1, k.base, 0, y, 0, R * 0.92, R * 0.92, L * 0.6, 16, 12);
  body.sph(1, k.base, 0, y + 0.01, -L * 0.36, R * 0.95, R, R * 1.02, 16, 12);
  body.sph(1, k.bib ? k.alt : pale(k.base, 0.3), 0, y - R * 0.28, L * 0.36, R * 0.8, R * 0.85, R * 0.9, 14, 10);
  body.sph(1, k.base, 0, y + R * 0.75, L * 0.5, R * 0.62, R * 0.9, R * 0.62, 12, 10);                 // neck
  body.add(new THREE.TorusGeometry(R * 0.62, 0.028, 6, 18).toNonIndexed(), k.collar, 0, y + R * 1.05, L * 0.54, [1.15, 0, 0]);
  body.sph(0.035, '#f2c230', 0, y + R * 0.72, L * 0.54 + R * 0.62, 1, 1, 0.5, 8, 6);                  // tag
  if (k.spots) for (let i = 0; i < 20; i++) {
    const a = (i * 2.39996) % (Math.PI * 1.5) - Math.PI * 0.25, z = -L * 0.5 + (i / 19) * L, w = R * 0.93 * Math.sqrt(Math.max(0.35, 1 - (z / (L * 0.72)) ** 2));
    body.sph(0.035 + (i % 3) * 0.012, k.alt, Math.cos(a) * w, y + Math.sin(a) * w, z, 1, 1, 0.9, 7, 5);
  }
  if (k.patch) { body.sph(1, k.alt, R * 0.25, y + R * 0.35, -L * 0.2, R * 0.75, R * 0.7, R * 0.95, 12, 8); }
  // legs, hinged at the top
  leg.add(U.cyl(8, 1), k.base, 0, -k.leg, 0, null, [0.062, k.leg + 0.06, 0.062]);
  leg.sph(0.075, k.bib || k.spots ? k.alt === '#26242a' ? k.base : k.alt : pale(k.base, 0.25), 0, -k.leg + 0.045, 0.03, 1, 0.65, 1.3, 10, 6);
  // head, origin at its middle
  const s = k.snout, r = 0.19;
  head.sph(1, k.base, 0, 0, 0, r, r * 0.95, r * 0.95, 18, 14);
  if (k.patch) head.sph(1, k.alt, 0.075, 0.05, 0.05, r * 0.68, r * 0.7, r * 0.72, 12, 8);
  const muz = k.bib ? k.alt : pale(k.base, 0.3);
  head.sph(1, muz, 0, -0.055, 0.12 + s * 0.4, 0.1, 0.08, 0.06 + s * 0.62, 14, 10);
  if (k.jowls) for (const sx of [-1, 1]) head.sph(1, muz, sx * 0.075, -0.09, 0.17, 0.075, 0.09, 0.08, 10, 8);
  head.sph(1, '#1d1a20', 0, -0.015, 0.17 + s, 0.042, 0.032, 0.03, 10, 8);                             // nose
  head.sph(1, '#e8748a', 0.02, -0.135, 0.12 + s * 0.7, 0.036, 0.05, 0.02, 8, 6);                      // tongue out: friendly
  for (const sx of [-1, 1]) {
    head.sph(1, '#1b1519', sx * 0.08, 0.05, 0.155, 0.033, 0.042, 0.024, 10, 8);
    head.sph(1, '#ffffff', sx * 0.08 + 0.011, 0.066, 0.177, 0.011, 0.013, 0.008, 6, 4);
    head.rod([sx * 0.055, 0.115, 0.165], [sx * 0.105, 0.122, 0.145], 0.009, dark(k.base === '#f7f5f0' ? '#8a8a90' : k.base, 0.4));   // eyebrows, a bit hopeful
  }
  // ears, hinged where they join
  [-1, 1].forEach((sx, i) => {
    if (k.ears === 'prick') { ear[i].add(U.cone(8), earCol, 0, 0, 0, null, [0.07, 0.19, 0.04]); ear[i].add(U.cone(8), '#f0b3a8', 0, 0.015, 0.018, null, [0.045, 0.13, 0.03]); }
    else ear[i].sph(1, earCol, sx * 0.03, k.ears === 'small' ? -0.035 : -0.1, 0, 0.032, k.ears === 'small' ? 0.055 : 0.12, 0.068, 10, 8);
  });
  // tail, hinged at the root
  tail.rod([0, 0, 0], [0, k.tail * 0.75, -k.tail * 0.6], 0.032, k.base);
  tail.sph(0.036, k.bib || k.patch ? k.alt : k.base, 0, k.tail * 0.75, -k.tail * 0.6, 1, 1, 1, 8, 6);
  const out = { k, y, body: body.geometry(), head: head.geometry(), leg: leg.geometry(), tail: tail.geometry(), ear: ear.map((e) => e.geometry()) };
  cache.set(breed, out);
  return out;
}

let woofTex = null;
function woofSprite() {
  woofTex ||= canvasTex(128, 96, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.beginPath(); c.roundRect(4, 4, w - 8, h - 30, 24); c.fill();
    c.beginPath(); c.moveTo(w * 0.4, h - 30); c.lineTo(w * 0.5, h - 4); c.lineTo(w * 0.62, h - 30); c.fill();
    c.fillStyle = '#e8436f'; c.font = "800 38px 'Baloo 2', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Woof!', w / 2, 38);
  });
  woofTex.wrapS = woofTex.wrapT = THREE.ClampToEdgeWrapping; woofTex.repeat.set(1, 1);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: woofTex, depthWrite: false, depthTest: false }));
  s.scale.set(1.05, 0.79, 1);
  return s;
}

export function makeDog(breed, name) {
  const P = parts(breed), { k, y } = P;
  const root = new THREE.Group(), rig = new THREE.Group();
  root.add(rig); rig.scale.setScalar(1.35);
  const mk = (geo, parent, px, py, pz) => { const m = new THREE.Mesh(geo, VC); m.castShadow = true; m.position.set(px, py, pz); parent.add(m); return m; };
  const body = mk(P.body, rig, 0, 0, 0), hy = y + k.fat * 1.5 + 0.06, hz = k.len * 0.62 + 0.04;
  const head = mk(P.head, body, 0, hy, hz);
  const ears = [-1, 1].map((sx, i) => {
    const m = mk(P.ear[i], head, sx * (k.ears === 'prick' ? 0.1 : 0.165), k.ears === 'prick' ? 0.13 : 0.09, -0.02);
    m.rotation.z = k.ears === 'prick' ? -sx * 0.22 : sx * 0.18; return m;
  });
  const tail = mk(P.tail, body, 0, y + k.fat * 0.55, -k.len * 0.36 - k.fat * 0.75);
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => mk(P.leg, body, sx * k.fat * 0.62, k.leg + 0.02, sz * k.len * 0.36));
  const woof = woofSprite(); woof.position.y = (hy + 0.5) * 1.35 + 0.3; woof.visible = false; root.add(woof);
  const tag = textSprite(name, { size: 0.34, fg: '#ffffff', bg: '#8a5a34' }); tag.position.y = woof.position.y - 0.1; root.add(tag);
  let t = Math.random() * 9, gait = 0, bark = 0;
  return {
    root, tag,
    bark() { bark = 0.7; },
    // speed in m/s; look: how far to turn the head to watch someone (radians), or null
    update(dt, speed, look = null) {
      t += dt; bark = Math.max(0, bark - dt);
      const ease = 1 - Math.exp(-dt * 9), walking = speed > 0.2, keen = look !== null;
      if (walking) gait += dt * (2.4 - k.leg * 1.6) * 6.283;
      legs.forEach((l, i) => { const want = walking ? Math.sin(gait + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.55 : 0; l.rotation.x += (want - l.rotation.x) * (1 - Math.exp(-dt * 25)); });
      const hop = bark > 0 ? Math.abs(Math.sin(bark * 9)) * 0.09 : 0;
      body.position.y = (walking ? Math.abs(Math.sin(gait)) * 0.025 : 0) + hop;
      // nose down for a sniff when standing about
      const nod = bark > 0 ? -0.35 + Math.sin(bark * 26) * 0.15 : keen ? -0.05 : walking ? Math.sin(gait) * 0.05 : 0.75 + Math.sin(t * 7) * 0.08;
      const low = !walking && !keen && bark <= 0 ? 0.2 : 0;
      head.rotation.x += (nod - head.rotation.x) * ease;
      head.rotation.y += ((keen ? Math.max(-1.1, Math.min(1.1, look)) : 0) - head.rotation.y) * ease;
      head.position.y += (hy - low - head.position.y) * ease;
      tail.rotation.z = Math.sin(t * (keen ? 17 : 9)) * (keen ? 0.75 : 0.4);
      ears.forEach((e, i) => { e.rotation.x = walking && k.ears !== 'prick' ? Math.sin(gait * 2 + i) * 0.14 : 0; });
      woof.visible = bark > 0; tag.visible = !woof.visible;
    },
  };
}
