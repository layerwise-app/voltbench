import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, footprint } from '../src/bench/config.ts';
import {
  circuit as c,
  examples,
  stages,
  nor,
  parse
} from '../src/bench/circuits.ts';
import { labs } from '../src/bench/labs.ts';
import { route } from '../src/bench/route.ts';
import {
  extent,
  pinAt,
  sheet,
  symbol,
  tidy,
  placeOf
} from '../src/bench/schematic.ts';
import { figure } from '../src/bench/sketch.ts';
const all = [
  ...examples,
  ...Object.values(stages),
  nor,
  ...labs.flatMap((l) => [l.start, ...l.steps.map((s) => s[2]).filter(Boolean)])
].filter((q, i, list) => list.indexOf(q) === i);
const onGrid = (v) => Math.abs(v * 2 - Math.round(v * 2)) < 1e-6;

test('files keep amplitude, meter OFF, ribbons and sheet placement', () => {
  const good = {
    title: 't',
    parts: [
      { id: 'W', k: 'wave', x: 0, z: 0, v: 5, r: 0, peak: 2.5, mode: 'square' },
      {
        id: 'M',
        k: 'dmm',
        x: 4,
        z: 0,
        v: 0,
        r: 0,
        mode: 'OFF',
        sx: 3,
        sz: -1.5,
        sr: 90
      }
    ],
    wires: [
      { a: 'W.0', b: 'M.0', c: 0, g: 1 },
      { a: 'W.1', b: 'M.1', c: 1, g: 1 }
    ]
  };
  assert.deepEqual(parse(JSON.stringify(good)), good);
  const bad = [
    (q) => (q.parts[0].peak = 9),
    (q) => (q.parts[1].peak = 2),
    (q) => (q.parts[1].mode = 'mA'),
    (q) => (q.parts[1].sx = 1e9),
    (q) => (q.wires[0].g = 0.5)
  ];
  for (const change of bad) {
    const q = structuredClone(good);
    change(q);
    assert.throws(() => parse(JSON.stringify(q)));
  }
});

test('a ribbon joins matching terminals as one cable', () => {
  const q = c('ribbon', 'D:bcd N:display', 'D>N');
  assert.equal(q.wires.length, 7);
  assert.equal(new Set(q.wires.map((w) => w.g)).size, 1);
  q.wires.forEach((w, j) => {
    const [a, b] = [w.a, w.b].map((t) => t.split('.'));
    assert.equal(catalog.bcd.pins[+a[1]], catalog.display.pins[+b[1]]);
    assert.equal(+b[1], j);
  });
  const routed = route(q);
  assert(routed.every((r) => r.size === 7));
  // The counter example and the counting lab both carry a ribbon.
  for (const q of [examples[6], stages.decimal])
    assert(
      q.wires.some((w) => w.g !== undefined),
      q.title
    );
});

test('bench wires never pass over a part', () => {
  for (const q of all) {
    const routed = route(q);
    routed.forEach((r, i) => {
      const w = q.wires[i],
        ends = [w.a, w.b].map((t) => t.split('.')[0]);
      const pts = [r.a, ...r.via, r.b];
      for (const p of q.parts) {
        if (ends.includes(p.id)) continue;
        const [hx, hz] = footprint(p.k),
          turned = Math.round(p.r / 90) % 2,
          [ex, ez] = turned ? [hz, hx] : [hx, hz];
        for (let k = 1; k < pts.length; k++)
          for (let t = 0; t <= 1; t += 0.05) {
            const x = pts[k - 1][0] + (pts[k][0] - pts[k - 1][0]) * t,
              z = pts[k - 1][1] + (pts[k][1] - pts[k - 1][1]) * t;
            assert(
              Math.abs(x - p.x) > ex - 0.05 || Math.abs(z - p.z) > ez - 0.05,
              `${q.title}: wire ${w.a}–${w.b} crosses ${p.id}`
            );
          }
      }
    });
  }
});

test('schematics route on the grid around symbols', () => {
  for (const q of all) {
    const d = sheet(q);
    for (const p of q.parts) {
      const at = d.places.get(p.id);
      symbol(p.k).pins.forEach((_, j) =>
        assert(
          pinAt(p.k, at, j).every(onGrid),
          `${q.title}: ${p.id}.${j} off grid`
        )
      );
    }
    for (const b of d.branches)
      for (let k = 1; k < b.pts.length; k++) {
        const [a, e] = [b.pts[k - 1], b.pts[k]];
        assert(a[0] === e[0] || a[1] === e[1], `${q.title}: diagonal wire`);
        for (const p of q.parts) {
          const at = d.places.get(p.id),
            [hx, hz] = extent(p.k, at.r);
          const x0 = Math.min(a[0], e[0]),
            x1 = Math.max(a[0], e[0]),
            z0 = Math.min(a[1], e[1]),
            z1 = Math.max(a[1], e[1]);
          assert(
            !(
              x0 < at.x + hx - 0.01 &&
              x1 > at.x - hx + 0.01 &&
              z0 < at.z + hz - 0.01 &&
              z1 > at.z - hz + 0.01
            ),
            `${q.title}: wire crosses ${p.id}`
          );
        }
      }
    // Every point where three or more runs meet carries a junction dot.
    const ends = new Map();
    for (const b of d.branches)
      for (const p of [b.pts[0], b.pts.at(-1)]) {
        const key = p.join();
        ends.set(key, (ends.get(key) || 0) + 1);
      }
    const dots = new Set(d.dots.map((p) => p.join()));
    for (const [key, n] of ends)
      if (n >= 3) assert(dots.has(key), `${q.title}: missing dot at ${key}`);
  }
});

test('schematic labels stay clear of each other', () => {
  for (const q of all) {
    const d = sheet(q),
      boxes = q.parts.map((p) => {
        const l = d.labels.get(p.id),
          w =
            (['volt', 'amp', 'dmm'].includes(p.k) ? 9 : l.text.length) * 0.22 +
            0.1,
          left =
            l.anchor === 'start'
              ? l.x
              : l.anchor === 'end'
                ? l.x - w
                : l.x - w / 2;
        return [left, l.z - 0.42, left + w, l.z + 0.08, p.id];
      });
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i], boxes[j]];
        assert(
          !(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]),
          `${q.title}: labels ${a[4]} and ${b[4]} overlap`
        );
      }
  }
});

test('tidy snaps to the grid and keeps left-to-right order', () => {
  for (const q of examples) {
    const t = tidy(q);
    for (const p of t.parts) {
      assert(onGrid(p.sx) && onGrid(p.sz), `${q.title}: ${p.id} off grid`);
      assert.equal(p.sr % 90, 0);
    }
    for (const a of q.parts)
      for (const b of q.parts)
        if (b.x - a.x > 1.5 && Math.abs(b.z - a.z) < 1.5) {
          const [pa, pb] = [a, b].map((p) =>
            placeOf(t.parts.find((x) => x.id === p.id))
          );
          assert(
            pb.x > pa.x,
            `${q.title}: ${a.id} should stay left of ${b.id}`
          );
        }
  }
});

test('every part has a standalone symbol', () => {
  for (const k of Object.keys(catalog)) {
    const { svg, box } = figure({
      id: 'X',
      k,
      x: 0,
      z: 0,
      v: catalog[k].value,
      r: 0
    });
    assert(svg.length > 40, k);
    assert(box.every(Number.isFinite) && box[2] > 1 && box[3] > 1, k);
  }
});
