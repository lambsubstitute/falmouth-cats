// The shared town, seen from one phone. Same shape as makeRescue() in rescue.js,
// so main.js draws either one. The server decides who got which cat; this side
// walks you about, asks for things, and smooths out where the others are.
import { RULES, freshStats } from './rescue.js';
import { FAMILY } from './family.js';
import { KINDS } from './cats-data.js';
import { dogNear } from './dogs.js';
import { PROTO, BEAT_MS, SEND_MS } from './proto.js';

const QUIET_MS = 20000;      // nothing back from the server for this long: the line is dead
const LATE = 300;            // draw the others this many ms behind, so their steps join up
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// link: what the connection is doing: 'joining' | 'open' | 'lost' | 'refused' | 'old'
export function makeNetGame({ connect, key, hq, homes, onHello = () => {}, onLink = () => {}, onJoin = () => {}, onTaken = () => {}, onKicked = () => {}, clock = () => performance.now() }) {
  const R = RULES, door = { x: hq.door[0], z: hq.door[1] };
  const cats = [], events = [], stats = freshStats();
  const carriers = FAMILY.map((f, i) => ({
    i, id: f.id, name: f.name, colour: f.colour, x: homes[i].x, z: homes[i].z, heading: Math.PI, moving: 0, carried: [], status: 'out', trail: [],
  }));
  let player = 0, joined = false, wanted = false, hidden = false, link = 'joining', sock = null, tries = 0, retry = 0, stopped = false;
  let heardAt = 0, beatAt = 0, sentAt = -1e9, sent = { x: NaN, z: NaN }, still = true;
  let ahead = null, calmTill = 0;          // the server's clock minus ours; when the dogs stop ignoring us
  const safeTill = FAMILY.map(() => 0);    // nobody can pinch from them, or be pinched by them, until then
  const asked = new Map();   // what we've asked the server for, so we don't ask 60 times a second

  const setLink = (l) => { if (l !== link) { link = l; onLink(l); } };
  const send = (m) => { if (sock && sock.readyState === 1) sock.send(JSON.stringify(m)); };
  const here = () => { const m = carriers[player]; return { x: +m.x.toFixed(2), z: +m.z.toFixed(2), h: +m.heading.toFixed(2) }; };
  function ask(what, m, every = 800) {
    const now = clock();
    if (now - (asked.get(what) ?? -1e9) < every) return;
    asked.set(what, now);
    send({ ...m, ...here() });
  }

  // ---------- the line to the server ----------
  function open() {
    if (stopped) return;
    clearTimeout(retry);
    const s = sock = connect();
    s.onopen = () => { if (s === sock) send({ t: 'hi', v: PROTO, key }); };
    heardAt = clock();
    s.onmessage = (e) => { if (s === sock) { heardAt = clock(); hear(JSON.parse(e.data)); } };
    s.onclose = s.onerror = (e) => {
      if (s !== sock) return;
      if (e?.code === 4003) { sock = null; stopped = true; setLink('refused'); return; }
      drop();
    };
  }
  // The line has gone: try again soon, waiting a little longer each time.
  function drop() {
    const s = sock; sock = null;
    try { s?.close(); } catch { /* never opened */ }
    if (stopped) return;
    setLink('lost');
    retry = setTimeout(open, Math.min(8000, 500 * 2 ** tries++));
  }
  function stop() { stopped = true; clearTimeout(retry); const s = sock; sock = null; s?.close(); }

  function setStatuses(list) {
    list.forEach((s, i) => {
      const c = carriers[i], was = c.status;
      c.status = s;
      if (i === player && joined) return;
      if (s === 'out') { c.x = homes[i].x; c.z = homes[i].z; c.heading = Math.PI; c.moving = 0; c.trail.length = 0; }
      if (was === s || !joined) return;
      if (s === 'in' && was === 'out') { c.x = door.x; c.z = door.z; c.trail.length = 0; events.push({ type: 'joined', who: i }); }
      if (s === 'out') events.push({ type: 'left', who: i });
      if (s === 'lost' && was === 'in') events.push({ type: 'dropped', who: i });
      if (s === 'in' && was === 'lost') events.push({ type: 'back', who: i });
    });
  }
  const setStats = (s) => { stats.total = s.total; stats.by = { ...stats.by, ...s.by }; stats.kinds = { ...stats.kinds, ...s.kinds }; };
  const byId = (id) => cats.find((c) => c.id === id);
  const unlead = (cat) => { for (const c of carriers) { const n = c.carried.indexOf(cat); if (n >= 0) c.carried.splice(n, 1); } };
  const lead = (cat, who) => { unlead(cat); cat.state = 'carried'; cat.by = who; carriers[who].carried.push(cat); };
  const addCat = (c) => { const cat = { ...c, state: 'free' }; cats.push(cat); return cat; };

  const dogTime = () => (clock() + (ahead ?? 0)) / 1000;
  const makeSafe = (...who) => { for (const i of who) safeTill[i] = clock() + R.safe * 1000; };
  const nearHq = (c) => dist(c, door) < R.safeHq;

  function hear(m) {
    if (m.now) ahead = m.now - clock();
    if (m.t === 'b') return;
    if (m.t === 'old') { stopped = true; setLink('old'); return; }
    if (m.t === 'hi') {
      tries = 0;
      setStats(m.stats); setStatuses(m.who);
      setLink('open');
      onHello();
      if (wanted) send({ t: 'join', who: player });       // the line dropped mid-game: straight back in
      return;
    }
    if (m.t === 'taken') { if (joined) { joined = wanted = false; onKicked(player); } else { wanted = false; onTaken(m.who); } return; }
    if (m.t === 'kicked') { joined = wanted = false; onKicked(player); return; }
    if (m.t === 'in') {
      const again = joined;
      joined = wanted = true;
      setStats(m.stats); setStatuses(m.people.map((p) => p.s));
      m.people.forEach((p, i) => {
        const c = carriers[i];
        c.carried = [];
        if (i !== player && p.s !== 'out') { c.trail.length = 0; c.x = p.x; c.z = p.z; c.heading = p.h; }
      });
      cats.length = 0;
      for (const c of m.cats) { const cat = addCat(c); if (c.by >= 0) { lead(cat, c.by); cat.x = carriers[c.by].x; cat.z = carriers[c.by].z; } }
      asked.clear(); sentAt = -1e9; sent = { x: NaN, z: NaN };
      if (!again) { if (m.at) { carriers[player].x = m.at.x; carriers[player].z = m.at.z; } onJoin(m.at); }
      return;
    }
    if (m.t === 'who') { setStatuses(m.who); return; }
    if (m.t === 'home') {
      const gone = m.ids.map(byId).filter(Boolean);
      for (const cat of gone) { unlead(cat); cat.state = 'home'; cats.splice(cats.indexOf(cat), 1); }
      setStats(m);
      if (!joined) return;          // on the title screen: just the totals
      events.push({ type: 'deliver', cats: gone, who: m.who, newKinds: m.fresh });
      if (m.fresh.length && albumDone()) events.push({ type: 'album' });
      return;
    }
    if (!joined) return;
    if (m.t === 'p') { if (m.i !== player) step(carriers[m.i], m); return; }
    if (m.t === 'cat') { events.push({ type: 'spawn', cat: addCat(m.cat) }); return; }
    if (m.t === 'dog') {
      const gone = [];
      for (const { id, x, z } of m.cats) { const cat = byId(id); if (cat) { unlead(cat); cat.state = 'free'; cat.by = cat.finder = -1; cat.x = x; cat.z = z; gone.push(cat); } }
      if (m.who === player) calmTill = clock() + R.calm * 1000;
      events.push({ type: 'scatter', who: m.who, dog: m.dog, cats: gone });
      return;
    }
    if (m.t === 'give') {
      makeSafe(m.from, m.to);
      for (const id of m.ids) { const cat = byId(id); if (cat) lead(cat, m.to); }
      events.push({ type: 'handoff', from: m.from, to: m.to, n: m.ids.length });
      return;
    }
    const cat = byId(m.id);
    if (!cat) return;
    if (m.t === 'pick') { lead(cat, m.who); if (cat.finder < 0) cat.finder = m.who; events.push({ type: 'pickup', cat, who: m.who }); }
    if (m.t === 'steal') { lead(cat, m.to); cat.finder = m.to; makeSafe(m.from, m.to); events.push({ type: 'steal', from: m.from, to: m.to, cat }); }
    if (m.t === 'down') { unlead(cat); cat.state = 'free'; cat.by = cat.finder = -1; cat.x = m.x; cat.z = m.z; }
  }
  const albumDone = () => KINDS.every((k) => stats.kinds[k.id]);

  // ---------- where the others are ----------
  function step(c, m) {
    const now = clock(), last = c.trail[c.trail.length - 1];
    if (last ? Math.hypot(m.x - last.x, m.z - last.z) > 30 : dist(c, m) > 30) { c.trail.length = 0; c.x = m.x; c.z = m.z; }
    // after standing still, start the walk now rather than from when they stopped
    else if (!last || now - last.at > SEND_MS * 2) c.trail.push({ at: now - SEND_MS, x: last ? last.x : c.x, z: last ? last.z : c.z, h: last ? last.h : c.heading });
    c.trail.push({ at: now, x: m.x, z: m.z, h: m.h });
  }
  function follow(c) {
    const now = clock(), at = now - LATE, dt = Math.min(1, (now - (c.seenAt ?? now)) / 1000);   // real time: frames can be slower than the game's dt
    c.seenAt = now;
    const tr = c.trail, ox = c.x, oz = c.z;
    while (tr.length > 1 && tr[1].at <= at) tr.shift();
    if (!tr.length) { c.moving = 0; return; }
    const a = tr[0], b = tr[1];
    if (!b || at <= a.at) { if (at >= a.at) { c.x = a.x; c.z = a.z; c.heading = a.h; } }
    else { const k = (at - a.at) / (b.at - a.at); c.x = a.x + (b.x - a.x) * k; c.z = a.z + (b.z - a.z) * k; c.heading = b.h; }
    const v = dt > 0 ? Math.hypot(c.x - ox, c.z - oz) / dt : 0;
    c.moving += (Math.min(v, 14) - c.moving) * Math.min(1, dt * 12);
    if (c.moving < 0.05) c.moving = 0;
  }

  const isSafe = (i) => clock() < safeTill[i];

  // ---------- each frame ----------
  function update(dt, active = true) {
    if (!joined) return;
    const me = carriers[player], now = clock();
    for (const c of carriers) if (c !== me && c.status !== 'out') follow(c);
    if (link !== 'open' || hidden) return;
    if (active) {
      if (me.carried.length < R.playerCap) for (const cat of cats) if (cat.state === 'free' && dist(cat, me) < R.pickR) ask('cat' + cat.id, { t: 'pick', id: cat.id });
      if (me.carried.length && dist(me, door) < R.hqR) ask('home', { t: 'home' });
      else if (me.carried.length && now >= calmTill && ahead !== null) {
        const dog = dogNear(me.x, me.z, dogTime(), R.dogR);
        if (dog >= 0) ask('dog', { t: 'dog', dog });
      }
      // only if you walk into them: standing about, you never pinch by accident
      if (me.moving > 1 && me.carried.length < R.playerCap && !isSafe(player) && !nearHq(me)) {
        const c = carriers.find((o) => o !== me && o.status === 'in' && o.carried.length && !isSafe(o.i) && !nearHq(o) && dist(o, me) < R.stealR);
        if (c) ask('steal', { t: 'steal', from: c.i }, 500);
      }
    }
    if (now - sentAt >= SEND_MS) {
      const moved = !(Math.hypot(me.x - sent.x, me.z - sent.z) < 0.05);
      // one last message as they stop, so everyone sees them in the right spot
      if (moved || !still) { send({ t: 'p', ...here() }); sentAt = now; sent = { x: me.x, z: me.z }; still = !moved; }
    }
  }
  // Runs on a timer, not per frame, so it carries on behind a menu. The server
  // answers each beat, so a line that has died quietly (a train tunnel) is noticed.
  function beat() {
    if (hidden || !sock) return;
    const now = clock();
    if (now - heardAt > QUIET_MS) { drop(); return; }
    if (link !== 'open' || now - beatAt < BEAT_MS - 50) return;
    if (now - sentAt >= BEAT_MS - 50 || now - heardAt >= BEAT_MS - 50) { send(joined ? { t: 'b', ...here() } : { t: 'b' }); beatAt = now; }
  }

  return {
    town: true, R, cats, carriers, events, stats, update, albumDone, open, stop, beat,
    // Before joining: which character is picked on the title screen.
    setPlayer(i) { if (!joined) player = i; },
    join(force = false) { wanted = true; send({ t: 'join', who: player, force }); },
    // Don't wait for the next try.
    retry() { if (!stopped && link !== 'open') { tries = 0; drop(); clearTimeout(retry); open(); } },
    leave() { send({ t: 'leave' }); joined = wanted = false; },
    // The tab went into the background, or came back.
    hide(h) {
      if (hidden === h) return;
      hidden = h;
      if (!h) heardAt = clock() - QUIET_MS + 4000;      // back again: find out quickly if the line died meanwhile
      if (!joined) return;
      if (h) send({ t: 'away' });
      else if (sock && sock.readyState === 1) send({ t: 'join', who: player });
      else if (!sock) { tries = 0; open(); }
    },
    // Someone near enough, with room, to take your cats.
    nearest() {
      const me = carriers[player];
      if (!joined || !me.carried.length) return null;
      let best = null;
      for (const c of carriers) if (c !== me && c.status === 'in' && c.carried.length < R.playerCap && dist(c, me) < R.handR * 1.4 && (!best || dist(c, me) < dist(best, me))) best = c;
      return best;
    },
    give(to) { ask('give', { t: 'give', to }, 500); },
    get dogTime() { return dogTime(); }, get calm() { return clock() < calmTill; }, isSafe,
    get link() { return link; }, get joined() { return joined; },
    get player() { return player; }, get me() { return carriers[player]; },
  };
}
