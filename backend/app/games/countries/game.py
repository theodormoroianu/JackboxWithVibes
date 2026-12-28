"""Borderline: a geography game in rounds. Each round asks for countries in another way
(find it on the map, name the outline, the flag, the capital...). Hints appear one after the
other, and every hint makes the answer worth less."""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass, field
from enum import StrEnum
from typing import ClassVar, Literal

from pydantic import Field

from app.games.base import (
    MAX_PLAYERS,
    CamelModel,
    Game,
    GameContext,
    GameError,
    GameInfo,
    GameOption,
    JsonDict,
    OptionChoice,
    language_option,
)
from app.games.countries.atlas import (
    CONTINENTS,
    GAME_ID,
    Atlas,
    Country,
    default_atlas,
    key,
)

ROUNDS = "rounds"
LENGTH = "length"
LEVEL = "level"
WHERE = "continents"
LENGTHS = ("3", "5", "7")
DEFAULT_LENGTH = "5"
QUESTIONS_PER_ROUND = 3

POINTS = (1000, 800, 600, 400, 200)
"""What an answer is worth after 0, 1, 2... hints."""
FIRST_BONUS = 100
MISS_COST = 200
"""Every wrong tap on the map..."""
MAP_TRIES = 3
MIN_POINTS = 100
"""...but a right answer is always worth something."""
CHOICES = 4
MAX_GUESS_LENGTH = 60


class Kind(StrEnum):
    FIND = "find"
    OUTLINE = "outline"
    MAP = "map"
    NEIGHBOURS = "neighbours"
    FLAG = "flag"
    CAPITAL = "capital"
    CAPITAL_OF = "capital_of"


TITLES = {
    Kind.FIND: "Find it on the map",
    Kind.OUTLINE: "Outlines",
    Kind.MAP: "Where are we?",
    Kind.NEIGHBOURS: "Meet the neighbours",
    Kind.FLAG: "Flags",
    Kind.CAPITAL: "Capital cities",
    Kind.CAPITAL_OF: "Capital of what?",
}
PROMPTS = {
    Kind.FIND: "Where is this country?",
    Kind.OUTLINE: "Which country has this shape?",
    Kind.MAP: "Which country is marked on the map?",
    Kind.NEIGHBOURS: "Which country borders exactly these?",
    Kind.FLAG: "Whose flag is this?",
    Kind.CAPITAL: "What is the capital of this country?",
    Kind.CAPITAL_OF: "Which country has this capital?",
}
SAME_FLAG = {"TD", "MC"}
"""Never asked by flag: too close to those of Romania and Indonesia."""


class Phase(StrEnum):
    INTRO = "intro"
    QUESTION = "question"
    REVEAL = "reveal"
    SCORES = "scores"
    GAMEOVER = "gameover"


@dataclass(frozen=True)
class Timings:
    intro: float = 7
    first: float = 25
    """Until the first hint."""
    hint: float = 15
    """Between hints."""
    last: float = 20
    """After the last hint."""
    reveal: float = 9
    scores: float = 6


# ------------------------------------------------------------------ views
class OutlineView(CamelModel):
    d: str
    w: int
    h: int


class MapView(CamelModel):
    path: str
    view: tuple[int, int, int, int]
    spot: tuple[float, float]
    dot: bool


class CircleView(CamelModel):
    x: float
    y: float
    r: float


ClueKind = Literal[
    "name",
    "capital",
    "outline",
    "map",
    "neighbours",
    "flag",
    "region",
    "letters",
    "circle",
    "choices",
]


class Clue(CamelModel):
    """One thing the players get to see; `kind` says which field is filled in."""

    kind: ClueKind
    text: str | None = None
    note: str | None = None
    items: list[str] = Field(default_factory=list)
    outline: OutlineView | None = None
    map: MapView | None = None
    flag: str | None = None
    circle: CircleView | None = None


PICTURES: frozenset[ClueKind] = frozenset({"outline", "map", "flag"})
"""Only on the TV; phones get the rest."""


class AnswerView(CamelModel):
    name: str
    capital: str | None
    region: str
    people: str
    flag: str
    map: MapView


class Miss(CamelModel):
    text: str
    code: str | None = None
    """The country it stands for, if it's one."""


class PinView(CamelModel):
    """A wrong tap on the map, shown at the reveal."""

    player_id: str
    x: float
    y: float


