"""Know-It-All: a general-knowledge quiz. Multiple choice, wrong answers cost points,
and the slowest player on each question doesn't get to answer at all."""

from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from enum import StrEnum
from functools import cache
from pathlib import Path
from typing import ClassVar, Literal

from pydantic import BaseModel, Field, ValidationError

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

QUESTIONS_PATH = Path(__file__).resolve().parents[3] / "data" / "games" / "quiz.json"

TOPICS = "topics"
DIFFICULTY = "difficulty"
LENGTH = "length"
LEVELS = range(1, 11)
LENGTHS = ("10", "15", "20")
DEFAULT_DIFFICULTY = "4"

RIGHT = 1000
WRONG = -500
"""More than RIGHT / (options - 1), so guessing at random loses points on average."""
SCORES_EVERY = 5


class Phase(StrEnum):
    INTRO = "intro"
    QUESTION = "question"
    REVEAL = "reveal"
    SCORES = "scores"
    GAMEOVER = "gameover"


@dataclass(frozen=True)
class Timings:
    intro: float = 7
    question: float = 30
    reveal: float = 7
    scores: float = 6


# ------------------------------------------------------------------ question bank
class QuestionData(BaseModel):
    q: str = Field(min_length=1, max_length=200)
    answers: list[str] = Field(min_length=2, max_length=6)
    """The first one is right."""
    level: int = Field(ge=1, le=10)


class TopicData(BaseModel):
    id: str
    label: str
    questions: list[QuestionData]


class BankData(BaseModel):
    topics: list[TopicData]


@dataclass(frozen=True)
class Question:
    topic: str
    text: str
    answers: tuple[str, ...]
    level: int

    @property
    def right(self) -> str:
        return self.answers[0]


@dataclass(frozen=True)
class Topic:
    id: str
    label: str
    questions: tuple[Question, ...]


def load_topics(path: Path = QUESTIONS_PATH) -> tuple[Topic, ...]:
    try:
        bank = BankData.model_validate(json.loads(path.read_text(encoding="utf-8")))
    except (OSError, ValueError, ValidationError) as err:
        raise RuntimeError(f"Bad quiz file {path}: {err}") from err
    return tuple(
        Topic(
            id=t.id,
            label=t.label,
            questions=tuple(
                Question(topic=t.id, text=q.q, answers=tuple(q.answers), level=q.level)
                for q in t.questions
            ),
        )
        for t in bank.topics
    )


@cache
def _default_topics() -> tuple[Topic, ...]:
    return load_topics()


def quiz_options(topics: tuple[Topic, ...]) -> list[GameOption]:
    return [
        GameOption(
            id=TOPICS,
            label="Topics",
            kind="multi",
            choices=[OptionChoice(value=t.id, label=t.label) for t in topics],
            default=[t.id for t in topics],
        ),
        GameOption(
            id=DIFFICULTY,
            label="Difficulty",
            description="1 = everyone knows it, 10 = experts only",
            kind="choice",
            choices=[OptionChoice(value=str(n), label=str(n)) for n in LEVELS],
            default=DEFAULT_DIFFICULTY,
        ),
        GameOption(
            id=LENGTH,
            label="Questions",
            kind="choice",
            choices=[OptionChoice(value=n, label=n) for n in LENGTHS],
            default=LENGTHS[0],
        ),
        language_option(),
    ]


# ------------------------------------------------------------------ state
@dataclass
class Asked:
    question: Question
    options: list[str]
    """Shuffled answer texts; an option's id is its index as a string."""
    picks: dict[str, int] = field(default_factory=dict)
    """Player -> option index, in answering order."""
    skipped: list[str] = field(default_factory=list)
    """Players who passed: no points either way, and they don't count as answers."""
    too_slow: list[str] = field(default_factory=list)
    points: dict[str, int] = field(default_factory=dict)

    @property
    def right(self) -> int:
        return self.options.index(self.question.right)

    @property
    def responded(self) -> list[str]:
        return [*self.picks, *self.skipped]


# ------------------------------------------------------------------ views
class OptionView(CamelModel):
    id: str
    text: str


class ScoreLine(CamelModel):
    id: str
    score: int
    delta: int


class RevealView(CamelModel):
    right_id: str
    picks: dict[str, str]
    """Player -> option id."""
    points: dict[str, int]
    skipped: list[str]
    too_slow: list[str]


class DisplayView(CamelModel):
    game_id: Literal["quiz"] = "quiz"
    phase: Phase
    phase_started_at: int
    deadline: int | None
    topics: list[str]
    """Labels of the topics in play."""
    difficulty: int
    number: int
    count: int
    topic: str | None
    level: int | None
    question: str | None
    options: list[OptionView]
    answered: list[str]
    reveal: RevealView | None
    scores: list[ScoreLine]
    winners: list[str]


