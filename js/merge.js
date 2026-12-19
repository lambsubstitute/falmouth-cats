// Merger: build lots of coloured shapes, then draw them all as one mesh.
// Positions are y = bottom for the standing shapes, like kit.js.
import * as THREE from 'three';
import { mat } from './kit.js';

export const VC = mat('#ffffff', { vertexColors: true });
const tmpM = new THREE.Matrix4(), tmpN = new THREE.Matrix3(), v = new THREE.Vector3(), col = new THREE.Color();
const E = new THREE.Euler(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3();

const unitCache = new Map();
const unit = (key, make) => {
  if (!unitCache.has(key)) { const g = make(), n = g.toNonIndexed(); n.userData = g.userData; unitCache.set(key, n); }
  return unitCache.get(key);
};
export const U = {
  box: () => unit('box', () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)),
  cyl: (seg = 12, k = 1) => unit(`cyl${seg},${k}`, () => new THREE.CylinderGeometry(k, 1, 1, seg).translate(0, 0.5, 0)),
  cone: (seg = 12) => unit('cone' + seg, () => new THREE.ConeGeometry(1, 1, seg).translate(0, 0.5, 0)),
  // a fir tier: rows of points near the rim, so snow can lie along its edge
  fir: (seg = 12) => unit('fir' + seg, () => { const c = new THREE.ConeGeometry(1, 1, seg, 7).translate(0, 0.5, 0); c.userData.fir = seg; return c; }),
  sph: (w = 12, h = 8) => unit(`sph${w},${h}`, () => new THREE.SphereGeometry(1, w, h)),
  dome: (seg = 14) => unit('dome' + seg, () => new THREE.SphereGeometry(1, seg, Math.ceil(seg / 2), 0, Math.PI * 2, 0, Math.PI / 2)),
  // gable roof: ridge along x, slopes down to z = +-0.5, height 1
  gable: () => unit('gable', () => {
    const s = new THREE.Shape(); s.moveTo(-0.5, 0); s.lineTo(0.5, 0); s.lineTo(0, 1); s.lineTo(-0.5, 0);
    return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2);
  }),
  torus: (t = 0.15) => unit('tor' + t, () => new THREE.TorusGeometry(1, t, 6, 16)),
};

// Snow lies on the tops of things. A Merger with snowOn set whitens every part whose
// colour is listed there (roofs, leaves, hedges), by how far each face looks up.
// Cones are fir trees: snow on the tips of each tier, green showing above.
export const SNOW = new THREE.Color('#d2deee');
const smooth = THREE.MathUtils.smoothstep;
const FIRS = ['#1f6b3a', '#2f6b3a', '#2f7d4a', '#358a52', '#3c9658'];
const LEAVES = ['#3f7a35', '#467f3a', '#437c37', '#4f8f45', '#4f9a45', '#57a64c', '#4f8a3c', '#3f8f3a', '#4f9a3a', '#5fae46', '#5c9d3f', '#6fb04a',
  '#4f9e48', '#5cae52', '#478f41', '#2f5a3a', '#386845', '#2a5035', '#7b3b44', '#6a3039', '#843f49'];
const ROOFS = ['#535c68', '#7c786f', '#878175', '#59646e', '#2f3f55', '#2e8a6c', '#6f7a84', '#9aa6ae'];
export const SNOWY = new Map([...FIRS.map((c) => [c, 0.95]), ...LEAVES.map((c) => [c, 0.92]), ...ROOFS.map((c) => [c, 0.9]), ['#d6cdb8', 0.9]]);

