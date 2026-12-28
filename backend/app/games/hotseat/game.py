"""Hot Seat: everyone answers a question about one player, then guesses their real answer."""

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
    reading_time,
    spicy_option,
)
from app.games.fakeout.matching import same_answer

QUESTIONS_PATH = Path(__file__).resolve().parents[3] / "data" / "games" / "hotseat.json"
MAX_ANSWER = 60
CHOICES = 3
CORRECT_GUESS = 1000
FOOLED = 500
MIND_READER = 1000
KNOWN_BY = 250
NAME = "{name}"


class Phase(StrEnum):
    INTRO = "intro"
    PICK = "pick"
    ANSWER = "answer"
    GUESS = "guess"
    REVEAL = "reveal"
    SCORES = "scores"
    GAMEOVER = "gameover"


@dataclass(frozen=True)
class Timings:
    intro: float = 5
    pick: float = 15
    answer: float = 60
    guess: float = 30
    reveal_step: float = 6
    """Each answer card gets this long on screen during the reveal."""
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
    if len(bank.normal) < CHOICES:
        raise ValueError(f"question file needs at least {CHOICES} 'normal' questions")
    return bank


@cache
def _default_bank() -> QuestionBank:
    return load_questions()


@dataclass
class Option:
    id: str
    text: str
    authors: list[str]
    real: bool = False


@dataclass
class Turn:
    subject: str
    picker: str
    choices: list[str] = field(default_factory=list)
    question: str | None = None
    answers: dict[str, str] = field(default_factory=dict)
    options: list[Option] = field(default_factory=list)
    mind_readers: list[str] = field(default_factory=list)
    """Players who wrote exactly what the subject wrote."""
    guesses: dict[str, str] = field(default_factory=dict)
    """guesser -> option id"""
    points: dict[str, int] = field(default_factory=dict)

    def option(self, option_id: object) -> Option | None:
        return next((o for o in self.options if o.id == option_id), None)


# ---------------------------------------------------------------- views
class OptionView(CamelModel):
    id: str
    text: str


class RevealOption(CamelModel):
    id: str
    text: str
    authors: list[str]
    guessers: list[str]
    real: bool


class ScoreLine(CamelModel):
    id: str
    score: int
    delta: int


class DisplayView(CamelModel):
    game_id: Literal["hotseat"] = "hotseat"
    phase: Phase
    phase_started_at: int
    deadline: int | None
    turn_number: int
    turn_count: int
    subject_id: str
    picker_id: str
    choices: list[str]
    question: str | None
    options: list[OptionView]
    reveal: list[RevealOption]
    """Fake answers somebody fell for (fewest votes first), then the real one last."""
    reveal_step_ms: int
    mind_readers: list[str]
    subject_missing: bool
    points: dict[str, int]
    done: list[str]
    waiting_on: list[str]
    scores: list[ScoreLine]
    winners: list[str]
    spicy: bool


class PlayerView(CamelModel):
    game_id: Literal["hotseat"] = "hotseat"
    phase: Phase
    deadline: int | None
    turn_number: int
    turn_count: int
    subject_name: str
    is_subject: bool
    is_picker: bool
    choices: list[str]
    question: str | None
    answered: bool
    can_guess: bool
    options: list[OptionView]
    guessed: str | None
    mind_reader: bool
    score: int
    delta: int
    rank: int


