import os
from pathlib import Path

import pytest

from app.env import load_env, parse_env


def test_parse_env() -> None:
    text = "# comment\nA=1\nexport B = \"two words\"\nC='x=y'\nbroken line\n\n"
    assert parse_env(text) == {"A": "1", "B": "two words", "C": "x=y"}


def test_real_environment_wins(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    env = tmp_path / ".env"
    env.write_text("PB_TEST_A=file\nPB_TEST_B=file\n")
    monkeypatch.setenv("PB_TEST_A", "shell")
    monkeypatch.delenv("PB_TEST_B", raising=False)
    load_env(env)
    assert os.environ["PB_TEST_A"] == "shell"
    assert os.environ["PB_TEST_B"] == "file"
    monkeypatch.delenv("PB_TEST_B")
