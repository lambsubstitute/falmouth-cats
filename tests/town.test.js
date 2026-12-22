import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getWorld } from './helpers.js';
import { makeRoom } from '../server/room.js';
import { makeHub } from '../server/hub.js';
import { SPOTS } from '../server/spots.js';
import { makeNetGame } from '../js/netgame.js';
import { HQ } from '../js/sights.js';
import { FAMILY } from '../js/family.js';
import { rng } from '../js/geom.js';
import { dogAt } from '../js/dogs.js';

// A whole town in memory: the real room and hub, and real phones' code, joined
// by pretend sockets. lag is in pretend milliseconds each way.
function makeTown({ lag = 0, saved = null, rules } = {}) {
  let now = 1e6, count = 0;
  const post = [];             // messages on their way
  const conns = new Set();
  const room = makeRoom({ spots: SPOTS, rand: rng(4), saved, now, rules });
  const hub = makeHub(room, () => conns, () => now);
  function connect() {
    const s = { readyState: 0 };
    const conn = { data: { who: -1 }, send: (text) => post.push({ at: now + lag, run: () => s.readyState === 1 && !s.tunnel && s.onmessage({ data: text }) }) };
    s.send = (text) => { T.sent++; if (s.tunnel) return; post.push({ at: now + lag, run: () => conns.has(conn) && hub.message(conn, text) }); };
    s.close = () => { if (s.readyState === 3) return; s.readyState = 3; if (conns.delete(conn)) hub.close(conn); };
    // the line goes dead without anyone being told
    s.cut = () => { s.readyState = 3; };
    post.push({ at: now + lag, run: () => { s.readyState = 1; conns.add(conn); s.onopen(); } });
    return s;
  }
  function deliver() {
    for (let n = 0; n < 1e5; n++) {
      const i = post.findIndex((p) => p.at <= now);
      if (i < 0) return;
      post.splice(i, 1)[0].run();
    }
  }
  const homes = FAMILY.map((_, i) => ({ x: HQ.door[0] - i, z: HQ.door[1] - 3 }));
  const phones = [];
  function phone(key = 'phone' + ++count) {
    const log = [], p = { log, sock: null };
    p.g = makeNetGame({
      connect: () => (p.sock = connect()), key, hq: HQ, homes, clock: () => now,
      onJoin: (at) => log.push(['join', at]), onTaken: (w) => log.push(['taken', w]), onKicked: (w) => log.push(['kicked', w]),
    });
    p.play = (who, force) => { p.g.setPlayer(who); p.g.join(force); T.run(0.2); };
    p.goto = (x, z) => { p.g.me.x = x; p.g.me.z = z; };
    p.g.open(); deliver(); phones.push(p);
    T.run(0.2);
    return p;
  }
  const T = {
    room, hub, conns, phone, sent: 0, get now() { return now; },
    run(secs, step = 50) { for (let t = 0; t < secs * 1000; t += step) { now += step; deliver(); for (const p of phones) { if (!p.asleep) { p.g.update(step / 1000); p.g.beat(); } } deliver(); } },
    skip(ms) { now += ms; },
  };
  return T;
}
const freeCat = (g) => g.cats.find((c) => c.state === 'free' && !c.special);
const collect = (T, p, n = 1) => { for (let k = 0; k < n; k++) { const c = freeCat(p.g); p.goto(c.x, c.z); T.run(0.3); } };

test('every cat spot is somewhere you can walk to, on the map as it is now', () => {
  const W = getWorld();
  const bad = SPOTS.filter(([x, z]) => !W.terrain.roomy(x, z, 0.4) || !W.nav.anchor(x, z, W.terrain.clearLine));
  assert.ok(SPOTS.length > 500);
  assert.equal(bad.length, 0, `${bad.length} cat spots are blocked: run npm run spots`);
});

