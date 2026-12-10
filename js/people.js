// The family as 3D characters, built on figure.js (the same figure as World Snaps).
// The family, from their photos: hair, glasses and sunglasses as they really are,
// each in a Christmas jumper in their own colour. No bobble hats, so the hair shows.
import * as THREE from 'three';
import { makeFigure, lock, ball, lathe, ring, V, PI, dark, pale } from './figure.js';
import { canvasTex, texMat, textSprite } from './kit.js';
import { FAMILY } from './family.js';

export const LOOKS = {
  // ash blonde, darker at the roots, parted in the middle, shoulder length with the ends
  // flicking out, framing her face like curtains; blue-grey eyes with dark liner, a calm
  // closed-mouth smile, little blush and smooth shading on her face
  susie: { woman: true, skin: '#f1cdb4', hair: '#d4bf92', roots: '#c2ab80', style: 'long', part: true, flick: true, curtain: true, len: -0.66, legs: '#2c3e66', shoes: '#ffffff', iris: '#7d949c', size: 0.93, lips: '#bf6668', mouth: 'smile', mouthW: 0.1, blush: 0.1, liner: '#2a2226', lid: 0.92, softFace: true },
  // silver-white hair cropped short at the sides and brushed up on top, grey stubble with a
  // moustache and chin patch, a sunburnt complexion, a closed-mouth smile, big black wraparounds
  steve: { woman: false, skin: '#ecb89c', hair: '#dcdcd7', style: 'crop', legs: '#3b4b5e', shoes: '#33302e', iris: '#4a6f99', size: 1.0, stubble: '#cdb8aa', goatee: '#a8a29c', mouth: 'smile', shades: '#141416', lens: '#1a1a1e', wrap: true },
  // long dark auburn ringlets with a purple streak, parted in the middle and framing her face;
  // big thin round glasses, freckles, a little nose ring, a calm closed mouth
  lucy: { woman: true, skin: '#f4d6c4', hair: '#5e3232', tint: '#6b4a78', style: 'long', part: true, curtain: true, waves: true, len: -0.78, legs: '#26324d', shoes: '#ff7fa8', iris: '#7a8a5a', size: 0.92, specs: '#2a2224', specR: 0.112, freckles: '#c98a6a', noseRing: true, mouth: 'smile', mouthW: 0.095, blush: 0.12, lips: '#c47a78', softFace: true },
  // long, straight, strawberry brown, parted in the middle and falling past her shoulders; a soft
  // closed smile
  sophie: { woman: true, skin: '#f6d8c6', hair: '#b4764e', roots: '#a86c46', style: 'long', part: true, curtain: true, len: -1.0, legs: '#1f2a3d', shoes: '#ffffff', iris: '#6a7a5a', size: 0.91, mouth: 'smile', mouthW: 0.1, blush: 0.2, lips: '#d07a7a', lid: 0.94, softFace: true },
  // a mop of brown curls piled up on top; black rectangular sporty sunglasses; a half smile
  alex: { woman: false, skin: '#f0c9ab', hair: '#5b3a26', style: 'curly', legs: '#384a3a', shoes: '#2f7fd6', iris: '#6a4a2a', size: 0.99, shades: '#1e1e22', lens: '#222228', wrap: true, mouth: 'smile', mouthW: 0.1, softFace: true },
};

// A flat rounded rectangle, w by h with corner radius r, facing +z.
function roundRect(w, h, r) {
  const x = w / 2, y = h / 2, sh = new THREE.Shape();
  sh.moveTo(-x + r, -y); sh.lineTo(x - r, -y); sh.quadraticCurveTo(x, -y, x, -y + r); sh.lineTo(x, y - r); sh.quadraticCurveTo(x, y, x - r, y);
  sh.lineTo(-x + r, y); sh.quadraticCurveTo(-x, y, -x, y - r); sh.lineTo(-x, -y + r); sh.quadraticCurveTo(-x, -y, -x + r, -y);
  return new THREE.ShapeGeometry(sh, 6);
}

