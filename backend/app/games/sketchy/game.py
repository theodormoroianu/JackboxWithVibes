"""Sketchy: everyone draws a secret prompt, then the others make up titles for each
drawing and try to spot the real one."""

from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from enum import StrEnum
from functools import cache
from pathlib import Path
from typing import ClassVar, Literal

from pydantic import BaseModel, ValidationError, field_validator

from app.games.base import (
    MAX_PLAYERS,
    SPICY,
    CamelModel,
    Game,
    GameContext,
    GameError,
    GameInfo,
    GameOption,
    JsonDict,
    reading_time,
    spicy_count,
    spicy_option,
)
from app.games.fakeout.matching import same_answer

PROMPTS_PATH = Path(__file__).resolve().parents[3] / "data" / "games" / "sketchy.json"
TWO_ROUNDS = "twoRounds"
MAX_TITLE = 45
CANVAS = 1000
"""Drawings use a square canvas, CANVAS units wide, whatever the phone's size."""
INKS = 2
"""Ink 0 is black, ink 1 is the artist's own colour."""
SIZES = 2
MAX_STROKES = 400
MAX_POINTS = 8000
"""Across all strokes of one drawing (x, y pairs)."""
MIN_OPTIONS = 3
"""Pad with decoy titles when fewer were written."""

CORRECT_GUESS = 1000
ARTIST_PER_GUESS = 500
"""The artist earns this for every player who finds the real title."""
FOOLED = 500
NAILED = 1000
"""Writing the real title from the drawing alone."""


class Phase(StrEnum):
    INTRO = "intro"
    DRAW = "draw"
    WRITE = "write"
    GUESS = "guess"
    REVEAL = "reveal"
    SCORES = "scores"
    GAMEOVER = "gameover"


@dataclass(frozen=True)
class Timings:
    intro: float = 7
    draw: float = 90
    write: float = 45
    guess: float = 25
    reveal_step: float = 6
    reveal_tail: float = 5
    scores: float = 7


@dataclass(frozen=True)
class Prompt:
    text: str
    x_rated: bool = False


def load_prompts(path: Path = PROMPTS_PATH) -> tuple[Prompt, ...]:
    """A prompt is a plain string, or {"text": ..., "x-rated": true}."""
    with path.open(encoding="utf-8") as fh:
        data = json.load(fh)
    prompts: list[Prompt] = []
    for entry in data.get("prompts", []):
        if isinstance(entry, str):
            prompts.append(Prompt(entry))
        elif isinstance(entry, dict):
            prompts.append(Prompt(str(entry["text"]), bool(entry.get("x-rated", False))))
    if sum(not p.x_rated for p in prompts) < 16:
        raise ValueError("sketchy.json needs at least 16 clean prompts")
    return tuple(prompts)


@cache
def _default_prompts() -> tuple[Prompt, ...]:
    return load_prompts()


class Stroke(BaseModel):
    """One pen stroke: ink and size indexes plus flattened x, y points in canvas units."""

    ink: int
    size: int
    points: list[int]

    @field_validator("ink")
    @classmethod
    def _ink(cls, v: int) -> int:
        if not 0 <= v < INKS:
            raise ValueError("bad ink")
        return v

    @field_validator("size")
    @classmethod
    def _size(cls, v: int) -> int:
        if not 0 <= v < SIZES:
            raise ValueError("bad size")
        return v

    @field_validator("points")
    @classmethod
    def _points(cls, v: list[int]) -> list[int]:
        if len(v) < 2 or len(v) % 2:
            raise ValueError("bad points")
        return [min(CANVAS, max(0, p)) for p in v]


def parse_strokes(raw: object) -> list[Stroke]:
    if not isinstance(raw, list) or len(raw) > MAX_STROKES:
        raise GameError("That drawing is too big")
    try:
        strokes = [Stroke.model_validate(s) for s in raw]
    except ValidationError as exc:
        raise GameError("That drawing didn't come through") from exc
    if sum(len(s.points) for s in strokes) // 2 > MAX_POINTS:
        raise GameError("That drawing is too detailed")
    return strokes


