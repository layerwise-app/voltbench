import { Engine } from './engine.ts';
import { config } from './config.ts';
let e: Engine,
  running = false,
  lifted = false,
  then = 0,
  watch: number[] = [],
  // Scope channels ('R.v', 'V.i'), their sample spacing in simulated seconds
  // and a period tracker per channel.
  scope: string[] = [],
  every = 0.025,
  next = 0,
  cycles: Record<string, Cycle> = {};
type Cycle = {
  lo: number;
  hi: number;
  mid: number;
  band: number;
  high: boolean;
  since: number;
  rises: number[];
};
// Smallest swing worth timing, per quantity.
const swing = { v: 1e-3, i: 1e-6 };
// A Schmitt trigger around the middle of the last cycle times each rising
// crossing at solver resolution, even when the plot samples more coarsely.
function track(k: string, t: number, v: number) {
  let c = cycles[k];
  if (!c)
    c = cycles[k] = {
      lo: v,
      hi: v,
      mid: NaN,
      band: 0,
      high: false,
      since: t,
      rises: []
    };
  c.lo = Math.min(c.lo, v);
  c.hi = Math.max(c.hi, v);
  const big = c.hi - c.lo > swing[k.endsWith('.i') ? 'i' : 'v'];
  // Recenter on what the signal has done when it has not crossed for a while.
  if (Number.isNaN(c.mid) || t - c.since > 2.5) {
    if (t - c.since > 0.05 || !Number.isNaN(c.mid)) {
      c.mid = big ? (c.lo + c.hi) / 2 : NaN;
      c.band = (c.hi - c.lo) * 0.2;
      c.high = v > c.mid;
      c.since = t;
      if (!big) c.rises = [];
      c.lo = c.hi = v;
    }
    return;
  }
  if (!c.high && v > c.mid + c.band) {
    c.high = true;
    c.rises = [...c.rises.slice(-5), t];
    if (big) {
      c.mid = (c.lo + c.hi) / 2;
      c.band = (c.hi - c.lo) * 0.2;
    }
    c.lo = c.hi = v;
    c.since = t;
  } else if (c.high && v < c.mid - c.band) c.high = false;
}
function period(k: string) {
  const r = cycles[k]?.rises || [];
  if (r.length < 3) return 0;
  const d = r
    .slice(1)
    .map((t, i) => t - r[i])
    .sort((a, b) => a - b);
  return d[d.length >> 1];
}
// Capture transitions at solver resolution, even above the display refresh rate.
function send(seconds: number) {
  const traces: Record<string, number[][]> = {},
    points: Record<string, number[][]> = {};
  const pins = watch.map((i) => e.circuit.wires[i]?.a).filter(Boolean);
  for (const id of pins) traces[id] = [];
  for (const k of scope) points[k] = [];
  if (next > e.time + every) next = e.time;
  const value = (k: string) => {
    const [id, q] = k.split('.'),
      r = e.readings[id];
    return r ? (q === 'i' ? r.i : r.v) || 0 : 0;
  };
  const sample = () => {
    for (let id of pins) {
      const v = e.x[e.ix[id]],
        n = v > config.high ? 1 : v < config.low ? 0 : 0.5,
        a = traces[id];
      if (a.at(-1)?.[1] !== n) a.push([e.time, n]);
    }
    if (!scope.length) return;
    for (const k of scope) track(k, e.time, value(k));
    if (e.time >= next - 1e-12) {
      next = e.time + every;
      for (const k of scope) points[k].push([e.time, value(k)]);
    }
  };
  sample();
  const f = e.advance(
    seconds,
    pins.length || scope.length ? sample : undefined
  );
  if (lifted) f.lifted = true;
  if (pins.length) f.edges = traces;
  if (scope.length) {
    f.scope = points;
    f.periods = Object.fromEntries(scope.map((k) => [k, period(k)]));
  }
  self.postMessage(f);
}
self.onmessage = ({ data: d }) => {
  if (d.watch) {
    watch = d.watch;
    return;
  }
  if (d.scope) {
    if (d.scope.join() !== scope.join()) cycles = {};
    scope = d.scope;
    every = Math.max(config.dt, d.every || 0.025);
    next = 0;
    return;
  }
  if (d.c) {
    if (!e || d.reset) e = new Engine(d.c);
    else e.load(d.c);
    lifted = !!d.lifted;
  }
  running = d.run;
  then = performance.now();
  if (e) send(d.step || 0);
};
setInterval(() => {
  if (running && e) {
    const now = performance.now();
    send(Math.min(config.catchUp, (now - then) / 1000));
    then = now;
  }
}, 25);
