"""Loading the question bank (format of joebandenburg/fibbage-questions)."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

BLANK = "<BLANK>"
DEFAULT_PATH = Path(__file__).resolve().parents[3] / "data" / "games" / "fakeout.json"


@dataclass(frozen=True)
class Question:
    category: str
    text: str
    answer: str
    alternate_spellings: tuple[str, ...]
    suggestions: tuple[str, ...]
    x_rated: bool = False

    @property
    def spoken(self) -> str:
        """How the host reads the question aloud."""
        return " ".join(self.text.replace(BLANK, "blank").split())

    @property
    def truths(self) -> tuple[str, ...]:
        return (self.answer, *self.alternate_spellings)


@dataclass(frozen=True)
class QuestionBank:
    normal: tuple[Question, ...]
    final: tuple[Question, ...]


def _parse(raw: Any) -> Question:
    if not isinstance(raw, dict):
        raise TypeError("question must be an object")
    return Question(
        category=str(raw["category"]),
        text=str(raw["question"]),
        answer=str(raw["answer"]),
        alternate_spellings=tuple(str(s) for s in raw.get("alternateSpellings", [])),
        suggestions=tuple(str(s) for s in raw.get("suggestions", [])),
        x_rated=bool(raw.get("x-rated", False)),
    )


def parse_bank(data: Any) -> QuestionBank:
    if not isinstance(data, dict):
        raise TypeError("question file must be an object with 'normal' and 'final'")
    normal = tuple(_parse(q) for q in data.get("normal", []))
    final = tuple(_parse(q) for q in data.get("final", []))
    if not normal:
        raise ValueError("question file has no 'normal' questions")
    return QuestionBank(normal=normal, final=final or normal)


def load_bank(path: Path = DEFAULT_PATH) -> QuestionBank:
    with path.open(encoding="utf-8") as fh:
        return parse_bank(json.load(fh))
