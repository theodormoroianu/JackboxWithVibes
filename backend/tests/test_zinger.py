from __future__ import annotations

import random
from typing import Any

import pytest

from app.games.base import GameContext, GameError
from app.games.zinger.game import (
    PROMPTS_PATH,
    Phase,
    PromptBank,
    Timings,
    ZingerGame,
    load_prompts,
    spoken_prompt,
)
from app.scheduler import FakeScheduler

BANK = PromptBank(
    normal=tuple(f"Prompt {i}" for i in range(30)),
    personal=("Secret of {player}",),
    final=("Final prompt",),
)


class Z:
    def __init__(self, players: list[str], options: dict[str, Any] | None = None) -> None:
        self.scheduler = FakeScheduler()
        ctx = GameContext(
            scheduler=self.scheduler,
            player_ids=players,
            names={p: p.upper() for p in players},
            notify=lambda: None,
            rng=random.Random(7),
            options=options or {},
        )
        self.game = ZingerGame(ctx, bank=BANK, timings=Timings())
        self.game.start()

    def act(self, player: str, **action: Any) -> None:
        self.game.handle_player_action(player, action)

    def answer_all(self, skip: frozenset[str] = frozenset()) -> None:
        assert self.game.phase is Phase.ANSWER
        for p in self.game.players:
            if p in skip:
                continue
            for pending in self.game.player_view(p)["pending"]:
                if self.game.round.final:
                    texts = [f"{p} says hi {i}" for i in range(3)]
                    self.act(p, type="answer", matchupId=pending["matchupId"], texts=texts)
                else:
                    self.act(p, type="answer", matchupId=pending["matchupId"], text=f"{p} says hi")

    def vote_first(self) -> None:
        """Every eligible voter votes for the first answer they can see."""
        assert self.game.phase is Phase.VOTE
        for p in self.game.players:
            if self.game.phase is not Phase.VOTE:
                return
            view = self.game.player_view(p)
            if view["canVote"]:
                self.act(p, type="vote", answerId=view["answers"][0]["id"])


@pytest.fixture
def z() -> Z:
    h = Z(["a", "b", "c"])
    h.scheduler.run_next()  # intro -> answer
    return h


def test_prompt_file_loads() -> None:
    bank = load_prompts(PROMPTS_PATH)
    assert len(bank.normal) >= 100
    assert all("{player}" in p for p in bank.personal)


def test_prompts_may_be_objects_with_an_x_rated_flag(tmp_path: Any) -> None:
    path = tmp_path / "zinger.json"
    path.write_text(
        '{"normal": ["Plain", {"text": "Spicy", "x-rated": true}], "final": [{"text": "Last"}]}',
        encoding="utf-8",
    )
    bank = load_prompts(path)
    assert bank.normal == ("Plain",)
    assert bank.spicy_normal == ("Spicy",)
    assert bank.final == ("Last",)


def test_blanks_are_spoken_as_blank() -> None:
    assert spoken_prompt("The worst _____ ever") == "The worst blank ever"


def test_each_player_gets_two_prompts_each_prompt_two_players(z: Z) -> None:
    assert len(z.game.matchups) == 3
    for p in "abc":
        assert z.game.player_view(p)["toAnswer"] == 2
    for m in z.game.matchups:
        assert len(set(m.players)) == 2
        assert "{player}" not in m.prompt


def test_answers_validated(z: Z) -> None:
    mid = z.game.player_view("a")["pending"][0]["matchupId"]
    with pytest.raises(GameError, match="Type something"):
        z.act("a", type="answer", matchupId=mid, text="   ")
    other = next(m for m in z.game.matchups if "a" not in m.players)
    with pytest.raises(GameError, match="not your prompt"):
        z.act("a", type="answer", matchupId=other.id, text="hey")
    z.act("a", type="answer", matchupId=mid, text="hey")
    with pytest.raises(GameError, match="already answered"):
        z.act("a", type="answer", matchupId=mid, text="again")


def test_duel_voting_and_sweep(z: Z) -> None:
    z.answer_all()
    assert z.game.phase is Phase.VOTE
    m = z.game.matchups[0]
    voter = next(p for p in "abc" if p not in m.players)
    authors = z.game.player_view(m.players[0])
    assert authors["canVote"] is False
    view = z.game.player_view(voter)
    # answers are anonymous
    assert all(a["id"] not in "abc" for a in view["answers"])
    with pytest.raises(GameError, match="can't vote"):
        z.act(m.players[0], type="vote", answerId=view["answers"][0]["id"])
    z.act(voter, type="vote", answerId=view["answers"][0]["id"])
    assert z.game.phase is Phase.RESULT
    winner = m.order[0]
    # 1 voter of 1 = 100%, but a single voter can't make a sweep
    assert m.points[winner] == 1000 + 100
    assert not m.sweep
    assert z.game.display_view()["results"][0]["author"] in m.players


def test_forfeit_and_empty_matchups(z: Z) -> None:
    z.answer_all(skip=frozenset({"a"}))
    z.scheduler.run_next()  # answer timeout
    # matchups with 'a' are forfeits won by the other player; no vote needed
    phases = []
    while z.game.phase is not Phase.SCORES:
        phases.append(z.game.phase)
        if z.game.phase is Phase.VOTE:
            z.vote_first()
        else:
            z.scheduler.run_next()
    assert Phase.RESULT in phases
    assert z.game.scores["a"] == 0
    assert z.game.scores["b"] > 0
    assert z.game.scores["c"] > 0


