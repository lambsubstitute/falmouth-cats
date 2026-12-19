// The town server: one Cloudflare Durable Object holds the whole of Falmouth.
// See server/README.md for running and deploying it.
import { DurableObject } from 'cloudflare:workers';
import { makeRoom } from './room.js';
import { makeHub } from './hub.js';
import { SPOTS } from './spots.js';

export default {
  async fetch(req, env) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('The Falmouth Cat Rescue town server.\n');
    // The family code comes as the second WebSocket sub-protocol, which keeps it out of URLs and logs.
    const [proto, code] = (req.headers.get('Sec-WebSocket-Protocol') || '').split(',').map((s) => s.trim());
    if (proto !== 'falmouth' || !env.FAMILY_CODE || code !== env.FAMILY_CODE) {
      const [client, server] = Object.values(new WebSocketPair());
      server.accept();
      server.close(4003, 'wrong code');
      return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'falmouth' } });
    }
    return env.TOWN.get(env.TOWN.idFromName(env.TOWN_NAME)).fetch(req);
  },
};

export class Town extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.conns = new Map();        // WebSocket -> conn
    ctx.blockConcurrencyWhile(async () => {
      const now = Date.now();
      this.room = makeRoom({ spots: SPOTS, saved: await ctx.storage.get('town'), now });
      for (const ws of ctx.getWebSockets()) this.conn(ws);
      this.hub = makeHub(this.room, () => this.conns.values());
      this.room.woke(new Set([...this.conns.values()].map((c) => c.data.who).filter((w) => w >= 0)), now);
      this.hub.flush();
      this.save();
      this.moveOn();
    });
  }
  // After the totals are reset (a new TOWN_NAME) phones can still hold a line to this old
  // town. Cut it: they reconnect by themselves, and land in the new one with everyone else.
  moveOn() {
    if (this.ctx.id.equals(this.env.TOWN.idFromName(this.env.TOWN_NAME))) return;
    for (const ws of this.ctx.getWebSockets()) try { ws.close(4004, 'moved'); } catch { /* already closed */ }
  }
  // Who a socket belongs to is stored on the socket, so it survives the server sleeping.
  conn(ws) {
    let c = this.conns.get(ws);
    if (!c) {
      c = { data: ws.deserializeAttachment() || { who: -1 }, send: (t) => ws.send(t), keep: () => { try { ws.serializeAttachment(c.data); } catch { /* closed */ } } };
      this.conns.set(ws, c);
    }
    return c;
  }
  save() { const s = this.room.toSave(); if (s) this.ctx.storage.put('town', s); }

  fetch() {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    this.conn(server);
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'falmouth' } });
  }
  webSocketMessage(ws, text) { this.hub.message(this.conn(ws), text); this.save(); }
  webSocketClose(ws) { this.gone(ws); try { ws.close(); } catch { /* already closed */ } }
  webSocketError(ws) { this.gone(ws); }
  gone(ws) { const c = this.conn(ws); this.conns.delete(ws); this.hub.close(c); this.save(); }
}
