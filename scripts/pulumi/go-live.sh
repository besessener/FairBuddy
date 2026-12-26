#!/usr/bin/env bash
# Description: Deploy the stack $STACK, publish its site and check both; or only "deploy", or "publish" what was built. On GitHub it signs in as $DEPLOY_ROLE.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

part="${1:-all}"
case "$part" in
  all | deploy | publish) ;;
  *)
    echo "Error: there is no part called $part." >&2
    exit 1
    ;;
esac
stack="${STACK:?Name the stack}"
region="$(sed -n 's/^ *aws:region: *//p' "infrastructure/Pulumi.$stack.yaml")"
export AWS_DEFAULT_REGION="${region:-eu-central-1}"

# What is not stored as a secret, GitHub would show in the log if any tool ever printed it.
hide() {
  if [ -n "${GITHUB_ACTIONS:-}" ]; then echo "::add-mask::$1"; fi
}

if [ -n "${DEPLOY_ROLE:-}" ]; then
  # GitHub says who is asking, and AWS gives back a key for one hour.
  token="$(curl --fail --silent --show-error --header "Authorization: bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" \
    "$ACTIONS_ID_TOKEN_REQUEST_URL&audience=sts.amazonaws.com" | jq --raw-output .value)"
  hide "$token"
  read -r AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN < <(
    uv run aws sts assume-role-with-web-identity --role-arn "$DEPLOY_ROLE" --role-session-name github \
      --web-identity-token "$token" --output text \
      --query 'Credentials.[AccessKeyId, SecretAccessKey, SessionToken]'
  )
  hide "$AWS_SECRET_ACCESS_KEY"
  hide "$AWS_SESSION_TOKEN"
  export AWS_ACCESS_KEY_ID AWS_SECRET_ACCESS_KEY AWS_SESSION_TOKEN
fi

PULUMI_CONFIG_PASSPHRASE="$(uv run aws ssm get-parameter --name "/fairbuddy/$stack/passphrase" --with-decryption \
  --query Parameter.Value --output text)"
hide "$PULUMI_CONFIG_PASSPHRASE"
export PULUMI_CONFIG_PASSPHRASE

# The stack says where everything is, not what is left in this shell from another one.
unset SITE_URL HOST_SITE PASSKEY_DOMAIN API_URL AUTH_URL USER_POOL_CLIENT_ID IMAGES_URL PUSH_KEY

# The state remembers which commit was deployed last, also if that failed. Without this, repeating an old run would bring back old code.
where=(--cwd infrastructure --stack "$stack")
this="$(git rev-parse HEAD)"
if [ -n "${GITHUB_ACTIONS:-}" ]; then
  live="$(pulumi stack tag get live "${where[@]}" 2> /dev/null || true)"
  if [ -n "$live" ] && [ "$live" != "$this" ] && git merge-base --is-ancestor "$this" "$live" 2> /dev/null; then
    echo "Nothing to do: the deployment of $live has begun, and it is newer. Repeat that one, or revert it on main." | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
    exit
  fi
fi

if [ "$part" != publish ]; then
  pulumi stack tag set live "$this" "${where[@]}"
  scripts/pulumi/deploy.sh
fi
case "$part" in
  all) scripts/pulumi/publish-site.sh ;;
  deploy)
    # For the build, which gets no key.
    site="$(scripts/pulumi/site-settings.sh)"
    printf 'site<<END\n%s\nEND\n' "$site" >> "${GITHUB_OUTPUT:-/dev/stdout}"
    ;;
  publish) scripts/pulumi/publish-site.sh built ;;
esac
if [ "$part" != deploy ]; then scripts/pulumi/smoke.sh; fi
