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
function planarBlock(edges: [number, number][]) {
  const adj = new Map<number, number[]>();
  for (const [a, b] of edges) {
    adj.set(a, [...(adj.get(a) || []), b]);
    adj.set(b, [...(adj.get(b) || []), a]);
  }
  if (edges.length > 3 * adj.size - 6 && adj.size > 2) return false;
  if (edges.length < 9) return true;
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
      if (!fits.length) return false;
      if (fits.length < fewest) {
        fewest = fits.length;
        pick = q;
        home = fits[0];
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
  return true;
}
// Nets and parts become vertices. A part's terminals keep their order around
// its body, or the reverse when it is mirrored: a wheel holds that order for
// four or more terminals, and any three are in order either way.
export function planar(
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
  const netOf = new Map<string, number>();
  nets.forEach((net, i) => net.pins.forEach((t) => netOf.set(t, i)));
  for (const p of c.parts) {
    const order = around(p.k).filter((j) => netOf.has(p.id + '.' + j)),
      hub = vertex();
    if (order.length < 4) {
      for (const j of order) join(hub, netOf.get(p.id + '.' + j)!);
      continue;
    }
    const rim = order.map((j) => {
      const v = vertex();
      join(v, hub);
      join(v, netOf.get(p.id + '.' + j)!);
      return v;
    });
    rim.forEach((v, i) => join(v, rim[(i + 1) % rim.length]));
  }
  return blocks(adj).every(planarBlock);
}
