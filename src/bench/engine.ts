// Teaching models. Sign convention: positive current enters the first pin.
// OpenStax University Physics II §§9–10: V = IR, P = VI, Vterminal = EMF − Ir.
// Kuphaldt, Lessons in Electric Circuits I/III: RC transients, junction and switch behavior.
// The device and thermal constants in config are nominal fits, not production guarantees.
// See /credits for the manufacturer test conditions and model assumptions.
import {
  config as C,
  catalog,
  model,
  type Item,
  type Circuit
} from './config.ts';
const { ambient, hot, tau } = C.lamp;
export const clamp = (x: number, l = 0, h = 1) => Math.max(l, Math.min(h, x));
export const segments = [
  'abcdef',
  'bc',
  'abdeg',
  'abcdg',
  'bcfg',
  'acdfg',
  'acdefg',
  'abc',
  'abcdefg',
  'abcdfg'
];
export const gate: Record<string, (a: boolean, b: boolean) => boolean> = {
  and: (a, b) => a && b,
  or: (a, b) => a || b,
  not: (a) => !a,
  nand: (a, b) => !(a && b),
  nor: (a, b) => !(a || b),
  xor: (a, b) => a !== b
};
export const level = (v: number) =>
  v < C.low ? 'Low' : v > C.high ? 'High' : 'Invalid';
