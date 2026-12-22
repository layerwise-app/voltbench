// SVG drawing of the schematic sheet and its live state.
import { catalog, fixed, fmt, model, resolve, type Item } from './config.ts';
import type { Frame } from './engine.ts';
import {
  gates,
  hopSize,
  outward,
  quarter,
  reach,
  symbol,
  type Drawing,
  type P
} from './schematic.ts';
const n = (v: number) => +v.toFixed(3);
const pts = (list: P[]) =>
  list.map(([x, z], i) => (i ? 'L' : 'M') + n(x) + ' ' + n(z)).join('');
const line = (...list: P[]) => `<path d="${pts(list)}"/>`;
const leds: Record<string, string> = {
  red: '#ff2b1c',
  green: '#28e05c',
  yellow: '#ffd11e',
  blue: '#3b8cff',
  white: '#f4f1e4'
};
// How a symbol is turned and mirrored on the sheet, and the transform that
// sets its text upright again.
type Pose = { r: number; f?: boolean };
const upright = ({ r, f }: Pose) => (f ? 'scale(1 -1) ' : '') + `rotate(${r})`;
// Upright text inside a rotated symbol.
function label(
  x: number,
  z: number,
  text: string,
  r: Pose,
  o: { size?: number; anchor?: string; cls?: string } = {}
) {
  return `<text transform="translate(${n(x)} ${n(z)}) ${upright(r)}" font-size="${o.size ?? 0.3}" text-anchor="${o.anchor ?? 'middle'}" dominant-baseline="central"${o.cls ? ` class="${o.cls}"` : ''}>${text}</text>`;
}
// Text that stays upright and keeps its side of the symbol when rotated.
function side(
  x: number,
  z: number,
  text: string,
  at: Pose,
  anchor: 'start' | 'end',
  size = 0.32
) {
  const q = quarter(at.r);
  const flip = q === 180 ? (anchor === 'start' ? 'end' : 'start') : anchor;
  const a = q === 90 || q === 270 ? 'middle' : flip;
  return label(x, z, text, { ...at, r: q }, { size, anchor: a });
}
const zig = (x0: number, x1: number, a = 0.28, k = 6): P[] => {
  const out: P[] = [[x0, 0]],
    w = (x1 - x0) / k;
  for (let i = 0; i < k; i++) out.push([x0 + w * (i + 0.5), i % 2 ? a : -a]);
  out.push([x1, 0]);
  return out;
};
const vertical = (list: P[], x: number): P[] =>
  list.map(([a, b]) => [x + b, a]);
