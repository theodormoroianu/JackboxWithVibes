"""Make It a Meme: everyone captions two templates per round, each one a 1v1 fight against
another player for the crowd's votes."""

from __future__ import annotations

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from enum import StrEnum
from functools import cache
from pathlib import Path
from string import ascii_uppercase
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

DATA_PATH = Path(__file__).resolve().parents[3] / "data" / "games" / "meme.json"
MAX_CAPTION = 60
BASE_POINTS = 1000
WIN_BONUS = 100
SWEEP_BONUS = 250


class Phase(StrEnum):
    INTRO = "intro"
    WRITE = "write"
    VOTE = "vote"
    RESULT = "result"
    SCORES = "scores"
    GAMEOVER = "gameover"


@dataclass(frozen=True)
class Timings:
    intro: float = 8
    write: float = 50
    write_per_box: float = 20
    """Added for every text box of the player who has the most to fill in."""
    vote: float = 20
    result: float = 8
    scores: float = 7


@dataclass(frozen=True)
class RoundPlan:
    name: str
    multiplier: int


ROUNDS = (
    RoundPlan("Round One", 1),
    RoundPlan("Round Two", 2),
    RoundPlan("Round Three", 3),
)


class TextBox(CamelModel):
    """Where one caption goes, in percent of the picture. Players see the boxes as A, B, C…"""

    x: float
    y: float
    w: float
    h: float
    style: Literal["outline", "plain"] = "outline"
    """outline: white capitals with a black edge, for pictures. plain: black text, for blank
    areas."""
    align: Literal["top", "middle", "bottom"] = "middle"


CLASSIC_BOXES = (
    TextBox(x=2, y=1, w=96, h=32, align="top"),
    TextBox(x=2, y=67, w=96, h=32, align="bottom"),
)
"""Top text, bottom text: for every template that doesn't list its own boxes."""


@dataclass(frozen=True)
class Template:
    id: str
    name: str
    image: str
    """URL of the template image, served from the repo-root art/ directory."""
    boxes: tuple[TextBox, ...] = CLASSIC_BOXES
    x_rated: bool = False


@dataclass(frozen=True)
class ContentBank:
    description: str
    topics: tuple[str, ...]
    templates: tuple[Template, ...]
    spicy: tuple[str, ...] = ()
    """Topics for the 18+ rounds."""


def load_content(path: Path = DATA_PATH) -> ContentBank:
    with path.open(encoding="utf-8") as fh:
        data = json.load(fh)
    bank = ContentBank(
        description=str(data.get("description", "")),
        topics=tuple(str(t) for t in data.get("topics", [])),
        templates=tuple(
            Template(
                id=str(t["id"]),
                name=str(t.get("name", t["id"])),
                image=str(t["image"]),
                boxes=tuple(TextBox(**b) for b in t.get("boxes", [])) or CLASSIC_BOXES,
                x_rated=bool(t.get("x-rated", False)),
            )
            for t in data.get("templates", [])
        ),
        spicy=tuple(str(t) for t in data.get("spicy", [])),
    )
    if not bank.topics:
        raise ValueError("meme content file has no 'topics'")
    if all(t.x_rated for t in bank.templates):
        raise ValueError("meme content file has no 'templates'")
    return bank


@cache
def _default_bank() -> ContentBank:
    return load_content()


@dataclass
class Fight:
    id: str
    players: tuple[str, str]
    topic: str
    template: Template
    captions: dict[str, tuple[str, ...]] = field(default_factory=dict)
    """author -> one text per box of the template"""
    votes: dict[str, str] = field(default_factory=dict)
    """voter -> author voted for"""
    points: dict[str, int] = field(default_factory=dict)
    winners: list[str] = field(default_factory=list)
    sweep: bool = False
    order: list[str] = field(default_factory=list)
    """Contenders in the (shuffled) order their memes are shown."""

    @property
    def contenders(self) -> list[str]:
        """Authors who actually captioned, in display order once voting starts."""
        return self.order or [p for p in self.players if p in self.captions]

    def meme_id(self, author: str) -> str:
        return f"{self.id}m{self.contenders.index(author)}"

    def author_of(self, meme_id: object) -> str | None:
        for author in self.contenders:
            if self.meme_id(author) == meme_id:
                return author
        return None


# ---------------------------------------------------------------- views
class MemeView(CamelModel):
    id: str
    """Opaque per-fight id; authors are revealed only in results."""
    captions: list[str]


