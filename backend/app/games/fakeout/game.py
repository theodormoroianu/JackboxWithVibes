"""Fakeout: write a convincing lie, then try to spot the truth."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from enum import StrEnum
from functools import cache
from typing import ClassVar, Literal

from app.games.base import (
    SPICY,
    CamelModel,
    Game,
    GameContext,
    GameError,
    GameInfo,
    JsonDict,
    SpicyTurns,
    spicy_option,
)
from app.games.fakeout.matching import matches_any, normalize, same_answer
from app.games.fakeout.questions import Question, QuestionBank, load_bank

MAX_LIE_LENGTH = 45
CATEGORY_CHOICES = 5
SUGGESTION_COUNT = 3
MIN_LIES = 3
"""Small games get extra house lies so there's always a real choice."""
TRUTH_POINTS = 1000
LIE_POINTS = 500


class Phase(StrEnum):
    INTRO = "intro"
    CATEGORY = "category"
    LIE = "lie"
    CHOOSE = "choose"
    REVEAL = "reveal"
    SCORES = "scores"
    GAMEOVER = "gameover"


@dataclass(frozen=True)
class Timings:
    intro: float = 5
    category: float = 15
    lie: float = 60
    choose: float = 25
    reveal_step: float = 7
    reveal_tail: float = 2
    scores: float = 7


@dataclass(frozen=True)
class RoundPlan:
    name: str
    multiplier: int
    questions: int
    final: bool = False


def default_rounds(questions_per_round: int) -> tuple[RoundPlan, ...]:
    return (
        RoundPlan("Round One", 1, questions_per_round),
        RoundPlan("Round Two", 2, questions_per_round),
        RoundPlan("The Final Fakeout", 3, 1, final=True),
    )


@dataclass
class Option:
    id: str
    text: str
    is_truth: bool
    authors: list[str] = field(default_factory=list)
    house: bool = False


# ---------------------------------------------------------------- views
class OptionView(CamelModel):
    id: str
    text: str


class RevealStep(CamelModel):
    option_id: str
    text: str
    is_truth: bool
    house: bool
    pickers: list[str]
    authors: list[str]
    points: int
    """Points each author earned (lie) or each picker earned (truth)."""
    likes: int


class ScoreLine(CamelModel):
    id: str
    score: int
    delta: int
    likes: int


class DisplayView(CamelModel):
    game_id: Literal["fakeout"] = "fakeout"
    phase: Phase
    phase_started_at: int
    deadline: int | None
    round_name: str
    round_number: int
    multiplier: int
    is_final: bool
    question_number: int
    questions_in_round: int
    chooser_id: str | None
    categories: list[str]
    category: str | None
    question: str | None
    question_spoken: str | None
    done: list[str]
    options: list[OptionView]
    reveal: list[RevealStep]
    reveal_step_ms: int
    scores: list[ScoreLine]
    winners: list[str]
    most_liked: list[str]
    truth_points: int
    lie_points: int


class PlayerView(CamelModel):
    game_id: Literal["fakeout"] = "fakeout"
    phase: Phase
    deadline: int | None
    round_name: str
    is_final: bool
    chooser_id: str | None
    categories: list[str]
    category: str | None
    question: str | None
    lie: str | None
    suggestions: list[str]
    options: list[OptionView]
    chosen_option_id: str | None
    liked: list[str]
    score: int
    delta: int
    rank: int


@cache
def _default_bank() -> QuestionBank:
    return load_bank()


