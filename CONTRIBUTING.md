# Contributing

Thank you for helping. Small pull requests with one topic are the fastest to review.

## Set up

Run `./boot.sh`. It installs the tools and the Git hooks, and offers to sign your commits. [docs/development.md](docs/development.md) has the details.

## Before you start

- Something is broken: open an issue with what you did, what you saw and what you expected.
- You want a feature: look at [docs/features.md](docs/features.md) first. It also lists what we left out, with the reason.
- You want to change a decision: change [docs/decisions.md](docs/decisions.md) in the same pull request and say why.

## Make a change

1. Branch from `main`. Direct commits to `main` are refused by a hook and by GitHub.
1. Write the test first where you can. Tests say what the software does, not how.
1. Run what you touched. `./buddy.sh --help` lists the commands; [docs/testing.md](docs/testing.md) explains them.
1. Update the documentation in the same pull request.

Never weaken, skip or delete a check to get a green build.

Texts in the interface always come in English and German, German with "du".

## Commit messages

They follow [Conventional Commits](https://www.conventionalcommits.org), because the release notes are made from them. A hook checks them.

```text
feat: split a bill by items
fix: keep the note when an expense is edited twice
docs: explain how to restore the table
```

| Start                                                 | Use                                        | Next version |
| ----------------------------------------------------- | ------------------------------------------ | ------------ |
| `feat:`                                               | Something new for people who use FairBuddy | minor        |
| `fix:`, `perf:`, `refactor:`                          | Something works better                     | patch        |
| `docs:`, `test:`, `ci:`, `build:`, `style:`, `chore:` | Nothing changes for them                   | none         |

An exclamation mark (`feat!:`) marks a change that breaks something.

## Signed commits

`main` accepts only signed commits. Set it up once per clone:

```bash
./buddy.sh repo signing
```

It uses `~/.ssh/id_ed25519.pub`; give another public key as an argument. Then add the same key at <https://github.com/settings/ssh/new> with the type **Signing Key**, otherwise GitHub shows your commits as unverified.

Before a push, a hook looks for commits without a signature. To sign what you already have:

```bash
git rebase --exec 'git commit --amend --no-edit -S' origin/main
```

## Pull request

- The title is the commit message of the squash merge, so it follows the same format.
- All checks have to be green. They run in forks too; the test against AWS and the deployment do not.
- By contributing you agree that your work is under the [MIT license](LICENSE).
