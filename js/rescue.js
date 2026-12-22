// The rules: cats turn up around Falmouth, the family pick them up, and they go
// back to the Cat Rescue HQ. One family member is the player; the others are
// run here. No three.js, so tests can play whole games in a few milliseconds.
import { KINDS, KIND, NAMES, SPECIAL_NAMES } from './cats-data.js';
import { FAMILY } from './family.js';
import { along, pathLength } from './geom.js';
import { dogNear, boltTo } from './dogs.js';

export const RULES = {
  maxFree: 16,          // ordinary cats waiting to be found at once
  startCats: 12,
  spawnEvery: 2.4,      // seconds between new cats while below maxFree
  playerCap: 6,         // cats the player can lead at once
  aiCap: 4,             // cats a family member collects before heading back
  pickR: 1.8,           // how close counts as picking a cat up
  handR: 2.8,           // how close to hand your cats to someone else
  hqR: 7.5,             // how close to the HQ door to drop cats off
  specialBack: 120,     // seconds before a special cat is back at its spot
  santaAfter: 150,      // seconds of play before Santa Paws can turn up
  santaChance: 0.05,    // per new cat, once he can
  uncommon: 0.2,        // share of new cats that are uncommon kinds
  spawnAway: 22,        // new cats never pop up this close to anyone
  dogR: 2.2,            // a dog this close makes your cats scatter
  calm: 12,             // seconds the dogs then leave you alone, to round them up
  stealR: 1.6,          // shared town: walk into someone this close to pinch a cat
  safe: 5,              // seconds before either of you can pinch or be pinched from again
  safeHq: 14,           // no pinching this close to the HQ door
};

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;

export function freshStats() {
  return { total: 0, by: Object.fromEntries(FAMILY.map((f) => [f.id, 0])), kinds: {}, endingSeen: false };
}

// Count one cat brought home. The finder gets the credit. True if its kind is new to the album.
export function countRescue(stats, cat) {
  const finder = FAMILY[cat.finder].id;
  stats.total++;
  stats.by[finder] = (stats.by[finder] || 0) + 1;
  const isNew = !stats.kinds[cat.kind];
  const k = stats.kinds[cat.kind] ||= { n: 0, first: finder, names: [] };
  k.n++;
  if (!k.names.includes(cat.name)) k.names.push(cat.name);
  if (k.names.length > 12) k.names.shift();
  return isNew;
}

