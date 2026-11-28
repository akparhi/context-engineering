---
name: artifacts
description: "Write one change you propose as a typed JSON artifact, check it, and render it as an HTML page to show the user. Use when you propose an API, a database schema change, a state machine, components, tests or a pull-request split, or when `artifacts check` reports a finding."
disable-model-invocation: true
---

# Artifacts

An artifact is one typed JSON file that holds one thing you propose, such as an API, a database change or a state machine. It needs no index file and no folder layout around it. `check` finds what is wrong in it, and `render` draws it as one HTML page a person can read. When a person must approve a whole plan, the [sign-off](../sign-off/SKILL.md) skill runs that review.

## The types

[references/types.md](references/types.md) gives each type's fields, the files it names and its rules. The schema in `scripts/types/<type>.ts` is the contract.

| Type | Holds |
| --- | --- |
| `requirements` | the problem, who has it, goals, non-goals, rollout, the metric, and the requirements other artifacts serve. Or `{ "none": "<why>" }` |
| `screens` | the page states a person sees, each as regions with a sketch and a sample |
| `evidence` | the numbers the proposal rests on, each with where it was read |
| `statechart` | the behavior model: each rule in words, the runs of `bureau:statechart`, and what makes each step happen |
| `db-schema` | the database change: Postgres DDL and its baseline, or DBML when there is no DDL, and the marked tables and indexes |
| `api` | the endpoints with their outcomes, an OpenAPI fragment, access, the envelope and shared shapes |
| `components` | the parts of the code to build or reuse, and how they nest |
| `risks` | risks with their bound, and the defaults the work runs on |
| `decisions` | choices already made, each with the alternatives considered |
| `prose` | a Markdown file, or one section of it, as written |
| `acceptance` | rows a reader can check to know a requirement is met |
| `test-plan` | tests, each with the rows it proves, its unit, its file and its command |
| `pr-plan` | the units of work and the pull requests that ship them, in order, with who merges each |
| `grant` | what the agent may do without asking, what it asks first, and when a pull request merges with no person |

## Write, check, render, show

When you propose a schema or table change, endpoints, a state machine, components, tests or a pull-request split, write it as an artifact before you describe it. `check` then finds an endpoint with no outcome, or a table marked new that the baseline already has, before a person reads the proposal. Follow these steps in order.

1. **Write the JSON.** One file holds `{ "type": "<type>", "v": 1, ...data }`. Any file name works. Write one file for each thing you propose, and take each file through the next steps on its own. A file the artifact names, such as its DDL or an OpenAPI fragment, is a path relative to the artifact's own folder, with forward slashes and no `..`. Keep those files in that folder or below it. A heading goes in the `heading` field, never in the path. `serves` lists the requirement ids a thing serves. `api`, `screens` and `risks` require it, and so does a `db-schema` `columns` entry. Write `"serves": []` for a thing that serves no requirement. [fixtures/](fixtures) has one artifact of every type. Copy from it.
2. **Check it.** Run `check` on the file. Fix every error and run it again until it reports 0 errors. A warning is a trace hole. Fix it, or say why it stays.
3. **Render it.** Run `render` on the file. It prints the path of the page it wrote. When it draws a `db-schema`, `statechart` or `pr-plan` diagram, it also prints `content width: <n> px`, the width the diagram needs.
4. **Show the page.** Use the HTML display tool your session has. That is a tool named `html_render` that takes `path` and `title`, such as `mcp__plugin_aberrant_aberrant__html_render` in a terminal. Pass the printed path as `path`. When `render` printed a content width above 728, the tool's default width in px, pass that number as the tool's `width`, so the diagram is not cut off. When the session has no such tool, give the user the page's path. Never make an image of the page yourself.

The page is a still picture. Every section is open and nothing on it needs a click. It loads nothing from the network, so the one file is the whole page.

## Run

Run each command by path, with the artifact file as its argument:

```sh
bun "${CLAUDE_SKILL_DIR}/scripts/artifacts" check <file>
bun "${CLAUDE_SKILL_DIR}/scripts/artifacts" render <file>
bun "${CLAUDE_SKILL_DIR}/scripts/artifacts" render <file> --out <path>
```

The commands need bun. The first run installs the pinned dependencies, so there is no setup step.

- `check` prints one line for each finding, as `error <rule>: <message>` or `warn  <rule>: <message>`, then the counts. It exits 0 when no finding is an error, though warnings may print, and 1 when any finding is an error. A file that does not exist is an error. [references/checks.md](references/checks.md) lists every rule, what fails it, and what `check` cannot see from one file.
- `render` runs the same check first. With an error it prints the findings, exits 1 and writes no page. Otherwise it writes `<file>.html` beside the artifact, or the path after `--out`, and exits 0. The folder of the `--out` path must exist, or `render` exits 1. The page follows the reader's light or dark setting unless you pass `--theme light` or `--theme dark`. `--width <px>` fixes the page's width. Leave it out unless a person asks for a width.
- A page shows its main part open, such as the diagram, the list or the text, and folds every other section. `--expand` opens every section.
- Both commands exit 2 on a usage error and print the usage line. A folder in place of a file is a usage error, and so is a missing or extra argument. `--help` or `-h` prints the usage line and exits 0.

## Who reads artifacts

- **A writer** follows [references/types.md](references/types.md). For a statechart, run `bureau:statechart` with `--out` set to a folder inside the artifact's folder, and name that folder in the artifact's `runs`.
- **An executor** builds from the artifacts. `pr-plan` gives each unit's repo, files, deliverables, merge order and done line, and each pull request's branch, base, units and merge. `api`, `db-schema` and `components` say what to build. `acceptance` and `test-plan` say how to prove it. Start every unit at once, each on stubs of the contracts it consumes. `mergesAfter` orders merges only, and a unit waits to start only when it has a `startsAfter`. Work under the authority your task already has. A `grant` artifact proposes a boundary and grants nothing.
- **A run that requires sign-off** before work starts reads `sign-off status` itself. No check in this skill gates work.
