#!/usr/bin/env python3
"""Generate <docs>/manifest.json for hosts without directory listing.

Usage:  python3 tools/make-manifest.py [docs_dir] [ext ...]
        python3 tools/make-manifest.py docs
        python3 tools/make-manifest.py docs md markdown mdx
"""
import json
import sys
from pathlib import Path

root = Path(sys.argv[1] if len(sys.argv) > 1 else "docs")
exts = {"." + e.lstrip(".").lower() for e in (sys.argv[2:] or ["md", "markdown"])}

if not root.is_dir():
    sys.exit(f"error: {root} is not a directory")

files = sorted(
    p.relative_to(root).as_posix()
    for p in root.rglob("*")
    if p.is_file() and p.suffix.lower() in exts
)
out = root / "manifest.json"
out.write_text(json.dumps(files, indent=2) + "\n", encoding="utf-8")
print(f"{len(files)} file(s) -> {out}")
