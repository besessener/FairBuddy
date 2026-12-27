"""Keeps workflows, scripts, ruleset and documentation in step with each other."""

import json
import os
import re
import shlex
import shutil
import subprocess
import tomllib
from fnmatch import fnmatch
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).parents[2]
WORKFLOWS = {path.name: yaml.safe_load(path.read_text()) for path in (ROOT / ".github/workflows").glob("*.yml")}
DOCS = [*ROOT.glob("*.md"), *(ROOT / "docs").glob("*.md")]
ONLY_THROUGH_BUDDY = {"npm", "npx", "pulumi", "k6", "opengrep", "gitleaks", "codeql", "osv-scanner", "docker"}
README_LINES = 80


def run_blocks():
    for name, workflow in WORKFLOWS.items():
        for job in workflow["jobs"].values():
            for step in job.get("steps", []):
                if "run" in step:
                    yield name, step["run"]


def commands(script: str):
    """Yield the words of every simple command, without variable assignments in front."""
    # A backtick may stand in quotes in a workflow; the other operators end a command.
    lexer = shlex.shlex(script.replace("\\\n", " ").replace("\n", " ; "), posix=True, punctuation_chars="();<>|&{}")
    words: list[str] = []
    for token in [*lexer, ";"]:
        if set(token) <= set("();|&{}") or token in {"then", "do", "else", "if", "!"}:
            if words:
                yield words
            words = []
        elif words or not re.fullmatch(r"\w+=.*", token):
            words.append(token)


def bypasses_buddy(words: list[str]) -> bool:
    program = Path(words[0])
    return program.name in ONLY_THROUGH_BUDDY or words[:2] == ["uv", "run"] or "scripts" in program.parts


def test_workflows_only_use_buddy():
    offenders = [
        (name, " ".join(words)) for name, script in run_blocks() for words in commands(script) if bypasses_buddy(words)
    ]

    assert not offenders


@pytest.mark.parametrize(
    "script",
    [
        "npm ci",
        "cd frontend && npx playwright install",
        "CI=1 uv run pytest",
        "if true; then\n  pulumi up\nfi",
        './scripts/test/unit.sh "x"',
        '"$RUNNER_TEMP/gitleaks" git',
        "echo a | (k6 run x)",
    ],
)
def test_the_buddy_check_sees_direct_calls(script):
    assert any(bypasses_buddy(words) for words in commands(script))


def test_every_buddy_call_names_a_script_that_exists():
    files = [*DOCS, ROOT / "boot.sh", *ROOT.glob("scripts/*/*.sh"), *(ROOT / ".github/workflows").glob("*.yml")]
    calls = {
        (path.name, group, command)
        for path in files
        for group, command in re.findall(r"\./buddy\.sh ([a-z][\w-]*) ([a-z][\w-]*)", path.read_text())
    }

    assert calls
    assert {call for call in calls if not (ROOT / "scripts" / call[1] / f"{call[2]}.sh").is_file()} == set()


@pytest.mark.parametrize(
    "script",
    sorted(ROOT.glob("scripts/*/*.sh")),
    ids=lambda path: f"{path.parent.name}-{path.stem}",
)
def test_scripts_can_run_and_appear_in_the_help(script):
    lines = script.read_text().splitlines()

    assert os.access(script, os.X_OK)
    assert lines[0] == "#!/usr/bin/env bash"
    assert lines[1].startswith("# Description: ")
    assert "set -euo pipefail" in lines


def test_actions_are_pinned_by_hash():
    uses = [
        step["uses"]
        for workflow in WORKFLOWS.values()
        for job in workflow["jobs"].values()
        for step in job.get("steps", [])
        if "uses" in step
    ]

    assert [name for name in uses if not re.fullmatch(r"[\w./-]+@[0-9a-f]{40}", name)] == []


