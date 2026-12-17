import { useEffect, useState, useRef } from 'react';
import { catalog, fmt, model, type Circuit, type Item } from './config';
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
export function Graph({
  c,
  f,
  active,
  select,
  run,
  play,
  step,
  history,
  watch
}: {
  watch: (w: number[]) => void;
  c: Circuit;
  f?: Frame;
  active?: Item;
  select: (s: string) => void;
  run: boolean;
  play: (b: boolean) => void;
  step: () => void;
  history: Frame[];
}) {
  const [mode, set] = useState('Scope'),
    [wires, show] = useState([0]);
  let p = active || c.parts[0],
    reading = f?.readings[p?.id],
    curve = mode === 'I–V',
    digital = mode === 'Logic analyzer';
  useEffect(() => {
    watch(mode === 'Logic analyzer' ? wires : []);
    return () => watch([]);
  }, [mode, wires]);
  const span = Math.min(
    10,
    6 / (c.parts.find((p) => p.k === 'clock')?.v || 0.6)
  );
  function timing(id: string) {
    let t = f?.time || 0;
    let data = history
      .filter((q) => q.time >= t - span - 0.1)
      .flatMap(
        (q) => q.edges?.[id] || [[q.time, q.states[id] === 'High' ? 1 : 0]]
      );
    return (
      data
        .map(
          ([u, n], i) =>
            (i ? 'H' : 'M') +
            (320 + (320 * (u - t)) / span) +
            (i ? 'V' : ' ') +
            (30 - 25 * n)
        )
        .join(' ') + 'H320'
    );
  }
  if (!p) return <p>Add a part to plot it.</p>;
  let points = curve
    ? trace(p)
    : history.map((q) => [
        q.time - (f?.time || 0) + 10,
        q.readings[p.id]?.i || 0,
        q.readings[p.id]?.v || 0
      ]);
  let range = (j: number) =>
    Math.max(1e-9, ...points.map((a) => Math.abs(a[j])));
  const path = (j: number) => {
    let mx = curve ? range(0) : 10,
      my = range(j);
    return points
      .map(([x, ...a]) =>
        [
          (x / mx) * 320,
          curve ? 174 - (156 * a[j - 1]) / my : 90 - (78 * a[j - 1]) / my
        ].join(',')
      )
      .join(' ');
  };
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
          <p>Window · {fmt(span, 's')}</p>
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
      ) : (
        <>
          <select
            value={p.id}
            aria-label="Graph part"
            onChange={(e) => select(e.target.value)}
          >
            {c.parts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.id} · {catalog[p.k].name}
              </option>
            ))}
          </select>
          {curve &&
          !['resistor', 'npn', 'bulb', 'diode', 'led'].includes(model(p.k)) ? (
            <p>Choose a resistor, bulb, diode, LED or transistor.</p>
          ) : (
            <>
              <svg viewBox="0 0 320 180" className="graph">
                {[1, 2].slice(0, curve ? 1 : 2).map((j) => (
                  <polyline
                    key={j}
                    points={path(j)}
                    strokeWidth="2"
                    fill="none"
                    stroke={j === 1 ? '#ffce57' : '#81e7ff'}
                  />
                ))}
              </svg>
              <p>
                {curve
                  ? '0 → ' +
                    fmt(range(0), 'V') +
                    (model(p.k) === 'npn' ? ' |VBE|' : '') +
                    ' · peak ' +
                    fmt(range(1), 'A')
                  : '−10 s → now · ±' +
                    fmt(range(2), 'V') +
                    ' / ±' +
                    fmt(range(1), 'A')}
              </p>
              {reading && !curve && (
                <p>
                  Voltage (cyan) {fmt(reading.v, 'V')}
                  <br />
                  Current (gold) {fmt(reading.i, 'A')}
                </p>
              )}
            </>
          )}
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
