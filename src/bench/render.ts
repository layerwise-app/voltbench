import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import * as T from 'three/webgpu';
import {
  uniform,
  storage,
  Fn,
  instanceIndex,
  positionLocal,
  uint,
  mix
} from 'three/tsl';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import {
  catalog,
  model,
  config as C,
  pins,
  layout,
  footprint,
  fixed,
  resolve,
  shown,
  type Item,
  type Circuit
} from './config';
import { clamp, type Frame } from './engine';
import { spinRatio, spinStep } from './spin';
import { silkscreen, keyCap, drawReadout, dmmModes } from './panels';
import { inPart, route, ribbonPitch } from './route';
import { cutaway, cutaways, framing } from './xray';
import { extent, pinAt, sheet, stretch, without, type P } from './schematic';
import { animate, drawHeld } from './sketch';
import { follow, type Lift } from './wiring';
// Approximate Planckian locus in sRGB, from red heat to a warm filament.
const bb = [
  '#550700',
  '#ff3800',
  '#ff5b00',
  '#ff7e15',
  '#ff952b',
  '#ffad61',
  '#ffc085'
].map((c) => new T.Color(c));
function blackbody(t: number) {
  let i = clamp((t - 700) / 400, 0, 5.999);
  return bb[Math.floor(i)].clone().lerp(bb[Math.ceil(i)], i % 1);
}
const V = T.Vector3,
  up = new V(0, 1, 0),
  pi = Math.PI;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<T.Group>>();