class HotSeatGame(Game):
    info: ClassVar[GameInfo] = GameInfo(
        id="hotseat",
        title="Hot Seat",
        tagline="How well do you really know your friends?",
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
        order = list(self.players)
        ctx.rng.shuffle(order)
        self.subjects = order
        self.turn_index = 0
        self.turn = self._new_turn()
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

    def pool(self, spicy_turn: bool) -> tuple[str, ...]:
        """With 18+ on, every other turn offers only 18+ questions."""
        return (self.bank.spicy or self.bank.normal) if spicy_turn else self.bank.normal

    def _new_turn(self) -> Turn:
        subject = self.subjects[self.turn_index]
        # The picker is whoever comes after the subject in the rotation.
        picker = self.subjects[(self.turn_index + 1) % len(self.subjects)]
        return Turn(subject=subject, picker=picker)

    def name(self, pid: str) -> str:
        return self.ctx.names.get(pid, "???")

    def render(self, question: str) -> str:
        return self.fill(question, NAME, self.name(self.turn.subject))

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

    def guessers(self) -> list[str]:
        t = self.turn
        return [p for p in self.players if p != t.subject and p not in t.mind_readers]

    def _can_guess(self, pid: str) -> bool:
        t = self.turn
        return pid in self.guessers() and any(pid not in o.authors for o in t.options)

    # ------------------------------------------------------------ flow
    def start(self) -> None:
        self._start_turn()

    def _start_turn(self) -> None:
        self.turn = self._new_turn()
        self.deltas = dict.fromkeys(self.players, 0)
        self._enter(Phase.INTRO, self.timings.intro, self._start_pick)

    def _start_pick(self) -> None:
        self.turn.choices = self._draw(CHOICES)
        self._enter(Phase.PICK, self.timings.pick, self._pick_randomly)

    def _pick_randomly(self) -> None:
        self._choose(self.ctx.rng.randrange(len(self.turn.choices)))

    def _choose(self, index: int) -> None:
        t = self.turn
        t.question = t.choices[index]
        self.used.add(t.question)
        self._enter(Phase.ANSWER, self.timings.answer, self._finish_answering)

    def _finish_answering(self) -> None:
        t = self.turn
        truth = t.answers.get(t.subject)
        if truth is None:
            self._score()  # the subject didn't answer: nothing to guess
            return
        options = [Option(id="", text=truth, authors=[t.subject], real=True)]
        for pid in self.players:
            text = t.answers.get(pid)
            if pid == t.subject or text is None:
                continue
            if same_answer(text, truth):
                t.mind_readers.append(pid)
                continue
            twin = next((o for o in options[1:] if same_answer(o.text, text)), None)
            if twin is not None:
                twin.authors.append(pid)
            else:
                options.append(Option(id="", text=text, authors=[pid]))
        self.ctx.rng.shuffle(options)
        for i, option in enumerate(options):
            option.id = f"t{self.turn_index}o{i}"
        t.options = options
        if len(options) < 2 or not any(self._can_guess(p) for p in self.players):
            self._score()
            return
        self._enter(Phase.GUESS, reading_time(self.timings.guess, len(options)), self._score)

    def _score(self) -> None:
        t = self.turn
        points = dict.fromkeys(self.players, 0)
        for pid in t.mind_readers:
            points[pid] += MIND_READER
        for guesser, option_id in t.guesses.items():
            option = t.option(option_id)
            if option is None:
                continue
            if option.real:
                points[guesser] += CORRECT_GUESS
                points[t.subject] += KNOWN_BY
            else:
                for author in option.authors:
                    points[author] += FOOLED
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
        if self.turn_index + 1 < len(self.subjects):
            self.turn_index += 1
            self._start_turn()
        else:
            self._enter(Phase.GAMEOVER)

    # ------------------------------------------------------------ actions
    def handle_player_action(self, player_id: str, action: JsonDict) -> None:
        if player_id not in self.scores:
            raise GameError("You are not in this game")
        match action.get("type"):
            case "pick":
                self._act_pick(player_id, action.get("index"))
            case "answer":
                self._act_answer(player_id, action.get("text"))
            case "guess":
                self._act_guess(player_id, action.get("optionId"))
            case _:
                raise GameError("Unknown action")

    def _act_pick(self, pid: str, index: object) -> None:
        self._require(Phase.PICK)
        if pid != self.turn.picker:
            raise GameError("Someone else is picking")
        if not isinstance(index, int) or not 0 <= index < len(self.turn.choices):
            raise GameError("Pick one of the questions")
        self._choose(index)

    def _act_answer(self, pid: str, text: object) -> None:
        self._require(Phase.ANSWER)
        t = self.turn
        if pid in t.answers:
            raise GameError("You already answered")
        if not isinstance(text, str) or not text.strip():
            raise GameError("Type something!")
        t.answers[pid] = " ".join(text.split())[:MAX_ANSWER]
        self.ctx.notify()
        if all(p in t.answers for p in self.players):
            self._finish_answering()

    def _act_guess(self, pid: str, option_id: object) -> None:
        self._require(Phase.GUESS)
        t = self.turn
        if not self._can_guess(pid):
            raise GameError("You don't guess this time")
        if pid in t.guesses:
            raise GameError("You already guessed")
        option = t.option(option_id)
        if option is None:
            raise GameError("Unknown answer")
        if pid in option.authors:
            raise GameError("That's your own answer!")
        t.guesses[pid] = option.id
        self.ctx.notify()
        if all(p in t.guesses for p in self.players if self._can_guess(p)):
            self._score()

    def handle_display_action(self, action: JsonDict) -> None:
        if action.get("type") != "skip":
            raise GameError("Unknown action")
        match self.phase:
            case Phase.INTRO:
                self._start_pick()
            case Phase.PICK:
                self._pick_randomly()
            case Phase.ANSWER:
                self._finish_answering()
            case Phase.GUESS:
                self._score()
            case Phase.REVEAL:
                self._after_reveal()
            case Phase.SCORES:
                self._advance()
            case Phase.GAMEOVER:
                pass

    # ------------------------------------------------------------ views
    def _done(self) -> list[str]:
        t = self.turn
        if self.phase is Phase.ANSWER:
            return [p for p in self.players if p in t.answers]
        if self.phase is Phase.GUESS:
            return list(t.guesses)
        return []

    def _waiting_on(self) -> list[str]:
        if self.phase is Phase.ANSWER:
            return list(self.players)
        if self.phase is Phase.GUESS:
            return [p for p in self.players if self._can_guess(p)]
        return []

    def _score_lines(self) -> list[ScoreLine]:
        lines = [ScoreLine(id=p, score=self.scores[p], delta=self.deltas[p]) for p in self.players]
        return sorted(lines, key=lambda s: -s.score)

    def _option_views(self, exclude: str | None = None) -> list[OptionView]:
        return [
            OptionView(id=o.id, text=o.text)
            for o in self.turn.options
            if exclude is None or exclude not in o.authors
        ]

    def _reveal(self) -> list[RevealOption]:
        t = self.turn
        cards = [
            RevealOption(
                id=o.id,
                text=o.text,
                authors=o.authors,
                guessers=[g for g, oid in t.guesses.items() if oid == o.id],
                real=o.real,
            )
            for o in t.options
        ]
        fakes = sorted(
            (c for c in cards if not c.real and c.guessers), key=lambda c: len(c.guessers)
        )
        return fakes + [c for c in cards if c.real]

    def display_view(self) -> JsonDict:
        t = self.turn
        revealed = self.phase in (Phase.REVEAL, Phase.SCORES)
        best = max(self.scores.values(), default=0)
        return DisplayView(
            phase=self.phase,
            phase_started_at=int(self.phase_started_at * 1000),
            deadline=self.deadline_ms(),
            turn_number=self.turn_index + 1,
            turn_count=len(self.subjects),
            subject_id=t.subject,
            picker_id=t.picker,
            choices=[self.render(c) for c in t.choices] if self.phase is Phase.PICK else [],
            question=self.render(t.question) if t.question else None,
            options=self._option_views() if self.phase is Phase.GUESS else [],
            reveal=self._reveal() if revealed else [],
            reveal_step_ms=int(self.timings.reveal_step * 1000),
            mind_readers=t.mind_readers if revealed else [],
            subject_missing=revealed and t.subject not in t.answers,
            points=t.points if revealed else {},
            done=self._done(),
            waiting_on=self._waiting_on(),
            scores=self._score_lines(),
            winners=[p for p in self.players if self.scores[p] == best] if self.finished else [],
            spicy=self.spicy,
        ).dump()

    def player_view(self, player_id: str) -> JsonDict:
        t = self.turn
        lines = self._score_lines()
        rank = next((i + 1 for i, s in enumerate(lines) if s.id == player_id), 0)
        guessing = self.phase is Phase.GUESS
        can_guess = guessing and self._can_guess(player_id)
        is_picker = player_id == t.picker
        return PlayerView(
            phase=self.phase,
            deadline=self.deadline_ms(),
            turn_number=self.turn_index + 1,
            turn_count=len(self.subjects),
            subject_name=self.name(t.subject),
            is_subject=player_id == t.subject,
            is_picker=is_picker,
            choices=[self.render(c) for c in t.choices]
            if is_picker and self.phase is Phase.PICK
            else [],
            question=self.render(t.question) if t.question else None,
            answered=player_id in t.answers,
            can_guess=can_guess,
            options=self._option_views(exclude=player_id) if can_guess else [],
            guessed=t.guesses.get(player_id),
            mind_reader=player_id in t.mind_readers,
            score=self.scores.get(player_id, 0),
            delta=self.deltas.get(player_id, 0),
            rank=rank,
        ).dump()
