import { chromium } from 'playwright';
import { keys } from '../src/bench/config.ts';
import { labs } from '../src/bench/labs.ts';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
const dir = join(tmpdir(), 'volt-review');
mkdirSync(dir, { recursive: true });
mkdirSync('public/og', { recursive: true });
// Name pages to capture only those: node scripts/pages.mjs / /parts/pack
const only = process.argv.slice(2).filter((a) => a.startsWith('/'));
const paths = [
  '/',
  '/bench',
  '/about',
  '/credits',
  '/gallery',
  '/labs',
  '/parts',
  ...keys.map((k) => '/parts/' + k),
  ...labs.map((_, i) => '/labs/' + (i + 1))
].filter((p) => !only.length || only.includes(p));
let browser = await chromium.launch({ channel: 'chrome', headless: true });
const baseURL = process.env.BENCH_URL;
for (let width of [1440, 390]) {
  const queue = paths.slice();
  await Promise.all(
    [1, 2].map(async () => {
      let page = await browser.newPage({
        baseURL,
        viewport: { width, height: width === 390 ? 844 : 900 }
      });
      // Share images show the bench, not the first-visit welcome card.
      await page.addInitScript(() =>
        localStorage.setItem('voltbench-welcomed', '1')
      );
      page.on('pageerror', (e) =>
        console.log('ERROR', page.url(), e.message.slice(0, 130))
      );
      page.on('console', (m) => {
        if (m.type() === 'error' && !m.text().includes('404'))
          console.log(page.url(), m.text().slice(0, 110));
      });
      while (queue.length) {
        let path = queue.shift(),
          name = path.slice(1).replace('/', '-') || 'home';
        try {
          let res = await page.goto(path, {
            waitUntil: 'domcontentloaded',
            timeout: 10000
          });
          if (
            res.status() !== 200 ||
            !(await page.title()).includes('Voltbench')
          )
            console.log('problem', path, res.status(), await page.title());
          if (await page.locator('canvas').count()) {
            await page.waitForSelector('canvas[data-backend]', {
              timeout: 8000
            });
            await page.waitForSelector('.scene .loading', {
              state: 'detached',
              timeout: 4000
            });
            await page.waitForTimeout(450);
          } else await page.waitForTimeout(275);
          if (
            await page.evaluate(
              () => document.documentElement.scrollWidth > innerWidth
            )
          )
            console.log('overflow', path);
          let file = join(dir, name + '-' + width + '.jpg');
          await page.screenshot({
            path: file,
            quality: 82,
            fullPage: true,
            timeout: 6000
          });
          if (width === 1440 && !process.argv.includes('--verify')) {
            let img = sharp(file),
              size = await img.metadata();
            if (
              ['parts', 'credits', 'about', 'labs', 'gallery'].includes(name)
            ) {
              const text = await page.locator('h1').innerText();
              await page.goto('/');
              await page.waitForSelector('#partL1');
              await page.waitForTimeout(500);
              await page.evaluate((text) => {
                const tag = document.querySelector('.views');
                tag.textContent = text;
                Object.assign(tag.style, {
                  fontWeight: '750',
                  fontSize: '28px',
                  padding: '8px 22px',
                  top: '46px'
                });
              }, text);
              img = sharp(await page.screenshot());
              size = await img.metadata();
            }
            if (size.height > 900)
              img = img.extract({ top: 0, left: 0, width, height: 900 });
            await img
              .resize(1200, 630, { position: 'centre' })
              .jpeg({ quality: 86 })
              .toFile('public/og/' + name + '.jpg');
          }
        } catch (e) {
          console.log(path, e.message.slice(0, 140));
        }
      }
      await page.close();
    })
  );
  console.log('Finished', width, dir);
}
let p = await browser.newPage({ baseURL });
for (let path of [
  '/sign-in',
  '/sign-up',
  '/dashboard',
  '/robots.txt',
  '/sitemap.xml'
])
  console.log(path, (await p.goto(path)).status());
await browser.close();
