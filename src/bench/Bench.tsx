import { useRouterState } from '@tanstack/react-router';
import { Graph, Truth } from './Tools';
import { examples, parse, decode, encode } from './circuits';
import { labs } from './labs';
import { useTheme } from 'next-themes';
import { useRef, useState, useEffect, type ReactNode } from 'react';
import {
  Box,
  CircuitBoard,
  Settings2,
  Share2,
  Search,
  ChevronDown,
  ChevronRight,
  Undo2,
  Redo2,
  Pause,
  Play,
  RotateCcw,
  Minus,
  Plus,
  Scan,
  Activity,
  Zap,
  Thermometer,
  Tags,
  ChartSpline,
  ScanLine,
  X,
  Trash2,
  Copy,
  RotateCw,
  FolderOpen,
  SlidersHorizontal,
  Menu,
  BookOpen,
  ArrowUpRight,
  Binary,
  Table2,
  Download,
  Upload,
  Link2
} from 'lucide-react';
import {
  config as C,
  basics,
  catalog,
  model,
  item,
  keys,
  initial,
  fmt,
  e12,
  type Circuit,
  type Item
} from './config';
import type { Frame } from './engine';
import { Scene, type View } from './Scene';
import type { Options } from './render';
export function Header({ action }: { action?: (s: string) => void }) {
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [open, toggle] = useState(false);
  return (
    <header>
      <a className="brand" href="/">
        <img src="/logo.svg" width="35" height="35" alt="" />
        {C.name}
      </a>
      <nav className={open ? 'open' : ''}>
        {['Workbench', 'Labs', 'Gallery', 'Parts'].map((n, j) => (
          <a
            key={n}
            href={['/bench', '/labs', '/gallery', '/parts'][j]}
            className={
              path.startsWith('/' + n.toLowerCase()) ||
              (j === 0 && ['/', '/bench'].includes(path))
                ? 'active'
                : ''
            }
          >
            {n}
          </a>
        ))}
      </nav>
      <div className="headbuttons">
        {action && (
          <>
            <button title="Settings" onClick={() => action('Settings')}>
              <Settings2 />
            </button>
            <button className="primary" onClick={() => action('Share')}>
              <Share2 /> Share
            </button>
          </>
        )}
        <button
          className="mobile"
          aria-label="Navigation"
          onClick={() => toggle(!open)}
        >
          <Menu />
        </button>
      </div>
    </header>
  );
}
export function Bench({
  start = initial,
  lesson,
  solo = false
}: {
  start?: Circuit;
  lesson?: number;
  solo?: boolean;
}) {
  let [c, set] = useState(start),
    [history, past] = useState<Circuit[]>([]),
    [future, next] = useState<Circuit[]>([]),
    [sel, select] = useState(''),
    [wi, setWi] = useState(-1),
    [from, connect] = useState(''),
    [run, play] = useState(lesson === undefined),
    [flat, view] = useState(false),
    [over, toggle] = useState(['Current']),
    [xray, see] = useState(''),
    [cat, category] = useState('Essentials'),
    [query, search] = useState(''),
    [finding, find] = useState(false),
    [tool, open] = useState(''),
    [tray, show] = useState(false),
    [f, frame] = useState<Frame>(),
    [iec, standard] = useState(false),
    [arrows, direction] = useState(false);
  const origin = useRef(start);
  const api = useRef<View | null>(null),
    worker = useRef<Worker | null>(null),
    cur = useRef<Options>(null!),
    [reset, restart] = useState(0);
  const active = c.parts.find((p) => p.id === sel),
    wire = c.wires[wi],
    logic = c.parts.some((p) => model(p.k) === 'board');
  cur.current = { c, f, flat, over, xray, selected: sel, run, arrows, solo };
  const lab = lesson === undefined ? undefined : labs[lesson];
  const { theme, setTheme } = useTheme();
  const [answer, predict] = useState(-1),
    [stage, advance] = useState(0),
    [message, notify] = useState(''),
    [minimized, minimize] = useState(false),
    [overOpen, expand] = useState(false);
  const [done, completed] = useState(false);
  const samples = useRef<Frame[]>([]),
    loaded = useRef(false);
  useEffect(() => {
    if (solo || lab) return;
    try {
      let hash = location.hash.slice(1),
        index = new URLSearchParams(location.search).get('example');
      let saved = localStorage.getItem('voltbench');
      if (hash) origin.current = decode(hash);
      else if (index !== null && examples[+index])
        origin.current = examples[+index];
      else if (saved && location.pathname === '/bench')
        origin.current = parse(saved);
      set(origin.current);
    } catch {
      notify('Invalid circuit. Open a saved JSON file or start again.');
    }
    const hash = () => {
      try {
        origin.current = decode(location.hash.slice(1));
        set(origin.current);
        clear();
        notify('');
        restart((v) => v + 1);
      } catch {
        notify('Invalid circuit link');
      }
    };
    window.addEventListener('hashchange', hash);
    return () => window.removeEventListener('hashchange', hash);
  }, []);
  useEffect(() => {
    if (loaded.current && !solo && !lab)
      localStorage.setItem('voltbench', JSON.stringify(c));
    loaded.current = true;
  }, [c]);
  useEffect(() => {
    if (!lab || answer < 0 || !f || !lab.steps[stage] || !run) return;
    if (lab.steps[stage][1](f, c, done ? 'Complete' : xray ? 'Inside' : tool)) {
      let j = stage + 1;
      advance(j);
      completed(false);
      localStorage.setItem('lab' + lesson, String(j));
      if (lab.steps[j]?.[2]) {
        frame(undefined);
        edit(lab.steps[j][2]!);
        restart(reset + 1);
        clear();
      }
    }
  }, [f, answer, tool]);
  function resetAll() {
    edit(origin.current);
    clear();
    predict(-1);
    advance(0);
    play(!lab);
    restart(reset + 1);
    api.current?.reset();
    if (lab) localStorage.removeItem('lab' + lesson);
  }
  function activate(s: string) {
    clear();
    open(s);
    expand(false);
    show(false);
  }
  function flip(p: Item) {
    const swap = (a: string) =>
      a === p.id + '.0' ? p.id + '.1' : a === p.id + '.1' ? p.id + '.0' : a;
    edit({
      ...c,
      wires: c.wires.map((w) => ({ ...w, a: swap(w.a), b: swap(w.b) }))
    });
  }
  function choosePin(id: string) {
    return (
      <select
        value=""
        aria-label="Connect terminal"
        onChange={(e) => pin(id, e.target.value, true)}
      >
        <option value="">Choose terminal…</option>
        {c.parts.map((q) =>
          catalog[q.k].pins.map(
            (a, j) =>
              q.id + '.' + j !== id && (
                <option key={q.id + a} value={q.id + '.' + j}>
                  {q.id} · {a}
                </option>
              )
          )
        )}
      </select>
    );
  }
  function slider(
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    fn: (v: number) => void
  ) {
    return (
      <label className="slider">
        {label} <b>{+value.toFixed(4)}</b>
        <input
          type="range"
          {...{ value, min, max, step }}
          onChange={(e) => fn(+e.target.value)}
        />
      </label>
    );
  }
  function controls(p: Item) {
    let k = p.k,
      s = catalog[k],
      r = f?.readings[p.id],
      v = (v: number) => update(p, { v });
    return (
      <>
        {r && (
          <p>
            {fmt(r.v, 'V')} · {fmt(r.i, 'A')} · {fmt(r.v * r.i, 'W')}
          </p>
        )}
        {r?.warning && <p className="warn">{r.warning}</p>}
        {r?.failed && (
          <button
            className="primary"
            onClick={() => update(p, { repair: (p.repair || 0) + 1 })}
          >
            Repair {k === 'amp' || k === 'dmm' ? 'fuse' : ''}
          </button>
        )}
        {k === 'resistor' && (
          <select
            aria-label="Resistance"
            value={p.v}
            onChange={(e) => v(+e.target.value)}
          >
            {e12.map((a) => (
              <option value={a} key={a}>
                {fmt(a, 'Ω')}
              </option>
            ))}
          </select>
        )}
        {k === 'cap' && (
          <select
            aria-label="Capacitance"
            value={Math.round(p.v * 1e6)}
            onChange={(e) => v(+e.target.value / 1e6)}
          >
            {[10, 22, 47, 100, 220, 470, 1000, 2200].map((a) => (
              <option value={a} key={a}>
                {a} µF
              </option>
            ))}
          </select>
        )}
        {k === 'supply' && (
          <>
            {slider('Voltage (V)', p.v, 0, 15, 0.1, v)}
            {slider('Limit (A)', p.limit ?? 2, 0.01, 2, 0.01, (limit) =>
              update(p, { limit })
            )}
          </>
        )}
        {['pot', 'motor'].includes(k) &&
          slider(k === 'pot' ? 'Wiper' : 'Load', p.v, 0, 1, 0.01, v)}
        {k === 'motor' && (
          <button
            onClick={() => update(p, { spin: p.spin === 800 ? 801 : 800 })}
          >
            Spin by hand
          </button>
        )}
        {k === 'ldr' &&
          slider('Room light (%)', c.light ?? 50, 0, 100, 1, (light) =>
            edit({ ...c, light })
          )}
        {['clock', 'wave'].includes(k) &&
          slider('Frequency (Hz)', p.v, 0.5, k === 'clock' ? 1000 : 60, 0.5, v)}
        {k === 'clock' && (
          <div className="actions">
            <button onClick={() => play(!run)}>{run ? 'Pause' : 'Run'}</button>
            <button onClick={step}>Single step</button>
          </div>
        )}
        {['wave', 'dmm'].includes(k) && (
          <div className="tabs">
            {(k === 'wave' ? ['sine', 'square'] : ['V', 'A', 'Ω']).map(
              (mode, i) => (
                <button
                  key={mode}
                  className={
                    p.mode === mode || (!p.mode && !i) ? 'primary' : ''
                  }
                  onClick={() => update(p, { mode })}
                >
                  {mode}
                </button>
              )
            )}
          </div>
        )}
        {['nand', 'nor', 'not', 'and', 'or', 'xor'].includes(k) && (
          <label>
            Gate
            <select
              value={k}
              onChange={(e) => {
                let k = e.target.value;
                edit({
                  ...c,
                  parts: c.parts.map((q) => (q === p ? { ...q, k } : q)),
                  wires: c.wires.filter(
                    (w) => ![w.a, w.b].includes(p.id + '.2') || k !== 'not'
                  )
                });
              }}
            >
              {['nand', 'nor', 'and', 'or', 'xor', 'not'].map((k) => (
                <option value={k} key={k}>
                  {catalog[k].name}
                </option>
              ))}
            </select>
          </label>
        )}
        {k === 'button' && (
          <label>
            <input
              type="checkbox"
              checked={!!p.debounce}
              onChange={() => update(p, { debounce: !p.debounce })}
            />{' '}
            Debounce
          </label>
        )}
        {s.pins.length === 2 && s.inputs < 0 && (
          <button onClick={() => flip(p)}>Reverse leads</button>
        )}
        <div className="actions">
          {icon('Rotate', () => update(p, { r: p.r + 90 }), <RotateCw />)}
          {icon('Duplicate', () => add(p.k, p.x + 3, p.z, p), <Copy />)}
          {icon('Delete', remove, <Trash2 />)}
          {icon('X-ray part', () => see(xray ? '' : sel), <ScanLine />)}
          {icon('Graph part', () => open('Graph'), <ChartSpline />)}
        </div>
        {xray && (
          <p>{inside[k] || 'Inspect the terminals and conductive paths.'}</p>
        )}
        <hr />
        <h3>Connect</h3>
        {s.pins.map((label, i) => (
          <div className="row" key={i}>
            <button onClick={() => pin(sel + '.' + i)}>{label}</button>
            {choosePin(sel + '.' + i)}
          </div>
        ))}
        <a className="library" href={'/parts/' + k}>
          Part reference <ArrowUpRight />
        </a>
      </>
    );
  }
  const step = () => {
    play(false);
    worker.current?.postMessage({
      run: false,
      step: 1 / (c.parts.find((q) => q.k === 'clock')?.v || 100)
    });
  };
  function clear() {
    notify('');
    completed(false);
    expand(false);
    select('');
    setWi(-1);
    connect('');
    open('');
    see('');
  }
  function edit(a: Circuit) {
    past([...history.slice(-80), c]);
    next([]);
    set(a);
  }
  function update(p: Item, a: Partial<Item>) {
    edit({ ...c, parts: c.parts.map((q) => (q === p ? { ...p, ...a } : q)) });
  }
  function undo() {
    if (history.length) {
      clear();
      next([...future, c]);
      past(history.slice(0, -1));
      set(history.at(-1)!);
    }
  }
  function redo() {
    if (future.length) {
      clear();
      past([...history, c]);
      next(future.slice(0, -1));
      set(future.at(-1)!);
    }
  }
  function add(k: string, x = 0, z = 0, copy?: Item, insert = -1) {
    if (c.parts.length >= 100) {
      notify('This bench holds up to 100 parts.');
      return;
    }
    if (catalog[k].category === 'Meters' && x === 0 && z === 0) z = -1.64;
    let j = 1;
    while (c.parts.some((p) => p.id === catalog[k].ref + j)) j++;
    if (c.parts.some((p) => Math.hypot(p.x - x, p.z - z) < 2.7)) {
      searchSlot: for (let b of [-4.9, 4.9, 0, -9, 9, -14, 14])
        for (let a of [0, -5, 5, -10, 10, -15, 15])
          if (!c.parts.some((p) => Math.hypot(p.x - a, p.z - b) < 3.7)) {
            x = a;
            z = b;
            break searchSlot;
          }
    }
    let p = { ...(copy || item(k, '', x, z)), id: catalog[k].ref + j, x, z };
    let wires = c.wires;
    if (insert >= 0 && catalog[k].pins.length === 2) {
      const w = wires[insert];
      wires = [...wires];
      wires.splice(
        insert,
        1,
        { ...w, b: p.id + '.0' },
        { ...w, a: p.id + '.1' }
      );
    }
    edit({ ...c, parts: [...c.parts, p], wires });
    clear();
    select(p.id);
    show(false);
  }
  function choose(p: Item) {
    if (
      tool === 'Graph' &&
      !['switch', 'input', 'push', 'button', 'spdt'].includes(p.k)
    ) {
      select(p.id);
      return;
    }
    if (tool === 'X-ray') {
      clear();
      select(p.id);
      see(p.id);
      return;
    }
    clear();
    select(p.id);
    if (['switch', 'spdt', 'input', 'push', 'button'].includes(p.k))
      update(p, { on: !p.on });
    if (['push', 'button'].includes(p.k))
      setTimeout(
        () =>
          set((prev) => ({
            ...prev,
            parts: prev.parts.map((q) =>
              q.id === p.id ? { ...q, on: false } : q
            )
          })),
        180
      );
    if (solo) see(xray ? '' : p.id);
  }
  function remove() {
    edit({
      ...c,
      parts: c.parts.filter((p) => p !== active),
      wires: c.wires.filter(
        (w, i) => i !== wi && ![w.a, w.b].some((t) => t.split('.')[0] === sel)
      )
    });
    clear();
  }
  function pin(a: string, b?: string, branch = false) {
    if (!b && from) {
      b = a;
      a = from;
    }
    if (!b) {
      clear();
      connect(a);
      return;
    }
    const i = c.wires.findIndex((w) => w.a === a || w.b === a);
    if (
      a !== b &&
      !c.wires.some((w) => (w.a === a && w.b === b) || (w.b === a && w.a === b))
    ) {
      let wires = [...c.wires];
      if (i >= 0 && !from && !branch) {
        let w = wires[i];
        wires[i] = w.a === a ? { ...w, a: b } : { ...w, b };
      } else wires.push({ a, b, c: a.endsWith('.1') ? 1 : 0 });
      edit({ ...c, wires });
    }
    clear();
  }
  useEffect(() => {
    if (
      import.meta.env.DEV &&
      new URLSearchParams(location.search).has('thumbnail')
    ) {
      let load = (k: string) => {
        set({
          title: k,
          parts: [
            item(
              k,
              'T',
              0,
              0,
              undefined,
              k === 'pack' || k === 'aa' ? -40 : -24
            )
          ],
          wires: []
        });
        toggle([]);
      };
      Object.assign(window, { load });
      load('pack');
      return;
    }
    let w = (worker.current = new Worker(
      new URL('./worker.ts', import.meta.url),
      { type: 'module' }
    ));
    samples.current = [];
    w.onmessage = (e) => {
      const a = samples.current;
      a.push(e.data);
      while (a.length > 1 && a[0].time < e.data.time - 10) a.shift();
      frame(e.data);
    };
    const visibility = () =>
      w.postMessage({ run: cur.current.run && !document.hidden });
    document.addEventListener('visibilitychange', visibility);
    return () => {
      w.terminate();
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [reset]);
  useEffect(() => {
    worker.current?.postMessage({ c, run });
  }, [c, run, reset]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.target as HTMLElement).matches('input,select,textarea')) return;
      if (e.key === 'Escape') {
        clear();
        show(false);
      }
      if (e.altKey && e.key.startsWith('Arrow')) {
        e.preventDefault();
        api.current?.pan(
          40 * (Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')),
          40 * (Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp'))
        );
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (active || wire) remove();
      }
      if (e.metaKey || e.ctrlKey) {
        if (e.key === 'z') {
          e.preventDefault();
          if (e.shiftKey) redo();
          else undo();
        }
      }
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  let list = query
    ? keys.filter((k) =>
        (catalog[k].name + catalog[k].rating)
          .toLowerCase()
          .includes(query.toLowerCase())
      )
    : cat === 'Essentials'
      ? basics
      : keys.filter((k) => cat === 'All parts' || catalog[k].category === cat);
  const icon = (
    name: string,
    fn: () => void,
    svg: ReactNode,
    disabled = false
  ) => (
    <button title={name} aria-label={name} disabled={disabled} onClick={fn}>
      {svg}
    </button>
  );
  return (
    <div className={'app' + (solo ? ' solo' : '') + (lab ? ' guided' : '')}>
      {!solo && <Header action={activate} />}
      <main
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          let k = e.dataTransfer.getData('text/plain');
          if (!keys.includes(k)) return;
          let r = e.currentTarget.getBoundingClientRect(),
            q = api.current?.world(e.clientX - r.x, e.clientY - r.y);
          add(
            k,
            q?.x,
            q?.z,
            undefined,
            api.current?.hit(e.clientX - r.x, e.clientY - r.y)
          );
        }}
      >
        {!solo && (
          <h1 className="sr">{lab?.name || c.title} · interactive circuit</h1>
        )}
        <Scene
          press={(p, on) => {
            select(p.id);
            set((prev) => ({
              ...prev,
              parts: prev.parts.map((q) => (q.id === p.id ? { ...q, on } : q))
            }));
          }}
          spin={(p, v) =>
            update(p, { spin: Math.max(-1400, Math.min(v, 1400)) })
          }
          o={cur.current}
          api={api}
          iec={iec}
          choose={choose}
          pin={pin}
          move={(p, x, z) => update(p, { x, z })}
          wire={(i) => {
            clear();
            setWi(i);
          }}
        />
        {!solo && (
          <>
            <aside className={'panel tray ' + (tray ? 'shown' : '')}>
              <div className="row">
                <h2>Parts</h2>
                {icon(
                  'Search parts',
                  () => {
                    find(!finding);
                    search('');
                  },
                  finding ? <X /> : <Search />
                )}
                <button
                  className="mobile"
                  aria-label="Close tray"
                  onClick={() => show(false)}
                >
                  <X />
                </button>
              </div>
              {finding ? (
                <input
                  autoFocus
                  value={query}
                  placeholder="Find a part"
                  onChange={(e) => search(e.target.value)}
                />
              ) : (
                <label className="filter">
                  <select
                    aria-label="Parts category"
                    value={cat}
                    onChange={(e) => category(e.target.value)}
                  >
                    {[
                      'Essentials',
                      'All parts',
                      ...new Set(keys.map((k) => catalog[k].category))
                    ].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
              )}
              <div className="tiles">
                {list.map((k) => (
                  <button
                    title={catalog[k].rating}
                    key={k}
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData('text/plain', k)}
                    onClick={() => add(k)}
                  >
                    <img
                      draggable={false}
                      src={'/thumb/' + k + '.webp'}
                      alt=""
                    />
                    {catalog[k].name}
                  </button>
                ))}
                {!list.length && <p>No matching parts</p>}
              </div>
              <button className="library" onClick={() => activate('Library')}>
                <BookOpen /> Parts library <ChevronRight />
              </button>
            </aside>
            {!lab && (
              <div className="quick mobile">
                {[
                  'Current',
                  'Voltage',
                  'Heat',
                  'Values',
                  ...(logic ? ['Logic'] : [])
                ].map((name, i) => (
                  <button
                    key={name}
                    aria-pressed={over.includes(name)}
                    onClick={() =>
                      toggle(
                        over.includes(name)
                          ? over.filter((a) => a !== name)
                          : [...over, name]
                      )
                    }
                  >
                    {
                      [
                        <Activity />,
                        <Zap />,
                        <Thermometer />,
                        <Tags />,
                        <Binary />
                      ][i]
                    }
                    {name}
                  </button>
                ))}
              </div>
            )}
            <div className="panel views">
              {['3D View', 'Schematic'].map((n, j) => (
                <button
                  key={n}
                  className={flat === !!j ? 'primary' : ''}
                  onClick={() => view(!!j)}
                >
                  {j ? <CircuitBoard /> : <Box />}
                  {n}
                </button>
              ))}
            </div>
            <aside
              className={
                'panel overlays ' +
                (overOpen ? 'shown' : '') +
                (active || from || wire || tool ? ' covered' : '')
              }
            >
              <div className="row">
                <h2>Overlays</h2>
                {icon(
                  'Overlay settings',
                  () => activate('Settings'),
                  <SlidersHorizontal />
                )}
              </div>
              {[
                'Current',
                'Voltage',
                'Heat',
                'Values',
                ...(logic ? ['Logic'] : [])
              ].map((name, j) => {
                let on = over.includes(name);
                return (
                  <button
                    key={name}
                    role="switch"
                    aria-checked={on}
                    onClick={() =>
                      toggle(
                        on ? over.filter((a) => a !== name) : [...over, name]
                      )
                    }
                  >
                    {
                      [
                        <Activity />,
                        <Zap />,
                        <Thermometer />,
                        <Tags />,
                        <Binary />
                      ][j]
                    }
                    {name}
                    <i />
                  </button>
                );
              })}
              {over.includes('Voltage') && f && (
                <div className="legend">
                  {fmt(Math.min(...Object.values(f.volts)), 'V')} —{' '}
                  {fmt(Math.max(...Object.values(f.volts)), 'V')}
                </div>
              )}
              {over.includes('Logic') && (
                <small>Red H · Blue L · Amber ? · Gray Z</small>
              )}
              <hr />
              <button onClick={() => activate('X-ray')}>
                <ScanLine />
                X-ray
                <ChevronRight />
              </button>
              <button onClick={() => activate('Graph')}>
                <ChartSpline />
                Graph
                <ChevronRight />
              </button>
            </aside>
            <div className="panel transport">
              {icon(
                run ? 'Pause' : 'Run',
                () => {
                  if (!lab || answer >= 0) play(!run);
                },
                run ? (
                  <Pause fill="currentColor" />
                ) : (
                  <Play fill="currentColor" />
                )
              )}
              <b>{run ? 'Running' : 'Paused'}</b>
              {icon('Reset circuit', resetAll, <RotateCcw />)}
              <em />
              {icon('Undo', undo, <Undo2 />, !history.length)}
              {icon('Redo', redo, <Redo2 />, !future.length)}
              <em />
              {icon('Circuit menu', () => activate('Circuit'), <FolderOpen />)}
            </div>
            <button
              className="mobile add primary"
              onClick={() => {
                clear();
                minimize(true);
                show(true);
              }}
            >
              <Plus /> Parts
            </button>
            <div className="panel camera">
              {icon('Zoom out', () => api.current?.zoom(0.83), <Minus />)}
              {icon('Zoom in', () => api.current?.zoom(1.2), <Plus />)}
              <em />
              {icon('Fit view', () => api.current?.reset(), <Scan />)}
            </div>
            <a
              className="by"
              target="_blank"
              rel="noreferrer"
              href="https://layerwise.app"
            >
              Powered by Layerwise
            </a>
          </>
        )}
        {solo && xray && (
          <div className="cutlabel">
            {inside[c.parts[0].k] || catalog[c.parts[0].k].rating}
          </div>
        )}
        {solo && (
          <button
            className="panel scan"
            onClick={() => see(xray ? '' : c.parts[0].id)}
          >
            <ScanLine />
            {xray ? 'Exterior' : 'X-ray'}
          </button>
        )}
        {f?.error && <div className="error">{f.error}</div>}
        {message && (
          <button className="error" onClick={() => notify('')}>
            {message}
            <X />
          </button>
        )}
        {!solo && !c.parts.length && (
          <div className="loading">Choose a part to begin</div>
        )}
        {!solo && (
          <button
            className="mobile layers panel"
            title="Overlays"
            onClick={() => {
              clear();
              expand(!overOpen);
            }}
          >
            <SlidersHorizontal />
          </button>
        )}
        {lab && (
          <aside className={'panel lab ' + (minimized ? 'mini' : '')}>
            <div className="row">
              <h2>{lab.name}</h2>
              {icon(
                'Lab steps',
                () => minimize(!minimized),
                minimized ? <Plus /> : <Minus />
              )}
            </div>
            {!minimized && (
              <>
                <p>{lab.goal}</p>
                {answer < 0 ? (
                  <>
                    <strong>{lab.question}</strong>
                    {lab.choices.map((a, j) => (
                      <button
                        key={j}
                        onClick={() => {
                          predict(j);
                          play(true);
                        }}
                      >
                        {a} <ChevronRight />
                      </button>
                    ))}
                  </>
                ) : (
                  <>
                    <p>
                      {answer === lab.answer
                        ? 'Correct. '
                        : 'Prediction checked. '}
                      {lab.why}
                    </p>
                    {lab.steps.map(([t], i) => (
                      <p className={i === stage ? 'now' : ''} key={t}>
                        {i < stage ? '✓' : i + 1 + '.'} {t}
                      </p>
                    ))}
                    {stage === lab.steps.length && (
                      <a href="/labs">Completed · All labs →</a>
                    )}
                  </>
                )}
                <button onClick={resetAll}>
                  <RotateCcw />
                  Reset lab
                </button>
              </>
            )}
          </aside>
        )}
        {!solo && (active || tool || from || wire) && (
          <aside
            className={'panel inspector ' + (tool === 'Graph' ? 'wide' : '')}
          >
            <div className="row">
              <h2>
                {tool ||
                  (from
                    ? 'Connect ' + from
                    : active
                      ? catalog[active.k].name + ' ' + sel
                      : 'Wire')}
              </h2>
              {icon('Close', clear, <X />)}
            </div>
            {!tool && active && controls(active)}
            {wire && (
              <>
                <label>
                  Insert in series
                  <select
                    value=""
                    onChange={(e) => add(e.target.value, 0, 0, undefined, wi)}
                  >
                    <option value="">Choose a part…</option>
                    {keys
                      .filter(
                        (k) =>
                          catalog[k].pins.length === 2 && catalog[k].inputs < 0
                      )
                      .map((k) => (
                        <option key={k} value={k}>
                          {catalog[k].name}
                        </option>
                      ))}
                  </select>
                </label>
                <p>
                  {wire.a} → {wire.b}
                </p>
                <div className="actions">
                  {C.leads.map((color, i) => (
                    <button
                      key={i}
                      title={'Lead ' + i}
                      style={{ background: color, width: 32, height: 32 }}
                      onClick={() =>
                        edit({
                          ...c,
                          wires: c.wires.map((w) =>
                            w === wire ? { ...w, c: i } : w
                          )
                        })
                      }
                    />
                  ))}
                </div>
                {[wire.a, wire.b].map((a) => (
                  <button
                    key={a}
                    onClick={() => {
                      setWi(-1);
                      connect(a === wire.a ? wire.b : wire.a);
                      edit({ ...c, wires: c.wires.filter((w) => w !== wire) });
                    }}
                  >
                    Reconnect {a}
                  </button>
                ))}
                <button onClick={remove}>Remove wire</button>
              </>
            )}
            {from && (
              <>
                <p>
                  Choose the other end. Tap a terminal to add a branch or drag
                  an attached end to move it.
                </p>
                {choosePin(from)}
              </>
            )}
            {tool === 'X-ray' && (
              <>
                <p>Select a part on the mat or below.</p>
                {c.parts.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      clear();
                      select(p.id);
                      see(p.id);
                    }}
                  >
                    <ScanLine />
                    {p.id} · {catalog[p.k].name}
                  </button>
                ))}
              </>
            )}
            {tool === 'Graph' && (
              <>
                <Graph
                  {...{ c, f, active, select, run, play, step }}
                  history={samples.current}
                  watch={(watch) => worker.current?.postMessage({ watch })}
                />
                <button onClick={() => activate('Truth table')}>
                  <Table2 /> Truth table
                </button>
              </>
            )}
            {tool === 'Truth table' && (
              <Truth
                {...{ c, f, set, play }}
                onComplete={() => completed(true)}
              />
            )}
            {tool === 'Library' && (
              <>
                {[
                  'Essentials',
                  ...new Set(keys.map((k) => catalog[k].category))
                ].map((t) => (
                  <button
                    key={t}
                    onClick={() => {
                      category(t);
                      search('');
                      find(false);
                      show(true);
                      clear();
                    }}
                  >
                    {t}
                    <ChevronRight />
                  </button>
                ))}
                <hr />
                <a href="/parts">
                  Browse all references <ArrowUpRight />
                </a>
              </>
            )}
            {tool === 'Settings' && (
              <>
                {[
                  [
                    'Light theme',
                    theme === 'light',
                    () => setTheme(theme === 'light' ? 'dark' : 'light')
                  ],
                  ['Conventional arrows', arrows, () => direction(!arrows)],
                  ['IEC symbols', iec, () => standard(!iec)],
                  [
                    'Ideal meters',
                    !!c.ideal,
                    () => edit({ ...c, ideal: !c.ideal })
                  ],
                  [
                    'Battery drain ×100',
                    !!c.drain,
                    () => edit({ ...c, drain: c.drain ? 0 : 100 })
                  ]
                ].map(([name, on, fn]) => (
                  <label key={String(name)}>
                    <input
                      type="checkbox"
                      checked={!!on}
                      onChange={fn as () => void}
                    />
                    {String(name)}
                  </label>
                ))}
                {slider('Room light (%)', c.light ?? 50, 0, 100, 1, (light) =>
                  edit({ ...c, light })
                )}
                <p>
                  Electrons move opposite to conventional current. Real
                  electrons in a wire may drift only about 0.1 mm/s. Dots show
                  current at schematic speed.
                </p>
                <p>
                  Drag the mat to orbit. Shift-drag to pan. Scroll to zoom. Use
                  arrow keys to move a part. Alt + arrows pan the view.
                </p>
                <div className="actions">
                  {icon(
                    'Orbit left',
                    () => api.current?.orbit(-55, 0),
                    <RotateCcw />
                  )}
                  {icon(
                    'Orbit right',
                    () => api.current?.orbit(55, 0),
                    <RotateCw />
                  )}
                </div>
                <a href="/about">About Voltbench</a>
                <a href="/credits">Credits</a>
              </>
            )}
            {tool === 'Circuit' && (
              <>
                <p>{c.title}</p>
                <button
                  onClick={() => {
                    edit({ title: 'New circuit', parts: [], wires: [] });
                    clear();
                  }}
                >
                  New circuit
                </button>
                <button onClick={() => activate('Share')}>Save & import</button>
                <button onClick={() => activate('Truth table')}>
                  Truth table
                </button>
                <a href="/gallery">Example circuits</a>
                <a href="/about">How to use the bench</a>
              </>
            )}
            {tool === 'Share' && (
              <>
                <p>
                  Edits save on this device. Share a snapshot of the layout and
                  settings.
                </p>
                <button
                  className="primary"
                  onClick={async () => {
                    let url = location.origin + '/bench#' + encode(c);
                    try {
                      await navigator.clipboard.writeText(url);
                      notify('Link copied');
                    } catch {
                      window.prompt('Copy circuit link', url);
                    }
                  }}
                >
                  <Link2 />
                  Copy link
                </button>
                <a
                  download="voltbench.json"
                  href={'data:application/json,' + encode(c)}
                >
                  <Download /> Export JSON
                </a>
                <label>
                  <Upload /> Import JSON
                  <input
                    type="file"
                    accept=".json"
                    onChange={async (e) => {
                      let file = e.target.files?.[0];
                      if (file)
                        try {
                          edit(parse(await file.text()));
                          clear();
                        } catch {
                          notify('Invalid circuit file');
                        }
                    }}
                  />
                </label>
              </>
            )}
          </aside>
        )}
      </main>
    </div>
  );
}
const inside: Record<string, string> = {
  pack: 'Two rechargeable cells in a holder.',
  aa: 'Zinc anode · separator · manganese dioxide cathode',
  bulb: 'Tungsten coil and support wires. The filament cools as current falls.',
  motor:
    'Permanent magnets flank copper windings. Brushes touch the split commutator.',
  diode: 'P and N regions surround a bias-dependent depletion layer.',
  npn: 'Electrons cross a thin P base between N regions.',
  nand: 'Parallel P-channel pair above a series N-channel pair. Green devices conduct.',
  not: 'Complementary transistor pair. Green marks conduction.'
};
