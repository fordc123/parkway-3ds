"""Tests use small synthetic files built here, never game data."""
import os
import struct
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import pwconv  # noqa: E402


def yaz0_store(raw: bytes) -> bytes:
    """Encode with literal bytes only (valid Yaz0, no compression)."""
    out = bytearray(b"Yaz0" + struct.pack(">I", len(raw)) + b"\x00" * 8)
    for i in range(0, len(raw), 8):
        chunk = raw[i:i + 8]
        out.append(0xFF)
        out += chunk
    return bytes(out)


def build_u8(files):
    """files: {"dir/name": bytes}. Builds a one-level U8 archive."""
    dirs = sorted({p.split("/")[0] for p in files if "/" in p})
    nodes, names = [], bytearray(b"\x00")
    data = bytearray()

    def add_name(n):
        off = len(names)
        names.extend(n.encode() + b"\x00")
        return off

    order = []
    for d in dirs:
        children = sorted(p for p in files if p.startswith(d + "/"))
        order.append(("dir", d, children))
    total = 1 + sum(1 + len(c) for _, _, c in order)
    nodes.append((1 << 24, 0, total))
    for _, d, children in order:
        idx = len(nodes)
        nodes.append(((1 << 24) | add_name(d), 0, idx + 1 + len(children)))
        for c in children:
            nodes.append((add_name(c.split("/", 1)[1]), len(data), len(files[c])))
            data += files[c]
    root_off = 0x20
    table = b"".join(struct.pack(">III", *n) for n in nodes) + bytes(names)
    data_off = root_off + len(table)
    data_off += (-data_off) % 32
    fixed = b"".join(
        struct.pack(">III", w, a + data_off if not (w >> 24) else a, b) for w, a, b in nodes
    )
    header = struct.pack(">IIII", 0x55AA382D, root_off, len(table), data_off) + b"\x00" * 16
    blob = header + fixed + bytes(names)
    blob += b"\x00" * (data_off - len(blob))
    return blob + bytes(data)


class Yaz0Tests(unittest.TestCase):
    def test_literals_round_trip(self):
        raw = bytes(range(37))
        self.assertEqual(pwconv.yaz0_decompress(yaz0_store(raw)), raw)

    def test_back_reference(self):
        # "ab" then copy 4 bytes from distance 2 -> "ababab"
        data = b"Yaz0" + struct.pack(">I", 6) + b"\x00" * 8
        data += bytes([0b11000000]) + b"ab" + bytes([0x20, 0x01])
        self.assertEqual(pwconv.yaz0_decompress(data), b"ababab")


def lz11_store(raw: bytes) -> bytes:
    """Encode with literal bytes only (valid LZ11, no compression)."""
    out = bytearray([0x11, len(raw) & 0xFF, len(raw) >> 8 & 0xFF, len(raw) >> 16 & 0xFF])
    for i in range(0, len(raw), 8):
        out.append(0x00)
        out += raw[i:i + 8]
    return bytes(out)


class LzTests(unittest.TestCase):
    def test_lz11_literals_round_trip(self):
        raw = bytes(range(50))
        self.assertEqual(pwconv.lz_decompress(lz11_store(raw)), raw)

    def test_lz11_short_back_reference(self):
        # "ab", then a 2-byte token: ind=3 -> length 4, distance 2 -> "ababab"
        data = bytes([0x11, 6, 0, 0, 0b00100000]) + b"ab" + bytes([0x30, 0x01])
        self.assertEqual(pwconv.lz_decompress(data), b"ababab")

    def test_lz11_long_back_reference(self):
        # "x", then ind=0 token: length ((0<<4)|(0x2>>4... ) built for 0x11+3=20 copies
        n = 20
        b1 = ((n - 0x11) & 0x0F) << 4  # low nibble of length, high nibble of dist = 0
        data = bytes([0x11, 1 + n, 0, 0, 0b01000000]) + b"x" + bytes([0x00 | ((n - 0x11) >> 4), b1, 0x00])
        self.assertEqual(pwconv.lz_decompress(data), b"x" * (1 + n))

    def test_lz10_back_reference(self):
        # "ab", then LZ10 token length 3+1=4, distance 2
        data = bytes([0x10, 6, 0, 0, 0b00100000]) + b"ab" + bytes([0x10, 0x01])
        self.assertEqual(pwconv.lz_decompress(data), b"ababab")

    def test_lz_wrapped_u8_lists(self):
        arc = build_u8({"arc/a.bin": b"hello"})
        packed = lz11_store(arc)
        self.assertTrue(pwconv.looks_lz(packed))
        got = {p: s for p, _, s in pwconv.u8_list(packed)}
        self.assertEqual(got, {"arc/a.bin": 5})

    def test_plain_file_not_mistaken_for_lz(self):
        self.assertFalse(pwconv.looks_lz(b"\x11" + b"\x00" * 40))


class U8Tests(unittest.TestCase):
    def test_list(self):
        arc = build_u8({"a/x.bin": b"hello", "a/y.bin": b"world!", "b/z.bin": b"z"})
        got = {p: arc[o:o + s] for p, o, s in pwconv.u8_list(arc)}
        self.assertEqual(got, {"a/x.bin": b"hello", "a/y.bin": b"world!", "b/z.bin": b"z"})

    def test_identify(self):
        self.assertEqual(pwconv.identify(build_u8({"a/x": b"1"})), "u8")
        self.assertEqual(pwconv.identify(b"bres\x00"), "brres")


class PackTests(unittest.TestCase):
    def test_pack_layout(self):
        with tempfile.TemporaryDirectory() as d:
            out = os.path.join(d, "t.pk")
            pwconv.write_pack([("one", b"abc"), ("two", b"")], out)
            blob = open(out, "rb").read()
        magic, ver, count = struct.unpack_from("<4sII", blob, 0)
        self.assertEqual((magic, ver, count), (b"PWPK", 1, 2))
        name = blob[12:12 + 56].rstrip(b"\x00")
        off, size = struct.unpack_from("<II", blob, 12 + 56)
        self.assertEqual((name, blob[off:off + size]), (b"one", b"abc"))


class InventoryTests(unittest.TestCase):
    def test_unknown_files_record_ext_and_magic(self):
        import json
        with tempfile.TemporaryDirectory() as d:
            src = os.path.join(d, "disc")
            os.makedirs(src)
            with open(os.path.join(src, "a.pac"), "wb") as f:
                f.write(b"ABCD" + b"\x00" * 12)
            with open(os.path.join(src, "b.brres"), "wb") as f:
                f.write(b"bres" + b"\x00" * 12)
            out = os.path.join(d, "inv.json")
            pwconv.main(["inventory", src, "--out", out])
            files = {x["path"]: x for x in json.load(open(out))["files"]}
        self.assertEqual(files["a.pac"]["type"], "unknown")
        self.assertEqual((files["a.pac"]["ext"], files["a.pac"]["magic"]), (".pac", "41424344"))
        self.assertEqual(files["b.brres"]["type"], "brres")


if __name__ == "__main__":
    unittest.main()
