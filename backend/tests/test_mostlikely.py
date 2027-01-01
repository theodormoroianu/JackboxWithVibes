from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any

import pytest

from app.games.base import GameContext, GameError
from app.games.mostlikely.game import (
    QUESTIONS_PATH,
    VOTE_POINTS,
    MostLikelyGame,
    Phase,
    QuestionBank,
    Timings,
    load_questions,
)
from app.scheduler import FakeScheduler

BANK = QuestionBank(
    normal=tuple(f"Who is most likely to normal {i}?" for i in range(10)),
    spicy=tuple(f"Who is most likely to spicy {i}?" for i in range(5)),
)


class H:
    def __init__(self, players: list[str], spicy: bool = False) -> None:
        self.scheduler = FakeScheduler()
        ctx = GameContext(
            scheduler=self.scheduler,
            player_ids=players,
            names={p: p.upper() for p in players},
            notify=lambda: None,
            rng=random.Random(3),
            options={"spicy": spicy},
        )
        # The real data file is owned by another agent and may not exist yet,
        # so tests always inject their own bank.
        self.game = MostLikelyGame(ctx, bank=BANK, timings=Timings())
        self.game.start()

    def act(self, player: str, **action: Any) -> None:
        self.game.handle_player_action(player, action)

    def to_vote(self) -> None:
        assert self.game.phase is Phase.INTRO
        self.scheduler.run_next()
        assert self.game.phase is Phase.VOTE


@pytest.fixture
def h() -> H:
    return H(["a", "b", "c", "d"])


def test_question_file_shape(tmp_path: Path) -> None:
    path = tmp_path / "mostlikely.json"
    path.write_text(
        json.dumps(
            {
                "description": "Most Likely questions.",
                "normal": ["Who is most likely to survive a zombie apocalypse?"],
                "spicy": ["Who is most likely to streak?"],
            }
        ),
        encoding="utf-8",
    )
    bank = load_questions(path)
    assert bank.normal == ("Who is most likely to survive a zombie apocalypse?",)
    assert bank.spicy == ("Who is most likely to streak?",)


def test_question_file_needs_normal_questions(tmp_path: Path) -> None:
    path = tmp_path / "mostlikely.json"
    path.write_text(json.dumps({"normal": [], "spicy": ["s?"]}), encoding="utf-8")
    with pytest.raises(ValueError, match="normal"):
        load_questions(path)


def test_questions_path_points_at_the_per_game_file() -> None:
    assert QUESTIONS_PATH.name == "mostlikely.json"
    assert QUESTIONS_PATH.parent.name == "games"


def test_game_info_mirrors_hot_seat() -> None:
    info = MostLikelyGame.info
    assert info.id == "mostlikely"
    assert info.title == "Most Likely"
    assert (info.min_players, info.max_players) == (3, 12)
    assert [o.id for o in info.options] == ["spicy", "language"]
    assert info.options[0].label == "18+"
    assert info.options[0].default is False


def test_one_question_per_player(h: H) -> None:
    assert h.game.turn_count == 4
    assert h.game.turn.question in BANK.normal
    assert h.game.display_view()["turnCount"] == 4


def test_voting_rules(h: H) -> None:
    h.to_vote()
    with pytest.raises(GameError):
        h.act("a", type="vote", targetId="nobody")
    with pytest.raises(GameError):
        h.act("a", type="dance")
    with pytest.raises(GameError):
        h.game.handle_player_action("zzz", {"type": "vote", "targetId": "a"})
    h.act("a", type="vote", targetId="b")
    with pytest.raises(GameError):
        h.act("a", type="vote", targetId="c")  # already voted
    assert h.game.phase is Phase.VOTE  # not everyone has voted yet
    h.scheduler.run_next()  # vote timeout
    assert h.game.phase is Phase.REVEAL
    with pytest.raises(GameError):
        h.act("b", type="vote", targetId="a")  # voting is closed


def test_you_can_vote_for_yourself(h: H) -> None:
    h.to_vote()
    h.act("a", type="vote", targetId="a")
    h.act("b", type="vote", targetId="a")
    h.act("c", type="vote", targetId="c")
    h.scheduler.run_next()  # vote timeout
    view = h.game.display_view()
    assert [(c["id"], c["voters"]) for c in view["reveal"]] == [("a", ["a", "b"]), ("c", ["c"])]
    # Your own vote counts like any other: agreeing scores, standing alone doesn't.
    assert view["points"] == {"a": 100, "b": 100}


def test_votes_stay_private_until_the_reveal(h: H) -> None:
    h.to_vote()
    h.act("a", type="vote", targetId="b")
    view = h.game.display_view()
    assert view["done"] == ["a"]
    assert view["waitingOn"] == ["a", "b", "c", "d"]
    assert view["reveal"] == []
    assert view["points"] == {}
    phone = h.game.player_view("c")
    assert phone["reveal"] == []
    assert phone["votesReceived"] == 0
    assert phone["canVote"]
    assert [c["id"] for c in phone["candidates"]] == ["a", "b", "c", "d"]
    assert [c["name"] for c in phone["candidates"]] == ["A", "B", "C", "D"]
    locked = h.game.player_view("a")
    assert locked["votedFor"] == "b"
    assert not locked["canVote"]


