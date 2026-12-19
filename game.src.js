// QR-TD: a pixel-art tower defense that lives entirely inside one QR code.
// Readable source. `node tools/build.mjs` minifies, compresses and packs it into the QR.
// Everything (art, font, maps, sound) is generated at runtime from the bytes in this file.
//
// Golf-aware on purpose: one pass per entity list does update + draw, shared helpers, formulas instead of
// tables, palette swaps instead of extra art. Screen: 100x186 logical px = HUD 12 + 10x15 map of 10px tiles + bar 24.

let M = Math, cos = M.cos, sin = M.sin, hyp = M.hypot, min = M.min, max = M.max, D = document, X,
  // new canvas w x h; it becomes the current drawing context X
  canvas = (w, h, k = D.createElement('canvas')) => (k.width = w, k.height = h, X = k.getContext('2d'), k),
  C = canvas(100, 186), G = X,
  A, bg, z, last = 0;

// ---------- page + canvas (integer-scaled, pixelated) ----------
D.body.style.cssText = 'margin:0;background:#211';
D.body.append(C);
// (the browser calls onresize with an Event, so devicePixelRatio must not be the first parameter's default:
//  that made the height NaN and dropped the canvas to its native 100x186 px on every resize)
(onresize = (_, d = devicePixelRatio) => C.style.cssText = 'image-rendering:pixelated;display:block;margin:auto;height:' + (min(innerWidth / 100, innerHeight / 186) * d | 0) * 186 / d + 'px')();

// ---------- palette: 12-bit colours, orange-forward ----------
// 0 - | 1 outline | 2 plum | 3 brown | 4 rust | 5 orange | 6 amber | 7 pale | 8 white | 9-11 grass | 12 sand
// 13-14 slime | 15-16 purple | 17-18 steel | 19-20 red | 21-22 ice | 23-24 stone
let P = '000211423742a52e72fa3fd8ffe453564786cb83a58e664aa7dbbcdeec23f6537b7ce766a98'
  .match(/.../g).map(c => '#' + c),
  // fill a rect on the current context (c = palette index or CSS colour), draw an image; both snap to pixels
  F = (x, y, w, h, c) => { X.fillStyle = P[c] || c; X.fillRect(x | 0, y | 0, w, h) },
  DI = (img, x, y, w = 10, h = w) => X.drawImage(img, x | 0, y | 0, w, h);

// ---------- sprites: 8x8 stored as the left 4 columns (mirrored); digit = index into the colour list ----------
let SP =
  '00000001001201410131111111110111' +   // 0 slime
  '00001000110111111131121100110001' +   // 1 bat
  '00030122012401221212122201210110' +   // 2 knight
  '30000311111111311111114412110110' +   // 3 demon boss
  '00000011012201123333034403433333' +   // 4 bolt tower
  '00000000001101221122333334343333' +   // 5 cannon tower
  '00030023012301220012000104444444' +   // 6 frost tower
  '00010012012300120123123300040004';    // 7 tree

// render sprite n with colours c into a 10x10 canvas: pass 1 stamps a dark 3x3 block per pixel (the outline), pass 2 the colours
let mk = (n, c, k = canvas(10, 10)) => {
  for (let j = 0, x, y, v; j < 128; j++)
    x = j & 7, y = j >> 3 & 7, v = SP[n * 32 + y * 4 + (x > 3 ? 7 - x : x)],
      v > 0 && F(x + (j > 63), y + (j > 63), j < 64 ? 3 : 1, j < 64 ? 3 : 1, j < 64 ? 1 : c[v - 1]);
  X = G;
  return k;
};

// enemy kinds: [colours, hp, speed px/s, gold, armour] + renders (normal, hit flash, frozen) at 5..7
// slime, bat (fast), knight (armoured), demon (boss); kind i uses sprite i
let EK = [[[13, 14, 1, 8], 10, 11, 3, 0], [[15, 16, 20, 1], 6, 21, 3, 0], [[23, 18, 6, 1], 18, 8, 5, 3], [[19, 20, 6, 1], 140, 5, 30, 2]];
EK.map((k, i) => k.push(mk(i, k[0]), TINT && mk(i, [8, 8, 8, 8]), TINT && mk(i, [21, 22, 18, 21])));
// tower kinds: [cost, range, reload s, damage, turret colours] + level renders at 5..7 (level 2 steel, level 3 gold)
// bolt (fast, single target), cannon (splash), frost (slow); kind i uses sprite 4 + i
let TK = [[25, 24, .5, 3, [4, 5]], [45, 28, 1.6, 8, [23, 24]], [35, 20, 1.2, 1, [21, 22]]];
TK.map((k, i) => [k[4], [17, 18], [6, 7]].map(c => k.push(mk(4 + i, [...c, i > 1 ? 8 : 23, i > 1 ? 23 : 24]))));
let TREE = mk(7, [4, 5, 6, 3]), CASTLE = mk(4, [19, 20, 23, 24]);

