import sharp from 'sharp';
import pngToIco from 'png-to-ico';
import { writeFileSync } from 'node:fs';
for (const [file, size] of Object.entries({
  logo: 1024,
  'android-chrome-512x512': 512,
  'android-chrome-192x192': 192,
  'apple-touch-icon': 180,
  'favicon-32x32': 32,
  'favicon-16x16': 16,
  favicon: 64
})) {
  await sharp('public/logo.svg')
    .resize(size, size)
    .png()
    .toFile('public/' + file + '.png');
}
writeFileSync(
  'public/favicon.ico',
  await pngToIco([
    'public/favicon-16x16.png',
    'public/favicon-32x32.png',
    'public/favicon.png'
  ])
);