class RevealView(CamelModel):
    answer: AnswerView
    points: dict[str, int]
    misses: dict[str, list[str]]
    pins: list[PinView]


class ScoreLine(CamelModel):
    id: str
    score: int
    delta: int


class DisplayView(CamelModel):
    game_id: Literal["countries"] = "countries"
    phase: Phase
    phase_started_at: int
    deadline: int | None
    round_number: int
    round_count: int
    round_kind: Kind
    round_title: str
    number: int
    count: int
    """Questions in this round."""
    prompt: str | None
    clues: list[Clue]
    worth: int
    hints_left: int
    solved: list[str]
    out: list[str]
    reveal: RevealView | None
    scores: list[ScoreLine]
    winners: list[str]


class PlayerView(CamelModel):
    game_id: Literal["countries"] = "countries"
    phase: Phase
    deadline: int | None
    round_number: int
    round_count: int
    round_kind: Kind
    round_title: str
    number: int
    count: int
    question_id: int
    """Changes with every question, so the phone knows to start afresh."""
    prompt: str | None
    clues: list[Clue]
    """Without the pictures: those are on the TV."""
    input: Literal["text", "choices", "map"] | None
    worth: int
    hints_left: int
    wants_hint: bool
    solved: bool
    out: bool
    points: int
    misses: list[Miss]
    tries_left: int | None
    answer: str | None
    score: int
    rank: int


# ------------------------------------------------------------------ state
@dataclass
class Question:
    id: int
    kind: Kind
    country: Country
    given: list[Clue]
    hints: list[Clue]
    choices: list[Country]
    """The options of the last hint, if it has any."""
    shown: int = 0
    """How many hints are out."""
    points: dict[str, int] = field(default_factory=dict)
    """Who got it, in order."""
    out: list[str] = field(default_factory=list)
    misses: dict[str, list[Miss]] = field(default_factory=dict)
    wants_hint: set[str] = field(default_factory=set)

    @property
    def answer(self) -> str:
        c = self.country
        return c.capitals[0] if self.kind is Kind.CAPITAL else c.name

    @property
    def choosing(self) -> bool:
        return bool(self.choices) and self.shown == len(self.hints)

    @property
    def clues(self) -> list[Clue]:
        clues = [*self.given, *self.hints[: self.shown]]
        letters = [c for c in clues if c.kind == "letters"]
        return [c for c in clues if c.kind != "letters" or c is letters[-1]]


def letter_hints(answer: str, shares: tuple[float, ...], order: list[int]) -> list[Clue]:
    """The answer with most letters hidden ("R _ _ a _ i _"), a few more shown each time.
    `order` is a shuffled range(len(answer)); the first letter always comes first."""
    letters = [i for i in [0, *(i for i in order if i)] if answer[i].isalpha()]
    hints = []
    for share in shares:
        count = min(max(1, math.floor(len(letters) * share)), max(1, len(letters) - 2))
        shown = set(letters[:count])
        text = "".join(ch if not ch.isalpha() or i in shown else "_" for i, ch in enumerate(answer))
        hints.append(Clue(kind="letters", text=text))
    return hints


def countries_options() -> list[GameOption]:
    def labels(names: dict[str, str]) -> list[OptionChoice]:
        return [OptionChoice(value=value, label=label) for value, label in names.items()]

    return [
        GameOption(
            id=ROUNDS,
            label="Kinds of rounds",
            kind="multi",
            choices=labels({k.value: title for k, title in TITLES.items()}),
            default=[k.value for k in Kind],
        ),
        GameOption(
            id=LENGTH,
            label="Rounds",
            description=f"{QUESTIONS_PER_ROUND} questions each",
            kind="choice",
            choices=labels({n: n for n in LENGTHS}),
            default=DEFAULT_LENGTH,
        ),
        GameOption(
            id=LEVEL,
            label="Difficulty",
            description="How well known the countries are",
            kind="choice",
            choices=labels({"easy": "Easy", "medium": "Medium", "hard": "Hard"}),
            default="easy",
        ),
        GameOption(
            id=WHERE,
            label="Continents",
            kind="multi",
            choices=labels(CONTINENTS),
            default=list(CONTINENTS),
        ),
        language_option(),
    ]


