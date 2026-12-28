"""All installed games. Add new game classes here."""

from __future__ import annotations

from app.games.base import Game, GameInfo
from app.games.countries.game import CountriesGame
from app.games.fakeout.game import FakeoutGame
from app.games.hotseat.game import HotSeatGame
from app.games.impostor.game import ImpostorGame
from app.games.meme.game import MemeGame
from app.games.mostlikely.game import MostLikelyGame
from app.games.quiz.game import QuizGame
from app.games.sketchy.game import SketchyGame
from app.games.zinger.game import ZingerGame

GAMES: dict[str, type[Game]] = {
    cls.info.id: cls
    for cls in (
        FakeoutGame,
        ZingerGame,
        HotSeatGame,
        ImpostorGame,
        SketchyGame,
        QuizGame,
        CountriesGame,
        MemeGame,
        MostLikelyGame,
    )
}


def game_infos() -> list[GameInfo]:
    return [cls.info for cls in GAMES.values()]
