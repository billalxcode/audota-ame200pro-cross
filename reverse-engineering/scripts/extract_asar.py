#!/usr/bin/env python3
"""Minimal ASAR extractor (Electron archive format)."""
import json
import os
import struct
import sys


def read_header(f):
    # ASAR layout:
    #   uint32 4 (payload size of the size pickle)
    #   uint32 header_pickle_len   (total buffer length of the header pickle)
    #   uint32 header_payload_len  (= header_pickle_len - 4)
    #   uint32 json_len
    #   json bytes
    # File data begins at 8 + header_pickle_len.
    first = struct.unpack("<I", f.read(4))[0]
    if first != 4:
        raise ValueError(f"unexpected first header word: {first}")
    header_pickle_len = struct.unpack("<I", f.read(4))[0]
    struct.unpack("<I", f.read(4))[0]  # header payload length
    json_len = struct.unpack("<I", f.read(4))[0]
    header = json.loads(f.read(json_len).decode("utf-8"))
    return header, 8 + header_pickle_len


def walk(node, prefix, out, f, base):
    if "files" in node:
        for name, child in node["files"].items():
            walk(child, os.path.join(prefix, name), out, f, base)
        return
    if node.get("unpacked"):
        return  # already shipped in app.asar.unpacked
    target = os.path.join(out, prefix)
    os.makedirs(os.path.dirname(target), exist_ok=True)
    offset = int(node["offset"])
    size = node.get("size", 0)
    f.seek(base + offset)
    data = f.read(size)
    with open(target, "wb") as o:
        o.write(data)


def main():
    asar, out = sys.argv[1], sys.argv[2]
    with open(asar, "rb") as f:
        header, base = read_header(f)
        walk(header, "", out, f, base)
    print(f"extracted to {out}")


if __name__ == "__main__":
    main()
