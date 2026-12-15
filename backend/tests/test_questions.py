import pytest

from app.games.fakeout.questions import DEFAULT_PATH, load_bank, parse_bank


def test_bundled_file_loads() -> None:
    bank = load_bank(DEFAULT_PATH)
    assert len(bank.normal) > 100
    assert len(bank.final) > 10
    assert all(q.answer for q in bank.normal)


def test_parse_bank_defaults_final_to_normal() -> None:
    bank = parse_bank({"normal": [{"category": "c", "question": "q", "answer": "a"}]})
    assert bank.final == bank.normal
    assert bank.normal[0].suggestions == ()


def test_parse_bank_rejects_empty() -> None:
    with pytest.raises(ValueError, match="no 'normal'"):
        parse_bank({"normal": []})
