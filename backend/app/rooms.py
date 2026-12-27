"""All open rooms. Each belongs to a shared screen, which shows its three-letter code."""

from __future__ import annotations

import secrets
from collections.abc import Callable
from dataclasses import dataclass

from pydantic import ValidationError

from app.games.base import CamelModel, GameError, JsonDict
from app.room import Connection, HelloMessage, Room
from app.scheduler import Scheduler, TimerHandle

CODE_LENGTH = 3
CODE_LETTERS = "BCDFGHJKLMNPQRSTVWXZ"
"""Letters for new codes. No vowels, so a code never spells a word."""
MAX_ROOMS = 50
DISPLAY_GRACE = 600.0
"""Seconds a room outlives its last display (a reload, a laptop that fell asleep, …)."""

RoomFactory = Callable[[str], Room]


class FindRoomMessage(CamelModel):
    """A phone that has no name yet asks which room it is about to join."""

    room: str | None = None


Lookup = HelloMessage | FindRoomMessage


@dataclass
class _Entry:
    room: Room
    closing: TimerHandle | None = None


def normalize_code(code: str | None) -> str | None:
    return (code or "").strip().upper() or None


def is_valid_code(code: str) -> bool:
    return len(code) == CODE_LENGTH and code.isascii() and code.isalpha()


class RoomManager:
    """Puts every connection in the right room and passes its messages on.

    A display names its room, or gets a new one. A phone is sent to the room whose code it
    gives; without a code, to the room it already has a seat in or to the only one open.
    Otherwise it is asked for a code, and let in if the room it wants opens later (after a
    server restart, phones are often back before the display).
    """

    def __init__(self, scheduler: Scheduler, make_room: RoomFactory) -> None:
        self.scheduler = scheduler
        self.make_room = make_room
        self._entries: dict[str, _Entry] = {}
        self._room_of: dict[Connection, Room] = {}
        self._waiting: dict[Connection, Lookup] = {}

    @property
    def rooms(self) -> dict[str, Room]:
        return {code: entry.room for code, entry in self._entries.items()}

    # ------------------------------------------------------------ connections
    def handle(self, conn: Connection, message: JsonDict) -> None:
        try:
            match message.get("type"):
                case "hello":
                    self._hello(conn, HelloMessage.model_validate(message))
                case "findRoom":
                    self._look_up(conn, FindRoomMessage.model_validate(message))
                case _:
                    room = self._room_of.get(conn)
                    if room is None:
                        raise GameError("Say hello first")
                    room.handle(conn, message)
        except GameError as err:
            conn.send({"type": "error", "message": str(err)})
        except ValidationError:
            conn.send({"type": "error", "message": "Malformed message"})

    def disconnect(self, conn: Connection) -> None:
        self._waiting.pop(conn, None)
        room = self._room_of.pop(conn, None)
        if room is not None:
            room.disconnect(conn)
            self._check_display(room)

    def _hello(self, conn: Connection, hello: HelloMessage) -> None:
        if hello.role == "player":
            self._look_up(conn, hello)
            return
        code = normalize_code(hello.room)
        entry = self._entries.get(code) if code else None
        if entry is not None:
            self._enter(conn, entry.room, hello)
            return
        # A display whose room is gone (server restart) gets its old code back.
        room = self._open(code if code and is_valid_code(code) else self._new_code())
        self._enter(conn, room, hello)
        self._admit_waiting()

    def _look_up(self, conn: Connection, lookup: Lookup) -> None:
        room = self._find(lookup)
        if room is None:
            self._waiting[conn] = lookup
            conn.send(
                {
                    "type": "noRoom",
                    "code": normalize_code(lookup.room),
                    "anyOpen": bool(self._entries),
                }
            )
            return
        self._waiting.pop(conn, None)
        conn.send({"type": "room", "code": room.code})
        if isinstance(lookup, HelloMessage):
            self._enter(conn, room, lookup)

    def _find(self, lookup: Lookup) -> Room | None:
        code = normalize_code(lookup.room)
        rooms = self.rooms
        if code is not None:
            return rooms.get(code)
        if isinstance(lookup, HelloMessage) and lookup.player_id:
            for room in rooms.values():
                if lookup.player_id in room.players:
                    return room
        # Rooms whose screen is off don't count, unless there are no others.
        candidates = [r for r in rooms.values() if r.has_display] or list(rooms.values())
        return candidates[0] if len(candidates) == 1 else None

    def _enter(self, conn: Connection, room: Room, hello: HelloMessage) -> None:
        if self._room_of.get(conn) is not room:
            self.disconnect(conn)
            conn.role = None
            conn.player_id = None
            self._room_of[conn] = room
            room.connect(conn)
        room.handle(conn, hello.model_dump(by_alias=True))
        self._check_display(room)

    def _admit_waiting(self) -> None:
        for conn, lookup in list(self._waiting.items()):
            if self._find(lookup) is not None:
                self._look_up(conn, lookup)

    # ------------------------------------------------------------ rooms
    def _new_code(self) -> str:
        while True:
            code = "".join(secrets.choice(CODE_LETTERS) for _ in range(CODE_LENGTH))
            if code not in self._entries:
                return code

    def _open(self, code: str) -> Room:
        if len(self._entries) >= MAX_ROOMS:
            raise GameError("Too many games are running. Try again later!")
        room = self.make_room(code)
        self._entries[code] = _Entry(room)
        return room

    def _check_display(self, room: Room) -> None:
        """Start the countdown to closing a room without a display; stop it if one is back."""
        entry = self._entries[room.code]
        if room.has_display:
            if entry.closing is not None:
                entry.closing.cancel()
                entry.closing = None
        elif entry.closing is None:
            entry.closing = self.scheduler.call_later(DISPLAY_GRACE, lambda: self._close(room.code))

    def _close(self, code: str) -> None:
        room = self._entries.pop(code).room
        if room.game is not None:
            room.game.stop()
        for conn in list(room.connections):
            player = room.players.get(conn.player_id or "")
            conn.role = None
            conn.player_id = None
            del self._room_of[conn]
            # If the display comes back with this code, the phones are let in again.
            self._look_up(
                conn,
                HelloMessage(type="hello", role="player", name=player.name, room=code)
                if player is not None
                else FindRoomMessage(room=code),
            )
