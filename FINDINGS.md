# FINDINGS

Numbers are from this repo's build (`node tools/build.mjs`) unless noted. QR budget = version 40, error correction
L: 23,648 data bits.

## 1. On iPhones the URL length is the budget, not the QR: iOS drops long fragments

The first edition put 2,917 bytes in the QR as 7,025 decimal digits after `#` (a 7,049-character URL). It scanned,
but the iPhone opened the loader with **no fragment at all**. Measured on an iPhone (iOS 18.7, Camera → Safari) with
a diagnostic twin of the loader that reports what arrived (n = 8 codes):

| URL length | Fragment arrived |
|---|---|
| 334–338 (apex, www, numeric and byte segments) | yes, all 300 digits |
| 2,039 | yes, all 2,000 digits |
| 4,535 (apex and www) | **no: the whole fragment was gone, the `?query` before it survived** |
| 6,939 and 7,049 | **no** |

So it is not the apex→www redirect and not the QR. iOS keeps the URL but drops its fragment once it is too long.
Safari's address bar caps URLs at 4,096 characters (WebKit bug 231652), which sits inside the measured window. The
playable-QR projects I found (AstroQR, tinygames, QRG) put the game in the fragment too, but none of them reports an
iPhone test of a URL this long. AstroQR's largest URL is about 2,860 characters; tinygames at full size is about 4,340.

Under a URL-length cap, information **per URL character** matters, and decimal (3.3 bits/char) becomes the worst
choice. Largest game that fits, prefix `https://www.siddubey.com/q#`, v40-L and a URL of at most 4,090 characters:

| Encoding | QR mode | Max game bytes, QR only | Max game bytes, QR + URL cap |
|---|---|---|---|
| decimal bignum | numeric | 2,914 | 1,687 |
| base64url | byte | 2,193 | 2,193 |
| Base45 (RFC 9285) | alphanumeric | 2,835 | 2,708 |
| base-43 bignum (alphanumeric set minus space and `%`) | alphanumeric | — | 2,755 |
| **base-43 head + `~` + base-70 tail** | **alphanumeric + byte** | — | **2,791** |

Once the URL cap binds, there are QR bits left over. A short tail in a bigger alphabet (base 70: 6.13 bits per
character for 8 QR bits) spends them and buys 36 more bytes than pure base 43. Every character used is legal
unescaped in a fragment (`0-9 A-Z a-z $ * + - . / : _ ~`), and a WHATWG URL parse leaves it unchanged. Shipped:
2,752 B → a 4,010-character URL, 23,647 of 23,648 QR bits.

**Before the iPhone result**, the finding was that decimal wins: with no URL cap, numeric mode gives 2,917 B vs
Base45 2,839 vs base64url 2,196 (prefix `https://siddubey.com/q#`). That still holds for Android-only use and for the
purist `data:` edition, which keeps decimal.

The lesson for testing: my Playwright WebKit runs opened the URL directly, so they passed. The bug lives in the
Camera → Safari handoff, which no emulator reproduces. Only a real phone showed it.

## 2. zopfli is worth exactly the margin; Roadroller loses at this size; brotli isn't available

- zopfli deflate-raw: 2,917 B vs zlib level 9: 2,971 B. The 54 B (1.8%) difference decides whether the game fits.
  More zopfli iterations gain nothing: 30, 500 and 3,000 iterations all gave the same size, ±1 B.
- Roadroller models this JS about 12% better than deflate, but its decoder costs ~400 deflated bytes. Break-even
  is around 3.3 KB. On the final game: Roadroller, then zopfli = 3,014 B vs 2,917 B (+97 B). Roadroller's raw
  text output (4,064 chars) would not fit a QR in any mode.
- `DecompressionStream` in Chromium 158 supports only gzip / deflate / deflate-raw. `brotli` and `zstd` throw.

## 3. Deflate makes syntax golf almost worthless; only removing behaviour pays

A batch of five structural golfs (positional constructors, a shared distance helper, a HUD loop, approximate text
centring, a cached speed) saved **15 bytes**, because deflate already squeezes repeated syntax. Bytes track how much
*distinct behaviour* the program has. The wins that paid were behaviour merges:

- Projectiles become particles with an expiry callback, and the synth renders into a buffer: −161 B.
- "Play again" = `location.reload()`: the loader re-decodes the QR and the whole new-game/reset function disappears.
- A 3x5 font where every glyph is one 15-bit number in 3 base-32 characters, looked up with `parseInt(ch, 36)`.
- Path generator "drop 3 rows, run to a column 3–7 tiles away": the procedural-map feature fell from 96 to 31 B.

## 4. Bytes per feature (2,917 B build, before the iPhone re-cut)

Sound 241 · font ~260 · sprites ~235 · map render ~140 · sparks + floating gold 164 · high score 56 · hold-to-sell
53 · game-over screen 53 · frost tower 34 · procedural maps 31 · shareable seeds 28 · hit/frost tints 22 · trees +
speckles 19 · boss 5. The iPhone edition dropped high score, seeds and selling: 2,752 B deflated from 4,831 B of
minified JS. Everything including sound is now 3,004 B. See CUTS.md.

## 5. The shrinking sequence

Readable source 23,947 B → terser 12,425 B → deflate **5,920 B** (first playable, every feature). Then golf and
restructuring brought every feature down to **3,751 B**. Cuts then got the QR edition to **2,917 B**, and the iPhone re-cut to **2,752 B**. 20 steps in
SIZE_LADDER.csv and `charts/size-ladder.png`.

## 6. A minifier "unsafe" flag silently broke the game, and a crash-free boot test can't see it

terser's `unsafe_comps` rewrote `cell.k >= 0` ("is this tile a tower?") into `0 > cell.k`. When `cell` is a number,
that flips the answer, so in the minified build, tapping grass could never place a tower. Nothing threw. The boot
test now plays: a pixel-reading bot finds the path, builds, upgrades and starts waves, and the test asserts that
towers appear and the HUD changes.

## 7. The loader is 484 bytes; purist mode costs 189 bytes of game

`loader.html` (484 B; the decimal version was 297 B) reads the fragment, decodes the base-43/base-70 text with
BigInt, inflates it with `DecompressionStream('deflate-raw')` and evals it. It is not in the QR, so its size costs
no game bytes. The purist QR is a `data:text/html,` URI with the decimal loader's script inside and the payload as a
BigInt literal (`n=<digits>n`). Carrying the script inside the QR leaves 2,733 B for the game (2,729 B shipped: no
trees or grass texture). An unclosed `<script>` in a data: URI does not run, so the closing tag
must stay.

## 8. Surprises

- Even after cutting sound and every piece of juice, the core game was still about 2.7 KB. The font and sprite
  *code* cost more than their data.
- Balance moved more than size: hp growth 1.15 → 1.2 per wave took a decent bot from surviving 20+ minutes
  (3 of 5 seeds) to losing at waves 10–20 after 8–16 minutes. Requiring 3+ tile runs lengthened paths from 23–35 to
  31–39 tiles, for 8 bytes.
- Synthetic scan probe: zxing-cpp still reads the v40 reel frame at ~2 px per module, and loses it under blur of
  ~0.75 module. OpenCV's detector failed on v40 even when clean. Real phones decide.
