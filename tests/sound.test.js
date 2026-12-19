import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAROLS, makeSound } from '../js/sound.js';

test('carols fill whole bars and stay in a singable range', () => {
  const bar = [4, 4, 3];
  CAROLS.forEach((c, i) => {
    const beats = c.notes.reduce((s, [, b]) => s + b, 0);
    assert.equal(beats % bar[i], 0, `tune ${i} has ${beats} beats`);
    for (const [n] of c.notes) assert.ok(n >= 60 && n <= 79);
  });
});

test('nothing is ever made or played with the sound off', () => {
  globalThis.document ??= { hidden: false };
  const s = makeSound(() => true, () => assert.fail('made an audio context while muted'));
  s.wake(); s.meow(); s.chime(); s.fanfare();
  s.update(0.016, { sea: 1, beach: 1, tree: 1, moved: 1, running: true, ground: 'snow' });
});