LEVELS = {"easy": {1}, "medium": {1, 2}, "hard": {2, 3}}


# ------------------------------------------------------------------ game
class CountriesGame(Game):
    info: ClassVar[GameInfo] = GameInfo(
        id=GAME_ID,
        title="Borderline",
        tagline="Outlines, flags, capitals, maps: which country is it?",
        min_players=2,
        max_players=MAX_PLAYERS,
        options=countries_options(),
    )

    def __init__(
        self,
        ctx: GameContext,
        atlas: Atlas | None = None,
        timings: Timings | None = None,
    ) -> None:
        super().__init__(ctx)
        self.atlas = atlas or default_atlas()
        self.timings = timings or Timings()
        self.players = list(ctx.player_ids)
        chosen = ctx.options.get(ROUNDS)
        wanted = set(chosen) if isinstance(chosen, list) and chosen else set(Kind)
        where = ctx.options.get(WHERE)
        self.continents = set(where) if isinstance(where, list) and where else set(CONTINENTS)
        self.levels = LEVELS.get(str(ctx.options.get(LEVEL)), LEVELS["easy"])
        length = ctx.options.get(LENGTH)
        count = int(length) if length in LENGTHS else int(DEFAULT_LENGTH)
        self.rounds = self._pick_rounds([k for k in Kind if k in wanted], count)
        self.round_index = 0
        self.number = 0
        """Of the question within the round, from 1."""
        self.asked = 0
        self.question: Question | None = None
        self.seen: set[str] = set()
        """Countries asked for in this game."""
        used = ctx.storage.setdefault("used", set())
        assert isinstance(used, set)
        self.used: set[tuple[str, str]] = used
        """(kind, country) asked in this room."""
        self.phase = Phase.INTRO
        self.phase_started_at = ctx.scheduler.now()
        self.scores: dict[str, int] = dict.fromkeys(self.players, 0)
        self.deltas: dict[str, int] = dict.fromkeys(self.players, 0)

    # ------------------------------------------------------------ helpers
    @property
    def finished(self) -> bool:
        return self.phase is Phase.GAMEOVER

    @property
    def kind(self) -> Kind:
        return self.rounds[self.round_index]

    def _enter(
        self,
        phase: Phase,
        seconds: float | None = None,
        on_timeout: Callable[[], None] | None = None,
    ) -> None:
        self.phase = phase
        self.phase_started_at = self.ctx.scheduler.now()
        self.clear_timer()
        if seconds is not None and on_timeout is not None:
            self.set_timer(seconds, on_timeout)
        self.ctx.notify()

    def _pick_rounds(self, kinds: list[Kind], count: int) -> list[Kind]:
        """All different, until every chosen kind had its turn."""
        rounds: list[Kind] = []
        while len(rounds) < count:
            batch = list(kinds)
            self.ctx.rng.shuffle(batch)
            if rounds and len(batch) > 1 and batch[0] is rounds[-1]:
                batch.append(batch.pop(0))
            rounds += batch
        return rounds[:count]

    def _can_ask(self, kind: Kind, c: Country) -> bool:
        match kind:
            case Kind.OUTLINE:
                return c.outline is not None
            case Kind.NEIGHBOURS:
                return c.code in self.atlas.unique_borders
            case Kind.FLAG:
                return c.code not in SAME_FLAG
            case Kind.CAPITAL | Kind.CAPITAL_OF:
                # "Mexico City" gives Mexico away, and the other way round.
                return bool(c.capitals) and key(c.name) not in key(c.capitals[0])
            case _:
                return True

    def _pick_country(self, kind: Kind) -> Country:
        """One of the chosen continents and level that hasn't been asked yet. If they run
        out, the level gives way first, then countries come back."""
        pool = [
            c
            for c in self.atlas.countries
            if c.continent in self.continents and self._can_ask(kind, c)
        ]
        self.ctx.rng.shuffle(pool)
        return min(
            pool,
            key=lambda c: (
                c.code in self.seen,
                (kind.value, c.code) in self.used,
                min(abs(c.level - level) for level in self.levels),
            ),
        )

    def _pick_choices(self, kind: Kind, right: Country) -> list[Country]:
        """The right one and three lookalikes, from the same part of the world if possible."""
        others = [
            c
            for c in self.atlas.countries
            if c is not right
            and (c.capitals or kind is not Kind.CAPITAL)
            # The neighbours are on the screen, so they'd be no choice at all.
            and not (kind is Kind.NEIGHBOURS and c.name in right.neighbours)
        ]
        self.ctx.rng.shuffle(others)
        others.sort(
            key=lambda c: (
                c.continent != right.continent,
                (c.region != right.region) + abs(c.level - right.level),
            )
        )
        choices = [right, *others[: CHOICES - 1]]
        self.ctx.rng.shuffle(choices)
        return choices

    # ------------------------------------------------------------ clues
    @staticmethod
    def _map(c: Country) -> MapView:
        return MapView(path=c.path, view=c.view, spot=c.spot, dot=c.dot)

    def _circle(self, c: Country) -> CircleView:
        """An area of the map with the country somewhere in it."""
        rng = self.ctx.rng
        r = max(150.0, c.view[2] * 0.3)
        angle, away = rng.uniform(0, math.tau), rng.uniform(0, 0.6) * r
        x, y = c.spot
        return CircleView(
            x=round(x + away * math.cos(angle)), y=round(y + away * math.sin(angle)), r=round(r)
        )

    def _make_question(self, kind: Kind, c: Country) -> Question:
        flag = Clue(kind="flag", flag=c.flag)
        name = Clue(kind="name", text=c.name)
        region = Clue(kind="region", text=c.region, note=c.people)
        on_map = Clue(kind="map", map=self._map(c))
        neighbours = Clue(kind="neighbours", items=list(c.neighbours))
        shape = (
            Clue(kind="outline", outline=OutlineView(**c.outline.model_dump()))
            if c.outline
            else flag
        )
        choices = self._pick_choices(kind, c) if kind is not Kind.FIND else []
        capital = kind is Kind.CAPITAL
        answer = c.capitals[0] if capital else c.name
        order = list(range(len(answer)))
        self.ctx.rng.shuffle(order)
        letters = letter_hints(answer, (0.01, 0.35, 0.6) if capital else (0.35,), order)
        options = Clue(
            kind="choices", items=[o.capitals[0] if capital else o.name for o in choices]
        )
        given, hints = {
            Kind.FIND: ([name], [region, neighbours, Clue(kind="circle", circle=self._circle(c))]),
            Kind.OUTLINE: ([shape], [region, on_map, *letters, options]),
            Kind.MAP: ([on_map], [flag, region, *letters, options]),
            Kind.NEIGHBOURS: ([neighbours], [shape, flag, *letters, options]),
            Kind.FLAG: ([flag], [region, on_map, *letters, options]),
            Kind.CAPITAL: ([name, flag], [*letters, options]),
            Kind.CAPITAL_OF: (
                [Clue(kind="capital", text=c.capitals[0] if c.capitals else None)],
                [region, shape, *letters, options],
            ),
        }[kind]
        self.asked += 1
        return Question(
            id=self.asked, kind=kind, country=c, given=given, hints=hints, choices=choices
        )

    # ------------------------------------------------------------ flow
    def start(self) -> None:
        self._start_round()

    def _start_round(self) -> None:
        self.question = None
        self.number = 0
        self.deltas = dict.fromkeys(self.players, 0)
        self._enter(Phase.INTRO, self.timings.intro, self._next_question)

    def _next_question(self) -> None:
        self.number += 1
        country = self._pick_country(self.kind)
        self.seen.add(country.code)
        spot = (self.kind.value, country.code)
        if spot in self.used:  # everything has been asked: start over
            self.used.difference_update({u for u in self.used if u[0] == spot[0]})
        self.used.add(spot)
        self.question = self._make_question(self.kind, country)
        self._enter(Phase.QUESTION, self.timings.first, self._next_hint)

    def _next_hint(self) -> None:
        q = self.question
        assert q is not None
        if q.shown >= len(q.hints):
            self._reveal()
            return
        q.shown += 1
        q.wants_hint.clear()
        last = q.shown == len(q.hints)
        self.set_timer(self.timings.last if last else self.timings.hint, self._next_hint)
        self.ctx.notify()

    def _reveal(self) -> None:
        self._enter(Phase.REVEAL, self.timings.reveal, self._after_reveal)

    def _after_reveal(self) -> None:
        if self.number < QUESTIONS_PER_ROUND:
            self._next_question()
        else:
            self._enter(Phase.SCORES, self.timings.scores, self._after_scores)

    def _after_scores(self) -> None:
        if self.round_index + 1 < len(self.rounds):
            self.round_index += 1
            self._start_round()
        else:
            self._enter(Phase.GAMEOVER)

    # ------------------------------------------------------------ actions
    def handle_player_action(self, player_id: str, action: JsonDict) -> None:
        if player_id not in self.scores:
            raise GameError("You are not in this game")
        kind = action.get("type")
        if kind not in ("guess", "choose", "tap", "hint"):
            raise GameError("Unknown action")
        q = self.question
        if self.phase is not Phase.QUESTION or q is None:
            raise GameError("Not right now!")
        if action.get("questionId") != q.id:
            raise GameError("Too late, that was the last question")
        if player_id in q.points or player_id in q.out:
            raise GameError("You already answered")
        match kind:
            case "guess":
                self._act_guess(q, player_id, action.get("text"))
            case "choose":
                self._act_choose(q, player_id, action.get("index"))
            case "tap":
                self._act_tap(q, player_id, action.get("code"))
            case _:
                self._act_hint(q, player_id)
        self._move_on(q)

    def _act_guess(self, q: Question, pid: str, text: object) -> None:
        if q.kind is Kind.FIND:
            raise GameError("Tap the country on the map")
        if q.choosing:
            raise GameError("Pick one of the four")
        if not isinstance(text, str) or not text.strip():
            raise GameError("Type an answer first")
        text = text.strip()[:MAX_GUESS_LENGTH]
        names = self.atlas.capitals if q.kind is Kind.CAPITAL else self.atlas.names
        found = names.find(text)
        if q.country.code in found:
            self._solve(q, pid)
            return
        if not found and q.kind is not Kind.CAPITAL:
            raise GameError("That's no country we know. Check the spelling!")
        # Say how a typo was understood ("Slovakia"), but keep a city as it was typed.
        code = next(iter(found)) if len(found) == 1 and q.kind is not Kind.CAPITAL else None
        name = self.atlas.by_code[code].name if code else text
        self._miss(q, pid, Miss(text=name, code=code))

    def _act_choose(self, q: Question, pid: str, index: object) -> None:
        if not q.choosing:
            raise GameError("Not right now!")
        if type(index) is not int or not 0 <= index < len(q.choices):
            raise GameError("Pick one of the four")
        picked = q.choices[index]
        if picked is q.country:
            self._solve(q, pid)
            return
        name = picked.capitals[0] if q.kind is Kind.CAPITAL else picked.name
        self._miss(q, pid, Miss(text=name, code=picked.code))
        q.out.append(pid)

    def _act_tap(self, q: Question, pid: str, code: object) -> None:
        if q.kind is not Kind.FIND:
            raise GameError("Not right now!")
        country = self.atlas.by_code.get(code) if isinstance(code, str) else None
        if country is None:
            raise GameError("Tap a country")
        if country is q.country:
            self._solve(q, pid)
            return
        misses = q.misses.get(pid, [])
        if any(m.code == country.code for m in misses):
            raise GameError("You already tried that one")
        self._miss(q, pid, Miss(text=country.name, code=country.code))
        if len(q.misses[pid]) >= MAP_TRIES:
            q.out.append(pid)

    def _act_hint(self, q: Question, pid: str) -> None:
        if q.shown >= len(q.hints):
            raise GameError("There are no more hints")
        q.wants_hint.add(pid)

    def _worth(self, q: Question, pid: str | None = None) -> int:
        worth = POINTS[q.shown]
        if q.kind is Kind.FIND and pid is not None:
            worth -= MISS_COST * len(q.misses.get(pid, []))
        return max(worth, MIN_POINTS)

    def _solve(self, q: Question, pid: str) -> None:
        points = self._worth(q, pid) + (0 if q.points else FIRST_BONUS)
        q.points[pid] = points
        self.scores[pid] += points
        self.deltas[pid] += points

    @staticmethod
    def _miss(q: Question, pid: str, miss: Miss) -> None:
        q.misses.setdefault(pid, []).append(miss)

    def _move_on(self, q: Question) -> None:
        """End the question when everyone is done; show the next hint when everyone still
        guessing asked for it."""
        guessing = [p for p in self.players if p not in q.points and p not in q.out]
        if not guessing:
            self._reveal()
        elif all(p in q.wants_hint for p in guessing):
            self._next_hint()
        else:
            self.ctx.notify()

    def handle_display_action(self, action: JsonDict) -> None:
        if action.get("type") != "skip":
            raise GameError("Unknown action")
        match self.phase:
            case Phase.INTRO:
                self._next_question()
            case Phase.QUESTION:
                self._reveal()
            case Phase.REVEAL:
                self._after_reveal()
            case Phase.SCORES:
                self._after_scores()
            case Phase.GAMEOVER:
                pass

    # ------------------------------------------------------------ views
    def _score_lines(self) -> list[ScoreLine]:
        lines = [ScoreLine(id=p, score=self.scores[p], delta=self.deltas[p]) for p in self.players]
        return sorted(lines, key=lambda s: -s.score)

    def _reveal_view(self, q: Question) -> RevealView:
        c = q.country
        spots = [
            (pid, self.atlas.by_code[m.code].spot)
            for pid, misses in q.misses.items()
            for m in misses
            if q.kind is Kind.FIND and m.code
        ]
        return RevealView(
            answer=AnswerView(
                name=c.name,
                capital=c.capitals[0] if c.capitals else None,
                region=c.region,
                people=c.people,
                flag=c.flag,
                map=self._map(c),
            ),
            points=dict(q.points),
            misses={pid: [m.text for m in misses] for pid, misses in q.misses.items()},
            pins=[PinView(player_id=pid, x=x, y=y) for pid, (x, y) in spots],
        )

    def display_view(self) -> JsonDict:
        q = self.question if self.phase in (Phase.QUESTION, Phase.REVEAL) else None
        best = max(self.scores.values(), default=0)
        return DisplayView(
            phase=self.phase,
            phase_started_at=int(self.phase_started_at * 1000),
            deadline=self.deadline_ms(),
            round_number=self.round_index + 1,
            round_count=len(self.rounds),
            round_kind=self.kind,
            round_title=TITLES[self.kind],
            number=self.number,
            count=QUESTIONS_PER_ROUND,
            prompt=PROMPTS[q.kind] if q else None,
            clues=q.clues if q else [],
            worth=self._worth(q) if q else POINTS[0],
            hints_left=len(q.hints) - q.shown if q else 0,
            solved=list(q.points) if q else [],
            out=list(q.out) if q else [],
            reveal=self._reveal_view(q) if q and self.phase is Phase.REVEAL else None,
            scores=self._score_lines(),
            winners=[p for p in self.players if self.scores[p] == best] if self.finished else [],
        ).dump()

    def player_view(self, player_id: str) -> JsonDict:
        q = self.question if self.phase in (Phase.QUESTION, Phase.REVEAL) else None
        lines = self._score_lines()
        rank = next((i + 1 for i, s in enumerate(lines) if s.id == player_id), 0)
        solved = q is not None and player_id in q.points
        out = q is not None and player_id in q.out
        misses = q.misses.get(player_id, []) if q else []
        field_: Literal["text", "choices", "map"] | None = None
        if q and self.phase is Phase.QUESTION and not solved and not out:
            field_ = "map" if q.kind is Kind.FIND else "choices" if q.choosing else "text"
        return PlayerView(
            phase=self.phase,
            deadline=self.deadline_ms(),
            round_number=self.round_index + 1,
            round_count=len(self.rounds),
            round_kind=self.kind,
            round_title=TITLES[self.kind],
            number=self.number,
            count=QUESTIONS_PER_ROUND,
            question_id=q.id if q else 0,
            prompt=PROMPTS[q.kind] if q else None,
            clues=[c for c in q.clues if c.kind not in PICTURES] if q else [],
            input=field_,
            worth=self._worth(q, player_id) if q else POINTS[0],
            hints_left=len(q.hints) - q.shown if q else 0,
            wants_hint=q is not None and player_id in q.wants_hint,
            solved=solved,
            out=out,
            points=q.points.get(player_id, 0) if q else 0,
            misses=misses,
            tries_left=MAP_TRIES - len(misses) if q and q.kind is Kind.FIND else None,
            answer=q.answer if q and self.phase is Phase.REVEAL else None,
            score=self.scores.get(player_id, 0),
            rank=rank,
        ).dump()