export function makeRescue({ terrain, nav, hq, start, rand = Math.random, stats = freshStats(), rules = {} }) {
  const R = { ...RULES, ...rules };
  const clear = (ax, az, bx, bz) => terrain.clearLine(ax, az, bx, bz);
  const hqAnchor = nav.anchor(hq.door[0], hq.door[1], clear);
  const events = [];
  const cats = [];
  let nextId = 1, spawnT = 0, time = 0, nameN = Math.floor(rand() * NAMES.length);

  const carriers = FAMILY.map((f, i) => {
    const a = (i / FAMILY.length) * Math.PI * 2;
    return {
      i, id: f.id, name: f.name, colour: f.colour, speed: f.speed,
      x: start.x + Math.cos(a) * 2.2, z: start.z + Math.sin(a) * 2.2, heading: 0, moving: 0,
      carried: [], ai: i !== 0, task: null, path: null, len: 0, s: 0, anchor: null, wait: 0.5 + i * 0.7, mustDeliver: false, lost: 0,
    };
  });
  let player = 0, calmTill = 0;

  // ---------- cats ----------
  const commons = KINDS.filter((k) => k.rarity === 'common'), uncommons = KINDS.filter((k) => k.rarity === 'uncommon');
  const specials = KINDS.filter((k) => k.rarity === 'special').map((k) => ({
    kind: k, anchor: nav.anchor(k.spot[0], k.spot[1], clear), back: 0, cat: null,
  }));

  function spot(away) {
    for (let tries = 0; tries < 30; tries++) {
      const p = nav.randomPoint(rand);
      if (!p) return null;
      const side = rand() < 0.5 ? -1 : 1, off = 1.2 + rand() * 6.5;
      const x = p.x - p.dz * side * off, z = p.z + p.dx * side * off;
      if (!terrain.roomy(x, z, 0.5) || !terrain.clearLine(p.x, p.z, x, z)) continue;
      const here = { x, z };
      if (dist2(here, { x: hq.x, z: hq.z }) < 16 * 16) continue;
      if (cats.some((c) => c.state === 'free' && dist2(c, here) < 9 * 9)) continue;
      if (carriers.some((c) => dist2(c, here) < away * away)) continue;
      return { x, z, anchor: { e: p.e, t: p.t, x: p.x, z: p.z } };
    }
    return null;
  }
  function addCat(kind, where, special = false) {
    const name = special ? SPECIAL_NAMES[kind.id] : NAMES[nameN++ % NAMES.length];
    const c = {
      id: nextId++, kind: kind.id, name, special, x: where.x, z: where.z, heading: rand() * Math.PI * 2,
      anchor: where.anchor, state: 'free', by: -1, finder: -1, claim: -1, seed: rand(),
    };
    cats.push(c);
    events.push({ type: 'spawn', cat: c });
    return c;
  }
  function spawnOrdinary(away = R.spawnAway) {
    const where = spot(away);
    if (!where) return null;
    let kind;
    const santaHere = cats.some((c) => c.kind === 'santa' && c.state === 'free');
    if (time > R.santaAfter && !santaHere && rand() < R.santaChance) kind = KIND.santa;
    else kind = rand() < R.uncommon ? uncommons[Math.floor(rand() * uncommons.length)] : commons[Math.floor(rand() * commons.length)];
    return addCat(kind, where, kind.id === 'santa');
  }
  function spawnSpecials() {
    for (const s of specials) {
      if (s.cat || !s.anchor || time < s.back) continue;
      s.cat = addCat(s.kind, { x: s.kind.spot[0], z: s.kind.spot[1], anchor: s.anchor }, true);
    }
  }

  // ---------- picking up, handing over, dropping off ----------
  function pickUp(carrier, cat) {
    cat.state = 'carried'; cat.by = carrier.i; cat.claim = -1;
    if (cat.finder < 0) cat.finder = carrier.i;
    carrier.carried.push(cat);
    events.push({ type: 'pickup', cat, who: carrier.i });
  }
  function deliver(carrier) {
    const done = carrier.carried;
    carrier.carried = [];
    carrier.mustDeliver = false;
    const newKinds = [];
    for (const cat of done) {
      cat.state = 'home';
      if (countRescue(stats, cat)) newKinds.push(cat.kind);
      const s = specials.find((q) => q.cat === cat);
      if (s) { s.cat = null; s.back = time + R.specialBack; }
    }
    events.push({ type: 'deliver', cats: done, who: carrier.i, newKinds });
    if (albumDone() && !stats.endingSeen) events.push({ type: 'album' });
  }
  const albumDone = () => KINDS.every((k) => stats.kinds[k.id]);

  // A dog frightens the player's cats. They run off a little way and wait to be found again.
  // (The rest of the family are good with dogs.)
  function mindTheDogs() {
    const me = carriers[player];
    if (!me.carried.length || time < calmTill) return;
    const dog = dogNear(me.x, me.z, time, R.dogR);
    if (dog < 0) return;
    calmTill = time + R.calm;
    const to = boltTo(dog, me.x, me.z, me.carried.length, cats.filter((c) => c.state === 'free')), gone = me.carried.splice(0, to.length);
    gone.forEach((cat, n) => {
      cat.state = 'free'; cat.by = cat.finder = cat.claim = -1;
      cat.x = to[n].x; cat.z = to[n].z; cat.anchor = nav.anchor(cat.x, cat.z, clear) || nav.anchor(cat.x, cat.z, null);
    });
    events.push({ type: 'scatter', who: player, dog, cats: gone });
  }

  // ---------- the family's own minds ----------
  function setPath(c, pts) {
    // drop points on top of each other
    const out = [];
    for (const p of pts) if (!out.length || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > 0.05) out.push(p);
    if (out.length < 2) out.push(out[0]);
    c.path = out; c.len = pathLength(out); c.s = 0;
  }
  function routeTo(c, target, endPt) {
    if (!c.anchor) c.anchor = nav.anchor(c.x, c.z, clear);
    if (!c.anchor) {
      // Somewhere odd (the player left them off the paths): walk straight to the nearest road.
      c.anchor = nav.anchor(c.x, c.z, null);
      if (!c.anchor) return false;
    }
    const r = nav.route(c.anchor, target);
    if (!r) return false;
    setPath(c, [[c.x, c.z], ...r, ...(endPt ? [endPt] : [])]);
    return true;
  }
  function think(c) {
    c.task = null; c.path = null;
    if (c.carried.length < R.aiCap && !c.mustDeliver) {
      const free = cats.filter((k) => k.state === 'free' && !k.special && (k.claim < 0 || k.claim === c.i));
      free.sort((a, b) => dist2(a, c) - dist2(b, c));
      let best = null;
      for (const cat of free.slice(0, 4)) {
        if (!c.anchor) c.anchor = nav.anchor(c.x, c.z, clear) || nav.anchor(c.x, c.z, null);
        const r = c.anchor && nav.route(c.anchor, cat.anchor);
        if (!r) continue;
        const L = pathLength(r) + Math.hypot(c.x - c.anchor.x, c.z - c.anchor.z);
        if (!best || L < best.L) best = { cat, L };
      }
      if (best && routeTo(c, best.cat.anchor, [best.cat.x, best.cat.z])) {
        best.cat.claim = c.i;
        c.task = { type: 'cat', cat: best.cat, anchor: best.cat.anchor };
        return;
      }
    }
    if (c.carried.length && hqAnchor && routeTo(c, hqAnchor, hq.door)) { c.task = { type: 'hq', anchor: hqAnchor }; return; }
    // nothing to do: stroll somewhere
    const p = nav.randomPoint(rand);
    if (p && routeTo(c, { e: p.e, t: p.t, x: p.x, z: p.z })) c.task = { type: 'roam', anchor: { e: p.e, t: p.t, x: p.x, z: p.z } };
    else c.wait = 1;
  }
  function moveAI(c, dt) {
    if (c.wait > 0) { c.wait -= dt; c.moving = 0; return; }
    if (c.task && c.task.type === 'cat' && c.task.cat.state !== 'free') { c.anchor = null; think(c); }
    if (!c.task || !c.path) { think(c); if (!c.path) { c.moving = 0; return; } }
    const ox = c.x, oz = c.z;
    c.s = Math.min(c.len, c.s + c.speed * dt);
    const p = along(c.path, c.s);
    c.x = p.x; c.z = p.z;
    if (p.dx || p.dz) c.heading = Math.atan2(p.dx, p.dz);
    c.moving = Math.hypot(c.x - ox, c.z - oz) / Math.max(dt, 1e-6);
    // pick up any stray right in the way
    if (c.carried.length < R.aiCap && !c.mustDeliver) for (const cat of cats) {
      if (cat.state === 'free' && !cat.special && dist2(cat, c) < R.pickR * R.pickR) pickUp(c, cat);
    }
    if (c.s >= c.len - 1e-6) {
      const t = c.task;
      c.anchor = t.anchor;
      if (t.type === 'cat' && t.cat.state === 'free') { pickUp(c, t.cat); c.wait = 0.35; }
      c.task = null; c.path = null;
      if (t.type === 'roam') c.wait = 0.5 + rand() * 1.5;
    }
  }

  // ---------- each frame ----------
  function update(dt) {
    time += dt;
    // new cats
    spawnT -= dt;
    const free = cats.reduce((n, c) => n + (c.state === 'free' && !c.special ? 1 : 0), 0);
    if (spawnT <= 0 && free < R.maxFree) { spawnT = R.spawnEvery; spawnOrdinary(); }
    spawnSpecials();
    // forget cats that are home
    for (let i = cats.length - 1; i >= 0; i--) if (cats[i].state === 'home') cats.splice(i, 1);

    const me = carriers[player];
    for (const c of carriers) if (c.ai) moveAI(c, dt);
    // the player picks up anything they walk past
    for (const cat of cats) {
      if (me.carried.length >= R.playerCap) break;
      if (cat.state === 'free' && dist2(cat, me) < R.pickR * R.pickR) pickUp(me, cat);
    }
    mindTheDogs();
    // hand your cats to a family member you bump into
    if (me.carried.length) for (const c of carriers) {
      if (c === me || dist2(c, me) > R.handR * R.handR) continue;
      for (const cat of me.carried) { cat.by = c.i; c.carried.push(cat); }
      events.push({ type: 'handoff', from: me.i, to: c.i, n: me.carried.length });
      me.carried = [];
      c.mustDeliver = true;
      if (c.task && c.task.cat) c.task.cat.claim = -1;
      c.anchor = null; c.wait = 0.4; c.task = null; c.path = null;
      break;
    }
    // drop off at the HQ
    for (const c of carriers) if (c.carried.length && dist2(c, { x: hq.door[0], z: hq.door[1] }) < R.hqR * R.hqR) {
      deliver(c);
      if (c.ai) { c.task = null; c.path = null; c.wait = 0.8; c.anchor = hqAnchor; }
    }
  }

  function setPlayer(i) {
    if (i === player) return;
    const old = carriers[player], now = carriers[i];
    old.ai = true; old.anchor = null; old.task = null; old.path = null; old.wait = 0.3;
    old.mustDeliver = old.carried.length > 0;
    if (now.task && now.task.cat) now.task.cat.claim = -1;
    now.ai = false; now.task = null; now.path = null; now.moving = 0;
    player = i;
  }

  // first cats, and the specials at their spots
  for (let i = 0; i < R.startCats; i++) spawnOrdinary(16);
  spawnSpecials();

  return {
    R, cats, carriers, events, stats, specials, hqAnchor, update, setPlayer, albumDone,
    get player() { return player; },
    get me() { return carriers[player]; },
    get time() { return time; },
    get dogTime() { return time; },
    get calm() { return time < calmTill; },
    isSafe: () => false,
  };
}
