// Cartoon cats, one look per kind from cats-data.js. Each kind's shapes are
// built once and shared. A cat is body, head, two ears, a four-piece tail and four legs,
// so it can walk, sit, look about and curl up asleep. Faces +z.
import * as THREE from 'three';
import { Merger, VC, U } from './merge.js';
import { KIND } from './cats-data.js';
import { mix, dark, pale } from './figure.js';
import { glow, canvasTex } from './kit.js';

const cache = new Map();
const PI = Math.PI;

// the tail's resting curve: up and back from the rump, tip curling forward
const TAIL_PTS = [[0, 0, 0], [0, 0.11, -0.12], [0, 0.25, -0.19], [0, 0.39, -0.19], [0, 0.5, -0.12]];

function tubeGeo(points, r0, r1, seg = 14) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, seg, 1, 8, false);
  const p = g.attributes.position, ring = 9, v = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, r = r0 + (r1 - r0) * t, o = curve.getPointAt(t);
    for (let j = 0; j < ring; j++) { v.fromBufferAttribute(p, i * ring + j).sub(o).multiplyScalar(r).add(o); p.setXYZ(i * ring + j, v.x, v.y, v.z); }
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}

function parts(kindId) {
  if (cache.has(kindId)) return cache.get(kindId);
  const k = KIND[kindId];
  const base = k.base, alt = k.alt, fl = k.fluff || 1;
  const pointsCol = k.pattern === 'points' ? alt : base;
  const belly = k.pattern === 'tuxedo' ? alt : k.pattern === 'points' ? pale(base, 0.3) : pale(base, 0.25);
  const body = new Merger(), head = new Merger(), leg = new Merger();

  // ---------- body (origin at the ground, cat centre) ----------
  body.sph(1, base, 0, 0.42, 0, 0.185 * fl, 0.18 * fl, 0.35, 18, 12);                 // torso
  body.sph(1, belly, 0, 0.34, 0.02, 0.15 * fl, 0.1, 0.27, 12, 8);                   // pale underside
  body.sph(1, belly, 0, 0.4, 0.17, 0.14 * fl, 0.16, 0.16, 12, 8);                   // chest
  body.sph(1, base, 0, 0.52, 0.24, 0.11 * fl, 0.12, 0.12, 12, 8);                   // neck
  for (const sx of [-1, 1]) {
    body.sph(1, base, sx * 0.075 * fl, 0.44, 0.17, 0.09 * fl, 0.12, 0.1, 10, 8);      // shoulders
    body.sph(1, base, sx * 0.095 * fl, 0.4, -0.2, 0.11 * fl, 0.15, 0.15, 12, 8);      // thighs, so the back legs have haunches
  }
  if (fl > 1.1) for (let i = 0; i < 9; i++) {
    // a fluffy ruff round the chest
    const a = -1.1 + i * 0.275;
    body.sph(0.06, i % 2 ? belly : pale(belly, 0.1), Math.sin(a) * 0.13 * fl, 0.47 - Math.abs(a) * 0.04, 0.27 + Math.cos(a) * 0.05, 1, 1.3, 0.8, 8, 6);
  }
  if (k.pattern === 'stripes') for (let i = 0; i < 6; i++) {
    // tabby stripes: thin bands over the back and down the sides, not full hoops
    const z = -0.27 + i * 0.1, r = 0.186 * fl * Math.sqrt(Math.max(0.2, 1 - (z / 0.35) ** 2));
    body.add(new THREE.TorusGeometry(r, 0.016, 4, 14, PI * 0.8).toNonIndexed(), alt, 0, 0.42, z, [0, PI / 2, PI * 0.1 + (i % 2 ? 0.06 : -0.06)], [1, 1, 0.55]);
  }
  if (k.pattern === 'spots') for (let i = 0; i < 16; i++) {
    const a = (i * 2.4) % PI, z = -0.28 + (i % 6) * 0.11;
    body.sph(0.04, alt, Math.cos(a) * 0.19 * fl, 0.42 + Math.sin(a) * 0.19, z, 1, 1, 0.6, 6, 4);
  }
  if (k.pattern === 'patches' || k.pattern === 'mottle') {
    const n = k.pattern === 'mottle' ? 10 : 4;
    for (let i = 0; i < n; i++) {
      const a = 0.4 + ((i * 1.7) % 2.4), z = -0.25 + ((i * 0.37) % 0.5), c = k.alt2 && i % 2 ? k.alt2 : alt;
      // flat patches lying on the fur: thin across, turned to follow the body's curve
      const m = k.pattern === 'mottle', sx = i % 2 ? 1 : -1, r = m ? 0.08 : 0.12, zz = Math.sqrt(Math.max(0.15, 1 - (z / 0.35) ** 2));
      body.add(U.sph(8, 6), c, Math.cos(a) * 0.178 * fl * sx * zz, 0.42 + Math.sin(a) * 0.172 * fl * zz, z, [0, 0, sx * (a - PI / 2) + (sx < 0 ? 0 : 0)], [r, 0.03, r * 1.2]);
    }
  }
  // collar with a bell
  body.add(new THREE.TorusGeometry(0.115 * fl, 0.022, 6, 16).toNonIndexed(), k.wear === 'santa' ? '#2e7d3a' : '#d8303c', 0, 0.55, 0.26, [1.1, 0, 0]);
  body.sph(0.032, '#f5c518', 0, 0.47, 0.35, 1, 1, 1, 8, 6);
  if (k.wear === 'bowtie') { body.add(new THREE.ConeGeometry(0.06, 0.12, 4).toNonIndexed(), '#1d1d26', -0.05, 0.5, 0.37, [0, 0, PI / 2]); body.add(new THREE.ConeGeometry(0.06, 0.12, 4).toNonIndexed(), '#1d1d26', 0.05, 0.5, 0.37, [0, 0, -PI / 2]); }
  if (k.wear === 'ring') body.add(new THREE.TorusGeometry(0.27 * fl, 0.08, 8, 18).toNonIndexed(), '#ff4f8b', 0, 0.42, 0, [PI / 2, 0, 0]);
  if (k.wear === 'surf') for (let i = 0; i < 9; i++) { const a = i / 9 * PI * 2; body.sph(0.035, ['#ff6f3c', '#ffe14d', '#ff4f8b'][i % 3], Math.cos(a) * 0.13, 0.56 + Math.sin(a) * 0.04, 0.24 + Math.sin(a) * 0.12, 1, 1, 1, 6, 4); }
  if (k.wear === 'sailor') body.add(new THREE.BoxGeometry(0.34, 0.06, 0.2).toNonIndexed(), '#2a4f8f', 0, 0.58, 0.2, [0.5, 0, 0]);

  // ---------- legs ----------
  const legCol = k.pattern === 'tuxedo' ? alt : pointsCol;
  // one leg, pivoting at the hip; each cat has four copies so they can step one at a time
  leg.cyl(0.06, 0.042, 0.4, pointsCol === base ? base : alt, 0, -0.38, 0, 8);
  leg.sph(0.06, legCol, 0, -0.36, 0.025, 1, 0.55, 1.25, 10, 6);
  for (const tx of [-0.022, 0, 0.022]) leg.sph(0.018, dark(legCol, 0.12), tx, -0.37, 0.085, 1, 0.7, 0.7, 6, 4);   // toes

  // ---------- head (origin at the neck) ----------
  const ear = k.ears || 1, eyeY = 0.11, H = (fn) => fn(head), ears = [];
  head.sph(0.2 * fl, base, 0, 0.09, 0.1, 1.1, 0.9, 0.95, 18, 12);
  // cheeks make the face wide and round, as a cat's is
  for (const sx of [-1, 1]) head.sph(0.11 * fl, base, sx * 0.1, 0.01, 0.16, 1, 0.78, 0.85, 12, 8);
  const mask = k.pattern === 'points' ? alt : k.pattern === 'tuxedo' ? alt : pale(base, 0.35);
  // a fluffier (bigger) head pushes the face forward, so the eyes and nose stay on its surface
  const dz = 0.19 * (fl - 1);
  head.push(0, 0, dz);
  if (k.pattern === 'points') head.sph(0.13, alt, 0, 0.05, 0.2, 1, 0.9, 0.7, 10, 8);
  head.sph(0.055, mask, -0.042, 0.02, 0.27, 1.1, 0.85, 0.9, 10, 8);              // whisker pads
  head.sph(0.055, mask, 0.042, 0.02, 0.27, 1.1, 0.85, 0.9, 10, 8);
  head.sph(0.04, mask, 0, -0.035, 0.25, 1, 0.8, 0.9, 8, 6);                        // chin
  head.sph(0.025, '#f08a9a', 0, 0.06, 0.315, 1.3, 0.75, 0.8, 8, 6);                 // nose
  const line = dark(mask, 0.55);
  head.rod([0, 0.045, 0.318], [0, 0.015, 0.322], 0.004, line);                     // the little mouth under the nose
  for (const sx of [-1, 1]) { head.rod([0, 0.015, 0.322], [sx * 0.018, 0.005, 0.318], 0.004, line); head.rod([sx * 0.018, 0.005, 0.318], [sx * 0.036, 0.016, 0.308], 0.004, line); }
  const earCol = k.pattern === 'points' || k.pattern === 'tuxedo' ? (k.pattern === 'points' ? alt : base) : base;
  for (const sx of [-1, 1]) {
    // each ear is its own piece, hinged at its base, so it can twitch and turn
    const E = new Merger(), h = 0.18 * ear;
    E.add(new THREE.ConeGeometry(0.085 * ear, h, 4).toNonIndexed(), earCol, 0, h / 2, 0, [0, PI / 4, 0], [1, 1, 0.55]);
    E.add(new THREE.ConeGeometry(0.055 * ear, 0.12 * ear, 4).toNonIndexed(), '#f4a7b4', -sx * 0.004, h / 2 - 0.01, 0.022, [0, PI / 4, 0], [1, 1, 0.3]);
    if (k.tufts) E.add(new THREE.ConeGeometry(0.02, 0.09, 4).toNonIndexed(), dark(base, 0.4), 0, h + 0.03, 0);
    if (fl > 1.1) for (const dx of [-0.02, 0.015]) E.add(new THREE.ConeGeometry(0.012, 0.07, 4).toNonIndexed(), '#ffffff', dx, h * 0.35, 0.03, [0.3, 0, sx * 0.2]);   // fur in the ears
    ears.push({ geo: E.geometry(), x: sx * 0.12 * fl, y: 0.08 + 0.16 * fl - h / 2, z: 0.07, sx });
    // eyes: big and almond shaped, with a slit and a shine
    head.sph(0.058, k.eyes, sx * 0.088, eyeY, 0.245, 1.1, 1.05, 0.55, 14, 10);
    head.sph(0.02, '#141014', sx * 0.088, eyeY, 0.273, 0.55, 1.9, 0.4, 8, 6);
    head.sph(0.013, '#ffffff', sx * 0.088 + 0.018, eyeY + 0.024, 0.279, 1, 1, 0.5, 6, 4);
    for (const dy of [-0.012, 0.012]) head.rod([sx * 0.07, 0.03 + dy, 0.29], [sx * 0.26, 0.05 + dy * 3, 0.26], 0.004, '#ffffff');
  }
  if (k.pattern === 'stripes') for (const sx of [-1, 0, 1]) head.add(new THREE.BoxGeometry(0.018, 0.08, 0.03).toNonIndexed(), alt, sx * 0.035, 0.23, 0.24, [0.6, 0, sx * 0.3]);
  switch (k.wear) {
    case 'pirate':
      head.add(new THREE.CylinderGeometry(0.16, 0.2, 0.1, 3).toNonIndexed(), '#1d1d26', 0, 0.28, 0.08, [0, PI, 0], [1.35, 1, 1]);
      head.cyl(0.11, 0.14, 0.12, '#1d1d26', 0, 0.28, 0.08, 10);
      head.sph(0.03, '#ffffff', 0, 0.33, 0.24, 1, 1, 0.4, 6, 4);
      head.sph(0.055, '#1d1d26', 0.085, eyeY, 0.27, 1, 1, 0.4, 8, 6);
      head.rod([-0.17, 0.2, 0.15], [0.2, 0.08, 0.2], 0.008, '#1d1d26');
      break;
    case 'surf':
      for (const sx of [-1, 1]) head.sph(0.065, '#1d1d26', sx * 0.085, eyeY, 0.29, 1.1, 0.8, 0.35, 10, 6);
      head.box(0.2, 0.015, 0.015, '#1d1d26', 0, eyeY + 0.03, 0.29);
      break;
    case 'sailor':
      head.cyl(0.15, 0.15, 0.08, '#ffffff', 0, 0.25, 0.08, 14); head.cyl(0.152, 0.152, 0.03, '#2a4f8f', 0, 0.25, 0.08, 14); head.cyl(0.07, 0.07, 0.06, '#ffffff', 0, 0.32, 0.08, 10);
      break;
    case 'souwester':
      head.dome(0.19, '#f2c230', 0, 0.18, 0.06, 0.8, 14); head.cyl(0.26, 0.28, 0.03, '#f2c230', 0, 0.17, 0.02, 16);
      break;
    case 'pasty':
      head.add(new THREE.SphereGeometry(1, 12, 6, 0, PI * 2, 0, PI / 2).toNonIndexed(), '#e3a24c', 0, -0.03, 0.33, [0, PI / 2, 0], [0.14, 0.06, 0.07]);
      for (let i = 0; i < 5; i++) head.sph(0.014, '#c47c2a', -0.1 + i * 0.05, 0.03, 0.33, 1, 1, 1, 6, 4);
      break;
    case 'beret':
      head.sph(0.17, '#c22b3a', -0.02, 0.24, 0.07, 1.1, 0.35, 1.05, 12, 8); head.cyl(0.01, 0.015, 0.05, '#c22b3a', -0.02, 0.29, 0.07, 6);
      break;
    case 'icecream':
      head.cone(0.07, 0.18, '#e0a456', 0.05, 0.22, 0.05, 10);
      head.add(new THREE.ConeGeometry(0.07, 0.18, 10).toNonIndexed(), '#e0a456', 0.05, 0.31, 0.05, [PI, 0, 0]);
      head.sph(0.085, '#ffd1e0', 0.05, 0.44, 0.05, 1, 0.9, 1, 10, 8); head.sph(0.025, '#c22b3a', 0.05, 0.53, 0.05, 1, 1, 1, 6, 4);
      head.sph(0.03, '#ffd1e0', 0.02, -0.0, 0.3, 1.4, 0.6, 0.6, 6, 4);
      break;
    case 'bowtie':
      head.add(new THREE.TorusGeometry(0.05, 0.007, 6, 16).toNonIndexed(), '#e2b23c', -0.085, eyeY, 0.282);
      head.rod([-0.135, eyeY, 0.28], [-0.16, -0.08, 0.22], 0.003, '#e2b23c');
      break;
    case 'telescope':
      head.add(new THREE.CylinderGeometry(0.03, 0.04, 0.3, 10).rotateX(PI / 2).toNonIndexed(), '#b5893a', 0.085, eyeY, 0.42);
      head.add(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10).rotateX(PI / 2).toNonIndexed(), '#6b4a20', 0.085, eyeY, 0.57);
      break;
    case 'santa':
      head.cyl(0.19, 0.2, 0.06, '#ffffff', 0, 0.19, 0.08, 16);
      head.add(new THREE.ConeGeometry(0.17, 0.32, 14).toNonIndexed(), '#c9302c', 0, 0.37, 0.04, [-0.5, 0, 0.2]);
      head.sph(0.05, '#ffffff', -0.05, 0.47, -0.1, 1, 1, 1, 8, 6);
      break;
  }

  head.pop();

  // ---------- tail (origin at its root) ----------
  const tc = k.pattern === 'points' ? alt : base, tipC = k.pattern === 'tuxedo' ? base : k.pattern === 'stripes' ? alt : tc;
  const tailR = k.id === 'sphynx' ? 0.03 : 0.045 * fl;
  // Four pieces, each hinged at the end of the one before, so the tail can bend in a wave.
  const tails = [];
  TAIL_PTS.slice(1).forEach((q, i) => {
    const M = new Merger(), o = TAIL_PTS[i], d = [q[0] - o[0], q[1] - o[1], q[2] - o[2]];
    const r0 = tailR * (1 - 0.06 * i), r1 = tailR * (1 - 0.06 * (i + 1));
    M.add(tubeGeo([[0, 0, 0], d.map((v) => v * 0.5), d], r0, r1, 4), tc);
    M.sph(r0 * 0.98, tc, 0, 0, 0, 1, 1, 1, 8, 6);                                    // joint, hides the gap when bent
    if (i === TAIL_PTS.length - 2) M.sph(r1 * 0.98, tipC, ...d, 1, 1, 1, 8, 6);       // tip
    if (k.pattern === 'stripes') M.add(new THREE.TorusGeometry(r0 * 1.02, 0.012, 4, 10).toNonIndexed(), alt, ...d.map((v) => v * 0.55), [Math.atan2(d[1], -d[2]) , 0, 0]);
    tails.push(M.geometry());
  });

  // eyelids, in the head's colour, hinged at the top of each eye so the cat can blink and sleep
  const lid = new Merger();
  lid.sph(0.064, k.pattern === 'points' ? alt : k.pattern === 'tuxedo' && k.wear !== 'pirate' ? base : base, 0, -0.062, 0, 1.12, 1, 0.62, 12, 8);
  lid.rod([-0.06, -0.12, 0.035], [0.06, -0.12, 0.035], 0.005, '#1a1416');          // the closed eye's line
  const out = { body: body.geometry(), head: head.geometry(), tails, leg: leg.geometry(), ears, lid: lid.geometry(), eyeY, dz, hat: ['pirate', 'sailor', 'souwester', 'beret'].includes(k.wear), size: k.size || 1 };
  cache.set(kindId, out);
  return out;
}

