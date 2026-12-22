import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getWorld } from './helpers.js';
import { DOGS, dogAt, boltTo } from '../js/dogs.js';
import { makeRescue, RULES } from '../js/rescue.js';
import { makeRoom } from '../server/room.js';
import { SPOTS } from '../server/spots.js';
import { HQ, START } from '../js/sights.js';
import { along, pathLength, rng } from '../js/geom.js';

const W = getWorld(), g = W.terrain;

test('dogs stroll where you can always walk round them, well away from the HQ', () => {
  assert.ok(DOGS.length >= 5);
  DOGS.forEach((d, i) => {
    const L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), dx = (d.b[0] - d.a[0]) / L, dz = (d.b[1] - d.a[1]) / L;
    let left = true, right = true;
    for (let s = 0; s <= L; s += 0.5) {
      const x = d.a[0] + dx * s, z = d.a[1] + dz * s;
      assert.ok(g.roomy(x, z, 0.6), `${d.name} walks into something: run npm run spots`);
      assert.ok(Math.hypot(x - HQ.door[0], z - HQ.door[1]) > 35 && Math.hypot(x - START.x, z - START.z) > 35);
      left &&= g.walkable(x - dz * 4, z + dx * 4); right &&= g.walkable(x + dz * 4, z - dx * 4);
    }
    assert.ok(left || right, `no way round ${d.name}: run npm run spots`);
    for (const [x, z] of d.runs) assert.ok(g.roomy(x, z, 0.4) && W.nav.anchor(x, z, g.clearLine), `a bolt-hole for ${d.name} is blocked: run npm run spots`);
    for (let t = 0; t < 120; t += 0.1) { const p = dogAt(i, t), q = dogAt(i, t + 0.1); assert.ok(Math.hypot(p.x - q.x, p.z - q.z) < 0.25, 'no jumps'); }
  });
});

test('frightened cats run somewhere close, not underfoot, and not on top of each other', () => {
  DOGS.forEach((_, i) => {
    for (let t = 0; t < 60; t += 3) {
      const p = dogAt(i, t), to = boltTo(i, p.x, p.z, 6);
      assert.equal(to.length, 6);
      for (const q of to) { const d = Math.hypot(q.x - p.x, q.z - p.z); assert.ok(d > 3.4 && d < 16, `${d.toFixed(1)} m away`); }
      to.forEach((a, m) => to.slice(m + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 1.9)));
    }
  });
});

test('a dog scatters your cats, then leaves you alone while you round them up', () => {
  const r = makeRescue({ terrain: g, nav: W.nav, hq: HQ, start: START, rand: rng(4) }), me = r.me;
  for (const c of r.carriers) if (c !== me) c.wait = 1e9;
  for (const c of r.cats.filter((k) => !k.special).slice(0, 4)) { me.x = c.x; me.z = c.z; r.update(0.01); }
  const n = me.carried.length; assert.ok(n >= 4);
  let p = dogAt(0, r.dogTime); me.x = p.x + 1; me.z = p.z; r.update(0.01);
  const e = r.events.find((k) => k.type === 'scatter');
  assert.equal(e.cats.length, n); assert.equal(me.carried.length, 0); assert.ok(r.calm);
  for (const c of e.cats) { assert.equal(c.state, 'free'); me.x = c.x; me.z = c.z; r.update(0.01); }
  assert.ok(me.carried.length >= n);
  p = dogAt(0, r.dogTime); me.x = p.x + 1; me.z = p.z; r.update(0.01);
  assert.ok(me.carried.length >= n, 'the dog is not interested for a while');
  for (let t = 0; t < RULES.calm; t += 0.1) { me.x = START.x; me.z = START.z - 0; r.update(0.1); }
  assert.ok(!r.calm);
});

