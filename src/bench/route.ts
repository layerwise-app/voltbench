// Plan-view routing for leads on the mat. Each lead leaves its terminal
// outward, then follows the cheapest grid path that keeps clear of every
// part footprint. Paths are string-pulled so the curve arcs around corners.
import {
  catalog,
  footprint,
  pins,
  ports,
  type Circuit,
  type Item
} from './config.ts';
export type P = [number, number];
const cell = 0.25;
type Box = {
  x: number;
  z: number;
  hx: number;
  hz: number;
  c: number;
  s: number;
};
function box(p: Item, pad: number): Box {
  const [hx, hz] = footprint(p.k),
    a = (p.r * Math.PI) / 180;
  return {
    x: p.x,
    z: p.z,
    hx: hx + pad,
    hz: hz + pad,
    c: Math.cos(a),
    s: Math.sin(a)
  };
}
// Local frame matches Vector3.applyAxisAngle about +y.
const inside = (b: Box, x: number, z: number) => {
  const dx = x - b.x,
    dz = z - b.z,
    u = dx * b.c - dz * b.s,
    v = dx * b.s + dz * b.c;
  return Math.abs(u) < b.hx && Math.abs(v) < b.hz;
};
export function world(p: Item, a: number[]): P {
  const r = (p.r * Math.PI) / 180,
    c = Math.cos(r),
    s = Math.sin(r);
  return [p.x + a[0] * c + a[2] * s, p.z - a[0] * s + a[2] * c];
}
// Terminal position and outward direction in world space.
export function terminal(p: Item, j: number) {
  const a = pins(p.k)[j],
    [hx, hz] = footprint(p.k);
  let u = a[0] / hx,
    v = a[2] / hz;
  const d =
    Math.abs(u) >= Math.abs(v)
      ? [Math.sign(u) || 1, 0]
      : [0, Math.sign(v) || 1];
  const at = world(p, a),
    tip = world(p, [a[0] + d[0], 0, a[2] + d[1]]);
  return {
    at,
    dir: [tip[0] - at[0], tip[1] - at[1]] as P,
    edge: d[0] ? hx - Math.abs(a[0]) : hz - Math.abs(a[2])
  };
}
export type Routed = {
  // Waypoints between the two exits, empty when the straight run is clear.
  via: P[];
  a: P;
  b: P;
  // Ribbon conductors: slot within the cable and cable size.
  slot?: number;
  size?: number;
};
export const ribbonPitch = 0.15;
export function route(c: Circuit): Routed[] {
  const parts = new Map(c.parts.map((p) => [p.id, p]));
  const exit = (id: string, extra = 0) => {
    const [pid, j] = id.split('.'),
      p = parts.get(pid)!,
      t = terminal(p, +j),
      d = 0.55 + Math.max(0, t.edge) + extra;
    return [t.at[0] + t.dir[0] * d, t.at[1] + t.dir[1] * d] as P;
  };
  const meters = new Set(
    c.parts.filter((p) => ['amp', 'volt', 'dmm'].includes(p.k)).map((p) => p.id)
  );
  const out: Routed[] = c.wires.map(() => ({ via: [], a: [0, 0], b: [0, 0] }));
  if (!c.parts.length) return out;
  // Grid over everything with a margin for detours.
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const p of c.parts) {
    const [hx, hz] = footprint(p.k),
      r = Math.hypot(hx, hz);
    x0 = Math.min(x0, p.x - r);
    x1 = Math.max(x1, p.x + r);
    z0 = Math.min(z0, p.z - r);
    z1 = Math.max(z1, p.z + r);
  }
  x0 -= 5;
  z0 -= 5;
  const W = Math.ceil((x1 + 5 - x0) / cell),
    H = Math.ceil((z1 + 5 - z0) / cell);
  if (W * H > 400000) return out;
  const grid = (pad: number) => {
    const blocked = new Uint8Array(W * H),
      boxes = c.parts.map((p) => box(p, pad));
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) {
        const x = x0 + (i + 0.5) * cell,
          z = z0 + (j + 0.5) * cell;
        if (boxes.some((b) => inside(b, x, z))) blocked[j * W + i] = 1;
      }
    return blocked;
  };
  const used = new Float32Array(W * H);
  const cellOf = ([x, z]: P) => [
    Math.max(0, Math.min(W - 1, Math.floor((x - x0) / cell))),
    Math.max(0, Math.min(H - 1, Math.floor((z - z0) / cell)))
  ];
  const clear = (blocked: Uint8Array, a: P, b: P, soft = false) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell / 2));
    for (let k = 1; k < n; k++) {
      const [i, j] = cellOf([
        a[0] + ((b[0] - a[0]) * k) / n,
        a[1] + ((b[1] - a[1]) * k) / n
      ]);
      if (blocked[j * W + i] || (soft && used[j * W + i] > 1.5)) return false;
    }
    return true;
  };
  const search = (blocked: Uint8Array, a: P, b: P): P[] | null => {
    const [si, sj] = cellOf(a),
      [gi, gj] = cellOf(b),
      start = sj * W + si,
      goal = gj * W + gi;
    const cost = new Float32Array(W * H).fill(Infinity),
      from = new Int32Array(W * H).fill(-1),
      open: number[] = [start],
      f = new Float32Array(W * H);
    cost[start] = 0;
    const h = (n: number) => {
      const dx = Math.abs((n % W) - gi),
        dz = Math.abs(Math.floor(n / W) - gj);
      return Math.max(dx, dz) + 0.414 * Math.min(dx, dz);
    };
    f[start] = h(start);
    let steps = 0;
    while (open.length && steps++ < 60000) {
      let best = 0;
      for (let k = 1; k < open.length; k++)
        if (f[open[k]] < f[open[best]]) best = k;
      const n = open[best];
      open[best] = open[open.length - 1];
      open.pop();
      if (n === goal) break;
      const ni = n % W,
        nj = Math.floor(n / W);
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const i = ni + dx,
            j = nj + dz;
          if (i < 0 || j < 0 || i >= W || j >= H) continue;
          const m = j * W + i;
          if (blocked[m] && m !== goal) continue;
          if (dx && dz && (blocked[nj * W + i] || blocked[j * W + ni]))
            continue;
          const g = cost[n] + (dx && dz ? 1.414 : 1) + used[m] * 1.6;
          if (g < cost[m]) {
            if (cost[m] === Infinity) open.push(m);
            cost[m] = g;
            f[m] = g + h(m);
            from[m] = n;
          }
        }
    }
    if (from[goal] < 0) return null;
    const path: P[] = [];
    for (let n = goal; n >= 0; n = from[n])
      path.push([
        x0 + ((n % W) + 0.5) * cell,
        z0 + (Math.floor(n / W) + 0.5) * cell
      ]);
    path.reverse();
    path[0] = a;
    path[path.length - 1] = b;
    // String pulling keeps only the corners that bend around parts.
    const keep: P[] = [];
    let i = 0;
    while (i < path.length - 1) {
      let j = path.length - 1;
      while (j > i + 1 && !clear(blocked, path[i], path[j], true)) j--;
      if (j < path.length - 1) keep.push(path[j]);
      i = j;
    }
    return keep;
  };
  const mark = (pts: P[], weight = 1) => {
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1],
        b = pts[k],
        n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell / 2));
      for (let s = 0; s <= n; s++) {
        const [i, j] = cellOf([
          a[0] + ((b[0] - a[0]) * s) / n,
          a[1] + ((b[1] - a[1]) * s) / n
        ]);
        for (let dj = -1; dj <= 1; dj++)
          for (let di = -1; di <= 1; di++) {
            const q = (j + dj) * W + i + di;
            if (q >= 0 && q < used.length)
              used[q] = Math.max(used[q], weight * (di || dj ? 1 : 2));
          }
      }
    }
  };
  const base = grid(0.3);
  const plan = (blocked: Uint8Array, a: P, b: P) => {
    if (clear(blocked, a, b) && clear(blocked, a, b, true)) return [];
    return search(blocked, a, b) ?? [];
  };
  // Ribbon cables share one routed centerline.
  const groups = new Map<number, number[]>();
  c.wires.forEach((w, i) => {
    if (w.g !== undefined) groups.set(w.g, [...(groups.get(w.g) || []), i]);
  });
  for (const list of groups.values()) {
    const ends = list.map((i) => [
      exit(c.wires[i].a, 0.25),
      exit(c.wires[i].b, 0.25)
    ]);
    const mid = (k: 0 | 1) =>
      [
        ends.reduce((s, e) => s + e[k][0], 0) / ends.length,
        ends.reduce((s, e) => s + e[k][1], 0) / ends.length
      ] as P;
    const a = mid(0),
      b = mid(1),
      half = (list.length * ribbonPitch) / 2,
      via = plan(half > 0.4 ? grid(0.3 + half * 0.6) : base, a, b);
    // Slots follow terminal order across the cable so fan-outs never cross.
    const d = [(via[0] ?? b)[0] - a[0], (via[0] ?? b)[1] - a[1]],
      side = (p: P) => (p[0] - a[0]) * -d[1] + (p[1] - a[1]) * d[0];
    const order = list
      .map((i, k) => [i, side(ends[k][0])] as const)
      .sort((u, v) => u[1] - v[1])
      .map((u) => u[0]);
    for (const i of list)
      out[i] = { via, a, b, slot: order.indexOf(i), size: list.length };
    mark([a, ...via, b], 2);
  }
  // Short leads first, so long ones detour around them.
  const order = c.wires
    .map((_, i) => i)
    .filter((i) => c.wires[i].g === undefined)
    .sort((i, j) => {
      const len = (k: number) => {
        const a = exit(c.wires[k].a),
          b = exit(c.wires[k].b);
        return Math.hypot(a[0] - b[0], a[1] - b[1]);
      };
      return len(i) - len(j);
    });
  for (const i of order) {
    const w = c.wires[i];
    if ([w.a, w.b].some((t) => meters.has(t.split('.')[0]))) continue;
    const a = exit(w.a),
      b = exit(w.b),
      via = plan(base, a, b);
    out[i] = { via, a, b };
    mark([a, ...via, b]);
  }
  return out;
}
// Matching terminal groups between two parts for a ribbon cable.
export function ribbons(c: Circuit, id: string) {
  const p = c.parts.find((q) => q.id === id);
  if (!p) return [];
  const list: { group: string; to: string; pairs: [string, string][] }[] = [];
  for (const [group, mine] of Object.entries(ports[p.k] || {}))
    for (const q of c.parts) {
      const theirs = ports[q.k]?.[group];
      if (q === p || !theirs) continue;
      // The side with outputs drives the cable.
      const out = mine[0] >= (catalogInputs(p.k) ?? 0);
      if (out === theirs[0] >= (catalogInputs(q.k) ?? 0)) continue;
      list.push({
        group,
        to: q.id,
        pairs: mine.map((j, k) =>
          out
            ? [p.id + '.' + j, q.id + '.' + theirs[k]]
            : [q.id + '.' + theirs[k], p.id + '.' + j]
        )
      });
    }
  return list;
}
const catalogInputs = (k: string) => catalog[k]?.inputs;
