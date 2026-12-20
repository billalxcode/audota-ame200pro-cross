#!/usr/bin/env python3
"""Extract the FxIndex enum from the minified renderer bundle."""
import json
import re
import sys

src = sys.argv[1] if len(sys.argv) > 1 else "reverse-engineering/extracted/app-asar/out/renderer/assets/index-D_h6bSgy.js"
out = sys.argv[2] if len(sys.argv) > 2 else "reverse-engineering/extracted/fx_index.json"

s = open(src, encoding="utf-8", errors="replace").read()
pat = re.compile(r'FxIndex2\[FxIndex2\["([A-Z0-9_]+)"\]\s*=\s*(\d+)\]\s*=\s*"([A-Z0-9_]+)"')
items = {}
for name, num, _ in pat.findall(s):
    items[name] = int(num)
ordered = dict(sorted(items.items(), key=lambda kv: kv[1]))
with open(out, "w") as f:
    json.dump(ordered, f, indent=1)
print(f"{len(ordered)} entries -> {out}")
for k, v in ordered.items():
    print(v, k)
