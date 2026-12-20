#!/usr/bin/env python3
"""Extract effect definition arrays from the renderer bundle as JSON."""
import json
import os
import re
import sys

SRC = sys.argv[1] if len(sys.argv) > 1 else "reverse-engineering/extracted/app-asar/out/renderer/assets/index-D_h6bSgy.js"
OUT = sys.argv[2] if len(sys.argv) > 2 else "reverse-engineering/extracted/effects"
os.makedirs(OUT, exist_ok=True)

s = open(SRC, encoding="utf-8", errors="replace").read()

# 1. FxIndex enum -> name:value
fx = {}
for name, num in re.findall(r'FxIndex2\[FxIndex2\["([A-Z0-9_]+)"\]\s*=\s*(\d+)\]', s):
    fx[name] = int(num)


def read_balanced(text, start, open_ch, close_ch):
    """Return substring from start (at open_ch) through matching close_ch."""
    depth = 0
    j = start
    in_str = None
    while j < len(text):
        c = text[j]
        if in_str:
            if c == "\\":
                j += 2
                continue
            if c == in_str:
                in_str = None
        elif c in "\"'":
            in_str = c
        elif c == open_ch:
            depth += 1
        elif c == close_ch:
            depth -= 1
            if depth == 0:
                return text[start:j + 1]
        j += 1
    return text[start:]


def js_to_json(body):
    body = re.sub(r'FxIndex\.([A-Z0-9_]+)', lambda m: str(fx.get(m.group(1), 'null')), body)
    body = re.sub(r'([{,]\s*)([A-Za-z_$][A-Za-z0-9_$]*)\s*:', r'\1"\2":', body)
    body = re.sub(r',\s*([}\]])', r'\1', body)
    return body


results = {}
for m in re.finditer(r'const\s+([A-Za-z0-9_]+)\s*=\s*\[', s):
    name = m.group(1)
    if not name.endswith('_list'):
        continue
    body = js_to_json(read_balanced(s, m.end() - 1, '[', ']'))
    try:
        results[name] = json.loads(body)
        with open(os.path.join(OUT, name + '.json'), 'w') as f:
            json.dump(results[name], f, indent=1)
        print(f'{name}: {len(results[name])} entries')
    except Exception as e:
        print(f'!! failed {name}: {e}')

dicts = {}
for m in re.finditer(r'const\s+([A-Z0-9_]+)\s*=\s*\{', s):
    name = m.group(1)
    if not re.search(r'(NAME|LABEL|PARAM)', name):
        continue
    body = js_to_json(read_balanced(s, m.end() - 1, '{', '}'))
    try:
        dicts[name] = json.loads(body)
    except Exception as e:
        print(f'!! dict {name}: {e}')
if dicts:
    with open(os.path.join(OUT, 'name_dicts.json'), 'w') as f:
        json.dump(dicts, f, indent=1, ensure_ascii=False)
    print('dicts:', ', '.join(dicts))