class ResultLine(CamelModel):
    author: str
    captions: list[str] | None
    """None if they didn't make a meme."""
    voters: list[str]
    points: int


class ScoreLine(CamelModel):
    id: str
    score: int
    delta: int


class DisplayView(CamelModel):
    game_id: Literal["meme"] = "meme"
    phase: Phase
    phase_started_at: int
    deadline: int | None
    round_name: str
    multiplier: int
    fight_number: int
    fight_count: int
    topic: str | None
    template_name: str | None
    template_image: str | None
    boxes: list[TextBox]
    memes: list[MemeView]
    voters: list[str]
    done: list[str]
    results: list[ResultLine]
    winners: list[str]
    sweep: bool
    forfeit: bool
    scores: list[ScoreLine]
    game_winners: list[str]


class PlayerView(CamelModel):
    game_id: Literal["meme"] = "meme"
    phase: Phase
    deadline: int | None
    round_name: str
    topic: str | None
    template_name: str | None
    template_image: str | None
    boxes: list[TextBox]
    fight_id: str | None
    """The meme this phone is captioning, to send back with the captions."""
    written: int
    to_write: int
    memes: list[MemeView]
    is_author: bool
    can_vote: bool
    voted_for: str | None
    score: int
    delta: int
    rank: int


class MemeGame(Game):
    info: ClassVar[GameInfo] = GameInfo(
        id="meme",
        title="Make It a Meme",
        tagline="Caption the template. Win the fight.",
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
        bank: ContentBank | None = None,
        timings: Timings | None = None,
    ) -> None:
        super().__init__(ctx)
        self.bank = bank or _default_bank()
        self.timings = timings or Timings()
        self.players = list(ctx.player_ids)
        self.spicy_turns = SpicyTurns(bool(ctx.options.get(SPICY, False)), ctx.rng)
        self.phase = Phase.INTRO
        self.phase_started_at = ctx.scheduler.now()
        self.round_index = 0
        self.fights: list[Fight] = []
        self.current = 0
        self.scores: dict[str, int] = dict.fromkeys(self.players, 0)
        self.deltas: dict[str, int] = dict.fromkeys(self.players, 0)
        used_topics = ctx.storage.setdefault("used_meme_topics", set())
        assert isinstance(used_topics, set)
        self.used_topics: set[str] = used_topics
        used_templates = ctx.storage.setdefault("used_meme_templates", set())
        assert isinstance(used_templates, set)
        self.used_templates: set[str] = used_templates

    # ------------------------------------------------------------ helpers
    @property
    def round(self) -> RoundPlan:
        return ROUNDS[self.round_index]

    @property
    def finished(self) -> bool:
        return self.phase is Phase.GAMEOVER

    @property
    def fight(self) -> Fight | None:
        if self.phase in (Phase.VOTE, Phase.RESULT) and self.current < len(self.fights):
            return self.fights[self.current]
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

    def _draw_topic(self, spicy: bool) -> str:
        pool = (self.bank.spicy or self.bank.topics) if spicy else self.bank.topics
        fresh = [t for t in pool if t not in self.used_topics]
        if not fresh:
            self.used_topics.difference_update(pool)
            fresh = list(pool)
        picked = self.ctx.rng.choice(fresh)
        self.used_topics.add(picked)
        return picked

    def _draw_template(self, spicy: bool) -> Template:
        clean = [t for t in self.bank.templates if not t.x_rated]
        pool = ([t for t in self.bank.templates if t.x_rated] or clean) if spicy else clean
        fresh = [t for t in pool if t.id not in self.used_templates]
        if not fresh:
            self.used_templates.difference_update(t.id for t in pool)
            fresh = pool
        picked = self.ctx.rng.choice(fresh)
        self.used_templates.add(picked.id)
        return picked

    # ------------------------------------------------------------ flow
    def start(self) -> None:
        self._start_round()

    def _start_round(self) -> None:
        self.deltas = dict.fromkeys(self.players, 0)
        self.fights = []
        self._enter(Phase.INTRO, self.timings.intro, self._start_writing)

    def _build_fights(self) -> list[Fight]:
        """Players in a random circle, each fighting both neighbours: two memes per player,
        two players per meme. With 18+ on, every other fight has an 18+ topic and picture."""
        circle = list(self.players)
        self.ctx.rng.shuffle(circle)
        fights = []
        for i, pid in enumerate(circle):
            spicy = self.spicy_turns.next()
            fights.append(
                Fight(
                    id=f"r{self.round_index}f{i}",
                    players=(pid, circle[(i + 1) % len(circle)]),
                    topic=self._draw_topic(spicy),
                    template=self._draw_template(spicy),
                )
            )
        self.ctx.rng.shuffle(fights)
        return fights

    def _start_writing(self) -> None:
        self.fights = self._build_fights()
        self.current = 0
        most = max(sum(len(f.template.boxes) for f in self._fights_of(pid)) for pid in self.players)
        seconds = self.timings.write + most * self.timings.write_per_box
        self._enter(Phase.WRITE, seconds, self._finish_writing)

    def _fights_of(self, pid: str) -> list[Fight]:
        return [f for f in self.fights if pid in f.players]

    def _to_caption(self, pid: str) -> Fight | None:
        return next((f for f in self._fights_of(pid) if pid not in f.captions), None)

    def _finish_writing(self) -> None:
        for f in self.fights:
            order = [p for p in f.players if p in f.captions]
            self.ctx.rng.shuffle(order)
            f.order = order
        self.current = 0
        self._start_fight()

    def _start_fight(self) -> None:
        while self.current < len(self.fights):
            f = self.fights[self.current]
            if len(f.contenders) > 1:
                self._enter(Phase.VOTE, self.timings.vote, self._score_fight)
                return
            if f.contenders:  # forfeit: the only meme wins outright
                self._award(f, {f.contenders[0]: BASE_POINTS * self.round.multiplier})
                f.winners = list(f.contenders)
                self._enter(Phase.RESULT, self.timings.result, self._next_fight)
                return
            self.current += 1  # nobody captioned at all: skip silently
        self._enter(Phase.SCORES, self.timings.scores, self._advance)

    def _voters(self, f: Fight) -> list[str]:
        """Everyone who isn't in the fight."""
        return [p for p in self.players if p not in f.players]

    def _award(self, f: Fight, points: dict[str, int]) -> None:
        f.points = points
        for pid, pts in points.items():
            self.scores[pid] += pts
            self.deltas[pid] += pts

    def _score_fight(self) -> None:
        f = self.fights[self.current]
        mult = self.round.multiplier
        counts = dict.fromkeys(f.contenders, 0)
        for author in f.votes.values():
            counts[author] += 1
        total = sum(counts.values())
        points = {
            a: round(BASE_POINTS * mult * c / total) if total else 0 for a, c in counts.items()
        }
        best = max(counts.values(), default=0)
        if best > 0:
            f.winners = [a for a, c in counts.items() if c == best]
            for w in f.winners:
                points[w] += WIN_BONUS * mult
            if total > 1 and best == total:
                f.sweep = True
                points[f.winners[0]] += SWEEP_BONUS * mult
        self._award(f, points)
        self._enter(Phase.RESULT, self.timings.result, self._next_fight)

    def _next_fight(self) -> None:
        self.current += 1
        self._start_fight()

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
            case "write":
                self._act_write(player_id, action.get("fightId"), action.get("captions"))
            case "vote":
                self._act_vote(player_id, action.get("memeId"))
            case _:
                raise GameError("Unknown action")

    def _act_write(self, pid: str, fight_id: object, captions: object) -> None:
        self._require(Phase.WRITE)
        f = next((f for f in self._fights_of(pid) if f.id == fight_id), None)
        if f is None:
            raise GameError("That meme isn't yours")
        if pid in f.captions:
            raise GameError("You already made this meme")
        if not isinstance(captions, list) or len(captions) != len(f.template.boxes):
            raise GameError("That doesn't fit this meme")
        texts = [" ".join(c.split())[:MAX_CAPTION] if isinstance(c, str) else "" for c in captions]
        if not all(texts):
            raise GameError(f"Write something for {ascii_uppercase[texts.index('')]}!")
        f.captions[pid] = tuple(texts)
        self.ctx.notify()
        if all(p in fight.captions for fight in self.fights for p in fight.players):
            self._finish_writing()

    def _act_vote(self, pid: str, meme_id: object) -> None:
        self._require(Phase.VOTE)
        f = self.fights[self.current]
        if pid not in self._voters(f):
            raise GameError("You can't vote on this one")
        if pid in f.votes:
            raise GameError("You already voted")
        author = f.author_of(meme_id)
        if author is None:
            raise GameError("Unknown meme")
        f.votes[pid] = author
        self.ctx.notify()
        if all(v in f.votes for v in self._voters(f)):
            self._score_fight()

    def handle_display_action(self, action: JsonDict) -> None:
        if action.get("type") != "skip":
            raise GameError("Unknown action")
        match self.phase:
            case Phase.INTRO:
                self._start_writing()
            case Phase.WRITE:
                self._finish_writing()
            case Phase.VOTE:
                self._score_fight()
            case Phase.RESULT:
                self._next_fight()
            case Phase.SCORES:
                self._advance()
            case Phase.GAMEOVER:
                pass

    # ------------------------------------------------------------ views
    def _memes(self, f: Fight) -> list[MemeView]:
        return [MemeView(id=f.meme_id(a), captions=list(f.captions[a])) for a in f.contenders]

    def _done(self) -> list[str]:
        if self.phase is Phase.WRITE:
            return [p for p in self.players if self._to_caption(p) is None]
        f = self.fight
        if self.phase is Phase.VOTE and f is not None:
            return list(f.votes)
        return []

    def _score_lines(self) -> list[ScoreLine]:
        lines = [ScoreLine(id=p, score=self.scores[p], delta=self.deltas[p]) for p in self.players]
        return sorted(lines, key=lambda s: -s.score)

    def _results(self, f: Fight) -> list[ResultLine]:
        lines: list[ResultLine] = []
        for a in f.players:
            caption = f.captions.get(a)
            lines.append(
                ResultLine(
                    author=a,
                    captions=list(caption) if caption else None,
                    voters=[v for v, c in f.votes.items() if c == a],
                    points=f.points.get(a, 0),
                )
            )
        return lines

    def display_view(self) -> JsonDict:
        f = self.fight
        over = self.phase is Phase.GAMEOVER
        best = max(self.scores.values(), default=0)
        return DisplayView(
            phase=self.phase,
            phase_started_at=int(self.phase_started_at * 1000),
            deadline=self.deadline_ms(),
            round_name=self.round.name,
            multiplier=self.round.multiplier,
            fight_number=self.current + 1,
            fight_count=len(self.fights),
            topic=f.topic if f else None,
            template_name=f.template.name if f else None,
            template_image=f.template.image if f else None,
            boxes=list(f.template.boxes) if f else [],
            memes=self._memes(f) if f else [],
            voters=self._voters(f) if f else [],
            done=self._done(),
            results=self._results(f) if f and self.phase is Phase.RESULT else [],
            winners=f.winners if f and self.phase is Phase.RESULT else [],
            sweep=bool(f and f.sweep and self.phase is Phase.RESULT),
            forfeit=bool(f and self.phase is Phase.RESULT and len(f.contenders) == 1),
            scores=self._score_lines(),
            game_winners=[p for p in self.players if self.scores[p] == best] if over else [],
        ).dump()

    def player_view(self, player_id: str) -> JsonDict:
        f = self.fight
        lines = self._score_lines()
        rank = next((i + 1 for i, s in enumerate(lines) if s.id == player_id), 0)
        is_author = bool(f and player_id in f.contenders)
        voting = self.phase is Phase.VOTE and f is not None
        can_vote = bool(voting and f and player_id in self._voters(f))
        voted_for = f.meme_id(f.votes[player_id]) if f and player_id in f.votes else None
        mine = self._fights_of(player_id)
        # The meme on this phone: the next one to caption, or the one being voted on.
        shown = self._to_caption(player_id) if self.phase is Phase.WRITE else f
        return PlayerView(
            phase=self.phase,
            deadline=self.deadline_ms(),
            round_name=self.round.name,
            topic=shown.topic if shown else None,
            template_name=shown.template.name if shown else None,
            template_image=shown.template.image if shown else None,
            boxes=list(shown.template.boxes) if shown else [],
            fight_id=shown.id if shown and self.phase is Phase.WRITE else None,
            written=sum(player_id in m.captions for m in mine),
            to_write=len(mine),
            memes=self._memes(f) if f and can_vote else [],
            is_author=is_author,
            can_vote=can_vote,
            voted_for=voted_for,
            score=self.scores.get(player_id, 0),
            delta=self.deltas.get(player_id, 0),
            rank=rank,
        ).dump()
