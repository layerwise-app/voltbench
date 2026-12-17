import { examples as ex, nor, stages as a } from './circuits.ts';
import type { Frame } from './engine.ts';
import type { Circuit } from './config.ts';
export type Step = [
  string,
  (f: Frame, c: Circuit, t: string) => boolean,
  Circuit?
];
export type Lab = {
  name: string;
  goal: string;
  start: Circuit;
  question: string;
  choices: string[];
  answer: number;
  steps: Step[];
  why: string;
  recap: string;
};
const recaps: Record<string, string> = {
  'First circuit':
    'A lamp only glows while charge has a complete loop from + back to −. You saw about 0.29 A flow, drop to zero the moment the switch opened, and the filament heat past 2,400 K once the loop closed again.',
  Measuring:
    'An ammeter goes in series and reads the current through the loop; a voltmeter goes in parallel and reads the drop across one part. Put an ammeter straight across a source and its tiny resistance makes a short that blows its fuse.',
  'Ohm’s law':
    'A resistor keeps V ÷ I fixed: 1 V gave 10 mA and 3 V gave 30 mA, so R = 100 Ω. A filament’s resistance climbs as it heats, so its I–V curve bends over.',
  'Series and parallel':
    'In series two lamps share the battery voltage, about 1.2 V each, and glow dimly. In parallel each lamp gets the full terminal voltage, and one broken filament leaves the other lit.',
  'Kirchhoff’s laws':
    'Current into a junction equals current out, so the source current was the sum of the two branches. Around any closed loop the voltage drops add up to the source, 5 V here.',
  'Internal resistance':
    'Every cell has a little resistance inside it. Drawing current loses I × r inside the cell, so the terminal voltage sagged below 1.6 V under load and recovered when the load was removed.',
  'Diodes and LEDs':
    'An LED conducts one way only, and past its knee voltage its current rises steeply. The series resistor sets the current: about 14 mA at first, less with 470 Ω, and none when the LED is reversed.',
  Rectifying:
    'The diode passes only the positive half of each wave. The capacitor charges on every peak and feeds the load in between, so a larger capacitor leaves less ripple.',
  'Transistor switch':
    'A small base current controls a much larger collector current. In darkness the light sensor’s resistance rises, more current reaches the base, and the lamp drew over 40 mA.',
  Motors:
    'A spinning motor makes a back voltage that opposes the supply, so it draws the most current at stall. Extra load slowed the rotor, and the flyback diode protects the driver when the winding is switched off.',
  'Logic gates':
    'A NAND output is low only when both inputs are high. An unconnected CMOS input floats at an unknown level, so a pull-down resistor is used to hold it at a clean 0.',
  'A gate from transistors':
    'Two transistors in parallel pulling one output down make a NOR gate: either input high pulls Y low. CMOS NAND puts its pull-down transistors in series, so both must conduct.',
  'Adding in binary':
    '1 + 1 = 10 in binary: the XOR gives the sum bit 0 and the AND gives the carry 1. A full adder chains two half adders and an OR so it can add a carry-in too.',
  Counting:
    'A D flip-flop with Q̅ fed back to D toggles on each rising edge, halving the clock frequency. Counters chain this, a decoder drives the 7-segment display, and a bouncing switch adds extra counts until it is debounced.'
};
function lab(
  name: string,
  goal: string,
  start: Circuit,
  question: string,
  choices: string[],
  answer: number,
  why: string,
  ...steps: Step[]
): Lab {
  return {
    name,
    goal,
    start,
    question,
    choices,
    answer,
    steps,
    why,
    recap: recaps[name] || why
  };
}
const graph: Step = [
  'Open Graph and inspect the trace.',
  (_, __, t) => t === 'Graph'
];
const truth: Step = [
  'Open Truth table and run the combinations.',
  (_, __, t) => t === 'Complete'
];
export const labs = [
  lab(
    'First circuit',
    'Find the path that keeps a filament hot.',
    a.first,
    'What happens when the switch opens?',
    ['Current stops', 'Current doubles'],
    0,
    'An open contact breaks the only return path.',
    [
      'Watch the lamp settle near 0.29 A.',
      (f) => Math.abs(f.readings.L1?.i - 0.29) < 0.01
    ],
    [
      'Click the switch to break the loop.',
      (f) => Math.abs(f.readings.L1?.i) < 0.001
    ],
    [
      'Close it again and let the filament reach 2,400 K.',
      (f) => f.readings.L1?.t > 2400
    ]
  ),
  lab(
    'Measuring',
    'Compare a series shunt and a parallel voltage measurement.',
    a.measuring,
    'Which meter can short a battery?',
    ['Voltmeter', 'Ammeter'],
    1,
    'The ammeter has very little resistance. A parallel connection can blow its fuse.',
    [
      'Check that the series ammeter settles between 0.25 and 0.32 A.',
      (f) => f.readings.A?.i > 0.25 && f.readings.A.i < 0.32
    ],
    ['Connect M + to L 1 and M − to L 2.', (f) => f.readings.M?.v > 2.2],
    [
      'Move both A leads across the pack to see the fuse open.',
      (f) => !!f.readings.A?.failed
    ]
  ),
  lab(
    'Ohm’s law',
    'Compare a fixed resistance with a hot filament.',
    a.ohm,
    'Which I–V curve bends?',
    ['Resistor', 'Bulb'],
    1,
    'Hot tungsten has more resistance, so doubling voltage gives less than twice the current.',
    ['Measure 10 mA at 1 V.', (f) => Math.abs(f.readings.R?.i - 0.01) < 0.001],
    [
      'Set the supply to 3 V to get 30 mA.',
      (f) => Math.abs(f.readings.R?.i - 0.03) < 0.001
    ],
    graph,
    [
      'Select a lamp and compare its I–V curve.',
      (f) => f.readings.L1?.t > 2000,
      a.first
    ]
  ),
  lab(
    'Series and parallel',
    'Compare light at the same battery voltage.',
    ex[8],
    'Which pair is brighter?',
    ['Parallel', 'Series'],
    0,
    'Parallel branches each get the terminal voltage. In series the lamps share it.',
    [
      'Check for about 1.2 V on L.',
      (f) => Math.abs(f.readings.L?.v - 1.2) < 0.06
    ],
    [
      'Compare with a parallel pair above 2 V each.',
      (f) => f.readings.B?.v > 2,
      ex[9]
    ],
    [
      'Remove B to mimic a broken filament. L stays lit.',
      (f) => !f.readings.B && f.readings.L?.i > 0.2
    ]
  ),
  lab(
    'Kirchhoff’s laws',
    'Balance current at a junction and voltage around a loop.',
    ex[9],
    'How does source current compare with branch currents?',
    ['Their difference', 'Their sum'],
    1,
    'Charge cannot accumulate at this junction. Each closed path also balances potential gains and losses.',
    [
      'Use the two equal branch currents to verify the sum.',
      (f) =>
        Math.abs(f.readings.V?.i + f.readings.L?.i + f.readings.B?.i) < 0.001
    ],
    [
      'Switch to a divider and check that drops sum to 5 V.',
      (f) => Math.abs(f.readings.R?.v + f.readings.S?.v - 5) < 0.002,
      ex[1]
    ],
    ['Change R to 2.2 kΩ and compare the drops.', (f) => f.readings.R?.v > 3.4]
  ),
  lab(
    'Internal resistance',
    'Observe how a cell sags under load.',
    a.internal,
    'Closing the switch makes terminal voltage…',
    ['Fall', 'Rise'],
    0,
    'The cell loses Ir internally and dissipates I²r. A short can heat it quickly.',
    ['Read 1.6 V with no load.', (f) => f.readings.V?.v > 1.59],
    ['Close the switch and observe the sag.', (f) => f.readings.V?.v < 1.59],
    ['Open it again.', (f) => f.readings.V?.v > 1.59]
  ),
  lab(
    'Diodes and LEDs',
    'Set LED current and check polarity.',
    ex[10],
    'Does a backward LED light at 3 V?',
    ['Yes', 'No'],
    1,
    'Forward current rises steeply past the knee. The resistor takes the extra voltage.',
    ['Start near 14 mA.', (f) => Math.abs(f.readings.D?.i - 0.014) < 0.002],
    [
      'Change R to 470 Ω to reduce current.',
      (f) => f.readings.D?.i < 0.008 && f.readings.D.i > 0.005
    ],
    graph,
    [
      'Swap D leads with Reverse and check for no light.',
      (f) => f.readings.D?.v < -1
    ]
  ),
  lab(
    'Rectifying',
    'Smooth a half-wave output with stored charge.',
    ex[11],
    'A larger capacitor gives…',
    ['Less ripple', 'More ripple'],
    0,
    'The capacitor supplies the load between peaks, slowing the voltage drop.',
    ['Wait for a positive capacitor voltage.', (f) => f.readings.C?.v > 2],
    graph,
    [
      'Increase C to 2,200 µF and compare.',
      (_, c) => c.parts.some((p) => p.v === 0.0022)
    ]
  ),
  lab(
    'Transistor switch',
    'Control a lamp from a light-sensitive divider.',
    a.night,
    'When does this circuit get brighter?',
    ['In darkness', 'In light'],
    0,
    'The sensor resistance rises in darkness, letting more current into the base.',
    ['Set room light to 100%.', (_, c) => c.light === 100],
    ['Reduce room light to 0%.', (_, c) => c.light === 0],
    ['Look for collector current above 40 mA.', (f) => f.readings.Q?.i > 0.04]
  ),
  lab(
    'Motors',
    'Drive a protected motor and investigate back-EMF.',
    ex[7],
    'When does the winding draw the most current at fixed voltage?',
    ['At stall', 'At top speed'],
    0,
    'Speed generates opposing voltage. A flyback diode gives winding current a path when the driver opens.',
    ['Turn both logic inputs on.', (f) => f.readings.G?.v > 3.5],
    ['Let the rotor pass 1,000 rpm.', (f) => f.readings.M?.omega > 105],
    [
      'Increase load past 50% and watch the speed fall.',
      (_, c) => c.parts.some((p) => p.k === 'motor' && p.v > 0.5)
    ]
  ),
  lab(
    'Logic gates',
    'Discover what makes a NAND output low.',
    ex[12],
    'When is the output low?',
    ['Both high', 'Both low'],
    0,
    'A NAND inverts AND. A disconnected CMOS input is unreliable. Tie it to a known level through a pull-down.',
    ['Turn on A only.', (f) => f.readings.A?.v > 4 && f.readings.B?.v < 1],
    ['Turn on B as well.', (f) => f.readings.Y?.v < 1],
    truth,
    [
      'Inspect the floating input B on Y.',
      (f) => f.states['Y.1'] === 'Floating',
      a.floating
    ],
    [
      'Connect Y · B to R · 1. The pull-down makes B low.',
      (f) => f.states['Y.1'] === 'Low' && f.readings.Y?.v > 4
    ],
    [
      'Change the gate to XOR to compare outputs.',
      (_, c) => c.parts.some((p) => p.k === 'xor')
    ]
  ),
  lab(
    'A gate from transistors',
    'Use parallel pull-down transistors to make NOR.',
    nor,
    'What if just one transistor turns on?',
    ['Output high', 'Output low'],
    1,
    'Either transistor can pull down the shared collector. CMOS NAND uses a series pull-down instead.',
    ['Both off gives a high probe.', (f) => f.readings.Y?.v > 4],
    ['Set A high to pull Y low.', (f) => f.readings.Y?.v < 1],
    truth,
    [
      'Open Y in X-ray to compare the CMOS NAND.',
      (_, __, t) => t === 'Inside',
      ex[12]
    ]
  ),
  lab(
    'Adding in binary',
    'Separate the sum bit from the carry.',
    ex[13],
    'What is 1 + 1 in binary?',
    ['01', '10'],
    1,
    'XOR supplies the sum bit and AND supplies the carry. Two half adders and an OR accept a carry-in.',
    ['Turn A on. Sum S should rise.', (f) => f.readings.S?.v > 4],
    ['Turn B on. Carry C should rise.', (f) => f.readings.C?.v > 4],
    [
      'Try the full adder with all three inputs high.',
      (f) => f.readings.O?.v > 4 && f.readings.L?.i > 0.001,
      a.full
    ]
  ),
  lab(
    'Counting',
    'Divide a clock and drive a decimal display.',
    ex[14],
    'Q̅ fed back to D divides frequency by…',
    ['Two', 'Four'],
    0,
    'Each rising edge captures the opposite bit. The decade circuit detects ten and resets. Switch bounce can produce extra edges.',
    ['Watch Q rise on a clock edge.', (f) => f.readings.F?.v > 4],
    [
      'Watch the 555 count the display up to 9. The ribbon carries a–g from decoder to display.',
      (f) => f.readings.L?.num === 9,
      a.decimal
    ],
    [
      'Press K once to see extra counts.',
      (f) => f.readings.N?.num > 1,
      a.bounce
    ],
    [
      'Enable Debounce on K.',
      (_, c) => !!c.parts.find((p) => p.id === 'K')?.debounce
    ]
  )
];
