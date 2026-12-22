export const config = {
  name: 'Voltbench',
  font: 'DM Sans Variable',
  mono: 'IBM Plex Mono',
  paper: '#faf9f5',
  ink: '#20251f',
  accent: '#ffbf30',
  mat: '#10463e',
  leads: ['#df231b', '#181a20', '#ffbe14', '#246ce9'],
  overlays: {
    current: '#a6f5ff',
    low: '#2378ff',
    high: '#ff4013',
    hot: '#ff3608',
    logic: {
      High: '#ff5240',
      Low: '#4fbaff',
      Invalid: '#ffb522',
      Floating: '#aaaaaa'
    }
  },
  low: 1.5,
  high: 3.5,
  rail: 5,
  out: 40,
  maxOut: 0.025,
  dmm: 1e7,
  analog: 2e4,
  range: 10,
  shunt: 0.1,
  fuse: 1,
  dt: 50e-6,
  catchUp: 0.05,
  gmin: 1e-11,
  wire: 0.001,
  iterations: 60,
  motor: { r: 3, l: 0.0004, k: 0.0028, j: 4e-7, b: 2e-7 },
  lamp: { ambient: 293, hot: 2500, tau: 0.035 },
  ledMax: 0.05,
  reverse: 5,
  bjtMax: 0.2,
  br: 0.18,
  vt: 0.025865,
  isN: 6.734e-15,
  isP: 1.41e-15
};
export type Spec = {
  name: string;
  category: string;
  ref: string;
  value: number;
  rating: string;
  pins: string[];
  inputs: number;
  max: number;
  res: number;
  delay: number;
  model: string;
};
function part(
  name: string,
  category: string,
  ref: string,
  value: number,
  rating: string,
  pins = '+ −',
  inputs = -1,
  max = 0,
  res = 0,
  model = '',
  delay = 0
): Spec {
  return {
    name,
    category,
    ref,
    value,
    rating,
    pins: pins.split(' '),
    inputs,
    max,
    res,
    delay,
    model
  };
}
function logic(name: string, pins: string, inputs: number, delay = 0) {
  return part(
    name,
    'Logic',
    'U',
    name === 'Clock' ? 2 : 0,
    '5 V · 25 mA',
    pins,
    inputs,
    0,
    0,
    'board',
    delay
  );
}
const led = (color: string, v: number) =>
  part(
    color + ' LED',
    'Light',
    'D',
    v,
    v.toFixed(1) + ' V at 20 mA',
    'A K',
    -1,
    config.ledMax,
    4,
    'led'
  );
