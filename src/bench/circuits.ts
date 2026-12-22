import { item, initial, keys, catalog, ports, type Circuit } from './config.ts';
// parts: 'ID:key[:value|on]', nets: comma-joined terminals separated by spaces.
// 'A>B' joins the matching terminal groups of A and B with one ribbon cable.
// place: 'ID:x,z[,degrees]' for each part, in scene units; sheet: the same
// for the schematic, where a fourth number, 1, mirrors the symbol.
export function circuit(
  title: string,
  parts: string,
  nets: string,
  place = '',
  sheet = ''
): Circuit {
  let entries = parts.split(' '),
    cols = Math.ceil(Math.sqrt(entries.length * 1.55)),
    rows = Math.ceil(entries.length / cols);
  const positions = (text: string) =>
    new Map(
      text
        .split(' ')
        .filter(Boolean)
        .map((e) => {
          const [id, at] = e.split(':');
          return [id, at.split(',').map(Number)] as const;
        })
    );
  const spots = positions(place),
    drawn = positions(sheet);
  const c: Circuit = {
    title,
    parts: entries.map((entry, i) => {
      const [id, k, val] = entry.split(':'),
        j = i % cols,
        [x, z, r] = spots.get(id) || [
          (j -
            (Math.min(cols, entries.length - Math.floor(i / cols) * cols) - 1) /
              2) *
            5.6,
          (Math.floor(i / cols) - (rows - 1) / 2) * 5.8,
          0
        ];
      return item(
        k,
        id,
        x,
        z,
        val && val !== 'on' ? Number(val) : undefined,
        r || 0,
        val === 'on'
      );
    }),
    wires: []
  };
  for (const p of c.parts) {
    const at = drawn.get(p.id);
    if (at)
      Object.assign(p, {
        sx: at[0],
        sz: at[1],
        sr: at[2] || 0,
        ...(at[3] ? { sf: true } : {})
      });
  }
  let g = 0;
  nets
    .split(' ')
    .filter(Boolean)
    .forEach((group, j) => {
      if (group.includes('>')) {
        const [a, b] = group
            .split('>')
            .map((id) => c.parts.find((p) => p.id === id)!),
          name = Object.keys(ports[a.k]).find((n) => ports[b.k]?.[n])!;
        ports[a.k][name].forEach((u, i) =>
          c.wires.push({
            a: a.id + '.' + u,
            b: b.id + '.' + ports[b.k][name][i],
            c: 0,
            g
          })
        );
        g++;
        return;
      }
      // Red joins a source's +, black its −, signals alternate yellow and blue.
      const pins = group.split(','),
        source = pins
          .map((t) => t.split('.'))
          .find(
            ([id]) =>
              catalog[c.parts.find((p) => p.id === id)!.k].category ===
              'Sources'
          ),
        color = source ? +source[1] : 2 + (j % 2);
      pins
        .slice(1)
        .forEach((b, i) => c.wires.push({ a: pins[i], b, c: color }));
    });
  return c;
}
const c = circuit;
export const divider = c(
  'Voltage divider',
  'V:supply R:resistor:1000 S:resistor:1000',
  'V.0,R.0 R.1,S.0 S.1,V.1',
  'V:0,-2.8 R:-2.6,2.4 S:2.6,2.4',
  'V:0,-1 R:-2.5,2 S:2,2'
);
const timing = 'T:timer R:resistor:10000 S:resistor:33000 C:cap:0.00001';
const network = 'T.4,R.0 R.1,T.2,S.0 S.1,T.0,T.1,C.0 C.1,T.5';
const digits = 'N:count D:bcd L:display';
const bus = 'N>D D>L';
// One line per gallery card, keyed by example title.
export const blurbs: Record<string, string> = {
  'Capacitor charging': 'A capacitor charges and its current fades.',
  'Voltage divider': 'Two resistors split a 5 V supply in half.',
  'Zener regulator': 'A Zener diode holds the load near 5.1 V.',
  'Staircase light': 'Two switches run one lamp from either end.',
  'Hand generator': 'Spin the motor by hand to make a voltage.',
  '555 flasher': 'A 555 timer flashes an LED.',
  'Decimal counter': 'A clock counts 0–9 on a 7-segment display.',
  'Logic motor driver': 'An AND gate drives a motor via a transistor.',
  'Series bulbs': 'Two bulbs share the battery in one loop.',
  'Parallel bulbs': 'Each bulb gets the full battery voltage.',
  'LED current limiter': 'A resistor keeps an LED at a safe current.',
  'Half-wave rectifier': 'A diode and a capacitor turn AC into DC.',
  'NAND gate': 'Two switches drive a NAND gate. X-ray it.',
  'Half adder': 'XOR and AND add two bits: sum and carry.',
  'Frequency divider': 'A D flip-flop halves the clock frequency.'
};
export const slug = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
export const examples = [
  c(
    'Capacitor charging',
    'V:supply R:resistor:10000 C:cap:0.00047',
    'V.0,R.0 R.1,C.0 C.1,V.1',
    'V:0,-3.2 R:-2.6,2.4 C:2.8,2.4',
    'V:-0.5,-1 R:-3,2 C:1.5,2'
  ),
  divider,
  c(
    'Zener regulator',
    'V:nine R:resistor:220 Z:zener L:resistor:1000',
    'V.0,R.0 R.1,Z.1,L.0 L.1,Z.0,V.1',
    'V:-4.7,0,-90 R:1,-2.2 Z:3.9,0.4,90 L:6.5,0.4,-90',
    'V:-4,0.5,270 R:-1.5,-2,270 Z:-1.5,2,90 L:2.5,2,270'
  ),
  c(
    'Staircase light',
    'V:pack S:spdt A:spdt L:bulb',
    'V.0,S.0 S.1,A.2 S.2,A.1 A.0,L.0 L.1,V.1',
    'V:-10,0,180 S:-4.6,-0.4 A:1.6,-0.4,180 L:7.6,-0.9',
    'V:-4.5,0,270 S:-0.5,-2 A:4,-2,180 L:4,2,180'
  ),
  c(
    'Hand generator',
    'M:motor V:volt',
    'M.0,V.0 M.1,V.1',
    'M:-3.5,0.6 V:3.5,-0.4',
    'M:-2.5,0,180 V:2,0'
  ),
  c(
    '555 flasher',
    timing + ' A:resistor:330 L:red',
    network + ' T.3,A.0 A.1,L.0 L.1,T.5',
    'T:-1.5,0 R:3.8,-1.25,180 S:-1.1,-3.5,180 C:-6.5,1.6,-90 A:3.5,0.75 L:7.6,0.75',
    'T:-2,1 R:-7,-2.5,270 S:-7,2,270 C:-7,6.5,270 A:3.5,1 L:6.5,3.5,270'
  ),
  c(
    'Decimal counter',
    'K:clock ' + digits + ' G:and',
    'K.0,N.0 ' + bus + ' N.3,G.0 N.5,G.1 G.2,N.1',
    'K:-13,-2.2 N:-5.5,-1.6 D:3.7,-2 L:12.9,-2 G:-5.5,4.1,180',
    'K:-11,1 N:-4,1.5 D:4.5,1 L:12.5,1 G:3,7'
  ),
  c(
    'Logic motor driver',
    'A:input B:input R:resistor:4700 G:and Q:npn V:supply:3 M:motor D:diode',
    'A.0,G.0 B.0,G.1 G.2,R.0 R.1,Q.2 V.0,D.1,M.0 Q.0,D.0,M.1 Q.1,V.1',
    'A:-12,-0.3 B:-12,3.9 G:-5.5,1.85 R:-1,2 Q:2.5,2,-90 D:4.5,-0.3 M:4.5,-3,180 V:11,-1.5',
    'A:-11,-2 B:-11.5,3.5 R:-1,3 G:-6,3 Q:4,1,90 V:10.5,-2 M:2,-4,270 D:6,-2'
  ),
  c(
    'Series bulbs',
    'V:pack L:bulb B:bulb',
    'V.0,L.0 L.1,B.0 B.1,V.1',
    'V:-3.5,0,180 L:2,-3.1 B:2,3.1,180',
    'V:-2.5,0,270 L:1.5,-2 B:1.5,2,180'
  ),
  c(
    'Parallel bulbs',
    'V:pack L:bulb B:bulb',
    'L.0,V.0,B.0 L.1,V.1,B.1',
    'V:0,3.2 L:-4.2,-1 B:4.2,-1,180',
    'V:-3,0,270 L:0,0,270 B:3,0,270'
  ),
  c(
    'LED current limiter',
    'V:supply R:resistor D:red',
    'V.0,R.0 R.1,D.0 D.1,V.1',
    'V:0,-2.8 R:-2.4,2.4 D:2.4,2.4',
    'V:-0.5,-1.5 R:-3,1.5 D:1.5,1.5'
  ),
  {
    // Generator and load voltage side by side show the clipped half-cycles
    // and the capacitor's smoothing.
    ...c(
      'Half-wave rectifier',
      'V:wave D:diode R:resistor:1000 C:cap',
      'V.0,D.0 D.1,R.0,C.0 C.1,R.1,V.1',
      'V:0.4,-2.8 D:-3.8,1.4,-90 R:1.4,2.6,90 C:3.8,2.6,90',
      'V:-5,0,270 D:-1,-3 R:2,0,270 C:5,0,270'
    ),
    scope: ['V.v', 'R.v']
  },
  c(
    'NAND gate',
    'A:input B:input Y:nand',
    'A.0,Y.0 B.0,Y.1',
    'A:-4,-2.1 B:-4,2.1 Y:3,0',
    'A:-3,-2.5 B:-3.5,3 Y:2,2.5'
  ),
  c(
    'Half adder',
    'A:input B:input S:xor C:and',
    'A.0,S.0 A.0,C.0 B.0,S.1 B.0,C.1',
    'A:-6.5,-2.6 B:-6.5,2.6 S:3,-2.2 C:3,2.2',
    'A:-4,-2.5 B:-3,3 S:1.5,-2 C:2.5,2.5'
  ),
  c(
    'Frequency divider',
    'K:clock F:flip',
    'K.0,F.1 F.3,F.0',
    'K:-4.2,0.2 F:3.2,0',
    'K:-4,0.5 F:2.5,0'
  )
];
export const nor = c(
  'Transistor NOR',
  'V:supply R:resistor:1000 A:input B:input H:resistor:10000 I:resistor:10000 Q:npn P:npn Y:probe',
  'V.0,R.0 Q.0,P.0,R.1,Y.0 A.0,H.0 B.0,I.0 H.1,Q.2 I.1,P.2 V.1,P.1,Q.1',
  'V:9,3.1 R:6.6,-3,90 A:-12,-2.2 B:-12,3.4 H:-6.6,-2.05 I:-6.6,3.55 Q:-2.2,-2.05,-90 P:2.6,-2.05,-90 Y:10,-5.13,90',
  'V:14,-3.5,270 R:7,-5,270 A:-8.5,-1 B:-8.5,4 H:-3,-1 I:-3,4 Q:1.5,-1 P:6.5,-1 Y:11.5,-3'
);
export const stages = {
  floating: c(
    'Pull-down resistor',
    'A:input:on Y:nand R:resistor:10000 V:supply',
    'A.0,Y.0 R.1,V.1',
    'A:-5.5,-1.6 Y:1.5,-0.4 R:-1.2,3,-90 V:7.6,5.4',
    'A:-5.5,-2 Y:0,-1.5 R:0,3 V:4.5,3,180'
  ),
  first: initial,
  measuring: c(
    'Meter connections',
    'V:pack A:amp L:bulb M:volt',
    'V.0,A.0 A.1,L.0 L.1,V.1',
    'V:-6,1.5,90 A:0,-2.5 L:5,1.5 M:11,1',
    'V:-5,1,270 A:-2,-2.5,270 L:-2,2.5,270 M:4.5,-1.5'
  ),
  ohm: c(
    'Load line',
    'V:supply:1 R:resistor:100',
    'V.0,R.0 R.1,V.1',
    'V:0,-2.6 R:0,2.4',
    'V:0,-1 R:0,2'
  ),
  internal: c(
    'Terminal voltage',
    'V:aa S:switch L:bulb',
    'V.0,S.0 S.1,L.0 L.1,V.1',
    'V:-5.65,0,90 S:1.35,0 L:6.85,-0.5',
    'V:-2.5,0,270 S:1.5,-2 L:1.5,2,180'
  ),
  night: c(
    'Night light',
    'V:supply R:resistor:4700 H:ldr B:resistor:2200 Q:npn L:lamp',
    'V.0,R.0,L.0 L.1,Q.0 R.1,B.0,H.0 B.1,Q.2 V.1,H.1,Q.1',
    'V:-7.1,3.5 R:-2.1,-2.6,-90 H:-2.1,1.6,-90 B:0.8,0.5 Q:4.4,0.5,-90 L:7.4,-4.5',
    'V:-6,0,270 R:-2,-2.5,270 H:-2,2.5,270 B:0.5,0 Q:3.5,0 L:4,-4,270'
  ),
  full: c(
    'Full adder',
    'A:input B:input I:input X:xor C:and S:xor D:and O:or L:red R:resistor:330 V:supply H:resistor:330 J:green',
    'A.0,X.0,C.0 B.0,X.1,C.1 X.2,S.0,D.0 I.0,S.1,D.1 C.2,O.0 D.2,O.1 S.2,R.0 R.1,L.0 L.1,V.1,J.1 O.2,H.0 H.1,J.0',
    'A:-16,-6.2 B:-16,-2.2 I:-16,4.4 X:-8.9,-4.4 C:-8.9,0.4 S:-1.6,-3.6 D:-1.6,1.6 O:5.4,2.4 R:3,-3.45 L:6.8,-3.45 V:13.5,-2.5 H:9.9,2.55 J:13.7,2.55',
    'A:-16,-1 B:-24,-1 I:-0.5,1 X:-10.5,-4,0,1 C:-10.5,8 S:4,-7.5 D:4,5.5,0,1 O:10.5,8,0,1 L:15.5,-1 R:10.5,-1 V:23.5,-1,180 H:15.5,8 J:20,8'
  ),
  decimal: c(
    '555 decade',
    timing + ' ' + digits + ' G:and',
    network + ' T.3,N.0 ' + bus + ' N.3,G.0 N.5,G.1 G.2,N.1',
    'T:-13.7,-1.6 R:-8.4,-2.85,180 S:-13.3,-5.1,180 C:-18.7,0,-90 N:-1.7,-1.6 D:7.5,-2 L:16.7,-2 G:-1.7,4.1,180',
    'T:-12,1 R:-17,-2.5,270 S:-17,2,270 C:-17,6.5,270 N:-4,1.5 D:4.5,1 L:12.5,1 G:3,7'
  ),
  bounce: c(
    'Contact bounce',
    'K:button N:count R:input',
    'K.0,N.0 R.0,N.1',
    'K:-6.2,-0.4 R:-6.2,3.6 N:0.9,0',
    'K:-4,-2.5 N:2,-2 R:-4,3'
  )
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
          ? ['A', 'V', 'Ω', 'OFF']
          : p.k === 'wave'
            ? ['sine', 'square']
            : []
      ).includes(p.mode)
    )
      return true;
    if (
      p.peak !== undefined &&
      (p.k !== 'wave' || !Number.isFinite(p.peak) || p.peak < 0.5 || p.peak > 5)
    )
      return true;
    if (
      [p.sx, p.sz, p.sr].some(
        (n) => n !== undefined && (!Number.isFinite(n) || Math.abs(n) > 500)
      )
    )
      return true;
    if (
      p.spin !== undefined &&
      (!Number.isFinite(p.spin) || Math.abs(p.spin) > 1500)
    )
      return true;
    if (
      (['on', 'debounce', 'sf'] as const).some(
        (k) => Object.hasOwn(p, k) && typeof p[k] !== 'boolean'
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
  if (
    c.scope !== undefined &&
    (!Array.isArray(c.scope) ||
      c.scope.length > 4 ||
      c.scope.some(
        (k) =>
          typeof k !== 'string' ||
          !/^\w{1,16}\.[vi]$/.test(k) ||
          !c.parts?.some((p) => p.id === k.split('.')[0])
      ))
  )
    throw Error('Invalid scope');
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
      (w) =>
        !valid(w.a) ||
        !valid(w.b) ||
        ![0, 1, 2, 3].includes(w.c) ||
        (w.g !== undefined && !Number.isInteger(w.g))
    )
  )
    throw Error('Invalid circuit file');
  return c;
}
export const encode = (c: Circuit) => encodeURIComponent(JSON.stringify(c));
export const decode = (s: string) => parse(decodeURIComponent(s));
