// Turns messages from phones into moves in the room, and tells everyone what
// happened. A conn is { data, send(text), close(code, why) }; data must survive
// the server sleeping, so call keep() after changing it.
import { PROTO } from '../js/proto.js';

export function makeHub(room, conns, clock = Date.now) {
  const send = (c, m) => { try { c.send(JSON.stringify(m)); } catch { /* it has gone */ } };
  const set = (c, data) => { c.data = { ...c.data, ...data }; c.keep?.(); };
  const inTown = (c) => c.data.who >= 0;

  function flush() {
    const msgs = room.take();
    if (!msgs.length) return;
    // people still on the title screen only need to know who's in, and the totals
    for (const c of conns()) for (const m of msgs) if (inTown(c) || (c.data.hi && (m.t === 'who' || m.t === 'home'))) send(c, m);
  }

  function message(c, text) {
    if (typeof text !== 'string' || text.length > 400) return;
    let m; try { m = JSON.parse(text); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const now = clock();
    if (m.t === 'hi') {
      if (m.v !== PROTO) { send(c, { t: 'old' }); return; }
      room.tick(now);
      flush();
      set(c, { hi: true, who: -1, key: String(m.key || '').slice(0, 40) });
      send(c, { t: 'hi', now, stats: room.stats, who: room.statuses() });
      return;
    }
    if (!c.data.hi) return;
    const who = c.data.who;
    if (m.t === 'join') {
      const want = m.who;
      if (!Number.isInteger(want) || !room.people[want]) return;
      if (who >= 0 && who !== want) { room.leave(who, now); set(c, { who: -1 }); }
      const r = room.join(want, c.data.key, now, m.force === true);
      flush();
      if (!r.ok) { send(c, { t: 'taken', who: want }); return; }
      for (const o of conns()) if (o !== c && o.data.who === want) { set(o, { who: -1 }); send(o, { t: 'kicked' }); }
      set(c, { who: want });
      send(c, { t: 'in', now, who: want, at: r.at, ...room.snapshot() });
      return;
    }
    if (m.t === 'b') send(c, { t: 'b', now });        // now: so phones know where the dogs are
    if (who < 0) return;
    if (m.t === 'leave') { set(c, { who: -1 }); room.leave(who, now); flush(); return; }
    if (m.t === 'away') { room.lost(who, now); flush(); return; }
    // dropped off for a bit, but the line held: carry on
    if (room.people[who].status !== 'in') room.join(who, c.data.key, now);
    // everything else can carry where the player is
    const moved = room.move(who, m.x, m.z, m.h, now);
    if (m.t === 'pick') room.pick(who, m.id);
    else if (m.t === 'give') room.give(who, m.to, now);
    else if (m.t === 'steal') room.steal(who, m.from, now);
    else if (m.t === 'dog') room.scatter(who, m.dog, now);
    else if (m.t === 'home') room.home(who, now);
    if (moved && m.t === 'p') {
      const p = room.people[who], msg = { t: 'p', i: who, x: p.x, z: p.z, h: p.h };
      for (const o of conns()) if (o !== c && inTown(o)) send(o, msg);
    }
    room.tick(now);
    flush();
  }

  function close(c) {
    const who = c.data.who;
    set(c, { who: -1, hi: false });
    if (who >= 0) { room.lost(who, clock()); flush(); }
  }
  return { message, close, flush };
}
