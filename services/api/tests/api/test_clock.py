"""What time it is."""

import time

from fairbuddy_api import clock


def test_now():
    assert 0 <= time.time() - clock.now_ms() / 1000 < 1


def test_times_and_days(world):
    world.ms += 999
    assert clock.now() == "2026-06-15T12:00:00Z"
    assert clock.iso(0) == "1970-01-01T00:00:00Z"
    assert clock.today().isoformat() == "2026-06-15"
    assert str(clock.day_in(-1)) == "2026-06-14"
