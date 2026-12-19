# CUTS: what had to go

Budget: one QR code, version 40, error correction L, **and a URL under ~4 KB** (iPhones drop the `#fragment` of
longer URLs; see FINDINGS.md §1). With `https://www.siddubey.com/q#`, the mixed base-43/base-70 encoding and a
4,090-character cap, the game may be **2,791 bytes** of deflate-raw. The shipped QR edition is **2,752 bytes**
(a 4,010-character URL). The first edition was 2,917 bytes as decimal digits, a 7,049-character URL that
iPhones opened without the game.

"Cost" = how many deflated bytes the feature added to the build it was measured in (remove it, re-minify,
re-compress, subtract). Deflate is not additive, so a cost depends on what else is in the build. Each row says
which build it was measured in (see `SIZE_LADDER.csv` for those builds).

## Cut from the QR edition, still in the source behind a build flag

| Feature | Cost | Measured in | Notes |
|---|---|---|---|
| **Sound** (synth + every sound call) | **241 B** | final | Priority 7 of 9, below juice, so it went before juice. Build with `TARGET=full` to get it back. `dist/full-with-sound.html` plays the full edition (3,178 B, not in any QR). |
| Hit flash and frost tint renders on enemies | 22 B | final | Flag `TINT`. Slowed enemies are still visibly slower; the frost ring still pulses. |

## Cut for iPhones (2026-11-08 re-cut, 2,917 → 2,752 B)

The URL cap took 126 B off the budget (2,917 → 2,791). Cut in reverse priority, extras first. Costs measured
on the 2,917 B build, one at a time:

| Feature | Cost | Notes |
|---|---|---|
| High score (localStorage, trophy glyph, game-over line) | 56 B | Stretch. |
| Shareable map seeds (`?1234` in the URL, seed glyph and line on the game-over screen) | 28 B | Stretch. Every run still gets a new random map. |
| Hold-to-sell | 53 B | Not in the spec. Tap = upgrade stays. |

Considered and kept: tap feedback floats (can't afford / can't build here / maxed star, 24 B: phone controls),
trees and grass speckles (19 B: pixel art), sparks and floating gold (juice). Together the three cuts plus the two
glyphs and the tower value field they freed came to 2,749 B (2,752 B after the later resize fix); the 39 B left over shortens the URL instead (more margin
under the iPhone limit). The balance bot scores identically with and without the cuts (same 5 maps).

## Cut from the purist (`data:` URI) edition only

The purist QR also carries the loader script (189 bytes of byte-mode QR space), so its game must be smaller. Phones
don't open `data:` URIs, so it keeps the decimal encoding (no URL cap). After the iPhone cuts, its sparks and
floating gold fit back in (2,729 of 2,733 B).

| Feature | Cost | Measured in |
|---|---|---|
| Trees and speckled grass (flag `DECO`) | 19 B | final |

## Cut completely (in reverse priority, stretch first)

| Feature | Cost | Measured in | Notes |
|---|---|---|---|
| Title screen ("QR TD" logo, play button) | ~40 B (letters alone 22 B) | v3/v4 | Stretch. The first tap now just plays. |
| Tower targeting modes (first / strongest / closest) | 30 B | v3 | Stretch. Towers always shoot the enemy furthest along the path. |
| Speed toggle (1x/2x/3x) | 17 B | v5 | Stretch. It lived on the play button. |
| Second path | never built | — | Stretch. |
| Separate tower menu (select, upgrade/sell bar, range ring, close button) | 136 B | v6 | Replaced by **tap a tower = upgrade, hold it 0.4 s = sell**. Selling went in the iPhone re-cut. |
| HP bars over damaged enemies | 37 B | v5 | My addition, not in the spec. |
| Rotating, recoiling barrels | 58 B (88 B in v3) | v6 | Muzzle flash kept, now on the turret top. |
| Mute button | ~25 B | v4 | The spec only asks for "muted until first tap". |
| Wave banner ("wave 5" sliding in) | 28 B | v5 | The HUD shows the wave number. |
| Bat-swarm waves, cannon lead prediction | 25 B | v6 | Waves now mix enemy kinds by one formula. |
| Level pips under towers | ~20 B | v4 | Upgrades still show as palette swaps: bronze → steel → gold. |
| Rocks (second decoration kind) | ~15 B | v4 | Trees stay. |
| Spawn portal swirl | 34 B | v3 | |
| Red screen flash on a leak | ~20 B | v5 | Screen shake on leaks stays. |
| Shadows under towers, enemies, trees, shells | ~35 B | v3–v5 | |
| Bat wing-flap animation | 15 B | v3 | All enemies still bob. |
| Flowers in the grass, path pebbles | ~10 B | v5 | |
| Retry-the-same-seed button | ~15 B | v5 | Replaced by `?1234` seeds, which went in the iPhone re-cut. |
| Early-call bonus gold, wave-clear bonus gold | ~18 B | v5/v6 | Kill gold went up by 1 to compensate. |
| Text drop shadow | ~12 B | v6 | |
| Separate font glyphs for letters, 5-px-wide icons | ~70 B | v5 | The font is now 19 glyphs, all 3x5. |
| Noise channel in the synth (explosions) | ~80 B | v6 | Only matters for the sound edition. |
| Four palette colours (merged into near-identical neighbours) | ~13 B | v6 | 29 → 25 colours. |
| Orange frame lines around the map | 8 B | v6 | |
| Depth sorting of enemies | ~15 B | v6 | |

## Kept, with their price tags (measured in v6c–2,917 B builds)

| Feature | Cost |
|---|---|
| Pixel font (19 glyphs, centred text) | ~250 B |
| Sprite system (8 sprites, auto outline, palette swaps) | ~235 B |
| Static map render (path band, grass, trees, castle) | ~140 B |
| Particles (sparks, rings, floating numbers, projectiles) | ~165 B for the juice parts |
| Game-over screen (skull + wave) | ~25 B |
| Frost tower | 34 B |
| Procedural maps | 31 B (was 96 B before the generator was simplified) |
| Boss every 5th wave | 5 B |
