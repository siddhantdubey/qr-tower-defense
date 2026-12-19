"""Build a QR image from segments, decode it back with zxing-cpp, and byte-compare."""
import sys, zxingcpp
from PIL import Image
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from qrpack import make_qr, segs_text

def qr_image(segs, version=40, scale=4, border=4):
    qr = make_qr(segs, version, border)
    m = qr.get_matrix()
    n = len(m)
    img = Image.new("1", (n, n), 1)
    px = img.load()
    for y, row in enumerate(m):
        for x, v in enumerate(row):
            if v: px[x, y] = 0
    return qr, img.resize((n * scale, n * scale), Image.NEAREST)

def decode(img):
    res = zxingcpp.read_barcodes(img.convert("L"))
    return [(r.text, r.bytes, r.symbology_identifier, getattr(r, 'version', None)) for r in res]

if __name__ == "__main__":
    import os
    from qrpack import segments_for, encode_body
    payload = bytes([0x8d]) + os.urandom(2916)
    segs = segments_for("https://siddubey.com/q#", encode_body(payload, "dec"), "dec")
    qr, img = qr_image(segs)
    img.save("/tmp/rt.png")
    out = decode(img)
    want = segs_text(segs)
    print("version", qr.version, "decoded", len(out), "match", out and out[0][0] == want, "len", len(want))
