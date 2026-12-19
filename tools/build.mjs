// One command: source -> minified (per target flags) -> deflate -> QR (one-tap + purist) -> decode + byte-compare -> boot tests.
// usage: node tools/build.mjs [--label "milestone"] [--rr] [--no-test] [--prefix https://www.siddubey.com/q#]
import fs from 'fs';
import { execFileSync } from 'child_process';
import { minify } from 'terser';
import { TARGETS, terserOptsFor } from './terser-opts.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args[i + 1]; };
const label = opt('--label', '');
const prefix = opt('--prefix', 'https://www.siddubey.com/q#');   // www: no redirect hop, and every URL char counts
const OUT = ROOT + 'dist/';
fs.mkdirSync(OUT, { recursive: true });
const src = fs.readFileSync(ROOT + 'game.src.js', 'utf8');
const py = (...a) => execFileSync(ROOT + '.venv/bin/python', a, { encoding: 'utf8' }).trim().split('\n').pop();

const summary = { label, time: new Date().toISOString(), prefix, src_bytes: Buffer.byteLength(src), targets: {} };
for (const [name, flags] of Object.entries(TARGETS)) {
  const min = (await minify(src, terserOptsFor(flags))).code.trim().replace(/;$/, '');
  fs.writeFileSync(OUT + `game.${name}.min.js`, min);
  const t = { flags, min_bytes: Buffer.byteLength(min) };
  if (name === 'full') {   // not a QR target: size only (what everything would cost)
    t.deflate_bytes = +py('-c', `import sys;sys.path.insert(0,'${ROOT}tools');from pack import *;print(len(deflate_raw_zopfli(open('${OUT}game.full.min.js','rb').read(),200)))`);
  } else {
    t.pack = JSON.parse(py(ROOT + 'tools/pack.py', OUT + `game.${name}.min.js`, OUT, prefix, ROOT + 'loader.html', name));
    t.deflate_bytes = t.pack.payload_bytes;
  }
  if (args.includes('--rr')) {
    const { Packer } = await import('roadroller');
    const packer = new Packer([{ data: min, type: 'js', action: 'eval' }], {});
    await packer.optimize(1);
    const { firstLine, secondLine } = packer.makeDecoder();
    fs.writeFileSync('/tmp/rr.js', firstLine + secondLine);
    t.roadroller = { rr_bytes: (firstLine + secondLine).length,
      rr_zopfli: +py('-c', `import sys;sys.path.insert(0,'${ROOT}tools');from pack import *;print(len(deflate_raw_zopfli(open('/tmp/rr.js','rb').read(),100)))`) };
  }
  summary.targets[name] = t;
  const p = t.pack;
  console.log(`${name.padEnd(8)} min ${t.min_bytes}  deflate ${t.deflate_bytes}` + (p ? `  QR ${p.qr_bits}/${p.v40_data_bits} bits fits=${p.fits_v40} decode=${p.qr?.decode_ok} max_payload=${p.max_payload}` + (p.url_chars ? `  URL ${p.url_chars}/${p.url_limit} chars` : '') : '') + (t.roadroller ? `  roadroller ${t.roadroller.rr_bytes} -> zopfli ${t.roadroller.rr_zopfli}` : ''));
}

if (!args.includes('--no-test')) {
  const { bootTest } = await import('./boot-test.mjs');
  summary.test = await bootTest(OUT, summary.targets);
  console.log('test', JSON.stringify(summary.test));
}
fs.writeFileSync(OUT + 'build.json', JSON.stringify(summary, null, 1));

// SIZE_LADDER.csv is regenerated from archived snapshots by tools/ladder.mjs (one row format, re-measured together);
// --label just records the milestone in build.json.
// ---- deliverables at the repo root + the (non-QR) full edition with sound ----
for (const f of ['qr-oneclick.png', 'qr-oneclick.svg', 'qr-purist.png', 'qr-purist.svg', 'payload-oneclick.txt', 'payload-purist.txt'])
  if (fs.existsSync(OUT + f)) fs.copyFileSync(OUT + f, ROOT + f);
fs.writeFileSync(OUT + 'full-with-sound.html', '<!-- NOT the QR edition: every feature incl. sound (' + summary.targets.full.deflate_bytes +
  ' B deflated, too big for one v40 QR). For demos only. -->\n<meta name=viewport content=width=device-width><body><script>' +
  fs.readFileSync(OUT + 'game.full.min.js', 'utf8') + '</script>');
