from __future__ import annotations

import random
from typing import Any

import pytest

from app.games.base import GameContext
from app.games.fakeout.game import FakeoutGame, Timings
from app.games.fakeout.questions import Question, QuestionBank
from app.scheduler import FakeScheduler


def make_question(i: int, final: bool = False) -> Question:
    return Question(
        category=f"{'final' if final else 'cat'}-{i}",
        text=f"Question {i} is about <BLANK>.",
        answer=f"truth{i}",
        alternate_spellings=(f"real thing {i}",),
        suggestions=tuple(f"house lie {i}-{j}" for j in range(6)),
    )


@pytest.fixture
def bank() -> QuestionBank:
    return QuestionBank(
        normal=tuple(make_question(i) for i in range(20)),
        final=tuple(make_question(100 + i, final=True) for i in range(6)),
    )


@pytest.fixture
def scheduler() -> FakeScheduler:
    return FakeScheduler()


class Harness:
    def __init__(self, scheduler: FakeScheduler, bank: QuestionBank, players: list[str]) -> None:
        self.scheduler = scheduler
        self.notifications = 0
        ctx = GameContext(
            scheduler=scheduler,
            player_ids=players,
            names={p: p.upper() for p in players},
            notify=self._notify,
            rng=random.Random(42),
        )
        self.game = FakeoutGame(ctx, bank=bank, timings=Timings(), questions_per_round=2)

    def _notify(self) -> None:
        self.notifications += 1

    def act(self, player: str, **action: Any) -> None:
        self.game.handle_player_action(player, action)

    def to_lie_phase(self) -> None:
        if self.game.phase.value == "intro":
            self.scheduler.run_next()  # intro -> category
        chooser = self.game.chooser_id
        assert chooser is not None
        self.act(chooser, type="pickCategory", index=0)


@pytest.fixture
def harness(scheduler: FakeScheduler, bank: QuestionBank) -> Harness:
    h = Harness(scheduler, bank, ["a", "b", "c"])
    h.game.start()
    return h
