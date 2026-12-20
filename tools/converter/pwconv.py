#!/usr/bin/env python3
"""Parkway converter.

Runs on your own PC. It reads files you extracted from your own disc with
Dolphin (right-click the game > Properties > Filesystem > Extract Entire Disc)
and writes an asset pack for your SD card. It never downloads or ships game
data, and its output must not be shared.

Commands:
  inventory <extracted_dir> [--out inventory.json]
      Identify every file by its header and summarise what the disc holds.
  list <file>
      List the contents of a U8 archive (Yaz0- or LZ11-compressed or not).
  extract <archive> <out_dir>
      Unpack a U8 archive (compressed or not) into a folder on your PC.
  brres <file>
      List the models, textures and animations inside a BRRES file, with
      vertex and face counts for each model.
  pack <manifest.json> <out.pk>
      Build a pack from files named in a manifest (paths relative to the
      manifest's "root"). Copy out.pk to sdmc:/3ds/parkway/data/ on your SD.
"""
import argparse
import json
import os
import struct
import sys
from collections import Counter, defaultdict

PACK_VERSION = 1
PACK_NAME_LEN = 56

MAGICS = [
    (b"Yaz0", "yaz0"),
    (b"\x55\xAA\x38\x2D", "u8"),
    (b"bres", "brres"),
    (b"RSTM", "brstm"),
    (b"RWSD", "brwsd"),
    (b"RSAR", "brsar"),
    (b"THP\x00", "thp"),
    (b"\x00\x20\xAF\x30", "tpl"),
    (b"MESGbmg1", "bmg"),
    (b"RLYT", "brlyt"),
    (b"RLAN", "brlan"),
    (b"REFF", "breff"),
    (b"REFT", "breft"),
    (b"RFNT", "brfnt"),
]


def identify(head: bytes) -> str:
    for magic, name in MAGICS:
        if head.startswith(magic):
            return name
    return "unknown"


def yaz0_decompress(data: bytes) -> bytes:
    """Decompress Yaz0 data (a public, widely documented LZ format)."""
    if data[:4] != b"Yaz0":
        raise ValueError("not Yaz0 data")
    size = struct.unpack_from(">I", data, 4)[0]
    out = bytearray()
    src = 16
    while len(out) < size:
        code = data[src]
        src += 1
        for bit in range(7, -1, -1):
            if len(out) >= size:
                break
            if code & (1 << bit):
                out.append(data[src])
                src += 1
            else:
                b1, b2 = data[src], data[src + 1]
                src += 2
                dist = ((b1 & 0x0F) << 8 | b2) + 1
                n = b1 >> 4
                if n == 0:
                    n = data[src] + 0x12
                    src += 1
                else:
                    n += 2
                start = len(out) - dist
                if start < 0:
                    raise ValueError("corrupt Yaz0 back-reference")
                for i in range(n):
                    out.append(out[start + i])
    return bytes(out)


def lz_decompress(data: bytes) -> bytes:
    """Decompress Nintendo LZ77 type 0x10 or LZ11 (type 0x11) data.

    Both are public, widely documented formats. The header is one type byte
    and a 24-bit little-endian size; a size of 0 means a 32-bit size follows.
    """
    kind = data[0]
    if kind not in (0x10, 0x11):
        raise ValueError("not LZ10/LZ11 data")
    size = data[1] | data[2] << 8 | data[3] << 16
    src = 4
    if size == 0:
        size = struct.unpack_from("<I", data, 4)[0]
        src = 8
    out = bytearray()
    while len(out) < size:
        flags = data[src]
        src += 1
        for bit in range(7, -1, -1):
            if len(out) >= size:
                break
            if not flags & (1 << bit):
                out.append(data[src])
                src += 1
                continue
            b0 = data[src]
            if kind == 0x10:
                n = (b0 >> 4) + 3
                dist = ((b0 & 0x0F) << 8 | data[src + 1]) + 1
                src += 2
            else:
                ind = b0 >> 4
                if ind == 0:
                    n = ((b0 & 0x0F) << 4 | data[src + 1] >> 4) + 0x11
                    dist = ((data[src + 1] & 0x0F) << 8 | data[src + 2]) + 1
                    src += 3
                elif ind == 1:
                    n = ((b0 & 0x0F) << 12 | data[src + 1] << 4 | data[src + 2] >> 4) + 0x111
                    dist = ((data[src + 2] & 0x0F) << 8 | data[src + 3]) + 1
                    src += 4
                else:
                    n = ind + 1
                    dist = ((b0 & 0x0F) << 8 | data[src + 1]) + 1
                    src += 2
            start = len(out) - dist
            if start < 0:
                raise ValueError("corrupt LZ back-reference")
            for i in range(n):
                out.append(out[start + i])
    return bytes(out[:size])


