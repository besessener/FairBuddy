# Releasing

Every merge to `main` is deployed. A release does not hold anything back: it gives a point in the history a number and notes.

|                 |                                                                                                                                   |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Number          | [Semantic versioning](https://semver.org), made from the [commit messages](../CONTRIBUTING.md#commit-messages) since the last tag |
| Tag             | `v1.2.3`                                                                                                                          |
| Notes           | On the page **Releases** of the repository; there is no changelog file                                                            |
| Shown to people | In Settings, for example `v0.3.0`, or `v0.3.0-4-g1a2b3c4` for four commits later                                                  |

As long as the first number is 0, a change that breaks something raises the second one. Version 1.0.0 is a decision: turn off `major_version_zero` in `pyproject.toml` for it.

## Look first

```bash
git fetch --tags
./buddy.sh release version    # the next number; fails if there is nothing to release
./buddy.sh release notes      # its notes
```

Both only read. The first release is `v0.1.0`.

## Make a release

Start the workflow **Release** on `main`. It checks that CI is green for the latest commit, works out number and notes, and creates the tag and the release. It stops if there is no `feat`, `fix`, `perf` or `refactor` since the last one.

The next deployment of the site shows the new number. To show it at once, start **Deploy Pages**, or [deploy the stack again](deployment.md#after-every-merge) if it hosts the site.

There is no pull request for a release and no committed changelog, because `main` takes only pull requests, and pull requests that GitHub's own token opens do not start CI.

## Rules for `main`

`.github/rulesets/main.json` describes them. Files cannot enforce rules, so an admin of the repository has to apply them, once and after each change:

```bash
./buddy.sh repo ruleset <owner>/FairBuddy
```

The repository has no default: in the clone of a fork, `gh` may take the one that the fork comes from. The script asks before it does anything. It never runs in CI.

| Rule                            | Effect                                                                                  |
| ------------------------------- | --------------------------------------------------------------------------------------- |
| Signed commits                  | GitHub refuses commits without a verified signature. Squash merges are signed by GitHub |
| Pull requests only, squash only | One commit per change, with the title of the pull request as its message                |
| Required checks                 | `all-checks`, which is green only if every job of CI that runs in a fork, too, is green |
| No force push, no deletion      | The history stays                                                                       |
| No exceptions                   | Also for admins                                                                         |

A pull request with unsigned commits can be blocked although the merge itself would be signed. [How to sign them](../CONTRIBUTING.md#signed-commits).

The rules name only `all-checks`, so other jobs can come, go and change their names without anybody applying the rules again. A test makes sure that `all-checks` waits for each of them. The job always runs: GitHub [takes a skipped check for a passed one](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks).

## Updates from Dependabot

Dependabot opens pull requests once a week, for versions that are at least a week old. Small updates (minor and patch) of our tools merge themselves once all required checks are green: the groups `tools` in `.github/dependabot.yml`, the workflow **Auto-merge**.

Everything else waits for a person:

- whatever ends up in the app, builds the site or runs with the right to deploy, and whatever shares a package with one of these. Tests compute that from `uv.lock` and `package-lock.json`
- GitHub Actions, because some of them run with the right to deploy
- major versions and security updates
- a pull request to which somebody has added a commit

It works only after `./buddy.sh repo ruleset <owner>/FairBuddy`, which also allows auto-merge in the repository. Without required checks GitHub would merge at once, so the workflow then stops with an error. Such a merge starts no run on `main`; its checks ran in the pull request, and the site does not change.
