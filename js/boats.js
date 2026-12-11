// Boats for the harbour and the bay, each built as one merged mesh, bow towards +z,
// y = 0 at the waterline. Kinds:
//   yacht    moored, sail furled under a blue cover on the boom
//   sailing  a yacht under way, mainsail and jib up
//   working  a Falmouth working boat (oyster dredger): dark hull, red gaff sails
//   fishing  a crabber with a wheelhouse, gantry, pots, nets and buoys
//   launch   a small motor boat with a cuddy and windscreen
//   dinghy   a little rowing boat with oars
//   ferry    the St Mawes ferry
import * as THREE from 'three';
import { Merger } from './merge.js';

const PI = Math.PI;
const hullCache = new Map();

// A hull seen from above: flat transom at the back, sides curving in to a point at
// the bow, pushed down from the deck to below the water.
function hullGeo(L, W, top, bottom, bow = 0.42) {
  const key = [L, W, top, bottom, bow].join();
  if (hullCache.has(key)) return hullCache.get(key);
  const sh = new THREE.Shape(), z0 = -L / 2, zb = L / 2 - L * bow;
  sh.moveTo(-W * 0.42, z0);
  sh.lineTo(W * 0.42, z0);
  sh.quadraticCurveTo(W / 2, z0, W / 2, z0 + L * 0.12);
  sh.lineTo(W / 2, zb);
  sh.quadraticCurveTo(W / 2, L / 2 - L * 0.08, 0, L / 2);
  sh.quadraticCurveTo(-W / 2, L / 2 - L * 0.08, -W / 2, zb);
  sh.lineTo(-W / 2, z0 + L * 0.12);
  sh.quadraticCurveTo(-W / 2, z0, -W * 0.42, z0);
  // extrude along +z of the shape space, then lay it flat: shape y becomes world z
  const g = new THREE.ExtrudeGeometry(sh, { depth: top - bottom, bevelEnabled: false, curveSegments: 6 });
  g.rotateX(PI / 2).translate(0, top, 0);
  // and taper the bottom in, so the hull has a rounded belly rather than straight sides
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = (top - p.getY(i)) / (top - bottom);
    p.setX(i, p.getX(i) * (1 - 0.45 * t * t));
  }
  p.needsUpdate = true;
  const out = g.toNonIndexed();
  out.computeVertexNormals();
  hullCache.set(key, out);
  return out;
}
// The hull's half-width at z, for placing things on deck.
const flatTri = (a, b, c) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...b], 3));
  g.computeVertexNormals();
  return g;
};

function hull(M, L, W, colour, { top = 0.7, bottom = -0.6, deck = '#e8ddc4', stripe = '#ffffff', boot = '#c0392b' } = {}) {
  M.add(hullGeo(L, W, top, bottom), colour);
  M.add(hullGeo(L * 1.005, W * 1.01, 0.08, -0.08), boot);                 // boot-top stripe at the waterline
  M.add(hullGeo(L * 1.004, W * 1.008, top - 0.04, top - 0.14), stripe);   // a sheer stripe under the deck edge
  M.add(hullGeo(L * 0.96, W * 0.94, top + 0.04, top - 0.02), deck);       // the deck
}

// sail: a flat triangle from the tack (foot, front) to the clew (foot, back) and the head
function sail(M, tack, clew, head, colour) { M.add(flatTri(tack, clew, head), colour); }

