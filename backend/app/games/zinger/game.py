"""Zinger: answer prompts, then battle head-to-head for the crowd's votes."""

from __future__ import annotations

import json
import re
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
    language_option,
    reading_time,
    spicy_count,
    spicy_option,
)

PROMPTS_PATH = Path(__file__).resolve().parents[3] / "data" / "games" / "zinger.json"
MAX_ANSWER = 60
MAX_PROMPT = 120
FINAL_PARTS = 3
"""In the final each player writes this many answers, stored joined by newlines."""
BASE_POINTS = 1000
WIN_BONUS = 100
SWEEP_BONUS = 250
PERSONAL_CHANCE = 0.25
PLAYER_TOKENS = ("{player}", "<ANYPLAYER>")
BLANK_RE = re.compile(r"_{3,}")


class Phase(StrEnum):
    INTRO = "intro"
    PROMPT = "prompt"
    ANSWER = "answer"
    VOTE = "vote"
    RESULT = "result"
    SCORES = "scores"
    GAMEOVER = "gameover"


@dataclass(frozen=True)
class Timings:
    intro: float = 5
    prompt: float = 60
    answer: float = 90
    final_answer: float = 120
    vote: float = 20
    final_vote: float = 90
    result: float = 8
    scores: float = 7


@dataclass(frozen=True)
class RoundPlan:
    name: str
    multiplier: int
    final: bool = False


ROUNDS = (
    RoundPlan("Round One", 1),
    RoundPlan("Round Two", 2),
    RoundPlan("The Final Zinger", 3, final=True),
)


@dataclass(frozen=True)
class PromptBank:
    normal: tuple[str, ...]
    personal: tuple[str, ...]
    final: tuple[str, ...]
    spicy_normal: tuple[str, ...] = ()
    spicy_personal: tuple[str, ...] = ()
    spicy_final: tuple[str, ...] = ()
    """The x-rated prompts, only used when 18+ is on."""


def _split(entries: list[object]) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """A prompt is a plain string, or an object like {"text": ..., "x-rated": true}.
    Returns (clean, x-rated)."""
    clean: list[str] = []
    spicy: list[str] = []
    for entry in entries:
        if isinstance(entry, dict):
            (spicy if entry.get("x-rated") else clean).append(str(entry["text"]))
        else:
            clean.append(str(entry))
    return tuple(clean), tuple(spicy)


def load_prompts(path: Path = PROMPTS_PATH) -> PromptBank:
    with path.open(encoding="utf-8") as fh:
        data = json.load(fh)
    normal, spicy_normal = _split(data.get("normal", []))
    personal, spicy_personal = _split(data.get("personal", []))
    final, spicy_final = _split(data.get("final", []))
    bank = PromptBank(
        normal=normal,
        personal=personal,
        final=final,
        spicy_normal=spicy_normal,
        spicy_personal=spicy_personal,
        spicy_final=spicy_final,
    )
    if not bank.normal:
        raise ValueError("prompt file has no 'normal' prompts")
    return bank


@cache
def _default_bank() -> PromptBank:
    return load_prompts()


@dataclass
class Matchup:
    id: str
    prompt: str
    players: list[str]
    answers: dict[str, str] = field(default_factory=dict)
    votes: dict[str, str] = field(default_factory=dict)
    """voter -> author voted for"""
    points: dict[str, int] = field(default_factory=dict)
    winners: list[str] = field(default_factory=list)
    sweep: bool = False
    order: list[str] = field(default_factory=list)
    """Contenders in the (shuffled) order their answers are shown."""

    @property
    def contenders(self) -> list[str]:
        """Authors who actually answered, in display order once voting starts."""
        return self.order or [p for p in self.players if p in self.answers]

    def answer_id(self, author: str) -> str:
        return f"{self.id}a{self.contenders.index(author)}"

    def author_of(self, answer_id: object) -> str | None:
        for author in self.contenders:
            if self.answer_id(author) == answer_id:
                return author
        return None


# ---------------------------------------------------------------- views
class AnswerView(CamelModel):
    id: str
    """Opaque per-matchup id; authors are revealed only in results."""
    text: str
    """In the final: the FINAL_PARTS answers, one per line."""


class ResultLine(CamelModel):
    author: str
    text: str | None
    voters: list[str]
    points: int


class ScoreLine(CamelModel):
    id: str
    score: int
    delta: int


