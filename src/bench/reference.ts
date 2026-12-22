import { catalog, model } from './config.ts';
// Function, connections, model and common mistake for each part, written
// for a high-school reader. Numbers match the simulation in engine.ts.
type Entry = [string, string, string, string];
const n = (v: number, d = 2) => +v.toFixed(d) + '';
const logic =
  'Inputs read below 1.5 V as 0 and above 3.5 V as 1; anything between is flagged as invalid.';
const outputs =
  'Outputs switch between 0 V and 5 V through 40 Ω, so they can supply about 25 mA before the board warns you.';
const two =
  'Drive inputs A and B from switches or other gates, then read the output Y. Power and ground come from the board automatically.';
const entries: Record<string, Entry> = {
  pack: [
    'Two rechargeable nickel–metal hydride cells in series give about 2.4 V. They lie side by side facing opposite ways, so a short link at one end joins the − of one to the + of the other. Chemical reactions push charge out of + and take it back in at −, so the pack can keep a lamp lit for hours.',
    'Make a complete loop: + to the load, and the load back to −. The red lead is +, and nothing flows until the loop is closed.',
    'Each pack is a 2.4 V source with 60 mΩ of resistance inside it. With a 10 Ω load the terminals read about 2.38 V, because a little voltage is lost inside the cells.',
    'Joining + straight to − makes a short circuit. Only the 60 mΩ inside limits the current, so tens of amps can flow and the cells heat quickly.'
  ],
  aa: [
    'An alkaline AA cell turns chemical energy into electrical energy. Zinc on the − side gives up electrons and manganese dioxide on the + side takes them back.',
    'Connect the + nub toward the load and return the circuit to the flat − end. Two cells in series add their voltages; side by side they share the current.',
    'A fresh cell is modelled as 1.6 V in series with 150 mΩ, so it reads about 1.58 V while driving 10 Ω. With drain turned on the voltage falls as the stored charge is used up.',
    'The 1.5 V label is a nominal value, not what the terminals always show. Under heavy load, or when nearly flat, the reading can be well below 1.5 V.'
  ],
  nine: [
    'A 9 V battery is six small 1.5 V cells stacked in series inside one case. It gives a higher voltage than an AA but holds far less energy.',
    'Snap the + and − terminals to your circuit, keeping track of which is which. Check the voltage rating of everything you connect before closing the loop.',
    'It is modelled as 9 V with 1.5 Ω inside, so a 10 Ω load sees about 7.8 V. That internal resistance makes the voltage sag noticeably under load.',
    'A 2.5 V miniature bulb connected straight across 9 V gets several times its rated current and burns out. Add a resistor or use a lower-voltage source.'
  ],
  supply: [
    'A bench power supply gives an adjustable steady voltage from 0 to 15 V, with a current limit from 0.01 to 2 A. It is the safest way to test a new circuit.',
    'Connect the red + post and black − post across your circuit. Set the voltage, then set the current limit just above what you expect the circuit to draw.',
    'Normally the supply holds its set voltage (CV). If the circuit tries to draw more than the limit, it switches to constant current (CC) and lowers the voltage to keep the current at the limit.',
    'When the CC lamp is on, the output voltage is lower than the knob says. Check for a short or a load that needs more current before turning the limit up.'
  ],
  wave: [
    'A signal generator makes a voltage that keeps changing in a repeating pattern. Choose a smooth sine wave or an on–off square wave from 0.5 to 60 Hz.',
    'Connect the red output post to your circuit and the black post to the return. Turn the amplitude knob to set the peak voltage from 0.5 to 5 V.',
    'The output swings from +peak to −peak through 1 Ω of internal resistance. A sine wave spends most time near its peaks, while a square wave jumps straight between them.',
    'Half of every cycle is negative. That reverses the current, which can reverse-bias a capacitor or switch off a diode or LED.'
  ],
  switch: [
    'A switch opens or closes one path for current. When it is open there is a gap, so no current can flow through that branch.',
    'Put the switch in series with the part you want to control, then click it to toggle. Either terminal can face the source.',
    'A closed switch is a 5 mΩ resistance, almost a plain wire. An open switch is a complete break.',
    'A switch connected across a source instead of in series makes a short circuit when it closes. Trace the loop before you click.'
  ],
  push: [
    'A push button closes its contact only while you hold it down. It springs open again as soon as you let go.',
    'Wire it in series with the path you want to control. Press and hold to keep the path complete.',
    'While pressed it is a 5 mΩ contact, almost a plain wire. When released it is a complete break.',
    'A button placed across a load, instead of in series with it, bypasses the load when pressed. The load then goes out instead of on.'
  ],
  spdt: [
    'A two-way switch connects its common terminal C to one of two other terminals. It lets one input choose between two paths.',
    'Connect C to the source, then 1 and 2 to the two paths. Two of these wired 1-to-1 and 2-to-2 make a stair light you can switch from either end.',
    'Only the selected side is closed, through 5 mΩ. The other side is open.',
    'Terminals 1 and 2 never connect to each other. Wiring a load between them leaves it unpowered.'
  ],
  resistor: [
    'A resistor limits how much current flows and turns the extra electrical energy into heat. Its value, from 10 Ω to 1 MΩ, is printed as coloured bands.',
    'Either end can face the source. Read the bands as two digits, then a multiplier, then gold for ±5% tolerance.',
    'It follows Ohm’s law exactly: V = I × R, so 1 V across 100 Ω gives 10 mA. If it dissipates more than its ¼ W rating for about 0.1 s, it scorches and opens.',
    'Small currents can still overheat a small resistor. Check the power P = I² × R, not just the current.'
  ],
  pot: [
    'A potentiometer is a 10 kΩ resistor with a sliding contact, the wiper. Turning the knob moves the wiper and changes how the voltage is shared.',
    'Connect the two ends across the supply and take the adjustable voltage from the middle pin W. With only one end and W connected it works as a variable resistor.',
    'It is modelled as two resistors that always add up to 10 kΩ, meeting at the wiper. At half turn each is 5 kΩ, so W sits halfway between the end voltages.',
    'Drawing a lot of current from W pulls its voltage down. Feed the wiper into something with a high resistance, such as a transistor base resistor or a meter.'
  ],
  ldr: [
    'A light sensor’s resistance falls as more light lands on it. It is about 100 kΩ in darkness and 1 kΩ in bright light.',
    'Put it in series with a fixed resistor across the supply. The voltage at the point between them then rises or falls with the light.',
    'Resistance is 100 kΩ × 10^(−light ÷ 50): 100 kΩ at 0%, 10 kΩ at 50% and 1 kΩ at 100% room light. The Room light slider sets the light level.',
    'On its own it makes no voltage. It only changes resistance, so it must be part of a powered divider.'
  ]
};
function bulb(k: string): Entry {
  const s = catalog[k],
    hot = s.value / s.max,
    cold = hot * 0.025 + hot * 0.975 * (293 / 2500) ** 1.2;
  return [
    'Current heats a thin tungsten filament until it glows white-hot at about 2,500 K. Most of the energy becomes heat; only a few percent becomes visible light.',
    `Connect it either way around in a closed loop. It is rated ${s.value} V at ${n(s.max)} A, so it glows fully on about ${s.value} V.`,
    `The filament’s resistance rises as it heats: about ${n(cold)} Ω cold and ${n(hot, 1)} Ω at full brightness. It takes about 35 ms to warm up or cool down.`,
    `Because the cold filament is only ${n(cold)} Ω, switch-on current is about ten times the running current. Running it far above ${s.value} V melts the filament.`
  ];
}
function led(k: string): Entry {
  const s = catalog[k];
  return [
    'A light-emitting diode glows when current flows from its anode A to its cathode K. The colour depends on the semiconductor, which also sets its forward voltage.',
    'Put a resistor in series to set the current, and connect A toward +. The longer lead and the round side are A; the flat edge marks K.',
    `It needs about ${s.value} V to pass 20 mA and only ${n(s.value - 0.23)} V at 1 mA, so its current rises steeply past that knee. Brightness follows the current, and 4 Ω inside sets how steep the rise is.`,
    `Without a series resistor, a source a little above ${s.value} V pushes far more than 50 mA and destroys the LED. More than 5 V in reverse damages it too.`
  ];
}
const parts: Record<string, Entry> = {
  ...entries,
  diode: [
    'A diode lets current flow easily from its anode A to its cathode K and blocks it the other way. That one-way action turns AC into DC.',
    'The silver band marks the cathode K. Drive A more positive than K to make it conduct.',
    'It drops 0.70 V at 10 mA and 0.81 V at 100 mA, because current grows exponentially with voltage. It is rated for 1 A continuous.',
    'Treating the drop as exactly 0.7 V is only an estimate. A diode fitted backwards blocks the circuit completely.'
  ],
  zener: [
    'A Zener diode is built to conduct backwards at a set voltage, here 5.1 V. Above that it passes whatever current it must to hold the voltage steady.',
    'Connect K toward + through a series resistor and A toward −. The resistor takes the extra voltage while the Zener holds 5.1 V.',
    'In reverse it holds 5.04 V at 5 mA and 5.10 V at 49 mA. Forwards it behaves like an ordinary diode with about a 0.7 V drop.',
    'Without a series resistor nothing limits the current, and the Zener overheats. Fitted the wrong way round it just acts like a 0.7 V diode.'
  ],
  npn: [
    'A small current into the base B controls a much larger current from collector C to emitter E. This lets a weak signal switch a lamp or motor.',
    'Connect E to −, put the load between + and C, and feed B through a resistor of about 1 kΩ. The base–emitter junction needs about 0.7 V before current flows.',
    'In its active region the collector current is about 180 times the base current (hFE = 180). Driven hard it saturates, and only about 0.1 V remains from C to E, so it acts as a closed switch. It is rated 200 mA.',
    'A base left unconnected can pick up stray charge and turn partly on. Pull it to E with a resistor so it stays off.'
  ],
  pnp: [
    'A PNP transistor is the mirror of an NPN. Pulling a small current out of its base lets a larger current flow from emitter E to collector C.',
    'Connect E to +, put the load between C and −, and pull B down through a resistor. It switches the positive side of a load.',
    'The collector current is about 150 times the base current (hFE = 150). Fully on, only about 0.1 V remains from E to C. It is rated 200 mA.',
    'Wiring it like an NPN, with E to −, reverses both junctions. The transistor then never switches on.'
  ],
  cap: [
    'An electrolytic capacitor stores charge on two plates separated by a thin insulating layer. It charges and discharges smoothly, which makes it good at evening out ripple.',
    'Keep + at the higher voltage; the stripe marks −. Values run from 10 µF to 2,200 µF.',
    'Current flows only while its voltage changes: I = C × ΔV ÷ Δt. Through a resistor it charges to 63% in one time constant, τ = R × C.',
    'Reversed voltage heats an electrolytic capacitor and can make it fail. Check the polarity before switching on.'
  ],
  ceramic: [
    'A small ceramic capacitor stores a little charge, 100 nF, between plates separated by ceramic. It has no polarity.',
    'Either lead can face the higher voltage. It is often placed close to a chip to steady its supply.',
    'It is treated as an ideal capacitor: current flows only while the voltage changes, I = C × ΔV ÷ Δt. Through 10 kΩ it charges to 63% in 1 ms.',
    'Once charged, a capacitor blocks steady DC. Only changes get through.'
  ],
  motor: [
    'Current in the armature coils makes a magnetic force that spins the rotor. A spinning rotor also works as a generator, making a back voltage that opposes the supply.',
    'Drive it from a 3 V source, + to +. Put a diode across it with K toward + to absorb the voltage spike when it is switched off.',
    'The winding has 3 Ω of resistance and 400 µH of inductance. At 3 V with no load it reaches about 9,500 rpm and draws about 70 mA; held still it draws the full 1 A.',
    'Current is highest at stall, when there is no back voltage. A stalled motor runs hot quickly.'
  ],
  fuse: [
    'A fuse is a thin metal link that melts and opens the circuit when too much current flows for too long. It protects wires and parts from overheating.',
    'Put it in series, close to the source, on the path you want to protect. Use Repair to replace a blown link.',
    'The 250 mA fuse is only 0.16 Ω. Its heating follows I² × t: at twice its rating it opens in about 13 ms, just over its rating it takes much longer, and at or below its rating it never opens.',
    'The rating is not an instant trip point. A short spike above it may pass without blowing the fuse.'
  ],
  volt: [
    'A voltmeter measures the potential difference between its two leads. The needle shows 0 to 10 V.',
    'Connect it across the part you are measuring, in parallel. Put + on the higher-voltage side or the needle pushes against its stop.',
    'This analog meter draws a little current: 20 kΩ per volt on the 10 V range gives 200 kΩ. That is far more than most circuit parts, so it barely changes what it measures.',
    'Across very large resistors, around 100 kΩ, the meter’s own current pulls the reading down. A digital meter’s 10 MΩ input avoids this.'
  ],
  amp: [
    'An ammeter measures the current flowing through it. Inside, a small shunt resistor turns the current into a tiny voltage that moves the needle.',
    'Break the circuit and insert the meter in series. The current must pass through it, entering at +.',
    'The 100 mΩ shunt drops only 0.1 V at 1 A, so it barely changes the current it measures. A 1 A fuse protects the meter.',
    'Connected across a battery, the ammeter’s tiny resistance makes a short. Its fuse blows to protect it.'
  ],
  dmm: [
    'A digital multimeter measures voltage, current or resistance, chosen with the rotary dial. OFF disconnects the inputs.',
    'Use V across a part, A in series, and Ω on a part with no power. The black lead always goes to COM.',
    'On V the input is 10 MΩ, so it barely disturbs the circuit. On A a fused 100 mΩ shunt carries the current, and on Ω the meter pushes 1 µA through the part and converts the voltage it measures to ohms.',
    'Measuring resistance in a powered circuit gives a wrong reading. Switch off or remove the part first.'
  ],
  probe: [
    'A logic probe shows whether a point in a digital circuit is high, low or neither. It is quicker than a meter for checking logic.',
    'Clip the tip onto the node you want to test. It draws almost no current, so it does not change the level it reads.',
    'Above 3.5 V the red lamp lights for high; below 1.5 V the green lamp lights for low. Between those, and on a floating wire, both stay dark.',
    'A dark probe does not mean 0. It means the level is invalid or nothing is driving the wire.'
  ],
  input: [
    'A logic switch sets one signal to 0 or 1. Flip the lever to 1 and its LED lights.',
    'Connect Y to a gate input. The board’s ground and 5 V supply are connected automatically.',
    'The schematic draws it as a switch to +5 V with a 10 kΩ pull-down, so 0 is a clean 0 V rather than a floating wire. ' +
      outputs,
    'A gate input with nothing connected is not 0. Use a switch or a pull-down to give it a definite level.'
  ],
  button: [
    'A logic button gives a 1 only while you press it. Real contacts bounce, so one press can make several quick pulses.',
    'Connect Y to a clock or counter input to count presses. Turn Debounce on to clean up the signal.',
    'For the first 5 ms after a press the output flickers every millisecond, like real bouncing contacts. Debounce holds the output steady instead. ' +
      outputs,
    'A counter clocked by a bouncy button jumps by several counts per press. Turn Debounce on, or use the clock.'
  ],
  clock: [
    'A clock produces a square wave that switches between 0 and 1 over and over. It sets the pace of counters and flip-flops.',
    'Connect Y to a CLK input. Set the frequency from 0.5 Hz to 1,000 Hz with the knob; the LED blinks in time.',
    'Each period is half high and half low. ' + outputs,
    'Above about 20 Hz the LED and display change too fast for your eye to follow. The circuit still counts every edge.'
  ],
  not: [
    'A NOT gate, or inverter, outputs the opposite of its input. A 1 in gives a 0 out, and a 0 in gives a 1 out.',
    'Drive input A and read output Y. Power and ground come from the board.',
    logic + ' ' + outputs,
    'An input left floating gives an unpredictable output. Always drive A.'
  ],
  and: [
    'An AND gate outputs 1 only when both A and B are 1. Any 0 in gives a 0 out.',
    two,
    logic + ' ' + outputs,
    'A floating input can read as either level and flicker. Give every input a switch or a pull-down.'
  ],
  or: [
    'An OR gate outputs 1 when A or B, or both, are 1. Only two 0s give a 0.',
    two,
    logic + ' ' + outputs,
    'A floating input can read as 1 and hold the output high. Give every input a switch or a pull-down.'
  ],
  nand: [
    'A NAND gate outputs 0 only when both A and B are 1. It is an AND followed by a NOT, and any logic circuit can be built from NANDs alone.',
    two,
    logic +
      ' Inside, two P-channel transistors in parallel pull Y up and two N-channel transistors in series pull it down. ' +
      outputs,
    'A floating input makes the output unpredictable. Give every input a switch or a pull-down.'
  ],
  nor: [
    'A NOR gate outputs 1 only when both A and B are 0. It is an OR followed by a NOT.',
    two,
    logic + ' ' + outputs,
    'A floating input can read as 1 and force the output low. Give every input a switch or a pull-down.'
  ],
  xor: [
    'An XOR gate outputs 1 when exactly one of A and B is 1. Two equal inputs give 0, which makes it the sum bit of a binary adder.',
    two,
    logic + ' ' + outputs,
    'XOR is not the same as OR: 1 and 1 give 0. Check the truth table.'
  ],
  flip: [
    'A D flip-flop is a 1-bit memory. On each rising clock edge it copies D to Q and then holds it until the next edge.',
    'Drive D and CLK, then read Q and its opposite Q̅. Feed Q̅ back to D and it toggles on every edge, halving the clock frequency.',
    logic + ' Q changes only when CLK goes from 0 to 1. ' + outputs,
    'Changing D does nothing on its own. Q only updates on the next rising edge of CLK.'
  ],
  count: [
    'A 4-bit counter adds one on each rising clock edge, counting 0 to 15 in binary and then wrapping to 0. A 1 on R clears it to 0.',
    'Drive CLK and R. Read the count on Q0 (1s), Q1 (2s), Q2 (4s) and Q3 (8s); CO pulses as it wraps to 0.',
    logic + ' ' + outputs,
    'Leaving R floating can clear the count at random. Tie it low, or to logic that resets at the right number.'
  ],
  bcd: [
    'A BCD decoder turns a 4-bit number into the seven segment signals that show it as a digit. It translates binary into a shape you can read.',
    'Drive inputs 1, 2, 4 and 8 from a counter’s Q0–Q3. Connect a–g to the display’s a–g, ideally with one ribbon cable.',
    logic +
      ' Codes 0–9 light the matching segments; codes 10–15 blank the display. ' +
      outputs,
    'Swapping two of the a–g wires gives scrambled digits. Match each letter on both boards.'
  ],
  display: [
    'A 7-segment display lights up to seven bars, a to g, to draw the digits 0–9. Each bar is an LED.',
    'Connect a–g to a decoder’s a–g outputs. Segment a is the top bar, then b to f go clockwise and g is the middle bar.',
    'Each segment is a red LED behind 470 Ω, so a 5 V input lights it with about 6 mA. ' +
      logic,
    'Wiring segments in the wrong order shows shapes that are not digits. A ribbon cable keeps a–g in order.'
  ],
  timer: [
    'A 555 timer chip makes repeating pulses or a single timed pulse. Here it is wired to blink: it charges a capacitor and discharges it again, switching OUT each time.',
    'Join TR (trigger, pin 2) and TH (threshold, pin 6) to the capacitor. Connect R1 from +5 (pin 8) to DIS (pin 7), R2 from DIS to TH, and the capacitor to GND (pin 1). Read OUT on pin 3.',
    'Inside, two comparators watch the capacitor: at ⅔ of 5 V OUT goes low and DIS empties the capacitor through R2; at ⅓ OUT goes high again. The frequency is f ≈ 1.44 ÷ ((R1 + 2 × R2) × C).',
    'Without R1, DIS would short +5 straight to ground when it switches on. Always keep a resistor between +5 and DIS.'
  ]
};
export function reference(k: string): Entry {
  const m = model(k);
  if (m === 'bulb') return bulb(k);
  if (m === 'led') return led(k);
  return parts[k] || parts[m];
}
