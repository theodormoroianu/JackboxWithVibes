from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any

import pytest

from app.games.base import GameContext, GameError
from app.games.countries.atlas import CONTINENTS, Atlas, default_atlas, key
from app.games.countries.game import (
    FIRST_BONUS,
    MAP_TRIES,
    POINTS,
    QUESTIONS_PER_ROUND,
    TITLES,
    CountriesGame,
    Kind,
    Phase,
    letter_hints,
)
from app.scheduler import FakeScheduler

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="module")
def atlas() -> Atlas:
    return default_atlas()


class H:
    def __init__(
        self, *kinds: Kind, players: str = "ab", seed: int = 1, code: str = "", **options: Any
    ) -> None:
        self.scheduler = FakeScheduler()
        self.storage: dict[str, Any] = {}
        ctx = GameContext(
            scheduler=self.scheduler,
            player_ids=list(players),
            names={p: p.upper() for p in players},
            notify=lambda: None,
            storage=self.storage,
            rng=random.Random(seed),
            options={"rounds": [k.value for k in kinds], **options},
        )
        self.game = CountriesGame(ctx)
        if code:
            country = self.game.atlas.by_code[code]
            setattr(self.game, "_pick_country", lambda _kind: country)  # noqa: B010
        self.game.start()
        self.scheduler.run_next()
        assert self.game.phase is Phase.QUESTION

    @property
    def q(self) -> Any:
        assert self.game.question is not None
        return self.game.question

    def act(self, player: str, kind: str, **action: Any) -> None:
        self.game.handle_player_action(player, {"type": kind, "questionId": self.q.id, **action})

    def wrong_codes(self) -> list[str]:
        return [c.code for c in self.game.atlas.countries if c is not self.q.country]


# ------------------------------------------------------------------ content
def test_the_list_is_complete_and_consistent(atlas: Atlas) -> None:
    names = {c.name for c in atlas.countries}
    assert len(atlas.countries) == len(names) == len(atlas.by_code) == 197
    territories = {"French Guiana", "Western Sahara"}
    by_name = {c.name: c for c in atlas.countries}
    for c in atlas.countries:
        assert c.continent in CONTINENTS
        assert set(c.neighbours) <= names | territories
        for n in set(c.neighbours) - territories:
            assert c.name in by_name[n].neighbours, (c.name, n)
    assert set(by_name["Romania"].neighbours) == {
        "Bulgaria",
        "Hungary",
        "Moldova",
        "Serbia",
        "Ukraine",
    }


def test_every_country_has_its_pictures(atlas: Atlas) -> None:
    art = ROOT / "art" / "countries"
    world = json.loads((art / "world.json").read_text(encoding="utf-8"))
    drawn = {land["id"]: land["d"] for land in world["lands"] if land["id"]}
    assert set(drawn) == set(atlas.by_code)
    assert set(world["dots"]) == {c.code for c in atlas.countries if c.dot}
    flags = {p.name for p in (art / "flags").glob("*.svg")}
    assert flags == {c.flag for c in atlas.countries}
    for c in atlas.countries:
        assert c.path == drawn[c.code]
        x, y, w, h = c.view
        assert x < c.spot[0] < x + w
        assert y < c.spot[1] < y + h


def test_no_answer_means_two_places(atlas: Atlas) -> None:
    for names in (atlas.names, atlas.capitals):
        assert {k: v for k, v in names.codes.items() if len(v) > 1} == {}


@pytest.mark.parametrize(
    ("typed", "code"),
    [
        ("romania", "RO"),
        ("Roumanie", "RO"),
        ("Rumania", "RO"),
        ("  the netherlands ", "NL"),
        ("Holland", "NL"),
        ("Elveția", "CH"),
        ("Elvetia", "CH"),
        ("guinea bissau", "GW"),
        ("Guinea", "GN"),
        ("Niger", "NE"),
        ("Nigeria", "NG"),
        ("Iran", "IR"),
        ("Iraq", "IQ"),
        ("Austria", "AT"),
        ("Australia", "AU"),
        ("Slovenia", "SI"),
        ("slovakai", "SK"),
        ("Dominica", "DM"),
        ("St. Lucia", "LC"),
        ("cote d’ivoire", "CI"),
        ("USA", "US"),
        ("uk", "GB"),
        ("Kazakstan", "KZ"),
    ],
)
def test_typed_countries(atlas: Atlas, typed: str, code: str) -> None:
    assert atlas.names.find(typed) == {code}


