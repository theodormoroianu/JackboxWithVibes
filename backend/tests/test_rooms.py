from __future__ import annotations

from typing import Any

import pytest

from app import rooms as rooms_module
from app.room import Room
from app.rooms import DISPLAY_GRACE, RoomManager
from app.scheduler import FakeScheduler
from tests.test_room import FakeConn


class Lobby:
    """A manager plus shorthands for screens and phones."""

    def __init__(self) -> None:
        self.scheduler = FakeScheduler()
        self.manager = RoomManager(
            self.scheduler, lambda code: Room(self.scheduler, code=code, join_url=f"x?room={code}")
        )

    def say(self, conn: FakeConn, **message: Any) -> FakeConn:
        self.manager.handle(conn, message)
        return conn

    def screen(self, room: str | None = None) -> FakeConn:
        return self.say(FakeConn(), type="hello", role="display", room=room)

    def phone(self, name: str, room: str | None = None, player_id: str | None = None) -> FakeConn:
        return self.say(
            FakeConn(), type="hello", role="player", name=name, room=room, playerId=player_id
        )


@pytest.fixture
def lobby() -> Lobby:
    return Lobby()


def code_of(conn: FakeConn) -> str:
    code = conn.last_state["room"]["code"]
    assert isinstance(code, str)
    return code


def names(conn: FakeConn) -> list[str]:
    return [p["name"] for p in conn.last_state["room"]["players"]]


def test_every_display_gets_its_own_room(lobby: Lobby) -> None:
    a, b = lobby.screen(), lobby.screen()
    assert code_of(a) != code_of(b)
    assert len(code_of(a)) == 3
    assert a.last_state["room"]["joinUrl"] == f"x?room={code_of(a)}"


def test_a_display_can_reopen_or_share_its_room(lobby: Lobby) -> None:
    a = lobby.screen()
    lobby.phone("ann")
    assert names(lobby.screen(code_of(a).lower())) == ["ANN"]
    # The room is unknown after a server restart: the code stays the same.
    assert code_of(lobby.screen("QQQ")) == "QQQ"
    assert code_of(lobby.screen("nonsense")) != "NONSENSE"


def test_games_run_side_by_side(lobby: Lobby) -> None:
    a, b = lobby.screen("AAA"), lobby.screen("BBB")
    ann = lobby.phone("ann", "aaa")
    lobby.phone("bob", "AAA")
    lobby.phone("ann", "BBB")  # the same name is fine in another room
    lobby.phone("dan", "BBB")
    assert (names(a), names(b)) == (["ANN", "BOB"], ["ANN", "DAN"])

    lobby.say(ann, type="startGame")
    assert a.last_state["game"] is not None
    assert b.last_state["game"] is None
    lobby.say(b, type="selectGame", gameId="zinger")
    lobby.say(a, type="backToLobby")
    assert a.last_state["room"]["selectedGameId"] == "fakeout"


def test_phone_without_a_code(lobby: Lobby) -> None:
    early = lobby.phone("ann")
    assert early.sent == [{"type": "noRoom", "code": None, "anyOpen": False}]
    a = lobby.screen()  # the phone was waiting for a room to open
    assert names(a) == ["ANN"]

    lobby.phone("bob")  # one room: no code needed
    assert names(a) == ["ANN", "BOB"]

    lobby.screen()  # two rooms: ask
    cy = lobby.phone("cy")
    assert cy.sent == [{"type": "noRoom", "code": None, "anyOpen": True}]
    lobby.say(cy, type="hello", role="player", name="cy", room=code_of(a))
    assert names(a) == ["ANN", "BOB", "CY"]


def test_phone_without_a_code_returns_to_its_seat(lobby: Lobby) -> None:
    a = lobby.screen("AAA")
    lobby.screen("BBB")
    ann = lobby.phone("ann", "AAA")
    lobby.phone("bob", "AAA")
    lobby.say(ann, type="startGame")
    seat = ann.player_id
    lobby.manager.disconnect(ann)
    assert lobby.phone("ann", player_id=seat).player_id == seat
    assert all(p["connected"] for p in a.last_state["room"]["players"])


def test_find_room_does_not_join(lobby: Lobby) -> None:
    a = lobby.screen("AAA")
    phone = lobby.say(FakeConn(), type="findRoom")
    assert phone.sent == [{"type": "room", "code": "AAA"}]
    lobby.say(phone, type="findRoom", room="zzz")
    assert phone.sent[-1] == {"type": "noRoom", "code": "ZZZ", "anyOpen": True}
    assert names(a) == []
    lobby.say(phone, type="startGame")
    assert phone.errors == ["Say hello first"]


def test_wrong_code_never_lands_in_another_room(lobby: Lobby) -> None:
    a = lobby.screen("AAA")
    ann = lobby.phone("ann", "ZZZ")
    lobby.screen("BBB")
    assert names(a) == []
    # Phones back before the display after a restart are let in once it is there.
    assert names(lobby.screen("ZZZ")) == ["ANN"]
    assert ann.player_id is not None


def test_moving_to_another_room_frees_the_seat(lobby: Lobby) -> None:
    a, b = lobby.screen("AAA"), lobby.screen("BBB")
    ann = lobby.phone("ann", "AAA")
    lobby.say(ann, type="hello", role="player", name="ann", room="BBB")
    assert (names(a), names(b)) == ([], ["ANN"])


def test_room_closes_when_its_display_stays_away(lobby: Lobby) -> None:
    a = lobby.screen("AAA")
    ann = lobby.phone("ann")
    lobby.phone("bob")
    lobby.say(ann, type="startGame")
    lobby.manager.disconnect(a)

    lobby.scheduler.advance(DISPLAY_GRACE - 1)
    a = lobby.screen("AAA")  # back in time: nothing is lost
    lobby.scheduler.advance(DISPLAY_GRACE * 2)
    assert a.last_state["game"] is not None

    lobby.manager.disconnect(a)
    lobby.scheduler.advance(DISPLAY_GRACE)
    assert lobby.manager.rooms == {}
    assert lobby.scheduler.pending == 0
    assert ann.sent[-1] == {"type": "noRoom", "code": "AAA", "anyOpen": False}
    assert names(lobby.screen("AAA")) == ["ANN", "BOB"]


def test_a_room_with_its_screen_off_does_not_force_a_code(lobby: Lobby) -> None:
    off = lobby.screen("AAA")
    lobby.manager.disconnect(off)
    assert code_of(lobby.phone("ann")) == "AAA"
    b = lobby.screen("BBB")
    lobby.phone("bob")
    assert names(b) == ["BOB"]


def test_room_limit_and_malformed_messages(lobby: Lobby, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rooms_module, "MAX_ROOMS", 1)
    lobby.screen()
    assert "Too many games" in lobby.screen().errors[0]
    bad = lobby.say(FakeConn(), type="hello", role="spectator")
    lobby.say(bad, type="findRoom", room=5)
    assert bad.errors == ["Malformed message", "Malformed message"]
