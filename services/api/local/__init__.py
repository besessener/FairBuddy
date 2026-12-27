"""The whole cloud side on one machine, without AWS. Used by developers and tests, never packaged.

Importing this comes first: it takes away every way to a real account before a client can look for one.
"""

import base64
import os

# Has to be there before the first client is made, or that client talks to AWS.
import moto.core.botocore_stubber  # noqa: F401
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import Encoding, NoEncryption, PrivateFormat, PublicFormat

# A second one with other settings can run beside it, for tests.
PORT = int(os.environ.get("LOCAL_API_PORT", "4174"))
ORIGIN = f"http://localhost:{PORT}"
REGION = "eu-central-1"
TABLE = "fairbuddy-local"
BUCKET = "fairbuddy-local-images"
TOPIC = "fairbuddy-local"
POOL = f"{REGION}_local"

# Web push knows only this curve (RFC 8292).
_push_key = ec.generate_private_key(ec.SECP256R1())  # nosemgrep: insufficient-ec-key-size
_push_point = _push_key.public_key().public_bytes(Encoding.X962, PublicFormat.UncompressedPoint)

os.environ.pop("AWS_PROFILE", None)
os.environ |= {
    "AWS_ACCESS_KEY_ID": "local",
    "AWS_SECRET_ACCESS_KEY": "local",
    "AWS_SESSION_TOKEN": "local",
    "AWS_DEFAULT_REGION": REGION,
    "AWS_CONFIG_FILE": os.devnull,
    "AWS_SHARED_CREDENTIALS_FILE": os.devnull,
    "AWS_EC2_METADATA_DISABLED": "true",
    # Whatever the emulation does not catch ends here instead of on the internet.
    "HTTPS_PROXY": "http://127.0.0.1:9",
    "https_proxy": "http://127.0.0.1:9",
    "NO_PROXY": "localhost",
    "no_proxy": "localhost",
    "POWERTOOLS_SERVICE_NAME": "fairbuddy-local",
    "TABLE_NAME": TABLE,
    "IMAGES_BUCKET": BUCKET,
    "AUTH_URL": f"{ORIGIN}/auth",
    # There is no ACCOUNT_LIMIT: everybody may sign up, until somebody sets one with `POST /_access`.
    "USER_POOL_ID": POOL,
    "TOPIC_ARN": f"arn:aws:sns:{REGION}:123456789012:{TOPIC}",
    "SITE_URL": "http://localhost:4173/FairBuddy",
    "PUSH_PUBLIC_KEY": base64.urlsafe_b64encode(_push_point).decode().rstrip("="),
    "PUSH_KEY": _push_key.private_bytes(Encoding.PEM, PrivateFormat.TraditionalOpenSSL, NoEncryption()).decode(),
}
