#!/usr/bin/env bash
# Description: Let the main branch of $GITHUB_REPOSITORY (owner/name) deploy the stack $STACK without a stored key; run it again after a change of infrastructure/github.

set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

stack="${STACK:?Name the stack}"
repository="${GITHUB_REPOSITORY:?Name the repository, such as octocat/FairBuddy}"
: "${PULUMI_CONFIG_PASSPHRASE:?Give the passphrase that opens the stack now}"
default_state="s3://fairbuddy-pulumi-state"
state="${PULUMI_BACKEND_URL:-$default_state}"

# The names of `home` also fit `home-2`, and so would the rights.
if pulumi stack ls --cwd infrastructure --json | jq --exit-status --arg stack "$stack" \
  'any(.[].name; startswith($stack + "-") or (. as $other | $stack | startswith($other + "-")))' > /dev/null; then
  echo "Error: another stack in $state begins with the same word as $stack. Keep them in different accounts." >&2
  exit 1
fi

output() {
  pulumi stack output "$1" --cwd infrastructure --stack "$stack"
}

pool="$(output user_pool_id)"
distribution="$(output site_distribution_id)"
api="$(output api_url)"
api="${api#https://}"
region="${pool%%_*}"
export AWS_DEFAULT_REGION="$region"
account="$(uv run aws sts get-caller-identity --query Account --output text)"
read -r headers access < <(uv run aws cloudfront get-distribution-config --id "$distribution" --output text --query \
  'DistributionConfig.[DefaultCacheBehavior.ResponseHeadersPolicyId, Origins.Items[0].OriginAccessControlId]')

issuer="token.actions.githubusercontent.com"
# Not `fairbuddy-<stack>-...`: over those names the role itself has power.
role="github-fairbuddy-$stack"
boundary="arn:aws:iam::$account:policy/fairbuddy-$stack-boundary"

# The numbers stay when somebody else takes the name. Newer repositories say both to AWS.
read -r repository owner_id repository_id < <(gh api "repos/$repository" --jq '"\(.full_name) \(.owner.id) \(.id)"')

fill() {
  sed -e "s/{account}/$account/g" -e "s/{region}/$region/g" -e "s/{stack}/$stack/g" -e "s/{state}/${state#s3://}/g" \
    -e "s/{pool}/$pool/g" -e "s/{api}/${api%%.*}/g" -e "s/{distribution}/$distribution/g" \
    -e "s/{headers}/$headers/g" -e "s/{access}/$access/g" \
    -e "s/{repository-id}/$repository_id/g" -e "s|{repository}|$repository|g" \
    -e "s|{repository-with-ids}|${repository%/*}@$owner_id/${repository#*/}@$repository_id|g" \
    "infrastructure/github/$1.json" | jq --compact-output .
}

provider="arn:aws:iam::$account:oidc-provider/$issuer"
uv run aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$provider" > /dev/null 2>&1 ||
  uv run aws iam create-open-id-connect-provider --url "https://$issuer" --client-id-list sts.amazonaws.com > /dev/null

if uv run aws iam get-policy --policy-arn "$boundary" > /dev/null 2>&1; then
  # AWS keeps five versions, so the one before goes.
  for version in $(uv run aws iam list-policy-versions --policy-arn "$boundary" \
    --query 'Versions[?!IsDefaultVersion].VersionId' --output text); do
    uv run aws iam delete-policy-version --policy-arn "$boundary" --version-id "$version"
  done
  uv run aws iam create-policy-version --policy-arn "$boundary" --set-as-default \
    --policy-document "$(fill boundary)" > /dev/null
else
  uv run aws iam create-policy --policy-name "${boundary##*/}" --policy-document "$(fill boundary)" > /dev/null
fi

if uv run aws iam get-role --role-name "$role" > /dev/null 2>&1; then
  uv run aws iam update-assume-role-policy --role-name "$role" --policy-document "$(fill trust)"
else
  uv run aws iam create-role --role-name "$role" --assume-role-policy-document "$(fill trust)" > /dev/null
fi
uv run aws iam put-role-policy --role-name "$role" --policy-name deploy --policy-document "$(fill deploy)"

# A random passphrase that only AWS keeps. The parameter comes first and is never deleted, so that nothing can end up
# with a passphrase that nobody has: whatever stops this, running it again goes on with the same one.
parameter="/fairbuddy/$stack/passphrase"
if ! uv run aws ssm get-parameter --name "$parameter" > /dev/null 2>&1; then
  uv run aws ssm put-parameter --name "$parameter" --type SecureString --value "$(openssl rand -hex 32)" > /dev/null
fi
passphrase="$(uv run aws ssm get-parameter --name "$parameter" --with-decryption --query Parameter.Value --output text)"

settings="infrastructure/Pulumi.$stack.yaml"
kept="$settings.before"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

salt_of_settings() { sed -n 's/^encryptionsalt: *//p' "$settings"; }
salt_of_state() {
  pulumi stack export --stack "$stack" --cwd infrastructure |
    jq --raw-output --exit-status .deployment.secrets_providers.state.salt
}
# Only writing a secret makes Pulumi try the passphrase, whatever else is in there. So it writes one into a copy.
opens() {
  cp "$settings" "$work/settings.yaml"
  PULUMI_CONFIG_PASSPHRASE="$passphrase" pulumi config set --secret probe x --config-file "$work/settings.yaml" \
    --stack "$stack" --cwd infrastructure > /dev/null 2>&1
}

# Pulumi changes the settings before the state. If something stops it in between, the two no longer belong together,
# and the settings of before are the right ones.
salt="$(salt_of_state)"
if [ -f "$kept" ] && [ "$(salt_of_settings)" != "$salt" ]; then cp "$kept" "$settings"; fi
if [ "$(salt_of_settings)" != "$salt" ]; then
  echo "Error: $settings does not belong to the state. Bring back the version that was deployed last, from git." >&2
  exit 1
fi
if ! opens; then
  cp "$settings" "$kept"
  printf '%s\n%s\n' "$passphrase" "$passphrase" |
    pulumi stack change-secrets-provider passphrase --stack "$stack" --cwd infrastructure || true
  salt="$(salt_of_state)"
  if [ "$(salt_of_settings)" != "$salt" ]; then cp "$kept" "$settings"; fi
  if ! opens; then
    echo "Error: the passphrase is still the old one. Nothing is lost; run this again." >&2
    exit 1
  fi
fi
rm -f "$kept"

PULUMI_CONFIG_PASSPHRASE="$passphrase" pulumi config set boundary true --stack "$stack" --cwd infrastructure

cat << TEXT
Done. Run ./buddy.sh pulumi go-live once, so that the roles of the stack get their boundary, and commit $settings.
Last, set these variables of the repository on GitHub (Settings, Secrets and variables, Actions, Variables):
  DEPLOY_ROLE   arn:aws:iam::$account:role/$role
  DEPLOY_STACK  $stack
TEXT
if [ "$state" != "$default_state" ]; then echo "  DEPLOY_STATE  $state"; fi