export const catalog: Record<string, Spec> = {
  pack: part(
    'Battery pack',
    'Sources',
    'B',
    2.4,
    '2 × 1.2 V NiMH',
    '+ −',
    -1,
    0,
    0.06
  ),
  aa: part(
    'AA cell',
    'Sources',
    'B',
    1.6,
    '1.5 V alkaline',
    '+ −',
    -1,
    0,
    0.15
  ),
  nine: part(
    '9 V battery',
    'Sources',
    'B',
    9,
    '9 V alkaline',
    '+ −',
    -1,
    0,
    1.5
  ),
  supply: part(
    'DC supply',
    'Sources',
    'V',
    5,
    '0–15 V · CC',
    '+ −',
    -1,
    0,
    0.0001
  ),
  wave: part(
    'Signal generator',
    'Sources',
    'V',
    2,
    '0.5–60 Hz · 0.5–5 V peak',
    '+ −',
    -1,
    0,
    1
  ),
  switch: part('Switch', 'Switches', 'S', 0, 'SPST', '1 2'),
  push: part('Push button', 'Switches', 'S', 0, 'Normally open', '1 2'),
  spdt: part('2-way switch', 'Switches', 'S', 0, 'SPDT', 'C 1 2'),
  bulb: part('Bulb', 'Light', 'L', 2.5, '2.5 V · 0.30 A', '1 2', -1, 0.3),
  lamp: part(
    '6.3 V bulb',
    'Light',
    'L',
    6.3,
    '6.3 V · 0.15 A',
    '1 2',
    -1,
    0.15,
    0,
    'bulb'
  ),
  red: led('Red', 2),
  green: led('Green', 2.2),
  yellow: led('Yellow', 2.1),
  blue: led('Blue', 3.1),
  white: led('White', 3.1),
  resistor: part(
    'Resistor',
    'Passive',
    'R',
    220,
    '10 Ω–1 MΩ · ¼ W',
    '1 2',
    -1,
    0.25
  ),
  pot: part('Potentiometer', 'Passive', 'R', 0.5, '10 kΩ', '1 2 W'),
  ldr: part('Light sensor', 'Passive', 'R', 0, '1–100 kΩ', '1 2'),
  cap: part('Capacitor', 'Passive', 'C', 0.00047, '10–2,200 µF'),
  ceramic: part('Ceramic', 'Passive', 'C', 1e-7, '100 nF', '1 2'),
  diode: part(
    'Diode',
    'Semiconductors',
    'D',
    0.7,
    '1N4001 · 1 A',
    'A K',
    -1,
    1,
    0.08
  ),
  zener: part(
    'Zener',
    'Semiconductors',
    'D',
    5.1,
    '1N4733A · 5.1 V',
    'A K',
    -1,
    1,
    0.1
  ),
  npn: part(
    'NPN transistor',
    'Semiconductors',
    'Q',
    180,
    '2N3904 · 200 mA',
    'C E B',
    -1,
    0.2,
    0,
    'npn'
  ),
  pnp: part(
    'PNP transistor',
    'Semiconductors',
    'Q',
    150,
    '2N3906 · 200 mA',
    'C E B',
    -1,
    0.2,
    0,
    'npn'
  ),
  motor: part('Motor', 'Motion & safety', 'M', 0, '3 V DC'),
  fuse: part('Fuse', 'Motion & safety', 'F', 0.25, '250 mA', '1 2'),
  fuse1: part(
    '1 A fuse',
    'Motion & safety',
    'F',
    1,
    '1 A',
    '1 2',
    -1,
    1,
    0,
    'fuse'
  ),
  volt: part('Voltmeter', 'Meters', 'V', 0, '10 V · 20 kΩ/V'),
  amp: part(
    'Ammeter',
    'Meters',
    'A',
    0,
    '1 A · fused',
    '+ −',
    -1,
    1,
    0,
    'volt'
  ),
  dmm: part('Multimeter', 'Meters', 'M', 0, '10 MΩ · 1 A', 'VΩA COM'),
  probe: part('Logic probe', 'Meters', 'P', 0, '5 V', 'Tip'),
  input: logic('Logic switch', 'Y', 0),
  button: logic('Logic button', 'Y', 0),
  clock: logic('Clock', 'Y', 0),
  not: logic('NOT', 'A Y', 1, 9),
  and: logic('AND', 'A B Y', 2, 10),
  or: logic('OR', 'A B Y', 2, 10),
  nand: logic('NAND', 'A B Y', 2, 9),
  nor: logic('NOR', 'A B Y', 2, 9),
  xor: logic('XOR', 'A B Y', 2, 12),
  flip: logic('D flip-flop', 'D CLK Q Q̅', 2, 20),
  count: logic('Counter', 'CLK R Q0 Q1 Q2 Q3 CO', 2, 25),
  bcd: logic('BCD decoder', '1 2 4 8 a b c d e f g', 4),
  display: logic('7-segment', 'a b c d e f g', 7),
  timer: logic('555 timer', 'TR TH DIS OUT +5 GND', 2)
};
export type Item = {
  id: string;
  k: string;
  x: number;
  z: number;
  r: number;
  v: number;
  on?: boolean;
  mode?: string;
  limit?: number;
  debounce?: boolean;
  spin?: number;
  repair?: number;
  peak?: number;
  sx?: number;
  sz?: number;
  sr?: number;
  sf?: boolean;
};
// Wires that share g are drawn as one flat ribbon cable.
export type Wire = { a: string; b: string; c: number; g?: number };
export type Circuit = {
  title: string;
  parts: Item[];
  wires: Wire[];
  light?: number;
  ideal?: boolean;
  drain?: number;
  // Scope traces to open with, as part id and quantity: 'V.v', 'R.i'.
  scope?: string[];
};
export function item(
  k: string,
  id: string,
  x = 0,
  z = 0,
  v = catalog[k].value,
  r = 0,
  on = false
): Item {
  return { id, k, x, z, v, r, on };
}
export const initial: Circuit = {
  title: 'Simple circuit',
  parts: [
    item('pack', 'B1', -4.9, -0.78, undefined, 11),
    item('bulb', 'L1', 4.25, -0.55, undefined, 13),
    item('switch', 'S1', 0.15, 4.23, 0, 0, true)
  ],
  wires: [
    { a: 'B1.0', b: 'S1.0', c: 0 },
    { a: 'S1.1', b: 'L1.0', c: 0 },
    { a: 'L1.1', b: 'B1.1', c: 1 }
  ]
};
export const basics =
  'pack switch bulb resistor red motor cap diode npn dmm'.split(' ');
