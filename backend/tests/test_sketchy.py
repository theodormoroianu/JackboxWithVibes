from __future__ import annotations

import random
from typing import Any

import pytest

from app.games.base import GameContext, GameError
from app.games.sketchy.game import (
    ARTIST_PER_GUESS,
    CORRECT_GUESS,
    FOOLED,
    MAX_STROKES,
    NAILED,
    PROMPTS_PATH,
    TWO_ROUNDS,
    Phase,
    Prompt,
    SketchyGame,
    Timings,
    load_prompts,
)
from app.scheduler import FakeScheduler

WORDS = [
    "apple",
    "bridge",
    "castle",
    "donkey",
    "engine",
    "forest",
    "guitar",
    "hammer",
    "island",
    "jacket",
    "kettle",
    "lemon",
]
PROMPTS = tuple(
    Prompt(f"A {w} {v}") for w in WORDS[:5] for v in ("dancing", "sleeping", "flying", "crying")
) + tuple(Prompt(f"A naked {w}", x_rated=True) for w in WORDS[2:])
LINE = [{"ink": 0, "size": 0, "points": [0, 0, 500, 500]}]


class S:
    def __init__(self, players: list[str], **options: bool) -> None:
        self.scheduler = FakeScheduler()
        ctx = GameContext(
            scheduler=self.scheduler,
            player_ids=players,
            names={p: p.upper() for p in players},
            notify=lambda: None,
            rng=random.Random(5),
            options=options,
        )
        self.game = SketchyGame(ctx, prompts=PROMPTS, timings=Timings())
        self.game.start()

    def act(self, player: str, **action: Any) -> None:
        self.game.handle_player_action(player, action)

    def draw_all(self) -> None:
        assert self.game.phase is Phase.INTRO
        self.scheduler.run_next()
        assert self.game.phase is Phase.DRAW
        for p in self.game.players:
            self.act(p, type="sketch", strokes=LINE, done=True)
        assert self.game.phase is Phase.WRITE

    @property
    def artist(self) -> str:
        assert self.game.showing is not None
        return self.game.showing.drawing.artist

    @property
    def truth(self) -> str:
        assert self.game.showing is not None
        return self.game.showing.drawing.prompt.text

    def others(self) -> list[str]:
        return [p for p in self.game.players if p != self.artist]

    def option_by_author(self, author: str) -> str:
        assert self.game.showing is not None
        return next(o.id for o in self.game.showing.options if author in o.authors)

    def real_option(self) -> str:
        assert self.game.showing is not None
        return next(o.id for o in self.game.showing.options if o.real)


@pytest.fixture
def s() -> S:
    return S(["a", "b", "c", "d"])


def test_prompt_file_loads() -> None:
    prompts = load_prompts(PROMPTS_PATH)
    assert sum(not p.x_rated for p in prompts) >= 100
    assert sum(p.x_rated for p in prompts) >= 30
    assert all(len(p.text) <= 45 for p in prompts)


def test_everyone_gets_a_different_secret_prompt(s: S) -> None:
    prompts = [d.prompt.text for d in s.game.drawings.values()]
    assert len(set(prompts)) == 4
    s.scheduler.run_next()
    view = s.game.player_view("a")
    assert view["prompt"] == s.game.drawings["a"].prompt.text
    assert s.game.display_view()["strokes"] == []


def test_drafts_survive_the_timer_and_empty_drawings_are_skipped(s: S) -> None:
    s.scheduler.run_next()
    s.act("a", type="sketch", strokes=LINE)
    s.act("b", type="sketch", strokes=LINE)
    assert s.game.player_view("a")["draft"] == LINE
    s.scheduler.run_next()  # time's up
    assert s.game.phase is Phase.WRITE
    assert sorted(d.artist for d in s.game.queue) == ["a", "b"]


def test_bad_drawings_are_rejected(s: S) -> None:
    s.scheduler.run_next()
    with pytest.raises(GameError):
        s.act("a", type="sketch", strokes=[{"ink": 9, "size": 0, "points": [0, 0]}])
    with pytest.raises(GameError):
        s.act("a", type="sketch", strokes=[{"ink": 0, "size": 0, "points": [1]}])
    with pytest.raises(GameError):
        s.act("a", type="sketch", strokes=LINE * (MAX_STROKES + 1))
    with pytest.raises(GameError):
        s.act("a", type="sketch", strokes=[], done=True)
    s.act("a", type="sketch", strokes=[{"ink": 1, "size": 1, "points": [-5, 2000]}])
    assert s.game.drawings["a"].strokes[0].points == [0, 1000]


