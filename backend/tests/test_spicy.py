"""Every game with adult content has a 18+ toggle; x-rated content only shows up when it
is on. The quiz and Borderline have no adult content, so no toggle."""

from __future__ import annotations

import random
from dataclasses import replace
from itertools import pairwise

import pytest

from app.games.base import SPICY, GameContext, SpicyTurns
from app.games.fakeout.game import FakeoutGame
from app.games.fakeout.questions import QuestionBank
from app.games.hotseat.game import HotSeatGame
from app.games.hotseat.game import QuestionBank as HotSeatBank
from app.games.impostor.game import ImpostorGame, Place
from app.games.registry import GAMES
from app.games.zinger.game import PromptBank, ZingerGame
from app.scheduler import FakeScheduler
from tests.conftest import make_question

PLAYERS = ["a", "b", "c", "d"]


def ctx(spicy: bool, seed: int = 0) -> GameContext:
    return GameContext(
        scheduler=FakeScheduler(),
        player_ids=PLAYERS,
        names={p: p.upper() for p in PLAYERS},
        notify=lambda: None,
        rng=random.Random(seed),
        options={SPICY: spicy},
    )


NO_ADULT_CONTENT = {"quiz", "countries"}


@pytest.mark.parametrize("game_id", sorted(set(GAMES) - NO_ADULT_CONTENT))
def test_every_game_has_the_toggle_off_by_default(game_id: str) -> None:
    option = next(o for o in GAMES[game_id].info.options if o.id == SPICY)
    assert option.label == "18+"
    assert option.default is False


def fakeout_bank() -> QuestionBank:
    clean = [make_question(i) for i in range(12)]
    dirty = [replace(make_question(50 + i), category=f"dirty-{i}", x_rated=True) for i in range(4)]
    return QuestionBank(normal=tuple(clean + dirty), final=tuple(clean + dirty))


def test_spicy_turns_alternate_so_half_are_18_plus() -> None:
    for seed in range(6):
        turns = SpicyTurns(True, random.Random(seed))
        seq = [turns.next() for _ in range(6)]
        assert seq.count(True) == 3
        assert all(a != b for a, b in pairwise(seq))
    assert not any(SpicyTurns(False, random.Random(1)).next() for _ in range(6))


@pytest.mark.parametrize("seed", range(6))
def test_fakeout_alternates_18_plus_and_normal_questions(seed: int) -> None:
    game = FakeoutGame(ctx(True, seed), bank=fakeout_bank())
    kinds = [{q.x_rated for q in game._pick_categories()} for _ in range(4)]
    assert all(len(k) == 1 for k in kinds)  # never a mix within one pick
    assert sum(True in k for k in kinds) == 2
    off = FakeoutGame(ctx(False, seed), bank=fakeout_bank())
    assert not any(q.x_rated for _ in range(4) for q in off._pick_categories())


def zinger_bank() -> PromptBank:
    return PromptBank(
        normal=tuple(f"Clean {i}" for i in range(40)),
        personal=(),
        final=("Clean final",),
        spicy_normal=tuple(f"Dirty {i}" for i in range(40)),
        spicy_final=("Dirty final",),
    )


def zinger_prompts(spicy: bool) -> list[str]:
    prompts = []
    for seed in range(10):
        game = ZingerGame(ctx(spicy, seed), bank=zinger_bank())
        prompts += [m.prompt for m in game._build_matchups()]
    return prompts


def test_zinger_mixes_in_x_rated_prompts_only_when_on() -> None:
    assert not any(p.startswith("Dirty") for p in zinger_prompts(False))
    on = zinger_prompts(True)
    dirty = sum(p.startswith("Dirty") for p in on)
    assert 0.4 < dirty / len(on) < 0.6


def test_impostor_uses_x_rated_places_only_when_on() -> None:
    places = tuple(Place(f"Clean {i}", "*") for i in range(20)) + tuple(
        Place(f"Dirty {i}", "*", x_rated=True) for i in range(20)
    )
    off = ImpostorGame(ctx(False), places=places)
    on = ImpostorGame(ctx(True), places=places)
    assert not any(p.x_rated for p in off.round.places)
    assert sum(p.x_rated for p in on.round.places) == 8  # half of the 16 shown (4x4 default)


def test_hot_seat_uses_spicy_questions_only_when_on() -> None:
    bank = HotSeatBank(normal=("q1", "q2", "q3"), spicy=("s1", "s2", "s3"))
    off = HotSeatGame(ctx(False), bank=bank)
    assert all(set(off._draw(3)) == {"q1", "q2", "q3"} for _ in range(4))
    on = HotSeatGame(ctx(True), bank=bank)
    picks = [set(on._draw(3)) for _ in range(4)]
    assert picks.count({"s1", "s2", "s3"}) == 2
    assert picks.count({"q1", "q2", "q3"}) == 2
