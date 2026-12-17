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
    '0.5–60 Hz · 5 V peak',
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
};
export type Wire = { a: string; b: string; c: number };
export type Circuit = {
  title: string;
  parts: Item[];
  wires: Wire[];
  light?: number;
  ideal?: boolean;
  drain?: number;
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
export function pins(k: string): number[][] {
  let s = catalog[k],
    m = model(k);
  if (m === 'board')
    return s.pins.map((_, i) => {
      let a = i < s.inputs;
      return [
        a ? -1.85 : 1.85,
        0.57,
        ((a ? i : i - s.inputs) -
          ((a ? s.inputs : s.pins.length - s.inputs) - 1) / 2) *
          0.55
      ];
    });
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
export function fmt(n: number, u: string, d = 2) {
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
  return +(n / f).toFixed(d) + ' ' + p + u;
}