@dataclass
class Drawing:
    artist: str
    prompt: Prompt
    strokes: list[Stroke] = field(default_factory=list)
    submitted: bool = False


@dataclass
class Option:
    id: str
    text: str
    authors: list[str]
    real: bool = False

    @property
    def decoy(self) -> bool:
        return not self.real and not self.authors


@dataclass
class Showing:
    """One drawing being titled, guessed and revealed."""

    drawing: Drawing
    titles: dict[str, str] = field(default_factory=dict)
    nailed: list[str] = field(default_factory=list)
    options: list[Option] = field(default_factory=list)
    guesses: dict[str, str] = field(default_factory=dict)
    points: dict[str, int] = field(default_factory=dict)

    def option(self, option_id: object) -> Option | None:
        return next((o for o in self.options if o.id == option_id), None)


# ---------------------------------------------------------------- views
class StrokeView(CamelModel):
    ink: int
    size: int
    points: list[int]


class OptionView(CamelModel):
    id: str
    text: str


class RevealOption(CamelModel):
    id: str
    text: str
    authors: list[str]
    guessers: list[str]
    real: bool
    decoy: bool


class ScoreLine(CamelModel):
    id: str
    score: int
    delta: int


class DisplayView(CamelModel):
    game_id: Literal["sketchy"] = "sketchy"
    phase: Phase
    phase_started_at: int
    deadline: int | None
    round_number: int
    round_count: int
    drawing_number: int
    drawing_count: int
    artist_id: str | None
    strokes: list[StrokeView]
    options: list[OptionView]
    reveal: list[RevealOption]
    """Titles somebody voted for (fewest votes first), then the real one last."""
    reveal_step_ms: int
    nailed: list[str]
    points: dict[str, int]
    multiplier: int
    done: list[str]
    waiting_on: list[str]
    scores: list[ScoreLine]
    winners: list[str]
    spicy: bool


class PlayerView(CamelModel):
    game_id: Literal["sketchy"] = "sketchy"
    phase: Phase
    deadline: int | None
    round_number: int
    round_count: int
    prompt: str | None
    """Your secret prompt, while drawing."""
    draft: list[StrokeView]
    """What you've drawn so far, so a reload doesn't lose it."""
    submitted: bool
    is_artist: bool
    wrote: bool
    nailed: bool
    can_guess: bool
    options: list[OptionView]
    guessed: str | None
    score: int
    delta: int
    rank: int


