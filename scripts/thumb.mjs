import { chromium } from 'playwright';
import sharp from 'sharp';
import { keys } from '../src/bench/config.ts';
let b = await chromium.launch({ headless: true, channel: 'chrome' });
let p = await b.newPage({ viewport: { width: 500, height: 566 } });
await p.goto(process.env.BENCH_URL + '/?thumbnail');
await p.addStyleTag({
  content:
    'body,main,:root{background:none!important}.scene:after,main>:not(.scene),header,.scene>:not(canvas){visibility:hidden!important}'
});
await p.waitForFunction(
  () => window.load && document.querySelector('canvas[data-backend]')
);
// Name parts to redraw only those: node scripts/thumb.mjs pack aa
for (let k of keys.filter(
  (k) => !process.argv[2] || process.argv.includes(k)
)) {
  await p.evaluate((k) => window.load(k), k);
  await p.waitForTimeout(k === 'pack' ? 1200 : 340);
  let buf = await p.screenshot({
    omitBackground: true,
    clip: { x: 0, y: 66, width: 500, height: 500 }
  });
  await sharp(buf)
    .trim({ threshold: 4 })
    .resize(220, 170, { fit: 'inside' })
    .webp({ quality: 94 })
    .toFile('public/thumb/' + k + '.webp');
}
await b.close();
