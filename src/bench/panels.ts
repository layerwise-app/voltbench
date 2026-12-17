// Silkscreen artwork and live readouts for teaching boards and instruments.
// Drawing happens in panel units (10 mm) with x right and z down the canvas.
import { catalog, layout, type Layout } from './config';
export const S = 150;
const sans = '"DM Sans Variable", sans-serif',
  mono = '"IBM Plex Mono", monospace';
type Ctx = CanvasRenderingContext2D;
function setup(w: number, h: number, scale = S) {
  const el = document.createElement('canvas');
  el.width = Math.round(w * scale);
  el.height = Math.round(h * scale);
  const c = el.getContext('2d')!;
  c.translate(el.width / 2, el.height / 2);
  c.scale(scale, scale);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  return { el, c };
}
// Boards turned half a turn print each label upside down in place, so the
// text reads upright on the bench while staying beside its terminal.
let flipped = false;
// Text is drawn in pixel space so small font sizes stay sharp.
function text(
  c: Ctx,
  s: string,
  x: number,
  z: number,
  size: number,
  {
    align = 'center',
    weight = 700,
    font = sans,
    color = '',
    spacing = 0,
    base = 'middle',
    bar = -1
  }: {
    align?: CanvasTextAlign;
    weight?: number;
    font?: string;
    color?: string;
    spacing?: number;
    base?: CanvasTextBaseline;
    bar?: number;
  } = {}
) {
  const m = c.getTransform(),
    k = m.a;
  c.save();
  c.setTransform(1, 0, 0, 1, m.e + x * k, m.f + z * k);
  if (flipped) {
    c.rotate(Math.PI);
    align = align === 'left' ? 'right' : align === 'right' ? 'left' : align;
  }
  c.font = weight + ' ' + size * k + 'px ' + font;
  c.letterSpacing = spacing * k + 'px';
  c.textAlign = 'left';
  c.textBaseline = base;
  if (color) c.fillStyle = color;
  const width = c.measureText(s).width,
    left = align === 'left' ? 0 : align === 'right' ? -width : -width / 2;
  c.fillText(s, left, 0);
  if (bar >= 0) {
    const a = left + c.measureText(s.slice(0, bar)).width;
    c.fillRect(
      a + size * k * 0.04,
      -size * k * 0.66,
      left + width - a - size * k * 0.08,
      size * k * 0.07
    );
  }
  c.restore();
  return width / k;
}
function poly(c: Ctx, pts: number[][], width = 0.06, close = false) {
  c.beginPath();
  pts.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)));
  if (close) c.closePath();
  c.lineWidth = width;
  c.stroke();
}
function circle(c: Ctx, x: number, z: number, r: number, width = 0.06) {
  c.beginPath();
  c.arc(x, z, r, 0, Math.PI * 2);
  c.lineWidth = width;
  c.stroke();
}
// ANSI distinctive-shape gate outline. Returns the input and output x.
export function gateShape(
  c: Ctx,
  k: string,
  x: number,
  z: number,
  h: number,
  width: number
) {
  const l = x - h * 0.62,
    r = x + h * 0.62,
    t = z - h / 2,
    b = z + h / 2,
    or = ['or', 'nor', 'xor'].includes(k),
    inv = ['nand', 'nor', 'not'].includes(k);
  c.lineWidth = width;
  c.beginPath();
  if (k === 'not') {
    c.moveTo(l, t);
    c.lineTo(r - h * 0.12, z);
    c.lineTo(l, b);
    c.closePath();
  } else if (or) {
    c.moveTo(l, t);
    c.quadraticCurveTo(l + h * 0.32, z, l, b);
    c.quadraticCurveTo(x + h * 0.25, b, r, z);
    c.quadraticCurveTo(x + h * 0.25, t, l, t);
  } else {
    c.moveTo(l, t);
    c.lineTo(x, t);
    c.arc(x, z, h / 2, -Math.PI / 2, Math.PI / 2);
    c.lineTo(l, b);
    c.closePath();
  }
  c.stroke();
  if (k === 'xor') {
    c.beginPath();
    c.moveTo(l - h * 0.16, t);
    c.quadraticCurveTo(l + h * 0.16, z, l - h * 0.16, b);
    c.stroke();
  }
  const tip = k === 'not' ? r - h * 0.12 : r;
  if (inv) circle(c, tip + h * 0.09, z, h * 0.09, width);
  return {
    left: or ? l + h * 0.12 : l,
    right: tip + (inv ? h * 0.18 : 0)
  };
}
function square(c: Ctx, x: number, z: number, w: number, h: number) {
  poly(
    c,
    [
      [x - w / 2, z + h / 2],
      [x - w / 4, z + h / 2],
      [x - w / 4, z - h / 2],
      [x + w / 4, z - h / 2],
      [x + w / 4, z + h / 2],
      [x + w / 2, z + h / 2]
    ],
    h * 0.14
  );
}
function sine(c: Ctx, x: number, z: number, w: number, h: number) {
  c.beginPath();
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    c[i ? 'lineTo' : 'moveTo'](
      x - w / 2 + u * w,
      z - (Math.sin(u * Math.PI * 2) * h) / 2
    );
  }
  c.lineWidth = h * 0.14;
  c.stroke();
}
// Small 7-segment legend with the segment letters.
function legend(c: Ctx, x: number, z: number, h: number) {
  const w = h * 0.55,
    pts: [string, number, number, number, number][] = [
      ['a', -1, -1, 1, -1],
      ['b', 1, -1, 1, 0],
      ['c', 1, 0, 1, 1],
      ['d', -1, 1, 1, 1],
      ['e', -1, 0, -1, 1],
      ['f', -1, -1, -1, 0],
      ['g', -1, 0, 1, 0]
    ];
  for (const [n, a, b, cc, d] of pts) {
    const g = 0.12;
    poly(
      c,
      [
        [
          x + (a * w) / 2 + (a === cc ? 0 : g),
          z + (b * h) / 2 + (b === d ? 0 : g)
        ],
        [
          x + (cc * w) / 2 - (a === cc ? 0 : g),
          z + (d * h) / 2 - (b === d ? 0 : g)
        ]
      ],
      0.07
    );
    const mx = x + ((a + cc) * w) / 4,
      mz = z + ((b + d) * h) / 4;
    text(
      c,
      n,
      mx + (a === cc ? a * 0.2 : 0),
      mz + (a === cc ? 0 : n === 'g' ? 0.17 : b * 0.2),
      0.24,
      { weight: 600 }
    );
  }
}
function title(c: Ctx, l: Layout, ink: string) {
  c.fillStyle = ink;
  const left = -l.w / 2 + 0.74;
  text(c, l.title, left, -l.h / 2 + 0.43, 0.36, {
    align: 'left',
    weight: 800,
    spacing: 0.02
  });
  // Ends clear of the corner screw.
  text(c, l.sub, l.w / 2 - 0.62, -l.h / 2 + 0.43, 0.22, {
    align: 'right',
    weight: 500,
    font: mono
  });
}
const expressions: Record<string, [string, boolean]> = {
  and: ['A·B', false],
  or: ['A+B', false],
  nand: ['A·B', true],
  nor: ['A+B', true],
  xor: ['A⊕B', false],
  not: ['A', true]
};
export function silkscreen(
  k: string,
  flip = false
): HTMLCanvasElement | undefined {
  flipped = flip;
  try {
    return artwork(k);
  } finally {
    flipped = false;
  }
}
function artwork(k: string): HTMLCanvasElement | undefined {
  const l = layout(k),
    s = catalog[k];
  if (!l) return;
  if (k === 'dmm') return meterFace(l);
  if (k === 'supply' || k === 'wave') return panel(k, l);
  const ink = '#f3f6f0',
    { el, c } = setup(l.w - 0.1, l.h - 0.1);
  c.strokeStyle = c.fillStyle = ink;
  // Faint copper traces under the mask.
  const trace = (pts: number[][]) => {
    c.save();
    c.strokeStyle = '#ffffff';
    c.globalAlpha = 0.16;
    poly(c, pts, 0.12);
    c.restore();
  };
  c.save();
  c.globalAlpha = 0.55;
  c.beginPath();
  c.roundRect(-l.w / 2 + 0.14, -l.h / 2 + 0.14, l.w - 0.28, l.h - 0.28, 0.2);
  c.lineWidth = 0.025;
  c.stroke();
  c.restore();
  title(c, l, ink);
  // The power label goes under the LED where no terminal block stands.
  const high = Math.min(
    ...l.term.filter((t) => t[0] < 0).map((t) => t[2]),
    Infinity
  );
  if (high + l.h / 2 > 1.7)
    text(c, '+5V', -l.w / 2 + 0.42, -l.h / 2 + 0.78, 0.17, {
      weight: 600,
      font: mono
    });
  const ins = s.inputs,
    boxed = k === 'flip' || k === 'count' || k === 'bcd',
    size = (name: string) =>
      k === 'timer' || (boxed && name.length > 2) ? 0.34 : 0.42;
  // Terminal labels sit just inside each screw terminal.
  l.term.forEach(([x, , z], i) => {
    const name = s.pins[i].replace('̅', ''),
      left = x < 0;
    text(c, name, left ? x + 0.5 : x - 0.5, z, size(name), {
      align: left ? 'left' : 'right',
      bar: s.pins[i].includes('̅') ? 0 : -1
    });
  });
  const pin = (i: number) => l.term[i];
  const tx = l.w / 2 - 0.55;
  const ledX = tx - 1.32;
  if (expressions[k]) {
    const y = pin(s.pins.length - 1)[2],
      h = 1.25,
      gx = -0.28;
    const g = gateShape(c, k, gx, y, h, 0.075);
    for (let i = 0; i < ins; i++) {
      const z = pin(i)[2];
      poly(
        c,
        [
          [pin(i)[0] + 0.5 + 0.34, z],
          [g.left, z]
        ],
        0.06
      );
    }
    poly(
      c,
      [
        [g.right, y],
        [ledX - 0.25, y]
      ],
      0.06
    );
    const [e, inv] = expressions[k];
    c.fillStyle = ink;
    text(c, 'Y = ' + e, gx - 0.1, l.h / 2 - 0.42, 0.3, {
      font: mono,
      weight: 500,
      bar: inv ? 4 : -1
    });
  }
  if (k === 'flip' || k === 'count' || k === 'bcd') {
    const top = Math.min(...l.term.map((t) => t[2])) - 0.5,
      bottom = Math.max(...l.term.map((t) => t[2])) + 0.45,
      x0 = k === 'bcd' ? -1.05 : -0.72,
      x1 = k === 'bcd' ? 1.1 : 0.55;
    c.beginPath();
    c.roundRect(x0, top, x1 - x0, bottom - top, 0.08);
    c.lineWidth = 0.07;
    c.stroke();
    for (let i = 0; i < s.pins.length; i++) {
      const [x, , z] = pin(i);
      poly(
        c,
        x < 0
          ? [
              // Start after the label so long names like CLK stay clear.
              [
                Math.max(
                  x + 1.08,
                  x + 0.6 + s.pins[i].length * size(s.pins[i]) * 0.66
                ),
                z
              ],
              [x0, z]
            ]
          : [
              [x1, z],
              [k === 'bcd' ? x - 1.05 : ledX - 0.25, z]
            ],
        0.06
      );
    }
    // Clock inputs carry the edge-triggered wedge.
    const clk = s.pins.indexOf('CLK');
    if (clk >= 0) {
      const z = pin(clk)[2];
      poly(
        c,
        [
          [x0, z - 0.2],
          [x0 + 0.26, z],
          [x0, z + 0.2]
        ],
        0.06
      );
    }
    const mid = (top + bottom) / 2;
    if (k === 'flip') {
      text(c, 'D', x0 + 0.2, pin(0)[2], 0.3, { align: 'left' });
      text(c, 'Q', x1 - 0.18, pin(2)[2], 0.3, { align: 'right' });
      text(c, 'Q', x1 - 0.18, pin(3)[2], 0.3, { align: 'right', bar: 0 });
      text(c, 'FF', (x0 + x1) / 2, mid, 0.3, { weight: 600 });
    }
    if (k === 'count') {
      // Left-aligned so the title clears the bit weights on the right.
      text(c, 'CTR', x0 + 0.16, top + 0.42, 0.3, {
        weight: 800,
        align: 'left'
      });
      text(c, '÷16', x0 + 0.16, top + 0.8, 0.26, {
        weight: 500,
        font: mono,
        align: 'left'
      });
      text(c, 'R', x0 + 0.2, pin(1)[2], 0.28, { align: 'left' });
      [1, 2, 4, 8].forEach((n, j) =>
        text(c, String(n), x1 - 0.15, pin(2 + j)[2], 0.26, {
          align: 'right',
          weight: 600
        })
      );
      text(c, 'carry', x1 - 0.15, pin(6)[2], 0.2, {
        align: 'right',
        weight: 600
      });
    }
    if (k === 'bcd') {
      text(c, 'BCD → 7-SEG', (x0 + x1) / 2, top + 0.4, 0.26, { weight: 800 });
      legend(c, (x0 + x1) / 2 + 0.05, mid + 0.25, 2.2);
      text(c, '0–9', (x0 + x1) / 2, bottom - 0.32, 0.24, {
        weight: 500,
        font: mono
      });
    }
  }
  if (k === 'display' && l.digit) {
    const [dx, dz, dw, dh] = l.digit;
    // Each input runs to its segment on the package edge.
    for (let i = 0; i < 7; i++) {
      const [x, , z] = pin(i);
      trace([
        [x + 0.95, z],
        [dx - dw / 2 + 0.05, z]
      ]);
    }
    text(c, 'lit = high', dx, dz + dh / 2 + 0.32, 0.22, {
      weight: 500,
      font: mono
    });
  }
  if (k === 'timer' && l.chip) {
    const [cx, cz] = l.chip,
      legX = (i: number) => cx - 0.825 + 0.55 * i;
    // Pins 1–4 along the bottom, 5–8 along the top from right to left.
    const names = ['GND', 'TRIG', 'OUT', 'RST', 'CTRL', 'THR', 'DIS', 'VCC'];
    for (let n = 0; n < 8; n++) {
      const bottom = n < 4,
        i = bottom ? n : 7 - n,
        x = legX(i),
        z = cz + (bottom ? 1 : -1) * 0.95;
      text(c, names[n], x, z + (bottom ? 0.12 : -0.12), 0.21, {
        weight: 700
      });
      text(c, String(n + 1), x, z + (bottom ? 0.38 : -0.38), 0.17, {
        weight: 500,
        font: mono
      });
    }
  }
  if (k === 'input' && l.lever) {
    const [x, z] = l.lever;
    text(c, '1', x, z - 1.0, 0.5, { weight: 800 });
    text(c, '0', x, z + 1.02, 0.5, { weight: 800 });
    text(c, '+5V', x + 0.62, z - 1.0, 0.2, {
      font: mono,
      weight: 500,
      align: 'left'
    });
    text(c, '0V', x + 0.62, z + 1.02, 0.2, {
      font: mono,
      weight: 500,
      align: 'left'
    });
    poly(c, [
      [x + 0.62, z],
      [ledX - 0.25, z]
    ]);
  }
  if (k === 'button' && l.cap) {
    const [x, z] = l.cap;
    circle(c, x, z, 0.8);
    text(c, 'HOLD FOR 1', x, z + 1.08, 0.2, { font: mono, weight: 600 });
    poly(c, [
      [x + 0.82, z],
      [ledX - 0.25, z]
    ]);
  }
  if (k === 'clock') {
    const y = pin(0)[2],
      kn = l.knobs[0];
    poly(c, [
      [kn.x + 0.85, y],
      [ledX - 0.25, y]
    ]);
    square(c, (kn.x + 0.85 + ledX - 0.25) / 2, y - 0.3, 0.7, 0.26);
    dial(c, kn.x, kn.z, kn.r, ink, ['0.5', '1k']);
    text(c, 'FREQ', kn.x, kn.z + kn.r * 1.2 + 0.25, 0.22, { weight: 700 });
  }
  return el;
}
// Tick ring around a knob, from −135° to +135°.
function dial(
  c: Ctx,
  x: number,
  z: number,
  r: number,
  ink: string,
  ends?: string[]
) {
  c.save();
  c.strokeStyle = ink;
  for (let i = 0; i <= 10; i++) {
    const a = ((-135 + 27 * i) * Math.PI) / 180,
      r0 = r * 1.26,
      r1 = r * (i % 5 ? 1.36 : 1.44);
    poly(
      c,
      [
        [x + Math.sin(a) * r0, z - Math.cos(a) * r0],
        [x + Math.sin(a) * r1, z - Math.cos(a) * r1]
      ],
      0.035
    );
  }
  if (ends) {
    c.fillStyle = ink;
    const a = (135 * Math.PI) / 180,
      d = r * 1.62;
    text(c, ends[0], x - Math.sin(a) * d, z - Math.cos(a) * d + 0.05, 0.17, {
      font: mono,
      weight: 500
    });
    text(c, ends[1], x + Math.sin(a) * d, z - Math.cos(a) * d + 0.05, 0.17, {
      font: mono,
      weight: 500
    });
  }
  c.restore();
}
function panel(k: string, l: Layout) {
  const ink = '#1c2024',
    { el, c } = setup(l.w - 0.34, l.h - 0.34);
  c.strokeStyle = c.fillStyle = ink;
  text(c, l.title, -l.w / 2 + 0.42, -l.h / 2 + 0.5, 0.3, {
    align: 'left',
    weight: 800,
    spacing: 0.03
  });
  for (const n of l.knobs) {
    dial(
      c,
      n.x,
      n.z,
      n.r,
      ink,
      k === 'supply'
        ? n.id === 'v'
          ? ['0', '15 V']
          : ['0', '2 A']
        : n.id === 'f'
          ? ['0.5', '60 Hz']
          : ['0.5', '5 V']
    );
    text(c, n.label, n.x, n.z + n.r * 1.35 + 0.28, 0.2, {
      weight: 800,
      spacing: 0.02
    });
  }
  for (const d of l.leds)
    text(c, d.id.toUpperCase(), d.x, d.z + 0.38, 0.2, { weight: 800 });
  if (k === 'supply')
    text(c, 'MODE', 0, -0.3, 0.15, { weight: 700, font: mono });
  for (const key of l.keys)
    text(c, key.label, key.x, key.z + key.h / 2 + 0.27, 0.2, { weight: 800 });
  const [[ax, , az], [bx, , bz]] = l.term;
  if (k === 'supply') {
    text(c, '+', ax, az - 0.52, 0.42, { weight: 800, color: '#c42a1d' });
    text(c, '−', bx, bz - 0.52, 0.42, { weight: 800, color: ink });
    text(c, 'OUTPUT', 0, az, 0.17, { weight: 700, font: mono, color: ink });
  } else {
    text(c, 'OUT', ax - 0.45, az, 0.2, {
      align: 'right',
      weight: 800,
      color: '#c42a1d'
    });
    text(c, 'COM', bx + 0.45, bz, 0.2, {
      align: 'left',
      weight: 800,
      color: ink
    });
    text(c, '1 Ω', (ax + bx) / 2, az - 0.42, 0.16, {
      weight: 600,
      font: mono,
      color: ink
    });
  }
  return el;
}
// Rotary positions on the multimeter, in degrees clockwise from up.
export const dmmModes: [string, number][] = [
  ['OFF', -82],
  ['V', -30],
  ['A', 30],
  ['Ω', 82]
];
function meterFace(l: Layout) {
  const ink = '#f1f2ec',
    { el, c } = setup(3.1, 3.78);
  c.strokeStyle = c.fillStyle = ink;
  const [n] = l.knobs;
  for (const [name, deg] of dmmModes) {
    const a = (deg * Math.PI) / 180,
      r = n.r * 1.86;
    const x = n.x + Math.sin(a) * r,
      z = n.z - Math.cos(a) * r;
    poly(
      c,
      [
        [n.x + Math.sin(a) * n.r * 1.52, n.z - Math.cos(a) * n.r * 1.52],
        [n.x + Math.sin(a) * n.r * 1.3, n.z - Math.cos(a) * n.r * 1.3]
      ],
      0.05
    );
    c.fillStyle = name === 'OFF' ? '#ff6d58' : ink;
    text(c, name, x, z + 0.02, name === 'OFF' ? 0.26 : 0.36, { weight: 800 });
    if (name === 'V' || name === 'A') {
      c.save();
      c.strokeStyle = ink;
      poly(
        c,
        [
          [x + 0.16, z - 0.08],
          [x + 0.42, z - 0.08]
        ],
        0.035
      );
      c.setLineDash([0.06, 0.04]);
      poly(
        c,
        [
          [x + 0.16, z + 0.01],
          [x + 0.42, z + 0.01]
        ],
        0.035
      );
      c.restore();
    }
  }
  c.fillStyle = ink;
  const [[ax], [bx]] = l.term;
  text(c, 'VΩA', ax, 1.6, 0.2, { weight: 800, color: '#ff6d58' });
  text(c, 'COM', bx, 1.6, 0.2, { weight: 800, color: ink });
  text(c, '1 A FUSED', 0, 1.6, 0.13, { weight: 600, font: mono, color: ink });
  return el;
}
export function keyCap(id: string) {
  const { el, c } = setup(1.3, 0.62, 200);
  c.strokeStyle = c.fillStyle = '#f5f5ef';
  if (id === 'sine') sine(c, 0, 0, 0.8, 0.34);
  else square(c, 0, 0, 0.8, 0.32);
  return el;
}
// Seven-segment or LCD readout. Unlit segments show faintly behind digits.
export function drawReadout(
  el: HTMLCanvasElement,
  value: string,
  unit: string,
  color: string,
  lcd = false,
  note = ''
) {
  const c = el.getContext('2d')!,
    w = el.width,
    h = el.height;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = lcd ? '#a9b59a' : '#0b0d0c';
  c.fillRect(0, 0, w, h);
  if (lcd) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#c4cfb4');
    g.addColorStop(1, '#a2ae92');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  }
  if (!value) return;
  const size = h * (lcd ? 0.6 : 0.66),
    unitW = unit ? h * (lcd ? 0.62 : 0.56) : 0,
    right = w - h * 0.14 - unitW;
  c.textAlign = 'right';
  c.textBaseline = 'middle';
  c.font = size + 'px DSEG';
  const room = right - h * 0.16 - (note ? h * 0.5 : 0),
    fit = Math.min(1, room / c.measureText(value).width);
  if (fit < 1) c.font = size * fit + 'px DSEG';
  const ghost = value.replace(/[0-9-]/g, '8').replace(/ /g, '8');
  c.fillStyle = lcd ? '#00000012' : color + '1f';
  c.fillText(ghost, right, h * 0.53);
  c.fillStyle = lcd ? '#15170f' : color;
  if (!lcd) {
    c.shadowColor = color;
    c.shadowBlur = h * 0.08;
  }
  c.fillText(value, right, h * 0.53);
  c.shadowBlur = 0;
  if (unit) {
    c.textAlign = 'left';
    c.font = '600 ' + h * 0.36 + 'px ' + mono;
    c.fillStyle = lcd ? '#15170f' : color;
    c.fillText(unit, right + h * 0.1, h * 0.6);
  }
  if (note) {
    c.textAlign = 'left';
    c.font = '700 ' + h * 0.2 + 'px ' + mono;
    c.fillText(note, h * 0.12, h * 0.2);
  }
}