class SketchyGame(Game):
    info: ClassVar[GameInfo] = GameInfo(
        id="sketchy",
        title="Sketchy",
        tagline="Bad drawings, good lies.",
        min_players=3,
        max_players=MAX_PLAYERS,
        options=[
            GameOption(id=TWO_ROUNDS, label="2 rounds"),
            spicy_option(),
        ],
    )

    def __init__(
        self,
        ctx: GameContext,
        prompts: tuple[Prompt, ...] | None = None,
        timings: Timings | None = None,
    ) -> None:
        super().__init__(ctx)
        self.timings = timings or Timings()
        self.spicy = bool(ctx.options.get(SPICY, False))
        all_prompts = prompts or _default_prompts()
        self.prompts = all_prompts if self.spicy else tuple(p for p in all_prompts if not p.x_rated)
        self.players = list(ctx.player_ids)
        self.round_count = 2 if ctx.options.get(TWO_ROUNDS, False) else 1
        self.round = 0
        self.phase = Phase.INTRO
        self.phase_started_at = ctx.scheduler.now()
        self.drawings: dict[str, Drawing] = {}
        self.queue: list[Drawing] = []
        """This round's finished drawings, in showing order."""
        self.shown = 0
        self.showing: Showing | None = None
        self.scores: dict[str, int] = dict.fromkeys(self.players, 0)
        self.deltas: dict[str, int] = dict.fromkeys(self.players, 0)
        used = ctx.storage.setdefault("used_prompts", set())
        assert isinstance(used, set)
        self.used: set[str] = used

    # ------------------------------------------------------------ helpers
    @property
    def finished(self) -> bool:
        return self.phase is Phase.GAMEOVER

    @property
    def multiplier(self) -> int:
        return self.round + 1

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

    def _require(self, *phases: Phase) -> None:
        if self.phase not in phases:
            raise GameError("Not right now!")

    def _fresh(self, pool: list[Prompt], count: int) -> list[Prompt]:
        fresh = [p for p in pool if p.text not in self.used]
        if len(fresh) < count:
            self.used.difference_update(p.text for p in pool)
            fresh = list(pool)
        self.ctx.rng.shuffle(fresh)
        return fresh[:count]

    def _deal(self) -> list[Prompt]:
        """One prompt per player; with 18+ on, half of them are 18+."""
        count = len(self.players)
        dirty = [p for p in self.prompts if p.x_rated]
        clean = [p for p in self.prompts if not p.x_rated]
        n_dirty = min(spicy_count(count, self.ctx.rng), len(dirty)) if self.spicy else 0
        dealt = self._fresh(dirty, n_dirty) + self._fresh(clean, count - n_dirty)
        self.ctx.rng.shuffle(dealt)
        self.used.update(p.text for p in dealt)
        return dealt

    def _decoys(self, count: int, avoid: list[str]) -> list[str]:
        """House titles for when too few were written: prompts nobody drew this game."""
        dealt = {d.prompt.text for d in self.drawings.values()}
        pool = [
            p.text
            for p in self.prompts
            if p.text not in dealt and not any(same_answer(p.text, a) for a in avoid)
        ]
        self.ctx.rng.shuffle(pool)
        return pool[:count]

    def guessers(self) -> list[str]:
        s = self.showing
        if s is None:
            return []
        return [p for p in self.players if p != s.drawing.artist and p not in s.nailed]

    def _can_guess(self, pid: str) -> bool:
        s = self.showing
        return (
            s is not None
            and pid in self.guessers()
            and any(pid not in o.authors for o in s.options)
        )

    def _writers(self) -> list[str]:
        s = self.showing
        return [p for p in self.players if s is not None and p != s.drawing.artist]

    # ------------------------------------------------------------ flow
    def start(self) -> None:
        self._start_round()

    def _start_round(self) -> None:
        self.deltas = dict.fromkeys(self.players, 0)
        self.showing = None
        self.drawings = {
            pid: Drawing(artist=pid, prompt=prompt)
            for pid, prompt in zip(self.players, self._deal(), strict=True)
        }
        self._enter(Phase.INTRO, self.timings.intro, self._start_drawing)

    def _start_drawing(self) -> None:
        self._enter(Phase.DRAW, self.timings.draw, self._finish_drawing)

    def _finish_drawing(self) -> None:
        self.queue = [d for d in self.drawings.values() if d.strokes]
        self.ctx.rng.shuffle(self.queue)
        self.shown = 0
        self._next_drawing()

    def _next_drawing(self) -> None:
        if self.shown >= len(self.queue):
            self._enter(Phase.SCORES, self.timings.scores, self._advance)
            return
        self.showing = Showing(drawing=self.queue[self.shown])
        self.shown += 1
        self._enter(Phase.WRITE, self.timings.write, self._finish_writing)

    def _finish_writing(self) -> None:
        s = self.showing
        assert s is not None
        truth = s.drawing.prompt.text
        options = [Option(id="", text=truth, authors=[s.drawing.artist], real=True)]
        for pid, text in s.titles.items():
            twin = next((o for o in options[1:] if same_answer(o.text, text)), None)
            if twin is not None:
                twin.authors.append(pid)
            else:
                options.append(Option(id="", text=text, authors=[pid]))
        missing = MIN_OPTIONS - len(options)
        if missing > 0:
            avoid = [o.text for o in options]
            options += [Option(id="", text=t, authors=[]) for t in self._decoys(missing, avoid)]
        self.ctx.rng.shuffle(options)
        for i, option in enumerate(options):
            option.id = f"r{self.round}d{self.shown}o{i}"
        s.options = options
        if not any(self._can_guess(p) for p in self.players):
            self._score()
            return
        self._enter(Phase.GUESS, reading_time(self.timings.guess, len(options)), self._score)

    def _score(self) -> None:
        s = self.showing
        assert s is not None
        artist = s.drawing.artist
        points = dict.fromkeys(self.players, 0)
        for pid in s.nailed:
            points[pid] += NAILED
            points[artist] += ARTIST_PER_GUESS
        for guesser, option_id in s.guesses.items():
            option = s.option(option_id)
            if option is None:
                continue
            if option.real:
                points[guesser] += CORRECT_GUESS
                points[artist] += ARTIST_PER_GUESS
            else:
                for author in option.authors:
                    points[author] += FOOLED
        s.points = {p: v * self.multiplier for p, v in points.items() if v}
        for pid, pts in s.points.items():
            self.scores[pid] += pts
            self.deltas[pid] += pts
        steps = len(self._reveal())
        duration = steps * self.timings.reveal_step + self.timings.reveal_tail
        self._enter(Phase.REVEAL, duration, self._next_drawing)

    def _advance(self) -> None:
        if self.round + 1 < self.round_count:
            self.round += 1
            self._start_round()
        else:
            self._enter(Phase.GAMEOVER)

    # ------------------------------------------------------------ actions
    def handle_player_action(self, player_id: str, action: JsonDict) -> None:
        if player_id not in self.scores:
            raise GameError("You are not in this game")
        match action.get("type"):
            case "sketch":
                self._act_sketch(player_id, action.get("strokes"), action.get("done"))
            case "title":
                self._act_title(player_id, action.get("text"))
            case "guess":
                self._act_guess(player_id, action.get("optionId"))
            case _:
                raise GameError("Unknown action")

    def _act_sketch(self, pid: str, strokes: object, done: object) -> None:
        self._require(Phase.DRAW)
        drawing = self.drawings.get(pid)
        if drawing is None:
            raise GameError("You have nothing to draw")
        if drawing.submitted:
            raise GameError("You already sent your drawing")
        parsed = parse_strokes(strokes)
        if done is True and not parsed:
            raise GameError("Draw something first!")
        drawing.strokes = parsed
        if done is not True:
            return  # just a draft, kept in case the timer runs out
        drawing.submitted = True
        self.ctx.notify()
        if all(d.submitted for d in self.drawings.values()):
            self._finish_drawing()

    def _act_title(self, pid: str, text: object) -> None:
        self._require(Phase.WRITE)
        s = self.showing
        assert s is not None
        if pid == s.drawing.artist:
            raise GameError("That's your own drawing!")
        if pid in s.titles or pid in s.nailed:
            raise GameError("You already wrote a title")
        if not isinstance(text, str) or not text.strip():
            raise GameError("Type something!")
        clean = " ".join(text.split())[:MAX_TITLE]
        if same_answer(clean, s.drawing.prompt.text):
            s.nailed.append(pid)
        else:
            s.titles[pid] = clean
        self.ctx.notify()
        if all(p in s.titles or p in s.nailed for p in self._writers()):
            self._finish_writing()

    def _act_guess(self, pid: str, option_id: object) -> None:
        self._require(Phase.GUESS)
        s = self.showing
        assert s is not None
        if not self._can_guess(pid):
            raise GameError("You don't guess this time")
        if pid in s.guesses:
            raise GameError("You already guessed")
        option = s.option(option_id)
        if option is None:
            raise GameError("Unknown title")
        if pid in option.authors:
            raise GameError("That's your own title!")
        s.guesses[pid] = option.id
        self.ctx.notify()
        if all(p in s.guesses for p in self.players if self._can_guess(p)):
            self._score()

    def handle_display_action(self, action: JsonDict) -> None:
        if action.get("type") != "skip":
            raise GameError("Unknown action")
        match self.phase:
            case Phase.INTRO:
                self._start_drawing()
            case Phase.DRAW:
                self._finish_drawing()
            case Phase.WRITE:
                self._finish_writing()
            case Phase.GUESS:
                self._score()
            case Phase.REVEAL:
                self._next_drawing()
            case Phase.SCORES:
                self._advance()
            case Phase.GAMEOVER:
                pass

    # ------------------------------------------------------------ views
    def _done(self) -> list[str]:
        s = self.showing
        if self.phase is Phase.DRAW:
            return [p for p, d in self.drawings.items() if d.submitted]
        if self.phase is Phase.WRITE and s is not None:
            return [p for p in self._writers() if p in s.titles or p in s.nailed]
        if self.phase is Phase.GUESS and s is not None:
            return list(s.guesses)
        return []

    def _waiting_on(self) -> list[str]:
        if self.phase is Phase.DRAW:
            return list(self.players)
        if self.phase is Phase.WRITE:
            return self._writers()
        if self.phase is Phase.GUESS:
            return [p for p in self.players if self._can_guess(p)]
        return []

    def _score_lines(self) -> list[ScoreLine]:
        lines = [ScoreLine(id=p, score=self.scores[p], delta=self.deltas[p]) for p in self.players]
        return sorted(lines, key=lambda s: -s.score)

    def _option_views(self, exclude: str | None = None) -> list[OptionView]:
        if self.showing is None:
            return []
        return [
            OptionView(id=o.id, text=o.text)
            for o in self.showing.options
            if exclude is None or exclude not in o.authors
        ]

    def _reveal(self) -> list[RevealOption]:
        s = self.showing
        if s is None:
            return []
        cards = [
            RevealOption(
                id=o.id,
                text=o.text,
                authors=o.authors if not o.real else [],
                guessers=[g for g, oid in s.guesses.items() if oid == o.id],
                real=o.real,
                decoy=o.decoy,
            )
            for o in s.options
        ]
        fakes = sorted(
            (c for c in cards if not c.real and c.guessers), key=lambda c: len(c.guessers)
        )
        return fakes + [c for c in cards if c.real]

    @staticmethod
    def _strokes(strokes: list[Stroke]) -> list[StrokeView]:
        return [StrokeView(ink=s.ink, size=s.size, points=s.points) for s in strokes]

    def display_view(self) -> JsonDict:
        s = self.showing
        showing = s is not None and self.phase in (Phase.WRITE, Phase.GUESS, Phase.REVEAL)
        revealed = s is not None and self.phase is Phase.REVEAL
        best = max(self.scores.values(), default=0)
        return DisplayView(
            phase=self.phase,
            phase_started_at=int(self.phase_started_at * 1000),
            deadline=self.deadline_ms(),
            round_number=self.round + 1,
            round_count=self.round_count,
            drawing_number=self.shown,
            drawing_count=len(self.queue),
            artist_id=s.drawing.artist if s is not None and showing else None,
            strokes=self._strokes(s.drawing.strokes) if s is not None and showing else [],
            options=self._option_views() if self.phase is Phase.GUESS else [],
            reveal=self._reveal() if revealed else [],
            reveal_step_ms=int(self.timings.reveal_step * 1000),
            nailed=s.nailed if s is not None and revealed else [],
            points=s.points if s is not None and revealed else {},
            multiplier=self.multiplier,
            done=self._done(),
            waiting_on=self._waiting_on(),
            scores=self._score_lines(),
            winners=[p for p in self.players if self.scores[p] == best] if self.finished else [],
            spicy=self.spicy,
        ).dump()

    def player_view(self, player_id: str) -> JsonDict:
        s = self.showing
        lines = self._score_lines()
        rank = next((i + 1 for i, line in enumerate(lines) if line.id == player_id), 0)
        drawing = self.drawings.get(player_id)
        drawing_now = self.phase is Phase.DRAW and drawing is not None
        can_guess = self.phase is Phase.GUESS and self._can_guess(player_id)
        return PlayerView(
            phase=self.phase,
            deadline=self.deadline_ms(),
            round_number=self.round + 1,
            round_count=self.round_count,
            prompt=drawing.prompt.text if drawing is not None and drawing_now else None,
            draft=self._strokes(drawing.strokes)
            if drawing is not None and drawing_now and not drawing.submitted
            else [],
            submitted=drawing is not None and drawing.submitted,
            is_artist=s is not None and s.drawing.artist == player_id,
            wrote=s is not None and player_id in s.titles,
            nailed=s is not None and player_id in s.nailed,
            can_guess=can_guess,
            options=self._option_views(exclude=player_id) if can_guess else [],
            guessed=s.guesses.get(player_id) if s is not None else None,
            score=self.scores.get(player_id, 0),
            delta=self.deltas.get(player_id, 0),
            rank=rank,
        ).dump()
