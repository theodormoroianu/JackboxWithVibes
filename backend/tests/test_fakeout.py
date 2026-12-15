from __future__ import annotations

import pytest

from app.games.base import GameError
from app.games.fakeout.game import Phase
from app.games.fakeout.questions import QuestionBank
from app.scheduler import FakeScheduler
from tests.conftest import Harness


def option_by_text(h: Harness, text: str) -> str:
    return next(o.id for o in h.game.options if o.text == text)


def truth_id(h: Harness) -> str:
    return next(o.id for o in h.game.options if o.is_truth)


def test_starts_with_intro_then_category(harness: Harness) -> None:
    assert harness.game.phase is Phase.INTRO
    harness.scheduler.run_next()
    assert harness.game.phase is Phase.CATEGORY
    view = harness.game.display_view()
    assert len(view["categories"]) == 5
    assert view["chooserId"] == "a"


def test_only_chooser_may_pick(harness: Harness) -> None:
    harness.scheduler.run_next()
    with pytest.raises(GameError, match="not your turn"):
        harness.act("b", type="pickCategory", index=0)
    harness.act("a", type="pickCategory", index=1)
    assert harness.game.phase is Phase.LIE
    assert harness.game.player_view("b")["question"] is not None


def test_category_timeout_picks_random(harness: Harness) -> None:
    harness.scheduler.run_next()
    harness.scheduler.run_next()
    assert harness.game.phase is Phase.LIE


def test_truth_is_rejected_as_lie(harness: Harness) -> None:
    harness.to_lie_phase()
    q = harness.game.question
    assert q is not None
    with pytest.raises(GameError, match="truth"):
        harness.act("a", type="lie", text=q.answer.upper())
    with pytest.raises(GameError, match="truth"):
        harness.act("a", type="lie", text=q.alternate_spellings[0])
    with pytest.raises(GameError, match="Type something"):
        harness.act("a", type="lie", text="  !! ")


def test_full_question_scoring(harness: Harness) -> None:
    harness.to_lie_phase()
    harness.act("a", type="lie", text="bananas")
    harness.act("b", type="lie", text="Bananas!")  # merges with a's lie
    harness.act("c", type="lie", text="moon dust")
    h = harness
    assert h.game.phase is Phase.CHOOSE
    # merged duplicate + moon dust + 1 house lie (3 players, 2 distinct lies) + truth
    assert len(h.game.options) == 4
    bananas = option_by_text(h, "bananas")
    with pytest.raises(GameError, match="own lie"):
        h.act("a", type="choose", optionId=bananas)
    # players never see their own lie
    assert all(o["id"] != bananas for o in h.game.player_view("b")["options"])
    h.act("c", type="like", optionId=bananas)
    h.act("a", type="choose", optionId=option_by_text(h, "moon dust"))
    h.act("b", type="choose", optionId=truth_id(h))
    h.act("c", type="choose", optionId=bananas)
    assert h.game.phase is Phase.REVEAL
    assert h.game.scores == {"a": 500, "b": 1500, "c": 500}
    assert h.game.like_totals == {"a": 1, "b": 1, "c": 0}
    reveal = h.game.display_view()["reveal"]
    assert reveal[-1]["isTruth"] is True
    assert reveal[-1]["pickers"] == ["b"]
    # unpicked house lie is not revealed
    assert len(reveal) == 3


def test_missing_lies_filled_by_house_on_timeout(harness: Harness) -> None:
    harness.to_lie_phase()
    harness.act("a", type="lie", text="bananas")
    harness.scheduler.run_next()
    assert harness.game.phase is Phase.CHOOSE
    house = [o for o in harness.game.options if o.house]
    assert len(house) == 2
    # picking a house lie scores nobody
    harness.act("b", type="choose", optionId=house[0].id)
    harness.scheduler.run_next()
    assert harness.game.scores["b"] == 0


def test_lie_for_me_offers_suggestions(harness: Harness) -> None:
    harness.to_lie_phase()
    harness.act("a", type="lieForMe")
    suggestions = harness.game.player_view("a")["suggestions"]
    assert len(suggestions) == 3
    harness.act("a", type="lie", text=suggestions[0])
    assert harness.game.player_view("a")["lie"] == suggestions[0]


def play_question(h: Harness) -> None:
    h.to_lie_phase()
    for p in ("a", "b", "c"):
        h.act(p, type="lie", text=f"lie from {p}")
    for p in ("a", "b", "c"):
        h.act(p, type="choose", optionId=truth_id(h))
    h.scheduler.run_next()  # reveal -> scores
    assert h.game.phase is Phase.SCORES
    h.scheduler.run_next()  # scores -> next


def test_whole_game_multipliers_and_gameover(harness: Harness) -> None:
    for _ in range(2):  # round one
        play_question(harness)
    assert harness.game.scores["a"] == 2000
    for _ in range(2):  # round two, double points
        play_question(harness)
    assert harness.game.scores["a"] == 6000
    assert harness.game.round.final
    play_question(harness)  # final, triple
    assert harness.game.phase is Phase.GAMEOVER
    assert harness.game.finished
    view = harness.game.display_view()
    assert view["winners"] == ["a", "b", "c"]
    assert harness.game.scores["a"] == 9000
    assert harness.scheduler.pending == 0


def test_questions_not_repeated(harness: Harness) -> None:
    seen: set[str] = set()
    for _ in range(4):
        harness.to_lie_phase()
        q = harness.game.question
        assert q is not None
        assert q.text not in seen
        seen.add(q.text)
        harness.game.handle_display_action({"type": "skip"})  # -> choose
        harness.game.handle_display_action({"type": "skip"})  # -> reveal
        harness.game.handle_display_action({"type": "skip"})  # -> scores
        harness.game.handle_display_action({"type": "skip"})  # -> next


def test_chooser_rotates(harness: Harness) -> None:
    choosers = []
    for _ in range(3):
        harness.scheduler.run_next()
        choosers.append(harness.game.chooser_id)
        for _ in range(4):
            harness.game.handle_display_action({"type": "skip"})
        if harness.game.phase is Phase.INTRO:
            continue
        # back in category for the next question already
        harness.scheduler.advance(0)
    assert len(set(choosers)) == 3


def test_offered_questions_are_prefetched_for_the_narrator(
    scheduler: FakeScheduler, bank: QuestionBank
) -> None:
    h = Harness(scheduler, bank, ["a", "b"])
    spoken: list[str] = []
    h.game.ctx.prefetch_speech = spoken.extend
    h.game.start()
    h.scheduler.run_next()
    assert len(spoken) == 5
    assert all("blank" in s and "<BLANK>" not in s for s in spoken)
    h.act("a", type="pickCategory", index=0)
    assert h.game.display_view()["questionSpoken"] in spoken


def test_two_player_game_gets_extra_house_lie(scheduler: FakeScheduler, bank: QuestionBank) -> None:
    h = Harness(scheduler, bank, ["a", "b"])
    h.game.start()
    h.to_lie_phase()
    h.act("a", type="lie", text="bananas")
    h.act("b", type="lie", text="moon dust")
    assert len(h.game.options) == 4  # 2 lies + 1 house lie + truth
    assert len(h.game.player_view("a")["options"]) == 3