def test_the_deployment_takes_tools_whose_version_somebody_has_seen():
    def options(action: str, *workflows: str) -> list[dict]:
        jobs = [job for name in workflows for job in WORKFLOWS[name]["jobs"].values()]
        steps = [step for job in jobs for step in job.get("steps", [])]
        return [step.get("with", {}) for step in steps if step.get("uses", "").startswith(f"{action}@")]

    uv, pulumi = options("astral-sh/setup-uv", "go-live.yml"), options("pulumi/actions", *WORKFLOWS)

    assert uv
    assert pulumi
    assert {(step.get("version"), step.get("require-checksums")) for step in uv} == {("latest-known", True)}
    assert all(step.get("pulumi-version-file") for step in pulumi)


def test_pulumi_has_the_version_of_its_package():
    packages = tomllib.loads((ROOT / "uv.lock").read_text())["package"]
    [locked] = [package["version"] for package in packages if package["name"] == "pulumi"]

    printed = subprocess.run([ROOT / "scripts/pulumi/version.sh"], check=True, capture_output=True, text=True)  # noqa: S603

    assert printed.stdout == f"{locked}\n"


def test_only_what_ci_has_tested_changes_a_stack():
    changing = {"deploy", "destroy", "go-live", "publish-site"}
    callers = {
        name
        for name, script in run_blocks()
        for words in commands(script)
        if words[:2] == ["./buddy.sh", "pulumi"] and changing & set(words[2:])
    }

    assert callers == {"go-live.yml"}


@pytest.mark.parametrize("failing", ["", "refresh"])
def test_a_deployment_first_learns_what_is_there(tmp_path, failing):
    """A change that AWS has refused can be in the state as done. Seen with the stream of the table."""
    (tmp_path / "scripts/pulumi").mkdir(parents=True)
    (tmp_path / "scripts/service").mkdir()
    (tmp_path / "infrastructure").mkdir()
    script = shutil.copy(ROOT / "scripts/pulumi/deploy.sh", tmp_path / "scripts/pulumi")
    for path, does in {
        "scripts/service/package.sh": "true",
        "pulumi": f'echo "$*" >> "{tmp_path}/ran"; [ "$1" != "{failing}" ]',
    }.items():
        (tmp_path / path).write_text(f"#!/usr/bin/env bash\n{does}\n")
        (tmp_path / path).chmod(0o755)

    done = subprocess.run(  # noqa: S603, PLW1510
        [script],
        env={"PATH": f"{tmp_path}:{os.environ['PATH']}", "STACK": "test"},
    )

    _, refresh, *up = (tmp_path / "ran").read_text().splitlines()
    assert refresh == "refresh --stack test --yes --skip-preview --exclude **cloudflare**"
    assert up == ([] if failing else ["up --stack test"])
    assert (done.returncode == 0) == (not failing)


def test_updates_that_merge_themselves_cannot_reach_the_lambda_or_the_deployment():
    packages = {package["name"]: package for package in tomllib.loads((ROOT / "uv.lock").read_text())["package"]}

    def needs(name: str) -> set[str]:
        found: set[str] = set()
        waiting = [name]
        while waiting:
            if (package := waiting.pop()) not in found:
                found.add(package)
                # An extra brings packages too: one of ours is what the Lambda for push messages needs.
                extras = packages[package].get("optional-dependencies", {}).values()
                for dependencies in (packages[package].get("dependencies", []), *extras):
                    waiting += [dependency["name"] for dependency in dependencies]
        return found

    updates = yaml.safe_load((ROOT / ".github/dependabot.yml").read_text())["updates"]
    [tools] = [update["groups"]["tools"]["patterns"] for update in updates if update["package-ecosystem"] == "uv"]
    # What the jobs install that may sign in to AWS.
    trusted = needs("fairbuddy-api") | needs("fairbuddy-infrastructure") | needs("awscli")

    assert {"pydantic", "cryptography", "pulumi", "pyyaml"} <= trusted
    assert {tool: shared for tool in tools if (shared := needs(tool) & trusted)} == {}


