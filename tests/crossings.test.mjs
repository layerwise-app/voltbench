import test from 'node:test';
import assert from 'node:assert/strict';
import {
  circuit as c,
  examples,
  stages,
  nor,
  parse
} from '../src/bench/circuits.ts';
import { embed, planar } from '../src/bench/planar.ts';
import {
  around,
  nets,
  pinAt,
  placeOf,
  reach,
  sheet,
  tidy
} from '../src/bench/schematic.ts';
import { markup } from '../src/bench/sketch.ts';
// Points where wires of different nets meet, found from the drawn branches.
function crossings(d) {
  const segs = d.branches.flatMap((b) =>
      b.pts.slice(1).map((q, k) => ({ net: b.net, p: b.pts[k], q }))
    ),
    out = new Set(),
    on = (v, a, b) => v >= Math.min(a, b) && v <= Math.max(a, b);
  for (const h of segs)
    for (const v of segs)
      if (
        h.net !== v.net &&
        h.p[1] === h.q[1] &&
        v.p[0] === v.q[0] &&
        on(v.p[0], h.p[0], h.q[0]) &&
        on(h.p[1], v.p[1], v.q[1])
      )
        out.add(v.p[0] + ',' + h.p[1]);
  return [...out];
}
const bare = (q) => ({
  ...q,
  parts: q.parts.map((p) => ({
    ...p,
    sx: undefined,
    sz: undefined,
    sr: undefined,
    sf: undefined
  }))
});
const orders = (a) =>
  a.length < 2
    ? [a]
    : a.flatMap((x, i) =>
        orders(a.filter((_, j) => j !== i)).map((r) => [x, ...r])
      );

test('a series loop never crosses, whatever order its parts came in', () => {
  for (const parts of orders(['B:pack', 'S:switch:on', 'L:bulb', 'M:motor']))
    for (const loop of [
      'B.0,S.0 S.1,L.0 L.1,M.0 M.1,B.1',
      'B.0,S.0 S.1,M.0 M.1,L.0 L.1,B.1'
    ]) {
      const q = c('Series loop', parts.join(' '), loop);
      for (const d of [sheet(q), sheet(tidy(q))])
        assert.deepEqual(crossings(d), [], parts.join(' ') + ' | ' + loop);
    }
});

const crossed = ['Decimal counter', '555 decade'];
for (const q of [...examples, ...Object.values(stages), nor])
  test(q.title + ': crosses only when it has to', () => {
    const clean = planar(q, nets(q), around);
    assert.equal(clean, !crossed.includes(q.title));
    for (const [how, d] of [
      ['as placed', sheet(q)],
      ['tidied', sheet(tidy(q))]
    ])
      assert.equal(crossings(d).length, clean ? 0 : 1, how);
  });

test('parts without a sheet place are laid out without crossings', () => {
  for (const q of [examples[5], examples[13], nor])
    assert.deepEqual(crossings(sheet(bare(q))), [], q.title);
});