export function makeBoat(kind, colour = '#ffffff', seed = 0.5) {
  const M = new Merger();
  if (kind === 'yacht' || kind === 'sailing') {
    const L = 8 + seed * 3, W = 2.6, mast = L * 1.25;
    hull(M, L, W, colour, { stripe: seed < 0.5 ? '#1f3f66' : '#c0392b' });
    M.box(1.7, 0.7, L * 0.32, '#f6f3ea', 0, 0.7, -L * 0.05);                // cabin
    for (const sx of [-1, 1]) M.box(0.04, 0.22, L * 0.24, '#26323d', sx * 0.86, 1.05, -L * 0.05);   // cabin windows
    M.box(1.5, 0.08, 1.6, '#c9a46a', 0, 0.74, -L * 0.36);                   // cockpit sole
    M.box(1.8, 0.35, 0.06, '#f6f3ea', 0, 0.74, -L * 0.45);
    M.cyl(0.07, 0.08, mast, '#d9dde2', 0, 0.7, L * 0.08, 6);                  // mast
    // rigging: forestay to the bow, backstay to the stern, shrouds to the sides
    M.rod([0, 0.7 + mast, L * 0.08], [0, 0.75, L / 2 - 0.2], 0.015, '#9aa3ab');
    M.rod([0, 0.7 + mast, L * 0.08], [0, 0.8, -L / 2 + 0.2], 0.015, '#9aa3ab');
    for (const sx of [-1, 1]) M.rod([0, 0.7 + mast * 0.8, L * 0.08], [sx * W * 0.48, 0.75, L * 0.06], 0.012, '#9aa3ab');
    const boomY = 1.9;
    if (kind === 'yacht') {
      M.add(U_CYL(), '#d9dde2', 0, boomY, L * 0.08 - L * 0.21, [PI / 2, 0, 0], [0.06, L * 0.42, 0.06]);    // boom
      M.add(U_CYL(), '#1f4f8f', 0, boomY + 0.15, L * 0.08 - L * 0.2, [PI / 2, 0, 0], [0.2, L * 0.38, 0.2]);   // sail cover
      M.cyl(0.13, 0.13, 0.9, '#f4f1e8', 0, 0.75, L * 0.42, 6);              // furled jib on the forestay
      M.sph(0.25, '#f4f1e8', 0.9, 0.7, -L * 0.15, 1, 1.6, 1, 6, 4);          // fenders over the side
      M.sph(0.25, '#f4f1e8', 0.9, 0.7, L * 0.1, 1, 1.6, 1, 6, 4);
    } else {
      M.add(U_CYL(), '#d9dde2', 0, boomY, L * 0.08 - L * 0.21, [PI / 2, 0, 0], [0.06, L * 0.42, 0.06]);
      sail(M, [0, boomY, L * 0.08], [0, boomY, L * 0.08 - L * 0.42], [0, 0.7 + mast - 0.3, L * 0.08], '#fffdf6');   // mainsail
      sail(M, [0, 0.95, L / 2 - 0.3], [0.1, 1.2, L * 0.02], [0, 0.7 + mast * 0.85, L * 0.12], '#f4f1e8');            // jib
      for (let k = 1; k < 4; k++) M.box(0.03, 0.04, L * 0.42 * (1 - k / 4.2), '#d9d4c8', 0.02, boomY + (mast - 1.5) * k / 4, L * 0.08 - L * 0.21 * (1 - k / 4.2));   // battens
    }
  } else if (kind === 'working') {
    const L = 9, W = 2.8;
    hull(M, L, W, '#1d2a33', { stripe: '#c9a46a', deck: '#b58a5a', boot: '#8a2f2f' });
    M.cyl(0.11, 0.13, 8.5, '#c9a46a', 0, 0.7, L * 0.18, 6);
    M.add(U_CYL(), '#c9a46a', 0, 1.6, L * 0.18 - 3.2, [PI / 2, 0, 0], [0.08, 6.6, 0.08]);   // boom, well over the stern
    // gaff mainsail, a four-sided sail in two triangles, and a jib out to the bowsprit
    const tk = [0, 1.6, L * 0.18], ck = [0, 1.6, L * 0.18 - 6.4], pk = [0, 8.8, L * 0.18 - 4.2], th = [0, 6.4, L * 0.18 - 0.1];
    sail(M, tk, ck, th, '#b8432f'); sail(M, th, ck, pk, '#b8432f');
    M.rod(th, pk, 0.06, '#c9a46a');                                            // gaff
    M.add(U_CYL(), '#c9a46a', 0, 0.75, L / 2 + 1, [PI / 2, 0, 0], [0.06, 3, 0.06]);   // bowsprit
    sail(M, [0, 0.9, L / 2 + 2.3], [0, 1.3, L * 0.2], [0, 7.4, L * 0.21], '#a63a2a');
  } else if (kind === 'fishing') {
    const L = 10 + seed * 3, W = 3.4;
    hull(M, L, W, colour, { top: 1.0, bottom: -0.9, deck: '#c7c2b6', stripe: '#f4f1e8', boot: '#2b2b33' });
    M.box(2.4, 2.0, 2.6, '#f4f1e8', 0, 1.0, L * 0.18);                       // wheelhouse
    M.box(2.5, 0.5, 0.06, '#26323d', 0, 2.2, L * 0.18 + 1.31);
    for (const sx of [-1, 1]) M.box(0.06, 0.5, 1.8, '#26323d', sx * 1.22, 2.2, L * 0.18);
    M.box(2.6, 0.18, 2.8, '#c0392b', 0, 3.0, L * 0.18);
    M.cyl(0.08, 0.08, 3.4, '#d9dde2', 0, 3.1, L * 0.18, 6);
    M.box(0.6, 0.12, 0.12, '#d9dde2', 0, 5.6, L * 0.18);                      // radar bar
    // the gantry at the stern, nets, a stack of crab pots and orange buoys
    for (const sx of [-1, 1]) M.box(0.14, 3.2, 0.14, '#e2b23c', sx * 1.3, 1.0, -L * 0.42);
    M.box(2.8, 0.14, 0.14, '#e2b23c', 0, 4.2, -L * 0.42);
    M.sph(0.8, '#2e6b4f', 0.4, 1.4, -L * 0.3, 1.2, 0.55, 1, 8, 6);
    for (let k = 0; k < 6; k++) M.box(0.7, 0.45, 0.7, '#3a3d44', -0.7 + (k % 2) * 0.75, 1.0 + Math.floor(k / 2) * 0.45, -L * 0.12 + (k % 3) * 0.05);
    for (let k = 0; k < 3; k++) M.sph(0.22, '#ff7a2e', 1.2, 1.25, -L * 0.2 + k * 0.5, 1, 1, 1, 6, 4);
    for (const z of [-0.25, 0.05, 0.3]) M.add(U_TOR(), '#1e1e24', 1.72, 0.5, L * z, [0, PI / 2, 0], [0.32, 0.32, 0.32]);   // old tyres as fenders
  } else if (kind === 'launch') {
    const L = 5.5 + seed, W = 2.1;
    hull(M, L, W, colour, { top: 0.55, bottom: -0.45 });
    M.box(1.5, 0.6, 1.6, '#f6f3ea', 0, 0.55, L * 0.12);                       // cuddy
    M.add(U_BOX(), '#9fd2ef', 0, 1.15, L * 0.12 - 0.6, [-0.5, 0, 0], [1.4, 0.45, 0.05]);   // windscreen
    M.box(1.2, 0.4, 0.5, '#2f3a46', 0, 0.55, -L * 0.18);                      // seat
    M.box(0.5, 0.7, 0.5, '#2b2b33', 0, 0.2, -L / 2 - 0.15);                   // outboard motor
  } else if (kind === 'dinghy') {
    const L = 3.4, W = 1.4;
    hull(M, L, W, colour, { top: 0.35, bottom: -0.25, deck: '#a77b52', stripe: '#f4f1e8' });
    for (const z of [-0.6, 0.4]) M.box(1.3, 0.06, 0.28, '#c9a46a', 0, 0.3, z);   // thwarts
    for (const sx of [-1, 1]) M.add(U_BOX(), '#c9a46a', sx * 0.55, 0.45, -0.1, [0, sx * 0.25, 0], [0.06, 0.06, 2.4]);   // oars
  } else if (kind === 'ferry') {
    const L = 15, W = 4.6;
    hull(M, L, W, '#ffffff', { top: 1.0, bottom: -0.9, deck: '#d9d4c8', stripe: '#1f5d8a', boot: '#1f5d8a' });
    M.box(3.8, 2.2, 7.5, '#f6f3ea', 0, 1.0, -0.6);
    for (const sx of [-1, 1]) for (let k = 0; k < 6; k++) M.box(0.06, 0.8, 0.9, '#26323d', sx * 1.92, 1.9, -3.8 + k * 1.25);
    M.box(4.1, 0.2, 8, '#1f5d8a', 0, 3.2, -0.6);
    M.box(2.2, 1.3, 2, '#f6f3ea', 0, 3.4, 1.8);                               // the bridge
    M.box(2.3, 0.4, 0.06, '#26323d', 0, 4.2, 2.81);
    for (const sx of [-1.7, 1.7]) M.cyl(0.04, 0.04, 1.0, '#d9dde2', sx, 3.4, -3, 4);   // rails on the top deck
    M.rod([-1.7, 4.4, -3], [1.7, 4.4, -3], 0.03, '#d9dde2');
    M.add(U_TOR(), '#ff7a2e', 1.95, 2.2, 3.5, [0, PI / 2, 0], [0.35, 0.35, 0.35]);    // life ring
  } else if (kind === 'cargo') {
    // a coaster in for repair or loading: bridge aft, containers forward, deck cranes
    const L = 40 + seed * 14, W = 8, top = 3.2, bot = -2.6;
    M.add(hullGeo(L, W, top, bot, 0.2), colour);
    M.add(hullGeo(L * 1.003, W * 1.006, 0.1, bot - 0.01, 0.2), '#a8322e');             // red antifouling below the line
    M.add(hullGeo(L * 1.002, W * 1.004, top + 0.02, top - 0.3, 0.2), '#f4f1e8');       // white sheer strip
    M.add(hullGeo(L * 0.97, W * 0.95, top + 0.08, top, 0.2), '#6f7a72');               // deck
    M.box(W - 0.6, 0.8, 3, colour, 0, top, L / 2 - L * 0.12);                         // raised forecastle
    // the bridge block, aft, with rows of windows and wings
    const bz = -L / 2 + 5;
    M.box(W - 1.2, 7.5, 6, '#f3f1ea', 0, top, bz);
    for (let f = 0; f < 3; f++) for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) M.box(0.05, 0.6, 0.9, '#26323d', sx * (W / 2 - 0.58), top + 1.2 + f * 2.2, bz - 1.8 + k * 1.8);
    for (let k = 0; k < 4; k++) M.box(1.1, 0.7, 0.05, '#26323d', -2.4 + k * 1.6, top + 6.2, bz + 3.03);
    M.box(W + 1.2, 0.25, 1.4, '#f3f1ea', 0, top + 6.0, bz + 2.4);                       // bridge wings
    M.box(W - 1, 0.3, 6.4, '#d9d4c8', 0, top + 7.5, bz);
    M.cyl(0.9, 1.1, 3.4, '#f3f1ea', 0, top + 7.8, bz - 1.6, 10);                         // funnel
    M.cyl(0.92, 0.92, 0.7, '#d64545', 0, top + 10.2, bz - 1.6, 10);
    M.cyl(0.93, 0.93, 0.3, '#1a1a1e', 0, top + 10.9, bz - 1.6, 10);
    M.cyl(0.06, 0.06, 4, '#d9dde2', 0, top + 7.8, bz + 1.4, 4);                          // radar mast
    M.box(1.6, 0.12, 0.25, '#d9dde2', 0, top + 11, bz + 1.4);
    // hatch covers and containers stacked on them
    const CC = ['#c0392b', '#2f7fd6', '#16a37f', '#f0a21c', '#7a5ec9', '#e8e2d4'];
    for (let z = bz + 5; z < L / 2 - L * 0.16; z += 6.6) {
      M.box(W - 1.6, 0.6, 6.2, '#3f5a4a', 0, top, z);
      const tiers = 1 + Math.floor(((z * 7.3 + seed * 13) % 3 + 3) % 3);
      for (let t = 0; t < tiers; t++) for (let c = 0; c < 3; c++) {
        const col = CC[Math.abs(Math.floor(z * 3 + c * 5 + t * 7 + seed * 11)) % CC.length];
        M.box(2.1, 2.3, 6, col, -2.2 + c * 2.2, top + 0.6 + t * 2.35, z);
        for (const k of [-2, 0, 2]) M.box(2.14, 2.0, 0.08, '#' + new THREE.Color(col).multiplyScalar(0.78).getHexString(), -2.2 + c * 2.2, top + 0.75 + t * 2.35, z + k);   // ribs
      }
    }
    // a deck crane between the hatches
    M.cyl(0.5, 0.6, 5, '#f0c22c', W / 2 - 1.2, top, 0, 8);
    M.rod([W / 2 - 1.2, top + 4.6, 0], [W / 2 - 4, top + 9, L * 0.2], 0.25, '#f0c22c');
    M.rod([W / 2 - 4, top + 9, L * 0.2], [W / 2 - 4, top + 3.5, L * 0.2], 0.03, '#333333');
    // mooring bits and a name band at the bow
    for (const z of [L / 2 - 4, -L / 2 + 2]) for (const sx of [-1, 1]) M.cyl(0.25, 0.25, 0.6, '#1a1a1e', sx * (W / 2 - 0.8), top, z, 6);
    M.box(0.06, 0.5, 4, '#f4f1e8', W / 2 - 0.02 - 0.3, top - 1.1, L / 2 - 8);
    M.box(0.06, 0.5, 4, '#f4f1e8', -W / 2 + 0.02 + 0.3, top - 1.1, L / 2 - 8);
  } else if (kind === 'tug') {
    const L = 13, W = 5, top = 1.6;
    M.add(hullGeo(L, W, top, -1.4, 0.32), colour);
    M.add(hullGeo(L * 1.01, W * 1.02, 0.1, -1.41, 0.32), '#a8322e');
    M.add(hullGeo(L * 0.96, W * 0.94, top + 0.06, top - 0.02, 0.32), '#5a6058');
    // fat black fender all round and tyres at the bow
    M.add(hullGeo(L * 1.03, W * 1.06, top - 0.1, top - 0.6, 0.32), '#1a1a1e');
    for (let k = 0; k < 4; k++) M.add(U_TOR(), '#1a1a1e', -0.9 + k * 0.6, top - 0.6, L / 2 + 0.1, null, [0.3, 0.3, 0.3]);
    M.box(3.6, 2.4, 4.4, '#f3f1ea', 0, top, 0.6);
    M.box(3.2, 1.4, 2.4, '#f3f1ea', 0, top + 2.4, 1.4);
    for (const sx of [-1, 1]) M.box(0.05, 0.6, 1.8, '#26323d', sx * 1.62, top + 2.9, 1.4);
    M.box(2.8, 0.6, 0.05, '#26323d', 0, top + 2.9, 2.62);
    M.cyl(0.4, 0.45, 2, colour === '#1a1a1e' ? '#d64545' : '#1a1a1e', 0, top + 2.4, -1.4, 8);
    M.cyl(0.06, 0.06, 2.4, '#d9dde2', 0, top + 3.8, 1.4, 4);
    M.cyl(0.35, 0.4, 0.6, '#333333', 0, top, -4, 8);                                     // towing hook
  }
  return M;
}

