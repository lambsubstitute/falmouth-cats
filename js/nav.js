// Walking routes for the family: the road network plus footpaths, as a graph.
// An "anchor" is a point on an edge, where something off the road (a cat, the
// HQ door) joins the network by a short straight walk. No three.js.
import { project, dist } from './geom.js';

export function makeNav(MAP, paths = []) {
  const nodes = MAP.nodes.map((p) => [p[0], p[1]]);
  let edges = [];
  for (const r of MAP.roads) for (let i = 1; i < r.n.length; i++) if (r.n[i] !== r.n[i - 1]) edges.push([r.n[i - 1], r.n[i]]);

  // Join a point to the network: snap to a node within 1.5 m, or split the nearest edge.
  function join(p, maxD = 14) {
    let best = null;
    edges.forEach((e, n) => {
      const q = project(p, nodes[e[0]], nodes[e[1]]);
      if (q.d <= maxD && (!best || q.d < best.q.d)) best = { n, q };
    });
    if (!best) return -1;
    const [a, b] = edges[best.n];
    if (dist(nodes[a], [best.q.x, best.q.z]) < 1.5) return a;
    if (dist(nodes[b], [best.q.x, best.q.z]) < 1.5) return b;
    const m = nodes.push([best.q.x, best.q.z]) - 1;
    edges.splice(best.n, 1, [a, m], [m, b]);
    return m;
  }
  const unjoined = [];
  for (const path of paths) {
    const ids = path.pts.map((p, i) => {
      if (i === 0 || i === path.pts.length - 1) {
        const j = join(p);
        if (j >= 0) {
          // keep the path's own end point if it is off the road, joined by a short link
          if (dist(nodes[j], p) > 1.5) { const m = nodes.push([p[0], p[1]]) - 1; edges.push([j, m]); return m; }
          return j;
        }
        unjoined.push(path.name);
      }
      return nodes.push([p[0], p[1]]) - 1;
    });
    for (let i = 1; i < ids.length; i++) edges.push([ids[i - 1], ids[i]]);
  }

  // adjacency
  const adj = nodes.map(() => []);
  edges = edges.map(([a, b]) => [a, b, dist(nodes[a], nodes[b])]);
  for (const [a, b, L] of edges) { adj[a].push([b, L]); adj[b].push([a, L]); }

  // Dijkstra from several starts (each with a starting cost) to several goals.
  function shortest(starts, goals) {
    const D = new Float64Array(nodes.length).fill(Infinity), prev = new Int32Array(nodes.length).fill(-1);
    const heap = [];
    const push = (n, d) => { heap.push([d, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
      return top;
    };
    for (const [n, d] of starts) if (d < D[n]) { D[n] = d; push(n, d); }
    const goalCost = new Map(goals);
    let best = Infinity, bestNode = -1;
    while (heap.length) {
      const [d, n] = pop();
      if (d > D[n]) continue;
      if (d >= best) break;
      if (goalCost.has(n) && d + goalCost.get(n) < best) { best = d + goalCost.get(n); bestNode = n; }
      for (const [m, L] of adj[n]) if (d + L < D[m]) { D[m] = d + L; prev[m] = n; push(m, d + L); }
    }
    if (bestNode < 0) return null;
    const chain = [];
    for (let n = bestNode; n >= 0; n = prev[n]) chain.unshift(n);
    return { cost: best, chain };
  }

  // The nearest point on the network you can walk to in a straight line.
  function anchor(x, z, clear) {
    const cands = [];
    edges.forEach(([a, b], e) => {
      const q = project([x, z], nodes[a], nodes[b]);
      if (q.d < 60) cands.push({ e, t: q.t, x: q.x, z: q.z, d: q.d });
    });
    cands.sort((p, q) => p.d - q.d);
    for (const c of cands.slice(0, 12)) if (!clear || clear(x, z, c.x, c.z)) return c;
    return null;
  }

  // Points from anchor A to anchor B along the network.
  function route(A, B) {
    if (A.e === B.e) return [[A.x, A.z], [B.x, B.z]];
    const [a1, b1, L1] = edges[A.e], [a2, b2, L2] = edges[B.e];
    const r = shortest([[a1, A.t * L1], [b1, (1 - A.t) * L1]], [[a2, B.t * L2], [b2, (1 - B.t) * L2]]);
    if (!r) return null;
    return [[A.x, A.z], ...r.chain.map((n) => nodes[n]), [B.x, B.z]];
  }

  // A random point on the network, picked by length, for spawning.
  const total = edges.reduce((s, e) => s + e[2], 0);
  function randomPoint(rand) {
    let s = rand() * total;
    for (let e = 0; e < edges.length; e++) {
      if (s <= edges[e][2]) {
        const [a, b, L] = edges[e], t = L ? s / L : 0;
        return { e, t, x: nodes[a][0] + (nodes[b][0] - nodes[a][0]) * t, z: nodes[a][1] + (nodes[b][1] - nodes[a][1]) * t, dx: (nodes[b][0] - nodes[a][0]) / (L || 1), dz: (nodes[b][1] - nodes[a][1]) / (L || 1) };
      }
      s -= edges[e][2];
    }
    return null;
  }

  // Which nodes can reach which: every part should be one piece.
  function pieces() {
    const seen = new Int32Array(nodes.length).fill(-1);
    let count = 0;
    for (let s = 0; s < nodes.length; s++) {
      if (seen[s] >= 0 || !adj[s].length) continue;
      const stack = [s]; seen[s] = count;
      while (stack.length) { const n = stack.pop(); for (const [m] of adj[n]) if (seen[m] < 0) { seen[m] = count; stack.push(m); } }
      count++;
    }
    return { count, seen };
  }

  return { nodes, edges, adj, anchor, route, randomPoint, pieces, unjoined, total };
}
