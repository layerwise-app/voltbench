// A motor at thousands of rpm turns its fan further between two 60 fps
// frames than the gap between blades, so drawn honestly it strobes or seems
// to run backwards. Above this rate the bench shows the rotor slowed by a
// clean 1-2-5 ratio and its label says so, like the X-ray does.
export const spinTop = 25; // rad/s shown at most, about 4 turns a second
const ratios = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000];
const held = new Map<string, number>();

// The ratio a part's rotor is shown at. Each part keeps its last ratio until
// the speed clearly leaves its band, so a motor settled near a boundary does
// not flicker between two ratios.
export function spinRatio(id: string, omega: number) {
  const w = Math.abs(omega);
  let k = Math.max(0, ratios.indexOf(held.get(id) ?? 1));
  while (k < ratios.length - 1 && w / ratios[k] > spinTop) k++;
  while (k > 0 && w / ratios[k - 1] < spinTop * 0.88) k--;
  held.set(id, ratios[k]);
  return ratios[k];
}

// How far the shown rotor turns this frame. Capped well under half the
// spacing of a five-blade fan (0.63 rad), so even a dropped frame never
// reads as turning backwards.
export function spinStep(id: string, omega: number, dt: number) {
  const step = (omega / spinRatio(id, omega)) * dt;
  return Math.max(-0.4, Math.min(0.4, step));
}

export function rpmLabel(id: string, omega: number, moving: boolean) {
  const rpm = Math.round((omega * 30) / Math.PI),
    slow = moving ? spinRatio(id, omega) : 1;
  return (
    rpm.toLocaleString('en-US') +
    ' rpm' +
    (slow > 1 ? ' · shown 1/' + slow : '')
  );
}
