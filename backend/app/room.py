"""The single shared room: lobby, players, connections and the running game."""

from __future__ import annotations

import secrets
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal, Protocol

from pydantic import ValidationError

from app.games.base import CamelModel, Game, GameContext, GameError, GameInfo, JsonDict
from app.games.registry import GAMES, game_infos
from app.scheduler import Scheduler

MAX_NAME_LENGTH = 12
MAX_PLAYERS = 8
COLORS = 8

Role = Literal["display", "player"]
GameFactory = Callable[[str, GameContext], Game]


class Connection(Protocol):
    role: Role | None
    player_id: str | None

    def send(self, message: JsonDict) -> None:
        """Queue a message for this client (must not block)."""
        ...


@dataclass
class Player:
    id: str
    name: str
    color: int
    connected: bool = True


class PlayerInfo(CamelModel):
    id: str
    name: str
    color: int
    connected: bool


class RoomView(CamelModel):
    phase: Literal["lobby", "game"]
    players: list[PlayerInfo]
    vip_id: str | None
    games: list[GameInfo]
    selected_game_id: str
    join_url: str


class HelloMessage(CamelModel):
    type: Literal["hello"]
    role: Role
    player_id: str | None = None
    name: str | None = None


def default_factory(game_id: str, ctx: GameContext) -> Game:
    return GAMES[game_id](ctx)


