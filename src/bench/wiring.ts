// Picking up one end of a connected wire and putting it down elsewhere.
import { catalog, type Circuit } from './config.ts';
export type Lift = { i: number; end: 'a' | 'b' };
const kind = (c: Circuit, pin: string) =>
  c.parts.find((p) => p.id === pin.split('.')[0])?.k;
// The wire end a drag from `pin` picks up: the first wire on that terminal.
// Once a first terminal is chosen (`from`), a drag adds a wire instead. A
// meter lead stays plugged into its meter, so its pen is the end that moves.
export function grab(c: Circuit, pin: string, from = ''): Lift | undefined {
  if (from) return;
  const i = c.wires.findIndex((w) => w.a === pin || w.b === pin);
  if (i < 0) return;
  const at = c.wires[i].a === pin ? 'a' : 'b',
    k = kind(c, pin);
  if (k && k !== 'probe' && catalog[k].category === 'Meters')
    return { i, end: at === 'a' ? 'b' : 'a' };
  return { i, end: at };
}
// The circuit with the lifted end on terminal `to`, or nothing when that
// would join a terminal to itself or repeat a wire.
export function reconnect(
  c: Circuit,
  { i, end }: Lift,
  to: string
): Circuit | undefined {
  const w = { ...c.wires[i], [end]: to };
  if (
    w.a === w.b ||
    c.wires.some(
      (q) => (q.a === w.a && q.b === w.b) || (q.a === w.b && q.b === w.a)
    )
  )
    return;
  return { ...c, wires: c.wires.map((q, j) => (j === i ? w : q)) };
}
// The circuit while the end is in the air. The wire hangs from its other
// terminal: it joins nothing and carries nothing. Both of its ends name that
// terminal, so every wire keeps its number.
export function lifted(c: Circuit, { i, end }: Lift): Circuit {
  const w = c.wires[i],
    held = end === 'a' ? w.b : w.a;
  return {
    ...c,
    wires: c.wires.map((q, j) => (j === i ? { ...q, a: held, b: held } : q))
  };
}
type Point = { x: number; y: number; z: number };
// A lead's evenly spaced points after its held end moves `by`. The far end
// stays put and the shape between them stretches with the distance. `raise`
// lifts only the last stretch, so the rest keeps lying on the mat.
export function follow(
  home: Point[],
  end: 'a' | 'b',
  by: Point,
  raise: Point
): Point[] {
  const n = home.length - 1;
  return home.map((p, k) => {
    const s = end === 'b' ? k / n : 1 - k / n,
      t = s ** 4;
    return {
      x: p.x + by.x * s + raise.x * t,
      y: p.y + by.y * s + raise.y * t,
      z: p.z + by.z * s + raise.z * t
    };
  });
}