class FakeoutGame(Game):
    info: ClassVar[GameInfo] = GameInfo(
        id="fakeout",
        title="Fakeout",
        tagline="Lie to your friends. Find the truth.",
        min_players=2,
        max_players=8,
        options=[spicy_option()],
    )

    def __init__(
        self,
        ctx: GameContext,
        bank: QuestionBank | None = None,
        timings: Timings | None = None,
        questions_per_round: int = 3,
    ) -> None:
        super().__init__(ctx)
        self.bank = bank or _default_bank()
        self.spicy = bool(ctx.options.get(SPICY, False))
        self.spicy_turns = SpicyTurns(self.spicy, ctx.rng)
        self.timings = timings or Timings()
        self.rounds = default_rounds(questions_per_round)
        self.players = list(ctx.player_ids)
        self.phase = Phase.INTRO
        self.phase_started_at = ctx.scheduler.now()
        self.round_index = 0
        self.question_index = 0
        self.chooser_turn = 0
        self.scores: dict[str, int] = dict.fromkeys(self.players, 0)
        self.deltas: dict[str, int] = dict.fromkeys(self.players, 0)
        self.like_totals: dict[str, int] = dict.fromkeys(self.players, 0)
        self.offered: list[Question] = []
        self.question: Question | None = None
        self.lies: dict[str, str] = {}
        self.suggestions: dict[str, list[str]] = {}
        self.options: list[Option] = []
        self.choices: dict[str, str] = {}
        self.likes: dict[str, set[str]] = {}
        self.reveal: list[RevealStep] = []
        used = ctx.storage.setdefault("used_questions", set())
        assert isinstance(used, set)
        self.used: set[str] = used

    # ------------------------------------------------------------ helpers
    @property
    def round(self) -> RoundPlan:
        return self.rounds[self.round_index]

    @property
    def finished(self) -> bool:
        return self.phase is Phase.GAMEOVER

    @property
    def chooser_id(self) -> str | None:
        if self.phase is not Phase.CATEGORY and self.question is None:
            return None
        return self.players[self.chooser_turn % len(self.players)]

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

    def _require(self, phase: Phase) -> None:
        if self.phase is not phase:
            raise GameError("Not right now!")

    def _option(self, option_id: object) -> Option:
        for opt in self.options:
            if opt.id == option_id:
                return opt
        raise GameError("Unknown answer")

    # ------------------------------------------------------------ flow
    def start(self) -> None:
        self._start_round()

    def _start_round(self) -> None:
        self.question_index = 0
        self._enter(Phase.INTRO, self.timings.intro, self._start_category)

    def _start_category(self) -> None:
        self.question = None
        self.lies, self.suggestions, self.choices, self.likes = {}, {}, {}, {}
        self.options, self.reveal = [], []
        self.deltas = dict.fromkeys(self.players, 0)
        self.offered = self._pick_categories()
        self._enter(Phase.CATEGORY, self.timings.category, self._category_timeout)

    def _pick_categories(self) -> list[Question]:
        pool = self.bank.final if self.round.final else self.bank.normal
        # With 18+ on, every other question is 18+: all its categories are.
        x_rated = self.spicy_turns.next()
        pool = tuple(q for q in pool if q.x_rated == x_rated) or pool
        fresh = [q for q in pool if q.text not in self.used]
        if len(fresh) < CATEGORY_CHOICES:
            # Ran out: recycle this pool.
            self.used.difference_update(q.text for q in pool)
            fresh = list(pool)
        self.ctx.rng.shuffle(fresh)
        picked: list[Question] = []
        seen: set[str] = set()
        for q in fresh:
            if q.category.lower() not in seen:
                picked.append(q)
                seen.add(q.category.lower())
            if len(picked) == CATEGORY_CHOICES:
                break
        self.ctx.rng.shuffle(picked)
        return picked

    def _category_timeout(self) -> None:
        self._choose_category(self.ctx.rng.randrange(len(self.offered)))

    def _choose_category(self, index: int) -> None:
        self.question = self.offered[index]
        self.used.add(self.question.text)
        self._enter(Phase.LIE, self.timings.lie, self._lie_timeout)

    def _lie_timeout(self) -> None:
        self._start_choose()

    def _house_lies(self, count: int) -> list[str]:
        assert self.question is not None
        taken = list(self.lies.values())
        pool = [
            s
            for s in self.question.suggestions
            if not matches_any(s, self.question.truths) and not matches_any(s, taken)
        ]
        self.ctx.rng.shuffle(pool)
        return pool[:count]

    def _start_choose(self) -> None:
        assert self.question is not None
        options: list[Option] = []
        for pid in self.players:
            text = self.lies.get(pid)
            if text is None:
                continue
            existing = next((o for o in options if same_answer(o.text, text)), None)
            if existing:
                existing.authors.append(pid)
            else:
                options.append(Option(id="", text=text, is_truth=False, authors=[pid]))
        # Missing or duplicate lies leave gaps the house fills.
        missing = max(len(self.players), MIN_LIES) - len(options)
        for text in self._house_lies(missing):
            options.append(Option(id="", text=text, is_truth=False, house=True))
        options.append(Option(id="", text=self.question.answer, is_truth=True))
        self.ctx.rng.shuffle(options)
        for i, opt in enumerate(options):
            opt.id = f"o{i}"
        self.options = options
        self._enter(Phase.CHOOSE, self.timings.choose, self._start_reveal)

    def _start_reveal(self) -> None:
        mult = self.round.multiplier
        like_counts: dict[str, int] = {}
        for liked in self.likes.values():
            for oid in liked:
                like_counts[oid] = like_counts.get(oid, 0) + 1
        steps: list[RevealStep] = []
        truth_step: RevealStep | None = None
        for opt in self.options:
            pickers = [p for p in self.players if self.choices.get(p) == opt.id]
            likes = like_counts.get(opt.id, 0)
            for author in opt.authors:
                self.like_totals[author] += likes
            if opt.is_truth:
                points = TRUTH_POINTS * mult
                for p in pickers:
                    self._award(p, points)
                truth_step = RevealStep(
                    option_id=opt.id,
                    text=opt.text,
                    is_truth=True,
                    house=False,
                    pickers=pickers,
                    authors=[],
                    points=points,
                    likes=likes,
                )
            elif pickers:
                points = LIE_POINTS * mult * len(pickers)
                for author in opt.authors:
                    self._award(author, points)
                steps.append(
                    RevealStep(
                        option_id=opt.id,
                        text=opt.text,
                        is_truth=False,
                        house=opt.house,
                        pickers=pickers,
                        authors=list(opt.authors),
                        points=points,
                        likes=likes,
                    )
                )
        # Build suspense: least-picked lies first.
        steps.sort(key=lambda s: len(s.pickers))
        assert truth_step is not None
        steps.append(truth_step)
        self.reveal = steps
        duration = len(steps) * self.timings.reveal_step + self.timings.reveal_tail
        self._enter(Phase.REVEAL, duration, self._start_scores)

    def _award(self, pid: str, points: int) -> None:
        self.scores[pid] += points
        self.deltas[pid] += points

    def _start_scores(self) -> None:
        self._enter(Phase.SCORES, self.timings.scores, self._advance)

    def _advance(self) -> None:
        self.chooser_turn += 1
        self.question_index += 1
        if self.question_index < self.round.questions:
            self._start_category()
        elif self.round_index + 1 < len(self.rounds):
            self.round_index += 1
            self._start_round()
        else:
            self._enter(Phase.GAMEOVER)

    # ------------------------------------------------------------ actions
    def handle_player_action(self, player_id: str, action: JsonDict) -> None:
        if player_id not in self.scores:
            raise GameError("You are not in this game")
        match action.get("type"):
            case "pickCategory":
                self._act_pick_category(player_id, action.get("index"))
            case "lie":
                self._act_lie(player_id, action.get("text"))
            case "lieForMe":
                self._act_lie_for_me(player_id)
            case "choose":
                self._act_choose(player_id, action.get("optionId"))
            case "like":
                self._act_like(player_id, action.get("optionId"))
            case _:
                raise GameError("Unknown action")

    def _act_pick_category(self, pid: str, index: object) -> None:
        self._require(Phase.CATEGORY)
        if pid != self.chooser_id:
            raise GameError("It's not your turn to choose")
        if not isinstance(index, int) or not 0 <= index < len(self.offered):
            raise GameError("Pick one of the categories")
        self._choose_category(index)

    def _act_lie(self, pid: str, text: object) -> None:
        self._require(Phase.LIE)
        assert self.question is not None
        if pid in self.lies:
            raise GameError("You already submitted a lie")
        if not isinstance(text, str) or not normalize(text):
            raise GameError("Type something!")
        lie = " ".join(text.split())[:MAX_LIE_LENGTH]
        if matches_any(lie, self.question.truths):
            raise GameError("You entered the truth (or something close)! Try a lie instead.")
        self.lies[pid] = lie
        self.ctx.notify()
        if len(self.lies) == len(self.players):
            self._start_choose()

    def _act_lie_for_me(self, pid: str) -> None:
        self._require(Phase.LIE)
        if pid not in self.suggestions:
            self.suggestions[pid] = self._house_lies(SUGGESTION_COUNT)
            self.ctx.notify()

    def _act_choose(self, pid: str, option_id: object) -> None:
        self._require(Phase.CHOOSE)
        if pid in self.choices:
            raise GameError("You already chose")
        opt = self._option(option_id)
        if pid in opt.authors:
            raise GameError("That's your own lie!")
        self.choices[pid] = opt.id
        self.ctx.notify()
        if len(self.choices) == len(self.players):
            self._start_reveal()

    def _act_like(self, pid: str, option_id: object) -> None:
        if self.phase not in (Phase.CHOOSE, Phase.REVEAL):
            raise GameError("Not right now!")
        opt = self._option(option_id)
        if pid in opt.authors:
            raise GameError("You can't like your own lie")
        liked = self.likes.setdefault(pid, set())
        liked.symmetric_difference_update({opt.id})
        self.ctx.notify()

    def handle_display_action(self, action: JsonDict) -> None:
        if action.get("type") != "skip":
            raise GameError("Unknown action")
        match self.phase:
            case Phase.INTRO:
                self._start_category()
            case Phase.CATEGORY:
                self._category_timeout()
            case Phase.LIE:
                self._start_choose()
            case Phase.CHOOSE:
                self._start_reveal()
            case Phase.REVEAL:
                self._start_scores()
            case Phase.SCORES:
                self._advance()
            case Phase.GAMEOVER:
                pass

    # ------------------------------------------------------------ views
    def _done(self) -> list[str]:
        if self.phase is Phase.LIE:
            return [p for p in self.players if p in self.lies]
        if self.phase is Phase.CHOOSE:
            return [p for p in self.players if p in self.choices]
        return []

    def _score_lines(self) -> list[ScoreLine]:
        lines = [
            ScoreLine(id=p, score=self.scores[p], delta=self.deltas[p], likes=self.like_totals[p])
            for p in self.players
        ]
        return sorted(lines, key=lambda s: -s.score)

    def _leaders(self, values: dict[str, int]) -> list[str]:
        best = max(values.values(), default=0)
        return [p for p in self.players if values[p] == best] if best > 0 else []

    def _show_options(self) -> bool:
        return self.phase in (Phase.CHOOSE, Phase.REVEAL)

    def display_view(self) -> JsonDict:
        over = self.phase is Phase.GAMEOVER
        mult = self.round.multiplier
        return DisplayView(
            phase=self.phase,
            phase_started_at=int(self.phase_started_at * 1000),
            deadline=self.deadline_ms(),
            round_name=self.round.name,
            round_number=self.round_index + 1,
            multiplier=mult,
            is_final=self.round.final,
            question_number=self.question_index + 1,
            questions_in_round=self.round.questions,
            chooser_id=self.chooser_id,
            categories=[q.category for q in self.offered] if self.phase is Phase.CATEGORY else [],
            category=self.question.category if self.question else None,
            question=self.question.text if self.question else None,
            question_spoken=self.question.spoken if self.question else None,
            done=self._done(),
            options=[OptionView(id=o.id, text=o.text) for o in self.options]
            if self._show_options()
            else [],
            reveal=self.reveal if self.phase is Phase.REVEAL else [],
            reveal_step_ms=int(self.timings.reveal_step * 1000),
            scores=self._score_lines(),
            winners=self._leaders(self.scores) if over else [],
            most_liked=self._leaders(self.like_totals) if over else [],
            truth_points=TRUTH_POINTS * mult,
            lie_points=LIE_POINTS * mult,
        ).dump()

    def player_view(self, player_id: str) -> JsonDict:
        lines = self._score_lines()
        rank = next((i + 1 for i, s in enumerate(lines) if s.id == player_id), 0)
        is_chooser = self.phase is Phase.CATEGORY and player_id == self.chooser_id
        options = (
            [OptionView(id=o.id, text=o.text) for o in self.options if player_id not in o.authors]
            if self._show_options()
            else []
        )
        return PlayerView(
            phase=self.phase,
            deadline=self.deadline_ms(),
            round_name=self.round.name,
            is_final=self.round.final,
            chooser_id=self.chooser_id,
            categories=[q.category for q in self.offered] if is_chooser else [],
            category=self.question.category if self.question else None,
            question=self.question.text if self.question else None,
            lie=self.lies.get(player_id),
            suggestions=self.suggestions.get(player_id, []),
            options=options,
            chosen_option_id=self.choices.get(player_id),
            liked=sorted(self.likes.get(player_id, set())),
            score=self.scores.get(player_id, 0),
            delta=self.deltas.get(player_id, 0),
            rank=rank,
        ).dump()
