"""The whole cloud side on one machine, without AWS. Used by developers and tests, never packaged.

Importing this comes first: it takes away every way to a real account before a client can look for one.
"""

import os

# Has to be there before the first client is made, or that client talks to AWS.
import moto.core.botocore_stubber  # noqa: F401

PORT = 4174
ORIGIN = f"http://localhost:{PORT}"
REGION = "eu-central-1"
TABLE = "fairbuddy-local"
BUCKET = "fairbuddy-local-images"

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
}
