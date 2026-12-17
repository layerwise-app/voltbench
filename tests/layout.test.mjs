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
import { route, shadow, terminal } from '../src/bench/route.ts';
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

// Every bench a student sees: the gallery examples, each lab's starting
// bench and every bench a lab swaps in at a later step.
const benches = [
  ...examples.map((q) => ['Example “' + q.title + '”', q]),
  ...labs.flatMap((l, i) => [
    ['Lab ' + (i + 1) + ' ' + l.name + ' start', l.start],
    ...l.steps
      .map((s, j) => [
        'Lab ' + (i + 1) + ' ' + l.name + ' step ' + (j + 2),
        s[2]
      ])
      .filter((b) => b[1])
  ]),
  ...Object.entries(stages).map(([k, q]) => ['Stage ' + k, q]),
  ['Transistor NOR', nor]
];
const half = (p) => {
  const [hx, hz] = footprint(p.k);
  return Math.round(p.r / 90) % 2 ? [hz, hx] : [hx, hz];
};
// Points every 0.05 units along a polyline.
function samples(pts) {
  const out = [];
  for (let k = 1; k < pts.length; k++) {
    const [a, b] = [pts[k - 1], pts[k]],
      n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05));
    for (let s = k > 1 ? 1 : 0; s <= n; s++)
      out.push([
        a[0] + ((b[0] - a[0]) * s) / n,
        a[1] + ((b[1] - a[1]) * s) / n
      ]);
  }
  return out;
}
const within = (r, [x, z]) =>
  x > r[0] + 0.05 && x < r[1] - 0.05 && z > r[2] + 0.05 && z < r[3] - 0.05;
// First part the polyline enters: its footprint, or the mat a tall part
// hides on screen at the default camera. A lead may leave a terminal on the
// back of an opaque part behind that part until it first comes out from
// behind; glass, LED domes and the motor's fan never hide a lead.
const clear = new Set([
  'bulb',
  'lamp',
  'red',
  'green',
  'yellow',
  'blue',
  'white',
  'motor'
]);
function crossing(parts, pts, ends = []) {
  const rects = parts.map((p) => {
    const [ex, ez] = half(p);
    return [p, [p.x - ex, p.x + ex, p.z - ez, p.z + ez], shadow(p)];
  });
  const all = samples(pts),
    free = all.map(() => new Set());
  for (const [e, from] of ends) {
    const h = shadow(e.p);
    if (!h || clear.has(e.p.k) || e.t.dir[1] > -0.5) continue;
    const order = from ? all.map((_, i) => all.length - 1 - i) : all.keys();
    for (const i of order) {
      if (!within(h, all[i])) break;
      free[i].add(e.p);
    }
  }
  for (const [i, pt] of all.entries())
    for (const [p, f, h] of rects) {
      if (within(f, pt)) return p.id;
      if (h && within(h, pt) && !free[i].has(p))
        return p.id + ' (seen behind it)';
    }
  return '';
}
for (const [name, q] of benches)
  test(name + ': no lead, probe or cable crosses a part', () => {
    const routed = route(q),
      byId = new Map(q.parts.map((p) => [p.id, p])),
      end = (t) => {
        const [id, j] = t.split('.');
        return { p: byId.get(id), t: terminal(byId.get(id), +j) };
      };
    routed.forEach((r, i) => {
      const w = q.wires[i],
        label = `${w.a}–${w.b}`,
        [ea, eb] = [end(w.a), end(w.b)],
        others = q.parts.filter((p) => p !== ea.p && p !== eb.p);
      if (r.pen) {
        // The cable avoids everything; the pen leaves its part outward.
        const hit = crossing(q.parts, [r.a, ...r.via, r.b]);
        assert(!hit, `${label}: probe cable crosses ${hit}`);
        const target = [ea, eb].find(
          (e) =>
            Math.hypot(e.t.at[0] - r.pen.at[0], e.t.at[1] - r.pen.at[1]) < 1e-9
        );
        const out =
          target.t.dir[0] * r.pen.dir[0] + target.t.dir[1] * r.pen.dir[1];
        assert(out > 0.3, `${label}: probe pen points into its part`);
        const from = Math.max(0, target.t.edge) / out + 0.1;
        const pen = crossing(q.parts, [
          [
            r.pen.at[0] + r.pen.dir[0] * from,
            r.pen.at[1] + r.pen.dir[1] * from
          ],
          r.b
        ]);
        assert(!pen, `${label}: probe pen lies across ${pen}`);
        return;
      }
      if (!r.a[0] && !r.a[1] && !r.via.length) return;
      if (r.direct) {
        const hit = crossing(others, [ea.t.at, eb.t.at]);
        assert(!hit, `${label}: straight lead crosses ${hit}`);
        assert(
          ea.t.dir[0] * (eb.t.at[0] - ea.t.at[0]) +
            ea.t.dir[1] * (eb.t.at[1] - ea.t.at[1]) >
            0,
          `${label}: straight lead leaves the back of ${ea.p.id}`
        );
        return;
      }
      const hit = r.size
        ? crossing(q.parts, [r.a, ...r.via, r.b])
        : crossing(
            q.parts,
            [r.a, ...r.via, r.b],
            [
              [ea, 0],
              [eb, 1]
            ]
          );
      assert(!hit, `${label}: lead crosses ${hit}`);
      if (!r.size)
        for (const [e, x] of [
          [ea, r.a],
          [eb, r.b]
        ]) {
          const stub = crossing(
            q.parts.filter((p) => p !== e.p),
            [e.t.at, x]
          );
          assert(!stub, `${label}: lead leaves ${e.p.id} across ${stub}`);
        }
    });
  });

// Distance from point p to segment a–b.
const gap = (p, a, b) => {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = dx * dx + dz * dz,
    t = l
      ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l))
      : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz);
};
for (const [name, q] of benches)
  test(name + ': no lead runs over a pin of another net', () => {
    const byId = new Map(q.parts.map((p) => [p.id, p])),
      at = (t) => terminal(byId.get(t.split('.')[0]), +t.split('.')[1]).at;
    const up = new Map(),
      net = (t) => (up.has(t) && up.get(t) !== t ? net(up.get(t)) : t);
    for (const w of q.wires)
      if (net(w.a) !== net(w.b)) up.set(net(w.a), net(w.b));
    // Pins that stand out of their part, where a passing lead would seem to
    // join them.
    const bare = q.parts.flatMap((p) =>
      catalog[p.k].pins
        .map((_, j) => [p.id + '.' + j, terminal(p, j)])
        .filter(([, t]) => t.edge <= 0)
    );
    route(q).forEach((r, i) => {
      const w = q.wires[i];
      if (r.size) return;
      const pts = r.pen
        ? [r.a, ...r.via, r.b]
        : r.direct
          ? [at(w.a), at(w.b)]
          : [at(w.a), r.a, ...r.via, r.b, at(w.b)];
      for (const [id, t] of bare) {
        if (net(id) === net(w.a)) continue;
        for (let k = 1; k < pts.length; k++)
          assert(
            gap(t.at, pts[k - 1], pts[k]) >= 0.45,
            `${w.a}–${w.b} runs over ${id}`
          );
      }
    });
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
