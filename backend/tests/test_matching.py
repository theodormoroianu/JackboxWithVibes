import pytest

from app.games.fakeout.matching import matches_any, normalize, same_answer


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("  The   Cat's Pajamas! ", "cats pajamas"),
        ("Café & Bar", "cafe and bar"),
        ("an apple", "apple"),
        ("A", "a"),
    ],
)
def test_normalize(raw: str, expected: str) -> None:
    assert normalize(raw) == expected


def test_same_answer_exact_and_fuzzy() -> None:
    assert same_answer("cat urine", "Cat Urine.")
    assert same_answer("catu rine", "cat urine")
    assert same_answer("cat urin", "cat urine")
    assert not same_answer("dog urine", "cat urine")
    assert not same_answer("cat", "bat")  # too short for fuzzy
    assert not same_answer("", "anything")


def test_matches_any() -> None:
    assert matches_any("feline pee", ["cat urine", "feline pee"])
    assert not matches_any("hummus", ["cat urine"])