function arrow(from: P, to: P, head = 0.16) {
  const dx = to[0] - from[0],
    dz = to[1] - from[1],
    l = Math.hypot(dx, dz),
    ux = dx / l,
    uz = dz / l;
  const a: P = [
      to[0] - ux * head - uz * head * 0.55,
      to[1] - uz * head + ux * head * 0.55
    ],
    b: P = [
      to[0] - ux * head + uz * head * 0.55,
      to[1] - uz * head - ux * head * 0.55
    ];
  return line(from, to) + `<path class="fill" d="${pts([to, a, b])}Z"/>`;
}
function segments(id: string, cx: number, cz: number, w: number, h: number) {
  const x0 = cx - w / 2,
    x1 = cx + w / 2,
    z0 = cz - h / 2,
    z1 = cz + h / 2,
    g = 0.12;
  const s: P[][] = [
    [
      [x0 + g, z0],
      [x1 - g, z0]
    ],
    [
      [x1, z0 + g],
      [x1, cz - g]
    ],
    [
      [x1, cz + g],
      [x1, z1 - g]
    ],
    [
      [x0 + g, z1],
      [x1 - g, z1]
    ],
    [
      [x0, cz + g],
      [x0, z1 - g]
    ],
    [
      [x0, z0 + g],
      [x0, cz - g]
    ],
    [
      [x0 + g, cz],
      [x1 - g, cz]
    ]
  ];
  return s
    .map((q, j) => `<path class="seg" data-seg="${id}.${j}" d="${pts(q)}"/>`)
    .join('');
}
function body(p: Item, iec: boolean, r: Pose): string {
  const k = p.k,
    m = model(k),
    s = symbol(k),
    out: string[] = [];
  const leadsTo = (edge: number) => {
    for (const [x, z] of s.pins) {
      if (Math.abs(z) < 1e-6 && Math.abs(x) > edge)
        out.push(line([x, 0], [Math.sign(x) * edge, 0]));
    }
  };
  if (m === 'board') {
    const t = catalog[k];
    if (gates.includes(k) || k === 'not') {
      const or = ['or', 'nor', 'xor'].includes(k),
        bubble = ['nand', 'nor', 'not'].includes(k);
      if (iec) {
        out.push(`<rect x="-1" y="${-s.hz}" width="2" height="${s.hz * 2}"/>`);
        out.push(
          label(
            0,
            -0.05,
            {
              and: '&amp;',
              nand: '&amp;',
              or: '≥1',
              nor: '≥1',
              xor: '=1',
              not: '1'
            }[k]!,
            r,
            { size: 0.5 }
          )
        );
        if (bubble) out.push(line([1, -0.3], [1.3, 0]));
        out.push(line([bubble ? 1.3 : 1, 0], [2, 0]));
        for (const [x, z] of s.pins.slice(0, -1))
          out.push(line([x, z], [-1, z]));
      } else {
        const front = k === 'not' ? 0.75 : 1;
        if (k === 'not') out.push(`<path d="M-1 -0.75L-1 0.75L0.75 0Z"/>`);
        else if (or)
          out.push(`<path d="M-1 -1Q-0.55 0 -1 1Q0.35 1 1 0Q0.35 -1 -1 -1Z"/>`);
        else out.push(`<path d="M-1 -1H0A1 1 0 0 1 0 1H-1Z"/>`);
        if (k === 'xor') out.push(`<path d="M-1.25 -1Q-0.8 0 -1.25 1"/>`);
        if (bubble) out.push(`<circle cx="${front + 0.13}" cy="0" r="0.13"/>`);
        out.push(line([bubble ? front + 0.26 : front, 0], [2, 0]));
        // Inputs meet the curved back of OR shapes.
        for (const [x, z] of s.pins.slice(0, -1)) {
          const t = (z + 1) / 2,
            bow = 0.9 * t * (1 - t);
          out.push(
            line([x, z], [k === 'xor' ? -1.25 + bow : or ? -1 + bow : -1, z])
          );
        }
      }
      t.pins.forEach((name, j) => {
        const [x, z] = s.pins[j];
        out.push(
          label(x + (x < 0 ? 0.35 : -0.35), z - 0.24, name, r, {
            size: 0.3,
            cls: 'pinname'
          })
        );
      });
      return out.join('');
    }
    if (k === 'input' || k === 'button') {
      const x = -0.2;
      out.push(line([x - 0.4, -1.3], [x + 0.4, -1.3]));
      out.push(label(x, -1.55, '+5 V', r, { size: 0.24 }));
      out.push(line([x, -1.3], [x, -1.0]));
      out.push(
        `<circle class="hollow" cx="${x}" cy="-0.95" r="0.06"/><circle class="hollow" cx="${x}" cy="-0.35" r="0.06"/>`
      );
      if (k === 'input')
        out.push(line([x, -0.41], p.on ? [x - 0.05, -0.9] : [x - 0.42, -0.85]));
      else {
        const bx = p.on ? x - 0.12 : x - 0.32;
        out.push(
          line([bx, -1.05], [bx, -0.25]),
          line([bx, -0.65], [x - 0.75, -0.65]),
          line([x - 0.75, -0.85], [x - 0.75, -0.45])
        );
      }
      out.push(line([x, -0.29], [x, 0.3]));
      out.push(`<circle class="fill" cx="${x}" cy="0" r="0.1"/>`);
      out.push(line([x, 0], [2, 0]));
      out.push(`<path d="${pts(vertical(zig(0.3, 1.05, 0.16, 6), x))}"/>`);
      out.push(line([x, 1.05], [x, 1.25]));
      out.push(
        line([x - 0.32, 1.25], [x + 0.32, 1.25]),
        line([x - 0.2, 1.38], [x + 0.2, 1.38]),
        line([x - 0.08, 1.51], [x + 0.08, 1.51])
      );
      out.push(side(x + 0.25, 0.68, '10k', r, 'start', 0.22));
      out.push(label(0.95, -0.25, 'Y', r, { size: 0.3, cls: 'pinname' }));
      return out.join('');
    }
    if (k === 'clock') {
      out.push(
        `<rect x="-1.25" y="-0.75" width="2.5" height="1.5" rx="0.08"/>`
      );
      out.push(
        `<path class="wave" d="M-0.85 0.3H-0.45V-0.3H0.05V0.3H0.45V-0.3H0.85"/>`
      );
      out.push(line([1.25, 0], [2.5, 0]));
      out.push(label(1.85, -0.22, 'Y', r, { size: 0.3, cls: 'pinname' }));
      out.push(
        `<circle class="lamp" data-out="${p.id}" cx="0.95" cy="-0.45" r="0.1"/>`
      );
      return out.join('');
    }
    // Labeled box with pin names inside.
    const hx = s.hx,
      hz = s.hz;
    out.push(
      `<rect x="${-hx}" y="${-hz}" width="${hx * 2}" height="${hz * 2}" rx="0.08"/>`
    );
    t.pins.forEach((name, j) => {
      const [x, z] = s.pins[j];
      if (Math.abs(x) > hx) out.push(line([x, z], [Math.sign(x) * hx, z]));
      else out.push(line([x, z], [x, Math.sign(z) * hz]));
      const text =
        name === 'Q̅'
          ? '<tspan class="bar">Q</tspan>'
          : name === 'TR'
            ? 'TRIG'
            : name === 'TH'
              ? 'THR'
              : name === '+5'
                ? 'VCC'
                : name;
      if (k === 'display') return;
      if (Math.abs(x) > hx) {
        const clockPin = name === 'CLK';
        if (clockPin)
          out.push(
            `<path d="M${-hx} ${z - 0.18}L${-hx + 0.25} ${z}L${-hx} ${z + 0.18}"/>`
          );
        out.push(
          side(
            x < 0 ? -hx + (clockPin ? 0.35 : 0.15) : hx - 0.15,
            z,
            text,
            r,
            x < 0 ? 'start' : 'end'
          )
        );
      } else
        out.push(
          label(x, z < 0 ? -hz + 0.3 : hz - 0.3, text, r, { size: 0.32 })
        );
    });
    if (k === 'timer') {
      const numbers = ['2', '6', '7', '3', '8', '1'];
      s.pins.forEach(([x, z], j) =>
        out.push(
          Math.abs(x) > hx
            ? label(x + (x < 0 ? 0.45 : -0.45), z - 0.2, numbers[j], r, {
                size: 0.26,
                cls: 'pinno'
              })
            : label(x + 0.2, z + (z < 0 ? 0.45 : -0.45), numbers[j], r, {
                size: 0.26,
                cls: 'pinno'
              })
        )
      );
      out.push(label(0.25, 0, '555', r, { size: 0.5, cls: 'title' }));
    }
    if (k === 'flip')
      out.push(label(0, 0, 'D FF', r, { size: 0.32, cls: 'title' }));
    if (k === 'count')
      out.push(
        label(-0.35, -1.9, 'CTR4', r, { size: 0.34, cls: 'title' }),
        label(-0.35, -1.45, '÷16', r, { size: 0.3, cls: 'title' })
      );
    if (k === 'bcd')
      out.push(
        label(-0.4, -2.6, 'BCD', r, { size: 0.34, cls: 'title' }),
        label(-0.4, -2.15, '→ 7 SEG', r, { size: 0.26, cls: 'title' })
      );
    if (k === 'display') {
      t.pins.forEach((name, j) =>
        out.push(side(-hx + 0.15, s.pins[j][1], name, r, 'start', 0.26))
      );
      out.push(
        `<rect class="face" x="-0.85" y="-2.6" width="2.5" height="5.2" rx="0.1"/>`
      );
      // The digit itself always reads the right way up.
      const digit = segments(p.id, 0.4, 0, 1.15, 3.4);
      out.push(r.f ? `<g transform="scale(1 -1)">${digit}</g>` : digit);
    }
    return out.join('');
  }
  switch (k) {
    case 'resistor':
    case 'pot':
    case 'ldr':
      leadsTo(0.9);
      out.push(
        iec || k === 'ldr'
          ? `<rect x="-0.9" y="-0.25" width="1.8" height="0.5"/>`
          : `<path d="${pts(zig(-0.9, 0.9))}"/>`
      );
      if (k === 'pot') out.push(arrow([0, 1.5], [0, iec ? 0.27 : 0.32]));
      if (k === 'ldr')
        out.push(
          arrow([-0.75, -0.85], [-0.42, -0.36], 0.14),
          arrow([-0.2, -0.85], [0.13, -0.36], 0.14)
        );
      break;
    case 'cap':
    case 'ceramic':
      out.push(line([-1.5, 0], [-0.12, 0]), line([-0.12, -0.5], [-0.12, 0.5]));
      if (k === 'cap') {
        out.push(
          `<path d="M0.3 -0.5Q0.08 0 0.3 0.5"/>`,
          line([0.19, 0], [1.5, 0])
        );
        out.push(label(-0.35, -0.42, '+', r, { size: 0.3 }));
      } else
        out.push(line([0.12, -0.5], [0.12, 0.5]), line([0.12, 0], [1.5, 0]));
      break;
    case 'aa':
    case 'pack':
    case 'nine': {
      const cells = k === 'aa' ? [0] : [-0.24, 0.24];
      out.push(
        line([-1.5, 0], [cells[0] - 0.1, 0]),
        line([cells.at(-1)! + 0.1, 0], [1.5, 0])
      );
      for (const c of cells)
        out.push(
          line([c - 0.1, -0.55], [c - 0.1, 0.55]),
          `<path class="thick" d="M${c + 0.1} -0.28V0.28"/>`
        );
      if (cells.length > 1)
        out.push(
          `<path class="dash" d="M${cells[0] + 0.1} 0H${cells[1] - 0.1}"/>`
        );
      out.push(label(cells[0] - 0.42, -0.42, '+', r, { size: 0.3 }));
      break;
    }
    case 'switch':
      leadsTo(0.6);
      out.push(
        `<circle class="hollow" cx="-0.6" cy="0" r="0.07"/><circle class="hollow" cx="0.6" cy="0" r="0.07"/>`
      );
      out.push(line([-0.55, -0.03], p.on ? [0.55, -0.06] : [0.48, -0.5]));
      break;
    case 'push': {
      leadsTo(0.6);
      out.push(
        `<circle class="hollow" cx="-0.6" cy="0" r="0.07"/><circle class="hollow" cx="0.6" cy="0" r="0.07"/>`
      );
      const z = p.on ? -0.1 : -0.3;
      out.push(
        line([-0.7, z], [0.7, z]),
        line([0, z], [0, -0.55]),
        line([-0.22, -0.55], [0.22, -0.55])
      );
      break;
    }
    case 'spdt':
      out.push(
        line([-1.5, 0], [-0.6, 0]),
        line([1.5, -0.5], [0.6, -0.5]),
        line([1.5, 0.5], [0.6, 0.5])
      );
      out.push(
        `<circle class="hollow" cx="-0.6" cy="0" r="0.07"/><circle class="hollow" cx="0.6" cy="-0.5" r="0.07"/><circle class="hollow" cx="0.6" cy="0.5" r="0.07"/>`
      );
      out.push(line([-0.55, 0], p.on ? [0.53, 0.44] : [0.53, -0.44]));
      out.push(
        side(0.85, -0.25, '1', r, 'start', 0.2),
        side(0.85, 0.25, '2', r, 'start', 0.2)
      );
      break;
    case 'fuse':
    case 'fuse1':
      leadsTo(0.6);
      out.push(
        `<rect x="-0.6" y="-0.2" width="1.2" height="0.4"/>`,
        line([-0.6, 0], [0.6, 0])
      );
      break;
    case 'diode':
    case 'zener':
      leadsTo(0.35);
      out.push(`<path d="M-0.35 -0.38L-0.35 0.38L0.33 0Z"/>`);
      out.push(
        k === 'zener'
          ? `<path d="M0.2 -0.48L0.35 -0.38V0.38L0.5 0.48"/>`
          : line([0.35, -0.38], [0.35, 0.38])
      );
      break;
    case 'probe':
      out.push(
        line([-1.5, 0], [-0.75, 0]),
        `<path d="M-0.75 0L-0.4 -0.4H0.75V0.4H-0.4Z"/>`
      );
      out.push(
        `<text class="read" data-read="${p.id}" transform="translate(0.15 0) ${upright(r)}" font-size="0.36" text-anchor="middle" dominant-baseline="central"></text>`
      );
      break;
    default:
      if (m === 'led') {
        leadsTo(0.35);
        out.push(
          `<path class="lens" data-glow="${p.id}" style="--glow:${leds[k]}" d="M-0.35 -0.38L-0.35 0.38L0.33 0Z"/>`
        );
        out.push(line([0.35, -0.38], [0.35, 0.38]));
        out.push(
          arrow([0.0, -0.45], [0.3, -0.75], 0.13),
          arrow([0.3, -0.35], [0.6, -0.65], 0.13)
        );
      } else if (m === 'npn') {
        const pnp = k === 'pnp';
        out.push(`<circle cx="0.12" cy="0" r="0.75"/>`);
        out.push(line([-1.5, 0], [-0.3, 0]), line([-0.3, -0.42], [-0.3, 0.42]));
        out.push(
          line([-0.3, -0.2], [0.5, -0.6], [0.5, -1.5]),
          line([-0.3, 0.2], [0.5, 0.6], [0.5, 1.5])
        );
        out.push(
          pnp
            ? `<path class="fill" d="M-0.28 0.21L-0.02 0.2L-0.12 0.42Z"/>`
            : `<path class="fill" d="M0.5 0.6L0.24 0.6L0.34 0.4Z"/>`
        );
        out.push(
          side(0.65, -1.05, 'C', r, 'start', 0.22),
          side(0.65, 1.05, 'E', r, 'start', 0.22),
          label(-1.05, -0.22, 'B', r, { size: 0.22 })
        );
      } else {
        // Round symbols: bulb, motor, meters and sources.
        out.push(line([-1.5, 0], [-0.62, 0]), line([0.62, 0], [1.5, 0]));
        if (m === 'bulb')
          out.push(
            `<circle class="lens" data-glow="${p.id}" style="--glow:#ffd860" cx="0" cy="0" r="0.62"/>`
          );
        else out.push(`<circle cx="0" cy="0" r="0.62"/>`);
        if (m === 'bulb')
          out.push(
            line([-0.44, -0.44], [0.44, 0.44]),
            line([-0.44, 0.44], [0.44, -0.44])
          );
        else if (k === 'wave')
          out.push(
            `<path d="M-0.4 0C-0.3 -0.45 -0.1 -0.45 0 0S0.3 0.45 0.4 0"/>`
          );
        else if (k === 'supply')
          out.push(
            label(-0.3, 0, '+', r, { size: 0.42 }),
            label(0.3, 0, '−', r, { size: 0.42 })
          );
        else {
          const letter =
            k === 'motor'
              ? 'M'
              : k === 'amp'
                ? 'A'
                : k === 'volt'
                  ? 'V'
                  : p.mode === 'OFF'
                    ? 'off'
                    : p.mode || 'V';
          out.push(
            label(0, 0, letter, r, {
              size: letter.length > 1 ? 0.3 : 0.5,
              cls: 'letter'
            })
          );
        }
        if (['supply', 'wave', 'volt', 'amp', 'dmm'].includes(k))
          out.push(label(-0.92, -0.3, '+', r, { size: 0.28 }));
      }
  }
  return out.join('');
}
export function markup(d: Drawing, iec: boolean) {
  const c = d.c,
    out: string[] = [];
  out.push('<g class="wires">');
  d.branches.forEach((b, i) =>
    out.push(
      `<path data-net="${b.net}" data-branch="${i}" d="${d.strokes[i].map(pts).join('')}"/>`
    )
  );
  // A wire end in the air, drawn by the renderer each frame.
  out.push('<path data-held=""/>');
  out.push('</g><g class="dots">');
  for (const [x, z] of d.dots)
    out.push(`<circle cx="${x}" cy="${z}" r="0.12"/>`);
  out.push('</g><g class="symbols">');
  for (const p of c.parts) {
    const q = d.places.get(p.id)!;
    out.push(
      `<g data-part="${p.id}" transform="translate(${q.x} ${q.z}) rotate(${-q.r})${q.f ? ' scale(1 -1)' : ''}">${body(p, iec, q)}</g>`
    );
  }
  out.push('</g><g class="labels">');
  for (const p of c.parts) {
    const l = d.labels.get(p.id)!;
    out.push(
      `<text data-label="${p.id}" x="${n(l.x)}" y="${n(l.z)}" text-anchor="${l.anchor}">${l.text}</text>`
    );
  }
  out.push('</g><g class="symbols"><circle data-tip="" class="hollow" r="0"/>');
  out.push('</g><g class="flows"></g><g class="hits">');
  d.wirePaths.forEach(
    (w, i) => w && out.push(`<path data-wire="${i}" d="${pts(w)}"/>`)
  );
  out.push('</g>');
  return out.join('');
}
// One symbol on its own for a part page, with open terminal circles and the
// terminal names a student needs to wire it.
export function figure(p: Item, iec = false) {
  const s = symbol(p.k),
    names = catalog[p.k].pins,
    plain = /^(1\|2|\+\|−)$/.test(names.join('|')),
    named = !['board', 'npn'].includes(model(p.k)) && !plain,
    // The switch body already numbers its two throws.
    shown = (j: number) => named && !(p.k === 'spdt' && j > 0);
  const at = { x: 0, z: 0, r: 0 },
    out: string[] = [body(p, iec, at)];
  s.pins.forEach(([x, z], j) => {
    out.push(`<circle class="terminal" cx="${x}" cy="${z}" r="0.13"/>`);
    if (!shown(j)) return;
    const [dx, dz] = outward(p.k, at, j);
    out.push(
      label(x + dx * 0.32, z + dz * 0.42, names[j], at, {
        size: 0.36,
        anchor: dx > 0 ? 'start' : dx < 0 ? 'end' : 'middle',
        cls: 'pinname'
      })
    );
  });
  let [x0, z0, x1, z1] = reach(p.k, 0);
  // Leave room for the names beside the terminals.
  s.pins.forEach(([x], j) => {
    if (!shown(j)) return;
    const w = 0.4 + names[j].length * 0.24;
    if (x < 0) x0 = Math.min(x0, x - w);
    if (x > 0) x1 = Math.max(x1, x + w);
  });
  const pad = 0.9;
  return {
    svg: '<g class="symbols">' + out.join('') + '</g>',
    box: [x0 - pad, z0 - pad, x1 - x0 + pad * 2, z1 - z0 + pad * 2].map(n)
  };
}
// Shows the lifted wire along `path`, ending in an open terminal, or hides it.
export function drawHeld(root: SVGGElement, path?: P[], color = '') {
  const wire = root.querySelector<SVGPathElement>('[data-held]'),
    tip = root.querySelector<SVGCircleElement>('[data-tip]');
  if (!wire || !tip) return;
  wire.setAttribute('d', path ? pts(path) : '');
  wire.style.stroke = color;
  const [x, z] = path?.at(-1) || [0, 0];
  tip.setAttribute('r', path ? '0.13' : '0');
  tip.setAttribute('cx', String(n(x)));
  tip.setAttribute('cy', String(n(z)));
}
function reading(p: Item, f?: Frame) {
  const s = f?.readings[p.id],
    r = s?.read || 0;
  if (p.k === 'probe')
    return f?.states[p.id + '.0'] === 'High'
      ? 'H'
      : f?.states[p.id + '.0'] === 'Low'
        ? 'L'
        : '–';
  if (s?.failed) return p.id + ' FUSE';
  if (p.k === 'dmm') {
    const mode = p.mode || 'V';
    if (mode === 'OFF') return p.id + ' off';
    if (mode === 'Ω') return p.id + ' ' + (r > 2e6 ? '0L' : fmt(r, 'Ω', 1));
    return p.id + ' ' + fmt(r, mode, 2);
  }
  if (p.k === 'volt') return p.id + ' ' + fixed(resolve(r, 'V'), 2) + ' V';
  if (p.k === 'amp') return p.id + ' ' + fmt(r, 'A', 1);
  return '';
}
const lengths = (p: P[]) =>
  p.slice(1).map((q, k) => Math.hypot(q[0] - p[k][0], q[1] - p[k][1]));
