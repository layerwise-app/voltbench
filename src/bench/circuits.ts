import { item, initial, keys, catalog, type Circuit } from './config.ts';
export function circuit(title: string, parts: string, nets: string): Circuit {
  let entries = parts.split(' '),
    cols = Math.ceil(Math.sqrt(entries.length * 1.55)),
    rows = Math.ceil(entries.length / cols);
  return {
    title,
    parts: entries.map((entry, i) => {
      const [id, k, val] = entry.split(':'),
        j = i % cols;
      return item(
        k,
        id,
        (j -
          (Math.min(cols, entries.length - Math.floor(i / cols) * cols) - 1) /
            2) *
          5.6,
        (Math.floor(i / cols) - (rows - 1) / 2) * 5.8,
        val && val !== 'on' ? Number(val) : undefined,
        0,
        val === 'on'
      );
    }),
    wires: nets
      .split(' ')
      .filter(Boolean)
      .flatMap((group, j) => {
        const pins = group.split(',');
        return pins.slice(1).map((b, i) => ({ a: pins[i], b, c: j % 4 }));
      })
  };
}
const c = circuit;
export const divider = c(
  'Voltage divider',
  'V:supply R:resistor:1000 S:resistor:1000',
  'V.0,R.0 R.1,S.0 S.1,V.1'
);
const timing = 'T:timer R:resistor:10000 S:resistor:33000 C:cap:0.00001';
const network = 'T.4,R.0 R.1,T.2,S.0 S.1,C.0,T.0,T.1 C.1,T.5';
const digits = 'N:count D:bcd L:display';
const bus =
  'N.2,D.0 N.3,D.1 N.4,D.2 N.5,D.3 ' +
  Array.from('abcdefg', (_, j) => 'D.' + (j + 4) + ',L.' + j).join(' ');
