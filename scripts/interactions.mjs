import { chromium } from 'playwright';
import { tmpdir } from 'node:os';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { encode, circuit } from '../src/bench/circuits.ts';
import { catalog } from '../src/bench/config.ts';
const dir = join(tmpdir(), 'volt-actions');
mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (let width of [1440, 390]) {
  const page = await browser.newPage({
    baseURL: process.env.BENCH_URL,
    viewport: { width, height: width === 390 ? 844 : 900 }
  });
  let click = async (sel) => page.locator(sel).first().click({ timeout: 2500 });
  page.on('pageerror', (e) => console.log('Error', e.message.slice(0, 180)));
  page.on('console', (m) => {
    if (m.type() === 'error') console.log('Error', m.text().slice(0, 180));
  });
  let shot = async (name) => {
    await page.waitForTimeout(245);
    await page.screenshot({
      path: join(dir, name + '-' + width + '.jpg'),
      quality: 86
    });
  };
  let go = async (path = '/') => {
    await page.goto(path);
    if (path.includes('#')) await page.reload();
    await page.waitForSelector('.target', { timeout: 6000 });
    await page.waitForTimeout(320);
  };
  let toggle = async (text) => {
    if (width === 390) await click('.layers');
    await page
      .locator('.overlays button')
      .filter({ hasText: text })
      .first()
      .click({ timeout: 1800 });
    if (width === 390 && !['Graph', 'X-ray'].includes(text))
      await click('.layers');
  };
  let close = async () => page.keyboard.press('Escape');
  let drag = async (a, b) => {
    let pt = async (s) => {
      let r = await page.locator(s).boundingBox();
      return [r.x + r.width / 2, r.y + r.height / 2];
    };
    await page.mouse.move(...(await pt(a)));
    await page.mouse.down();
    await page.mouse.move(...(await pt(b)), { steps: 9 });
    await page.mouse.up();
  };
  try {
    await page.route(
      '**/models/pack.glb',
      async (route) => {
        await page.waitForTimeout(600);
        await route.continue();
      },
      { times: 1 }
    );
    await page.goto('/');
    await shot('loading');
    await page.waitForSelector('#partS1');
    await page.waitForTimeout(480);
    console.log(
      width,
      await page.locator('canvas').getAttribute('data-backend')
    );
    await shot('start');
    await click('#partS1');
    await shot('off');
    for (let j = 0; j < 3; j++) {
      await page.screenshot({
        path: join(dir, 'frame-' + width + '-' + j + '.jpg')
      });
    }
    await click('#partS1');
    await close();
    await shot('on');
    for (let a of ['Voltage', 'Heat', 'Values']) {
      await toggle(a);
      await shot(a);
    }
    await click('.views button:last-child');
    await page.waitForTimeout(450);
    await shot('schematic');
    await click('.views button:first-child');
    await close();
    await toggle('Graph');
    await shot('scope');
    await page.locator('.inspector select').selectOption('L1');
    await click('.tabs button:nth-child(2)');
    await shot('curve');
    await close();
    await go('/bench?example=12');
    await toggle('Logic');
    await click('#partA');
    await close();
    await click('#partB');
    await close();
    await shot('logic');
    await toggle('Graph');
    await click('.tabs button:last-child');
    await shot('analyzer');
    await click('.inspector>button:last-child');
    await click('.inspector button.primary');
    await page.waitForTimeout(1400);
    await shot('truth');
    await go('/');
    await drag('[data-pin="L1.0"]', '[data-pin="S1.0"]');
    await shot('rewire');
    await click('button[title="Undo"]');
    await shot('undo');
    if (width === 390) await click('.add');
    await click('.tiles button:nth-child(4)');
    await shot('building');
    await close();
    await go('/bench#' + encode(circuit('short', 'V:aa', 'V.0,V.1')));
    await shot('short');
    await go('/bench#invalid');
    await shot('error');
    await click('[title="Circuit menu"]');
    await click('.inspector>button');
    await shot('empty');
  } catch (e) {
    console.log(width, e.message.slice(0, 600));
  }
  for (let k of [
    'amp',
    'volt',
    'dmm',
    'probe',
    'aa',
    'bulb',
    'motor',
    'diode',
    'npn',
    'nand',
    'not'
  ])
    try {
      let q = circuit(
        k,
        'V:pack L:bulb T:' + k,
        k === 'probe'
          ? 'V.0,L.0,T.0 V.1,L.1'
          : k === 'amp'
            ? 'V.0,T.0 T.1,L.0 L.1,V.1'
            : 'V.0,L.0,T.0 V.1,L.1,T.1'
      );
      let meter = catalog[k].category === 'Meters';
      await go(meter ? '/bench#' + encode(q) : '/parts/' + k);
      if (!meter) await click('.scan');
      await shot(k);
    } catch (e) {
      console.log(k, e.message.slice(0, 170));
    }
  if (width === 1440) {
    for (let gl of [true, false]) {
      let q = circuit(
        '30 parts',
        Array.from(
          { length: 30 },
          (_, j) =>
            'P' + j + ':' + (j === 0 ? 'supply' : j === 29 ? 'not' : 'resistor')
        ).join(' '),
        Array.from(
          { length: 29 },
          (_, j) => 'P' + j + '.1,P' + (j + 1) + '.0'
        ).join(' ') + ' P0.0,P28.1'
      );
      await go('/bench' + (gl ? '?webgl' : '') + '#' + encode(q));
      for (let a of ['Heat', 'Voltage', 'Values', 'Logic']) await toggle(a);
      await shot('stress' + gl);
      let result = await page.evaluate(async () => {
        let samples = [],
          t = performance.now();
        for (let j = 0; j < 100; j++) {
          await new Promise(requestAnimationFrame);
          let n = performance.now();
          samples.push(n - t);
          t = n;
        }
        samples.sort((a, b) => a - b);
        return [
          document.querySelector('canvas').dataset.backend,
          samples[50],
          samples[95],
          samples.reduce((a, b) => a + b) / samples.length
        ];
      });
      console.log(result);
    }
  }
  await page.close();
}
await browser.close();