def looks_lz(data: bytes) -> bool:
    """LZ has no real magic, so only call it LZ if it decodes to a known type."""
    if len(data) < 8 or data[0] not in (0x10, 0x11):
        return False
    try:
        return identify(lz_decompress(data)[:16]) != "unknown"
    except (ValueError, IndexError, struct.error):
        return False


def maybe_decompress(data: bytes) -> bytes:
    if data[:4] == b"Yaz0":
        return yaz0_decompress(data)
    if looks_lz(data):
        return lz_decompress(data)
    return data


def u8_list(data: bytes):
    """Yield (path, offset, size) for each file in a U8 archive."""
    data = maybe_decompress(data)
    if data[:4] != b"\x55\xAA\x38\x2D":
        raise ValueError("not a U8 archive")
    root_off = struct.unpack_from(">I", data, 4)[0]
    node_count = struct.unpack_from(">I", data, root_off + 8)[0]
    str_base = root_off + node_count * 12

    def name_at(off):
        end = data.index(b"\x00", str_base + off)
        return data[str_base + off:end].decode("shift_jis", errors="replace")

    stack = []  # (end_index, path)
    path = ""
    for i in range(1, node_count):
        while stack and i >= stack[-1][0]:
            stack.pop()
            path = stack[-1][1] if stack else ""
        word, a, b = struct.unpack_from(">III", data, root_off + i * 12)
        is_dir = word >> 24
        name = name_at(word & 0xFFFFFF)
        full = f"{path}/{name}" if path else name
        if is_dir:
            stack.append((b, full))
            path = full
        else:
            yield full, a, b


MDL0_SECTION_COUNT = {8: 11, 9: 11, 10: 14, 11: 14}
MDL0_SECTION_NAMES = ["links", "bones", "vertices", "normals", "colors", "uvs"]


def read_index_group(data: bytes, start: int):
    """Yield (name, data_offset) for each entry of a BRRES index group.

    Offsets in the group are relative to the group's start; entry 0 is the
    group's reference node and is skipped.
    """
    count = struct.unpack_from(">I", data, start + 4)[0]
    for i in range(1, count + 1):
        e = start + 8 + i * 16
        _, _, _, _, name_off, data_off = struct.unpack_from(">HHHHII", data, e)
        n0 = start + name_off
        name = data[n0:data.index(b"\x00", n0)].decode("ascii", errors="replace")
        yield name, start + data_off


def brres_contents(data: bytes):
    """Yield (folder, name, magic, version, size, info) for each sub-file."""
    data = maybe_decompress(data)
    if data[:4] != b"bres":
        raise ValueError("not a BRRES file")
    root_off = struct.unpack_from(">H", data, 0x0C)[0]
    if data[root_off:root_off + 4] != b"root":
        raise ValueError("BRRES root section missing")
    for folder, folder_off in read_index_group(data, root_off + 8):
        for name, off in read_index_group(data, folder_off):
            magic = data[off:off + 4].decode("ascii", errors="replace")
            size, version = struct.unpack_from(">II", data, off + 4)
            info = mdl0_info(data, off, version) if magic == "MDL0" else {}
            yield folder, name, magic, version, size, info


def mdl0_info(data: bytes, off: int, version: int) -> dict:
    """Summarise an MDL0 model: totals from its info block, entry counts per section."""
    nsec = MDL0_SECTION_COUNT.get(version)
    if nsec is None:
        return {"note": f"unsupported MDL0 version {version}"}
    sec_offs = struct.unpack_from(f">{nsec}I", data, off + 0x10)
    info_off = off + 0x10 + nsec * 4 + 4  # skip the name offset
    _, _, _, _, verts, faces, _, nodes = struct.unpack_from(">IiIIIIII", data, info_off)
    counts = {}
    for i, so in enumerate(sec_offs):
        if so:
            label = MDL0_SECTION_NAMES[i] if i < len(MDL0_SECTION_NAMES) else f"section{i}"
            counts[label] = struct.unpack_from(">I", data, off + so + 4)[0]
    return {"vertices": verts, "faces": faces, "nodes": nodes, "sections": counts}


def cmd_brres(args):
    with open(args.file, "rb") as f:
        data = f.read()
    for folder, name, magic, version, size, info in brres_contents(data):
        line = f"{folder:<20} {magic} v{version:<3} {size:9d}  {name}"
        if info.get("note"):
            line += f"  ({info['note']})"
        elif info:
            secs = " ".join(f"{k}={v}" for k, v in info["sections"].items())
            line += f"  verts={info['vertices']} faces={info['faces']} nodes={info['nodes']} [{secs}]"
        print(line)


