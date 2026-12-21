"""The contract every game plugin implements."""

from __future__ import annotations

import random
from abc import ABC, abstractmethod
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Any, ClassVar, Literal

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel

from app.scheduler import Scheduler, TimerHandle

JsonDict = dict[str, Any]


class CamelModel(BaseModel):
    """Base model serialised with camelCase keys for the TypeScript client."""

    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)

    def dump(self) -> JsonDict:
        return self.model_dump(by_alias=True, mode="json")


class GameError(Exception):
    """Raised for invalid player input; the message is shown to the sender."""


OptionValue = bool | str | list[str]
"""A toggle is a bool, a choice one value, a multi-select a list of values."""


class OptionChoice(CamelModel):
    value: str
    label: str


class GameOption(CamelModel):
    """A setting the host picks in the lobby.

    - toggle: on/off (the default kind).
    - choice: exactly one of `choices`.
    - multi: one or more of `choices`.
    """

    id: str
    label: str
    description: str = ""
    kind: Literal["toggle", "choice", "multi"] = "toggle"
    choices: list[OptionChoice] = []
    default: OptionValue = False

    def check(self, value: object) -> OptionValue:
        """The value if it is valid for this option, else GameError."""
        allowed = [c.value for c in self.choices]
        match self.kind:
            case "toggle":
                if isinstance(value, bool):
                    return value
            case "choice":
                if isinstance(value, str) and value in allowed:
                    return value
            case "multi":
                if (
                    isinstance(value, list)
                    and value
                    and all(isinstance(v, str) and v in allowed for v in value)
                ):
                    picked = set(value)
                    return [v for v in allowed if v in picked]
        raise GameError(f"Invalid value for {self.label}")


SPICY = "spicy"
"""Every game's adults-only toggle. Content marked x-rated is only used when it is on."""


def spicy_option() -> GameOption:
    return GameOption(id=SPICY, label="18+")


class SpicyTurns:
    """With 18+ on, every other turn is an 18+ one (which comes first is random), so half
    the questions are. With it off, no turn is."""

    def __init__(self, on: bool, rng: random.Random) -> None:
        self.on = on
        self._next = on and rng.random() < 0.5

    def next(self) -> bool:
        if not self.on:
            return False
        turn = self._next
        self._next = not turn
        return turn


def spicy_count(count: int, rng: random.Random) -> int:
    """How many of `count` items should be 18+ to make it half (odd counts: a coin flip)."""
    return count // 2 + (count % 2 and rng.random() < 0.5)


class GameInfo(CamelModel):
    id: str
    title: str
    tagline: str
    min_players: int
    max_players: int
    options: list[GameOption] = []


@dataclass
class GameContext:
    """What the room hands to a game."""

    scheduler: Scheduler
    player_ids: list[str]
    names: Mapping[str, str]
    notify: Callable[[], None]
    storage: JsonDict = field(default_factory=dict)
    """Persists between games of the same type for this server run."""
    rng: random.Random = field(default_factory=random.Random)
    options: Mapping[str, OptionValue] = field(default_factory=dict)
    """The game's options (GameInfo.options) as chosen in the lobby."""


class Game(ABC):
    info: ClassVar[GameInfo]

    def __init__(self, ctx: GameContext) -> None:
        self.ctx = ctx
        self._timer: TimerHandle | None = None
        self.deadline: float | None = None

    # -- timer helpers -------------------------------------------------
    def set_timer(self, seconds: float, callback: Callable[[], None]) -> None:
        self.clear_timer()
        self.deadline = self.ctx.scheduler.now() + seconds

        def fire() -> None:
            self._timer = None
            self.deadline = None
            callback()
            self.ctx.notify()

        self._timer = self.ctx.scheduler.call_later(seconds, fire)

    def clear_timer(self) -> None:
        if self._timer is not None:
            self._timer.cancel()
        self._timer = None
        self.deadline = None

    def deadline_ms(self) -> int | None:
        return None if self.deadline is None else int(self.deadline * 1000)

    # -- plugin API ----------------------------------------------------
    @abstractmethod
    def start(self) -> None: ...

    @abstractmethod
    def handle_player_action(self, player_id: str, action: JsonDict) -> None: ...

    @abstractmethod
    def handle_display_action(self, action: JsonDict) -> None: ...

    @abstractmethod
    def display_view(self) -> JsonDict: ...

    @abstractmethod
    def player_view(self, player_id: str) -> JsonDict: ...

    @property
    @abstractmethod
    def finished(self) -> bool: ...

    def stop(self) -> None:
        self.clear_timer()
