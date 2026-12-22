// Schematic geometry, tidy placement and orthogonal routing.
// Units are scene units on a 0.5 grid; x is right and z is down the sheet.
// Rotation r (degrees) turns a symbol counterclockwise, as on the bench:
// x' = x cos r + z sin r, z' = −x sin r + z cos r.
// A flipped symbol is mirrored top to bottom before it is turned.
import { catalog, fmt, model, type Circuit, type Item } from './config.ts';
import { embed, planar } from './planar.ts';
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
// Fewest bends for an orthogonal path over v that leaves along d and arrives
// against the outward direction e.
function bends(
  vx: number,
  vz: number,
  dx: number,
  dz: number,
  ex: number,
  ez: number
) {
  const ahead = vx * dx + vz * dz,
    across = vx * dz - vz * dx;
  if (dx === -ex && dz === -ez)
    return Math.abs(across) < 1e-6 && ahead > 0 ? 0 : ahead > 0 ? 2 : 4;
  if (dx === ex && dz === ez) return Math.abs(across) < 1e-6 ? 4 : 2;
  return ahead > 0 && vx * ex + vz * ez < 0 ? 1 : 3;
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
  const homeX = Float64Array.from(c.parts, (p) => p.x * scale),
    homeZ = Float64Array.from(c.parts, (p) => p.z * scale);
  // Every pose of each symbol. A pose is twice its quarter turns, plus one
  // when mirrored.
  const forms = c.parts.map((p) =>
    [0, 1, 2, 3, 4, 5, 6, 7].map((q) => lie(p.k, (q >> 1) * 90, !!(q & 1)))
  );
  const stands = forms.map((_, i) =>
    [0, 1, 2, 3].map((r) => upright(c.parts[i].k, r * 90))
  );
  const labelWidth = c.parts.map((p) => caption(p).length * 0.22 + 0.4);
  // Terminals and their outward directions, listed by part, pose and pin.
  const count = forms.map((f) => f[0].pins.length),
    base: number[] = [];
  let size = 0;
  for (const k of count) {
    base.push(size);
    size += k * 8;
  }
  const pinX = new Float64Array(size),
    pinZ = new Float64Array(size),
    outX = new Float64Array(size),
    outZ = new Float64Array(size);
  forms.forEach((f, i) =>
    f.forEach((s, q) =>
      s.pins.forEach((p, j) => {
        const at = base[i] + q * count[i] + j;
        pinX[at] = p[0];
        pinZ[at] = p[1];
        outX[at] = s.out[j][0];
        outZ[at] = s.out[j][1];
      })
    )
  );
  // Where every part is now, with the room its symbol, pins and label take:
  // beside upright parts, above the rest. Searches try many thousands of
  // places, so all of this lives in flat arrays.
  const X = new Float64Array(n),
    Z = new Float64Array(n),
    pose = new Uint8Array(n),
    room = new Float64Array(n * 4);
  const put = (i: number, x: number, z: number, q: number) => {
    const b = forms[i][q].box,
      k = i * 4;
    X[i] = x;
    Z[i] = z;
    pose[i] = q;
    if (stands[i][q >> 1]) {
      room[k] = x + b[0] - 0.5;
      room[k + 1] = z + b[1] - 0.5;
      room[k + 2] = x + b[2] + 0.3 + labelWidth[i];
      room[k + 3] = z + b[3] + 0.5;
    } else {
      room[k] = x + b[0] - 0.75;
      room[k + 1] = z + b[1] - 1;
      room[k + 2] = x + b[2] + 0.75;
      room[k + 3] = z + b[3] + 0.75;
    }
  };
  type Spots = [Float64Array, Float64Array, Uint8Array];
  const save = (): Spots => [X.slice(), Z.slice(), pose.slice()],
    load = ([x, z, q]: Spots) => {
      for (let i = 0; i < n; i++) put(i, x[i], z[i], q[i]);
    };
  c.parts.forEach((p, i) => {
    const q = free[i]
      ? {
          x: snap(homeX[i]),
          z: snap(homeZ[i]),
          r: model(p.k) === 'board' ? 0 : quarter(p.r),
          f: false
        }
      : placeOf(p);
    put(i, q.x, q.z, q.r / 45 + (q.f ? 1 : 0));
  });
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
  const turnsOf = (l: [number, number, number, number]) => {
    const a = l[0],
      b = l[2],
      p = base[a] + pose[a] * count[a] + l[1],
      q = base[b] + pose[b] * count[b] + l[3];
    return bends(
      X[b] + pinX[q] - (X[a] + pinX[p]),
      Z[b] + pinZ[q] - (Z[a] + pinZ[p]),
      outX[p],
      outZ[p],
      outX[q],
      outZ[q]
    );
  };
  const wireCost = (l: [number, number, number, number]) => {
    const a = l[0],
      b = l[2],
      p = base[a] + pose[a] * count[a] + l[1],
      q = base[b] + pose[b] * count[b] + l[3];
    return (
      turnsOf(l) * 2 +
      (Math.abs(X[a] + pinX[p] - (X[b] + pinX[q])) +
        Math.abs(Z[a] + pinZ[p] - (Z[b] + pinZ[q]))) *
        0.2
    );
  };
  // How each pair stands on the bench, as the rules that apply to it.
  const ROW = 1,
    RIGHT = 2,
    LEFT = 4,
    BELOW = 8,
    ABOVE = 16,
    STACKED = 32,
    LEVEL = 64;
  const rules = new Uint8Array(n * n);
  c.parts.forEach((P, i) =>
    c.parts.forEach((Q, j) => {
      const bx = Math.abs(Q.x - P.x),
        bz = Math.abs(Q.z - P.z);
      rules[i * n + j] =
        (Math.abs(P.z - Q.z) < 1.5 && Math.abs(P.x - Q.x) > 1.5 ? ROW : 0) |
        (P.x + 1.5 < Q.x ? RIGHT : 0) |
        (Q.x + 1.5 < P.x ? LEFT : 0) |
        (P.z + 1.5 < Q.z ? BELOW : 0) |
        (Q.z + 1.5 < P.z ? ABOVE : 0) |
        (bz > 2 * bx && bz > 2 ? STACKED : 0) |
        (bx > 2 * bz && bx > 2 ? LEVEL : 0);
    })
  );
  // How much the bench's order counts. It gives way to a drawing without
  // crossings.
  let loyal = 1;
  const pairCost = (i: number, j: number) => {
    const a = i * 4,
      b = j * 4;
    let cost = 0;
    const ox = Math.min(room[a + 2], room[b + 2]) - Math.max(room[a], room[b]);
    if (ox > 0) {
      const oz =
        Math.min(room[a + 3], room[b + 3]) - Math.max(room[a + 1], room[b + 1]);
      if (oz > 0) cost += 100 + ox * oz * 10;
    }
    const rule = rules[i * n + j];
    if (!rule) return cost;
    const dx = X[j] - X[i],
      dz = Z[j] - Z[i];
    // Neighbors in a row on the bench never end up one above the other.
    if (rule & ROW && dx === 0) cost += 30 * loyal;
    if ((rule & RIGHT && dx < 0) || (rule & LEFT && dx > 0)) cost += 30 * loyal;
    if ((rule & BELOW && dz < 0) || (rule & ABOVE && dz > 0))
      cost += 30 * loyal;
    // Parts stacked on the bench stay stacked; parts side by side stay so.
    if (rule & (STACKED | LEVEL)) {
      const sx = Math.abs(dx),
        sz = Math.abs(dz);
      if (rule & STACKED ? sx > sz : sz > sx) cost += 10 * loyal;
    }
    return cost;
  };
  const astray = (i: number) =>
    (Math.abs(X[i] - homeX[i]) + Math.abs(Z[i] - homeZ[i])) * 0.04;
  // What part i adds to the cost, and the cost of the whole sheet. No term is
  // negative, so both give up once they reach `stop`.
  const local = (i: number, stop = Infinity) => {
    let s = 0;
    for (const l of mine[i]) s += wireCost(l);
    for (let j = 0; j < n; j++) {
      if (s >= stop) return s;
      if (j !== i) s += pairCost(i, j);
    }
    return s + astray(i);
  };
  const total = (stop = Infinity) => {
    let s = 0;
    for (const l of links) s += wireCost(l);
    for (let i = 0; i < n; i++) {
      if (s >= stop) return s;
      for (let j = i + 1; j < n; j++) s += pairCost(i, j);
      s += astray(i);
    }
    return s;
  };
  const span = 6;
  const sweep = c.parts
    .map((_, i) => i)
    .sort((a, b) => c.parts[a].x - c.parts[b].x);
  const upturned = c.parts.map((p) =>
    model(p.k) === 'board' ? [0] : [0, 2, 4, 6]
  );
  const polish = () => {
    for (let pass = 0; pass < 8; pass++) {
      let moved = false;
      for (const i of sweep) {
        if (!free[i]) continue;
        const x = X[i],
          z = Z[i],
          q0 = pose[i];
        let bx = x,
          bz = z,
          bq = q0,
          score = local(i) - 1e-6;
        for (const q of upturned[i])
          for (let dx = -span; dx <= span; dx++)
            for (let dz = -span; dz <= span; dz++) {
              put(i, x + dx * G, z + dz * G, q);
              const s = local(i, score);
              if (s < score) {
                score = s;
                bx = X[i];
                bz = Z[i];
                bq = q;
              }
            }
        put(i, bx, bz, bq);
        if (bx !== x || bz !== z || bq !== q0) moved = true;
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
            if (!turnsOf(l)) group.push(other);
          }
        const key = [...group].sort((a, b) => a - b).join();
        if (group.length < 2 || group.length === n || tried.has(key)) continue;
        tried.add(key);
        const start = group.map((g) => [X[g], Z[g]]);
        const slide = (dx: number, dz: number) =>
          group.forEach((g, k) =>
            put(g, start[k][0] + dx * G, start[k][1] + dz * G, pose[g])
          );
        let best = [0, 0],
          score = total() - 1e-6;
        for (let dx = -span; dx <= span; dx++)
          for (let dz = -span; dz <= span; dz++) {
            slide(dx, dz);
            const s = total(score);
            if (s < score) {
              score = s;
              best = [dx, dz];
            }
          }
        slide(best[0], best[1]);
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
  // without crossings can be drawn so with straight lines. The search starts
  // from such a drawing, and the router judges each candidate. Every loop is
  // bounded by a count, never by a clock, so a circuit always gets the same
  // sheet.
  const untangle = () => {
    const routed = (retries: number) =>
      routeSheet(
        c,
        new Map(
          c.parts.map((p, i) => [
            p.id,
            { x: X[i], z: Z[i], r: (pose[i] >> 1) * 90, f: !!(pose[i] & 1) }
          ])
        ),
        retries
      );
    // A symbol on top of another hides a crossing instead of avoiding it, so
    // it counts as one.
    const clash = (i: number) => {
      const a = forms[i][pose[i]].box;
      let k = 0;
      for (let j = 0; j < n; j++) {
        if (j === i || !(free[i] || free[j])) continue;
        const b = forms[j][pose[j]].box,
          dx = X[j] - X[i],
          dz = Z[j] - Z[i];
        if (
          a[0] < b[2] + dx &&
          b[0] + dx < a[2] &&
          a[1] < b[3] + dz &&
          b[1] + dz < a[3]
        )
          k++;
      }
      return k;
    };
    const clashes = () => {
      let k = 0;
      for (let i = 0; i < n; i++) k += clash(i);
      return k / 2;
    };
    if (!routed(0).crossings && !clashes()) return;
    const grouped = nets(c).map((net) =>
        net.pins.map((t) => {
          const [id, j] = t.split('.');
          return [index.get(id)!, +j] as const;
        })
      ),
      m = grouped.length,
      all = grouped.map((_, g) => g);
    const parts = grouped.map((g) => new Set(g.map((q) => q[0])));
    const touching = c.parts.map((_, i) => all.filter((g) => parts[g].has(i)));
    const owner = c.parts.map((p, i) =>
      catalog[p.k].pins.map((_, j) =>
        grouped.findIndex((g) => g.some(([q, k]) => q === i && k === j))
      )
    );
    // Each net as the shortest tree over points just outside its terminals:
    // lines from `from[g]` up to `from[g + 1]`, four numbers each.
    const from = [0];
    for (const g of grouped) from.push(from.at(-1)! + g.length - 1);
    const line = new Float64Array(from[m] * 4),
      most = Math.max(...grouped.map((g) => g.length)),
      endX = new Float64Array(most),
      endZ = new Float64Array(most),
      reached = new Uint8Array(most),
      gap = new Float64Array(most),
      via = new Uint16Array(most);
    const string = (g: number) => {
      const pins = grouped[g],
        k = pins.length;
      for (let e = 0; e < k; e++) {
        const i = pins[e][0],
          p = base[i] + pose[i] * count[i] + pins[e][1];
        endX[e] = X[i] + pinX[p] + outX[p] * 0.4;
        endZ[e] = Z[i] + pinZ[p] + outZ[p] * 0.4;
        reached[e] = 0;
        gap[e] = Infinity;
      }
      let v = 0,
        w = from[g] * 4;
      for (let e = 1; e < k; e++) {
        reached[v] = 1;
        let next = -1;
        for (let u = 0; u < k; u++) {
          if (reached[u]) continue;
          const dx = endX[u] - endX[v],
            dz = endZ[u] - endZ[v],
            d = dx * dx + dz * dz;
          if (d < gap[u]) {
            gap[u] = d;
            via[u] = v;
          }
          if (next < 0 || gap[u] < gap[next]) next = u;
        }
        line[w++] = endX[via[next]];
        line[w++] = endZ[via[next]];
        line[w++] = endX[next];
        line[w++] = endZ[next];
        v = next;
      }
    };
    const redo = () => all.forEach(string);
    // Lines of net g that cross or crowd a line of net h.
    const between = (g: number, h: number) => {
      let k = 0;
      for (let a = from[g] * 4; a < from[g + 1] * 4; a += 4)
        for (let b = from[h] * 4; b < from[h + 1] * 4; b += 4)
          if (
            crowds(
              line[a],
              line[a + 1],
              line[a + 2],
              line[a + 3],
              line[b],
              line[b + 1],
              line[b + 2],
              line[b + 3]
            )
          )
            k++;
      return k;
    };
    // Places where net g runs through symbol i or a terminal it doesn't own.
    const through = (g: number, i: number) => {
      const x = X[i],
        z = Z[i],
        { box, half } = forms[i][pose[i]],
        [hx, hz] = half,
        x0 = x + box[0] - 0.8,
        z0 = z + box[1] - 0.8,
        x1 = x + box[2] + 0.8,
        z1 = z + box[3] + 0.8,
        p0 = base[i] + pose[i] * count[i],
        mine = owner[i];
      let k = 0;
      for (let a = from[g] * 4; a < from[g + 1] * 4; a += 4) {
        const ax = line[a],
          az = line[a + 1],
          bx = line[a + 2],
          bz = line[a + 3];
        if (
          (ax < x0 && bx < x0) ||
          (ax > x1 && bx > x1) ||
          (az < z0 && bz < z0) ||
          (az > z1 && bz > z1)
        )
          continue;
        if (
          crosses(ax, az, bx, bz, x - hx, z - hz, x + hx, z + hz) ||
          crosses(ax, az, bx, bz, x - hx, z + hz, x + hx, z - hz)
        )
          k++;
        // Every terminal reaches out of the body and blocks other nets.
        for (let j = 0; j < mine.length; j++) {
          if (mine[j] === g) continue;
          const px = x + pinX[p0 + j],
            pz = z + pinZ[p0 + j],
            ox = outX[p0 + j],
            oz = outZ[p0 + j];
          if (
            crowds(
              ax,
              az,
              bx,
              bz,
              px - ox,
              pz - oz,
              px + ox * 0.35,
              pz + oz * 0.35
            )
          )
            k++;
        }
      }
      return k;
    };
    // Tangles of the given nets with every other net and symbol, plus those of
    // any net with the given parts. Gives up beyond `most`.
    const listed = new Uint8Array(m);
    const tangles = (list: number[], bodies: number[], most = Infinity) => {
      let k = 0;
      for (const g of list) listed[g] = 1;
      count: {
        for (const g of list) {
          for (let h = 0; h < m; h++)
            if (h !== g && !(h < g && listed[h])) k += between(g, h);
          if (k > most) break count;
          for (let i = 0; i < n; i++) k += through(g, i);
          if (k > most) break count;
        }
        for (const i of bodies)
          for (let g = 0; g < m; g++) if (!listed[g]) k += through(g, i);
      }
      for (const g of list) listed[g] = 0;
      return k;
    };
    // Closes gaps and straightens wires without adding a tangle.
    const tighten = () => {
      loyal = 1;
      redo();
      const strides = [0, -1, 1, -2, 2, -3, 3, -4, 4, -8, 8, -16, 16, -32, 32];
      for (let pass = 0; pass < 12; pass++) {
        let changed = false,
          knots = tangles(all, []) + clashes(),
          cost = total();
        for (const axis of [X, Z])
          for (const v of new Set(axis)) {
            // Everything beyond a line moves in together.
            const far: number[] = [];
            for (let i = 0; i < n; i++) if (axis[i] >= v) far.push(i);
            if (far.length === n || !far.every((i) => free[i])) continue;
            const shift = (d: number) => {
              for (const i of far)
                put(
                  i,
                  axis === X ? X[i] + d : X[i],
                  axis === Z ? Z[i] + d : Z[i],
                  pose[i]
                );
            };
            for (const step of [16, 8, 4, 2, 1]) {
              shift(-step * G);
              const s = total(cost - 1e-6);
              if (s < cost - 1e-6) {
                redo();
                const k = clashes() + tangles(all, [], knots);
                if (k <= knots) {
                  knots = k;
                  cost = s;
                  changed = true;
                  continue;
                }
              }
              shift(step * G);
            }
          }
        redo();
        for (const i of movable) {
          const x = X[i],
            z = Z[i],
            q0 = pose[i];
          let bx = x,
            bz = z,
            bq = q0,
            low =
              (tangles(touching[i], [i]) + clash(i)) * 1000 + local(i) - 1e-6;
          for (const q of poses[i])
            for (const dx of strides)
              for (const dz of strides) {
                put(i, x + dx * G, z + dz * G, q);
                // Skip the lines when the place alone is already worse.
                const s = local(i, low);
                if (s >= low) continue;
                const spare = (low - s) / 1000,
                  k = clash(i);
                if (k > spare) continue;
                for (const g of touching[i]) string(g);
                const t = (tangles(touching[i], [i], spare - k) + k) * 1000 + s;
                if (t < low) {
                  low = t;
                  bx = X[i];
                  bz = Z[i];
                  bq = q;
                }
              }
          put(i, bx, bz, bq);
          for (const g of touching[i]) string(g);
          if (bx !== x || bz !== z || bq !== q0) changed = true;
        }
        if (!changed) break;
      }
    };
    const poses = c.parts.map((p, i) =>
      upturned[i].flatMap((q) => (flips(p.k) ? [q, q + 1] : [q]))
    );
    const score = () => {
      const r = routed(40),
        knots = r.crossings + clashes();
      return {
        knots,
        s: knots * 1000 + r.effort * 0.4 + total()
      };
    };
    const least = fewest(c),
      clean = !least;
    let kept = save(),
      { knots: worst, s: best } = score(),
      fewestKnots = Infinity,
      closest = kept,
      found = 0;
    // The plane drawing itself, turned and mirrored to suit the bench best.
    const plan =
      clean && free.every(Boolean) ? embed(c, nets(c), around) : undefined;
    const drawn = (scale: number) => {
      let area = 0;
      for (let i = 0; i < n; i++)
        area +=
          (room[i * 4 + 2] - room[i * 4]) * (room[i * 4 + 3] - room[i * 4 + 1]);
      const size = Math.sqrt(area) * scale;
      let low = Infinity,
        pick = save();
      loyal = 0.4;
      for (let way = 0; way < 32; way++) {
        const a = ((way >> 1) * Math.PI) / 8,
          s = way & 1 ? -1 : 1,
          spot = ([x, z]: number[]) => [
            (x * Math.cos(a) - z * s * Math.sin(a)) * size,
            (x * Math.sin(a) + z * s * Math.cos(a)) * size
          ];
        const goals = plan!.nets.map(spot);
        for (const i of movable) {
          const [x, z] = spot(plan!.parts[i]).map(snap);
          let near = Infinity,
            turned = 0;
          for (const q of poses[i]) {
            let d = 0;
            owner[i].forEach((g, j) => {
              if (g < 0) return;
              const p = base[i] + q * count[i] + j;
              d += Math.hypot(
                x + pinX[p] + outX[p] - goals[g][0],
                z + pinZ[p] + outZ[p] - goals[g][1]
              );
            });
            if (d < near - 1e-9) {
              near = d;
              turned = q;
            }
          }
          put(i, x, z, turned);
        }
        redo();
        const cost = (tangles(all, []) + clashes()) * 40 + total() * 0.5;
        if (cost < low) {
          low = cost;
          pick = save();
        }
      }
      return pick;
    };
    // Sizes to draw it at and how much heat to give each, tried twice over.
    const sizes = [
        [1.5, 8],
        [2, 8],
        [1, 20],
        [2.5, 8],
        [1.25, 20],
        [3, 20]
      ],
      leads = plan ? sizes.length * 2 : 0;
    const home = kept,
      // Without a clean drawing to find, a short search still thins them out.
      tries = clean ? 80 : 6,
      // Fewer on a big sheet, where each one takes longer.
      runs = Math.max(1, Math.min(tries, Math.round(9000 / n ** 2)));
    // A small sheet has time for a second drawing to choose from.
    const enough = n < 12 ? 2 : 1;
    // Tangles between each two nets and of each net with each symbol, kept as
    // parts move so that only what a move touches is counted again.
    const pairs = new Uint16Array(m * m),
      bodied = new Uint16Array(m * n),
      newPairs = new Uint16Array(m * m),
      newBodied = new Uint16Array(m * n),
      undo = new Float64Array(line.length);
    for (
      let go = 0;
      go < leads + runs && (plan ? found < enough : worst > least);
      go++
    ) {
      // Start from the plane drawing, wider each time. Then from the bench's
      // order, or carry on from the best so far.
      const lead = go < leads,
        run = go - leads,
        again = !lead && run > 2 && run % 2 === 1;
      const [size, warmth] = sizes[go % sizes.length];
      if (lead) load(drawn(size));
      else load(again ? closest : home);
      loyal = lead ? 0.1 : run < 3 ? 1 : run % 3 ? 0.1 : 0.4;
      const rounds = Math.min(lead ? 6000 : 16000, 1500 * movable.length);
      redo();
      let left = 0;
      for (let g = 0; g < m; g++) {
        for (let h = g + 1; h < m; h++)
          left += pairs[g * m + h] = pairs[h * m + g] = between(g, h);
        for (let i = 0; i < n; i++) left += bodied[g * n + i] = through(g, i);
      }
      let now = 0,
        low = Infinity,
        lowest = save();
      const wide = lead ? 8 : 8 + (run % 5) * 3,
        hot = lead ? warmth : again ? 8 + (run % 4) * 6 : 10 + (run % 4) * 12;
      for (let t = 0; t < rounds; t++) {
        // Free of tangles late on: tightening does the rest.
        if (!left && t > rounds * 0.05 && !clashes()) {
          low = Infinity;
          break;
        }
        const heat = hot * (1 - t / rounds) ** 3 + 0.05,
          i = movable[Math.floor(random() * movable.length)],
          reach = 1 + wide * (1 - t / rounds),
          ix = X[i],
          iz = Z[i],
          iq = pose[i],
          q =
            random() < 0.35
              ? poses[i][Math.floor(random() * poses[i].length)]
              : iq;
        // Swapping two parts gets past a neighbor that is in the way.
        const j =
            random() < 0.12
              ? movable[Math.floor(random() * movable.length)]
              : i,
          swap = j !== i,
          jx = X[j],
          jz = Z[j],
          jq = pose[j];
        const nearby = swap
          ? [...new Set([...touching[i], ...touching[j]])]
          : touching[i];
        let knots = 0;
        for (const g of nearby) listed[g] = 1;
        for (const g of nearby) {
          for (let h = 0; h < m; h++)
            if (h !== g && !(h < g && listed[h])) knots += pairs[g * m + h];
          for (let p = 0; p < n; p++) knots += bodied[g * n + p];
        }
        for (let g = 0; g < m; g++)
          if (!listed[g])
            knots += bodied[g * n + i] + (swap ? bodied[g * n + j] : 0);
        const untied = knots;
        let before = knots * 40 + local(i) * 0.5;
        if (swap) before += local(j) * 0.5;
        if (swap) {
          put(i, jx, jz, iq);
          put(j, ix, iz, jq);
        } else {
          const x = ix + Math.round((random() - 0.5) * 2 * reach) * G;
          put(i, x, iz + Math.round((random() - 0.5) * 2 * reach) * G, q);
        }
        const near = local(i) * 0.5,
          far = swap ? local(j) * 0.5 : 0;
        // The move is judged as tangles are counted, so a bad one stops early.
        let change = 0,
          luck = -1;
        const passes = () => {
          change = knots * 40 + near + far - before;
          if (change <= 0) return true;
          if (luck < 0) luck = random();
          return luck < Math.exp(-change / heat);
        };
        knots = 0;
        let ok = passes();
        if (ok) {
          for (const g of nearby) {
            for (let a = from[g] * 4; a < from[g + 1] * 4; a++)
              undo[a] = line[a];
            string(g);
          }
          count: {
            for (const g of nearby) {
              const start = knots;
              for (let h = 0; h < m; h++)
                if (h !== g && !(h < g && listed[h]))
                  knots += newPairs[g * m + h] = between(g, h);
              if (knots > start && !(ok = passes())) break count;
              const middle = knots;
              for (let p = 0; p < n; p++)
                knots += newBodied[g * n + p] = through(g, p);
              if (knots > middle && !(ok = passes())) break count;
            }
            const start = knots;
            for (let g = 0; g < m; g++) {
              if (listed[g]) continue;
              knots += newBodied[g * n + i] = through(g, i);
              if (swap) knots += newBodied[g * n + j] = through(g, j);
            }
            if (knots > start) ok = passes();
          }
          if (!ok)
            for (const g of nearby)
              for (let a = from[g] * 4; a < from[g + 1] * 4; a++)
                line[a] = undo[a];
        }
        if (ok) {
          for (const g of nearby) {
            for (let h = 0; h < m; h++)
              if (h !== g && !(h < g && listed[h]))
                pairs[g * m + h] = pairs[h * m + g] = newPairs[g * m + h];
            for (let p = 0; p < n; p++)
              bodied[g * n + p] = newBodied[g * n + p];
          }
          for (let g = 0; g < m; g++) {
            if (listed[g]) continue;
            bodied[g * n + i] = newBodied[g * n + i];
            if (swap) bodied[g * n + j] = newBodied[g * n + j];
          }
          now += change;
          left += knots - untied;
          if (now < low - 1e-6 && t > rounds / 2) {
            low = now;
            lowest[0].set(X);
            lowest[1].set(Z);
            lowest[2].set(pose);
          }
        } else {
          put(i, ix, iz, iq);
          if (swap) put(j, jx, jz, jq);
        }
        for (const g of nearby) listed[g] = 0;
      }
      if (low < Infinity) load(lowest);
      redo();
      const knots = tangles(all, []) + clashes();
      // Routing is the slow part, so only promising places are routed.
      if (knots >= fewestKnots && knots) continue;
      fewestKnots = knots;
      closest = save();
      // Tangled places are only a start for the next run while clean ones exist.
      if (knots && clean) continue;
      tighten();
      const { knots: crossed, s } = score();
      if (!crossed) found++;
      if (crossed < worst || (crossed === worst && s < best)) {
        worst = crossed;
        best = s;
        kept = save();
      }
    }
    loyal = 1;
    load(kept);
  };
  polish();
  // A short seeded annealing run escapes layouts where two parts would have
  // to move together, then the greedy pass settles the result.
  if (movable.length > 1) {
    let now = total(),
      best = now;
    const keepAt = save(),
      rounds = 4000;
    for (let t = 0; t < rounds; t++) {
      const heat = 3 * (1 - t / rounds) + 0.05,
        i = movable[Math.floor(random() * movable.length)],
        x = X[i],
        z = Z[i],
        q = pose[i],
        nx = x + Math.round((random() - 0.5) * 12) * G,
        nz = z + Math.round((random() - 0.5) * 12) * G;
      put(
        i,
        nx,
        nz,
        upturned[i].length === 1
          ? 0
          : random() < 0.3
            ? Math.floor(random() * 4) * 2
            : q
      );
      const next = total();
      if (next <= now || random() < Math.exp((now - next) / heat)) {
        now = next;
        if (now < best - 1e-6) {
          best = now;
          keepAt[0].set(X);
          keepAt[1].set(Z);
          keepAt[2].set(pose);
        }
      } else put(i, x, z, q);
    }
    load(keepAt);
    polish();
  }
  if (movable.length > 1) untangle();
  // Center a fully tidied sheet on the origin.
  let mx = 0,
    mz = 0;
  if (free.every(Boolean)) {
    const side = (k: number) => room.filter((_, i) => i % 4 === k);
    mx = snap((Math.min(...side(0)) + Math.max(...side(2))) / 2);
    mz = snap((Math.min(...side(1)) + Math.max(...side(3))) / 2);
  }
  return {
    ...c,
    parts: c.parts.map((p, i) =>
      free[i]
        ? {
            ...p,
            sx: X[i] - mx,
            sz: Z[i] - mz,
            sr: (pose[i] >> 1) * 90,
            sf: pose[i] & 1 ? true : undefined
          }
        : p
    )
  };
}
// Whether two lines cross, given as end points.
function crosses(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
) {
  if (
    (ax < cx && ax < dx && bx < cx && bx < dx) ||
    (ax > cx && ax > dx && bx > cx && bx > dx) ||
    (az < cz && az < dz && bz < cz && bz < dz) ||
    (az > cz && az > dz && bz > cz && bz > dz)
  )
    return false;
  const ux = bx - ax,
    uz = bz - az,
    vx = dx - cx,
    vz = dz - cz;
  return (
    (ux * (cz - az) - uz * (cx - ax)) * (ux * (dz - az) - uz * (dx - ax)) <=
      0 &&
    (vx * (az - cz) - vz * (ax - cx)) * (vx * (bz - cz) - vz * (bx - cx)) <= 0
  );
}
// Squared distance from a point to a line.
function apart(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  x: number,
  z: number
) {
  const ux = bx - ax,
    uz = bz - az,
    l = ux * ux + uz * uz,
    t = l ? Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / l)) : 0,
    dx = x - ax - t * ux,
    dz = z - az - t * uz;
  return dx * dx + dz * dz;
}
// Lines that cross, or pass too close for wires on the grid to fit.
const slack = 0.45;
function crowds(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
) {
  if (
    Math.max(ax, bx) + slack < Math.min(cx, dx) ||
    Math.max(cx, dx) + slack < Math.min(ax, bx) ||
    Math.max(az, bz) + slack < Math.min(cz, dz) ||
    Math.max(cz, dz) + slack < Math.min(az, bz)
  )
    return false;
  const near = slack * slack;
  return (
    crosses(ax, az, bx, bz, cx, cz, dx, dz) ||
    apart(ax, az, bx, bz, cx, cz) < near ||
    apart(ax, az, bx, bz, dx, dz) < near ||
    apart(cx, cz, dx, dz, ax, az) < near ||
    apart(cx, cz, dx, dz, bx, bz) < near
  );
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
// The fewest crossings to hope for: none, or one if there is no way around it.
const floors = new WeakMap<Circuit, number>();
function fewest(c: Circuit) {
  let k = floors.get(c);
  if (k === undefined) {
    k = planar(c, nets(c), around) ? 0 : 1;
    floors.set(c, k);
  }
  return k;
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
  clear() {
    this.keys.length = this.vals.length = 0;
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
    from = new Int32Array(N * 4),
    done = new Uint8Array(N * 4),
    inTree = new Uint8Array(N);
  // Edge owners (horizontal from v to v+1, vertical from v to v+W), and the
  // nets that run through each node across and down the sheet.
  const hEdge = new Int32Array(N).fill(-1),
    vEdge = new Int32Array(N).fill(-1),
    rows = new Int32Array(N).fill(-1),
    cols = new Int32Array(N).fill(-1),
    // Extra cost of nodes that wires have fought over.
    sore = new Float32Array(N);
  const trees: Map<number, number[]>[] = [],
    efforts: number[] = [],
    // Connections that found no clear path.
    stuck: number[] = [];
  const used: number[][] = list.map(() => []);
  const rip = (ni: number) => {
    for (const v of used[ni])
      for (const layer of [hEdge, vEdge, rows, cols])
        if (layer[v] === ni) layer[v] = -1;
    used[ni] = [];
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
  // Each net's terminals by node, with the way out of each, from left to right.
  const ends = list.map((net) =>
    net.pins
      .map((t) => {
        const [x, z] = pinPos(t);
        return { x, z, v: node([x, z]), d: dirIndex(pinDir(t)) };
      })
      .sort((a, b) => a.x - b.x || a.z - b.z)
  );
  const heap = new Heap();
  const connect = (ni: number, toll: number, pull = 0) => {
    const lane = pull ? guide(ni) : undefined;
    let effort = 0;
    stuck[ni] = 0;
    const adj = new Map<number, number[]>(),
      way = new Map(ends[ni].map((e) => [e.v, e.d]));
    trees[ni] = adj;
    const tree: number[] = [];
    const join = (v: number) => {
      if (inTree[v]) return;
      inTree[v] = 1;
      tree.push(v);
    };
    const link = (a: number, b: number) => {
      if (a === b || adj.get(a)?.includes(b)) return;
      adj.set(a, [...(adj.get(a) || []), b]);
      adj.set(b, [...(adj.get(b) || []), a]);
    };
    // Start from the leftmost terminal and grow toward the nearest one.
    const [first, ...remaining] = ends[ni];
    join(first.v);
    while (remaining.length) {
      let pick = 0,
        closest = Infinity;
      remaining.forEach((e, i) => {
        const x = e.v % W,
          z = (e.v - x) / W;
        let d = Infinity;
        for (const v of tree)
          d = Math.min(
            d,
            Math.abs((v % W) - x) + Math.abs(Math.floor(v / W) - z)
          );
        if (d < closest) {
          closest = d;
          pick = i;
        }
      });
      const { v: start, d: d0 } = remaining.splice(pick, 1)[0];
      if (inTree[start]) continue;
      cost.fill(Infinity);
      done.fill(0);
      heap.clear();
      const s0 = start * 4 + d0;
      cost[s0] = 0;
      from[s0] = -1;
      heap.push(0, s0);
      let goal = -1;
      while (heap.size) {
        const st = heap.pop();
        // Costs are rounded as they are stored, so a state can seem to beat
        // itself. Passing through each one once keeps that from going on.
        if (done[st]) continue;
        done[st] = 1;
        const v = st >> 2,
          dir = st & 3,
          here = cost[st];
        if (inTree[v]) {
          goal = st;
          break;
        }
        // Crossings run straight through: no turning on another net's wire.
        const crossing =
          (rows[v] >= 0 && rows[v] !== ni) || (cols[v] >= 0 && cols[v] !== ni);
        for (let nd = 0; nd < 4; nd++) {
          if (nd === (dir ^ 1)) continue;
          if (crossing && nd !== dir) continue;
          const m = v + steps[nd],
            sn = m * 4 + nd;
          if (
            m < 0 ||
            m >= N ||
            (nd === 0 && m % W === 0) ||
            (nd === 1 && v % W === 0)
          )
            continue;
          const b = block[m];
          if (b === -2 || (b >= 0 && b !== ni)) continue;
          if ((nd < 2 ? hEdge : vEdge)[Math.min(v, m)] >= 0) continue;
          let step = 1 + near[m] * 0.6 + sore[m];
          if (lane) step += lane[m] * pull;
          if (nd !== dir) step += 2.5;
          const along = nd < 2 ? rows[m] : cols[m],
            over = nd < 2 ? cols[m] : rows[m];
          // Never along or onto another net, and never join our own tree
          // where another net crosses it.
          if (along >= 0 && along !== ni) continue;
          if (over >= 0 && over !== ni) {
            if (inTree[m]) continue;
            step += toll;
          }
          if (inTree[m]) {
            const out = way.get(m);
            if (out !== undefined && nd !== (out ^ 1)) step += 2.5;
          }
          const g = here + step;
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
        join(start);
        continue;
      }
      for (let st = goal; from[st] >= 0; st = from[st]) {
        // What it would cost on an empty sheet, in length and bends.
        effort += 1 + ((st ^ from[st]) & 3 ? 2.5 : 0);
        const a = st >> 2,
          b = from[st] >> 2,
          flat = Math.abs(a - b) === 1,
          layer = flat ? rows : cols;
        (flat ? hEdge : vEdge)[Math.min(a, b)] = ni;
        for (const v of [a, b]) {
          layer[v] = ni;
          join(v);
          used[ni].push(v);
        }
        link(a, b);
      }
      join(start);
    }
    for (const v of tree) inTree[v] = 0;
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
  // Some circuits can't be drawn without a crossing, so one is all to hope for.
  const reworked = best.crossings > 0,
    least = reworked && retries ? fewest(c) : 0;
  for (let k = 0; best.crossings > least && k < retries; k++) {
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