// Knitted Christmas jumper: a snowflake band and a reindeer row on the person's colour.
function jumperTex(colour) {
  return canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = colour; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.08)';
    for (let y = 0; y < h; y += 4) for (let x = (y / 4) % 2 * 2; x < w; x += 4) c.fillRect(x, y, 2, 2);
    c.fillStyle = '#ffffff';
    for (const y of [22, 106]) for (let x = 0; x < w; x += 16) { c.fillRect(x, y, 8, 4); c.fillRect(x + 8, y + 4, 8, 4); }
    const flake = (x, y, s) => { for (let a = 0; a < 3; a++) { c.save(); c.translate(x, y); c.rotate(a * PI / 3); c.fillRect(-s, -1.5, s * 2, 3); c.restore(); } };
    for (let x = 16; x < w; x += 32) flake(x, 46, 7);
    // little reindeer
    for (let x = 8; x < w; x += 42) {
      c.fillRect(x, 70, 16, 8); c.fillRect(x + 2, 78, 3, 9); c.fillRect(x + 12, 78, 3, 9); c.fillRect(x + 15, 62, 5, 10); c.fillRect(x + 18, 60, 6, 5);
      c.fillRect(x + 16, 54, 2, 7); c.fillRect(x + 20, 54, 2, 7);
    }
    c.fillStyle = '#ffd23f'; for (let x = 4; x < w; x += 32) { c.beginPath(); c.arc(x, 96, 2.5, 0, 7); c.fill(); }
  }, 2, 1);
}

function hairdo(f, L) {
  const h = L.hair, hl = pale(h, 0.12), hd = dark(h, 0.15);
  f.scalp(L.roots || (L.style === 'crop' ? dark(h, 0.06) : h), { hairline: L.style === 'crop' ? 0.98 : L.style === 'short' || L.style === 'messy' || L.style === 'curly' ? 1.0 : 1.15, tilt: -0.42, back: L.style === 'crop' ? 1.8 : 2.05 });
  if (L.style === 'curly') {
    // a mop of curls: piled on top, over the forehead and round the back
    const R = (i) => Math.sin(i * 12.9898) * 0.5 + 0.5;
    for (let i = 0; i < 46; i++) {
      const az = -180 + (i * 137.5) % 360, el = 18 + R(i) * 70, front = Math.abs(az) < 60;
      if (front && el < 40) continue;
      if (!front && el < 30) continue;
      f.curl(az, el, 0.4 + (el > 60 ? 0.06 : 0.02), 0.078 + R(i + 3) * 0.03, [h, hl, hd][i % 3], 1.4, 0.62);
    }
    for (let i = 0; i < 7; i++) f.curl(-45 + i * 15, 50 + (i % 2) * 6, 0.45, 0.075, [hl, h][i % 2], 1.4, 0.62);     // curls falling over the forehead
    for (let i = 0; i < 12; i++) f.curl(105 + i * 13.5, -2 + (i % 3) * 12, 0.41, 0.07, [hd, h][i % 2], 1.4, 0.62);    // down the back to the neck
    return;
  }
  if (L.style === 'crop') {
    // short, textured top brushed up and back; the sides and back are just the scalp
    const cols = [h, pale(h, 0.08), dark(h, 0.07)];
    let n = 0;
    for (const [el, step] of [[44, 13], [56, 14], [68, 17], [80, 26]]) {
      for (let az = -66; az <= 66; az += step) {
        const j = Math.sin(n * 7.31) * 4, up = el === 44 ? 10 : 7;
        f.strand([[az + j, el, 0.395], [az * 0.97 + j, el + up, 0.43 + (el === 44 ? 0.012 : 0)]], [0.042, 0.012], cols[n++ % 3], 8);
      }
    }
    for (let i = 0; i < 14; i++) { const az = 92 + i * 12.5; f.strand([[az, 60, 0.4], [az, 42, 0.41], [az, 24, 0.404]], [0.03, 0.036, 0.012], cols[i % 3], 8); }
    return;
  }
  if (L.style === 'short' || L.style === 'messy') {
    for (let i = 0; i < 13; i++) {
      const az = -70 + i * 11.5, m = L.style === 'messy' ? 0.03 * Math.sin(i * 2.3) : 0;
      f.strand([[az, 36, 0.385], [az + 4, 54, 0.43 + m], [az * 0.6, 74, 0.44 + m], [az * 0.3, 86, 0.42]], [0.03, 0.055, 0.05, 0.03], [h, hl, hd][i % 3]);
    }
    for (let i = 0; i < 12; i++) { const az = 100 + i * 14; f.strand([[az, 60, 0.4], [az, 20, 0.415], [az, -12, 0.4]], [0.03, 0.05, 0.02], [h, hd][i % 2], 10); }
    return;
  }
  // fringe and sides
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    if (L.part) {
      const end = L.curtain ? [[76 * s + 3 * i * s, -8, 0.44]] : L.flick ? [[76 * s + 3 * i * s, -4, 0.44], [80 * s + 4 * i * s, -26, 0.47], [86 * s + 4 * i * s, -34, 0.53]] : [[76 * s + 3 * i * s, -4, 0.44], [74 * s + 5 * i * s, -34, 0.46]];
      f.strand([[3 * s, 80, 0.4], [30 * s, 62 - i * 4, 0.43], [62 * s, 30 - i * 6, 0.445], ...end], L.curtain ? [0.028, 0.06, 0.064, 0.06, 0.05] : L.flick ? [0.028, 0.06, 0.064, 0.06, 0.05, 0.03] : [0.028, 0.06, 0.064, 0.06, 0.04], [L.roots || h, hl, hd, h][i], 18);
      continue;
    }
    f.strand([[-6 + 7 * s, 50 + i * 9, 0.395], [28 * s, 44 + i * 7, 0.44], [58 * s, 20 + i * 8, 0.445], [74 * s + 4 * i * s, -4, 0.44], [72 * s + 6 * i * s, L.style === 'bob' ? -22 : -30, 0.46]], [0.028, 0.06, 0.064, 0.06, 0.04], [h, hl, hd, h][i], 18);
  }
  const len = L.len || (L.style === 'bob' ? -0.42 : L.style === 'long' ? -0.85 : -0.2);
  if (L.curtain) {
    // straight locks falling past the cheeks to the shoulders, ends flicking out
    // (or, with waves, ringlets zigzagging down)
    for (const sx of [-1, 1]) for (let i = 0; i < 5; i++) {
      const z = 0.27 - i * 0.075, x = (0.34 + i * 0.022) * sx, fl = 1.12 + 0.05 * (i % 2);
      const c = L.tint && sx < 0 && i === 1 ? L.tint : [hl, h, hl, hd, h][i];
      if (L.waves) {
        const ys = [0.14, -0.04, -0.2, -0.36, -0.52, len], ph = i % 2;
        f.H(lock(ys.map((y, j) => V(x * (0.9 + j * 0.05) + ((j + ph) % 2 ? 0.035 : -0.025) * sx, y, z - j * 0.012)),
          [0.065, 0.085, 0.09, 0.085, 0.07, 0.03], 20, 8), c);
        continue;
      }
      f.H(lock([V(x * 0.9, 0.14, z - 0.02), V(x, -0.08, z + 0.01), V(x * 1.02, -0.3, z), V(x * 1.04, len + 0.1, z - 0.03), V(x * fl, len, z - 0.05)],
        [0.06, 0.075, 0.075, 0.065, 0.025], 16, 8), c);
    }
  }
  if (L.style === 'pony') {
    f.H(ball(0.07, 10, 8), hd, 0, 0.12, -0.4);
    f.H(lock([V(0, 0.12, -0.42), V(0, 0.02, -0.56), V(0, -0.3, -0.58), V(0, -0.6, -0.5)], [0.08, 0.1, 0.08, 0.02], 20, 9), h);
  }
  const cols = L.tint ? [h, hl, L.tint, hd] : [h, hl, hd];
  for (let i = 0; i < (L.waves ? 14 : 10); i++) {
    const n = L.waves ? 13 : 9, az = 100 + 160 * i / n, a = az * PI / 180, c = Math.cos(a), sn = Math.sin(a);
    // waves: each lock zigzags in and out as it falls, and sits a little fuller
    const pts = L.waves
      ? [0.1, -0.12, -0.32, -0.52, -0.72, len].map((y, j) => { const r = 0.4 + (j ? 0.06 : 0) + (j % 2 ? 0.05 : -0.01) + j * 0.008; return V(sn * r + (j % 2 ? 0.03 : -0.03) * c, y, c * r); })
      : L.flick
        ? [V(sn * 0.36, 0.1, c * 0.36), V(sn * 0.43, -0.12, c * 0.43), V(sn * 0.42, len + 0.08, c * 0.42), V(sn * 0.5, len - 0.02, c * 0.5)]
        : [V(sn * 0.36, 0.1, c * 0.36), V(sn * 0.43, -0.12, c * 0.43), V(sn * 0.38, len, c * 0.4)];
    f.H(lock(pts, L.waves ? [0.08, 0.1, 0.1, 0.09, 0.07, 0.03] : L.flick ? [0.08, 0.1, 0.07, 0.03] : [0.08, 0.1, 0.03], 16, 8), cols[i % cols.length]);
  }
}

