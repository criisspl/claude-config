import pytest

from pixelalt.audit import IssueType, audit, is_generic
from pixelalt.scraper import Image


def img(alt, decorative=False):
    return Image(url="https://x.test/a.png", alt=alt, decorative=decorative)


def test_missing_alt():
    assert [h.type for h in audit([img(None)])] == [IssueType.MISSING_ALT]


def test_empty_alt_not_allowed():
    assert [h.type for h in audit([img("  ")])] == [IssueType.EMPTY_ALT]


def test_empty_alt_on_decorative_is_valid():
    assert audit([img("", decorative=True)]) == []


@pytest.mark.parametrize("alt", ["imagen", "Foto 3", "IMG_2041.jpg", "logo", "image"])
def test_generic_alt(alt):
    assert is_generic(alt)
    assert [h.type for h in audit([img(alt)])] == [IssueType.GENERIC_ALT]


def test_good_alt():
    assert audit([img("Cat sleeping on a blue sofa")]) == []
