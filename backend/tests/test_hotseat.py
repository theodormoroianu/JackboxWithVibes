from __future__ import annotations

import random
from typing import Any

import pytest

from app.games.base import GameContext, GameError
from app.games.hotseat.game import (
    CORRECT_GUESS,
    FOOLED,
    KNOWN_BY,
    MIND_READER,
    QUESTIONS_PATH,
    HotSeatGame,
    Phase,
    QuestionBank,
    Timings,
    load_questions,
)
from app.scheduler import FakeScheduler

BANK = QuestionBank(
    normal=tuple(f"Normal {i} about {{name}}?" for i in range(10)),
    spicy=tuple(f"Spicy {i} about {{name}}?" for i in range(5)),
)


class H:
    def __init__(self, players: list[str], spicy: bool = False) -> None:
        self.scheduler = FakeScheduler()
        ctx = GameContext(
            scheduler=self.scheduler,
            player_ids=players,
            names={p: p.upper() for p in players},
            notify=lambda: None,
            rng=random.Random(3),
            options={"spicy": spicy},
        )
        self.game = HotSeatGame(ctx, bank=BANK, timings=Timings())
        self.game.start()

    def act(self, player: str, **action: Any) -> None:
        self.game.handle_player_action(player, action)

    @property
    def subject(self) -> str:
        return self.game.turn.subject

    def to_answer(self) -> None:
        assert self.game.phase is Phase.INTRO
        self.scheduler.run_next()
        assert self.game.phase is Phase.PICK
        self.act(self.game.turn.picker, type="pick", index=0)
        assert self.game.phase is Phase.ANSWER

    def option_by_author(self, author: str) -> str:
        return next(o.id for o in self.game.turn.options if author in o.authors)


@pytest.fixture
def h() -> H:
    return H(["a", "b", "c", "d"])


def test_question_file_loads() -> None:
    bank = load_questions(QUESTIONS_PATH)
    assert len(bank.normal) >= 50
    assert bank.spicy
    assert all("{name}" in q for q in (*bank.normal, *bank.spicy))


def test_everyone_is_in_the_hot_seat_once(h: H) -> None:
    assert sorted(h.game.subjects) == ["a", "b", "c", "d"]
    assert h.game.turn.picker != h.subject


def test_picker_chooses_and_questions_name_the_subject(h: H) -> None:
    h.scheduler.run_next()
    picker = h.game.turn.picker
    other = next(p for p in "abcd" if p != picker)
    assert h.game.player_view(other)["choices"] == []
    choices = h.game.player_view(picker)["choices"]
    assert len(choices) == 3
    assert all(h.subject.upper() in c for c in choices)
    with pytest.raises(GameError):
        h.act(other, type="pick", index=0)
    with pytest.raises(GameError):
        h.act(picker, type="pick", index=7)
    h.act(picker, type="pick", index=1)
    assert h.game.display_view()["question"] == choices[1]


def test_pick_times_out_to_a_random_question(h: H) -> None:
    h.scheduler.run_next()
    h.scheduler.run_next()
    assert h.game.phase is Phase.ANSWER
    assert h.game.turn.question is not None


def test_spicy_option_adds_spicy_questions() -> None:
    game = H(["a", "b", "c"]).game
    assert game.pool(spicy_turn=False) == BANK.normal
    assert not any(game.spicy_turns.next() for _ in range(4))
    assert H(["a", "b", "c"], spicy=True).game.pool(spicy_turn=True) == BANK.spicy


