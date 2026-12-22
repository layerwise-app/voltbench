// X-ray cutaways built at run time in each part's own frame (1 unit = 10 mm).
// Each one hides or ghosts the housing and adds the working parts inside,
// driven by the simulated state.
import * as T from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { config as C, model, type Item } from './config';
import type { Frame, Reading } from './engine';
const V = T.Vector3,
  pi = Math.PI;
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// Marker speed in units per second, the same scale as the bench's dots.
const pace = (i: number) =>
  Math.sign(i) * Math.log10(1 + Math.abs(i) * 1e4) * 0.78;
const high = C.overlays.logic.High,
  low = C.overlays.logic.Low;
export type Live = { f?: Frame; dt: number; run: boolean; arrows: boolean };
export type Cutaway = {
  group: T.Group;
  // Housing materials hidden, or shown as faint glass, while the X-ray is on.
  hide: string[];
  ghost: string[];
  update(s: Reading | undefined, live: Live): void;
  textures: T.Texture[];
};
const sans = '"DM Sans Variable", sans-serif',
  mono = '"IBM Plex Mono", monospace';
function canvas(w: number, h: number) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  return { el, c: el.getContext('2d')! };
}
function tex(el: HTMLCanvasElement) {
  const t = new T.CanvasTexture(el);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function std(color: string, metal = 0.1, rough = 0.5) {
  return new T.MeshStandardNodeMaterial({
    color,
    metalness: metal,
    roughness: rough
  });
}
function basic(color: string, opacity = 1) {
  return new T.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    depthWrite: opacity === 1
  });
}
// A readable tag that always faces the camera. set() redraws its text.
function tag(textures: T.Texture[], size = 0.3, color = '#f4f7ef') {
  const { el, c } = canvas(512, 96),
    t = tex(el);
  textures.push(t);
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: t,
      transparent: true,
      depthTest: false,
      depthWrite: false
    })
  );
  sprite.renderOrder = 12;
  let last = '';
  const set = (text: string) => {
    if (text === last) return;
    last = text;
    c.clearRect(0, 0, 512, 96);
    c.font = '700 54px ' + sans;
    const w = Math.min(500, c.measureText(text).width + 36);
    c.fillStyle = '#0f2420e8';
    c.beginPath();
    c.roundRect((512 - w) / 2, 10, w, 76, 20);
    c.fill();
    c.fillStyle = color;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, 256, 50, 480);
    t.needsUpdate = true;
  };
  sprite.scale.set(size * (512 / 96), size, 1);
  return { sprite, set };
}
function label(
  parent: T.Object3D,
  textures: T.Texture[],
  text: string,
  at: number[],
  size = 0.26,
  color?: string
) {
  const t = tag(textures, size, color);
  t.set(text);
  t.sprite.position.set(at[0], at[1], at[2]);
  parent.add(t.sprite);
  return t;
}
// A thin leader from a label to the thing it names.
function leader(parent: T.Object3D, from: number[], to: number[]) {
  const g = new T.BufferGeometry().setFromPoints([
    new V(...from),
    new V(...to)
  ]);
  const line = new T.Line(
    g,
    new T.LineBasicMaterial({
      color: '#f4f7ef',
      depthTest: false,
      transparent: true,
      opacity: 0.7
    })
  );
  line.renderOrder = 11;
  parent.add(line);
}
// Markers that run along a polyline. Positive speed runs from the first
// point to the last.
function stream(
  parent: T.Object3D,
  pts: T.Vector3[],
  spacing: number,
  radius: number,
  color: string
) {
  const lens: number[] = [];
  let length = 0;
  for (let k = 1; k < pts.length; k++) {
    const l = pts[k].distanceTo(pts[k - 1]);
    lens.push(l);
    length += l;
  }
  const n = Math.max(1, Math.round(length / spacing));
  const mesh = new T.InstancedMesh(
    new T.SphereGeometry(radius, 10, 8),
    new T.MeshBasicMaterial({ color, depthTest: false }),
    n
  );
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  parent.add(mesh);
  const dummy = new T.Object3D();
  let offset = 0;
  const place = () => {
    for (let j = 0; j < n; j++) {
      let u = (((j + 0.5) / n + offset) % 1) * length,
        k = 0;
      while (k < lens.length - 1 && u > lens[k]) u -= lens[k++];
      dummy.position.lerpVectors(pts[k], pts[k + 1], lens[k] ? u / lens[k] : 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(j, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  place();
  return {
    mesh,
    move(speed: number, dt: number) {
      if (!speed || length < 0.01) return;
      offset = (((offset + (speed * dt) / length) % 1) + 1) % 1;
      place();
    }
  };
}
// Annular sector in the horizontal plane, extruded upward from y = 0.
// Angles run from +x toward −z, the bench's counterclockwise.
function arc(r0: number, r1: number, a0: number, a1: number, h: number) {
  const s = new T.Shape();
  s.absarc(0, 0, r1, a0, a1, false);
  s.absarc(0, 0, r0, a1, a0, true);
  const g = new T.ExtrudeGeometry(s, {
    depth: h,
    bevelEnabled: false,
    curveSegments: 28
  });
  g.rotateX(-pi / 2);
  return g;
}
// Keeps a tag at a fixed offset in bench space, whatever the part's turn.
function anchor(sprite: T.Sprite, offset: number[]) {
  const turn = sprite.parent?.parent?.rotation.y || 0,
    [x, y, z] = offset;
  sprite.position.set(
    x * Math.cos(turn) - z * Math.sin(turn),
    y,
    x * Math.sin(turn) + z * Math.cos(turn)
  );
}
function tube(points: number[][], r: number) {
  return new T.TubeGeometry(
    new T.CatmullRomCurve3(
      points.map((p) => new V(...p)),
      false,
      'catmullrom',
      0.1
    ),
    48,
    r,
    8,
    false
  );
}
// How the camera frames each cutaway: the height of its middle and how much
// of the view its footprint should fill.
export function framing(k: string) {
  const m = model(k);
  if (['not', 'nand', 'nor', 'and', 'or', 'xor'].includes(k))
    return { lift: 1.7, fit: 1.45 };
  if (m === 'bulb') return { lift: 2.6, fit: 2 };
  if (k === 'motor') return { lift: 1.6, fit: 2.3 };
  if (k === 'aa' || k === 'pack') return { lift: 1, fit: 1.35 };
  // Room below the junction for its status tag.
  if (k === 'diode' || k === 'zener') return { lift: 0.9, fit: 3.4 };
  if (m === 'npn') return { lift: 0.9, fit: 3.2 };
  return { lift: 0.9, fit: 2.6 };
}
// Parts whose X-ray draws its own current, so the bench markers that cut
// straight through the body are hidden while it is open.
export const cutaways = (k: string) =>
  ['not', 'nand', 'nor', 'and', 'or', 'xor', 'motor', 'aa', 'pack'].includes(
    k
  ) ||
  ['bulb', 'npn'].includes(model(k)) ||
  k === 'diode' ||
  k === 'zener';
export function cutaway(p: Item): Cutaway | undefined {
  const m = model(p.k);
  if (['not', 'nand', 'nor', 'and', 'or', 'xor'].includes(p.k)) return gate(p);
  if (p.k === 'motor') return motor();
  if (p.k === 'aa' || p.k === 'pack') return cell(p.k);
  if (m === 'bulb') return bulb();
  if (p.k === 'diode' || p.k === 'zener') return diode(p.k);
  if (m === 'npn') return transistor(p.k);
}
// ---------------------------------------------------------------- logic
type Device = { id: string; p: boolean; gate: string; x: number; y: number };
type Plan = {
  devices: Device[];
  wires: { pts: number[][]; node: string }[];
  // Conducting routes as polylines in canvas pixels, in the direction of
  // conventional current, each with the devices it needs.
  pull: { up: boolean; node: string; via: string[]; pts: number[][] }[];
  inputs: { name: string; y: number }[];
  out: number[];
  internal?: (a: boolean, b: boolean) => boolean;
};
const W = 1024,
  H = 760,
  VDD = 92,
  GND = 668;
// CMOS transistor networks drawn in canvas pixels.
function plan(k: string): Plan {
  const rail = (x: number, top: number, bottom: number, node: string) => ({
    pts: [
      [x, top],
      [x, bottom]
    ],
    node
  });
  if (k === 'not')
    return {
      devices: [
        { id: 'P1', p: true, gate: 'A', x: 520, y: 230 },
        { id: 'N1', p: false, gate: 'A', x: 520, y: 530 }
      ],
      wires: [
        rail(520, VDD, 185, 'VDD'),
        {
          pts: [
            [520, 275],
            [520, 485]
          ],
          node: 'Y'
        },
        {
          pts: [
            [520, 380],
            [880, 380]
          ],
          node: 'Y'
        },
        rail(520, 575, GND, 'GND')
      ],
      pull: [
        {
          up: true,
          node: 'Y',
          via: ['P1'],
          pts: [
            [520, VDD],
            [520, 380],
            [880, 380]
          ]
        },
        {
          up: false,
          node: 'Y',
          via: ['N1'],
          pts: [
            [880, 380],
            [520, 380],
            [520, GND]
          ]
        }
      ],
      inputs: [{ name: 'A', y: 380 }],
      out: [880, 380]
    };
  if (k === 'nand' || k === 'and') {
    const x = k === 'and' ? -110 : 0;
    const stage: Plan = {
      devices: [
        { id: 'P1', p: true, gate: 'A', x: 400 + x, y: 215 },
        { id: 'P2', p: true, gate: 'B', x: 640 + x, y: 215 },
        { id: 'N1', p: false, gate: 'A', x: 520 + x, y: 435 },
        { id: 'N2', p: false, gate: 'B', x: 520 + x, y: 580 }
      ],
      wires: [
        rail(400 + x, VDD, 170, 'VDD'),
        rail(640 + x, VDD, 170, 'VDD'),
        {
          pts: [
            [400 + x, 260],
            [400 + x, 330],
            [640 + x, 330],
            [640 + x, 260]
          ],
          node: 'X'
        },
        {
          pts: [
            [520 + x, 330],
            [520 + x, 390]
          ],
          node: 'X'
        },
        {
          pts: [
            [520 + x, 480],
            [520 + x, 535]
          ],
          node: 'M'
        },
        rail(520 + x, 625, GND, 'GND')
      ],
      pull: [
        {
          up: true,
          node: 'X',
          via: ['P1'],
          pts: [
            [400 + x, VDD],
            [400 + x, 330],
            [640 + x, 330]
          ]
        },
        {
          up: true,
          node: 'X',
          via: ['P2'],
          pts: [
            [640 + x, VDD],
            [640 + x, 330]
          ]
        },
        {
          up: false,
          node: 'X',
          via: ['N1', 'N2'],
          pts: [
            [640 + x, 330],
            [520 + x, 330],
            [520 + x, GND]
          ]
        }
      ],
      inputs: [
        { name: 'A', y: 300 },
        { name: 'B', y: 470 }
      ],
      out: [880, 330]
    };
    return k === 'and'
      ? invert(stage, 640 + x, 330, (a, b) => !(a && b))
      : rename(stage, [880, 330]);
  }
  if (k === 'nor' || k === 'or') {
    const x = k === 'or' ? -110 : 0;
    const stage: Plan = {
      devices: [
        { id: 'P1', p: true, gate: 'A', x: 520 + x, y: 190 },
        { id: 'P2', p: true, gate: 'B', x: 520 + x, y: 335 },
        { id: 'N1', p: false, gate: 'A', x: 400 + x, y: 570 },
        { id: 'N2', p: false, gate: 'B', x: 640 + x, y: 570 }
      ],
      wires: [
        rail(520 + x, VDD, 145, 'VDD'),
        {
          pts: [
            [520 + x, 235],
            [520 + x, 290]
          ],
          node: 'M'
        },
        {
          pts: [
            [520 + x, 380],
            [520 + x, 450]
          ],
          node: 'X'
        },
        {
          pts: [
            [400 + x, 525],
            [400 + x, 450],
            [640 + x, 450],
            [640 + x, 525]
          ],
          node: 'X'
        },
        rail(400 + x, 615, GND, 'GND'),
        rail(640 + x, 615, GND, 'GND')
      ],
      pull: [
        {
          up: true,
          node: 'X',
          via: ['P1', 'P2'],
          pts: [
            [520 + x, VDD],
            [520 + x, 450],
            [640 + x, 450]
          ]
        },
        {
          up: false,
          node: 'X',
          via: ['N1'],
          pts: [
            [640 + x, 450],
            [400 + x, 450],
            [400 + x, GND]
          ]
        },
        {
          up: false,
          node: 'X',
          via: ['N2'],
          pts: [
            [640 + x, 450],
            [640 + x, GND]
          ]
        }
      ],
      inputs: [
        { name: 'A', y: 260 },
        { name: 'B', y: 520 }
      ],
      out: [880, 450]
    };
    return k === 'or'
      ? invert(stage, 640 + x, 450, (a, b) => !(a || b))
      : rename(stage, [880, 450]);
  }
  return xorPlan();
}
// A single stage drives Y directly.
function rename(s: Plan, out: number[]): Plan {
  const node = (n: string) => (n === 'X' ? 'Y' : n);
  return {
    ...s,
    wires: [
      ...s.wires.map((w) => ({ ...w, node: node(w.node) })),
      { pts: [s.pull[0].pts.at(-1)!, out], node: 'Y' }
    ],
    // Pull-ups run on to the output; pull-downs start from it.
    pull: s.pull.map((r) => ({
      ...r,
      node: 'Y',
      pts: r.up ? [...r.pts, out] : [out, ...r.pts]
    }))
  };
}
// AND and OR add an inverter after the first stage.
function invert(
  s: Plan,
  x0: number,
  y0: number,
  internal: Plan['internal']
): Plan {
  const x = 790;
  return {
    devices: [
      ...s.devices,
      { id: 'P3', p: true, gate: 'X', x, y: 230 },
      { id: 'N3', p: false, gate: 'X', x, y: 530 }
    ],
    wires: [
      ...s.wires,
      {
        pts: [
          [x0, y0],
          [x - 95, y0],
          [x - 95, 230],
          [x - 35, 230]
        ],
        node: 'X'
      },
      {
        pts: [
          [x - 95, y0],
          [x - 95, 530],
          [x - 35, 530]
        ],
        node: 'X'
      },
      {
        pts: [
          [x, VDD],
          [x, 185]
        ],
        node: 'VDD'
      },
      {
        pts: [
          [x, 275],
          [x, 485]
        ],
        node: 'Y'
      },
      {
        pts: [
          [x, 380],
          [930, 380]
        ],
        node: 'Y'
      },
      {
        pts: [
          [x, 575],
          [x, GND]
        ],
        node: 'GND'
      }
    ],
    pull: [
      ...s.pull,
      {
        up: true,
        node: 'Y',
        via: ['P3'],
        pts: [
          [x, VDD],
          [x, 380],
          [930, 380]
        ]
      },
      {
        up: false,
        node: 'Y',
        via: ['N3'],
        pts: [
          [930, 380],
          [x, 380],
          [x, GND]
        ]
      }
    ],
    inputs: s.inputs,
    out: [930, 380],
    internal
  };
}
// XOR as four NAND gates, drawn at gate level.
function xorPlan(): Plan {
  return {
    devices: [],
    wires: [],
    pull: [],
    inputs: [
      { name: 'A', y: 260 },
      { name: 'B', y: 500 }
    ],
    out: [900, 380]
  };
}
function gate(p: Item): Cutaway {
  const textures: T.Texture[] = [],
    group = new T.Group(),
    { el, c } = canvas(W, H),
    t = tex(el),
    k = p.k;
  textures.push(t);
  const pl = plan(k),
    width = 4.7,
    height = (width * H) / W,
    unit = width / W;
  // The plate leans toward the viewer above the board.
  const plate = new T.Group();
  plate.position.set(0, 1.75, -0.15);
  plate.rotation.x = 0.62;
  group.add(plate);
  const face = new T.Mesh(
    new T.PlaneGeometry(width, height),
    new T.MeshBasicMaterial({ map: t, alphaTest: 0.5, side: T.DoubleSide })
  );
  face.rotation.x = -pi / 2;
  plate.add(face);
  // Stems tie the plate to the board it explains.
  for (const x of [-width / 2 + 0.2, width / 2 - 0.2]) {
    const stem = new T.Mesh(
      new T.CylinderGeometry(0.025, 0.025, 1.45, 6),
      basic('#9fd8c9', 0.5)
    );
    stem.position.set(x, 0.95, 0.35);
    group.add(stem);
  }
  const at = (x: number, y: number) =>
    new V((x - W / 2) * unit, 0.02, (y - H / 2) * unit);
  const glows = new Map<string, T.Sprite>();
  // A soft round glow that stays inside the device box, so the labels
  // beside it read in every input state.
  const halo = canvas(64, 64),
    fade = halo.c.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(0.55, '#ffffff66');
  fade.addColorStop(1, '#fff0');
  halo.c.fillStyle = fade;
  halo.c.fillRect(0, 0, 64, 64);
  const soft = tex(halo.el);
  textures.push(soft);
  for (const d of pl.devices) {
    const g = new T.Sprite(
      new T.SpriteMaterial({
        map: soft,
        color: '#41ff7a',
        transparent: true,
        opacity: 0,
        depthTest: false,
        blending: T.AdditiveBlending
      })
    );
    g.renderOrder = 9;
    g.position.copy(at(d.x, d.y)).setY(0.05);
    g.scale.setScalar(110 * unit);
    plate.add(g);
    glows.set(d.id, g);
  }
  let flows: { run: ReturnType<typeof stream>; up: boolean }[] = [];
  let key = '';
  const draw = (a: boolean, b: boolean, x: boolean, y: boolean) => {
    const level = (n: string) =>
      n === 'VDD'
        ? true
        : n === 'GND'
          ? false
          : n === 'Y'
            ? y
            : n === 'X'
              ? x
              : n === 'A'
                ? a
                : n === 'B'
                  ? b
                  : undefined;
    const on = (d: Device) => {
      const g = !!level(d.gate);
      return d.p ? !g : g;
    };
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#0d1f1cf2';
    c.strokeStyle = '#7fe0c455';
    c.lineWidth = 4;
    c.beginPath();
    c.roundRect(4, 4, W - 8, H - 8, 36);
    c.fill();
    c.stroke();
    c.lineCap = 'round';
    c.lineJoin = 'round';
    const color = (n: string) => {
      const v = level(n);
      return v === undefined ? '#8b9895' : v ? high : low;
    };
    const text = (
      s: string,
      x0: number,
      y0: number,
      size: number,
      col = '#eef5ee',
      align: CanvasTextAlign = 'center',
      font = sans
    ) => {
      c.font = '700 ' + size + 'px ' + font;
      c.fillStyle = col;
      c.textAlign = align;
      c.textBaseline = 'middle';
      c.fillText(s, x0, y0);
    };
    if (k === 'xor') {
      drawXor(c, a, b, text);
    } else {
      // Rails.
      for (const [y0, n, name] of [
        [VDD, 'VDD', 'VDD  +5 V'],
        [GND, 'GND', 'GND  0 V']
      ] as const) {
        c.strokeStyle = color(n);
        c.lineWidth = 14;
        c.beginPath();
        c.moveTo(220, y0);
        c.lineTo(W - 70, y0);
        c.stroke();
        text(name, 36, y0, 30, color(n), 'left');
      }
      for (const w of pl.wires) {
        c.strokeStyle = color(w.node);
        c.lineWidth = 7;
        c.beginPath();
        w.pts.forEach(([x0, y0], i) =>
          i ? c.lineTo(x0, y0) : c.moveTo(x0, y0)
        );
        c.stroke();
      }
      for (const d of pl.devices) {
        const lit = on(d);
        // Channel, gate plate and the bubble that marks a P device.
        c.fillStyle = lit ? '#1f6b3a' : '#1d2b29';
        c.strokeStyle = lit ? '#5dff8f' : '#6d7b78';
        c.lineWidth = 5;
        c.beginPath();
        c.roundRect(d.x - 34, d.y - 45, 68, 90, 12);
        c.fill();
        c.stroke();
        c.strokeStyle = '#eef5ee';
        c.lineWidth = 6;
        c.beginPath();
        c.moveTo(d.x + 4, d.y - 32);
        c.lineTo(d.x + 4, d.y + 32);
        c.moveTo(d.x - 10, d.y - 24);
        c.lineTo(d.x - 10, d.y + 24);
        c.stroke();
        const g = level(d.gate);
        c.strokeStyle = g === undefined ? '#8b9895' : g ? high : low;
        c.beginPath();
        c.moveTo(d.x - 10, d.y);
        c.lineTo(d.x - (d.p ? 40 : 34), d.y);
        c.moveTo(d.x - 34, d.y);
        c.lineTo(d.x - 70, d.y);
        c.stroke();
        if (d.p) {
          c.fillStyle = '#1d2b29';
          c.beginPath();
          c.arc(d.x - 24, d.y, 8, 0, pi * 2);
          c.fill();
          c.stroke();
        }
        text(d.gate, d.x - 84, d.y, 36, c.strokeStyle as string, 'right');
        // Name and state sit outside the box, clear of the glow.
        text(d.id, d.x + 60, d.y - 17, 34, '#eef5ee', 'left');
        c.fillStyle = '#0d1f1c';
        c.beginPath();
        c.roundRect(d.x + 54, d.y + 2, 62, 34, 8);
        c.fill();
        text(
          lit ? 'on' : 'off',
          d.x + 60,
          d.y + 19,
          28,
          lit ? '#7dffa6' : '#a9b6b2',
          'left',
          mono
        );
      }
      text('Y', pl.out[0] + 24, pl.out[1], 46, color('Y'), 'left');
      text(
        y ? '1' : '0',
        pl.out[0] + 26,
        pl.out[1] + 46,
        32,
        color('Y'),
        'left',
        mono
      );
      if (pl.internal) text('X', 650, 365, 26, color('X'), 'left');
      pl.inputs.forEach((n) => {
        text(
          n.name + ' = ' + ((n.name === 'A' ? a : b) ? 1 : 0),
          40,
          n.y,
          36,
          color(n.name),
          'left',
          mono
        );
      });
      text(
        {
          not: 'CMOS inverter',
          nand: 'CMOS NAND',
          nor: 'CMOS NOR',
          and: 'NAND + inverter',
          or: 'NOR + inverter'
        }[k] || '',
        W - 70,
        GND + 50,
        26,
        '#9fd8c9',
        'right'
      );
    }
    t.needsUpdate = true;
    for (const d of pl.devices) {
      const g = glows.get(d.id)!;
      g.material.opacity = on(d) ? 0.85 : 0;
    }
    // Dots on every route that conducts.
    for (const f of flows) {
      plate.remove(f.run.mesh);
      f.run.mesh.geometry.dispose();
      (f.run.mesh.material as T.Material).dispose();
    }
    flows = [];
    for (const r of pl.pull) {
      const target = r.node === 'Y' ? y : x;
      if (
        r.up !== target ||
        !r.via.every((id) => on(pl.devices.find((d) => d.id === id)!))
      )
        continue;
      const run = stream(
        plate,
        r.pts.map(([x0, y0]) => at(x0, y0).setY(0.04)),
        0.32,
        0.045,
        C.overlays.current
      );
      flows.push({ run, up: r.up });
    }
  };
  return {
    group,
    hide: [],
    ghost: [],
    textures,
    update(s, live) {
      const a = !!s?.bits[0],
        b = !!s?.bits[1],
        y = !!s?.out[0],
        x = pl.internal ? pl.internal(a, b) : y;
      const next = [a, b, x, y].map(Number).join('');
      if (next !== key) {
        key = next;
        draw(a, b, x, y);
      }
      if (!live.run) return;
      // Output current leaves through the pull-up or returns through the
      // pull-down; the internal stage carries only gate charge.
      const i = Math.abs(s?.i || 0),
        speed = (live.arrows ? 1 : -1) * Math.abs(pace(i));
      for (const f of flows) f.run.move(speed, live.dt);
    }
  };
}
function drawXor(
  c: CanvasRenderingContext2D,
  a: boolean,
  b: boolean,
  text: (
    s: string,
    x: number,
    y: number,
    size: number,
    col?: string,
    align?: CanvasTextAlign,
    font?: string
  ) => void
) {
  // Four NAND gates: n1 = A·B nand, n2 = A nand n1, n3 = B nand n1, Y = n2 nand n3.
  const n1 = !(a && b),
    n2 = !(a && n1),
    n3 = !(b && n1),
    y = !(n2 && n3);
  const col = (v: boolean) => (v ? high : low);
  const nand = (x: number, y0: number, v: boolean) => {
    c.strokeStyle = '#eef5ee';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(x - 50, y0 - 45);
    c.lineTo(x, y0 - 45);
    c.arc(x, y0, 45, -pi / 2, pi / 2);
    c.lineTo(x - 50, y0 + 45);
    c.closePath();
    c.fillStyle = '#1d2b29';
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(x + 56, y0, 10, 0, pi * 2);
    c.stroke();
    c.fillStyle = col(v);
    c.beginPath();
    c.arc(x - 8, y0, 12, 0, pi * 2);
    c.fill();
  };
  const wire = (pts: number[][], v: boolean) => {
    c.strokeStyle = col(v);
    c.lineWidth = 7;
    c.beginPath();
    pts.forEach(([x, y0], i) => (i ? c.lineTo(x, y0) : c.moveTo(x, y0)));
    c.stroke();
  };
  wire(
    [
      [200, 260],
      [300, 260],
      [300, 355],
      [330, 355]
    ],
    a
  );
  wire(
    [
      [300, 260],
      [520, 260],
      [520, 205],
      [550, 205]
    ],
    a
  );
  wire(
    [
      [200, 500],
      [270, 500],
      [270, 405],
      [330, 405]
    ],
    b
  );
  wire(
    [
      [270, 500],
      [520, 500],
      [520, 555],
      [550, 555]
    ],
    b
  );
  wire(
    [
      [446, 380],
      [490, 380],
      [490, 245],
      [550, 245]
    ],
    n1
  );
  wire(
    [
      [490, 380],
      [490, 515],
      [550, 515]
    ],
    n1
  );
  wire(
    [
      [666, 225],
      [720, 225],
      [720, 355],
      [750, 355]
    ],
    n2
  );
  wire(
    [
      [666, 535],
      [720, 535],
      [720, 405],
      [750, 405]
    ],
    n3
  );
  wire(
    [
      [866, 380],
      [900, 380]
    ],
    y
  );
  nand(396, 380, n1);
  nand(616, 225, n2);
  nand(616, 535, n3);
  nand(816, 380, y);
  text('A = ' + (a ? 1 : 0), 36, 260, 34, col(a), 'left', mono);
  text('B = ' + (b ? 1 : 0), 36, 500, 34, col(b), 'left', mono);
  text('Y', 930, 380, 40, col(y), 'left');
  text('four NAND gates', W - 70, GND + 50, 26, '#9fd8c9', 'right');
  text(
    'Each NAND is the 4-transistor circuit shown in the NAND X-ray.',
    W / 2,
    60,
    24,
    '#9fd8c9'
  );
}
// ---------------------------------------------------------------- motor
function motor(): Cutaway {
  const textures: T.Texture[] = [],
    group = new T.Group();
  // The can, cut open toward the viewer.
  const can = new T.Mesh(
    new T.CylinderGeometry(1.19, 1.19, 2.14, 56, 1, true, pi * 0.36, pi * 1.28),
    new T.MeshStandardNodeMaterial({
      color: '#b9bec4',
      metalness: 0.8,
      roughness: 0.3,
      side: T.DoubleSide
    })
  );
  can.position.y = 1.12;
  group.add(can);
  const floor = new T.Mesh(
    new T.CylinderGeometry(1.17, 1.17, 0.06, 48),
    std('#40464d', 0.6, 0.4)
  );
  floor.position.y = 0.08;
  group.add(floor);
  // Field magnets: north on the right, south on the left.
  for (const [a, color, name] of [
    [0, '#d8432f', 'N'],
    [pi, '#2f6fd8', 'S']
  ] as const) {
    const magnet = new T.Mesh(
      arc(0.86, 1.13, a - 0.95, a + 0.95, 1.7),
      std(color, 0.2, 0.45)
    );
    magnet.position.y = 0.25;
    group.add(magnet);
    label(
      group,
      textures,
      name,
      // On the magnet's front half, below the commutator and brush labels.
      [Math.cos(a) * 1.0, 1.2, -Math.sin(a) * 1.0 + 0.3],
      0.42,
      color === '#d8432f' ? '#ff9a88' : '#9cc0ff'
    );
  }
  // Armature, commutator and shaft turn together.
  const rotor = new T.Group();
  group.add(rotor);
  const steel = std('#8d969e', 0.7, 0.35),
    copper = new T.MeshStandardNodeMaterial({
      color: '#d0782f',
      metalness: 0.85,
      roughness: 0.32
    });
  const shaft = new T.Mesh(
    new T.CylinderGeometry(0.075, 0.075, 2.95, 16),
    std('#e6ecf0', 0.9, 0.2)
  );
  shaft.position.y = 1.5;
  rotor.add(shaft);
  const core = new T.Mesh(new T.CylinderGeometry(0.17, 0.17, 1.25, 20), steel);
  core.position.y = 1.0;
  rotor.add(core);
  for (let j = 0; j < 3; j++) {
    const a = (j * 2 * pi) / 3;
    const arm = new T.Mesh(new T.BoxGeometry(0.52, 1.2, 0.16), steel);
    arm.position.set(Math.cos(a) * 0.4, 1.0, -Math.sin(a) * 0.4);
    arm.rotation.y = a;
    rotor.add(arm);
    const shoe = new T.Mesh(arc(0.64, 0.76, a - 0.62, a + 0.62, 1.2), steel);
    shoe.position.y = 0.4;
    rotor.add(shoe);
    const coil = new T.Mesh(
      new RoundedBoxGeometry(0.34, 0.92, 0.42, 3, 0.1),
      copper
    );
    coil.position.set(Math.cos(a) * 0.4, 1.0, -Math.sin(a) * 0.4);
    coil.rotation.y = a;
    rotor.add(coil);
    // Commutator segment between this pole and the next.
    const b = a + pi / 3;
    const segment = new T.Mesh(
      arc(0.15, 0.23, b - 0.88, b + 0.88, 0.26),
      copper
    );
    segment.position.y = 1.82;
    rotor.add(segment);
  }
  const hub = new T.Mesh(
    new T.CylinderGeometry(0.14, 0.14, 0.3, 16),
    std('#2a2d31', 0, 0.7)
  );
  hub.position.y = 1.95;
  rotor.add(hub);
  // Carbon brushes press on the commutator from both sides.
  const carbon = std('#2d2f33', 0.1, 0.8),
    brass = std('#d6a54a', 0.85, 0.3);
  for (const s of [-1, 1]) {
    const brush = new T.Mesh(new T.BoxGeometry(0.2, 0.18, 0.16), carbon);
    brush.position.set(s * 0.33, 1.95, 0);
    group.add(brush);
    const spring = new T.Mesh(new T.BoxGeometry(0.5, 0.04, 0.12), brass);
    spring.position.set(s * 0.66, 1.98, 0);
    group.add(spring);
    const lead = new T.Mesh(
      tube(
        [
          [s * 0.9, 1.98, 0],
          [s * 1.08, 1.6, 0.05],
          [s * 1.3, 0.8, 0.1],
          [s * 1.58, 0.5, 0]
        ],
        0.035
      ),
      copper
    );
    group.add(lead);
  }
  label(group, textures, 'brush', [1.55, 2.45, 0.3], 0.22);
  leader(group, [1.25, 2.38, 0.3], [0.45, 2.0, 0]);
  label(group, textures, 'commutator', [-1.6, 2.6, 0.3], 0.22);
  leader(group, [-1.05, 2.52, 0.3], [-0.2, 1.95, 0.05]);
  label(group, textures, 'armature coil', [-1.75, 0.55, 1.2], 0.22);
  leader(group, [-1.2, 0.62, 1.1], [-0.3, 0.95, 0.35]);
  // Behind the can, the one side its labels and the part tag leave free.
  const speed = tag(textures, 0.28);
  speed.sprite.position.set(0, 2.6, -2.1);
  group.add(speed.sprite);
  let shown = 0;
  return {
    group,
    hide: ['silver', 'black', 'chrome', 'fan'],
    ghost: [],
    textures,
    update(s, live) {
      const omega = s?.omega || 0,
        rpm = Math.round((Math.abs(omega) * 30) / pi);
      // Fast rotors are shown slowed by a power of ten, and say so.
      let slow = 1;
      while (Math.abs(omega) / slow > 30) slow *= 10;
      const text = rpm
        ? rpm.toLocaleString('en-US') +
          ' rpm' +
          (slow > 1 ? ' · shown 1/' + slow : '')
        : 'stopped';
      speed.set(text);
      if (live.run) shown += (omega / slow) * live.dt;
      rotor.rotation.y = shown;
      const glow = clamp(Math.abs(s?.i || 0) / 0.6);
      copper.emissive.set('#ff7a1a').multiplyScalar(glow * 0.6);
    }
  };
}
// ---------------------------------------------------------------- cells
function cell(k: string): Cutaway {
  const textures: T.Texture[] = [],
    group = new T.Group(),
    nimh = k === 'pack',
    // Center of each cell, and +1 when its + end is at the pack's + terminal.
    // Side by side in series, the two face opposite ways.
    cells = nimh
      ? [
          [-0.789, 1],
          [0.789, -1]
        ]
      : [[0, 1]];
  const { el, c } = canvas(292, 1024),
    t = tex(el);
  textures.push(t);
  const px = 292 / 1.43;
  let charge = -1;
  // Cross-section through the axis; the top of the canvas is the − end.
  const paint = (q: number) => {
    const X = (x: number) => 146 + x * px,
      Z = (z: number) => 512 + z * px;
    const band = (
      x0: number,
      x1: number,
      z0: number,
      z1: number,
      color: string
    ) => {
      c.fillStyle = color;
      c.fillRect(X(x0), Z(z0), X(x1) - X(x0), Z(z1) - Z(z0));
    };
    const both = (
      r0: number,
      r1: number,
      z0: number,
      z1: number,
      color: string
    ) => {
      band(-r1, -r0, z0, z1, color);
      band(r0, r1, z0, z1, color);
    };
    c.clearRect(0, 0, 292, 1024);
    band(-0.715, 0.715, -2.5, 2.5, '#9aa3ab');
    if (nimh) {
      // Wound electrode layers: nickel hydroxide, separator, metal hydride.
      band(-0.68, 0.68, -2.3, 2.3, '#e7e2c8');
      for (let j = 0; j < 8; j++) {
        const r = 0.1 + j * 0.072;
        both(r, r + 0.03, -2.25, 2.25, j % 2 ? '#2f4a2d' : '#7d8389');
      }
      band(-0.08, 0.08, -2.25, 2.25, '#5f656b');
    } else {
      band(-0.68, 0.68, -2.4, 2.45, '#1f2124');
      // Speckled manganese dioxide.
      c.fillStyle = '#3a3d43';
      for (let j = 0; j < 420; j++) {
        const z = -2.35 + ((j * 0.618) % 1) * 4.7,
          x = 0.38 + ((j * 0.371) % 1) * 0.29;
        c.fillRect(X(j % 2 ? x : -x) - 3, Z(z) - 3, 6, 6);
      }
      band(-0.37, 0.37, -2.25, 2.25, '#efe6c2');
      band(-0.34, 0.34, -2.22, 2.2, '#8f969e');
      // Used zinc becomes zinc oxide from the separator inward.
      const used = (1 - q) * 0.3;
      if (used > 0.004) both(0.34 - used, 0.34, -2.22, 2.2, '#e4e7e3');
      c.fillStyle = '#b4bac1';
      for (let j = 0; j < 220; j++) {
        const z = -2.15 + ((j * 0.754) % 1) * 4.3,
          x = ((j * 0.437) % 1) * (0.34 - used);
        c.fillRect(X(j % 2 ? x : -x) - 3, Z(z) - 3, 6, 6);
      }
      band(-0.05, 0.05, -2.45, 1.7, '#d9a84a');
      band(-0.68, 0.68, -2.55, -2.38, '#2c2f33');
    }
    t.needsUpdate = true;
  };
  paint(1);
  const steel = new T.MeshStandardNodeMaterial({
    color: '#9aa3ab',
    metalness: 0.8,
    roughness: 0.32,
    side: T.DoubleSide
  });
  const ions: ReturnType<typeof stream>[] = [],
    electrons: ReturnType<typeof stream>[] = [];
  for (const [x, e] of cells) {
    // Lower half of the steel can, open along the axis.
    const shell = new T.Mesh(
      new T.CylinderGeometry(0.715, 0.715, 5.06, 40, 1, true, -pi / 2, pi),
      steel
    );
    shell.rotation.x = pi / 2;
    shell.position.set(x, 1, 0);
    group.add(shell);
    const section = new T.Mesh(
      new T.PlaneGeometry(1.43, 5.02),
      new T.MeshBasicMaterial({ map: t, side: T.DoubleSide })
    );
    section.rotation.set(-pi / 2, 0, e < 0 ? pi : 0);
    section.position.set(x, 1.0, 0);
    group.add(section);
    const nub = new T.Mesh(
      new T.CylinderGeometry(0.27, 0.27, 0.15, 24),
      std('#e6ecf0', 0.9, 0.2)
    );
    nub.rotation.x = pi / 2;
    nub.position.set(x, 1, 2.6 * e);
    group.add(nub);
    if (nimh)
      for (const s of [1, -1])
        label(group, textures, s > 0 ? '+' : '−', [x, 1.3, 2.05 * e * s], 0.4);
    // Ions cross the separator.
    for (const z of [-1.4, -0.3, 0.8])
      for (const s of [-1, 1])
        ions.push(
          stream(
            group,
            [new V(x + s * 0.6, 1.05, z), new V(x + s * 0.22, 1.05, z)],
            0.5,
            0.045,
            '#c79bff'
          )
        );
  }
  // Electrons leave through the − end. In the pack they pass both cells in
  // turn: in at +, over the link at the far end, and back along the side rail,
  // which meets the − terminal behind the end wall.
  const route = nimh
    ? [
        [-0.789, 0.6, 2.84],
        [-0.789, 1.25, 2.7],
        [-0.789, 1.05, 2.4],
        [-0.789, 1.05, -2.4],
        [-0.789, 1.25, -2.7],
        [0.789, 1.25, -2.7],
        [0.789, 1.05, -2.4],
        [0.789, 1.05, 2.4],
        [0.789, 1.25, 2.74],
        [1.64, 1.25, 2.74],
        [1.64, 0.8, 2.6],
        [1.64, 0.8, -2.6]
      ]
    : [
        [0, 1.05, 1.6],
        [0, 1.05, -2.5]
      ];
  electrons.push(
    stream(
      group,
      route.map((q) => new V(...q)),
      0.42,
      0.05,
      C.overlays.current
    )
  );
  const x = cells.at(-1)![0],
    side = x + 1.7;
  const notes = nimh
    ? [
        ['nickel oxyhydroxide +', 0.42, -1.6],
        ['metal hydride −', 0.24, -0.2],
        ['separator', 0.06, 1.2]
      ]
    : [
        ['MnO2 cathode +', 0.55, -1.7],
        ['separator', 0.355, -0.6],
        ['zinc gel anode −', 0.18, 0.5],
        ['brass collector', 0.03, 1.6]
      ];
  for (const [text, r, z] of notes as [string, number, number][]) {
    label(group, textures, text, [side + 0.55, 1.55, z], 0.32);
    leader(group, [side - 0.3, 1.5, z], [x + r, 1.02, z]);
  }
  const level = tag(textures, 0.32);
  level.sprite.position.set(x, 2.2, -2.9);
  group.add(level.sprite);
  return {
    group,
    hide: ['chrome', 'sleeve', 'copper', 'gold', 'ivory'],
    ghost: [],
    textures,
    update(s, live) {
      const q = s?.charge ?? 1;
      if (Math.abs(q - charge) > 0.01) {
        charge = q;
        if (!nimh) paint(q);
      }
      level.set('charge ' + Math.round(q * 100) + ' %');
      if (!live.run) return;
      // Discharging current is negative through a source.
      const i = -(s?.i || 0),
        speed = pace(i) * (live.arrows ? -1 : 1);
      for (const e of electrons) e.move(speed, live.dt);
      for (const a of ions)
        a.move(Math.abs(pace(i)) * 0.5 * Math.sign(i), live.dt);
    }
  };
}
// ---------------------------------------------------------------- bulb
function bulb(): Cutaway {
  const textures: T.Texture[] = [],
    group = new T.Group();
  // Electron path: contact, support wire, coil, support wire, contact.
  const coil: T.Vector3[] = [];
  for (let i = 0; i <= 24; i++)
    coil.push(
      new V(-0.68 + (1.36 * i) / 24, 3.57 - 0.14 * Math.sin((i * pi) / 24), 0)
    );
  const path = [
    new V(-1.67, 0.7, 0.5),
    new V(-1.31, 0.62, -0.5),
    new V(-0.3, 0.7, -0.2),
    new V(-0.09, 1.8, 0),
    new V(-0.1, 2.64, 0),
    new V(-0.68, 3.1, 0),
    ...coil,
    new V(0.68, 3.1, 0),
    new V(0.1, 2.64, 0),
    new V(0.09, 1.8, 0),
    new V(0.3, 0.7, -0.2),
    new V(1.31, 0.62, -0.5),
    new V(1.67, 0.7, 0.5)
  ];
  const flow = stream(group, path, 0.3, 0.05, C.overlays.current);
  const temp = tag(textures, 0.27);
  temp.sprite.position.set(1.95, 3.95, 0);
  group.add(temp.sprite);
  leader(group, [1.35, 3.85, 0], [0.5, 3.55, 0]);
  label(group, textures, 'support wires', [-2.0, 2.35, 0], 0.22);
  leader(group, [-1.45, 2.35, 0], [-0.4, 2.85, 0]);
  label(group, textures, 'argon fill', [0, 5.15, 0], 0.22);
  return {
    group,
    hide: [],
    ghost: ['glass'],
    textures,
    update(s, live) {
      const k = Math.round(s?.t || 293);
      temp.set(
        s?.failed
          ? 'filament broken'
          : 'tungsten ' +
              k.toLocaleString('en-US') +
              ' K' +
              (k > 1200 ? '' : ' · cold')
      );
      flow.mesh.visible = !s?.failed;
      if (live.run)
        flow.move(pace(s?.i || 0) * (live.arrows ? 1 : -1), live.dt);
    }
  };
}
// ---------------------------------------------------------------- diodes
function diode(k: string): Cutaway {
  const textures: T.Texture[] = [],
    group = new T.Group(),
    y = 0.55;
  const slab = (color: string) =>
    new T.Mesh(new T.BoxGeometry(1, 0.36, 0.36), std(color, 0, 0.6));
  const pSide = slab('#c4513c'),
    nSide = slab('#3f6fc4'),
    gap = new T.Mesh(new T.BoxGeometry(1, 0.37, 0.37), basic('#f3f0d8', 0.55));
  for (const o of [pSide, nSide, gap]) {
    o.position.y = y;
    group.add(o);
  }
  // Contacts to the leads.
  for (const s of [-1, 1]) {
    const cap = new T.Mesh(
      new T.CylinderGeometry(0.26, 0.26, 0.08, 24),
      std('#c9ccd1', 0.85, 0.3)
    );
    cap.rotation.z = pi / 2;
    cap.position.set(s * 0.7, y, 0);
    group.add(cap);
  }
  // Holes on the P side and electrons on the N side drift to the junction
  // and recombine there.
  const holes: ReturnType<typeof stream>[] = [],
    electrons: ReturnType<typeof stream>[] = [];
  const lanes = [
    [-0.1, -0.1],
    [0.1, 0.06],
    [0, 0.12]
  ];
  for (const [dy, dz] of lanes) {
    holes.push(
      stream(
        group,
        [new V(-0.64, y + dy, dz), new V(-0.06, y + dy, dz)],
        0.18,
        0.045,
        '#ffb04a'
      )
    );
    electrons.push(
      stream(
        group,
        [new V(0.64, y + dy, -dz), new V(0.06, y + dy, -dz)],
        0.18,
        0.04,
        C.overlays.current
      )
    );
  }
  const width = tag(textures, 0.22);
  width.sprite.position.set(0, 1.45, 0);
  group.add(width.sprite);
  label(group, textures, 'P · anode', [-0.95, 1.05, 0.4], 0.22, '#ffb8a6');
  label(group, textures, 'N · cathode', [0.95, 1.05, 0.4], 0.22, '#b5ccff');
  return {
    group,
    hide: [],
    ghost: [k === 'diode' ? 'black' : 'amber'],
    textures,
    update(s, live) {
      const v = s?.v || 0,
        i = s?.i || 0;
      anchor(width.sprite, [0, 0.4, 1.6]);
      // The depletion layer narrows with forward bias and widens in reverse.
      const w =
        v >= 0
          ? 0.04 + 0.16 * (1 - clamp(v / 0.75))
          : 0.2 + 0.25 * clamp(-v / 8);
      gap.scale.x = w;
      pSide.scale.x = 0.62 - w / 2;
      pSide.position.x = -0.62 + pSide.scale.x / 2;
      nSide.scale.x = 0.62 - w / 2;
      nSide.position.x = 0.62 - nSide.scale.x / 2;
      const breakdown = k === 'zener' && v < -1 && i < -0.001;
      width.set(
        breakdown
          ? 'breakdown · 5.1 V held'
          : v > 0.45 && i > 1e-4
            ? 'forward · carriers cross'
            : v < -0.05
              ? 'reverse · depletion widens'
              : 'depletion layer'
      );
      if (!live.run) return;
      const speed = Math.abs(pace(i)) * 0.6;
      // Forward current moves both carriers into the junction; zener
      // breakdown pulls electrons the other way through it.
      const dir = i > 1e-6 ? 1 : breakdown ? -1 : 0;
      for (const h of holes) h.move(dir * speed, live.dt);
      for (const e of electrons) e.move(dir * speed, live.dt);
    }
  };
}
// ---------------------------------------------------------------- transistors
function transistor(k: string): Cutaway {
  const textures: T.Texture[] = [],
    group = new T.Group(),
    pnp = k === 'pnp',
    y = 1.25;
  const nColor = '#3f6fc4',
    pColor = '#c4513c',
    outer = pnp ? pColor : nColor,
    middle = pnp ? nColor : pColor;
  // Collector on the left, a thin base, the emitter on the right.
  const regions: [number, number, string, string][] = [
    [-0.52, -0.1, outer, 'C'],
    [-0.1, 0.1, middle, 'B'],
    [0.1, 0.52, outer, 'E']
  ];
  for (const [x0, x1, color] of regions) {
    const box = new T.Mesh(
      new T.BoxGeometry(x1 - x0, 0.42, 0.5),
      std(color, 0, 0.6)
    );
    box.position.set((x0 + x1) / 2, y, 0);
    group.add(box);
  }
  const frame = new T.Mesh(
    new T.BoxGeometry(1.2, 0.06, 0.6),
    std('#c9ccd1', 0.85, 0.3)
  );
  frame.position.y = y - 0.25;
  group.add(frame);
  // Gold bond wires to the three legs.
  const gold = std('#e8b54e', 0.9, 0.25);
  for (const [x0, top] of [
    [-0.52, -0.31],
    [0, 0],
    [0.52, 0.31]
  ])
    group.add(
      new T.Mesh(
        tube(
          [
            [top, y + 0.22, 0.1],
            [(top + x0) / 2, y + 0.4, 0.25],
            [x0, 0.82, 0]
          ],
          0.022
        ),
        gold
      )
    );
  const carrier = pnp ? '#ffb04a' : C.overlays.current;
  const main: ReturnType<typeof stream>[] = [];
  for (const dz of [-0.14, 0, 0.14])
    main.push(
      stream(
        group,
        [new V(0.48, y + 0.05, dz), new V(-0.48, y + 0.05, dz)],
        0.2,
        0.045,
        carrier
      )
    );
  const base = stream(
    group,
    [new V(0, 0.82, 0.05), new V(0, y - 0.05, 0.05)],
    0.22,
    0.035,
    pnp ? C.overlays.current : '#ffb04a'
  );
  const doped = {
    C: pnp ? 'p' : 'n',
    B: pnp ? 'n' : 'p',
    E: pnp ? 'p+' : 'n+'
  } as Record<string, string>;
  for (const [name, at] of [
    ['C', [-1.2, 1.45, 0]],
    ['B', [0, 1.95, 0]],
    ['E', [1.2, 1.45, 0]]
  ] as [string, number[]][])
    label(group, textures, name + ' · ' + doped[name], at, 0.2);
  const read = tag(textures, 0.2);
  read.sprite.position.set(0, 2.35, 0);
  group.add(read.sprite);
  const fmt = (a: number) =>
    Math.abs(a) >= 1e-3
      ? (Math.abs(a) * 1e3).toFixed(1) + ' mA'
      : (Math.abs(a) * 1e6).toFixed(0) + ' µA';
  return {
    group,
    hide: [],
    ghost: ['black'],
    textures,
    update(s, live) {
      const ic = s?.i || 0,
        ib = s?.base || 0;
      anchor(read.sprite, [0, 0.4, 1.9]);
      read.set(
        Math.abs(ic) < 1e-6
          ? 'off · no base current'
          : 'IC ' + fmt(ic) + ' · IB ' + fmt(ib)
      );
      if (!live.run) return;
      // Electrons (holes in a PNP) cross from emitter to collector; a small
      // base current feeds the thin base.
      const speed = Math.abs(pace(ic)) * 0.7;
      for (const s0 of main) s0.move(speed, live.dt);
      base.move(Math.abs(pace(ib)) * 0.7, live.dt);
    }
  };
}
