"""The contract every game plugin implements."""

from __future__ import annotations

import random
from abc import ABC, abstractmethod
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from typing import Any, ClassVar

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


class GameInfo(CamelModel):
    id: str
    title: str
    tagline: str
    min_players: int
    max_players: int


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
    prefetch_speech: Callable[[list[str]], None] = lambda _texts: None
    """Ask the narrator to prepare lines that will be read aloud soon."""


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
