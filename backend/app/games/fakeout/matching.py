"""Fuzzy comparison of typed answers."""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Iterable
from difflib import SequenceMatcher

_ARTICLES = re.compile(r"^(?:a|an|the)\s+")
_NON_WORD = re.compile(r"[^a-z0-9 ]+")
_SPACES = re.compile(r"\s+")

SIMILARITY_THRESHOLD = 0.85
MIN_FUZZY_LENGTH = 4


def normalize(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    ascii_only = decomposed.encode("ascii", "ignore").decode()
    lowered = ascii_only.lower().replace("&", " and ")
    cleaned = _NON_WORD.sub("", lowered)
    collapsed = _SPACES.sub(" ", cleaned).strip()
    return _ARTICLES.sub("", collapsed)


def same_answer(a: str, b: str) -> bool:
    """True when two answers should be treated as identical."""
    na, nb = normalize(a), normalize(b)
    if not na or not nb:
        return False
    if na == nb or na.replace(" ", "") == nb.replace(" ", ""):
        return True
    if min(len(na), len(nb)) < MIN_FUZZY_LENGTH:
        return False
    return SequenceMatcher(None, na, nb).ratio() >= SIMILARITY_THRESHOLD


def matches_any(text: str, candidates: Iterable[str]) -> bool:
    return any(same_answer(text, c) for c in candidates)
