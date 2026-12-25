from __future__ import annotations

import random
from itertools import pairwise
from typing import Any

import pytest

from app.games.base import GameContext, GameError
from app.games.impostor.game import (
    CREW_WIN,
    GOOD_VOTE,
    GRID_SIZES,
    IMPOSTOR_ESCAPES,
    IMPOSTOR_GUESSES,
    IMPOSTOR_STEALS,
    PLACES_PATH,
    ImpostorGame,
    Outcome,
    Phase,
    Place,
    Timings,
    load_places,
)
from app.scheduler import FakeScheduler

PLACES = tuple(Place(name=f"Place {i}", emoji="*") for i in range(30))


class Harness:
    def __init__(
        self,
        players: list[str],
        quick: bool = False,
        seed: int = 5,
        grid: str = "4x4",
        call_vote: bool = True,
    ) -> None:
        self.scheduler = FakeScheduler()
        ctx = GameContext(
            scheduler=self.scheduler,
            player_ids=players,
            names={p: p.upper() for p in players},
            notify=lambda: None,
            rng=random.Random(seed),
            options={"quick": quick, "grid": grid, "callVote": call_vote},
        )
        self.game = ImpostorGame(ctx, places=PLACES, timings=Timings())
        self.game.start()
        self.scheduler.run_next()  # intro -> discuss

    def act(self, player: str, **action: Any) -> None:
        self.game.handle_player_action(player, action)

    @property
    def impostor(self) -> str:
        return self.game.round.impostor

    @property
    def crew(self) -> list[str]:
        return [p for p in self.game.players if p != self.impostor]

    def vote_all(self, suspect: str) -> None:
        for p in self.game.players:
            target = suspect if p != suspect else next(x for x in self.game.players if x != p)
            self.act(p, type="vote", suspectId=target)


@pytest.fixture
def g() -> Harness:
    return Harness(["a", "b", "c", "d"])


def test_places_file_loads() -> None:
    places = load_places(PLACES_PATH)
    assert len(places) >= 60
    assert len({p.name for p in places}) == len(places)


def test_roles_are_secret(g: Harness) -> None:
    assert g.game.phase is Phase.DISCUSS
    assert len(g.game.round.places) == GRID_SIZES["4x4"]
    assert g.game.round.place in g.game.round.places
    imp = g.game.player_view(g.impostor)
    assert imp["role"] == "impostor"
    assert imp["place"] is None
    crew = g.game.player_view(g.crew[0])
    assert crew["role"] == "crew"
    assert crew["place"] == g.game.round.place.name
    shown = g.game.display_view()
    assert shown["impostor"] is None
    assert shown["place"] is None
    assert len(shown["places"]) == GRID_SIZES["4x4"]


def test_catching_the_impostor(g: Harness) -> None:
    g.act(g.crew[0], type="callVote")
    g.act(g.crew[1], type="callVote")
    assert g.game.phase is Phase.VOTE
    assert g.game.display_view()["callers"] == sorted([g.crew[0], g.crew[1]])
    with pytest.raises(GameError):
        g.act("a", type="vote", suspectId="a")
    g.vote_all(g.impostor)
    assert g.game.phase is Phase.LAST_CHANCE
    assert g.game.player_view(g.impostor)["canGuess"]
    wrong = next(p for p in g.game.round.places if p != g.game.round.place)
    g.act(g.impostor, type="guess", place=wrong.name)
    assert g.game.round.outcome is Outcome.CAUGHT
    assert g.game.round.points[g.crew[0]] == CREW_WIN + GOOD_VOTE
    assert g.impostor not in g.game.round.points
    view = g.game.display_view()
    assert view["impostor"] == g.impostor
    assert view["place"] == g.game.round.place.name


def test_impostor_steals_at_last_chance(g: Harness) -> None:
    g.game.handle_display_action({"type": "skip"})  # host starts the vote
    g.vote_all(g.impostor)
    g.act(g.impostor, type="guess", place=g.game.round.place.name)
    assert g.game.round.outcome is Outcome.STOLE
    assert g.game.round.points == {g.impostor: IMPOSTOR_STEALS}


