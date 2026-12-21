"""Pre-recorded narration: the host's voice is never generated during a game.

Every line the host can say (questions, prompts and host.json lines) is recorded
offline by tools/narrate into

    backend/data/narration/<voice>/<sha256 of text>.wav

so editing a line simply makes it "unrecorded" until the next run, and
switching voices uses a separate folder. Anything without a recording is skipped.

    uv run python -m app.narration status   # progress per game
    uv run python -m app.narration todo     # JSON list of lines still to record
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
from dataclasses import dataclass
from functools import cache
from pathlib import Path
from typing import Any

from app.env import load_env

ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT / "backend" / "data"
NARRATION_DIR = DATA_DIR / "narration"
HOST_LINES_PATH = DATA_DIR / "host.json"
DEFAULT_VOICE = "chatterbox-puck"


def voice() -> str:
    return os.environ.get("NARRATION_VOICE", DEFAULT_VOICE)


def spoken(text: str) -> str:
    return " ".join(text.split())


def path_for(text: str, voice_name: str | None = None) -> Path:
    key = hashlib.sha256(spoken(text).encode()).hexdigest()[:32]
    return NARRATION_DIR / (voice_name or voice()) / f"{key}.wav"


def recording(text: str) -> Path | None:
    path = path_for(text)
    return path if path.is_file() else None


@cache
def host_lines() -> dict[str, dict[str, list[str]]]:
    data: dict[str, Any] = json.loads(HOST_LINES_PATH.read_text(encoding="utf-8"))
    return {game: lines for game, lines in data.items() if isinstance(lines, dict)}


@dataclass(frozen=True)
class Line:
    group: str
    text: str


def all_lines() -> list[Line]:
    """Everything the host can say, deduplicated."""
    from app.games.fakeout.questions import load_bank  # noqa: PLC0415
    from app.games.quiz.game import load_topics  # noqa: PLC0415
    from app.games.zinger.game import load_prompts, spoken_prompt  # noqa: PLC0415

    # Games that only need host lines come first, so they become fully voiced quickly.
    games_with_questions = ("fakeout", "zinger", "quiz")
    hosts = sorted(host_lines().items(), key=lambda item: item[0] in games_with_questions)
    lines = [
        Line(f"host:{game}", text)
        for game, keys in hosts
        for variants in keys.values()
        for text in variants
    ]
    fakeout = load_bank()
    lines += [Line("fakeout", q.spoken) for q in (*fakeout.normal, *fakeout.final)]
    zinger = load_prompts()
    # Personal prompts contain a player's name, so they're never read aloud.
    lines += [
        Line("zinger", spoken_prompt(p))
        for p in (*zinger.normal, *zinger.final, *zinger.spicy_normal, *zinger.spicy_final)
        if "{player}" not in p
    ]
    lines += [Line("quiz", q.text) for t in load_topics() for q in t.questions]
    seen: set[str] = set()
    unique = []
    for line in lines:
        text = spoken(line.text)
        if text not in seen:
            seen.add(text)
            unique.append(Line(line.group, text))
    return unique


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Narration recordings")
    parser.add_argument("command", choices=["status", "todo"])
    args = parser.parse_args(argv)
    load_env(ROOT / ".env")
    lines = all_lines()
    if args.command == "todo":
        todo = [
            {"group": ln.group, "text": ln.text, "path": str(path_for(ln.text))}
            for ln in lines
            if recording(ln.text) is None
        ]
        print(json.dumps({"voice": voice(), "lines": todo}, ensure_ascii=False))
        return 0
    counts: dict[str, list[int]] = {}
    for ln in lines:
        c = counts.setdefault(ln.group, [0, 0])
        c[1] += 1
        c[0] += recording(ln.text) is not None
    print(f"voice: {voice()}  ({NARRATION_DIR / voice()})")
    for group, (done, total) in counts.items():
        print(f"  {group:14} {done:5}/{total}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
