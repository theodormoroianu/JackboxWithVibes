from __future__ import annotations

import json
import random
import re

import pytest

from app.games.base import GameContext
from app.games.countries.atlas import load_countries
from app.games.countries.game import PROMPTS
from app.games.hotseat.game import HotSeatGame
from app.games.hotseat.game import load_questions as hotseat_questions
from app.games.impostor.game import ImpostorGame, load_places
from app.games.meme.game import load_content
from app.games.mostlikely.game import load_questions as mostlikely_questions
from app.games.quiz.game import load_topics
from app.games.translations import LANGUAGES, load_translations
from app.games.zinger.game import ZingerGame
from app.games.zinger.game import load_prompts as zinger_prompts
from app.room import Room
from app.scheduler import FakeScheduler
from tests.test_room import display, join

TOKENS = re.compile(r"_{3,}|\{\w+\}|<ANYPLAYER>")


def content() -> dict[str, set[str]]:
    zinger, hotseat, likely = zinger_prompts(), hotseat_questions(), mostlikely_questions()
    return {
        "zinger": {
            *zinger.normal,
            *zinger.personal,
            *zinger.final,
            *zinger.spicy_normal,
            *zinger.spicy_personal,
            *zinger.spicy_final,
        },
        "hotseat": {*hotseat.normal, *hotseat.spicy},
        "mostlikely": {*likely.normal, *likely.spicy},
        "impostor": {p.name for p in load_places()},
        "quiz": {q.text for t in load_topics() for q in t.questions},
        "countries": {
            *PROMPTS.values(),
            *(
                text
                for c in load_countries()
                for text in (c.name, *c.capitals[:1], c.region, *c.neighbours)
            ),
        },
        "meme": {*load_content().topics, *load_content().spicy},
    }


@pytest.mark.parametrize("language", LANGUAGES)
def test_every_text_is_translated(language: str) -> None:
    table = load_translations(language)
    for game_id, texts in content().items():
        assert texts == set(table[game_id]), game_id
        for english, other in table[game_id].items():
            assert other.strip(), english
            assert sorted(TOKENS.findall(english)) == sorted(TOKENS.findall(other)), english


def context(language: str = "ro") -> GameContext:
    return GameContext(
        scheduler=FakeScheduler(),
        player_ids=["a", "b", "c"],
        names={"a": "ANA", "b": "BO", "c": "CY"},
        notify=lambda: None,
        rng=random.Random(1),
        options={"language": language},
    )


def test_names_are_filled_in_both_languages() -> None:
    game = HotSeatGame(context())
    game.start()
    game.handle_display_action({"type": "skip"})
    view = game.display_view()
    shown = game.translations(view)
    assert set(shown) == set(view["choices"])
    subject = game.name(game.turn.subject)
    assert all(subject in text and "{name}" not in text for text in shown.values())


def test_zinger_never_shows_a_raw_player_token() -> None:
    game = ZingerGame(context("fr"))
    text = "In the Republic of <ANYPLAYER>, the national anthem would be _____"
    filled = game._personalise(text, ["a", "b"])
    assert filled == "In the Republic of CY, the national anthem would be _____"
    assert "CY" in game.translations({"prompt": filled})[filled]


def test_translations_do_not_tell_the_impostor_the_place() -> None:
    game = ImpostorGame(context())
    game.start()
    impostor = game.round.impostor
    view = game.player_view(impostor)
    assert set(game.translations(view)) <= {p["name"] for p in view["places"]}


def test_language_is_shared_by_all_games_and_reaches_the_screens() -> None:
    room = Room(FakeScheduler())
    screen = display(room)
    phones = [join(room, n) for n in ("ann", "bob", "cy")]
    room.handle(
        screen, {"type": "setOption", "gameId": "zinger", "optionId": "language", "value": "fr"}
    )
    options = screen.last_state["room"]["options"]
    assert {gid for gid, o in options.items() if o.get("language") == "fr"} == set(content())
    assert screen.last_state["translations"] == {}
    room.handle(screen, {"type": "selectGame", "gameId": "mostlikely"})
    room.handle(screen, {"type": "startGame"})
    for conn in (screen, *phones):
        state = conn.last_state
        question = state["game"]["question"]
        assert state["translations"] == {question: load_translations("fr")["mostlikely"][question]}
    json.dumps(screen.last_state)


def test_english_only_adds_nothing() -> None:
    game = ImpostorGame(context("en"))
    game.start()
    assert game.translations(game.display_view()) == {}
