"""Limits shared with frontend/app/lib/domain/limits.ts."""

from datetime import date

GROUP_NAME = 60
NAME = 40
TITLE = 80
ITEM_NAME = 80
NOTE = 500
# Sixteen code points never need more than the 64 bytes that an emoji may have.
EMOJI = 16

AMOUNT = 100_000_000_000
ITEMS = 60
UNITS = 99
SHARE = 99
PERCENT = 10_000
PAYERS = 50

ACTIVE_MEMBERS = 50
SPOTS = 100
ENTRIES = 5000
RULES = 50
GROUPS = 100
HIDDEN = 500
HIDDEN_KEY = 80
IMPORT_BATCH = 50
IMAGE_BYTES = 1_048_576
FACE_BYTES = 65_536
FACE_SIDE = 256
FACES = 100

FIRST_DATE = date(2000, 1, 1)
DAYS_AHEAD = 366
DAYS_BACK = 366

COLORS = ("marigold", "coral", "rose", "lilac", "sky", "mint", "lime", "sand")
CATEGORIES = (
    "food",
    "groceries",
    "transport",
    "lodging",
    "activities",
    "shopping",
    "home",
    "health",
    "gifts",
    "other",
)