class DisplayView(CamelModel):
    game_id: Literal["zinger"] = "zinger"
    phase: Phase
    phase_started_at: int
    deadline: int | None
    round_name: str
    multiplier: int
    is_final: bool
    matchup_number: int
    matchup_count: int
    prompt: str | None
    prompt_spoken: str | None
    prompt_author: str | None
    """Who writes the final round's prompt (playerPrompts option)."""
    answers: list[AnswerView]
    voters: list[str]
    done: list[str]
    results: list[ResultLine]
    winners: list[str]
    sweep: bool
    forfeit: bool
    scores: list[ScoreLine]
    game_winners: list[str]


class PendingPrompt(CamelModel):
    matchup_id: str
    prompt: str


class PlayerView(CamelModel):
    game_id: Literal["zinger"] = "zinger"
    phase: Phase
    deadline: int | None
    round_name: str
    is_final: bool
    can_write: bool
    """Whether this player must write a prompt right now."""
    written: bool
    """Whether this player already wrote their prompt."""
    pending: list[PendingPrompt]
    answered: int
    to_answer: int
    prompt: str | None
    answers: list[AnswerView]
    is_author: bool
    can_vote: bool
    voted_for: str | None
    score: int
    delta: int
    rank: int


def spoken_prompt(prompt: str) -> str:
    """How the host reads a prompt aloud (recorded ahead of time by app.narrate)."""
    return " ".join(BLANK_RE.sub("blank", prompt).split())


