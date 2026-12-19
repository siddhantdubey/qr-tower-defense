"""Compress the minified game, encode it, build both QR codes, decode them back and byte-compare.

usage: pack.py MIN_JS OUT_DIR PREFIX LOADER_HTML
Writes OUT_DIR/{payload.bin, payload-oneclick.txt, payload-purist.txt, qr-*.png, qr-*.svg, pack.json}
"""
import json, sys, zlib, os
from zopfli.zopfli import compress as zopfli_zlib
import segno  # noqa: F401 (svg export below is done by hand so the exact segments are kept)
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from qrpack import (to_mix, best_mix, from_mix, mix_segments, max_payload_mix, URL_LIMIT, segments_for, encode_body, total_bits, data_bits, make_qr, segs_text, max_payload,
                    to_dec, from_dec, MODE_NUMBER, MODE_8BIT_BYTE)
from roundtrip import decode


def deflate_raw_zlib(b, level=9):
    c = zlib.compressobj(level, zlib.DEFLATED, -15, 9)
    return c.compress(b) + c.flush()


def deflate_raw_zopfli(b, iters):
    return zopfli_zlib(b, numiterations=iters)[2:-4]   # strip zlib header + adler32


def qr_png(qr, path, scale):
    m = qr.get_matrix()
    n = len(m)
    img = Image.new("1", (n, n), 1)
    px = img.load()
    for y, row in enumerate(m):
        for x, v in enumerate(row):
            if v: px[x, y] = 0
    img = img.resize((n * scale, n * scale), Image.NEAREST)
    img.save(path)
    return img


def qr_svg(qr, path):
    m = qr.get_matrix()
    n = len(m)
    d = []
    for y, row in enumerate(m):
        x = 0
        while x < n:
            if row[x]:
                s = x
                while x < n and row[x]: x += 1
                d.append(f"M{s} {y}h{x - s}v1h-{x - s}z")
            else:
                x += 1
    open(path, "w").write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {n} {n}" shape-rendering="crispEdges">'
                          f'<rect width="{n}" height="{n}" fill="#fff"/><path d="{"".join(d)}" fill="#000"/></svg>')


def main():
    """usage: pack.py MIN_JS OUT_DIR PREFIX LOADER_HTML MODE   (MODE = oneclick | purist)"""
    min_js, out, prefix, loader_path, mode = sys.argv[1:6]
    iters = int(os.environ.get("ZOPFLI_ITERS", "500"))
    src = open(min_js, "rb").read()
    os.makedirs(out, exist_ok=True)
    rep = {"mode": mode, "js_bytes": len(src)}

    # --- compressor benchmark: keep the smaller ---
    cands = {"zlib9": deflate_raw_zlib(src, 9), f"zopfli{iters}": deflate_raw_zopfli(src, iters)}
    rep["compressors"] = {k: len(v) for k, v in cands.items()}
    best = min(cands, key=lambda k: len(cands[k]))
    payload = cands[best]
    assert payload[0] != 0 and zlib.decompress(payload, -15) == src
    rep["compressor"], rep["payload_bytes"] = best, len(payload)
    open(f"{out}/payload-{mode}.bin", "wb").write(payload)
    digits = to_dec(payload)
    assert from_dec(digits) == payload

    if mode == "oneclick":
        # one-tap: mixed base-43/base-70 text (see qrpack "mix"); the URL must stay under the iPhone limit
        body = best_mix(prefix, payload) or to_mix(payload, 0)   # None = too big for the QR even with no tail
        assert from_mix(body) == payload
        segs = mix_segments(prefix, body)
        rep["url_chars"], rep["url_limit"] = len(prefix) + len(body), URL_LIMIT
        rep["fits_url"] = rep["url_chars"] <= URL_LIMIT
        rep["max_payload"] = max_payload_mix(prefix)
        enc = {}
        for sch in ["b64u", "b45", "dec"]:   # the encodings of earlier builds, for comparison
            b = encode_body(payload, sch)
            sg = segments_for(prefix, b, sch)
            enc[sch] = {"url_chars": len(prefix) + len(b), "qr_bits": total_bits(sg, 40),
                        "fits_v40": total_bits(sg, 40) <= data_bits(40), "max_payload_v40": max_payload(prefix, sch)}
        enc["mix"] = {"url_chars": rep["url_chars"], "qr_bits": total_bits(segs, 40), "tail_chars": len(body.partition("~")[2])}
        rep["encodings"] = enc
    else:   # purist: a self-contained data: URI = the digit loader's script with the payload as a BigInt literal
        # (desktop paste only: phone cameras don't open data: URIs, so the iPhone URL limit doesn't apply)
        loader = open(loader_path.replace("loader.html", "tools/loader-digits.html")).read().strip()
        assert "%" not in loader and "#" not in loader
        script = loader[loader.index("<script>"):]
        head, tail = script.split("BigInt(location.hash.slice(1))")
        head, tail = "data:text/html," + head, "n" + tail
        segs = [(MODE_8BIT_BYTE, head), (MODE_NUMBER, digits), (MODE_8BIT_BYTE, tail)]
        rep["max_payload"] = max_payload(head, "dec", suffix=tail)
    bits = total_bits(segs, 40)
    rep.update(qr_bits=bits, v40_data_bits=data_bits(40), fits_v40=bits <= data_bits(40) and rep.get("fits_url", True),
               headroom_bits=data_bits(40) - bits,
               min_version=next((v for v in range(1, 41) if total_bits(segs, v) <= data_bits(v)), None))
    text = segs_text(segs)
    open(f"{out}/payload-{mode}.txt", "w").write(text)
    if rep["fits_v40"]:
        qr = make_qr(segs, 40)
        img = qr_png(qr, f"{out}/qr-{mode}.png", 20)   # 3700 px: huge and crisp
        qr_svg(qr, f"{out}/qr-{mode}.svg")
        dec = decode(img)
        got = dec[0][0] if dec else ""
        if mode == "oneclick": ok = got == text and from_mix(got[got.index("#") + 1:]) == payload
        else: ok = got == text and from_dec(got[len(segs[0][1]):-len(segs[2][1])]) == payload
        rep["qr"] = {"version": qr.version, "modules": len(qr.get_matrix()) - 8, "decode_ok": ok}
    json.dump(rep, open(f"{out}/pack-{mode}.json", "w"), indent=1)
    print(json.dumps(rep))


if __name__ == "__main__":
    main()
