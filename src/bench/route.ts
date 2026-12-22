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
  // A short lead between terminals that face each other runs straight.
  direct?: boolean;
  // A meter lead: its cable runs from the meter jack (a) to behind the
  // probe pen (b); the pen clips on at `at` and points along `dir`.
  pen?: { at: P; dir: P };
};
// Plan-view reach of a probe pen and its cable strain relief.
export const penReach = 2.15;
// How far a lead keeps from a bare pin of another net.
export const pinClear = 0.5;
const meterKinds = ['amp', 'volt', 'dmm'];
// A pen points out of the part it clips onto, leaning toward the viewer so
// it stands clear of the lead that leaves the same terminal.
export function penDir(p: Item, j: number): P {
  const d = terminal(p, j).dir,
    x = d[0],
    z = d[1] + 0.7,
    l = Math.hypot(x, z) || 1;
  return [x / l, z / l];
}
// What stands above the mat, measured from each model: local x and z ranges
// of everything higher than 1.2 units, and the top. At the default camera
// tilt a lead on the mat behind it would show through or behind the part.
const lean = 1 / Math.tan(0.89);
const led = [-0.61, 0.61, -0.61, 0.61, 2.14],
  bulb = [-1.38, 1.38, -1.38, 1.38, 4.75],
  bench = [-2.84, 2.84, -2.14, 2.14, 1.77],
  lever = [-0.01, 1.03, -0.5, 0.5, 1.6],
  can = [-0.74, 0.74, -0.5, 0.5, 1.96];
