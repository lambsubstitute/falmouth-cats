// Shared figure builder: the shapes, face parts and animated rig that every
// celebrity is made from. Faces +z, feet at y=0, about 2 m tall.
// Build parts as ordinary meshes, then finish() merges them so a detailed
// figure costs only a few draw calls.
import * as THREE from 'three';
import { mat, glow, softMat } from './kit.js';

export const PI = Math.PI;
export const V = (x, y, z) => new THREE.Vector3(x, y, z);
const DEG = PI / 180;

// Blend two '#rrggbb' colours as they look on screen (three's own lerp works in linear light).
export const mix = (a, b, k) => '#' + [1, 3, 5].map((i) => {
  const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16);
  return Math.round(x + (y - x) * k).toString(16).padStart(2, '0');
}).join('');
export const dark = (c, k) => mix(c, '#000000', k);
export const pale = (c, k) => mix(c, '#ffffff', k);

// ---------- shapes ----------
// A lock of hair: a tube that follows points and changes thickness along the way.
export function lock(points, radii, seg = 18, around = 9) {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.TubeGeometry(curve, seg, 1, around, false);
  const p = g.attributes.position, ring = around + 1, v = V(0, 0, 0);
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, f = t * (radii.length - 1), k = Math.min(Math.floor(f), radii.length - 2);
    const r = radii[k] + (radii[k + 1] - radii[k]) * (f - k), o = curve.getPointAt(t);
    for (let j = 0; j < ring; j++) {
      v.fromBufferAttribute(p, i * ring + j).sub(o).multiplyScalar(r).add(o);
      p.setXYZ(i * ring + j, v.x, v.y, v.z);
    }
  }
  g.computeVertexNormals();
  return g;
}

// A patch that hugs a rounded surface z = depth(x, y), between two curves.
export function surfacePatch(x0, x1, top, bottom, depth, nx = 20, ny = 5) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= nx; i++) {
    const x = x0 + (x1 - x0) * i / nx, a = top(x), b = bottom(x);
    for (let j = 0; j <= ny; j++) {
      const y = a + (b - a) * j / ny;
      pos.push(x, y, depth(x, y));
      uv.push(i / nx, 1 - j / ny);
      if (i < nx && j < ny) {
        const k = i * (ny + 1) + j;
        idx.push(k, k + 1, k + ny + 1, k + 1, k + ny + 2, k + ny + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
export const facePatch = (x0, x1, top, bottom, lift, R = 0.38) =>
  surfacePatch(x0, x1, top, bottom, (x, y) => Math.sqrt(Math.max(0.001, R * R - x * x - y * y)) + lift);

export const ball = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
export const cylinder = (a, b, h, s = 18) => new THREE.CylinderGeometry(a, b, h, s);
export const ring = (r, t, s = 28) => new THREE.TorusGeometry(r, t, 8, s);
export const lathe = (pts, s = 32) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), s);

// A lathe whose radius ripples round the body: cloth folds and pleats.
export function folds(pts, count, amp, s = 96) {
  const g = lathe(pts, s), p = g.attributes.position;
  const y1 = Math.max(...pts.map((q) => q[1])), y0 = Math.min(...pts.map((q) => q[1]));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), k = 1 + amp * ((y1 - p.getY(i)) / (y1 - y0)) * Math.cos(Math.atan2(x, z) * count);
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  return g;
}

// Point on the head: az 0 is straight ahead, 90 is the character's left; el 90 is the crown.
export const at = (az, el, R = 0.4) =>
  V(Math.sin(az * DEG) * Math.cos(el * DEG) * R, Math.sin(el * DEG) * R, Math.cos(az * DEG) * Math.cos(el * DEG) * R);

// ---------- merging ----------
const vertexMat = mat('#ffffff', { vertexColors: true });
const vertexMatDouble = mat('#ffffff', { vertexColors: true, side: THREE.DoubleSide });

function bake(group, warp) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert(), bins = new Map(), M = new THREE.Matrix4(), N = new THREE.Matrix3();
  const gone = [], v = V(0, 0, 0);
  const walk = (o) => {
    for (const c of o.children) {
      if (c.userData.pivot) { bake(c, c.userData.warp); continue; }
      if (c.isMesh) {
        const plain = !c.material.map && c.material.isMeshToonMaterial && !c.material.userData.keep;
        const m = plain ? (c.userData.double ? vertexMatDouble : vertexMat) : c.material;
        const key = m.uuid + c.castShadow;
        if (!bins.has(key)) bins.set(key, { m, cast: c.castShadow, pos: [], nor: [], uv: [], col: [], idx: [] });
        const b = bins.get(key), g = c.geometry, base = b.pos.length / 3;
        const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, k = c.material.color;
        M.multiplyMatrices(inv, c.matrixWorld); N.getNormalMatrix(M);
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(M); if (warp) warp(v); b.pos.push(v.x, v.y, v.z);
          v.fromBufferAttribute(n, i).applyMatrix3(N).normalize(); b.nor.push(v.x, v.y, v.z);
          if (plain) b.col.push(k.r, k.g, k.b); else b.uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
        }
        if (g.index) for (let i = 0; i < g.index.count; i++) b.idx.push(base + g.index.getX(i));
        else for (let i = 0; i < p.count; i++) b.idx.push(base + i);
        gone.push(c);
      }
      walk(c);
    }
  };
  walk(group);
  for (const c of gone) { c.removeFromParent(); c.geometry.dispose(); }
  for (const b of bins.values()) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
    if (b.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
    else g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    g.setIndex(b.idx);
    const m = new THREE.Mesh(g, b.m);
    m.castShadow = m.receiveShadow = b.cast;
    group.add(m);
  }
}

