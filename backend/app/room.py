"""One room: lobby, players, connections and the running game."""

from __future__ import annotations

import copy
import secrets
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal, Protocol

from pydantic import ValidationError

from app.games.base import (
    MAX_PLAYERS,
    CamelModel,
    Game,
    GameContext,
    GameError,
    GameInfo,
    JsonDict,
    OptionValue,
)
from app.games.registry import GAMES, game_infos
from app.games.translations import LANGUAGE
from app.scheduler import Scheduler

MAX_NAME_LENGTH = 12
COLORS = MAX_PLAYERS
"""One each: PLAYER_COLORS in the frontend has as many."""

Role = Literal["display", "player"]
GameFactory = Callable[[str, GameContext], Game]


def _clean_name(name: object) -> str:
    if not isinstance(name, str):
        return ""
    return " ".join(name.split())[:MAX_NAME_LENGTH].upper()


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
    code: str
    phase: Literal["lobby", "game"]
    players: list[PlayerInfo]
    vip_id: str | None
    games: list[GameInfo]
    selected_game_id: str
    options: dict[str, dict[str, OptionValue]]
    """Current option values, per game id."""
    join_url: str


class HelloMessage(CamelModel):
    type: Literal["hello"]
    role: Role
    room: str | None = None
    """The room's code. RoomManager has already used it to pick the room."""
    player_id: str | None = None
    """The player this device was before (from its local storage): resumes that seat."""
    name: str | None = None
    claim: str | None = None
    """Id of a dropped-out player another device wants to take over, after confirming."""


def default_factory(game_id: str, ctx: GameContext) -> Game:
    return GAMES[game_id](ctx)


class Room:
    def __init__(
        self,
        scheduler: Scheduler,
        code: str = "",
        join_url: str = "",
        notify: Callable[[], None] | None = None,
        factory: GameFactory = default_factory,
    ) -> None:
        self.scheduler = scheduler
        self.code = code
        self.join_url = join_url
        self.factory = factory
        self._external_notify = notify
        self.connections: list[Connection] = []
        self.players: dict[str, Player] = {}
        self.vip_id: str | None = None
        self.selected_game_id = next(iter(GAMES))
        self.game: Game | None = None
        self.storage: dict[str, JsonDict] = {}
        self.options: dict[str, dict[str, OptionValue]] = {
            gid: {o.id: o.default for o in cls.info.options} for gid, cls in GAMES.items()
        }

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
            "translations": self.game.translations(game) if self.game and game else {},
        }

    def room_view(self) -> RoomView:
        return RoomView(
            code=self.code,
            phase="game" if self.game is not None else "lobby",
            players=[
                PlayerInfo(id=p.id, name=p.name, color=p.color, connected=p.connected)
                for p in self.players.values()
            ],
            vip_id=self.vip_id,
            games=game_infos(),
            selected_game_id=self.selected_game_id,
            options=self.options,
            join_url=self.join_url,
        )

    # ------------------------------------------------------------ connections
    @property
    def has_display(self) -> bool:
        return any(c.role == "display" for c in self.connections)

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
            case "setOption":
                self._require_host(is_display or is_vip)
                self._set_option(
                    message.get("gameId"), message.get("optionId"), message.get("value")
                )
            case "startGame":
                self._require_host(is_display or is_vip)
                self.start_game()
            case "backToLobby":
                self._require_host(is_display or is_vip)
                self.end_game()
            case "rename":
                if conn.player_id is None:
                    raise GameError("Join first")
                self._rename(conn.player_id, message.get("name"))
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
            player = self._join(conn, hello)
            if player is None:
                return
            player.connected = True
            conn.role = "player"
            conn.player_id = player.id
        self.notify()

    def _join(self, conn: Connection, hello: HelloMessage) -> Player | None:
        # Same device (page reload, network blip): its stored id resumes the seat.
        if hello.player_id and hello.player_id in self.players:
            return self.players[hello.player_id]
        # Another device taking over a seat whose phone dropped out.
        if hello.claim is not None:
            player = self.players.get(hello.claim)
            if player is None:
                raise GameError("That player has left")
            if player.connected:
                raise GameError(f"{player.name} is still connected")
            return player
        clean = _clean_name(hello.name)
        if not clean:
            raise GameError("Enter a name")
        existing = next((p for p in self.players.values() if p.name == clean), None)
        if existing is not None and existing.connected:
            raise GameError("That name is taken")
        if self.game is not None:
            away = [p for p in self.players.values() if not p.connected]
            if not away:
                raise GameError("A game is in progress. Wait for the next one!")
            # Ask the device whether it is one of the dropped players.
            conn.send(
                {
                    "type": "rejoin",
                    "match": existing.id if existing is not None else None,
                    "players": [{"id": p.id, "name": p.name, "color": p.color} for p in away],
                }
            )
            return None
        if existing is not None:  # lobby: dropped players are already gone
            raise GameError("That name is taken")
        if len(self.players) >= MAX_PLAYERS:
            raise GameError("The room is full")
        used = {p.color for p in self.players.values()}
        color = next(c for c in range(COLORS) if c not in used)
        player = Player(id=secrets.token_urlsafe(8), name=clean, color=color)
        self.players[player.id] = player
        if self.vip_id is None:
            self.vip_id = player.id
        return player

    def _rename(self, player_id: str, name: object) -> None:
        if self.game is not None:
            raise GameError("You can change your name between games")
        player = self.players.get(player_id)
        if player is None:
            raise GameError("You are not in the room")
        clean = _clean_name(name)
        if not clean:
            raise GameError("Enter a name")
        if any(p.name == clean and p.id != player_id for p in self.players.values()):
            raise GameError("That name is taken")
        player.name = clean
        self.notify()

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

    def _set_option(self, game_id: object, option_id: object, value: object) -> None:
        if self.game is not None:
            raise GameError("A game is already running")
        if not isinstance(game_id, str) or game_id not in self.options:
            raise GameError("Unknown game")
        option = next((o for o in GAMES[game_id].info.options if o.id == option_id), None)
        if option is None:
            raise GameError("Unknown option")
        checked = option.check(value)
        # The language is the group's, not the game's: set it once for all games.
        games = self.options if option.id == LANGUAGE else [game_id]
        for gid in games:
            if option.id in self.options[gid]:
                self.options[gid][option.id] = checked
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
            options=copy.deepcopy(self.options.get(info.id, {})),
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
