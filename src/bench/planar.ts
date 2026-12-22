// Can a circuit be drawn without crossing wires?
import type { Circuit } from './config.ts';
type Graph = number[][];
// Biconnected components as edge lists (Hopcroft and Tarjan).
function blocks(adj: Graph) {
  const out: [number, number][][] = [],
    depth = adj.map(() => -1),
    low = adj.map(() => 0),
    stack: [number, number][] = [];
  const visit = (v: number, parent: number, d: number) => {
    depth[v] = low[v] = d;
    for (const w of adj[v]) {
      if (depth[w] < 0) {
        stack.push([v, w]);
        visit(w, v, d + 1);
        low[v] = Math.min(low[v], low[w]);
        if (low[w] >= d) {
          const block: [number, number][] = [];
          for (;;) {
            const e = stack.pop()!;
            block.push(e);
            if (e[0] === v && e[1] === w) break;
          }
          out.push(block);
        }
      } else if (w !== parent && depth[w] < d) {
        stack.push([v, w]);
        low[v] = Math.min(low[v], depth[w]);
      }
    }
  };
  adj.forEach((_, v) => depth[v] < 0 && visit(v, -1, 0));
  return out;
}
// Demoucron, Malgrange and Pertuiset: grow a plane drawing face by face. Each
// piece still missing must fit in a face that holds all its attachments.
// Returns the faces, or nothing if there is no plane drawing.
function facesOf(edges: [number, number][], hubs?: Set<number>) {
  const adj = new Map<number, number[]>();
  for (const [a, b] of edges) {
    adj.set(a, [...(adj.get(a) || []), b]);
    adj.set(b, [...(adj.get(b) || []), a]);
  }
  if (edges.length > 3 * adj.size - 6 && adj.size > 2) return;
  const key = (a: number, b: number) => Math.min(a, b) + ':' + Math.max(a, b),
    placed = new Set<string>(),
    inside = new Set<number>();
  const path = (
    from: number,
    goal: (v: number) => boolean,
    ok: (a: number, b: number) => boolean
  ) => {
    const prev = new Map([[from, -1]]),
      queue = [from];
    for (const v of queue)
      for (const w of adj.get(v)!) {
        if (prev.has(w) || !ok(v, w)) continue;
        prev.set(w, v);
        if (goal(w)) {
          const out = [w];
          for (let u = v; u !== -1; u = prev.get(u)!) out.push(u);
          return out.reverse();
        }
        queue.push(w);
      }
    return [];
  };
  const add = (p: number[]) => {
    p.forEach((v, i) => {
      inside.add(v);
      if (i) placed.add(key(p[i - 1], v));
    });
  };
  const [a, b] = edges[0],
    ring = path(
      a,
      (v) => v === b,
      (u, w) => key(u, w) !== key(a, b)
    );
  // A lone wire has nothing around it.
  if (!ring.length) return [[a, b]];
  add([...ring, a]);
  const faces = [ring, ring.slice()];
  while (placed.size < edges.length) {
    // Pieces: a missing edge between placed vertices, or a connected group of
    // unplaced vertices with everything it attaches to.
    const pieces: { from: number; via: Set<number>; ends: Set<number> }[] = [],
      seen = new Set<number>();
    for (const [u, w] of edges)
      if (inside.has(u) && inside.has(w) && !placed.has(key(u, w)))
        pieces.push({ from: u, via: new Set(), ends: new Set([u, w]) });
    for (const v of adj.keys()) {
      if (inside.has(v) || seen.has(v)) continue;
      const via = new Set([v]),
        ends = new Set<number>();
      seen.add(v);
      for (const u of via)
        for (const w of adj.get(u)!)
          if (inside.has(w)) ends.add(w);
          else {
            via.add(w);
            seen.add(w);
          }
      pieces.push({ from: [...ends][0], via, ends });
    }
    let pick = pieces[0],
      home = -1,
      fewest = Infinity;
    for (const q of pieces) {
      const fits = faces.flatMap((f, i) =>
        [...q.ends].every((v) => f.includes(v)) ? [i] : []
      );
      if (!fits.length) return;
      if (fits.length < fewest) {
        fewest = fits.length;
        pick = q;
        // Keep out of the wheels that stand for symbols.
        home = fits.find((i) => !faces[i].some((v) => hubs?.has(v))) ?? fits[0];
      }
    }
    const { from, via, ends } = pick,
      p = path(
        from,
        (v) => v !== from && ends.has(v),
        (u, w) =>
          via.size
            ? via.has(w) || (via.has(u) && ends.has(w))
            : ends.has(w) && !placed.has(key(u, w))
      );
    add(p);
    // The path splits its face in two.
    const f = faces[home],
      i = f.indexOf(p[0]),
      turned = [...f.slice(i), ...f.slice(0, i)],
      j = turned.indexOf(p.at(-1)!),
      mid = p.slice(1, -1);
    faces[home] = [...turned.slice(0, j + 1), ...mid.slice().reverse()];
    faces.push([turned[0], ...mid, ...turned.slice(j)]);
  }
  return faces;
}
// Nets and parts become vertices. A part's terminals keep their order around
// its body, or the reverse when it is mirrored: a wheel holds that order for
// four or more terminals, and any three are in order either way.
function graph(
  c: Circuit,
  nets: { pins: string[] }[],
  around: (k: string) => number[]
) {
  const adj: Graph = nets.map(() => []),
    join = (a: number, b: number) => {
      if (a === b || adj[a].includes(b)) return;
      adj[a].push(b);
      adj[b].push(a);
    },
    vertex = () => adj.push([]) - 1;
  const netOf = new Map<string, number>(),
    wheels = new Set<number>();
  nets.forEach((net, i) => net.pins.forEach((t) => netOf.set(t, i)));
  const hubs = c.parts.map((p) => {
    const order = around(p.k).filter((j) => netOf.has(p.id + '.' + j)),
      hub = vertex();
    if (order.length < 4) {
      for (const j of order) join(hub, netOf.get(p.id + '.' + j)!);
      return hub;
    }
    wheels.add(hub);
    const rim = order.map((j) => {
      const v = vertex();
      join(v, hub);
      join(v, netOf.get(p.id + '.' + j)!);
      return v;
    });
    rim.forEach((v, i) => join(v, rim[(i + 1) % rim.length]));
    return hub;
  });
  return { adj, join, hubs, wheels, netOf };
}
type Around = (k: string) => number[];
export function planar(c: Circuit, nets: { pins: string[] }[], around: Around) {
  return blocks(graph(c, nets, around).adj).every((b) => facesOf(b));
}
// A plane drawing with straight lines: a point for every part and every net, in
// a circle of radius 1. Nothing if the circuit has none.
export function embed(c: Circuit, nets: { pins: string[] }[], around: Around) {
  const { adj, join, hubs, wheels } = graph(c, nets, around);
  if (adj.length < 3) return;
  // Tie loose pieces together, then add lines around every vertex that alone
  // holds two pieces together. Neither can cause a crossing.
  const seen = new Set<number>();
  let last = -1;
  adj.forEach((_, v) => {
    if (seen.has(v)) return;
    const piece = new Set([v]);
    for (const u of piece) for (const w of adj[u]) piece.add(w);
    for (const u of piece) seen.add(u);
    if (last >= 0) join(last, v);
    last = v;
  });
  let edges: [number, number][] = [];
  for (;;) {
    const list = blocks(adj);
    edges = list[0];
    if (list.length === 1) break;
    const home = new Map<number, number>();
    let tied = false;
    const beside = (v: number, b: number) => {
      const ends = list[b].flatMap(([x, y]) =>
        x === v ? [y] : y === v ? [x] : []
      );
      return ends.find((u) => !wheels.has(u)) ?? ends[0];
    };
    list.forEach((block, b) => {
      for (const v of new Set(block.flat())) {
        const other = home.get(v);
        if (other === undefined) home.set(v, b);
        else if (!tied) {
          join(beside(v, other), beside(v, b));
          tied = true;
        }
      }
    });
  }
  const faces = facesOf(edges, wheels);
  if (!faces) return;
  // The longest face goes around the outside.
  const rank = (f: number[]) =>
      f.length - (f.some((v) => wheels.has(v)) ? 1e3 : 0),
    outer = faces.reduce((a, b) => (rank(b) > rank(a) ? b : a)),
    N = adj.length + faces.length,
    x = new Float64Array(N),
    z = new Float64Array(N),
    held = new Set(outer);
  outer.forEach((v, i) => {
    x[v] = Math.cos((2 * Math.PI * i) / outer.length);
    z[v] = Math.sin((2 * Math.PI * i) / outer.length);
  });
  const near: number[][] = Array.from({ length: N }, () => []);
  for (const [a, b] of edges) {
    near[a].push(b);
    near[b].push(a);
  }
  // A point in the middle of every other face keeps the face open.
  faces.forEach((f, i) => {
    if (f === outer || f.length < 4) return;
    for (const v of f) {
      near[adj.length + i].push(v);
      near[v].push(adj.length + i);
    }
  });
  // Every point sits at the weighted middle of its neighbors, which never
  // crosses lines whatever the weights. Long lines pull harder each round, so
  // the points spread evenly.
  const pull = near.map((a) => a.map(() => 1));
  for (let round = 0; round < 24; round++) {
    for (let sweep = 0; sweep < 24; sweep++)
      for (let v = 0; v < N; v++) {
        if (held.has(v) || !near[v].length) continue;
        let sx = 0,
          sz = 0,
          s = 0;
        near[v].forEach((u, i) => {
          sx += x[u] * pull[v][i];
          sz += z[u] * pull[v][i];
          s += pull[v][i];
        });
        x[v] = sx / s;
        z[v] = sz / s;
      }
    near.forEach((a, v) =>
      a.forEach((u, i) => {
        pull[v][i] *= Math.sqrt(Math.hypot(x[u] - x[v], z[u] - z[v]) + 1e-3);
      })
    );
  }
  return {
    parts: hubs.map((v) => [x[v], z[v]]),
    nets: nets.map((_, v) => [x[v], z[v]])
  };
}
