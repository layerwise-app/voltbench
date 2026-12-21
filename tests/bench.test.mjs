import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { Engine, segments, junction } from '../src/bench/engine.ts';
import {
  initial,
  keys,
  catalog,
  model,
  fixed,
  fmt,
  shown
} from '../src/bench/config.ts';
import { reference } from '../src/bench/reference.ts';
import {
  circuit as c,
  examples,
  stages,
  nor,
  parse,
  encode,
  decode
} from '../src/bench/circuits.ts';
import { labs } from '../src/bench/labs.ts';
import fixtures from './spice.json' with { type: 'json' };
const near = (v, t, e = 0.01) =>
  assert.ok(
    Math.abs(v - t) <= Math.max(0.000001, Math.abs(t) * e),
    v + ' expected ' + t
  );
function sim(c, t = 0.001) {
  let f = new Engine(c).advance(t);
  assert.equal(f.error, '');
  return f.readings;
}
function load(k, V = 5) {
  return c(k, 'V:supply:' + V + ' L:' + k, 'V.0,L.0 V.1,L.1');
}
test('Ohm, series, parallel, KVL and KCL', () => {
  near(sim(load('resistor')).L.i, 5 / 220);
  let { R, S, V } = sim(examples[1]);
  near(R.v, 2.5);
  near(S.i, 0.0025);
  near(R.v + S.v, V.v);
  let p = sim(
    c('parallel', 'V:supply A:resistor B:resistor', 'V.0,A.0,B.0 V.1,A.1,B.1')
  );
  near(p.V.i, -5 / 110);
  near(p.V.i + p.A.i + p.B.i, 0);
});
test('RC at tau and 10 MΩ burden', () => {
  near(
    sim(
      c(
        'RC',
        'V:supply R:resistor:1000 C:cap:0.00001',
        'V.0,R.0 R.1,C.0 C.1,V.1'
      ),
      0.01
    ).C.v,
    5 * (1 - Math.exp(-1))
  );
  near(
    sim(
      c(
        'meter',
        'V:supply A:resistor:1000000 B:resistor:1000000 M:dmm',
        'V.0,A.0 A.1,B.0,M.0 B.1,M.1,V.1'
      )
    ).M.v,
    2.38
  );
});
for (let { k, V, R, v } of fixtures)
  test('ngspice ' + [k, V, R].join(' '), () => {
    if (k === 'half-wave') {
      const frame = new Engine(examples[11]).advance(0.5);
      near(frame.volts['C.0'], v);
      return;
    }
    let base = 'V:supply:' + V + ' R:resistor:' + R + ' ';
    let q =
      k === 'npn'
        ? c(
            k,
            base + 'B:resistor:100000 Q:npn',
            'V.0,R.0,B.0 R.1,Q.0 B.1,Q.2 V.1,Q.1'
          )
        : k === 'rectifier'
          ? c(k, base + 'D:diode C:cap', 'V.0,R.0 R.1,D.0 D.1,C.0 C.1,V.1')
          : c(
              k,
              base + 'D:' + k,
              'V.0,R.0 ' +
                (k === 'zener' ? 'R.1,D.1 V.1,D.0' : 'R.1,D.0 V.1,D.1')
            );
    let f = new Engine(q).advance(k === 'rectifier' ? 0.1 : 0.0005);
    near(f.volts['R.1'], v);
  });
