// The shared town: who is playing, where the cats are, and everyone's totals.
// The server's side of the rules, with no networking or storage in it, so tests
// play it in Node. Time is passed in (ms). Nothing runs between messages: tick()
// catches up, so the town can sleep when nobody is in it.
import { KINDS, KIND, NAMES, SPECIAL_NAMES } from '../js/cats-data.js';
import { FAMILY } from '../js/family.js';
import { RULES, countRescue, freshStats } from '../js/rescue.js';
import { HQ } from '../js/sights.js';
import { DOGS, dogAt, boltTo } from '../js/dogs.js';

export const ROOM_RULES = {
  baseCats: 12, catsEach: 4,   // ordinary cats waiting: 16 with one player, 32 with five
  silentMs: 40000,             // no word for this long: the phone has gone
  graceMs: 180000,             // keep a lost player's cats and place this long
  slack: 6,                    // extra metres allowed for network delay
};
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const HOME = { x: HQ.door[0], z: HQ.door[1] };
const commons = KINDS.filter((k) => k.rarity === 'common'), uncommons = KINDS.filter((k) => k.rarity === 'uncommon');
const SPECIALS = KINDS.filter((k) => k.rarity === 'special');

export function makeRoom({ spots, rand = Math.random, saved = null, now = 0, rules = {} }) {
  const R = { ...RULES, ...ROOM_RULES, ...rules };
  const S = saved || {
    stats: freshStats(), cats: [], nextId: 1, nameN: Math.floor(rand() * NAMES.length),
    back: {}, played: 0, lastTick: now, lastSpawn: now,
    // status: out (not playing), in, lost (dropped off, place kept for a while)
    people: FAMILY.map(() => ({ status: 'out', key: '', x: HOME.x, z: HOME.z, h: 0, seen: 0, lostAt: 0 })),
  };
  const { stats, people } = S;
  const out = [];              // messages for everyone playing
  let dirty = !saved;          // something worth saving has changed
  // Short timers, not saved: until when nobody can pinch from or be pinched by a player, and
  // until when the dogs leave them alone.
  const safe = people.map(() => 0), calm = people.map(() => 0);
  const say = (m) => { out.push(m); dirty = true; };

  // The cats someone leads, first to last in the line.
  const led = (who) => S.cats.filter((c) => c.by === who).sort((a, b) => (a.seq || 0) - (b.seq || 0));
  const lead = (c, who) => { c.by = who; c.seq = S.seq = (S.seq || 0) + 1; };
  const playing = () => people.filter((p) => p.status === 'in').length;
  const statuses = () => people.map((p) => p.status);

  // ---------- cats turning up ----------
  function add(kind, x, z, special) {
    const c = {
      id: S.nextId++, kind: kind.id, name: special ? SPECIAL_NAMES[kind.id] : NAMES[S.nameN++ % NAMES.length], special,
      x, z, heading: +(rand() * 6.283).toFixed(2), seed: +rand().toFixed(3), by: -1, finder: -1,
    };
    S.cats.push(c);
    say({ t: 'cat', cat: c });
  }
  function spawn(away) {
    for (let tries = 0; tries < 40; tries++) {
      const [x, z] = spots[Math.floor(rand() * spots.length)], here = { x, z };
      if (S.cats.some((c) => c.by < 0 && dist(c, here) < 9)) continue;
      if (people.some((p) => p.status === 'in' && dist(p, here) < away)) continue;
      const santa = S.played > R.santaAfter && !S.cats.some((c) => c.kind === 'santa') && rand() < R.santaChance;
      const from = rand() < R.uncommon ? uncommons : commons;
      add(santa ? KIND.santa : from[Math.floor(rand() * from.length)], x, z, santa);
      return;
    }
  }

  // ---------- coming and going ----------
  function putDown(who) {
    led(who).forEach((c, n) => {
      const p = people[who];
      c.by = c.finder = -1;
      if (KIND[c.kind].spot) [c.x, c.z] = KIND[c.kind].spot;      // special cats go home to their sight
      else { c.x = +(p.x + Math.cos(n * 1.05) * 0.7).toFixed(2); c.z = +(p.z + Math.sin(n * 1.05) * 0.7).toFixed(2); }
      say({ t: 'down', id: c.id, x: c.x, z: c.z });
    });
  }
  function setStatus(who, status, now) {
    const p = people[who];
    if (p.status === status) return;
    p.status = status;
    if (status === 'lost') p.lostAt = now;
    if (status === 'out') { putDown(who); p.key = ''; }
    say({ t: 'who', who: statuses() });
  }
  // Can this device play this character? 'taken' means someone else is, right now.
  function join(who, key, now, force = false) {
    const p = people[who];
    if (!p) return { ok: false };
    tick(now);
    if (p.status === 'in' && p.key !== key && !force) return { ok: false, taken: true };
    const kept = p.status !== 'out';     // carry on from where they were, cats and all
    p.key = key; p.seen = now;
    if (!kept) { p.x = HOME.x; p.z = HOME.z; }
    setStatus(who, 'in', now);
    return { ok: true, at: kept ? { x: p.x, z: p.z } : null };
  }
  const lost = (who, now) => { if (people[who]?.status === 'in') setStatus(who, 'lost', now); };
  const leave = (who, now) => { if (people[who]) setStatus(who, 'out', now); };

  // ---------- what players do ----------
  const [LIM_X, LIM_Z] = [1500, 1500];
  function move(who, x, z, h, now) {
    const p = people[who];
    if (p?.status !== 'in') return false;
    p.seen = now;
    if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > LIM_X || Math.abs(z) > LIM_Z) return false;
    p.x = x; p.z = z; if (Number.isFinite(h)) p.h = h;
    return true;
  }
  function pick(who, id) {
    const p = people[who], c = S.cats.find((k) => k.id === id);
    if (p?.status !== 'in' || !c || c.by >= 0) return false;       // someone else got there first
    if (led(who).length >= R.playerCap || dist(p, c) > R.pickR + R.slack) return false;
    lead(c, who);
    if (c.finder < 0) c.finder = who;
    say({ t: 'pick', id, who });
    return true;
  }
  // Walk into someone to pinch the last cat in their line. It's yours then, credit and all.
  // Neither of you can pinch or be pinched from for a few seconds, and never by the HQ.
  function steal(who, from, now) {
    const a = people[who], b = people[from];
    if (who === from || a?.status !== 'in' || b?.status !== 'in' || now < safe[who] || now < safe[from]) return false;
    if (dist(a, b) > R.stealR + R.slack || dist(a, HOME) < R.safeHq || dist(b, HOME) < R.safeHq) return false;
    const c = led(from).at(-1);
    if (!c || led(who).length >= R.playerCap) return false;
    lead(c, who); c.finder = who;
    safe[who] = safe[from] = now + R.safe * 1000;
    say({ t: 'steal', from, to: who, id: c.id });
    return true;
  }
  // A dog has got too close: the cats bolt to places nearby, for anyone to pick up.
  function scatter(who, dog, now) {
    const p = people[who], mine = led(who);
    if (p?.status !== 'in' || !DOGS[dog] || !mine.length || now < calm[who]) return 0;
    if (dist(p, dogAt(dog, now / 1000)) > R.dogR + R.slack) return 0;
    calm[who] = now + R.calm * 1000;
    const to = boltTo(dog, p.x, p.z, mine.length, S.cats.filter((c) => c.by < 0)), gone = mine.slice(0, to.length);
    gone.forEach((c, n) => { c.by = c.finder = -1; c.x = to[n].x; c.z = to[n].z; });
    say({ t: 'dog', who, dog, cats: gone.map((c) => ({ id: c.id, x: c.x, z: c.z })) });
    return gone.length;
  }
  function give(who, to, now = 0) {
    const a = people[who], b = people[to];
    if (who === to || a?.status !== 'in' || b?.status !== 'in' || dist(a, b) > R.handR + R.slack) return 0;
    const mine = led(who).slice(0, R.playerCap - led(to).length);
    for (const c of mine) lead(c, to);
    if (mine.length) safe[who] = safe[to] = now + R.safe * 1000;     // no pinching them straight back
    if (mine.length) say({ t: 'give', from: who, to, ids: mine.map((c) => c.id) });
    return mine.length;
  }
  function home(who, now) {
    const p = people[who], mine = led(who);
    if (p?.status !== 'in' || !mine.length || dist(p, HOME) > R.hqR + R.slack) return 0;
    const fresh = [];
    for (const c of mine) {
      if (countRescue(stats, c)) fresh.push(c.kind);
      if (c.kind === 'santa') S.played = 0;
      else if (c.special) S.back[c.kind] = now + R.specialBack * 1000;
    }
    S.cats = S.cats.filter((c) => c.by !== who);
    const kinds = Object.fromEntries(mine.map((c) => [c.kind, stats.kinds[c.kind]]));
    say({ t: 'home', who, ids: mine.map((c) => c.id), fresh, total: stats.total, by: { ...stats.by }, kinds });
    return mine.length;
  }

  // ---------- catching up ----------
  function tick(now) {
    const gap = Math.max(0, now - S.lastTick);
    S.lastTick = now;
    if (playing()) S.played += Math.min(gap, 15000) / 1000;
    people.forEach((p, i) => {
      if (p.status === 'in' && now - p.seen > R.silentMs) setStatus(i, 'lost', now);
      if (p.status === 'lost' && now - p.lostAt > R.graceMs) setStatus(i, 'out', now);
    });
    for (const k of SPECIALS) {
      if (now >= (S.back[k.id] || 0) && !S.cats.some((c) => c.kind === k.id)) add(k, k.spot[0], k.spot[1], true);
    }
    const want = R.baseCats + R.catsEach * Math.max(1, playing());
    let due = Math.floor((now - S.lastSpawn) / (R.spawnEvery * 1000));
    if (due > 0) S.lastSpawn = now;
    for (let free = S.cats.filter((c) => c.by < 0 && !c.special).length; free < want && due > 0; free++, due--) spawn(R.spawnAway);
  }
  if (!saved) { for (let i = 0; i < R.startCats; i++) spawn(0); tick(now); }

  return {
    R, stats, people, tick, join, lost, leave, move, pick, give, steal, scatter, home, statuses, led,
    get cats() { return S.cats; },
    // Messages since last time.
    take: () => out.splice(0),
    // Everything a newcomer needs to see. Keys stay here.
    snapshot: () => ({ stats, cats: [...S.cats].sort((a, b) => (a.seq || 0) - (b.seq || 0)), people: people.map((p) => ({ s: p.status, x: p.x, z: p.z, h: p.h })) }),
    // The state to store, or null if nothing has changed since last time.
    toSave() { if (!dirty) return null; dirty = false; return S; },
    // After a sleep or a restart: who still has a line open?
    woke(connected, now) {
      people.forEach((p, i) => { if (p.status === 'in') { if (connected.has(i)) p.seen = now; else setStatus(i, 'lost', now); } });
    },
  };
}