export const keys = Object.keys(catalog);
export const model = (k: string) => catalog[k].model || k;
export const e12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82]
  .flatMap((n) => [1, 10, 100, 1000, 10000].map((f) => f * n))
  .concat(1e6)
  .sort((a, b) => a - b);
// Panel layout shared by the Blender script, the renderer and the router.
// Units are scene units (10 mm). x is right, z is toward the viewer.
export type Feature = { x: number; z: number; id: string };
export type Layout = {
  w: number;
  h: number;
  y: number;
  mask: string;
  title: string;
  sub: string;
  term: number[][];
  leds: (Feature & { c: string })[];
  knobs: (Feature & { r: number; label: string })[];
  screens: (Feature & { w: number; h: number; c: string })[];
  keys: (Feature & { w: number; h: number; label: string })[];
  lever?: number[];
  cap?: number[];
  digit?: number[];
  chip?: number[];
  deck: number;
};
export const pitch = 0.8;
const families: Record<string, string> = {
  input: '#1d4c8c',
  button: '#1d4c8c',
  clock: '#1d4c8c',
  flip: '#4d3784',
  count: '#4d3784',
  bcd: '#1f2226',
  display: '#1f2226',
  timer: '#8e2b22'
};
const titles: Record<string, [string, string]> = {
  input: ['LOGIC SWITCH', ''],
  button: ['PUSH BUTTON', ''],
  clock: ['CLOCK', 'square wave'],
  and: ['AND', '74HC08'],
  or: ['OR', '74HC32'],
  nand: ['NAND', '74HC00'],
  nor: ['NOR', '74HC02'],
  xor: ['XOR', '74HC86'],
  not: ['NOT', '74HC04'],
  flip: ['D FLIP-FLOP', '74HC74'],
  count: ['4-BIT COUNTER', '74HC161'],
  bcd: ['BCD DECODER', '74HC4511'],
  display: ['7-SEGMENT', 'common cathode'],
  timer: ['555 TIMER', 'NE555']
};
export function layout(k: string): Layout | undefined {
  const s = catalog[k],
    m = model(k);
  if (m === 'board') {
    const ins = s.inputs,
      outs = s.pins.length - ins,
      small = ['input', 'button'].includes(k),
      w = small ? 4.6 : k === 'clock' ? 5.4 : k === 'timer' ? 6.4 : 5.6,
      h = Math.max(3.6, Math.max(ins, outs) * pitch + 1.9),
      y = 0.86,
      tx = w / 2 - 0.55,
      zc = k === 'clock' ? 0.35 : 0.15;
    const row = (j: number, n: number) => zc + (j - (n - 1) / 2) * pitch;
    // The 555 keeps DIS beside +5 so the timing resistor clears OUT.
    const order = k === 'timer' ? [0, 2, 1, 3] : [0, 1, 2, 3, 4, 5, 6];
    const term = s.pins.map((_, i) =>
      i < ins ? [-tx, y, row(i, ins)] : [tx, y, row(order[i - ins], outs)]
    );
    const leds: Layout['leds'] =
      k === 'display' || k === 'bcd'
        ? []
        : s.pins.slice(ins).map((_, j) => ({
            x: tx - 1.32,
            z: row(j, outs),
            id: 'o' + j,
            c: k === 'count' && j === 4 ? '#ffb21e' : '#ff2a1a'
          }));
    if (k === 'timer')
      leds.splice(0, leds.length, {
        x: tx - 1.62,
        z: row(2, outs),
        id: 'o0',
        c: '#ff2a1a'
      });
    leds.push({ x: -w / 2 + 0.42, z: -h / 2 + 0.42, id: 'pwr', c: '#2fe05a' });
    return {
      w,
      h,
      y,
      mask: families[k] || '#15704f',
      title: titles[k][0],
      sub: titles[k][1],
      term,
      leds,
      knobs:
        k === 'clock'
          ? [{ x: -1.6, z: 0.3, r: 0.52, id: 'f', label: 'FREQ' }]
          : [],
      screens:
        k === 'clock'
          ? [{ x: 0.4, z: -0.42, w: 2.1, h: 0.66, id: 'f', c: '#ff3a1c' }]
          : [],
      keys: [],
      lever: k === 'input' ? [-0.75, zc] : undefined,
      cap: k === 'button' ? [-0.75, zc] : undefined,
      digit: k === 'display' ? [0.75, zc, 2.7, 4.6] : undefined,
      chip: k === 'timer' ? [-0.2, zc + 0.05] : undefined,
      deck: 0.262
    };
  }
  if (k === 'supply' || k === 'wave') {
    const w = 5.8,
      h = 4.4,
      y = 1.62,
      supply = k === 'supply';
    return {
      w,
      h,
      y,
      mask: supply ? '#2c3137' : '#24405c',
      title: supply ? 'DC POWER SUPPLY' : 'SIGNAL GENERATOR',
      sub: supply ? '0–15 V · 0–2 A' : '0.5–60 Hz · 0.5–5 V',
      term: supply
        ? [
            [-0.75, y, 1.48],
            [0.75, y, 1.48]
          ]
        : [
            [-1.4, y, 1.55],
            [0.1, y, 1.55]
          ],
      leds: supply
        ? [
            { x: -0.42, z: 0.12, id: 'cv', c: '#2fe05a' },
            { x: 0.42, z: 0.12, id: 'cc', c: '#ff2a1a' }
          ]
        : [],
      knobs: supply
        ? [
            { x: -1.85, z: 0.36, r: 0.52, id: 'v', label: 'VOLTAGE' },
            { x: 1.85, z: 0.36, r: 0.52, id: 'i', label: 'CURRENT' }
          ]
        : [
            { x: 1.88, z: -0.88, r: 0.46, id: 'f', label: 'FREQUENCY' },
            { x: 1.88, z: 0.92, r: 0.46, id: 'a', label: 'AMPLITUDE' }
          ],
      screens: supply
        ? [
            { x: -1.3, z: -0.95, w: 2.3, h: 0.86, id: 'v', c: '#ff3a1c' },
            { x: 1.3, z: -0.95, w: 2.3, h: 0.86, id: 'i', c: '#3cf06a' }
          ]
        : [{ x: -0.95, z: -0.9, w: 3.3, h: 0.9, id: 'f', c: '#45e8ff' }],
      keys: supply
        ? []
        : [
            { x: -1.85, z: 0.38, w: 1.3, h: 0.6, id: 'sine', label: 'SINE' },
            { x: -0.38, z: 0.38, w: 1.3, h: 0.6, id: 'square', label: 'SQUARE' }
          ],
      deck: 1.342
    };
  }
  if (k === 'dmm')
    return {
      w: 3.65,
      h: 4.6,
      y: 0.5,
      mask: '#1a1c1f',
      title: '',
      sub: '',
      term: [
        [-0.65, 0.5, 2],
        [0.65, 0.5, 2]
      ],
      leds: [],
      knobs: [{ x: 0, z: 0.62, r: 0.62, id: 'dial', label: '' }],
      screens: [{ x: 0, z: -1.28, w: 2.7, h: 0.96, id: 'dmm', c: '#1b1d18' }],
      keys: [],
      deck: 1.112
    };
}
// Footprint half-extents used for routing and spacing.
export function footprint(k: string): [number, number] {
  const l = layout(k);
  if (l) return [l.w / 2, l.h / 2];
  const sizes: Record<string, [number, number]> = {
    pack: [1.75, 3.31],
    aa: [0.97, 3.31],
    nine: [1.33, 2.22],
    bulb: [2.08, 1.56],
    switch: [2.24, 1.08],
    spdt: [2.24, 1.08],
    resistor: [1.08, 0.38],
    led: [0.7, 0.7],
    diode: [1.0, 0.37],
    zener: [1.0, 0.37],
    fuse: [1.0, 0.37],
    npn: [0.74, 0.5],
    motor: [1.25, 1.25],
    volt: [1.83, 2.3],
    probe: [0.3, 1.75]
  };
  return sizes[k] || sizes[model(k)] || [0.8, 0.8];
}
// Matching terminal groups a ribbon cable can join in one action.
export const ports: Record<string, Record<string, number[]>> = {
  count: { 'Q0–Q3': [2, 3, 4, 5] },
  bcd: { 'Q0–Q3': [0, 1, 2, 3], 'a–g': [4, 5, 6, 7, 8, 9, 10] },
  display: { 'a–g': [0, 1, 2, 3, 4, 5, 6] }
};
export function pins(k: string): number[][] {
  let s = catalog[k],
    m = model(k),
    l = layout(k);
  if (l) return l.term;
  if (k === 'pack' || k === 'aa')
    return [
      [0, 0.64, 2.99],
      [0, 0.64, -2.99]
    ];
  if (k === 'nine')
    return [
      [-0.65, 1, -2.25],
      [0.65, 1, -2.25]
    ];
  if (m === 'bulb')
    return [
      [-1.67, 0.68, 0.5],
      [1.67, 0.68, 0.5]
    ];
  if (k === 'probe') return [[0, 0.2, -2]];
  if (s.category === 'Meters')
    return [
      [-0.65, 0.5, 2],
      [0.65, 0.5, 2]
    ];
  let w = m === 'switch' || k === 'spdt' ? 1.86 : 1.58,
    h = ['supply', 'wave'].includes(k) ? 1.2 : 0.5;
  return [
    [-w, h, 0],
    [w, h, 0],
    [0, 0.46, 1.22]
  ].slice(0, s.pins.length);
}
// The smallest change a bench instrument resolves. Anything below reads 0,
// so solver leakage (gmin) never shows up as a reading.
const resolution: Record<string, number> = { V: 1e-4, A: 1e-7, W: 1e-8 };
export const resolve = (n: number, u: string) =>
  Math.abs(n) < (resolution[u] ?? 0) ? 0 : n;