// ---------- pixel font: every glyph is 3x5 = 15 bits (msb = top-left), stored as 3 base-32 chars ----------
// Glyph n is looked up by parseInt(char, 36): 0-9 digits, then icons a + | b heart | c coin | d flag | e skull |
// f up | g play | h x | i star. Text is centred on x; icons are amber
// (the heart red), digits take the colour argument.
let GL = 'urfb4nsv7smfmu9uefuffsiiuvfuuf1egnugbrqrt4uvqbkijfkmldbl8',
  TX = (s, x, y, c, z = 1) => [...s + ''].map((ch, i, a, k = parseInt(ch, 36), n = parseInt(GL.substr(k * 3, 3), 32)) => {
    for (let j = 0; j < 15; j++)
      n >> 14 - j & 1 && F(x + (i * 4 + j % 3 - a.length * 2) * z, y + (j / 3 | 0) * z, z, z, k < 11 ? c : k < 12 ? 20 : 6);
  });

// ---------- sound: square-wave beeps through one shared volume node; audio starts on the first tap ----------
// S(freq, duration, delay); arp = a rising (dir 1) or falling (dir -1) major-chord arpeggio from root f
let S = (f, d = .05, w = 0, o = A && A.createOscillator()) => o && (o.type = 'square', o.frequency.value = f, o.connect(A.V),
    o.start(w += A.currentTime), o.stop(w + d)),
  arp = (f, step, dir = 1) => [1, 1.25, 1.5, 2].map((r, i) => S(f * r ** dir, step, i * step));

// ---------- map ----------
// position along the path at distance d (every path segment is exactly one tile)
let dist = (a, b) => hyp(a.x - b.x, a.y - b.y),
  posAt = d => {
  let i = min(d / 10 | 0, path.length - 2), f = d / 10 - i, a = path[i], b = path[i + 1];
  return [(a[0] + (b[0] - a[0]) * f) * 10 + 5, (a[1] + (b[1] - a[1]) * f) * 10 + 17];
};

// ---------- the map for this run (a new game is a page reload: the loader re-decodes the QR) ----------
// random seed; seeded Park-Miller generator
let a = M.random() * 2147483646 + 1 | 0, x, y = -1, n,
  R = () => (a = a * 16807 % 2147483647) / 2147483647,
  grid = Array(150).fill(0), path,
  step = (dx, dy) => { path.push([x += dx, y += dy]); grid[y * 10 + x] = 1 };
{
  // serpentine path from the top edge to the bottom row: drop 3 rows, then run sideways to a random column
  path = [[x = 1 + R() * 8 | 0, y]];
  while (y < 14) {
    for (n = 3; n-- && y < 14;) step(0, 1);
    for (n = (x + 3 + R() * 5) % 10 | 0; y < 14 && x - n;) step(n > x || -1, 0);
  }
  // trees block building; the castle sits on the last path tile
  DECO && grid.map((v, i) => v || R() > .09 || (grid[i] = 2));
  grid[y * 10 + x] = 3;

  // pre-render the static map: speckled grass, path as a dark band with a light core, trees, castle
  bg = canvas(100, 150);
  F(0, 0, 100, 150, 10);
  for (let i = DECO * 2e3; i--;) F(R() * 100, R() * 150, 1, 1, 9);
  for (let p = 0; p < 2; p++)
    path.map((a, i, _, b = path[i + 1] || a) =>
      F(min(a[0], b[0]) * 10 + p, min(a[1], b[1]) * 10 + p, (a[0] - b[0]) ** 2 * 10 + 10 - 2 * p, (a[1] - b[1]) ** 2 * 10 + 10 - 2 * p, p ? 12 : 24));
  grid.map((v, i) => v > 1 && DI(v > 2 ? CASTLE : TREE, i % 10 * 10, (i / 10 | 0) * 10));
  X = G;
}
let towers = [], foes = [], parts = [], queue = [], gold = 100, lives = 20,
  wave = 0, waveT = 0, spawnT = 0, shake = 0, sel = 0, over = 0;

