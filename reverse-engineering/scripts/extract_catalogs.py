#!/usr/bin/env python3
"""Extract all top-level data catalogs from the renderer bundle.

The bundle is not minified: top-level `const NAME = <literal>;` declarations
start at column 0.  The literals reference each other (`FxIndex.FX_INDEX_X`,
`MIC_TYPE.length`, object spreads, ...), so a tiny JS-literal evaluator is
used instead of regex-to-JSON conversion.
"""
import json
import os
import re
import sys

SRC = sys.argv[1] if len(sys.argv) > 1 else (
    "reverse-engineering/extracted/app-asar/out/renderer/assets/index-D_h6bSgy.js")
OUT = sys.argv[2] if len(sys.argv) > 2 else "reverse-engineering/extracted/catalogs"
os.makedirs(OUT, exist_ok=True)

text = open(SRC, encoding="utf-8", errors="replace").read()
start = text.index("var FxIndex =")
text = text[start:]


# ---------------------------------------------------------------- tokenizer
class Tok:
    def __init__(self, s, i):
        self.s, self.i = s, i
        n = len(s)
        while i < n:
            c = s[i]
            if c in " \t\r\n,":
                # commas are significant; only skip whitespace here
                if c == ",":
                    break
                i += 1
            elif s.startswith("//", i):
                j = s.find("\n", i)
                i = n if j < 0 else j + 1
            elif s.startswith("/*", i):
                j = s.find("*/", i + 2)
                i = n if j < 0 else j + 2
            else:
                break
        self.i = i
        self.n = n

    def peek(self):
        return self.s[self.i] if self.i < self.n else ""

    def next(self):
        self.skip_ws()
        if self.i >= self.n:
            return None
        c = self.s[self.i]
        if self.s.startswith("...", self.i):
            self.i += 3
            return "..."
        if c in "\"'":
            return ("STR", self.read_string(c))
        if c in "{}[]()<>:;.,=+-*/%!&|?":
            if c == "." and self.i + 1 < self.n and self.s[self.i + 1].isdigit():
                pass  # leading-dot number, handled below
            else:
                self.i += 1
                return c
        m = re.match(r"[0-9.]+(?:[eE][+-]?[0-9]+)?|[0-9]+\.[0-9]*(?:[eE][+-]?[0-9]+)?",
                     self.s[self.i:])
        if m and (c.isdigit() or (c == "." and self.i + 1 < self.n and self.s[self.i + 1].isdigit())):
            tok = m.group(0)
            self.i += len(tok)
            return ("NUM", tok)
        m = re.match(r"[A-Za-z_$][A-Za-z0-9_$]*", self.s[self.i:])
        if m:
            tok = m.group(0)
            self.i += len(tok)
            return ("ID", tok)
        raise SyntaxError(f"unexpected char {c!r} at {self.i}")

    def skip_ws(self):
        while self.i < self.n:
            c = self.s[self.i]
            if c in " \t\r\n":
                self.i += 1
            elif self.s.startswith("//", self.i):
                j = self.s.find("\n", self.i)
                self.i = self.n if j < 0 else j + 1
            elif self.s.startswith("/*", self.i):
                j = self.s.find("*/", self.i + 2)
                self.i = self.n if j < 0 else j + 2
            else:
                return

    def read_string(self, quote):
        self.i += 1
        out = []
        while self.i < self.n:
            c = self.s[self.i]
            if c == "\\":
                nxt = self.s[self.i + 1]
                mapping = {"n": "\n", "t": "\t", "r": "\r", "0": "\0", "b": "\b",
                           "f": "\f", "v": "\v", "'": "'", '"': '"', "\\": "\\"}
                if nxt in mapping:
                    out.append(mapping[nxt])
                    self.i += 2
                elif nxt == "u":
                    out.append(chr(int(self.s[self.i + 2:self.i + 6], 16)))
                    self.i += 6
                elif nxt == "x":
                    out.append(chr(int(self.s[self.i + 2:self.i + 4], 16)))
                    self.i += 4
                else:
                    out.append(nxt)
                    self.i += 2
                continue
            if c == quote:
                self.i += 1
                return "".join(out)
            out.append(c)
            self.i += 1
        raise SyntaxError("unterminated string")


ENV = {}


