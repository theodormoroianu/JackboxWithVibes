from pathlib import Path

import pytest

from app import narration


def test_paths_are_per_voice_and_whitespace_insensitive() -> None:
    a = narration.path_for("Hello   there", "v1")
    assert a == narration.path_for(" Hello there ", "v1")
    assert a.parent.name == "v1"
    assert narration.path_for("Hello there", "v2") != a
    assert narration.path_for("Hello you", "v1") != a


def test_recording_lookup(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(narration, "NARRATION_DIR", tmp_path)
    monkeypatch.setenv("NARRATION_VOICE", "test")
    assert narration.recording("hi") is None
    path = narration.path_for("hi")
    path.parent.mkdir(parents=True)
    path.write_bytes(b"RIFF")
    assert narration.recording("hi") == path


def test_all_lines_cover_host_and_both_games_without_player_text() -> None:
    lines = narration.all_lines()
    groups = {ln.group for ln in lines}
    assert {"host:fakeout", "host:zinger", "fakeout", "zinger"} <= groups
    texts = [ln.text for ln in lines]
    assert len(texts) == len(set(texts))
    assert not any("<BLANK>" in t or "{player}" in t or "___" in t for t in texts)


def test_host_lines_are_nonempty_lists() -> None:
    for game, keys in narration.host_lines().items():
        assert keys, game
        for key, variants in keys.items():
            assert variants, key
            assert all(isinstance(v, str) and v.strip() for v in variants), key


def test_host_only_games_are_recorded_first() -> None:
    groups = [line.group for line in narration.all_lines()]
    first_question = min(groups.index("fakeout"), groups.index("zinger"))
    for game in ("hotseat", "impostor"):
        assert groups.index(f"host:{game}") < groups.index("host:fakeout") < first_question


def test_x_rated_zinger_prompts_are_recorded_too() -> None:
    from app.games.zinger.game import load_prompts, spoken_prompt  # noqa: PLC0415

    texts = {line.text for line in narration.all_lines()}
    assert all(
        spoken_prompt(p) in texts for p in load_prompts().spicy_normal if "{player}" not in p
    )
