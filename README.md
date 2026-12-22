[![Powered by Layerwise](https://layerwise.app/powered-by.png)](https://layerwise.app)

# Voltbench

A real-time electronics teaching bench built with TanStack Start, React, TypeScript and three.js. The first scene is a closed switch, two rechargeable cells in a pack and a tungsten lamp.

![The opening circuit](public/og/home.jpg)

## Run

Use Node 24 or later with TypeScript stripping and Zstandard support, pnpm 11 and Chrome. Run `pnpm install`, then `pnpm dev` for a standalone checkout. In Layerwise, use its managed preview. Use localhost or HTTPS for WebGPU. Append `?webgl` to exercise WebGL 2.

`pnpm run check-types`, `pnpm run lint`, `pnpm test` and `pnpm run build` verify the project. For browser checks set `BENCH_URL` to the running preview origin, without a trailing slash. Run `pnpm pages` to capture the page set in headless Chrome at 1440 and 390 px and refresh share images. Use `pnpm pages --verify` to skip image updates. Run `pnpm interactions` for interaction screenshots and frame timing. Screenshots go to the system temporary directory under `volt-review` and `volt-actions`.

## Use the bench

- Click the switch. Select a wire and choose **Insert in series** to add a second bulb. Open the Meters category and place a voltmeter, then drag each tip to a lamp terminal.
- Drag an unused terminal to another terminal to add a lead. Drag a connected end to move it: the end lifts off, the circuit runs without that wire while it is in the air, and one undo takes the move back. Click two terminals in succession to add a branch. The part inspector also offers a Connect menu.
- Drag the background to orbit, Shift-drag to pan, and scroll to zoom. On touch screens use two fingers to pan and pinch. On the schematic, dragging the background pans instead of orbiting. Drag horizontally on the fan to drive the motor. Use the inspector to reverse the wiring.
- Tab to parts, leads and terminals. Enter selects, arrows move, Alt with arrows pans, Delete removes and Escape dismisses. Use Ctrl or Command with Z for undo and add Shift for redo.
- Graph offers a scope of up to four traces, I–V traces and a logic analyzer. The scope's time window follows about four periods of the fastest signal shown; pick a fixed window from 5 ms to 10 s instead. Sources read the current and power they deliver as positive, and readings below what an instrument resolves show 0. Use **Circuit menu** for truth tables or a blank bench. Open Settings for IEC-style symbols, meter loading, battery drain, light theme and current direction.
- **Ribbon … to …** in a board’s inspector joins every terminal with a matching name on another board in one action, such as a decoder’s a–g to a display’s a–g. It is drawn as one flat cable.
- **Schematic** draws the same circuit with orthogonal wires, junction dots and live current. Dragging or rotating a symbol there only moves it on the sheet. **Tidy** snaps every symbol to the grid and lines up terminals while keeping the bench’s left-to-right and top-to-bottom order. When wires would cross, it moves, turns or mirrors symbols until none do, if the circuit allows it. A crossing that has to stay is drawn as a hop with a gap; only a solid dot is a junction. The layout runs in a worker, so the page keeps moving while the button shows it is busy, and it is dropped if the circuit changes first.
- **X-ray** opens a part: the CMOS transistors inside each gate, the magnets, armature, commutator and brushes of the motor, the layers of a cell, the filament of a bulb and the junctions of diodes and transistors.
- The home page always starts with the demo and shows a welcome card until it is dismissed. The sandbox at `/bench` resumes the latest edited circuit. Lab progress and circuits use local storage. JSON and URL fragments carry the circuit, without live temperature, history or failure state. The D1 binding remains for Layerwise identification. There are no account or email endpoints.

## Change configuration

Edit `src/bench/config.ts`. It exports the brand and theme, lead and overlay palette, solver and meter settings, logic limits, motor and lamp constants, the catalog, terminal positions, tray defaults and initial circuit. The catalog key is the durable file and model identifier. Keep the numeric model values and the displayed rating in agreement. For example, to try a half-watt resistor, change the resistor entry’s rating from `10 Ω–1 MΩ · ¼ W` to `10 Ω–1 MΩ · ½ W` and its last argument from `0.25` to `0.5`. Check the tray tooltip, parts list, detail and a 100 Ω resistor at 6 V. Its 0.36 W is above the old rating and below the new one. Rebuild the mat after changing the mat color.

## Add an example or a lab

Append a circuit to `examples` in `src/bench/circuits.ts`. The first string is the title. The next lists space-separated ID, catalog key and optional numeric value or on state, joined with colons. The last lists nets. Commas join terminals and spaces separate nets. Terminal indices start at zero, in the catalog’s pin order.

```ts
c('Matched loads', 'V:supply:3 A:resistor:330 B:resistor:330', 'V.0,A.0 A.1,B.0 B.1,V.1')
```

A net written `D>N` joins every terminal of D to the terminal of N with the same name as one ribbon. Two optional strings place the parts. The bench layout lists `ID:x,z[,degrees]` in scene units, laid out in signal order with room for leads. The sheet layout uses the same form on the schematic’s 0.5 grid, with an optional fourth number, `1`, that mirrors the symbol top to bottom. Parts without a sheet position are tidied automatically. Files store sheet positions as `sx`, `sz`, `sr` and, for a mirrored symbol, `sf`, wire ribbons as a shared integer `g`, the signal generator’s amplitude as `peak` and the multimeter’s dial as `mode`, including `OFF`. An example may also list `scope` channels such as `['V.v', 'R.v']` to open the scope on them. `tests/layout.test.mjs` checks every example, every lab's starting bench and every bench a lab swaps in: no lead crosses a part or the mat a tall part hides, and no lead runs over a bare pin of another net. It checks the sheet too.

The gallery and the sandbox example query use the array order. Add a one-line description to `blurbs`, then run `pnpm gallery` with `BENCH_URL` set to render the gallery card images in `public/gallery`. Verify a new entry in both. To add a guided activity append a `lab(...)` in `src/bench/labs.ts`. Supply the goal, prepared circuit, prediction, answer choices, zero-based correct index and explanation, and add a two-sentence recap to `recaps` for the completion card. Each step has student text, a predicate of frame, circuit and active tool, and optionally the next prepared layout. Add corresponding solution actions to the lab test and update its count. Numeric URLs, print worksheets and sitemap entries are derived from the lab list. Run the page capture after content changes.

## Add a part

1. Add its catalog specification and pin positions in config. Use SI values. Add an entry in `reference.ts` with function, connections, model and a common mistake, each two to four sentences for a high-school reader with the key numbers from the simulation.
2. Build the geometry in `scripts/parts.py`. One scene unit represents 10 mm. Small parts are enlarged on teaching carriers. The Blender axes are X right, Y back, Z up. The exported scene uses Y up. Material names select the real-time surface and animation. Material names listed in a cutaway’s `hide` or `ghost` arrays disappear or turn translucent in X-ray.
3. Implement its stamp, state update, stress behavior and tests in `engine.ts` and `tests/bench.test.mjs`. Add controls in `Bench.tsx` and motion in `render.ts`. Give it a schematic symbol: its body size and grid-aligned pins in `symbol()` in `schematic.ts` and its drawing in `body()` in `sketch.ts`. A cutaway for X-ray goes in `xray.ts`. Add its adjustable ranges to the import validator in `circuits.ts`.
4. Run `pnpm models` with Blender 5 on PATH, in the usual macOS application location, or set `BLENDER` to its executable. To regenerate selected meshes use `node scripts/models.mjs bulb lamp`. Blender runs in background mode. The script exports GLBs, then applies meshopt. `node scripts/mat.mjs` rebuilds the original KTX2 work mat with Zstandard compression. The meshes use procedural materials. With the local dev preview available, run `pnpm thumbnails` and `pnpm pages`. The thumbnail, gallery and page scripts redraw only the parts, cards or paths you name, as in `node scripts/thumb.mjs pack`.

## Reference circuits and assumptions

`scripts/fixtures.mjs` runs ngspice through the development-only EEcircuit engine. Append a netlist with a measurable out node and add the equivalent wiring to the fixture loop in the tests. Run `pnpm fixtures` and inspect the netlist and voltages in `tests/spice.json` before running tests. Commit the fixtures together with the generator. The simulator ships its own solver.

The worker solves finite-resistance branches in Norton form with a branch-current unknown for the regulated source. It uses pivoted dense elimination, Newton iterations, source and conductance stepping, and backward Euler for stored energy. Gates update after a step. The thresholds retain prior state in the invalid band. Floating input behavior is deterministic. Labs use simplified thermal laws, fitted room-temperature junction models, idealized rail-powered modules and illustrative stress limits. The renderer compresses physical scales and current speeds. Delay values for the gate equivalents refer to the typical 4.5 V entries of TI SN74HC00, 02, 04, 08, 32, 86, 74 and 161 data sheets. See `/credits` for reading and component references. This is a learning tool for low-voltage circuits.

## Licenses

DM Sans Variable and IBM Plex Mono are bundled locally via Fontsource. DSEG7 Classic is served from public for the meter. Each uses the SIL Open Font License. Copies are in `licenses/`. No audio, HDRI or external model library is used. See `THIRD_PARTY_NOTICES` for the Brownout MIT notice. All models and textures are generated by the included scripts.
