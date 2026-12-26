"""Reading the size of a JPEG."""

import pytest
from fairbuddy_api.domain.jpeg import read_size
from hypothesis import given
from hypothesis import strategies as st


def segment(marker: int, content: bytes = b"") -> bytes:
    return bytes([0xFF, marker, *(len(content) + 2).to_bytes(2)]) + content


def frame(width: int, height: int, marker: int = 0xC0) -> bytes:
    return segment(marker, bytes([8, *height.to_bytes(2), *width.to_bytes(2), 1, 1, 0x11, 0]))


START = b"\xff\xd8"
FRAMES = [marker for marker in range(0xC0, 0xD0) if marker not in {0xC4, 0xC8, 0xCC}]
TABLES = [0xC4, 0xCC, 0xDB, 0xDD, 0xFE, *range(0xE0, 0xF0)]


@given(
    width=st.integers(0, 65535),
    height=st.integers(0, 65535),
    kind=st.sampled_from(FRAMES),
    before=st.lists(st.tuples(st.sampled_from(TABLES), st.binary(max_size=300))),
)
def test_the_size_stands_in_the_frame(width, height, kind, before):
    tables = b"".join(segment(*table) for table in before)
    jpeg = START + tables + frame(width, height, kind)
    assert read_size(jpeg) == (width, height)
    # The first one counts, and what a camera hides in a table does not.
    assert read_size(jpeg + frame(1, 1)) == (width, height)
    assert read_size(START + segment(0xE1, START + frame(9, 9)) + tables + frame(width, height)) == (width, height)


@given(st.binary(max_size=200))
def test_anything_else_has_no_size(noise):
    assert read_size(noise.removeprefix(START)) is None
    assert read_size(START + b"\x00" + noise + frame(1, 1)) is None


@pytest.mark.parametrize("marker", [m for m in range(256) if m not in {*FRAMES, *TABLES}])
def test_nothing_unusual_may_come_before_the_frame(marker):
    assert read_size(START + segment(marker) + frame(1, 1)) is None


@pytest.mark.parametrize("length", range(11))
def test_a_file_that_breaks_off(length):
    assert read_size((START + frame(2, 3))[:length]) is None
    assert read_size((START + frame(2, 3))[:11]) == (2, 3)