// Models that have arrived. A rebuild attaches these at once: waiting on the
// promise, even a settled one, would draw a frame without them.
const models = new Map<string, T.Group>();
const silk = new Map<string, T.CanvasTexture | null>();
const levers = new Map<string, number>();
function texture(el: HTMLCanvasElement) {
  const t = new T.CanvasTexture(el);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const paint: Record<string, string> = {
  black: '#15161a',
  graphite: '#292d34',
  silver: '#b5b9be',
  chrome: '#e6ecf0',
  copper: '#ef873c',
  gold: '#ebb55a',
  brass: '#b18541',
  sleeve: '#20232a',
  cream: '#dcd6be',
  ivory: '#fffbea',
  green: '#6eed72',
  slider: '#f04519',
  fan: '#ff8825',
  red: '#f42b21',
  blue: '#174aa6',
  board: '#147555',
  teal: '#298583',
  tan: '#ebc48b',
  dial: '#484848',
  yellow: '#fbb511',
  amber: '#ef973b',
  support: '#5e5346',
  filament: '#47382b',
  term: '#2a74c9',
  window: '#0c0e0f',
  face: '#141516',
  segdp: '#3b2a28',
  lever: '#e2e6ea',
  capbtn: '#e3342a'
};
const panelColor: Record<string, string> = {
  supply: '#d9dcd5',
  wave: '#d5dce2'
};
// Rotary positions from −135° to +135°, measured clockwise from up.
function knobAngle(p: Item, id: string) {
  const turn = (x: number) => -2.36 + 4.71 * clamp(x);
  if (id === 'dial')
    return (
      ((dmmModes.find((m) => m[0] === (p.mode || 'V')) || dmmModes[1])[1] *
        pi) /
      180
    );
  if (id === 'f')
    return turn(
      Math.log(p.v / 0.5) / Math.log((p.k === 'clock' ? 1000 : 60) / 0.5)
    );
  if (id === 'v') return turn(p.v / 15);
  if (id === 'i') return turn((p.limit ?? 2) / 2);
  if (id === 'a') return turn(((p.peak ?? 5) - 0.5) / 4.5);
  return 0;
}
function readout(p: Item, id: string, f?: Frame): [string, string, string] {
  const s = f?.readings[p.id];
  if (p.k === 'dmm') {
    const mode = p.mode || 'V',
      r = s?.read || 0;
    if (mode === 'OFF') return ['', '', ''];
    const note = s?.failed ? 'FUSE' : s?.warning ? '!' : 'DC';
    if (mode === 'Ω') {
      if (r > 2e6) return ['0L', 'MΩ', note];
      return r >= 1e3
        ? [(r / 1e3).toFixed(r >= 1e5 ? 1 : 2), 'kΩ', note]
        : [r.toFixed(1), 'Ω', note];
    }
    const q = resolve(r, mode);
    if (mode === 'A')
      return Math.abs(q) < 0.1
        ? [fixed(q * 1000, 1), 'mA', note]
        : [fixed(q, 3), 'A', note];
    return Math.abs(q) < 1
      ? [fixed(q * 1000, 1), 'mV', note]
      : [fixed(q, 2), 'V', note];
  }
  if (id === 'f')
    return [p.v < 10 ? p.v.toFixed(1) : String(Math.round(p.v)), 'Hz', ''];
  // The supply shows what it delivers, rounded like a real panel meter.
  if (id === 'v') return [fixed(shown(p.k, s).v, 2), 'V', ''];
  if (id === 'i') return [fixed(Math.abs(shown(p.k, s).i), 3), 'A', ''];
  return ['', '', ''];
}
const led: Record<string, string> = {
  red: '#ff2010',
  blue: '#288aff',
  green: '#22ef57',
  yellow: '#ffcf1e',
  white: '#fffbe8'
};
// Standard ribbon conductor colors, brown first.
const rainbow = [
  '#7a4524',
  '#d9271d',
  '#f27b17',
  '#f6c516',
  '#2e9e4a',
  '#2a63cf',
  '#7d45bd',
  '#8a8d91',
  '#f1f1ec',
  '#1b1c1f'
];
const bands = [
  '#171711',
  '#682f13',
  '#d22212',
  '#ff7117',
  '#ffcd24',
  '#238843',
  '#183fbf',
  '#8824b5',
  '#7e8188',
  '#ffffff'
];
function canvas(
  w: number,
  h: number,
  draw: (c: CanvasRenderingContext2D) => void
) {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  draw(el.getContext('2d')!);
  const t = new T.CanvasTexture(el);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
function soft() {
  return canvas(256, 256, (c) => {
    let g = c.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (let [r, a] of [
      [0, 1],
      [0.14, 0.85],
      [0.34, 0.45],
      [0.65, 0.13],
      [1, 0]
    ])
      g.addColorStop(r, 'rgba(255,255,255,' + a + ')');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
  });
}
// Motion blur for the motor's five-blade fan, seen from above: a faint disc
// with a soft trail behind each blade's trailing edge (for a positive spin).
// Blades sit at angles i·72° with straight edges 0.31 either side of their
// axis; the disc spans the fan's 1.74 radius.
function fanBlur() {
  return canvas(256, 256, (c) => {
    const img = c.createImageData(256, 256),
      tau = 2 * pi,
      trail = 0.62;
    for (let py = 0; py < 256; py++)
      for (let px = 0; px < 256; px++) {
        const x = ((px + 0.5 - 128) / 128) * 1.74,
          y = ((128 - py - 0.5) / 128) * 1.74,
          r = Math.hypot(x, y),
          phi = Math.atan2(y, x),
          edge = Math.asin(Math.min(1, 0.31 / Math.max(r, 1e-3))),
          ring = clamp((r - 0.3) / 0.15) * clamp((1.72 - r) / 0.12);
        let a = 0.1;
        for (let i = 0; i < 5; i++) {
          const d = ((((i * tau) / 5 - edge - phi) % tau) + tau) % tau;
          if (d < trail) a += 0.5 * (1 - d / trail) ** 2;
        }
        const k = (py * 256 + px) * 4;
        img.data.set(
          [255, 255, 255, Math.round(255 * ring * Math.min(1, a))],
          k
        );
      }
    c.putImageData(img, 0, 0);
  });
}
function environment() {
  const t = canvas(1024, 512, (c) => {
    c.fillStyle = '#222523';
    c.fillRect(0, 0, 1024, 512);
    c.fillStyle = '#696c6a';
    c.fillRect(0, 0, 1024, 258);
    c.fillStyle = 'white';
    for (let x of [64, 117, 280, 536, 780, 920])
      c.fillRect(x, 65, x === 536 ? 180 : 36, 165);
    c.fillStyle = '#17191a';
    c.fillRect(0, 246, 1024, 35);
    c.fillStyle = '#e2dfd5';
    c.fillRect(30, 305, 964, 36);
  });
  t.mapping = T.EquirectangularReflectionMapping;
  return t;
}
const pos = (p: Item, a: number[]) =>
  new V(...a).applyAxisAngle(up, (p.r * pi) / 180).add(new V(p.x, 0, p.z));
function paths(c: Circuit, flat: boolean) {
  const terminals: Record<string, T.Vector3> = {};
  if (flat) {
    // The schematic sheet draws its own wires in SVG.
    const d = sheet(c);
    for (const p of c.parts)
      catalog[p.k].pins.forEach((_, j) => {
        const [x, z] = pinAt(p.k, d.places.get(p.id)!, j);
        terminals[p.id + '.' + j] = new V(x, 0, z);
      });
    return {
      terminals,
      probes: new Map<string, never>(),
      routes: [] as ReturnType<typeof route>,
      curves: [] as T.CatmullRomCurve3[]
    };
  }
  c.parts.forEach((p) =>
    pins(p.k).forEach((a, j) => {
      terminals[p.id + '.' + j] = pos(p, a);
    })
  );
  const probes = new Map<
    string,
    {
      tip: T.Vector3;
      end: T.Vector3;
      dir: T.Vector3;
      path: T.CatmullRomCurve3;
      j: number;
    }
  >();
  const routes = route(c);
  for (let p of c.parts)
    if (['amp', 'volt', 'dmm'].includes(p.k))
      for (let j = 0; j < 2; j++) {
        const id = p.id + '.' + j,
          sign = j ? 1 : -1;
        const k = c.wires.findIndex((w) => w.a === id || w.b === id),
          connected = c.wires[k],
          pen = routes[k]?.pen;
        const tip = connected
          ? terminals[connected.a === id ? connected.b : connected.a]
              .clone()
              .add(new V(0, 0.16, 0))
          : pos(p, [sign * 2.35, 0.23, 0.46]);
        // A clipped pen points out of its part; its cable follows the route.
        const dir = pen
          ? new V(pen.dir[0] * 0.94, 0.48, pen.dir[1] * 0.94).normalize()
          : new V(0, 0, 1).applyAxisAngle(up, (p.r * pi) / 180);
        const end = tip.clone().addScaledVector(dir, 1.85),
          start = pos(p, [sign * 0.65, 0.54, 2]),
          plan = routes[k];
        const path = new T.CatmullRomCurve3(
          pen && plan
            ? [
                start,
                pos(p, [sign * 0.75, 0.38, 2.83]),
                new V(plan.a[0], 0.2, plan.a[1]),
                ...plan.via.map(([x, z]) => new V(x, 0.16, z)),
                new V(plan.b[0], 0.2, plan.b[1]),
                end.clone().addScaledVector(dir, 0.56),
                end
              ]
            : [
                start,
                pos(p, [sign * 0.75, 0.38, 2.83]),
                pos(p, [sign * 1.32, 0.2, 3.26]),
                new V(
                  (start.x + end.x) * 0.5,
                  0.22,
                  Math.max(end.z, start.z) + 1.64
                ),
                end.clone().addScaledVector(dir, 0.56),
                end
              ],
          false,
          'centripetal'
        );
        probes.set(id, { dir, tip, end, path, j });
        terminals[id] = connected ? end : tip;
      }
  return {
    terminals,
    probes,
    routes,
    curves: c.wires.map(({ a, b }, i) => {
      const probe = probes.get(a) || probes.get(b);
      if (probe)
        return probes.has(a)
          ? probe.path
          : new T.CatmullRomCurve3(probe.path.points.slice().reverse());
      let l = terminals[a].clone(),
        r = terminals[b].clone();
      l.y += 0.18;
      r.y += 0.18;
      const plan = routes[i];
      if (plan?.size) {
        // One conductor of a flat ribbon, offset from the shared centerline.
        const spine = new T.CatmullRomCurve3(
            [plan.a, ...plan.via, plan.b].map(([x, z]) => new V(x, 0.1, z)),
            false,
            'centripetal'
          ),
          o = (plan.slot! - (plan.size - 1) / 2) * ribbonPitch,
          n = Math.max(8, Math.round(spine.getLength() / 0.3));
        const body = spine.getSpacedPoints(n).map((v, k) => {
          const t = spine.getTangentAt(Math.min(0.999, Math.max(0.001, k / n)));
          return v
            .clone()
            .add(new V(-t.z, 0, t.x).normalize().multiplyScalar(o));
        });
        const lift = (v: T.Vector3, toward: T.Vector3, y: number) =>
          v.clone().lerp(toward, 0.45).setY(y);
        return new T.CatmullRomCurve3(
          [l, lift(l, body[0], 0.32), ...body, lift(r, body[n], 0.32), r],
          false,
          'centripetal',
          0.4
        );
      }
      // Leads leave each terminal outward before dropping to the mat.
      if (plan && !plan.direct && (plan.a[0] || plan.a[1] || plan.via.length)) {
        const out = (v: T.Vector3, [x, z]: number[]) =>
          new V(
            v.x + (x - v.x) * 0.5,
            Math.max(0.3, v.y * 0.75),
            v.z + (z - v.z) * 0.5
          );
        return new T.CatmullRomCurve3(
          [
            l,
            out(l, plan.a),
            new V(plan.a[0], 0.16, plan.a[1]),
            ...plan.via.map(([x, z]) => new V(x, 0.14, z)),
            new V(plan.b[0], 0.16, plan.b[1]),
            out(r, plan.b),
            r
          ],
          false,
          'centripetal'
        );
      }
      let dist = l.distanceTo(r);
      let q = (t: number, x = 0, z = 0, y = 0.14) => {
        let v = l.clone().lerp(r, t);
        v.x += x;
        v.z += z;
        v.y = y;
        return v;
      };
      const starter =
        c.parts.some(
          (p) => p.id === 'B1' && p.k === 'pack' && Math.abs(p.z + 0.78) < 0.05
        ) && dist < 15;
      let mid =
        starter && a === 'B1.0' && b === 'S1.0'
          ? [
              q(0.016, 0.12, 0.75, 0.72),
              q(0.105, 0.04, 1.54, 0.33),
              q(0.33, -0.08, 1.95),
              q(0.518, -0.1, 1.57, 0.22),
              q(0.73, -0.27, 0.6, 0.52)
            ]
          : starter && a === 'S1.1' && b === 'L1.0'
            ? [
                q(0.07, 0.89, 0.32, 0.5),
                q(0.45, 1.23, 0.63),
                q(0.71, 0.82, 0.28),
                q(0.91, 0.13, 0.68, 0.62),
                q(0.955, 0.01, 0.54, 0.84)
              ]
            : starter && a === 'L1.1' && b === 'B1.1'
              ? [
                  q(0.013, 1.03, -0.47, 0.49),
                  q(0.04, 1.86, -2.28),
                  q(0.13, 2.34, -4.39),
                  q(0.37, 1, -4.66),
                  q(0.73, 0.03, -2.81),
                  q(0.89, -0.52, -1.76, 0.25),
                  q(0.96, -0.46, -1.2, 0.52),
                  q(0.997, -0.21, -0.58, 0.78)
                ]
              : [
                  q(0.22, 0, 0.14, 0.23),
                  q(0.55, 0, Math.min(dist * 0.1, 0.5)),
                  q(0.8, 0, 0.14, 0.25)
                ];
      return new T.CatmullRomCurve3([l, ...mid, r]);
    })
  };
}
async function floorTexture(renderer: T.WebGPURenderer) {
  const loader = new KTX2Loader().detectSupport(renderer);
  const t: T.Texture = await loader.loadAsync('/mat.ktx2');
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.repeat.set(30, 30);
  t.anisotropy = 4;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.mipmaps = [];
  loader.dispose();
  return t;
}
export type Options = {
  c: Circuit;
  f?: Frame;
  flat: boolean;
  over: string[];
  xray: string;
  selected: string;
  run: boolean;
  arrows: boolean;
  solo?: boolean;
  lift?: Lift;
};
export async function start(
  el: HTMLCanvasElement,
  get: () => Options,
  ready: (msg: string) => void
) {
  const query = new URLSearchParams(location.search),
    thumb = query.has('thumbnail');
  const renderer = new T.WebGPURenderer({
    canvas: el,
    alpha: true,
    antialias: true,
    forceWebGL: query.has('webgl')
  });
  await renderer.init();
  await Promise.all(
    [
      '800 40px "DM Sans Variable"',
      '40px DSEG',
      '600 40px "IBM Plex Mono"'
    ].map((f) => document.fonts.load(f))
  ).catch(() => {});
  el.dataset.backend =
    'isWebGPUBackend' in renderer.backend ? 'WebGPUBackend' : 'WebGLBackend';
  let scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 500),
    light = new T.DirectionalLight(0xfff1da, 2.17);
  light.position.set(-5, 10, 4);
  scene.add(light, new T.HemisphereLight(0xfff9ee, 0x99acb0, 0.79));
  const sky = environment(),
    blur = soft(),
    grid = await floorTexture(renderer);
  scene.environment = sky;
  scene.environmentIntensity = 1.06;
  const floor = new T.Mesh(
    new T.PlaneGeometry(240, 240),
    new T.MeshStandardNodeMaterial({ map: grid, roughness: 0.92 })
  );
  floor.rotation.x = -pi / 2;
  floor.position.y = -0.025;
  scene.add(floor);
  let group = new T.Group();
  scene.add(group);
  if (!thumb) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    Object.assign(light.shadow.camera, {
      left: -15,
      right: 15,
      top: 15,
      bottom: -15,
      near: 0.1,
      far: 45
    });
    light.shadow.normalBias = 0.025;
    light.shadow.bias = -0.0001;
    light.shadow.radius = 6;
    floor.receiveShadow = true;
  }
  let c: Circuit,
    flat = false,
    disposed = false,
    w = 0,
    h = 0,
    zoom = 1,
    az = 0,
    tilt = 0.89,
    x = 0,
    z = 0,
    scale = 1,
    raf = 0,
    last = 0,
    view = 0.89,
    generation = 0;
  let tick: ((o: Options, dt: number) => void)[] = [];
  const ray = new T.Raycaster();
  const project = (a: T.Vector3) => {
    let p = a.clone().project(camera);
    return [((1 + p.x) * w) / 2, ((1 - p.y) * h) / 2];
  };
  function place(id: string, v: T.Vector3) {
    const node = document.getElementById(id);
    if (node) {
      let [x, y] = project(v);
      node.style.transform =
        'translate(' +
        x.toFixed(2) +
        'px,' +
        y.toFixed(2) +
        'px) translate(-50%,-50%)';
    }
  }
  let cleanup = () => {};
  const owned: T.Texture[] = [];
  function clear() {
    cleanup();
    cleanup = () => {};
    for (const t of owned.splice(0)) t.dispose();
    group.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.Sprite) {
        if (!o.userData.shared && o instanceof T.Mesh) o.geometry.dispose();
        o.material.dispose();
      }
    });
    group.clear();
    tick = [];
    glows = [];
  }
  function shadow(
    x: number,
    z: number,
    a: number,
    b: number,
    r: number,
    opacity: number
  ) {
    let mesh = new T.Mesh(
      new T.PlaneGeometry(a, b),
      new T.MeshBasicMaterial({
        color: 0x000905,
        map: blur,
        transparent: true,
        opacity,
        depthWrite: false
      })
    );
    mesh.rotation.order = 'YXZ';
    mesh.rotation.set(-pi / 2, r, 0);
    mesh.position.set(x, 0.005, z);
    group.add(mesh);
  }
  // Camera-facing glows. `at` is the glow's center in its parent; `ground` is
  // the height of the surface under it (the mat or a panel deck) and `self`
  // the radius of the part that emits it.
  type Glow = T.Sprite & { at: T.Vector3; ground: number; self: number };
  let glows: Glow[] = [];
  function glow(
    parent: T.Object3D,
    y: number,
    size: number,
    color: string,
    ground = 0,
    self = 0
  ) {
    let sp = new T.Sprite(
      new T.SpriteMaterial({
        map: blur,
        transparent: true,
        color,
        blending: T.AdditiveBlending,
        depthWrite: false
      })
    );
    sp.position.set(0, y, 0);
    sp.scale.setScalar(size);
    parent.add(sp);
    const g = Object.assign(sp, { at: new V(0, y, 0), ground, self });
    glows.push(g);
    return g;
  }
  // A camera-facing glow is a vertical-ish card through its source, so once
  // the camera tilts its lower half sinks into the surface below and the
  // emitter's own body, which cut it with a hard line. Sliding it toward the
  // camera along the view direction changes only its depth under the
  // orthographic camera: just far enough to clear its own part and stay above
  // the surface under it, so only parts truly in front still hide it.
  const toCam = new V(),
    center = new V();
  function lift() {
    camera.getWorldDirection(toCam).negate();
    const s = Math.max(toCam.y, 0.15),
      c = Math.sqrt(Math.max(0, 1 - toCam.y * toCam.y));
    for (const g of glows) {
      const parent = g.parent;
      if (!parent || !g.visible) continue;
      parent.updateWorldMatrix(true, false);
      // Its texture fades out just inside the card's edge.
      const r = g.scale.x * 0.48,
        d = Math.max(g.self, (r * c - (g.at.y - g.ground)) / s + 0.02);
      parent.localToWorld(center.copy(g.at)).addScaledVector(toCam, d);
      g.position.copy(parent.worldToLocal(center));
    }
  }
  // Light the lamp throws on the mat, lying flat on it.
  function pool(parent: T.Object3D, size: number, color: string) {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(size, size),
      new T.MeshBasicMaterial({
        map: blur,
        transparent: true,
        color,
        blending: T.AdditiveBlending,
        depthWrite: false
      })
    );
    mesh.rotation.x = -pi / 2;
    mesh.position.y = 0.012;
    mesh.renderOrder = 1;
    parent.add(mesh);
    return mesh;
  }
  // Indicator brightness from 0 to 1.
  function ledLevel(p: Item, id: string, f?: Frame) {
    const s = f?.readings[p.id];
    if (id === 'pwr') return 0.8;
    if (thumb) return id === 'o0' || id === 'cv' ? 1 : 0;
    if (id === 'cv') return s && !s.cc ? 1 : 0;
    if (id === 'cc') return s?.cc ? 1 : 0;
    if (p.k === 'clock' && p.v > 24) return 0.55;
    const j = +id.slice(1);
    if (!s?.out.length)
      return ['input', 'button'].includes(p.k) && p.on ? 1 : 0;
    return s.out[j] ? 1 : 0;
  }
  // Leads as drawn: evenly spaced points from wire end a to b, how to redraw
  // one along other points, and the meter pen it ends in.
  type Pen = {
    tip: T.Vector3;
    dir: T.Vector3;
    pose: (tip: T.Vector3, dir: T.Vector3) => void;
  };
  type Lead = {
    home: T.Vector3[];
    now: T.Vector3[];
    // `seen` are the same points on screen, before any were raised.
    shape: (
      points: T.Vector3[],
      loose: 'a' | 'b' | '',
      seen?: T.Vector3[]
    ) => void;
    pen?: Pen & { at: T.Vector3; aim: T.Vector3 };
  };
  let leads: Lead[] = [];
  // The wire end in hand: the pointer on the canvas, how far the end still
  // is from it and how far it has been raised off the mat.
  let held:
    (Lift & { u: number; v: number; off?: T.Vector3; up: number }) | undefined;
  // A lead let go of, easing from where it was to where it is drawn now.
  let resting:
    (Lift & { from: T.Vector3[]; pen?: T.Vector3[]; t: number }) | undefined;
  function ground(u: number, v: number, y: number) {
    ray.setFromCamera(new T.Vector2((u / w) * 2 - 1, 1 - (v / h) * 2), camera);
    return ray.ray.intersectPlane(new T.Plane(up, -y), new V())!;
  }
  // How far each point has to come toward the camera to pass in front of the
  // parts instead of through them, eased along the wire.
  function clearance(points: T.Vector3[]) {
    const near = points.map((p) => {
      let d = 0;
      for (let s = 0; s < 40; s++) {
        const q = s * 0.3,
          y = p.y + toCam.y * q;
        if (y > 5) break;
        if (
          c.parts.some((o) =>
            inPart(o, p.x + toCam.x * q, y, p.z + toCam.z * q)
          )
        )
          d = q + 0.45;
      }
      return d;
    });
    for (let k = 1; k < near.length; k++)
      near[k] = Math.max(near[k], near[k - 1] - 0.45);
    for (let k = near.length - 2; k >= 0; k--)
      near[k] = Math.max(near[k], near[k + 1] - 0.45);
    for (let pass = 0; pass < 4; pass++)
      for (let k = 1; k < near.length - 1; k++)
        near[k] = (near[k - 1] + near[k] * 2 + near[k + 1]) / 4;
    return near;
  }
  function carry(dt: number) {
    if (flat) {
      resting = undefined;
      return;
    }
    if (held) {
      const lead = leads[held.i];
      if (!lead) return;
      const { home, pen } = lead,
        start = pen ? pen.tip : home[held.end === 'a' ? 0 : home.length - 1],
        spot = ground(held.u, held.v, start.y);
      // The end starts from its terminal and is under the pointer at once.
      held.off ??= start.clone().sub(spot);
      held.off.multiplyScalar(reduced ? 0 : Math.exp(-30 * dt));
      held.up = reduced
        ? 1
        : held.up + (1 - held.up) * (1 - Math.exp(-14 * dt));
      // Raised toward the camera, which is the same place on screen but in
      // front of the parts it passes.
      camera.getWorldDirection(toCam).negate();
      const by = spot.add(held.off).sub(start),
        raise = toCam
          .clone()
          .multiplyScalar(held.up * Math.min(14, 3.4 / toCam.y));
      const still = new V(),
        end = held.end,
        up = held.up,
        n = home.length - 1,
        toV = (p: { x: number; y: number; z: number }) => new V(p.x, p.y, p.z),
        seen = follow(home, end, by, still).map(toV),
        front = clearance(seen);
      lead.shape(
        follow(home, end, by, raise).map((p, k) => {
          // Not at the terminal that still holds the other end.
          const s = end === 'b' ? k / n : 1 - k / n,
            more =
              front[k] * Math.min(1, s * 10) * up - toV(p).distanceTo(seen[k]);
          return toV(p).addScaledVector(toCam, Math.max(0, more));
        }),
        end,
        seen
      );
      pen?.pose(start.clone().add(by).add(raise), pen.dir);
    } else if (resting) {
      const lead = leads[resting.i];
      if (!lead) {
        resting = undefined;
        return;
      }
      resting.t = reduced ? 1 : Math.min(1, resting.t + dt / 0.16);
      const k = 1 - (1 - resting.t) ** 3,
        { from, pen, end } = resting,
        done = resting.t === 1;
      const seen = lead.home.map((p, j) => from[j].clone().lerp(p, k));
      camera.getWorldDirection(toCam).negate();
      const front = clearance(seen),
        fade = Math.min(1, (1 - k) * 4);
      lead.shape(
        seen.map((p, j) => p.clone().addScaledVector(toCam, front[j] * fade)),
        done ? '' : end,
        seen
      );
      if (lead.pen && pen)
        lead.pen.pose(
          pen[0].clone().lerp(lead.pen.tip, k),
          pen[1].clone().lerp(lead.pen.dir, k).normalize()
        );
      if (done) resting = undefined;
    }
  }
  // Redraws a tube in place: same vertices, new positions.
  function reshape(mesh: T.Mesh, tube: T.TubeGeometry) {
    for (const name of ['position', 'normal']) {
      const to = mesh.geometry.getAttribute(name) as T.BufferAttribute;
      to.array.set(tube.getAttribute(name).array);
      to.needsUpdate = true;
    }
    mesh.geometry.boundingSphere = null;
    tube.dispose();
  }
  let samples: T.Vector3[][] = [],
    reach = [0, 0];
  function rebuild(o: Options) {
    clear();
    generation++;
    let token = generation;
    c = o.c;
    // Switching views opens the new one fitted to the visible area.
    if (flat !== o.flat) {
      x = z = 0;
      zoom = 1;
      resting = undefined;
    }
    flat = o.flat;
    leads = [];
    floor.visible = !thumb;
    const { terminals, curves, probes, routes } = paths(c, flat);
    samples = curves.map((v) => v.getSpacedPoints(60));
    // Leads that loop beyond the parts still belong in the frame.
    reach = flat
      ? [0, 0]
      : samples
          .flat()
          .reduce(
            (r, v) => [
              Math.max(r[0], Math.abs(v.x)),
              Math.max(r[1], Math.abs(v.z))
            ],
            [0, 0]
          );
    const drawing = flat ? sheet(c) : undefined;
    if (drawing) {
      // Keep the SVG sheet registered with the camera and animate it.
      tick.push((o, dt) => {
        const g = document.getElementById('sheet') as SVGGElement | null;
        if (!g) return;
        const [ox, oy] = project(new V()),
          [ax, ay] = project(new V(1, 0, 0)),
          [bx, by] = project(new V(0, 0, 1));
        g.setAttribute(
          'transform',
          `matrix(${ax - ox} ${ay - oy} ${bx - ox} ${by - oy} ${ox} ${oy})`
        );
        const shade = (key: string) => (o.f ? tint(o.f, key, o.over, '') : '');
        animate(g, o.lift ? without(drawing, o.lift.i) : drawing, o, dt, shade);
        // The lifted wire keeps its path up to the last corner.
        const wire = o.lift && c.wires[o.lift.i];
        if (o.lift && wire && held) {
          const path = drawing.wirePaths[o.lift.i].slice(),
            to = ground(held.u, held.v, 0);
          if (o.lift.end === 'a') path.reverse();
          drawHeld(
            g,
            stretch(path, [to.x, to.z] as P),
            shade(o.lift.end === 'a' ? wire.b : wire.a)
          );
        } else drawHeld(g);
      });
      drawing.wirePaths.forEach((path, i) => {
        if (!path) return;
        // Wire buttons sit halfway along each drawn path.
        let total = 0;
        for (let k = 1; k < path.length; k++)
          total +=
            Math.abs(path[k][0] - path[k - 1][0]) +
            Math.abs(path[k][1] - path[k - 1][1]);
        let left = total / 2,
          mid = new V(path[0][0], 0, path[0][1]);
        for (let k = 1; k < path.length; k++) {
          const l =
            Math.abs(path[k][0] - path[k - 1][0]) +
            Math.abs(path[k][1] - path[k - 1][1]);
          if (left <= l) {
            const t = l ? left / l : 0;
            mid = new V(
              path[k - 1][0] + (path[k][0] - path[k - 1][0]) * t,
              0,
              path[k - 1][1] + (path[k][1] - path[k - 1][1]) * t
            );
            break;
          }
          left -= l;
        }
        tick.push(() => place('wire' + i, mid));
      });
    }
    let sphere = new T.SphereGeometry(0.076, 10, 8);
    const atlas: number[] = [],
      phases: number[] = [];
    const gpu = el.dataset.backend === 'WebGPUBackend' && !thumb;
    // Markers parked far below the mat while their path is hidden.
    let park = -1,
      table: T.StorageBufferAttribute | undefined;
    const dots = (
      path: T.CatmullRomCurve3,
      current: (f: Frame) => number,
      hide?: (o: Options) => boolean
    ) => {
      let length = path.getLength(),
        n = Math.max(2, Math.round(length / 0.61)),
        offset = 0;
      let balls: T.InstancedMesh = new T.InstancedMesh(
        sphere,
        new T.MeshBasicMaterial({
          color: C.overlays.current,
          depthTest: false
        }),
        n
      );
      balls.frustumCulled = false;
      balls.renderOrder = 6;
      group.add(balls);
      const line = path.getSpacedPoints(200),
        dummy = new T.Object3D();
      const base = phases.length;
      const start = atlas.length / 4;
      if (gpu) {
        for (let j = 0; j < n; j++) phases.push(j / n, start);
        for (let v of line) atlas.push(v.x, v.y, v.z, 1);
        if (hide && park < 0) {
          park = atlas.length / 4;
          for (let k = 0; k <= 200; k++) atlas.push(0, -1e4, 0, 1);
        }
      }
      tick.push((o, dt) => {
        const { f, over, run, arrows } = o,
          i = f ? current(f) : 0,
          gone = !!hide?.(o);
        if (gpu)
          for (let j = 0; j < n; j++)
            phases[base + j * 2 + 1] = gone ? park : start;
        balls.visible = over.includes('Current') && !thumb && !gone;
        if (!balls.visible) return;
        if (run && !reduced && length > 0.01 && Math.abs(i) > 1e-7)
          offset =
            (offset +
              ((arrows ? 1 : -1) *
                dt *
                Math.sign(i) *
                Math.log10(1 + Math.abs(i) * 10000) *
                0.78) /
                length +
              1) %
            1;
        if (gpu && !arrows) {
          balls.visible = false;
          for (let j = 0; j < n; j++) phases[base + j * 2] = j / n + offset;
          return;
        }
        if (arrows !== !!balls.userData.arrows) {
          balls.userData.arrows = arrows;
          balls.geometry = arrows
            ? new T.ConeGeometry(0.108, 0.27, 10)
            : sphere;
        }
        for (let j = 0; j < n; j++) {
          let u = ((j / n + offset) % 1) * 200,
            a = Math.floor(u);
          dummy.position.lerpVectors(line[a], line[a + 1], u - a);
          if (arrows)
            dummy.quaternion.setFromUnitVectors(
              up,
              line[a + 1]
                .clone()
                .sub(line[a])
                .normalize()
                .multiplyScalar(i < 0 ? -1 : 1)
            );
          dummy.updateMatrix();
          balls.setMatrixAt(j, dummy.matrix);
        }
        balls.instanceMatrix.needsUpdate = true;
      });
      // Moves the markers onto another path.
      return (path: T.CatmullRomCurve3) => {
        length = path.getLength();
        path.getSpacedPoints(200).forEach((v, k) => {
          line[k].copy(v);
          table?.array.set([v.x, v.y, v.z], (start + k) * 4);
        });
        if (table) table.needsUpdate = true;
      };
    };
    const tint = (f: Frame, key: string, over: string[], base: string) => {
      if (over.includes('Logic'))
        return (
          (
            {
              ...C.overlays.logic
            } as Record<string, string>
          )[f.states[key]] || base
        );
      if (!over.includes('Voltage')) return base;
      let all = Object.values(f.volts),
        min = Math.min(...all);
      return new T.Color(C.overlays.low)
        .lerp(
          new T.Color(C.overlays.high),
          (f.volts[key] - min) / (Math.max(...all) - min || 1)
        )
        .getStyle();
    };
    curves.forEach((path, i) => {
      let wire = c.wires[i],
        probe = probes.get(wire.a) || probes.get(wire.b),
        ribbon = routes[i]?.size !== undefined,
        base = ribbon
          ? rainbow[routes[i].slot! % rainbow.length]
          : C.leads[probe?.j ?? wire.c],
        col = uniform(new T.Color(base)),
        mat = new T.MeshStandardNodeMaterial({ roughness: 0.41 });
      mat.colorNode = col;
      const radius = probe ? 0.065 : ribbon ? ribbonPitch * 0.5 : 0.119,
        tube = (path: T.CatmullRomCurve3) =>
          new T.TubeGeometry(path, 80, radius, 12, false),
        // Contact shadow under the stretch that lies on the mat.
        under = (path: T.CatmullRomCurve3, loose: 'a' | 'b' | '' = '') => {
          const pts = path
            .getSpacedPoints(64)
            .map((a) => new V(a.x + 0.055, 0.025, a.z - 0.045));
          const on =
            loose === 'b'
              ? pts.slice(0, 44)
              : loose === 'a'
                ? pts.slice(21)
                : pts;
          return new T.TubeGeometry(
            new T.CatmullRomCurve3(on),
            64,
            0.157,
            6,
            false
          );
        };
      let mesh = new T.Mesh(tube(path), mat),
        shade: T.Mesh | undefined,
        cap: T.Mesh | undefined,
        mid = path.getPointAt(0.5);
      group.add(mesh);
      mesh.castShadow = true;
      if (!flat && !probe && !ribbon) {
        const m = new T.Mesh(
          under(path),
          new T.MeshBasicMaterial({
            color: 0x001611,
            opacity: 0.48,
            transparent: true
          })
        );
        m.scale.y = 0.1;
        group.add(m);
        shade = m;
      }
      const run = dots(path, (f) => f.amps[i]),
        home = path.getSpacedPoints(80),
        lead: Lead = {
          home,
          now: home,
          shape(points, loose, seen = points) {
            lead.now = seen;
            const bent = new T.CatmullRomCurve3(points, false, 'centripetal');
            reshape(mesh, tube(bent));
            if (shade) reshape(shade, under(bent, loose));
            run(new T.CatmullRomCurve3(seen, false, 'centripetal'));
            mid = bent.getPointAt(0.5);
            samples[i] = bent.getSpacedPoints(60);
            // The cut end of a loose wire is closed.
            if (loose && !probe && !cap) {
              cap = new T.Mesh(new T.SphereGeometry(radius, 16, 12), mat);
              cap.castShadow = true;
              group.add(cap);
            }
            if (cap) {
              cap.visible = !!loose;
              cap.position.copy(points[loose === 'a' ? 0 : points.length - 1]);
            }
          }
        };
      leads[i] = lead;
      tick.push(({ f, over }) => {
        // A lifted end has let go of its net; the lead is at the other's.
        const key = held?.i === i && held.end === 'a' ? wire.b : wire.a;
        if (f) col.value.set(tint(f, key, over, base));
        place('wire' + i, mid);
      });
    });
    let pending = c.parts.length;
    if (!pending) ready('');
    c.parts.forEach((p) => {
      const m = model(p.k),
        s = catalog[p.k],
        rot = (p.r * pi) / 180;
      let obj = new T.Group();
      obj.position.set(p.x, 0, p.z);
      obj.rotation.y = rot;
      group.add(obj);
      const lay = layout(p.k),
        [fx, fz] = footprint(p.k);
      const a = terminals[p.id + '.0'],
        b = terminals[p.id + '.1'];
      if (b && m !== 'board' && !o.solo && !flat && s.category !== 'Meters')
        dots(
          new T.CatmullRomCurve3([a, b]),
          (f) => f.readings[p.id]?.i || 0,
          cutaways(p.k) ? (o) => o.xray === p.id : undefined
        );
      const spot = flat ? drawing!.places.get(p.id)! : undefined,
        below = spot
          ? new V(spot.x, 0, spot.z + extent(p.k, spot.r)[1] + 0.75)
          : undefined;
      tick.push(({ f, over }) => {
        place(
          'part' + p.id,
          spot
            ? new V(spot.x, 0, spot.z)
            : pos(p, [0, lay ? lay.deck : m === 'bulb' ? 2.15 : 1, 0])
        );
        // Tags stay upright and sit on the camera side of the part, however
        // the part is turned or the view orbits.
        const d = rot - az,
          toward = Math.abs(fx * Math.sin(d)) + Math.abs(fz * Math.cos(d)),
          front = (n: number, y = 0) =>
            new V(p.x + Math.sin(az) * n, y, p.z + Math.cos(az) * n);
        place('tag' + p.id, below || front(toward + 0.55));
        place(
          'read' + p.id,
          m === 'volt'
            ? pos(p, [0, 1.25, 0.15])
            : p.k === 'probe'
              ? pos(p, [0, 0.6, 1.2])
              : front(toward + 0.2, 0.3)
        );
        s.pins.forEach((_, j) => {
          let id = p.id + '.' + j;
          place('pin' + id, terminals[id]);
          let node = document.getElementById('pin' + id);
          if (node && f)
            node.style.setProperty('--tint', tint(f, id, over, 'transparent'));
        });
      });
      if (flat) {
        if (!--pending) ready('');
        return;
      }
      if (lay) {
        // Printed artwork, live readouts and indicator glow.
        const flip = ((Math.round(p.r / 90) % 4) + 4) % 4 === 2,
          name = p.k + (flip ? ':flip' : '');
        let tex = silk.get(name);
        if (tex === undefined) {
          const el = silkscreen(p.k, flip);
          tex = el ? texture(el) : null;
          silk.set(name, tex);
        }
        const board = m === 'board';
        if (tex) {
          const [w, h] =
            p.k === 'dmm'
              ? [3.1, 3.78]
              : board
                ? [lay.w - 0.1, lay.h - 0.1]
                : [lay.w - 0.34, lay.h - 0.34];
          const decal = new T.Mesh(
            new T.PlaneGeometry(w, h),
            new T.MeshStandardNodeMaterial({
              map: tex,
              transparent: true,
              roughness: 0.62,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -2,
              polygonOffsetUnits: -2
            })
          );
          decal.rotation.x = -pi / 2;
          decal.position.y = lay.deck;
          decal.receiveShadow = true;
          obj.add(decal);
        }
        const lift = p.k === 'dmm' ? 0.045 : 0.062;
        for (const sc of lay.screens) {
          const el = document.createElement('canvas');
          el.width = Math.round(sc.w * 230);
          el.height = Math.round(sc.h * 230);
          const t = texture(el),
            lcd = p.k === 'dmm';
          owned.push(t);
          const mesh = new T.Mesh(
            new T.PlaneGeometry(sc.w, sc.h),
            lcd
              ? new T.MeshStandardNodeMaterial({ map: t, roughness: 0.3 })
              : new T.MeshBasicNodeMaterial({ map: t })
          );
          mesh.rotation.x = -pi / 2;
          mesh.position.set(sc.x, lay.deck + lift, sc.z);
          obj.add(mesh);
          let last = '-';
          tick.push(({ f }) => {
            const [v, u, n] = readout(p, sc.id, f),
              key = v + u + n;
            if (key === last) return;
            last = key;
            drawReadout(el, v, u, sc.c, lcd, n);
            t.needsUpdate = true;
          });
        }
        for (const key of lay.keys) {
          let cap = silk.get('key:' + key.id);
          if (!cap) silk.set('key:' + key.id, (cap = texture(keyCap(key.id))));
          const mesh = new T.Mesh(
            new T.PlaneGeometry(key.w, key.h),
            new T.MeshBasicNodeMaterial({ map: cap, transparent: true })
          );
          mesh.rotation.x = -pi / 2;
          mesh.position.set(key.x, lay.deck + 0.182, key.z);
          obj.add(mesh);
        }
        for (const d of lay.leds) {
          const g = glow(
            obj,
            lay.deck + 0.28,
            d.id === 'pwr' ? 0.6 : 1,
            d.c,
            lay.deck,
            0.25
          );
          g.at.x = d.x;
          g.at.z = d.z;
          tick.push(
            ({ f }) => (g.material.opacity = ledLevel(p, d.id, f) * 0.55)
          );
        }
        if (lay.digit) {
          const [x, z, w, h] = lay.digit,
            dw = w * 0.6,
            dh = h * 0.72,
            cx = x - w * 0.04;
          [
            [0, -dh / 2],
            [dw / 2, -dh / 4],
            [dw / 2, dh / 4],
            [0, dh / 2],
            [-dw / 2, dh / 4],
            [-dw / 2, -dh / 4],
            [0, 0]
          ].forEach(([u, v], j) => {
            const g = glow(obj, 0.75, 1.5, '#ff3010', lay.deck, 0.2);
            g.at.x = cx + u;
            g.at.z = z + v;
            tick.push(
              ({ f }) =>
                (g.material.opacity = f?.readings[p.id]?.bits[j] ? 0.42 : 0)
            );
          });
        }
      }
      if (s.category === 'Meters' && p.k !== 'probe' && !thumb) {
        for (let j = 0; j < 2; j++) {
          const id = p.id + '.' + j,
            { dir, tip, path } = probes.get(id)!;
          const color = C.leads[j],
            bars: [T.Mesh, number][] = [];
          if (!c.wires.some((w) => w.a === id || w.b === id)) {
            let cord = new T.Mesh(
              new T.TubeGeometry(path, 42, 0.062, 8, false),
              new T.MeshStandardNodeMaterial({ color })
            );
            cord.castShadow = true;
            group.add(cord);
          }
          for (const [z, r, len, col] of [
            [1.22, 0.139, 1.3, color],
            [0.67, 0.209, 0.115, color],
            [0.325, 0.05, 0.65, '#b5c5ca']
          ] as const) {
            let bar = new T.Mesh(
              new T.CylinderGeometry(r, r, len, 24),
              new T.MeshStandardNodeMaterial({ color: col })
            );
            bar.position.copy(tip).addScaledVector(dir, z);
            bar.quaternion.setFromUnitVectors(up, dir);
            bar.castShadow = true;
            group.add(bar);
            bars.push([bar, z]);
          }
          // The pen moves with the lead it belongs to.
          const k = c.wires.findIndex((w) => w.a === id || w.b === id),
            wire = c.wires[k];
          if (
            wire &&
            (probes.get(wire.a) || probes.get(wire.b)) === probes.get(id)
          )
            leads[k].pen = {
              tip,
              dir,
              at: tip,
              aim: dir,
              pose(at, aim) {
                Object.assign(leads[k].pen!, { at, aim });
                for (const [bar, z] of bars) {
                  bar.position.copy(at).addScaledVector(aim, z);
                  bar.quaternion.setFromUnitVectors(up, aim);
                }
                terminals[id] = at.clone().addScaledVector(aim, 1.85);
              }
            };
        }
      }
      if (lay) {
        shadow(p.x + 0.3, p.z - 0.31, fx * 2 + 2.6, fz * 2 + 2.8, rot, 0.7);
        shadow(p.x, p.z, fx * 2 + 1.6, fz * 2 + 1.6, rot, 0.9);
      } else {
        const long = ['aa', 'pack', 'nine', 'volt', 'amp'].includes(p.k),
          size = long ? 8.8 : m === 'bulb' ? 5.6 : 4;
        shadow(p.x + 0.3, p.z - 0.31, 6.9, size * 1.29, rot, 0.81);
        shadow(p.x, p.z, long ? 5.3 : 6.25, size, rot, 1);
      }
      if (p.k === 'resistor') {
        const smoke = glow(obj, 0.56, 1.35, '#c4c9c4', 0, 0.5);
        let elapsed = 0;
        tick.push(({ f }, dt) => {
          if (!f?.readings[p.id]?.failed) elapsed = 0;
          else elapsed += dt;
          smoke.visible = elapsed > 0 && elapsed < 1 && !reduced;
          smoke.at.y = 0.7 + elapsed * 2.5;
          smoke.at.x = Math.sin(elapsed * 5) * 0.3;
          smoke.material.opacity = 0.5 * (1 - elapsed);
        });
      }
      // Cutaway parts built at run time for the X-ray view.
      const cut = cutaway(p);
      if (cut) {
        cut.group.visible = false;
        obj.add(cut.group);
        owned.push(...cut.textures);
        tick.push(({ xray, f, run, arrows }, dt) => {
          cut.group.visible = xray === p.id;
          if (cut.group.visible)
            cut.update(f?.readings[p.id], {
              f,
              dt,
              run: run && !reduced,
              arrows
            });
        });
      }
      if (!cache.has(p.k))
        cache.set(
          p.k,
          loader.loadAsync('/models/' + p.k + '.glb').then((g) => {
            models.set(p.k, g.scene);
            return g.scene;
          })
        );
      const attach = (original: T.Group) => {
        if (disposed || token !== generation) return;
        let copy = original.clone();
        obj.add(copy);
        const meshes: T.Mesh<T.BufferGeometry, T.Material>[] = [];
        copy.traverse((o) => {
          if (o instanceof T.Mesh) meshes.push(o);
        });
        // Knobs and the toggle lever turn about their own pivots.
        const pivots: [T.Object3D, string][] = [];
        for (const o of meshes) {
          const name: string = o.material.name,
            id = name.split('_')[1],
            n = name.startsWith('knob')
              ? lay?.knobs.find((q) => q.id === id)
              : undefined,
            at = n
              ? [n.x, 0, n.z]
              : name === 'lever' && lay?.lever
                ? [lay.lever[0], 0.6, lay.lever[1]]
                : undefined;
          if (!at) continue;
          const key = n ? id : 'lever';
          let pivot = pivots.find((q) => q[1] === key)?.[0];
          if (!pivot) {
            pivot = new T.Group();
            pivot.position.set(at[0], at[1], at[2]);
            copy.add(pivot);
            pivots.push([pivot, key]);
          }
          pivot.add(o);
          o.position.set(
            o.position.x - at[0],
            o.position.y - at[1],
            o.position.z - at[2]
          );
        }
        tick.push((_, dt) => {
          for (const [pivot, key] of pivots)
            if (key === 'lever') {
              const target = p.on ? -0.52 : 0.52,
                now = levers.get(p.id) ?? target,
                next = reduced ? target : T.MathUtils.damp(now, target, 16, dt);
              levers.set(p.id, next);
              pivot.rotation.x = next;
            } else pivot.rotation.y = -knobAngle(p, key);
        });
        // The fan turns at its shown rate (see spin.ts); blades always
        // stay drawn and the blur below them follows the same angle.
        const fan = { angle: 0, rate: 0 };
        if (p.k === 'motor')
          tick.push(({ f, run }, dt) => {
            const omega = f?.readings[p.id]?.omega || 0,
              moving = run && !reduced && !thumb;
            fan.angle += moving ? spinStep(p.id, omega, dt) : 0;
            fan.rate = moving ? omega / spinRatio(p.id, omega) : 0;
          });
        for (const o of meshes) {
          o.userData.shared = true;
          const name: string = o.material.name,
            glass = name === 'glass' || name === 'stem',
            metal = [
              'chrome',
              'copper',
              'gold',
              'brass',
              'silver',
              'support',
              'lever'
            ].includes(name);
          o.castShadow = !glass;
          o.receiveShadow = !glass;
          let color =
            name === 'mask' || name === 'case'
              ? lay?.mask || paint.board
              : name === 'panel'
                ? panelColor[p.k]
                : name.startsWith('knobmark')
                  ? '#f6f6ef'
                  : name.startsWith('knobcap')
                    ? '#34383d'
                    : name.startsWith('knob')
                      ? '#1b1d20'
                      : name.startsWith('key_')
                        ? '#3d434a'
                        : name.startsWith('seg') && name !== 'segdp'
                          ? '#3b2a28'
                          : paint[name] || '#eaeae3';
          const lamp = name.startsWith('led_')
            ? lay?.leds.find((q) => 'led_' + q.id === name)
            : undefined;
          if (lamp) color = lamp.c;
          if (name.startsWith('band')) {
            let exp = Math.floor(Math.log10(p.v)) - 1,
              n = Math.round(p.v / 10 ** exp);
            color = [
              bands[Math.floor(n / 10)],
              bands[n % 10],
              bands[exp],
              paint.gold
            ][+name[4]];
          }
          if (name === 'lens') color = led[p.k];
          const mat = (o.material = new T.MeshStandardNodeMaterial({
            color,
            metalness: metal ? 0.84 : glass ? 0.28 : 0.095,
            roughness: glass ? 0.09 : metal ? 0.254 : 0.42
          }));
          if (glass) {
            mat.transparent = true;
            mat.opacity = name === 'glass' ? 0.21 : 0.35;
            mat.depthWrite = false;
            mat.envMapIntensity = 3;
          }
          let start = o.position.clone(),
            turn0 = o.rotation.y;
          tick.push(({ f, xray, over }) => {
            let state = f?.readings[p.id],
              active = xray === p.id;
            o.visible = !(active && cut?.hide.includes(name));
            if (!o.visible) return;
            if (cut?.ghost.includes(name) && mat.userData.ghost !== active) {
              // The housing turns to faint glass so the inside shows.
              mat.userData.ghost = active;
              mat.transparent = active || glass;
              mat.opacity = active ? 0.12 : glass ? 0.21 : 1;
              mat.depthWrite = !active && !glass;
              mat.needsUpdate = true;
            }
            if (!cut && !metal && !glass) {
              // For simple packages the housing lifts away from the contacts.
              o.position.y = start.y + (active ? 0.68 : 0);
              if (mat.transparent !== active) {
                mat.transparent = active;
                mat.opacity = active ? 0.38 : 1;
                mat.needsUpdate = true;
              }
            }
            let brightness = state?.failed
              ? 0
              : thumb
                ? 0.57
                : clamp(((state?.t || 293) - 900) / 1600) ** 2.6;
            if (lamp) {
              const a = ledLevel(p, lamp.id, f);
              mat.color.set(color).multiplyScalar(0.35 + a * 0.65);
              mat.emissive.set(color).multiplyScalar(a * 2.4);
              return;
            }
            if (name.startsWith('seg') && name !== 'segdp') {
              const lit = !thumb && !!state?.bits[+name[3]];
              mat.color.set(lit ? '#ff4a2a' : '#3b2a28');
              mat.emissive.set(lit ? '#ff2a10' : '#000').multiplyScalar(2.6);
              return;
            }
            if (name.startsWith('key_')) {
              const on = (p.mode || 'sine') === name.slice(4);
              mat.color.set(on ? '#ffd15a' : '#3d434a');
              mat.emissive.set(on ? '#ffb21e' : '#000').multiplyScalar(0.5);
              return;
            }
            if (name === 'capbtn')
              o.position.y = start.y - (p.on && !thumb ? 0.15 : 0);
            if (name === 'slider')
              o.position.x = start.x - (p.on || thumb ? 0 : 1.02);
            if (name === 'green' && m === 'switch') o.visible = !!p.on || thumb;
            if (name === 'red' && p.k === 'push')
              o.position.y = start.y - (p.on ? 0.18 : 0);
            if (name === 'fan') o.rotation.y = turn0 + fan.angle;
            if (name === 'dial' && p.k === 'pot')
              o.rotation.y =
                p.k === 'pot'
                  ? p.v * 4 - 2
                  : p.mode === 'A'
                    ? 0
                    : p.mode === 'Ω'
                      ? -0.83
                      : 0.83;
            if (name === 'filament') {
              mat.emissive
                .copy(blackbody(state?.t || 2400))
                .multiplyScalar(brightness * 9);
              o.visible = !state?.failed;
              mat.color.set(brightness > 0.1 ? '#fff6ad' : '#363130');
            }
            if (name === 'glass' && m === 'bulb') {
              mat.emissive
                .set('#ff7005')
                .multiplyScalar(brightness * (active ? 0.15 : 0.7));
              mat.opacity = active ? 0.07 : 0.17 + brightness * 0.066;
            }
            if (name === 'lens')
              mat.emissive
                .set(color)
                .multiplyScalar(clamp((state?.i || 0) / 0.02) * 1.7);
            if (name === 'tip')
              mat.color.set(
                f?.states[p.id + '.0'] === 'High'
                  ? '#ff2518'
                  : f?.states[p.id + '.0'] === 'Low'
                    ? '#21eb63'
                    : '#444'
              );
            if (name === 'silver' && m === 'fuse' && state?.failed)
              o.visible = false;
            if (!glass && name !== 'tip')
              mat.color
                .set(color)
                .lerp(
                  new T.Color(C.overlays.hot),
                  over.includes('Heat')
                    ? clamp(((state?.t || 293) - 293) / 250)
                    : 0
                );
            if (state?.failed) mat.color.multiplyScalar(0.18);
            if (name === 'lens' && state?.failed) mat.emissive.set(0);
          });
        }
        if (p.k === 'motor') {
          // A soft blur trails each blade, faint at a crawl and strongest
          // near the top shown rate, so speed reads without hiding blades.
          const tex = fanBlur();
          owned.push(tex);
          const blur = new T.Mesh(
              new T.CircleGeometry(1.74, 64),
              new T.MeshBasicMaterial({
                map: tex,
                color: paint.fan,
                transparent: true,
                depthWrite: false,
                side: T.DoubleSide,
                opacity: 0
              })
            ),
            turn = new T.Group();
          blur.rotation.x = -Math.PI / 2;
          turn.position.y = 2.6;
          turn.add(blur);
          obj.add(turn);
          tick.push(({ xray }) => {
            const a = clamp((Math.abs(fan.rate) - 3) / 15);
            blur.visible = a > 0 && xray !== p.id;
            blur.material.opacity = a * 0.9;
            turn.rotation.y = fan.angle;
            // The trails sit behind the blades for either direction.
            blur.scale.y = fan.rate < 0 ? -1 : 1;
          });
        }
        if (m === 'bulb' || m === 'led') {
          let is = m === 'bulb',
            color = is ? '#ff8b19' : led[p.k];
          // The bulb's glass and the LED's dome are this far in radius.
          const self = is ? 1.5 : 0.7;
          let lamp = glow(obj, is ? 3.47 : 1.5, is ? 7.8 : 3, color, 0, self),
            core = glow(
              obj,
              is ? 3.46 : 1.5,
              is ? 3.15 : 1.2,
              is ? '#ffba43' : color,
              0,
              self
            );
          core.renderOrder = 4;
          let spill = pool(obj, is ? 10 : 5, color);
          let pl = new T.PointLight(color, 0, 8, 1.65);
          pl.position.y = is ? 3.1 : 1.6;
          obj.add(pl);
          tick.push(({ f }) => {
            let s = f?.readings[p.id],
              a = s?.failed
                ? 0
                : thumb
                  ? 0.32
                  : is
                    ? clamp(((s?.t || 293) - 850) / 1650) ** 3
                    : clamp((s?.i || 0) / 0.02);
            lamp.material.opacity = a * 0.55;
            core.material.opacity = a * 0.51;
            spill.material.opacity = a * 0.18;
            pl.intensity = a * (is ? 6 : 4);
          });
        }
        if (!--pending) ready('');
      };
      const loaded = models.get(p.k);
      if (loaded) attach(loaded);
      else
        cache
          .get(p.k)!
          .then(attach)
          .catch((e) => {
            console.error(e);
            ready('Could not load the part. Reload to retry.');
          });
    });
    // One dispatch moves all markers. Each lane has a phase and the offset of
    // its branch in an arc-length sampled path atlas.
    if (atlas.length) {
      const count = phases.length / 2;
      table = new T.StorageBufferAttribute(new Float32Array(atlas), 4);
      const lut = storage(table, 'vec4', atlas.length / 4).toReadOnly();
      const input = new T.StorageBufferAttribute(new Float32Array(phases), 2);
      const phase = storage(input, 'vec2', count).toReadOnly();
      const result = storage(
        new T.StorageInstancedBufferAttribute(count, 4),
        'vec4',
        count
      );
      const kernel = Fn(() => {
        const info = phase.element(instanceIndex);
        const t = info.x.fract().mul(200),
          index = uint(info.y.add(t.floor()));
        result
          .element(instanceIndex)
          .assign(
            mix(lut.element(index), lut.element(index.add(1)), t.fract())
          );
      })().compute(count);
      const mat = new T.MeshBasicNodeMaterial({
        color: C.overlays.current,
        depthTest: false
      });
      mat.positionNode = positionLocal.add(result.element(instanceIndex).xyz);
      const points = new T.InstancedMesh(sphere, mat, count);
      points.frustumCulled = false;
      points.renderOrder = 6;
      group.add(points);
      tick.push(({ over, arrows }) => {
        points.visible = over.includes('Current') && !arrows;
        if (points.visible) {
          input.array.set(phases);
          input.needsUpdate = true;
          renderer.compute(kernel);
        }
      });
      cleanup = () => kernel.dispose();
    }
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let px = 1,
    slow = 0,
    lightMode = false;
  const focus = { x: 0, z: 0, k: 1 };
  function draw(now: number) {
    if (disposed) return;
    raf = requestAnimationFrame(draw);
    if (document.hidden) return;
    let dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    let o = get();
    if (!o.c) return;
    const isLight = document.documentElement.classList.contains('light');
    if (isLight !== lightMode) {
      lightMode = isLight;
      floor.material.color.setScalar(isLight ? 2.65 : 1);
    }
    if (c !== o.c || flat !== o.flat) rebuild(o);
    if (w !== el.clientWidth || h !== el.clientHeight) {
      w = el.clientWidth;
      h = el.clientHeight;
      px = Math.min(2, Math.max(1.35, devicePixelRatio));
      renderer.setPixelRatio(px);
      renderer.setSize(w, h, false);
    }
    if (!w || !h) return;
    slow = dt > 0.023 ? slow + 1 : Math.max(0, slow - 1);
    if (!thumb && slow > 24 && px > 1) {
      px = Math.max(1, px - 0.25);
      renderer.setPixelRatio(px);
      slow = 0;
    }
    // A lab card covers part of the canvas, so the circuit is framed in the
    // space beside it on wide screens and below it on phones. On phones an
    // X-ray close-up also sits between the overlay chips and the inspector.
    const main = o.solo || thumb ? null : el.closest('main'),
      rect = (q: string) => main?.querySelector(q)?.getBoundingClientRect(),
      edge = el.getBoundingClientRect(),
      wide = w > 850,
      card = rect('.lab'),
      side = card && wide ? edge.right - card.left : 0,
      closeup = !wide && !flat && !!o.xray,
      // On phones the schematic fills the band between the overlay chips
      // and the zoom controls.
      paperFit = !wide && flat && !o.solo,
      // An open sheet on a phone leaves the circuit the band above it.
      sheetUp = !wide && !!rect('.inspector')?.height,
      chips = closeup || paperFit || sheetUp ? rect('.quick') : undefined,
      drawer = !wide ? rect('.inspector') : undefined,
      controls = paperFit ? rect('.camera') : undefined;
    const top = wide
        ? 0
        : Math.max(
            0,
            card ? card.bottom - edge.top - 50 : 0,
            chips?.height ? chips.bottom - edge.top : 0
          ),
      bottom = Math.max(
        0,
        drawer?.height ? edge.bottom - drawer.top : 0,
        controls?.height ? edge.bottom - controls.top + 6 : 0
      );
    const target = flat ? pi / 2 - 0.0001 : tilt;
    view = reduced ? target : T.MathUtils.damp(view, target, 12, dt);
    let r = flat ? 0 : az;
    const solo = o.solo && c.parts[0] ? footprint(c.parts[0].k) : [3, 3];
    // The schematic frames the drawn sheet around its own center.
    const paper =
        flat && !o.solo && c.parts.length ? sheet(c).bounds : undefined,
      cx = paper ? (paper[0] + paper[2]) / 2 : 0,
      cz = paper ? (paper[1] + paper[3]) / 2 : 0;
    let bounds = paper
      ? Math.max(wide ? 12 : 6, paper[2] - paper[0] + (wide ? 3 : 1.2))
      : thumb
        ? Math.max(7.9, solo[0] * 2 + 1.2)
        : o.solo
          ? Math.max(8, solo[0] * 2 + 2)
          : Math.max(
              18,
              reach[0] * 2 + 1.5,
              ...c.parts.map(
                (p) => Math.abs(p.x) * 2 + footprint(p.k)[0] * 2 + 2.5
              )
            );
    scale =
      Math.min(
        (w - (wide && !o.solo ? Math.max(410, 254 + side) : 0)) / bounds,
        (h - top - bottom) /
          (paper
            ? Math.max(wide ? 9 : 5, paper[3] - paper[1] + (wide ? 3 : 1.6))
            : thumb
              ? Math.max(7.9, solo[1] * 2 + 1.2)
              : o.solo
                ? Math.max(8, solo[1] * 2 + 2)
                : Math.max(
                    14,
                    reach[1] * 2 + 1.5,
                    ...c.parts.map(
                      (p) => Math.abs(p.z) * 2 + footprint(p.k)[1] * 2 + 2.5
                    )
                  ))
      ) * zoom;
    // An X-ray brings its part close.
    const seen =
        !flat && o.xray ? c.parts.find((q) => q.id === o.xray) : undefined,
      ease = reduced ? 1 : 1 - Math.exp(-6 * dt);
    // Aim at the middle of the cutaway, which stands above the mat.
    const fit = seen ? framing(seen.k) : { lift: 0, fit: 1 },
      rise = fit.lift / Math.tan(view),
      size = seen ? Math.max(...footprint(seen.k)) * 2 * fit.fit : 1;
    focus.x += ((seen ? seen.x - rise * Math.sin(r) : 0) - focus.x) * ease;
    focus.z += ((seen ? seen.z - rise * Math.cos(r) : 0) - focus.z) * ease;
    focus.k += ((seen ? clamp(bounds / size, 1, 4) : 1) - focus.k) * ease;
    scale *= focus.k;
    el.parentElement!.style.setProperty('--u', scale + 'px');
    el.parentElement!.style.setProperty('--az', r + 'rad');
    // Center the circuit between the tray and the right column.
    let shift = (!o.solo && wide ? (side ? (244 - side) / 2 : 24) : 0) / scale;
    camera.left = -w / scale / 2 - shift;
    camera.right = w / scale / 2 - shift;
    camera.top =
      (h + top - bottom) / scale / 2 + (thumb ? 1 : o.solo ? 0.88 : 0.47);
    camera.bottom = camera.top - h / scale;
    camera.position.set(
      x + cx + focus.x + 45 * Math.cos(view) * Math.sin(r),
      45 * Math.sin(view),
      z + cz + focus.z + 45 * Math.cos(view) * Math.cos(r)
    );
    camera.lookAt(x + cx + focus.x, 0, z + cz + focus.z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    carry(dt);
    for (let fn of tick) fn(o, dt);
    lift();
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(draw);
  return {
    hit(u: number, v: number) {
      let best = 16,
        wire = -1;
      samples.forEach((curve, i) => {
        for (let p of curve) {
          let [x, y] = project(p),
            d = Math.hypot(x - u, y - v);
          if (d < best) {
            wire = i;
            best = d;
          }
        }
      });
      return wire;
    },
    world(u: number, v: number) {
      return ground(u, v, 0);
    },
    // A wire end follows the pointer until it is released.
    hold({ i, end }: Lift, u: number, v: number) {
      if (held?.i === i && held.end === end) Object.assign(held, { u, v });
      else held = { i, end, u, v, up: 0 };
      resting = undefined;
    },
    release() {
      const lead = held && leads[held.i];
      if (held && lead)
        resting = {
          i: held.i,
          end: held.end,
          from: lead.now,
          pen: lead.pen && [lead.pen.at, lead.pen.aim],
          t: 0
        };
      held = undefined;
    },
    zoom(f: number) {
      zoom = clamp(zoom * f, 0.28, 5);
    },
    orbit(a: number, b: number) {
      az += a * 0.008;
      tilt = clamp(tilt + b * 0.005, 0.18, 1.56);
    },
    pan(a: number, b: number) {
      // The schematic is drawn unrotated, whatever the 3D view's orbit.
      const r = flat ? 0 : az;
      x -= (a * Math.cos(r) + b * Math.sin(r)) / scale;
      z -= (b * Math.cos(r) - a * Math.sin(r)) / scale;
    },
    reset() {
      x = z = az = 0;
      zoom = 1;
      tilt = 0.89;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      clear();
      sky.dispose();
      grid.dispose();
      blur.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
      renderer.dispose();
    }
  };
}