test('tungsten lamp laws', () => {
  for (let k of ['bulb', 'lamp'])
    for (let u of [0.5, 0.65, 0.8, 1]) {
      let s = catalog[k];
      near(
        sim(load(k, s.value * u), 0.23).L.i,
        s.max * u ** 0.55,
        u === 1 ? 0.05 : 0.1
      );
    }
});
test('junction ratings and BJT active and saturated', () => {
  for (let k of keys.filter((k) => model(k) === 'led'))
    near(junction(k, catalog[k].value).i, 0.02);
  near(junction('diode', 0.7).i, 0.01);
  assert(junction('diode', 1.1).i > 1);
  for (let k of ['npn', 'pnp']) {
    let q = c(
      k,
      'V:supply R:resistor:470 B:resistor:100000 Q:' + k,
      'V.0,R.0,B.0 R.1,Q.0 B.1,Q.2 V.1,Q.1'
    );
    if (k === 'pnp') {
      q.wires[0].a = 'V.1';
      q.wires.at(-1).a = 'V.0';
    }
    let r = sim(q).Q;
    assert(r.i / r.base >= 100 && r.i / r.base <= 300);
    q.parts[2].v = 4700;
    let v = Math.abs(sim(q).Q.v);
    assert(v >= 0.1 && v <= 0.2, String(v));
  }
});
test('motor armature, no-load and generated EMF', () => {
  near(sim(load('motor', 3), 0.001).L.i, 1, 0.03);
  const m = sim(load('motor', 3), 0.7).L;
  assert(m.omega > sim(load('motor', 2), 0.7).L.omega && m.i < 0.1);
  let e = new Engine(examples[4]);
  e.readings.M.omega = 500;
  near(e.advance(0.001).readings.V.v, 1.4);
});
test('failure and warnings', () => {
  for (let k of ['red', 'bulb', 'lamp', 'amp', 'fuse', 'fuse1', 'resistor']) {
    let q = load(k, 15);
    if (k === 'resistor') q.parts[1].v = 100;
    assert(sim(q, 0.24).L.failed, k);
  }
  let q = load('red', 6);
  q.wires[0].a = 'V.1';
  q.wires[1].a = 'V.0';
  assert(sim(q, 0.13).L.failed);
  q.parts[1].k = 'cap';
  q.parts[1].v = 0.001;
  assert(sim(q, 0.003).L.warning);
  assert(
    sim(
      c(
        'q',
        'V:supply R:resistor:10 B:resistor:470 Q:npn',
        'V.0,R.0,B.0 R.1,Q.0 B.1,Q.2 V.1,Q.1'
      ),
      0.11
    ).Q.failed
  );
  assert.match(new Engine(c('short', 'V:aa', 'V.0,V.1')).error, /short/);
  assert.match(
    new Engine(c('fight', 'V:aa W:nine', 'V.0,W.0 V.1,W.1')).error,
    /different/
  );
});
test('gates, floating and invalid', () => {
  for (let [k, bits] of Object.entries({
    and: '0001',
    or: '0111',
    xor: '0110',
    nand: '1110',
    nor: '1000',
    not: '1010'
  })) {
    let q = c(
      k,
      'A:input B:input Y:' + k,
      k === 'not' ? 'A.0,Y.0' : 'A.0,Y.0 B.0,Y.1'
    );
    for (let j = 0; j < 4; j++) {
      q.parts[0].on = !!(j & 1);
      q.parts[1].on = !!(j & 2);
      near(sim(q).Y.v, 5 * Number(bits[j]));
    }
    q.wires = [];
    assert.match(sim(q).Y.warning, /Floating/);
    assert.match(
      sim(
        c('invalid', 'V:supply:2 Y:' + k, 'V.0,Y.0,Y.' + (k === 'not' ? 0 : 1))
      ).Y.warning,
      /Invalid/
    );
  }
});
test('edge memory, carry, bounce, debounce', () => {
  let q = structuredClone(examples[14]);
  let e = new Engine(q);
  assert.equal(e.advance(0.27).readings.F.num, 1);
  assert.equal(e.advance(0.32).readings.F.num, 1);
  assert.equal(e.advance(0.2).readings.F.num, 0);
  for (let debounce of [false, true]) {
    let q = structuredClone(stages.bounce);
    q.parts[0].debounce = debounce;
    let e = new Engine(q);
    e.advance(0.01);
    for (let j = 0; j < 16; j++) {
      q.parts[0].on = true;
      e.load(q);
      let s = e.advance(0.01).readings.N;
      if (!debounce) {
        assert(s.num > 1);
        break;
      }
      assert.equal(s.num, (j + 1) % 16);
      if (j === 15) assert(s.out[4]);
      q.parts[0].on = false;
      e.load(q);
      e.advance(0.01);
    }
  }
});
test('decoder and display', () => {
  let q = c(
    'digit',
    'A:input B:input C:input D:input Y:bcd Z:display',
    'A.0,Y.0 B.0,Y.1 C.0,Y.2 D.0,Y.3 ' +
      Array.from('abcdefg', (_, i) => 'Y.' + (i + 4) + ',Z.' + i).join(' ')
  );
  for (let n = 0; n < 16; n++) {
    q.parts.slice(0, 4).forEach((p, j) => (p.on = !!(n & (1 << j))));
    let r = sim(q);
    assert.equal(r.Z.num, n < 10 ? n : -1);
    assert.equal(r.Y.out.filter(Boolean).length, segments[n]?.length || 0);
  }
});
test('555 frequency', () => {
  let e = new Engine(examples[5]),
    high = false,
    t = [];
  for (let j = 0; j < 30000; j++) {
    e.step();
    let a = e.readings.T.v > 3;
    if (a && !high) t.push(e.time);
    high = a;
  }
  near(1 / (t[2] - t[1]), 1.44 / (76000 * 0.00001), 0.05);
});
test('NOR transistors and overloaded driver', () => {
  for (let i = 0; i < 4; i++) {
    let q = structuredClone(nor);
    q.parts[2].on = !!(i & 1);
    q.parts[3].on = !!(i & 2);
    assert.equal(sim(q).Y.v > 3.5, i === 0);
  }
  let r = sim(c('overload', 'A:input:on L:bulb B:supply:0', 'A.0,L.0 L.1,B.1'));
  assert(r.A.v < 5 && r.A.warning);
});
test('catalog, labs and portable files', () => {
  for (let k of keys) {
    assert(existsSync('public/models/' + k + '.glb'));
    assert(existsSync('public/thumb/' + k + '.webp'));
    assert(reference(k).every(Boolean));
    assert(catalog[k].ref);
  }
  assert.equal(labs.length, 14);
  assert(examples.length >= 15);
  for (let q of [...examples, initial, ...labs.map((l) => l.start)]) {
    assert.deepEqual(decode(encode(q)), q);
    assert.deepEqual(parse(JSON.stringify(q)), q);
    sim(q);
  }
  assert.throws(() => parse('{"parts":[]}'));
});
test('every lab step is reachable on the solution circuit', () => {
  const actions = [
    ['', 'S1', 'S1'],
    [
      '',
      (q) =>
        q.wires.push(
          { a: 'M.0', b: 'L.0', c: 0 },
          { a: 'M.1', b: 'L.1', c: 1 }
        ),
      (q) => q.wires.push({ a: 'A.1', b: 'V.1', c: 1 })
    ],
    ['', 'V=3', 'Graph', ''],
    ['', '', '-B'],
    ['', '', 'R=2200'],
    ['', 'S', 'S'],
    [
      '',
      'R=470',
      'Graph',
      (q) => {
        q.wires[1].b = 'D.1';
        q.wires[2].a = 'D.0';
      }
    ],
    ['', 'Graph', 'C=0.0022'],
    [(q) => (q.light = 100), (q) => (q.light = 0), ''],
    ['A B', '', 'M=0.6'],
    [
      'A',
      'B',
      'Complete',
      '',
      (q) => q.wires.push({ a: 'Y.1', b: 'R.0', c: 1 }),
      (q) => (q.parts[1].k = 'xor')
    ],
    ['', 'A', 'Complete', 'Inside'],
    ['A', 'B', 'A B I'],
    ['', '', 'K', (q) => (q.parts[0].debounce = true)]
  ];
  for (let [i, lab] of labs.entries()) {
    let q = structuredClone(lab.start);
    assert(
      lab.choices[lab.answer] && lab.steps.length >= 3 && lab.steps.length <= 6
    );
    for (let [j, [title, valid, fresh]] of lab.steps.entries()) {
      if (fresh) q = structuredClone(fresh);
      let action = actions[i][j],
        e = new Engine(q);
      if (action === 'K') e.advance(0.01);
      if (typeof action === 'function') action(q);
      else if (action === '-B') {
        q.parts = q.parts.filter((p) => p.id !== 'B');
        q.wires = q.wires.filter((w) => !w.b.startsWith('B.'));
      } else if (
        action &&
        action !== 'Graph' &&
        action !== 'Complete' &&
        action !== 'Inside'
      )
        for (let v of action.split(' ')) {
          let [id, val] = v.split('='),
            p = q.parts.find((p) => p.id === id);
          if (val) p.v = +val;
          else p.on = !p.on;
        }
      e.load(q);
      let f = e.advance(
        i === 13 && j === 0
          ? 0.32
          : i === 13 && j === 1
            ? 4.6
            : i === 7
              ? 0.12
              : i === 9
                ? 0.13
                : 0.16
      );
      assert(valid(f, q, action), lab.name + ' ' + title + ' ' + f.error);
    }
  }
});
test('meter modes, overload protection and repaired parts', () => {
  let q = c('test', 'M:dmm R:resistor V:supply', 'R.0,M.0 R.1,M.1');
  q.parts[0].mode = 'Ω';
  near(sim(q).M.read, 220);
  q.wires.push({ a: 'R.0', b: 'V.0', c: 0 }, { a: 'M.1', b: 'V.1', c: 1 });
  assert.match(sim(q).M.warning, /power/);
  let a = load('resistor');
  a.parts[0].limit = 0.01;
  let s = sim(a);
  assert(s.V.cc);
  near(s.L.i, 0.01);
  const bad = load('amp');
  let e = new Engine(bad);
  assert(e.advance(0.05).readings.L.failed);
  bad.wires.pop();
  bad.parts[1].repair = 1;
  e.load(bad);
  assert(!e.advance(0.01).readings.L.failed);
});
test('invalid clock and dangling terminal are rejected before simulation', () => {
  const q = load('clock');
  q.parts[1].v = 0;
  assert.throws(() => parse(JSON.stringify(q)));
  assert.throws(() =>
    parse(
      JSON.stringify({
        ...initial,
        wires: [{ a: 'unplaced.0', b: 'S1.0', c: 0 }]
      })
    )
  );
});
test('fractional frame times cannot make C/dt swallow the grounding conductance', () => {
  const q = c('passive', 'C:cap', '');
  const e = new Engine(q);
  for (let dt of [0.025, 0.0250000002, 0.025000001, 0.025000002])
    assert.equal(e.advance(dt).error, '');
  near(e.time, 0.1);
});

