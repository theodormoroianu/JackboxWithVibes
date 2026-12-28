"""Impostor: everyone knows the secret place except one player. Find them before they find it."""

from __future__ import annotations

import json
import re
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field
from enum import StrEnum
from functools import cache
from pathlib import Path
from typing import ClassVar, Literal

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
    OptionChoice,
    language_option,
    spicy_count,
    spicy_option,
)

PLACES_PATH = Path(__file__).resolve().parents[3] / "data" / "games" / "impostor.json"
ART_DIR = Path(__file__).resolve().parents[4] / "art" / "places"
"""Photos from scripts/get_places.py, named after the place's slug."""
GRID_SIZES = {"3x4": 12, "4x4": 16, "5x4": 20}
"""Places shown per "grid" option value; 4×4 is the default."""
CREW_WIN = 1000
GOOD_VOTE = 250
IMPOSTOR_ESCAPES = 2000
IMPOSTOR_STEALS = 1500
IMPOSTOR_GUESSES = 3000


class Phase(StrEnum):
    INTRO = "intro"
    DISCUSS = "discuss"
    VOTE = "vote"
    LAST_CHANCE = "lastChance"
    RESULT = "result"
    SCORES = "scores"
    GAMEOVER = "gameover"


class Outcome(StrEnum):
    CAUGHT = "caught"
    """Voted out and failed the last-chance guess."""
    STOLE = "stole"
    """Voted out, but guessed the place at the last chance."""
    ESCAPED = "escaped"
    """The vote missed: a crew member was accused, or it was a tie."""
    GUESSED = "guessed"
    """Named the place during the discussion."""
    WRONG_GUESS = "wrongGuess"
    """Named the wrong place during the discussion."""


IMPOSTOR_WINS = {Outcome.STOLE, Outcome.ESCAPED, Outcome.GUESSED}


@dataclass(frozen=True)
class Timings:
    intro: float = 6
    vote: float = 45
    last_chance: float = 30
    result: float = 12
    scores: float = 7


@dataclass(frozen=True)
class Place:
    name: str
    emoji: str
    x_rated: bool = False

    @property
    def slug(self) -> str:
        return re.sub(r"[^a-z0-9]+", "-", self.name.lower()).strip("-")

    def image(self, art_dir: Path = ART_DIR) -> str | None:
        """URL of the place's photo, if one has been downloaded."""
        if (art_dir / f"{self.slug}.jpg").is_file():
            return f"/art/places/{self.slug}.jpg"
        return None


def load_places(path: Path = PLACES_PATH) -> tuple[Place, ...]:
    with path.open(encoding="utf-8") as fh:
        data = json.load(fh)
    places = tuple(
        Place(
            name=str(p["name"]),
            emoji=str(p.get("emoji", "")),
            x_rated=bool(p.get("x-rated", False)),
        )
        for p in data["places"]
    )
    if len(places) < min(GRID_SIZES.values()):
        raise ValueError(f"need at least {min(GRID_SIZES.values())} places")
    return places


@cache
def _default_places() -> tuple[Place, ...]:
    return load_places()


@dataclass
class Round:
    places: list[Place]
    place: Place
    impostor: str
    first_asker: str
    callers: set[str] = field(default_factory=set)
    """Players who called a vote; two calls start it."""
    votes: dict[str, str] = field(default_factory=dict)
    """voter -> suspect"""
    accused: str | None = None
    guess: str | None = None
    outcome: Outcome | None = None
    points: dict[str, int] = field(default_factory=dict)


# ---------------------------------------------------------------- views
class PlaceView(CamelModel):
    name: str
    emoji: str
    image: str | None


class ScoreLine(CamelModel):
    id: str
    score: int
    delta: int


class DisplayView(CamelModel):
    game_id: Literal["impostor"] = "impostor"
    phase: Phase
    phase_started_at: int
    deadline: int | None
    round_number: int
    round_count: int
    places: list[PlaceView]
    first_asker: str
    callers: list[str]
    call_vote: bool
    """Whether players can call a vote from their phones."""
    done: list[str]
    # Only filled in once the round is over:
    impostor: str | None
    place: str | None
    votes: dict[str, str]
    accused: str | None
    guess: str | None
    outcome: Outcome | None
    points: dict[str, int]
    scores: list[ScoreLine]
    winners: list[str]


