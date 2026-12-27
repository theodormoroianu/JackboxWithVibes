from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any

import pytest

from app.games.base import SPICY, GameContext, GameError
from app.games.meme.game import (
    CLASSIC_BOXES,
    DATA_PATH,
    ContentBank,
    MemeGame,
    Phase,
    Template,
    TextBox,
    Timings,
    load_content,
)
from app.scheduler import FakeScheduler

BANK = ContentBank(
    description="Test content",
    topics=tuple(f"Topic {i}" for i in range(30)),
    templates=tuple(
        Template(id=f"t{i}", name=f"Template {i}", image=f"/art/memes/t{i}.jpg") for i in range(30)
    ),
)


class M:
    def __init__(
        self, players: list[str], bank: ContentBank = BANK, spicy: bool = False, seed: int = 7
    ) -> None:
        self.scheduler = FakeScheduler()
        ctx = GameContext(
            scheduler=self.scheduler,
            player_ids=players,
            names={p: p.upper() for p in players},
            notify=lambda: None,
            rng=random.Random(seed),
            options={SPICY: spicy},
        )
        self.game = MemeGame(ctx, bank=bank, timings=Timings())
        self.game.start()

    def act(self, player: str, **action: Any) -> None:
        self.game.handle_player_action(player, action)

    def write(self, player: str, captions: Any, fight: int = 0) -> None:
        """Caption the player's first or second meme."""
        f = [f for f in self.game.fights if player in f.players][fight]
        self.act(player, type="write", fightId=f.id, captions=captions)

    def write_all(self, skip: frozenset[str] = frozenset()) -> None:
        assert self.game.phase is Phase.WRITE
        for f in self.game.fights:
            for p in f.players:
                if p not in skip:
                    texts = [f"{p} text {i}" for i in range(len(f.template.boxes))]
                    self.act(p, type="write", fightId=f.id, captions=texts)

    def vote_first(self) -> None:
        """Every player votes for the first meme they can see."""
        assert self.game.phase is Phase.VOTE
        for p in self.game.players:
            if self.game.phase is not Phase.VOTE:
                return
            view = self.game.player_view(p)
            if view["canVote"]:
                self.act(p, type="vote", memeId=view["memes"][0]["id"])

    def play_round(self) -> None:
        """Caption everything, then drive the fight cycle to the next round or scores."""
        if self.game.phase is Phase.INTRO:
            self.scheduler.run_next()  # intro -> write
        self.write_all()
        while self.game.phase not in (Phase.INTRO, Phase.SCORES, Phase.GAMEOVER):
            if self.game.phase is Phase.VOTE:
                self.vote_first()
            else:
                self.scheduler.run_next()

    def next_round(self) -> None:
        self.play_round()
        assert self.game.phase is Phase.SCORES
        self.scheduler.run_next()  # scores -> next intro, or game over


@pytest.fixture
def m() -> M:
    h = M(["a", "b", "c"])
    h.scheduler.run_next()  # intro -> write
    return h


def test_data_path_points_at_the_per_game_file() -> None:
    assert Path(__file__).resolve().parents[1] / "data" / "games" / "meme.json" == DATA_PATH


def test_load_content_reads_the_documented_format(tmp_path: Path) -> None:
    path = tmp_path / "meme.json"
    path.write_text(
        json.dumps(
            {
                "description": "Test content",
                "topics": ["Monday mornings", "Family dinners"],
                "templates": [
                    {"id": "drake", "name": "Drake Hotline Bling", "image": "/art/memes/drake.jpg"},
                    {"id": "distracted", "image": "/art/memes/distracted.jpg"},
                ],
            }
        ),
        encoding="utf-8",
    )
    bank = load_content(path)
    assert bank.description == "Test content"
    assert bank.topics == ("Monday mornings", "Family dinners")
    assert bank.templates[0] == Template(
        id="drake", name="Drake Hotline Bling", image="/art/memes/drake.jpg"
    )
    assert bank.templates[1].name == "distracted"  # the name defaults to the id