test('sources report delivered power as positive and readouts round like meters', () => {
  const e = new Engine(examples[1]);
  e.advance(0.5);
  const r = shown('supply', e.readings.V);
  assert.equal(fmt(r.i, 'A'), '2.5 mA');
  assert.equal(fmt(r.w, 'W'), '12.5 mW');
  // The panel's current display rounds 2.5 mA up, as a real supply does.
  assert.equal(fixed(Math.abs(r.i), 3), '0.003');
  // A load still reports the current it takes.
  assert(shown('resistor', e.readings.R).i > 0);
  for (const k of ['pack', 'aa', 'nine', 'wave'])
    assert.equal(shown(k, { v: 2, i: -0.1 }).w, 0.2, k);
});

test('values below what an instrument resolves read 0', () => {
  // Reverse-biased diode leakage is solver gmin, not a reading.
  assert.equal(fmt(1.67e-9, 'A'), '0 A');
  assert.equal(fmt(-3e-5, 'V'), '0 V');
  assert.equal(fixed(-0.00004, 1), '0.0');
  assert.equal(shown('diode', { v: -2.8, i: -1.7e-9 }).i, 0);
  assert.equal(fmt(2e-6, 'A'), '2 µA');
});

test('the rectifier opens its scope on generator and load voltage', () => {
  const q = examples.find((e) => e.title === 'Half-wave rectifier');
  assert.deepEqual(q.scope, ['V.v', 'R.v']);
  assert.deepEqual(parse(JSON.stringify(q)).scope, q.scope);
  for (const scope of [
    ['X.v'],
    ['V.q'],
    'V.v',
    ['V.v', 'V.i', 'R.v', 'R.i', 'D.v']
  ])
    assert.throws(() => parse(JSON.stringify({ ...q, scope })));
});

