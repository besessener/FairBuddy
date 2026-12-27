# Testing

| Command                       | Checks                                            | Needs AWS |
| ----------------------------- | ------------------------------------------------- | --------- |
| `./buddy.sh test unit`        | API, domain, infrastructure, repository rules     | no        |
| `./buddy.sh test coverage`    | The same, at least 95 % covered                   | no        |
| `./buddy.sh test mutation`    | Do the Python tests notice when the code changes? | no        |
| `./buddy.sh test deadcode`    | Python code that nothing uses, or only tests      | no        |
| `./buddy.sh test imports`     | Who imports whom in the API, declared packages    | no        |
| `./buddy.sh test frontend`    | Everything about the site, in the order of CI     | no        |
| `./buddy.sh test precommit`   | Formatting, linting, types, spelling, secrets     | no        |
| `./buddy.sh test integration` | The table in a real, short-lived stack            | yes       |
| `./buddy.sh test load`        | Speed and errors of a deployed API                | yes       |
| `./buddy.sh pulumi smoke`     | Does what is published answer as it should?       | a stack   |

The parts of `test frontend` are commands of their own: `./buddy.sh frontend typecheck`, `lint`, `knip`, `unit`, `mutation`, `build`, `e2e`, `coverage` and `lighthouse`. [Security](#security-scans) has its own: `./buddy.sh security codeql`, `dependencies`, `opengrep`, `secrets` and `zap`.

## Layers

| Layer               | Tool                                     | Proves                                                                                                                                                         |
| ------------------- | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain, twice       | pytest and vitest                        | Money, splits, balances, transfers, schedules, text and payment data                                                                                           |
| API                 | pytest with an emulated table and bucket | Routes, permissions, conflicts, retries, purging, what is logged; who gets which push message, and its encryption with the example of RFC 8291                 |
| Site logic          | vitest                                   | Store, queue, offline copy, also one of the first release, service worker, sign-in, parsers, exports                                                           |
| Site in the browser | Playwright                               | Whole journeys in Chromium, Firefox and WebKit, by touch, mouse and keyboard                                                                                   |
| Infrastructure      | pytest with Pulumi mocks                 | Permissions, origins, protection, hosting                                                                                                                      |
| Repository          | pytest                                   | Workflows use `buddy.sh`, documentation links lead somewhere, required checks exist, no tool that merges itself reaches the site, the Lambda or the deployment |

### Coverage

Coverage says what no test runs. Whether a test would notice a mistake there is what the [mutation tests](#mutation-tests) say.

| Command                        | Counts                                          | At least                               |
| ------------------------------ | ----------------------------------------------- | -------------------------------------- |
| `./buddy.sh test coverage`     | Python, lines and branches together             | 95 %                                   |
| `./buddy.sh frontend unit`     | With `--coverage`: `app/**/*.ts`, without texts | `frontend/vitest.config.mts`           |
| `./buddy.sh frontend coverage` | What the browser tests reach of the built site  | `LEAST` in `tests/support/coverage.ts` |

The last one needs `./buddy.sh frontend build local`, which puts source maps into `frontend/maps`. Monocart counts what the pages ran in Chromium and writes a report into `frontend/reports/browser-coverage`. The speed test is not in this run, because counting makes a page slower.

### Security scans

| Command                            | Finds                                                                             | Needs                   |
| ---------------------------------- | --------------------------------------------------------------------------------- | ----------------------- |
| `./buddy.sh security codeql`       | Input that reaches a dangerous place, across functions and files; weak randomness | CodeQL, about 4 minutes |
| `./buddy.sh security dependencies` | Known holes in `uv.lock` and `package-lock.json`                                  | osv-scanner             |
| `./buddy.sh security zap`          | Missing headers, leaks and errors in answers, while it attacks the local API      | Docker, about 5 minutes |
| `./buddy.sh security opengrep`     | Dangerous patterns in one place                                                   | opengrep, jq            |

- **ZAP** reads every file of the built site and plays a [story](#golden-vectors) of requests, then changes each of them into attacks. It starts the site and the API itself, so ports 4173 and 4174 have to be free. Instead of Docker, `ZAP=/path/to/zap.sh` uses an installed one. It never sees AWS; do not point it there. `.zap/` says what it does, and why a rule is off.
- **osv-scanner** loads the whole database and compares here, so nobody learns what we use. A hole becomes known without a commit, so the workflow **Dependencies** looks every day, and in a pull request only when a lock file changes. If there is no fixed version, write the id with a reason and an `ignoreUntil` into `osv-scanner.toml` beside the lock file.
- **Infrastructure** has no scanner: none reads Pulumi in Python. `infrastructure/tests/test_stack.py` checks what they would.

### Smoke test

```bash
STACK=home ./buddy.sh pulumi smoke
```

It asks the site for its pages and the API for its refusals: no token, a wrong one, a stranger's origin, an unknown invitation. It also asks whether sign-up is open: with [a limit for accounts](deployment.md#only-people-you-know) the API has to count them for that, so an outdated boundary shows here. It creates nothing and needs no account. The addresses come from the stack, or from `SITE_URL`, `API_URL`, `AUTH_URL`, `USER_POOL_CLIENT_ID`, `IMAGES_URL` and `PUSH_KEY`; then it needs no AWS. It also looks for the key for push messages in the scripts of the site: with an old one the site looks fine, but no message ever arrives. With CloudFront it also checks what browsers may keep, and that files are compressed. The workflows **Deploy Pages** and **Go live** run it after they have published something.

### Unused code and imports

vulture looks at Python, Knip at the site. Both run twice, the second time without the tests, to find what only a test still uses. Code that something else calls by name (a route, a hook of Pulumi) is listed with its reason in `pyproject.toml` under `tool.vulture`. Do not lower the confidence instead: that hides real finds.

Knip also finds packages that are missing, not needed or only meant for development, and circular imports. An `import()` does not count as one: parts of the site load each other that way on purpose. Neither tool sees texts in `messages.ts` that nobody shows any more. Before you delete one, remember that some keys are put together while the site runs. The type check finds a missing text only if the key has its true type, so ESLint forbids `t(key as ...)`.

import-linter keeps the [layers of the API](decisions.md#quality), deptry finds Python packages that are imported but not declared, or declared but not imported. lockfile-lint, a [hook](development.md#hooks), makes sure that every npm package comes from npm, under its own name and with a checksum.

### Property tests

Hypothesis and fast-check make up their own cases: shares always add up, transfers always bring every balance to 0. `fc.assert` returns a promise: write `await fc.assert(...)`. Otherwise the test itself passes, whatever the property says. ESLint reports every promise that nobody waits for.

### Golden vectors

The rules for money exist in Python for the server and in TypeScript for the browser. `tests/vectors/*.json` keeps them equal: both sides solve the same cases. Add a case there when you find a mistake in the maths. `scenario.json` plays a whole story of requests against the API, against trial mode and against the HTTP client. `limits.json` holds the limits, categories and colours: a change on one side alone fails the test of that side.

### Mutation tests

They change the code in many small ways and expect a test to fail each time. At least 80 % of the changes must be noticed.

| Part            | Tool       | Settings                                                               |
| --------------- | ---------- | ---------------------------------------------------------------------- |
| Domain          | cosmic-ray | `cosmic-ray.toml`; run with `./buddy.sh test mutation 80 domain`       |
| Rest of the API | cosmic-ray | `cosmic-ray-api.toml`; run with `./buddy.sh test mutation 80 api`      |
| Site logic      | Stryker    | `frontend/stryker.config.mjs`; run with `./buddy.sh frontend mutation` |

All of it takes hours, so CI splits it: the rest of the API into ten parts, the site into eight. Each part has to reach 80 % by itself. The same parts work here, and a small one is a quick look:

```bash
./buddy.sh test mutation 80 api 1/10
./buddy.sh frontend mutation 1/8
```

The Python tests need the ports 9871 to 9874. The site keeps its results in `frontend/reports/stryker-incremental.json` and next time tests only what has changed.

Left out are the text catalogues (`messages.ts`), which are data with a test of their own, and in Python the `|` between types, which has no effect. The badge in the README shows the lowest score of the Python parts.

### Browser tests

They run on the built site under `/FairBuddy`, never on the development server, together with the [local API](development.md#the-local-api). Build first:

```bash
./buddy.sh frontend build local
./buddy.sh frontend e2e                                    # everything
./buddy.sh frontend e2e --project=firefox accessibility    # one browser, one file
./buddy.sh frontend e2e --project=speed                    # the speed, alone
```

This build has the settings of the live site, so "Stay signed in" is on at first. Only the base path differs. To test without one, set `PAGES_BASE_URL=http://localhost:4173` for both commands; CI does that with `journeys`, `offline` and `update`.

Tests find elements by role and name, as a screen reader does. Any error in the console, any violation of the content security policy and any request to an unknown host fails the test. If a browser is already installed elsewhere, name it in `CHROMIUM_PATH`.

| Specs in `frontend/tests`   | Prove                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `journeys`                  | The main tasks in no more taps than planned, and that a reload right after saving loses nothing                                                      |
| `split`, `settle`, `views`  | Every way to split, every way to pay (QR codes are really read), every other screen                                                                  |
| `photo`                     | The profile photo: chosen, moved and zoomed with finger, mouse and keyboard, upright, removed; every way back                                        |
| `swipe`                     | A group pushed aside in the list of a phone: archived with undo, deleted or left only after a question. An entry: changed, or deleted with undo      |
| `fullstack`                 | Accounts, invitations and several people, against the local API                                                                                      |
| `access`                    | Asking for an account, corrected or refused; the page of the owner; the first password; no room. Against a local API of its own with a limit         |
| `push`                      | Notifications: on, off, blocked, offered once; from the expense of somebody else to the tap, with the push service of the browser played by the test |
| `passkeys`                  | Adding, using, leaving and removing passkeys, with the device played by the browser                                                                  |
| `decisions`                 | The buttons beside the usual way do what they say: "Use theirs", "Bring back", a new invite, signing out with something unsent                       |
| `offline`, `resilience`     | No connection, slow and failing answers, conflicts, nothing lost and nothing saved twice                                                             |
| `update`                    | An open app survives a new version                                                                                                                   |
| `accessibility`, `keyboard` | See below                                                                                                                                            |
| `reflow`, `motion`          | See below                                                                                                                                            |
| `desktop`                   | Widths from 768 to 1920 pixels, inspector, selection, one-line entry, print, buttons of a group                                                      |
| `look`                      | Font and wordmark, and that the wrong theme or language is never seen                                                                                |
| `performance`               | Response with 1,000 entries, layout shift while loading, no request when an entry is opened                                                          |

`chromium` runs all of them but `performance`, which is in `speed`: it measures time, so nothing may run beside it, neither here nor in CI. `mobile` runs `journeys`, `passkeys`, `photo`, `split`, `settle`, `views` and `resilience` once more with a phone and its number pad; `iphone` runs the same in WebKit, without `passkeys`. Firefox and WebKit leave out `access`, `fullstack`, `passkeys`, `push`, `offline` and `update`.

`frontend/tests/support` holds what the specs share. Import `test` from `support/test`: it brings `app` (what people do, such as `app.addExpense("48.60", "Pizza")`) and `device()` for a second person. Wait for something to appear, never for a time or a quiet network: ESLint reports both. `support/screens.ts` lists every screen, dialog, empty state and error once. A new screen needs one line there, and `accessibility` and `reflow` check it. `accessibility` also compares its look with the other screens: titles, slabs, arrows, menus, corners, red for what deletes, and the side of Back and Close (`support/look.ts`).

The example group forgets its changes when the page is loaded again, so tests move inside the app with `app.go` and `app.goToGroup`.

### Accessibility

axe checks every screen in both languages and themes, on a phone and on a desktop. Other tests walk the main journeys with the keyboard only, at 320 pixels, at 400 % zoom, with 200 % text, on a phone on its side with the camera at one edge, with reduced motion and with forced colours. A unit test computes the contrast of every colour pair.

### Scrolling on a phone

A page scrolls only if it has to. Installed on Android, Chrome counts the bars of the phone in `dvh`, which no browser on a computer does. So `reflow` opens every phone screen with styles whose `100dvh` is 56 pixels too high. On a phone, take the height from the content, from `.frame` or in percent.

### Lighthouse and budgets

`./buddy.sh frontend lighthouse` measures the built site with the three files `frontend/lighthouserc*.json`: all pages as a phone, and the biggest ones once more as a desktop. Each page is measured three times: the best value counts for the main pages, the middle one for all others. A single measurement says little: on a slow processor the same page was blocked for 56 to 488 ms. Accessibility, best practices and SEO have to reach 100. The largest element of a page must be content, neither an error nor a sign that it is loading. Port 4173 has to be free. As root, for example in a container, add `--collect.settings.chromeFlags=--no-sandbox`. The build itself fails when a page gets too heavy.

| Compressed size                                                    | Limit                                 |
| ------------------------------------------------------------------ | ------------------------------------- |
| JavaScript of the start page, privacy page and 404                 | 155 kB, of which the framework is 142 |
| JavaScript of sign-in, join and the page of the owner              | 165 kB                                |
| JavaScript of a group; other pages                                 | 200 kB; 195 kB                        |
| Added for desktop, all files together; any other file loaded later | 45 kB; 18 kB                          |
| All CSS; one HTML file                                             | 14 kB; 12 kB                          |
| Fonts loaded first; everything stored for offline use              | 36 kB; 550 kB                         |

| Speed                                                                 | Start page          | App                 |
| --------------------------------------------------------------------- | ------------------- | ------------------- |
| Lighthouse performance, phone; desktop                                | 95; 95              | 85; 95              |
| Largest content; blocking time; layout shift                          | 1.8 s; 200 ms; 0.02 | 3.8 s; 300 ms; 0.02 |
| Response to a tap with 1,000 entries and a CPU slowed down four times |                     | 200 ms              |
| The way back to 1,000 entries that are all on the page, just as slow  |                     | 700 ms              |

The times are those of Lighthouse's slow phone on a first visit with an empty cache. The app shows data that only the device or the API has, so nothing of it can be in the HTML: the page for joining, which has little more than the framework and two lines of text, already needs 2.4 seconds there. On later visits everything comes from the service worker.

Measured in December 2026 on a machine with a `benchmarkIndex` of 2,200 (in every report under `environment`): all app pages 93 to 98, content after 2.4 to 3.2 seconds, at most 130 ms blocked and mostly below 60. With only two cores the editor reaches 90, and 200 ms. Limits that are missed only when something else keeps the machine busy say nothing about the code: look at `benchmarkIndex` and measure again on a quiet one.

When a page gets slow, look at these first:

- What Lighthouse names under "Avoid long main-thread tasks", and what the page loads before its content.
- Whether a screen brings an `import()` of its own that the head of the page does not name yet (`scripts/build-hints.mjs`). Each costs one more round trip.
- Whether the first files still begin with `//# allFunctionsCalledOnLoad`. Without it the blocking time of a group is about 250 ms instead of 15.

## In CI

A pull request runs everything except the tests against AWS, which wait until the rest is green and are skipped in a fork without a state bucket. Each browser has a job of its own; `chromium` includes `mobile`, `webkit` includes `iphone`. A browser test that passes only on the second try counts as red, because most of them look for races. The browser tests and Lighthouse use one build for the local API; the published site is built separately with the real addresses.

| Job                                 | When it is red                                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `static-analysis`                   | Run `./buddy.sh security opengrep`                                                                         |
| `prek-check`                        | Run `./buddy.sh test precommit`; for a secret in the history `./buddy.sh security secrets`                 |
| `services-checks`                   | Run `./buddy.sh test coverage`                                                                             |
| `mutation-testing`                  | The summary of the run lists the changes that no test noticed                                              |
| `frontend-mutation`                 | The summary lists the changes that no test noticed. Out of time: run it again, it goes on where it stopped |
| `frontend-checks`, `frontend-build` | Run the command that the red step names                                                                    |
| `frontend-e2e`                      | Download `playwright-report` from the run: it has screenshots and traces                                   |
| `codeql`                            | Run `./buddy.sh security codeql`; the tab **Security** shows the way of the data                           |
| `zap`                               | Download `zap` from the run: it names the request and the answer                                           |
| `lighthouse`                        | The summary has the values of all pages, the log names the one that is too high                            |
| `integration-tests`                 | Look for a stack `test-...` that was left behind and destroy it                                            |

### Tests against AWS

`./buddy.sh test integration` creates a stack `test-...`, tries the table and destroys the stack again. In CI the job `integration-tests` does it, with these secrets of the GitHub environment `ci`:

| Secret                                                             |                                             |
| ------------------------------------------------------------------ | ------------------------------------------- |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION` | An access key for these tests only          |
| `PULUMI_CONFIG_PASSPHRASE`                                         | Any passphrase; the stack lives for minutes |

In a fork they are skipped until the repository variable `PULUMI_BACKEND_URL` names your state bucket, `s3://...`.

The job runs in pull requests, so whoever may push to the repository can read this key. Take one from an AWS account in which no stack with real data runs.

## Load test

```bash
API_URL=https://... ./buddy.sh test load
```

It sends requests without a token, so it measures API Gateway and the authorizer and creates no data. `ORIGIN` names the site if it is not `https://nobuddy.org`. The workflow **Load Test** does the same from GitHub. Do not run it against the stack of somebody else.
