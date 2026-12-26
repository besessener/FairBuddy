"""How large a JPEG is, read from its header."""

_START = b"\xff\xd8"
# What may stand before the frame: tables, data of apps, comments. Anything else is not worth a guess.
_SKIPPED = {0xC4, 0xCC, 0xDB, 0xDD, 0xFE, *range(0xE0, 0xF0)}
_FRAMES = {*range(0xC0, 0xD0)} - _SKIPPED - {0xC8}


def read_size(jpeg: bytes) -> tuple[int, int] | None:
    """Return width and height as every browser reads them, or None when this is no JPEG."""
    at = len(_START)
    while jpeg.startswith(_START) and jpeg[at : at + 1] == b"\xff" and len(jpeg) >= at + 9:
        marker, length = jpeg[at + 1], int.from_bytes(jpeg[at + 2 : at + 4])
        if marker in _FRAMES:
            return int.from_bytes(jpeg[at + 7 : at + 9]), int.from_bytes(jpeg[at + 5 : at + 7])
        if marker not in _SKIPPED:
            break
        at += 2 + length
    return None