export const examples = [
  c(
    'Capacitor charging',
    'V:supply R:resistor:10000 C:cap:0.00047',
    'V.0,R.0 R.1,C.0 C.1,V.1'
  ),
  divider,
  c(
    'Zener regulator',
    'V:nine R:resistor:220 Z:zener L:resistor:1000',
    'V.0,R.0 R.1,Z.1,L.0 L.1,Z.0,V.1'
  ),
  c(
    'Staircase light',
    'V:pack S:spdt A:spdt L:bulb',
    'V.0,S.0 S.1,A.1 S.2,A.2 A.0,L.0 L.1,V.1'
  ),
  c('Hand generator', 'M:motor V:volt', 'M.0,V.0 M.1,V.1'),
  c(
    '555 flasher',
    timing + ' A:resistor:330 L:red',
    network + ' T.3,A.0 A.1,L.0 L.1,T.5'
  ),
  c(
    'Decimal counter',
    'K:clock ' + digits + ' G:and',
    bus + ' K.0,N.0 N.3,G.0 N.5,G.1 G.2,N.1'
  ),
  c(
    'Logic motor driver',
    'A:input B:input R:resistor:4700 G:and Q:npn V:supply:3 M:motor D:diode',
    'A.0,G.0 B.0,G.1 G.2,R.0 R.1,Q.2 V.0,M.0,D.1 M.1,Q.0,D.0 Q.1,V.1'
  ),
  c('Series bulbs', 'V:pack L:bulb B:bulb', 'V.0,L.0 L.1,B.0 B.1,V.1'),
  c('Parallel bulbs', 'V:pack L:bulb B:bulb', 'V.0,L.0,B.0 V.1,L.1,B.1'),
  c(
    'LED current limiter',
    'V:supply R:resistor D:red',
    'V.0,R.0 R.1,D.0 D.1,V.1'
  ),
  c(
    'Half-wave rectifier',
    'V:wave D:diode R:resistor:1000 C:cap',
    'V.0,D.0 D.1,R.0,C.0 C.1,R.1,V.1'
  ),
  c('NAND gate', 'A:input B:input Y:nand', 'A.0,Y.0 B.0,Y.1'),
  c('Half adder', 'A:input B:input S:xor C:and', 'A.0,S.0,C.0 B.0,S.1,C.1'),
  c('Frequency divider', 'K:clock F:flip', 'K.0,F.1 F.3,F.0')
];
export const nor = c(
  'Transistor NOR',
  'V:supply R:resistor:1000 A:input B:input H:resistor:10000 I:resistor:10000 Q:npn P:npn Y:probe',
  'V.0,R.0 R.1,Q.0,P.0,Y.0 A.0,H.0 B.0,I.0 H.1,Q.2 I.1,P.2 V.1,Q.1,P.1'
);
export const stages = {
  floating: c(
    'Pull-down resistor',
    'A:input:on Y:nand R:resistor:10000 V:supply',
    'A.0,Y.0 R.1,V.1'
  ),
  first: initial,
  measuring: c(
    'Meter connections',
    'V:pack A:amp L:bulb M:volt',
    'V.0,A.0 A.1,L.0 L.1,V.1'
  ),
  ohm: c('Load line', 'V:supply:1 R:resistor:100', 'V.0,R.0 R.1,V.1'),
  internal: c(
    'Terminal voltage',
    'V:aa S:switch L:bulb',
    'V.0,S.0 S.1,L.0 L.1,V.1'
  ),
  night: c(
    'Night light',
    'V:supply R:resistor:4700 H:ldr B:resistor:2200 Q:npn L:lamp',
    'V.0,L.0,R.0 L.1,Q.0 R.1,H.0,B.0 B.1,Q.2 V.1,Q.1,H.1'
  ),
  full: c(
    'Full adder',
    'A:input B:input I:input X:xor C:and S:xor D:and O:or L:red R:resistor:330 V:supply H:resistor:330 J:green',
    'A.0,X.0,C.0 B.0,X.1,C.1 X.2,S.0,D.0 I.0,S.1,D.1 C.2,O.0 D.2,O.1 S.2,R.0 R.1,L.0 L.1,V.1,J.1 O.2,H.0 H.1,J.0'
  ),
  decimal: c(
    '555 decade',
    timing + ' ' + digits + ' G:and',
    network + ' ' + bus + ' T.3,N.0 N.3,G.0 N.5,G.1 G.2,N.1'
  ),
  bounce: c('Contact bounce', 'K:button N:count R:input', 'K.0,N.0 R.0,N.1')
};
export function parse(text: string): Circuit {
  let c: Circuit = JSON.parse(text);
  const invalidPart = (p: (typeof c.parts)[number]) => {
    if (
      typeof p.id !== 'string' ||
      Object.hasOwn(Object.prototype, p.id) ||
      !keys.includes(p.k) ||
      !Number.isFinite(p.v)
    )
      return true;
    if (
      p.limit !== undefined &&
      (!Number.isFinite(p.limit) || p.limit < 0.01 || p.limit > 2)
    )
      return true;
    if (
      p.mode !== undefined &&
      !(
        p.k === 'dmm'
          ? ['A', 'V', 'Ω']
          : p.k === 'wave'
            ? ['sine', 'square']
            : []
      ).includes(p.mode)
    )
      return true;
    if (
      p.spin !== undefined &&
      (!Number.isFinite(p.spin) || Math.abs(p.spin) > 1500)
    )
      return true;
    if (
      ['on', 'debounce'].some(
        (k) =>
          Object.hasOwn(p, k) && typeof p[k as 'on' | 'debounce'] !== 'boolean'
      )
    )
      return true;
    const ranges: Record<string, number[]> = {
      resistor: [10, 1e6],
      motor: [0, 1],
      pot: [0, 1],
      cap: [0.00001, 0.0022],
      wave: [0.5, 60],
      clock: [0.5, 1000],
      supply: [0, 15]
    };
    let [lo, hi] = ranges[p.k] || [catalog[p.k].value, catalog[p.k].value];
    return p.v < lo || p.v > hi || Math.abs(p.x) > 500 || Math.abs(p.z) > 500;
  };
  if (
    (c.light !== undefined &&
      (!Number.isFinite(c.light) || c.light < 0 || c.light > 100)) ||
    (c.drain !== undefined && ![0, 100].includes(c.drain))
  )
    throw Error('Invalid controls');
  const valid = (x: string) =>
    c.parts.some((p) => catalog[p.k].pins.some((_, i) => x === p.id + '.' + i));
  if (
    typeof c.title !== 'string' ||
    !Array.isArray(c.parts) ||
    !Array.isArray(c.wires) ||
    c.parts.length > 100 ||
    c.wires.length > 300 ||
    new Set(c.parts.map((p) => p.id)).size !== c.parts.length ||
    c.parts.some(
      (p) =>
        invalidPart(p) ||
        !/^\w{1,16}$/.test(p.id) ||
        ![p.x, p.z, p.v, p.r].every(Number.isFinite) ||
        p.v < 0 ||
        p.v > 1e6 ||
        (catalog[p.k].category === 'Sources' && p.v > 15) ||
        (p.k === 'clock' && p.v > 1000)
    ) ||
    c.wires.some(
      (w) => !valid(w.a) || !valid(w.b) || ![0, 1, 2, 3].includes(w.c)
    )
  )
    throw Error('Invalid circuit file');
  return c;
}
export const encode = (c: Circuit) => encodeURIComponent(JSON.stringify(c));
export const decode = (s: string) => parse(decodeURIComponent(s));