class Parser:
    def __init__(self, s):
        self.t = Tok(s, 0)
        self.look = None

    def peek(self):
        if self.look is None:
            self.look = self.t.next()
        return self.look

    def take(self):
        tok = self.peek()
        self.look = None
        return tok

    def expect(self, v):
        tok = self.take()
        if tok != v:
            raise SyntaxError(f"expected {v!r}, got {tok!r} at {self.t.i}")

    # expression with binary precedence
    def expr(self):
        return self.binary(0)

    PREC = [("|",), ("&",), ("+" , "-"), ("*", "/", "%")]

    def binary(self, level):
        if level >= len(self.PREC):
            return self.unary()
        left = self.binary(level + 1)
        while True:
            tok = self.peek()
            if isinstance(tok, str) and tok in self.PREC[level]:
                self.take()
                right = self.binary(level + 1)
                if tok == "+":
                    left = left + right
                elif tok == "-":
                    left = left - right
                elif tok == "*":
                    left = left * right
                elif tok == "/":
                    left = left / right
                elif tok == "%":
                    left = left % right
                elif tok == "|":
                    left = left | right
                elif tok == "&":
                    left = left & right
            else:
                return left

    def unary(self):
        tok = self.peek()
        if tok == "-":
            self.take()
            return -self.unary()
        if tok == "+":
            self.take()
            return +self.unary()
        if tok == "!":
            self.take()
            return not self.unary()
        return self.postfix(self.primary())

    def postfix(self, val):
        while True:
            tok = self.peek()
            if tok == ".":
                self.take()
                name = self.take()
                if isinstance(name, tuple):
                    name = name[1]
                if isinstance(val, dict):
                    val = val[name]
                elif isinstance(val, list) and name == "length":
                    val = len(val)
                elif isinstance(val, str) and name == "length":
                    val = len(val)
                else:
                    raise SyntaxError(f"member {name} on {type(val)}")
            elif tok == "[":
                self.take()
                key = self.expr()
                self.expect("]")
                val = val[key]
            elif tok == "(":
                raise SyntaxError("call expressions unsupported")
            else:
                return val

    def primary(self):
        tok = self.take()
        if tok is None:
            raise SyntaxError("unexpected eof")
        if isinstance(tok, tuple):
            kind, v = tok
            if kind == "NUM":
                if v.lower().startswith("0x"):
                    return int(v, 16)
                if re.fullmatch(r"[0-9]+", v):
                    return int(v)
                return float(v)
            if kind == "STR":
                return v
            if v == "true":
                return True
            if v == "false":
                return False
            if v in ("null", "undefined"):
                return None
            return ENV.get(v, Identifier(v))
        if tok == "[":
            arr = []
            while self.peek() != "]":
                if self.peek() == "...":
                    self.take()
                    arr.extend(self.expr())
                else:
                    arr.append(self.expr())
                if self.peek() == ",":
                    self.take()
            self.expect("]")
            return arr
        if tok == "{":
            obj = {}
            while self.peek() != "}":
                if self.peek() == "...":
                    self.take()
                    src = self.expr()
                    obj.update(src)
                elif self.peek() == "[":
                    self.take()
                    key = self.expr()
                    self.expect("]")
                    self.expect(":")
                    obj[key] = self.expr()
                else:
                    key = self.take()
                    if isinstance(key, tuple):
                        key = key[1]
                    if self.peek() == ":":
                        self.take()
                        obj[key] = self.expr()
                    else:
                        obj[key] = ENV.get(key, Identifier(key))
                if self.peek() == ",":
                    self.take()
            self.expect("}")
            return obj
        if tok == "(":
            val = self.expr()
            self.expect(")")
            return val
        if tok == "true":
            return True
        if tok == "false":
            return False
        if tok == "null":
            return None
        if tok == "undefined":
            return None
        raise SyntaxError(f"unexpected token {tok!r}")


class Identifier(str):
    pass


def serialize(v, depth=0):
    if depth > 40:
        raise ValueError("too deep")
    if isinstance(v, Identifier):
        raise ValueError(f"unresolved identifier {v}")
    if isinstance(v, dict):
        return {k: serialize(x, depth + 1) for k, x in v.items()}
    if isinstance(v, list):
        return [serialize(x, depth + 1) for x in v]
    return v


# ------------------------------------------------- preload the FxIndex enum
ENV["FxIndex"] = {name: int(num) for name, num in
                  ((name, float(num)) for name, num in re.findall(
                      r'FxIndex2\[FxIndex2\["([A-Z0-9_]+)"\]\s*=\s*([0-9][0-9.eE+]*)\]', text))}
ENV["FxIndex"] = {k: (int(v) if v == int(v) else v) for k, v in ENV["FxIndex"].items()}

# ------------------------------------- collect top-level const declarations
decl_re = re.compile(r"^const ([A-Za-z0-9_$]+) = ", re.M)
decls = [(m.group(1), m.end()) for m in decl_re.finditer(text)]
print(f"{len(decls)} top-level const declarations")

extracted, failed = [], []
for name, pos in decls:
    p = Parser(text[pos:])
    try:
        val = p.expr()
        val = serialize(val)
        ENV[name] = val
        extracted.append(name)
    except Exception as e:  # noqa: BLE001 - keep going, report failures
        failed.append((name, str(e)))

print(f"extracted {len(extracted)}: {', '.join(extracted)}")
print(f"failed {len(failed)}:")
for name, err in failed:
    print(f"  - {name}: {err}")

# write all successfully extracted top-level values
for name in extracted:
    with open(os.path.join(OUT, name + ".json"), "w") as f:
        json.dump(ENV[name], f, indent=1, ensure_ascii=False)
