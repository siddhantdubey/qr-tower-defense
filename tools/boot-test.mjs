// Boot the game exactly as a phone would, from the decoded QR text:
//   one-tap: local copy of the loader served at /q, plus the fragment from the QR payload
//   purist:  navigate to the data: URI itself
// Then a bot plays for N simulated seconds (pixel-reading only: it finds path tiles by colour, builds next
// to them, starts waves, upgrades). Checks: no errors, towers appear, HUD changes; reports per-frame CPU cost.
import fs from 'fs';
import { launch, launchWebkit, phonePage, tap, step, serve, readCanvas } from './harness.mjs';

const W = 100;
const px = (d, x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 8);
const SAND = [0xcc, 0xbb, 0x88];

// tiles (x, y) whose centre pixel is path sand; grass tiles next to the path ranked by how much path they see
export async function scanMap(page) {
  const d = await readCanvas(page);
  const path = new Set(), spots = [];
  for (let y = 0; y < 15; y++) for (let x = 0; x < 10; x++) if (same(px(d, x * 10 + 5, 12 + y * 10 + 5), SAND)) path.add(x + ',' + y);
  for (let y = 0; y < 15; y++) for (let x = 0; x < 10; x++) {
    if (path.has(x + ',' + y)) continue;
    let n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (path.has((x + dx) + ',' + (y + dy))) n++;
    if (n) spots.push([x, y, n]);
  }
  spots.sort((a, b) => b[2] - a[2]);
  return { path, spots, d };
}

export async function botPlay(page, seconds, { onSecond } = {}) {
  const costs = [];
  const { spots, d: d0 } = await scanMap(page);
  const hud0 = d0.slice(0, W * 12 * 4).join();
  let built = 0, k = 0;
  const tryBuild = async () => {   // cycle tower types along the best spots
    if (k >= spots.length) return;
    const [x, y] = spots[k];
    await tap(page, (k % 3) * 25 + 12, 172);
    await tap(page, x * 10 + 5, 12 + y * 10 + 5);
    k++;
  };
  for (let i = 0; i < 3; i++) await tryBuild();
  await tap(page, 90, 172);   // first wave
  for (let s = 0; s < seconds; s++) {
    if (s % 4 == 0) await tryBuild();
    if (s % 7 == 3 && k) { const [x, y] = spots[s % k]; await tap(page, x * 10 + 5, 12 + y * 10 + 5); }   // upgrade
    if (s % 5 == 0) await tap(page, 90, 172);   // send next wave early
    const c = await page.evaluate(() => { const a = []; for (let i = 0; i < 60; i++) { const t = performance.now(); window.__step(1); a.push(performance.now() - t); } return a; });
    costs.push(...c);
    if (onSecond) await onSecond(s);
  }
  const d1 = (await scanMap(page)).d;
  // some spots are trees (unbuildable), so count every spot tried
  for (let i = 0; i < k; i++) { const [x, y] = spots[i]; if (!same(px(d0, x * 10 + 5, 12 + y * 10 + 2), px(d1, x * 10 + 5, 12 + y * 10 + 2))) built++; }
  costs.sort((a, b) => a - b);
  return { frames: costs.length, p50_ms: +costs[costs.length >> 1].toFixed(2), p95_ms: +costs[costs.length * .95 | 0].toFixed(2),
    max_ms: +costs[costs.length - 1].toFixed(2), towers_seen: built, hud_changed: d1.slice(0, W * 12 * 4).join() !== hud0 };
}

export async function bootTest(OUT, targets) {
  const ROOT = new URL('..', import.meta.url).pathname;
  const tmp = fs.mkdtempSync('/tmp/qrtd-site-');
  fs.copyFileSync(ROOT + 'loader.html', tmp + '/q');
  const { server, url } = await serve(tmp);
  const res = {};
  const b = await launch();
  try {
    for (const mode of ['oneclick', 'purist']) {
      if (!targets[mode]?.pack?.qr?.decode_ok) { res[mode] = 'skipped (does not fit / decode failed)'; continue; }
      const text = fs.readFileSync(OUT + `payload-${mode}.txt`, 'utf8');
      const { page, errors } = await phonePage(b, { seed: 7 });   // fixed map (seeded Math.random): reproducible
      await page.goto(mode == 'oneclick' ? url + '/q' + text.slice(text.indexOf('#')) : text);
      await page.waitForSelector('canvas', { timeout: 5000 });
      await step(page, 10);
      const r = await botPlay(page, mode == 'oneclick' ? 60 : 20);
      // a real resize event must keep the canvas scaled (it once fell back to its native 100x186 px)
      const ch = () => page.evaluate(() => Math.round(document.querySelector('canvas').getBoundingClientRect().height));
      const h0 = await ch();
      await page.evaluate(() => dispatchEvent(new Event('resize')));
      r.resize_ok = h0 > 186 && await ch() == h0;
      await page.screenshot({ path: OUT + `boot-${mode}.png` });
      res[mode] = { ...r, errors, ok: !errors.length && r.towers_seen >= 3 && r.hud_changed && r.resize_ok && r.p95_ms < 8 };
    }
    // the one-tap URL again in WebKit (Safari's engine), with the iPhone URL cap checked
    const text = fs.readFileSync(OUT + 'payload-oneclick.txt', 'utf8');
    if (targets.oneclick?.pack?.qr?.decode_ok) {
      const wk = await launchWebkit();
      try {
        const { page, errors } = await phonePage(wk, { seed: 7 });
        await page.goto(url + '/q' + text.slice(text.indexOf('#')));
        await page.waitForSelector('canvas', { timeout: 10000 });
        await step(page, 10);
        const r = await botPlay(page, 20);
        await page.screenshot({ path: OUT + 'boot-oneclick-webkit.png' });
        res.webkit = { ...r, errors, url_chars: text.length,
          ok: !errors.length && r.towers_seen >= 3 && r.hud_changed && text.length <= targets.oneclick.pack.url_limit };
      } finally { await wk.close(); }
    }
  } finally {
    await b.close();
    server.close();
  }
  res.ok = Object.values(res).every(r => typeof r == 'string' || r.ok);
  return res;
}
