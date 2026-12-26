"""DNS entries for `fairbuddy:domain` at Cloudflare. They go when the stack goes, so none is left that leads nowhere.

The key is in `CLOUDFLARE_API_TOKEN`. Pulumi uses it only to make, change or remove an entry.
"""

from typing import TYPE_CHECKING

import pulumi_cloudflare as cloudflare
from settings import cloudflare_zone, prefix

if TYPE_CHECKING:
    import pulumi

# Cloudflare chooses how long others may remember an entry.
AUTOMATIC = 1


def cname(purpose: str, name: pulumi.Input[str], target: pulumi.Input[str]) -> cloudflare.DnsRecord:
    """Make `name` lead to `target`, directly and not through Cloudflare's own network."""
    return cloudflare.DnsRecord(
        f"{prefix}-{purpose}",
        zone_id=str(cloudflare_zone),
        type="CNAME",
        name=name,
        content=target,
        ttl=AUTOMATIC,
        proxied=False,
    )