def test_updates_that_merge_themselves_cannot_reach_the_site():
    packages = json.loads((ROOT / "frontend/package-lock.json").read_text())["packages"]

    def find(name: str, parent: str) -> str | None:
        """Return the copy that Node takes: the nearest one on the way up."""
        while True:
            path = f"{parent}/node_modules/{name}".lstrip("/")
            if path in packages:
                return path
            if not parent:
                return None
            parent = parent.rpartition("node_modules/")[0].rstrip("/")

    def optional_peers(path: str) -> set[str]:
        return {name for name, meta in packages[path].get("peerDependenciesMeta", {}).items() if meta["optional"]}

    def needs(name: str) -> set[str]:
        found: set[str] = set()
        waiting = [find(name, "")]
        while waiting:
            # What only other systems need is not there.
            if (path := waiting.pop()) and path not in found:
                found.add(path)
                package = packages[path]
                peers = set(package.get("peerDependencies", {})) - optional_peers(path)
                needed = {**package.get("dependencies", {}), **package.get("optionalDependencies", {})}
                waiting += [find(other, path) for other in {*needed, *peers}]
        return found

    updates = yaml.safe_load((ROOT / ".github/dependabot.yml").read_text())["updates"]
    [tools] = [update["groups"]["tools"] for update in updates if update["package-ecosystem"] == "npm"]
    waits = {
        name for name in packages[""]["devDependencies"] for one in tools["exclude-patterns"] if fnmatch(name, one)
    }
    builds = {"@jridgewell/trace-mapping", "@tailwindcss/postcss", "tailwindcss", "typescript"}
    in_the_build = set().union(*(needs(name) for name in {*packages[""]["dependencies"], *builds}))

    assert builds <= waits
    assert "node_modules/lightningcss" in in_the_build
    assert {
        tool: shared for tool in set(packages[""]["devDependencies"]) - waits if (shared := needs(tool) & in_the_build)
    } == {}

    # What a package of the build uses only if it is there, so any tool could bring it. These are for the test mode of
    # Next.js, for types and for Babel, and the build needs none of the three.
    optional = {(name, find(name, path)) for path in in_the_build for name in optional_peers(path)}
    assert {name for name, there in optional if there and there not in in_the_build} == {
        "@babel/core",
        "@playwright/test",
        "@types/node",
    }


def test_the_build_runs_no_program_that_a_package_brings(tmp_path):
    """npm looks in node_modules/.bin first. A tool could bring a "node", which would then make the site."""
    script = tmp_path / "scripts/frontend/build.sh"
    script.parent.mkdir(parents=True)
    shutil.copy(ROOT / "scripts/frontend/build.sh", script)
    (tmp_path / "frontend").mkdir()
    for name in ("node", "npm", "npx"):
        (tmp_path / name).write_text(f'#!/bin/sh\necho "{name} $*" >> {tmp_path}/calls\n')
        (tmp_path / name).chmod(0o755)

    environment = {"PATH": f"{tmp_path}:{os.environ['PATH']}", "NEXT_PUBLIC_VERSION": "v1"}
    subprocess.run([script], env=environment, check=True)  # noqa: S603

    first, *rest = (tmp_path / "calls").read_text().splitlines()
    assert first == "node node_modules/next/dist/bin/next build"
    assert rest
    assert all(call.startswith("node scripts/") for call in rest)


def test_no_package_calls_a_program_like_one_that_we_trust():
    """For whatever still runs through npm."""
    packages = json.loads((ROOT / "frontend/package-lock.json").read_text())["packages"]
    programs = {(name, path) for path, package in packages.items() for name in package.get("bin", {})}
    trusted = {"bash", "env", "git", "next", "node", "npm", "npx", "sh"}

    assert {(name, path) for name, path in programs if name in trusted} == {("next", "node_modules/next")}