test('five people play together and see the same town', () => {
  const T = makeTown({ lag: 60 }), P = FAMILY.map(() => T.phone());
  P.forEach((p, i) => p.play(i));
  assert.deepEqual(T.room.statuses(), ['in', 'in', 'in', 'in', 'in']);
  T.run(60);
  P.forEach((p, i) => { collect(T, p, i + 1); });
  T.run(1);
  for (const p of P) {
    assert.deepEqual(p.g.carriers.map((c) => c.carried.length), [1, 2, 3, 4, 5]);
    assert.deepEqual(p.g.cats.map((c) => c.id).sort(), T.room.cats.map((c) => c.id).sort());
  }
  P.forEach((p) => p.goto(...HQ.door));
  T.run(1);
  for (const p of P) {
    assert.deepEqual(Object.values(p.g.stats.by), [1, 2, 3, 4, 5], 'a running total for each character');
    assert.equal(p.g.stats.total, 15);
  }
});

test('two people grab the same cat: one gets it', () => {
  const T = makeTown({ lag: 80 }), a = T.phone(), b = T.phone();
  a.play(0); b.play(1);
  const c = freeCat(a.g);
  a.goto(c.x, c.z); b.goto(c.x, c.z);
  T.run(1);
  const led = [a.g.me.carried.filter((k) => k.id === c.id).length, b.g.me.carried.filter((k) => k.id === c.id).length];
  assert.equal(led[0] + led[1], 1);
});

test('a character in use is taken, unless you take over', () => {
  const T = makeTown(), a = T.phone(), b = T.phone();
  a.play(2); collect(T, a, 2);
  b.play(2);
  assert.deepEqual(b.log, [['taken', 2]]);
  assert.ok(a.g.joined);
  b.play(2, true);
  assert.ok(b.g.joined);
  assert.equal(b.g.me.carried.length, 2, 'the cats carry on with them');
  assert.deepEqual(a.log.at(-1), ['kicked', 2]);
  a.g.join(); T.run(0.2);
  assert.ok(!a.g.joined, 'the old phone does not snatch it back');
});

test('giving cats: the finder keeps the credit', () => {
  const T = makeTown(), a = T.phone(), b = T.phone();
  a.play(0); b.play(1);
  collect(T, a, 3);
  b.goto(a.g.me.x + 1, a.g.me.z); T.run(1);
  assert.equal(a.g.nearest().i, 1);
  a.g.give(1); T.run(0.2);
  assert.equal(b.g.me.carried.length, 3);
  assert.equal(a.g.me.carried.length, 0);
  a.g.me.moving = 7; a.goto(b.g.me.x, b.g.me.z); T.run(2);
  assert.equal(b.g.me.carried.length, 3, 'no pinching back what you just gave');
  a.g.me.moving = 0;
  b.goto(...HQ.door); T.run(0.3);
  assert.equal(a.g.stats.by.susie, 3);
  assert.equal(a.g.stats.by.steve, 0);
});

test('a full line takes no more, and nobody can reach across town', () => {
  const T = makeTown({ rules: { baseCats: 30 } }), a = T.phone(), b = T.phone();
  a.play(0); b.play(1); T.run(60);
  collect(T, a, 8);
  assert.equal(a.g.me.carried.length, 6);
  const far = freeCat(b.g);
  b.goto(far.x + 100, far.z); T.run(0.3);
  b.sock.send(JSON.stringify({ t: 'pick', id: far.id }));
  a.sock.send(JSON.stringify({ t: 'give', to: 1, x: 0, z: 0 }));
  T.run(0.2);
  assert.equal(b.g.me.carried.length, 0);
});

test('a dropped line comes back by itself, with your cats', async () => {
  const T = makeTown(), a = T.phone(), b = T.phone();
  a.play(3); b.play(1); collect(T, a, 2);
  a.sock.close(); a.sock.onclose({ code: 1006 });
  assert.equal(a.g.link, 'lost');
  T.run(0.2);
  assert.equal(b.g.carriers[3].status, 'lost');
  await new Promise((r) => setTimeout(r, 700));
  T.run(0.5);
  assert.equal(a.g.link, 'open');
  assert.ok(a.g.joined);
  assert.equal(a.g.me.carried.length, 2);
  assert.equal(b.g.carriers[3].status, 'in');
  assert.equal(a.log.filter((l) => l[0] === 'join').length, 1, 'no second trip through the title screen');
});