def test_guessing_and_scoring(h: H) -> None:
    h.to_answer()
    s = h.subject
    others = [p for p in "abcd" if p != s]
    h.act(s, type="answer", text="Every Tuesday")
    h.act(others[0], type="answer", text="every tuesday!")  # mind reader
    h.act(others[1], type="answer", text="Never")
    h.act(others[2], type="answer", text="Once a year")
    assert h.game.phase is Phase.GUESS
    assert h.game.turn.mind_readers == [others[0]]
    view = h.game.player_view(others[1])
    assert view["canGuess"]
    assert len(view["options"]) == 2  # own answer hidden
    assert not h.game.player_view(s)["canGuess"]
    assert not h.game.player_view(others[0])["canGuess"]
    with pytest.raises(GameError):
        h.act(others[1], type="guess", optionId=h.option_by_author(others[1]))
    truth = h.option_by_author(s)
    h.act(others[1], type="guess", optionId=truth)
    h.act(others[2], type="guess", optionId=h.option_by_author(others[1]))
    assert h.game.phase is Phase.REVEAL
    pts = h.game.turn.points
    assert pts[others[0]] == MIND_READER
    assert pts[others[1]] == CORRECT_GUESS + FOOLED
    assert pts[s] == KNOWN_BY
    assert others[2] not in pts
    reveal = h.game.display_view()["reveal"]
    real = next(o for o in reveal if o["real"])
    assert real["guessers"] == [others[1]]


def test_duplicate_decoys_merge(h: H) -> None:
    h.to_answer()
    s = h.subject
    others = [p for p in "abcd" if p != s]
    h.act(s, type="answer", text="Pizza")
    h.act(others[0], type="answer", text="Sushi")
    h.act(others[1], type="answer", text="sushi")
    h.act(others[2], type="answer", text="Tacos")
    assert len(h.game.turn.options) == 3
    merged = h.option_by_author(others[0])
    assert h.option_by_author(others[1]) == merged
    # A co-author of the merged answer still has another option to pick.
    assert h.game.player_view(others[0])["canGuess"]


def test_subject_who_doesnt_answer_skips_guessing(h: H) -> None:
    h.to_answer()
    for p in "abcd":
        if p != h.subject:
            h.act(p, type="answer", text=f"{p} guess")
    h.scheduler.run_next()  # answer timeout
    assert h.game.phase is Phase.REVEAL
    assert h.game.display_view()["subjectMissing"]


def test_full_game_ends_with_winner() -> None:
    h = H(["a", "b", "c"])
    for _ in range(3):
        h.to_answer()
        for p in "abc":
            h.act(p, type="answer", text=f"answer from {p}")
        for p in "abc":
            if h.game.phase is Phase.GUESS and h.game.player_view(p)["canGuess"]:
                h.act(p, type="guess", optionId=h.option_by_author(h.subject))
        assert h.game.phase is Phase.REVEAL
        h.scheduler.run_next()
        assert h.game.phase is Phase.SCORES
        h.scheduler.run_next()
    assert h.game.finished
    assert sorted(h.game.display_view()["winners"]) == ["a", "b", "c"]


def test_display_skip_walks_through_every_phase(h: H) -> None:
    seen = []
    while not h.game.finished:
        seen.append(h.game.phase)
        h.game.handle_display_action({"type": "skip"})
    assert Phase.PICK in seen
    assert Phase.SCORES in seen


def test_reveal_goes_card_by_card_least_fooling_first_real_last(h: H) -> None:
    h.to_answer()
    s = h.subject
    o = [p for p in "abcd" if p != s]
    h.act(s, type="answer", text="Pizza")
    for i, p in enumerate(o):
        h.act(p, type="answer", text=["Sushi", "Tacos", "Curry"][i])
    h.act(o[0], type="guess", optionId=h.option_by_author(o[1]))
    h.act(o[2], type="guess", optionId=h.option_by_author(o[1]))
    h.act(o[1], type="guess", optionId=h.option_by_author(o[2]))
    assert h.game.phase is Phase.REVEAL
    view = h.game.display_view()
    # o[0]'s decoy fooled nobody, so it's skipped; o[2]'s fooled 1, o[1]'s fooled 2.
    assert [c["authors"] for c in view["reveal"]] == [[o[2]], [o[1]], [s]]
    assert view["reveal"][-1]["real"]
    timings = h.game.timings
    assert view["revealStepMs"] == timings.reveal_step * 1000
    assert (
        view["deadline"] - view["phaseStartedAt"]
        == (3 * timings.reveal_step + timings.reveal_tail) * 1000
    )
