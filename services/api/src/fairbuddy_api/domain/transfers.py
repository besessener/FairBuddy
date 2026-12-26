"""Settling a group with the fewest payments."""

from typing import TYPE_CHECKING, NamedTuple

if TYPE_CHECKING:  # pragma: no mutate
    from collections.abc import Mapping

EXACT_LIMIT = 12


class Transfer(NamedTuple):
    """One suggested payment."""

    payer: str
    to: str
    amount: int


def greedy(balances: Mapping[str, int]) -> list[Transfer]:
    """Let the largest debt pay the largest credit until nothing is open.

    Also ends when the balances do not add up to 0, because a request must never hang.
    """
    left = dict(balances)
    out = []
    while True:
        to = min(left, key=lambda i: (-left[i], i))
        payer = min(left, key=lambda i: (left[i], i))
        amount = min(left[to], -left[payer])
        if amount <= 0:
            return out
        out.append(Transfer(payer, to, amount))
        left[to] -= amount
        left[payer] += amount


def _zero_groups(balances: Mapping[str, int]) -> list[dict[str, int]]:
    """Divide balances into as many groups as possible that each add up to 0.

    best[mask] is the number of such groups met when the members of mask are added one by one in the best order.
    """
    ids = list(balances)
    full = (1 << len(ids)) - 1
    total = [0] * (full + 1)
    best = [0] * (full + 1)
    for mask in range(1, full + 1):
        low = mask & -mask
        total[mask] = total[mask ^ low] + balances[ids[low.bit_length() - 1]]
        inner = max(best[mask ^ (1 << k)] for k in range(len(ids)) if mask >> k & 1)
        best[mask] = inner + (total[mask] == 0)
    groups = []
    mask, part = full, {}
    while mask:
        want = best[mask] - (total[mask] == 0)
        k = next(k for k in range(len(ids)) if mask >> k & 1 and best[mask ^ (1 << k)] == want)
        part[ids[k]] = balances[ids[k]]
        mask ^= 1 << k
        if total[mask] == 0:
            groups.append(part)
            part = {}
    return groups


def transfers(balances: Mapping[str, int]) -> list[Transfer]:
    """Return the fewest payments that bring every balance to 0, largest first.

    Above EXACT_LIMIT open balances the result settles everything but may not be the shortest.
    """
    still_open = {i: balances[i] for i in sorted(balances) if balances[i]}
    out = []
    for payer in [i for i in still_open if still_open[i] < 0]:
        to = next((i for i in still_open if still_open[i] == -still_open[payer]), None)
        if to:
            out.append(Transfer(payer, to, still_open[to]))
            del still_open[payer], still_open[to]
    for group in [still_open] if len(still_open) > EXACT_LIMIT else _zero_groups(still_open):
        out += greedy(group)
    return sorted(out, key=lambda t: (-t.amount, t.payer, t.to))