@pytest.mark.parametrize("is_on", ["true", "false"])
def test_no_update_merges_itself_after_somebody_has_added_a_commit(tmp_path, is_on):
    [job] = WORKFLOWS["auto-merge.yml"]["jobs"].values()
    merge, stop = (step for step in job["steps"] if "gh pr merge" in step.get("run", ""))
    gh = tmp_path / "gh"
    gh.write_text(f'#!/bin/sh\necho "$*" >> {tmp_path}/calls\n[ "$2" = merge ] || echo {is_on}\n')
    gh.chmod(0o755)

    environment = {"PATH": f"{tmp_path}:{os.environ['PATH']}", "PULL_REQUEST": "url"}
    subprocess.run(["bash", "-ec", stop["run"]], env=environment, check=True)  # noqa: S603, S607

    calls = (tmp_path / "calls").read_text().splitlines()
    assert "github.event.pull_request.commits == 1 &&" in merge["if"]
    assert stop["if"] == "${{ failure() || github.event.pull_request.commits != 1 }}"
    assert ("pr merge --disable-auto url" in calls) == (is_on == "true")


def test_no_package_of_the_site_runs_while_it_is_installed():
    """Such a script could change any other package, also those that make the site."""
    assert "npm ci --ignore-scripts" in (ROOT / "scripts/frontend/install.sh").read_text().splitlines()


def test_the_ruleset_requires_checks_that_exist_and_signatures():
    ruleset = json.loads((ROOT / ".github/rulesets/main.json").read_text())
    rules = {rule["type"]: rule.get("parameters") for rule in ruleset["rules"]}
    contexts = {check["context"] for check in rules["required_status_checks"]["required_status_checks"]}

    assert (ruleset["enforcement"], ruleset["bypass_actors"]) == ("active", [])
    assert ruleset["conditions"]["ref_name"]["include"] == ["~DEFAULT_BRANCH"]
    assert set(rules) == {
        "deletion",
        "non_fast_forward",
        "required_signatures",
        "pull_request",
        "required_status_checks",
    }
    assert rules["pull_request"]["allowed_merge_methods"] == ["squash"]
    assert contexts == {"all-checks"}


def test_one_check_stands_for_all_and_is_never_skipped(tmp_path):
    jobs = WORKFLOWS["ci.yml"]["jobs"]
    check = jobs["all-checks"]
    [step] = check["steps"]

    def passes(results: str) -> bool:
        return subprocess.run(["bash", "-ec", step["run"]], env={"RESULTS": results}, cwd=tmp_path).returncode == 0  # noqa: S603, S607, PLW1510

    # The others need AWS or main, so a pull request from a fork never has them.
    assert set(check["needs"]) == set(jobs) - {"all-checks", "integration-tests", "tested", "pages-deploy", "go-live"}
    assert (check["if"], step["env"]) == ("${{ always() }}", {"RESULTS": "${{ join(needs.*.result, ' ') }}"})
    assert passes("success success success")
    assert not any(passes(f"success {result} success") for result in ("failure", "cancelled", "skipped"))
    assert not passes("")


@pytest.mark.parametrize(("arguments", "fails"), [([], True), (["octocat/FairBuddy"], False)])
def test_the_rules_for_main_go_only_to_a_repository_that_is_named(tmp_path, arguments, fails):
    """In the clone of a fork, `gh` may take the repository that the fork comes from."""
    gh = tmp_path / "gh"
    gh.write_text(f'#!/bin/sh\necho "$*" >> {tmp_path}/calls\n')
    gh.chmod(0o755)
    calls = tmp_path / "calls"
    calls.touch()

    done = subprocess.run(  # noqa: S603, PLW1510
        [ROOT / "scripts/repo/ruleset.sh", *arguments],
        env={"PATH": f"{tmp_path}:{os.environ['PATH']}", "GITHUB_REPOSITORY": "somebody/else"},
        input="y\n",
        text=True,
        capture_output=True,
    )

    assert (done.returncode != 0) == fails
    lines = calls.read_text().splitlines()
    assert bool(lines) != fails
    assert all("repos/octocat/FairBuddy" in line for line in lines)