// Round half away from zero like a meter display and never show −0. The
// value is first held to 6 significant digits, as a meter's converter
// would, so solver residue (2.4999996 mA) reads as the 2.5 mA it is.
export function fixed(n: number, d: number) {
  const m = 10 ** d,
    a = +Math.abs(n).toPrecision(6),
    r = (Math.sign(n) * Math.round(a * m + 1e-9)) / m;
  return (r || 0).toFixed(d);
}
// What a part reads: sources report the current they deliver and the power
// they supply as positive numbers; loads report what they take.
export function shown(k: string, r?: { v?: number; i?: number }) {
  const v = resolve(r?.v || 0, 'V'),
    i = resolve(
      (catalog[k]?.category === 'Sources' ? -1 : 1) * (r?.i || 0),
      'A'
    );
  return { v, i, w: resolve(v * i, 'W') };
}
export function fmt(n: number, u: string, d = 2) {
  n = resolve(n, u);
  let a = Math.abs(n),
    [f, p] =
      a >= 1e6
        ? ([1e6, 'M'] as const)
        : a >= 1e3
          ? ([1e3, 'k'] as const)
          : a < 1e-9 || a >= 1
            ? ([1, ''] as const)
            : a >= 0.001
              ? ([1e-3, 'm'] as const)
              : a >= 1e-6
                ? ([1e-6, 'µ'] as const)
                : ([1e-9, 'n'] as const);
  return (+fixed(n / f, d) || 0) + ' ' + p + u;
}
