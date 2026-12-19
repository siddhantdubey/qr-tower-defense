// Dev screenshots straight from game.src.js (no packing). Usage: node tools/dev-shot.mjs [seed]
import fs from 'fs';
import { launch, phonePage, tap, step, serve } from './harness.mjs';
const src = fs.readFileSync(new URL('../game.src.js', import.meta.url), 'utf8');
const seed = process.argv[2] || 1234;
const b = await launch();
const { page, errors } = await phonePage(b, { seed: +seed });
const { server, url } = await serve(new URL('..', import.meta.url).pathname);
await page.goto(url + '/dev/');
await step(page, 30);
fs.mkdirSync('shots', { recursive: true });
await page.screenshot({ path: 'shots/dev-title.png' });
// place towers along the path: tap every grass tile near the path with the bolt tower selected
const grid = await page.evaluate(() => grid.map(v => typeof v === 'object' ? 9 : v));
const near = [];
for (let y = 0; y < 15; y++) for (let x = 0; x < 10; x++) {
  if (grid[y * 10 + x]) continue;
  let n = 0;
  for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) if (grid[(y+dy)*10+x+dx] === 1 && x+dx>=0 && x+dx<10) n++;
  if (n >= 3) near.push([x, y, n]);
}
near.sort((a, b) => b[2] - a[2]);
const placeAt = async (k, [x, y]) => { await tap(page, k * 25 + 12, 172); await tap(page, x * 10 + 5, 12 + y * 10 + 5); };
await placeAt(0, near[0]); await placeAt(1, near[1]); await placeAt(2, near[2]);
await tap(page, 90, 172);            // start wave 1
await step(page, 60 * 8);
await page.screenshot({ path: 'shots/dev-wave1.png' });
await page.evaluate(() => { gold = 2000; });
for (let i = 3; i < 9 && i < near.length; i++) await placeAt(i % 3, near[i]);
await tap(page, near[0][0] * 10 + 5, 12 + near[0][1] * 10 + 5);  // select tower
await tap(page, 15, 172); await tap(page, 15, 172);             // upgrade twice
await page.evaluate(() => { wave = 9; });
await tap(page, near[0][0] * 10 + 5, 12 + near[0][1] * 10 + 5);
await step(page, 60 * 9);
await tap(page, 90, 172);
await step(page, 60 * 12);
await tap(page, near[1][0] * 10 + 5, 12 + near[1][1] * 10 + 5);  // select cannon to show menu + range
await step(page, 3);
await page.screenshot({ path: 'shots/dev-wave10.png' });
await page.evaluate(() => { lives = 1; });
await step(page, 60 * 40);
await page.screenshot({ path: 'shots/dev-over.png' });
console.log('errors:', errors.length ? errors : 'none');
await b.close(); server.close();
