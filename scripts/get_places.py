#!/usr/bin/env python3
"""Download a photo for every Impostor place into art/places/.

Uses the Openverse API (openverse.org): openly licensed images (CC0 / CC BY / CC BY-SA),
no account needed. Credits go to art/places/CREDITS.txt. Already-downloaded places are
skipped; delete a file to fetch it again, or pass --redo NAME.
Needs ffmpeg to crop and compress the pictures.
"""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import tempfile
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLACES = ROOT / "backend" / "data" / "games" / "impostor.json"
OUT = ROOT / "art" / "places"
API = "https://api.openverse.org/v1/images/"
UA = "partybox-place-art/1.0"
SIZE = (640, 400)


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def search(query: str) -> list[dict[str, object]]:
    params = urllib.parse.urlencode(
        {"q": query, "license": "cc0,by,by-sa", "aspect_ratio": "wide", "page_size": 10}
    )
    req = urllib.request.Request(f"{API}?{params}", headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = json.load(resp)
    results: list[dict[str, object]] = data.get("results", [])
    return results


def fetch(url: str, dest: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as resp:
        dest.write_bytes(resp.read())


def convert(src: Path, dest: Path) -> None:
    w, h = SIZE
    subprocess.run(
        [
            "ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-i", str(src),
            "-vf", f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h}",
            "-frames:v", "1", "-q:v", "4", str(dest),
        ],
        check=True,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--redo", action="append", default=[], help="place name to fetch again")
    parser.add_argument("--pick", type=int, default=0, help="use the Nth search result (with --redo)")
    args = parser.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    credits_path = OUT / "credits.json"
    credits: dict[str, str] = json.loads(credits_path.read_text()) if credits_path.exists() else {}
    places = json.loads(PLACES.read_text(encoding="utf-8"))["places"]
    with tempfile.TemporaryDirectory() as tmp:
        for place in places:
            name = place["name"]
            dest = OUT / f"{slug(name)}.jpg"
            if dest.exists() and name not in args.redo:
                continue
            query = place.get("query", name)
            try:
                results = [r for r in search(query) if int(str(r.get("width") or 0)) >= 640]
                pick = args.pick if name in args.redo else 0
                for result in results[pick:]:
                    raw = Path(tmp) / "download"
                    try:
                        fetch(str(result["url"]), raw)
                        convert(raw, dest)
                    except Exception:  # noqa: BLE001 - try the next result
                        continue
                    credits[name] = (
                        f"{name}: \"{result.get('title')}\" by {result.get('creator')} "
                        f"({str(result.get('license', '')).upper()} {result.get('license_version', '')}) "
                        f"{result.get('foreign_landing_url')}"
                    )
                    save_credits(credits_path, credits)
                    print(f"ok    {name}")
                    break
                else:
                    print(f"none  {name} ({query})")
            except Exception as err:  # noqa: BLE001
                print(f"fail  {name}: {err}")
            time.sleep(1.5)  # be polite to the free API
    save_credits(credits_path, credits)


def save_credits(path: Path, credits: dict[str, str]) -> None:
    path.write_text(json.dumps(credits, indent=2, ensure_ascii=False))
    lines = ["Impostor place photos, via Openverse. Licensed as noted.", ""]
    lines += [credits[k] for k in sorted(credits)]
    (path.parent / "CREDITS.txt").write_text("\n".join(lines) + "\n")


if __name__ == "__main__":
    main()
