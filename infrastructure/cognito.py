"""Defines the Cognito user pool and the public web client: email with a password or a passkey, from our own form."""

import pulumi_aws as aws
from gate import gate
from hosting import public_url
from settings import config, passkey_domain, prefix, protect, stateful

CODE_MAIL = """\
<p>Your FairBuddy code / Dein FairBuddy-Code:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:4px">{####}</p>
<p>Enter it in FairBuddy to go on. If you did not ask for it, ignore this email.</p>
<p>Gib ihn in FairBuddy in, um weiterzumachen. Wenn du ihn nicht angefordert hast, ignoriere diese E-Mail.</p>
"""
# As long as a request for access waits, so nobody has to hurry.
START_PASSWORD_DAYS = 30


def welcome_mail(site: str) -> str:
    """Return the mail for somebody whom the owner has let in. Cognito wants both placeholders in it."""
    login = f'<a href="{site}/login/">{site}/login/</a>'
    return f"""\
<p>You're in! Sign in at {login} with this start password, and choose your own there.</p>
<p>Du bist dabei! Melde dich unter {login} mit diesem Startpasswort an und w&auml;hle dort dein eigenes.</p>
<p>{{username}}</p>
<p style="font-size:22px;font-weight:bold">{{####}}</p>
<p>It works for {START_PASSWORD_DAYS} days. If you did not ask for it, ignore this email.</p>
<p>Es gilt {START_PASSWORD_DAYS} Tage. Wenn du nicht darum gebeten hast, ignoriere diese E-Mail.</p>
"""


def ses_sender() -> aws.cognito.UserPoolEmailConfigurationArgs | None:
    """Return the SES sender, or None for Cognito's built-in one (50 emails a day per account)."""
    identity, sender = config.get("emailIdentityArn"), config.get("emailFrom")
    if not identity and not sender:
        return None
    if not identity or not sender:
        msg = "Set both fairbuddy:emailIdentityArn and fairbuddy:emailFrom, or neither."
        raise ValueError(msg)
    return aws.cognito.UserPoolEmailConfigurationArgs(
        email_sending_account="DEVELOPER",
        source_arn=identity,
        from_email_address=sender,
    )


pool = aws.cognito.UserPool(
    prefix,
    user_pool_tier="ESSENTIALS",
    username_attributes=["email"],
    username_configuration=aws.cognito.UserPoolUsernameConfigurationArgs(case_sensitive=False),
    auto_verified_attributes=["email"],
    user_attribute_update_settings=aws.cognito.UserPoolUserAttributeUpdateSettingsArgs(
        attributes_require_verification_before_updates=["email"],
    ),
    password_policy=aws.cognito.UserPoolPasswordPolicyArgs(
        minimum_length=12,
        require_lowercase=False,
        require_uppercase=False,
        require_numbers=False,
        require_symbols=False,
        temporary_password_validity_days=START_PASSWORD_DAYS if gate else 7,
    ),
    sign_in_policy=aws.cognito.UserPoolSignInPolicyArgs(allowed_first_auth_factors=["PASSWORD", "WEB_AUTHN"]),
    # A finger, a face or the code of the device every time: with that a passkey is two factors in one.
    web_authn_configuration=aws.cognito.UserPoolWebAuthnConfigurationArgs(
        relying_party_id=passkey_domain,
        user_verification="required",
    ),
    verification_message_template=aws.cognito.UserPoolVerificationMessageTemplateArgs(
        default_email_option="CONFIRM_WITH_CODE",
        email_subject="Your FairBuddy code / Dein FairBuddy-Code",
        email_message=CODE_MAIL,
    ),
    admin_create_user_config=aws.cognito.UserPoolAdminCreateUserConfigArgs(
        allow_admin_create_user_only=False,
        invite_message_template=aws.cognito.UserPoolAdminCreateUserConfigInviteMessageTemplateArgs(
            email_subject="Welcome to FairBuddy / Willkommen bei FairBuddy",
            email_message=public_url.apply(welcome_mail),
            # Never sent, but without it the provider sends an empty one, which AWS refuses.
            sms_message="FairBuddy: {username} {####}",
        ),
    )
    if gate
    else None,
    lambda_config=aws.cognito.UserPoolLambdaConfigArgs(pre_sign_up=gate.arn) if gate else None,
    account_recovery_setting=aws.cognito.UserPoolAccountRecoverySettingArgs(
        recovery_mechanisms=[
            aws.cognito.UserPoolAccountRecoverySettingRecoveryMechanismArgs(name="verified_email", priority=1),
        ],
    ),
    email_configuration=ses_sender(),
    deletion_protection="ACTIVE" if protect else "INACTIVE",
    opts=stateful,
)

client = aws.cognito.UserPoolClient(
    f"{prefix}-web",
    user_pool_id=pool.id,
    generate_secret=False,
    # Rotation excludes ALLOW_REFRESH_TOKEN_AUTH: the client refreshes with GetTokensFromRefreshToken.
    explicit_auth_flows=["ALLOW_USER_AUTH", "ALLOW_USER_PASSWORD_AUTH"],
    refresh_token_rotation=aws.cognito.UserPoolClientRefreshTokenRotationArgs(
        feature="ENABLED",
        retry_grace_period_seconds=30,
    ),
    enable_token_revocation=True,
    access_token_validity=30,
    id_token_validity=30,
    refresh_token_validity=90,
    token_validity_units=aws.cognito.UserPoolClientTokenValidityUnitsArgs(
        access_token="minutes",  # noqa: S106
        id_token="minutes",  # noqa: S106
        refresh_token="days",  # noqa: S106
    ),
    read_attributes=["email", "email_verified"],
    write_attributes=["email"],
    prevent_user_existence_errors="ENABLED",
)

issuer = pool.endpoint.apply(lambda endpoint: f"https://{endpoint}")
auth_url = pool.endpoint.apply(lambda endpoint: f"https://{endpoint.partition('/')[0]}")
