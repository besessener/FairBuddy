"""The pulumi entrypoint. All infrastructure components are imported and used here."""

import alarms  # noqa: F401
import jobs  # noqa: F401
import pulumi
from api import api_url
from cognito import auth_url, client, pool
from dynamodb import table
from hosting import site_bucket, site_distribution_id, site_url
from images import images_url
from settings import passkey_domain

pulumi.export("table_name", table.name)
pulumi.export("api_url", api_url)
pulumi.export("auth_url", auth_url)
pulumi.export("user_pool_id", pool.id)
pulumi.export("user_pool_client_id", client.id)
pulumi.export("passkey_domain", passkey_domain)
pulumi.export("images_url", images_url)
if site_url:
    pulumi.export("site_url", site_url)
    pulumi.export("site_bucket", site_bucket)
    pulumi.export("site_distribution_id", site_distribution_id)
