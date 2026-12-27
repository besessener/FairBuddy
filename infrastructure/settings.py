"""Settings shared by all infrastructure modules."""

import re
from urllib.parse import urlsplit

import pulumi

LOCAL_URL = "http://localhost:3000"

config = pulumi.Config("fairbuddy")

stack = pulumi.get_stack()
if not re.fullmatch("[a-z0-9][a-z0-9-]{0,29}", stack):
    msg = f"Stack name {stack!r} ends up in bucket names: use 1 to 30 lower-case letters, digits and hyphens."
    raise ValueError(msg)
prefix = f"fairbuddy-{stack}"

protect = config.get_bool("protect") or False
stateful = pulumi.ResourceOptions(protect=protect)
alert_email = config.get_secret("alertEmail")
if protect and not alert_email:
    msg = "fairbuddy:protect is for real data, so somebody has to get the alarms: set fairbuddy:alertEmail, too."
    raise ValueError(msg)
max_accounts = config.get_int("maxAccounts")
if max_accounts is not None and max_accounts < 1:
    msg = "fairbuddy:maxAccounts is how many accounts there may be: at least 1, or leave it out for no limit."
    raise ValueError(msg)
if max_accounts and not alert_email:
    msg = "fairbuddy:maxAccounts makes people ask the owner for access: set fairbuddy:alertEmail, too."
    raise ValueError(msg)

site_url = config.get("siteUrl") or "https://nobuddy.org/FairBuddy"
host_site = config.get_bool("hostSite") or False
domain = config.get("domain")
if domain and not host_site:
    msg = "fairbuddy:domain is for a site that the stack hosts itself: set fairbuddy:hostSite, too."
    raise ValueError(msg)
cloudflare_zone = config.get("cloudflareZone")
if cloudflare_zone and not domain:
    msg = "fairbuddy:cloudflareZone is for the DNS entries of a domain: set fairbuddy:domain, too."
    raise ValueError(msg)
free_plan = config.get_bool("freePlan") or False
if free_plan and not host_site:
    msg = "fairbuddy:freePlan is for a site that the stack hosts itself: set fairbuddy:hostSite, too."
    raise ValueError(msg)
# Passkeys belong to this host name for good: after a change everybody has to add theirs again.
passkey_domain = config.get("passkeyDomain") or domain or urlsplit(site_url).hostname
app_origins = [
    f"{url.scheme}://{url.netloc}" for url in map(urlsplit, [site_url] if protect else [site_url, LOCAL_URL])
]
