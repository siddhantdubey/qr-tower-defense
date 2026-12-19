// Shared Playwright harness: boot the game (from a JS string or a URL), control time, tap in logical coords.
import { chromium, webkit } from 'playwright';

// Replace rAF with a manual clock so runs are deterministic and faster than real time.
export const MANUAL_CLOCK = `
(() => {
  let q = [], now = 0;
  window.requestAnimationFrame = f => (q.push(f), q.length);
  window.__step = (n, ms = 1000 / 60) => {
    for (let i = 0; i < n; i++) { now += ms; const cur = q; q = []; for (const f of cur) f(now); }
    return now;
  };
})();`;

export async function launch() {
  return chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
}

// WebKit (Safari's engine) as an iPhone stand-in. On a Linux box without sudo, point CHROMELIBS at a folder of
// unpacked system libraries (it needs the usual WebKitGTK dependencies); on macOS nothing extra is needed.
export async function launchWebkit() {
  const R = process.env.CHROMELIBS;
  if (R) Object.assign(process.env, { PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS: '1', LIBGL_ALWAYS_SOFTWARE: '1', EGL_PLATFORM: 'surfaceless',
    LD_LIBRARY_PATH: (process.env.LD_LIBRARY_PATH || '') + ':' + R + '/usr/lib/x86_64-linux-gnu',
    __EGL_VENDOR_LIBRARY_DIRS: R + '/usr/share/glvnd/egl_vendor.d', LIBGL_DRIVERS_PATH: R + '/usr/lib/x86_64-linux-gnu/dri',
    GIO_EXTRA_MODULES: R + '/usr/lib/x86_64-linux-gnu/gio/modules', GSETTINGS_SCHEMA_DIR: R + '/usr/share/glib-2.0/schemas' });
  return webkit.launch();
}

// The game picks its map from Math.random; tools that need a reproducible map pass a seed and get a seeded Math.random.
const seededRandom = s => `(() => { let a = ${s | 0} >>> 0; Math.random = () => (a = a * 1103515245 + 12345 >>> 0) / 4294967296; })();`;

export async function phonePage(browser, { manual = true, w = 390, h = 844, dpr = 3, video, seed } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true, recordVideo: video });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  if (manual) await page.addInitScript(MANUAL_CLOCK);
  if (seed != null) await page.addInitScript(seededRandom(seed));
  return { ctx, page, errors };
}

// Tap at logical game coordinates (canvas is 100x186).
export async function tap(page, x, y) {
  const box = await page.locator('canvas').boundingBox();
  const cx = box.x + x * box.width / 100, cy = box.y + y * box.height / 186;
  await page.evaluate(([cx, cy]) => {
    const c = document.querySelector('canvas');
    for (const t of ['pointerdown', 'pointerup']) c.dispatchEvent(new PointerEvent(t, { clientX: cx, clientY: cy, bubbles: true }));
  }, [cx, cy]);
}

export const step = (page, n, ms) => page.evaluate(([n, ms]) => window.__step(n, ms), [n, ms]);

// Read the logical canvas back (100x186 RGBA) to find path tiles etc.
export async function readCanvas(page) {
  return page.evaluate(() => {
    const c = document.querySelector('canvas');
    return Array.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data);
  });
}

// Minimal static server over the project root (so pages have a real http origin, like the deployed loader).
import http from 'http';
import fsp from 'fs/promises';
import path from 'path';
export function serve(root, port = 0) {
  return new Promise(res => {
    const s = http.createServer(async (req, rsp) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      try {
        const body = await fsp.readFile(path.join(root, p));
        rsp.writeHead(200, { 'content-type': p.endsWith('.html') || !p.includes('.') ? 'text/html' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' });
        rsp.end(body);
      } catch { rsp.writeHead(404); rsp.end(); }
    }).listen(port, '127.0.0.1', () => res({ server: s, url: `http://127.0.0.1:${s.address().port}` }));
  });
}
