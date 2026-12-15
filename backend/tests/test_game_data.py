"""Every game keeps its content in one readable JSON file: data/games/<game id>.json."""

import json
from pathlib import Path

import pytest

from app.games.fakeout.questions import DEFAULT_PATH, load_bank
from app.games.registry import GAMES
from app.games.zinger.game import PROMPTS_PATH, load_prompts

GAMES_DIR = Path(__file__).resolve().parents[1] / "data" / "games"


@pytest.mark.parametrize("game_id", sorted(GAMES))
def test_each_game_has_one_json_file(game_id: str) -> None:
    path = GAMES_DIR / f"{game_id}.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    assert isinstance(data.get("description"), str)


def test_loaders_use_the_per_game_files() -> None:
    assert DEFAULT_PATH == GAMES_DIR / "fakeout.json"
    assert PROMPTS_PATH == GAMES_DIR / "zinger.json"


def test_fakeout_questions_are_complete() -> None:
    bank = load_bank()
    for q in (*bank.normal, *bank.final):
        assert q.category.strip()
        assert q.text.strip()
        assert q.answer.strip()
        assert len(q.suggestions) >= 3, q.text


def test_zinger_prompts_are_unique_and_valid() -> None:
    bank = load_prompts()
    everything = [*bank.normal, *bank.personal, *bank.final]
    assert len(everything) == len(set(everything))
    assert all(p.strip() for p in everything)
    assert all("{player}" in p for p in bank.personal)