@pytest.mark.parametrize("typed", ["", "x", "asdfgh", "Slovnia or Slovakia", "Atlantis", "ira"])
def test_not_a_country(atlas: Atlas, typed: str) -> None:
    assert atlas.names.find(typed) == set()


def test_every_name_is_accepted_as_itself(atlas: Atlas) -> None:
    for c in atlas.countries:
        assert atlas.names.find(c.name) == {c.code}
        for capital in c.capitals:
            assert atlas.capitals.find(capital) == {c.code}


def test_the_region_does_not_name_the_country(atlas: Atlas) -> None:
    assert not [c.name for c in atlas.countries if key(c.name) in key(c.region)]


def test_population_is_rounded(atlas: Atlas) -> None:
    assert atlas.by_code["RO"].people == "About 19 million people"
    assert atlas.by_code["IN"].people == "About 1.4 billion people"


def test_letter_hints_only_ever_add_letters() -> None:
    answer = "Port-au-Prince"
    order = list(range(len(answer)))
    random.Random(4).shuffle(order)
    texts = [c.text or "" for c in letter_hints(answer, (0.01, 0.35, 0.6), order)]
    assert texts[0] == "P___-__-______"
    for before, after in zip([texts[0], *texts], [*texts, answer], strict=True):
        assert all(b in ("_", a) for b, a in zip(before, after, strict=True))
    assert [c.text for c in letter_hints("Chad", (0.35, 0.9), [3, 2, 1, 0])] == ["C___", "C__d"]


# ------------------------------------------------------------------ game
def test_info() -> None:
    info = CountriesGame.info
    assert (info.id, info.min_players) == ("countries", 2)
    assert [o.id for o in info.options] == ["rounds", "length", "level", "continents", "language"]


@pytest.mark.parametrize("kind", list(Kind))
@pytest.mark.parametrize("seed", range(4))
def test_every_kind_plays_through_all_its_hints(kind: Kind, seed: int) -> None:
    h = H(kind, seed=seed, level="hard")
    q = h.q
    assert h.game.display_view()["roundTitle"] == TITLES[kind]
    secrets = {q.answer, q.country.name} - {c.text for c in q.given}
    for shown in range(len(q.hints) + 1):
        view = h.game.display_view()
        assert view["worth"] == POINTS[shown]
        assert view["hintsLeft"] == len(q.hints) - shown
        assert view["reveal"] is None
        for v in (view, h.game.player_view("a")):
            clues = [c for c in v["clues"] if c["kind"] != "choices"]
            text = json.dumps(clues, ensure_ascii=False)
            assert not any(f'"{s}"' in text for s in secrets)
            assert q.country.code not in {v.get("answer"), v.get("code")}
        assert sum(c["kind"] == "letters" for c in view["clues"]) <= 1
        if shown < len(q.hints):
            h.scheduler.run_next()
    h.scheduler.run_next()  # out of time
    assert h.game.phase is Phase.REVEAL
    assert h.game.display_view()["reveal"]["answer"]["name"] == q.country.name
    assert h.game.player_view("a")["answer"] == q.answer


def test_phones_do_not_get_the_pictures() -> None:
    h = H(Kind.FLAG)
    assert [c["kind"] for c in h.game.display_view()["clues"]] == ["flag"]
    assert h.game.player_view("a")["clues"] == []
    assert h.game.player_view("a")["prompt"] == "Whose flag is this?"