export class Merger {
  snowOn = null;
  // cell: if given, parts are sorted into square tiles of this size by where they
  // sit, and mesh() gives a group of one mesh per tile, so the renderer can skip
  // tiles that are off screen or outside the shadow area.
  constructor(cell = 0) { this.pos = []; this.nor = []; this.col = []; this.base = new THREE.Matrix4(); this.stack = []; this.cell = cell; this.tiles = cell ? new Map() : null; }
  // Work in a frame moved to (x, y, z) and turned ry about y.
  push(x = 0, y = 0, z = 0, ry = 0, s = 1) {
    this.stack.push(this.base.clone());
    this.base.multiply(tmpM.compose(P.set(x, y, z), Q.setFromEuler(E.set(0, ry, 0)), S.set(s, s, s)));
    return this;
  }
  pop() { this.base = this.stack.pop(); return this; }
  // geo: a non-indexed geometry. rot [x, y, z], scale [x, y, z]
  add(geo, color, x = 0, y = 0, z = 0, rot = null, scale = null) {
    const M = tmpM.compose(P.set(x, y, z), Q.setFromEuler(rot ? E.set(rot[0], rot[1], rot[2]) : E.set(0, 0, 0)), scale ? S.set(scale[0], scale[1], scale[2]) : S.set(1, 1, 1)).premultiply(this.base);
    tmpN.getNormalMatrix(M);
    col.set(color);
    if (this.tiles) {
      const key = Math.floor(M.elements[12] / this.cell) + ',' + Math.floor(M.elements[14] / this.cell);
      let t = this.tiles.get(key);
      if (!t) this.tiles.set(key, (t = { pos: [], nor: [], col: [] }));
      this.pos = t.pos; this.nor = t.nor; this.col = t.col;
    }
    const p = geo.attributes.position, n = geo.attributes.normal;
    const snow = (this.snowOn && this.snowOn.get(color)) || 0, cone = snow && geo.userData.fir;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(M); this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(tmpN).normalize(); this.nor.push(v.x, v.y, v.z);
      if (snow && v.y > 0.2) {
        const py = p.getY(i);
        // on firs the snow hangs in a wavy band: every other point reaches higher
        const k = snow * (cone ? (py < 0.1 ? 1 : py < 0.2 && Math.round(Math.atan2(p.getX(i), p.getZ(i)) / Math.PI / 2 * cone) % 2 ? 0.85 : 0) : smooth(v.y, 0.3, 0.8));
        this.col.push(col.r + (SNOW.r - col.r) * k, col.g + (SNOW.g - col.g) * k, col.b + (SNOW.b - col.b) * k);
      } else this.col.push(col.r, col.g, col.b);
    }
    return this;
  }
  // Copy everything in another (untiled) Merger in, moved to (x, y, z) and turned ry.
  merge(o, x = 0, y = 0, z = 0, ry = 0) {
    this.push(x, y, z, ry);
    const M = this.base;
    if (this.tiles) {
      const key = Math.floor(M.elements[12] / this.cell) + ',' + Math.floor(M.elements[14] / this.cell);
      let t = this.tiles.get(key);
      if (!t) this.tiles.set(key, (t = { pos: [], nor: [], col: [] }));
      this.pos = t.pos; this.nor = t.nor; this.col = t.col;
    }
    tmpN.getNormalMatrix(M);
    for (let i = 0; i < o.pos.length; i += 3) {
      v.set(o.pos[i], o.pos[i + 1], o.pos[i + 2]).applyMatrix4(M); this.pos.push(v.x, v.y, v.z);
      v.set(o.nor[i], o.nor[i + 1], o.nor[i + 2]).applyMatrix3(tmpN).normalize(); this.nor.push(v.x, v.y, v.z);
    }
    for (const c of o.col) this.col.push(c);
    return this.pop();
  }
  box(w, h, d, c, x = 0, y = 0, z = 0, ry = 0) { return this.add(U.box(), c, x, y, z, ry ? [0, ry, 0] : null, [w, h, d]); }
  cyl(rt, rb, h, c, x = 0, y = 0, z = 0, seg = 12) { return this.add(U.cyl(seg, rt / rb), c, x, y, z, null, [rb, h, rb]); }
  cone(r, h, c, x = 0, y = 0, z = 0, seg = 12) { return this.add(this.snowOn && FIRS.includes(c) ? U.fir(seg) : U.cone(seg), c, x, y, z, null, [r, h, r]); }
  sph(r, c, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, w = 12, h = 8) { return this.add(U.sph(w, h), c, x, y, z, null, [r * sx, r * sy, r * sz]); }
  dome(r, c, x = 0, y = 0, z = 0, sy = 1, seg = 14) { return this.add(U.dome(seg), c, x, y, z, null, [r, r * sy, r]); }
  // Gable roof w wide (ridge along x), d deep, h high.
  gable(w, h, d, c, x = 0, y = 0, z = 0, ry = 0) { return this.add(U.gable(), c, x, y, z, ry ? [0, ry, 0] : null, [w, h, d]); }
  // A post or rod from a to b (each [x, y, z]).
  rod(a, b, t, c) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    const e = new THREE.Euler().setFromQuaternion(q);
    return this.add(U.cyl(6), c, A.x, A.y, A.z, [e.x, e.y, e.z], [t, L, t]);
  }
  get empty() { return this.tiles ? ![...this.tiles.values()].some((t) => t.pos.length) : this.pos.length === 0; }
  geometry(t = this) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(t.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3));
    g.computeBoundingSphere();
    return g;
  }
  mesh(material = VC, shadow = true) {
    if (this.tiles) {
      const grp = new THREE.Group();
      for (const t of this.tiles.values()) {
        if (!t.pos.length) continue;
        const m = new THREE.Mesh(this.geometry(t), material);
        m.castShadow = shadow; m.receiveShadow = true;
        grp.add(m);
      }
      return grp;
    }
    const m = new THREE.Mesh(this.geometry(), material);
    m.castShadow = shadow; m.receiveShadow = true;
    return m;
  }
}