// ---------- the figure ----------
// o: skin, size, wide (shoulders), depth (torso front to back), jaw / chin (head shape),
//    profile (torso outline), bust
const MAN = [[0.001, 0.6], [0.24, 0.61], [0.248, 0.78], [0.262, 0.95], [0.282, 1.06], [0.26, 1.15], [0.19, 1.22], [0.1, 1.27]];
const WOMAN = [[0.001, 0.6], [0.262, 0.61], [0.255, 0.74], [0.205, 0.89], [0.24, 1.04], [0.225, 1.14], [0.17, 1.21], [0.09, 1.26]];

export function makeFigure(o) {
  const skin = o.skin, woman = !!o.woman;
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const pivot = (parent, x, y, z) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.userData.pivot = true; parent.add(g); return g;
  };
  body.userData.pivot = true;
  // rot and scale are [x, y, z]
  const part = (parent, g, c, x = 0, y = 0, z = 0, rot, scale) => {
    const m = new THREE.Mesh(g, mat(c));
    m.position.set(x, y, z);
    if (rot) m.rotation.set(...rot);
    if (scale) m.scale.set(...scale);
    m.castShadow = true; parent.add(m);
    return m;
  };
  const flat = (m) => { m.castShadow = false; return m; };
  const shine = (m) => { m.material = glow('#ffffff'); return flat(m); };
  const double = (m) => {
    if (m.material.map) m.material.side = THREE.DoubleSide; else m.userData.double = true;
    return m;
  };

  // ---------- torso surface, so clothes can sit on it ----------
  const prof = o.profile || (woman ? WOMAN : MAN), deep = o.depth || (woman ? 0.9 : 0.86), bust = woman ? (o.bust ?? 0.045) : 0;
  const radius = (y) => {
    for (let i = 1; i < prof.length; i++) if (y <= prof[i][1]) {
      const [r0, y0] = prof[i - 1], [r1, y1] = prof[i];
      return r0 + (r1 - r0) * Math.max(0, (y - y0) / (y1 - y0));
    }
    return prof.at(-1)[0];
  };
  const bump = (x, y) => bust * Math.exp(-(((y - 1.02) / 0.075) ** 2)) * (Math.exp(-(((Math.abs(x) - 0.095) / 0.075) ** 2)) + 0.25);
  const front = (x, y) => { const r = radius(y); return deep * Math.sqrt(Math.max(0.0004, r * r - x * x)) + bump(x, y); };
  function torsoGeo(grow = 0, y0 = 0, y1 = 9) {
    const pts = [];
    const lo = Math.max(y0, prof[0][1]), hi = Math.min(y1, prof.at(-1)[1]), n = 26;
    for (let i = 0; i <= n; i++) { const y = lo + (hi - lo) * i / n; pts.push([radius(y) + grow, y]); }
    const g = lathe(pts, 40), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      p.setZ(i, z * deep + (z > 0 ? bump(x, y) * Math.min(1, z / 0.1) : 0));
    }
    g.computeVertexNormals();
    return g;
  }
  const onTorso = (c, x0, x1, top, bottom, lift = 0.008, nx = 14, ny = 10) =>
    flat(part(body, surfacePatch(x0, x1, top, bottom, (x, y) => front(x, y) + lift, nx, ny), c));
  // a cord or seam laid on the torso through [x, y] points
  const cord = (pts, r, c, lift = 0.008) =>
    part(body, lock(pts.map(([x, y]) => V(x, y, front(x, y) + lift)), Array.isArray(r) ? r : [r, r], 24, 7), c);

  // ---------- legs ----------
  const legs = [-1, 1].map((sx) => pivot(body, 0.115 * sx, 0.62, 0));
  const eachLeg = (fn) => legs.forEach((l, i) => fn((g, c, ...r) => part(l, g, c, ...r), i ? 1 : -1));
  function trousers(c, { cuff = 0.092, knee = 0.1, top = 0.128, crease = true } = {}) {
    eachLeg((p) => {
      p(lathe([[cuff + 0.006, -0.56], [cuff, -0.54], [knee, -0.28], [top, -0.02], [0.09, 0.06]], 22), c);
      if (crease) flat(p(lock([V(0, -0.08, top - 0.004), V(0, -0.3, knee), V(0, -0.54, cuff + 0.002)], [0.004, 0.007, 0.006], 10, 5), dark(c, 0.2)));
    });
    part(body, lathe([[0.001, 0.56], [0.2, 0.57], [0.246, 0.64], [0.25, 0.7]], 30), c, 0, 0, 0, null, [1, 1, deep]);
  }
  function bareLegs(c = skin, { calf = 0.078 } = {}) {
    eachLeg((p) => p(lathe([[0.052, -0.56], [0.056, -0.5], [calf, -0.38], [0.07, -0.27], [0.1, -0.05], [0.08, 0.04]], 20), c));
  }
  function shoes(c, kind = 'shoe', sole = dark(c, 0.45)) {
    eachLeg((p) => {
      if (kind === 'heel') {
        p(ball(0.095, 16, 12), c, 0, -0.575, 0.045, [0.2, 0, 0], [0.8, 0.5, 1.5]);
        p(cylinder(0.026, 0.014, 0.08, 10), c, 0, -0.58, -0.07);
        p(ball(0.06, 12, 8), c, 0, -0.545, -0.06, null, [0.95, 0.8, 0.9]);
        flat(p(ball(0.07, 12, 8), skin, 0, -0.545, 0.0, null, [0.8, 0.6, 1.2]));
        return;
      }
      if (kind === 'sandal') {
        p(ball(0.095, 14, 10), skin, 0, -0.575, 0.045, null, [0.9, 0.5, 1.45]);
        for (const z of [0.1, 0.02]) p(ring(0.078, 0.016, 18), c, 0, -0.575, z, [0.15, 0, 0], [1.05, 0.62, 1]);
        p(ring(0.06, 0.014, 18), c, 0, -0.49, 0, [PI / 2, 0, 0]);
      } else {
        p(new THREE.SphereGeometry(0.115, 18, 12, 0, PI * 2, 0, PI / 2), c, 0, -0.6, 0.04, null, [0.96, kind === 'boot' ? 1.15 : 0.92, 1.55]);
        flat(p(ball(0.07, 12, 8), pale(c, 0.16), 0, -0.553, 0.12, null, [0.95, 0.65, 0.9]));
        if (kind !== 'slip') for (let i = 0; i < 3; i++) flat(p(new THREE.CapsuleGeometry(0.007, 0.05, 3, 6), kind === 'boot' ? '#ffffff' : pale(c, 0.4), 0, -0.492 - i * 0.012, 0.05 + i * 0.036, [0, 0, PI / 2]));
        if (kind === 'trainer') for (const s of [-1, 1]) for (let i = 0; i < 3; i++)
          flat(p(new THREE.CapsuleGeometry(0.009, 0.045, 3, 6), o.trim || '#c22b3a', 0.1 * s, -0.545, 0.03 + i * 0.033, [-0.4, 0, 0.35 * s]));
      }
      p(cylinder(0.114, 0.114, 0.028, 22), sole, 0, -0.604, 0.04, null, [0.97, 1, 1.55]);
    });
  }

  // ---------- arms: arms[0] is the character's right (x < 0) ----------
  const wide = o.wide || (woman ? 0.265 : 0.3);
  const arms = [-1, 1].map((sx) => pivot(body, wide * sx, 1.13, 0));
  const fore = arms.map((a) => pivot(a, 0, -0.27, 0));
  const thick = woman ? 0.82 : 1;
  arms.forEach((a, i) => {
    const sx = i ? 1 : -1;
    part(a, lathe([[0.068 * thick, -0.28], [0.074 * thick, -0.14], [0.076 * thick, 0]], 16), skin);
    part(a, ball(0.077 * thick), skin);
    part(fore[i], ball(0.069 * thick), skin);
    part(fore[i], lathe([[0.046 * thick, -0.24], [0.062 * thick, -0.1], [0.068 * thick, 0]], 16), skin);
  });
  // 'open', 'grip' (round a prop) or 'fist'
  const HAND = ['open', 'open'].map((h, i) => (o.hands && o.hands[i]) || h);
  const hands = fore.map((f, i) => {
    const sx = i ? 1 : -1, h = new THREE.Group(); h.position.set(0, -0.28, 0); f.add(h);
    const tone = mix(skin, '#e08a78', 0.08), k = HAND[i];
    part(h, ball(0.062, 14, 12), skin, 0, -0.005, 0, null, [k === 'open' ? 0.95 : 0.85, 1.05, k === 'open' ? 0.55 : 0.8]);
    for (let n = 0; n < 4; n++) {
      const x = (n - 1.5) * 0.03, long = [0.062, 0.076, 0.072, 0.052][n];
      if (k === 'open') part(h, new THREE.CapsuleGeometry(0.0175, long, 4, 8), skin, x * 1.25, -0.065 - long / 2, 0, [0, 0, x * 5]);
      else {
        part(h, new THREE.CapsuleGeometry(0.019, 0.04, 4, 8), skin, -0.035 + n * 0.024, -0.04, 0.045, [1.2, 0, 0]);
        flat(part(h, ball(0.02, 8, 6), tone, -0.035 + n * 0.024, -0.058, 0.03));
      }
    }
    part(h, new THREE.CapsuleGeometry(0.021, 0.055, 4, 8), skin, -0.062 * sx, -0.015, 0.025, k === 'open' ? [0, 0, -0.75 * sx] : [0.9, 0.5 * sx, -0.3 * sx]);
    if (o.nails) for (let n = 0; n < 4 && k === 'open'; n++) {
      const x = (n - 1.5) * 0.03, long = [0.062, 0.076, 0.072, 0.052][n];
      flat(part(h, ball(0.013, 8, 6), o.nails, x * 1.25 + x * 5 * (long / 2 + 0.012), -0.078 - long, 0.006, null, [0.9, 1.4, 1]));
    }
    return h;
  });
  // Full sleeves with elbow creases, or short ones.
  function sleeves(c, { short = false, cuff = null, loose = 1, shoulder = 1 } = {}) {
    arms.forEach((a, i) => {
      const k = thick * loose;
      part(a, ball(0.1 * thick * shoulder, 18, 12), c);
      if (short) {
        part(a, lathe([[0.104 * k, -0.2], [0.1 * k, -0.1], [0.098 * thick, 0]], 20), c);
        if (cuff) part(a, ring(0.102 * k, 0.016, 24), cuff, 0, -0.2, 0, [PI / 2, 0, 0]);
        return;
      }
      part(a, lathe([[0.084 * k, -0.28], [0.092 * k, -0.15], [0.099 * thick, 0]], 20), c);
      part(fore[i], ball(0.084 * k, 16, 12), c);
      part(fore[i], lathe([[0.07 * k, -0.22], [0.08 * k, -0.1], [0.083 * k, 0]], 20), c);
      for (const y of [-0.225, -0.205]) flat(part(a, ring(0.086 * k, 0.005, 20), dark(c, 0.18), 0, y, 0, [PI / 2 + (y < -0.21 ? 0.25 : -0.2), 0, 0]));
      if (cuff) part(fore[i], cylinder(0.066 * k, 0.064 * k, 0.045, 20), cuff, 0, -0.235, 0);
    });
  }

  // ---------- head ----------
  const head = pivot(body, 0, 1.64, 0);
  const jaw = o.jaw || 0, chin = o.chin || 0, hw = o.headWide || 1;
  head.userData.warp = (v) => {
    const t = THREE.MathUtils.smoothstep(-v.y, 0.0, 0.36) * THREE.MathUtils.smoothstep(v.z, -0.25, 0.12);
    const lower = THREE.MathUtils.clamp(-v.y / 0.4, 0, 1) * THREE.MathUtils.smoothstep(v.z, -0.2, 0.2);
    v.x *= hw * (1 + jaw * t);
    v.y -= chin * lower * lower;
  };
  const H = (g, c, ...r) => part(head, g, c, ...r);
  const F = (g, c, ...r) => flat(part(head, g, c, ...r));
  part(body, lathe([[0.12, 1.19], [0.088, 1.25], [0.08, 1.32], [0.085, 1.42]], 22), skin);
  const skull = H(ball(0.38, 40, 30), skin);
  if (o.softFace) skull.material = softMat(skin);
  for (const sx of [-1, 1]) {
    H(ball(0.07, 14, 12), skin, 0.375, -0.02, -0.01, [0, 0, 0], [0.5, 1.1, 0.8]).position.x *= sx;
    F(ball(0.042, 10, 8), mix(skin, '#b4584c', 0.3), 0.399 * sx, -0.018, 0.01, null, [0.35, 1.1, 0.8]);
  }

  const eyes = [];
  function face({
    iris = '#4a3020', eye = 1, eyeX = 0.135, lid = 1.0, shadow = mix(skin, '#9a5a48', 0.22), lash = '#1c1414', lashes = false, liner = null,
    brow = '#3a2a1e', browW = 0.02, browArch = 0.02, browY = 0.15, browTilt = 0, unibrow = false,
    nose = {}, mouth = 'smile', mouthW = 0.115, mouthY = -0.135, lips = mix(skin, '#a8444a', 0.45), blush = woman ? 0.3 : 0.15, bags = 0, lines = 0, dimples = false,
  } = {}) {
    for (const sx of [-1, 1]) {
      const e = pivot(head, eyeX * sx * hw, 0.035, 0.34 - (eyeX - 0.135) * 0.4); e.rotation.y = 0.36 * sx; e.scale.setScalar(eye); eyes.push(e);
      const E = (g, c, ...r) => flat(part(e, g, c, ...r));
      E(ball(0.062, 20, 16), '#fffdf9', 0, 0, 0, null, [1.05, 0.86, 0.45]);
      E(ball(0.041, 18, 14), dark(iris, 0.45), -0.007 * sx, -0.002, 0.0165, null, [1, 1.08, 0.4]);
      E(ball(0.036, 18, 14), iris, -0.007 * sx, -0.002, 0.0195, null, [1, 1.08, 0.42]);
      E(ball(0.02, 14, 10), '#120d10', -0.007 * sx, -0.002, 0.0305, null, [1, 1.1, 0.35]);
      shine(E(ball(0.011, 8, 6), '#ffffff', 0.009, 0.016, 0.037));
      shine(E(ball(0.005, 6, 5), '#ffffff', -0.015, -0.016, 0.037));
      E(new THREE.SphereGeometry(0.067, 22, 10, 0, PI * 2, 0, lid), shadow, 0, 0.002, 0, [0.12, 0, 0], [1.05, 0.9, 0.66]);
      const edge = Math.cos(lid) * 0.067 * 0.9, half = Math.sin(lid) * 0.067 * 1.06;
      const thin = lashes === 'thin', lashR = thin ? 0.0075 : lashes ? 0.011 : 0.0065;
      E(lock([V(-half, edge - 0.012, 0.012), V(-half * 0.5, edge, 0.04), V(0, edge + 0.004, 0.047), V(half * 0.5, edge, 0.04), V(half, edge - 0.012, 0.012)], [lashR * 0.6, lashR, lashR, lashR, lashR * 0.6], 14, 6), lash);
      if (lashes) for (let n = thin ? 2 : 0; n < 4; n++) {
        const x = (0.2 + n * 0.27) * half * sx, k = thin ? 0.55 : 1;
        E(lock([V(x, edge + 0.002, 0.042 - n * 0.007), V(x * 1.1 + 0.008 * sx * k, edge + 0.016 * k, 0.052 - n * 0.008), V(x * 1.15 + 0.018 * sx * k, edge + 0.034 * k, 0.05 - n * 0.01)], [0.005 * k, 0.004 * k, 0.001], 6, 5), lash);
      }
      if (liner) E(lock([V(half * 0.4 * sx, edge + 0.002, 0.043), V(half * 1.0 * sx, edge, 0.016), V(half * (liner === 'long' ? 1.85 : 1.35) * sx, edge + (liner === 'long' ? 0.004 : 0.026), liner === 'long' ? -0.012 : 0.006)], [0.009, 0.011, 0.002], 10, 6), '#140f12');
      if (liner === 'long') E(lock([V(-half * sx, -0.015, 0.014), V(0, -0.056, 0.028), V(half * sx, -0.022, 0.012)], [0.006, 0.01, 0.006], 10, 6), '#140f12');
      E(lock([V(-0.055, -0.028, 0.012), V(0, -0.054, 0.024), V(0.055, -0.028, 0.012)], [0.003, 0.006, 0.003], 10, 5), mix(skin, '#8a4538', 0.4));
      if (bags) F(lock([0, 1, 2].map((n) => { const x = (0.08 + n * 0.055) * sx, y = -0.045 - (n === 1 ? 0.018 : 0); return V(x, y, Math.sqrt(0.144 - x * x - y * y) + 0.002); }), [0.002, 0.007 * bags, 0.002], 8, 5), mix(skin, '#8a5548', 0.4));
      // brow: a tapered arc on the forehead
      const bp = [[0.062, -0.012], [0.11, browArch * 0.8], [0.155, browArch], [0.215, -0.014]].map(([x, y], n) => {
        const X = (x + eyeX - 0.135) * sx, Y = browY + y + browTilt * (n - 1.2);
        return V(X, Y, Math.sqrt(0.147 - X * X - Y * Y));
      });
      F(lock(bp, [browW * 0.75, browW, browW * 0.85, browW * 0.3], 16, 7), brow);
      F(ball(0.066, 14, 10), mix(skin, '#e2606a', blush), 0.225 * sx, -0.085, 0.278, [0, 0.6 * sx, 0], [1, 0.75, 0.3]);
      if (lines) F(lock([V(0.095 * sx, -0.055, 0.369), V(0.15 * sx, -0.11, 0.338), V(0.165 * sx, -0.165, 0.303)], [0.003, 0.006 * lines, 0.002], 10, 5), mix(skin, '#8a4a3c', 0.35));
      if (dimples) F(ball(0.013, 8, 6), mix(skin, '#8a4a3c', 0.4), (mouthW + 0.045) * sx, mouthY + 0.005, 0.315, null, [0.7, 1.4, 0.4]);
    }
    if (unibrow) F(lock([V(-0.075, browY - 0.008, 0.357), V(0, browY - 0.02, 0.364), V(0.075, browY - 0.008, 0.357)], [browW * 0.8, browW * 0.6, browW * 0.8], 10, 7), brow);
    // nose: bridge, tip, wings and nostrils
    const { w = 1, len = 1, up = 0, bridge = 1 } = nose, ny = -0.035 - 0.02 * (len - 1), nt = mix(skin, '#d06a58', 0.1);
    H(lock([V(0, 0.07, 0.366), V(0, 0.02, 0.378 + 0.006 * bridge), V(0, ny, 0.395 + 0.012 * len)], [0.016, 0.02 * bridge, 0.032], 10, 10), skin);
    H(ball(0.037, 16, 12), nt, 0, ny + up, 0.394 + 0.014 * len, null, [w, 0.88, 0.95]);
    for (const sx of [-1, 1]) {
      H(ball(0.024, 12, 8), nt, 0.034 * w * sx, ny - 0.006, 0.378, null, [1, 0.85, 1]);
      F(ball(0.009, 8, 6), mix(skin, '#5a2018', 0.6), 0.018 * w * sx, ny - 0.03, 0.392 + 0.008 * len, null, [1.2, 0.7, 1]);
    }
    // mouth
    const arc = (W, y, d) => (x) => y - d * (1 - (x / W) ** 2), W = mouthW, Y = mouthY, line = mix(lips, '#3a0f14', 0.55);
    if (mouth === 'grin') {
      F(facePatch(-W, W, arc(W, Y + 0.03, 0.018), arc(W, Y + 0.03, 0.125), 0.006), lips);
      F(facePatch(-W * 0.86, W * 0.86, arc(W * 0.86, Y + 0.018, 0.022), arc(W * 0.86, Y + 0.018, 0.1), 0.011), '#5a1a20');
      F(facePatch(-W * 0.84, W * 0.84, arc(W * 0.84, Y + 0.017, 0.021), arc(W * 0.84, Y + 0.017, 0.072), 0.015), '#fffdf7');
      for (let n = -2; n <= 2; n++) { const x = n * W * 0.26; F(facePatch(x - 0.0012, x + 0.0012, arc(W * 0.84, Y + 0.017, 0.023), arc(W * 0.84, Y + 0.017, 0.068), 0.017), '#e3d8cc'); }
      F(ball(0.04, 12, 8), '#d9606a', 0, Y - 0.074, 0.352, null, [1, 0.34, 0.3]);
    } else {
      // closed smile with a cupid's bow
      const full = mouth === 'full' ? 1.35 : 1, bow = (x) => -0.011 * Math.exp(-((x / 0.016) ** 2));
      F(facePatch(-W, W, (x) => arc(W, Y + 0.014, 0.024 - 0.016 * full)(x) + bow(x), arc(W, Y + 0.014, 0.042), 0.011), lips);
      F(facePatch(-W * 0.9, W * 0.9, arc(W * 0.9, Y + 0.005, 0.03), arc(W * 0.9, Y + 0.005, 0.045 + 0.032 * full), 0.012), pale(lips, 0.1));
      F(lock([V(-W - 0.012, Y + 0.02, Math.sqrt(0.1444 - W * W - Y * Y) + 0.006), V(-W * 0.5, Y - 0.014, Math.sqrt(0.1444 - W * W / 4 - Y * Y) + 0.013), V(0, Y - 0.026, Math.sqrt(0.1444 - Y * Y) + 0.014), V(W * 0.5, Y - 0.014, Math.sqrt(0.1444 - W * W / 4 - Y * Y) + 0.013), V(W + 0.012, Y + 0.02, Math.sqrt(0.1444 - W * W - Y * Y) + 0.006)], [0.003, 0.006, 0.006, 0.006, 0.003], 18, 6), line);
      if (mouth === 'full') F(ball(0.02, 10, 8), pale(lips, 0.5), 0.02, Y - 0.062, 0.36, null, [1.3, 0.35, 0.3]);
    }
    if (o.chinDimple) F(ball(0.012, 8, 6), mix(skin, '#8a4a3c', 0.4), 0, -0.285, 0.268, null, [0.6, 1.4, 0.5]);
  }

  // ---------- hair ----------
  // strand: a lock over the scalp through [az, el, R] points
  const strand = (pts, radii, c, seg = 16) => {
    // each strand grows out from under the scalp, so its open end never shows
    const [a0, e0] = pts[0];
    H(lock([at(a0, e0 - 1, 0.35), ...pts.map(([a, e, R = 0.4]) => at(a, e, R))], [radii[0] * 0.5, ...radii], seg + 4, 8), c);
  }
  // curl: a little spring of hair
  function curl(az, el, R, size, c, turns = 1.4, fat = 0.42) {
    const o0 = at(az, el, R), n = o0.clone().normalize();
    const u = V(0, 1, 0).cross(n); if (u.lengthSq() < 0.01) u.set(1, 0, 0); u.normalize();
    const w = n.clone().cross(u), pts = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10, a = t * turns * PI * 2 + az * 0.1, r = size * (0.95 - 0.55 * t);
      pts.push(o0.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r).addScaledVector(n, size * 0.45 * t));
    }
    H(lock(pts, [size * fat, size * fat * 1.1, size * fat], 18, 7), c);
  }
  // scalp: front shell (bigger theta brings the hairline lower) and the back of the head
  function scalp(c, { hairline = 1.2, tilt = -0.42, back = 2.15, R = 0.4 } = {}) {
    H(new THREE.SphereGeometry(R, 36, 20, 0, PI * 2, 0, hairline), c, 0, 0, 0, [tilt, 0, 0]);
    H(new THREE.SphereGeometry(R + 0.006, 36, 22, PI, PI, 0, back), c);
  }

  // ---------- beard: a shell from ear to ear, with tufts ----------
  function beard(c, { drop = 0.02, thick = 0.02, top = -0.06, cheek = -0.1, tufts = 0, light = pale(c, 0.15), goatee = 0 } = {}) {
    const n = 40, m = 12, pos = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const s = i / n * 2 - 1, az = s * 88, k = Math.abs(s);
      // upper edge: sideburn height by the ear, down under the cheek, then under the lip
      const up = k > 0.62 ? THREE.MathUtils.lerp(cheek, top + 0.06, (k - 0.62) / 0.38) : k > 0.3 ? THREE.MathUtils.lerp(-0.2, cheek, (k - 0.3) / 0.32) : -0.215;
      const e0 = Math.asin(THREE.MathUtils.clamp(up / 0.38, -1, 1)) / DEG, e1 = -72 + 24 * k * k;
      for (let j = 0; j <= m; j++) {
        const t = j / m, p = at(az, e0 + (e1 - e0) * t, 0.382 + thick * Math.sin(Math.min(1, t * 2.2) * PI / 2));
        p.y -= drop * t * (1 - k); p.z += goatee * t * (1 - k);
        pos.push(p.x, p.y, p.z);
        if (i < n && j < m) { const q = i * (m + 1) + j; idx.push(q, q + 1, q + m + 1, q + 1, q + m + 2, q + m + 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    double(H(g, c));
    for (let i = 0; i < tufts; i++) {
      const s = i / (tufts - 1) * 2 - 1, row = i % 3, az = s * 74, e = -34 - row * 9 + 18 * s * s;
      strand([[az, e + 4, 0.385 + thick * 0.8], [az * 0.98, e - 12, 0.4 + thick * 1.2], [az * 0.9, e - 24, 0.4 + thick + drop * (1.2 - Math.abs(s))]], [0.018, 0.03, 0.005], [c, light, dark(c, 0.12)][(i * 2 + row) % 3], 10);
    }
  }
  // moustache: two tapered halves, with strands when bushy
  function moustache(c, { w = 0.125, fat = 0.034, droop = 0.02, y = -0.095, bush = 0 } = {}) {
    for (const sx of [-1, 1]) {
      const z = (x, Y) => Math.sqrt(0.1444 - x * x - Y * Y) + 0.012;
      const half = (dy, c2, f, W = w) => H(lock([[0.004, y], [W * 0.45, y + 0.006], [W, y - droop]].map(([x, Y]) => V(x * sx, Y + dy, z(x, Y + dy))), [f * 0.8, f, f * 0.3], 14, 9), c2);
      half(0, c, fat);
      if (bush) { half(-0.014, pale(c, 0.12), fat * 0.6, w * 0.9); half(0.012, dark(c, 0.15), fat * 0.5, w * 0.92); }
    }
  }
  function glasses(c, { r = 0.092, t = 0.014, square = 0.9 } = {}) {
    for (const sx of [-1, 1]) {
      F(ring(r, t, 30), c, 0.138 * sx, 0.03, 0.402, [0, 0.2 * sx, 0], [1.05, square, 1]);
      H(lock([V(0.235 * sx, 0.05, 0.375), V(0.35 * sx, 0.05, 0.24), V(0.4 * sx, 0.02, 0.0)], [t, t, t], 12, 7), c);
      F(lock([V(0.09 * sx, 0.06, 0.425), V(0.12 * sx, 0.08, 0.418)], [0.004, 0.004], 4, 5), '#ffffff');
    }
    H(lock([V(-0.05, 0.045, 0.415), V(0, 0.06, 0.425), V(0.05, 0.045, 0.415)], [t, t, t], 8, 7), c);
  }

  // ---------- clothes ----------
  const torso = (c, grow = 0.004, y0, y1) => part(body, torsoGeo(grow, y0, y1), c);
  // Jacket with lapels over a shirt. open: how wide the V is; low: where it ends.
  function jacket(c, { shirt = '#f7f5f0', open = 0.1, low = 0.82, lapel = dark(c, 0.12), hem = 0.5, buttons = null, flare = 0.02, pocket = null, peak = 0.05, tails = false } = {}) {
    torso(c, 0.012, 0, 1.2); torso(skin, 0.002, 1.1);
    part(body, lathe([[radius(0.66) + flare + 0.03, hem], [radius(0.7) + 0.025, 0.64], [radius(0.8) + 0.013, 0.8]], 40), c, 0, 0, 0, null, [1, 1, deep]).userData.double = true;
    const edge = (y) => open * Math.max(0, (y - low) / (1.2 - low)) ** 0.8;
    const vTop = 1.2;
    // shirt in the V
    onTorso(shirt, -open, open, () => vTop, (x) => low + (vTop - low) * (Math.abs(x) / open) ** 1.25, 0.018, 20, 12);
    for (const sx of [-1, 1]) {
      const strip = (w, lift, col, from) => {
        const pos = [], idx = [], n = 18;
        for (let i = 0; i <= n; i++) {
          const y = low + (vTop + 0.01 - low) * i / n, t = i / n;
          const wide2 = w * (t < 0.7 ? 0.15 + 0.85 * (t / 0.7) : 1 - (t - 0.7) * 1.6) + (t > 0.62 && t < 0.74 ? peak * 0.4 : 0);
          for (let j = 0; j <= 4; j++) {
            const x = edge(y) + from + wide2 * j / 4;
            pos.push(x * sx, y, front(x, y) + lift + 0.012 * Math.sin(j / 4 * PI));
            if (i < n && j < 4) { const q = i * 5 + j; if (sx > 0) idx.push(q, q + 1, q + 5, q + 1, q + 6, q + 5); else idx.push(q, q + 5, q + 1, q + 1, q + 5, q + 6); }
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
        double(flat(part(body, g, col)));
      };
      strip(0.085, 0.022, lapel, -0.004);
    }
    cord([[0, low], [0.01, 0.72], [0.02, 0.64]], [0.005, 0.005], dark(c, 0.35), 0.022);
    // collar round the neck
    part(body, lock([V(-open * 1.1, 1.2, front(open, 1.2) + 0.015), V(-0.145, 1.25, 0.04), V(0, 1.275, -0.12), V(0.145, 1.25, 0.04), V(open * 1.1, 1.2, front(open, 1.2) + 0.015)], [0.02, 0.034, 0.036, 0.034, 0.02], 24, 8), lapel);
    if (buttons) for (let i = 0; i < 2; i++) part(body, ball(0.017, 10, 8), buttons, 0.004, low - 0.035 - i * 0.1, front(0, low - 0.035 - i * 0.1) + 0.022, null, [1, 1, 0.5]);
    for (const sx of [-1, 1]) cord([[0.12 * sx, 0.74], [0.2 * sx, 0.735]], [0.007, 0.007], dark(c, 0.3), 0.014);
    if (pocket) onTorso(pocket, 0.12, 0.185, (x) => 1.06 + 0.016 * Math.abs(Math.sin((x - 0.12) * 97)), () => 1.015, 0.03, 12, 4);
    if (tails) for (const sx of [-1, 1]) part(body, lock([V(0.1 * sx, 0.66, -0.22), V(0.11 * sx, 0.4, -0.27), V(0.1 * sx, 0.16, -0.27)], [0.1, 0.095, 0.02], 14, 10), c, 0, 0, 0, null, [1, 1, 0.9]);
  }
  // Shirt collar points
  const collar = (c, { x = 0.06, y = 1.225, size = 0.07, spread = 0.45 } = {}) => {
    for (const sx of [-1, 1]) part(body, new THREE.ConeGeometry(size, size * 1.9, 4), c, x * sx, y - 0.03, front(x, y - 0.06) + 0.02, [-0.42, 0, PI - spread * sx], [1, 1, 0.35]);
    part(body, lock([V(-x, y + 0.02, 0.09), V(-0.1, y + 0.05, 0), V(0, y + 0.06, -0.095), V(0.1, y + 0.05, 0), V(x, y + 0.02, 0.09)], [0.02, 0.028, 0.03, 0.028, 0.02], 20, 8), c);
  };
  const tie = (c, { low = 0.82, loose = 0 } = {}) => {
    part(body, ball(0.032, 10, 8), c, 0.004, 1.175 - loose, front(0, 1.175 - loose) + 0.026, null, [1, 0.9, 0.6]);
    onTorso(c, -0.034, 0.034, () => 1.165 - loose, (x) => low + Math.abs(x) * 0.8, 0.028, 8, 10);
    for (let i = 0; i < 4; i++) cord([[-0.026, 1.1 - loose - i * 0.055], [0.026, 1.115 - loose - i * 0.055]], [0.004, 0.004], dark(c, 0.3), 0.028);
  };
  const beads = (list, c, r = 0.02) => list.forEach((p, i) => part(body, ball(r, 10, 8), Array.isArray(c) ? c[i % c.length] : c, p.x, p.y, p.z));
  // points of a necklace hanging to depth d
  const necklace = (d, w = 0.125, n = 17) => Array.from({ length: n }, (_, i) => {
    const s = i / (n - 1) * 2 - 1, x = w * Math.sin(s * PI / 2), y = 1.225 - d * Math.cos(s * PI / 2);
    return V(x, y, front(x, y) + 0.014);
  });

  // ---------- finishing and animation ----------
  let ext = o.pose || 'wave';
  function finish(size = 1) {
    body.scale.setScalar(size);
    body.position.y = 0;
    for (const g of [...root.children]) if (g === body) bake(body);
    const st = { t: Math.random() * 10, pose: 'idle' };
    const joints = [arms[0], arms[1], fore[0], fore[1]];
    const ease = (r, p, to, k) => { r[p] += (to - r[p]) * k; };
    let first = true;
    function update(dt) {
      st.t += dt;
      const wig = Math.sin(st.t * 7) * 0.22, breathe = Math.sin(st.t * 2.2);
      body.position.y = breathe * 0.008;
      // [x, z] for upper arms then forearms, right then left
      let P = [[0.05, -0.16], [0.05, 0.16], [-0.28, 0.05], [-0.28, -0.05]];
      switch (st.pose) {
        case 'wave': P[0] = [-0.1, -2.0]; P[2] = [0, -0.75 + wig]; break;                    // outside arm, clear of Anja
        case 'sing': P[0] = [-0.55, 0.06]; P[2] = [-1.95, 0.62]; P[1] = [-0.2, 0.75]; P[3] = [-0.9, -0.1 + wig * 0.4]; break;
        case 'champion': P[1] = [0, 2.35]; P[3] = [0, 0.45 + wig * 0.3]; P[0] = [-0.3, -0.35]; P[2] = [-1.35, 0.45]; break;
        case 'fist': P[0] = [0, -2.45]; P[2] = [-0.1, -0.5 + wig * 0.4]; break;
        case 'open': P[0] = [-0.25, -1.4 + wig * 0.15]; P[1] = [0.35, 1.3]; P[2] = [-0.25, 0]; P[3] = [-0.1, 0]; break;
        case 'paint': P[0] = [-0.35, -0.7]; P[2] = [-1.7, -0.1 + wig * 0.5]; P[1] = [-0.35, 0.12]; P[3] = [-1.15, -0.15]; break;
        case 'hip': P[0] = [0.15, -0.8]; P[2] = [-0.35, 1.5]; break;
        case 'glam': P[0] = [0.3, -2.3]; P[2] = [0.5, -1.6]; P[1] = [0.1, 0.22]; break;      // hand behind the head
        case 'royal': P[0] = [-0.5, -0.5]; P[2] = [-1.75, -0.15 + wig * 0.3]; break;
      }
      const k = first ? 1 : 1 - Math.exp(-dt * 12); first = false;
      joints.forEach((j, i) => { ease(j.rotation, 'x', P[i][0], k); ease(j.rotation, 'z', P[i][1], k); });
      head.rotation.z = Math.sin(st.t * 1.3) * 0.03 + (o.tilt || 0);
      head.rotation.y = Math.sin(st.t * 0.7) * 0.04;
      const blink = st.t % 4.1 < 0.11 ? 0.12 : 1;
      for (const e of eyes) e.scale.y = e.scale.x * blink;
    }
    update(0);
    return {
      root, head, update,
      setPose(p) { st.pose = p === 'signature' ? ext : p; first = true; },
      // eyes open for the photo
      openEyes() { for (const e of eyes) e.scale.y = e.scale.x; },
      get pose() { return st.pose; },
    };
  }
  return {
    root, body, head, arms, fore, hands, legs, skin, deep, part, flat, double, H, F, eachLeg, front, radius, torso, torsoGeo, onTorso, cord,
    trousers, bareLegs, shoes, sleeves, face, strand, curl, scalp, beard, moustache, glasses, jacket, collar, tie, beads, necklace, finish,
  };
}
