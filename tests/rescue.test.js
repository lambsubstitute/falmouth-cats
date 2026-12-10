import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getWorld } from './helpers.js';
import { makeRescue } from '../js/rescue.js';
import { HQ, START } from '../js/sights.js';
import { rng } from '../js/geom.js';

const W = getWorld();
const game = (seed = 1, rules) => makeRescue({ terrain: W.terrain, nav: W.nav, hq: HQ, start: START, rand: rng(seed), rules });
const run = (r, secs) => { for (let t = 0; t < secs; t += 0.1) r.update(0.1); };

test('cats are waiting from the start, and the specials are at their spots', () => {
  const r = game();
  assert.ok(r.cats.filter((c) => !c.special).length >= 8);
  assert.equal(r.specials.filter((s) => s.cat).length, 10);
});

test('the rest of the family rescue cats on their own', () => {
  const r = game(3);
  run(r, 300);
  assert.ok(r.stats.total >= 8, `only ${r.stats.total} rescued`);
  const helpers = Object.entries(r.stats.by).filter(([id, n]) => id !== 'susie' && n > 0);
  assert.ok(helpers.length >= 3);
  assert.equal(r.stats.by.susie, 0, 'the player did nothing');
});

test('new cats keep turning up', () => {
  const r = game(5);
  run(r, 200);
  assert.ok(r.cats.filter((c) => c.state === 'free' && !c.special).length >= 6);
});

test('the player picks up a cat by walking to it and drops it at the HQ', () => {
  const r = game(7);
  const me = r.me;
  const cat = r.cats.find((c) => !c.special);
  me.x = cat.x; me.z = cat.z;
  r.update(0.05);
  assert.ok(me.carried.includes(cat));
  me.x = HQ.door[0]; me.z = HQ.door[1];
  for (const c of r.carriers) if (c !== me) { c.x += 500; } // keep the others out of the way
  r.update(0.05);
  assert.equal(me.carried.length, 0);
  assert.equal(r.stats.by.susie, 1);
  assert.ok(r.events.some((e) => e.type === 'deliver' && e.newKinds.includes(cat.kind)));
});

test('the player can hand cats to someone, who takes them home', () => {
  const r = game(9);
  const me = r.me;
  const cats = r.cats.filter((c) => !c.special).slice(0, 3);
  for (const c of cats) { me.x = c.x; me.z = c.z; r.update(0.02); }
  assert.equal(me.carried.length, 3);
  const steve = r.carriers[1];
  for (const c of r.carriers) if (c !== me && c !== steve) { c.x += 500; }
  me.x = steve.x + 1; me.z = steve.z;
  r.update(0.02);
  assert.equal(me.carried.length, 0);
  assert.ok(steve.mustDeliver);
  assert.ok(r.events.some((e) => e.type === 'handoff' && e.to === 1 && e.n === 3));
  // bring the others back so the world is normal, then let Steve walk
  for (const c of r.carriers) if (c.x > 300) c.x -= 500;
  me.x = START.x; me.z = START.z;
  run(r, 240);
  assert.ok(cats.every((c) => c.state === 'home'), 'Steve did not take them home');
  assert.equal(r.stats.by.susie, 3, 'the finder gets the credit');
});

test('a player can only lead six cats', () => {
  const r = game(11, { startCats: 12 });
  const me = r.me;
  for (const c of r.cats.filter((c) => !c.special)) { me.x = c.x; me.z = c.z; r.update(0.01); }
  assert.ok(me.carried.length <= 6);
});

test('a special cat comes back after it is rescued', () => {
  const r = game(13);
  const s = r.specials[0], me = r.me;
  me.x = s.cat.x; me.z = s.cat.z; r.update(0.02);
  for (const c of r.carriers) if (c !== me) c.x += 500;
  me.x = HQ.door[0]; me.z = HQ.door[1]; r.update(0.02);
  assert.equal(s.cat, null);
  for (const c of r.carriers) if (c.x > 300) c.x -= 500;
  me.x = START.x; me.z = START.z;
  run(r, 125);
  assert.ok(s.cat && s.cat.state === 'free');
});

test('swapping who you play hands your cats to the AI to take home', () => {
  const r = game(15);
  const cat = r.cats.find((c) => !c.special);
  r.me.x = cat.x; r.me.z = cat.z; r.update(0.02);
  const was = r.me;
  r.setPlayer(2);
  assert.equal(r.player, 2);
  assert.ok(was.ai && was.mustDeliver);
  r.me.x = 300; // keep the new player away from everyone
  run(r, 240);
  assert.equal(cat.state, 'home');
});
