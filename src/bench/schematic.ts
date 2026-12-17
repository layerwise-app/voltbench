// Schematic geometry, tidy placement and orthogonal routing.
// Units are scene units on a 0.5 grid; x is right and z is down the sheet.
// Rotation r (degrees) turns a symbol counterclockwise, as on the bench:
// x' = x cos r + z sin r, z' = −x sin r + z cos r.
import { catalog, fmt, model, type Circuit, type Item } from './config.ts';
export const G = 0.5;
export type P = [number, number];
export type Sym = { hx: number; hz: number; pins: P[] };
const two = (hx: number, hz: number): Sym => ({
  hx,
  hz,
  pins: [
    [-1.5, 0],
    [1.5, 0]
  ]
});
export const gates = ['and', 'or', 'nand', 'nor', 'xor'];
export function symbol(k: string): Sym {
  const s = catalog[k],
    m = model(k);
  if (m === 'board') {
    if (gates.includes(k))
      return {
        hx: 1,
        hz: 1,
        pins: [
          [-2, -0.5],
          [-2, 0.5],
          [2, 0]
        ]
      };
    if (k === 'not')
      return {
        hx: 1,
        hz: 0.75,
        pins: [
          [-2, 0],
          [2, 0]
        ]
      };
    if (k === 'input' || k === 'button')
      return { hx: 1, hz: 1.75, pins: [[2, 0]] };
    if (k === 'clock') return { hx: 1.25, hz: 0.75, pins: [[2.5, 0]] };
    // 555: timing pins on the left, output on the right, supply top and bottom.
    if (k === 'timer')
      return {
        hx: 2,
        hz: 2,
        pins: [
          [-3, 1],
          [-3, 0],
          [-3, -1],
          [3, 0],
          [0, -3],
          [0, 3]
        ]
      };
    const ins = s.inputs,
      outs = s.pins.length - ins,
      hx = k === 'display' ? 2 : 1.5,
      px = hx + 1,
      hz = Math.max(ins, outs) / 2 + 0.25;
    return {
      hx,
      hz,
      pins: s.pins.map((_, i) =>
        i < ins ? [-px, i - (ins - 1) / 2] : [px, i - ins - (outs - 1) / 2]
      )
    };
  }
  if (k === 'spdt')
    return {
      hx: 0.9,
      hz: 0.75,
      pins: [
        [-1.5, 0],
        [1.5, -0.5],
        [1.5, 0.5]
      ]
    };
  if (m === 'npn')
    return {
      hx: 0.75,
      hz: 0.9,
      pins: [
        [0.5, -1.5],
        [0.5, 1.5],
        [-1.5, 0]
      ]
    };
  if (k === 'pot')
    return {
      hx: 0.9,
      hz: 0.5,
      pins: [
        [-1.5, 0],
        [1.5, 0],
        [0, 1.5]
      ]
    };
  if (k === 'probe') return { hx: 0.75, hz: 0.4, pins: [[-1.5, 0]] };
  if (['bulb', 'motor', 'volt', 'dmm', 'wave', 'supply'].includes(m))
    return two(0.7, 0.7);
  if (k === 'pack' || k === 'nine') return two(0.45, 0.65);
  if (k === 'aa') return two(0.25, 0.65);
  if (m === 'led') return two(0.6, 0.75);
  if (k === 'cap' || k === 'ceramic') return two(0.3, 0.6);
  if (k === 'switch' || k === 'push') return two(0.9, 0.6);
  if (k === 'ldr') return two(0.9, 0.75);
  return two(0.9, 0.4);
}
export const quarter = (r: number) =>
  (((Math.round(r / 90) * 90) % 360) + 360) % 360;
