// Schematic geometry, tidy placement and orthogonal routing.
// Units are scene units on a 0.5 grid; x is right and z is down the sheet.
// Rotation r (degrees) turns a symbol counterclockwise, as on the bench:
// x' = x cos r + z sin r, z' = −x sin r + z cos r.
// A flipped symbol is mirrored top to bottom before it is turned.
import { catalog, fmt, model, type Circuit, type Item } from './config.ts';
import { planar } from './planar.ts';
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
const symbols = new Map<string, Sym>();
export function symbol(k: string): Sym {
  let s = symbols.get(k);
  if (!s) symbols.set(k, (s = shape(k)));
  return s;
}
function shape(k: string): Sym {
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
// Terminals in order around the body.
export const around = (k: string) =>
  symbol(k)
    .pins.map(([x, z], j) => [Math.atan2(z, x), j])
    .sort((a, b) => a[0] - b[0])
    .map((q) => q[1]);
export type Place = { x: number; z: number; r: number; f?: boolean };
const mirror = ([x, z]: P, f?: boolean): P => (f ? [x, -z] : [x, z]);
// Symbols whose mirror image reaches its pins in another order around the
// body. Mirroring anything else changes nothing a wire could use.
export const flips = (k: string) => {
  const s = symbol(k);
  return (
    s.pins.length > 2 || (s.pins.length === 2 && s.pins[0][1] !== s.pins[1][1])
  );
};
const snap = (v: number) => Math.round(v / G) * G;
// Outward direction of pin j, from the body to the pin end, unrotated.
function side(s: Sym, j: number): P {
  const [x, z] = s.pins[j];
  return Math.abs(x) / (s.hx + 0.01) >= Math.abs(z) / (s.hz + 0.01)
    ? [Math.sign(x), 0]
    : [0, Math.sign(z)];
}
// A symbol as it lies on the sheet: its terminals and their outward
// directions, body half extents, and body plus pins as [x0, z0, x1, z1], all
// relative to its center.
type Lie = { pins: P[]; out: P[]; half: P; box: number[] };
const lies = new Map<string, Lie[]>();
function lie(k: string, r: number, f = false): Lie {
  let all = lies.get(k);
  if (!all) lies.set(k, (all = []));
  const q = quarter(r),
    key = q / 45 + (f ? 1 : 0);
  if (!all[key]) {
    const s = symbol(k),
      place = (a: P) => turn(mirror(a, f), q),
      half: P = q % 180 ? [s.hz, s.hx] : [s.hx, s.hz],
      pins = s.pins.map(place),
      xs = pins.map((p) => p[0]),
      zs = pins.map((p) => p[1]);
    all[key] = {
      pins,
      out: s.pins.map((_, j) => place(side(s, j))),
      half,
      box: [
        Math.min(-half[0], ...xs),
        Math.min(-half[1], ...zs),
        Math.max(half[0], ...xs),
        Math.max(half[1], ...zs)
      ]
    };
  }
  return all[key];
}
export function pinAt(k: string, at: Place, j: number): P {
  const [x, z] = lie(k, at.r, at.f).pins[j];
  return [at.x + x, at.z + z];
}
export const outward = (k: string, at: Place, j: number): P =>
  lie(k, at.r, at.f).out[j];
export const extent = (k: string, r: number): P => lie(k, r).half;
export const reach = (k: string, r: number, f = false) => lie(k, r, f).box;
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
    r: model(p.k) === 'board' ? 0 : quarter(p.sr ?? p.r),
    ...(p.sf ? { f: true } : {})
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
// Recent layouts by what they depend on, so changing a part's value keeps the
// sheet as it is instead of laying it out again.
const recent = new Map<string, Pick<Item, 'sx' | 'sz' | 'sr' | 'sf'>[]>();
// A sheet position for every part: kept where one exists, tidied otherwise.
export function settle(c: Circuit): Circuit {
  if (c.parts.every(fixed)) return c;
  let out = settled.get(c);
  if (!out) {
    const key = JSON.stringify([
      c.parts.map((p) => [p.id, p.k, p.x, p.z, p.r, p.sx, p.sz, p.sr, p.sf]),
      c.wires.map((w) => [w.a, w.b])
    ]);
    const known = recent.get(key);
    out = known
      ? { ...c, parts: c.parts.map((p, i) => ({ ...p, ...known[i] })) }
      : tidy(c, true);
    if (!known) {
      if (recent.size > 20) recent.delete(recent.keys().next().value!);
      recent.set(
        key,
        out.parts.map(({ sx, sz, sr, sf }) => ({ sx, sz, sr, sf }))
      );
    }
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
  // Every pose of each symbol, looked up often enough to matter.
  const forms = c.parts.map((p) =>
      [0, 1, 2, 3, 4, 5, 6, 7].map((q) => lie(p.k, (q >> 1) * 90, !!(q & 1)))
    ),
    form = (i: number) => forms[i][at[i].r / 45 + (at[i].f ? 1 : 0)];
  const labelWidth = c.parts.map((p) => caption(p).length * 0.22 + 0.4);
  const boxOf = (i: number) => {
    const k = c.parts[i].k,
      b = form(i).box;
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
  // How much the bench's order counts. It gives way to a drawing without
  // crossings.
  let loyal = 1;
  const pairCost = (i: number, j: number) => {
    const a = boxOf(i),
      b = boxOf(j);
    let cost = 0;
    const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]),
      oz = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    if (ox > 0 && oz > 0) cost += 100 + ox * oz * 10;
    const P = c.parts[i],
      Q = c.parts[j];
    // Neighbors in a row on the bench never end up one above the other.
    if (
      Math.abs(P.z - Q.z) < 1.5 &&
      Math.abs(P.x - Q.x) > 1.5 &&
      at[i].x === at[j].x
    )
      cost += 30 * loyal;
    if (P.x + 1.5 < Q.x && at[i].x > at[j].x) cost += 30 * loyal;
    if (Q.x + 1.5 < P.x && at[j].x > at[i].x) cost += 30 * loyal;
    if (P.z + 1.5 < Q.z && at[i].z > at[j].z) cost += 30 * loyal;
    if (Q.z + 1.5 < P.z && at[j].z > at[i].z) cost += 30 * loyal;
    // Parts stacked on the bench stay stacked; parts side by side stay so.
    const bx = Math.abs(Q.x - P.x),
      bz = Math.abs(Q.z - P.z),
      sx = Math.abs(at[j].x - at[i].x),
      sz = Math.abs(at[j].z - at[i].z);
    if (bz > 2 * bx && bz > 2 && sx > sz) cost += 10 * loyal;
    if (bx > 2 * bz && bx > 2 && sz > sx) cost += 10 * loyal;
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
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const movable = sweep.filter((i) => free[i]);
  // When the shortest wires cross, look for places, turns and mirror images
  // that let every net run clear. Straight lines between terminals stand in
  // for the wires while searching, because a circuit that can be drawn
  // without crossings can be drawn so with straight lines. The router then
  // judges each candidate.
  const untangle = () => {
    const routed = (retries: number) =>
      routeSheet(c, new Map(c.parts.map((p, i) => [p.id, at[i]])), retries);
    // A symbol on top of another hides a crossing instead of avoiding it, so
    // it counts as one.
    const clash = (i: number) => {
      const a = form(i).box;
      let n = 0;
      for (let j = 0; j < at.length; j++) {
        if (j === i || !(free[i] || free[j])) continue;
        const b = form(j).box,
          dx = at[j].x - at[i].x,
          dz = at[j].z - at[i].z;
        if (
          a[0] < b[2] + dx &&
          b[0] + dx < a[2] &&
          a[1] < b[3] + dz &&
          b[1] + dz < a[3]
        )
          n++;
      }
      return n;
    };
    const clashes = () => at.reduce((s, _, i) => s + clash(i), 0) / 2;
    if (!routed(0).crossings && !clashes()) return;
    const grouped = nets(c).map((net) =>
      net.pins.map((t) => {
        const [id, j] = t.split('.');
        return [index.get(id)!, +j] as const;
      })
    );
    const parts = grouped.map((g) => new Set(g.map((q) => q[0])));
    const touching = c.parts.map((_, i) =>
      grouped.map((_, g) => g).filter((g) => parts[g].has(i))
    );
    // Each net as the shortest tree over points just outside its terminals.
    const spans = (g: number) => {
      const ends = grouped[g].map(([i, j]) => {
        const { pins, out } = form(i);
        return [
          at[i].x + pins[j][0] + out[j][0] * 0.4,
          at[i].z + pins[j][1] + out[j][1] * 0.4
        ] as P;
      });
      return web(ends);
    };
    // Lines that cross, or pass too close for wires on the grid to fit.
    const apart = (s: number[], x: number, z: number) => {
      const ux = s[2] - s[0],
        uz = s[3] - s[1],
        l = ux * ux + uz * uz,
        t = l
          ? Math.max(0, Math.min(1, ((x - s[0]) * ux + (z - s[1]) * uz) / l))
          : 0,
        dx = x - s[0] - t * ux,
        dz = z - s[1] - t * uz;
      return dx * dx + dz * dz;
    };
    const cut = (a: number[], b: number[], gap = 0.45) => {
      if (
        Math.max(a[0], a[2]) + gap < Math.min(b[0], b[2]) ||
        Math.max(b[0], b[2]) + gap < Math.min(a[0], a[2]) ||
        Math.max(a[1], a[3]) + gap < Math.min(b[1], b[3]) ||
        Math.max(b[1], b[3]) + gap < Math.min(a[1], a[3])
      )
        return false;
      const area = (s: number[], x: number, z: number) =>
        (s[2] - s[0]) * (z - s[1]) - (s[3] - s[1]) * (x - s[0]);
      if (
        area(a, b[0], b[1]) * area(a, b[2], b[3]) <= 0 &&
        area(b, a[0], a[1]) * area(b, a[2], a[3]) <= 0
      )
        return true;
      const near = gap * gap;
      return (
        apart(a, b[0], b[1]) < near ||
        apart(a, b[2], b[3]) < near ||
        apart(b, a[0], a[1]) < near ||
        apart(b, a[2], a[3]) < near
      );
    };
    let lines = grouped.map((_, g) => spans(g));
    const owner = c.parts.map((p) =>
      catalog[p.k].pins.map((_, j) =>
        grouped.findIndex((g) =>
          g.some(([q, m]) => c.parts[q] === p && m === j)
        )
      )
    );
    const through = (g: number, i: number) => {
      const { x, z } = at[i],
        { pins, out, half, box } = form(i),
        [hx, hz] = half;
      let n = 0;
      for (const a of lines[g]) {
        if (
          Math.max(a[0], a[2]) < x + box[0] - 0.8 ||
          Math.min(a[0], a[2]) > x + box[2] + 0.8 ||
          Math.max(a[1], a[3]) < z + box[1] - 0.8 ||
          Math.min(a[1], a[3]) > z + box[3] + 0.8
        )
          continue;
        if (
          cut(a, [x - hx, z - hz, x + hx, z + hz], 0) ||
          cut(a, [x - hx, z + hz, x + hx, z - hz], 0)
        )
          n++;
        // Every terminal reaches out of the body and blocks other nets.
        for (let j = 0; j < pins.length; j++) {
          if (owner[i][j] === g) continue;
          const px = x + pins[j][0],
            pz = z + pins[j][1],
            [ox, oz] = out[j];
          if (cut(a, [px - ox, pz - oz, px + ox * 0.35, pz + oz * 0.35])) n++;
        }
      }
      return n;
    };
    // Lines of the given nets that cross another line or run through a
    // symbol, plus any line through the given parts.
    const tangles = (list: number[], bodies: number[]) => {
      let n = 0;
      for (const g of list) {
        for (let h = 0; h < lines.length; h++) {
          if (h === g || (h < g && list.includes(h))) continue;
          for (const a of lines[g])
            for (const b of lines[h]) if (cut(a, b)) n++;
        }
        for (let i = 0; i < c.parts.length; i++) n += through(g, i);
      }
      for (const i of bodies)
        for (let g = 0; g < lines.length; g++)
          if (!list.includes(g)) n += through(g, i);
      return n;
    };
    const all = grouped.map((_, g) => g);
    const redo = () => (lines = all.map(spans));
    // Closes gaps and straightens wires without adding a tangle.
    const tighten = () => {
      loyal = 1;
      redo();
      const strides = [0, -1, 1, -2, 2, -3, 3, -4, 4, -8, 8, -16, 16, -32, 32];
      for (let pass = 0; pass < 12; pass++) {
        let changed = false,
          knots = tangles(all, []) + clashes(),
          cost = total();
        for (const axis of ['x', 'z'] as const)
          for (const v of new Set(at.map((q) => q[axis]))) {
            // Everything beyond a line moves in together.
            const far = at.flatMap((q, i) => (q[axis] >= v ? [i] : []));
            if (far.length === n || !far.every((i) => free[i])) continue;
            for (const step of [16, 8, 4, 2, 1]) {
              const old = at.slice();
              for (const i of far)
                at[i] = { ...at[i], [axis]: at[i][axis] - step * G };
              redo();
              const s = total(),
                k = tangles(all, []) + clashes();
              if (k <= knots && s < cost - 1e-6) {
                knots = k;
                cost = s;
                changed = true;
              } else {
                old.forEach((q, i) => (at[i] = q));
                redo();
              }
            }
          }
        for (const i of movable) {
          const start = at[i],
            weigh = () =>
              (tangles(touching[i], [i]) + clash(i)) * 1000 + local(i);
          let pick = start,
            low = weigh() - 1e-6;
          for (const pose of poses[i])
            for (const dx of strides)
              for (const dz of strides) {
                at[i] = { x: start.x + dx * G, z: start.z + dz * G, ...pose };
                // Skip the lines when the place alone is already worse.
                if (local(i) >= low) continue;
                for (const g of touching[i]) lines[g] = spans(g);
                const s = weigh();
                if (s < low) {
                  low = s;
                  pick = at[i];
                }
              }
          at[i] = pick;
          for (const g of touching[i]) lines[g] = spans(g);
          if (pick !== start) changed = true;
        }
        if (!changed) break;
      }
    };
    const poses = c.parts.map((p) => {
      const turns = model(p.k) === 'board' ? [0] : [0, 90, 180, 270];
      return turns.flatMap((r) =>
        flips(p.k)
          ? [
              { r, f: false },
              { r, f: true }
            ]
          : [{ r, f: false }]
      );
    });
    const score = () => {
      const r = routed(40),
        knots = r.crossings + clashes();
      return {
        knots,
        s: knots * 1000 + r.effort * 0.4 + total()
      };
    };
    const clean = planar(c, nets(c), around);
    let kept = at.map((q) => ({ ...q })),
      best = score().s,
      fewest = Infinity,
      closest = kept,
      found = 0;
    const home = kept,
      // Without a clean drawing to find, a short search still thins them out.
      tries = clean ? 80 : 6,
      // Fewer on a big sheet, where each one takes longer.
      runs = Math.max(1, Math.min(tries, Math.round(9000 / n ** 2))),
      rounds = Math.min(16000, 1500 * movable.length);
    for (
      let run = 0;
      run < runs && found < (run < 4 && n < 12 ? 2 : 1);
      run++
    ) {
      // Start from the bench's order, or carry on from the best so far.
      const again = run > 2 && run % 2 === 1;
      (again ? closest : home).forEach((q, i) => (at[i] = { ...q }));
      loyal = run < 3 ? 1 : run % 3 ? 0.1 : 0.4;
      redo();
      let now = 0,
        low = Infinity,
        lowest = at.slice(),
        left = tangles(all, []);
      const wide = 8 + (run % 5) * 3,
        hot = again ? 8 + (run % 4) * 6 : 10 + (run % 4) * 12;
      for (let t = 0; t < rounds; t++) {
        // Free of tangles late on: tightening does the rest.
        if (!left && t > rounds * 0.6 && !clashes()) {
          low = Infinity;
          break;
        }
        const heat = hot * (1 - t / rounds) ** 3 + 0.05,
          i = movable[Math.floor(random() * movable.length)],
          reach = 1 + wide * (1 - t / rounds),
          old = at[i],
          lined = lines,
          pose =
            random() < 0.35
              ? poses[i][Math.floor(random() * poses[i].length)]
              : { r: old.r, f: old.f };
        // Swapping two parts gets past a neighbor that is in the way.
        const j =
            random() < 0.12
              ? movable[Math.floor(random() * movable.length)]
              : i,
          other = at[j];
        const nearby =
            j === i
              ? touching[i]
              : [...new Set([...touching[i], ...touching[j]])],
          bodies = j === i ? [i] : [i, j],
          weigh = () => {
            knots = tangles(nearby, bodies);
            let s = knots * 40 + local(i) * 0.5;
            if (j !== i) s += local(j) * 0.5;
            return s;
          };
        let knots = 0;
        const before = weigh(),
          untied = knots;
        if (j !== i) {
          at[i] = { ...old, x: other.x, z: other.z };
          at[j] = { ...other, x: old.x, z: old.z };
        } else
          at[i] = {
            x: old.x + Math.round((random() - 0.5) * 2 * reach) * G,
            z: old.z + Math.round((random() - 0.5) * 2 * reach) * G,
            ...pose
          };
        lines = lined.slice();
        for (const g of nearby) lines[g] = spans(g);
        const change = weigh() - before;
        if (change <= 0 || random() < Math.exp(-change / heat)) {
          now += change;
          left += knots - untied;
          if (now < low - 1e-6 && t > rounds / 2) {
            low = now;
            lowest = at.slice();
          }
        } else {
          at[i] = old;
          if (j !== i) at[j] = other;
          lines = lined;
        }
      }
      if (low < Infinity) lowest.forEach((q, i) => (at[i] = q));
      redo();
      const knots = tangles(all, []) + clashes();
      // Routing is the slow part, so only promising places are routed.
      if (knots >= fewest && knots) continue;
      fewest = knots;
      closest = at.map((q) => ({ ...q }));
      // Tangled places are only a start for the next run while clean ones exist.
      if (knots && clean) continue;
      tighten();
      const { knots: crossed, s } = score();
      if (!crossed) found++;
      if (s < best) {
        best = s;
        kept = at.map((q) => ({ ...q }));
      }
    }
    loyal = 1;
    kept.forEach((q, i) => (at[i] = q));
  };
  polish();
  // A short seeded annealing run escapes layouts where two parts would have
  // to move together, then the greedy pass settles the result.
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
  if (movable.length > 1) untangle();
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
      free[i]
        ? {
            ...p,
            sx: at[i].x - mx,
            sz: at[i].z - mz,
            sr: at[i].r,
            sf: at[i].f || undefined
          }
        : p
    )
  };
}
// The shortest tree of straight lines over some points: [x0, z0, x1, z1] each.
function web(ends: P[]) {
  const out: number[][] = [],
    near = ends.map(() => [Infinity, 0]),
    done = ends.map(() => false);
  let v = 0;
  for (let k = 1; k < ends.length; k++) {
    done[v] = true;
    let next = -1;
    for (let u = 0; u < ends.length; u++) {
      if (done[u]) continue;
      const d = Math.hypot(ends[u][0] - ends[v][0], ends[u][1] - ends[v][1]);
      if (d < near[u][0]) near[u] = [d, v];
      if (next < 0 || near[u][0] < near[next][0]) next = u;
    }
    out.push([...ends[near[next][1]], ...ends[next]]);
    v = next;
  }
  return out;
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
// Where two nets cross without joining. The wire across the sheet hops over
// the one that runs down it, which breaks under the hop.
export type Hop = { x: number; z: number };
export const hopSize = 0.2;
export type Drawing = {
  c: Circuit;
  places: Map<string, Place>;
  branches: Branch[];
  // Each branch as drawn, following its hops, and as strokes with a gap where
  // it passes under one.
  tracks: P[][];
  strokes: P[][][];
  hops: Hop[];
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
// Routes every net on the grid for the given places, shortest first. When
// wires of different nets cross, each retry takes up two nets that cross and
// lays them again, with crossings dear and the spot they fought over dearer
// each time. The state with the fewest crossings wins.
// `effort` is the length and bends of the result.
function routeSheet(c: Circuit, places: Map<string, Place>, retries = 60) {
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
      b = reach(p.k, q.r, q.f);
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
  const steps = [1, -1, W, -W];
  const dirIndex = ([x, z]: P) => (x > 0 ? 0 : x < 0 ? 1 : z > 0 ? 2 : 3);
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
  // Edge owners (horizontal from v to v+1, vertical from v to v+W), and the
  // nets that run through each node across and down the sheet.
  const hEdge = new Int32Array(N).fill(-1),
    vEdge = new Int32Array(N).fill(-1),
    rows = new Int32Array(N).fill(-1),
    cols = new Int32Array(N).fill(-1),
    // Extra cost of nodes that wires have fought over.
    sore = new Float32Array(N);
  const edge = (a: number, b: number): [Int32Array, number] =>
    Math.abs(a - b) === 1 ? [hEdge, Math.min(a, b)] : [vEdge, Math.min(a, b)];
  const trees: Map<number, number[]>[] = [],
    efforts: number[] = [],
    // Connections that found no clear path.
    stuck: number[] = [];
  const rip = (ni: number) => {
    for (const layer of [hEdge, vEdge, rows, cols])
      for (let v = 0; v < N; v++) if (layer[v] === ni) layer[v] = -1;
  };
  // How far each node lies from the straight lines that would join a net.
  // Wires that keep to lines that don't cross pass every symbol on the side
  // that keeps them apart.
  const guides: Float32Array[] = [];
  const guide = (ni: number) =>
    (guides[ni] ??= Float32Array.from(
      { length: N },
      ((lines) => (_, v) => {
        const [x, z] = toP(v);
        let d = Infinity;
        for (const [ax, az, bx, bz] of lines) {
          const ux = bx - ax,
            uz = bz - az,
            l = ux * ux + uz * uz,
            t = l
              ? Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l))
              : 0;
          d = Math.min(d, Math.hypot(x - ax - t * ux, z - az - t * uz));
        }
        return d;
      })(
        web(
          list[ni].pins.map((t) => {
            const [x, z] = pinPos(t),
              [dx, dz] = pinDir(t);
            return [x + dx * 0.4, z + dz * 0.4];
          })
        )
      )
    ));
  const connect = (ni: number, toll: number, pull = 0) => {
    const lane = pull ? guide(ni) : undefined;

    let effort = 0;
    stuck[ni] = 0;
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
        const crossing =
          (rows[v] >= 0 && rows[v] !== ni) || (cols[v] >= 0 && cols[v] !== ni);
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
          let step = 1 + near[m] * 0.6 + sore[m];
          if (lane) step += lane[m] * pull;
          if (nd !== dir) step += 2.5;
          const [along, over] =
            nd < 2 ? [rows[m], cols[m]] : [cols[m], rows[m]];
          // Never along or onto another net, and never join our own tree
          // where another net crosses it.
          if (along >= 0 && along !== ni) continue;
          if (over >= 0 && over !== ni) {
            if (tree.has(m)) continue;
            step += toll;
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
        stuck[ni]++;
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
      // What it would cost on an empty sheet, in length and bends.
      for (let st = goal; from[st] >= 0; st = from[st])
        effort += 1 + ((st ^ from[st]) & 3 ? 2.5 : 0);
      for (let st = goal; from[st] >= 0; st = from[st]) {
        const a = st >> 2,
          b = from[st] >> 2,
          [arr, e] = edge(a, b),
          layer = Math.abs(a - b) === 1 ? rows : cols;
        arr[e] = ni;
        for (const v of [a, b]) {
          layer[v] = ni;
          tree.add(v);
        }
        link(a, b);
      }
      tree.add(start);
    }
    efforts[ni] = effort;
  };
  const crossings = () => {
    const out: number[] = [];
    for (let v = 0; v < N; v++)
      if (rows[v] >= 0 && cols[v] >= 0 && rows[v] !== cols[v]) out.push(v);
    return out;
  };
  const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
  const judge = (at: number[]) => ({
    trees: trees.slice(),
    crossings: at.length + sum(stuck) * 10,
    effort: sum(efforts)
  });
  for (const ni of order) connect(ni, 3);
  let knots = crossings(),
    best = judge(knots);
  const reworked = best.crossings > 0;
  for (let k = 0; best.crossings && k < retries; k++) {
    // Alternate rounds that keep to the straight lines and rounds that don't.
    const pull = k % 24 < 12 ? 0.5 : 0;
    if (k % 12 === 0) {
      // Start over with crossings dear, or the cheap ones stay put.
      if (k < 24) sore.fill(0);
      for (const ni of order) rip(ni);
      for (const ni of order) connect(ni, 60, pull);
    } else {
      const jam = stuck.findIndex((n) => n),
        v = knots[(k * 7) % (knots.length || 1)],
        pair = knots.length
          ? [rows[v], cols[v]]
          : [jam, (jam + k) % list.length];
      if (knots.length) sore[v] += 6;
      if (k & 1) pair.reverse();
      for (const ni of pair) rip(ni);
      for (const ni of pair) connect(ni, 60, pull);
    }
    knots = crossings();
    const now = judge(knots);
    if (
      now.crossings < best.crossings ||
      (now.crossings === best.crossings && now.effort < best.effort)
    )
      best = now;
  }
  if (reworked && !best.crossings) {
    // Once clear, lay each net again by the shortest clear way: it drops the
    // steps left from following a slanted line.
    sore.fill(0);
    for (let turn = 0; turn < 2; turn++)
      for (const ni of order) {
        rip(ni);
        connect(ni, 1e4);
      }
    const now = judge(crossings());
    if (!now.crossings && now.effort < best.effort) best = now;
  }
  return {
    list,
    netOf,
    trees: best.trees,
    crossings: best.crossings,
    effort: best.effort,
    node,
    toP,
    pinPos,
    frame: [x0, z0, x1, z1] as [number, number, number, number]
  };
}
function draw(c: Circuit): Drawing {
  const places = new Map(c.parts.map((p) => [p.id, placeOf(p)]));
  const { list, netOf, trees, node, toP, pinPos, frame } = routeSheet(
    c,
    places
  );
  let [x0, z0, x1, z1] = frame;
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
    // A transistor's terminal letters stand outside its circle.
    if (model(p.k) === 'npn')
      for (const at of [
        [0.72, -1.05],
        [0.72, 1.05],
        [-1.05, -0.22]
      ] as P[]) {
        const [x, z] = turn(mirror(at, q.f), q.r);
        taken.push([
          q.x + x - 0.1,
          q.z + z - 0.13,
          q.x + x + 0.1,
          q.z + z + 0.13
        ]);
      }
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
    ...lines(branches),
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
// Finds the crossings and draws the hops. Two nets only ever cross at right
// angles, one straight across and one straight down.
function lines(
  branches: Branch[]
): Pick<Drawing, 'tracks' | 'strokes' | 'hops'> {
  const runs = branches.flatMap((b, i) =>
      b.pts.slice(1).map((q, k) => ({ i, k, net: b.net, p: b.pts[k], q }))
    ),
    hops = new Map<string, Hop>(),
    over = new Map<string, number[]>(),
    under = new Map<string, number[]>(),
    note = (m: Map<string, number[]>, key: string, v: number) =>
      m.set(key, [...(m.get(key) || []), v]);
  const within = (v: number, a: number, b: number) =>
    v > Math.min(a, b) - 1e-6 && v < Math.max(a, b) + 1e-6;
  for (const h of runs) {
    if (h.p[1] !== h.q[1] || h.p[0] === h.q[0]) continue;
    for (const v of runs) {
      const x = v.p[0],
        z = h.p[1];
      if (
        v.net === h.net ||
        v.q[0] !== x ||
        v.p[1] === v.q[1] ||
        !within(x, h.p[0], h.q[0]) ||
        !within(z, v.p[1], v.q[1])
      )
        continue;
      hops.set(x + ',' + z, { x, z });
      note(over, h.i + ':' + h.k, x);
      note(under, v.i + ':' + v.k, z);
    }
  }
  const tracks: P[][] = [],
    strokes: P[][][] = [],
    r = hopSize;
  branches.forEach((b, i) => {
    const track: P[] = [b.pts[0]],
      parts: P[][] = [[b.pts[0]]];
    for (let k = 1; k < b.pts.length; k++) {
      const p = b.pts[k - 1],
        q = b.pts[k],
        key = i + ':' + (k - 1),
        sx = Math.sign(q[0] - p[0]),
        sz = Math.sign(q[1] - p[1]);
      const add = (a: P) => {
        track.push(a);
        parts.at(-1)!.push(a);
      };
      for (const x of [...new Set(over.get(key))].sort((u, v) => (u - v) * sx))
        for (let s = 0; s <= 12; s++) {
          const a = (Math.PI * s) / 12;
          add([x - sx * r * Math.cos(a), p[1] - r * Math.sin(a)]);
        }
      for (const z of [...new Set(under.get(key))].sort(
        (u, v) => (u - v) * sz
      )) {
        // The gap sits where the hop's crown passes, a hop's height up.
        const crown = z - r,
          a: P = [p[0], crown - sz * 0.13],
          c: P = [p[0], crown + sz * 0.13];
        add(a);
        track.push(c);
        parts.push([c]);
      }
      add(q);
    }
    tracks.push(track);
    strokes.push(parts);
  });
  return { tracks, strokes, hops: [...hops.values()] };
}
const lifts = new WeakMap<Drawing, Map<number, Drawing>>();
// The sheet with wire `i` lifted off: the stretches only it used are gone and
// everything else stays where it is.
export function without(d: Drawing, i: number): Drawing {
  let mine = lifts.get(d);
  if (!mine) lifts.set(d, (mine = new Map()));
  let out = mine.get(i);
  if (!out) mine.set(i, (out = unhook(d, i)));
  return out;
}
function unhook(d: Drawing, i: number): Drawing {
  const own = d.branches.find((b) => b.wires.some(([w]) => w === i))?.net,
    branches = d.branches
      .filter((b) => !b.wires.length || b.wires.some(([w]) => w !== i))
      .map((b) => ({ ...b, wires: b.wires.filter(([w]) => w !== i) })),
    rest = branches.filter((b) => b.net === own);
  // Stretches that touch must still belong to one net. When the wire was what
  // joined two nets on a shared stretch, the sheet is drawn anew.
  const wires = d.c.wires.map((w, j) => (j === i ? { ...w, b: w.a } : w)),
    group = new Map<number, number>();
  nets({ ...d.c, wires }).forEach((net, g) =>
    net.wires.forEach((w) => group.set(w, g))
  );
  const at = new Map<string, number>();
  let mixed = false,
    spread = true;
  while (spread && !mixed) {
    spread = false;
    for (const b of rest) {
      const ends = [b.pts[0].join(), b.pts.at(-1)!.join()],
        ids = new Set([
          ...b.wires.map(([w]) => group.get(w)!),
          ...ends.flatMap((e) => at.get(e) ?? [])
        ]);
      if (ids.size > 1) mixed = true;
      for (const g of ids)
        for (const e of ends)
          if (!at.has(e)) {
            at.set(e, g);
            spread = true;
          }
    }
  }
  if (mixed) return draw({ ...d.c, wires });
  const pins = new Set(
      d.c.parts.flatMap((p) =>
        symbol(p.k).pins.map((_, j) =>
          pinAt(p.k, d.places.get(p.id)!, j).join()
        )
      )
    ),
    ends = (list: Branch[], q: string) =>
      list.reduce(
        (s, b) => s + +(b.pts[0].join() === q) + +(b.pts.at(-1)!.join() === q),
        +pins.has(q)
      );
  return {
    ...d,
    branches,
    ...lines(branches),
    dots: d.dots.filter((q) => {
      const key = q.join();
      return ends(branches, key) >= 3;
    }),
    wirePaths: d.wirePaths.map((w, j) => (j === i ? [] : w))
  };
}
// A wire's path from its fixed terminal, with the other end moved to `to`.
// The last corner slides along, so the wire stays square and keeps its shape.
export function stretch(path: P[], to: P): P[] {
  const out = path.map((p): P => [...p]),
    n = out.length - 1;
  if (n < 1) return simplify([out[0], [to[0], out[0][1]], to]);
  const flat = out[n][1] === out[n - 1][1];
  if (n === 1) {
    // A straight wire steps halfway along.
    const [p, q] = path,
      mid = flat ? (p[0] + to[0]) / 2 : (p[1] + to[1]) / 2;
    return simplify(
      q[0] === to[0] && q[1] === to[1]
        ? out
        : flat
          ? [p, [mid, p[1]], [mid, to[1]], to]
          : [p, [p[0], mid], [to[0], mid], to]
    );
  }
  out[n] = to;
  out[n - 1] = flat ? [out[n - 1][0], to[1]] : [to[0], out[n - 1][1]];
  return simplify(out);
}
