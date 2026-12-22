import type { Circuit } from './config.ts';
import { tidy } from './schematic.ts';
// Lays out a sheet away from the page, which keeps animating meanwhile.
// Answers with the places alone, in the order of the parts.
self.onmessage = ({ data }: MessageEvent<Circuit>) =>
  self.postMessage(
    tidy(data).parts.map(({ sx, sz, sr, sf }) => ({ sx, sz, sr, sf }))
  );