test('a line that goes quiet without closing is noticed and replaced', async () => {
  const T = makeTown(), a = T.phone();
  a.play(3); collect(T, a, 1);
  T.run(60, 500);
  assert.equal(a.g.link, 'open', 'a quiet town is not mistaken for a dead line');
  a.sock.tunnel = true;
  T.run(25, 500);
  assert.equal(a.g.link, 'lost');
  await new Promise((r) => setTimeout(r, 700));
  T.run(1);
  assert.equal(a.g.link, 'open');
  assert.equal(a.g.me.carried.length, 1);
});

test('waiting on the title screen keeps its line', () => {
  const T = makeTown(), a = T.phone();
  T.run(90, 500);
  assert.equal(a.g.link, 'open');
  assert.equal(T.conns.size, 1);
  const b = T.phone(); b.play(1); collect(T, b, 1); b.goto(...HQ.door); T.run(0.3);
  assert.equal(a.g.stats.by.steve, 1, 'totals tick up on the title screen');
  assert.equal(a.g.events.length, 0);
});

test('a phone that dies gives its character up, and its cats wait where it was', () => {
  const T = makeTown(), a = T.phone(), b = T.phone();
  a.play(4); b.play(0); collect(T, a, 2);
  const ids = a.g.me.carried.map((c) => c.id), at = { x: a.g.me.x, z: a.g.me.z };
  a.asleep = true; a.sock.cut();
  T.run(60, 500);
  assert.equal(b.g.carriers[4].status, 'lost');
  T.run(200, 500);
  assert.equal(b.g.carriers[4].status, 'out');
  for (const id of ids) { const c = b.g.cats.find((k) => k.id === id); assert.equal(c.state, 'free'); assert.ok(Math.hypot(c.x - at.x, c.z - at.z) < 2); }
});

test('putting the phone down and picking it up again', () => {
  const T = makeTown(), a = T.phone(), b = T.phone();
  a.play(4); b.play(0); collect(T, a, 2);
  a.g.hide(true); T.run(1);
  assert.equal(b.g.carriers[4].status, 'lost');
  a.g.hide(false); T.run(1);
  assert.equal(b.g.carriers[4].status, 'in');
  assert.equal(a.g.me.carried.length, 2);
});

test('the town carries on after everyone leaves and the server restarts', () => {
  const T = makeTown(), a = T.phone();
  a.play(1); collect(T, a, 3); a.goto(...HQ.door); T.run(0.3);
  a.g.leave(); T.run(0.2); a.sock.close();
  const saved = JSON.parse(JSON.stringify(T.room.toSave()));
  assert.equal(T.room.toSave(), null, 'nothing more to store');
  const U = makeTown({ saved });
  U.skip(8 * 3600e3);
  const b = U.phone();
  assert.equal(b.g.stats.by.steve, 3, 'totals show before you even start');
  b.play(1);
  assert.ok(b.g.cats.filter((c) => !c.special).length >= 14, 'the cats have filled up again');
  assert.equal(b.log[0][1], null, 'a fresh start at the HQ');
});

test('special cats come back for the next person', () => {
  const T = makeTown(), a = T.phone();
  a.play(0);
  const s = a.g.cats.find((c) => c.kind === 'surfer');
  a.goto(s.x, s.z); T.run(0.3); a.goto(...HQ.door); T.run(0.3);
  assert.equal(a.g.stats.kinds.surfer.first, 'susie');
  assert.ok(!a.g.cats.some((c) => c.kind === 'surfer'));
  T.run(130, 250);
  assert.ok(a.g.cats.some((c) => c.kind === 'surfer'));
});

test('others are seen walking smoothly, and end up in the right place', () => {
  const T = makeTown({ lag: 70 }), a = T.phone(), b = T.phone();
  a.play(0); b.play(1); T.run(1);
  const x0 = a.g.me.x, z0 = a.g.me.z; let last = null, worst = 0;
  for (let i = 0; i < 60; i++) {
    a.goto(x0 + i * 0.35, z0); T.run(0.05);
    const c = b.g.carriers[0]; if (last) worst = Math.max(worst, Math.abs(c.x - last)); last = c.x;
  }
  assert.ok(worst < 0.8, `jumped ${worst.toFixed(2)} m in a frame`);
  T.run(1.5);
  assert.ok(Math.abs(b.g.carriers[0].x - a.g.me.x) < 0.06);
  assert.equal(b.g.carriers[0].moving, 0);
});