def test_the_site_is_built_where_nobody_can_sign_in_to_aws():
    jobs = WORKFLOWS["go-live.yml"]["jobs"]
    may_sign_in = {name for name, job in jobs.items() if "id-token" in job.get("permissions", {})}
    runs_npm = {name for name, job in jobs.items() if any("frontend" in step.get("run", "") for step in job["steps"])}

    assert (may_sign_in, runs_npm) == ({"deploy", "publish"}, {"build"})


def test_nothing_runs_from_inside_the_site_when_it_is_published(tmp_path):
    """Whatever the packages of the build put there, uv must not take it for its project."""
    shutil.copytree(ROOT / "scripts/pulumi", tmp_path / "scripts/pulumi")
    site = tmp_path / "frontend/out"
    (site / "_next/static").mkdir(parents=True)
    for name in ("index.html", "404.html", "pyproject.toml"):
        (site / name).touch()
    tools = tmp_path / "tools"
    tools.mkdir()
    for name, script in {"uv": f'echo "$PWD $*" >> {tmp_path}/calls', "pulumi": "echo value"}.items():
        (tools / name).write_text(f"#!/bin/sh\n{script}\n")
        (tools / name).chmod(0o755)

    subprocess.run(  # noqa: S603
        [tmp_path / "scripts/pulumi/publish-site.sh", "built"],
        env={"PATH": f"{tools}:{os.environ['PATH']}", "STACK": "test"},
        check=True,
        capture_output=True,
    )

    calls = (tmp_path / "calls").read_text().splitlines()
    copies = [line for line in calls if " s3 sync " in line]
    assert {line.split()[0] for line in calls} == {str(tmp_path)}
    assert all("--no-follow-symlinks" in line for line in copies)
    # Browsers keep what has a hash in its name for good, and ask again for everything else.
    first, rest, last = copies
    for hashed in (first, last):
        assert " frontend/out/_next/static " in hashed
        assert "immutable" in hashed
    assert " frontend/out s3:" in rest
    assert "--exclude _next/static/* " in rest
    assert "must-revalidate" in rest
    assert ["--delete" in line for line in copies] == [False, True, True]


def test_every_list_of_what_the_site_knows_about_its_stack_is_the_same():
    """A name that is missing in one of them turns a feature off, and nothing says so."""

    def names(*paths: Path) -> set[str]:
        return {name for path in paths for name in re.findall(r"NEXT_PUBLIC_\w+", path.read_text())}

    code = [path for path in (ROOT / "frontend/app").rglob("*.ts*") if ".test." not in path.name]
    # The build makes these up itself, or they come from the person who runs it.
    others = {f"NEXT_PUBLIC_{name}" for name in ("BASE_PATH", "HOSTING", "LEGAL_URL", "SUPPORT_URL", "VERSION")}
    # Only the content security policy names the bucket.
    used = names(*code, ROOT / "frontend/scripts/build-csp.mjs") - others

    assert "NEXT_PUBLIC_PASSKEY_DOMAIN" in used
    assert names(ROOT / "scripts/pulumi/site-settings.sh") - others == used
    assert names(ROOT / ".github/workflows/pages-deploy.yml") - others == used
    # What it prints is copied into the settings of a repository, without the prefix.
    [printed] = re.findall(
        r"^for name in (.+); do$",
        (ROOT / "scripts/pulumi/publish-outputs.sh").read_text(),
        re.MULTILINE,
    )
    assert {f"NEXT_PUBLIC_{name.upper()}" for name in printed.split()} == used