def test_hints_cost_points_and_the_first_gets_a_bonus() -> None:
    h = H(Kind.OUTLINE, players="abc", code="RO")
    h.act("a", "guess", text="romania")
    assert h.game.scores["a"] == POINTS[0] + FIRST_BONUS
    assert h.game.phase is Phase.QUESTION
    h.scheduler.run_next()
    h.act("b", "guess", text="Roumanie")
    assert h.game.scores["b"] == POINTS[1]
    view = h.game.display_view()
    assert view["solved"] == ["a", "b"]
    h.act("c", "guess", text="România")
    assert h.game.phase is Phase.REVEAL
    assert h.game.display_view()["reveal"]["points"] == {"a": 1100, "b": 800, "c": 800}


def test_wrong_guesses_are_free_until_the_choices() -> None:
    h = H(Kind.OUTLINE, code="SK")
    h.act("a", "guess", text="Slovenia")
    h.act("a", "guess", text="sloveniia")
    with pytest.raises(GameError, match="spelling"):
        h.act("a", "guess", text="qwertyuiop")
    view = h.game.player_view("a")
    assert [m["text"] for m in view["misses"]] == ["Slovenia", "Slovenia"]
    assert view["input"] == "text"
    assert h.game.display_view()["solved"] == h.game.display_view()["out"] == []
    for _ in h.q.hints:
        h.scheduler.run_next()
    assert h.game.player_view("a")["input"] == "choices"
    with pytest.raises(GameError):
        h.act("a", "guess", text="Slovakia")
    choices = h.q.choices
    right = choices.index(h.q.country)
    assert len({c.code for c in choices}) == 4
    for bad in (-1, 4, "1", True, None):
        with pytest.raises(GameError):
            h.act("a", "choose", index=bad)
    h.act("a", "choose", index=(right + 1) % 4)
    assert h.game.player_view("a")["out"]
    with pytest.raises(GameError, match="already"):
        h.act("a", "choose", index=right)
    h.act("b", "choose", index=right)
    assert h.game.scores == {"a": 0, "b": POINTS[4] + FIRST_BONUS}
    assert h.game.phase is Phase.REVEAL


def test_capitals_take_any_official_one_and_any_language() -> None:
    h = H(Kind.CAPITAL, code="ZA")
    h.act("a", "guess", text="Sydney")
    assert h.game.player_view("a")["misses"] == [{"text": "Sydney", "code": None}]
    h.act("a", "guess", text="cape town")
    h.act("b", "guess", text="Le Cap")
    assert h.game.phase is Phase.REVEAL
    assert h.game.player_view("a")["answer"] == "Pretoria"


def test_finding_on_the_map() -> None:
    h = H(Kind.FIND, players="abc", code="TD")
    view = h.game.player_view("a")
    assert view["input"] == "map"
    assert view["clues"][0]["text"] == "Chad"
    assert view["triesLeft"] == MAP_TRIES
    with pytest.raises(GameError):
        h.act("a", "guess", text="Chad")
    with pytest.raises(GameError):
        h.act("a", "tap", code="??")
    h.act("a", "tap", code="NE")
    with pytest.raises(GameError, match="already tried"):
        h.act("a", "tap", code="NE")
    view = h.game.player_view("a")
    assert (view["triesLeft"], view["worth"]) == (2, 800)
    assert view["misses"] == [{"text": "Niger", "code": "NE"}]
    h.act("a", "tap", code="TD")
    assert h.game.scores["a"] == 800 + FIRST_BONUS
    for code in h.wrong_codes()[:3]:
        h.act("b", "tap", code=code)
    assert h.game.player_view("b")["out"]
    for _ in h.q.hints:
        h.scheduler.run_next()
    assert h.game.player_view("c")["input"] == "map"  # never four choices
    for code in h.wrong_codes()[:2]:
        h.act("c", "tap", code=code)
    h.act("c", "tap", code="TD")
    assert h.game.scores["c"] == 100  # never less
    reveal = h.game.display_view()["reveal"]
    assert [p["playerId"] for p in reveal["pins"]] == ["a", "b", "b", "b", "c", "c"]


@pytest.mark.parametrize("seed", range(20))
def test_the_circle_contains_the_country(seed: int) -> None:
    h = H(Kind.FIND, seed=seed)
    circle = h.q.hints[-1].circle
    x, y = h.q.country.spot
    assert (circle.x - x) ** 2 + (circle.y - y) ** 2 < circle.r**2