def test_scoring_five_vote_for_anna_three_for_bob() -> None:
    h = H(["anna", "bob", "c", "d", "e", "f", "g", "h"])
    h.to_vote()
    for p in ["bob", "c", "d", "e", "f"]:
        h.act(p, type="vote", targetId="anna")
    for p in ["anna", "g", "h"]:
        h.act(p, type="vote", targetId="bob")
    assert h.game.phase is Phase.REVEAL
    assert VOTE_POINTS == 100
    # 5 votes for Anna -> each Anna-voter gets (5-1)*100; 3 for Bob -> (3-1)*100.
    assert h.game.turn.points == {
        "bob": 400,
        "c": 400,
        "d": 400,
        "e": 400,
        "f": 400,
        "anna": 200,
        "g": 200,
        "h": 200,
    }
    assert h.game.scores["bob"] == 400
    assert h.game.scores["anna"] == 200
    view = h.game.display_view()
    assert [(c["id"], c["votes"]) for c in view["reveal"][:2]] == [("anna", 5), ("bob", 3)]
    assert view["reveal"][0]["voters"] == ["bob", "c", "d", "e", "f"]
    deltas = {s["id"]: s["delta"] for s in view["scores"]}
    assert deltas["c"] == 400
    assert deltas["g"] == 200


def test_reveal_skips_players_without_votes_and_puts_most_votes_first(h: H) -> None:
    h.to_vote()
    h.act("a", type="vote", targetId="b")
    h.act("b", type="vote", targetId="a")
    h.act("c", type="vote", targetId="a")
    h.act("d", type="vote", targetId="a")
    assert h.game.phase is Phase.REVEAL
    view = h.game.display_view()
    assert [(c["id"], c["votes"]) for c in view["reveal"]] == [
        ("a", 3),
        ("b", 1),
    ]
    assert view["reveal"][0]["voters"] == ["b", "c", "d"]
    # a's pick (b) got only a's own vote: (1-1)*100 = 0. b, c, d share a: 200 each.
    assert view["points"] == {"b": 200, "c": 200, "d": 200}
    timings = h.game.timings
    assert view["revealStepMs"] == timings.reveal_step * 1000
    assert (
        view["deadline"] - view["phaseStartedAt"]
        == (2 * timings.reveal_step + timings.reveal_tail) * 1000
    )
    phone = h.game.player_view("a")
    assert phone["votesReceived"] == 3
    assert phone["delta"] == 0
    assert [c["id"] for c in phone["reveal"]] == ["a", "b"]
    assert h.game.player_view("b")["delta"] == 200


def test_vote_timeout_scores_only_those_who_voted(h: H) -> None:
    h.to_vote()
    h.act("a", type="vote", targetId="b")
    h.act("b", type="vote", targetId="a")
    h.act("c", type="vote", targetId="a")
    h.scheduler.run_next()  # vote timeout; d never voted
    assert h.game.phase is Phase.REVEAL
    assert h.game.turn.points == {"b": 100, "c": 100}
    assert h.game.scores == {"a": 0, "b": 100, "c": 100, "d": 0}


def test_nobody_votes_means_no_points(h: H) -> None:
    h.to_vote()
    h.scheduler.run_next()
    assert h.game.phase is Phase.REVEAL
    assert h.game.turn.points == {}
    view = h.game.display_view()
    assert view["reveal"] == []
    # No cards to show, just the summary.
    assert view["deadline"] - view["phaseStartedAt"] == h.game.timings.reveal_tail * 1000


def test_spicy_option_adds_spicy_questions() -> None:
    game = H(["a", "b", "c"]).game
    assert game.pool(spicy_turn=False) == BANK.normal
    assert not any(game.spicy_turns.next() for _ in range(4))
    assert H(["a", "b", "c"], spicy=True).game.pool(spicy_turn=True) == BANK.spicy


def test_spicy_turns_alternate_between_the_lists() -> None:
    h = H(["a", "b", "c", "d"], spicy=True)
    kinds = []
    for _ in range(4):
        question = h.game.turn.question
        assert question is not None
        kinds.append("spicy" if question in BANK.spicy else "normal")
        h.to_vote()
        for p in "abcd":
            h.act(p, type="vote", targetId=next(o for o in "abcd" if o != p))
        h.scheduler.run_next()  # reveal -> scores
        h.scheduler.run_next()  # scores -> next turn (or gameover)
    assert kinds in (
        ["spicy", "normal", "spicy", "normal"],
        ["normal", "spicy", "normal", "spicy"],
    )


def test_full_game_ends_with_winner() -> None:
    h = H(["a", "b", "c"])
    for _ in range(3):
        h.to_vote()
        h.act("a", type="vote", targetId="b")
        h.act("b", type="vote", targetId="a")
        h.act("c", type="vote", targetId="a")
        assert h.game.phase is Phase.REVEAL
        h.scheduler.run_next()
        assert h.game.phase is Phase.SCORES
        h.scheduler.run_next()
    assert h.game.finished
    view = h.game.display_view()
    assert sorted(view["winners"]) == ["b", "c"]
    assert {s["id"]: s["score"] for s in view["scores"]} == {"a": 0, "b": 300, "c": 300}


def test_display_skip_walks_through_every_phase(h: H) -> None:
    with pytest.raises(GameError):
        h.game.handle_display_action({"type": "boom"})
    seen = []
    while not h.game.finished:
        seen.append(h.game.phase)
        h.game.handle_display_action({"type": "skip"})
    assert Phase.VOTE in seen
    assert Phase.SCORES in seen