export function turn([x, z]: P, r: number): P {
  const a = (quarter(r) * Math.PI) / 180,
    c = Math.round(Math.cos(a)),
    s = Math.round(Math.sin(a));
  return [x * c + z * s, -x * s + z * c];
}
export type Place = { x: number; z: number; r: number };
const snap = (v: number) => Math.round(v / G) * G;
// Outward direction of pin j, from the body to the pin end, unrotated.
function side(s: Sym, j: number): P {
  const [x, z] = s.pins[j];
  return Math.abs(x) / (s.hx + 0.01) >= Math.abs(z) / (s.hz + 0.01)
    ? [Math.sign(x), 0]
    : [0, Math.sign(z)];
}
export function pinAt(k: string, at: Place, j: number): P {
  const [x, z] = turn(symbol(k).pins[j], at.r);
  return [at.x + x, at.z + z];
}
export function outward(k: string, at: Place, j: number): P {
  return turn(side(symbol(k), j), at.r);
}
// Body half extents after rotation.
export function extent(k: string, r: number): P {
  const s = symbol(k);
  return quarter(r) % 180 ? [s.hz, s.hx] : [s.hx, s.hz];
}
// Body plus pins, relative to the center: [x0, z0, x1, z1].
export function reach(k: string, r: number) {
  const [hx, hz] = extent(k, r),
    box = [-hx, -hz, hx, hz];
  for (const q of symbol(k).pins) {
    const [x, z] = turn(q, r);
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], z);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], z);
  }
  return box;
}
export function caption(p: Item): string {
  const k = p.k,
    s = catalog[k],
    m = model(k);
  const value =
    k === 'resistor'
      ? fmt(p.v, 'Ω', 1)
      : k === 'pot'
        ? '10 kΩ'
        : k === 'ldr'
          ? 'LDR'
          : k === 'cap' || k === 'ceramic'
            ? fmt(p.v, 'F', 0)
            : ['pack', 'aa', 'nine', 'supply'].includes(k)
              ? fmt(p.v, 'V', 1)
              : k === 'wave' || k === 'clock'
                ? fmt(p.v, 'Hz', 1)
                : m === 'bulb' || k === 'motor'
                  ? s.rating.split(' · ')[0]
                  : m === 'led'
                    ? s.name.replace(' LED', '').toLowerCase()
                    : ['diode', 'zener', 'npn', 'pnp'].includes(k)
                      ? s.rating.split(' · ')[0]
                      : m === 'fuse'
                        ? s.rating
                        : '';
  return value ? p.id + ' ' + value : p.id;
}
// Upright two- and three-terminal parts carry their label to the side.
function upright(k: string, r: number) {
  const [hx, hz] = extent(k, r);
  return hz > hx && symbol(k).pins.length <= 3 && model(k) !== 'board';
}
// Polarity marks and light arrows sit just outside the body.
const margin = (k: string) =>
  ['led', 'cap', 'supply', 'wave', 'volt', 'pack', 'aa', 'nine'].includes(
    model(k)
  )
    ? 0.4
    : 0.05;