def test_everyone_still_guessing_can_ask_for_the_next_hint() -> None:
    h = H(Kind.OUTLINE, players="abc", code="RO")
    h.act("a", "guess", text="Romania")
    h.act("b", "hint")
    assert h.q.shown == 0
    assert h.game.player_view("b")["wantsHint"]
    h.act("c", "hint")
    assert h.q.shown == 1
    assert not h.game.player_view("b")["wantsHint"]
    h.act("b", "hint")
    h.act("c", "guess", text="Romania")  # now everyone left has asked
    assert h.q.shown == 2


def test_answers_to_the_previous_question_are_refused() -> None:
    h = H(Kind.OUTLINE)
    old = h.q.id
    h.game.handle_display_action({"type": "skip"})
    h.game.handle_display_action({"type": "skip"})
    assert h.game.phase is Phase.QUESTION
    with pytest.raises(GameError, match="Too late"):
        h.game.handle_player_action("a", {"type": "guess", "text": "Peru", "questionId": old})


def test_neighbour_choices_are_not_the_neighbours_on_screen() -> None:
    for seed in range(15):
        h = H(Kind.NEIGHBOURS, seed=seed, level="medium")
        assert not {c.name for c in h.q.choices} & set(h.q.country.neighbours)


def test_capitals_never_give_the_country_away(atlas: Atlas) -> None:
    game = H(Kind.CAPITAL).game
    asked = [c for c in atlas.countries if game._can_ask(Kind.CAPITAL, c)]
    assert len(asked) > 170
    assert not {"MX", "SG", "KW", "IL", "PS"} & {c.code for c in asked}
    assert all(key(c.name) not in key(c.capitals[0]) for c in asked)


def test_options_choose_the_countries() -> None:
    for seed in range(5):
        h = H(Kind.FLAG, seed=seed, continents=["europe"], level="easy", length="3")
        for _ in range(3 * QUESTIONS_PER_ROUND):
            assert (h.q.country.continent, h.q.country.level) == ("europe", 1)
            while True:
                h.game.handle_display_action({"type": "skip"})
                if h.game.phase in (Phase.QUESTION, Phase.GAMEOVER):
                    break


def test_a_small_pool_still_fills_a_long_game_without_repeats() -> None:
    h = H(Kind.FIND, continents=["oceania"], level="easy", length="3")
    seen = []
    while h.game.phase is not Phase.GAMEOVER:
        if h.game.phase is Phase.QUESTION:
            seen.append(h.q.country.code)
        h.game.handle_display_action({"type": "skip"})
    assert len(seen) == len(set(seen)) == 9
    assert {"AU", "NZ"} <= set(seen)


@pytest.mark.parametrize("length", ["3", "5", "7"])
def test_rounds_differ_until_all_kinds_were_played(length: str) -> None:
    h = H(*Kind, length=length)
    assert len(set(h.game.rounds)) == len(h.game.rounds) == int(length)
    two = H(Kind.FLAG, Kind.MAP, length=length).game.rounds
    assert len(two) == int(length)
    assert set(two) == {Kind.FLAG, Kind.MAP}


def test_a_whole_game() -> None:
    h = H(*Kind, length="3")
    intros = 1
    while h.game.phase is not Phase.GAMEOVER:
        if h.game.phase is Phase.QUESTION and not h.q.points:
            q = h.q
            if q.kind is Kind.FIND:
                h.act("a", "tap", code=q.country.code)
            else:
                h.act("a", "guess", text=q.answer)
        before = h.game.phase
        h.scheduler.run_next()
        intros += h.game.phase is Phase.INTRO and before is not Phase.INTRO
        for view in (h.game.display_view(), h.game.player_view("a")):
            json.dumps(view)
    assert intros == 3
    assert h.game.scores == {"a": 9 * (POINTS[0] + FIRST_BONUS), "b": 0}
    assert h.game.display_view()["winners"] == ["a"]
    assert len(h.storage["used"]) == 9