test('dogs are a nuisance, not a menace: someone who takes no notice of them loses few cats', () => {
  let scattered = 0, home = 0, mins = 0; const by = {};
  for (const seed of [1, 2, 3, 4]) {
    const r = makeRescue({ terrain: g, nav: W.nav, hq: HQ, start: START, rand: rng(seed), rules: { maxFree: 24 } }), me = r.me, clear = (...a) => g.clearLine(...a);
    for (const c of r.carriers) if (c !== me) c.wait = 1e9;
    const rand = rng(seed + 50); let path = null, len = 0, s = 0;
    for (let t = 0; t < 1800; t += 0.1) {
      if (!path) {
        const free = r.cats.filter((c) => c.state === 'free').sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
        const cat = me.carried.length < 4 && free[Math.floor(rand() * 5)], from = W.nav.anchor(me.x, me.z, clear) || W.nav.anchor(me.x, me.z, null);
        const to = cat ? W.nav.anchor(cat.x, cat.z, clear) : r.hqAnchor, way = to && W.nav.route(from, to);
        if (way) { path = [[me.x, me.z], ...way, cat ? [cat.x, cat.z] : HQ.door]; len = pathLength(path); s = 0; }
      } else { s += 0.9; const p = along(path, Math.min(s, len)); me.x = p.x; me.z = p.z; if (s >= len) path = null; }
      r.update(0.1);
      for (const e of r.events.splice(0)) { if (e.type === 'scatter') { scattered++; by[DOGS[e.dog].name] = (by[DOGS[e.dog].name] || 0) + 1; } if (e.type === 'deliver') home += e.cats.length; }
    }
    mins += 30;
  }
  console.log(`   ${mins} minutes: ${home} cats home, dogs struck ${scattered} times`, by);
  assert.ok(home > 100);
  assert.ok(scattered >= 1, 'they do matter');
  assert.ok(scattered < mins / 4, 'less than once every four minutes');
});

// ---------- pinching cats ----------
function pair() {
  const room = makeRoom({ spots: SPOTS, rand: rng(4), now: 1e6 });
  room.join(0, 'a', 1e6); room.join(1, 'b', 1e6); room.join(2, 'c', 1e6);
  const grab = (who, n) => { for (const c of room.cats.filter((k) => k.by < 0 && !k.special).slice(0, n)) { room.move(who, c.x, c.z, 0, 1e6); assert.ok(room.pick(who, c.id)); } };
  const put = (...at) => at.forEach(([x, z], i) => room.move(i, x, z, 0, 1e6));
  return { room, grab, put };
}
test('pinching takes the last cat in the line, and its credit', () => {
  const { room, grab, put } = pair(); grab(0, 3); put([100, 30], [101, 30], [300, 160]);
  const last = room.led(0).at(-1);
  assert.ok(room.steal(1, 0, 1e6));
  assert.deepEqual(room.led(1).map((c) => c.id), [last.id]);
  assert.equal(room.led(0).length, 2, 'one at a time');
  room.move(1, ...HQ.door, 0, 1e6); room.home(1, 1e6);
  assert.equal(room.stats.by.steve, 1); assert.equal(room.stats.by.susie, 0);
});
test('neither of you can pinch or be pinched from again for five seconds', () => {
  const { room, grab, put } = pair(); grab(0, 3); put([100, 30], [101, 30], [100, 31]);
  assert.ok(room.steal(1, 0, 1e6));
  assert.ok(!room.steal(0, 1, 1e6 + 4900), 'not straight back');
  assert.ok(!room.steal(1, 0, 1e6 + 4900), 'not again');
  assert.ok(!room.steal(2, 0, 1e6 + 4900), 'nor can a third person join in');
  assert.ok(room.steal(0, 1, 1e6 + 5000));
});
test('no pinching by the HQ, from across town, from someone cut off, or with a full line', () => {
  const { room, grab, put } = pair(); grab(0, 3);
  put([HQ.door[0] + 10, HQ.door[1]], [HQ.door[0] + 11, HQ.door[1]]); assert.ok(!room.steal(1, 0, 1e6));
  put([100, 30], [140, 30]); assert.ok(!room.steal(1, 0, 1e6));
  put([100, 30], [101, 30]); room.lost(0, 1e6); assert.ok(!room.steal(1, 0, 1e6)); room.join(0, 'a', 1e6);
  for (const c of room.cats.filter((k) => k.by < 0 && !k.special).slice(0, 6)) { room.move(1, c.x, c.z, 0, 1e6); room.pick(1, c.id); }
  put([100, 30], [101, 30]); assert.equal(room.led(1).length, 6); assert.ok(!room.steal(1, 0, 1e6));
});