class ZingerGame(Game):
    info: ClassVar[GameInfo] = GameInfo(
        id="zinger",
        title="Zinger",
        tagline="Write the funniest answer. Win the crowd.",
        min_players=3,
        max_players=MAX_PLAYERS,
        options=[
            GameOption(
                id="playerPrompts",
                label="Player-written prompts",
                description="Everyone writes a prompt each round; two others answer it. "
                "The final prompt is written by the lowest score.",
            ),
            spicy_option(),
            language_option(),
        ],
    )

    def __init__(
        self,
        ctx: GameContext,
        bank: PromptBank | None = None,
        timings: Timings | None = None,
    ) -> None:
        super().__init__(ctx)
        self.bank = bank or _default_bank()
        self.spicy = bool(ctx.options.get(SPICY, False))
        self.player_prompts = bool(ctx.options.get("playerPrompts", False))
        self.written: dict[str, str] = {}
        """Player-written prompts, author -> prompt (playerPrompts option)."""
        self.prompt_author: str | None = None
        """Who writes the final round's prompt (playerPrompts option)."""
        self.timings = timings or Timings()
        self.players = list(ctx.player_ids)
        self.phase = Phase.INTRO
        self.phase_started_at = ctx.scheduler.now()
        self.round_index = 0
        self.matchups: list[Matchup] = []
        self.current = 0
        self.answer_order: list[str] = []
        self.scores: dict[str, int] = dict.fromkeys(self.players, 0)
        self.deltas: dict[str, int] = dict.fromkeys(self.players, 0)
        used = ctx.storage.setdefault("used_prompts", set())
        assert isinstance(used, set)
        self.used: set[str] = used

    # ------------------------------------------------------------ helpers
    @property
    def round(self) -> RoundPlan:
        return ROUNDS[self.round_index]

    @property
    def finished(self) -> bool:
        return self.phase is Phase.GAMEOVER

    @property
    def matchup(self) -> Matchup | None:
        if self.phase in (Phase.VOTE, Phase.RESULT) and self.current < len(self.matchups):
            return self.matchups[self.current]
        return None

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

    def _draw(self, pool: tuple[str, ...], count: int) -> list[str]:
        fresh = [p for p in pool if p not in self.used]
        if len(fresh) < count:
            self.used.difference_update(pool)
            fresh = list(pool)
        self.ctx.rng.shuffle(fresh)
        picked = fresh[:count]
        self.used.update(picked)
        return picked

    def _draw_mixed(self, clean: tuple[str, ...], spicy: tuple[str, ...], count: int) -> list[str]:
        """Draw from the clean prompts, or with 18+ on, half from the x-rated ones."""
        if not self.spicy or not spicy:
            return self._draw(clean or spicy, count)
        if not clean:
            return self._draw(spicy, count)
        n_spicy = min(spicy_count(count, self.ctx.rng), len(spicy))
        return self._draw(spicy, n_spicy) + self._draw(clean, count - n_spicy)

    def _personalise(self, prompt: str, authors: list[str]) -> str:
        others = [p for p in self.players if p not in authors] or self.players
        name = self.ctx.names.get(self.ctx.rng.choice(others), "someone")
        for token in PLAYER_TOKENS:
            if token in prompt:
                return self.fill(prompt, token, name)
        return prompt

    # ------------------------------------------------------------ flow
    def start(self) -> None:
        self._start_round()

    def _start_round(self) -> None:
        self.deltas = dict.fromkeys(self.players, 0)
        self.prompt_author = None
        self._enter(Phase.INTRO, self.timings.intro, self._after_intro)

    def _after_intro(self) -> None:
        if self.player_prompts:
            self._start_prompt_writing()
        else:
            self._start_answering()

    def _writers(self) -> list[str]:
        """Who must write a prompt this round."""
        if self.round.final:
            return [self.prompt_author] if self.prompt_author else []
        return list(self.players)

    def _start_prompt_writing(self) -> None:
        self.written = {}
        if self.round.final:
            lowest = min(self.scores.values())
            tied = [p for p in self.players if self.scores[p] == lowest]
            self.prompt_author = self.ctx.rng.choice(tied)
        self._enter(Phase.PROMPT, self.timings.prompt, self._finish_prompt_writing)

    def _build_player_matchups(self) -> list[Matchup]:
        """Matchups from player-written prompts: each prompt goes to two others."""
        if self.round.final:
            author = self.prompt_author
            prompt = self.written.get(author) if author else None
            if prompt is None:
                # Nobody wrote in time: fall back to the bank, everyone answers.
                b = self.bank
                drawn = self._draw_mixed(b.final or b.normal, b.spicy_final or b.spicy_normal, 1)[0]
                return [
                    Matchup(
                        id="m0", prompt=self._personalise(drawn, []), players=list(self.players)
                    )
                ]
            others = [p for p in self.players if p != author]
            return [Matchup(id="m0", prompt=prompt, players=others)]
        order = list(self.players)
        self.ctx.rng.shuffle(order)
        n = len(order)
        b = self.bank
        missing = [p for p in order if p not in self.written]
        fallback = iter(self._draw_mixed(b.normal, b.spicy_normal, len(missing)))
        matchups = []
        for i, author in enumerate(order):
            pair = [order[(i + 1) % n], order[(i + 2) % n]]
            prompt = self.written.get(author) or self._personalise(next(fallback), pair)
            matchups.append(Matchup(id=f"m{i}", prompt=prompt, players=pair))
        return matchups

    def _enter_answering(self) -> None:
        self.current = 0
        seconds = self.timings.final_answer if self.round.final else self.timings.answer
        self._enter(Phase.ANSWER, seconds, self._finish_answering)

    def _finish_prompt_writing(self) -> None:
        self.matchups = self._build_player_matchups()
        self._enter_answering()

    def _build_matchups(self) -> list[Matchup]:
        if self.round.final:
            b = self.bank
            prompt = self._draw_mixed(b.final or b.normal, b.spicy_final or b.spicy_normal, 1)[0]
            return [
                Matchup(id="m0", prompt=self._personalise(prompt, []), players=list(self.players))
            ]
        order = list(self.players)
        self.ctx.rng.shuffle(order)
        n = len(order)
        # Each player gets two prompts; each prompt goes to two neighbours in the circle.
        personal_count = sum(1 for _ in range(n) if self.ctx.rng.random() < PERSONAL_CHANCE)
        b = self.bank
        personal_count = min(personal_count, len(b.personal) + len(b.spicy_personal))
        prompts = self._draw_mixed(b.personal, b.spicy_personal, personal_count)
        prompts += self._draw_mixed(b.normal, b.spicy_normal, n - personal_count)
        self.ctx.rng.shuffle(prompts)
        matchups = []
        for i, prompt in enumerate(prompts):
            pair = [order[i], order[(i + 1) % n]]
            matchups.append(
                Matchup(id=f"m{i}", prompt=self._personalise(prompt, pair), players=pair)
            )
        return matchups

    def _start_answering(self) -> None:
        self.matchups = self._build_matchups()
        self._enter_answering()

    def _prompts_for(self, pid: str) -> list[Matchup]:
        return [m for m in self.matchups if pid in m.players]

    def _all_answered(self, pid: str) -> bool:
        return all(pid in m.answers for m in self._prompts_for(pid))

    def _finish_answering(self) -> None:
        for m in self.matchups:
            order = [p for p in m.players if p in m.answers]
            self.ctx.rng.shuffle(order)
            m.order = order
        self.current = 0
        self._start_matchup()

    def _start_matchup(self) -> None:
        while self.current < len(self.matchups):
            m = self.matchups[self.current]
            if len(m.contenders) > 1:
                seconds = self.timings.vote
                if self.round.final:  # everyone's three answers at once
                    n = len(m.contenders)
                    seconds = reading_time(self.timings.final_vote, n, usual=8, each=10)
                self._enter(Phase.VOTE, seconds, self._score_matchup)
                return
            if m.contenders:  # forfeit: the only answer wins outright
                self._award(m, {m.contenders[0]: BASE_POINTS * self.round.multiplier})
                m.winners = list(m.contenders)
                self._enter(Phase.RESULT, self.timings.result, self._next_matchup)
                return
            self.current += 1  # nobody answered at all: skip silently
        self._enter(Phase.SCORES, self.timings.scores, self._advance)

    def _voters(self, m: Matchup) -> list[str]:
        if self.round.final:
            return list(self.players)
        return [p for p in self.players if p not in m.players]

    def _award(self, m: Matchup, points: dict[str, int]) -> None:
        m.points = points
        for pid, pts in points.items():
            self.scores[pid] += pts
            self.deltas[pid] += pts

    def _score_matchup(self) -> None:
        m = self.matchups[self.current]
        mult = self.round.multiplier
        counts = dict.fromkeys(m.contenders, 0)
        for author in m.votes.values():
            counts[author] += 1
        total = sum(counts.values())
        points = {
            a: round(BASE_POINTS * mult * c / total) if total else 0 for a, c in counts.items()
        }
        best = max(counts.values(), default=0)
        if best > 0:
            m.winners = [a for a, c in counts.items() if c == best]
            for w in m.winners:
                points[w] += WIN_BONUS * mult
            if not self.round.final and best == total and len(self._voters(m)) > 1:
                m.sweep = True
                points[m.winners[0]] += SWEEP_BONUS * mult
        self._award(m, points)
        self._enter(Phase.RESULT, self.timings.result, self._next_matchup)

    def _next_matchup(self) -> None:
        self.current += 1
        self._start_matchup()

    def _advance(self) -> None:
        if self.round_index + 1 < len(ROUNDS):
            self.round_index += 1
            self._start_round()
        else:
            self._enter(Phase.GAMEOVER)

    # ------------------------------------------------------------ actions
    def handle_player_action(self, player_id: str, action: JsonDict) -> None:
        if player_id not in self.scores:
            raise GameError("You are not in this game")
        match action.get("type"):
            case "answer":
                self._act_answer(
                    player_id, action.get("matchupId"), action.get("text"), action.get("texts")
                )
            case "prompt":
                self._act_prompt(player_id, action.get("text"))
            case "vote":
                self._act_vote(player_id, action.get("answerId"))
            case _:
                raise GameError("Unknown action")

    def _act_prompt(self, pid: str, text: object) -> None:
        self._require(Phase.PROMPT)
        if pid not in self._writers():
            raise GameError("It's not your turn to write a prompt")
        if pid in self.written:
            raise GameError("You already wrote a prompt")
        if not isinstance(text, str) or not text.strip():
            raise GameError("Type something!")
        self.written[pid] = " ".join(text.split())[:MAX_PROMPT]
        self.ctx.notify()
        if all(p in self.written for p in self._writers()):
            self._finish_prompt_writing()

    def _act_answer(self, pid: str, matchup_id: object, text: object, texts: object) -> None:
        self._require(Phase.ANSWER)
        m = next((m for m in self.matchups if m.id == matchup_id), None)
        if m is None or pid not in m.players:
            raise GameError("That's not your prompt")
        if pid in m.answers:
            raise GameError("You already answered that one")
        if self.round.final:
            parts = texts if isinstance(texts, list) else []
            filled = all(isinstance(t, str) and t.strip() for t in parts)
            if len(parts) != FINAL_PARTS or not filled:
                raise GameError(f"Write all {FINAL_PARTS} answers!")
            m.answers[pid] = "\n".join(" ".join(t.split())[:MAX_ANSWER] for t in parts)
        else:
            if not isinstance(text, str) or not text.strip():
                raise GameError("Type something!")
            m.answers[pid] = " ".join(text.split())[:MAX_ANSWER]
        self.ctx.notify()
        if all(self._all_answered(p) for p in self.players):
            self._finish_answering()

    def _act_vote(self, pid: str, answer_id: object) -> None:
        self._require(Phase.VOTE)
        m = self.matchups[self.current]
        if pid not in self._voters(m):
            raise GameError("You can't vote on this one")
        if pid in m.votes:
            raise GameError("You already voted")
        author = m.author_of(answer_id)
        if author is None:
            raise GameError("Unknown answer")
        if author == pid:
            raise GameError("You can't vote for yourself!")
        m.votes[pid] = author
        self.ctx.notify()
        if all(v in m.votes for v in self._voters(m)):
            self._score_matchup()

    def handle_display_action(self, action: JsonDict) -> None:
        if action.get("type") != "skip":
            raise GameError("Unknown action")
        match self.phase:
            case Phase.INTRO:
                self._after_intro()
            case Phase.PROMPT:
                self._finish_prompt_writing()
            case Phase.ANSWER:
                self._finish_answering()
            case Phase.VOTE:
                self._score_matchup()
            case Phase.RESULT:
                self._next_matchup()
            case Phase.SCORES:
                self._advance()
            case Phase.GAMEOVER:
                pass

    # ------------------------------------------------------------ views
    def _answers(self, m: Matchup) -> list[AnswerView]:
        return [AnswerView(id=m.answer_id(a), text=m.answers[a]) for a in m.contenders]

    def _done(self) -> list[str]:
        if self.phase is Phase.PROMPT:
            return [p for p in self._writers() if p in self.written]
        if self.phase is Phase.ANSWER:
            return [p for p in self.players if self._all_answered(p)]
        m = self.matchup
        if self.phase is Phase.VOTE and m is not None:
            return list(m.votes)
        return []

    def _score_lines(self) -> list[ScoreLine]:
        lines = [ScoreLine(id=p, score=self.scores[p], delta=self.deltas[p]) for p in self.players]
        return sorted(lines, key=lambda s: -s.score)

    def _results(self, m: Matchup) -> list[ResultLine]:
        lines = [
            ResultLine(
                author=a,
                text=m.answers.get(a),
                voters=[v for v, c in m.votes.items() if c == a],
                points=m.points.get(a, 0),
            )
            for a in m.players
        ]
        if self.round.final:
            lines = [line for line in lines if line.text is not None]
            lines.sort(key=lambda line: -line.points)
        return lines

    def display_view(self) -> JsonDict:
        m = self.matchup
        voting = self.phase is Phase.VOTE and m is not None
        over = self.phase is Phase.GAMEOVER
        best = max(self.scores.values(), default=0)
        return DisplayView(
            phase=self.phase,
            phase_started_at=int(self.phase_started_at * 1000),
            deadline=self.deadline_ms(),
            round_name=self.round.name,
            multiplier=self.round.multiplier,
            is_final=self.round.final,
            matchup_number=self.current + 1,
            matchup_count=len(self.matchups),
            prompt=m.prompt if m else None,
            prompt_spoken=spoken_prompt(m.prompt) if voting and m else None,
            prompt_author=(
                self.prompt_author if self.phase in (Phase.PROMPT, Phase.ANSWER) else None
            ),
            answers=self._answers(m) if m else [],
            voters=self._voters(m) if m else [],
            done=self._done(),
            results=self._results(m) if m and self.phase is Phase.RESULT else [],
            winners=m.winners if m and self.phase is Phase.RESULT else [],
            sweep=bool(m and m.sweep and self.phase is Phase.RESULT),
            forfeit=bool(m and self.phase is Phase.RESULT and len(m.contenders) == 1),
            scores=self._score_lines(),
            game_winners=[p for p in self.players if self.scores[p] == best] if over else [],
        ).dump()

    def player_view(self, player_id: str) -> JsonDict:
        m = self.matchup
        mine = self._prompts_for(player_id) if self.phase is Phase.ANSWER else []
        lines = self._score_lines()
        rank = next((i + 1 for i, s in enumerate(lines) if s.id == player_id), 0)
        is_author = bool(m and player_id in m.contenders)
        voting = self.phase is Phase.VOTE and m is not None
        answers: list[AnswerView] = []
        voted_for: str | None = None
        if m is not None:
            own = m.answer_id(player_id) if player_id in m.contenders else None
            if voting:
                answers = [a for a in self._answers(m) if a.id != own]
            if player_id in m.votes:
                voted_for = m.answer_id(m.votes[player_id])
        return PlayerView(
            phase=self.phase,
            deadline=self.deadline_ms(),
            round_name=self.round.name,
            is_final=self.round.final,
            can_write=(
                self.phase is Phase.PROMPT
                and player_id in self._writers()
                and player_id not in self.written
            ),
            written=player_id in self.written,
            pending=[
                PendingPrompt(matchup_id=x.id, prompt=x.prompt)
                for x in mine
                if player_id not in x.answers
            ],
            answered=sum(1 for x in mine if player_id in x.answers),
            to_answer=len(mine),
            prompt=m.prompt if m else None,
            answers=answers,
            is_author=is_author,
            can_vote=bool(voting and m and player_id in self._voters(m) and answers),
            voted_for=voted_for,
            score=self.scores.get(player_id, 0),
            delta=self.deltas.get(player_id, 0),
            rank=rank,
        ).dump()
