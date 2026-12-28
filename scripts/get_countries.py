#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy", "shapely>=2.1"]
# ///
"""Build the pictures of the Borderline game from open map data.

Reads the country list in backend/data/games/countries.json and writes
  art/countries/world.json          the world map (the phones' map and the TV's)
  art/countries/flags/<hash>.svg    flags; hashed, so the address doesn't name the country
  backend/data/countries_geo.json   per country: outline, place on the map, population

Sources: Natural Earth 1:10m (public domain) and flag-icons (MIT).
    scripts/get_countries.py [--cache DIR]      # DIR keeps the downloads
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import io
import json
import math
import tarfile
import urllib.request
from pathlib import Path

import numpy as np
import shapely
from shapely.affinity import translate
from shapely.geometry import MultiPolygon, Point, Polygon, box, shape
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
COUNTRIES = ROOT / "backend" / "data" / "games" / "countries.json"
GEO = ROOT / "backend" / "data" / "countries_geo.json"
ART = ROOT / "art" / "countries"
SOURCES = {
    "ne_10m.geojson": "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2"
    "/geojson/ne_10m_admin_0_countries.geojson",
    "flags.tgz": "https://registry.npmjs.org/flag-icons/-/flag-icons-7.5.0.tgz",
}

SCALE = 10
"""Map units per degree of longitude: the world is 3600 wide."""
TOP, BOTTOM = 83.7, -58.0
# Areas Natural Earth keeps apart that belong to a country on our list.
PART_OF = {
    "SOL": "SO", "CYN": "CY", "CNM": "CY", "ESB": "CY", "WSB": "CY",
    "USG": "CU", "KAB": "KZ", "ALD": "FI", "KOS": "XK",
}  # fmt: skip
SIMFEROPOL = Point(34.1, 44.95)
# Specks scattered over an ocean: an outline of one says nothing.
NO_OUTLINE = {
    "KI", "MH", "FM", "TV", "MV", "SC", "NR", "TO", "VA", "MC", "PW", "KN", "AG", "VC",
}  # fmt: skip


def fetch(name: str, cache: Path | None) -> bytes:
    if cache and (cache / name).is_file():
        return (cache / name).read_bytes()
    with urllib.request.urlopen(SOURCES[name], timeout=120) as resp:
        data = resp.read()
    if cache:
        cache.mkdir(parents=True, exist_ok=True)
        (cache / name).write_bytes(data)
    return data


def polygons(geom: shapely.Geometry) -> list[Polygon]:
    if isinstance(geom, Polygon):
        return [geom]
    return [p for g in getattr(geom, "geoms", []) for p in polygons(g)]


def joined(parts: list[shapely.Geometry]) -> shapely.Geometry:
    return without_specks(parts[0] if len(parts) == 1 else unary_union(parts), 1e-4)


def one_side(geom: shapely.Geometry) -> shapely.Geometry:
    """Bring the parts across the date line next to the rest of the country."""
    parts = polygons(geom)
    middle = max(parts, key=lambda p: p.area).centroid.x
    shifts = [round((middle - p.centroid.x) / 360) * 360 for p in parts]
    if not any(shifts):
        return geom
    return unary_union([translate(p, dx) for p, dx in zip(parts, shifts, strict=True)])


def mercator(geom: shapely.Geometry) -> shapely.Geometry:
    def y(lat: np.ndarray) -> np.ndarray:
        return np.degrees(np.log(np.tan(np.radians(45 + lat / 2))))

    top = y(np.array(TOP))
    return shapely.transform(
        geom, lambda p: np.column_stack(((p[:, 0] + 180) * SCALE, (top - y(p[:, 1])) * SCALE))
    )


def path(geom: shapely.Geometry, digits: int) -> str:
    """SVG path with relative coordinates, on a grid of `digits` decimals."""
    k = 10**digits

    def num(v: int) -> str:
        return f"{v / k:.{digits}f}".rstrip("0").rstrip(".") if digits else str(v)

    out = []
    for p in polygons(geom):
        for ring in (p.exterior, *p.interiors):
            pts = [(round(x * k), round(y * k)) for x, y in ring.coords]
            px, py = pts[0]
            steps = []
            for x, y in pts[1:-1]:
                if (x, y) != (px, py):
                    steps.append(f"{num(x - px)} {num(y - py)}")
                    px, py = x, y
            if len(steps) >= 2:
                out.append(f"M{num(pts[0][0])} {num(pts[0][1])}l{' '.join(steps)}z")
    return "".join(out).replace(" -", "-")


def without_specks(geom: shapely.Geometry, area: float) -> shapely.Geometry:
    parts = sorted(polygons(geom), key=lambda p: -p.area)
    return MultiPolygon(parts[:1] + [p for p in parts[1:] if p.area > area])


def mainland(code: str, geom: shapely.Geometry) -> shapely.Geometry:
    """The main part and what lies near it: France without French Guiana."""
    parts = sorted(polygons(geom), key=lambda p: -p.area)
    if code == "NO":  # Svalbard and Jan Mayen would make the rest tiny
        x, y = parts[0].bounds[:2]
        parts = [p for p in parts if p.bounds[0] > x - 40 and p.bounds[1] > y - 40]
    keep, rest = [parts[0]], parts[1:]
    x0, y0, x1, y1 = parts[0].bounds
    reach = 0.35 * math.hypot(x1 - x0, y1 - y0)
    while True:
        area = box(x0, y0, x1, y1)
        close = shapely.distance(rest, area) < reach
        if not close.any():
            break
        keep += [p for p, c in zip(rest, close, strict=True) if c]
        rest = [p for p, c in zip(rest, close, strict=True) if not c]
        x0, y0, x1, y1 = MultiPolygon(keep).bounds
    return MultiPolygon(keep)


def outline(main: shapely.Geometry) -> dict[str, object]:
    x0, y0, x1, y1 = main.bounds
    k = 1000 / max(x1 - x0, y1 - y0)
    scaled = shapely.transform(main, lambda pts: (pts - [x0, y0]) * k)
    parts = [p for p in polygons(scaled.simplify(1.6)) if p.area > 12]
    return {
        "d": path(MultiPolygon(parts), 0),
        "w": round((x1 - x0) * k),
        "h": round((y1 - y0) * k),
    }


def surroundings(main: shapely.Geometry, height: float) -> list[int]:
    """The part of the map to show around a country: x, y, width, height (16:10)."""
    x0, y0, x1, y1 = main.bounds
    w = max(420, 2.6 * (x1 - x0), 2.6 * (y1 - y0) * 1.6)
    h = min(w / 1.6, height)
    w = h * 1.6
    y = min(max(0, (y0 + y1) / 2 - h / 2), height - h)
    return [round(v) for v in ((x0 + x1) / 2 - w / 2, y, w, h)]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path)
    cache = parser.parse_args().cache

    codes = [c["code"] for c in json.loads(COUNTRIES.read_text(encoding="utf-8"))["countries"]]
    areas: dict[str, list[shapely.Geometry]] = {}
    people: dict[str, int] = {}
    for f in json.loads(fetch("ne_10m.geojson", cache))["features"]:
        p = f["properties"]
        if p["ADM0_A3"] == "ATA":
            continue
        code = PART_OF.get(p["ADM0_A3"], p["ISO_A2_EH"])
        if code not in codes:
            code = "~" + p["ADM0_A3"]  # drawn, but not a country on our list
        areas.setdefault(code, []).append(shape(f["geometry"]))
        people[code] = people.get(code, 0) + int(p["POP_EST"])

    # Natural Earth draws de facto borders. The UN counts Crimea as part of Ukraine, and
    # Western Sahara, south of 27°40' N, as a territory of its own.
    russia = polygons(joined(areas["RU"]))
    crimea = [p for p in russia if p.contains(SIMFEROPOL)]
    assert len(crimea) == 1
    assert crimea[0].area < 5
    areas["RU"] = [p for p in russia if p is not crimea[0]]
    areas["UA"].append(crimea[0])
    morocco, south = joined(areas["MA"]), box(-30, 0, 0, 27 + 2 / 3)
    areas["MA"] = [morocco.difference(south)]
    areas["~SAH"].append(morocco.intersection(south))

    frame = box(-400, BOTTOM, 400, TOP)
    ids = list(areas)
    full = [mercator(one_side(joined(areas[i])).intersection(frame)) for i in ids]
    # Simplifies shared borders the same way on both sides.
    simple = shapely.coverage_simplify([without_specks(g, 1.2) for g in full], 0.7)
    height = math.ceil(mercator(Point(0, BOTTOM)).y)

    lands, dots, geo = [], {}, {}
    for code, exact, rough in zip(ids, full, simple, strict=True):
        d = path(rough, 1)
        known = code in codes
        if d:
            edges = [round(v, 1) for v in rough.bounds]
            lands.append({"id": code if known else "", "box": edges, "d": d})
        if not known:
            continue
        main_part = mainland(code, exact)
        x0, y0, x1, y1 = main_part.bounds
        spot = [round((x0 + x1) / 2, 1), round((y0 + y1) / 2, 1)]
        if max(x1 - x0, y1 - y0) < 14:
            dots[code] = spot
        geo[code] = {
            "outline": None if code in NO_OUTLINE else outline(main_part),
            "path": d,
            "view": surroundings(main_part, height),
            "spot": spot,
            "dot": code in dots,
            "flag": hashlib.sha256(f"flag of {code}".encode()).hexdigest()[:12] + ".svg",
            "population": people[code],
        }
    assert set(geo) == set(codes)

    flags = ART / "flags"
    flags.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(gzip.decompress(fetch("flags.tgz", cache)))) as tar:

        def member(name: str) -> bytes:
            found = tar.extractfile(f"package/{name}")
            assert found is not None, name
            return found.read()

        for code in codes:
            svg = member(f"flags/4x3/{code.lower()}.svg").decode()
            # Element ids in the files start with the country code.
            svg = (
                svg.replace(f"flag-icons-{code.lower()}", "flag")
                .replace(f'"{code.lower()}-', '"f-')
                .replace(f"#{code.lower()}-", "#f-")
            )
            (flags / geo[code]["flag"]).write_text(svg, encoding="utf-8")
        (flags / "LICENSE").write_bytes(member("LICENSE"))

    world = {"width": 3700, "height": height, "lands": lands, "dots": dots}
    for target, data in ((ART / "world.json", world), (GEO, geo)):
        text = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
        target.write_text(text + "\n", encoding="utf-8")
        print(target.relative_to(ROOT), f"{len(text) // 1024} KB")


if __name__ == "__main__":
    main()