def test_full_game_with_final(z: Z) -> None:
    for _ in range(2):
        z.answer_all()
        while z.game.phase is not Phase.SCORES:
            if z.game.phase is Phase.VOTE:
                z.vote_first()
            else:
                z.scheduler.run_next()
        z.scheduler.run_next()  # scores -> intro
        z.scheduler.run_next()  # intro -> answer
    assert z.game.round.final
    assert len(z.game.matchups) == 1
    assert z.game.player_view("a")["toAnswer"] == 1
    mid = z.game.matchups[0].id
    with pytest.raises(GameError, match="all 3"):
        z.act("a", type="answer", matchupId=mid, text="just one")
    with pytest.raises(GameError, match="all 3"):
        z.act("a", type="answer", matchupId=mid, texts=["one", "two", "  "])
    z.act("a", type="answer", matchupId=mid, texts=["  one ", "two", "three"])
    assert z.game.matchups[0].answers["a"] == "one\ntwo\nthree"
    z.answer_all(skip=frozenset("a"))
    assert z.game.phase is Phase.VOTE
    assert z.game.deadline_ms() == int((z.scheduler.now() + 90) * 1000)
    # In the final everyone votes, but never for themselves.
    for p in "abc":
        ids = [a["id"] for a in z.game.player_view(p)["answers"]]
        assert z.game.matchups[0].answer_id(p) not in ids
    z.vote_first()
    assert z.game.phase is Phase.RESULT
    z.scheduler.run_next()
    z.scheduler.run_next()
    assert z.game.phase is Phase.GAMEOVER
    assert z.game.display_view()["gameWinners"]
    assert z.scheduler.pending == 0


def test_sweep_bonus_with_two_voters() -> None:
    h = Z(["a", "b", "c", "d"])
    h.scheduler.run_next()
    h.answer_all()
    m = h.game.matchups[0]
    target = m.answer_id(m.order[0])
    for p in "abcd":
        if p not in m.players:
            h.act(p, type="vote", answerId=target)
    assert m.sweep
    assert m.points[m.order[0]] == 1000 + 100 + 250
    assert m.points[m.order[1]] == 0


def write_all_prompts(h: Z) -> None:
    assert h.game.phase is Phase.PROMPT
    for p in h.game.players:
        h.act(p, type="prompt", text=f"prompt by {p}")


def skip_to_next_round(h: Z) -> None:
    """From a round's prompt phase to the next round's prompt phase."""
    write_all_prompts(h)
    h.answer_all()
    while h.game.phase is not Phase.SCORES:
        h.game.handle_display_action({"type": "skip"})
    h.game.handle_display_action({"type": "skip"})  # scores -> next round intro
    h.scheduler.run_next()  # intro -> prompt


def test_player_prompts_each_prompt_goes_to_two_others() -> None:
    h = Z(["a", "b", "c", "d"], options={"playerPrompts": True})
    h.scheduler.run_next()  # intro -> prompt
    assert h.game.phase is Phase.PROMPT
    assert all(h.game.player_view(p)["canWrite"] for p in "abcd")
    write_all_prompts(h)
    assert h.game.phase is Phase.ANSWER
    assert len(h.game.matchups) == 4
    for m in h.game.matchups:
        author = m.prompt.removeprefix("prompt by ")
        assert author in "abcd"
        assert author not in m.players  # you never answer your own prompt
        assert len(m.players) == 2
    for p in "abcd":
        assert h.game.player_view(p)["toAnswer"] == 2


def test_player_prompts_timeout_falls_back_to_the_bank() -> None:
    h = Z(["a", "b", "c"], options={"playerPrompts": True})
    h.scheduler.run_next()  # intro -> prompt
    h.scheduler.run_next()  # prompt timer runs out, nobody wrote
    assert h.game.phase is Phase.ANSWER
    assert all(m.prompt.startswith("Prompt ") for m in h.game.matchups)


def test_prompt_action_rejected_when_the_option_is_off(z: Z) -> None:
    with pytest.raises(GameError):
        z.act("a", type="prompt", text="my prompt")


def test_player_prompts_final_is_written_by_the_lowest_score() -> None:
    h = Z(["a", "b", "c"], options={"playerPrompts": True})
    h.scheduler.run_next()  # intro -> prompt (round 1)
    skip_to_next_round(h)  # -> round 2 prompt
    skip_to_next_round(h)  # -> final round prompt
    assert h.game.round.final
    h.game.scores["a"] = 0
    h.game.scores["b"] = 500
    h.game.scores["c"] = 900
    h.game._start_prompt_writing()  # re-pick the author with the new scores
    assert h.game.prompt_author == "a"
    assert h.game.player_view("a")["canWrite"] is True
    assert h.game.player_view("b")["canWrite"] is False
    with pytest.raises(GameError):
        h.act("b", type="prompt", text="not my turn")
    h.act("a", type="prompt", text="the final prompt by a")
    assert h.game.phase is Phase.ANSWER
    m = h.game.matchups[0]
    assert m.prompt == "the final prompt by a"
    assert m.players == ["b", "c"]  # the author sits out the final
    assert h.game.display_view()["promptAuthor"] == "a"
    # The author still votes; the others answer.
    h.answer_all()
    assert h.game.phase is Phase.VOTE
    assert h.game.player_view("a")["canVote"] is True