def cmd_inventory(args):
    root = os.path.abspath(args.extracted_dir)
    by_type = Counter()
    bytes_by_type = Counter()
    nested = Counter()
    files = []
    for dirpath, _, names in os.walk(root):
        for n in sorted(names):
            p = os.path.join(dirpath, n)
            rel = os.path.relpath(p, root)
            size = os.path.getsize(p)
            with open(p, "rb") as f:
                head = f.read(16)
            kind = identify(head)
            inner = None
            if kind == "yaz0":
                with open(p, "rb") as f:
                    try:
                        inner = identify(yaz0_decompress(f.read())[:16])
                    except (ValueError, IndexError):
                        inner = "corrupt"
            elif kind == "unknown" and head[:1] in (b"\x10", b"\x11"):
                with open(p, "rb") as f:
                    blob = f.read()
                if looks_lz(blob):
                    kind = "lz11" if blob[0] == 0x11 else "lz10"
                    inner = identify(lz_decompress(blob)[:16])
            if kind in ("u8", "yaz0", "lz11", "lz10") and (inner in (None, "u8")):
                with open(p, "rb") as f:
                    try:
                        for _, off, sz in u8_list(f.read()):
                            pass
                        nested[rel] += 1
                    except (ValueError, IndexError, struct.error):
                        pass
            by_type[kind if inner is None else f"{kind}:{inner}"] += 1
            bytes_by_type[kind if inner is None else f"{kind}:{inner}"] += size
            ext = os.path.splitext(n)[1].lower() or "(none)"
            files.append({"path": rel, "size": size, "type": kind, "inner": inner,
                          "ext": ext, "magic": head[:4].hex()})

    print(f"{len(files)} files under {root}")
    for kind, count in by_type.most_common():
        print(f"  {kind:<14} {count:6d} files  {bytes_by_type[kind] / 1e6:9.1f} MB")
    unknown = defaultdict(lambda: [0, 0])
    for item in files:
        if item["type"] == "unknown":
            key = (item["ext"], item["magic"])
            unknown[key][0] += 1
            unknown[key][1] += item["size"]
    if unknown:
        print("Unrecognised files, by extension and first 4 bytes (largest first):")
        for (ext, magic), (count, size) in sorted(unknown.items(), key=lambda kv: -kv[1][1])[:20]:
            print(f"  {ext:<10} {magic:<8} {count:6d} files  {size / 1e6:9.1f} MB")
    with open(args.out, "w") as f:
        json.dump({"root": root, "files": files}, f, indent=1)
    print(f"Wrote {args.out}. Keep it on your PC; it lists your disc's files.")


def cmd_extract(args):
    """Unpack an archive onto your own PC, keeping its folder layout."""
    with open(args.file, "rb") as f:
        data = maybe_decompress(f.read())
    out_root = os.path.abspath(args.out_dir)
    count = 0
    for path, off, size in u8_list(data):
        dest = os.path.abspath(os.path.join(out_root, path.lstrip("./")))
        if not dest.startswith(out_root + os.sep):
            raise ValueError(f"refusing to write outside {out_root}: {path}")
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        with open(dest, "wb") as f:
            f.write(data[off:off + size])
        count += 1
    print(f"Extracted {count} files to {out_root}. Keep them on your PC.")


def cmd_list(args):
    with open(args.file, "rb") as f:
        data = f.read()
    for path, off, size in u8_list(data):
        print(f"{size:10d}  {path}")


def write_pack(entries, out_path):
    """entries: list of (name, bytes)."""
    header = struct.pack("<4sII", b"PWPK", PACK_VERSION, len(entries))
    table_size = len(entries) * (PACK_NAME_LEN + 8)
    offset = len(header) + table_size
    table = bytearray()
    for name, blob in entries:
        raw = name.encode("utf-8")
        if len(raw) >= PACK_NAME_LEN:
            raise ValueError(f"name too long for pack: {name}")
        table += raw.ljust(PACK_NAME_LEN, b"\x00") + struct.pack("<II", offset, len(blob))
        offset += len(blob)
    with open(out_path, "wb") as f:
        f.write(header)
        f.write(table)
        for _, blob in entries:
            f.write(blob)


def cmd_pack(args):
    with open(args.manifest) as f:
        manifest = json.load(f)
    root = manifest["root"]
    entries = []
    for item in manifest["entries"]:
        with open(os.path.join(root, item["source"]), "rb") as f:
            blob = f.read()
        if item.get("decompress"):
            blob = maybe_decompress(blob)
        entries.append((item["name"], blob))
    write_pack(entries, args.out)
    print(f"Wrote {len(entries)} entries to {args.out}")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("inventory")
    p.add_argument("extracted_dir")
    p.add_argument("--out", default="inventory.json")
    p.set_defaults(func=cmd_inventory)
    p = sub.add_parser("list")
    p.add_argument("file")
    p.set_defaults(func=cmd_list)
    p = sub.add_parser("extract")
    p.add_argument("file")
    p.add_argument("out_dir")
    p.set_defaults(func=cmd_extract)
    p = sub.add_parser("brres")
    p.add_argument("file")
    p.set_defaults(func=cmd_brres)
    p = sub.add_parser("pack")
    p.add_argument("manifest")
    p.add_argument("out")
    p.set_defaults(func=cmd_pack)
    args = ap.parse_args(argv)
    args.func(args)


if __name__ == "__main__":
    sys.exit(main())