def test_full_drawing_round_and_scoring(s: S) -> None:
    s.draw_all()
    artist = s.artist
    w1, w2, w3 = s.others()
    with pytest.raises(GameError):
        s.act(artist, type="title", text="mine")
    s.act(w1, type="title", text="Spooky banana")
    s.act(w2, type="title", text="Angry lamp")
    s.act(w3, type="title", text="Moody kettle")
    assert s.game.phase is Phase.GUESS
    # w1 and w2 find the truth, w3 falls for w1's title
    s.act(w1, type="guess", optionId=s.real_option())
    s.act(w2, type="guess", optionId=s.real_option())
    with pytest.raises(GameError):
        s.act(w3, type="guess", optionId=s.option_by_author(w3))
    s.act(w3, type="guess", optionId=s.option_by_author(w1))
    assert s.game.phase is Phase.REVEAL
    view = s.game.display_view()
    assert view["artistId"] == artist
    assert view["points"] == {
        w1: CORRECT_GUESS + FOOLED,
        w2: CORRECT_GUESS,
        artist: 2 * ARTIST_PER_GUESS,
    }
    reveal = view["reveal"]
    assert [c["real"] for c in reveal] == [False, True]
    assert reveal[0]["authors"] == [w1]
    assert reveal[0]["guessers"] == [w3]


def test_writing_the_real_title_scores_without_guessing(s: S) -> None:
    s.draw_all()
    artist = s.artist
    w1, w2, w3 = s.others()
    s.act(w1, type="title", text=s.truth.upper())
    assert s.game.player_view(w1)["nailed"]
    s.act(w2, type="title", text="Fake one")
    s.act(w3, type="title", text="Fake two")
    assert w1 not in s.game.guessers()
    s.act(w2, type="guess", optionId=s.option_by_author(w3))
    s.act(w3, type="guess", optionId=s.option_by_author(w2))
    points = s.game.display_view()["points"]
    assert points[w1] == NAILED
    assert points[artist] == ARTIST_PER_GUESS


def test_decoys_pad_out_the_options(s: S) -> None:
    s.draw_all()
    w1, w2, w3 = s.others()
    s.act(w1, type="title", text=s.truth)
    s.act(w2, type="title", text=s.truth)
    s.act(w3, type="title", text="Only fake")
    assert s.game.phase is Phase.GUESS
    showing = s.game.showing
    assert showing is not None
    assert len(showing.options) == 3
    decoy = next(o for o in showing.options if o.decoy)
    dealt = {d.prompt.text for d in s.game.drawings.values()}
    assert decoy.text not in dealt
    s.act(w3, type="guess", optionId=decoy.id)
    reveal = s.game.display_view()["reveal"]
    assert reveal[0]["decoy"]


def test_every_drawing_is_shown_then_scores_and_game_over(s: S) -> None:
    s.draw_all()
    seen = []
    while s.game.phase is not Phase.SCORES:
        assert s.game.phase is Phase.WRITE
        seen.append(s.artist)
        s.scheduler.run_next()  # nobody writes: decoys only
        assert s.game.phase is Phase.GUESS
        s.scheduler.run_next()
        assert s.game.phase is Phase.REVEAL
        s.scheduler.run_next()
    assert sorted(seen) == ["a", "b", "c", "d"]
    s.scheduler.run_next()
    assert s.game.finished


def test_two_rounds_double_the_points() -> None:
    s = S(["a", "b", "c"], **{TWO_ROUNDS: True})
    assert s.game.round_count == 2
    s.draw_all()
    while s.game.phase is not Phase.SCORES:
        s.game.handle_display_action({"type": "skip"})
    s.game.handle_display_action({"type": "skip"})
    assert s.game.phase is Phase.INTRO
    assert s.game.display_view()["roundNumber"] == 2
    s.draw_all()
    w1, w2 = s.others()
    s.act(w1, type="title", text="x one")
    s.act(w2, type="title", text="y two")
    s.act(w1, type="guess", optionId=s.real_option())
    s.act(w2, type="guess", optionId=s.option_by_author(w1))
    assert s.game.display_view()["points"][w1] == 2 * (CORRECT_GUESS + FOOLED)


def test_half_the_prompts_are_18_plus_when_on() -> None:
    players = [f"p{i}" for i in range(8)]
    off = S(players)
    assert not any(d.prompt.x_rated for d in off.game.drawings.values())
    on = S(players, spicy=True)
    assert sum(d.prompt.x_rated for d in on.game.drawings.values()) == 4