// Floating markers over cats still waiting to be found.
let pawTex = null, starTex = null;
function marker(special) {
  if (!pawTex) {
    const draw = (col) => (c, w, h) => {
      c.fillStyle = col;
      c.beginPath(); c.ellipse(w / 2, h * 0.64, w * 0.2, h * 0.17, 0, 0, 7); c.fill();
      for (const [x, y] of [[0.26, 0.38], [0.42, 0.26], [0.58, 0.26], [0.74, 0.38]]) { c.beginPath(); c.ellipse(w * x, h * y, w * 0.08, h * 0.1, 0, 0, 7); c.fill(); }
    };
    pawTex = canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#ffffff'; c.beginPath(); c.arc(w / 2, h / 2, w / 2 - 2, 0, 7); c.fill(); draw('#ff4f8b')(c, w, h); });
    starTex = canvasTex(64, 64, (c, w, h) => {
      c.fillStyle = '#ffd23f'; c.strokeStyle = '#ffffff'; c.lineWidth = 4; c.beginPath();
      for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, r = i % 2 ? w * 0.2 : w * 0.46; c.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); }
      c.closePath(); c.fill(); c.stroke();
    });
    for (const t of [pawTex, starTex]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.repeat.set(1, 1); }
  }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: special ? starTex : pawTex, depthWrite: false }));
  s.scale.setScalar(special ? 0.9 : 0.6);
  return s;
}

