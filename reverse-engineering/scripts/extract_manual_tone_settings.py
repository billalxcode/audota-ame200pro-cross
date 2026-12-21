#!/usr/bin/env python3
"""Extract the "Tone Settings" tables from the AME-200 Pro manual PDF.

The manual (AME_200_Pro_Manual_EN) lists every amp, cabinet and effect with
a name and a tone description. Those tables decode the obfuscated catalog
names in the vendor app (e.g. AMP_TYPE_LIST "JMC800 Higain" ->
"High-gain tone simulation based on the Marshall JCM800.").

Usage:
    python3 extract_manual_tone_settings.py <manual.pdf> <output.json> [catalogs_dir]

Extraction uses `pdftotext -bbox` (word coordinates). On each table page the
three columns (No. / Name / Tone Description) are found by clustering the
xMin values of the word fragments; every fragment is then assigned to the
nearest row number anchor by y-position, which handles the wrapped rows.

The catalog cross-check maps manual rows onto our catalogs:
  - amps: manual No. N -> AMP_TYPES index N (index 0 is Bypass, unlisted)
  - cabinets: manual No. N -> CAB_TYPES index N (index 0 is Bypass)
  - effects: by section, in catalog list order (verified by name)
"""
import json
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

WORD_RE = re.compile(
    r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>'
)

SECTIONS = {
    "Overdrive",
    "Compression",
    "Filter",
    "Noise Gate",
    "Amp",
    "Cabinet",
    "EQ",
    "Modulation",
    "Delay",
    "Reverb",
}

# Manual section -> catalog list file (order must match).
SECTION_CATALOG = {
    "Overdrive": "effect_od_list.json",
    "Compression": "effect_comp_list.json",
    "Filter": "effect_filter_list.json",
    "Noise Gate": "effect_ng_list.json",
    "EQ": "effect_eq_list.json",
    "Modulation": "effect_fx_list.json",
    "Delay": "effect_delay_list.json",
    "Reverb": "effect_reverb_list.json",
}


