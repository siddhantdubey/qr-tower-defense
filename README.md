# QR Tower Defense: a whole game inside one QR code

<p align="center"><img src="qr-oneclick.png" width="440" alt="Scan this QR code to play"></p>

**Scan it with your phone camera, tap the link, play.** The QR code doesn't link to a game: it *is* the game.
All 2,752 bytes of it travel inside the code; the page it opens is a generic loader ([loader.html](loader.html),
484 bytes) that turns the text back into the game. No app, no download: the game itself never comes from a server.

<img src="media/gameplay.gif" width="230" align="right" alt="Gameplay">

- A pixel-art tower defense game in **2,752 bytes** (compressed JavaScript), in a version 40 QR code
  (177×177 modules, error correction L) holding a **4,010-character link**.
- 3 towers (bolt: fast, single target · cannon: lobbed splash shells · frost: slowing pulse), each with 2 upgrades.
- 4 enemies (slime, fast bat, armoured knight, a demon boss every 5th wave). Waves scale forever.
- A new procedural map every run, plus sparks, death pops, frost rings, explosions, floating gold and screen shake.
- Works on iPhone (iOS 16.4+) and Android / desktop Chrome (103+).

## How to play

Pick a tower at the bottom, tap grass to build, tap a tower to upgrade. Tap ▶ to send the next wave (it also
starts on its own after a countdown). Don't let enemies reach the end of the path: you have 20 lives. On the
game-over screen, tap anywhere for a new map.

No phone? `qr-purist.png` is the same game as a self-contained `data:text/html,…` QR (no website at all; it opens
on desktop and in Edge/Opera, not in Safari or Chrome on phones). Or open `dev/index.html` to play the readable
source with every feature switched on.

## How it fits

1. **Source → minified → compressed.** `game.src.js` (the only source, 260 lines) is minified with terser and
   compressed with zopfli's deflate: 4,831 bytes → **2,752 bytes**.
2. **Bytes → URL text.** The compressed bytes are written as one big number in mixed radix: a head in base 43 (QR
   alphanumeric mode, 5.43 bits per character) and a tail in base 70 (byte mode, 6.13 bits per character). The QR
   holds `https://www.siddubey.com/q#` + that text, using **23,647 of its 23,648 bits**.
3. **The `#fragment` is never sent to a server.** The page at the URL is [loader.html](loader.html), 484 bytes
   (the live copy also loads a small play counter): it reads the fragment, decodes the number with BigInt, inflates it with `DecompressionStream('deflate-raw')` and
   runs it.

The hard limit turned out to be the iPhone, not the QR: Camera → Safari silently drops the whole fragment once a
URL passes about 4 KB. The first version was a 7,049-character link of decimal digits that iPhones opened with no
game. This one stays at 4,010 characters, which is why it spends the QR's bits on the densest alphabet a URL can
carry. To fit, sound, a high score, shareable map seeds and selling towers were cut (sound is still in the source
behind a build flag: `dist/full-with-sound.html`). Details: [FINDINGS.md](FINDINGS.md) and [CUTS.md](CUTS.md).

![Size ladder](charts/size-ladder.png)

## Build it yourself

```bash
npm ci && npx playwright install chromium webkit
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
node tools/build.mjs      # source -> both QR codes -> decoded back and byte-compared -> a bot plays it in Chromium + WebKit
```

The build is reproducible: on a fresh clone it produces byte-identical `payload-oneclick.txt` and
`payload-purist.txt`. To point the QR at your own copy of the loader, host `loader.html` and pass
`--prefix https://your.site/path#`.

| file | what it is |
|---|---|
| `game.src.js` | the game, readable; build flags strip features per target |
| `loader.html` | the 484-byte loader the QR link opens |
| `qr-oneclick.png` / `.svg`, `payload-oneclick.txt` | the QR you scan, and the exact text inside it |
| `qr-purist.png` / `.svg`, `payload-purist.txt` | the no-server `data:` edition |
| `tools/build.mjs` | the one-command build (`pack.py` / `qrpack.py`: compression and QR packing; `boot-test.mjs`: the play test) |
| `tools/record.mjs`, `dev-shot.mjs`, `balance.mjs`, `cost.mjs` | gameplay capture, screenshots, balance bot, bytes per feature |
| `SIZE_LADDER.csv`, `charts/` | the shrinking sequence: 20 milestones down from the first 5,920-byte build |

MIT license.