export function makeCat(kindId, seed = Math.random()) {
  const P = parts(kindId);
  const root = new THREE.Group(), rig = new THREE.Group();
  root.add(rig);
  rig.scale.setScalar(0.95 * P.size);
  const mk = (geo, parent, x, y, z) => { const m = new THREE.Mesh(geo, VC); m.castShadow = true; m.position.set(x, y, z); parent.add(m); return m; };
  const body = mk(P.body, rig, 0, 0, 0);
  const head = mk(P.head, body, 0, 0.58, 0.28);
  // tail pieces chained root to tip
  const tail = [];
  P.tails.forEach((geo, i) => {
    const o = TAIL_PTS[i], prev = TAIL_PTS[i - 1] || [0, 0, 0];
    tail.push(mk(geo, i ? tail[i - 1] : body, i ? o[0] - prev[0] : 0, i ? o[1] - prev[1] : 0.5, i ? o[2] - prev[2] : -0.32));
  });
  let flick = 0, flickT = 2 + seed * 4;
  // ears: resting tilt outwards; twitch (one ear at a time) and swivel (both turn back to listen)
  const ears = P.ears.map((e) => { const m = mk(e.geo, head, e.x, e.y, e.z); m.rotation.set(-0.1, 0, -e.sx * 0.3); return { m, sx: e.sx, tw: 0 }; });
  const lids = [-1, 1].map((sx) => { const m = mk(P.lid, head, sx * 0.088, P.eyeY + 0.062, 0.25 + P.dz); m.castShadow = false; m.scale.y = 0.01; m.visible = false; return m; });
  let blink = 0, blinkT = 1 + seed * 3, groom = 0, groomT = 4 + seed * 6;
  let earT = 1 + seed * 3, swivel = 0, swivelT = 4 + seed * 5, tilt = 0, tiltT = 3 + seed * 4;
  // legs: left front, right front, left back, right back
  const legs = [[-1, 0.22], [1, 0.22], [-1, -0.22], [1, -0.22]].map(([sx, z]) => mk(P.leg, body, sx * 0.11, 0.38, z));
  // A walk steps one foot at a time (left back, left front, right back, right front);
  // faster, it becomes a trot, with diagonal pairs together.
  const WALK = [0.25, 0.75, 0, 0.5], TROT = [0, 0.5, 0.5, 0];
  const special = KIND[kindId].rarity !== 'common' && KIND[kindId].rarity !== 'uncommon';
  const mark = marker(special);
  mark.position.y = 1.55 * P.size;
  root.add(mark);

  let t = seed * 100, mode = 'sit', look = 0, lookT = 0, gait = seed;
  // Idle cats pick a mood from their seed: sitting, curled up asleep, or standing about.
  const mood = seed < 0.4 ? 'sit' : seed < 0.65 ? 'sleep' : 'stand';
  const zzz = mood === 'sleep' ? new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 4, 8), glow('#ffffff')) : null;
  if (zzz) { zzz.position.set(0.15, 0.8, 0.3); root.add(zzz); }
  return {
    root, kind: kindId, mark,
    // speed: how fast it is moving (m/s); free: still waiting to be found
    update(dt, speed = 0, free = true) {
      t += dt;
      mark.visible = free;
      if (free) mark.position.y = 1.55 * P.size + Math.sin(t * 3) * 0.08;
      const walking = speed > 0.3;
      mode = walking ? 'walk' : free ? mood : 'sit';
      const k = 1 - Math.exp(-dt * 10);
      let bodyPitch = 0, bodyY = 0, fr = 0, bk = 0, hy = 0, hx = 0, stride = null;
      // tail: how far it sways, how fast, how upright, and how much the tip curls
      let tAmp = 0.28, tSpeed = 1.3, tUp = 0, tCurl = 0.15, tBend = 0;
      if (mode === 'walk') {
        gait += dt * Math.min(2.6, 0.9 + speed * 0.3);           // strides per second
        const trot = Math.min(1, Math.max(0, (speed - 2.2) / 1.5)), amp = 0.45 + trot * 0.2;
        stride = legs.map((_, i) => {
          const ph = (((gait + WALK[i] * (1 - trot) + TROT[i] * trot) % 1) + 1) % 1;
          // forward swing in the first 35% of the cycle (foot lifted), then a slow push back on the ground
          // (positive rotation.x swings the foot backwards)
          const sw = ph < 0.35 ? -Math.cos(ph / 0.35 * Math.PI) : Math.cos((ph - 0.35) / 0.65 * Math.PI);
          return { a: -sw * amp, lift: ph < 0.35 ? Math.sin(ph / 0.35 * Math.PI) * 0.05 : 0 };
        });
        bodyY = Math.abs(Math.sin(gait * Math.PI * 2)) * (0.015 + trot * 0.03);
        tAmp = 0.16; tSpeed = Math.PI * Math.min(2.6, 0.9 + speed * 0.3) * 0.5; tUp = -0.15; tCurl = 0.3;   // held up, gently bobbing
      } else if (mode === 'sit') {
        bodyPitch = -0.55; bodyY = -0.06; bk = -1.25; fr = 0.15; tUp = -0.7; tCurl = 0; tBend = 0.35; tAmp = 0.18; tSpeed = 0.9;   // tail lies on the ground, curving round
        lookT -= dt; if (lookT < 0) { lookT = 1.5 + Math.random() * 3; look = (Math.random() - 0.5) * 1.4; }
        hy = look; hx = 0.35;
        // now and then a sitting cat lifts a paw and gives it a wash
        groomT -= dt; if (groomT < 0) { groomT = 6 + Math.random() * 8; groom = 2.5; }
      } else if (mode === 'sleep') {
        bodyY = -0.26; bk = -1.4; fr = 1.4; hx = 0.55; hy = 0.5; tAmp = 0.04; tSpeed = 0.5; tUp = -1.35; tCurl = 0; tBend = 0.95;   // laid down and wrapped round the body, barely moving
      } else {
        lookT -= dt; if (lookT < 0) { lookT = 1 + Math.random() * 2.5; look = (Math.random() - 0.5) * 1.6; }
        hy = look;
      }
      groom = mode === 'sit' ? Math.max(0, groom - dt) : 0;
      const g = Math.min(1, groom * 3, (2.5 - groom) * 3);         // eases in and out of the wash
      if (g > 0) { hx += (0.75 - hx) * g + Math.sin(t * 9) * 0.08 * g; hy *= 1 - g; hy += 0.25 * g; }
      body.rotation.x += (bodyPitch - body.rotation.x) * k;
      body.position.y += (bodyY - body.position.y) * k;
      legs.forEach((l, i) => {
        let want = stride ? stride[i].a : i < 2 ? fr : bk;
        if (i === 1 && g > 0) want += (-1.7 - want) * g + Math.sin(t * 9 + 1) * 0.12 * g;    // the washing paw, up to the mouth
        const kk = stride ? 1 - Math.exp(-dt * 30) : k;
        l.rotation.x += (want - l.rotation.x) * kk;
        l.position.y += ((stride ? 0.38 + stride[i].lift : 0.38) - l.position.y) * kk;
      });
      // head: nods with each stride when walking, breathes when asleep, and every so often
      // a curious cat tilts its head to one side
      if (mode === 'walk') { hx += Math.sin(gait * Math.PI * 4) * 0.06 - 0.08; hy += Math.sin(gait * Math.PI * 2) * 0.05; }
      if (mode === 'sleep') hx += Math.sin(t * 1.8) * 0.03;
      tiltT -= dt;
      if (tiltT < 0) { tiltT = 2 + Math.random() * 5; tilt = mode === 'sit' || mode === 'stand' ? (Math.random() < 0.5 ? 0 : (Math.random() < 0.5 ? -1 : 1) * (0.2 + Math.random() * 0.15)) : 0; }
      head.rotation.y += (hy - head.rotation.y) * k * 0.5;
      head.rotation.x += (hx - head.rotation.x) * k * 0.5;
      head.rotation.z += ((mode === 'walk' || mode === 'sleep' ? 0 : tilt) - head.rotation.z) * k * 0.3;
      // ears: a quick twitch now and then, turning back together to listen, laid back
      // and relaxed when asleep, pricked forward when walking
      earT -= dt;
      if (earT < 0) { earT = (mode === 'sleep' ? 3 : 1.2) + Math.random() * 4; ears[Math.random() < 0.5 ? 0 : 1].tw = 1; }
      swivelT -= dt;
      if (swivelT < 0) { swivelT = 4 + Math.random() * 6; swivel = mode === 'sleep' || mode === 'walk' ? 0 : swivel ? 0 : 1; }
      for (const e of ears) {
        e.tw = Math.max(0, e.tw - dt * 5);
        const twitch = Math.sin(e.tw * Math.PI) * (mode === 'sleep' ? 0.25 : 0.45);
        const out = mode === 'sleep' ? 0.55 : mode === 'walk' ? 0.22 : 0.3;
        const want = P.hat ? [-0.1, 0, -e.sx * 0.3] : [
          (mode === 'walk' ? -0.25 : mode === 'sleep' ? 0.25 : -0.1) + twitch * 0.5 + swivel * 0.15,
          -e.sx * (swivel * 0.9 + Math.max(0, -e.sx * hy) * 0.3),
          -e.sx * (out + twitch),
        ];
        const ek = Math.min(1, dt * (e.tw > 0 ? 30 : 8));
        e.m.rotation.x += (want[0] - e.m.rotation.x) * ek;
        e.m.rotation.y += (want[1] - e.m.rotation.y) * ek;
        e.m.rotation.z += (want[2] - e.m.rotation.z) * ek;
      }
      // A wave runs from root to tip: each piece swings a little later and a little further
      // than the one before. Now and then the tip gives a quick flick.
      flickT -= dt;
      if (flickT < 0) { flickT = 2.5 + Math.random() * 5; if (mode !== 'sleep') flick = 1; }
      flick = Math.max(0, flick - dt * 2.2);
      const fk = Math.sin(flick * Math.PI) * (mode === 'walk' ? 0.3 : 0.6);
      tail.forEach((seg, i) => {
        const w = t * tSpeed - i * 0.75, gain = 0.55 + i * 0.3;
        seg.rotation.z += (tBend + Math.sin(w) * tAmp * gain + (i >= 2 ? fk * (i - 1) * 0.5 : 0) - seg.rotation.z) * Math.min(1, dt * 12);
        seg.rotation.x += ((i === 0 ? tUp : 0) + (i === 3 ? tCurl : i === 2 ? tCurl * 0.4 : 0) + Math.sin(w * 0.5 + 1) * 0.05 - seg.rotation.x) * Math.min(1, dt * 6);
      });
      // blinks: a slow, quick close now and then; shut when asleep; half shut when washing
      blinkT -= dt;
      if (blinkT < 0) { blinkT = 2 + Math.random() * 4; blink = 1; }
      blink = Math.max(0, blink - dt * 7);
      const shut = mode === 'sleep' ? 1 : Math.max(Math.sin(blink * Math.PI), g * 0.6);
      for (const l of lids) { l.scale.y += (0.01 + 0.99 * shut - l.scale.y) * Math.min(1, dt * 25); l.visible = l.scale.y > 0.08; }
      if (mode === 'sleep') { body.scale.y = 1 + Math.sin(t * 1.8) * 0.03; }
      else body.scale.y = 1;
      if (zzz) { zzz.visible = free && mode === 'sleep'; zzz.position.y = 0.6 + ((t * 0.3) % 1) * 0.6; zzz.material.opacity = 1; }
    },
  };
}