export function resistance(p: Item, t: number, light = 50) {
  const s = catalog[p.k];
  // Tungsten fit: R/Rhot=(T/Thot)^1.2 with a residual term. Lamp-law steady state.
  switch (model(p.k)) {
    case 'bulb':
      return (p.v / s.max) * (0.025 + 0.975 * (t / hot) ** 1.2);
    case 'ldr':
      return 1e5 * 10 ** (-light / 50);
    case 'resistor':
      return p.v;
    case 'fuse':
      return 0.04 / p.v;
    default:
      return 0.005;
  }
}
// Room-temperature Shockley junction plus series resistance. Fit to Vishay
// 1N4001 and onsemi 1N4733A test points or the LED catalog operating point.
export function junction(k: string, v: number) {
  let s = catalog[k],
    led = model(k) === 'led',
    n = led ? 0.052 : 0.045,
    r = s.res;
  const rev = k === 'zener' && v < 0;
  if (rev) n = 0.024;
  const i0 = rev ? 0.049 : led ? 0.02 : 0.01,
    v0 = rev || led || k === 'diode' ? s.value : 0.7;
  const sat = i0 / Math.expm1((v0 - i0 * r) / n),
    u = rev ? -v : v;
  let a = Math.min(
    u,
    v0 - i0 * r + n * Math.log(1 + Math.max(0, u - v0) / r / i0)
  );
  for (let j = 0; j < 9; j++) {
    const e = sat * Math.exp(a / n),
      d = (a + r * (e - sat) - u) / (1 + (r * e) / n);
    a -= d;
    if (Math.abs(d) < 1e-10) break;
  }
  let e = sat * Math.exp(a / n);
  return { i: (e - sat) * (rev ? -1 : 1), g: e / (n + r * e), sat, n };
}
// Dense pivoted LU, eliminating the RHS in place (Cheever, modified nodal analysis).
function solve(A: Float64Array[], n: number, x: Float64Array) {
  for (let i = 0; i < n; i++) {
    let j = i;
    for (let k = i + 1; k < n; k++)
      if (Math.abs(A[k][i]) > Math.abs(A[j][i])) j = k;
    let row = A[j];
    A[j] = A[i];
    A[i] = row;
    for (let k = i + 1; k < n; k++) {
      let b = A[k],
        f = b[i] / row[i];
      if (!f) continue;
      for (let h = i + 1; h <= n; h++) b[h] -= f * row[h];
    }
  }
  for (let i = n - 1; i >= 0; i--) {
    let b = A[i],
      v = b[n];
    for (let j = i + 1; j < n; j++) v -= b[j] * x[j];
    x[i] = v / b[i];
  }
}
function state(p: Item) {
  return {
    k: p.k,
    v: 0,
    i: 0,
    t: ambient,
    omega: 0,
    phase: 0,
    damage: 0,
    failed: false,
    warning: '',
    bits: [] as boolean[],
    last: false,
    num: 0,
    out: [] as boolean[],
    charge: 1,
    repair: p.repair,
    spin: p.spin,
    on: p.on,
    age: 1,
    base: 0,
    read: 0,
    cc: false
  };
}
export type Reading = ReturnType<typeof state>;
export type Frame = {
  // Solved while a wire end was in the air.
  lifted?: boolean;
  edges?: Record<string, number[][]>;
  // Scope samples [time, value] per channel and each channel's period.
  scope?: Record<string, number[][]>;
  periods?: Record<string, number>;
  time: number;
  readings: Record<string, Reading>;
  volts: Record<string, number>;
  amps: number[];
  states: Record<string, string>;
  error: string;
  bad: string[];
};
export class Engine {
  time = 0;
  circuit!: Circuit;
  readings: Record<string, Reading> = {};
  ix: Record<string, number> = {};
  A: Float64Array[] = [];
  x = new Float64Array();
  n = 0;
  parts: { p: Item; s: Reading; ns: number[]; m: string; extra: number }[] = [];
  wires: number[][] = [];
  powered = new Set<number>();
  floating = new Set<number>();
  error = '';
  bad: string[] = [];
  early = 0;
  private remainder = 0;
  constructor(c: Circuit) {
    this.load(c);
  }
  load(c: Circuit) {
    this.circuit = c;
    this.early = 5;
    this.error = '';
    this.bad = [];
    let prior = this.readings;
    this.readings = {};
    this.ix = {};
    let n = 0;
    this.parts = c.parts.map((p) => {
      const prev = prior[p.id],
        s = (this.readings[p.id] =
          prev?.k === p.k && prev.repair === p.repair ? prev : state(p));
      if (s.spin !== p.spin) {
        s.spin = p.spin;
        s.omega = p.spin || 0;
      }
      if (s.on !== p.on) {
        s.age = 0;
        s.on = p.on;
      }
      let ns = catalog[p.k].pins.map((_, j) => (this.ix[p.id + '.' + j] = n++));
      return { p, s, ns, m: model(p.k), extra: -1 };
    });
    this.wires = c.wires.map((w) => [this.ix[w.a], this.ix[w.b]]);
    // Disjoint sets distinguish a direct short from a low-value load.
    const parent = Array.from({ length: n }, (_, i) => i);
    const root = (a: number): number =>
      a === parent[a] ? a : (parent[a] = root(parent[a]));
    const join = (a: number, b: number) => (parent[root(a)] = root(b));
    for (const [a, b] of this.wires) join(a, b);
    for (let {
      p,
      ns: [a, b, t]
    } of this.parts) {
      if (['switch', 'push'].includes(p.k) && p.on) join(a, b);
      if (p.k === 'spdt') join(a, p.on ? t : b);
    }
    let sources = this.parts.filter(
      ({ p }) => catalog[p.k].category === 'Sources'
    );
    for (let {
      ns: [a, b],
      p
    } of sources) {
      if (root(a) === root(b)) {
        this.error =
          'A wire bypasses the load and shorts the source, which would heat the battery.';
        this.bad = this.parts
          .filter((q) => q.ns.some((i) => root(i) === root(a)))
          .map((q) => q.p.id);
      }
      for (let q of sources)
        if (
          q.p !== p &&
          ((root(q.ns[0]) === root(a) &&
            root(q.ns[1]) === root(b) &&
            p.v !== q.p.v) ||
            (root(q.ns[0]) === root(b) && root(q.ns[1]) === root(a)))
        ) {
          this.error =
            'These sources force different voltages across the same nodes.';
          this.bad = [p.id, q.p.id];
        }
    }
    // A resistor ending in thin air does not bias a CMOS input.
    for (const { p, ns } of this.parts)
      if (
        [
          'resistor',
          'ldr',
          'pot',
          'amp',
          'fuse',
          'fuse1',
          'bulb',
          'lamp',
          'motor'
        ].includes(p.k)
      )
        for (let j = 1; j < ns.length; j++) join(ns[0], ns[j]);
    const driven = new Set<number>();
    for (const { p, ns, m } of this.parts) {
      if (m === 'board')
        ns.slice(catalog[p.k].inputs).forEach((i) => driven.add(root(i)));
      else if (
        catalog[p.k].category === 'Sources' ||
        ['npn', 'pnp', 'diode', 'zener', 'led'].includes(m)
      )
        ns.forEach((i) => driven.add(root(i)));
    }
    this.floating.clear();
    parent.forEach((_, i) => {
      if (!driven.has(root(i))) this.floating.add(i);
    });
    // Determine connected powered subcircuits before injecting ohmmeter current.
    for (const { p, ns } of this.parts)
      if (!['dmm', 'volt', 'probe', 'switch', 'spdt', 'push'].includes(p.k))
        for (let j = 1; j < ns.length; j++) join(ns[0], ns[j]);
    const live = this.parts
      .filter(
        ({ p, m }) =>
          m === 'board' || (catalog[p.k].category === 'Sources' && p.v > 0)
      )
      .map(({ ns }) => root(ns[0]));
    this.powered.clear();
    parent.forEach((_, i) => {
      if (live.includes(root(i))) this.powered.add(i);
    });
    for (let part of this.parts) if (part.p.k === 'supply') part.extra = n++;
    this.n = n;
    this.x = new Float64Array(n + 1);
    this.A = Array.from({ length: n + 1 }, () => new Float64Array(n + 1));
  }
  step(dt = C.dt) {
    if (this.error) return;
    const { n, A, x, parts, wires, circuit: c } = this;
    let prev = x.slice(),
      ground = parts.find((q) => catalog[q.p.k].category === 'Sources')?.ns[1];
    const branch = (a: number, b: number, g: number, i = 0) => {
      A[a][a] += g;
      A[b][b] += g;
      A[a][b] -= g;
      A[b][a] -= g;
      A[a][n] -= i;
      A[b][n] += i;
    };
    const drive = (a: number, v: number, r = C.out) => {
      A[a][a] += 1 / r;
      A[a][n] += v / r;
    };
    const limits: Record<number, number> = {};
    let scale = 1;
    const iterate = (gmin: number) => {
      for (let j = 0; j < C.iterations; j++) {
        let limiting = false;
        for (let i = 0; i <= n; i++) {
          A[i].fill(0);
          A[i][i] = gmin;
        }
        if (ground !== undefined) drive(ground, 0, 0.00001);
        for (const [a, b] of wires) branch(a, b, 1 / C.wire);
        for (const { p, s, ns, m, extra } of parts) {
          let [a, b, h] = ns,
            k = p.k,
            sp = catalog[k],
            v = x[a] - x[b],
            g = 0,
            i = 0;
          if (s.failed) continue;
          if (m === 'board') {
            if (k === 'timer') {
              if (!s.out[0]) drive(h, 0, 5);
              drive(ns[3], s.out[0] ? 5 : 0);
              drive(ns[4], 5, 0.1);
              drive(ns[5], 0, 0.01);
            } else if (k === 'display')
              for (let u of ns) {
                if (x[u] > 1.9) drive(u, 1.9, 470);
              }
            else
              for (let u = sp.inputs; u < ns.length; u++)
                drive(ns[u], s.out[u - sp.inputs] ? C.rail : 0);
            continue;
          }
          if (k === 'probe') continue;
          if (k === 'supply') {
            // MNA branch current unknown. Compliance switches CV to CC.
            const l = p.limit ?? 2;
            A[a][extra] = 1;
            A[b][extra] = -1;
            A[extra][extra] = -sp.res;
            A[extra][a] = 1;
            A[extra][b] = -1;
            A[extra][n] = p.v * scale;
            if (s.cc) {
              A[extra][a] = A[extra][b] = 0;
              A[extra][extra] = 1;
              A[extra][n] = -l;
            }
            continue;
          }
          if (sp.category === 'Sources') {
            g = 1 / sp.res;
            i =
              -g *
              scale *
              (k === 'wave'
                ? (p.peak ?? 5) *
                  (p.mode === 'square'
                    ? s.phase < 0.5
                      ? 1
                      : -1
                    : Math.sin(2 * Math.PI * s.phase))
                : p.v * s.charge);
          } else if (k === 'pot') {
            branch(a, h, 1 / (1 + 9998 * p.v));
            branch(h, b, 1 / (9999 - 9998 * p.v));
            continue;
          } else if (k === 'spdt') {
            branch(a, p.on ? h : b, 200);
            continue;
          } else if ((k === 'switch' || k === 'push') && !p.on) continue;
          else if (k === 'cap' || k === 'ceramic') {
            g = p.v / dt;
            i = -s.v * g;
          } else if (k === 'motor') {
            const { l, r, k: ke } = C.motor;
            g = 1 / (r + l / dt);
            i = g * ((l / dt) * s.i - s.omega * ke);
          } else if (sp.category === 'Meters') {
            const amp = k === 'amp' || p.mode === 'A';
            g =
              p.mode === 'OFF'
                ? 1e-12
                : amp
                  ? 1 / (c.ideal ? 0.00001 : C.shunt)
                  : c.ideal
                    ? 1e-12
                    : 1 / (k === 'volt' ? C.range * C.analog : C.dmm);
            if (p.mode === 'Ω') {
              i = this.powered.has(a) || this.powered.has(b) ? 0 : -0.000001;
              g = 1e-10;
            }
          } else if (m === 'led' || k === 'diode' || k === 'zener') {
            let q = junction(k, v);
            g = q.g;
            i = q.i - v * g;
          } else if (m === 'npn') {
            // Ebers–Moll, reduced 2N3904/06 cards with fitted forward beta.
            let sign = k === 'npn' ? 1 : -1;
            for (let f = 0; f < 2; f++) {
              const u = f ? a : b,
                w = f ? b : a,
                vt = C.vt,
                raw = sign * (x[h] - x[u]),
                old = limits[h * 2 + f] ?? 0;
              let z = raw;
              if (raw > 0.55 && raw - old > 2 * vt) {
                z =
                  old > 0
                    ? old + vt * Math.log1p((raw - old) / vt)
                    : vt * Math.log(raw / vt);
                limiting = true;
              }
              limits[h * 2 + f] = z;
              const sat = sign === 1 ? C.isN : C.isP,
                e = sat * Math.exp(Math.min(39, z / vt)),
                beta = f ? C.br : sp.value,
                G = e / vt,
                J = sign * (e - sat - G * z);
              branch(h, u, G / beta, J / beta);
              A[w][h] += G;
              A[w][u] -= G;
              A[u][h] -= G;
              A[u][u] += G;
              A[w][n] -= J;
              A[u][n] += J;
            }
            continue;
          } else g = 1 / resistance(p, s.t, c.light);
          branch(a, b, g, i);
          limits[-1 - a] = g;
          limits[-1 - b] = i;
        }
        solve(A, n, x);
        let diff = 0;
        for (let i = 0; i < n; i++) {
          diff = Math.max(diff, Math.abs(x[i] - prev[i]));
          prev[i] = x[i];
        }
        if (diff < 1e-7 && !limiting) return true;
      }
      return false;
    };
    if (!iterate(C.gmin)) {
      x.fill(0);
      prev.fill(0);
      for (let i = 1; i <= 10; i++) {
        scale = i / 10;
        iterate(i === 10 ? C.gmin : 10 ** (-2 - i));
      }
      if (!iterate(C.gmin)) {
        this.error =
          'The circuit did not settle, so check source polarity and current paths.';
        this.bad = parts.map((q) => q.p.id);
        return;
      }
    }
    this.time += dt;
    for (let { p, s, m, ns, extra } of parts) {
      let [a, b, h] = ns,
        k = p.k,
        sp = catalog[k],
        v = x[a] - (x[b] || 0),
        i = (limits[-a - 1] || 0) * v + (limits[-b - 1] || 0);
      if (s.failed) {
        s.i = 0;
        s.v = v;
        s.t += ((ambient - s.t) * dt) / tau;
        continue;
      }
      s.age += dt;
      s.warning = '';
      if (k === 'supply') {
        i = x[extra];
        s.cc = s.cc ? v <= p.v : i < -(p.limit ?? 2);
      }
      if (k === 'pot') i = (x[a] - x[h]) / (1 + 9998 * p.v);
      if (k === 'spdt') {
        v = x[a] - x[p.on ? h : b];
        i = v * 200;
      }
      if (k === 'wave' || k === 'clock') s.phase = (s.phase + dt * p.v) % 1;
      if (sp.ref === 'B' && c.drain)
        s.charge = clamp(
          s.charge + (dt * i * c.drain) / (k === 'nine' ? 1800 : 7200)
        );
      if (m === 'npn') {
        let sign = k === 'npn' ? 1 : -1,
          Is = sign === 1 ? C.isN : C.isP;
        let f = sign * Is * Math.expm1((sign * (x[h] - x[b])) / C.vt),
          r = sign * Is * Math.expm1((sign * (x[h] - x[a])) / C.vt);
        i = f - (1 + 1 / C.br) * r;
        s.base = f / sp.value + r / C.br;
      }
      if (m === 'bulb') {
        let target = ambient + (hot - ambient) * Math.abs(v / p.v) ** 0.34;
        s.t += (target - s.t) * (1 - Math.exp(-dt / tau));
      } else if (k === 'resistor' || k === 'cap')
        s.t +=
          (ambient +
            (k === 'cap' ? (v < -0.1 ? 90 : 0) : Math.abs(i * v) * 240) -
            s.t) *
          dt *
          3;
      if (k === 'cap' && v < -0.1)
        s.warning = 'Reversed capacitor · swap its leads to prevent heating.';
      if (k === 'motor') {
        // DC armature: L di/dt=V−Ri−kω, J dω/dt=ki−bω−load.
        let q = C.motor;
        s.omega += ((q.k * i - (q.b + p.v * 0.00004) * s.omega) * dt) / q.j;
      }
      if (m === 'board') {
        // TI HC family: retain the last bit in the forbidden band, while reporting invalid.
        const bits = ns.slice(0, sp.inputs).map((u, j) => {
          if (this.floating.has(u)) {
            s.warning = 'Floating input · connect a pull-down.';
            return (Math.floor(this.time * 7 + u * 13) * 17) % 11 < 5;
          }
          if (level(x[u]) === 'Invalid') {
            s.warning =
              'Invalid logic level · drive below 1.5 V or above 3.5 V.';
            return !!s.bits[j];
          }
          return x[u] > C.high;
        });
        let [l, r] = bits;
        s.bits = bits;
        if (gate[k]) s.out = [gate[k](l, r)];
        if (k === 'input' || k === 'button')
          s.out = [
            !!p.on &&
              (k === 'input' ||
                !!p.debounce ||
                s.age > 0.005 ||
                Math.floor(s.age * 1000) % 2 === 0)
          ];
        if (k === 'clock') s.out = [s.phase >= 0.5];
        if (k === 'flip' && r && !s.last) s.num = +l;
        if (k === 'flip') s.out = [!!s.num, !s.num];
        if (k === 'count') {
          if (r) s.num = 0;
          else if (l && !s.last) s.num = (s.num + 1) % 16;
          s.out = [1, 2, 4, 8]
            .map((j) => !!(s.num & j))
            .concat(s.num === 0 && !!l && !r);
        }
        s.last = k === 'flip' ? r : l;
        if (k === 'bcd') {
          s.num = bits.reduce((n, b, j) => n + (+b << j), 0);
          s.out = Array.from('abcdefg', (c) => !!segments[s.num]?.includes(c));
        }
        if (k === 'display')
          s.num = segments.indexOf(
            Array.from('abcdefg')
              .filter((_, j) => bits[j])
              .join('')
          );
        if (k === 'timer') {
          s.warning = '';
          if (x[b] > 10 / 3) s.out = [false];
          else if (x[a] < 5 / 3) s.out = [true];
        }
        const y = k === 'timer' ? 3 : sp.inputs;
        v = x[ns[y]] || 0;
        i = 0;
        for (let j = y; j < ns.length && (k !== 'timer' || j === 3); j++) {
          let load = ((s.out[j - y] ? 5 : 0) - x[ns[j]]) / C.out;
          if (Math.abs(load) > Math.abs(i)) i = load;
        }
        if (Math.abs(i) > C.maxOut + 0.00001)
          s.warning = 'Output exceeds 25 mA · use a transistor driver.';
      }
      if (k === 'probe') v = x[a];
      let amp = k === 'amp' || p.mode === 'A';
      s.read = p.mode === 'OFF' ? 0 : amp ? i : v;
      if (p.mode === 'Ω') {
        s.read = Math.abs(v * 1e6);
        if (this.powered.has(a) || this.powered.has(b))
          s.warning = 'Disconnect power before measuring resistance.';
      }
      let overload =
        m === 'led'
          ? i > C.ledMax || v < -C.reverse
          : m === 'npn'
            ? Math.abs(i) > C.bjtMax
            : k === 'resistor'
              ? v * i > sp.max
              : false;
      if (amp || m === 'fuse') {
        let rated = amp ? C.fuse : p.v;
        s.damage = Math.max(0, s.damage + (dt * ((i / rated) ** 2 - 1)) / 0.04);
      } else s.damage = overload ? s.damage + dt / 0.08 : 0;
      s.failed = s.t > 3150 || s.damage >= 1;
      s.i = i;
      s.v = v;
    }
  }
  advance(t: number, sample?: () => void) {
    // Carry fractional steps across frames. A tiny partial dt could make
    // C/dt so large that adding gmin rounds back to the same double.
    this.remainder += t;
    while (!this.error) {
      const d = this.early > 0 ? C.dt / 5 : C.dt;
      if (this.remainder < d - 1e-12) break;
      if (this.early > 0) this.early--;
      this.step(d);
      sample?.();
      this.remainder -= d;
    }
    if (this.error) this.remainder = 0;
    return this.frame();
  }
  frame(): Frame {
    const volts: Record<string, number> = {},
      states: Record<string, string> = {};
    for (let [key, i] of Object.entries(this.ix)) {
      volts[key] = this.x[i];
      states[key] = this.floating.has(i) ? 'Floating' : level(this.x[i]);
    }
    return {
      time: this.time,
      readings: this.readings,
      volts,
      states,
      amps: this.wires.map(([a, b]) => (this.x[a] - this.x[b]) / C.wire),
      error: this.error,
      bad: this.bad
    };
  }
}
