// Renders each gallery example's bench to public/gallery/<slug>.webp.
// Run against the dev server: BENCH_URL=http://127.0.0.1:3000 pnpm gallery
import { chromium } from 'playwright';
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { examples, slug } from '../src/bench/circuits.ts';
mkdirSync('public/gallery', { recursive: true });
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu']
});
// Below the desktop breakpoint the bench centers on the mat with no side
// columns; hiding the chrome leaves just the circuit.
const page = await browser.newPage({
  baseURL: process.env.BENCH_URL,
  viewport: { width: 840, height: 560 },
  deviceScaleFactor: 1.5
});
await page.addInitScript(() => localStorage.setItem('voltbench-welcomed', '1'));
page.on('pageerror', (e) => console.log('ERROR', e.message.slice(0, 140)));
async function render(url) {
  await page.goto(url);
  await page.addStyleTag({
    content:
      'header,main>:not(.scene),.scene>:not(canvas){display:none!important}main,.scene{inset:0!important;top:0!important;height:100dvh!important;border-radius:0!important}'
  });
  await page.waitForSelector('canvas[data-backend]', { timeout: 20000 });
  await page
    .waitForSelector('.scene .loading', { state: 'detached', timeout: 15000 })
    .catch(() => {});
  // Let current settle so lamps glow and dots flow.
  await page.waitForTimeout(3200);
  return sharp(await page.screenshot())
    .raw()
    .toBuffer({ resolveWithObject: true });
}
// The empty mat is the reference: whatever differs from it is the circuit,
// so each card crops to its bench at a 3:2 frame.
const empty = await render(
  '/bench#' + encodeURIComponent('{"title":"","parts":[],"wires":[]}')
);
// Name cards to redraw only those: node scripts/gallery.mjs series-bulbs
for (const [i, e] of examples.entries()) {
  if (process.argv[2] && !process.argv.includes(slug(e.title))) continue;
  const { data, info } = await render('/bench?example=' + i),
    { width: w, height: h, channels: n } = info;
  let x0 = w,
    y0 = h,
    x1 = 0,
    y1 = 0;
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2) {
      const k = (y * w + x) * n;
      if (
        Math.max(
          Math.abs(data[k] - empty.data[k]),
          Math.abs(data[k + 1] - empty.data[k + 1]),
          Math.abs(data[k + 2] - empty.data[k + 2])
        ) > 48
      ) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
    }
  const pad = 0.08 * Math.max(x1 - x0, (y1 - y0) * 1.5),
    cw = Math.min(w, Math.max(x1 - x0 + pad * 2, (y1 - y0 + pad * 2) * 1.5)),
    ch = Math.min(h, cw / 1.5),
    left = Math.round(Math.min(w - cw, Math.max(0, (x0 + x1 - cw) / 2))),
    top = Math.round(Math.min(h - ch, Math.max(0, (y0 + y1 - ch) / 2)));
  await sharp(data, { raw: info })
    .extract({ left, top, width: Math.round(cw), height: Math.round(ch) })
    .resize(900, 600, { fit: 'cover' })
    .webp({ quality: 84 })
    .toFile('public/gallery/' + slug(e.title) + '.webp');
  console.log(slug(e.title));
}
await browser.close();
