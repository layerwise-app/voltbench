import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  catalog,
  model,
  fmt,
  fixed,
  footprint,
  resolve,
  shown,
  type Item
} from './config';
import type { Options, start } from './render';
import { extent, sheet, without } from './schematic';
import { markup } from './sketch';
import { rpmLabel } from './spin';
import { grab } from './wiring';
// The 3D fan stands still under reduced motion, so its label claims no slowdown.
const reduced =
  typeof matchMedia !== 'undefined' &&
  matchMedia('(prefers-reduced-motion: reduce)').matches;
export type View = Awaited<ReturnType<typeof start>>;

// Synthetic pointers (automation, some assistive tools) have no active
// pointer to capture; the drag still works without capture.
const capture = (e: React.PointerEvent<HTMLElement>) => {
  try {
    e.currentTarget.setPointerCapture(e.pointerId);
  } catch {
    /* nothing to capture */
  }
};
export function Scene({
  o,
  api,
  iec = false,
  choose,
  move,
  pin,
  from,
  hold,
  wire,
  spin,
  press
}: {
  o: Options;
  api: RefObject<View | null>;
  iec?: boolean;
  choose: (p: Item) => void;
  move: (p: Item, x: number, z: number) => void;
  pin: (a: string, b?: string) => void;
  // The first terminal chosen for a new wire.
  from: string;
  // Tells the bench which terminal's wire end is in the air.
  hold: (pin: string) => void;
  wire: (i: number) => void;
  spin: (p: Item, v: number) => void;
  press: (p: Item, on: boolean) => void;
}) {
  let canvas = useRef<HTMLCanvasElement>(null),
    live = useRef(o),
    [status, ready] = useState('Loading bench…'),
    [line, setLine] = useState<number[]>();
  live.current = o;
  useEffect(() => {
    let off = false;
    import('./render')
      .then(async (m) => {
        if (off) return;
        let v = await m.start(canvas.current!, () => live.current, ready);
        if (off) v.dispose();
        else api.current = v;
      })
      .catch((e) => {
        console.error(e);
        ready('3D unavailable · check graphics support');
      });
    return () => {
      off = true;
      api.current?.dispose();
      api.current = null;
    };
  }, []);
  const drag = useRef<
    | {
        a: number;
        b: number;
        x: number;
        z: number;
        p?: Item;
        id?: string;
        pan: boolean;
        lifted?: boolean;
      }
    | undefined
  >(undefined);
  const touches = useRef(new Map<number, number[]>()),
    pinch = useRef(0);
  // The schematic sheet, drawn once per circuit and kept in step with the
  // camera by the renderer.
  const drawing = !o.flat
      ? undefined
      : o.lift
        ? without(sheet(o.c), o.lift.i)
        : sheet(o.c),
    art = useMemo(() => (drawing ? markup(drawing, iec) : ''), [drawing, iec]);
  const spot = (p: Item) => drawing?.places.get(p.id);
  function letGo() {
    if (!drag.current?.lifted) return;
    hold('');
    api.current?.release();
  }
  function coords(e: React.PointerEvent) {
    const r = canvas.current!.getBoundingClientRect();
    return [e.clientX - r.x, e.clientY - r.y] as const;
  }
  return (
    <div
      className={
        'scene ' +
        (o.flat ? 'flat ' : '') +
        (o.c.parts.length > 5 ? 'crowded' : '')
      }
      onContextMenu={(e) => e.preventDefault()}
      onWheel={(e) => api.current?.zoom(Math.exp(-e.deltaY * 0.0012))}
      onPointerDown={(e) => {
        let el = (e.target as HTMLElement).closest<HTMLElement>(
          '[data-item],[data-pin]'
        );
        const [a, b] = coords(e);
        touches.current.set(e.pointerId, [a, b]);
        if (touches.current.size === 2) {
          let [[x, y]] = touches.current.values();
          pinch.current = Math.hypot(x - a, y - b);
          letGo();
          drag.current = undefined;
          setLine(undefined);
          capture(e);
          return;
        }
        drag.current = {
          a,
          b,
          x: a,
          z: b,
          p: o.c.parts.find((p) => p.id === el?.dataset.item),
          id: el?.dataset.pin,
          pan: e.shiftKey || e.button > 0
        };
        if (drag.current.p && ['push', 'button'].includes(drag.current.p.k))
          press(drag.current.p, true);
        capture(e);
      }}
      onPointerMove={(e) => {
        if (touches.current.size === 2) {
          let [[x, y], [u, v]] = touches.current.values();
          touches.current.set(e.pointerId, [...coords(e)]);
          let [[a, b], [m, n]] = touches.current.values(),
            r = Math.hypot(a - m, b - n);
          api.current?.zoom(r / Math.max(pinch.current, 1));
          api.current?.pan((a + m - x - u) / 2, (b + n - y - v) / 2);
          pinch.current = r;
          return;
        }

        let d = drag.current;
        if (!d || !api.current) return;
        const [a, b] = coords(e);
        // A connected wire comes along itself; only a new one is sketched.
        const lift = d.id ? grab(o.c, d.id, from) : undefined;
        if (d.id && lift) {
          if (!d.lifted && Math.hypot(a - d.a, b - d.b) >= 6) {
            d.lifted = true;
            hold(d.id);
          }
          if (d.lifted) api.current.hold(lift, a, b);
        } else if (d.id) setLine([d.a, d.b, a, b]);
        else if (d.p && !o.solo) {
          if (Math.hypot(a - d.a, b - d.b) > 5) setLine([a, b, a, b]);
        } else if (d.pan || o.flat) api.current.pan(a - d.x, b - d.z);
        else api.current.orbit(a - d.x, b - d.z);
        d.x = a;
        d.z = b;
      }}
      onPointerCancel={() => {
        touches.current.clear();
        letGo();
        drag.current = undefined;
        setLine(undefined);
      }}
      onPointerUp={(e) => {
        touches.current.delete(e.pointerId);
        let d = drag.current;
        letGo();
        drag.current = undefined;
        setLine(undefined);
        if (!d || !api.current) return;
        let [a, b] = coords(e),
          tap = Math.hypot(a - d.a, b - d.b) < 6;
        if (d.id) {
          let distance = 25,
            hit: string | undefined;
          if (!tap)
            for (let n of e.currentTarget.querySelectorAll<HTMLElement>(
              '[data-pin]'
            )) {
              let r = n.getBoundingClientRect(),
                d2 = Math.hypot(
                  r.x + r.width / 2 - e.clientX,
                  r.y + r.height / 2 - e.clientY
                );
              if (d2 < distance && n.dataset.pin !== d.id) {
                distance = d2;
                hit = n.dataset.pin;
              }
            }
          pin(d.id, hit);
        } else if (d.p) {
          if (['button', 'push'].includes(d.p.k)) {
            press(d.p, false);
            return;
          }
          if (
            d.p.k === 'motor' &&
            !tap &&
            !e.shiftKey &&
            Math.abs(a - d.a) > Math.abs(b - d.b)
          ) {
            spin(d.p, (a - d.a) * 12);
            return;
          }
          if (tap) choose(d.p);
          else if (!o.solo) {
            let from = api.current.world(d.a, d.b),
              to = api.current.world(a, b),
              at = spot(d.p) || d.p;
            move(d.p, at.x + to.x - from.x, at.z + to.z - from.z);
          }
        } else if (tap) {
          let target = document
            .elementFromPoint(e.clientX, e.clientY)
            ?.closest<HTMLElement>('[data-wire]');
          wire(Number(target?.dataset.wire ?? api.current.hit(a, b)));
        }
      }}
    >
      <canvas ref={canvas} aria-hidden />
      {drawing && !status && (
        <svg
          className={'sheet' + (o.over.includes('Values') ? ' values' : '')}
          aria-hidden
        >
          <g id="sheet" dangerouslySetInnerHTML={{ __html: art }} />
        </svg>
      )}
      <div className="sr">{summary(o)}</div>
      {status && <div className="loading">{status}</div>}
      {!status &&
        o.c.parts.map((p) => {
          let k = p.k,
            s = catalog[k],
            f = o.f?.readings[p.id],
            { v, i, w } = shown(k, f);
          // While a part is X-rayed the close-up hides other parts' readouts.
          const read =
              (!o.xray || o.xray === p.id) &&
              (['volt', 'amp', 'probe'].includes(k) ||
                (k === 'motor' && !!f?.omega && o.xray !== p.id)),
            at = spot(p),
            [fx, fz] = at ? extent(k, at.r) : footprint(k);
          return (
            <div key={p.id}>
              <button
                id={'part' + p.id}
                data-item={p.id}
                className={
                  'target ' +
                  (o.selected === p.id ? 'chosen ' : '') +
                  (o.f?.bad.includes(p.id) || f?.failed ? 'broken' : '')
                }
                aria-label={
                  s.name +
                  ' ' +
                  p.id +
                  ' ' +
                  fmt(v, 'V') +
                  ' across, ' +
                  fmt(i, 'A') +
                  ' through'
                }
                onClick={(e) => {
                  if (!e.detail) choose(p);
                }}
                onKeyDown={(e) => {
                  if (!e.altKey && e.key.startsWith('Arrow')) {
                    e.preventDefault();
                    const step = at ? 0.5 : 1,
                      from = at || p;
                    move(
                      p,
                      from.x +
                        step *
                          (Number(e.key === 'ArrowRight') -
                            Number(e.key === 'ArrowLeft')),
                      from.z +
                        step *
                          (Number(e.key === 'ArrowDown') -
                            Number(e.key === 'ArrowUp'))
                    );
                  }
                }}
              >
                <span
                  style={{
                    rotate: at ? '0deg' : 'calc(var(--az) - ' + p.r + 'deg)',
                    width:
                      'calc(var(--u) * ' +
                      (at ? fx * 2 + 0.4 : Math.max(fx * 2 - 0.3, 1.6)) +
                      ')',
                    height:
                      'calc(var(--u) * ' +
                      (at ? fz * 2 + 0.4 : Math.max(fz * 2 - 0.3, 1.6)) +
                      ')'
                  }}
                >
                  {model(k) === 'volt' && !o.flat && (
                    <i
                      className="needle"
                      style={{
                        rotate:
                          Math.max(
                            -1,
                            Math.min(
                              1,
                              (f?.read || 0) / (k === 'volt' ? 10 : 1)
                            )
                          ) *
                            94 -
                          47 +
                          'deg'
                      }}
                    />
                  )}
                </span>
              </button>
              {s.pins.map((label, j) => {
                let id = p.id + '.' + j;
                return (
                  <button
                    key={id}
                    data-pin={id}
                    id={'pin' + id}
                    className={
                      'pin ' + (s.category === 'Meters' ? 'probe-pin' : '')
                    }
                    onClick={(e) => {
                      if (!e.detail) pin(id);
                    }}
                    aria-label={'Connect ' + p.id + ' ' + label}
                  >
                    <i>
                      {p.id} · {label}
                    </i>
                  </button>
                );
              })}
              {!o.flat && read && (
                <b className={'read ' + k} id={'read' + p.id}>
                  {f?.failed
                    ? 'FUSE'
                    : k === 'probe'
                      ? o.f?.states[p.id + '.0']
                      : k === 'motor'
                        ? rpmLabel(p.id, f?.omega || 0, o.run && !reduced)
                        : fixed(
                            resolve(f?.read || 0, k === 'amp' ? 'A' : 'V'),
                            k === 'volt' ? 1 : 2
                          ) +
                          ' ' +
                          (k === 'amp' ? 'A' : 'V')}
                </b>
              )}
              <div
                className={o.over.includes('Values') ? 'tag values' : 'tag'}
                id={'tag' + p.id}
              >
                {o.over.includes('Values') ? (
                  <>
                    <span>
                      {p.id} · {fmt(v, 'V')}
                    </span>
                    <span>{fmt(i, 'A')}</span>
                    <span>{fmt(w, 'W')}</span>
                  </>
                ) : (o.selected === p.id && !o.flat) ||
                  f?.failed ||
                  (f?.warning && !o.solo) ? (
                  <>
                    {p.id} · {f?.failed ? 'Repair' : f?.warning || s.name}
                  </>
                ) : null}
              </div>
            </div>
          );
        })}
      {o.c.wires.map((l, i) => (
        <button
          key={i}
          className="wire"
          id={'wire' + i}
          data-wire={i}
          onClick={(e) => {
            if (!e.detail) wire(i);
          }}
          aria-label={'Wire ' + l.a + ' to ' + l.b}
        />
      ))}
      {line && drag.current?.p && (
        <img
          alt=""
          className="ghost"
          src={'/thumb/' + drag.current.p.k + '.webp'}
          style={{ left: line[0], top: line[1] }}
        />
      )}
      {line && !drag.current?.p && (
        <svg className="drag">
          <line
            x1={line[0]}
            y1={line[1]}
            x2={line[2]}
            y2={line[3]}
            stroke="#ffca4f"
            strokeWidth={6}
          />
          <circle cx={line[2]} cy={line[3]} r={12} fill="#ffca4f" />
        </svg>
      )}
    </div>
  );
}
function summary({ c, f }: Options) {
  const sets = new Map<string, number>();
  for (let p of c.parts)
    catalog[p.k].pins.forEach((_, j) => sets.set(p.id + '.' + j, sets.size));
  for (let { a, b } of c.wires) {
    const source = sets.get(b);
    for (let [key, v] of sets) if (v === source) sets.set(key, sets.get(a)!);
  }
  let nodes = [...new Set(sets.values())];
  return c.parts.map((p) => {
    let r = shown(p.k, f?.readings[p.id]);
    return (
      <p key={p.id}>
        {catalog[p.k].name} {p.id}, nodes{' '}
        {catalog[p.k].pins
          .map((_, j) => nodes.indexOf(sets.get(p.id + '.' + j)!) + 1)
          .join(', ')}
        . {fmt(r.v, 'V')} across, {fmt(r.i, 'A')} through.{' '}
        {f?.readings[p.id]?.warning}
      </p>
    );
  });
}
