"""The countries: names, capitals and pictures, and recognising a typed answer."""

from __future__ import annotations

import json
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass
from difflib import SequenceMatcher
from functools import cache
from pathlib import Path

from pydantic import BaseModel, Field, ValidationError

from app.games.fakeout.matching import normalize
from app.games.translations import LANGUAGES, load_translations

DATA = Path(__file__).resolve().parents[3] / "data"
COUNTRIES_PATH = DATA / "games" / "countries.json"
GEO_PATH = DATA / "countries_geo.json"
"""Written by scripts/get_countries.py."""

GAME_ID = "countries"
CONTINENTS = {
    "europe": "Europe",
    "asia": "Asia",
    "africa": "Africa",
    "americas": "Americas",
    "oceania": "Oceania",
}

FUZZY = 0.8
"""How alike a misspelt answer must be..."""
FUZZY_LEAD = 0.04
"""...and how much more alike than the next best place."""
MIN_FUZZY_LENGTH = 4


class Outline(BaseModel):
    d: str
    w: int
    h: int


class CountryData(BaseModel):
    code: str = Field(pattern=r"^[A-Z]{2}$")
    name: str
    aliases: list[str] = []
    capital: list[str]
    level: int = Field(ge=1, le=3)
    continent: str
    region: str
    neighbours: list[str]


class GeoData(BaseModel):
    outline: Outline | None
    path: str
    view: tuple[int, int, int, int]
    spot: tuple[float, float]
    dot: bool
    flag: str
    population: int


@dataclass(frozen=True)
class Country:
    code: str
    name: str
    aliases: tuple[str, ...]
    capitals: tuple[str, ...]
    """The first one is shown, any is accepted; empty when it is never asked."""
    level: int
    continent: str
    region: str
    neighbours: tuple[str, ...]
    outline: Outline | None
    path: str
    """Its shape on the world map (art/countries/world.json)."""
    view: tuple[int, int, int, int]
    """The part of the map around it: x, y, width, height."""
    spot: tuple[float, float]
    dot: bool
    """Too small to see without a marker."""
    flag: str
    population: int

    @property
    def people(self) -> str:
        n = self.population
        if n >= 1_000_000_000:
            return f"About {n / 1e9:.1f} billion people"
        if n >= 10_000_000:
            return f"About {n / 1e6:.0f} million people"
        if n >= 1_000_000:
            return f"About {n / 1e6:.1f} million people".replace(".0 ", " ")
        rounded = round(n, -(len(str(n)) - 2))
        return f"About {rounded:,} people"


def load_countries(path: Path = COUNTRIES_PATH, geo_path: Path = GEO_PATH) -> tuple[Country, ...]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))["countries"]
        geo_raw = json.loads(geo_path.read_text(encoding="utf-8"))
        countries = []
        for entry in raw:
            c = CountryData.model_validate(entry)
            g = GeoData.model_validate(geo_raw[c.code])
            countries.append(
                Country(
                    code=c.code,
                    name=c.name,
                    aliases=tuple(c.aliases),
                    capitals=tuple(c.capital),
                    level=c.level,
                    continent=c.continent,
                    region=c.region,
                    neighbours=tuple(c.neighbours),
                    outline=g.outline,
                    path=g.path,
                    view=g.view,
                    spot=g.spot,
                    dot=g.dot,
                    flag=g.flag,
                    population=g.population,
                )
            )
    except (OSError, ValueError, KeyError, ValidationError) as err:
        raise RuntimeError(f"Bad country files {path}, {geo_path}: {err!r}") from err
    return tuple(countries)


def key(text: str) -> str:
    """What two spellings of the same name have in common."""
    words = normalize(text.replace("-", " ").replace("’", "'")).split()
    return "".join("saint" if w == "st" else w for w in words)


class Names:
    """Finds which country a typed answer belongs to."""

    def __init__(self, spellings: Iterable[tuple[str, str]]) -> None:
        self.codes: dict[str, set[str]] = {}
        for code, text in spellings:
            self.codes.setdefault(key(text), set()).add(code)

    def find(self, text: str) -> set[str]:
        """The countries it names (empty: none). Small typos are fine, unless they could
        just as well be another place: Niger is not a misspelt Nigeria."""
        typed = key(text)
        if typed in self.codes:
            return self.codes[typed]
        if len(typed) < MIN_FUZZY_LENGTH:
            return set()
        best: dict[frozenset[str], float] = {}
        for known, codes in self.codes.items():
            if len(known) >= MIN_FUZZY_LENGTH:
                score = SequenceMatcher(None, typed, known).ratio()
                group = frozenset(codes)
                best[group] = max(best.get(group, 0), score)
        ranked = sorted(best.items(), key=lambda item: -item[1])
        if not ranked or ranked[0][1] < FUZZY:
            return set()
        if len(ranked) > 1 and ranked[0][1] - ranked[1][1] < FUZZY_LEAD:
            return set()
        return set(ranked[0][0])


class Atlas:
    def __init__(self, countries: tuple[Country, ...]) -> None:
        self.countries = countries
        self.by_code = {c.code: c for c in countries}
        tables = [load_translations(lang).get(GAME_ID, {}) for lang in LANGUAGES]

        def spellings(texts: Iterable[str]) -> list[str]:
            """Every text in every language: the TV may show either."""
            known = list(texts)
            return [*known, *(t[text] for t in tables for text in known if text in t)]

        self.names = Names((c.code, s) for c in countries for s in spellings((c.name, *c.aliases)))
        self.capitals = Names((c.code, s) for c in countries for s in spellings(c.capitals))
        borders = Counter(frozenset(c.neighbours) for c in countries)
        self.unique_borders = {
            c.code for c in countries if c.neighbours and borders[frozenset(c.neighbours)] == 1
        }


@cache
def default_atlas() -> Atlas:
    return Atlas(load_countries())