class Room:
    def __init__(
        self,
        scheduler: Scheduler,
        join_url: str = "",
        notify: Callable[[], None] | None = None,
        factory: GameFactory = default_factory,
        speech: Callable[[list[str]], None] | None = None,
    ) -> None:
        self.speech = speech or (lambda _texts: None)
        self.scheduler = scheduler
        self.join_url = join_url
        self.factory = factory
        self._external_notify = notify
        self.connections: list[Connection] = []
        self.players: dict[str, Player] = {}
        self.vip_id: str | None = None
        self.selected_game_id = next(iter(GAMES))
        self.game: Game | None = None
        self.storage: dict[str, JsonDict] = {}

    # ------------------------------------------------------------ plumbing
    def notify(self) -> None:
        """Mark state as changed. The server coalesces and calls broadcast()."""
        if self._external_notify is not None:
            self._external_notify()
        else:
            self.broadcast()

    def broadcast(self) -> None:
        for conn in self.connections:
            if conn.role is not None:
                conn.send(self.state_for(conn))

    def state_for(self, conn: Connection) -> JsonDict:
        room = self.room_view().dump()
        game: JsonDict | None = None
        if self.game is not None:
            if conn.role == "display":
                game = self.game.display_view()
            elif conn.player_id is not None and conn.player_id in self.players:
                game = self.game.player_view(conn.player_id)
        return {
            "type": "state",
            "serverTime": int(self.scheduler.now() * 1000),
            "you": conn.player_id,
            "room": room,
            "game": game,
        }

    def room_view(self) -> RoomView:
        return RoomView(
            phase="game" if self.game is not None else "lobby",
            players=[
                PlayerInfo(id=p.id, name=p.name, color=p.color, connected=p.connected)
                for p in self.players.values()
            ],
            vip_id=self.vip_id,
            games=game_infos(),
            selected_game_id=self.selected_game_id,
            join_url=self.join_url,
        )

    # ------------------------------------------------------------ connections
    def connect(self, conn: Connection) -> None:
        self.connections.append(conn)

    def disconnect(self, conn: Connection) -> None:
        if conn in self.connections:
            self.connections.remove(conn)
        pid = conn.player_id
        if pid and pid in self.players:
            still_here = any(c.player_id == pid for c in self.connections)
            if not still_here:
                if self.game is None:
                    self._remove_player(pid)
                else:
                    self.players[pid].connected = False
        self.notify()

    def _remove_player(self, pid: str) -> None:
        self.players.pop(pid, None)
        if self.vip_id == pid:
            self.vip_id = next(iter(self.players), None)

    def handle(self, conn: Connection, message: JsonDict) -> None:
        try:
            self._dispatch(conn, message)
        except GameError as err:
            conn.send({"type": "error", "message": str(err)})
        except ValidationError:
            conn.send({"type": "error", "message": "Malformed message"})

    def _dispatch(self, conn: Connection, message: JsonDict) -> None:
        kind = message.get("type")
        if kind == "hello":
            self._hello(conn, HelloMessage.model_validate(message))
            return
        if conn.role is None:
            raise GameError("Say hello first")
        is_display = conn.role == "display"
        is_vip = conn.player_id is not None and conn.player_id == self.vip_id
        match kind:
            case "selectGame":
                self._require_host(is_display or is_vip)
                self._select_game(message.get("gameId"))
            case "startGame":
                self._require_host(is_display or is_vip)
                self.start_game()
            case "backToLobby":
                self._require_host(is_display or is_vip)
                self.end_game()
            case "kick":
                self._require_host(is_display)
                self._kick(message.get("playerId"))
            case "game":
                self._game_action(conn, message.get("action"))
            case _:
                raise GameError("Unknown message")

    @staticmethod
    def _require_host(allowed: bool) -> None:
        if not allowed:
            raise GameError("Only the VIP can do that")

    def _hello(self, conn: Connection, hello: HelloMessage) -> None:
        if hello.role == "display":
            conn.role = "display"
            conn.player_id = None
        else:
            player = self._join(hello.player_id, hello.name)
            conn.role = "player"
            conn.player_id = player.id
        self.notify()

    def _join(self, player_id: str | None, name: str | None) -> Player:
        if player_id and player_id in self.players:
            player = self.players[player_id]
            player.connected = True
            return player
        clean = " ".join((name or "").split())[:MAX_NAME_LENGTH].upper()
        if not clean:
            raise GameError("Enter a name")
        existing = next((p for p in self.players.values() if p.name == clean), None)
        if existing is not None:
            if existing.connected:
                raise GameError("That name is taken")
            existing.connected = True  # reclaim a dropped seat
            return existing
        if self.game is not None:
            raise GameError("A game is in progress. Wait for the next one!")
        if len(self.players) >= MAX_PLAYERS:
            raise GameError("The room is full")
        used = {p.color for p in self.players.values()}
        color = next(c for c in range(COLORS) if c not in used)
        player = Player(id=secrets.token_urlsafe(8), name=clean, color=color)
        self.players[player.id] = player
        if self.vip_id is None:
            self.vip_id = player.id
        return player

    def _kick(self, player_id: object) -> None:
        if not isinstance(player_id, str) or player_id not in self.players:
            raise GameError("No such player")
        if self.game is not None:
            raise GameError("Can't kick during a game")
        self._remove_player(player_id)
        for conn in self.connections:
            if conn.player_id == player_id:
                conn.player_id = None
                conn.role = None
                conn.send({"type": "kicked"})
        self.notify()

    def _select_game(self, game_id: object) -> None:
        if self.game is not None:
            raise GameError("A game is already running")
        if not isinstance(game_id, str) or game_id not in GAMES:
            raise GameError("Unknown game")
        self.selected_game_id = game_id
        self.notify()

    def start_game(self) -> None:
        if self.game is not None and not self.game.finished:
            raise GameError("A game is already running")
        info = GAMES[self.selected_game_id].info
        # Players who left while a game was running are dropped now.
        for pid in [p.id for p in self.players.values() if not p.connected]:
            self._remove_player(pid)
        if len(self.players) < info.min_players:
            raise GameError(f"{info.title} needs at least {info.min_players} players")
        if len(self.players) > info.max_players:
            raise GameError(f"{info.title} allows at most {info.max_players} players")
        if self.game is not None:
            self.game.stop()
        ctx = GameContext(
            scheduler=self.scheduler,
            player_ids=list(self.players),
            names={p.id: p.name for p in self.players.values()},
            notify=self.notify,
            storage=self.storage.setdefault(info.id, {}),
            prefetch_speech=self.speech,
        )
        self.game = self.factory(info.id, ctx)
        self.game.start()
        self.notify()

    def end_game(self) -> None:
        if self.game is not None:
            self.game.stop()
        self.game = None
        for pid in [p.id for p in self.players.values() if not p.connected]:
            self._remove_player(pid)
        self.notify()

    def _game_action(self, conn: Connection, action: object) -> None:
        if self.game is None:
            raise GameError("No game is running")
        if not isinstance(action, dict):
            raise GameError("Malformed action")
        if conn.role == "display":
            self.game.handle_display_action(action)
        elif conn.player_id is not None:
            self.game.handle_player_action(conn.player_id, action)