def clean(text: str) -> str:
    text = re.sub(r"[^\x20-\x7e]+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    for broken, fixed in TEXT_FIXUPS.items():
        text = text.replace(broken, fixed)
    return text


def normalize(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def page_words(bbox_path: Path) -> list[list[tuple[float, float, str]]]:
    pages: list[list[tuple[float, float, str]]] = []
    current: list[tuple[float, float, str]] = []
    # pdftotext bbox output is not always well-formed XML (unescaped & in
    # words), so parse the <word> elements with a regex instead.
    for line in bbox_path.read_text(encoding="utf-8", errors="replace").splitlines():
        if "<page" in line:
            current = []
            pages.append(current)
        for match in WORD_RE.finditer(line):
            text = clean(match.group(5))
            if text:
                current.append((float(match.group(1)), float(match.group(2)), text))
    return pages


def column_split(words: list[tuple[float, float, str]]) -> tuple[float, float]:
    """Split x positions into (no|name, name|desc) thresholds via largest gaps."""
    xs = sorted({round(x) for x, _, _ in words})
    gaps = sorted(((b - a, a) for a, b in zip(xs, xs[1:])), reverse=True)
    if len(gaps) < 2:
        return (0.0, 0.0)
    # The largest gap separates descriptions; the next separates No./Name.
    desc_gap_start = gaps[0][1]
    lower = [(gap, at) for gap, at in gaps[1:] if at < desc_gap_start]
    name_gap_start = max(lower)[1] if lower else desc_gap_start
    return (name_gap_start + 1, desc_gap_start + 1)


def extract(pdf: Path) -> dict[str, list[dict]]:
    with tempfile.TemporaryDirectory() as tmp:
        bbox = Path(tmp) / "manual.xml"
        subprocess.run(
            ["pdftotext", "-bbox", str(pdf), str(bbox)], check=True
        )
        pages = page_words(bbox)

    sections: dict[str, list[dict]] = {name: [] for name in SECTIONS}
    current_section: str | None = None

    for words in pages:
        words.sort(key=lambda w: (w[1], w[0]))
        # Header row: a fragment that is exactly "No."
        header = next((w for w in words if w[2] == "No."), None)
        if header is None:
            continue
        header_y = header[1]

        # A section title sits above the header on the section's first page.
        for x, y, text in words:
            if y < header_y - 5 and text in SECTIONS:
                current_section = text
        if current_section is None:
            continue

        # Exclude the header row itself: its tokens sit a few units below
        # the "No." token and would pollute the column clustering.
        table = [(x, y, t) for x, y, t in words if header_y + 10 < y < 360]
        if not table:
            continue
        no_end, desc_start = column_split(table)

        anchors = sorted(
            (y, text, x)
            for x, y, text in table
            if x < no_end and text.isdigit()
        )
        if not anchors:
            continue

        rows: dict[int, dict[str, list[tuple[float, str]]]] = {
            int(text): {"name": [], "desc": []} for _, text, _ in anchors
        }
        anchor_ys = [(y, int(text)) for y, text, _ in anchors]

        def nearest_row(y: float) -> int:
            return min(anchor_ys, key=lambda a: abs(a[0] - y))[1]

        for x, y, text in table:
            if x < no_end:
                continue  # the row numbers themselves (already anchors)
            row = rows[nearest_row(y)]
            if x < desc_start:
                row["name"].append((y, text))
            else:
                row["desc"].append((y, text))

        for no in sorted(rows):
            name = clean(" ".join(t for _, t in sorted(rows[no]["name"])))
            desc = clean(" ".join(t for _, t in sorted(rows[no]["desc"])))
            if name and desc:
                sections[current_section].append(
                    {"no": no, "name": name, "description": desc}
                )

    return sections


def based_on(description: str) -> str | None:
    # "Based on the MXR 117 Flanger, a classic ..." (leading clause)
    match = re.match(r"Based on (?:the )?([^,.\n]+)", description)
    if match:
        return match.group(1).strip()
    # "... based on the Marshall JCM800." (trailing clause)
    match = re.search(r"based on (?:the )?(.+?)\.?$", description)
    return match.group(1) if match else None


# pdftotext sometimes splits a word across two table lines ("com" / "plex"
# in the Pitch Shifter Poly description); join the fragments we have seen.
TEXT_FIXUPS = {"com plex": "complex"}


def main() -> int:
    if len(sys.argv) < 3:
        print(__doc__)
        return 2
    pdf = Path(sys.argv[1])
    output = Path(sys.argv[2])
    catalogs = (
        Path(sys.argv[3])
        if len(sys.argv) > 3
        else Path(__file__).resolve().parents[2] / "src" / "catalogs"
    )

    sections = extract(pdf)
    for name, rows in sections.items():
        print(f"{name:12} {len(rows):3} rows")

    result: dict[str, dict] = {"amps": {}, "cabinets": {}, "effects": {}}

    for row in sections["Amp"]:
        result["amps"][str(row["no"])] = {
            "name": row["name"],
            "description": row["description"],
            "basedOn": based_on(row["description"]),
        }
    for row in sections["Cabinet"]:
        result["cabinets"][str(row["no"])] = {
            "name": row["name"],
            "description": row["description"],
            "basedOn": based_on(row["description"]),
        }

    # Effects: match manual rows to catalog entries in list order, and
    # verify the (normalized) names agree with the catalog reference names.
    en = json.loads((catalogs / "en.json").read_text())
    warnings = 0
    for section, filename in SECTION_CATALOG.items():
        catalog = json.loads((catalogs / filename).read_text())
        rows = sections[section]
        if len(rows) != len(catalog):
            print(
                f"WARNING {section}: manual has {len(rows)} rows, "
                f"catalog has {len(catalog)}",
                file=sys.stderr,
            )
            warnings += 1
        for row, entry in zip(rows, catalog):
            manual_name = normalize(row["name"])
            catalog_names = {
                normalize(entry.get("reference", "")),
                normalize(en.get(entry["effect_name"], "")),
            }
            if manual_name not in catalog_names:
                print(
                    f"WARNING {section} #{row['no']}: manual "
                    f"'{row['name']}' vs catalog {sorted(catalog_names)}",
                    file=sys.stderr,
                )
                warnings += 1
            result["effects"][str(entry["effect_index"])] = {
                "name": row["name"],
                "description": row["description"],
                "basedOn": based_on(row["description"]),
            }

    output.write_text(json.dumps(result, indent=2, ensure_ascii=False) + "\n")
    print(f"wrote {output} ({warnings} warnings)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
