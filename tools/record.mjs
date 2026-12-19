// Gameplay capture from the real QR payload (loader + fragment from the decoded QR text), bot-played.
// Frames are read straight off the 100x186 canvas, then ffmpeg scales 10x nearest-neighbour and pads to 1080x1920.
// usage: node tools/record.mjs [seed] [seconds_of_video] [speedup]
import fs from 'fs'; import { execFileSync } from 'child_process';
import { launch, phonePage, tap, step, serve } from './harness.mjs';
import { scanMap } from './boot-test.mjs';
const ROOT = new URL('..', import.meta.url).pathname;
const [seed = '4444', secs = '55', speed = '2', warm = '0'] = process.argv.slice(2);   // warm = unrecorded seconds of play first
const FPS = 30, perFrame = 60 / FPS * +speed;   // sim frames (60 Hz) per captured frame
const tmp = fs.mkdtempSync('/tmp/qrtd-rec-'); fs.copyFileSync(ROOT + 'loader.html', tmp + '/q');
const frames = fs.mkdtempSync('/tmp/qrtd-frames-');
const { server, url } = await serve(tmp);
const b = await launch(); const { page, errors } = await phonePage(b, { seed: +seed });
const text = fs.readFileSync(ROOT + 'dist/payload-oneclick.txt', 'utf8');
await page.goto(url + '/q' + text.slice(text.indexOf('#')));
await page.waitForSelector('canvas'); await step(page, 5);
const { spots } = await scanMap(page);
let k = 0, f = 0;
const grab = async () => {
  const d = await page.evaluate(() => document.querySelector('canvas').toDataURL());
  fs.writeFileSync(`${frames}/${String(f++).padStart(5, '0')}.png`, Buffer.from(d.split(',')[1], 'base64'));
};
const build = async () => { if (k < spots.length) { const [x, y] = spots[k]; await tap(page, [0, 0, 1, 2][k % 4] * 25 + 12, 172); await tap(page, x * 10 + 5, 12 + y * 10 + 5); k++; } };
// warm-up: same bot, unrecorded, so the clip starts with a built-up defence
for (let w = 0; w < +warm; w++) {
  if (w == 0) { await build(); await build(); await build(); await tap(page, 90, 172); }
  if (w % 3 == 0) await build();
  if (w % 4 == 2 && k) { const [x, y] = spots[w % k]; await tap(page, x * 10 + 5, 12 + y * 10 + 5); }
  if (w % 5 == 0) await tap(page, 90, 172);
  await step(page, 60);
}
const total = +secs * FPS;
for (let i = 0; i < total; i++) {
  const simSec = i * perFrame / 60;
  if (!+warm && (i == 15 || i == 30 || i == 45)) await build(); // first towers, then...
  if (!+warm && i == 60) await tap(page, 90, 172);            // ...first wave
  if (i > 60 && i % Math.round(90 / +speed) == 0) await build();
  if (i > 60 && i % Math.round(150 / +speed) == 7 && k) { const [x, y] = spots[(i / 7 | 0) % k]; await tap(page, x * 10 + 5, 12 + y * 10 + 5); }
  if (i > 60 && i % Math.round(240 / +speed) == 0) await tap(page, 90, 172);
  await step(page, perFrame);
  await grab();
}
await b.close(); server.close();
fs.mkdirSync(ROOT + 'video', { recursive: true });
const out = ROOT + `video/gameplay${+warm ? '-late' : ''}.mp4`;
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', `${frames}/%05d.png`,
  '-vf', 'scale=1000:1860:flags=neighbor,pad=1080:1920:40:30:color=0x221111', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', out]);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${frames}/${String(f - 1).padStart(5, '0')}.png`, '-vf', 'scale=1000:1860:flags=neighbor', ROOT + 'video/last-frame.png']);
console.log(JSON.stringify({ frames: f, seconds: f / FPS, sim_seconds: f * perFrame / 60, errors, out }));