def test_load_content_rejects_empty_pools(tmp_path: Path) -> None:
    path = tmp_path / "meme.json"
    path.write_text('{"description": "x", "topics": [], "templates": []}', encoding="utf-8")
    with pytest.raises(ValueError, match="topics"):
        load_content(path)


@pytest.mark.parametrize("count", range(3, 9))
def test_everyone_gets_two_memes_and_every_meme_is_a_duel(count: int) -> None:
    h = M([f"p{i}" for i in range(count)])
    h.scheduler.run_next()  # intro -> write
    assert len(h.game.fights) == count
    for f in h.game.fights:
        assert len(set(f.players)) == 2
    for p in h.game.players:
        assert sum(p in f.players for f in h.game.fights) == 2
    assert len({f.topic for f in h.game.fights}) == count
    assert len({f.template.id for f in h.game.fights}) == count


def test_phones_get_their_memes_one_after_the_other(m: M) -> None:
    first = m.game.player_view("a")
    assert (first["written"], first["toWrite"]) == (0, 2)
    mine = [f for f in m.game.fights if "a" in f.players]
    assert first["fightId"] == mine[0].id
    assert first["topic"] == mine[0].topic
    assert first["templateImage"] == mine[0].template.image
    m.write("a", ["t", "b"])
    assert m.game.display_view()["done"] == []
    second = m.game.player_view("a")
    assert (second["written"], second["fightId"]) == (1, mine[1].id)
    m.write("a", ["t", "b"], fight=1)
    assert m.game.player_view("a")["fightId"] is None
    assert m.game.display_view()["done"] == ["a"]


def test_rounds_multiply_the_points() -> None:
    h = M(["a", "b", "c"])
    assert h.game.display_view()["multiplier"] == 1
    used = set()
    for expected in (1, 2, 3):
        assert h.game.display_view()["multiplier"] == expected
        h.scheduler.run_next()  # intro -> write
        used |= {f.template.id for f in h.game.fights}
        h.next_round()
    assert len(used) == 9  # no repeats within a game


def test_content_pools_reset_when_exhausted() -> None:
    bank = ContentBank(
        description="tiny",
        topics=("T1", "T2"),
        templates=(
            Template(id="x", name="X", image="/art/memes/x.jpg"),
            Template(id="y", name="Y", image="/art/memes/y.jpg"),
        ),
    )
    h = M(["a", "b", "c"], bank=bank)
    for _ in range(3):
        h.next_round()  # three fights a round: runs out at once, no crash
    assert h.game.phase is Phase.GAMEOVER


def test_write_validated(m: M) -> None:
    with pytest.raises(GameError, match="something for A"):
        m.write("a", ["   ", "bottom"])
    with pytest.raises(GameError, match="something for B"):
        m.write("a", ["top", 5])
    for wrong in (None, "top", ["top"], ["a", "b", "c"]):
        with pytest.raises(GameError, match="doesn't fit"):
            m.write("a", wrong)
    other = next(f for f in m.game.fights if "a" not in f.players)
    for not_mine in (other.id, None, "nope"):
        with pytest.raises(GameError, match="isn't yours"):
            m.act("a", type="write", fightId=not_mine, captions=["top", "bottom"])
    m.write("a", ["top", "bottom"])
    with pytest.raises(GameError, match="already made this meme"):
        m.write("a", ["top", "bottom"])
    with pytest.raises(GameError, match="Not right now"):
        m.act("a", type="vote", memeId="f0m0")
    with pytest.raises(GameError, match="not in this game"):
        m.act("zz", type="write", captions=["top", "bottom"])
    with pytest.raises(GameError, match="Unknown action"):
        m.act("a", type="dance")


def test_captions_are_normalized_and_truncated(m: M) -> None:
    m.write("a", ["  hello   there  ", "x" * 100])
    f = next(f for f in m.game.fights if "a" in f.players)
    assert f.captions["a"] == ("hello there", "x" * 60)


