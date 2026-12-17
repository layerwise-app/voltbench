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
  type Item,
  type Circuit
} from './config';
import { clamp, type Frame } from './engine';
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
  insidep: '#e96047',
  insiden: '#5489ec',
  insidecoil: '#c56529',
  insidecomm: '#dc8926',
  insidebrush: '#404448',
  insidemagnet: '#346795',
  insidezinc: '#a1a1a2',
  insideoxide: '#343137',
  insideseparator: '#e6e6c4'
};
const led: Record<string, string> = {
  red: '#ff2010',
  blue: '#288aff',
  green: '#22ef57',
  yellow: '#ffcf1e',
  white: '#fffbe8'
};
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
  c.parts.forEach((p) =>
    pins(p.k).forEach((a, j) => {
      const v = pos(p, a);
      if (flat) v.y = 0;
      terminals[p.id + '.' + j] = v;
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
  if (!flat)
    for (let p of c.parts)
      if (['amp', 'volt', 'dmm'].includes(p.k))
        for (let j = 0; j < 2; j++) {
          const id = p.id + '.' + j,
            sign = j ? 1 : -1;
          const connected = c.wires.find((w) => w.a === id || w.b === id);
          const tip = connected
            ? terminals[connected.a === id ? connected.b : connected.a]
                .clone()
                .add(new V(0, 0.16, 0))
            : pos(p, [sign * 2.35, 0.23, 0.46]);
          const dir = connected
            ? new V(sign * 0.53, 0.48, 0.94).normalize()
            : new V(0, 0, 1).applyAxisAngle(up, (p.r * pi) / 180);
          const end = tip.clone().addScaledVector(dir, 1.85),
            start = pos(p, [sign * 0.65, 0.54, 2]);
          const path = new T.CatmullRomCurve3([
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
          ]);
          probes.set(id, { dir, tip, end, path, j });
          terminals[id] = connected ? end : tip;
        }
  return {
    terminals,
    probes,
    curves: c.wires.map(({ a, b }) => {
      const probe = probes.get(a) || probes.get(b);
      if (probe)
        return probes.has(a)
          ? probe.path
          : new T.CatmullRomCurve3(probe.path.points.slice().reverse());
      let l = terminals[a].clone(),
        r = terminals[b].clone();
      l.y += 0.18;
      r.y += 0.18;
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
                  q(0.22, 0, 0.24, 0.23),
                  q(0.55, 0, Math.min(dist * 0.2, 1)),
                  q(0.8, 0, 0.23, 0.25)
                ];
      return new T.CatmullRomCurve3(flat ? [l, r] : [l, ...mid, r]);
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
  function clear() {
    cleanup();
    cleanup = () => {};
    group.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.Sprite) {
        if (!o.userData.shared && o instanceof T.Mesh) o.geometry.dispose();
        o.material.dispose();
      }
    });
    group.clear();
    tick = [];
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
  function glow(parent: T.Object3D, y: number, size: number, color: string) {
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
    return sp;
  }
  let samples: T.Vector3[][] = [];
  function rebuild(o: Options) {
    clear();
    generation++;
    let token = generation;
    c = o.c;
    flat = o.flat;
    floor.visible = !thumb;
    const { terminals, curves, probes } = paths(c, flat);
    samples = curves.map((v) => v.getSpacedPoints(60));
    let sphere = new T.SphereGeometry(0.076, 10, 8);
    const atlas: number[] = [],
      phases: number[] = [];
    const gpu = el.dataset.backend === 'WebGPUBackend' && !thumb;
    const dots = (path: T.CatmullRomCurve3, current: (f: Frame) => number) => {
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
      if (gpu) {
        for (let j = 0; j < n; j++) phases.push(j / n, atlas.length / 4);
        for (let v of line) atlas.push(v.x, v.y, v.z, 1);
      }
      tick.push(({ f, over, run, arrows }, dt) => {
        const i = f ? current(f) : 0;
        balls.visible = over.includes('Current') && !thumb;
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
        base = C.leads[probe?.j ?? wire.c],
        col = uniform(new T.Color(base)),
        mat = new T.MeshStandardNodeMaterial({ roughness: 0.41 });
      mat.colorNode = col;
      let mesh = new T.Mesh(
        new T.TubeGeometry(
          path,
          80,
          flat ? 0.046 : probe ? 0.065 : 0.119,
          12,
          false
        ),
        mat
      );
      group.add(mesh);
      mesh.castShadow = true;
      if (!flat && !probe) {
        let pts = path
          .getSpacedPoints(64)
          .map((a) => new V(a.x + 0.055, 0.025, a.z - 0.045));
        const m = new T.Mesh(
          new T.TubeGeometry(new T.CatmullRomCurve3(pts), 64, 0.157, 6, false),
          new T.MeshBasicMaterial({
            color: 0x001611,
            opacity: 0.48,
            transparent: true
          })
        );
        m.scale.y = 0.1;
        group.add(m);
      }
      dots(path, (f) => f.amps[i]);
      tick.push(({ f, over }) => {
        if (f) col.value.set(tint(f, wire.a, over, base));
        place('wire' + i, path.getPointAt(0.5));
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
      const a = terminals[p.id + '.0'],
        b = terminals[p.id + '.1'];
      if (b && m !== 'board' && !o.solo && s.category !== 'Meters')
        dots(new T.CatmullRomCurve3([a, b]), (f) => f.readings[p.id]?.i || 0);
      tick.push(({ f, over }) => {
        place(
          'part' + p.id,
          pos(p, [0, flat ? 0 : m === 'bulb' ? 2.15 : 1, 0])
        );
        place(
          'tag' + p.id,
          pos(p, [0, 0, p.k === 'pack' || p.k === 'aa' ? 3.97 : 2.02])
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
      if (s.category === 'Meters' && p.k !== 'probe' && !thumb) {
        for (let j = 0; j < 2; j++) {
          const id = p.id + '.' + j,
            { dir, tip, path } = probes.get(id)!;
          const color = C.leads[j];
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
          }
        }
      }
      const long = ['aa', 'pack', 'nine', 'dmm', 'volt', 'amp'].includes(p.k),
        size = long ? 8.8 : m === 'bulb' ? 5.6 : 4;
      shadow(p.x + 0.3, p.z - 0.31, 6.9, size * 1.29, rot, 0.81);
      shadow(p.x, p.z, long ? 5.3 : 6.25, size, rot, 1);
      if (p.k === 'resistor') {
        const smoke = glow(obj, 0.56, 1.35, '#c4c9c4');
        let elapsed = 0;
        tick.push(({ f }, dt) => {
          if (!f?.readings[p.id]?.failed) elapsed = 0;
          else elapsed += dt;
          smoke.visible = elapsed > 0 && elapsed < 1 && !reduced;
          smoke.position.y = 0.7 + elapsed * 2.5;
          smoke.position.x = Math.sin(elapsed * 5) * 0.3;
          smoke.material.opacity = 0.5 * (1 - elapsed);
        });
      }
      if (p.k === 'npn') {
        const carriers = new T.InstancedMesh(
          new T.SphereGeometry(0.052, 8, 6),
          new T.MeshBasicMaterial({ color: 0xffea72, depthTest: false }),
          9
        );
        carriers.renderOrder = 7;
        obj.add(carriers);
        let phase = 0;
        tick.push(({ xray, f, run }, dt) => {
          carriers.visible = xray === p.id;
          if (!carriers.visible) return;
          let i = Math.abs(f?.readings[p.id]?.i || 0);
          if (run && !reduced && i > 1e-7)
            phase = (phase + dt * Math.log10(1 + i * 1e5) * 0.26) % 1;
          for (let j = 0; j < 9; j++)
            carriers.setMatrixAt(
              j,
              new T.Matrix4().makeTranslation(
                0.65 - 1.3 * ((j / 9 + phase) % 1),
                1.94,
                ((j % 3) - 1) * 0.21
              )
            );
          carriers.instanceMatrix.needsUpdate = true;
        });
      }
      if (['nand', 'not'].includes(p.k)) {
        const trace = (v: number[][]) => {
          let mesh = new T.Mesh(
            new T.TubeGeometry(
              new T.CatmullRomCurve3(v.map(([x, z]) => new V(x, 0.56, z))),
              32,
              0.036,
              8,
              false
            ),
            new T.MeshBasicMaterial({ color: 0xffc65c })
          );
          obj.add(mesh);
          tick.push(({ xray }) => (mesh.visible = xray === p.id));
        };
        if (p.k === 'nand') {
          for (let z of [-1.04, -0.17])
            trace([
              [-0.52, z],
              [0.52, z]
            ]);
          for (let x of [-0.52, 0.52])
            trace([
              [x, -1.04],
              [x, -0.17]
            ]);
          trace([
            [1.85, 0],
            [0, -0.17],
            [-0.52, 0.1],
            [-0.52, 0.58],
            [0.52, 0.58],
            [0.52, 1.1]
          ]);
        } else {
          trace([
            [0, -1.1],
            [0, 1.1]
          ]);
          trace([
            [0, 0],
            [1.85, 0]
          ]);
        }
      }
      if (!cache.has(p.k))
        cache.set(
          p.k,
          loader.loadAsync('/models/' + p.k + '.glb').then((g) => g.scene)
        );
      cache
        .get(p.k)!
        .then((original) => {
          if (disposed || token !== generation) return;
          let copy = original.clone();
          obj.add(copy);
          copy.traverse((o) => {
            if (!(o instanceof T.Mesh)) return;
            o.userData.shared = true;
            const name: string = o.material.name,
              inside = name.startsWith('inside'),
              glass = name === 'glass' || name === 'stem',
              metal = [
                'chrome',
                'copper',
                'gold',
                'brass',
                'silver',
                'support',
                'insidecoil'
              ].includes(name);
            o.castShadow = !glass && !inside;
            o.receiveShadow = !glass;
            let color = paint[name] || '#eaeae3';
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
              sc = o.scale.clone();
            tick.push(({ f, xray, over, run }, dt) => {
              let state = f?.readings[p.id],
                active = xray === p.id;
              o.visible = inside
                ? active
                : !(
                    active &&
                    [
                      'bulb',
                      'aa',
                      'motor',
                      'diode',
                      'zener',
                      'npn',
                      'nand',
                      'not'
                    ].includes(m === 'board' ? p.k : m) &&
                    [
                      'sleeve',
                      'glass',
                      'black',
                      'silver',
                      'graphite',
                      'chrome',
                      'fan',
                      'lens',
                      'copper',
                      'board',
                      'ivory',
                      'amber'
                    ].includes(name)
                  );
              if (!o.visible) return;
              const dedicated = [
                'bulb',
                'aa',
                'motor',
                'diode',
                'zener',
                'npn',
                'nand',
                'not'
              ].includes(m === 'board' ? p.k : m);
              if (!dedicated && !metal && !glass && !inside) {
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
              if (name === 'slider')
                o.position.x = start.x - (p.on || thumb ? 0 : 1.02);
              if (name === 'green' && m === 'switch')
                o.visible = !!p.on || thumb;
              if (name === 'red' && p.k === 'push')
                o.position.y = start.y - (p.on ? 0.18 : 0);
              if (
                (name === 'fan' ||
                  name === 'insidecoil' ||
                  name === 'insidecomm') &&
                run &&
                !reduced
              ) {
                let omega = state?.omega || 0;
                o.rotation.y += dt * omega;
                if (name === 'fan') o.visible = !active && Math.abs(omega) < 36;
              }
              if (name === 'dial')
                o.rotation.y =
                  p.k === 'pot'
                    ? p.v * 4 - 2
                    : p.mode === 'A'
                      ? 0
                      : p.mode === 'Ω'
                        ? -0.83
                        : 0.83;
              if (active && p.k === 'aa' && inside)
                o.position.z =
                  start.z +
                    (
                      {
                        insidezinc: 0.62,
                        insideseparator: 0.05,
                        insideoxide: -0.5
                      } as Record<string, number>
                    )[name] || 0;
              if (name === 'insidegap')
                o.scale.x = sc.x * clamp(1 - (state?.v || 0) * 0.78, 0.24, 3);
              if (inside && m === 'board')
                mat.color.set(
                  state?.bits[+name.at(-1)!] === name.startsWith('insiden')
                    ? '#80ff68'
                    : '#57636a'
                );
              if (name === 'filament') {
                mat.emissive
                  .copy(blackbody(state?.t || 2400))
                  .multiplyScalar(brightness * 9);
                o.visible = !state?.failed;
                mat.color.set(brightness > 0.1 ? '#fff6ad' : '#363130');
              }
              if (name === 'glass' && m === 'bulb') {
                mat.emissive.set('#ff7005').multiplyScalar(brightness * 0.7);
                mat.opacity = 0.17 + brightness * 0.066;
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
              if (!inside && !glass && name !== 'tip')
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
          });
          if (p.k === 'motor') {
            const disc = new T.Mesh(
              new T.CylinderGeometry(1.73, 1.73, 0.06, 48),
              new T.MeshBasicMaterial({
                color: 0xff9434,
                transparent: true,
                opacity: 0.42
              })
            );
            disc.position.y = 2.77;
            obj.add(disc);
            tick.push(
              ({ f, xray }) =>
                (disc.visible =
                  !reduced &&
                  xray !== p.id &&
                  Math.abs(f?.readings[p.id]?.omega || 0) >= 36)
            );
          }
          if (m === 'bulb' || m === 'led') {
            let is = m === 'bulb',
              color = is ? '#ff8b19' : led[p.k];
            let lamp = glow(obj, is ? 3.47 : 1.5, is ? 7.8 : 3, color),
              core = glow(
                obj,
                is ? 3.46 : 1.5,
                is ? 3.15 : 1.2,
                is ? '#ffba43' : color
              );
            core.material.depthTest = false;
            core.renderOrder = 4;
            let pool = glow(obj, 0.04, is ? 10 : 5, color);
            pool.material.depthTest = true;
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
              pool.material.opacity = a * 0.18;
              pl.intensity = a * (is ? 6 : 4);
            });
          }
          if (!--pending) ready('');
        })
        .catch((e) => {
          console.error(e);
          ready('Could not load the part. Reload to retry.');
        });
    });
    // One dispatch moves all markers. Each lane has a phase and the offset of
    // its branch in an arc-length sampled path atlas.
    if (atlas.length) {
      const count = phases.length / 2;
      const lut = storage(
        new T.StorageBufferAttribute(new Float32Array(atlas), 4),
        'vec4',
        atlas.length / 4
      ).toReadOnly();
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
    const target = flat ? pi / 2 - 0.0001 : tilt;
    view = reduced ? target : T.MathUtils.damp(view, target, 12, dt);
    let r = flat ? 0 : az;
    let bounds = thumb
      ? 7.9
      : o.solo
        ? 8
        : Math.max(18, ...c.parts.map((p) => Math.abs(p.x) * 2 + 6));
    scale =
      Math.min(
        (w - (w > 850 && !o.solo ? 410 : 0)) / bounds,
        h /
          (thumb
            ? 7.9
            : o.solo
              ? 8
              : Math.max(14, ...c.parts.map((p) => Math.abs(p.z) * 2 + 6)))
      ) * zoom;
    el.parentElement!.style.setProperty('--u', scale + 'px');
    el.parentElement!.style.setProperty('--az', r + 'rad');
    let shift = (!o.solo && w > 850 ? 24 : 0) / scale;
    camera.left = -w / scale / 2 - shift;
    camera.right = w / scale / 2 - shift;
    camera.top = h / scale / 2 + (thumb ? 1 : o.solo ? 0.88 : 0.47);
    camera.bottom = camera.top - h / scale;
    camera.position.set(
      x + 45 * Math.cos(view) * Math.sin(r),
      45 * Math.sin(view),
      z + 45 * Math.cos(view) * Math.cos(r)
    );
    camera.lookAt(x, 0, z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    for (let fn of tick) fn(o, dt);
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
      ray.setFromCamera(
        new T.Vector2((u / w) * 2 - 1, 1 - (v / h) * 2),
        camera
      );
      return ray.ray.intersectPlane(new T.Plane(up, 0), new V())!;
    },
    zoom(f: number) {
      zoom = clamp(zoom * f, 0.28, 5);
    },
    orbit(a: number, b: number) {
      az += a * 0.008;
      tilt = clamp(tilt + b * 0.005, 0.18, 1.56);
    },
    pan(a: number, b: number) {
      x -= (a * Math.cos(az) + b * Math.sin(az)) / scale;
      z -= (b * Math.cos(az) - a * Math.sin(az)) / scale;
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
