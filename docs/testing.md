# Testing

| Command                       | Checks                                            | Needs AWS |
| ----------------------------- | ------------------------------------------------- | --------- |
| `./buddy.sh test unit`        | API, domain, infrastructure, repository rules     | no        |
| `./buddy.sh test coverage`    | The same, at least 80 % covered                   | no        |
| `./buddy.sh test mutation`    | Do the Python tests notice when the code changes? | no        |
| `./buddy.sh test frontend`    | Everything about the site, in the order of CI     | no        |
| `./buddy.sh test precommit`   | Formatting, linting, types, spelling, secrets     | no        |
| `./buddy.sh test integration` | The table in a real, short-lived stack            | yes       |
| `./buddy.sh test load`        | Speed and errors of a deployed API                | yes       |

The parts of `test frontend` are commands of their own: `./buddy.sh frontend typecheck`, `lint`, `knip`, `unit`, `mutation`, `build`, `e2e` and `lighthouse`.

## Layers

| Layer               | Tool                                     | Proves                                                                              |
| ------------------- | ---------------------------------------- | ----------------------------------------------------------------------------------- |
| Domain, twice       | pytest and vitest                        | Money, splits, balances, transfers, schedules, text and payment data                |
| API                 | pytest with an emulated table and bucket | Routes, permissions, conflicts, retries, purging, what is logged                    |
| Site logic          | vitest                                   | Store, queue, offline copy, sign-in, parsers, exports                               |
| Site in the browser | Playwright                               | Whole journeys in Chromium, Firefox and WebKit, by touch, mouse and keyboard        |
| Infrastructure      | pytest with Pulumi mocks                 | Permissions, origins, protection, hosting                                           |
| Repository          | pytest                                   | Workflows use `buddy.sh`, documentation links lead somewhere, required checks exist |

### Golden vectors

The rules for money exist in Python for the server and in TypeScript for the browser. `tests/vectors/*.json` keeps them equal: both sides solve the same cases. Add a case there when you find a mistake in the maths. `scenario.json` plays a whole story of requests against the API, against trial mode and against the HTTP client.

Property tests with Hypothesis and fast-check add random cases: shares always add up, transfers always bring every balance to 0.

### Mutation tests

They change the code in many small ways and expect a test to fail each time. At least 80 % of the changes must be noticed.

| Part            | Tool       | Settings                                                               |
| --------------- | ---------- | ---------------------------------------------------------------------- |
| Domain          | cosmic-ray | `cosmic-ray.toml`; run with `./buddy.sh test mutation 80 domain`       |
| Rest of the API | cosmic-ray | `cosmic-ray-api.toml`; run with `./buddy.sh test mutation 80 api`      |
| Site logic      | Stryker    | `frontend/stryker.config.mjs`; run with `./buddy.sh frontend mutation` |

All of it takes hours, so CI splits it: the rest of the API into three parts, the site into eight. Each part has to reach 80 % by itself. The same parts work here, and a small one is a quick look:

```bash
./buddy.sh test mutation 80 api 1/3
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
```

Tests find elements by role and name, as a screen reader does. Any error in the console, any violation of the content security policy and any request to an unknown host fails the test. If a browser is already installed elsewhere, name it in `CHROMIUM_PATH`.

| Specs in `frontend/tests`   | Prove                                                                                           |
| --------------------------- | ----------------------------------------------------------------------------------------------- |
| `journeys`                  | The main tasks in no more taps than planned, and that a reload right after saving loses nothing |
| `split`, `settle`, `views`  | Every way to split, every way to pay (QR codes are really read), every other screen             |
| `fullstack`                 | Accounts, invitations and several people, against the local API                                 |
| `offline`, `resilience`     | No connection, slow and failing answers, conflicts, nothing lost and nothing saved twice        |
| `update`                    | An open app survives a new version                                                              |
| `accessibility`, `keyboard` | See below                                                                                       |
| `reflow`, `motion`          | See below                                                                                       |
| `desktop`                   | Widths from 768 to 1920 pixels, inspector, selection, one-line entry, print                     |
| `look`                      | Font and wordmark, and that the wrong theme or language is never seen                           |
| `performance`               | Response with 1,000 entries, layout shift while loading, no request when an entry is opened     |

`chromium` runs all of them; `mobile` runs `journeys`, `split`, `settle`, `views` and `resilience` once more with a phone and its number pad. Firefox and WebKit leave out `fullstack`, `offline`, `update` and `performance`.