class PlayerView(CamelModel):
    game_id: Literal["quiz"] = "quiz"
    phase: Phase
    deadline: int | None
    number: int
    count: int
    question: str | None
    options: list[OptionView]
    picked: str | None
    skipped: bool
    too_slow: bool
    right: bool | None
    """After the reveal: whether this player got it (None when they didn't answer)."""
    points: int
    score: int
    rank: int


# ------------------------------------------------------------------ game
class QuizGame(Game):
    info: ClassVar[GameInfo] = GameInfo(
        id="quiz",
        title="Know-It-All",
        tagline="Quick-fire trivia. Guessing costs you.",
        min_players=2,
        max_players=MAX_PLAYERS,
        options=quiz_options(_default_topics()),
    )

    def __init__(
        self,
        ctx: GameContext,
        topics: tuple[Topic, ...] | None = None,
        timings: Timings | None = None,
    ) -> None:
        super().__init__(ctx)
        self.timings = timings or Timings()
        all_topics = topics or _default_topics()
        chosen = ctx.options.get(TOPICS)
        wanted = set(chosen) if isinstance(chosen, list) and chosen else {t.id for t in all_topics}
        self.topics = [t for t in all_topics if t.id in wanted] or list(all_topics)
        self.difficulty = _int_option(ctx.options.get(DIFFICULTY), int(DEFAULT_DIFFICULTY))
        self.count = _int_option(ctx.options.get(LENGTH), int(LENGTHS[0]))
        self.players = list(ctx.player_ids)
        self.phase = Phase.INTRO
        self.phase_started_at = ctx.scheduler.now()
        self.questions: list[Question] = []
        self.index = -1
        self.asked: Asked | None = None
        self.scores: dict[str, int] = dict.fromkeys(self.players, 0)
        self.deltas: dict[str, int] = dict.fromkeys(self.players, 0)
        used = ctx.storage.setdefault("used_questions", set())
        assert isinstance(used, set)
        self.used: set[str] = used

    # ------------------------------------------------------------ helpers
    @property
    def finished(self) -> bool:
        return self.phase is Phase.GAMEOVER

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

    def _pick_questions(self) -> list[Question]:
        """Take turns between the chosen topics; within a topic, take the unused question
        closest to the chosen difficulty (ties broken at random)."""
        rng = self.ctx.rng
        pools: dict[str, list[Question]] = {}
        for t in self.topics:
            fresh = [q for q in t.questions if q.text not in self.used]
            if not fresh:  # played them all: start this topic over
                self.used.difference_update(q.text for q in t.questions)
                fresh = list(t.questions)
            rng.shuffle(fresh)
            fresh.sort(key=lambda q: abs(q.level - self.difficulty))
            pools[t.id] = fresh
        order = [t.id for t in self.topics]
        rng.shuffle(order)
        picked: list[Question] = []
        while len(picked) < self.count and any(pools.values()):
            for tid in order:
                if pools[tid] and len(picked) < self.count:
                    picked.append(pools[tid].pop(0))
        rng.shuffle(picked)
        self.used.update(q.text for q in picked)
        return picked

    def _quota(self) -> int:
        """How many answers close a question: everyone but the slowest player. Skips
        don't count as answers, so with a skip in play everyone else must answer
        (and if nobody is left to answer, the question closes)."""
        skipped = len(self.asked.skipped) if self.asked else 0
        return min(max(1, len(self.players) - 1), len(self.players) - skipped)

    # ------------------------------------------------------------ flow
    def start(self) -> None:
        self.questions = self._pick_questions()
        self._enter(Phase.INTRO, self.timings.intro, self._next_question)

    def _next_question(self) -> None:
        self.index += 1
        if self.index >= len(self.questions):
            self.asked = None
            self._enter(Phase.GAMEOVER)
            return
        q = self.questions[self.index]
        options = list(q.answers)
        self.ctx.rng.shuffle(options)
        self.asked = Asked(question=q, options=options)
        if self.index % SCORES_EVERY == 0:
            self.deltas = dict.fromkeys(self.players, 0)
        self._enter(Phase.QUESTION, self.timings.question, self._reveal)

    def _reveal(self) -> None:
        a = self.asked
        assert a is not None
        a.too_slow = [p for p in self.players if p not in a.responded]
        for pid, pick in a.picks.items():
            a.points[pid] = RIGHT if pick == a.right else WRONG
            self.scores[pid] += a.points[pid]
            self.deltas[pid] += a.points[pid]
        self._enter(Phase.REVEAL, self.timings.reveal, self._after_reveal)

    def _after_reveal(self) -> None:
        done = self.index + 1
        if done < len(self.questions) and done % SCORES_EVERY == 0:
            self._enter(Phase.SCORES, self.timings.scores, self._next_question)
        else:
            self._next_question()

    # ------------------------------------------------------------ actions
    def handle_player_action(self, player_id: str, action: JsonDict) -> None:
        if player_id not in self.scores:
            raise GameError("You are not in this game")
        kind = action.get("type")
        if kind not in ("answer", "skip"):
            raise GameError("Unknown action")
        if self.phase is not Phase.QUESTION or self.asked is None:
            raise GameError("Not right now!")
        a = self.asked
        if player_id in a.responded:
            raise GameError("You already answered")
        if kind == "skip":
            a.skipped.append(player_id)
        else:
            option = action.get("optionId")
            if not isinstance(option, str) or not option.isdigit() or int(option) >= len(a.options):
                raise GameError("Pick one of the answers")
            a.picks[player_id] = int(option)
        if len(a.picks) >= self._quota():
            self._reveal()
        else:
            self.ctx.notify()

    def handle_display_action(self, action: JsonDict) -> None:
        if action.get("type") != "skip":
            raise GameError("Unknown action")
        match self.phase:
            case Phase.INTRO | Phase.SCORES:
                self._next_question()
            case Phase.QUESTION:
                self._reveal()
            case Phase.REVEAL:
                self._after_reveal()
            case Phase.GAMEOVER:
                pass

    # ------------------------------------------------------------ views
    def _option_views(self) -> list[OptionView]:
        a = self.asked
        return [OptionView(id=str(i), text=t) for i, t in enumerate(a.options)] if a else []

    def _score_lines(self) -> list[ScoreLine]:
        lines = [ScoreLine(id=p, score=self.scores[p], delta=self.deltas[p]) for p in self.players]
        return sorted(lines, key=lambda s: -s.score)

    def _reveal_view(self) -> RevealView | None:
        a = self.asked
        if a is None or self.phase is not Phase.REVEAL:
            return None
        return RevealView(
            right_id=str(a.right),
            picks={p: str(i) for p, i in a.picks.items()},
            points=dict(a.points),
            skipped=list(a.skipped),
            too_slow=list(a.too_slow),
        )

    def _label(self, topic_id: str) -> str:
        return next((t.label for t in self.topics if t.id == topic_id), topic_id)

    def display_view(self) -> JsonDict:
        a = self.asked
        asking = self.phase in (Phase.QUESTION, Phase.REVEAL) and a is not None
        best = max(self.scores.values(), default=0)
        over = self.phase is Phase.GAMEOVER
        return DisplayView(
            phase=self.phase,
            phase_started_at=int(self.phase_started_at * 1000),
            deadline=self.deadline_ms(),
            topics=[t.label for t in self.topics],
            difficulty=self.difficulty,
            number=self.index + 1,
            count=len(self.questions),
            topic=self._label(a.question.topic) if asking and a else None,
            level=a.question.level if asking and a else None,
            question=a.question.text if asking and a else None,
            options=self._option_views() if asking else [],
            answered=a.responded if asking and a else [],
            reveal=self._reveal_view(),
            scores=self._score_lines(),
            winners=[p for p in self.players if self.scores[p] == best] if over else [],
        ).dump()

    def player_view(self, player_id: str) -> JsonDict:
        a = self.asked
        asking = self.phase in (Phase.QUESTION, Phase.REVEAL) and a is not None
        lines = self._score_lines()
        rank = next((i + 1 for i, s in enumerate(lines) if s.id == player_id), 0)
        pick = a.picks.get(player_id) if a and asking else None
        revealed = self.phase is Phase.REVEAL and a is not None
        return PlayerView(
            phase=self.phase,
            deadline=self.deadline_ms(),
            number=self.index + 1,
            count=len(self.questions),
            question=a.question.text if asking and a else None,
            options=self._option_views() if asking else [],
            picked=None if pick is None else str(pick),
            skipped=bool(a and asking and player_id in a.skipped),
            too_slow=bool(revealed and a and player_id in a.too_slow),
            right=(pick == a.right) if revealed and a and pick is not None else None,
            points=a.points.get(player_id, 0) if revealed and a else 0,
            score=self.scores.get(player_id, 0),
            rank=rank,
        ).dump()


def _int_option(value: object, default: int) -> int:
    return int(value) if isinstance(value, str) and value.isdigit() else default
