"""The key pair with which this stack signs its push messages (VAPID).

A browser allows messages from the owner of one public key only, so with a new pair every device falls silent until
it has opened the site again. That is why the pair is as protected as the data.
"""

import base64

import pulumi_tls as tls
from settings import prefix, stateful

# An uncompressed point of the curve P-256: a 4 and two coordinates.
POINT_BYTES = 65

key = tls.PrivateKey(f"{prefix}-push", algorithm="ECDSA", ecdsa_curve="P256", opts=stateful)


def browser_form(pem: str) -> str:
    """Return the public key as browsers take it: the point at the end of the DER form, base64url without padding."""
    der = base64.b64decode("".join(pem.strip().splitlines()[1:-1]))
    return base64.urlsafe_b64encode(der[-POINT_BYTES:]).decode().rstrip("=")


push_key = key.public_key_pem.apply(browser_form)
