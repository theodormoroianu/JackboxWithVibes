from __future__ import annotations

from typing import Any

import pytest

from app.room import Role, Room
from app.scheduler import FakeScheduler


class FakeConn:
    def __init__(self) -> None:
        self.role: Role | None = None
        self.player_id: str | None = None
        self.sent: list[dict[str, Any]] = []

    def send(self, message: dict[str, Any]) -> None:
        self.sent.append(message)

    @property
    def last_state(self) -> dict[str, Any]:
        return next(m for m in reversed(self.sent) if m["type"] == "state")

    @property
    def errors(self) -> list[str]:
        return [m["message"] for m in self.sent if m["type"] == "error"]


@pytest.fixture
def room() -> Room:
    return Room(FakeScheduler(), join_url="http://x/")


def join(room: Room, name: str, player_id: str | None = None) -> FakeConn:
    conn = FakeConn()
    room.connect(conn)
    room.handle(conn, {"type": "hello", "role": "player", "name": name, "playerId": player_id})
    return conn


def display(room: Room) -> FakeConn:
    conn = FakeConn()
    room.connect(conn)
    room.handle(conn, {"type": "hello", "role": "display"})
    return conn


def test_join_and_vip(room: Room) -> None:
    screen = display(room)
    a = join(room, "  alice ")
    b = join(room, "bob")
    state = screen.last_state
    assert [p["name"] for p in state["room"]["players"]] == ["ALICE", "BOB"]
    assert state["room"]["vipId"] == a.player_id
    assert b.last_state["you"] == b.player_id
    assert state["room"]["joinUrl"] == "http://x/"


def test_duplicate_and_empty_names(room: Room) -> None:
    join(room, "alice")
    dup = join(room, "ALICE")
    assert dup.errors == ["That name is taken"]
    empty = join(room, "   ")
    assert empty.errors == ["Enter a name"]


def test_only_vip_or_display_starts(room: Room) -> None:
    a = join(room, "alice")
    b = join(room, "bob")
    room.handle(b, {"type": "startGame"})
    assert b.errors == ["Only the VIP can do that"]
    room.handle(a, {"type": "startGame"})
    assert room.game is not None
    assert a.last_state["game"]["phase"] == "intro"


def test_min_players(room: Room) -> None:
    screen = display(room)
    join(room, "alice")
    room.handle(screen, {"type": "startGame"})
    assert "at least 2" in screen.errors[0]


def test_reconnect_keeps_seat_during_game(room: Room) -> None:
    a = join(room, "alice")
    join(room, "bob")
    room.handle(a, {"type": "startGame"})
    pid = a.player_id
    room.disconnect(a)
    assert room.players[pid or ""].connected is False
    late = join(room, "carol")
    assert "in progress" in late.errors[0]
    back = join(room, "whatever", player_id=pid)
    assert back.player_id == pid
    assert room.players[pid or ""].connected is True
    by_name = join(room, "bob")
    assert by_name.errors == ["That name is taken"]


def test_leaving_lobby_removes_player_and_moves_vip(room: Room) -> None:
    a = join(room, "alice")
    b = join(room, "bob")
    room.disconnect(a)
    assert list(room.players) == [b.player_id]
    assert room.vip_id == b.player_id


def test_game_actions_routed_and_errors_reported(room: Room) -> None:
    a = join(room, "alice")
    join(room, "bob")
    screen = display(room)
    room.handle(a, {"type": "startGame"})
    room.handle(a, {"type": "game", "action": {"type": "lie", "text": "x"}})
    assert a.errors == ["Not right now!"]
    room.handle(screen, {"type": "game", "action": {"type": "skip"}})
    assert screen.last_state["game"]["phase"] == "category"


def test_back_to_lobby_and_kick(room: Room) -> None:
    screen = display(room)
    a = join(room, "alice")
    b = join(room, "bob")
    room.handle(a, {"type": "startGame"})
    room.handle(screen, {"type": "backToLobby"})
    assert room.game is None
    room.handle(screen, {"type": "kick", "playerId": b.player_id})
    assert {"type": "kicked"} in b.sent
    assert len(room.players) == 1


def test_malformed_and_unknown(room: Room) -> None:
    conn = FakeConn()
    room.connect(conn)
    room.handle(conn, {"type": "startGame"})
    room.handle(conn, {"type": "hello", "role": "spectator"})
    assert conn.errors == ["Say hello first", "Malformed message"]