def test_fighters_sit_out_a_duel_and_outsiders_score_it() -> None:
    h = M(["a", "b", "c", "d"])
    h.scheduler.run_next()  # intro -> write
    h.write_all()
    assert h.game.phase is Phase.VOTE
    f = h.game.fights[0]
    author, other = f.order
    outsiders = [p for p in h.game.players if p not in f.players]
    # With one opponent there's nothing to choose, so fighters don't vote.
    assert h.game.player_view(author)["canVote"] is False
    with pytest.raises(GameError, match="can't vote"):
        h.act(author, type="vote", memeId=f.meme_id(other))
    assert h.game.display_view()["voters"] == outsiders
    target = f.meme_id(author)
    with pytest.raises(GameError, match="Unknown meme"):
        h.act(outsiders[0], type="vote", memeId="nope")
    h.act(outsiders[0], type="vote", memeId=target)
    assert h.game.player_view(outsiders[0])["votedFor"] == target
    with pytest.raises(GameError, match="already voted"):
        h.act(outsiders[0], type="vote", memeId=target)
    h.act(outsiders[1], type="vote", memeId=target)
    assert h.game.phase is Phase.RESULT
    assert f.points == {author: 1000 + 100 + 250, other: 0}
    view = h.game.display_view()
    assert [line["author"] for line in view["results"]] == list(f.players)
    assert view["winners"] == [author]
    assert view["sweep"] is True


def test_tied_duel_splits_the_points() -> None:
    h = M(["a", "b", "c", "d"])
    h.scheduler.run_next()  # intro -> write
    h.write_all()
    f = h.game.fights[0]
    outsiders = [p for p in h.game.players if p not in f.players]
    for voter, author in zip(outsiders, f.order, strict=True):
        h.act(voter, type="vote", memeId=f.meme_id(author))
    assert h.game.phase is Phase.RESULT
    assert sorted(f.winners) == sorted(f.order)
    assert not f.sweep
    assert set(f.points.values()) == {500 + 100}


def test_a_dissenting_vote_is_not_a_sweep() -> None:
    h = M(["a", "b", "c", "d", "e"])
    h.scheduler.run_next()  # intro -> write
    h.write_all()
    f = h.game.fights[0]
    outsiders = [p for p in h.game.players if p not in f.players]
    for voter, author in zip(outsiders, [f.order[0], f.order[0], f.order[1]], strict=True):
        h.act(voter, type="vote", memeId=f.meme_id(author))
    assert f.winners == [f.order[0]]
    assert not f.sweep


def test_with_three_players_the_third_decides_and_there_is_no_sweep(m: M) -> None:
    m.write_all()
    f = m.game.fights[0]
    (judge,) = (p for p in m.game.players if p not in f.players)
    assert m.game.display_view()["voters"] == [judge]
    m.act(judge, type="vote", memeId=f.meme_id(f.order[0]))
    assert f.points == {f.order[0]: 1100, f.order[1]: 0}
    assert not f.sweep


def test_every_real_template_has_its_image() -> None:
    root = DATA_PATH.parents[3]
    templates = load_content().templates
    assert len({t.id for t in templates}) == len(templates)
    on_disk = {f"/art/memes/{p.name}" for p in (root / "art" / "memes").glob("*.jpg")}
    assert {t.image for t in templates} == on_disk


def test_forfeit_and_empty_fights() -> None:
    h = M(["a", "b", "c", "d"])
    h.scheduler.run_next()  # intro -> write
    h.write_all(skip=frozenset({"a"}))
    h.scheduler.run_next()  # write timeout
    phases = []
    while h.game.phase not in (Phase.INTRO, Phase.SCORES, Phase.GAMEOVER):
        phases.append(h.game.phase)
        if h.game.phase is Phase.VOTE:
            h.vote_first()
        else:
            h.scheduler.run_next()
    assert Phase.RESULT in phases
    assert h.game.scores["a"] == 0
    for f in h.game.fights:
        if "a" in f.players:
            (partner,) = (p for p in f.players if p != "a")
            assert f.winners == [partner]
            assert f.points == {partner: 1000}  # the forfeit is won outright