test('fast rotors are shown slowed by a clean ratio, never strobing', async () => {
  const { spinRatio, spinStep, spinTop, rpmLabel } = await import(
    '../src/bench/spin.ts'
  );
  const rad = (rpm) => (rpm * Math.PI) / 30;
  // Slow rotors turn honestly; 6,994 rpm reads like the X-ray label.
  assert.equal(spinRatio('a', rad(150)), 1);
  assert.equal(rpmLabel('b', rad(6994), true), '6,994 rpm · shown 1/50');
  assert.equal(rpmLabel('c', rad(6994), false), '6,994 rpm');
  // Every speed up to the generator's limit is shown at 1–4 turns a second
  // once slowed, and a faster rotor never looks slower within a ratio.
  let last = 0,
    ratio = 1;
  for (let w = 1; w <= 1500; w += 1) {
    const k = spinRatio('d', w),
      shown = w / k;
    assert.ok(shown <= spinTop + 1e-9);
    if (k > 1) assert.ok(shown >= spinTop * 0.35);
    if (k === ratio) assert.ok(shown >= last);
    last = shown;
    ratio = k;
    // Each 60 fps frame turns well under half the 72° blade spacing.
    assert.ok(Math.abs(spinStep('d', w, 1 / 60)) < 0.5 * ((2 * Math.PI) / 5));
  }
  // Even a long dropped frame keeps the step short and in the right direction.
  assert.ok(spinStep('e', -900, 0.2) < 0 && spinStep('e', -900, 0.2) >= -0.4);
});
