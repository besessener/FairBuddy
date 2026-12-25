# FairBuddy

<img src="frontend/public/logo.webp" alt="" width="96">

**Add an expense in seconds. Nobody else needs an account. Settle with the fewest payments.**

![Python](https://img.shields.io/badge/python-3.14%2B-blue?logo=python&logoColor=white)
![UV](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Onyx-Nostalgia/uv/8b198970a10b3dd9abd284715349abb855019dc2/assets/badge/v0.json)
![Ruff](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/astral-sh/ruff/main/assets/badge/v2.json)
![Ty](https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/astral-sh/ty/main/assets/badge/v0.json)
[![CI](https://github.com/nobuddyorg/FairBuddy/actions/workflows/ci.yml/badge.svg)](https://github.com/nobuddyorg/FairBuddy/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/nobuddyorg/FairBuddy/graph/badge.svg?token=YLKGK4Y3YA)](https://codecov.io/gh/nobuddyorg/FairBuddy)
![Pytest](https://img.shields.io/badge/tested_with-pytest-blue?logo=pytest)
![Mutation score](https://nobuddyorg.github.io/FairBuddy/badges/mutation-badge.svg)
![OpenGrep](https://img.shields.io/badge/security-opengrep-blue)
![Zizmor](https://img.shields.io/badge/security-zizmor-blue)
![CodeQL](https://img.shields.io/badge/security-CodeQL-blue?logo=github)
![Pulumi](https://img.shields.io/badge/infrastructure-pulumi-orange?logo=pulumi)
![AWS](https://img.shields.io/badge/cloud-aws-orange?logo=amazon-aws)
![Activity](https://img.shields.io/github/last-commit/nobuddyorg/FairBuddy?logo=github)
![GitHub stars](https://img.shields.io/github/stars/nobuddyorg/FairBuddy?style=social)
[![License](https://img.shields.io/github/license/nobuddyorg/FairBuddy)](https://github.com/nobuddyorg/FairBuddy/blob/main/LICENSE)

![The start page: a pizza for 48 euros, split between four friends](docs/screenshot.png)

FairBuddy splits what a group spends: trips, shared flats, dinners. It runs in the browser on phone and desktop, in English and German, and installs like an app.

- Add an expense with two taps and typing: equal, by shares, amounts, percent or item by item.
- Add people by name. They can owe, pay and be paid back, and take over their spot later with a link.
- See who pays whom, with as few payments as possible, and pay with PayPal or a bank QR code.
- Undo everything, see every change, work offline, take your data with you.

All features are in [docs/features.md](docs/features.md).

## Try it

Open <https://nobuddy.org/FairBuddy>. It works without an account: the data then stays on your device, and you can move it to an account later.

## Work on it

You need macOS, Linux or WSL2.

```bash
./boot.sh                      # asks before each step: tools, Python, Node, browsers, hooks
./buddy.sh service start       # the whole cloud side on your machine, no AWS needed
./buddy.sh frontend start      # the site on http://localhost:3000
./buddy.sh test unit           # the Python tests
./buddy.sh --help              # every command
```

[docs/development.md](docs/development.md) explains the setup, [CONTRIBUTING.md](CONTRIBUTING.md) the way to a pull request.

## Run your own

A fork gets a working site on GitHub Pages without any account at AWS; it then keeps the data on each device. With an AWS account, one command adds sign-in and shared groups, and a second one can host the site as well. See [docs/deployment.md](docs/deployment.md) and [docs/costs.md](docs/costs.md).

## Read more

|                                                                      |                                   |
| -------------------------------------------------------------------- | --------------------------------- |
| [Architecture](docs/architecture.md), [decisions](docs/decisions.md) | How it is built, and why          |
| [API](docs/api.md)                                                   | Routes, shapes, errors, limits    |
| [Testing](docs/testing.md)                                           | What is checked, and how          |
| [Security](docs/security.md)                                         | Threats, controls, what we accept |
| [Runbook](docs/runbook.md)                                           | What to do when an alarm goes off |

Found a security problem? Please report it privately: [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