test('five people walking non-stop for an hour stay well inside the free plan', () => {
  const T = makeTown(), P = FAMILY.map(() => T.phone());
  P.forEach((p, i) => p.play(i));
  T.sent = 0;
  for (let i = 0; i < 1200; i++) { P.forEach((p, n) => p.goto(n * 5 + (i % 200) * 0.3, 0)); T.run(0.05); }
  const hour = T.sent * 60;
  assert.ok(hour < 80000, `${hour} messages an hour`);
});

test('rubbish messages are ignored, and keys are never passed on', () => {
  const T = makeTown(), a = T.phone('secret-key');
  a.play(0);
  const heard = []; const was = a.sock.onmessage; a.sock.onmessage = (e) => { heard.push(e.data); was(e); };
  for (const m of ['', '{', 'null', '[]', '{"t":"join","who":9}', '{"t":"p","x":"a"}', '{"t":"p","x":1e9,"z":0}', '{"t":"pick","id":{}}', '{"t":"give","to":-1}', 'x'.repeat(900)]) a.sock.send(m);
  a.g.join(); T.run(0.5);
  assert.ok(a.g.joined);
  assert.ok(heard.length && !heard.join('').includes('secret-key'));
});

test('a page from an old version is told to refresh', () => {
  const T = makeTown(); const got = [];
  T.hub.message({ data: {}, send: (t) => got.push(JSON.parse(t)) }, '{"t":"hi","v":0}');
  assert.deepEqual(got, [{ t: 'old' }]);
});

test('everyone is told when someone loses the connection and when they return', () => {
  const T = makeTown(), a = T.phone(), b = T.phone();
  a.play(3); b.play(1); b.g.events.length = 0;
  a.sock.close(); a.sock.onclose({ code: 4004 });       // cut off, or moved on from an old town
  T.run(0.2);
  assert.deepEqual(b.g.events.map((e) => [e.type, e.who]), [['dropped', 3]]);
  b.g.events.length = 0;
  a.g.retry();                                          // "Try now", without waiting for the next go
  T.run(0.5);
  assert.equal(a.g.link, 'open');
  assert.ok(a.g.joined);
  assert.deepEqual(b.g.events.map((e) => [e.type, e.who]), [['back', 3]]);
});

test('walking into someone pinches a cat, everyone sees it, and it is fair', () => {
  const T = makeTown({ lag: 60 }), a = T.phone(), b = T.phone(), c = T.phone();
  a.play(0); b.play(1); c.play(2); collect(T, a, 3);
  a.goto(100, 30); b.goto(130, 30); c.goto(300, 160); T.run(1);
  b.goto(100.5, 30); T.run(1);
  assert.equal(b.g.me.carried.length, 0, 'standing by someone pinches nothing');
  b.g.me.moving = 7; a.g.me.moving = 7; T.run(4);
  for (const p of [a, b, c]) assert.deepEqual(p.g.carriers.slice(0, 2).map((k) => k.carried.length), [2, 1]);
  assert.ok(a.g.isSafe(0) && a.g.isSafe(1) && c.g.isSafe(1));
  T.run(3);
  const n = [a.g.carriers[0].carried.length, a.g.carriers[1].carried.length];
  assert.equal(n[0] + n[1], 3); assert.notDeepEqual(n, [2, 1], 'after five seconds it is open again');
});

test('every phone and the server agree where the dogs are, and a dog scatters a line of cats', () => {
  const T = makeTown({ lag: 60 }), a = T.phone(), b = T.phone();
  a.play(0); b.play(1); collect(T, a, 4); T.run(9);
  for (const p of [a, b]) assert.ok(Math.abs(p.g.dogTime - T.now / 1000) < 0.2);
  const d = dogAt(2, a.g.dogTime); a.goto(d.x + 0.5, d.z); T.run(0.5);
  assert.equal(a.g.me.carried.length, 0);
  assert.ok(a.g.calm && !b.g.calm);
  const e = b.g.events.find((k) => k.type === 'scatter');
  assert.equal(e.cats.length, 4);
  for (const cat of e.cats) assert.ok(Math.hypot(cat.x - d.x, cat.z - d.z) < 16);
  assert.deepEqual(a.g.cats.map((k) => [k.id, k.x, k.state]).sort(), b.g.cats.map((k) => [k.id, k.x, k.state]).sort());
});