// ---------- effects: one particle list for sparks (gravity), rings (grow) and floating numbers (rise) ----------
// part(x, y, velocity u/v, gravity g, life l, colour c, text s, ring radius R, callback when it expires)
let part = (x, y, u, v, g, l, c, s, R, cb) => parts.push({ x, y, u, v, g, l, c, s, R, cb }),
  burst = (x, y, cols, n, sp = 30, a, v) => {
    while (n--) a = R() * 7, v = sp * (.3 + R()), part(x, y, cos(a) * v, sin(a) * v - sp / 2, 90, .3 + R() / 2, cols[n % cols.length]);
  },
  ring = (x, y, R, c) => part(x, y, 0, 0, 0, .35, c, 0, R),
  float = (o, s) => part(o.x, o.y - 6, 0, -12, 0, 1, 6, s),
  // dotted pixel circle for rings
  dots = (x, y, r, c) => {
    for (let a = 0; a < 6.3; a += 2 / r) F(x + cos(a) * r + .5, y + sin(a) * r + .5, 1, 1, c);
  };

// ---------- waves and damage ----------
// Build flags (tools/build.mjs sets them per target; dev/index.html sets all to 1):
//   SOUND - the synth and every sound call        FX   - spark bursts and floating gold numbers
//   DECO  - trees and grass speckles               TINT - hit flash / frost tint renders of enemies
let startWave = () => {
  waveT = -1;
  for (let n = 4 + ++wave * 1.6; n-- > 0;)   // bats join from wave 2, armoured knights from wave 4
    queue.push(R() * min(wave / 2, 3) | 0);
  if (wave % 5 < 1) queue.push(3);   // every 5th wave ends with a boss
  SOUND && arp(392, .08);
};

let hurt = (e, d, pierce, k = e.K, boss = k[1] > 99) => {
  if (e.h > 0 && (e.h -= max(1, d - (pierce ? 0 : k[4])), e.f = .06, e.h <= 0)) {
    gold += k[3];
    FX && burst(e.x, e.y, k[0], boss ? 40 : 12, boss ? 50 : 30);
    FX && float(e, 'a' + k[3]);
    SOUND && S(boss ? 99 : 520, boss ? .5 : .08);
    if (boss) shake = 8;
  }
};