test('mirroring a symbol moves its terminals and survives a file', () => {
  assert.deepEqual(pinAt('and', { x: 0, z: 0, r: 0 }, 0), [-2, -0.5]);
  assert.deepEqual(pinAt('and', { x: 0, z: 0, r: 0, f: true }, 0), [-2, 0.5]);
  const q = c('m', 'A:input G:and', 'A.0,G.0', '', 'A:-4,0 G:1,0,0,1');
  assert.equal(q.parts[1].sf, true);
  assert.equal(placeOf(q.parts[1]).f, true);
  assert.deepEqual(parse(JSON.stringify(q)).parts[1].sf, true);
  q.parts[1].sf = 1;
  assert.throws(() => parse(JSON.stringify(q)));
  // Text in a mirrored symbol is turned back upright.
  q.parts[1].sf = true;
  const svg = markup(sheet({ ...q }), false);
  assert.match(svg, /data-part="G"[^>]*scale\(1 -1\)/);
  assert.match(svg, /scale\(1 -1\) rotate\(0\)"[^>]*>A</);
});

test('a crossing hops with a gap and has no dot; junctions keep theirs', () => {
  const d = sheet(examples.find((q) => q.title === 'Decimal counter')),
    [at] = crossings(d);
  assert.deepEqual(
    d.hops.map((h) => h.x + ',' + h.z),
    [at]
  );
  assert(d.dots.length > 0);
  assert(!d.dots.some((q) => q.join() === at));
  const [x, z] = at.split(',').map(Number);
  // One wire arcs over, the other is broken, and no line passes through.
  const near = d.strokes
    .flat()
    .flatMap((s) => s.slice(1).map((q, k) => [s[k], q]))
    .filter(
      ([a, b]) =>
        Math.hypot((a[0] + b[0]) / 2 - x, (a[1] + b[1]) / 2 - z + 0.2) < 0.12
    );
  assert(near.length > 0, 'the hop has a crown');
  assert(
    near.every(([a, b]) => a[0] !== b[0]),
    'the wire below leaves a gap'
  );
  assert(d.strokes.some((s) => s.length === 2));
});

test('a crossing nobody can avoid is drawn, not hidden under a symbol', () => {
  // Three nets each joined to three others: no drawing is free of crossings.
  const nodes = Array.from({ length: 6 }, () => []),
    parts = ['V:supply'];
  for (const a of [0, 1, 2])
    for (const b of [3, 4, 5]) {
      const id = 'R' + parts.length;
      parts.push(id + ':resistor:100');
      nodes[a].push(id + '.0');
      nodes[b].push(id + '.1');
    }
  nodes[0].push('V.0');
  nodes[1].push('V.1');
  const q = tidy(c('K33', parts.join(' '), nodes.map(String).join(' '))),
    d = sheet(q);
  assert.equal(planar(q, nets(q), around), false);
  assert(crossings(d).length > 0);
  assert.equal(d.hops.length, crossings(d).length);
  const boxes = q.parts.map((p) => {
    const at = placeOf(p),
      b = reach(p.k, at.r, at.f);
    return [at.x + b[0], at.z + b[1], at.x + b[2], at.z + b[3]];
  });
  boxes.forEach((a, i) =>
    boxes.slice(i + 1).forEach((b, j) => {
      const over = a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
      assert(!over, q.parts[i].id + ' covers ' + q.parts[i + j + 1].id);
    })
  );
});

// A cube: eight nets, each joining three parts, and twelve parts.
const cube = () => {
  const nodes = Array.from({ length: 8 }, () => []),
    parts = [];
  for (let a = 0; a < 8; a++)
    for (const bit of [1, 2, 4]) {
      if (a & bit) continue;
      const id = 'R' + (parts.length + 1);
      parts.push(id + ':resistor:100');
      nodes[a].push(id + '.0');
      nodes[a | bit].push(id + '.1');
    }
  return c('Cube', parts.join(' '), nodes.map(String).join(' '));
};

test('a plane drawing of a circuit has no lines that cross', () => {
  const q = cube(),
    list = nets(q),
    { parts, nets: middles } = embed(q, list, around),
    lines = list.flatMap((net, g) =>
      net.pins.map((t) => {
        const i = q.parts.findIndex((p) => p.id === t.split('.')[0]);
        return { g, i, a: middles[g], b: parts[i] };
      })
    ),
    side = (a, b, p) =>
      (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  assert.equal(lines.length, 24);
  for (const s of lines)
    for (const t of lines) {
      if (s.g === t.g || s.i === t.i) continue;
      assert(
        side(s.a, s.b, t.a) * side(s.a, s.b, t.b) > 0 ||
          side(t.a, t.b, s.a) * side(t.a, t.b, s.b) > 0,
        [s.g, s.i, t.g, t.i].join()
      );
    }
});

test('a dense planar circuit tidies clean, and the same way each time', () => {
  const places = (q) => q.parts.map((p) => [p.sx, p.sz, p.sr, p.sf]),
    q = tidy(cube());
  assert.deepEqual(crossings(sheet(q)), []);
  assert.deepEqual(places(tidy(cube())), places(q));
});

test('the planarity check knows the classic graphs', () => {
  const graph = (n, edges) =>
    planar(
      { title: '', wires: [], parts: edges.map((_, i) => ({ id: 'P' + i })) },
      Array.from({ length: n }, (_, v) => ({
        pins: edges.flatMap(([a, b], i) => [
          ...(a === v ? ['P' + i + '.0'] : []),
          ...(b === v ? ['P' + i + '.1'] : [])
        ])
      })),
      () => [0, 1]
    );
  const full = (n) =>
      Array.from({ length: n }, (_, a) =>
        Array.from({ length: n - a - 1 }, (_, b) => [a, a + b + 1])
      ).flat(),
    three = [0, 1, 2].flatMap((a) => [3, 4, 5].map((b) => [a, b]));
  assert.equal(graph(4, full(4)), true);
  assert.equal(graph(5, full(5)), false);
  assert.equal(graph(5, full(5).slice(1)), true);
  assert.equal(graph(6, three), false);
  assert.equal(graph(6, three.slice(1)), true);
});
