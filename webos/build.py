#!/usr/bin/env python3
"""Build BeastTV-webos.ipk from the shared web assets."""
from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEBOS = Path(__file__).resolve().parent
OUT = ROOT / "dist"
STAGE = OUT / "webos-stage"

COPY_PATHS = [
    "index.html",
    "pair.html",
    "config.example.js",
    "icon.png",
    "js",
    "css",
    "assets",
    "playlists",
    "vendor",
]


def copy_tree():
    if STAGE.exists():
        shutil.rmtree(STAGE)
    STAGE.mkdir(parents=True)
    for rel in COPY_PATHS:
        src = ROOT / rel
        if not src.exists():
            continue
        dest = STAGE / rel
        if src.is_dir():
            shutil.copytree(src, dest)
        else:
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dest)
    # Never ship local secrets
    local = STAGE / "config.local.js"
    local.write_text(
        "/** Packaged build — no secrets. Sign in on the TV. */\nwindow.CINEMA_CONFIG = {};\n",
        encoding="utf-8",
    )
    appinfo = json.loads((WEBOS / "appinfo.json").read_text(encoding="utf-8"))
    return appinfo


def set_resolution(appinfo: dict, hd: bool):
    appinfo["resolution"] = "1280x720" if hd else "1920x1080"
    (STAGE / "appinfo.json").write_text(json.dumps(appinfo, indent=2) + "\n", encoding="utf-8")


def copy_icons():
    icon = WEBOS / "icon.png"
    large = WEBOS / "largeIcon.png"
    fallback = ROOT / "icon.png"
    src_icon = icon if icon.exists() else fallback
    src_large = large if large.exists() else fallback
    if src_icon.exists():
        shutil.copy2(src_icon, STAGE / "icon.png")
    if src_large.exists():
        shutil.copy2(src_large, STAGE / "largeIcon.png")


def zip_ipk(out_path: Path):
    """Minimal IPK (ar of control/data tars is ideal; zip fallback for tooling gaps)."""
    # Prefer ares-package when available
    ares = shutil.which("ares-package")
    if ares:
        subprocess.check_call([ares, str(STAGE), "-o", str(OUT)])
        built = sorted(OUT.glob("*.ipk"))
        if not built:
            raise SystemExit("ares-package ran but no .ipk found")
        final = OUT / "BeastTV-webos.ipk"
        if built[-1] != final:
            built[-1].replace(final)
        return final

    out_path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(out_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in STAGE.rglob("*"):
            if path.is_file():
                zf.write(path, path.relative_to(STAGE).as_posix())
    print("Note: ares-package not found; wrote zip-format IPK at", out_path)
    return out_path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--hd", action="store_true", help="Build 1280x720 for non-4K sets")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    appinfo = copy_tree()
    set_resolution(appinfo, args.hd)
    copy_icons()
    out = zip_ipk(OUT / "BeastTV-webos.ipk")
    print("Built", out)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as err:
        print(err, file=sys.stderr)
        sys.exit(err.returncode)