def test_wrong_accusation_lets_the_impostor_escape(g: Harness) -> None:
    g.act(g.crew[0], type="callVote")
    g.act(g.crew[1], type="callVote")
    g.vote_all(g.crew[1])
    assert g.game.round.outcome is Outcome.ESCAPED
    assert g.game.round.points == {g.impostor: IMPOSTOR_ESCAPES}


def test_tie_lets_the_impostor_escape(g: Harness) -> None:
    g.act(g.crew[0], type="callVote")
    g.act(g.crew[1], type="callVote")
    g.scheduler.run_next()  # nobody votes
    assert g.game.round.outcome is Outcome.ESCAPED


def test_impostor_guesses_during_discussion(g: Harness) -> None:
    with pytest.raises(GameError):
        g.act(g.crew[0], type="guess", place=g.game.round.place.name)
    with pytest.raises(GameError):
        g.act(g.impostor, type="guess", place="Narnia")
    g.act(g.impostor, type="guess", place=g.game.round.place.name)
    assert g.game.round.outcome is Outcome.GUESSED
    assert g.game.round.points == {g.impostor: IMPOSTOR_GUESSES}


def test_wrong_guess_during_discussion(g: Harness) -> None:
    wrong = next(p for p in g.game.round.places if p != g.game.round.place)
    g.act(g.impostor, type="guess", place=wrong.name)
    assert g.game.round.outcome is Outcome.WRONG_GUESS
    assert all(g.game.round.points[p] == CREW_WIN for p in g.crew)


def test_everyone_is_impostor_before_anyone_repeats() -> None:
    g = Harness(["a", "b", "c"], seed=11)
    seen = []
    while not g.game.finished:
        if g.game.phase is Phase.DISCUSS:
            seen.append(g.impostor)
        g.game.handle_display_action({"type": "skip"})
    assert len(seen) == 5
    assert sorted(seen[:3]) == ["a", "b", "c"]
    assert all(x != y for x, y in pairwise(seen))


def test_quick_game_has_three_rounds() -> None:
    g = Harness(["a", "b", "c"], quick=True)
    assert g.game.round_count == 3


def test_discussion_has_no_deadline(g: Harness) -> None:
    assert g.game.phase is Phase.DISCUSS
    assert g.game.deadline is None
    assert g.game.display_view()["deadline"] is None


def test_one_call_is_not_enough_to_start_the_vote(g: Harness) -> None:
    g.act(g.crew[0], type="callVote")
    assert g.game.phase is Phase.DISCUSS
    assert g.game.player_view(g.crew[0])["calledVote"] is True
    assert g.game.player_view(g.crew[1])["voteCallers"] == 1
    with pytest.raises(GameError):
        g.act(g.crew[0], type="callVote")
    g.act(g.crew[1], type="callVote")
    assert g.game.phase is Phase.VOTE


def test_a_vote_call_can_be_taken_back(g: Harness) -> None:
    g.act(g.crew[0], type="callVote")
    g.act(g.crew[0], type="cancelVote")
    g.act(g.crew[1], type="callVote")
    assert g.game.phase is Phase.DISCUSS  # only one call stands
    g.act(g.crew[0], type="callVote")
    assert g.game.phase is Phase.VOTE


def test_calling_a_vote_can_be_disabled() -> None:
    g = Harness(["a", "b", "c", "d"], call_vote=False)
    assert g.game.player_view(g.crew[0])["canCallVote"] is False
    with pytest.raises(GameError):
        g.act(g.crew[0], type="callVote")
    assert g.game.phase is Phase.DISCUSS


def test_place_images_only_when_downloaded(tmp_path: Any) -> None:
    place = Place(name="Fast food drive-thru", emoji="*")
    assert place.slug == "fast-food-drive-thru"
    assert place.image(tmp_path) is None
    (tmp_path / "fast-food-drive-thru.jpg").write_bytes(b"jpg")
    assert place.image(tmp_path) == "/art/places/fast-food-drive-thru.jpg"


def test_grid_option_sizes() -> None:
    for grid, count in GRID_SIZES.items():
        g = Harness(["a", "b", "c"], grid=grid)
        assert len(g.game.round.places) == count
        assert len(g.game.player_view("a")["places"]) == count


def test_default_grid_is_4x4(g: Harness) -> None:
    assert len(g.game.round.places) == 16
