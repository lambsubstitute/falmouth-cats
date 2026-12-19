// Pretend players for a running town server, using the real phone code. They
// walk to cats, bring them home and print what they see.
//   node tools/fake_players.mjs [ws://localhost:8787] [code] [seconds] [who,who]
import { makeNetGame } from '../js/netgame.js';
import { setupWorld } from '../js/setup.js';
import { HQ } from '../js/sights.js';
import { FAMILY } from '../js/family.js';
import { along, pathLength } from '../js/geom.js';

const [url = 'ws://localhost:8787', code = 'test-cats', secs = '30', who = '0,1,2,3,4'] = process.argv.slice(2);
const { nav, terrain } = setupWorld(), clear = (...a) => terrain.clearLine(...a);
const homes = FAMILY.map((_, i) => ({ x: HQ.door[0] - 1 - (i - 2) * 1.5, z: HQ.door[1] - 2.6 }));
const door = nav.anchor(...HQ.door, clear), bots = [];
let msgs = 0;

for (const i of who.split(',').map(Number)) {
  const b = { i, path: null, s: 0 };
  b.g = makeNetGame({
    connect: () => { const ws = new WebSocket(url, ['falmouth', code]), send = ws.send.bind(ws); ws.send = (t) => { msgs++; send(t); }; return ws; },
    key: 'bot' + i, hq: HQ, homes,
    onHello: () => { b.g.setPlayer(i); b.g.join(); },
    onJoin: () => console.log(FAMILY[i].name, 'is in'), onTaken: () => console.log(FAMILY[i].name, 'is taken'), onKicked: () => console.log(FAMILY[i].name, 'was replaced'),
    onLink: (l) => console.log(FAMILY[i].name, 'line', l),
  });
  b.g.open(); bots.push(b);
}
function go(b) {
  const me = b.g.me, from = nav.anchor(me.x, me.z, clear) || nav.anchor(me.x, me.z, null);
  let to = door, end = HQ.door;
  if (me.carried.length < 3) {
    const cat = b.g.cats.filter((c) => c.state === 'free').sort((p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z))[b.i % 3];
    const a = cat && nav.anchor(cat.x, cat.z, clear);
    if (a) { to = a; end = [cat.x, cat.z]; }
  }
  const r = from && nav.route(from, to);
  if (r) { b.path = [[me.x, me.z], ...r, end]; b.len = pathLength(b.path); b.s = 0; }
}
const DT = 1 / 30;
const loop = setInterval(() => {
  for (const b of bots) {
    if (b.g.joined) {
      if (!b.path) go(b);
      if (b.path) {
        b.s += 9 * DT;
        const p = along(b.path, Math.min(b.s, b.len));
        b.g.me.x = p.x; b.g.me.z = p.z; b.g.me.heading = Math.atan2(p.dx, p.dz);
        if (b.s > b.len + 4) b.path = null;
      }
    }
    b.g.update(DT); b.g.beat(); b.g.events.length = 0;
  }
}, DT * 1000);
setTimeout(() => {
  clearInterval(loop);
  for (const b of bots) console.log(FAMILY[b.i].name.padEnd(7), 'sees', JSON.stringify(b.g.stats.by), 'total', b.g.stats.total, 'cats', b.g.cats.length);
  console.log(`${msgs} messages sent in ${secs} s`);
  for (const b of bots) b.g.leave();
  setTimeout(() => process.exit(), 300);
}, secs * 1000);
