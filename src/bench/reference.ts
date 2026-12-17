import { catalog, model } from './config.ts';
type Entry = [string, string, string, string];
const entries: Record<string, Entry> = {
  pack: [
    'Two rechargeable cells provide low-voltage DC.',
    'Complete a loop from + through a load to −.',
    'Thevenin source with 60 mΩ series resistance.',
    'Connecting + directly to − shorts the pack.'
  ],
  aa: [
    'An alkaline cell turns chemical energy into electrical energy.',
    'Connect + toward the load and return to −.',
    'Fresh EMF of 1.6 V with 150 mΩ in series. Optional drain scales EMF by remaining simulated charge.',
    'The nominal label is not a guarantee of terminal voltage.'
  ],
  nine: [
    'Six cells supply a higher potential difference.',
    'Observe polarity and check the load rating.',
    '9 V source with a nominal 1.5 Ω in series.',
    'A miniature 2.5 V lamp will burn out here.'
  ],
  supply: [
    'An adjustable DC source limits available current.',
    'Connect across a load. Set voltage and current before increasing either.',
    'The solver swaps a voltage constraint for a current constraint in CC mode.',
    'CC means the output voltage can fall below its setting.'
  ],
  wave: [
    'A periodic source drives changing current.',
    'Choose sine or square. Connect the return to −.',
    'Bipolar waveform with 1 Ω series resistance.',
    'A negative half-cycle can reverse-bias a capacitor.'
  ],
  switch: [
    'A sliding contact opens or closes one path.',
    'Wire in series and click to toggle.',
    'Closed resistance is 5 mΩ. Open means a break in the branch.',
    'A switch across a source creates a short.'
  ],
  push: [
    'A contact closes when pressed.',
    'Put it in the path you want to control.',
    'A closed contact adds 5 mΩ.',
    'Putting a button across a load bypasses it.'
  ],
  spdt: [
    'A common terminal selects one of two paths.',
    'Link 1 and 2 to the same terminals of another switch for two-location control.',
    'One 5 mΩ branch connects C to the selected throw.',
    'Terminals 1 and 2 never connect directly.'
  ],
  resistor: [
    'A fixed resistance limits current and dissipates energy.',
    'Use either orientation. Bands show two digits and a multiplier, then gold for 5% tolerance.',
    'Ohm’s law with nominal E12 values. Sustained power above the rating scorches the body.',
    'Check I²R, even when the current seems small.'
  ],
  pot: [
    'A moving wiper divides a voltage.',
    'Drive the ends and take the adjustable voltage from W.',
    'Two resistors totaling 10 kΩ share the wiper.',
    'Drawing current from W changes the division ratio.'
  ],
  ldr: [
    'Resistance falls as light increases.',
    'Pair with a fixed resistor to make a light-sensitive divider.',
    'A logarithmic teaching scale maps Room light to resistance.',
    'A sensor alone does not supply a voltage.'
  ],
  bulb: [
    'A hot tungsten wire emits light.',
    'Connect either way around in a closed loop.',
    'A 35 ms thermal lag changes resistance with temperature. Rated temperature is 2,500 K.',
    'Cold resistance is low, so expect a brief inrush.'
  ],
  led: [
    'A forward-biased junction emits light.',
    'Put a limiting resistor in series. Drive A positive relative to K.',
    'Shockley current with 4 Ω series resistance. Light tracks forward current.',
    'Exceeding 50 mA or 5 V reverse can damage the junction.'
  ],
  diode: [
    'A rectifier conducts mainly in one direction.',
    'Drive A positive relative to the banded cathode K.',
    'Exponential junction fitted to 0.7 V at 10 mA with 80 mΩ series resistance.',
    'The forward drop varies with current.'
  ],
  zener: [
    'Reverse breakdown stabilizes a voltage.',
    'Connect K toward positive through a limiting resistor and A to return.',
    'Reverse knee calibrated at 5.1 V and 49 mA.',
    'Without a series resistor the current can be excessive.'
  ],
  npn: [
    'Base current controls a larger collector current.',
    'Connect E to return, put a load between supply and C and drive B through a resistor.',
    'Reduced Ebers–Moll model with separate forward and reverse junctions.',
    'A floating base cannot guarantee a known off state.'
  ],
  pnp: [
    'A high-side transistor supplies current to a load.',
    'Connect E to positive. Pull B down through a resistor.',
    'Sign-reversed Ebers–Moll with nominal forward gain 150.',
    'An NPN connection reverses the intended junction bias.'
  ],
  cap: [
    'An electrolytic stores charge between conductive plates.',
    'Keep + at the higher potential. The stripe marks −.',
    'Backward Euler applies I = C ΔV/Δt. Reversed bias triggers a heat warning.',
    'Check polarity before closing the switch.'
  ],
  ceramic: [
    'A small nonpolar capacitor stores charge.',
    'Either terminal can face the higher voltage.',
    'Ideal capacitance using a backward Euler companion.',
    'After charging, a capacitor blocks steady DC.'
  ],
  motor: [
    'Magnetic torque accelerates a rotor. Spinning it generates voltage.',
    'Drive from a low-voltage source. Put a flyback diode across it with K toward +.',
    'A 3 Ω armature and 400 µH winding drive an inertial rotor with viscous loss. Back-EMF grows with angular speed.',
    'At stall there is no opposing EMF.'
  ],
  fuse: [
    'A thin element opens an overloaded path.',
    'Insert in series with the protected load.',
    'An excess I²t accumulator models heating and cooling. Repair replaces the link.',
    'Rated current is not an instantaneous trip point.'
  ],
  volt: [
    'A needle indicates potential difference.',
    'Place leads across the component.',
    '20 kΩ/V on a 10 V range gives 200 kΩ input resistance.',
    'High-resistance dividers sag when measured.'
  ],
  amp: [
    'A shunt converts current to a small voltage.',
    'Open the branch and insert both leads in series.',
    'A 100 mΩ shunt adds burden voltage and a 1 A fuse protects the meter.',
    'Across a battery the meter acts like a short.'
  ],
  dmm: [
    'A dial selects voltage, current or resistance.',
    'Use V across, A in series and Ω on an isolated unpowered part.',
    'Voltage input is 10 MΩ. Current uses a fused shunt. Resistance uses a small test current.',
    'Remove power before selecting Ω.'
  ],
  probe: [
    'A high-impedance tip senses a logic level.',
    'Connect the tip to the node under test.',
    'High lights red, low lights green. Invalid and floating are dark.',
    'An unlit probe does not mean logic zero.'
  ]
};
const functions: Record<string, string> = {
  and: 'High only when both inputs are high.',
  or: 'High when either or both inputs are high.',
  xor: 'High when exactly one input is high.',
  not: 'Inverts one input.',
  nor: 'High only when both inputs are low.',
  nand: 'Low only when both inputs are high.',
  clock: 'Generates a square wave at 0.5–1,000 Hz.',
  input: 'Supplies a selectable low or high.',
  button:
    'Generates a high level with simulated contact bounce unless Debounce is on.',
  count: 'Counts rising edges modulo 16. A high reset clears the count.',
  flip: 'Captures D at each rising clock edge and holds the value at Q.',
  bcd: 'Decodes a four-bit decimal digit. Codes 10–15 blank the display.',
  display: 'Lights a common-cathode digit through individual series resistors.',
  timer: 'An SR latch and two thresholds switch a discharge transistor.'
};
export function reference(k: string): Entry {
  let s = catalog[k];
  if (s.inputs < 0) return entries[k] || entries[model(k)];
  return [
    functions[k],
    k === 'timer'
      ? 'Join TR and TH to the capacitor. Connect R1 from +5 to DIS and R2 from DIS to TH. Return C to GND.'
      : (s.inputs
          ? 'Drive ' + s.pins.slice(0, s.inputs).join(', ') + '. '
          : '') +
        (s.inputs < s.pins.length
          ? 'Read ' + s.pins.slice(s.inputs).join(', ') + '.'
          : 'Match the segment letters.'),
    k === 'timer'
      ? 'Switches at ⅓ and ⅔ of the rail. In astable mode f ≈ 1.44 / ((R1 + 2R2) C).'
      : 'Automatic 5 V rail. Below 1.5 V is low and above 3.5 V is high. Outputs use 40 Ω drivers.' +
        (s.delay
          ? ' Typical delay for the corresponding HC device at 4.5 V is ' +
            s.delay +
            ' ns, omitted in simulation.'
          : ''),
    s.inputs
      ? 'Never leave a CMOS input floating.'
      : 'Use a driver for loads above 25 mA.'
  ];
}