type Live = {
  offsets: number[];
  markers: SVGElement[][];
  arrows: boolean | null;
  d: Drawing;
};
const lives = new WeakMap<Element, Live>();
const reduced =
  typeof matchMedia !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;
// Moves current markers and updates lamps, segments, readings and wire tints.
export function animate(
  root: SVGGElement,
  d: Drawing,
  o: { f?: Frame; over: string[]; run: boolean; arrows: boolean },
  dt: number,
  tint: (key: string) => string
) {
  const { f, over, run, arrows } = o;
  const flows = root.querySelector('.flows');
  if (!flows) return;
  // State lives with the markers, which React replaces with the markup.
  let live = lives.get(flows);
  if (!live || live.arrows !== arrows || live.d !== d) {
    flows.replaceChildren();
    live = { offsets: d.branches.map(() => 0), markers: [], arrows, d };
    lives.set(flows, live);
    const ns = 'http://www.w3.org/2000/svg';
    d.branches.forEach((_, i) => {
      const length = lengths(d.tracks[i]).reduce((s, l) => s + l, 0);
      const count = Math.max(1, Math.round(length / 0.8)),
        list: SVGElement[] = [];
      for (let j = 0; j < count; j++) {
        const m = document.createElementNS(ns, arrows ? 'path' : 'circle');
        if (arrows) m.setAttribute('d', 'M0.16 0L-0.12 -0.13L-0.12 0.13Z');
        else m.setAttribute('r', '0.09');
        flows.appendChild(m);
        list.push(m);
      }
      live!.markers[i] = list;
    });
  }
  const show = over.includes('Current') && !!f;
  (flows as SVGGElement).style.display = show ? '' : 'none';
  if (show)
    d.branches.forEach((b, i) => {
      let current = 0;
      for (const [wi, s] of b.wires) current += s * (f.amps[wi] || 0);
      const track = d.tracks[i],
        lens = lengths(track),
        length = lens.reduce((s, l) => s + l, 0);
      const list = live!.markers[i],
        moving = Math.abs(current) > 1e-7;
      if (run && !reduced && length > 0.01 && moving)
        live!.offsets[i] =
          (live!.offsets[i] +
            ((arrows ? 1 : -1) *
              dt *
              Math.sign(current) *
              Math.log10(1 + Math.abs(current) * 10000) *
              0.78) /
              length +
            1) %
          1;
      list.forEach((m, j) => {
        m.style.display = moving ? '' : 'none';
        if (!moving) return;
        let u = (((j + 0.5) / list.length + live!.offsets[i]) % 1) * length,
          k = 0;
        while (k < lens.length - 1 && u > lens[k]) u -= lens[k++];
        const a = track[k],
          c = track[k + 1],
          t = lens[k] ? u / lens[k] : 0,
          x = a[0] + (c[0] - a[0]) * t,
          z = a[1] + (c[1] - a[1]) * t;
        // A marker on the wire below is out of sight while it passes under.
        if (
          d.hops.some(
            (h) =>
              Math.abs(x - h.x) < 1e-6 && Math.abs(z - h.z + hopSize) < 0.24
          ) &&
          a[0] === c[0]
        ) {
          m.style.display = 'none';
          return;
        }
        const angle =
          (Math.atan2(c[1] - a[1], c[0] - a[0]) * 180) / Math.PI +
          (current < 0 ? 180 : 0);
        m.setAttribute(
          'transform',
          `translate(${n(x)} ${n(z)})` + (arrows ? ` rotate(${n(angle)})` : '')
        );
      });
    });
  const colored = over.includes('Voltage') || over.includes('Logic');
  root
    .querySelectorAll<SVGPathElement>('.wires path[data-net]')
    .forEach((el) => {
      const key = d.netOf[+el.dataset.net!];
      el.style.stroke = colored && f && key ? tint(key) : '';
    });
  for (const p of d.c.parts) {
    const s = f?.readings[p.id];
    const glow = root.querySelector<SVGElement>(`[data-glow="${p.id}"]`);
    if (glow) {
      const a = s?.failed
        ? 0
        : model(p.k) === 'bulb'
          ? Math.min(1, Math.max(0, ((s?.t || 293) - 850) / 1650)) ** 0.6
          : Math.min(1, Math.max(0, (s?.i || 0) / 0.02));
      glow.style.setProperty('--lit', String(a));
    }
    if (p.k === 'display')
      for (let j = 0; j < 7; j++)
        root
          .querySelector(`[data-seg="${p.id}.${j}"]`)
          ?.classList.toggle('lit', !!s?.bits[j]);
    if (p.k === 'clock')
      root
        .querySelector(`[data-out="${p.id}"]`)
        ?.classList.toggle('lit', !!s?.out[0]);
    const read = root.querySelector(`[data-read="${p.id}"]`);
    if (read) read.textContent = reading(p, f);
    if (['volt', 'amp', 'dmm'].includes(p.k)) {
      const l = root.querySelector(`[data-label="${p.id}"]`);
      if (l) l.textContent = reading(p, f) || p.id;
    }
  }
}
