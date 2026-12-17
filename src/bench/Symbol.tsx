import { catalog, model, pins, type Item } from './config';
export function SymbolView({ p, iec = false }: { p: Item; iec?: boolean }) {
  const k = p.k,
    m = model(k),
    s = catalog[k],
    vertical = k === 'aa' || k === 'pack';
  const positions = pins(k).map(([x, , z]) => [x * 25, z * 25]);
  const paths: Record<string, string> = {
    bulb: 'M-18 0a18 18 0 1 0 36 0a18 18 0 1 0-36 0M-13 -13l26 26M-13 13l26-26',
    resistor: iec
      ? 'M-20 -8h40v16h-40Z'
      : 'M-20 0l4 -9 8 18 8 -18 8 18 8 -18 4 9',
    switch:
      'M-20 0L20 ' +
      (p.on ? '0' : '-21') +
      ' M-18 0a2 2 0 1 1-4 0a2 2 0 1 1 4 0M22 0a2 2 0 1 1-4 0a2 2 0 1 1 4 0',
    diode: 'M-20 0h5v-15l30 15-30 15V0 M15 -15v30 M15 0h5',
    cap: 'M-5 -20v40M5 -20v40M-20 0h15M5 0h15',
    pack: 'M-6 -24v48M6 -12v24M-20 0h14M6 0h14',
    npn: 'M-40 0H-27L-10 12V-12L-27 0M10 -12L27 0H40M10 12L27 0M-13 12H13M0 12V30',
    fuse: 'M-20 -8h40v16H-20ZM-20 0h40'
  };
  const name =
    (
      {
        push: 'switch',
        spdt: 'switch',
        ceramic: 'cap',
        aa: 'pack',
        nine: 'pack',
        zener: 'diode',
        led: 'diode',
        pot: 'resistor',
        ldr: 'resistor'
      } as Record<string, string>
    )[m] || m;
  const logic = m === 'board',
    or = ['or', 'xor', 'nor'].includes(k),
    inverse = ['not', 'nand', 'nor'].includes(k),
    rect = iec || s.pins.length > 3 || s.inputs === 0;
  const h = logic
    ? Math.max(26, ...positions.map((a) => Math.abs(a[1]) + 6))
    : 20;
  return (
    <svg
      viewBox="-80 -80 160 160"
      stroke="currentColor"
      strokeWidth="2.3"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {logic ? (
        <g>
          {positions.map(([x, z], j) => (
            <g key={j}>
              <path
                d={
                  'M' +
                  x +
                  ' ' +
                  z +
                  'H' +
                  (x < 0
                    ? or && !rect
                      ? -17
                      : -29
                    : inverse && !rect
                      ? 37
                      : 29)
                }
              />
              <text
                x={x * 0.8}
                y={z - 3}
                fontSize={6}
                stroke="none"
                fill="currentColor"
                textAnchor="middle"
              >
                {s.pins[j]}
              </text>
            </g>
          ))}
          <path
            d={
              rect
                ? 'M-29 ' + -h + 'h58v' + 2 * h + 'h-58Z'
                : k === 'not'
                  ? 'M-29 -26v52L27 0Z'
                  : or
                    ? 'M-29 -26Q-6 0 -29 26Q10 26 29 0Q10 -26 -29 -26Z'
                    : 'M-29 -26V26H3A26 26 0 0 0 3 -26Z'
            }
          />
          {inverse && !rect && <circle cx="33" cy="0" r="4" />}
          {k === 'xor' && !iec && <path d="M-35 -26Q-12 0 -35 26" />}
          {rect && (
            <text
              y="3"
              fontSize="8"
              textAnchor="middle"
              stroke="none"
              fill="currentColor"
            >
              {(iec
                ? (
                    {
                      and: '&',
                      or: '≥1',
                      xor: '=1',
                      nand: '& ○',
                      not: '1 ○',
                      nor: '≥1 ○'
                    } as Record<string, string>
                  )[k]
                : null) || s.name}
            </text>
          )}
        </g>
      ) : m === 'npn' ? (
        <path
          d={
            'M-14 12H14 M-39 0H-26L-9 12 M39 0H26L9 12 M0 12V30 ' +
            (k === 'npn' ? 'M18 0H26L23 8' : 'M17 12H9L12 4')
          }
        />
      ) : (
        <g transform={vertical ? 'rotate(-90)' : ''}>
          {positions.map(([x, z], j) => {
            let q = vertical ? -z : x,
              r = vertical ? x : z;
            return (
              <path
                key={j}
                d={
                  'M' + q + ' ' + r + (j === 2 ? 'V10' : j ? 'L20 0' : 'L-20 0')
                }
              />
            );
          })}
          <path d={paths[name] || 'M-20 0a20 20 0 1 0 40 0a20 20 0 1 0-40 0'} />
          {m === 'led' && (
            <path d="M-1 -15l10 -10h-5m5 0v5M9 -15l10 -10h-5m5 0v5" />
          )}
          {k === 'zener' && <path d="M15 -15h-6M15 15h6" />}
          {k === 'ldr' && (
            <path d="M-18 -25l10 10h-6m6 0v-6M-6 -25l10 10h-6m6 0v-6" />
          )}
          {k === 'pot' && <path d="M-5 15l5-6 5 6" />}
          {k === 'wave' ? (
            <path d="M-13 0Q-6 -15 0 0T13 0" />
          ) : (
            !paths[name] && (
              <text
                y={5}
                fill="currentColor"
                fontSize="14"
                stroke="none"
                textAnchor="middle"
              >
                {k === 'dmm' ? p.mode || 'V' : s.ref}
              </text>
            )
          )}
          {name === 'pack' && <path d="M-21 -17h8m-4 -4v8" />}
        </g>
      )}
    </svg>
  );
}
