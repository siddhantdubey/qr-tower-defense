// Balance check on the dev build: a reasonable bot plays several seeds at 1x simulated time.
// Reports wave reached and minutes survived. usage: node tools/balance.mjs [seeds...]
import { launch, phonePage, tap, step, serve } from './harness.mjs';
import { scanMap } from './boot-test.mjs';
const seeds = process.argv.slice(2).map(Number);
if (!seeds.length) seeds.push(11, 222, 3333, 4444, 5555);
const { server, url } = await serve(new URL('..', import.meta.url).pathname);
const b = await launch();
const out = [];
for (const seed of seeds) {
  const { page, errors } = await phonePage(b, { seed });
  await page.goto(url + '/dev/');
  await step(page, 5);
  const { spots } = await scanMap(page);
  let k = 0, sec = 0;
  const placeOrUpgrade = async () => {
    const st = await page.evaluate(() => ({ gold, over, wave, waveT, lives, n: towers.length, ls: towers.map(t => t.l) }));
    if (st.over) return st;
    // mix: 2 bolts, 1 cannon, 1 frost per 4 builds; upgrade when an affordable upgrade exists and >= 6 towers
    const type = [0, 0, 1, 2][k % 4], cost = [25, 45, 35][type];
    if ((st.n < 6 || st.n < spots.length && st.gold > 150) && st.gold >= cost && k < spots.length) {
      await tap(page, type * 25 + 12, 172); const [x, y] = spots[k++]; await tap(page, x * 10 + 5, 12 + y * 10 + 5);
    } else if (st.n) {
      const i = st.ls.indexOf(Math.min(...st.ls)); if (st.ls[i] < 2) { const [x, y] = spots[i]; await tap(page, x * 10 + 5, 12 + y * 10 + 5); }
    }
    if (st.waveT >= 0 && (st.wave == 0 || st.waveT < 6)) await tap(page, 90, 172);
    return st;
  };
  let st;
  while (sec < 1200) { st = await placeOrUpgrade(); if (st.over) break; await step(page, 60); sec++; }
  // idle player: how fast does doing nothing lose?
  out.push({ seed, wave: st.wave, minutes: +(sec / 60).toFixed(1), lives: st.lives, towers: st.n, errors: errors.length });
  console.log(JSON.stringify(out.at(-1)));
  await page.close();
}
{ // do-nothing baseline
  const { page } = await phonePage(b);
  await page.goto(url + '/dev/?11'); await step(page, 5); await tap(page, 90, 172);
  let s = 0; while (s < 600 && !(await page.evaluate(() => over))) { await step(page, 60); s++; if (s % 10 == 0) await page.evaluate(() => waveT >= 0 && startWave()); }
  console.log('idle player lost at wave', await page.evaluate(() => wave), 'after', (s / 60).toFixed(1), 'min');
}
await b.close(); server.close();