def test_every_page_folder_has_its_rule_against_desktop_code_and_is_on_the_map():
    """A folder that ESLint does not know could load the desktop part on phones."""
    # The shared folders have layers of their own.
    shared = {"components", "desktop", "features", "fonts", "hooks", "lib", "mobile"}
    pages = {path.name for path in (ROOT / "frontend/app").iterdir() if path.is_dir()} - shared
    config = (ROOT / "frontend/eslint.config.mjs").read_text()
    [listed] = re.findall(r"\[([^\]]+)\]\.map\(\s*\(page\)", config)
    assert set(re.findall(r'"([^"]+)"', listed)) == pages
    [row] = [line for line in (ROOT / "docs/architecture.md").read_text().splitlines() if line.startswith("| `(app)`")]
    assert set(re.findall(r"`([^`]+)`", row.split("|")[1])) == pages


def test_the_shortest_password_is_the_same_everywhere():
    """The site would call a password long enough that Cognito refuses, or the other way round."""

    def number(path: str, pattern: str) -> set[str]:
        return set(re.findall(pattern, (ROOT / path).read_text()))

    [length] = number("infrastructure/cognito.py", r"minimum_length=(\d+)")
    assert number("frontend/app/lib/auth/check.ts", r"PASSWORD_LENGTH = (\d+)") == {length}
    assert number("services/api/local/cognito.py", r"PASSWORD_LENGTH = (\d+)") == {length}
    assert number("frontend/app/lib/auth/messages.ts", r"passwordWeak: \"\D*(\d+)\D*\"") == {length}


def test_a_deployment_forgets_what_the_shell_says_about_another_stack():
    settings = set(re.findall(r"--config \"fairbuddy:\w+=\$(\w+)", (ROOT / "scripts/pulumi/deploy.sh").read_text()))
    [forgotten] = re.findall(r"^unset (.+)$", (ROOT / "scripts/pulumi/go-live.sh").read_text(), re.MULTILINE)

    assert settings
    assert settings - set(forgotten.split()) == set()


@pytest.mark.parametrize("status", [0, 1])
def test_code_scanning_hears_only_of_what_nobody_has_suppressed(tmp_path, status):
    """GitHub opens an alert for every result, whatever `suppressions` says."""
    shutil.copytree(ROOT / "scripts/security", tmp_path / "scripts/security")
    results = [{"ruleId": "open"}, {"ruleId": "none", "suppressions": []}, {"suppressions": [{"kind": "inSource"}]}]
    found = {"version": "2.1.0", "runs": [{"tool": {}, "results": results}]}
    opengrep = tmp_path / "opengrep"
    opengrep.write_text(f"#!/bin/sh\necho '{json.dumps(found)}' > opengrep-results.sarif\nexit {status}\n")
    opengrep.chmod(0o755)

    ran = subprocess.run(  # noqa: S603
        [tmp_path / "scripts/security/opengrep.sh"],
        env={"PATH": f"{tmp_path}:{os.environ['PATH']}"},
        check=False,
    )

    assert ran.returncode == status
    assert json.loads((tmp_path / "opengrep-results.sarif").read_text()) == {
        "version": "2.1.0",
        "runs": [{"tool": {}, "results": results[:2]}],
    }


def test_tools_that_update_themselves_stay_away_from_the_deployment():
    environment = WORKFLOWS["go-live.yml"]["env"]
    installs = [script for name, script in run_blocks() if name == "go-live.yml" and "uv sync" in script]
    groups = tomllib.loads((ROOT / "pyproject.toml").read_text())["dependency-groups"]
    deployed = {re.split(r"[<>=]", name)[0] for name in groups["deploy"]}
    updates = yaml.safe_load((ROOT / ".github/dependabot.yml").read_text())["updates"]
    [tools] = [update["groups"]["tools"]["patterns"] for update in updates if update["package-ecosystem"] == "uv"]

    assert (environment["UV_NO_DEFAULT_GROUPS"], environment["UV_NO_SYNC"]) == ("true", "true")
    assert installs
    assert all("uv sync --all-packages --group deploy" in script for script in installs)
    assert deployed == {"awscli"}
    assert deployed & set(tools) == set()


