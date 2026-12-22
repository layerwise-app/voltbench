import test from 'node:test';
import assert from 'node:assert/strict';
import { circuit as c, examples } from '../src/bench/circuits.ts';
import { initial } from '../src/bench/config.ts';
import { Engine } from '../src/bench/engine.ts';
import { sheet, stretch, without } from '../src/bench/schematic.ts';
import { follow, grab, lifted, reconnect } from '../src/bench/wiring.ts';
const names = (q) => q.wires.map((w) => w.a + '-' + w.b);

test('a drag picks up the wire end on its terminal', () => {
  assert.deepEqual(grab(initial, 'L1.0'), { i: 1, end: 'b' });
  assert.deepEqual(grab(initial, 'S1.1'), { i: 1, end: 'a' });
  // A free terminal, or a second terminal after a first one, starts a wire.
  assert.equal(grab(c('t', 'V:pack L:bulb', 'V.0,L.0'), 'L.1'), undefined);
  assert.equal(grab(initial, 'L1.0', 'S1.0'), undefined);
});

test('a meter lead moves by its pen and stays in its meter', () => {
  const q = c('t', 'V:pack L:bulb M:volt', 'V.0,L.0 M.0,L.0 M.1,L.1'),
    end = grab(q, 'M.0');
  assert.deepEqual(names(reconnect(q, end, 'V.0')), [
    'V.0-L.0',
    'M.0-V.0',
    'M.1-L.1'
  ]);
});

test('dropping moves one end and keeps the wire', () => {
  const end = grab(initial, 'L1.0'),
    moved = reconnect(initial, end, 'S1.0');
  assert.deepEqual(names(moved), ['B1.0-S1.0', 'S1.1-S1.0', 'L1.1-B1.1']);
  assert.deepEqual(moved.wires[1], { ...initial.wires[1], b: 'S1.0' });
  assert.equal(initial.wires[1].b, 'L1.0');
  // Onto its own other end, or where the same wire already runs.
  assert.equal(reconnect(initial, end, 'S1.1'), undefined);
  const twice = c('t', 'V:pack L:bulb', 'V.0,L.0 V.0,L.1');
  assert.equal(reconnect(twice, { i: 1, end: 'b' }, 'L.0'), undefined);
});

test('a lifted end is disconnected and the other wires keep their numbers', () => {
  const e = new Engine(initial);
  const lit = { ...e.advance(0.5).readings.L1 };
  assert(lit.i > 0.2);
  const air = lifted(initial, { i: 1, end: 'b' });
  assert.equal(air.wires.length, initial.wires.length);
  e.load(air);
  const f = e.advance(0.5);
  assert.equal(f.error, '');
  assert(Math.abs(f.readings.L1.i) < 1e-6, 'the lamp gets no current');
  f.amps.forEach((i) => assert(Math.abs(i) < 1e-6));
  // The wire still hangs from the switch, so it follows that terminal.
  assert(Math.abs(f.volts['S1.1'] - f.volts['B1.1'] - 2.4) < 0.01);
  // The filament cools instead of starting over.
  assert(f.readings.L1.t < lit.t);
  // A parallel branch stays on.
  const pair = examples.find((q) => q.title === 'Parallel bulbs');
  const g = new Engine(lifted(pair, grab(pair, 'B.0'))).advance(0.5);
  assert(g.readings.L.i > 0.2 && Math.abs(g.readings.B.i) < 1e-6);
});

test('the lead bends from its fixed end to the pointer', () => {
  const home = Array.from({ length: 11 }, (_, k) => ({
      x: k,
      y: k % 10 ? 0.1 : 0.7,
      z: Math.sin(k)
    })),
    still = { x: 0, y: 0, z: 0 },
    by = { x: 3, y: 0, z: -2 };
  assert.deepEqual(follow(home, 'b', still, still), home);
  for (const end of ['a', 'b']) {
    const bent = follow(home, end, by, still),
      [loose, fixed] = end === 'b' ? [10, 0] : [0, 10];
    assert.deepEqual(bent[fixed], home[fixed]);
    assert.deepEqual(bent[loose], {
      x: home[loose].x + 3,
      y: home[loose].y,
      z: home[loose].z - 2
    });
  }
});

test('lifting a wire off the sheet leaves the rest in place', () => {
  const pair = examples.find((q) => q.title === 'Parallel bulbs'),
    d = sheet(pair),
    i = grab(pair, 'B.0').i,
    up = without(d, i);
  assert(up.branches.every((b) => b.wires.every(([w]) => w !== i)));
  const before = d.branches.map((b) => b.pts.join(' '));
  for (const b of up.branches) assert(before.includes(b.pts.join(' ')));
  assert.equal(up.branches.length, d.branches.length - 1);
  // The junction it left has only two ways on, so its dot goes too.
  assert(up.dots.length < d.dots.length);
  for (const q of examples)
    q.wires.forEach((_, k) => {
      const air = without(sheet(q), k);
      assert(air.branches.every((b) => b.wires.every(([w]) => w !== k)));
    });
});

test('a lifted wire on the sheet stays square and reaches the pointer', () => {
  const square = (p) =>
    p.slice(1).every((q, k) => q[0] === p[k][0] || q[1] === p[k][1]);
  for (const path of [
    [
      [0, 0],
      [4, 0]
    ],
    [
      [0, 0],
      [0, 3]
    ],
    [
      [0, 0],
      [4, 0],
      [4, 3]
    ],
    [
      [0, 0],
      [0, 2],
      [5, 2],
      [5, 6]
    ]
  ]) {
    assert.deepEqual(stretch(path, path.at(-1)), path);
    const bent = stretch(path, [2.3, -1.7]);
    assert.deepEqual(bent[0], path[0]);
    assert.deepEqual(bent.at(-1), [2.3, -1.7]);
    assert(square(bent), JSON.stringify(bent));
  }
});
