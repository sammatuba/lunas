import pytest

from data_foundation.pipeline import restore_lost_letters

WORDS = ["PARA\u00d1AQUE", "NI\u00d1O", "BI\u00d1AN", "BI\u00d1ANG"]


def restored(value: str) -> str:
    return restore_lost_letters(value, "?\ufffd", WORDS)


def test_reviewed_words_get_their_letter_back() -> None:
    assert restored("CITY OF PARA?AQUE") == "CITY OF PARA\u00d1AQUE"
    assert restored("UHBI-PARA\ufffdAQUE, STO. Ni\ufffdo") == (
        "UHBI-PARA\u00d1AQUE, STO. Ni\u00f1o"
    )
    assert restored("BI?AN AND BI?ANG") == "BI\u00d1AN AND BI\u00d1ANG"


def test_other_text_is_left_alone() -> None:
    assert restored("NINO ? 12") == "NINO ? 12"


@pytest.mark.parametrize("value", ["CA?AS", "WHAT?", "PARA??QUE"])
def test_an_unreviewed_word_stops(value: str) -> None:
    with pytest.raises(ValueError):
        restored(value)
