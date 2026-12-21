from __future__ import annotations

import random
from typing import Any

import pytest

from app.games.base import GameContext, GameError
from app.games.quiz.game import (
    QUESTIONS_PATH,
    RIGHT,
    WRONG,
    Phase,
    Question,
    QuizGame,
    Timings,
    Topic,
    load_topics,
)
from app.scheduler import FakeScheduler


def topic(tid: str, levels: range = range(1, 11), per_level: int = 2) -> Topic:
    return Topic(
        id=tid,
        label=tid.title(),
        questions=tuple(
            Question(tid, f"{tid} q{lvl}.{i}?", (f"right {lvl}.{i}", "w1", "w2", "w3"), lvl)
            for lvl in levels
            for i in range(per_level)
        ),
    )


TOPICS = (topic("alpha"), topic("beta"), topic("gamma"))


class Q:
    def __init__(self, players: list[str], **options: Any) -> None:
        self.scheduler = FakeScheduler()
        ctx = GameContext(
            scheduler=self.scheduler,
            player_ids=players,
            names={p: p.upper() for p in players},
            notify=lambda: None,
            rng=random.Random(3),
            options=options,
        )
        self.game = QuizGame(ctx, topics=TOPICS, timings=Timings())
        self.game.start()

    def answer(self, player: str, right: bool) -> None:
        a = self.game.asked
        assert a is not None
        option = a.right if right else (a.right + 1) % len(a.options)
        self.game.handle_player_action(player, {"type": "answer", "optionId": str(option)})


def test_question_file_loads() -> None:
    topics = load_topics(QUESTIONS_PATH)
    assert len(topics) >= 9
    for t in topics:
        # Every difficulty has questions in every topic, so any setting works.
        assert {q.level for q in t.questions} == set(range(1, 11)), t.id
        for q in t.questions:
            assert "<" not in q.text, q.text
            assert len(set(q.answers)) == len(q.answers), q.text
            assert 1 <= q.level <= 10


def test_picks_chosen_topics_near_the_difficulty_in_turns() -> None:
    q = Q(["a", "b"], topics=["alpha", "gamma"], difficulty="7", length="10")
    picked = q.game.questions
    assert len(picked) == 10
    assert {x.topic for x in picked} == {"alpha", "gamma"}
    assert sum(x.topic == "alpha" for x in picked) == 5
    # 2 per level per topic: levels 7, then 6/8 (2 each), then 5/9...
    assert all(abs(x.level - 7) <= 2 for x in picked)
    # A second game in the same room avoids the questions already asked.
    again = QuizGame(q.game.ctx, topics=TOPICS, timings=Timings())
    again.start()
    assert not {x.text for x in again.questions} & {x.text for x in picked}


def test_slowest_player_is_skipped_and_wrong_answers_cost() -> None:
    q = Q(["a", "b", "c"])
    q.scheduler.run_next()  # intro -> question
    assert q.game.phase is Phase.QUESTION
    q.answer("a", right=True)
    with pytest.raises(GameError, match="already answered"):
        q.answer("a", right=False)
    assert q.game.phase is Phase.QUESTION
    q.answer("b", right=False)
    assert q.game.phase is Phase.REVEAL  # c never got to answer
    assert q.game.scores == {"a": RIGHT, "b": WRONG, "c": 0}
    view = q.game.display_view()
    assert view["reveal"]["tooSlow"] == ["c"]
    assert q.game.player_view("c")["tooSlow"] is True
    assert q.game.player_view("a")["right"] is True
    assert q.game.player_view("b")["right"] is False
    # Guessing at random among 4 answers must lose points on average.
    assert RIGHT * 1 + WRONG * 3 < 0


def test_skipping_scores_nothing_and_is_not_an_answer() -> None:
    q = Q(["a", "b", "c"])
    q.scheduler.run_next()
    q.game.handle_player_action("a", {"type": "skip"})
    assert q.game.player_view("a")["skipped"] is True
    assert q.game.display_view()["answered"] == ["a"]
    with pytest.raises(GameError, match="already answered"):
        q.answer("a", right=True)
    q.answer("b", right=False)
    assert q.game.phase is Phase.QUESTION  # a skip isn't an answer: c still gets to play
    q.answer("c", right=True)
    assert q.game.phase is Phase.REVEAL
    assert q.game.scores == {"a": 0, "b": WRONG, "c": RIGHT}
    reveal = q.game.display_view()["reveal"]
    assert reveal["skipped"] == ["a"]
    assert reveal["tooSlow"] == []
    assert q.game.player_view("a")["skipped"] is True
    assert q.game.player_view("a")["tooSlow"] is False


def test_everyone_skipping_closes_the_question() -> None:
    q = Q(["a", "b", "c"])
    q.scheduler.run_next()
    q.game.handle_player_action("a", {"type": "skip"})
    q.game.handle_player_action("b", {"type": "skip"})
    assert q.game.phase is Phase.QUESTION  # c can still answer
    q.game.handle_player_action("c", {"type": "skip"})
    assert q.game.phase is Phase.REVEAL
    assert q.game.scores == {"a": 0, "b": 0, "c": 0}


def test_two_players_first_answer_closes_and_timeout_reveals() -> None:
    q = Q(["a", "b"])
    q.scheduler.run_next()
    q.answer("b", right=True)
    assert q.game.phase is Phase.REVEAL
    q.scheduler.run_next()  # reveal -> next question
    assert q.game.phase is Phase.QUESTION
    q.scheduler.run_next()  # nobody answers in time
    assert q.game.phase is Phase.REVEAL
    assert q.game.asked is not None
    assert q.game.asked.too_slow == ["a", "b"]
    assert q.game.scores == {"a": 0, "b": RIGHT}


def test_bad_answers() -> None:
    q = Q(["a", "b", "c"])
    with pytest.raises(GameError, match="Not right now"):
        q.game.handle_player_action("a", {"type": "answer", "optionId": "0"})
    q.scheduler.run_next()
    for bad in ("9", "-1", "x", None):
        with pytest.raises(GameError, match="Pick one"):
            q.game.handle_player_action("a", {"type": "answer", "optionId": bad})
    with pytest.raises(GameError, match="not in this game"):
        q.game.handle_player_action("zed", {"type": "answer", "optionId": "0"})


def test_full_game_with_scoreboards() -> None:
    q = Q(["a", "b", "c"], length="10")
    phases = []
    while q.game.phase is not Phase.GAMEOVER:
        phases.append(q.game.phase)
        if q.game.phase is Phase.QUESTION:
            q.answer("a", right=True)
            q.answer("b", right=True)
        else:
            q.scheduler.run_next()
    assert phases.count(Phase.QUESTION) == 10
    assert phases.count(Phase.SCORES) == 1  # after question 5, not after the last
    assert q.game.display_view()["winners"] == ["a", "b"]
    assert q.scheduler.pending == 0


def test_display_hides_the_answer_until_the_reveal() -> None:
    q = Q(["a", "b", "c"])
    q.scheduler.run_next()
    view = q.game.display_view()
    assert view["reveal"] is None
    assert len(view["options"]) == 4
    assert q.game.player_view("a")["right"] is None