// ---------- one frame: simulate and draw, entity list by entity list; game over stops the loop ----------
let frame = now => {
  let dt = min(.05, (now - last) / 1e3);
  last = now;

  // spawning and wave flow
  if (queue.length) {
    if ((spawnT -= dt) < 0) {
      let K = EK[queue.shift()], h = K[1] * 1.2 ** wave;
      foes.push({ K, d: 9, h, p: R() * 7 });   // unset timers are NaN/undefined, which compare false
      spawnT = .6;
    }
  } else if (waveT < 0 && !foes.length) waveT = 8;
  if (waveT > 0 && (waveT -= dt) <= 0) startWave();   // (waveT is 0 before the first wave: it waits for a tap)

  C.style.translate = (R() - .5) * (shake *= .9) + 'px';
  F(0, 0, 100, 186, 1);
  DI(bg, 0, 12, 100, 150);

  // towers: target the foe furthest along the path and fire; draw sprite + muzzle flash
  for (let t of towers) {
    let K = t.K, r = K[1] + t.l * 3, d = K[3] * [1, 2.5, 5][t.l], b;
    t.c -= dt;
    t.f -= dt;
    for (let e of foes) dist(e, t) <= r && (!b || e.d > b.d) && (b = e);
    if (b && t.c < 0) {
      t.c = K[2] * (1 - t.l * .2);
      t.f = .08;
      if (K[1] < 21) {   // frost pulse (shortest range): slow + chip damage to everything in range
        ring(t.x, t.y, r, 22);
        for (let e of foes) dist(e, t) <= r && (e.s = 1.5, e.w = .55 - t.l * .1, hurt(e, d, 1));
      } else {   // projectiles are particles: a bolt flies straight at its target and hurts it on arrival;
                 // a shell is lobbed on a gravity arc at where the target will be, and splashes on landing
        let can = K[0] > 40, T = can ? .6 : dist(b, t) / 160, g = can * 200, [px, py] = can ? posAt(b.d + b.v * T) : [b.x, b.y], sr = 11 + t.l * 2;
        part(t.x, t.y - 3, (px - t.x) / T, (py - t.y + 3) / T - g * T / 2, g, T, can ? 1 : 7, 0, 0, can ? () => {
          for (let e of foes) hyp(e.x - px, e.y - py) < sr && hurt(e, d);
          FX && burst(px, py, [5, 6, 7, 3], 14, 35);
          ring(px, py, sr, 6);
          shake = max(shake, 2);
          SOUND && S(55, .2);
        } : () => (hurt(b, d), FX && burst(b.x, b.y, [7, 6], 3, 20)));
        SOUND && S(can ? 110 : 880 + t.l * 110, .03);
      }
    }
    DI(K[5 + t.l], t.x - 5, t.y - 5);
    t.f > 0 && F(t.x - 1, t.y - 6, 2, 2, 7);
  }

  // enemies: walk (slowed ones at factor w), leak into the castle; bob, hit flash, frost tint
  foes = foes.filter(e => {
    let K = e.K, z = K[1] > 99 ? 20 : 10;
    e.d += (e.v = K[2] * (e.s > 0 ? e.w : 1)) * dt;
    e.s -= dt;
    e.f -= dt;
    [e.x, e.y] = posAt(e.d);
    if (e.d > path.length * 10 - 10) {
      lives = max(0, lives - z * z / 100);   // a leak costs 1 life, a boss 4
      shake = 6;
      SOUND && S(70, .3);
      if (!lives) {
        over = 1;
        SOUND && arp(392, .18, -1);
      }
      return 0;
    }
    DI(K[TINT ? e.f > 0 ? 6 : e.s > 0 ? 7 : 5 : 5], e.x - z / 2, e.y - z * .6 + sin(now / 1e3 * K[2] + e.p), z);
    return e.h > 0;
  });

  // particles: move, then draw as floating text / growing ring / spark / projectile
  // (survivors go into a fresh list, so callbacks can spawn new particles safely)
  let old = parts;
  parts = [];
  old.map(p => (p.x += p.u * dt, p.y += p.v * dt, p.v += p.g * dt,
    p.s ? TX(p.s, p.x, p.y, p.c) : p.R ? dots(p.x, p.y, p.R * (1 - p.l / .35) + 1, p.c) : F(p.x, p.y, z = p.cb ? 2 : 1, z, p.c),
    (p.l -= dt) > 0 ? parts.push(p) : p.cb && p.cb()));

  // HUD: lives, gold, wave
  ['b' + lives, 'c' + gold, 'd' + wave].map((s, i) => TX(s, 17 + i * 33, 3, 7));

  // button bar: 3 build buttons (sprite + price, dim when unaffordable) + play (next wave, with countdown)
  [25, 45, 35, 'g' + (waveT > 0 ? waveT | 0 : '')].map((s, i, _, tw = i < 3) => {
    F(i * 25 + 1, 164, 23, 20, i == sel || i > 2 && waveT >= 0 ? 3 : 2);
    tw && DI(TK[i][5], i * 25 + 7, 165);
    TX(s, i * 25 + 12, tw ? 177 : 171, tw && gold < s ? 3 : 7);
  });

  // game over (the loop stops here): skull and the wave reached
  over ? (F(0, 12, 100, 150, '#211d'), TX('e', 50, 30, 7, 5), TX('d' + wave, 50, 62, 7, 2))
    : requestAnimationFrame(frame);
};

// ---------- input: act on release ----------
C.onpointerup = (e, w = 100 / C.clientWidth, x = e.offsetX * w, y = e.offsetY * w, i = ((y - 12) / 10 | 0) * 10 + (x / 10 | 0), c = grid[i], u) => {
  SOUND && (A || ((A = new AudioContext).V = A.createGain()).connect(A.destination, A.V.gain.value = .06), A.resume());
  if (over) location.reload();                                        // any tap: new map (fresh decode)
  else if (y > 162) x < 75 ? sel = x / 25 | 0 : waveT < 0 || startWave(); // pick tower type / send next wave now
  else if (c.K) {                                                       // a tower (towers are objects)
    u = c.K[0] * (c.l + 1) * .8 | 0;                                    // upgrades cost .8 and 1.6 x the base price
    if (c.l < 2 && gold >= u)                                           // upgrade
      gold -= u, c.l++, FX && burst(c.x, c.y, [6, 7, 8], 14, 25), SOUND && arp(523, .05);
    else FX && float(c, c.l > 1 ? 'i' : 'f' + u);                       // maxed (star) / can't afford (up + price)
  }
  else if (c || gold < TK[sel][0]) FX && float({ x, y: y + 2 }, 'h');
  else {
    towers.push(grid[i] = c = { K: TK[sel], l: 0, x: i % 10 * 10 + 5, y: (i / 10 | 0) * 10 + 17, c: 0 });
    gold -= TK[sel][0];
    SOUND && S(330);
  }
};

requestAnimationFrame(frame);