export function makePerson(id) {
  const L = LOOKS[id], who = FAMILY.find((p) => p.id === id);
  const f = makeFigure({ skin: L.skin, woman: L.woman, softFace: L.softFace, pose: 'wave', jaw: L.woman ? -0.04 : 0.03, bust: 0.035 });
  const knit = texMat(jumperTex(who.colour));
  f.trousers(L.legs, { crease: false });
  f.shoes(L.shoes, 'trainer');
  f.torso(knit, 0.02, 0.56);
  f.part(f.body, lathe([[0.29, 0.55], [0.285, 0.64]], 36), dark(who.colour, 0.15), 0, 0, 0, null, [1, 1, f.deep]);
  f.part(f.body, lathe([[0.15, 1.19], [0.12, 1.26], [0.1, 1.29]], 30), dark(who.colour, 0.15), 0, 0, 0, null, [1, 1, f.deep]);
  f.sleeves(who.colour, { cuff: dark(who.colour, 0.15) });
  f.face({ iris: L.iris, brow: dark(L.hair, 0.2), browW: L.woman ? 0.015 : 0.022, lashes: L.lashes || L.woman, mouth: L.mouth || 'grin', mouthW: L.mouthW || 0.11, lips: L.woman ? L.lips || '#d0606f' : undefined,
    ...(L.blush != null && { blush: L.blush }), ...(L.liner && { liner: L.liner }), ...(L.lid && { lid: L.lid }) });
  hairdo(f, L);
  if (L.stubble) f.beard(L.stubble, { thick: 0.004, drop: 0, cheek: -0.08 });
  if (L.goatee) {
    // a stubbly moustache and a patch on the chin
    f.moustache(L.goatee, { w: 0.1, fat: 0.016, droop: 0.035, y: -0.1 });
    f.F(ball(0.05, 12, 8), L.goatee, 0, -0.235, 0.318, [0.5, 0, 0], [1.1, 0.75, 0.22]);
  }
  if (L.specs) f.glasses(L.specs, { r: L.specR || 0.095, t: L.specR ? 0.012 : 0.016, square: 1 });
  if (L.freckles) {
    // a sprinkle over the nose and cheeks
    for (let i = 0; i < 18; i++) {
      const sx = i % 2 ? 1 : -1, k = Math.floor(i / 2), x = (0.05 + (k * 0.37 % 1) * 0.13) * sx, y = -0.025 - (k * 0.61 % 1) * 0.07;
      f.F(ball(0.0055, 6, 4), L.freckles, x, y, Math.sqrt(0.1444 - x * x - y * y) + 0.003, null, [1, 1, 0.3]);
    }
  }
  // a little silver ring through her right nostril
  if (L.noseRing) f.F(new THREE.TorusGeometry(0.016, 0.0048, 6, 18), '#c9cdd3', -0.052, -0.066, 0.392, [0.5, -0.5, 0]);
  if (L.shades) {
    // sunglasses: a frame with dark lenses; Steve's wrap round
    if (L.wrap) {
      // sporty wraparounds: rectangular lenses in a thick frame, angled round the face
      for (const sx of [-1, 1]) {
        f.F(roundRect(0.25, 0.15, 0.04), L.shades, 0.135 * sx, 0.035, 0.398, [0, 0.24 * sx, 0]);
        f.F(roundRect(0.22, 0.12, 0.03), L.lens, 0.137 * sx, 0.033, 0.403, [0, 0.24 * sx, 0]);
        f.F(lock([V(0.075 * sx, 0.07, 0.43), V(0.11 * sx, 0.08, 0.425)], [0.005, 0.005], 4, 5), '#ffffff');
        f.H(lock([V(0.245 * sx, 0.06, 0.36), V(0.35 * sx, 0.055, 0.24), V(0.4 * sx, 0.03, 0.0)], [0.02, 0.016, 0.014], 12, 7), L.shades);
      }
      f.H(lock([V(-0.03, 0.07, 0.42), V(0, 0.075, 0.43), V(0.03, 0.07, 0.42)], [0.02, 0.02, 0.02], 8, 7), L.shades);
    } else {
      f.glasses(L.shades, { r: 0.094, t: 0.018, square: 0.85 });
      for (const sx of [-1, 1]) f.F(new THREE.CircleGeometry(0.094, 24), L.lens, 0.138 * sx, 0.03, 0.4, [0, 0.2 * sx, 0], [1.05, 0.85, 1]);
    }
  }
  const fig = f.finish(L.size);

  // Root faces +z; the figure is about 2 m tall. Add walking on top of its idle animation.
  const tag = textSprite(who.name, { size: 0.42, fg: '#ffffff', bg: who.colour });
  tag.position.y = 2.45 * L.size;
  fig.root.add(tag);
  let walkT = 0;
  return {
    root: fig.root, tag,
    update(dt, speed) {
      fig.update(dt);
      const s = Math.min(1, speed / 6);
      walkT += dt * (4 + speed * 1.2);
      const sw = Math.sin(walkT) * 0.65 * s;
      f.legs[0].rotation.x = sw; f.legs[1].rotation.x = -sw;
      f.arms[0].rotation.x = -sw * 0.8 + 0.05; f.arms[1].rotation.x = sw * 0.8 + 0.05;
      f.arms[0].rotation.z = -0.16; f.arms[1].rotation.z = 0.16;
      f.fore[0].rotation.x = -0.3 - s * 0.4; f.fore[1].rotation.x = -0.3 - s * 0.4;
      f.body.position.y = Math.abs(Math.sin(walkT)) * 0.05 * s;
    },
  };
}
