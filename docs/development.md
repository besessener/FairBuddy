# Development

macOS, Linux or WSL2. The scripts use Bash and common command line tools; native Windows is not supported.

## Set up

```bash
./boot.sh
```

It asks before each step: Homebrew, the tools in `.brewfile`, opengrep, Python, the Python and Node dependencies, the test browsers, the AWS login, the Git hooks and signed commits. Say no to what you do not need: the AWS login is only for deployments, and the browsers only for end-to-end tests.

| Tool               | For                                      |
| ------------------ | ---------------------------------------- |
| uv                 | Python and its packages                  |
| Node.js 26         | The site                                 |
| Pulumi             | Deployments                              |
| opengrep, gitleaks | Static analysis, search for secrets      |
| CodeQL             | Static analysis across files             |
| osv-scanner        | Known holes in dependencies              |
| k6                 | Load test                                |
| act                | The GitHub workflows on your machine     |
| gh                 | Repository variables, rules and releases |

## Buddy

Every task has one command, and CI uses the same ones. `./buddy.sh --help` prints them all.

```bash
./buddy.sh <group> <command> [options]
```

A command is a script in `scripts/<group>/<command>.sh`. A new one needs the line `# Description: ...` to show up in the help. A test makes sure that workflows never call `npm`, `uv run`, `pulumi` and the like on their own.

## Run it

```bash
./buddy.sh service start      # terminal 1, port 4174
./buddy.sh frontend start     # terminal 2, port 3000
```

Without further settings the development server builds a site without sign-in: trial mode and example data work, accounts do not. Point it at the local API to use accounts:

```bash
export NEXT_PUBLIC_API_URL=http://localhost:4174
export NEXT_PUBLIC_AUTH_URL=http://localhost:4174/auth
export NEXT_PUBLIC_IMAGES_URL=http://localhost:4174/images
export NEXT_PUBLIC_USER_POOL_CLIENT_ID=local
export NEXT_PUBLIC_PASSKEY_DOMAIN=localhost
./buddy.sh frontend start
```

| Variable of the build             | Meaning                                                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `PAGES_BASE_URL`                  | Address of the site; its path becomes the base path                                                                                  |
| `NEXT_PUBLIC_API_URL`             | API; without it there is only trial mode                                                                                             |
| `NEXT_PUBLIC_AUTH_URL`            | Cognito; without it there is only trial mode                                                                                         |
| `NEXT_PUBLIC_USER_POOL_CLIENT_ID` | Client id of the user pool                                                                                                           |
| `NEXT_PUBLIC_IMAGES_URL`          | Bucket with receipts and group photos                                                                                                |
| `NEXT_PUBLIC_PASSKEY_DOMAIN`      | Domain of the passkeys, without `https://`; without it, or on another host, the site offers none                                     |
| `NEXT_PUBLIC_PUSH_KEY`            | Public key for push messages; without it nobody is offered any                                                                       |
| `NEXT_PUBLIC_SUPPORT_URL`         | Target of the help link; default: the issues of this repository                                                                      |
| `NEXT_PUBLIC_LEGAL_URL`           | Page that says who is responsible for the site (Impressum); without it there is no such link                                         |
| `NEXT_PUBLIC_HOSTING`             | `aws` when the stack hosts this site; `publish-site` and `build local` set it. The privacy page names Amazon, "Stay signed in" is on |
| `NEXT_PUBLIC_VERSION`             | Shown in Settings; `./buddy.sh frontend build` takes it from Git                                                                     |

None of them is secret: all of them end up in the site.

## The local API

`./buddy.sh service start` serves the whole cloud side on port 4174 without AWS: the real Lambda code on an emulated table and bucket, and a small stand-in for Cognito under `/auth/`.

- Sign up with any address, for example `ada@example.com`. The code is always `123456`; no email is sent.
- Passkeys work at `localhost`, also with the virtual authenticator in the developer tools of Chromium. The stand-in checks what the browser signed, but not the signature.
- Push messages never leave your machine. `curl localhost:4174/_pushes` shows what has been sent since the last call, readable, and empties the list. To see one in Chrome, use the built site: `./buddy.sh frontend build local`, then `npm run serve` in `frontend/`. Turn notifications on at <http://localhost:4173/FairBuddy/settings/>, and paste a `payload` into the developer tools under **Application, Service workers, Push**.
- Everybody may sign up. To limit the accounts, as `fairbuddy:maxAccounts` does: `curl localhost:4174/_access --data '{"limit": 100}'`, and `null` instead of `100` to open it again. Then the emails to the owner are at `localhost:4174/_mails`, with the link that lets somebody in. The start password is always `start-with-this-123`. A limit starts the count of emails for the day anew.
- `LOCAL_API_PORT` starts it on another port. The browser tests run a second one on 4175 with a limit.
- All data is in memory and gone after a restart.
- It is never part of the Lambda package.

The browser tests use the same server, together with a real build:

```bash
./buddy.sh frontend build local
./buddy.sh frontend e2e --project=chromium
```

## Layout

| Folder            | Content                                                                               |
| ----------------- | ------------------------------------------------------------------------------------- |
| `services/api/`   | The Lambdas; `domain/` holds money, splits and schedules without any AWS code         |
| `frontend/`       | The site; `app/lib/` is logic, `app/components/` and `app/features/` are what you see |
| `tests/vectors/`  | Examples that Python and TypeScript both have to solve in the same way                |
| `infrastructure/` | The Pulumi program and its tests                                                      |
| `scripts/`        | What `buddy.sh` calls                                                                 |
| `docs/`           | This documentation                                                                    |

## Hooks

[prek](https://prek.j178.dev) runs the checks of `.pre-commit-config.yaml`: formatting, linting, types, [unused code](testing.md#unused-code-and-imports), imports, where the npm packages come from, secrets, workflows, spelling. `boot.sh` installs them; by hand it is `uv run prek install`.

| When           | What                                                       |
| -------------- | ---------------------------------------------------------- |
| Commit         | All file checks                                            |
| Commit message | [Conventional Commits](../CONTRIBUTING.md#commit-messages) |
| Push           | [Signatures](../CONTRIBUTING.md#signed-commits)            |

`./buddy.sh test precommit` runs the file checks over the whole repository, as CI does.

The spelling check knows English. German words that it takes for mistakes belong in `typos.toml`.

## GitHub workflows on your machine

[act](https://nektosact.com) needs Docker. On macOS: `brew install --cask docker`, start Docker Desktop once and wait until it says that it is running; `docker run hello-world` proves it.

Create the file `.secrets`; Git ignores it:

```text
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_DEFAULT_REGION=eu-central-1
PULUMI_CONFIG_PASSPHRASE=...
```

Then run `./buddy.sh test action`, and choose the medium image if act asks. Steps that need GitHub itself, such as uploads, and those that need AWS are left out.