class PlayerView(CamelModel):
    game_id: Literal["impostor"] = "impostor"
    phase: Phase
    deadline: int | None
    round_number: int
    round_count: int
    places: list[PlaceView]
    role: Literal["crew", "impostor"]
    place: str | None
    """The secret place; only for the crew."""
    suspects: list[str]
    voted_for: str | None
    can_guess: bool
    can_call_vote: bool
    called_vote: bool
    vote_callers: int
    impostor: str | None
    revealed_place: str | None
    outcome: Outcome | None
    score: int
    delta: int
    rank: int


class ImpostorGame(Game):
    info: ClassVar[GameInfo] = GameInfo(
        id="impostor",
        title="Impostor",
        tagline="One of you has no idea where you are.",
        min_players=3,
        max_players=MAX_PLAYERS,
        options=[
            GameOption(
                id="quick",
                label="Quick game",
                description="3 rounds instead of 5.",
            ),
            GameOption(
                id="grid",
                label="Places grid",
                kind="choice",
                choices=[
                    OptionChoice(value="3x4", label="3×4"),
                    OptionChoice(value="4x4", label="4×4"),
                    OptionChoice(value="5x4", label="5×4"),
                ],
                default="4x4",
            ),
            GameOption(
                id="callVote",
                label="Call a vote",
                description="Players can call a vote; two calls start it. Off: skip on the TV.",
                default=True,
            ),
            spicy_option(),
            language_option(),
        ],
    )

    def __init__(
        self,
        ctx: GameContext,
        places: tuple[Place, ...] | None = None,
        timings: Timings | None = None,
    ) -> None:
        super().__init__(ctx)
        everything = places or _default_places()
        self.spicy = bool(ctx.options.get(SPICY, False))
        clean = tuple(p for p in everything if not p.x_rated)
        grid = ctx.options.get("grid", "4x4")
        self.places_shown = GRID_SIZES.get(grid if isinstance(grid, str) else "4x4", 16)
        self.call_vote = bool(ctx.options.get("callVote", True))
        self.all_places = everything if self.spicy or len(clean) < self.places_shown else clean
        self.places_shown = min(self.places_shown, len(self.all_places))
        self.timings = timings or Timings()
        self.quick = bool(ctx.options.get("quick", False))
        self.round_count = 3 if self.quick else 5
        self.players = list(ctx.player_ids)
        self.round_index = 0
        self._impostor_queue: list[str] = []
        self.round = self._new_round(previous=None)
        self.phase = Phase.INTRO
        self.phase_started_at = ctx.scheduler.now()
        self.scores: dict[str, int] = dict.fromkeys(self.players, 0)
        self.deltas: dict[str, int] = dict.fromkeys(self.players, 0)

    # ------------------------------------------------------------ helpers
    @property
    def finished(self) -> bool:
        return self.phase is Phase.GAMEOVER

    @property
    def over(self) -> bool:
        """Whether this round's secrets can be shown."""
        return self.phase in (Phase.RESULT, Phase.SCORES, Phase.GAMEOVER)

    def _next_impostor(self, previous: str | None) -> str:
        """Everyone takes a turn before anyone goes twice, never twice in a row."""
        if not self._impostor_queue:
            queue = list(self.players)
            self.ctx.rng.shuffle(queue)
            if len(queue) > 1 and queue[0] == previous:
                queue.append(queue.pop(0))
            self._impostor_queue = queue
        return self._impostor_queue.pop(0)

    def _pick_places(self) -> list[Place]:
        """With 18+ on, half the places shown are 18+ ones."""
        n = self.places_shown
        dirty = [p for p in self.all_places if p.x_rated]
        clean = [p for p in self.all_places if not p.x_rated]
        if not self.spicy or not dirty or not clean:
            return self.ctx.rng.sample(self.all_places, n)
        n_dirty = min(spicy_count(n, self.ctx.rng), len(dirty))
        n_dirty = max(n_dirty, n - len(clean))
        shown = self.ctx.rng.sample(dirty, n_dirty) + self.ctx.rng.sample(clean, n - n_dirty)
        self.ctx.rng.shuffle(shown)
        return shown

    def _new_round(self, previous: str | None) -> Round:
        shown = self._pick_places()
        return Round(
            places=shown,
            place=self.ctx.rng.choice(shown),
            impostor=self._next_impostor(previous),
            first_asker=self.ctx.rng.choice(self.players),
        )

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

    def _place_named(self, name: object) -> Place:
        place = next((p for p in self.round.places if p.name == name), None)
        if place is None:
            raise GameError("Pick one of the places")
        return place

    # ------------------------------------------------------------ flow
    def start(self) -> None:
        self._start_round()

    def _start_round(self) -> None:
        self.deltas = dict.fromkeys(self.players, 0)
        self._enter(Phase.INTRO, self.timings.intro, self._start_discussion)

    def _start_discussion(self) -> None:
        """No deadline: the vote starts when two players call it, or the host skips."""
        self._enter(Phase.DISCUSS)

    def _start_vote(self) -> None:
        self._enter(Phase.VOTE, self.timings.vote, self._tally)

    def _tally(self) -> None:
        r = self.round
        counts = Counter(r.votes.values()).most_common()
        top = [suspect for suspect, n in counts if n == counts[0][1]] if counts else []
        r.accused = top[0] if len(top) == 1 else None
        if r.accused == r.impostor:
            self._enter(Phase.LAST_CHANCE, self.timings.last_chance, self._no_last_guess)
        else:
            self._finish(Outcome.ESCAPED)

    def _no_last_guess(self) -> None:
        self._finish(Outcome.CAUGHT)

    def _finish(self, outcome: Outcome) -> None:
        r = self.round
        r.outcome = outcome
        points: dict[str, int] = {}
        if outcome in IMPOSTOR_WINS:
            points[r.impostor] = {
                Outcome.GUESSED: IMPOSTOR_GUESSES,
                Outcome.STOLE: IMPOSTOR_STEALS,
            }.get(outcome, IMPOSTOR_ESCAPES)
        else:
            for pid in self.players:
                if pid != r.impostor:
                    bonus = GOOD_VOTE if r.votes.get(pid) == r.impostor else 0
                    points[pid] = CREW_WIN + bonus
        r.points = points
        for pid, pts in points.items():
            self.scores[pid] += pts
            self.deltas[pid] += pts
        self._enter(Phase.RESULT, self.timings.result, self._after_result)

    def _after_result(self) -> None:
        self._enter(Phase.SCORES, self.timings.scores, self._advance)

    def _advance(self) -> None:
        if self.round_index + 1 < self.round_count:
            self.round_index += 1
            self.round = self._new_round(previous=self.round.impostor)
            self._start_round()
        else:
            self._enter(Phase.GAMEOVER)

    # ------------------------------------------------------------ actions
    def handle_player_action(self, player_id: str, action: JsonDict) -> None:
        if player_id not in self.scores:
            raise GameError("You are not in this game")
        match action.get("type"):
            case "callVote":
                self._act_call_vote(player_id)
            case "cancelVote":
                self._require(Phase.DISCUSS)
                self.round.callers.discard(player_id)
                self.ctx.notify()
            case "vote":
                self._act_vote(player_id, action.get("suspectId"))
            case "guess":
                self._act_guess(player_id, action.get("place"))
            case _:
                raise GameError("Unknown action")

    def _act_call_vote(self, pid: str) -> None:
        self._require(Phase.DISCUSS)
        if not self.call_vote:
            raise GameError("Calling a vote is disabled in this game")
        r = self.round
        if pid in r.callers:
            raise GameError("You already called a vote")
        r.callers.add(pid)
        self.ctx.notify()
        if len(r.callers) >= 2:
            self._start_vote()

    def _act_vote(self, pid: str, suspect: object) -> None:
        self._require(Phase.VOTE)
        r = self.round
        if pid in r.votes:
            raise GameError("You already voted")
        if not isinstance(suspect, str) or suspect not in self.scores:
            raise GameError("Pick a player")
        if suspect == pid:
            raise GameError("You can't vote for yourself!")
        r.votes[pid] = suspect
        self.ctx.notify()
        if len(r.votes) == len(self.players):
            self._tally()

    def _act_guess(self, pid: str, name: object) -> None:
        self._require(Phase.DISCUSS, Phase.LAST_CHANCE)
        r = self.round
        if pid != r.impostor:
            raise GameError("Only the impostor guesses the place. Nice try!")
        place = self._place_named(name)
        r.guess = place.name
        right = place == r.place
        if self.phase is Phase.LAST_CHANCE:
            self._finish(Outcome.STOLE if right else Outcome.CAUGHT)
        else:
            self._finish(Outcome.GUESSED if right else Outcome.WRONG_GUESS)

    def handle_display_action(self, action: JsonDict) -> None:
        if action.get("type") != "skip":
            raise GameError("Unknown action")
        match self.phase:
            case Phase.INTRO:
                self._start_discussion()
            case Phase.DISCUSS:
                self._start_vote()
            case Phase.VOTE:
                self._tally()
            case Phase.LAST_CHANCE:
                self._no_last_guess()
            case Phase.RESULT:
                self._after_result()
            case Phase.SCORES:
                self._advance()
            case Phase.GAMEOVER:
                pass

    # ------------------------------------------------------------ views
    def _places(self) -> list[PlaceView]:
        return [PlaceView(name=p.name, emoji=p.emoji, image=p.image()) for p in self.round.places]

    def _score_lines(self) -> list[ScoreLine]:
        lines = [ScoreLine(id=p, score=self.scores[p], delta=self.deltas[p]) for p in self.players]
        return sorted(lines, key=lambda s: -s.score)

    def display_view(self) -> JsonDict:
        r = self.round
        over = self.over
        best = max(self.scores.values(), default=0)
        return DisplayView(
            phase=self.phase,
            phase_started_at=int(self.phase_started_at * 1000),
            deadline=self.deadline_ms(),
            round_number=self.round_index + 1,
            round_count=self.round_count,
            places=self._places(),
            first_asker=r.first_asker,
            callers=sorted(r.callers),
            call_vote=self.call_vote,
            done=list(r.votes) if self.phase is Phase.VOTE else [],
            impostor=r.impostor if over or self.phase is Phase.LAST_CHANCE else None,
            place=r.place.name if over else None,
            votes=r.votes if over or self.phase is Phase.LAST_CHANCE else {},
            accused=r.accused,
            guess=r.guess if over else None,
            outcome=r.outcome if over else None,
            points=r.points if over else {},
            scores=self._score_lines(),
            winners=[p for p in self.players if self.scores[p] == best] if self.finished else [],
        ).dump()

    def player_view(self, player_id: str) -> JsonDict:
        r = self.round
        lines = self._score_lines()
        rank = next((i + 1 for i, s in enumerate(lines) if s.id == player_id), 0)
        is_impostor = player_id == r.impostor
        over = self.over
        return PlayerView(
            phase=self.phase,
            deadline=self.deadline_ms(),
            round_number=self.round_index + 1,
            round_count=self.round_count,
            places=self._places(),
            role="impostor" if is_impostor else "crew",
            place=None if is_impostor else r.place.name,
            suspects=[p for p in self.players if p != player_id],
            voted_for=r.votes.get(player_id),
            can_guess=is_impostor and self.phase in (Phase.DISCUSS, Phase.LAST_CHANCE),
            can_call_vote=self.call_vote and self.phase is Phase.DISCUSS,
            called_vote=player_id in r.callers,
            vote_callers=len(r.callers),
            impostor=r.impostor if over else None,
            revealed_place=r.place.name if over else None,
            outcome=r.outcome if over else None,
            score=self.scores.get(player_id, 0),
            delta=self.deltas.get(player_id, 0),
            rank=rank,
        ).dump()