const tall: Record<string, number[]> = {
  aa: [-0.67, 0.67, -2.54, 2.61, 1.74],
  pack: [-1.46, 1.46, -2.54, 2.61, 1.74],
  nine: [-1.33, 1.33, -2.21, 2.21, 1.81],
  bulb,
  lamp: bulb,
  motor: [-1.51, 1.69, -1.68, 1.68, 3.01],
  cap: [-0.78, 0.79, -0.78, 0.78, 2.06],
  red: led,
  green: led,
  yellow: led,
  blue: led,
  white: led,
  npn: can,
  pnp: can,
  supply: bench,
  wave: bench,
  switch: lever,
  spdt: lever
};
// Plan-view region [x0, x1, z0, z1] a tall part covers on screen: its upper
// outline swept back over the mat by the height it stands above a lead.
export function shadow(p: Item): number[] | undefined {
  const t = tall[p.k];
  if (!t) return;
  const cs = [
    world(p, [t[0], 0, t[2]]),
    world(p, [t[1], 0, t[2]]),
    world(p, [t[0], 0, t[3]]),
    world(p, [t[1], 0, t[3]])
  ];
  const xs = cs.map((q) => q[0]),
    zs = cs.map((q) => q[1]);
  return [
    Math.min(...xs),
    Math.max(...xs),
    Math.min(...zs) - lean * (t[4] - 0.2),
    Math.max(...zs)
  ];
}
// Whether a point in the bench's space is inside a part's body.
export function inPart(p: Item, x: number, y: number, z: number) {
  const a = (p.r * Math.PI) / 180,
    dx = x - p.x,
    dz = z - p.z,
    u = dx * Math.cos(a) - dz * Math.sin(a),
    v = dx * Math.sin(a) + dz * Math.cos(a),
    [hx, hz] = footprint(p.k),
    t = tall[p.k];
  return (
    (y < 1.35 && Math.abs(u) < hx + 0.15 && Math.abs(v) < hz + 0.15) ||
    (!!t &&
      y < t[4] + 0.15 &&
      u > t[0] - 0.15 &&
      u < t[1] + 0.15 &&
      v > t[2] - 0.15 &&
      v < t[3] + 0.15)
  );
}
// Turn a pen by about 30° per extra pen, toward the viewer when it still
// points out of its part, otherwise the other way.
function fan(d: P, out: P, n: number): P {
  const turned = [-1, 1]
    .map((s): P => {
      const a = s * 0.5 * n;
      return [
        d[0] * Math.cos(a) - d[1] * Math.sin(a),
        d[0] * Math.sin(a) + d[1] * Math.cos(a)
      ];
    })
    .filter((r) => r[0] * out[0] + r[1] * out[1] > 0.4)
    .sort((u, v) => v[1] - u[1]);
  return turned[0] ?? d;
}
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
    c.parts.filter((p) => meterKinds.includes(p.k)).map((p) => p.id)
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
  // Bare pins that stick out of a part block leads from other nets, so no
  // lead runs over a pin it doesn't connect to and seems to join it.
  const nets = new Map<string, string>(),
    root = (t: string): string => {
      const u = nets.get(t);
      return u && u !== t ? root(u) : t;
    };
  for (const w of c.wires) {
    const a = root(w.a),
      b = root(w.b);
    if (a !== b) nets.set(a, b);
  }
  const bare = c.parts.flatMap((p) =>
    pins(p.k)
      .map((_, j) => ({ t: terminal(p, j), net: root(p.id + '.' + j) }))
      .filter((q) => q.t.edge <= 0)
  );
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
  const cellOf = ([x, z]: P) => [
    Math.max(0, Math.min(W - 1, Math.floor((x - x0) / cell))),
    Math.max(0, Math.min(H - 1, Math.floor((z - z0) / cell)))
  ];
  const used = new Float32Array(W * H),
    pin: (string | undefined)[] = Array.from({ length: W * H });
  for (const q of bare) {
    const [x, z] = q.t.at,
      [i0, j0] = cellOf([x - pinClear, z - pinClear]),
      [i1, j1] = cellOf([x + pinClear, z + pinClear]);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        if (
          Math.hypot(x0 + (i + 0.5) * cell - x, z0 + (j + 0.5) * cell - z) <
          pinClear
        )
          pin[j * W + i] = q.net;
  }
  // The net of the lead being routed; its own pins stay passable.
  let self = '';
  const stop = (blocked: Uint8Array, m: number) =>
    blocked[m] || (pin[m] !== undefined && pin[m] !== self);
  // Mat hidden behind tall parts costs extra, so leads go around in front.
  const shade = new Uint8Array(W * H),
    shades = c.parts.map(shadow).filter((r) => r) as number[][];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const x = x0 + (i + 0.5) * cell,
        z = z0 + (j + 0.5) * cell;
      if (
        shades.some(
          (r) =>
            x > r[0] - 0.2 && x < r[1] + 0.2 && z > r[2] - 0.2 && z < r[3] + 0.2
        )
      )
        shade[j * W + i] = 1;
    }
  const clear = (blocked: Uint8Array, a: P, b: P, soft = false) => {
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell / 2));
    for (let k = 1; k < n; k++) {
      const [i, j] = cellOf([
        a[0] + ((b[0] - a[0]) * k) / n,
        a[1] + ((b[1] - a[1]) * k) / n
      ]);
      if (
        stop(blocked, j * W + i) ||
        shade[j * W + i] ||
        (soft && used[j * W + i] > 1.5)
      )
        return false;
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
          if (stop(blocked, m) && m !== goal) continue;
          if (
            dx &&
            dz &&
            (stop(blocked, nj * W + i) || stop(blocked, j * W + ni))
          )
            continue;
          const g =
            cost[n] + (dx && dz ? 1.414 : 1) + used[m] * 4 + shade[m] * 8;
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
    // String pulling keeps only the corners that bend around parts. A
    // shortcut may run over other leads only where the grid path did too,
    // so a lead that must cross another crosses once instead of weaving.
    const over = (u: P, v: P) => {
      const n = Math.ceil(Math.hypot(v[0] - u[0], v[1] - u[1]) / (cell / 2));
      let k = 0;
      for (let s = 1; s < n; s++) {
        const [ci, cj] = cellOf([
          u[0] + ((v[0] - u[0]) * s) / n,
          u[1] + ((v[1] - u[1]) * s) / n
        ]);
        if (used[cj * W + ci] > 1.5) k++;
      }
      return k / 2;
    };
    const before = [0];
    for (let k = 1; k < path.length; k++)
      before.push(before[k - 1] + over(path[k - 1], path[k]) + 0.01);
    const keep: P[] = [];
    let i = 0;
    while (i < path.length - 1) {
      let j = path.length - 1;
      while (
        j > i + 1 &&
        !(
          clear(blocked, path[i], path[j]) &&
          over(path[i], path[j]) <= before[j] - before[i]
        )
      )
        j--;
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
  // Probe pens stand where they clip on, so every lead keeps clear of them.
  // A second pen on the same terminal fans out so the two never overlap.
  const metered = (i: number) =>
    [c.wires[i].a, c.wires[i].b].filter((t) => meters.has(t.split('.')[0]))
      .length;
  const clipped = new Map<string, number>(),
    pens = new Map<number, { at: P; dir: P; a: P; b: P }>();
  c.wires.forEach((w, i) => {
    if (metered(i) !== 1) return;
    const [mt, tt] = meters.has(w.a.split('.')[0]) ? [w.a, w.b] : [w.b, w.a],
      [mid, mj] = mt.split('.'),
      [tid, tj] = tt.split('.'),
      m = parts.get(mid)!,
      t = parts.get(tid)!,
      at = terminal(t, +tj).at,
      n = clipped.get(tt) || 0,
      dir = n ? fan(penDir(t, +tj), terminal(t, +tj).dir, n) : penDir(t, +tj),
      b: P = [
        at[0] + dir[0] * (penReach + 0.3),
        at[1] + dir[1] * (penReach + 0.3)
      ],
      a = world(m, [(+mj ? 1 : -1) * 0.95, 0, footprint(m.k)[1] + 1]);
    clipped.set(tt, n + 1);
    pens.set(i, { at, dir, a, b });
    mark([at, b], 0.75);
  });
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
    self = '';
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
    if (metered(i)) continue;
    self = root(w.a);
    const a = exit(w.a),
      b = exit(w.b),
      via = plan(base, a, b);
    const [ta, tb] = [w.a, w.b].map((t) => {
      const [id, j] = t.split('.');
      return terminal(parts.get(id)!, +j);
    });
    // Straight only when both terminals point at each other; otherwise the
    // lead leaves outward and follows its exits so it never cuts a body.
    const gap = [tb.at[0] - ta.at[0], tb.at[1] - ta.at[1]],
      toward =
        ta.dir[0] * gap[0] + ta.dir[1] * gap[1] > 0 &&
        tb.dir[0] * -gap[0] + tb.dir[1] * -gap[1] > 0,
      facing =
        (b[0] - a[0]) * (a[0] - ta.at[0]) + (b[1] - a[1]) * (a[1] - ta.at[1]) >
          -0.2 &&
        (a[0] - b[0]) * (b[0] - tb.at[0]) + (a[1] - b[1]) * (b[1] - tb.at[1]) >
          -0.2,
      direct =
        !via.length && toward && (Math.hypot(gap[0], gap[1]) <= 1.6 || !facing);
    out[i] = { via, a, b, direct };
    mark(direct ? [ta.at, tb.at] : [a, ...via, b]);
  }
  // Meter leads last: each cable finds its way from the jack to its pen.
  for (const [i, q] of pens) {
    self = root(c.wires[i].a);
    const via = plan(base, q.a, q.b);
    out[i] = { via, a: q.a, b: q.b, pen: { at: q.at, dir: q.dir } };
    mark([q.a, ...via, q.b]);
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
