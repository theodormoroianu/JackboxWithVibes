"""Most Likely: everyone votes who is most likely to...; the majority scores."""

from __future__ import annotations

import json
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
    JsonDict,
    SpicyTurns,
    language_option,
    spicy_option,
)

QUESTIONS_PATH = Path(__file__).resolve().parents[3] / "data" / "games" / "mostlikely.json"
VOTE_POINTS = 100
"""Points per OTHER player who voted for the same person as you."""


class Phase(StrEnum):
    INTRO = "intro"
    VOTE = "vote"
    REVEAL = "reveal"
    SCORES = "scores"
    GAMEOVER = "gameover"


@dataclass(frozen=True)
class Timings:
    intro: float = 5
    vote: float = 30
    reveal_step: float = 4
    """Each player's vote card gets this long on screen during the reveal."""
    reveal_tail: float = 5
    """Then the points summary."""
    scores: float = 6


@dataclass(frozen=True)
class QuestionBank:
    normal: tuple[str, ...]
    spicy: tuple[str, ...]


def load_questions(path: Path = QUESTIONS_PATH) -> QuestionBank:
    with path.open(encoding="utf-8") as fh:
        data = json.load(fh)
    bank = QuestionBank(
        normal=tuple(str(q) for q in data.get("normal", [])),
        spicy=tuple(str(q) for q in data.get("spicy", [])),
    )
    if not bank.normal:
        raise ValueError("question file needs at least one 'normal' question")
    return bank


@cache
def _default_bank() -> QuestionBank:
    return load_questions()


@dataclass
class Turn:
    question: str | None = None
    votes: dict[str, str] = field(default_factory=dict)
    """voter -> player they voted for"""
    points: dict[str, int] = field(default_factory=dict)
    """voter -> points earned this turn"""


# ---------------------------------------------------------------- views
class CandidateView(CamelModel):
    id: str
    name: str


class VoteCount(CamelModel):
    id: str
    """The player who received the votes."""
    votes: int
    voters: list[str]


class ScoreLine(CamelModel):
    id: str
    score: int
    delta: int


class DisplayView(CamelModel):
    game_id: Literal["mostlikely"] = "mostlikely"
    phase: Phase
    phase_started_at: int
    deadline: int | None
    turn_number: int
    turn_count: int
    question: str | None
    done: list[str]
    waiting_on: list[str]
    reveal: list[VoteCount]
    """Every player, most votes first; empty until voting closes."""
    reveal_step_ms: int
    points: dict[str, int]
    """voter -> points earned this turn; empty until voting closes."""
    scores: list[ScoreLine]
    winners: list[str]
    spicy: bool


class PlayerView(CamelModel):
    game_id: Literal["mostlikely"] = "mostlikely"
    phase: Phase
    deadline: int | None
    turn_number: int
    turn_count: int
    question: str | None
    candidates: list[CandidateView]
    voted_for: str | None
    can_vote: bool
    reveal: list[VoteCount]
    votes_received: int
    score: int
    delta: int
    rank: int


