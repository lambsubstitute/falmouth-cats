// Where the landmarks stand and what of them is solid. landmarks.js draws them
// from these numbers; setup.js blocks the ground under them before any cat turns up.
// rot turns the front (+z) to face that way: 0 faces south, PI faces north.
export const LM = {
  hq: { x: -43, z: -29, w: 8, d: 5, rot: Math.PI },
  pen: { x: -33.5, z: -29, w: 8, d: 7 },
  museum: { x: -8, z: -33, w: 22, d: 12, rot: Math.PI },
  killigrew: { x: -53, z: -19 },
  kingsPipe: { x: -102, z: -68 },
  tree: { x: -206, z: -171 },
  gallery: { x: -226, z: -148, w: 10, d: 7, rot: 0.9 },
  hotel: { x: 45, z: 35, w: 28, d: 9, rot: 0.38 },
  keep: { x: 229, z: 90 },
  // the castle's Christmas tree, in the courtyard in front of the keep
  castleTree: { x: 241, z: 103 },
  castleWall: { x: 229, z: 92, rx: 31, rz: 24 },
  dennis: { x: 321, z: 165 },
  pavilion: { x: -82, z: 104, w: 14, d: 6, rot: 0.3 },
  bandstand: { x: -64, z: 94 },
  cafe: { x: -116, z: 138.5, w: 6, d: 4, rot: 0.75 },
  swanCafe: { x: -309, z: 250, w: 6, d: 4, rot: 0.6 },
  // King Charles the Martyr, the parish church on Church Street (tower at the west end)
  church: { x: -131.5, z: -79.5, w: 14, d: 7, rot: 2.34 },
  // striped beach huts on Events Square, in front of the museum
  huts: [-6.5, -4, -1.5, 1, 3.5].map((x) => ({ x, z: -43, w: 1.6, d: 1.6, rot: Math.PI })),
  // the octagonal shelter on Custom House Quay
  shelter: { x: -83, z: -76, r: 1.9 },
  // ferry ticket kiosks at the shore end of the Prince of Wales Pier
  kiosks: { x: -189, z: -167 },
  // Pendennis Castle: the gatehouse block on the keep's west side, and the Georgian barracks
  gatehouse: { x: 220.5, z: 90, w: 6, d: 8, rot: 0 },
  barracks: { x: 229, z: 74.5, w: 20, d: 4.5, rot: 0 },
  // copper beeches by the Killigrew Monument
  beeches: [[-57.6, -23.6], [-47, -16.5]],
};

// Castle wall gates: where the castle footpath goes through.
export const GATES = [[199, 92.4], [259, 91]];

export function castleWallPoints() {
  const { x, z, rx, rz } = LM.castleWall, pts = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2, k = i % 2 ? 0.86 : 1.06;  // bastions stick out
    pts.push([x + Math.cos(a) * rx * k, z + Math.sin(a) * rz * k]);
  }
  return pts;
}
// The wall as pieces about 2 m long, leaving gaps at the gates.
export function castleWallPieces() {
  const P = castleWallPoints(), out = [];
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 2);
    for (let s = 0; s < n; s++) {
      const p = [a[0] + (b[0] - a[0]) * (s + 0.5) / n, a[1] + (b[1] - a[1]) * (s + 0.5) / n];
      if (GATES.some(([gx, gz]) => Math.hypot(p[0] - gx, p[1] - gz) < 4.6)) continue;
      out.push({ x: p[0], z: p[1], len: L / n + 0.1, rot: Math.atan2(b[0] - a[0], b[1] - a[1]) });
    }
  }
  return out;
}

export function solids() {
  const r = (o, pad = 0) => ({ rect: [o.x, o.z, o.w + pad, o.d + pad, o.rot || 0] });
  const out = [
    { ...r(LM.hq), h: 9 }, r(LM.museum), { circle: [LM.killigrew.x, LM.killigrew.z, 2.6] }, { circle: [LM.kingsPipe.x, LM.kingsPipe.z, 1.5] },
    { circle: [LM.tree.x, LM.tree.z, 1.6] }, r(LM.gallery),
    r(LM.hotel), { circle: [LM.keep.x, LM.keep.z, 10.5] }, { circle: [LM.dennis.x, LM.dennis.z, 3.6] },
    r(LM.pavilion), { circle: [LM.bandstand.x, LM.bandstand.z, 3.4] }, r(LM.cafe), r(LM.swanCafe),
    r(LM.church), ...LM.huts.map((h) => ({ ...r(h), h: 3 })), { circle: [LM.shelter.x, LM.shelter.z, LM.shelter.r], h: 4 }, { circle: [LM.castleTree.x, LM.castleTree.z, 1.3], h: 5 },
    { circle: [LM.kiosks.x, LM.kiosks.z, 1.3], h: 4 }, r(LM.gatehouse), r(LM.barracks),
    ...LM.beeches.map(([x, z]) => ({ circle: [x, z, 0.6] })),
  ];
  // the pen's fence: four sides
  const p = LM.pen;
  out.push({ line: [[p.x - p.w / 2, p.z - p.d / 2], [p.x + p.w / 2, p.z - p.d / 2], [p.x + p.w / 2, p.z + p.d / 2], [p.x - p.w / 2, p.z + p.d / 2], [p.x - p.w / 2, p.z - p.d / 2]], w: 0.5, low: true });
  for (const s of castleWallPieces()) out.push({ rect: [s.x, s.z, 2.0, s.len, s.rot] });
  return out;
}
