"""All installed games. Add new game classes here."""

from __future__ import annotations

from app.games.base import Game, GameInfo
from app.games.fakeout.game import FakeoutGame
from app.games.zinger.game import ZingerGame

GAMES: dict[str, type[Game]] = {cls.info.id: cls for cls in (FakeoutGame, ZingerGame)}


def game_infos() -> list[GameInfo]:
    return [cls.info for cls in GAMES.values()]