const fixed = (p: Item) => p.sx !== undefined && p.sz !== undefined;
export function placeOf(p: Item): Place {
  return {
    x: snap(p.sx ?? p.x),
    z: snap(p.sz ?? p.z),
    r: model(p.k) === 'board' ? 0 : quarter(p.sr ?? p.r)
  };
}
// Fewest bends for an orthogonal path that leaves p along d and enters q
// against its outward direction e.
function bends(p: P, d: P, q: P, e: P) {
  const vx = q[0] - p[0],
    vz = q[1] - p[1],
    ax = -e[0],
    az = -e[1],
    ahead = vx * d[0] + vz * d[1],
    across = vx * d[1] - vz * d[0];
  if (d[0] === ax && d[1] === az)
    return Math.abs(across) < 1e-6 && ahead > 0 ? 0 : ahead > 0 ? 2 : 4;
  if (d[0] === -ax && d[1] === -az) return Math.abs(across) < 1e-6 ? 4 : 2;
  return ahead > 0 && vx * ax + vz * az > 0 ? 1 : 3;
}
const settled = new WeakMap<Circuit, Circuit>();
// A sheet position for every part: kept where one exists, tidied otherwise.
export function settle(c: Circuit): Circuit {
  if (c.parts.every(fixed)) return c;
  let out = settled.get(c);
  if (!out) {
    out = tidy(c, true);
    settled.set(c, out);
  }
  return out;
}
// Snap to the grid and turn symbols so wires run straight, keeping the
// bench's left-to-right and top-to-bottom order. With keep, parts that
// already have a sheet position stay put.
export function tidy(c: Circuit, keep = false): Circuit {
  const n = c.parts.length;
  if (!n) return c;
  const index = new Map(c.parts.map((p, i) => [p.id, i]));
  const free = c.parts.map((p) => !(keep && fixed(p)));
  const scale = 0.85;
  const home = c.parts.map((p) => [p.x * scale, p.z * scale]);
  const at: Place[] = c.parts.map((p, i) =>
    free[i]
      ? {
          x: snap(home[i][0]),
          z: snap(home[i][1]),
          r: model(p.k) === 'board' ? 0 : quarter(p.r)
        }
      : placeOf(p)
  );
  // Wires as pin pairs between different parts.
  const links: [number, number, number, number][] = [];
  for (const w of c.wires) {
    const [a, i] = w.a.split('.'),
      [b, j] = w.b.split('.'),
      pa = index.get(a),
      pb = index.get(b);
    if (pa === undefined || pb === undefined || pa === pb) continue;
    links.push([pa, +i, pb, +j]);
  }
  const mine = c.parts.map((_, i) =>
    links.filter((l) => l[0] === i || l[2] === i)
  );
  const wireCost = (l: [number, number, number, number]) => {
    const [pa, i, pb, j] = l,
      ka = c.parts[pa].k,
      kb = c.parts[pb].k,
      p = pinAt(ka, at[pa], i),
      q = pinAt(kb, at[pb], j);
    return (
      bends(p, outward(ka, at[pa], i), q, outward(kb, at[pb], j)) * 2 +
      (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1])) * 0.2
    );
  };
  // Room for the symbol, its pins and its label: beside upright parts,
  // above the rest.
  const labelWidth = c.parts.map((p) => caption(p).length * 0.22 + 0.4);
  const boxOf = (i: number) => {
    const k = c.parts[i].k,
      b = reach(k, at[i].r);
    if (upright(k, at[i].r))
      return [
        at[i].x + b[0] - 0.5,
        at[i].z + b[1] - 0.5,
        at[i].x + b[2] + 0.3 + labelWidth[i],
        at[i].z + b[3] + 0.5
      ];
    return [
      at[i].x + b[0] - 0.75,
      at[i].z + b[1] - 1,
      at[i].x + b[2] + 0.75,
      at[i].z + b[3] + 0.75
    ];
  };
  const pairCost = (i: number, j: number) => {
    const a = boxOf(i),
      b = boxOf(j);
    let cost = 0;
    const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]),
      oz = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    if (ox > 0 && oz > 0) cost += 100 + ox * oz * 10;
    const P = c.parts[i],
      Q = c.parts[j];
    if (P.x + 1.5 < Q.x && at[i].x > at[j].x) cost += 30;
    if (Q.x + 1.5 < P.x && at[j].x > at[i].x) cost += 30;
    if (P.z + 1.5 < Q.z && at[i].z > at[j].z) cost += 30;
    if (Q.z + 1.5 < P.z && at[j].z > at[i].z) cost += 30;
    // Parts stacked on the bench stay stacked; parts side by side stay so.
    const bx = Math.abs(Q.x - P.x),
      bz = Math.abs(Q.z - P.z),
      sx = Math.abs(at[j].x - at[i].x),
      sz = Math.abs(at[j].z - at[i].z);
    if (bz > 2 * bx && bz > 2 && sx > sz) cost += 10;
    if (bx > 2 * bz && bx > 2 && sz > sx) cost += 10;
    return cost;
  };
  const local = (i: number) => {
    let s = 0;
    for (const l of mine[i]) s += wireCost(l);
    for (let j = 0; j < n; j++) if (j !== i) s += pairCost(i, j);
    s +=
      (Math.abs(at[i].x - home[i][0]) + Math.abs(at[i].z - home[i][1])) * 0.04;
    return s;
  };
  const total = () => {
    let s = 0;
    for (const l of links) s += wireCost(l);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) s += pairCost(i, j);
      s +=
        (Math.abs(at[i].x - home[i][0]) + Math.abs(at[i].z - home[i][1])) *
        0.04;
    }
    return s;
  };
  const span = 6;
  const sweep = c.parts
    .map((_, i) => i)
    .sort((a, b) => c.parts[a].x - c.parts[b].x);
  const polish = () => {
    for (let pass = 0; pass < 8; pass++) {
      let moved = false;
      for (const i of sweep) {
        if (!free[i]) continue;
        const start = { ...at[i] };
        let best = { ...start },
          score = local(i) - 1e-6;
        const turns = model(c.parts[i].k) === 'board' ? [0] : [0, 90, 180, 270];
        for (const r of turns)
          for (let dx = -span; dx <= span; dx++)
            for (let dz = -span; dz <= span; dz++) {
              at[i] = { x: start.x + dx * G, z: start.z + dz * G, r };
              const s = local(i);
              if (s < score) {
                score = s;
                best = { ...at[i] };
              }
            }
        at[i] = best;
        if (best.x !== start.x || best.z !== start.z || best.r !== start.r)
          moved = true;
      }
      // Then slide groups held together by straight wires, so a row of aligned
      // parts can line up with another without breaking its own wires.
      const tried = new Set<string>();
      for (const i of sweep) {
        if (!free[i]) continue;
        const group = [i];
        for (let h = 0; h < group.length; h++)
          for (const l of mine[group[h]]) {
            const other = l[0] === group[h] ? l[2] : l[0];
            if (!free[other] || group.includes(other)) continue;
            const [pa, a, pb, b] = l,
              ka = c.parts[pa].k,
              kb = c.parts[pb].k;
            if (
              !bends(
                pinAt(ka, at[pa], a),
                outward(ka, at[pa], a),
                pinAt(kb, at[pb], b),
                outward(kb, at[pb], b)
              )
            )
              group.push(other);
          }
        const key = [...group].sort((a, b) => a - b).join();
        if (group.length < 2 || group.length === n || tried.has(key)) continue;
        tried.add(key);
        const start = group.map((g) => ({ ...at[g] }));
        let best = [0, 0],
          score = total() - 1e-6;
        for (let dx = -span; dx <= span; dx++)
          for (let dz = -span; dz <= span; dz++) {
            group.forEach(
              (g, k) =>
                (at[g] = {
                  ...start[k],
                  x: start[k].x + dx * G,
                  z: start[k].z + dz * G
                })
            );
            const s = total();
            if (s < score) {
              score = s;
              best = [dx, dz];
            }
          }
        group.forEach(
          (g, k) =>
            (at[g] = {
              ...start[k],
              x: start[k].x + best[0] * G,
              z: start[k].z + best[1] * G
            })
        );
        if (best[0] || best[1]) moved = true;
      }
      if (!moved) break;
    }
  };
  polish();
  // A short seeded annealing run escapes layouts where two parts would have
  // to move together, then the greedy pass settles the result.
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const movable = sweep.filter((i) => free[i]);
  if (movable.length > 1) {
    let now = total(),
      best = now,
      keepAt = at.map((q) => ({ ...q }));
    const rounds = 4000;
    for (let t = 0; t < rounds; t++) {
      const heat = 3 * (1 - t / rounds) + 0.05,
        i = movable[Math.floor(random() * movable.length)],
        old = at[i];
      at[i] = {
        x: old.x + Math.round((random() - 0.5) * 12) * G,
        z: old.z + Math.round((random() - 0.5) * 12) * G,
        r:
          model(c.parts[i].k) === 'board'
            ? 0
            : random() < 0.3
              ? [0, 90, 180, 270][Math.floor(random() * 4)]
              : old.r
      };
      const next = total();
      if (next <= now || random() < Math.exp((now - next) / heat)) {
        now = next;
        if (now < best - 1e-6) {
          best = now;
          keepAt = at.map((q) => ({ ...q }));
        }
      } else at[i] = old;
    }
    keepAt.forEach((q, i) => (at[i] = q));
    polish();
  }
  // Center a fully tidied sheet on the origin.
  let mx = 0,
    mz = 0;
  if (free.every(Boolean)) {
    const boxes = c.parts.map((_, i) => boxOf(i));
    mx = snap(
      (Math.min(...boxes.map((b) => b[0])) +
        Math.max(...boxes.map((b) => b[2]))) /
        2
    );
    mz = snap(
      (Math.min(...boxes.map((b) => b[1])) +
        Math.max(...boxes.map((b) => b[3]))) /
        2
    );
  }
  return {
    ...c,
    parts: c.parts.map((p, i) =>
      free[i] ? { ...p, sx: at[i].x - mx, sz: at[i].z - mz, sr: at[i].r } : p
    )
  };
}
type Net = { pins: string[]; wires: number[] };
export function nets(c: Circuit): Net[] {
  const parent = new Map<string, string>();
  const find = (a: string): string => {
    const p = parent.get(a) ?? a;
    if (p === a) return a;
    const r = find(p);
    parent.set(a, r);
    return r;
  };
  for (const w of c.wires) {
    const a = find(w.a),
      b = find(w.b);
    if (a !== b) parent.set(a, b);
  }
  const out = new Map<string, Net>();
  c.wires.forEach((w, i) => {
    const r = find(w.a),
      net = out.get(r) || { pins: [], wires: [] };
    for (const t of [w.a, w.b]) if (!net.pins.includes(t)) net.pins.push(t);
    net.wires.push(i);
    out.set(r, net);
  });
  return [...out.values()];
}
// Binary heap of search states keyed by cost.
class Heap {
  keys: number[] = [];
  vals: number[] = [];
  get size() {
    return this.vals.length;
  }
  push(k: number, v: number) {
    const K = this.keys,
      V = this.vals;
    let i = V.length;
    K.push(k);
    V.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (K[p] <= k) break;
      K[i] = K[p];
      V[i] = V[p];
      i = p;
    }
    K[i] = k;
    V[i] = v;
  }
  pop() {
    const K = this.keys,
      V = this.vals,
      top = V[0],
      k = K.pop()!,
      v = V.pop()!,
      n = V.length;
    if (n) {
      let i = 0;
      for (;;) {
        let m = 2 * i + 1;
        if (m >= n) break;
        if (m + 1 < n && K[m + 1] < K[m]) m++;
        if (K[m] >= k) break;
        K[i] = K[m];
        V[i] = V[m];
        i = m;
      }
      K[i] = k;
      V[i] = v;
    }
    return top;
  }
}
// A run of wire between junctions or terminals, with the wires whose
// current flows along it (+1 from the first point to the last).
export type Branch = { net: number; pts: P[]; wires: [number, number][] };
export type Label = {
  x: number;
  z: number;
  anchor: 'start' | 'middle' | 'end';
  text: string;
};
export type Drawing = {
  c: Circuit;
  places: Map<string, Place>;
  branches: Branch[];
  dots: P[];
  wirePaths: P[][];
  netOf: string[];
  labels: Map<string, Label>;
  bounds: [number, number, number, number];
};
const drawings = new WeakMap<Circuit, Drawing>();
export function sheet(input: Circuit): Drawing {
  let d = drawings.get(input);
  if (!d) {
    d = draw(settle(input));
    drawings.set(input, d);
  }
  return d;
}
function draw(c: Circuit): Drawing {
  const places = new Map(c.parts.map((p) => [p.id, placeOf(p)]));
  const kinds = new Map(c.parts.map((p) => [p.id, p.k]));
  const pinPos = (t: string) => {
    const [id, j] = t.split('.');
    return pinAt(kinds.get(id)!, places.get(id)!, +j);
  };
  const pinDir = (t: string) => {
    const [id, j] = t.split('.');
    return outward(kinds.get(id)!, places.get(id)!, +j);
  };
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const p of c.parts) {
    const q = places.get(p.id)!,
      b = reach(p.k, q.r);
    x0 = Math.min(x0, q.x + b[0]);
    z0 = Math.min(z0, q.z + b[1]);
    x1 = Math.max(x1, q.x + b[2]);
    z1 = Math.max(z1, q.z + b[3]);
  }
  if (!c.parts.length) x0 = x1 = z0 = z1 = 0;
  const M = 3;
  const gx0 = Math.floor((x0 - M) / G),
    gz0 = Math.floor((z0 - M) / G),
    W = Math.ceil((x1 + M) / G) - gx0 + 1,
    H = Math.ceil((z1 + M) / G) - gz0 + 1,
    N = W * H;
  const node = ([x, z]: P) =>
    (Math.round(z / G) - gz0) * W + Math.round(x / G) - gx0;
  const toP = (n: number): P => [
    ((n % W) + gx0) * G,
    (Math.floor(n / W) + gz0) * G
  ];
  // -1 free, -2 symbol body or pin stub, otherwise the net that owns a pin end.
  const block = new Int32Array(N).fill(-1),
    near = new Uint8Array(N);
  const mark = (x: number, z: number) => {
    const i = Math.round(x / G) - gx0,
      j = Math.round(z / G) - gz0;
    if (i >= 0 && j >= 0 && i < W && j < H) block[j * W + i] = -2;
  };
  for (const p of c.parts) {
    const q = places.get(p.id)!,
      [hx, hz] = extent(p.k, q.r);
    for (
      let i = Math.ceil((q.x - hx) / G - 0.1);
      i <= Math.floor((q.x + hx) / G + 0.1);
      i++
    )
      for (
        let j = Math.ceil((q.z - hz) / G - 0.1);
        j <= Math.floor((q.z + hz) / G + 0.1);
        j++
      )
        mark(i * G, j * G);
    symbol(p.k).pins.forEach((_, j) => {
      const end = pinAt(p.k, q, j),
        d = outward(p.k, q, j);
      for (let s = G; s < 4; s += G) {
        const x = end[0] - d[0] * s,
          z = end[1] - d[1] * s;
        mark(x, z);
        if (Math.abs(x - q.x) <= hx + 0.1 && Math.abs(z - q.z) <= hz + 0.1)
          break;
      }
    });
  }
  for (let v = 0; v < N; v++)
    if (block[v] === -2)
      for (const d of [1, -1, W, -W])
        if (v + d >= 0 && v + d < N && block[v + d] === -1) near[v + d] = 1;
  // Every terminal end is off limits to other nets, connected or not.
  for (const p of c.parts)
    symbol(p.k).pins.forEach((_, j) =>
      mark(...pinAt(p.k, places.get(p.id)!, j))
    );
  const list = nets(c),
    netOf: string[] = [];
  list.forEach((net, ni) =>
    net.pins.forEach((t) => {
      block[node(pinPos(t))] = ni;
      netOf[ni] ??= t;
    })
  );
  // Edge owners (horizontal from v to v+1, vertical from v to v+W), and the
  // net that runs through each node with its axes: bit 1 across, bit 2 down.
  const hEdge = new Int32Array(N).fill(-1),
    vEdge = new Int32Array(N).fill(-1),
    use = new Uint8Array(N),
    user = new Int32Array(N).fill(-1);
  const steps = [1, -1, W, -W];
  const dirIndex = ([x, z]: P) => (x > 0 ? 0 : x < 0 ? 1 : z > 0 ? 2 : 3);
  const edge = (a: number, b: number): [Int32Array, number] =>
    Math.abs(a - b) === 1 ? [hEdge, Math.min(a, b)] : [vEdge, Math.min(a, b)];
  const trees: Map<number, number[]>[] = [];
  const order = list
    .map((net, i) => {
      const ps = net.pins.map(pinPos),
        xs = ps.map((p) => p[0]),
        zs = ps.map((p) => p[1]);
      return [
        i,
        Math.max(...xs) - Math.min(...xs) + Math.max(...zs) - Math.min(...zs)
      ];
    })
    .sort((a, b) => a[1] - b[1])
    .map((a) => a[0]);
  const cost = new Float32Array(N * 4),
    from = new Int32Array(N * 4);
  for (const ni of order) {
    const net = list[ni],
      adj = new Map<number, number[]>(),
      pinNodes = new Map(net.pins.map((t) => [node(pinPos(t)), t]));
    trees[ni] = adj;
    const tree = new Set<number>();
    const link = (a: number, b: number) => {
      if (a === b || adj.get(a)?.includes(b)) return;
      adj.set(a, [...(adj.get(a) || []), b]);
      adj.set(b, [...(adj.get(b) || []), a]);
    };
    const remaining = [...net.pins];
    // Start from the leftmost terminal and grow toward the nearest one.
    remaining.sort(
      (a, b) => pinPos(a)[0] - pinPos(b)[0] || pinPos(a)[1] - pinPos(b)[1]
    );
    tree.add(node(pinPos(remaining.shift()!)));
    while (remaining.length) {
      const dist = (t: string) => {
        const [px, pz] = pinPos(t);
        let m = Infinity;
        for (const v of tree) {
          const [x, z] = toP(v);
          m = Math.min(m, Math.abs(x - px) + Math.abs(z - pz));
        }
        return m;
      };
      remaining.sort((a, b) => dist(a) - dist(b));
      const t = remaining.shift()!,
        start = node(pinPos(t)),
        d0 = dirIndex(pinDir(t));
      if (tree.has(start)) continue;
      cost.fill(Infinity);
      from.fill(-1);
      const heap = new Heap(),
        s0 = start * 4 + d0;
      cost[s0] = 0;
      heap.push(0, s0);
      let goal = -1;
      while (heap.size) {
        const st = heap.pop(),
          v = st >> 2,
          dir = st & 3,
          here = cost[st];
        if (st !== s0 && tree.has(v)) {
          goal = st;
          break;
        }
        // Crossings run straight through: no turning on another net's wire.
        const crossing = user[v] >= 0 && user[v] !== ni;
        for (let nd = 0; nd < 4; nd++) {
          if (nd === (dir ^ 1)) continue;
          if (crossing && nd !== dir) continue;
          const m = v + steps[nd];
          if (
            m < 0 ||
            m >= N ||
            (nd < 2 && Math.floor(m / W) !== Math.floor(v / W))
          )
            continue;
          const b = block[m];
          if (b === -2 || (b >= 0 && b !== ni)) continue;
          const [arr, e] = edge(v, m);
          if (arr[e] >= 0) continue;
          let step = 1 + near[m] * 0.6;
          if (nd !== dir) step += 2.5;
          const axis = nd < 2 ? 1 : 2;
          if (user[m] >= 0 && user[m] !== ni) {
            // Never along or onto another net, and never join our own
            // tree where another net crosses it.
            if (use[m] & axis || use[m] === 3 || tree.has(m)) continue;
            step += 3;
          }
          if (tree.has(m)) {
            const pin = pinNodes.get(m);
            if (pin && nd !== (dirIndex(pinDir(pin)) ^ 1)) step += 2.5;
          }
          const sn = m * 4 + nd,
            g = here + step;
          if (g < cost[sn]) {
            cost[sn] = g;
            from[sn] = st;
            heap.push(g, sn);
          }
        }
      }
      if (goal < 0) {
        // No clear path: join the nearest tree node with an L.
        let best = -1,
          bd = Infinity;
        const [sx, sz] = toP(start);
        for (const v of tree) {
          const [x, z] = toP(v),
            dd = Math.abs(x - sx) + Math.abs(z - sz);
          if (dd < bd) {
            bd = dd;
            best = v;
          }
        }
        const [bx] = toP(best),
          corner = node([bx, sz]);
        for (const [a, b] of [
          [start, corner],
          [corner, best]
        ]) {
          const [ax, az] = toP(a),
            [cx, cz] = toP(b),
            k = Math.round((Math.abs(cx - ax) + Math.abs(cz - az)) / G);
          let prev = a;
          for (let s = 1; s <= k; s++) {
            const p = node([
              ax + ((cx - ax) * s) / k,
              az + ((cz - az) * s) / k
            ]);
            link(prev, p);
            prev = p;
          }
        }
        tree.add(start);
        continue;
      }
      for (let st = goal; from[st] >= 0; st = from[st]) {
        const a = st >> 2,
          b = from[st] >> 2,
          [arr, e] = edge(a, b),
          axis = Math.abs(a - b) === 1 ? 1 : 2;
        arr[e] = ni;
        for (const v of [a, b]) {
          if (user[v] < 0 || user[v] === ni) {
            user[v] = ni;
            use[v] |= axis;
          }
          tree.add(v);
        }
        link(a, b);
      }
      tree.add(start);
    }
  }
  // Branches between junctions and terminals, and junction dots.
  const branches: Branch[] = [],
    dots: P[] = [],
    wirePaths: P[][] = [];
  list.forEach((net, ni) => {
    const adj = trees[ni];
    const pinSet = new Set(net.pins.map((t) => node(pinPos(t))));
    const degree = (v: number) =>
      (adj.get(v)?.length || 0) + (pinSet.has(v) ? 1 : 0);
    const stop = (v: number) => degree(v) !== 2 || pinSet.has(v);
    for (const v of adj.keys()) if (degree(v) >= 3) dots.push(toP(v));
    const pathOf = (a: number, b: number) => {
      const prev = new Map<number, number>([[a, -1]]),
        q = [a];
      for (let h = 0; h < q.length; h++) {
        const v = q[h];
        if (v === b) break;
        for (const w of adj.get(v) || [])
          if (!prev.has(w)) {
            prev.set(w, v);
            q.push(w);
          }
      }
      if (!prev.has(b)) return [a, b];
      const out: number[] = [];
      for (let v = b; v !== -1; v = prev.get(v)!) out.push(v);
      return out.reverse();
    };
    const flow = new Map<string, [number, number][]>();
    for (const wi of net.wires) {
      const w = c.wires[wi],
        path = pathOf(node(pinPos(w.a)), node(pinPos(w.b)));
      wirePaths[wi] = simplify(path.map(toP));
      for (let k = 1; k < path.length; k++) {
        const a = path[k - 1],
          b = path[k],
          e = Math.min(a, b) + ':' + Math.max(a, b);
        flow.set(e, [...(flow.get(e) || []), [wi, a < b ? 1 : -1]]);
      }
    }
    const seen = new Set<string>();
    for (const v of adj.keys()) {
      if (!stop(v)) continue;
      for (const first of adj.get(v)!) {
        if (seen.has(Math.min(v, first) + ':' + Math.max(v, first))) continue;
        const pts = [v],
          sign: [number, number][] = [];
        let a = v,
          b = first;
        for (;;) {
          const e = Math.min(a, b) + ':' + Math.max(a, b);
          seen.add(e);
          if (!sign.length)
            for (const [wi, s] of flow.get(e) || [])
              sign.push([wi, s * (a < b ? 1 : -1)]);
          pts.push(b);
          if (stop(b)) break;
          const next = adj.get(b)!.find((x) => x !== a);
          if (next === undefined) break;
          a = b;
          b = next;
        }
        branches.push({ net: ni, pts: simplify(pts.map(toP)), wires: sign });
      }
    }
  });
  // Labels: above, below or beside each symbol, clear of symbols, wires and
  // other labels.
  type Box = [number, number, number, number];
  const taken: Box[] = [];
  for (const p of c.parts) {
    const q = places.get(p.id)!,
      [hx, hz] = extent(p.k, q.r),
      m = margin(p.k);
    taken.push([q.x - hx - m, q.z - hz - m, q.x + hx + m, q.z + hz + m]);
  }
  const segs: [P, P][] = [];
  for (const b of branches)
    for (let k = 1; k < b.pts.length; k++) segs.push([b.pts[k - 1], b.pts[k]]);
  for (const p of c.parts) {
    const q = places.get(p.id)!;
    symbol(p.k).pins.forEach((_, j) => {
      const end = pinAt(p.k, q, j),
        o = outward(p.k, q, j);
      segs.push([end, [end[0] - o[0], end[1] - o[1]]]);
    });
  }
  const score = (r: Box) => {
    let s = 0;
    for (const t of taken)
      if (r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1]) s += 5;
    for (const [a, b] of segs) {
      const sx0 = Math.min(a[0], b[0]) - 0.04,
        sx1 = Math.max(a[0], b[0]) + 0.04,
        sz0 = Math.min(a[1], b[1]) - 0.04,
        sz1 = Math.max(a[1], b[1]) + 0.04;
      if (r[0] < sx1 && r[2] > sx0 && r[1] < sz1 && r[3] > sz0) s += 2;
    }
    return s;
  };
  const labels: Drawing['labels'] = new Map();
  for (const p of c.parts) {
    const q = places.get(p.id)!,
      [hx, hz] = extent(p.k, q.r),
      text = caption(p),
      w = (['volt', 'amp', 'dmm'].includes(p.k) ? 9 : text.length) * 0.22 + 0.1,
      h = 0.42;
    // Baseline positions with their boxes, in order of preference: beside
    // upright parts, above and below others, never on a lead.
    const options: [number, number, Label['anchor'], Box][] = [];
    const m = margin(p.k),
      ex = hx + m,
      ez = hz + m,
      above = q.z - ez - 0.12,
      below = q.z + ez + 0.12 + h,
      standing = upright(p.k, q.r);
    const level = (x: number, z: number, anchor: Label['anchor']) => {
      const left =
        anchor === 'start' ? x : anchor === 'end' ? x - w : x - w / 2;
      options.push([x, z, anchor, [left, z - h, left + w, z + 0.08]]);
    };
    const beside = () => {
      for (const z of [q.z + 0.15, q.z - hz + h, q.z + hz]) {
        level(q.x + ex + 0.15, z, 'start');
        level(q.x - ex - 0.15, z, 'end');
      }
    };
    if (standing) beside();
    for (const z of [above, below]) {
      level(q.x, z, 'middle');
      level(q.x + 0.3, z, 'start');
      level(q.x - 0.3, z, 'end');
    }
    if (!standing) beside();
    let best = options[0],
      low = Infinity;
    options.forEach((o, i) => {
      const s = score(o[3]) + i * 0.01;
      if (s < low) {
        low = s;
        best = o;
      }
    });
    taken.push(best[3]);
    labels.set(p.id, { x: best[0], z: best[1], anchor: best[2], text });
    x0 = Math.min(x0, best[3][0]);
    x1 = Math.max(x1, best[3][2]);
    z0 = Math.min(z0, best[3][1]);
    z1 = Math.max(z1, best[3][3]);
  }
  for (const b of branches)
    for (const [x, z] of b.pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
  return {
    c,
    places,
    branches,
    dots,
    wirePaths,
    netOf,
    labels,
    bounds: [x0, z0, x1, z1]
  };
}
function simplify(pts: P[]): P[] {
  const out: P[] = [];
  for (const p of pts) {
    const n = out.length;
    if (n >= 2) {
      const a = out[n - 2],
        b = out[n - 1];
      if (
        (a[0] === b[0] && b[0] === p[0]) ||
        (a[1] === b[1] && b[1] === p[1])
      ) {
        out[n - 1] = p;
        continue;
      }
    }
    out.push(p);
  }
  return out;
}