def test_nobody_wrote_skips_all_fights() -> None:
    h = M(["a", "b", "c", "d"])
    h.scheduler.run_next()  # intro -> write
    h.scheduler.run_next()  # write timeout, nobody captioned
    assert h.game.phase is Phase.SCORES
    assert all(score == 0 for score in h.game.scores.values())


def test_display_skip_advances_phases(m: M) -> None:
    m.write_all()
    assert m.game.phase is Phase.VOTE
    m.game.handle_display_action({"type": "skip"})  # vote -> result
    assert m.game.phase is Phase.RESULT
    for _ in range(4):  # the other two fights: vote -> result -> vote -> result
        m.game.handle_display_action({"type": "skip"})
    assert m.game.phase is Phase.RESULT
    m.game.handle_display_action({"type": "skip"})  # result -> scores
    assert m.game.phase is Phase.SCORES
    m.game.handle_display_action({"type": "skip"})  # scores -> next round
    assert m.game.phase is Phase.INTRO
    assert m.game.round_index == 1
    with pytest.raises(GameError, match="Unknown action"):
        m.game.handle_display_action({"type": "nope"})


def test_full_game(m: M) -> None:
    for round_index in range(3):
        assert m.game.round_index == round_index
        m.next_round()  # the scoreboard shows after every round
    assert m.game.phase is Phase.GAMEOVER
    assert m.game.finished
    assert m.game.display_view()["multiplier"] == 3
    assert m.game.display_view()["gameWinners"]
    assert m.scheduler.pending == 0


def test_a_panel_meme_has_one_caption_per_box() -> None:
    boxes = tuple(TextBox(x=0, y=i * 25, w=50, h=25, style="plain") for i in range(4))
    template = Template(id="brain", name="Brain", image="/art/memes/brain.jpg", boxes=boxes)
    h = M(["a", "b", "c"], bank=ContentBank("x", ("T",), (template,)))
    h.scheduler.run_next()  # intro -> write
    view = h.game.player_view("a")
    assert [b["y"] for b in view["boxes"]] == [0, 25, 50, 75]
    assert view["boxes"][0]["style"] == "plain"
    # Two memes of four boxes each.
    assert view["deadline"] == int((h.scheduler.now() + 50 + 8 * 20) * 1000)
    for f in h.game.fights:
        for p in f.players:
            h.act(p, type="write", fightId=f.id, captions=[f"{p}{i}" for i in range(4)])
    assert h.game.phase is Phase.VOTE
    author = h.game.fights[0].order[0]
    assert h.game.display_view()["memes"][0]["captions"] == [f"{author}{i}" for i in range(4)]


def test_ordinary_templates_have_a_top_and_a_bottom_box(m: M) -> None:
    assert m.game.player_view("a")["boxes"] == [b.dump() for b in CLASSIC_BOXES]


@pytest.mark.parametrize("seed", range(6))
def test_18_plus_makes_half_the_fights_18_plus(seed: int) -> None:
    bank = ContentBank(
        description="x",
        topics=tuple(f"Clean {i}" for i in range(20)),
        templates=tuple(
            Template(id=f"{kind}{i}", name="n", image="i", x_rated=kind == "dirty")
            for kind in ("clean", "dirty")
            for i in range(20)
        ),
        spicy=tuple(f"Dirty {i}" for i in range(20)),
    )

    def dirty_fights(spicy: bool) -> int:
        h = M(["a", "b", "c", "d"], bank=bank, spicy=spicy, seed=seed)
        h.scheduler.run_next()  # intro -> write
        for f in h.game.fights:
            assert f.topic.startswith("Dirty") == f.template.x_rated
        return sum(f.template.x_rated for f in h.game.fights)

    assert dirty_fights(spicy=False) == 0
    assert dirty_fights(spicy=True) == 2


def test_real_text_boxes_lie_inside_their_picture() -> None:
    for t in load_content().templates:
        assert 1 <= len(t.boxes) <= 5, t.id
        for b in t.boxes:
            assert min(b.x, b.y) >= 0, t.id
            assert min(b.w, b.h) > 5, t.id
            assert max(b.x + b.w, b.y + b.h) <= 100, t.id