let ucyl, ubox, utor;
function U_CYL() { return ucyl || (ucyl = new THREE.CylinderGeometry(1, 1, 1, 6).toNonIndexed()); }
function U_BOX() { return ubox || (ubox = new THREE.BoxGeometry(1, 1, 1).toNonIndexed()); }
function U_TOR() { return utor || (utor = new THREE.TorusGeometry(1, 0.3, 6, 14).toNonIndexed()); }

// A soft white wake behind a moving boat: a flat V of foam, drawn see-through.
let wakeGeo = null;
export function wake(len = 10, width = 4) {
  if (!wakeGeo) {
    const pos = [], col = [];
    const tri = (a, b, c, ka, kb, kc) => { pos.push(...a, ...b, ...c); col.push(ka, ka, ka, kb, kb, kb, kc, kc, kc); };
    for (const sx of [-1, 1]) {
      tri([0, 0, 0], [sx * 0.5, 0, -1], [sx * 0.35, 0, -0.2], 1, 0, 0.6);
    }
    tri([-0.15, 0, 0], [0.15, 0, 0], [0, 0, -0.9], 0.8, 0.8, 0);
    wakeGeo = new THREE.BufferGeometry();
    wakeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    wakeGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
  const m = new THREE.Mesh(wakeGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  m.scale.set(width, 1, len);
  m.renderOrder = 2;
  return m;
}