def test_only_what_passed_every_job_goes_live():
    jobs = WORKFLOWS["ci.yml"]["jobs"]
    after = {"tested", "pages-deploy", "go-live"}

    assert set(jobs["tested"]["needs"]) | set(jobs["all-checks"]["needs"]) == set(jobs) - after
    for condition in (
        "!failure()",
        "needs.all-checks.result == 'success'",
        "needs.integration-tests.result != 'cancelled'",
        "github.event_name == 'push' && github.ref == 'refs/heads/main'",
    ):
        assert condition in jobs["tested"]["if"]
    for name in after - {"tested"}:
        assert jobs[name]["needs"] == ["tested"]
        assert "needs.tested.result == 'success'" in jobs[name]["if"]


def test_every_part_of_a_mutation_test_has_a_job():
    jobs = WORKFLOWS["ci.yml"]["jobs"]
    site = jobs["frontend-mutation"]["strategy"]["matrix"]["part"]
    domain, *api = jobs["mutation-testing"]["strategy"]["matrix"]["part"]

    assert site == list(range(1, len(site) + 1))
    assert domain == "domain"
    assert api == [f"api {part}/{len(api)}" for part in range(1, len(api) + 1)]


# Documentation


def anchors(text: str) -> set[str]:
    headings = re.findall(
        r"^#{1,6} (.+)$",
        re.sub(r"^```.*?^```", "", text, flags=re.MULTILINE | re.DOTALL),
        re.MULTILINE,
    )
    return {re.sub(r"[^\w\- ]", "", heading.lower()).strip().replace(" ", "-") for heading in headings}


@pytest.mark.parametrize("path", DOCS, ids=lambda path: path.name)
def test_links_lead_somewhere(path):
    text = re.sub(r"```.*?```|`[^`\n]*`", "", path.read_text(), flags=re.DOTALL)
    broken = []
    for link in re.findall(r"\]\(([^)\s]+)\)", text):
        if re.match(r"[a-z]+:", link):
            continue
        file, _, anchor = link.partition("#")
        target = (path.parent / file).resolve() if file else path
        if not target.exists() or (anchor and anchor not in anchors(target.read_text())):
            broken.append(link)

    assert broken == []


def test_every_page_is_in_the_index():
    index = (ROOT / "docs/README.md").read_text()

    assert [
        path.name for path in (ROOT / "docs").glob("*.md") if path.name != "README.md" and f"({path.name})" not in index
    ] == []


def test_every_module_of_the_api_is_on_the_map():
    architecture = (ROOT / "docs/architecture.md").read_text()
    modules = {path.name for path in (ROOT / "services/api/src/fairbuddy_api").glob("*.py")} - {"__init__.py"}

    assert modules
    assert {name for name in modules if f"`{name}`" not in architecture} == set()


def test_pages_that_the_code_names_exist():
    listed = subprocess.run(
        ["git", "ls-files", "*.py", "*.ts", "*.tsx"],  # noqa: S607
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    code = [path for name in listed.stdout.splitlines() if (path := ROOT / name).is_file()]
    named = {(path.name, page) for path in code for page in re.findall(r"[\w./-]+\.md\b", path.read_text())}

    assert ("alarms.py", "docs/runbook.md") in named
    # `next dev` would write that one.
    assert {(name, page) for name, page in named if page != "AGENTS.md" and not (ROOT / page).is_file()} == set()


def test_the_readme_stays_short():
    assert len((ROOT / "README.md").read_text().splitlines()) < README_LINES


def test_every_setting_is_documented():
    settings = {
        name
        for path in (ROOT / "infrastructure").glob("*.py")
        for name in re.findall(r'config\.get\w*\("(\w+)"\)', path.read_text())
    }
    deployment = (ROOT / "docs/deployment.md").read_text()

    assert settings
    assert {name for name in settings if f"`{name}`" not in deployment} == set()
