"""Build the small self-hosted WOFF2 files used by 归途 NIGHTLINE.

Usage:
    python tools/subset-fonts.py --source-dir ../_research/fonts

The source fonts are open-source releases:
  - Smiley Sans (atelier-anchor/smiley-sans, OFL-1.1)
  - Noto Sans SC / Noto Serif SC (Google Fonts, OFL-1.1)
  - IBM Plex Mono (Google Fonts, OFL-1.1)
"""

from __future__ import annotations

import argparse
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont


ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "assets" / "fonts"


def collect_text() -> str:
    characters = {chr(code) for code in range(0x20, 0x7F)}
    for relative in ("index.html", "styles.css", "app.js"):
        characters.update((ROOT / relative).read_text(encoding="utf-8"))
    allowed = {
        char
        for char in characters
        if ord(char) >= 0x20 and char not in {"\ufeff", "\u200b", "\u200c", "\u200d"}
    }
    return "".join(sorted(allowed))


def build(source: Path, target: Path, text: str) -> None:
    font = TTFont(source)
    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.drop_tables += ["DSIG"]
    options.notdef_outline = True
    options.recalc_bounds = True
    if "CFF " in font:
        options.desubroutinize = True
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(text=text)
    subsetter.subset(font)
    font.flavor = "woff2"
    target.parent.mkdir(parents=True, exist_ok=True)
    font.save(target)
    print(f"{target.name}: {target.stat().st_size / 1024:.1f} KiB")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--source-dir", type=Path, required=True)
    args = parser.parse_args()
    source_dir = args.source_dir.resolve()
    text = collect_text()
    print(f"Subsetting {len(text)} characters")
    jobs = [
        (source_dir / "smiley" / "SmileySans-Oblique.ttf", OUTPUT / "guitu-display.woff2"),
        (source_dir / "NotoSansSC.ttf", OUTPUT / "guitu-sans.woff2"),
        (source_dir / "NotoSerifSC.ttf", OUTPUT / "guitu-serif.woff2"),
        (source_dir / "IBMPlexMono-Regular.ttf", OUTPUT / "guitu-mono.woff2"),
    ]
    for source, target in jobs:
        build(source, target, text)


if __name__ == "__main__":
    main()
