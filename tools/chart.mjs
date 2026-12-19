// SIZE_LADDER.csv -> charts/size-ladder.svg + .png (1080x1920 portrait, for the video's shrinking sequence).
// Two panels, one y-scale each (no dual axis): deflated game bytes per milestone vs the QR budget, and the QR bits each
// encoding would need for the same payload vs the v40-L capacity. Palette validated with the dataviz validator (dark).
import fs from 'fs';
import { launch } from './harness.mjs';
const ROOT = new URL('..', import.meta.url).pathname;
const rows = fs.readFileSync(ROOT + 'SIZE_LADDER.csv', 'utf8').trim().split('\n').slice(1).map(l => {
  const m = l.match(/^(\d+),"(.*)",(.*)$/); const r = m[3].split(',');
  return { i: +m[1], label: m[2], z: +r[2], dec: +r[3], b45: +r[4], b64: +r[5], cap: +r[6] };
});
const C = { surf: '#1a1a19', t1: '#f0efec', t2: '#c3c2b7', t3: '#8a897f', grid: '#2e2d2b', orange: '#d95926', amber: '#f2a33a', blue: '#3987e5', aqua: '#199e70' };
const W = 1080, H = 1920, L = 130, R = 60, n = rows.length, pw = W - L - R, bw = pw / n;
const fmt = v => v.toLocaleString('en-US');
let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="ui-monospace, Menlo, monospace"><rect width="${W}" height="${H}" fill="${C.surf}"/>`;
const T = (x, y, t, o = '') => `<text x="${x}" y="${y}" ${o}>${t}</text>`;
s += T(L, 110, 'Shrinking a tower defense', `fill="${C.t1}" font-size="54" font-weight="700"`);
s += T(L, 165, 'into one QR code (version 40-L)', `fill="${C.t2}" font-size="38"`);

// ---- panel 1: deflated bytes ----
const y0 = 330, ph = 620, max1 = 6000, Y1 = v => y0 + ph - v / max1 * ph;
s += T(L, y0 - 90, 'Game size after minify + deflate (bytes)', `fill="${C.t1}" font-size="32"`);
for (const v of [0, 2000, 4000, 6000]) s += `<line x1="${L}" x2="${W - R}" y1="${Y1(v)}" y2="${Y1(v)}" stroke="${C.grid}" stroke-width="2"/>` + T(L - 16, Y1(v) + 10, fmt(v), `fill="${C.t3}" font-size="26" text-anchor="end"`);
rows.forEach((r, k) => {
  const x = L + k * bw + 3, w = bw - 6, top = Y1(r.z), fit = r.dec <= r.cap;
  s += `<path d="M${x} ${Y1(0)}V${top + 4}q0-4 4-4h${w - 8}q4 0 4 4V${Y1(0)}z" fill="${fit ? C.amber : C.orange}" opacity="${fit ? 1 : .8}"/>`;
});
const budget = 2917;
s += `<line x1="${L}" x2="${W - R}" y1="${Y1(budget)}" y2="${Y1(budget)}" stroke="${C.t1}" stroke-width="3" stroke-dasharray="10 8"/>`;
s += T(L + 3 * bw, Y1(budget) - 14, 'QR budget 2,917 B', `fill="${C.t1}" font-size="28" paint-order="stroke" stroke="${C.surf}" stroke-width="10"`);
// after the iPhone result the cap is the URL length (<= 4,090 chars), not the QR: budget 2,791 B
const ibudget = 2791;
s += `<line x1="${L}" x2="${W - R}" y1="${Y1(ibudget)}" y2="${Y1(ibudget)}" stroke="${C.amber}" stroke-width="3" stroke-dasharray="4 6"/>`;
s += T(L + 8 * bw, Y1(ibudget) + 40, 'iPhone budget 2,791 B', `fill="${C.amber}" font-size="28" paint-order="stroke" stroke="${C.surf}" stroke-width="10"`);
s += T(L + bw + 10, Y1(rows[0].z) + 30, `${fmt(rows[0].z)} B`, `fill="${C.t1}" font-size="28"`);
s += T(L + bw + 10, Y1(rows[0].z) + 62, 'first playable', `fill="${C.t2}" font-size="24"`);
const fk = rows.findIndex(r => r.label.includes('last full-feature'));
s += T(L + fk * bw + bw / 2, Y1(rows[fk].z) - 14, `${fmt(rows[fk].z)}`, `fill="${C.t1}" font-size="26" text-anchor="middle"`);
s += T(L + fk * bw + bw / 2, Y1(rows[fk].z) - 46, 'all features', `fill="${C.t2}" font-size="22" text-anchor="middle"`);
s += T(W - R, Y1(rows[n - 1].z) - 24, `${fmt(rows[n - 1].z)} B fits`, `fill="${C.amber}" font-size="30" font-weight="700" text-anchor="end"`);
s += T(L, Y1(0) + 44, 'milestone 1', `fill="${C.t3}" font-size="24"`) + T(W - R, Y1(0) + 44, `${n}`, `fill="${C.t3}" font-size="24" text-anchor="end"`);

// ---- panel 2: QR bits by encoding ----
const y2 = 1150, ph2 = 560, lo = 20000, hi = 65000, Y2 = v => y2 + ph2 - (v - lo) / (hi - lo) * ph2, X = k => L + k * bw + bw / 2;
s += T(L, y2 - 60, 'QR data bits needed for the same game', `fill="${C.t1}" font-size="32"`);
s += T(L, y2 - 22, 'one series per encoding of the payload', `fill="${C.t3}" font-size="24"`);
for (const v of [20000, 30000, 40000, 50000, 60000]) s += `<line x1="${L}" x2="${W - R}" y1="${Y2(v)}" y2="${Y2(v)}" stroke="${C.grid}" stroke-width="2"/>` + T(L - 16, Y2(v) + 10, (v / 1000) + 'k', `fill="${C.t3}" font-size="26" text-anchor="end"`);
s += `<line x1="${L}" x2="${W - R}" y1="${Y2(23648)}" y2="${Y2(23648)}" stroke="${C.t1}" stroke-width="3" stroke-dasharray="10 8"/>`;
s += T(L + 10, Y2(23648) + 38, 'v40-L capacity 23,648 bits', `fill="${C.t1}" font-size="26"`);
const series = [['b64', 'base64url (byte mode)', C.aqua], ['b45', 'Base45 (alphanumeric)', C.blue], ['dec', 'decimal bignum (numeric)', C.orange]];
for (const [key, name, col] of series) {
  s += `<path d="${rows.map((r, k) => (k ? 'L' : 'M') + X(k).toFixed(1) + ' ' + Y2(r[key]).toFixed(1)).join('')}" fill="none" stroke="${col}" stroke-width="4" stroke-linejoin="round"/>`;
  s += `<circle cx="${X(n - 1)}" cy="${Y2(rows[n - 1][key])}" r="8" fill="${col}" stroke="${C.surf}" stroke-width="3"/>`;
}
// direct labels at the end (text in text colours, a swatch carries identity) + legend row
const last = rows[n - 1];
const lab = [['b64', `${fmt(last.b64)}`, C.aqua, -18], ['b45', `${fmt(last.b45)}`, C.blue, -30], ['dec', `${fmt(last.dec)} fits`, C.orange, 44]];
for (const [key, t, col, dy] of lab) s += T(X(n - 1) - 14, Y2(last[key]) + dy, t, `fill="${C.t1}" font-size="26" text-anchor="end"`);
series.forEach(([key, name, col], k) => {
  const y = 1790 + k * 40;
  s += `<rect x="${L}" y="${y - 20}" width="28" height="8" rx="4" fill="${col}"/>` + T(L + 44, y - 8, name, `fill="${C.t2}" font-size="26"`);
});
s += T(W - R, 1890, 'qr-td · SIZE_LADDER.csv', `fill="${C.t3}" font-size="22" text-anchor="end"`);
s += '</svg>';
fs.writeFileSync(ROOT + 'charts/size-ladder.svg', s);
const b = await launch(); const p = await b.newPage({ viewport: { width: W, height: H } });
await p.setContent(`<body style="margin:0">${s}</body>`); await p.screenshot({ path: ROOT + 'charts/size-ladder.png' }); await b.close();
console.log('ok');
