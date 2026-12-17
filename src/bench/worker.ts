import { Engine } from './engine.ts';
import { config } from './config.ts';
let e: Engine,
  running = false,
  then = 0,
  watch: number[] = [];
// Capture transitions at solver resolution, even above the display refresh rate.
function send(seconds: number) {
  const traces: Record<string, number[][]> = {};
  const pins = watch.map((i) => e.circuit.wires[i]?.a).filter(Boolean);
  for (const id of pins) traces[id] = [];
  const sample = () => {
    for (let id of pins) {
      const v = e.x[e.ix[id]],
        n = v > config.high ? 1 : v < config.low ? 0 : 0.5,
        a = traces[id];
      if (a.at(-1)?.[1] !== n) a.push([e.time, n]);
    }
  };
  sample();
  const f = e.advance(seconds, pins.length ? sample : undefined);
  if (pins.length) f.edges = traces;
  self.postMessage(f);
}
self.onmessage = ({ data: d }) => {
  if (d.watch) {
    watch = d.watch;
    return;
  }
  if (d.c) {
    if (!e || d.reset) e = new Engine(d.c);
    else e.load(d.c);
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
