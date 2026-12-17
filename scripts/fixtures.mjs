import { Simulation } from 'eecircuit-engine';
import { writeFileSync } from 'node:fs';
const sim = new Simulation();
await sim.start();
const fixtures = [];
// Independent ngspice device stamps, 27 C, target node is load terminal.
async function run(k, V, R, body, extra = '') {
  const netlist = [
    'Voltbench ' + k,
    'V1 s 0 ' + V,
    'R1 s out ' + R,
    body,
    '.options reltol=1e-7 abstol=1e-13',
    extra || '.op',
    '.end'
  ].join('\n');
  sim.setNetList(netlist);
  let result = await sim.runSim(),
    v = result.data.find((a) => a.name === 'v(out)').values.at(-1);
  fixtures.push({ k, V, R, netlist, v });
}
for (let [k, v] of Object.entries({
  red: 2,
  yellow: 2.1,
  green: 2.2,
  blue: 3.1,
  white: 3.1,
  diode: 0.7
})) {
  let diode = k === 'diode',
    r = diode ? 0.08 : 4,
    vt = diode ? 0.045 : 0.052,
    i = diode ? 0.01 : 0.02;
  for (let V of [4, 7])
    await run(
      k,
      V,
      220,
      'D1 out 0 J\n.model J D(Is=' +
        i / Math.expm1((v - i * r) / vt) +
        ' N=' +
        vt / 0.025865 +
        ' Rs=' +
        r +
        ')'
    );
}
await run(
  'zener',
  9,
  82,
  'D1 0 out J\n.model J D(Is=1.8n N=1 Rs=0.1 BV=5.0951 IBV=49m)'
);
for (let R of [1000, 1500])
  await run(
    'npn',
    5,
    R,
    'Rb s b 100k\nQ1 out b 0 Q\n.model Q NPN(Is=6.734f BF=180 BR=0.18)'
  );
await run(
  'rectifier',
  5,
  1000,
  'D1 out a J\nC1 a 0 470u\n.model J D(Is=1.78n N=1.74 Rs=0.08)',
  '.tran 50u 0.1 uic'
);
const netlist = [
  'Half-wave rectifier, 2 Hz, measured after the negative half-cycle',
  'Vdrive vin 0 SIN(0 5 2)',
  'Rsource vin a 1',
  'D1 a out J',
  '.model J D(Is=1.8n N=1.74 Rs=.08)',
  'Rload out 0 1k',
  'Cfilter out 0 470u',
  '.tran 50u 0.5 uic',
  '.end'
].join('\n');
sim.setNetList(netlist);
const result = await sim.runSim();
fixtures.push({
  k: 'half-wave',
  V: 5,
  R: 1000,
  netlist,
  v: result.data.find((d) => d.name === 'v(out)').values.at(-1)
});
writeFileSync('tests/spice.json', JSON.stringify(fixtures, null, 2) + '\n');
