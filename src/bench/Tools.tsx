import { useEffect, useState, useRef } from 'react';
import { catalog, fmt, model, shown, type Circuit, type Item } from './config';
import { junction, type Frame } from './engine';
export function trace(p: Item) {
  let k = p.k,
    m = model(k);
  let end =
    m === 'bulb'
      ? p.v
      : k === 'diode'
        ? 1
        : m === 'led'
          ? p.v + 0.15
          : m === 'npn'
            ? 0.74
            : 5;
  return Array.from({ length: 121 }, (_, j) => {
    let x = (end * j) / 120;
    let i =
      m === 'bulb'
        ? catalog[k].max * (x / end) ** 0.55
        : k === 'resistor'
          ? x / p.v
          : m === 'npn'
            ? (k === 'npn' ? 6.734e-15 : 1.41e-15) * Math.expm1(x / 0.025865)
            : junction(k, x).i;
    return [x, i];
  });
}
// Scope traces: up to four channels, each a part's voltage or current.
const palette = [
  ['#81e7ff', 'cyan'],
  ['#ffce57', 'gold'],
  ['#ff8fb8', 'pink'],
  ['#9cf07c', 'green']
];
const windows = [0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10];
export function Graph({
  c,
  f,
  active,
  select,
  run,
  play,
  step,
  history,
  data,
  listen,
  watch
}: {
  watch: (w: number[]) => void;
  listen: (channels: string[], every: number) => void;
  c: Circuit;
  f?: Frame;
  active?: Item;
  select: (s: string) => void;
  run: boolean;
  play: (b: boolean) => void;
  step: () => void;
  history: Frame[];
  data: Record<string, number[][]>;
}) {
  const [mode, set] = useState('Scope'),
    [wires, show] = useState([0]),
    // Traces follow the selected part until the circuit names its own or
    // they are edited here.
    [own, choose] = useState<string[] | null>(c.scope ?? null),
    [manual, pick] = useState(0),
    [auto, fit] = useState(10);
  let p = active || c.parts[0],
    curve = mode === 'I–V',
    digital = mode === 'Logic analyzer';
  const ids = new Set(c.parts.map((q) => q.id)),
    channels = (own ?? (p ? [p.id + '.v', p.id + '.i'] : [])).filter((k) =>
      ids.has(k.split('.')[0])
    ),
    span = manual || auto;
  useEffect(() => choose(c.scope ?? null), [c.scope?.join()]);
  useEffect(() => {
    watch(mode === 'Logic analyzer' ? wires : []);
    return () => watch([]);
  }, [mode, wires]);
  useEffect(() => {
    listen(mode === 'Scope' ? channels : [], span / 320);
  }, [mode, channels.join(), span]);
  useEffect(() => () => listen([], 0), []);
  // Auto: about four periods of the fastest signal on screen.
  useEffect(() => {
    const ps = channels.map((k) => f?.periods?.[k] || 0).filter((t) => t > 0),
      want = ps.length
        ? Math.min(10, Math.max(0.004, 4 * Math.min(...ps)))
        : 10;
    if (Math.abs(want - auto) > auto * 0.15) fit(want);
  }, [f]);
  const ticks = Math.min(
    10,
    6 / (c.parts.find((p) => p.k === 'clock')?.v || 0.6)
  );
  function timing(id: string) {
    let t = f?.time || 0;
    let data = history
      .filter((q) => q.time >= t - ticks - 0.1)
      .flatMap(
        (q) => q.edges?.[id] || [[q.time, q.states[id] === 'High' ? 1 : 0]]
      );
    return (
      data
        .map(
          ([u, n], i) =>
            (i ? 'H' : 'M') +
            (320 + (320 * (u - t)) / ticks) +
            (i ? 'V' : ' ') +
            (30 - 25 * n)
        )
        .join(' ') + 'H320'
    );
  }
  if (!p) return <p>Add a part to plot it.</p>;
  const kind = (k: string) => c.parts.find((q) => q.id === k.split('.')[0])!.k,
    unit = (k: string) => (k.endsWith('.i') ? 'A' : 'V');
  // Sources plot the current they deliver, like every other readout.
  const sign = (k: string) =>
    unit(k) === 'A' && catalog[kind(k)].category === 'Sources' ? -1 : 1;
  const now = f?.time || 0,
    from = now - span,
    lines = channels.map((k) => {
      const a = (data[k] || []).filter(([t]) => t >= from - span / 320),
        every = Math.max(1, Math.ceil(a.length / 640));
      return a
        .filter((_, i) => i % every === 0 || i === a.length - 1)
        .map(([t, v]) => [t, sign(k) * v]);
    });
  const range = (u: string) =>
    Math.max(
      u === 'A' ? 1e-6 : 1e-3,
      ...channels.flatMap((k, j) =>
        unit(k) === u ? lines[j].map((a) => Math.abs(a[1])) : []
      )
    );
  const units = [...new Set(channels.map(unit))];
  const curvePath = () => {
    let points = trace(p),
      mx = Math.max(1e-9, ...points.map((a) => Math.abs(a[0]))),
      my = Math.max(1e-9, ...points.map((a) => Math.abs(a[1])));
    return points
      .map(([x, y]) => [(x / mx) * 320, 174 - (156 * y) / my].join(','))
      .join(' ');
  };
  const edit = (j: number, k?: string) => {
    const next = channels.slice();
    if (k === undefined) next.splice(j, 1);
    else next[j] = k;
    choose(next);
  };
  const name = (q: Item) => q.id + ' · ' + catalog[q.k].name;
  return (
    <>
      <div className="tabs">
        {['Scope', 'I–V', 'Logic analyzer'].map((v) => (
          <button
            className={mode === v ? 'primary' : ''}
            key={v}
            onClick={() => set(v)}
          >
            {v}
          </button>
        ))}
      </div>
      {digital ? (
        <>
          <p>Window · {fmt(ticks, 's')}</p>
          {c.wires.map((w, j) => (
            <label key={j}>
              <input
                type="checkbox"
                checked={wires.includes(j)}
                disabled={!wires.includes(j) && wires.length >= 8}
                onChange={() =>
                  show(
                    wires.includes(j)
                      ? wires.filter((i) => j !== i)
                      : [...wires, j]
                  )
                }
              />
              {w.a} → {w.b}
            </label>
          ))}
          {wires.map(
            (j) =>
              c.wires[j] && (
                <div key={j}>
                  {c.wires[j].a}
                  <svg className="graph" viewBox="0 0 320 36">
                    <path
                      d={timing(c.wires[j].a)}
                      stroke="#65ddb9"
                      fill="none"
                    />
                  </svg>
                </div>
              )
          )}
        </>
      ) : curve ? (
        <>
          <select
            value={p.id}
            aria-label="Graph part"
            onChange={(e) => select(e.target.value)}
          >
            {c.parts.map((q) => (
              <option key={q.id} value={q.id}>
                {name(q)}
              </option>
            ))}
          </select>
          {!['resistor', 'npn', 'bulb', 'diode', 'led'].includes(model(p.k)) ? (
            <p>Choose a resistor, bulb, diode, LED or transistor.</p>
          ) : (
            <>
              <svg viewBox="0 0 320 180" className="graph">
                <polyline
                  points={curvePath()}
                  strokeWidth="2"
                  fill="none"
                  stroke="#ffce57"
                />
              </svg>
              <p>
                {'0 → ' +
                  fmt(Math.max(...trace(p).map((a) => a[0])), 'V') +
                  (model(p.k) === 'npn' ? ' |VBE|' : '') +
                  ' · peak ' +
                  fmt(Math.max(...trace(p).map((a) => Math.abs(a[1]))), 'A')}
              </p>
            </>
          )}
        </>
      ) : (
        <>
          <div className="traces">
            {channels.map((k, j) => {
              const [id, q] = k.split('.');
              return (
                <div className="trace" key={j}>
                  <i style={{ background: palette[j][0] }} />
                  <select
                    value={id}
                    aria-label={j ? 'Trace ' + (j + 1) + ' part' : 'Graph part'}
                    onChange={(e) =>
                      own
                        ? edit(j, e.target.value + '.' + q)
                        : select(e.target.value)
                    }
                  >
                    {c.parts.map((q) => (
                      <option key={q.id} value={q.id}>
                        {name(q)}
                      </option>
                    ))}
                  </select>
                  <select
                    value={q}
                    aria-label={'Trace ' + (j + 1) + ' quantity'}
                    onChange={(e) => edit(j, id + '.' + e.target.value)}
                  >
                    <option value="v">Voltage</option>
                    <option value="i">Current</option>
                  </select>
                  {channels.length > 1 && (
                    <button
                      aria-label={'Remove trace ' + (j + 1)}
                      onClick={() => edit(j)}
                    >
                      ×
                    </button>
                  )}
                </div>
              );
            })}
            <div className="scopebar">
              {channels.length < 4 && (
                <button
                  onClick={() =>
                    choose([
                      ...channels,
                      (c.parts.find((q) => !channels.includes(q.id + '.v'))
                        ?.id || p.id) + '.v'
                    ])
                  }
                >
                  Add trace
                </button>
              )}
              <label className="window">
                Time
                <select
                  value={manual}
                  aria-label="Time window"
                  onChange={(e) => pick(+e.target.value)}
                >
                  <option value={0}>Auto · {fmt(auto, 's')}</option>
                  {windows.map((w) => (
                    <option key={w} value={w}>
                      {fmt(w, 's')}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <svg viewBox="0 0 320 180" className="graph">
            <line x1="0" x2="320" y1="90" y2="90" className="axis" />
            {lines.map((a, j) => (
              <polyline
                key={j}
                points={a
                  .map(([t, v]) =>
                    [
                      ((t - from) / span) * 320,
                      90 - (78 * v) / range(unit(channels[j]))
                    ].join(',')
                  )
                  .join(' ')}
                strokeWidth="2"
                fill="none"
                stroke={palette[j][0]}
              />
            ))}
          </svg>
          <p>
            −{fmt(span, 's')} → now ·{' '}
            {units.map((u) => '±' + fmt(range(u), u)).join(' / ')}
          </p>
          <p>
            {channels.map((k, j) => {
              const [id, q] = k.split('.'),
                r = shown(kind(k), f?.readings[id]);
              return (
                <span key={k + j}>
                  {j > 0 && <br />}
                  {id} {q === 'i' ? 'current' : 'voltage'} ({palette[j][1]}){' '}
                  {fmt(q === 'i' ? r.i : r.v, unit(k))}
                </span>
              );
            })}
          </p>
        </>
      )}
      {!curve && (
        <div className="actions">
          <button className="primary" onClick={() => play(!run)}>
            {run ? 'Pause' : 'Run'}
          </button>
          <button onClick={step}>Single step</button>
        </div>
      )}
    </>
  );
}
export function Truth({
  c,
  f,
  set,
  play,
  onComplete
}: {
  onComplete: () => void;
  c: Circuit;
  f?: Frame;
  set: (c: Circuit) => void;
  play: (x: boolean) => void;
}) {
  let switches = c.parts.filter((p) =>
    ['switch', 'input', 'spdt'].includes(p.k)
  );
  const [ins, inputs] = useState(switches.slice(0, 4).map((p) => p.id)),
    [outs, outputs] = useState(
      c.parts
        .filter((p) => catalog[p.k].inputs > 0 || p.k === 'probe')
        .map((p) => p.id)
    ),
    [rows, fill] = useState<string[][]>([]),
    [idx, advance] = useState(-1);
  const live = useRef(f);
  live.current = f;
  useEffect(() => {
    if (idx < 0) return;
    let bits = ins.map((_, j) => String((idx >> (ins.length - 1 - j)) & 1));
    set({
      ...c,
      parts: c.parts.map((p) =>
        ins.includes(p.id) ? { ...p, on: bits[ins.indexOf(p.id)] === '1' } : p
      )
    });
    let timer = setTimeout(() => {
      fill([
        ...rows,
        [
          ...bits,
          ...outs.map((id) => {
            let v = live.current?.readings[id]?.v || 0;
            return v > 3.5 ? '1' : v < 1.5 ? '0' : '?';
          })
        ]
      ]);
      if (idx + 1 === 2 ** ins.length) onComplete();
      advance(idx + 1 < 2 ** ins.length ? idx + 1 : -1);
    }, 260);
    return () => clearTimeout(timer);
  }, [idx]);
  return (
    <>
      <p>Inputs · up to four</p>
      {switches.map(({ id }) => (
        <label key={id}>
          <input
            type="checkbox"
            checked={ins.includes(id)}
            onChange={() =>
              inputs(
                ins.includes(id)
                  ? ins.filter((i) => i !== id)
                  : [...ins, id].slice(-4)
              )
            }
          />
          {id}
        </label>
      ))}
      <p>Outputs · first output pin or probe</p>
      {c.parts
        .filter((p) => catalog[p.k].inputs > 0 || p.k === 'probe')
        .map(({ id }) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={outs.includes(id)}
              onChange={() =>
                outputs(
                  outs.includes(id)
                    ? outs.filter((i) => i !== id)
                    : [...outs, id]
                )
              }
            />
            {id}
          </label>
        ))}
      <button
        className="primary"
        disabled={!ins.length || !outs.length || idx !== -1}
        onClick={() => {
          play(true);
          fill([]);
          advance(0);
        }}
      >
        Run combinations
      </button>
      <table>
        <tbody>
          {[[...ins, ...outs], ...rows].map((r, i) => (
            <tr key={i}>
              {r.map((x, j) => (
                <td key={j}>{x}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
