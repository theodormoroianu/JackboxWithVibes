"""Big groups: twelve players in every game."""

from __future__ import annotations

import pytest

from app.games.base import MAX_PLAYERS, reading_time
from app.games.registry import GAMES
from app.room import Room
from app.scheduler import FakeScheduler
from tests.test_room import display, join


@pytest.fixture
def full_room() -> Room:
    room = Room(FakeScheduler())
    for i in range(MAX_PLAYERS):
        join(room, f"player {i}")
    return room


def test_twelve_fit_and_the_thirteenth_does_not(full_room: Room) -> None:
    assert MAX_PLAYERS == 12
    assert len(full_room.players) == 12
    assert {p.color for p in full_room.players.values()} == set(range(12))
    assert join(full_room, "one more").errors == ["The room is full"]


@pytest.mark.parametrize("game_id", list(GAMES))
def test_every_game_runs_to_the_end_with_twelve(full_room: Room, game_id: str) -> None:
    screen = display(full_room)
    full_room.handle(screen, {"type": "selectGame", "gameId": game_id})
    full_room.handle(screen, {"type": "startGame"})
    game = full_room.game
    assert game is not None, screen.errors
    for _ in range(500):
        if game.finished:
            break
        full_room.handle(screen, {"type": "game", "action": {"type": "skip"}})
    assert game.finished
    assert len(screen.last_state["game"]["scores"]) == 12


def test_longer_lists_get_more_time_past_eight_players() -> None:
    # Eight players' lies and the truth are nine options: the usual time.
    assert reading_time(25, 3) == reading_time(25, 9) == 25
    assert reading_time(25, 13) == 37
    assert reading_time(90, 12, usual=8, each=10) == 130
