"""Translations of the game content, shown under the English text (see language_option)."""

from __future__ import annotations

import json
from collections.abc import Mapping
from functools import cache
from pathlib import Path

LANGUAGE = "language"
ENGLISH = "en"
LANGUAGES = {"ro": "Română", "fr": "Français"}
TRANSLATIONS_DIR = Path(__file__).resolve().parents[2] / "data" / "translations"


@cache
def load_translations(language: str) -> Mapping[str, Mapping[str, str]]:
    """Game id -> English text -> translation; empty for English."""
    if language not in LANGUAGES:
        return {}
    path = TRANSLATIONS_DIR / f"{language}.json"
    data: dict[str, dict[str, str]] = json.loads(path.read_text(encoding="utf-8"))
    return data
