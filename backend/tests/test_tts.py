from __future__ import annotations

import threading
from pathlib import Path

import pytest

from app.tts import PRIORITY_LATER, Engine, Narrator, create_engine


class FakeEngine(Engine):
    name = "fake"

    def __init__(self) -> None:
        self.spoken: list[str] = []
        self.gate = threading.Event()
        self.gate.set()

    @property
    def cache_tag(self) -> str:
        return "fake|1"

    def synthesize(self, text: str, out: Path) -> None:
        self.gate.wait(5)
        if text == "explode":
            raise RuntimeError("boom")
        self.spoken.append(text)
        out.write_bytes(text.encode())


def test_synthesises_once_and_caches(tmp_path: Path) -> None:
    engine = FakeEngine()
    n = Narrator(engine, tmp_path)
    job = n.request("  Hello   there ")
    assert job is not None
    path = job.result(5)
    assert path.read_text() == "Hello there"
    again = n.request("Hello there")
    assert again is not None
    assert again.result(5) == path
    assert engine.spoken == ["Hello there"]


def test_urgent_lines_jump_the_queue(tmp_path: Path) -> None:
    engine = FakeEngine()
    engine.gate.clear()
    n = Narrator(engine, tmp_path)
    first = n.request("blocker", PRIORITY_LATER)
    n.prefetch(["later one", "later two"], PRIORITY_LATER)
    urgent = n.request("right now")
    engine.gate.set()
    assert first is not None
    assert urgent is not None
    urgent.result(5)
    n.request("later two")  # bump an already-queued line
    later = n.request("later one", PRIORITY_LATER)
    assert later is not None
    later.result(5)
    assert engine.spoken[:2] == ["blocker", "right now"]


def test_failure_is_reported(tmp_path: Path) -> None:
    n = Narrator(FakeEngine(), tmp_path)
    job = n.request("explode")
    assert job is not None
    with pytest.raises(RuntimeError):
        job.result(5)


def test_no_engine_means_browser_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PARTYBOX_TTS", "browser")
    assert create_engine() is None
    n = Narrator(None)
    assert not n.available
    assert n.request("hi") is None