`frontend/tests/support` holds what the specs share. Import `test` from `support/test`: it brings `app` (what people do, such as `app.addExpense("48.60", "Pizza")`) and `device()` for a second person. `support/screens.ts` lists every screen, dialog, empty state and error once. A new screen needs one line there, and `accessibility` and `reflow` check it.

The example group forgets its changes when the page is loaded again, so tests move inside the app with `app.go` and `app.goToGroup`.

### Accessibility

axe checks every screen in both languages and themes, on a phone and on a desktop. Other tests walk the main journeys with the keyboard only, at 320 pixels, at 400 % zoom, with 200 % text, with reduced motion and with forced colours. A unit test computes the contrast of every colour pair.

### Lighthouse and budgets

`./buddy.sh frontend lighthouse` measures the built site with the three files `frontend/lighthouserc*.json`: the main pages three times, all others once, and once more as a desktop. Accessibility, best practices and SEO have to reach 100. The largest element of a page must be content, neither an error nor a sign that it is loading. Port 4173 has to be free. As root, for example in a container, add `--collect.settings.chromeFlags=--no-sandbox`. The build itself fails when a page gets too heavy.

| Compressed size                                                    | Limit                                 |
| ------------------------------------------------------------------ | ------------------------------------- |
| JavaScript of the start page, privacy page and 404                 | 155 kB, of which the framework is 142 |
| JavaScript of sign-in and join                                     | 165 kB                                |
| JavaScript of a group; other pages                                 | 200 kB; 195 kB                        |
| Added for desktop, all files together; any other file loaded later | 45 kB; 18 kB                          |
| All CSS; one HTML file                                             | 14 kB; 12 kB                          |
| Fonts loaded first; everything stored for offline use              | 36 kB; 550 kB                         |

| Speed                                                                 | Start page          | App                 |
| --------------------------------------------------------------------- | ------------------- | ------------------- |
| Lighthouse performance, phone; desktop                                | 95; 95              | 85; 95              |
| Largest content; blocking time; layout shift                          | 1.8 s; 200 ms; 0.02 | 3.8 s; 300 ms; 0.02 |
| Response to a tap with 1,000 entries and a CPU slowed down four times |                     | 200 ms              |

The times are those of Lighthouse's slow phone on a first visit with an empty cache. The app shows data that only the device or the API has, so nothing of it can be in the HTML: the page for joining, which has little more than the framework and two lines of text, already needs 2.4 seconds there. On later visits everything comes from the service worker.

Measured in December 2026 on a machine with a `benchmarkIndex` of 2,200 (in every report under `environment`): all app pages 93 to 98, content after 2.4 to 3.2 seconds, at most 130 ms blocked and mostly below 60. With only two cores the editor reaches 90, and 200 ms. Limits that are missed only when something else keeps the machine busy say nothing about the code: look at `benchmarkIndex` and measure again on a quiet one.

When a page gets slow, look at these first:

- What Lighthouse names under "Avoid long main-thread tasks", and what the page loads before its content.
- Whether a screen brings an `import()` of its own that the head of the page does not name yet (`scripts/build-hints.mjs`). Each costs one more round trip.
- Whether the first files still begin with `//# allFunctionsCalledOnLoad`. Without it the blocking time of a group is about 250 ms instead of 15.

## In CI

A pull request runs everything except the tests against AWS, which wait until the rest is green and are skipped in a fork without a state bucket. Each browser has a job of its own; `chromium` includes `mobile`. The browser tests and Lighthouse use one build for the local API; the published site is built separately with the real addresses.

| Job                                 | When it is red                                                                                         |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `static-analysis`                   | Run `./buddy.sh security opengrep`                                                                     |
| `prek-check`                        | Run `./buddy.sh test precommit`; for a secret in the history `./buddy.sh security secrets`             |
| `services-checks`                   | Run `./buddy.sh test coverage`                                                                         |
| `mutation-testing`                  | The summary of the run lists the changes that no test noticed                                          |
| `frontend-mutation`                 | The log lists the changes that no test noticed. Out of time: run it again, it goes on where it stopped |
| `frontend-checks`, `frontend-build` | Run the command that the red step names                                                                |
| `frontend-e2e`                      | Download `playwright-report` from the run: it has screenshots and traces                               |
| `lighthouse`                        | The log names the page and the value                                                                   |
| `integration-tests`                 | Look for a stack `test-...` that was left behind and destroy it                                        |

## Load test

```bash
API_URL=https://... ./buddy.sh test load
```

It sends requests without a token, so it measures API Gateway and the authorizer and creates no data. `ORIGIN` names the site if it is not `https://nobuddy.org`. The workflow **Load Test** does the same from GitHub. Do not run it against the stack of somebody else.
