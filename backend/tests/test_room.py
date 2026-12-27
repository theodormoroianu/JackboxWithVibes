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
    back = join(room, "whatever", player_id=pid)
    assert back.player_id == pid
    assert room.players[pid or ""].connected is True
    by_name = join(room, "bob")
    assert by_name.errors == ["That name is taken"]


def test_late_joiner_is_refused_when_nobody_dropped(room: Room) -> None:
    a = join(room, "alice")
    join(room, "bob")
    room.handle(a, {"type": "startGame"})
    late = join(room, "carol")
    assert "in progress" in late.errors[0]


def test_new_device_can_take_over_a_dropped_seat(room: Room) -> None:
    a = join(room, "alice")
    b = join(room, "bob")
    room.handle(a, {"type": "startGame"})
    pid = a.player_id or ""
    room.disconnect(a)

    phone = join(room, "Alice")  # typed the same name on a new device
    offer = next(m for m in phone.sent if m["type"] == "rejoin")
    assert offer["match"] == pid
    assert [p["name"] for p in offer["players"]] == ["ALICE"]
    assert phone.player_id is None

    stranger = join(room, "zed")  # a different name still sees who dropped out
    assert next(m for m in stranger.sent if m["type"] == "rejoin")["match"] is None

    room.handle(phone, {"type": "hello", "role": "player", "claim": pid})
    assert phone.player_id == pid
    assert room.players[pid].connected is True
    assert phone.last_state["game"] is not None

    room.handle(stranger, {"type": "hello", "role": "player", "claim": pid})
    assert stranger.errors == ["ALICE is still connected"]
    room.handle(stranger, {"type": "hello", "role": "player", "claim": b.player_id})
    assert stranger.errors[-1] == "BOB is still connected"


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


def test_game_options_set_in_lobby_reach_the_game(room: Room) -> None:
    screen = display(room)
    a = join(room, "alice")
    b = join(room, "bob")
    join(room, "cy")
    assert screen.last_state["room"]["options"]["hotseat"] == {"spicy": False, "language": "en"}
    room.handle(b, {"type": "setOption", "gameId": "hotseat", "optionId": "spicy", "value": True})
    assert b.errors == ["Only the VIP can do that"]
    room.handle(a, {"type": "setOption", "gameId": "hotseat", "optionId": "nope", "value": True})
    assert a.errors == ["Unknown option"]
    room.handle(a, {"type": "setOption", "gameId": "hotseat", "optionId": "spicy", "value": True})
    assert screen.last_state["room"]["options"]["hotseat"] == {"spicy": True, "language": "en"}
    room.handle(screen, {"type": "selectGame", "gameId": "hotseat"})
    room.handle(screen, {"type": "startGame"})
    assert room.game is not None
    assert room.game.ctx.options == {"spicy": True, "language": "en"}
    assert screen.last_state["game"]["spicy"] is True


def test_switching_games_keeps_everyone_connected(room: Room) -> None:
    screen = display(room)
    phones = [join(room, n) for n in ("alice", "bob", "cy")]
    for game_id in ("zinger", "hotseat", "impostor", "fakeout"):
        room.handle(screen, {"type": "selectGame", "gameId": game_id})
        state = screen.last_state["room"]
        assert state["selectedGameId"] == game_id
        assert [p["name"] for p in state["players"]] == ["ALICE", "BOB", "CY"]
        assert all(p["connected"] for p in state["players"])
    room.handle(phones[1], {"type": "selectGame", "gameId": "hotseat"})
    assert phones[1].errors == ["Only the VIP can do that"]
    assert all(not ph.errors or ph is phones[1] for ph in phones)
    assert all(ph.last_state["you"] == ph.player_id for ph in phones)


def test_rename_in_lobby_only(room: Room) -> None:
    screen = display(room)
    a = join(room, "alice")
    join(room, "bob")
    room.handle(a, {"type": "rename", "name": "  ally  cat "})
    assert [p["name"] for p in screen.last_state["room"]["players"]] == ["ALLY CAT", "BOB"]
    room.handle(a, {"type": "rename", "name": "Bob"})
    room.handle(a, {"type": "rename", "name": "   "})
    assert a.errors == ["That name is taken", "Enter a name"]
    room.handle(a, {"type": "startGame"})
    room.handle(a, {"type": "rename", "name": "zed"})
    assert a.errors[-1] == "You can change your name between games"
    assert room.players[a.player_id or ""].name == "ALLY CAT"
    room.handle(screen, {"type": "rename", "name": "tv"})
    assert screen.errors == ["Join first"]


def test_choice_and_multi_options(room: Room) -> None:
    a = join(room, "alice")
    join(room, "bob")
    room.handle(a, {"type": "selectGame", "gameId": "quiz"})
    opts = a.last_state["room"]["options"]["quiz"]
    assert opts["difficulty"] == "4"
    assert len(opts["topics"]) > 1
    topics = opts["topics"]
    room.handle(a, {"type": "setOption", "gameId": "quiz", "optionId": "topics", "value": []})
    room.handle(a, {"type": "setOption", "gameId": "quiz", "optionId": "topics", "value": ["x"]})
    room.handle(a, {"type": "setOption", "gameId": "quiz", "optionId": "difficulty", "value": "11"})
    room.handle(a, {"type": "setOption", "gameId": "quiz", "optionId": "difficulty", "value": 5})
    assert len(a.errors) == 4
    pick = [topics[1], topics[0]]
    room.handle(a, {"type": "setOption", "gameId": "quiz", "optionId": "topics", "value": pick})
    room.handle(a, {"type": "setOption", "gameId": "quiz", "optionId": "difficulty", "value": "9"})
    opts = a.last_state["room"]["options"]["quiz"]
    assert opts["topics"] == topics[:2]  # kept in the listed order
    assert opts["difficulty"] == "9"
    room.handle(a, {"type": "startGame"})
    assert room.game is not None
    assert room.game.ctx.options["difficulty"] == "9"
