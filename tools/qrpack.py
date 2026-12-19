"""Payload <-> QR text encodings and QR building with explicit segments.

Encodings of a binary payload (the deflate-raw stream) into QR-friendly text:
  dec   : the whole payload as one big-endian integer in decimal  -> QR numeric mode (3.33 bits/digit)
  b45   : RFC 9285 Base45                                         -> QR alphanumeric mode (5.5 bits/char)
  b64u  : base64url, no padding                                   -> QR byte mode (8 bits/char)
"""
import base64, sys
import qrcode
from qrcode.util import QRData, MODE_NUMBER, MODE_ALPHA_NUM, MODE_8BIT_BYTE

sys.set_int_max_str_digits(0)
B45 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:"

def to_dec(b: bytes) -> str:
    assert b[0] != 0, "leading zero byte would be lost in decimal"
    return str(int.from_bytes(b, "big"))

def from_dec(s: str) -> bytes:
    n = int(s); return n.to_bytes((n.bit_length() + 7) // 8, "big")

def to_b45(b: bytes) -> str:
    out = []
    for i in range(0, len(b) - 1, 2):
        n = b[i] * 256 + b[i + 1]
        c, n = n % 45, n // 45; d, e = n % 45, n // 45
        out += [B45[c], B45[d], B45[e]]
    if len(b) % 2:
        n = b[-1]; out += [B45[n % 45], B45[n // 45]]
    return "".join(out)

def to_b64u(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")

# ---- QR capacity bookkeeping (version 27-40 count-indicator widths) ----
DATA_BITS_L = {v: None for v in range(1, 41)}
def data_bits(version, ec=qrcode.constants.ERROR_CORRECT_L):
    from qrcode import base
    blocks = base.rs_blocks(version, ec)
    return sum(b.data_count for b in blocks) * 8

def cci(mode, version):
    if version < 10: return {1: 10, 2: 9, 4: 8}[mode]
    if version < 27: return {1: 12, 2: 11, 4: 16}[mode]
    return {1: 14, 2: 13, 4: 16}[mode]

def seg_bits(mode, n, version):
    if mode == MODE_NUMBER: body = 10 * (n // 3) + {0: 0, 1: 4, 2: 7}[n % 3]
    elif mode == MODE_ALPHA_NUM: body = 11 * (n // 2) + 6 * (n % 2)
    else: body = 8 * n
    return 4 + cci(mode, version) + body

def segments_for(prefix: str, body: str, scheme: str, prefix_mode="byte", suffix=""):
    """Return list of (mode, text). prefix_mode: 'byte' keeps the URL lowercase;
    'alnum' uppercases scheme+host (and needs the path to be uppercase-safe)."""
    segs = []
    if prefix:
        if prefix_mode == "alnum":
            # everything up to the '#' must be in the alnum set; '#' itself goes in a byte segment
            head, hash_ = (prefix[:-1], prefix[-1]) if prefix.endswith("#") else (prefix, "")
            segs.append((MODE_ALPHA_NUM, head.upper()))
            if hash_: segs.append((MODE_8BIT_BYTE, hash_))
        else:
            segs.append((MODE_8BIT_BYTE, prefix))
    segs.append({"dec": MODE_NUMBER, "b45": MODE_ALPHA_NUM, "b64u": MODE_8BIT_BYTE}[scheme] and
                ({"dec": MODE_NUMBER, "b45": MODE_ALPHA_NUM, "b64u": MODE_8BIT_BYTE}[scheme], body))
    if suffix: segs.append((MODE_8BIT_BYTE, suffix))
    return segs

def total_bits(segs, version):
    return sum(seg_bits(m, len(t.encode()) if m == MODE_8BIT_BYTE else len(t), version) for m, t in segs)

def encode_body(payload: bytes, scheme: str) -> str:
    return {"dec": to_dec, "b45": to_b45, "b64u": to_b64u}[scheme](payload)

def max_payload(prefix, scheme, version=40, prefix_mode="byte", suffix=""):
    """Largest binary payload length (bytes) that fits, assuming incompressible bytes."""
    cap = data_bits(version)
    lo, hi = 1, 4000
    import os
    while lo < hi:
        mid = (lo + hi + 1) // 2
        b = b"\xff" * mid  # worst case for decimal length
        if total_bits(segments_for(prefix, encode_body(b, scheme), scheme, prefix_mode, suffix), version) <= cap:
            lo = mid
        else:
            hi = mid - 1
    return lo

def make_qr(segs, version=40, border=4):
    qr = qrcode.QRCode(version=version, error_correction=qrcode.constants.ERROR_CORRECT_L, border=border, box_size=1)
    for m, t in segs:
        qr.add_data(QRData(t.encode() if m == MODE_8BIT_BYTE else t, mode=m))
    qr.make(fit=False)
    return qr

def segs_text(segs):
    return "".join(t for _, t in segs)

# ---- "mix": the encoding for iPhones (URL characters are the budget, not QR bits) ----
# iOS Camera -> Safari drops the whole #fragment once the URL is somewhere over ~4 KB (measured: 2,039 chars kept,
# 4,535 dropped; Safari caps URLs at 4,096). Under a URL-length cap, information per URL character matters, and
# digits (3.3 bits/char) are the worst choice. The payload is one big integer written in mixed radix:
#   head: base 43 in QR alphanumeric mode (5.43 bits/char for 5.5 QR bits), alphabet A43
#   '~' then tail: base 70 in QR byte mode (6.13 bits/char for 8 QR bits), alphabet A43 + a-z + '_'
# The tail spends the QR bits left over once the URL cap binds. Every character is legal unescaped in a fragment.
A43 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$*+-./:"
A70 = A43 + "abcdefghijklmnopqrstuvwxyz_"
URL_LIMIT = 4090   # Safari's 4,096 minus a small margin

def to_mix(b: bytes, tail_len: int) -> str:
    assert b[0] != 0
    n = int.from_bytes(b, "big"); tail = []
    for _ in range(tail_len): n, r = divmod(n, 70); tail.append(A70[r])
    head = []
    while n: n, r = divmod(n, 43); head.append(A43[r])
    return "".join(reversed(head)) + ("~" + "".join(reversed(tail)) if tail_len else "")

def from_mix(s: str) -> bytes:
    n, r, a = 0, 43, A43
    for c in s:
        if c == "~": r, a = 70, A70
        else: n = n * r + a.index(c)
    return n.to_bytes((n.bit_length() + 7) // 8, "big")

def mix_segments(prefix: str, body: str):
    head, _, tail = body.partition("~")
    segs = [(MODE_8BIT_BYTE, prefix), (MODE_ALPHA_NUM, head)]
    if tail: segs.append((MODE_8BIT_BYTE, "~" + tail))
    return segs

def best_mix(prefix: str, b: bytes, version=40):
    """Shortest URL for payload b that still fits the QR: as many base-70 tail chars as the QR bits allow."""
    fits = lambda t: total_bits(mix_segments(prefix, to_mix(b, t)), version) <= data_bits(version)
    if not fits(0): return None
    lo, hi = 0, 2000   # QR bits grow with the tail length: binary search the largest tail that fits
    while lo < hi:
        mid = (lo + hi + 1) // 2
        lo, hi = (mid, hi) if fits(mid) else (lo, mid - 1)
    return to_mix(b, lo)

def max_payload_mix(prefix, url_limit=URL_LIMIT, version=40):
    lo, hi = 1, 4000
    while lo < hi:
        mid = (lo + hi + 1) // 2
        body = best_mix(prefix, b"\xff" * mid, version)
        if body is not None and len(prefix) + len(body) <= url_limit: lo = mid
        else: hi = mid - 1
    return lo
