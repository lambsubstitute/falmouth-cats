// The family as 3D characters, built on figure.js (the same figure as World Snaps).
// PLACEHOLDER LOOKS: each person wears a Christmas jumper in their own colour.
// Swap in the real looks per person in LOOKS when the family send them.
import * as THREE from 'three';
import { makeFigure, lock, ball, lathe, ring, V, PI, dark, pale } from './figure.js';
import { canvasTex, texMat, textSprite } from './kit.js';
import { FAMILY } from './family.js';

export const LOOKS = {
  susie: { woman: true, skin: '#f3d0b6', hair: '#8a5a33', style: 'bob', legs: '#2c3e66', shoes: '#ffffff', iris: '#4a7a3a', size: 0.93 },
  steve: { woman: false, skin: '#eec6a2', hair: '#5b4636', style: 'short', legs: '#3b4b5e', shoes: '#33302e', iris: '#4a6f99', size: 1.0, beard: false },
  lucy: { woman: true, skin: '#f6d5bf', hair: '#d9b36a', style: 'long', legs: '#26324d', shoes: '#ff7fa8', iris: '#5a86b8', size: 0.92 },
  sophie: { woman: true, skin: '#f3cdb2', hair: '#6b3e22', style: 'pony', legs: '#1f2a3d', shoes: '#ffffff', iris: '#6a4a2a', size: 0.91 },
  alex: { woman: false, skin: '#f0c8a8', hair: '#3a2a1e', style: 'messy', legs: '#384a3a', shoes: '#2f7fd6', iris: '#4a6f99', size: 0.97 },
};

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
  f.scalp(h, { hairline: L.style === 'short' || L.style === 'messy' ? 1.0 : 1.15, tilt: -0.42, back: 2.05 });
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
    f.strand([[-6 + 7 * s, 50 + i * 9, 0.395], [28 * s, 44 + i * 7, 0.44], [58 * s, 20 + i * 8, 0.445], [74 * s + 4 * i * s, -4, 0.44], [72 * s + 6 * i * s, L.style === 'bob' ? -22 : -30, 0.46]], [0.028, 0.06, 0.064, 0.06, 0.04], [h, hl, hd, h][i], 18);
  }
  const len = L.style === 'bob' ? -0.42 : L.style === 'long' ? -0.85 : -0.2;
  if (L.style === 'pony') {
    f.H(ball(0.07, 10, 8), hd, 0, 0.12, -0.4);
    f.H(lock([V(0, 0.12, -0.42), V(0, 0.02, -0.56), V(0, -0.3, -0.58), V(0, -0.6, -0.5)], [0.08, 0.1, 0.08, 0.02], 20, 9), h);
  }
  for (let i = 0; i < 10; i++) {
    const az = 100 + 160 * i / 9, a = az * PI / 180;
    f.H(lock([V(Math.sin(a) * 0.36, 0.1, Math.cos(a) * 0.36), V(Math.sin(a) * 0.43, -0.12, Math.cos(a) * 0.43), V(Math.sin(a) * 0.38, len, Math.cos(a) * 0.4)], [0.08, 0.1, 0.03], 16, 8), [h, hl, hd][i % 3]);
  }
}

export function makePerson(id) {
  const L = LOOKS[id], who = FAMILY.find((p) => p.id === id);
  const f = makeFigure({ skin: L.skin, woman: L.woman, pose: 'wave', jaw: L.woman ? -0.04 : 0.03, bust: 0.035 });
  const knit = texMat(jumperTex(who.colour));
  f.trousers(L.legs, { crease: false });
  f.shoes(L.shoes, 'trainer');
  f.torso(knit, 0.02, 0.56);
  f.part(f.body, lathe([[0.29, 0.55], [0.285, 0.64]], 36), dark(who.colour, 0.15), 0, 0, 0, null, [1, 1, f.deep]);
  f.part(f.body, lathe([[0.15, 1.19], [0.12, 1.26], [0.1, 1.29]], 30), dark(who.colour, 0.15), 0, 0, 0, null, [1, 1, f.deep]);
  f.sleeves(who.colour, { cuff: dark(who.colour, 0.15) });
  f.face({ iris: L.iris, brow: dark(L.hair, 0.2), browW: L.woman ? 0.015 : 0.022, lashes: L.woman, mouth: 'grin', mouthW: 0.11, lips: L.woman ? '#d0606f' : undefined });
  hairdo(f, L);
  // a bobble hat for Christmas
  f.H(new THREE.SphereGeometry(0.43, 24, 12, 0, PI * 2, 0, PI / 2.1), pale(who.colour, 0.55), 0, 0.12, -0.02, [-0.2, 0, 0]);
  f.H(ring(0.4, 0.05, 30), '#ffffff', 0, 0.12, 0.0, [PI / 2 - 0.2, 0, 0]);
  f.H(ball(0.12, 12, 10), '#ffffff', 0, 0.56, -0.1);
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
