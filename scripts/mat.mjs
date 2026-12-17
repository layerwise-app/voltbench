import * as k from 'ktx-parse';
import { zstdCompressSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { config } from '../src/bench/config.ts';
const size = 1024,
  rgba = Buffer.alloc(size * size * 4),
  base = Buffer.from(config.mat.slice(1), 'hex');
let seed = 6355;
for (let y = 0; y < size; y++)
  for (let x = 0; x < size; x++) {
    const offset = (y * size + x) * 4;
    const a = Math.min(x % 512, 512 - (x % 512)),
      b = Math.min(y % 512, 512 - (y % 512));
    const major = (a <= 1 && b <= 9) || (b <= 1 && a <= 9);
    const alpha = major ? 0.42 : x % 128 < 2 || y % 128 < 2 ? 0.14 : 0;
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    for (let j = 0; j < 3; j++)
      rgba[offset + j] =
        base[j] * (1 - alpha) + [196, 230, 200][j] * alpha + seed / 2 ** 28;
    rgba[offset + 3] = 255;
  }
const data = k.createDefaultContainer();
Object.assign(data, {
  pixelWidth: size,
  pixelHeight: size,
  vkFormat: k.VK_FORMAT_R8G8B8A8_SRGB,
  supercompressionScheme: k.KHR_SUPERCOMPRESSION_ZSTD,
  levels: [
    { levelData: zstdCompressSync(rgba), uncompressedByteLength: rgba.length }
  ]
});
const f = data.dataFormatDescriptor[0];
f.colorModel = k.KHR_DF_MODEL_RGBSDA;
f.bytesPlane[0] = 4;
f.samples = [0, 1, 2, 31].map((channelType, i) => ({
  channelType,
  bitOffset: i * 8,
  bitLength: 7,
  samplePosition: [0, 0, 0, 0],
  sampleLower: 0,
  sampleUpper: 255
}));
writeFileSync('public/mat.ktx2', k.write(data));
