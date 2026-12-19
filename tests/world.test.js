import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getWorld, walkLine } from './helpers.js';
import { HQ, START, PATHS, SIGHTS } from '../js/sights.js';
import { LM } from '../js/solids.js';
import { KINDS } from '../js/cats-data.js';
import { T } from '../js/terrain.js';
import { FAMILY } from '../js/family.js';

const W = getWorld();
const g = W.terrain;

test('you start somewhere you can walk, near the HQ', () => {
  assert.ok(g.walkable(START.x, START.z));
  assert.ok(g.walkable(HQ.door[0], HQ.door[1]));
  assert.ok(Math.hypot(START.x - HQ.door[0], START.z - HQ.door[1]) < 20);
});

test('every footpath can be walked end to end', () => {
  for (const p of PATHS) {
    const bad = [...walkLine(p.pts)].filter(([x, z]) => !g.walkable(x, z));
    assert.equal(bad.length, 0, `${p.name} blocked at ${JSON.stringify(bad.slice(0, 3))}`);
  }
});

test('the road and path network is one piece', () => {
  assert.equal(W.nav.pieces().count, 1);
});

test('every special cat sits on walkable ground the family can reach', () => {
  for (const k of KINDS.filter((k) => k.rarity === 'special')) {
    assert.ok(g.walkable(k.spot[0], k.spot[1]), `${k.id} spot not walkable`);
    assert.ok(W.nav.anchor(k.spot[0], k.spot[1], (a, b, c, d) => g.clearLine(a, b, c, d)), `${k.id} has no way in`);
  }
});

test('landmarks stand on land, not in the sea', () => {
  for (const [id, m] of Object.entries(LM)) {
    assert.notEqual(g.typeAt(m.x, m.z), T.SEA, `${id} is in the sea`);
  }
});

test('sights are on the map', () => {
  const [x0, z0, x1, z1] = W.MAP.rect;
  for (const s of SIGHTS) assert.ok(s.x > x0 && s.x < x1 && s.z > z0 && s.z < z1, s.id);
});

test('the album has 23 kinds, and the family has five', () => {
  assert.equal(KINDS.length, 23);
  assert.equal(new Set(KINDS.map((k) => k.id)).size, 23);
  assert.deepEqual(FAMILY.map((f) => f.name), ['Susie', 'Steve', 'Lucie', 'Sophie', 'Alex']);
});

test('Falmouth has a town in it', () => {
  assert.ok(W.houses.length > 250);
  assert.ok(W.trees.length > 300);
});

test('low fences and sea walls block walking but not the camera', () => {
  const { terrain: g } = W;
  const k = g.idx(LM.pen.x - LM.pen.w / 2, LM.pen.z);
  assert.equal(g.blocked[k], 2);
  assert.equal(g.walkable(LM.pen.x - LM.pen.w / 2, LM.pen.z), false);
  assert.equal(g.blocked[g.idx(LM.hq.x, LM.hq.z)], 1);
});

test('no road runs into the sea', () => {
  for (const r of W.MAP.roads) {
    const wet = [...walkLine(r.n.map((i) => W.MAP.nodes[i]))].filter(([x, z]) => g.typeAt(x, z) === T.SEA);
    assert.equal(wet.length, 0, `${r.name || 'unnamed road'} is in the sea at ${JSON.stringify(wet[0])}`);
  }
});