class MostLikelyGame(Game):
    info: ClassVar[GameInfo] = GameInfo(
        id="mostlikely",
        title="Most Likely",
        tagline="Who's most likely to? Vote for your friends — the majority scores!",
        min_players=3,
        max_players=MAX_PLAYERS,
        options=[
            spicy_option(),
            language_option(),
        ],
    )

    def __init__(
        self,
        ctx: GameContext,
        bank: QuestionBank | None = None,
        timings: Timings | None = None,
    ) -> None:
        super().__init__(ctx)
        self.bank = bank or _default_bank()
        self.timings = timings or Timings()
        self.spicy = bool(ctx.options.get(SPICY, False))
        self.spicy_turns = SpicyTurns(self.spicy, ctx.rng)
        self.players = list(ctx.player_ids)
        self.turn_index = 0
        self.turn = Turn()
        self.phase = Phase.INTRO
        self.phase_started_at = ctx.scheduler.now()
        self.scores: dict[str, int] = dict.fromkeys(self.players, 0)
        self.deltas: dict[str, int] = dict.fromkeys(self.players, 0)
        used = ctx.storage.setdefault("used_questions", set())
        assert isinstance(used, set)
        self.used: set[str] = used

    # ------------------------------------------------------------ helpers
    @property
    def finished(self) -> bool:
        return self.phase is Phase.GAMEOVER

    @property
    def turn_count(self) -> int:
        """One question per player, like Hot Seat gives everyone one turn."""
        return len(self.players)

    def pool(self, spicy_turn: bool) -> tuple[str, ...]:
        """With 18+ on, every other turn offers only 18+ questions."""
        return (self.bank.spicy or self.bank.normal) if spicy_turn else self.bank.normal

    def name(self, pid: str) -> str:
        return self.ctx.names.get(pid, "???")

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

    def _draw(self, count: int) -> list[str]:
        pool = self.pool(self.spicy_turns.next())
        fresh = [q for q in pool if q not in self.used]
        if len(fresh) < count:
            self.used.difference_update(pool)
            fresh = list(pool)
        self.ctx.rng.shuffle(fresh)
        return fresh[:count]

    # ------------------------------------------------------------ flow
    def start(self) -> None:
        self._start_turn()

    def _start_turn(self) -> None:
        question = self._draw(1)[0]
        self.used.add(question)
        self.turn = Turn(question=question)
        self.deltas = dict.fromkeys(self.players, 0)
        self._enter(Phase.INTRO, self.timings.intro, self._start_vote)

    def _start_vote(self) -> None:
        self._enter(Phase.VOTE, self.timings.vote, self._score)

    def _score(self) -> None:
        t = self.turn
        counts = dict.fromkeys(self.players, 0)
        for target in t.votes.values():
            counts[target] += 1
        # Every voter earns VOTE_POINTS per OTHER voter who picked the same person.
        points = {voter: (counts[target] - 1) * VOTE_POINTS for voter, target in t.votes.items()}
        t.points = {p: v for p, v in points.items() if v}
        for pid, pts in t.points.items():
            self.scores[pid] += pts
            self.deltas[pid] += pts
        steps = len(self._reveal())
        duration = steps * self.timings.reveal_step + self.timings.reveal_tail
        self._enter(Phase.REVEAL, duration, self._after_reveal)

    def _after_reveal(self) -> None:
        self._enter(Phase.SCORES, self.timings.scores, self._advance)

    def _advance(self) -> None:
        if self.turn_index + 1 < self.turn_count:
            self.turn_index += 1
            self._start_turn()
        else:
            self._enter(Phase.GAMEOVER)

    # ------------------------------------------------------------ actions
    def handle_player_action(self, player_id: str, action: JsonDict) -> None:
        if player_id not in self.scores:
            raise GameError("You are not in this game")
        match action.get("type"):
            case "vote":
                self._act_vote(player_id, action.get("targetId"))
            case _:
                raise GameError("Unknown action")

    def _act_vote(self, pid: str, target_id: object) -> None:
        self._require(Phase.VOTE)
        t = self.turn
        if pid in t.votes:
            raise GameError("You already voted")
        if not isinstance(target_id, str) or target_id not in self.scores:
            raise GameError("Unknown player")
        if target_id == pid:
            raise GameError("You can't vote for yourself!")
        t.votes[pid] = target_id
        self.ctx.notify()
        if all(p in t.votes for p in self.players):
            self._score()

    def handle_display_action(self, action: JsonDict) -> None:
        if action.get("type") != "skip":
            raise GameError("Unknown action")
        match self.phase:
            case Phase.INTRO:
                self._start_vote()
            case Phase.VOTE:
                self._score()
            case Phase.REVEAL:
                self._after_reveal()
            case Phase.SCORES:
                self._advance()
            case Phase.GAMEOVER:
                pass

    # ------------------------------------------------------------ views
    def _done(self) -> list[str]:
        return list(self.turn.votes) if self.phase is Phase.VOTE else []

    def _waiting_on(self) -> list[str]:
        return list(self.players) if self.phase is Phase.VOTE else []

    def _score_lines(self) -> list[ScoreLine]:
        lines = [ScoreLine(id=p, score=self.scores[p], delta=self.deltas[p]) for p in self.players]
        return sorted(lines, key=lambda s: -s.score)

    def _reveal(self) -> list[VoteCount]:
        t = self.turn
        cards = [
            VoteCount(
                id=p,
                votes=sum(1 for target in t.votes.values() if target == p),
                voters=[v for v, target in t.votes.items() if target == p],
            )
            for p in self.players
        ]
        return sorted(cards, key=lambda c: -c.votes)

    def display_view(self) -> JsonDict:
        t = self.turn
        revealed = self.phase in (Phase.REVEAL, Phase.SCORES)
        best = max(self.scores.values(), default=0)
        return DisplayView(
            phase=self.phase,
            phase_started_at=int(self.phase_started_at * 1000),
            deadline=self.deadline_ms(),
            turn_number=self.turn_index + 1,
            turn_count=self.turn_count,
            question=t.question,
            done=self._done(),
            waiting_on=self._waiting_on(),
            reveal=self._reveal() if revealed else [],
            reveal_step_ms=int(self.timings.reveal_step * 1000),
            points=t.points if revealed else {},
            scores=self._score_lines(),
            winners=[p for p in self.players if self.scores[p] == best] if self.finished else [],
            spicy=self.spicy,
        ).dump()

    def player_view(self, player_id: str) -> JsonDict:
        t = self.turn
        lines = self._score_lines()
        rank = next((i + 1 for i, s in enumerate(lines) if s.id == player_id), 0)
        voting = self.phase is Phase.VOTE
        revealed = self.phase in (Phase.REVEAL, Phase.SCORES)
        reveal = self._reveal() if revealed else []
        mine = next((c for c in reveal if c.id == player_id), None)
        return PlayerView(
            phase=self.phase,
            deadline=self.deadline_ms(),
            turn_number=self.turn_index + 1,
            turn_count=self.turn_count,
            question=t.question,
            candidates=[
                CandidateView(id=p, name=self.name(p)) for p in self.players if p != player_id
            ]
            if voting
            else [],
            voted_for=t.votes.get(player_id),
            can_vote=voting and player_id not in t.votes,
            reveal=reveal,
            votes_received=mine.votes if mine is not None else 0,
            score=self.scores.get(player_id, 0),
            delta=self.deltas.get(player_id, 0),
            rank=rank,
        ).dump()
